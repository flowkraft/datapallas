#!/bin/bash
# The Windows pack is made once per commit for the re-runs, not once per part (owner, 2026-12-10): a re-run that packs anew
# keeps its zips (dp-ci.sh win_keep_rerun_pack, through win_pack_anew and win_robot_rerun), and asbl/ci/release-rerun.sh
# takes that pack for a later re-run while asbl/ci/reuse-or-rebuild.sh says nothing it ships changed since. The cases:
#   1. win_pack_anew: the three zips brought down, checked and kept in RERUN_PACKS_DIR/<commit, 8>/ with a MANIFEST.txt
#      that dp-ci.sh's own readers read (kept_windows_zip_sha); WIN_PACK_DIR is that folder, WIN_PACK_SHA the zip's;
#   2. the same commit packed again: its folder replaced, one folder;
#   3. a zip brought down that is not the pack's: exit 1, a FAIL line, nothing kept, nothing left half-written;
#   4. the VM's commit unreadable: exit 1, nothing kept;
#   5. only the newest RERUN_PACKS_KEEP folders stay;
#   6. the callers: the lanes no longer remove the new pack, the Robot re-run keeps its pack, apart from the release's
#      kept folders;
#   7. release-rerun.sh (dry runs): a re-run's pack of the commit under test is taken (RELEASE_KEPT, no new pack) by
#      windows-vm-server, windows-vm-electron and robot;
#   8. a re-run's pack the rule does not let stand: STOP as before, REBUILD=yes packs anew;
#   9. the newest pack the rule lets stand, not merely the newest;
#  10. a kept folder's pack that stands comes first; one that does not stand gives way to a re-run's pack that does;
#  11. a re-run on a re-run's pack re-proves the pack step: its record line names the pack as rebuilt by an earlier re-run,
#      and `show` counts it for RELEASE STEP 1/5 (a re-run's pack is kept only once its pack passed); a kept one does not.
# The dp-ci.sh functions are read from it and run with stubs (no VM, no ssh); release-rerun.sh runs as dry runs on scratch
# folders. Takes about a minute (the rule reads git).
# Callers: a person or an agent, from the shell, after changing how a re-run packs or takes a pack.
#   bash asbl/ci/tests/test-rerun-pack-once.sh
# Prints PASS or FAIL per case; exit 0 when every case passes, 1 otherwise.
set -uo pipefail
cd "$(dirname "$0")/../../.." || exit 2
DP_CI="${DP_CI:-asbl/ci/dp-ci.sh}"
SCRATCH=$(mktemp -d "${TMPDIR:-/tmp}/test-rerun-pack-once.XXXXXX") || exit 2
trap 'rm -rf "$SCRATCH"' EXIT
FAILED_CASES=0
check() {  # check <what> <command...>: PASS when the command succeeds
  local what="$1"; shift
  if "$@"; then echo "PASS  $what"; else echo "FAIL  $what"; FAILED_CASES=$((FAILED_CASES + 1)); fi
}
has() { [[ "$2" == *"$1"* ]]; }
function_from_dp_ci() {  # a top-level function of dp-ci.sh, as text (as test-win-npm-fresh.sh reads them)
  local start end
  start=$(grep -n -m1 "^$1() {" "$DP_CI" | cut -d: -f1)
  [ -n "$start" ] || { echo "echo 'no function $1 in $DP_CI'; false"; return 1; }
  for end in $(awk -v s="$start" 'NR > s && $0 == "}" {print NR}' "$DP_CI"); do
    sed -n "${start},${end}p" "$DP_CI" | bash -n 2>/dev/null && { sed -n "${start},${end}p" "$DP_CI"; return 0; }
  done
  return 1
}
fn_text() { function_from_dp_ci "$1"; }
for f in win_pack_anew win_keep_rerun_pack kept_windows_zip_sha; do eval "$(function_from_dp_ci "$f")"; done

# the stubs: the VM's asbl\dist is $VMDIST, its commit $VM_COMMIT; BAD_PULL=<name> brings that zip down changed
WIN_REPO='C:\ci\repo'
VMDIST="$SCRATCH/vm-dist"; mkdir -p "$VMDIST"
RERUN_PACKS_DIR="$SCRATCH/rerun-packs"
CALLS="$SCRATCH/calls"
VM_COMMIT=1111111111111111111111111111111111111111 BAD_PULL=""
win_npm_fresh() { echo "npm-fresh" >> "$CALLS"; }
win_run() { echo "run $1" >> "$CALLS"; }
win_stamp_package_after_pack() { echo "stamp $1" >> "$CALLS"; }
win_ssh() { echo "$VM_COMMIT"; }
win_dist_sha() { if [ -f "$VMDIST/$1" ]; then sha256sum "$VMDIST/$1" | cut -d' ' -f1; else echo missing; fi; }
win_pull() {
  local n; n=$(basename "$1")
  cp "$VMDIST/$n" "$2" 2>/dev/null || return 1
  [ "$n" != "$BAD_PULL" ] || echo changed >> "$2"
}
pack_on_vm() { local n; for n in datapallas.zip datapallas-server.zip datapallas-src.zip; do echo "$n of $1" > "$VMDIST/$n"; done; }
reset() { : > "$CALLS"; BAD_PULL=""; }

echo "---- 1. win_pack_anew keeps the pack ----"
reset; pack_on_vm one
win_pack_anew datapallas-server.zip > "$SCRATCH/out" 2>&1; rc=$?
D="$RERUN_PACKS_DIR/${VM_COMMIT:0:8}"
check "exit 0, WIN_PACK_DIR is $D (got: rc=$rc, $WIN_PACK_DIR)" [ "$rc:$WIN_PACK_DIR" = "0:$D" ]
check "  the three zips there, each the VM's" bash -c 'for n in datapallas.zip datapallas-server.zip datapallas-src.zip; do cmp -s "$0/$n" "$1/$n" || exit 1; done' "$D" "$VMDIST"
check "  its MANIFEST: commit=, a windows.file line per zip that dp-ci.sh's reader reads" bash -c '
  grep -qx "commit=$2" "$0/MANIFEST.txt" && [ "$(grep -c "^windows\.file=" "$0/MANIFEST.txt")" = 3 ]' "$D" "" "$VM_COMMIT"
for n in datapallas.zip datapallas-server.zip datapallas-src.zip; do
  check "  kept_windows_zip_sha reads $n's sha256" [ "$(kept_windows_zip_sha "$D" "$n")" = "$(win_dist_sha "$n")" ]
done
check "  WIN_PACK_SHA is datapallas-server.zip's" [ "$WIN_PACK_SHA" = "$(win_dist_sha datapallas-server.zip)" ]
check "  WIN_PACK_FROM names the commit and the folder" has "a new pack of 11111111 (REBUILD_PACK=yes), kept in $D" "$WIN_PACK_FROM"
check "  the pack, then the stamp of that commit, in that order" [ "$(tr '\n' '|' < "$CALLS")" = "npm-fresh|run release-pack|stamp $VM_COMMIT|" ]
check "  says where it kept it" grep -q "^WIN_PACK_KEPT=$D " "$SCRATCH/out"
check "  nothing else in RERUN_PACKS_DIR (no .incoming left)" [ "$(ls -A "$RERUN_PACKS_DIR")" = "${VM_COMMIT:0:8}" ]

echo "---- 2. the same commit packed again ----"
reset; pack_on_vm two
win_pack_anew datapallas.zip > "$SCRATCH/out" 2>&1; rc=$?
check "exit 0, still one folder, now the new zips" bash -c '[ "$0" = 0 ] && [ "$(ls -A "$1")" = "${3:0:8}" ] && grep -q "of two" "$2/datapallas.zip"' "$rc" "$RERUN_PACKS_DIR" "$D" "$VM_COMMIT"
check "  its MANIFEST names the new sha256 only" bash -c '[ "$(grep -c "^windows\.file=datapallas\.zip " "$0/MANIFEST.txt")" = 1 ] && grep -q "sha256=$1\$" "$0/MANIFEST.txt"' "$D" "$(win_dist_sha datapallas.zip)"

echo "---- 3. a zip brought down that is not the pack's ----"
reset; VM_COMMIT=2222222222222222222222222222222222222222; pack_on_vm three; BAD_PULL=datapallas-src.zip
win_pack_anew datapallas.zip > "$SCRATCH/out" 2>&1; rc=$?
check "exit 1, a FAIL line naming the zip" bash -c '[ "$0" = 1 ] && grep -q "^FAIL  the new pack is not kept: its datapallas-src.zip" "$1"' "$rc" "$SCRATCH/out"
check "  nothing kept, nothing half-written" [ "$(ls -A "$RERUN_PACKS_DIR")" = 11111111 ]

echo "---- 4. the VM's commit unreadable ----"
reset; VM_COMMIT=""
win_pack_anew datapallas.zip > "$SCRATCH/out" 2>&1; rc=$?
check "exit 1, nothing kept" bash -c '[ "$0" = 1 ] && [ "$(ls -A "$1")" = 11111111 ] && grep -q "commit could not be read" "$2"' "$rc" "$RERUN_PACKS_DIR" "$SCRATCH/out"

echo "---- 5. only the newest RERUN_PACKS_KEEP stay ----"
reset; mkdir -p "$RERUN_PACKS_DIR/aaaaaaaa" "$RERUN_PACKS_DIR/bbbbbbbb"
touch -d '3 days ago' "$RERUN_PACKS_DIR/aaaaaaaa"; touch -d '2 days ago' "$RERUN_PACKS_DIR/bbbbbbbb"; touch -d '1 day ago' "$RERUN_PACKS_DIR/11111111"
VM_COMMIT=3333333333333333333333333333333333333333; pack_on_vm five
RERUN_PACKS_KEEP=2 win_pack_anew datapallas.zip > "$SCRATCH/out" 2>&1; rc=$?
check "exit 0; the new one and the newest before it stay (got: $(ls -A "$RERUN_PACKS_DIR" | tr '\n' ' '))" \
  [ "$rc:$(ls -A "$RERUN_PACKS_DIR" | sort | tr '\n' ' ')" = "0:11111111 33333333 " ]
check "  each removed one named" [ "$(grep -c '^WIN_PACK_PRUNED=' "$SCRATCH/out")" = 2 ]

echo "---- 6. the callers ----"
check "win_server_e2e and win_desktop_packaged_e2e remove no pack folder" \
  bash -c '! printf "%s\n%s\n" "$0" "$1" | grep -qE "rm -rf \"\\\$(kept|new_pack_dir)\""' "$(fn_text win_server_e2e)" "$(fn_text win_desktop_packaged_e2e)"
check "  both still install from the folder win_pack_anew gives" \
  bash -c 'for t in "$0" "$1"; do printf "%s\n" "$t" | grep -q "kept=\"\$WIN_PACK_DIR\" sha=\"\$WIN_PACK_SHA\"" || exit 1; done' "$(fn_text win_server_e2e)" "$(fn_text win_desktop_packaged_e2e)"
check "win_robot_rerun keeps its new pack, after the pack" \
  bash -c 'printf "%s\n" "$0" | awk "/win_run release-pack/ { p = NR } /win_keep_rerun_pack \"\\\$vmc\"/ && p && NR > p { ok = 1 } END { exit !ok }"' "$(fn_text win_robot_rerun)"
check "the re-run packs sit apart from the release's kept folders (LOG_DIR/rerun-packs, not under release-artifacts)" \
  bash -c 'printf "%s\n" "$0" | grep -qF "root=\"\${RERUN_PACKS_DIR:-\${LOG_DIR:-/var/kraft-internalsystems/logs/datapallas-ci}/rerun-packs}\"" &&
           grep -qF "RERUN_PACKS_DIR=\"\${RERUN_PACKS_DIR:-\$LOG_DIR/rerun-packs}\"" asbl/ci/release-rerun.sh' "$(fn_text win_keep_rerun_pack)"

# release-rerun.sh, dry runs on scratch folders
LOGS="$SCRATCH/logs"; mkdir -p "$LOGS"
PACKS="$SCRATCH/packs"
FROM=3f5c21f0cfeff78cdcccc5e73f07f2121ba16f08 TO=889001e60b8ba74697a0a5b2783bfeef32f4e84f   # 16.6.0: only the pack rebuilds
git cat-file -e "$FROM^{commit}" 2>/dev/null && git cat-file -e "$TO^{commit}" 2>/dev/null ||
  { echo "FAIL  this checkout lacks $FROM or $TO (a shallow clone?)"; exit 1; }
pack_folder() {  # pack_folder <folder> <commit> [<age>]: a kept pack's folder, as win_keep_rerun_pack or release-keep.sh writes it
  mkdir -p "$1"
  { echo "commit=$2"
    for n in datapallas.zip datapallas-server.zip datapallas-src.zip; do echo "windows.file=$n size=1 sha256=$(printf '%064d' 0)"; done
  } > "$1/MANIFEST.txt"
  [ -z "${3:-}" ] || touch -d "$3" "$1"
}
rerun() {  # rerun <commit under test> <part> <options...>: release-rerun.sh's dry run
  local c="$1"; shift
  LOG_DIR="$LOGS" RERUN_PACKS_DIR="$PACKS" RELEASE_RERUN_RECORD="$SCRATCH/no-reruns.tsv" DRY_RUN=yes RERUN_COMMIT="$c" \
    bash asbl/ci/release-rerun.sh run "$@" 2>&1
}

echo "---- 7. a re-run's pack of the commit under test is taken ----"
rm -rf "$PACKS"; pack_folder "$PACKS/${TO:0:8}" "$TO"
for part in windows-vm-server windows-vm-electron robot; do
  out=$(rerun "$TO" "$part" --kept none); rc=$?
  check "$part --kept none: exit 0, the re-run's pack, reused" bash -c '[ "$1" = 0 ] &&
    [[ "$0" == *"BUILD  windows-pack: re-run pack $2, rebuilt from ${3:0:8} by an earlier re-run: datapallas.zip datapallas-server.zip datapallas-src.zip"* ]] &&
    [[ "$0" == *"RULE   windows-pack: reuse, built from ${3:0:8}"* ]]' "$out" "$rc" "$PACKS/${TO:0:8}" "$TO"
  check "  the lane installs from it: RELEASE_KEPT, no new pack" has "RELEASE_KEPT='$PACKS/${TO:0:8}' REBUILD_PACK='no'" "$out"
done

echo "---- 8. a re-run's pack the rule does not let stand ----"
rm -rf "$PACKS"; pack_folder "$PACKS/${FROM:0:8}" "$FROM"
out=$(rerun "$TO" windows-vm-server --kept none); rc=$?
check "STOP (exit 3), no usable pack, as with none" bash -c '[ "$1" = 3 ] && [[ "$0" == *"STOP   windows-vm-server: no usable windows-pack here"* ]]' "$out" "$rc"
out=$(REBUILD=yes rerun "$TO" windows-vm-server --kept none)
check "  REBUILD=yes: a new pack first (REBUILD_PACK=yes)" has "REBUILD_PACK='yes'" "$out"
check "  the rebuild says the new pack is kept for the re-runs after it" has "kept for the re-runs after it" "$out"

echo "---- 9. the newest pack the rule lets stand ----"
rm -rf "$PACKS"; pack_folder "$PACKS/${TO:0:8}" "$TO" '2 days ago'; pack_folder "$PACKS/${FROM:0:8}" "$FROM" '1 day ago'
out=$(rerun "$TO" robot --kept none)
check "an older pack that stands, not the newer one that does not" has "RELEASE_KEPT='$PACKS/${TO:0:8}' REBUILD_PACK='no'" "$out"

echo "---- 10. a kept folder's pack, and a re-run's ----"
KEPT_OK="$SCRATCH/artifacts/16.6.0-${TO:0:8}" KEPT_OLD="$SCRATCH/artifacts/16.6.0-${FROM:0:8}"
pack_folder "$KEPT_OK" "$TO"; pack_folder "$KEPT_OLD" "$FROM"
rm -rf "$PACKS"; pack_folder "$PACKS/${TO:0:8}" "$TO"
out=$(rerun "$TO" windows-vm-server --kept "$KEPT_OK")
check "a kept pack that stands comes first" has "RELEASE_KEPT='$KEPT_OK' REBUILD_PACK='no'" "$out"
out=$(rerun "$TO" windows-vm-server --kept "$KEPT_OLD"); rc=$?
check "  a kept pack that does not stand gives way to a re-run's pack that does" \
  bash -c '[ "$1" = 0 ] && [[ "$0" == *"RELEASE_KEPT='"'"'$2'"'"' REBUILD_PACK='"'"'no'"'"'"* ]]' "$out" "$rc" "$PACKS/${TO:0:8}"
rm -rf "$PACKS"
out=$(rerun "$TO" windows-vm-server --kept "$KEPT_OLD"); rc=$?
check "  with no re-run's pack: STOP on the kept one, as before" bash -c '[ "$1" = 3 ] && [[ "$0" == *"BUILD  windows-pack: kept $2"* ]]' "$out" "$rc" "$KEPT_OLD"

echo "---- 11. the pack step re-proved on a re-run's pack ----"
rm -rf "$PACKS"; pack_folder "$PACKS/${TO:0:8}" "$TO"
out=$(rerun "$TO" robot --kept none)
check "the record line it would write names the pack as rebuilt by an earlier re-run" \
  has "(build: re-run pack $PACKS/${TO:0:8}, rebuilt from ${TO:0:8} by an earlier re-run: " "$out"
ART="$SCRATCH/show-artifacts"; mkdir -p "$ART"
EXE=$(RELEASE_ARTIFACTS_DIR="$ART" bash asbl/ci/release-keep.sh begin windows 16.6.0 "$TO" 2>/dev/null) &&
  RELEASE_ARTIFACTS_DIR="$ART" bash asbl/ci/release-keep.sh step windows 16.6.0 "$TO" "RELEASE STEP 1/5" FAIL "the pack" "$SCRATCH/no.log" >/dev/null
show_with() {  # show_with <build field>: `show` of that execution, with one PASS robot re-run of its whole set on that build
  printf '2026-12-10T00:00:00Z\trobot\t*\t%s\tPASS\t%s\t-\t%s\t%s\n' "$TO" "$SCRATCH/robot.log" "$1" "$(basename "$EXE")" > "$SCRATCH/record.tsv"
  RELEASE_ARTIFACTS_DIR="$ART" RELEASE_RERUN_RECORD="$SCRATCH/record.tsv" RERUN_COMMIT="$TO" bash asbl/ci/release-rerun.sh show "$EXE" 2>&1
}
out=$(show_with "re-run pack $PACKS/${TO:0:8}, rebuilt from ${TO:0:8} by an earlier re-run: datapallas.zip datapallas-server.zip datapallas-src.zip")
check "  show: RELEASE STEP 1/5 verified green by it" bash -c '[[ "$0" == *"failed in RELEASE STEP 1/5"*"verified green: re-run"* ]] && [[ "$0" == *"SHOW_RESULT ready for execution 2"* ]]' "$out"
out=$(show_with "kept $ART/elsewhere: datapallas.zip datapallas-server.zip datapallas-src.zip")
check "  a re-run on a kept pack does not re-prove the pack step, as before" has "not verified yet (a re-run that rebuilt it: REBUILD=yes)" "$out"

echo
if [ "$FAILED_CASES" -eq 0 ]; then echo "ALL PASS"; exit 0; else echo "$FAILED_CASES FAILED"; exit 1; fi
