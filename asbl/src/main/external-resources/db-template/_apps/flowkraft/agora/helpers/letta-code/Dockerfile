# Letta Code for the Agora agents: the official image at the pinned version plus the agents' toolbox.
# Keep LETTA_CODE_VERSION equal to the @letta-ai/letta-code pin in ui-startpage/package.json.
ARG LETTA_CODE_VERSION=0.34.72
FROM ghcr.io/letta-ai/letta-code:${LETTA_CODE_VERSION}

ARG AGENT_BROWSER_VERSION=0.45.0

# The toolbox the old letta image gave the agents (no database drivers, as before). The official image already has
# curl, wget, git, jq, file, python3 and Node 22.
RUN set -eux; \
    apt-get update; \
    apt-get install -y --no-install-recommends \
      ripgrep xmlstarlet perl gawk sed grep findutils python3-tabulate acl; \
    rm -rf /var/lib/apt/lists/*

# agent-browser with its Chrome for Testing. It downloads the browser under root's home; move it to /opt so every agent
# user (TODO 3) can run it, and point agent-browser at it.
RUN set -eux; \
    npm install --global "agent-browser@${AGENT_BROWSER_VERSION}"; \
    agent-browser install --with-deps; \
    chrome="$(find /root/.agent-browser -type f -name chrome -perm -u+x | head -n 1)"; \
    test -n "$chrome"; \
    mkdir -p /opt/agent-browser; \
    cp -a "$(dirname "$chrome")" /opt/agent-browser/chrome; \
    rm -rf /root/.agent-browser; \
    chmod -R a+rX /opt/agent-browser; \
    rm -rf /var/lib/apt/lists/*
ENV AGENT_BROWSER_EXECUTABLE_PATH=/opt/agent-browser/chrome/chrome

# Each agent runs as its own Linux user (patches/README.md): the users, then the patch of Letta Code's bundle. Then the model list's
# ids (patches/catalog-ids.mjs), so no set of connected providers empties it, and several memory files in one commit
# (patches/memory-files.mjs), the hub's seeding of an agent. The build stops when the bundle is not the expected one.
COPY helpers/letta-code/patches /patches
RUN set -eux; \
    chmod 755 /patches; chmod 644 /patches/*; chmod 755 /patches/*.sh; \
    sh /patches/agent-users.sh; \
    node /patches/agent-run.mjs "$(npm root -g)/@letta-ai/letta-code/letta.js"; \
    node /patches/catalog-ids.mjs "$(npm root -g)/@letta-ai/letta-code/letta.js"; \
    node /patches/memory-files.mjs "$(npm root -g)/@letta-ai/letta-code/letta.js"

COPY --chmod=755 helpers/letta-code/start.sh /usr/local/bin/letta-code-start
COPY --chmod=755 helpers/letta-code/move-old-artifacts.sh /usr/local/bin/move-old-artifacts.sh

EXPOSE 4500
CMD ["/usr/local/bin/letta-code-start"]
