#!/bin/sh
# Starts the Agora's Letta Code App Server. Runs as root through the official entrypoint (cron, then this script).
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

# The key Letta Code holds: the key-proxy swaps it for the real one. It starts with "sk-" like an API key: Letta Code takes an OpenAI
# key without it for a ChatGPT sign-in and then sends less (helpers/key-proxy/server.js PLACEHOLDER).
PLACEHOLDER="${LETTA_LLM_PLACEHOLDER_KEY:-sk-key-proxy-adds-the-real-key}"

# Each account the Agora connects is Letta Code's own provider at the provider's own address: its catalog of models, thinking
# levels, pictures, caching, as without the hub. Those addresses lead to the key-proxy in this container's network (compose:
# extra_hosts), which puts the real key in place of this placeholder (helpers/key-proxy/README.md). The hub offers only the models of
# the accounts it connected. One provider Letta Code does not know (a newer version) leaves the others working.
for provider in opencode-go openrouter openai anthropic gemini zai; do
  letta connect "$provider" --api-key "$PLACEHOLDER" --backend local || echo "start.sh: letta connect $provider failed"
done

# Other (OpenAI-compatible) and the agents' own GPU: one openai-compatible provider at the key-proxy's llm service.
letta connect openai-compatible \
  --base-url "${LETTA_LLM_BASE_URL:-http://127.0.0.1:8080/llm}" \
  --api-key "$PLACEHOLDER" \
  --backend local

# An installation updated from a version before the offices: the old agents-output-artifacts/<agent>/ into the offices, once.
sh /usr/local/bin/move-old-artifacts.sh || true

# Letta Code's data private, each agent's own folders its own, group agents on the installation (patches/README.md).
sh /patches/agent-perms.sh

# Letta Code trusts the key-proxy's own CA (this installation's, made by the proxy at its first start, kept in its volume) for the
# providers' addresses. Letta Code never starts without it: this container runs in the key-proxy's network (compose: network_mode),
# so the proxy is up first and this waits seconds at most; without the key-proxy no model call can work anyway. The certificate is
# public (readable by all: an agent's own node command does not warn); the CA's key never leaves the key-proxy's container.
CA_FILE=/usr/local/share/key-proxy/ca.pem
mkdir -p "$(dirname "$CA_FILE")"
waited=0
until curl -fsS --max-time 5 http://127.0.0.1:8080/-/ca.pem -o "$CA_FILE.tmp" 2>/dev/null && grep -q "BEGIN CERTIFICATE" "$CA_FILE.tmp"; do
  if [ $((waited % 30)) -eq 0 ]; then echo "start.sh: waiting for the key-proxy's CA (http://127.0.0.1:8080/-/ca.pem); the key-proxy's log says why it does not answer (stopped after this container was stopped a while and started alone: start the stack again, docker compose up -d)"; fi
  waited=$((waited + 2))
  sleep 2
done
chmod 0644 "$CA_FILE.tmp"
mv "$CA_FILE.tmp" "$CA_FILE"
# a CA set for this container before (NODE_EXTRA_CA_CERTS in the compose) stays trusted too
if [ -n "${NODE_EXTRA_CA_CERTS:-}" ] && [ "$NODE_EXTRA_CA_CERTS" != "$CA_FILE" ] && [ -r "$NODE_EXTRA_CA_CERTS" ]; then cat "$NODE_EXTRA_CA_CERTS" >> "$CA_FILE"; fi
export NODE_EXTRA_CA_CERTS="$CA_FILE"

# This container runs in the key-proxy's network namespace (compose: network_mode: service:datapallas-agora-kp), which lives as long as the
# key-proxy's container. A crash of this container is nothing to it: Docker starts this one again in the same namespace. But when the
# key-proxy's container itself is started again (stopped by hand, a Docker update), Docker gives it a new namespace and this container
# stays in the old one with its loopback only: nobody reaches Letta Code and it reaches no provider. Then Letta Code is ended, so
# Docker starts this container again, in the new namespace (compose: init: true, so Letta Code is not PID 1 and can be ended). Three
# checks in a row (6 s) without any other network interface; started without one (no network at all): not watched.
others() { awk -F: 'NR > 2 { gsub(/ /, "", $1); if ($1 != "lo") found = 1 } END { exit !found }' /proc/net/dev; }
watch_namespace() {
  others || return 0
  misses=0
  while sleep 2; do
    if others; then misses=0; else misses=$((misses + 1)); fi
    if [ "$misses" -ge 3 ]; then
      echo "start.sh: the key-proxy's network is gone (its container was started again); ending Letta Code, so Docker starts this container again in the new one"
      kill -TERM "$1" 2>/dev/null; sleep 20; kill -KILL "$1" 2>/dev/null
      return 0
    fi
  done
}
watch_namespace $$ &

# Never pass --computer-name, --org or --token: they also register the server with Letta Cloud.
exec letta server --listen ws://0.0.0.0:4500 --ws-auth capability-token --ws-token-file "$TOKEN_FILE"
