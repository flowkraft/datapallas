#!/bin/bash
# dp-ci.sh win_npm_fresh: the Windows pack (pack-datapallas.bat) builds on npm modules installed fresh for the VM's commit,
# as the Linux lanes' npm_install does (owner, 2026-12-10: "the packaging on windows must be clean"). The cases:
#   1. the order: frend\rb-webcomponents' and frend\reporting's node_modules deleted and checked gone, then npm ci --force
#      in rb-webcomponents, its lock recorded (win_wc_lock_stamp), then npm install --force --no-save in reporting;
#   2. a node_modules that cannot be deleted: exit 1, nothing installed (the pack never runs on old modules);
#   3. npm ci failing: exit 1, reporting not installed;
#   4. WIN_NPM_FRESH_DRY=yes: one "dry run" line, nothing run on the VM;
#   5. win_pack_anew: no pack when win_npm_fresh fails, the pack after it when it passes;
#   6. every pack-datapallas.bat that dp-ci.sh starts (win_run release-pack) is preceded in its function by win_npm_fresh.
# The functions are read from dp-ci.sh and run with stubs: no VM, no ssh. Takes a second.
# Callers: a person or an agent, from the shell, after changing the Windows pack's steps.
#   bash asbl/ci/tests/test-win-npm-fresh.sh
# Prints PASS or FAIL per case; exit 0 when every case passes, 1 otherwise.
set -uo pipefail
cd "$(dirname "$0")/../../.." || exit 2
DP_CI="${DP_CI:-asbl/ci/dp-ci.sh}"
SCRATCH=$(mktemp -d "${TMPDIR:-/tmp}/test-win-npm-fresh.XXXXXX") || exit 2
trap 'rm -rf "$SCRATCH"' EXIT
FAILED_CASES=0
check() {  # check <what> <command...>: PASS when the command succeeds
  local what="$1"; shift
  if "$@"; then echo "PASS  $what"; else echo "FAIL  $what"; FAILED_CASES=$((FAILED_CASES + 1)); fi
}
function_from_dp_ci() {  # a top-level function of dp-ci.sh, as text (as test-win-run-watch.sh reads them)
  local start end
  start=$(grep -n -m1 "^$1() {" "$DP_CI" | cut -d: -f1)
  [ -n "$start" ] || { echo "echo 'no function $1 in $DP_CI'; false"; return 1; }
  for end in $(awk -v s="$start" 'NR > s && $0 == "}" {print NR}' "$DP_CI"); do
    sed -n "${start},${end}p" "$DP_CI" | bash -n 2>/dev/null && { sed -n "${start},${end}p" "$DP_CI"; return 0; }
  done
  return 1
}
for f in win_npm_fresh win_wc_lock_stamp win_pack_anew; do eval "$(function_from_dp_ci "$f")"; done

# the stubs: every VM call recorded, one line each, in CALLS
WIN_REPO='C:\ci\repo'
CALLS="$SCRATCH/calls"
GONE=yes      # what the VM answers after the delete of a node_modules
NPM_CI_RC=0   # the exit of the npm ci step
win_ps() {
  local script; script=$(cat)
  case "$script" in
    *rmdir*) echo "ps delete $(printf '%s\n' "$script" | sed -n "s/^\$m = Join-Path '\(.*\)' 'node_modules'$/\1/p")" >> "$CALLS"
             echo "NPM_FRESH_GONE=$GONE" ;;
    *npm-ci-lock.sha256*) echo "ps lock-stamp" >> "$CALLS" ;;
    *) echo "ps other" >> "$CALLS" ;;
  esac
}
win_run() {
  local step="$1" dir="$2"; shift 2
  echo "run $step $dir $*" >> "$CALLS"
  case "$step" in npm-fresh-wc) return "$NPM_CI_RC" ;; release-pack) return 0 ;; esac
  return 0
}
win_stamp_package_after_pack() { echo "stamp" >> "$CALLS"; }
win_dist_sha() { echo 0; }
win_ssh() { :; }
win_pull() { return 1; }
reset() { : > "$CALLS"; GONE=yes; NPM_CI_RC=0; }

WC='C:\ci\repo\frend\rb-webcomponents' REP='C:\ci\repo\frend\reporting'
echo "---- 1. the order ----"
reset
win_npm_fresh > "$SCRATCH/out" 2>&1; rc=$?
expected="ps delete $WC
ps delete $REP
run npm-fresh-wc $WC npm ci --force
ps lock-stamp
run npm-fresh-reporting $REP npm install --force --no-save"
check "exit 0" [ "$rc" = 0 ]
check "deleted both, then npm ci, the lock stamp, npm install --no-save (got: $(tr '\n' '|' < "$CALLS"))" [ "$(cat "$CALLS")" = "$expected" ]
check "  says what it installed" grep -q '^WIN_NPM_FRESH=installed' "$SCRATCH/out"

echo "---- 2. a node_modules that cannot be deleted ----"
reset; GONE=no
win_npm_fresh > "$SCRATCH/out" 2>&1; rc=$?
check "exit 1" [ "$rc" = 1 ]
check "nothing installed" bash -c '! grep -q "^run " "$0"' "$CALLS"
check "  the FAIL line names the folder" grep -q 'FAIL  the npm modules in .*rb-webcomponents.node_modules could not be deleted' "$SCRATCH/out"

echo "---- 3. npm ci fails ----"
reset; NPM_CI_RC=1
win_npm_fresh > "$SCRATCH/out" 2>&1; rc=$?
check "exit 1" [ "$rc" = 1 ]
check "frend\\reporting not installed, no lock stamp" bash -c '! grep -qE "npm-fresh-reporting|lock-stamp" "$0"' "$CALLS"

echo "---- 4. a dry run ----"
reset
out=$(WIN_NPM_FRESH_DRY=yes win_npm_fresh 2>&1); rc=$?
check "exit 0, nothing on the VM" [ "$rc:$(wc -l < "$CALLS")" = "0:0" ]
check "  one dry run line" [ "$(printf '%s\n' "$out" | grep -c '^dry run: would delete the node_modules')" = 1 ]

echo "---- 5. win_pack_anew ----"
reset; GONE=no
win_pack_anew datapallas.zip > "$SCRATCH/out" 2>&1; rc=$?
check "the npm step failing: exit 1 and no pack" bash -c '[ "$1" = 1 ] && ! grep -q "release-pack" "$0"' "$CALLS" "$rc"
reset
win_pack_anew datapallas.zip > "$SCRATCH/out" 2>&1
check "the npm step passing: the pack right after npm install (got: $(grep '^run' "$CALLS" | cut -d' ' -f2 | tr '\n' ' '))" \
  [ "$(grep '^run' "$CALLS" | cut -d' ' -f2 | tr '\n' ' ')" = "npm-fresh-wc npm-fresh-reporting release-pack " ]

echo "---- 6. every pack in dp-ci.sh comes after win_npm_fresh ----"
# per top-level function: each 'win_run release-pack' line needs a win_npm_fresh call on an earlier line of that function
bad=$(awk '
  /^[A-Za-z_][A-Za-z0-9_]*\(\) \{/ { fn = $1; fresh = 0 }
  /^[[:space:]]+win_npm_fresh([[:space:];|]|$)/ { fresh = 1 }
  /win_run release-pack/ { packs++; if (!fresh) print fn ":" NR }
  END { print "packs=" packs }' "$DP_CI")
packs=$(printf '%s\n' "$bad" | sed -n 's/^packs=//p')
check "dp-ci.sh starts the pack in 3 places or more (got: $packs)" [ "${packs:-0}" -ge 3 ]
check "each one after win_npm_fresh (not: $(printf '%s\n' "$bad" | grep -v '^packs=' | tr '\n' ' '))" \
  [ -z "$(printf '%s\n' "$bad" | grep -v '^packs=')" ]
check "win_release: a failed npm step is the pack's FAIL, and no pack runs" \
  bash -c 'grep -q "res_pack=\"FAIL(the npm modules" "$0" && grep -q "if \[ \"\$npm_rc\" -eq 0 \]; then" "$0"' "$DP_CI"

echo
if [ "$FAILED_CASES" -eq 0 ]; then echo "ALL PASS"; exit 0; else echo "$FAILED_CASES FAILED"; exit 1; fi
