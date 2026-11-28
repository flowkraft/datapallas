#!/bin/sh
# Starts the AI Hub's Letta Code App Server. Runs as root through the official entrypoint (cron, then this script).
set -eu

TOKEN_FILE="${LETTA_APP_SERVER_TOKEN_FILE:-/run/letta/app-server.token}"
HUB_UID="${HUB_UID:-1001}"
HUB_GID="${HUB_GID:-1001}"

# The App Server token, generated once per install. The hub (user nextjs, 1001) reads it from the shared volume; the
# agents' users cannot.
mkdir -p "$(dirname "$TOKEN_FILE")"
if [ ! -s "$TOKEN_FILE" ]; then
  umask 077
  node -e 'process.stdout.write(require("crypto").randomBytes(32).toString("hex"))' > "$TOKEN_FILE.tmp"
  mv "$TOKEN_FILE.tmp" "$TOKEN_FILE"
fi
chown "$HUB_UID:$HUB_GID" "$TOKEN_FILE"
chmod 0440 "$TOKEN_FILE"

# Local backend: state lives in /root/.letta (named volume), no Postgres, no Redis.
letta backend local

# Model calls go through the key-proxy (TODO 4), which adds the provider key; Letta Code itself holds a placeholder.
letta connect openai-compatible \
  --base-url "${LETTA_LLM_BASE_URL:-http://127.0.0.1:8080/llm}" \
  --api-key "${LETTA_LLM_PLACEHOLDER_KEY:-key-proxy-adds-the-real-key}" \
  --backend local

# An installation updated from a version before the offices: the old agents-output-artifacts/<agent>/ into the offices, once.
sh /usr/local/bin/move-old-artifacts.sh || true

# Letta Code's data private, each agent's own folders its own, group agents on the installation (patches/README.md).
sh /patches/agent-perms.sh

# Never pass --computer-name, --org or --token: they also register the server with Letta Cloud.
exec letta server --listen ws://0.0.0.0:4500 --ws-auth capability-token --ws-token-file "$TOKEN_FILE"
