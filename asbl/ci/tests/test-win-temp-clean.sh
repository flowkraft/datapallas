#!/bin/bash
# dp-ci.sh win_temp_clean: before each Windows run, the VM's %TEMP% loses what earlier runs left there: the
# playwright-artifacts-* folders of killed Playwright workers, and the WSL crash dumps in %TEMP%\wsl-crashes (owner,
# 2026-12-10: "yes, tell the run to add the cleanup"; 10 dumps of about 767 MB were 7.06 GB of C:). The cases:
#   1. one PowerShell script, the Playwright folders cleared as before, its WIN_E2E_TEMP_FREED line kept;
#   2. the dumps: files only, wsl-crash-*.dmp, straight in %TEMP%\wsl-crashes (no -Recurse), and gone checked one by one;
#   3. nothing else is deleted: three Remove-Item lines, one for each of the three (7 is the third);
#   4. the WIN_WSL_CRASHES_FREED line (files, GB) printed as the VM answers it, its \r taken off;
#   5. every function that starts a Windows run calls win_temp_clean;
#   6. win_wsl_crashes_clear, the same dumps while a step runs (they filled C: in the middle of a test, 2026-12-11): the
#      same files as 2 and nothing else, its answer without \r, nothing when the VM does not answer;
#   7. the ns*.tmp folders failed DataPallas.exe starts leave (0.33 GB each): folders only, named ns*.tmp, straight in
#      %TEMP% (no -Recurse in the listing), none with a running program inside or made since a running DataPallas.exe
#      started, gone checked one by one, and the WIN_NS_TMP_FREED line (folders, GB) without its \r.
# The functions are read from dp-ci.sh and run with win_ps stubbed: no VM, no ssh. Takes a second.
# Callers: a person or an agent, from the shell, after changing what a Windows run clears first.
#   bash asbl/ci/tests/test-win-temp-clean.sh
# Prints PASS or FAIL per case; exit 0 when every case passes, 1 otherwise.
set -uo pipefail
cd "$(dirname "$0")/../../.." || exit 2
DP_CI="${DP_CI:-asbl/ci/dp-ci.sh}"
SCRATCH=$(mktemp -d "${TMPDIR:-/tmp}/test-win-temp-clean.XXXXXX") || exit 2
trap 'rm -rf "$SCRATCH"' EXIT
FAILED_CASES=0
check() {  # check <what> <command...>: PASS when the command succeeds
  local what="$1"; shift
  if "$@"; then echo "PASS  $what"; else echo "FAIL  $what"; FAILED_CASES=$((FAILED_CASES + 1)); fi
}
function_from_dp_ci() {  # a top-level function of dp-ci.sh, as text (as test-win-npm-fresh.sh reads them)
  local start end
  start=$(grep -n -m1 "^$1() {" "$DP_CI" | cut -d: -f1)
  [ -n "$start" ] || { echo "echo 'no function $1 in $DP_CI'; false"; return 1; }
  for end in $(awk -v s="$start" 'NR > s && $0 == "}" {print NR}' "$DP_CI"); do
    sed -n "${start},${end}p" "$DP_CI" | bash -n 2>/dev/null && { sed -n "${start},${end}p" "$DP_CI"; return 0; }
  done
  return 1
}
eval "$(function_from_dp_ci win_temp_clean)"

# the stub: the script the VM would run kept in SCRIPT, and what the VM answers, with Windows line ends
SCRIPT="$SCRATCH/script.ps1"
CALLS="$SCRATCH/calls"   # one line per call: win_ps runs in a pipe's subshell
win_ps() { cat > "$SCRIPT"; echo call >> "$CALLS"; printf 'WIN_E2E_TEMP_FREED=2 folders\r\nWIN_WSL_CRASHES_FREED=10 files, 7.06 GB\r\nWIN_NS_TMP_FREED=3 folders, 0.99 GB\r\n'; }
OUT=$(win_temp_clean; echo "calls=$(wc -l < "$CALLS")")

check "1. one PowerShell script for both" grep -qx 'calls=1' <<< "$OUT"
check "1. the Playwright folders cleared as before" \
  grep -qxF "\$left = @(Get-ChildItem -Path \$env:TEMP -Directory -Filter 'playwright-artifacts-*' -ErrorAction SilentlyContinue)" "$SCRIPT"
check "1. its WIN_E2E_TEMP_FREED line kept" grep -qxF '"WIN_E2E_TEMP_FREED=$freed folders"' "$SCRIPT"
dumps_line=$(grep -F 'wsl-crashes' "$SCRIPT")
check "2. the dumps: one Get-ChildItem in %TEMP%\\wsl-crashes" test "$(grep -c 'wsl-crashes' "$SCRIPT")" = 1
check "2. files only, wsl-crash-*.dmp" grep -qE -- "-File -Filter 'wsl-crash-\*\.dmp'" <<< "$dumps_line"
check "2. straight in the folder, no -Recurse" bash -c '! grep -q -- "-Recurse" <<< "$1"' _ "$dumps_line"
check "2. each dump checked gone after the delete" grep -qF '$gone = @($dumps | Where-Object { -not (Test-Path -LiteralPath $_.FullName) })' "$SCRIPT"
check "3. three Remove-Item lines" test "$(grep -c 'Remove-Item' "$SCRIPT")" = 3
check "3. one for the Playwright folders, one for the dumps, one for the ns*.tmp folders" \
  test "$(grep 'Remove-Item' "$SCRIPT" | cut -d' ' -f1 | LC_ALL=C sort | tr '\n' ' ')" = '$dumps $left $ns '
check "4. the line says files and GB" grep -qF '"WIN_WSL_CRASHES_FREED=$($gone.Count) files, $gb GB"' "$SCRIPT"
check "4. printed as the VM answers it, without \\r" grep -qx 'WIN_WSL_CRASHES_FREED=10 files, 7.06 GB' <<< "$OUT"
for f in win_e2e win_desktop_packaged_e2e win_docker_e2e win_server_e2e win_robot_rerun win_release; do
  check "5. $f calls win_temp_clean" grep -qE '^\s+win_temp_clean\s*$' <(function_from_dp_ci "$f")
done

eval "$(function_from_dp_ci win_wsl_crashes_clear)"
LIVE="$SCRATCH/live.ps1"
win_ps() { cat > "$LIVE"; printf 'WSL_CRASHES 4 2415919104\r\n'; }
got=$(win_wsl_crashes_clear)
check "6. the same files as before the run: the same Get-ChildItem line" \
  test "$(grep -F 'wsl-crashes' "$LIVE")" = "$dumps_line"
check "6. one Remove-Item, the dumps'" test "$(grep 'Remove-Item' "$LIVE" | cut -d' ' -f1)" = '$dumps'
check "6. its answer, without \\r (got: $got)" test "$got" = 'WSL_CRASHES 4 2415919104'
win_ps() { cat > /dev/null; echo "ssh: connect to host: timed out" >&2; return 255; }
check "6. nothing when the VM does not answer" test -z "$(win_wsl_crashes_clear 2>&1)"

ns_line=$(grep -F "'ns*.tmp'" "$SCRIPT")
check "7. the ns*.tmp folders: one listing" test "$(grep -c "Filter 'ns\*\.tmp'" "$SCRIPT")" = 1
check "7. folders only, straight in %TEMP%, no -Recurse" \
  bash -c 'grep -qF -- "Get-ChildItem -Path \$env:TEMP -Directory -Filter '"'ns*.tmp'"'" <<< "$1" && ! grep -q -- "-Recurse" <<< "$1"' _ "$ns_line"
check "7. named ns*.tmp, not only by the filter (Windows matches short names too)" grep -qF "Where-Object { \$_.Name -like 'ns*.tmp' }" <<< "$ns_line"
check "7. none with a running program inside" \
  grep -qF '$in = $_.FullName + '"'\\'"'; -not ($exes | Where-Object { $_.StartsWith($in, [StringComparison]::OrdinalIgnoreCase) })' "$SCRIPT"
check "7. none made since a running DataPallas.exe started" grep -qF -- "-not (\$since -and \$_.CreationTime -ge \$since)" "$SCRIPT"
check "7. \$since is the oldest running DataPallas.exe's start" \
  grep -qF "\$since = Get-CimInstance Win32_Process -Filter \"Name='DataPallas.exe'\"" "$SCRIPT"
check "7. each folder checked gone after the delete" grep -qF '$nsGone = @($ns | Where-Object { -not (Test-Path -LiteralPath $_.FullName) })' "$SCRIPT"
check "7. the line says folders and GB" grep -qF '"WIN_NS_TMP_FREED=$($nsGone.Count) folders, $nsGb GB"' "$SCRIPT"
check "7. printed as the VM answers it, without \\r" grep -qx 'WIN_NS_TMP_FREED=3 folders, 0.99 GB' <<< "$OUT"

echo
if [ "$FAILED_CASES" -eq 0 ]; then echo "ALL PASS"; exit 0; fi
echo "$FAILED_CASES FAILED"; exit 1
