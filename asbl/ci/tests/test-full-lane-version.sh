#!/bin/bash
# The full lane is chosen for the version of the commit asked about (asbl/ci/release-state.sh full-lane --choose with
# RELEASE_COMMIT), not for the version this checkout says. On a new version's first press the orchestrator asks at step 1's
# start, before step 1's build moves the host checkout to the pin, so the checkout still says the version before: 16.6.2's
# first press (2026-11-03) reused 16.6.1's docker-server instead of alternating to web.
# The cases run in a scratch git repository: this checkout's release-state.sh and reuse-or-rebuild.sh, and a made-up
# settings.xml (commit A says 16.6.2, commit B 16.6.3; the checkout stays on A), with a scratch release record in which
# 16.6.2 has its full lane:
#   1. RELEASE_COMMIT=B: 16.6.3's lane, alternated from 16.6.2's;
#   2. no RELEASE_COMMIT: this checkout's version, 16.6.2's lane kept (as before);
#   3. a RELEASE_COMMIT git does not know: this checkout's version (as before); the dry runs record nothing;
#   4. the SQL on nine databases (step1.sql-databases-full): 16.8.0 went out without it and is not asked for it; every
#      version after it is: missing or red refuses the sign-off and every upload and is named, green passes, a run on some of
#      the databases does not count; `record-step1 sql-databases` reads the last run's own log and verdict.
# Nothing outside the scratch folder is read or written. Takes a few seconds.
# Callers: a person or an agent, after changing how release-state.sh reads a version.
#   bash asbl/ci/tests/test-full-lane-version.sh
# Prints PASS or FAIL per case; exit 0 when every case passes, 1 otherwise.
set -uo pipefail
cd "$(dirname "$0")/../../.." || exit 2
SCRATCH=$(mktemp -d "${TMPDIR:-/tmp}/test-full-lane-version.XXXXXX") || exit 2
trap 'rm -rf "$SCRATCH"' EXIT
FAILED=0
check() {  # check <what> <command...>: PASS when the command succeeds
  local what="$1"; shift
  if "$@"; then echo "PASS  $what"; else echo "FAIL  $what"; FAILED=1; fi
}
contains() {  # contains <expected text> <output>
  [[ "$2" == *"$1"* ]] && return 0
  echo "      expected: $1"; echo "      got: $2"; return 1
}

SETTINGS=bkend/reporting/src/main/external-resources/template/config/burst/settings.xml
REPO="$SCRATCH/repo"
mkdir -p "$REPO/asbl/ci" "$REPO/$(dirname "$SETTINGS")"
cp asbl/ci/release-state.sh asbl/ci/reuse-or-rebuild.sh "$REPO/asbl/ci/"
in_repo() { git -C "$REPO" -c user.name=test -c user.email=test@example.invalid "$@"; }
in_repo init -q
echo '<settings><version>16.6.2</version></settings>' > "$REPO/$SETTINGS"
in_repo add -A && in_repo commit -q -m 'version 16.6.2'
A=$(in_repo rev-parse HEAD)
echo '<settings><version>16.6.3</version></settings>' > "$REPO/$SETTINGS"
in_repo commit -q -am 'version 16.6.3'
B=$(in_repo rev-parse HEAD)
in_repo checkout -q "$A"

export RELEASE_STATE_DIR="$SCRATCH/state" LOG_DIR="$SCRATCH/logs"
mkdir -p "$RELEASE_STATE_DIR" "$LOG_DIR"
STATE="bash $REPO/asbl/ci/release-state.sh"
RELEASE_COMMIT="$A" $STATE full-lane --choose >/dev/null 2>&1   # 16.6.2's full lane, drawn (no earlier record)
LANE_A=$(sed -n 's/^lane=//p' "$RELEASE_STATE_DIR/full-e2e/16.6.2" 2>/dev/null)
case "$LANE_A" in
  web) OTHER=docker-server ;;
  docker-server) OTHER=web ;;
  *) echo "FAIL  setup: no full lane recorded for 16.6.2"; exit 1 ;;
esac

echo "---- 1. RELEASE_COMMIT on the next version, this checkout still on the one before ----"
out=$(RELEASE_COMMIT="$B" DRY_RUN=yes $STATE full-lane --choose 2>&1)
check "16.6.3's lane, alternated from 16.6.2's $LANE_A" \
  contains "FULL_LANE=$OTHER version=16.6.3: dry run: would choose $OTHER (alternated: previous 16.6.2 $LANE_A)" "$out"
check "  and step 1 of 16.6.3 needs that lane" contains "step 1 of 16.6.3 needs: $OTHER-full docker-server-auth" "$out"

echo "---- 2. no RELEASE_COMMIT: this checkout's version, as before ----"
out=$(DRY_RUN=yes $STATE full-lane --choose 2>&1)
check "16.6.2's recorded lane, kept" contains "FULL_LANE=$LANE_A version=16.6.2: the full set of this release runs on $LANE_A" "$out"

echo "---- 3. a RELEASE_COMMIT git does not know: this checkout's version, as before ----"
out=$(RELEASE_COMMIT=0123456789abcdef DRY_RUN=yes $STATE full-lane --choose 2>&1)
check "16.6.2's recorded lane, kept" contains "FULL_LANE=$LANE_A version=16.6.2:" "$out"
check "the dry runs recorded nothing for 16.6.3" test ! -e "$RELEASE_STATE_DIR/full-e2e/16.6.3"

echo "---- 4. the nine databases: asked of every version after 16.8.0 ----"
at_version() {  # at_version <version>: a commit of that version, a release record with its two e2e lanes green
  echo "<settings><version>$1</version></settings>" > "$REPO/$SETTINGS"
  in_repo commit -q -am "version $1"; P=$(in_repo rev-parse HEAD)
  export RELEASE_STATE_DIR="$SCRATCH/state-$1" RELEASE_COMMIT="$P"; mkdir -p "$RELEASE_STATE_DIR"
  $STATE full-lane --choose >/dev/null 2>&1
  $STATE record "step1.$(sed -n 's/^lane=//p' "$RELEASE_STATE_DIR/full-e2e/$1")-full" PASS >/dev/null
  $STATE record step1.docker-server-auth PASS >/dev/null
}
sign_off() { DRY_RUN=yes $STATE step1-guard 2>&1; }      # what the sign-off and steps 2 and 3 ask
upload()   { DRY_RUN=yes $STATE require step1 2>&1; }    # what every upload asks
refused() {  # refused <what it must name>: the sign-off and the upload both refuse
  local out rc; out=$(sign_off); rc=$?
  [ "$rc" != 0 ] && contains "$1" "$out" || return 1
  out=$(upload); rc=$?
  [ "$rc" != 0 ] && contains "step1.sql-databases-full" "$out"
}
passes() { sign_off >/dev/null && upload >/dev/null; }
at_version 16.8.0
check "16.8.0, which is out: green with its two e2e lanes" passes
for v in 16.8.1 16.9.0 17.0.0; do
  at_version "$v"
  check "$v: no verdict of the nine databases: refused, and named" refused "sql-databases-full missing"
done
check "  and how to run them alone is said" contains "E2E_TARGET=sql-databases bash asbl/ci/jenkins/release-step1.sh" "$(sign_off)"
$STATE record step1.sql-databases-full FAIL >/dev/null
check "  red: refused, and named" refused "sql-databases-full red"
$STATE record step1.sql-databases-targeted PASS >/dev/null
check "  a green run on some of the databases beside it: refused still" refused "sql-databases-full red"
$STATE record step1.sql-databases-full PASS >/dev/null
check "  green: both pass" passes
# the verdict out of the run's own log: the last one of sql-databases, never the last e2e run's
sql_log() {  # sql_log <commit> <pipeline result>
  printf 'SQL_DATABASES_COMMIT=%s\nPIPELINE_RESULT=%s  2026-01-01T00:00:00Z\n' "$1" "$2" > "$LOG_DIR/a-sql-databases.log"
  ln -sfn "$LOG_DIR/a-sql-databases.log" "$LOG_DIR/sql-databases-latest.log"
}
printf 'E2E_COMMIT=%s\nPIPELINE_RESULT=SUCCESS  2026-01-01T00:00:00Z\n' "$P" > "$LOG_DIR/an-e2e.log"; ln -sfn "$LOG_DIR/an-e2e.log" "$LOG_DIR/latest.log"
sql_log "${P:0:8}" FAILED
out=$($STATE record-step1 sql-databases 1 2>&1)
check "record-step1 sql-databases: a red run on this commit is recorded red, beside a green e2e run" refused "sql-databases-full red"
E2E_SPEC="db2" $STATE record-step1 sql-databases 0 >/dev/null 2>&1
check "  a green one on some of the databases: refused still" refused "sql-databases-full red"
sql_log "${P:0:8}" SUCCESS
out=$($STATE record-step1 sql-databases 0 2>&1)
check "  a green one passes" passes

echo "---- 5. sql-databases.sh verdict: green only with every database asked for ----"
line() { printf '%-13s %s hint checks, 0 failed | 130 Agora cases, %s failed | 3 own-rows checks, 0 failed | 9 s\n' "$1" 86 "$2"; }
verdict() { bash asbl/ci/sql-databases.sh verdict "$SCRATCH/run.log" "$@" 2>&1; }
{ line sqlite 0; line db2 0; } > "$SCRATCH/run.log"
check "all green" contains "asked=2 green=2 maven_rc=0" "$(verdict 0 sqlite db2)"
check "  exit 0" bash -c 'bash asbl/ci/sql-databases.sh verdict "$1" 0 sqlite db2 >/dev/null' _ "$SCRATCH/run.log"
not_green() { local want="$1" out rc; shift; out=$(verdict "$@"); rc=$?; [ "$rc" != 0 ] && contains "$want" "$out"; }
check "one without a line did not run: red, named" not_green "asked=3 green=2 red=oracle" 0 sqlite oracle db2
check "Maven red: red, though each line is green" not_green "asked=2 green=2 maven_rc=1" 1 sqlite db2
{ line sqlite 0; line db2 20; } > "$SCRATCH/run.log"
check "20 failed on one: red, named" not_green "asked=2 green=1 red=db2" 1 sqlite db2

[ "$FAILED" = 0 ] && { echo "ALL PASS  test-full-lane-version"; exit 0; }
echo "SOME FAILED  test-full-lane-version"; exit 1
