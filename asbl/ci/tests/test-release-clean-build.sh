#!/bin/bash
# dp-ci.sh RELEASE_CLEAN_BUILD: a release's build makes its Docker images clean (owner, 2026-12-10: "a release must always
# be generated from clean scratch not from cached docker images"), test runs keep the cache. The cases:
#   1. release_base_images_pull on the repo's Dockerfile: every FROM image pulled (maven, node, eclipse-temurin), never a
#      stage name (maven-deps); a FROM with a variable fails, nothing pulled;
#   2. app_pinned_images_build: `docker compose build --pull --no-cache -q` with clean, `-q` alone without (a test run);
#   3. agora_images: clean when RELEASE_CLEAN_BUILD=yes, not otherwise;
#   4. assemble: the base images pulled before the assembler only when RELEASE_CLEAN_BUILD=yes;
#   5. build-if-needed's is_built: under RELEASE_PIN only a build whose log says BUILD_CLEAN=yes counts; without it any;
#   6. the launcher: a build under RELEASE_PIN sets RELEASE_CLEAN_BUILD=yes and passes it into the container; another task
#      never; the build pipeline prints BUILD_CLEAN=yes after agora_images.
# The functions are read from dp-ci.sh and run with stubs: no Docker, no Maven. Takes a second.
# Callers: a person or an agent, from the shell, after changing how a build makes its images.
#   bash asbl/ci/tests/test-release-clean-build.sh
# Prints PASS or FAIL per case; exit 0 when every case passes, 1 otherwise.
set -uo pipefail
cd "$(dirname "$0")/../../.." || exit 2
DP_CI="${DP_CI:-asbl/ci/dp-ci.sh}"
SCRATCH=$(mktemp -d "${TMPDIR:-/tmp}/test-release-clean-build.XXXXXX") || exit 2
trap 'rm -rf "$SCRATCH"' EXIT
FAILED_CASES=0
check() {  # check <what> <command...>: PASS when the command succeeds
  local what="$1"; shift
  if "$@"; then echo "PASS  $what"; else echo "FAIL  $what"; FAILED_CASES=$((FAILED_CASES + 1)); fi
}
function_from_dp_ci() {  # function_from_dp_ci <name> [indent]: a function of dp-ci.sh as text, top-level or nested
  local ind="${2:-}" start end
  start=$(grep -n -m1 "^$ind$1() {" "$DP_CI" | cut -d: -f1)
  [ -n "$start" ] || { echo "echo 'no function $1 in $DP_CI'; false"; return 1; }
  for end in $(awk -v s="$start" -v c="$ind}" 'NR > s && $0 == c {print NR}' "$DP_CI"); do
    sed -n "${start},${end}p" "$DP_CI" | bash -n 2>/dev/null && { sed -n "${start},${end}p" "$DP_CI"; return 0; }
  done
  return 1
}
eval "$(function_from_dp_ci app_pinned_images_build)"
for f in release_base_images_pull assemble agora_images is_built; do eval "$(function_from_dp_ci "$f" '  ')"; done

CALLS="$SCRATCH/calls"
docker() {
  case "$1 ${2:-}" in
    "image inspect") [ "${IMAGE_PRESENT:-yes}" = yes ] ;;
    "pull "*) echo "docker $*" >> "$CALLS" ;;
    "compose build") echo "docker $*" >> "$CALLS" ;;
    *) echo "docker $*" >> "$CALLS" ;;
  esac
}
mvn() { echo "mvn $*" >> "$CALLS"; }
timeout() { shift; "$@"; }   # the compose build runs under timeout: the stub docker, not the real one
image_package_check() { return 0; }
app_built_images() { printf 'ui-startpage flowkraft/datapallas-agora:9.9.9-ui-startpage\ndatapallas-agora-kp flowkraft/datapallas-agora:9.9.9-kp\n'; }
app_sources_key() { echo abc; }

echo "---- 1. the base images of the repo's Dockerfile ----"
: > "$CALLS"
out=$(release_base_images_pull Dockerfile 2>&1); rc=$?
want=$(awk 'toupper($1)=="FROM" && $2 != "maven-deps" {print "docker pull -q " $2}' Dockerfile)
check "exit 0" [ "$rc" = 0 ]
check "each FROM image pulled, no stage name (got: $(tr '\n' '|' < "$CALLS"))" [ "$(cat "$CALLS")" = "$want" ]
check "  maven-deps never pulled" bash -c '! grep -q "pull -q maven-deps" "$0"' "$CALLS"
check "  says what it pulled" grep -q '^BASE_IMAGES_PULLED=maven:' <<< "$out"
printf 'ARG V=1\nFROM node:${V}-alpine AS a\nFROM a\n' > "$SCRATCH/Dockerfile.var"
: > "$CALLS"
release_base_images_pull "$SCRATCH/Dockerfile.var" > "$SCRATCH/out" 2>&1; rc=$?
check "a FROM with a variable: exit 1, nothing pulled" [ "$rc:$(wc -l < "$CALLS")" = "1:0" ]

echo "---- 2. app_pinned_images_build ----"
mkdir -p "$SCRATCH/agora"
: > "$CALLS"
app_pinned_images_build "$SCRATCH/agora" "why" all clean > "$SCRATCH/out" 2>&1
check "clean: --pull --no-cache (got: $(cat "$CALLS"))" [ "$(cat "$CALLS")" = "docker compose build --pull --no-cache -q ui-startpage datapallas-agora-kp" ]
check "  APP_IMAGE_BUILT says clean" grep -q 'APP_IMAGE_BUILT=.*clean: base images pulled, no layer cache' "$SCRATCH/out"
: > "$CALLS"
app_pinned_images_build "$SCRATCH/agora" "why" all > "$SCRATCH/out" 2>&1
check "a test run: the layer cache (got: $(cat "$CALLS"))" [ "$(cat "$CALLS")" = "docker compose build -q ui-startpage datapallas-agora-kp" ]
# another app's named image (a seed's _custom/overrides: billing-portal-bkend:latest, no Dockerfile where it sits)
app_built_images() { printf 'datapallas-agora-kp flowkraft/datapallas-agora:9.9.9-kp\nbilling-portal-bkend billing-portal-bkend:latest\nplay bkend-boot-groovy-playground:latest\n'; }
for mode in all missing; do
  : > "$CALLS"
  IMAGE_PRESENT=no app_pinned_images_build "$SCRATCH/agora" "why" "$([ "$mode" = all ] && echo all)" > "$SCRATCH/out" 2>&1; rc=$?
  check "only the Agora's images, $mode: exit 0, the others left to compose at the app's start (got: rc $rc $(cat "$CALLS"))" [ "$rc:$(cat "$CALLS")" = "0:docker compose build -q datapallas-agora-kp" ]
done
: > "$CALLS"
app_built_images() { printf 'billing-portal-bkend billing-portal-bkend:latest\n'; }
IMAGE_PRESENT=no app_pinned_images_build "$SCRATCH/agora" "why" > "$SCRATCH/out" 2>&1; rc=$?
check "no Agora image: exit 0, nothing built, nothing said (got: rc $rc $(cat "$CALLS") $(cat "$SCRATCH/out"))" [ "$rc:$(cat "$CALLS")$(cat "$SCRATCH/out")" = "0:" ]
app_built_images() { printf 'ui-startpage flowkraft/datapallas-agora:9.9.9-ui-startpage\ndatapallas-agora-kp flowkraft/datapallas-agora:9.9.9-kp\n'; }

echo "---- 3. agora_images ----"
mkdir -p "$SCRATCH/repo/asbl/target/package/verified-docker/DataPallas/_apps/flowkraft/agora"
touch "$SCRATCH/repo/asbl/target/package/verified-docker/DataPallas/_apps/flowkraft/agora/docker-compose.yml"
LOG_DIR="$SCRATCH/logs" SHA=abc1234
( cd "$SCRATCH/repo" && : > "$CALLS" && RELEASE_CLEAN_BUILD=yes agora_images > "$SCRATCH/out" 2>&1 )
check "RELEASE_CLEAN_BUILD=yes: --pull --no-cache" grep -q -- '--pull --no-cache' "$CALLS"
( cd "$SCRATCH/repo" && : > "$CALLS" && RELEASE_CLEAN_BUILD= agora_images > "$SCRATCH/out" 2>&1 )
check "empty: no --pull" bash -c '! grep -q -- "--pull" "$0"' "$CALLS"

echo "---- 4. assemble ----"
: > "$CALLS"; RELEASE_CLEAN_BUILD=yes assemble > "$SCRATCH/out" 2>&1
check "RELEASE_CLEAN_BUILD=yes: the pulls first, then the assembler (got: $(cut -c1-20 "$CALLS" | tr '\n' '|'))" \
  bash -c 'head -1 "$0" | grep -q "^docker pull" && tail -1 "$0" | grep -q "^mvn .*assembleDataPallasServerLinux"' "$CALLS"
: > "$CALLS"; RELEASE_CLEAN_BUILD= assemble > "$SCRATCH/out" 2>&1
check "a test run: no pull" bash -c '! grep -q "docker pull" "$0"' "$CALLS"

echo "---- 5. is_built ----"
mkdir -p "$SCRATCH/logs" "$SCRATCH/repo/asbl/dist"; echo zip > "$SCRATCH/repo/asbl/dist/datapallas-server-docker.zip"
SERVER_IMAGE_REPO=flowkraft/datapallas-server
newest_build() { echo "16.7.3-abc1234 20261210T010000Z-build-abc1234.log"; }
printf 'IMAGE_TAG=16.7.3-abc1234\nPIPELINE_RESULT=SUCCESS\n' > "$SCRATCH/logs/20261210T010000Z-build-abc1234.log"
in_repo() { ( cd "$SCRATCH/repo" && "$@" ); }
check "a test run (no RELEASE_PIN): a build of the commit counts" in_repo env -u RELEASE_PIN bash -c "$(declare -f is_built newest_build docker); LOG_DIR='$LOG_DIR' SHA=abc1234 SERVER_IMAGE_REPO=x is_built"
check "a release (RELEASE_PIN): a build with no BUILD_CLEAN=yes does not count" \
  bash -c '! ( cd "$0" && RELEASE_PIN=abc1234 bash -c "$1; LOG_DIR=$2 SHA=abc1234 SERVER_IMAGE_REPO=x is_built" )' "$SCRATCH/repo" "$(declare -f is_built newest_build docker)" "$LOG_DIR"
printf 'BUILD_CLEAN=yes (a release)\n' >> "$SCRATCH/logs/20261210T010000Z-build-abc1234.log"
check "a release (RELEASE_PIN): a build whose log says BUILD_CLEAN=yes counts" \
  in_repo env RELEASE_PIN=abc1234 bash -c "$(declare -f is_built newest_build docker); LOG_DIR='$LOG_DIR' SHA=abc1234 SERVER_IMAGE_REPO=x is_built"

echo "---- 6. the launcher and the pipeline ----"
launch=$(awk '/^# a release.s build is clean \(RELEASE_CLEAN_BUILD, above\)/,/^fi$/' "$DP_CI")
run_launch() { ( TASK=$1 RELEASE_PIN=$2 RELEASE_CLEAN_BUILD=$3; eval "$launch" >/dev/null; echo "${RELEASE_CLEAN_BUILD:-}" ); }
check "build under RELEASE_PIN: yes" [ "$(run_launch build abc '')" = yes ]
check "build by hand with RELEASE_CLEAN_BUILD=yes: yes" [ "$(run_launch build '' yes)" = yes ]
check "build, no pin, not asked (a test run): empty" [ -z "$(run_launch build '' '')" ]
check "e2e under RELEASE_PIN (a lane): empty" [ -z "$(run_launch e2e abc yes)" ]
check "the container gets RELEASE_CLEAN_BUILD" grep -q -- '-e RELEASE_CLEAN_BUILD="${RELEASE_CLEAN_BUILD:-}"' "$DP_CI"
check "the pipeline says BUILD_CLEAN=yes after step 8 agora_images" \
  bash -c 'awk "/step 8 agora_images/{f=1} f && /echo \"BUILD_CLEAN=yes/{print; exit}" "$0" | grep -q BUILD_CLEAN' "$DP_CI"

echo
if [ "$FAILED_CASES" -eq 0 ]; then echo "ALL PASS"; exit 0; else echo "$FAILED_CASES FAILED"; exit 1; fi
