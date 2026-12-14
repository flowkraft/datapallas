#!/bin/sh
# LiveKit for the Agora's voice calls (the datapallas-agora-lk service, livekit/livekit-server, an Alpine image with /bin/sh).
# Per install, at the first start: the API key pair is made here, from /dev/urandom, into the datapallas-agora-lk-keys volume (livekit.env), which only
# this service, the Agora (it signs the call tokens) and the voice worker mount. Nothing is printed and nothing is in git.
# At every start: the config is written from the environment (the compose passes the Agora's .env values):
#   LIVEKIT_NODE_IP   the address the browsers reach this machine at (a server's public IP); not set: 127.0.0.1, a desktop install
# Signalling on 7880 (the browsers: LIVEKIT_PUBLIC_URL in the Agora, else ws(s)://<the Agora's host>:7880), the media on TCP 7881 and
# on one UDP port, 7882, which every call shares (LIVEKIT_RTC_TCP_PORT, LIVEKIT_RTC_UDP_PORT), all published by the compose. TURN is
# off: the UDP port on the host is enough.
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
UDP_PORT=${LIVEKIT_RTC_UDP_PORT:-7882}
for p in "$TCP_PORT" "$UDP_PORT"; do
  case "$p" in
    ''|*[!0-9]*) echo "livekit: LIVEKIT_RTC_TCP_PORT and LIVEKIT_RTC_UDP_PORT must be port numbers" >&2; exit 1 ;;
  esac
done
# The media sockets go only on the address Docker publishes the ports to: the network of the default route (Docker
# maps the ports to the network that gives the container its gateway). This container is on two networks: LiveKit
# opens the UDP port on each address and gives the browsers both as LIVEKIT_NODE_IP:<port>, ICE keeps the first of
# the two equal candidates only, and when that one is the other network's, the browser's media reaches LiveKit on a
# socket no candidate uses: the call never connects. Which network comes first changes from one start to the next.
GW_DEV=$(ip -4 route show default 2>/dev/null | awk '{for (i = 1; i < NF; i++) if ($i == "dev") { print $(i + 1); exit }}')
MEDIA_IP=""
if [ -n "$GW_DEV" ]; then
  MEDIA_IP=$(ip -4 -o addr show dev "$GW_DEV" 2>/dev/null | awk '{split($4, a, "/"); print a[1]; exit}')
fi
IPS=""
if [ -n "$MEDIA_IP" ]; then
  IPS="  ips:
    includes:
      - $MEDIA_IP/32"
fi
CONFIG=/tmp/livekit.yaml
cat > "$CONFIG" <<YAML
port: 7880
log_level: info
rtc:
  tcp_port: $TCP_PORT
  udp_port: $UDP_PORT
  use_external_ip: false
  node_ip: $NODE_IP
$IPS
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
