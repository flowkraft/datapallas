#!/bin/bash
# asbl/ci/release-tours.py: the tours of a release brought together from the folders its e2e runs left. The cases:
#   1. a full set in one log: every tour and the pictures it names, in the release's kept folder; what a failed try left is not taken;
#   2. in two runners: the tours of both; the set stays when those runs' folders are gone, and is taken as it is;
#   3. refused, all of it named, nothing written: a tour missing, a picture missing, a test red;
#   4. a test red in the full set and green alone since: its re-run's tour; red again since: refused;
#   5. recorded on an earlier commit: taken when a fix since is elsewhere in the product, refused when the Canvas changed.
# In a scratch folder: a git repository with this checkout's release-tours.py, a release record and logs made up here. A few seconds.
# Callers: a person or an agent, from the shell, after changing release-tours.py.
#   bash asbl/ci/tests/test-release-tours.sh
# Prints PASS or FAIL per check; exit 0 when every check passes, 1 otherwise.
set -uo pipefail
cd "$(dirname "$0")/../../.." || exit 2
SCRATCH=$(mktemp -d "${TMPDIR:-/tmp}/test-release-tours.XXXXXX") || exit 2
trap 'rm -rf "$SCRATCH"' EXIT
FAILED=0
check() {  # check <what> <command...>: PASS when the command succeeds
  local what="$1"; shift
  if "$@"; then echo "PASS  $what"; else echo "FAIL  $what"; FAILED=$((FAILED + 1)); fi
}
has() {  # has <text> <text to search>
  case "$2" in *"$1"*) return 0 ;; esac
  printf '      no "%s" in:\n%s\n' "$1" "$(printf '%s\n' "$2" | sed 's/^/        /' | tail -12)"; return 1
}
same() { [ "$1" = "$2" ] || { printf '      expected: %s\n      actual:   %s\n' "$1" "$2"; return 1; }; }

# ---- the product: three tours, the Canvas, a file no tour shows ----
BOX="$SCRATCH/repo"
STEPS=frend/reporting/e2e/dashboard-demos/tours/steps
CANVAS=asbl/src/main/external-resources/db-template/_apps/flowkraft/agora/ui-startpage/components/explore-data/Canvas.tsx
TOURS="01-dd-overview 02-dd-stock-low-code cube-country-sales"
mkdir -p "$BOX/asbl/ci" "$BOX/$STEPS" "$BOX/$(dirname "$CANVAS")" "$BOX/bkend"
cp asbl/ci/release-tours.py "$BOX/asbl/ci/"
for t in $TOURS; do echo steps > "$BOX/$STEPS/$t.txt"; done
echo 1 > "$BOX/$CANVAS"; echo 1 > "$BOX/bkend/Mail.java"
commit() { git -C "$BOX" add -A && git -C "$BOX" -c user.name=test -c user.email=test@invalid commit -q -m "$1" && git -C "$BOX" rev-parse HEAD; }
git -C "$BOX" init -q
C1=$(commit one)
echo 2 > "$BOX/bkend/Mail.java"; C2=$(commit "a fix elsewhere")
echo 2 > "$BOX/$CANVAS"; C3=$(commit "the Canvas changed")

# ---- its runs ----
new_release() {  # nothing has run yet
  export LOG_DIR="$SCRATCH/logs"
  rm -rf "$LOG_DIR"; mkdir -p "$LOG_DIR/runners/1" "$LOG_DIR/runners/2" "$LOG_DIR/release-state/full-e2e" "$LOG_DIR/release-state/$C1"
}
record() {  # record <log without .log> <picture> <tour>...: the tours of a run, each with a picture of its own and one they share
  local log="$1" picture="$2" t; shift 2
  mkdir -p "$log-tours/pictures"; echo shared > "$log-tours/pictures/aa00.webp"; echo "left by a failed try" > "$log-tours/pictures/ff00.webp"
  for t in "$@"; do
    mkdir -p "$log-tours/$t"; echo "$t $picture" > "$log-tours/pictures/$picture.webp"
    echo "{\"src\": [\"/images/x/pictures/aa00.webp\", \"/images/x/pictures/$picture.webp\"]}" > "$log-tours/$t/tour.json"
    picture=$(printf '%04x' $((0x$picture + 1)))
  done
}
report() {  # report <log without .log> <status of DD02>: its test report: DD02's test as given, the others green
  python3 - "$1-playwright.json" "$2" <<'PY'
import json, sys
spec = lambda title, status: {"title": title, "file": "specs/features/canvas-dashboard-demos.spec.ts", "tests": [{"status": status}]}
json.dump({"suites": [{"file": "specs/features/canvas-dashboard-demos.spec.ts", "suites": [{"specs": [spec("DD01", "expected"), spec("DD02", sys.argv[2])]}]},
                      {"file": "specs/features/reporting.spec.ts", "specs": [{"title": "another", "file": "specs/features/reporting.spec.ts", "tests": [{"status": "unexpected"}]}]}]},
          open(sys.argv[1], "w"))
PY
}
full_set() {  # full_set <log without .log> <status of DD02>: the release record of a full set on C1
  report "$1" "$2"
  printf 'version=9.9.9\nlane=web\nran_commit=%s\n' "$C1" > "$LOG_DIR/release-state/full-e2e/9.9.9"
  printf 'result=PASS\ntime=2026-01-01T10:00:00Z\nlog=%s.log\nreport=%s-playwright.json\n' "$1" "$1" > "$LOG_DIR/release-state/$C1/step1.web-full"
}
one_log() {  # one_log <status of DD02> <tour>...
  local log="$LOG_DIR/a-e2e"; full_set "$log" "$1"; shift
  echo "E2E_RETRIES=1 E2E_TIMEOUT_SECS=1 E2E_JSON_REPORT=$log-playwright.json" > "$log.log"
  record "$log" 1000 "$@"
}
rerun() {  # rerun <hour> <commit> <status of DD02>: DD02 alone
  local log="$LOG_DIR/$1-e2e"
  report "$log" "$3"; record "$log" 2000 02-dd-stock-low-code
  printf '2026-01-01T%s:00:00Z\tweb\tspecs/features/canvas-dashboard-demos.spec.ts :: DD02\t%s\t-\t%s.log\t%s-playwright.json\t-\t-\n' "$1" "$2" "$log" "$log" >> "$LOG_DIR/release-reruns.tsv"
}
collect() {  # collect <commit>: its output in OUT, its exit code in RC, the folder in KEPT
  OUT=$(python3 -I "$BOX/asbl/ci/release-tours.py" 9.9.9 "$1" 2>&1); RC=$?
  KEPT="$LOG_DIR/release-artifacts/9.9.9-${1:0:8}/tours"
}
refused() { [ "$RC" = 1 ] && [ ! -e "$KEPT" ] && [ ! -e "$KEPT.part" ] && has "$1" "$OUT"; }

# 1
new_release; one_log flaky $TOURS; collect "$C1"
check "1. complete: exit 0" same 0 "$RC"
check "1. the three tours and the four pictures they name" same "01-dd-overview 02-dd-stock-low-code cube-country-sales pictures 1000.webp 1001.webp 1002.webp aa00.webp" \
  "$(echo $(ls "$KEPT") $(ls "$KEPT/pictures"))"

# 2
new_release; full_set "$LOG_DIR/merged-e2e" expected
printf 'E2E_RUNNER 1 log=%s/runners/1/b-e2e.log result=SUCCESS\nE2E_RUNNER 2 log=%s/runners/2/c-e2e.log result=SUCCESS\nE2E_RETRIES=1 E2E_TIMEOUT_SECS=1 E2E_JSON_REPORT=%s/merged-e2e-playwright.json\n' \
  "$LOG_DIR" "$LOG_DIR" "$LOG_DIR" > "$LOG_DIR/merged-e2e.log"
record "$LOG_DIR/runners/1/b-e2e" 1000 01-dd-overview cube-country-sales; record "$LOG_DIR/runners/2/c-e2e" 3000 02-dd-stock-low-code
collect "$C1"
check "2. two runners: the tours of both" same "0 01-dd-overview 02-dd-stock-low-code cube-country-sales pictures" "$(echo $RC $(ls "$KEPT"))"
rm -rf "$LOG_DIR"/runners/*/*-tours; collect "$C1"
check "2. their folders gone: the set is there" has "TOURS  3 of 9.9.9" "$OUT"

# 3
new_release; one_log unexpected 01-dd-overview 02-dd-stock-low-code; rm "$LOG_DIR/a-e2e-tours/pictures/1000.webp"; collect "$C1"
check "3. a tour missing: refused, named" refused "no tour of cube-country-sales"
check "3. a red test: refused, named" refused "the test was red: DD02"
check "3. a picture missing: refused, named" refused "a picture of 01-dd-overview is missing: 1000.webp"

# 4
new_release; one_log unexpected $TOURS; rerun 11 "$C1" expected; collect "$C1"
check "4. green alone since: its re-run's tour" has "2000.webp" "$(cat "$KEPT/02-dd-stock-low-code/tour.json")"
new_release; one_log expected $TOURS; rerun 09 "$C1" unexpected; collect "$C1"
check "4. a re-run from before the full set does not count" same 0 "$RC"
new_release; one_log unexpected $TOURS; rerun 11 "$C1" expected; rerun 12 "$C1" unexpected; collect "$C1"
check "4. red again since: refused" refused "the test was red: DD02"

# 5
new_release; one_log expected $TOURS; collect "$C2"
check "5. a fix elsewhere since: taken" same 0 "$RC"
collect "$C3"
check "5. the Canvas changed since: refused, the file and the tours named" refused "Canvas.tsx): 01-dd-overview 02-dd-stock-low-code cube-country-sales"

echo ""
if [ "$FAILED" = 0 ]; then echo "TEST_RELEASE_TOURS PASS"; exit 0; fi
echo "TEST_RELEASE_TOURS FAIL ($FAILED checks)"; exit 1
