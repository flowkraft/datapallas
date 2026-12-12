#!/bin/sh
# The voice worker's start: LiveKit's key pair is made per install at LiveKit's first start (helpers/livekit/start.sh) into the datapallas-agora-lk-keys
# volume; the worker waits for it, takes it into its environment (the agents framework reads LIVEKIT_API_KEY and LIVEKIT_API_SECRET) and starts.
# The key to the Agora is made from the secret (src/config.ts); nothing is printed.
set -eu
KEYS=${LIVEKIT_KEYS_FILE:-/livekit-keys/livekit.env}
n=0
until [ -s "$KEYS" ]; do
  n=$((n + 1))
  if [ "$n" -gt 120 ]; then echo "voice worker: no LiveKit keys in $KEYS after 2 minutes: is the datapallas-agora-lk service running?" >&2; exit 1; fi
  sleep 1
done
set -a
. "$KEYS"
set +a
exec node src/worker/main.ts start
