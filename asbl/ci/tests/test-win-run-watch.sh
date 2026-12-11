#!/bin/bash
# dp-ci.sh win_run's stall watch (WIN_RUN_STALL, WIN_RUN_WATCH): a step that prints nothing is stalled only when its
# watch file does not change size either. The cases:
#   1. the 2026-11-30 release pack: the first polls read the previous run's big log, then the new log grows from 0 and
#      never past it, no step line: not stalled, the step ends with its own exit code;
#   2. a step that really stalls (no line, the watch file the same size): killed after WIN_RUN_STALL, exit 124;
#   3. a step that grows its watch file and ends: exit 0, no kill;
#   4. win_run_poll reads the watch file's length through an opened file (Get-Item only as the fallback);
#   5. the WSL crash dumps are cleared every WIN_RUN_DUMPS_EVERY seconds while the step runs, summed in one line at its
#      end, and clearing them never counts as progress; no line when there were none or the VM did not answer.
# win_run and win_run_poll are read from dp-ci.sh and run with stubs: no VM, no ssh, no real sleep (a fake clock).
# Takes a second.
# Callers: a person or an agent, from the shell, after changing win_run.
#   bash asbl/ci/tests/test-win-run-watch.sh
# Prints PASS or FAIL per case; exit 0 when every case passes, 1 otherwise.
set -uo pipefail
cd "$(dirname "$0")/../../.." || exit 2
DP_CI="${DP_CI:-asbl/ci/dp-ci.sh}"
SCRATCH=$(mktemp -d "${TMPDIR:-/tmp}/test-win-run-watch.XXXXXX") || exit 2
trap 'rm -rf "$SCRATCH"' EXIT
FAILED_CASES=0
check() {  # check <what> <command...>: PASS when the command succeeds
  local what="$1"; shift
  if "$@"; then echo "PASS  $what"; else echo "FAIL  $what"; FAILED_CASES=$((FAILED_CASES + 1)); fi
}
function_from_dp_ci() {  # a top-level function of dp-ci.sh, as text (as test-packaged-lanes.sh reads them)
  local start end
  start=$(grep -n -m1 "^$1() {" "$DP_CI" | cut -d: -f1)
  [ -n "$start" ] || { echo "echo 'no function $1 in $DP_CI'; false"; return 1; }
  for end in $(awk -v s="$start" 'NR > s && $0 == "}" {print NR}' "$DP_CI"); do
    sed -n "${start},${end}p" "$DP_CI" | bash -n 2>/dev/null && { sed -n "${start},${end}p" "$DP_CI"; return 0; }
  done
  return 1
}
eval "$(function_from_dp_ci win_run)"

# the stubs: a fake clock that sleep moves on, and polls played from a scenario file, one line per poll
# (watch=<bytes>: no step line, the watch file that size; exit=<code>: the step's exit marker)
CLOCK="$SCRATCH/clock" POLLS="$SCRATCH/polls" SCENARIO="$SCRATCH/scenario" STOPS="$SCRATCH/stops"
date() { if [ "${1:-}" = +%s ]; then cat "$CLOCK"; else command date "$@"; fi; }
sleep() { echo $(( $(cat "$CLOCK") + $1 )) > "$CLOCK"; }
win_run_start() { :; }
CLEARS="$SCRATCH/clears" DUMPS=""   # DUMPS: what the VM answers each clearing
win_wsl_crashes_clear() { cat "$CLOCK" >> "$CLEARS"; [ -z "$DUMPS" ] || echo "$DUMPS"; }
win_run_stop() { echo "stopped $1" >> "$STOPS"; }
win_run_poll() {
  local n spec
  n=$(( $(cat "$POLLS") + 1 )); echo "$n" > "$POLLS"
  spec=$(sed -n "${n}p" "$SCENARIO"); [ -n "$spec" ] || spec=$(tail -1 "$SCENARIO")
  echo "@@OFF 0"
  case "$spec" in
    watch=*) echo "@@WATCH ${spec#watch=}"; echo "@@EXIT NONE" ;;
    exit=*)  echo "@@WATCH 0"; echo "@@EXIT EXIT=${spec#exit=}" ;;
  esac
}
play() {  # play <scenario lines...>: win_run over them, every 20 s, stalled after 100 s; prints "<rc> <polls> <stops>"
  printf '%s\n' "$@" > "$SCENARIO"; echo 1000 > "$CLOCK"; echo 0 > "$POLLS"; : > "$STOPS"; : > "$CLEARS"
  WIN_RUN_EVERY=20 WIN_RUN_STALL=100 WIN_RUN_TIMEOUT=100000 win_run release-pack 'C:\ci\repo\asbl' pack.bat > "$SCRATCH/out" 2>&1
  echo "$? $(cat "$POLLS") $(wc -l < "$STOPS")"
}

echo "---- 1. the previous run's big log first, then a new one that never grows past it ----"
lines=(watch=3500000 watch=3500000 watch=0)
for k in $(seq 1 30); do lines+=("watch=$((k * 100000))"); done   # 0.1 MB to 3.0 MB, 10 minutes of polls, no step line
lines+=(exit=0)
got=$(play "${lines[@]}")
check "not killed: the step ends with its own exit code 0 after its 34 polls (got rc polls stops: $got)" [ "$got" = "0 34 1" ]
check "  no stall line" bash -c '! grep -q "treating it as stalled" "$0"' "$SCRATCH/out"

echo "---- 2. a real stall ----"
got=$(play watch=5000 watch=5000)
check "killed after WIN_RUN_STALL: exit 124 at the poll 100 s after the last change (got: $got)" [ "$got" = "124 6 1" ]
check "  the stall line" grep -q "release-pack printed nothing for 100s - treating it as stalled" "$SCRATCH/out"

echo "---- 3. growth, then the end ----"
got=$(play watch=10 watch=20 watch=30 exit=0)
check "exit 0 after 4 polls, stopped once (the task forgotten) (got: $got)" [ "$got" = "0 4 1" ]

echo "---- 4. the watch file's length ----"
poll=$(function_from_dp_ci win_run_poll)
check "win_run_poll opens the watch file to read its length" bash -c '[[ "$0" == *"[IO.File]::Open(\\\$w, '"'Open', 'Read', 'ReadWrite'"')"* ]]' "$poll"
check "  Get-Item only in the fallback" bash -c '[ "$(printf "%s\n" "$0" | grep -c "(Get-Item \\\\\$w).Length")" = 1 ] && printf "%s\n" "$0" | grep -q "catch { \"@@WATCH \" + (Get-Item"' "$poll"

echo "---- 5. the crash dumps while a step runs ----"
DUMPS="WSL_CRASHES 3 2415919104"
got=$(play watch=1 watch=2 watch=3 watch=4 watch=5 watch=6 watch=7 watch=8 watch=9 exit=0)
check "cleared every 90 s, at the first poll past it: 100 s and 200 s after the start (got: $(tr '\n' ' ' < "$CLEARS"))" \
  [ "$(tr '\n' ' ' < "$CLEARS")" = "1100 1200 " ]
check "  one line with their sum, after the step's end line" \
  bash -c '[ "$(grep -A1 "^<<< release-pack finished" "$0" | tail -1)" = "WIN_WSL_CRASHES_FREED_DURING release-pack=6 files, 4.50 GB" ]' "$SCRATCH/out"
check "  the step's own exit code kept (got: $got)" [ "$got" = "0 10 1" ]
got=$(play watch=5000 watch=5000)
check "  a stalled step is still killed (got: $got)" [ "$got" = "124 6 1" ]
DUMPS=""
got=$(play watch=1 watch=2 watch=3 watch=4 watch=5 exit=3)
check "  nothing freed: no line, the step's exit code 3 (got: $got)" \
  bash -c '[ "$1" = "3 6 1" ] && ! grep -q WIN_WSL_CRASHES "$0"' "$SCRATCH/out" "$got"

if [ "$FAILED_CASES" = 0 ]; then echo "ALL PASS  test-win-run-watch"; exit 0; fi
echo "FAILED  $FAILED_CASES case(s)  test-win-run-watch"; exit 1
