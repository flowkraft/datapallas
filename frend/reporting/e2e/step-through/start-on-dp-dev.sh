#!/bin/bash
# Starts (or starts again) the step-through page on the development server, with dp-dev as it runs now:
#   bash frend/reporting/e2e/step-through/start-on-dp-dev.sh        then open /?test=D1 on its address
#   bash frend/reporting/e2e/step-through/start-on-dp-dev.sh stop
# Two containers of its own beside dp-dev's; dp-dev and its Agora are neither changed nor restarted:
#   datapallas-step-through         the page; the tests of the Canvas run in it, on dp-dev's DataPallas and Agora
#   datapallas-step-through-bench   a Docker engine of its own (Docker in Docker) with a DataPallas in it that the other
#                                   tests may empty, change and start apps on (bench.ts)
# What the bench keeps: its images (volume datapallas-step-through-docker) and its installation (…-testground, thrown away
# after every test). An image it lacks is copied in here, or pulled by the test that needs it.
set -euo pipefail
NAME=datapallas-step-through
BENCH=$NAME-bench
NETWORK=bridge_current_host_cross_containers_net
REPO=$(cd "$(dirname "$0")/../../../.." && pwd)
REPORTING="$REPO/frend/reporting"
TS_NODE="node_modules/.bin/ts-node -T --project e2e/tsconfig.e2e.json"

# Leaving a test takes back what it made: give it the time to.
docker stop -t 90 "$NAME" >/dev/null 2>&1 || true
docker rm -f "$NAME" "$BENCH" >/dev/null 2>&1 || true
[ "${1:-start}" = stop ] && exit 0

KEY=$(head -c 24 /dev/urandom | base64 | tr -dc 'a-zA-Z0-9')

# ── The bench: its engine, the images dp-dev uses, then bench.ts in a container inside it ──
docker run -d --privileged --name "$BENCH" --hostname "$BENCH" --restart unless-stopped --network "$NETWORK" \
  --memory 24g --memory-swap -1 \
  -v "$NAME-docker":/var/lib/docker -v "$NAME-testground":"$REPORTING/testground" -v dp-ci-m2:/m2:ro -v "$REPO:$REPO:ro" \
  "docker:$(docker version --format '{{.Server.Version}}')-dind" \
  dockerd --host=unix:///var/run/docker.sock --bip=10.206.255.1/24 --default-address-pool base=10.206.0.0/17,size=24 >/dev/null
inside() { docker exec -i "$BENCH" docker "$@"; }
for _ in $(seq 60); do inside version >/dev/null 2>&1 && break; sleep 1; done
inside ps -aq | xargs -r docker exec "$BENCH" docker rm -f >/dev/null

AGORA_IMAGES=$(cd "$REPO/asbl/src/main/external-resources/db-template/_apps/flowkraft/agora" && docker compose config --images)
copy_image() {
  local id
  id=$(docker image inspect -f '{{.Id}}' "$1" 2>/dev/null) || return 0
  [ "$(inside image inspect -f '{{.Id}}' "$1" 2>/dev/null)" = "$id" ] && return 0
  echo "copying $1 to the bench"
  docker save "$1" | inside load >/dev/null
}
for image in datapallas-ci datapallas-agora-fe:dev $AGORA_IMAGES; do copy_image "$image" & done
wait

# How dp-dev runs its server: the same classes and libraries (its last way, when dp-dev is not running now).
JAVA=$(docker exec datapallas-dev sh -c '
  for p in /proc/[0-9]*; do
    a=$(tr "\0" "\n" < "$p/cmdline" 2>/dev/null) || continue
    case "$a" in */bin/java*-DSERVE_WEB=true*com.flowkraft.ServerApplication) echo "$a" | tail -n +2; break ;; esac
  done' 2>/dev/null || true)
if [ -n "$JAVA" ]; then docker exec -i "$BENCH" sh -c "cat > '$REPORTING/testground/java.args'" <<< "$JAVA"; fi

inside run -d --init --name step-through-tests --restart unless-stopped --network host --shm-size=2g --ulimit core=0 \
  -v "$REPO:$REPO:ro" -v "$REPORTING/testground:$REPORTING/testground" -v /m2:/root/.m2:ro -v /var/run/docker.sock:/var/run/docker.sock \
  -w "$REPORTING" -e STEP_THROUGH_KEY="$KEY" -e STEP_THROUGH_BENCH=here -e STEP_THROUGH_SCREENS=http://datapallas-dev:14201 \
  -e E2E_CHROMIUM_EXECUTABLE=/opt/chrome-for-testing/chrome-linux64/chrome \
  datapallas-ci $TS_NODE e2e/step-through/bench.ts >/dev/null

# ── The page ──
# The command is the one of `npm run custom:step-through`, without npm in between: npm keeps the stop signal to itself.
# The repository is read-only here, and nothing of the installation is reachable: a test works through the browser alone.
docker run -d --init --name "$NAME" --restart unless-stopped --stop-timeout 90 --shm-size=1g --network "$NETWORK" \
  -v "$REPO:$REPO:ro" -w "$REPORTING" \
  -e PORTABLE_EXECUTABLE_DIR=/tmp/none -e TEST_ENV=web -e RUNNING_IN_E2E=true \
  -e E2E_CHROMIUM_EXECUTABLE=/opt/chrome-for-testing/chrome-linux64/chrome \
  -e STEP_THROUGH_DATAPALLAS=http://datapallas-dev:9090 -e STEP_THROUGH_AGORA=http://datapallas-agora-fe:3000 \
  -e STEP_THROUGH_BENCH="$BENCH:8446" -e STEP_THROUGH_KEY="$KEY" \
  -e STEP_THROUGH_ARGUS=http://datapallas-dev-argus \
  datapallas-ci $TS_NODE e2e/step-through/server.ts >/dev/null
echo "$NAME is starting: docker logs -f $NAME"
