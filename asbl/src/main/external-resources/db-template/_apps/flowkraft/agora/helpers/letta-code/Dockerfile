# Letta Code for the Agora agents: the official image at the pinned version plus the agents' toolbox.
# Keep LETTA_CODE_VERSION equal to the @letta-ai/letta-code pin in ui-startpage/package.json.
ARG LETTA_CODE_VERSION=0.34.72

# The official image without Cursor's SDK. Letta Code depends on @cursor/sdk ("All rights reserved", Cursor's terms)
# and loads it only in cursor-worker.js, for Cursor's own agents, which the Agora does not use. A deletion in a later
# layer would still ship it inside the official image's layer, so the official image, without it, is copied into one
# layer of this image. A copy does not carry the image's settings: they are set again below, as
# `docker image inspect ghcr.io/letta-ai/letta-code:<version>` gives them. Check them when the version changes.
FROM ghcr.io/letta-ai/letta-code:${LETTA_CODE_VERSION} AS official
RUN set -eux; \
    d="$(npm root -g)/@letta-ai/letta-code"; \
    rm -rf "$d/node_modules/@cursor" "$d/cursor-worker.js"; \
    test -z "$(find / -xdev -path '*/node_modules/@cursor' -print -quit)"

FROM scratch AS official-without-cursor
COPY --from=official / /
ENV PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin \
    NODE_VERSION=22.23.4 \
    YARN_VERSION=1.22.22 \
    DISABLE_AUTOUPDATER=1 \
    DEBIAN_FRONTEND=noninteractive \
    LETTA_PACKAGE_MANAGER=npm \
    LETTA_SYSTEM_CRON_DIR=/root/.letta/system-cron \
    LETTA_SYSTEM_ROOT_CRONTAB=/root/.letta/system-crontab/root
WORKDIR /workspace
ENTRYPOINT ["/usr/local/bin/letta-container-entrypoint"]

FROM official-without-cursor

ARG AGENT_BROWSER_VERSION=0.45.0

# The toolbox the old letta image gave the agents (no database drivers, as before). The official image already has
# curl, wget, git, jq, file, python3 and Node 22.
RUN set -eux; \
    apt-get update; \
    apt-get install -y --no-install-recommends \
      ripgrep xmlstarlet perl gawk sed grep findutils python3-tabulate acl; \
    rm -rf /var/lib/apt/lists/*

# agent-browser with its Chrome for Testing. It downloads the browser under root's home; move it to /opt so every agent
# user (TODO 3) can run it, and point agent-browser at it. Google's Widevine plugin (WidevineCdm/, for copy-protected
# video) is deleted in the same step, so no layer holds it: no agent plays such video, and Google's terms do not let it
# be passed on.
RUN set -eux; \
    npm install --global "agent-browser@${AGENT_BROWSER_VERSION}"; \
    agent-browser install --with-deps; \
    chrome="$(find /root/.agent-browser -type f -name chrome -perm -u+x | head -n 1)"; \
    test -n "$chrome"; \
    mkdir -p /opt/agent-browser; \
    cp -a "$(dirname "$chrome")" /opt/agent-browser/chrome; \
    rm -rf /root/.agent-browser; \
    find /opt/agent-browser -type d -name WidevineCdm -prune -exec rm -rf {} +; \
    test -z "$(find /opt/agent-browser -name WidevineCdm)"; \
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
