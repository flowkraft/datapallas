#!/bin/bash
# Step 4 inside the Docker release's MODE=public (release 16.8.0; owner, 2026-12-17: "it would simply run with every
# release without anything having to approve or manually run"): asbl/ci/jenkins/release-docker.sh, MODE=public UPLOAD=yes,
# installs the release on demo.datapallas.com once its copy passed. The cases:
#   1. the copy passes: release-demos.sh runs once, with DEMO=demo.datapallas.com RESET_DEMO_DATA=yes DRY_RUN=no, after the
#      copy; DOCKER_RELEASE_DEMO PASS; the run ends 0;
#   2. the copy fails: the demo is never touched; public=FAIL; the run ends non-zero;
#   3. the copy passes and the demo fails: public=PASS stays, one DOCKER_RELEASE_DEMO FAIL line says the release is public
#      and names the step 4 job; the run ends non-zero (DOCKER_RELEASE=FAILED), so it is seen;
#   4. DRY_RUN=yes: the copy is asked for a dry run, the demo script never runs, a line says what the demo would get;
#   5. MODE=public with UPLOAD=no: refused at once, the demo never runs.
# release-docker.sh runs in a sandbox: a scratch git repository with this checkout's release-docker.sh, marks.sh and
# win-vm.sh, and stubs at the paths it calls (dp-ci.sh, release-state.sh, release-publish.sh, release-demos.sh) that record
# their calls. Nothing is built, copied, published or installed. Takes a few seconds.
# Callers: a person or an agent, from the shell, after changing MODE=public or the public demo's install.
#   bash asbl/ci/tests/test-public-installs-demo.sh
# Prints PASS or FAIL per check; exit 0 when every check passes, 1 otherwise.
set -uo pipefail
cd "$(dirname "$0")/../../.." || exit 2
REPO_ROOT=$PWD
SCRATCH=$(mktemp -d "${TMPDIR:-/tmp}/test-public-installs-demo.XXXXXX") || exit 2
trap 'rm -rf "$SCRATCH"' EXIT
FAILED=0
check() {  # check <what> <command...>: PASS when the command succeeds
  local what="$1"; shift
  if "$@"; then echo "PASS  $what"; else echo "FAIL  $what"; FAILED=$((FAILED + 1)); fi
}
has() {  # has <text> <text to search>
  case "$2" in *"$1"*) return 0 ;; esac
  printf '      no "%s" in:\n%s\n' "$1" "$(printf '%s\n' "$2" | sed 's/^/        /' | tail -15)"; return 1
}
lacks() {  # lacks <text> <text to search>
  case "$2" in *"$1"*) printf '      "%s" found in:\n%s\n' "$1" "$(printf '%s\n' "$2" | grep -F -- "$1" | sed 's/^/        /' | head -5)"; return 1 ;; esac
}

# ---- the sandbox: the real release-docker.sh, stubs for everything it calls ----
BOX="$SCRATCH/repo"
mkdir -p "$BOX/asbl/ci/jenkins" "$SCRATCH/logs"
cp asbl/ci/jenkins/release-docker.sh "$BOX/asbl/ci/jenkins/"
cp asbl/ci/marks.sh asbl/ci/win-vm.sh "$BOX/asbl/ci/"
export CALLS="$SCRATCH/calls.log"
stub() {  # stub <path in the sandbox> <body>: a script that records its call, its settings, then runs the body
  printf '#!/bin/bash\necho "%s $* DRY_RUN=${DRY_RUN:-} DEMO=${DEMO:-} RESET_DEMO_DATA=${RESET_DEMO_DATA:-}" >> "$CALLS"\n%s\n' \
    "${1##*/}" "$2" > "$BOX/$1"
}
stub asbl/ci/dp-ci.sh 'exit 0'
stub asbl/ci/release-state.sh 'case "$1" in
  version-check) echo "RELEASE_VERSION=16.8.0 (settings.xml of origin/main; the released docker version is 16.7.6)"; exit 0 ;;
  rehearsed) echo "REHEARSED 1111111111111111111111111111111111111111 2026-12-17T12:00:00Z"; exit 0 ;;
  *) exit 0 ;;
esac'
stub asbl/ci/release-publish.sh 'case "$1" in
  publish) echo "RELEASE_PUBLIC stub"; exit "${STUB_PUBLISH_RC:-0}" ;;
  *) exit 0 ;;
esac'
stub asbl/ci/jenkins/release-demos.sh 'echo "DEMOS_RESULT=stub"; exit "${STUB_DEMO_RC:-0}"'
git -C "$BOX" init -q && git -C "$BOX" add -A &&
  git -C "$BOX" -c user.name=test -c user.email=test@invalid commit -q -m "sandbox" || { echo "FAIL  the sandbox"; exit 1; }

run() {  # run <env...>: release-docker.sh MODE=public in the sandbox; its output in OUT, its exit code in RC
  : > "$CALLS"
  OUT=$(cd "$BOX" && env LOG_DIR="$SCRATCH/logs" MODE=public UPLOAD=yes DRY_RUN=no "$@" bash asbl/ci/jenkins/release-docker.sh 2>&1)
  RC=$?
  CALLED=$(cat "$CALLS")
}
demo_calls() { grep -c '^release-demos.sh' "$CALLS"; }

# 1. the copy passes: the demo installs the release, after the copy, with the owner's settings
run
check "1. the copy passes: the run ends 0" [ "$RC" = 0 ]
check "1. public=PASS" has "public=PASS" "$OUT"
check "1. release-demos.sh runs once" [ "$(demo_calls)" = 1 ]
check "1. with DEMO=demo.datapallas.com RESET_DEMO_DATA=yes DRY_RUN=no" \
  has "release-demos.sh  DRY_RUN=no DEMO=demo.datapallas.com RESET_DEMO_DATA=yes" "$CALLED"
check "1. after the copy" [ "$(grep -n '^release-publish.sh publish' "$CALLS" | cut -d: -f1)" -lt "$(grep -n '^release-demos.sh' "$CALLS" | cut -d: -f1)" ]
check "1. DOCKER_RELEASE_DEMO PASS" has "DOCKER_RELEASE_DEMO PASS version=16.8.0" "$OUT"
check "1. DOCKER_RELEASE=SUCCESS" has "DOCKER_RELEASE=SUCCESS" "$OUT"

# 2. the copy fails: the demo is never touched
run STUB_PUBLISH_RC=1
check "2. the copy fails: the run ends non-zero" [ "$RC" != 0 ]
check "2. public=FAIL" has "public=FAIL" "$OUT"
check "2. release-demos.sh never runs" [ "$(demo_calls)" = 0 ]

# 3. the copy passes, the demo fails: the release stays public, the run ends red with one line saying so
run STUB_DEMO_RC=1
check "3. the demo fails: the run ends non-zero" [ "$RC" != 0 ]
check "3. public=PASS stays" has "public=PASS" "$OUT"
check "3. one line: the release is public, only the demo failed, the step 4 job named" \
  has "DOCKER_RELEASE_DEMO FAIL version=16.8.0: the release IS public" "$OUT"
check "3. it names the job to run again" has "dp-ci-release-step4-demo-public" "$(printf '%s\n' "$OUT" | grep '^DOCKER_RELEASE_DEMO FAIL')"
check "3. DOCKER_RELEASE=FAILED" has "DOCKER_RELEASE=FAILED" "$OUT"

# 4. a dry run: the copy is a dry run, the demo script never runs
run DRY_RUN=yes
check "4. a dry run ends 0" [ "$RC" = 0 ]
check "4. the copy is asked for a dry run" has "release-publish.sh publish docker 16.8.0 1111111111111111111111111111111111111111 DRY_RUN=yes" "$CALLED"
check "4. release-demos.sh never runs" [ "$(demo_calls)" = 0 ]
check "4. it says what the demo would get" has "dry run: would install 16.8.0 on demo.datapallas.com" "$OUT"

# 5. MODE=public without UPLOAD=yes: refused, nothing run
run UPLOAD=no
check "5. UPLOAD=no: refused" has "REFUSED: MODE=public publishes" "$OUT"
check "5. release-demos.sh never runs" [ "$(demo_calls)" = 0 ]
check "5. nothing copied" lacks "release-publish.sh publish" "$CALLED"

echo ""
if [ "$FAILED" = 0 ]; then echo "TEST_PUBLIC_INSTALLS_DEMO PASS"; exit 0; fi
echo "TEST_PUBLIC_INSTALLS_DEMO FAIL ($FAILED checks)"; exit 1
