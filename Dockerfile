# =============================================================================
# DataPallas Server Dockerfile
# Multi-stage build optimized for caching and clean builds
# =============================================================================
#
# RELEASE BUILDS ARE DRIVEN BY DockerAssembler.java (asbl/.../assembly/),
# NOT by hand-typed `docker build`. The assembler:
#   1. Reads the version from pom.xml -> settings.xml
#   2. Rewrites this file to Dockerfile.assembled, patching the
#      `version="0.0.0"` placeholder in the LABEL block below with the
#      real value (e.g. version="15.2.0")
#   3. Runs `docker build` with TWO tags: :latest AND :<version>
# It runs in the Linux build (dp-ci.sh build); the Docker release job, dp-ci-release-step2-release-docker
# (asbl/ci/jenkins/release-docker.sh), pushes that image: :<version>, then :latest pointed at it.
#
# BUILD MODES:
#
# 1. DEVELOPMENT BUILD (uses cache, fast rebuilds):
#    docker build -t flowkraft/datapallas-server:dev .
#
# 2. RELEASE BUILD (100% clean, no cache) — normally invoked via DockerAssembler:
#    docker build --no-cache --build-arg BUILD_DATE=$(date -u +%Y%m%d%H%M%S) \
#                 -t flowkraft/datapallas-server:X.Y.Z .
#
# =============================================================================

# -----------------------------------------------------------------------------
# STAGE 1: Maven Dependencies (cached unless pom.xml changes)
# -----------------------------------------------------------------------------
FROM maven:3.9.9-eclipse-temurin-17-alpine AS maven-deps

# Build date arg - change this to bust cache for release builds
ARG BUILD_DATE=dev

WORKDIR /app

# Install vendored jars that are not on Maven Central (rarely change, cache them).
# Mirrors lib-repository/install-jars.cmd: pherialize, plus jpdfunit and its old
# pdfbox 0.7.2 (test-only PDF assertions). These must be installed BEFORE
# dependency:go-offline so it does not cache a "not found" marker that later
# breaks the backend build's test-scope resolution.
COPY ./xtra-tools/bild/common-scripts/maven/lib-repository/burst/pherialize-1.2.1.jar /tmp/
COPY ./xtra-tools/bild/common-scripts/maven/lib-repository/burst/jpdfunit-1.1.jar /tmp/
COPY ./xtra-tools/bild/common-scripts/maven/lib-repository/burst/pdfbox-0.7.2.jar /tmp/
RUN mvn install:install-file \
    -Dfile=/tmp/pherialize-1.2.1.jar \
    -DgroupId=de.ailis.pherialize \
    -DartifactId=pherialize \
    -Dversion=1.2.1 \
    -Dpackaging=jar \
    -P docker && \
    mvn install:install-file \
    -Dfile=/tmp/jpdfunit-1.1.jar \
    -DgroupId=net.sf.jpdfunit \
    -DartifactId=jpdfunit \
    -Dversion=1.1 \
    -Dpackaging=jar \
    -P docker && \
    mvn install:install-file \
    -Dfile=/tmp/pdfbox-0.7.2.jar \
    -DgroupId=pdfbox \
    -DartifactId=pdfbox \
    -Dversion=0.7.2 \
    -Dpackaging=jar \
    -P docker && \
    rm /tmp/pherialize-1.2.1.jar /tmp/jpdfunit-1.1.jar /tmp/pdfbox-0.7.2.jar

# Copy ONLY pom.xml files first (for dependency caching)
COPY ./pom.xml ./pom.xml
COPY ./xtra-tools/bild/common-scripts/maven/pom.xml ./xtra-tools/bild/common-scripts/maven/pom.xml
COPY ./bkend/common/pom.xml ./bkend/common/pom.xml
COPY ./bkend/update/pom.xml ./bkend/update/pom.xml
COPY ./bkend/reporting/pom.xml ./bkend/reporting/pom.xml
COPY ./bkend/server/pom.xml ./bkend/server/pom.xml

# Download all dependencies (this layer is cached until pom.xml changes)
RUN mvn dependency:go-offline -B -P docker || true

# -----------------------------------------------------------------------------
# STAGE 2: Build Java Backend
# -----------------------------------------------------------------------------
FROM maven-deps AS backend-build

# Now copy source code (changes frequently, not cached)
COPY ./bkend/common/src ./bkend/common/src
COPY ./bkend/update/src ./bkend/update/src
COPY ./bkend/reporting/src ./bkend/reporting/src
COPY ./bkend/server/src ./bkend/server/src

# Build all modules
RUN mvn clean install -DskipTests -P docker

# Copy dependencies for burst library
RUN mvn dependency:copy-dependencies -P docker

# The `jr analyze` tool is launched from its source file, which needs a compiler the runtime image has not
# got. This stage has one, so it is compiled here and the classes are copied into the image (plan §4 F2a G8).
COPY ./asbl/src/main/external-resources/db-template/tools/jasper-legacy/internal/analyze ./tools/jasper-legacy/analyze-src
RUN javac -d /app/tools/jasper-legacy/analyze-classes ./tools/jasper-legacy/analyze-src/JasperMigrationAnalyzer.java

# -----------------------------------------------------------------------------
# STAGE 3: Build Angular Frontend (parallel with backend in BuildKit)
# -----------------------------------------------------------------------------
FROM node:20-alpine AS frontend-build

# Build date arg for cache busting
ARG BUILD_DATE=dev

WORKDIR /app/frend

# Copy package files first (for npm cache)
COPY ./frend/reporting/package*.json ./
# Also copy rb-webcomponents package files so we can install its deps (cacheable)
COPY ./frend/rb-webcomponents/package*.json ../rb-webcomponents/

# Install dependencies (cached unless package.json changes)
RUN npm install -g @angular/cli && npm install --force && npm --prefix ../rb-webcomponents install --force

# Copy source code and build
COPY ./frend/reporting .
COPY ./frend/rb-webcomponents ../rb-webcomponents

# Build Angular for web deployment
RUN npm run custom:release-web && npm prune --production --force

# -----------------------------------------------------------------------------
# STAGE 4: Runtime Image
# -----------------------------------------------------------------------------
FROM eclipse-temurin:17-jre

# Metadata
# NOTE: version="0.0.0" is a PLACEHOLDER. DockerAssembler.java rewrites it
# during packaging to the real value read from pom.xml <revision>.
# DO NOT MANUALLY CHANGE IT — bump the version in pom.xml instead.
LABEL maintainer="FlowKraft" \
      version="0.0.0" \
      description="DataPallas Server - Business Intelligence, Reporting, and Document Distribution in the Age of AI"

# Make apt resilient against archive.ubuntu.com flakiness:
#   - 80-retries: retry transient download failures up to 5 times instead of failing on first connection error
#   - mirror swap: replace archive.ubuntu.com (round-robin pool with frequently-failing IPs) with
#     azure.archive.ubuntu.com (Canonical's anycast Azure-fronted mirror, single healthy logical endpoint)
# Handles both deb822 (noble: /etc/apt/sources.list.d/ubuntu.sources) and legacy (/etc/apt/sources.list) layouts
RUN echo 'Acquire::Retries "5";' > /etc/apt/apt.conf.d/80-retries && \
    if [ -f /etc/apt/sources.list.d/ubuntu.sources ]; then \
        sed -i 's|http://archive.ubuntu.com|http://azure.archive.ubuntu.com|g' /etc/apt/sources.list.d/ubuntu.sources; \
    fi && \
    if [ -f /etc/apt/sources.list ]; then \
        sed -i 's|http://archive.ubuntu.com|http://azure.archive.ubuntu.com|g' /etc/apt/sources.list; \
    fi

# Install runtime dependencies + Docker CE CLI with compose v2 and buildx plugins
# (buildx: the app images use BuildKit syntax such as RUN --mount, which the legacy builder rejects)
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    gnupg \
    && install -m 0755 -d /etc/apt/keyrings \
    && curl -fsSL https://download.docker.com/linux/ubuntu/gpg | gpg --dearmor -o /etc/apt/keyrings/docker.gpg \
    && chmod a+r /etc/apt/keyrings/docker.gpg \
    && echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" > /etc/apt/sources.list.d/docker.list \
    && apt-get update && apt-get install -y --no-install-recommends \
    docker-ce-cli \
    docker-compose-plugin \
    docker-buildx-plugin \
    rclone \
    openssh-client \
    rsync \
    bash \
    perl \
    gawk \
    sed \
    jq \
    xmlstarlet \
    # Tools for BI / reporting work from a shell inside the container (owner decision 2026-09-16):
    # search and find files, archives, PDFs, the SQLite sample database, CSV/JSON data, and
    # fonts with the metrics of Arial / Times New Roman / Courier so reports lay out like on the desktop
    ripgrep \
    fd-find \
    zstd \
    unzip \
    zip \
    less \
    file \
    sqlite3 \
    poppler-utils \
    qpdf \
    miller \
    python3 \
    fonts-liberation \
    && ln -s /usr/bin/fdfind /usr/local/bin/fd \
    && rm -rf /var/lib/apt/lists/*

# DuckDB CLI, pinned to the same version as the duckdb_jdbc driver DataPallas uses (duckdb.version in the
# root pom.xml), so a .duckdb file written by one opens in the other. Change both together, with the
# checksums from https://github.com/duckdb/duckdb/releases/tag/v<version>.
ARG DUCKDB_VERSION=1.4.4
ARG DUCKDB_SHA256_AMD64=58882f65fcde335484857d595a6e7c1836eb2b125f78652fcfc813ad74ee348d
ARG DUCKDB_SHA256_ARM64=1c381a63d29aebb689ff7d261021a7ff690716316ec8e4f05a8f94edc3d04aba
RUN arch="$(dpkg --print-architecture)" \
    && case "$arch" in \
         amd64) sha="$DUCKDB_SHA256_AMD64" ;; \
         arm64) sha="$DUCKDB_SHA256_ARM64" ;; \
         *) echo "No DuckDB CLI pinned for $arch" >&2; exit 1 ;; \
       esac \
    && curl -fsSL -o /tmp/duckdb.gz \
         "https://github.com/duckdb/duckdb/releases/download/v${DUCKDB_VERSION}/duckdb_cli-linux-${arch}.gz" \
    && echo "${sha}  /tmp/duckdb.gz" | sha256sum -c - \
    && gunzip -c /tmp/duckdb.gz > /usr/local/bin/duckdb \
    && chmod +x /usr/local/bin/duckdb \
    && rm /tmp/duckdb.gz \
    && duckdb --version | grep -q "^v${DUCKDB_VERSION} "

# Set working directory
WORKDIR /app

# The template files only as the packers copied and checked them (git's tracked files): the verified
# NoExe package, which also holds what NoExeAssembler generates (config, db, _apps). Its lib/burst and
# lib/server jars are kept out of the build context (.dockerignore); the build stages below provide the
# image's own. The Server's few additions come from db-server-template, which DockerAssembler only builds
# from while that folder holds nothing git does not track.
COPY ./asbl/target/package/verified-db-noexe/DataPallas .
COPY ./asbl/src/main/external-resources/db-server-template .

# Preserve a copy of defaults in a safe location so runtime can extract them
RUN mkdir -p /opt/datapallas/defaults && cp -a ./config /opt/datapallas/defaults/ || true

# Configure default settings for Docker environment (robust, portable replacements)
RUN perl -0777 -pi -e 's#<host\b[^>]*>\s*localhost\s*</host>#<host>mailhog</host>#ig' /app/config/burst/settings.xml && \
    perl -0777 -pi -e 's#<weburl\b[^>]*>\s*https?://localhost:8025\s*</weburl>#<weburl>http://mailhog:8025</weburl>#ig' /app/config/burst/settings.xml && \
    perl -0777 -pi -e 's#<runtime\b[^>]*>\s*windows\s*</runtime>#<runtime>docker</runtime>#ig' /app/config/_internal/settings.xml

# Copy built artifacts from build stages
COPY --from=frontend-build /app/frend/dist /app/lib/frend
# the web app's third-party licences next to the others (lib/license/frend/ReadMe.txt)
COPY --from=frontend-build /app/frend/dist/3rdpartylicenses.txt /app/lib/license/frend/3rdpartylicenses.txt
# Copy rb-webcomponents assets built during frontend build into tools for runtime serving
COPY --from=frontend-build /app/rb-webcomponents/dist /app/tools/rb-webcomponents
COPY --from=backend-build /app/bkend/reporting/target/dependencies /app/lib/burst
COPY --from=backend-build /app/bkend/reporting/target/rb-reporting.jar /app/lib/burst/rb-reporting.jar
COPY --from=backend-build /app/bkend/server/target/rb-server-exec.jar /app/lib/server/rb-server.jar

# `jr analyze` answers "will my reports run" and is launched straight from its source file, which needs a
# compiler - and this image ships a JRE. The builder stage has a JDK, so the analyzer is compiled there and
# the classes travel with it; jr.sh prefers them and falls back to the source file everywhere else, so the
# desktop keeps working exactly as before (plan §3 O19, §4 F2a G8).
COPY --from=backend-build /app/tools/jasper-legacy/analyze-classes /app/tools/jasper-legacy/internal/analyze/classes

# The entrypoint below starts Java with -Dlog4j.configurationFile=/app/log4j2.xml. Without this copy that
# file does not exist, log4j falls back to console-only, and /app/logs stays empty: the product's own log
# viewers show nothing and nothing that reads logs/info.log works (found 2026-09-16 on the shipped server).
# Same single source of truth the desktop packages use (NoExeAssembler copies it from here too).
COPY bkend/server/src/main/resources/log4j2.xml /app/log4j2.xml

# The shell scripts (datapallas.sh, the test email server's start/stop, ...) come from db-template, like
# their .bat twins, so every package ships the same ones. A Windows checkout can give them CRLF line
# endings and no executable bit: normalize both.
RUN find . -name '*.sh' -not -path './lib/*' -exec sed -i 's/\r$//' {} + -exec chmod +x {} +

# Create the docker-entrypoint.sh script and normalize line endings
RUN cat > /usr/local/bin/docker-entrypoint.sh << 'ENTRYPOINT_EOF'
#!/bin/bash
set -e

# =============================================================================
# DataPallas Docker Entrypoint
# Handles first-run extraction, API key generation and server startup
# =============================================================================

PORTABLE_EXECUTABLE_DIR_PATH=/app
FRONTEND_PATH=/app/lib/frend
POLLING_PATH=/app/poll
API_KEY_FILE=/app/config/_internal/api-key.txt
SERVER_PORT=${SERVER_PORT:-9090}

# -----------------------------------------------------------------------------
# Function: Generate or load the API key used by machine callers
#
# The key identifies non-browser clients — the Agora proxy, an embedding host
# app, a scheduler hitting the REST API. It is read from
# config/_internal/api-key.txt, which is inside the mounted config volume, so it
# survives restarts and can be read by an administrator who needs to hand it to
# an integration.
#
# The key must never be written anywhere under lib/frend/assets/. Everything
# there is served publicly — the Angular bundle has to load before anyone can
# log in — so a key placed there would let any visitor fetch an
# admin-equivalent credential and skip authentication entirely.
#
# The browser does not need a key: the web UI is same-origin with the backend
# and authenticates with a session cookie plus CSRF.
# -----------------------------------------------------------------------------
setup_api_key() {
    # Check if API_KEY is provided via environment variable
    if [ -n "$API_KEY" ]; then
        echo "Using API key from environment variable"
        CURRENT_API_KEY="$API_KEY"
    elif [ -f "$API_KEY_FILE" ]; then
        # Read existing API key from file (persisted via volume)
        CURRENT_API_KEY=$(cat "$API_KEY_FILE" | tr -d '[:space:]')
        echo "Loaded existing API key from $API_KEY_FILE"
    else
        # Generate new API key (32 bytes = 256 bits, base64 encoded)
        CURRENT_API_KEY=$(head -c 32 /dev/urandom | base64 | tr -d '=+/' | head -c 43)
        echo "Generated new API key"
    fi

    # Ensure config directory exists
    mkdir -p "$(dirname "$API_KEY_FILE")"

    # Write API key to file for the backend to read
    echo -n "$CURRENT_API_KEY" > "$API_KEY_FILE"
    chmod 644 "$API_KEY_FILE" 2>/dev/null || true

    echo "API key available to machine callers at $API_KEY_FILE"
}

# -----------------------------------------------------------------------------
# Main: Route based on first argument
# -----------------------------------------------------------------------------
if [ "$1" = "datapallas.sh" ]; then
    # CLI mode: run datapallas.sh with remaining arguments
    shift
    exec ./datapallas.sh "$@"
else
    # Server mode: start the Spring Boot server
    echo "Starting DataPallas Server..."

    # No automatic initial-folder extraction is performed here; ensure host mounts
    # are populated externally when needed
    
    # Generate/load the API key that machine callers use
    setup_api_key
    
    # Export environment variables
    export PORTABLE_EXECUTABLE_DIR_PATH
    export FRONTEND_PATH
    export POLLING_PATH
    export SERVE_WEB=true
    
    # Mark that we're running inside Docker - used by Java code to adjust hostnames
    # for connecting to sibling containers via host.docker.internal
    export RUNNING_IN_DOCKER=true
    
    # Clean up temp files (like Windows bat does)
    find /app/temp -type f ! -name "*progress*" -delete 2>/dev/null || true
    
    # Start the Spring Boot server
    # TEMP: API key disabled for rollback — API key will not be passed as a JVM -D to avoid accidental usage
    exec java \
        -Dorg.springframework.boot.logging.LoggingSystem=org.springframework.boot.logging.log4j2.Log4J2LoggingSystem \
        -Dlog4j.configurationFile=/app/log4j2.xml \
        -Dserver.port=$SERVER_PORT \
        -DPORTABLE_EXECUTABLE_DIR=$PORTABLE_EXECUTABLE_DIR_PATH \
        -DUID=$SERVER_PORT \
        -Dspring.resources.add-mappings=true \
        -Dspring.web.resources.static-locations=file:///$FRONTEND_PATH \
        -Dspring.mvc.static-path-pattern="/**" \
        -DPOLLING_PATH=$POLLING_PATH \
        -jar /app/lib/server/rb-server.jar
fi
ENTRYPOINT_EOF

# Normalize line endings and make the entrypoint executable
RUN sed -i 's/\r$//' /usr/local/bin/docker-entrypoint.sh && chmod +x /usr/local/bin/docker-entrypoint.sh

# Create required directories
RUN mkdir -p /app/temp /app/logs /app/poll /app/output /app/quarantine /app/backup

# Expose port
EXPOSE 9090

# Health check
# HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --retries=3 \
#     CMD curl -f http://localhost:9090/api/system/version || exit 1

# Set entrypoint
ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
