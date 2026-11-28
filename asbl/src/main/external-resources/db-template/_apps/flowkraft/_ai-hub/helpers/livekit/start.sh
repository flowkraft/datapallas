#!/bin/sh
# LiveKit for the AI Hub's voice calls (the livekit service, livekit/livekit-server, an Alpine image with /bin/sh).
# Per install, at the first start: the API key pair is made here, from /dev/urandom, into the livekit-keys volume (livekit.env), which only
# this service, the AI Hub (it signs the call tokens) and the voice worker mount. Nothing is printed and nothing is in git.
# At every start: the config is written from the environment (the compose passes the AI Hub's .env values):
#   LIVEKIT_NODE_IP   the address the browsers reach this machine at (a server's public IP); not set: 127.0.0.1, a desktop install
# Signalling on 7880 (the browsers: LIVEKIT_PUBLIC_URL in the AI Hub, else ws(s)://<the AI Hub's host>:7880), the media on TCP 7881 and
# UDP 50000-50100 (LIVEKIT_RTC_TCP_PORT, LIVEKIT_RTC_UDP_START, LIVEKIT_RTC_UDP_END), all published by the compose. TURN is off: the
# UDP range on the host is enough.
set -eu
DIR=${LIVEKIT_KEYS_DIR:-/livekit-keys}
KEYS="$DIR/livekit.env"
umask 022
mkdir -p "$DIR"
if [ ! -s "$KEYS" ]; then
  hex() { head -c "$1" /dev/urandom | od -An -tx1 | tr -d ' \n'; }
  printf 'LIVEKIT_API_KEY=API%s\nLIVEKIT_API_SECRET=%s\n' "$(hex 8)" "$(hex 32)" > "$KEYS.tmp"
  mv "$KEYS.tmp" "$KEYS"
  echo "livekit: a new key pair was made for this install"
fi
. "$KEYS"
NODE_IP=${LIVEKIT_NODE_IP:-127.0.0.1}
case "$NODE_IP" in
  *[!0-9a-fA-F.:]*) echo "livekit: LIVEKIT_NODE_IP is not an IP address" >&2; exit 1 ;;
esac
TCP_PORT=${LIVEKIT_RTC_TCP_PORT:-7881}
UDP_START=${LIVEKIT_RTC_UDP_START:-50000}
UDP_END=${LIVEKIT_RTC_UDP_END:-50100}
for p in "$TCP_PORT" "$UDP_START" "$UDP_END"; do
  case "$p" in
    ''|*[!0-9]*) echo "livekit: LIVEKIT_RTC_TCP_PORT, LIVEKIT_RTC_UDP_START and LIVEKIT_RTC_UDP_END must be port numbers" >&2; exit 1 ;;
  esac
done
[ "$UDP_START" -le "$UDP_END" ] || { echo "livekit: LIVEKIT_RTC_UDP_START is above LIVEKIT_RTC_UDP_END" >&2; exit 1; }
CONFIG=/tmp/livekit.yaml
cat > "$CONFIG" <<YAML
port: 7880
log_level: info
rtc:
  tcp_port: $TCP_PORT
  port_range_start: $UDP_START
  port_range_end: $UDP_END
  use_external_ip: false
  node_ip: $NODE_IP
room:
  empty_timeout: 300
  departure_timeout: 20
turn:
  enabled: false
YAML
LIVEKIT_KEYS="$LIVEKIT_API_KEY: $LIVEKIT_API_SECRET"
export LIVEKIT_KEYS
unset LIVEKIT_API_KEY LIVEKIT_API_SECRET
exec /livekit-server --config "$CONFIG"
