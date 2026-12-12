#!/bin/bash
# dp-ci.sh win_vm_ready (THE VM MADE READY): what every Windows run does first, with no person needed (owner, 2026-12-11:
# "Yes, do it NOW"; that night a full C: hung Docker Desktop and the VM waited 5 hours for someone). The cases:
#   1. a VM that is fine: one read, nothing changed, exit 0;
#   2. never touched: no SSH, another Windows run going, a step still running on the VM, a dry run; one at a time per VM;
#   3. Docker Desktop not answering: restarted, then the rest; one that does not come back is left to prereq (exit 0);
#      `docker`: only this;
#   4. the shrink: 40 GB or more empty inside the disk file, or 5 GB or more when C: is short; never on an unknown size;
#   5. WSL's crash dumps: turned off once, alone or with a shrink;
#   6. an image or a volume gone after the shrink: MISSING, exit 3;
#   7. C: still short: what the runs clear goes first, then MISSING with what fills the disk, exit 2; a lane of a round asks
#      for its own writes only;
#   8. the scripts: the state script changes nothing; the repair never prunes, resets, unregisters or restarts the VM, keeps
#      .wslconfig's other lines, and lists the images and volumes before it stops Docker; every docker and wsl call limited;
#   9. the callers: every lane before its prereq, win prereq, the command; the same number as release-machines.sh;
#  10. win_ssh with WIN_SSH_SECS ends, and win_docker_ok with it, when Docker hangs;
#  11. Windows' boot optimization of C: turned off once, on the VMs the owner named only; its script sets two values, no more.
# The functions are read from dp-ci.sh and run with the VM stubbed: no VM, no ssh. Takes a few seconds.
# Callers: a person or an agent, from the shell, after changing what a Windows run repairs first.
#   bash asbl/ci/tests/test-win-vm-ready.sh
# Prints PASS or FAIL per case; exit 0 when every case passes, 1 otherwise.
set -uo pipefail
cd "$(dirname "$0")/../../.." || exit 2
DP_CI="${DP_CI:-asbl/ci/dp-ci.sh}"
SCRATCH=$(mktemp -d "${TMPDIR:-/tmp}/test-win-vm-ready.XXXXXX") || exit 2
trap 'rm -rf "$SCRATCH"' EXIT
FAILED_CASES=0
check() {  # check <what> <command...>: PASS when the command succeeds
  local what="$1"; shift
  if "$@"; then echo "PASS  $what"; else echo "FAIL  $what"; FAILED_CASES=$((FAILED_CASES + 1)); fi
}
same() { [ "$1" = "$2" ] || { echo "      want: $1"; echo "      got:  $2"; return 1; }; }
function_from_dp_ci() {  # a top-level function of dp-ci.sh, as text (as test-win-npm-fresh.sh reads them)
  local start end
  start=$(grep -n -m1 "^$1() {" "$DP_CI" | cut -d: -f1)
  [ -n "$start" ] || { echo "echo 'no function $1 in $DP_CI'; false"; return 1; }
  for end in $(awk -v s="$start" 'NR > s && $0 == "}" {print NR}' "$DP_CI"); do
    sed -n "${start},${end}p" "$DP_CI" | bash -n 2>/dev/null && { sed -n "${start},${end}p" "$DP_CI"; return 0; }
  done
  return 1
}
eval "$(grep -E '^WIN_(MIN_FREE_C_GB|MIN_FREE_C_LANE_GB|DOCKER_[A-Z_]+|BOOT_OPTIMIZE_OFF_VMS)=' "$DP_CI")"
for f in win_ps_limited win_vm_state win_docker_repair win_boot_optimize_off win_c_fills win_vm_ready win_vm_ready_alone; do eval "$(function_from_dp_ci $f)"; done

# the stubs: the VM's states in order, one file each ($SCRATCH/state-1 ...; the last one is repeated), and what was called
CALLS="$SCRATCH/calls"; WIN_REPO='C:\ci\repo'
real_repair=$(declare -f win_docker_repair); real_state=$(declare -f win_vm_state); real_boot=$(declare -f win_boot_optimize_off)
win_vm_state() {
  local n; n=$(($(cat "$SCRATCH/n") + 1)); echo "$n" > "$SCRATCH/n"; echo read >> "$CALLS"
  while [ ! -e "$SCRATCH/state-$n" ] && [ "$n" -gt 1 ]; do n=$((n - 1)); done
  cat "$SCRATCH/state-$n"
}
win_docker_repair() { echo "repair $*" >> "$CALLS"; echo "WIN_DOCKER_STARTED=29.8.1 after 35 s"; echo "$REPAIR_SAYS"; }
win_boot_optimize_off() { echo boot-off >> "$CALLS"; echo "WIN_BOOT_OPTIMIZE=$BOOT_SAYS"; }
win_c_fills() { echo "         119.3 GB  ~\AppData\Local\Docker\wsl\disk\docker_data.vhdx"; }
win_temp_clean() { echo temp-clean >> "$CALLS"; }
win_wsl_crashes_clear() { echo dumps-clear >> "$CALLS"; }
win_ssh() { [ "$SSH" = yes ]; }
prereq() { [ "$FREE" = yes ]; }
win_vm_pidfile() { echo "$SCRATCH/win-e2e.pid"; }
# vm <state...>: the VM's states, "docker vhdx used c_free dumps [busy] [bootopt]" each
vm() {
  local n=0 s; rm -f "$SCRATCH"/state-*; echo 0 > "$SCRATCH/n"; : > "$CALLS"; SSH=yes FREE=yes REPAIR_SAYS="REPAIR_RESULT ok" BOOT_SAYS="turned off"
  for s in "$@"; do n=$((n + 1)); set -- $s
    [ -z "$s" ] && { : > "$SCRATCH/state-$n"; continue; }
    echo "VM_STATE docker=$1 vhdx=$2 used=$3 c_free=$4 dumps=$5 bootopt=${7:-off} busy=${6:-none}" > "$SCRATCH/state-$n"; done
}
ready() { win_vm_ready "$@" > "$SCRATCH/out" 2>&1; echo "$? $(paste -sd, "$CALLS")"; }
says() { grep -qE -- "$1" "$SCRATCH/out" || { sed 's/^/      /' "$SCRATCH/out"; return 1; }; }

echo "---- 1. a VM that is fine ----"
vm "29.8.1 45.0 38.6 95.2 off"
check "one read, nothing changed, exit 0" same "0 read" "$(ready)"
check "  says the numbers" says '^WIN_VM_READY=ok: Docker 29\.8\.1, its disk file 45\.0 GB \(38\.6 GB used\), C: 95\.2 GB free, WSL crash dumps off, Windows. boot optimization off$'

echo "---- 2. never touched ----"
vm "no 128.0 unknown 2.0 on"; SSH=no
check "no SSH: not even read, exit 0 (prereq vm says it)" same "0 " "$(ready)"
vm "no 128.0 unknown 2.0 on"; FREE=no
check "another Windows run going: not even read" same "0 " "$(ready)"
check "  and says so" says '^WIN_VM_READY=not touched: another Windows run is going'
vm "no 128.0 unknown 2.0 on dp-ci-desktop-e2e"
check "a step still running on the VM: read, not touched" same "0 read" "$(ready)"
check "  and names it" says '^WIN_VM_READY=not touched: a step still runs on the VM \(dp-ci-desktop-e2e\)$'
vm "no 128.0 unknown 2.0 on"
check "a dry run: not even read" same "0 " "$(DRY_RUN=yes ready)"
vm ""
check "the state not readable: the dumps cleared (a full C:), read again, then left" same "0 read,dumps-clear,read" "$(ready)"
vm "" "29.8.1 45.0 38.6 95.2 off"
check "  readable after that: goes on" same "0 read,dumps-clear,read" "$(ready)"
check "  and is ok" says '^WIN_VM_READY=ok: '

vm "29.8.1 45.0 38.6 95.2 off"
( flock 9; echo got > "$SCRATCH/held"; sleep 1; echo first-done >> "$CALLS" ) 9> "$SCRATCH/win-e2e.pid.ready-lock" &
until [ -e "$SCRATCH/held" ]; do sleep 0.05; done
check "a second one at the same time: waits until the first is done" same "0 first-done,read" "$(ready)"
wait

echo "---- 3. Docker Desktop not answering ----"
vm "no 45.0 unknown 95.2 off" "29.8.1 45.0 38.6 95.2 off"
check "restarted, read again, exit 0" same "0 read,repair restart,read" "$(ready)"
check "  then ok" says '^WIN_VM_READY=ok: Docker 29\.8\.1'
vm "no 128.0 unknown 95.2 on"
check "not back: no shrink, no WSL restart, exit 0: prereq vm-docker stops the lanes that need it" same "0 read,repair restart,read" "$(ready)"
check "  and says so" says '^WIN_VM_READY=Docker Desktop does not answer, not after its restart either, '
vm "no 128.0 unknown 12.8 on" "29.8.1 128.0 38.6 12.8 on"
check "then the rest, in one stop" same "0 read,repair restart,read,repair stop-and-start yes yes,read" "$(ready)"
vm "no 128.0 unknown 12.8 on" "29.8.1 128.0 38.6 12.8 on"
check "\`ready docker\`: only the restart" same "0 read,repair restart,read" "$(ready docker)"

echo "---- 4. the shrink ----"
vm "29.8.1 128.0 38.6 13.8 off" "29.8.1 42.0 38.6 99.8 off"
check "89 GB empty: stopped, shrunk, read again" same "0 read,repair stop-and-start yes no,read" "$(ready)"
check "  with the numbers" says "shrink its disk file: 128\.0 GB with 38\.6 GB used, C: has 13\.8 GB free$"
vm "29.8.1 78.7 38.6 50.0 off"; check "40.1 GB empty: shrunk" same "0 read,repair stop-and-start yes no,read" "$(ready)"
vm "29.8.1 78.5 38.6 50.0 off"; check "39.9 GB empty and C: fine: not" same "0 read" "$(ready)"
vm "29.8.1 44.0 38.6 8.0 off" "29.8.1 44.0 38.6 9.0 off" "29.8.1 39.0 38.6 13.0 off"
check "5.4 GB empty and C: short, after what the runs clear: shrunk" same "0 read,temp-clean,read,repair stop-and-start yes no,read" "$(ready)"
vm "29.8.1 128.0 unknown 50.0 off"; check "an unknown size inside: not" same "0 read" "$(ready)"
vm "29.8.1 128.0 38.6 13.8 off"; REPAIR_SAYS="REPAIR_RESULT ok"
check "a shrink that gave nothing back, C: with room enough: the run goes on" same "0 read,repair stop-and-start yes no,read" "$(ready)"

echo "---- 5. WSL's crash dumps ----"
vm "29.8.1 45.0 38.6 95.2 on" "29.8.1 45.0 38.6 95.2 off"
check "on: turned off at a restart of WSL, without a shrink" same "0 read,repair stop-and-start no yes,read" "$(ready)"
vm "29.8.1 128.0 38.6 13.8 on" "29.8.1 42.0 38.6 99.8 off"
check "on, and a lot empty: both in one stop" same "0 read,repair stop-and-start yes yes,read" "$(ready)"

echo "---- 6. an image or a volume gone ----"
vm "29.8.1 128.0 38.6 13.8 off"; REPAIR_SAYS="REPAIR_RESULT differs volume agents_data"
check "exit 3, nothing more done" same "3 read,repair stop-and-start yes no" "$(ready)"
check "  MISSING, with its name" says "^MISSING Docker's images and volumes .*: volume agents_data\. Look at the VM"

echo "---- 7. C: still short ----"
vm "29.8.1 39.0 38.6 4.1 off"
check "what the runs clear first, then exit 2" same "2 read,temp-clean,read" "$(ready)"
check "  MISSING with the numbers" says '^MISSING room on C: of the Windows VM: 4\.1 GB free, this run needs 12 GB'
check "  and what fills it" says '119\.3 GB  ~.AppData.Local.Docker.wsl.disk.docker_data\.vhdx$'
vm "29.8.1 39.0 38.6 9.0 off"; check "9 GB free: a run alone stops" same "2 read,temp-clean,read" "$(ready)"
vm "29.8.1 39.0 38.6 9.0 off"; check "  a lane of a round goes on (its start asked for the whole)" same "0 read" "$(RELEASE_PIN=abc1234 ready)"
vm "29.8.1 39.0 38.6 6.9 off"; check "  not with less than the lane itself writes" same "2 read,temp-clean,read" "$(RELEASE_PIN=abc1234 ready)"
vm "29.8.1 39.0 38.6 4.1 off" "29.8.1 39.0 38.6 13.0 off"
check "the dumps were it: goes on" same "0 read,temp-clean,read" "$(ready)"
vm "no 45.0 unknown 4.1 off"
check "Docker dead and C: full: exit 2 all the same" same "2 read,temp-clean,read,repair restart,read" "$(ready)"

echo "---- 8. the scripts ----"
eval "$real_repair"; eval "$real_state"
win_ps() { cat > "$SCRATCH/script.ps1"; printf 'noise\r\nVM_STATE docker=29.8.1 vhdx=128.1 used=38.6 c_free=13.8 dumps=on bootopt=on busy=none\r\n'; }
got=$(win_vm_state); cp "$SCRATCH/script.ps1" "$SCRATCH/state.ps1"
check "the state's line, without \\r and noise" same "VM_STATE docker=29.8.1 vhdx=128.1 used=38.6 c_free=13.8 dumps=on bootopt=on busy=none" "$got"
check "the state script changes nothing" bash -c '! grep -nE "Remove-|Stop-|Set-|New-Item|WriteAll|schtasks|shutdown|fstrim|diskpart" "$0"' "$SCRATCH/state.ps1"
win_ps() { cat > "$SCRATCH/repair.ps1"; }
win_docker_repair stop-and-start yes yes
check "every @...@ filled in" bash -c '! grep -nE "@[A-Z]+@" "$0" "$1"' "$SCRATCH/state.ps1" "$SCRATCH/repair.ps1"
check "the repair never prunes, resets, unregisters, deletes a volume or restarts the VM" \
  bash -c '! grep -niE "prune|unregister|factory|reset|volume rm|rmi|compose|Restart-Computer|shutdown(\.exe)? /" "$0"' "$SCRATCH/repair.ps1"
check "one --shutdown, WSL's, after it asked which distributions there are" \
  bash -c '[ "$(grep -c -- "--shutdown" "$0")" = 1 ] && [ "$(grep -n -- "-l -q" "$0" | cut -d: -f1)" -lt "$(grep -n -- "--shutdown" "$0" | cut -d: -f1)" ]' "$SCRATCH/repair.ps1"
order() { local l=0 n w; for w in "$@"; do n=$(grep -nF -- "$w" "$SCRATCH/repair.ps1" | tail -1 | cut -d: -f1); [ "${n:-0}" -gt "$l" ] || { echo "      not in order: $w"; return 1; }; l=$n; done; }
check "in order: listed, trimmed, stopped, .wslconfig, WSL stopped, compacted, started, compared" \
  order '$kept = @(Get-Kept)' 'fstrim -v' 'Stop-DockerDesktop $true' "[IO.File]::WriteAllText(\$wslconfig" "'compact vdisk'" "cat /proc/sys/kernel/core_pattern" 'Write-Result'
check "docker and wsl only through the time limit" bash -c '! grep -nE "^[^#]*(& |\| *)(docker|wsl)" "$0" "$1"' "$SCRATCH/state.ps1" "$SCRATCH/repair.ps1"
check "Docker Desktop's processes by its program folder, not by name" grep -qF "'C:\\Program Files\\Docker\\*'" "$SCRATCH/repair.ps1"

echo "---- 9. the callers ----"
first_calls() { function_from_dp_ci "$1" | grep -nE '^\s+(DRY_RUN=\$dry )?win_vm_ready|^\s+prereq vm |^\s+win_sync_repo|^\s+win_release_runs|win_prepare_package' | head -2 | sed -E 's/^[0-9]+:\s+//; s/^DRY_RUN=\$dry //' | cut -d' ' -f1 | paste -sd' '; }
for f in win_e2e win_desktop_packaged_e2e win_docker_e2e win_server_e2e win_robot_rerun win_release; do
  check "$f: win_vm_ready, then its prereq, before anything else" same "win_vm_ready prereq" "$(first_calls $f)"
  check "  stopped when it is not ready" grep -qE '^\s+(DRY_RUN=\$dry )?win_vm_ready \|\| (return 2|\{ echo "FAILED: .*return 1; \})$' <(function_from_dp_ci $f)
done
eval "$(function_from_dp_ci win_prereq)"
win_vm_ready() { echo "ready $*"; return "$READY"; }; prereq() { echo "prereq $*"; }
check "win prereq: ready first" same "ready |prereq vm vm-docker vm-java vm-free" "$(READY=0 win_prereq server-e2e | paste -sd'|')"
got=$(READY=2 win_prereq server-e2e); rc=$?
check "  not ready: PREREQUISITES MISSING, exit 1, no more checks" same "1 ready |PREREQUISITES MISSING (1): nothing was started. Fix what is listed above, then run the job again." "$rc $(paste -sd'|' <<< "$got")"
check "  a wrong lane: only the usage" bash -c '! grep -q "^ready" <<< "$0"' "$(READY=0 win_prereq nothing | head -1)"
check "the command win ready" grep -qE '^    ready\) shift 2; win_vm_ready "\$@"; exit \$\? ;;$' "$DP_CI"
check "the same room on C: as a round's start (release-machines.sh)" same "$(sed -n 's/^MACHINES_VM_MIN_FREE_C_GB=//p' asbl/ci/release-machines.sh)" "$WIN_MIN_FREE_C_GB"

echo "---- 10. a Docker that hangs ----"
mkdir -p "$SCRATCH/bin"; printf '#!/bin/bash\nexec sleep 30\n' > "$SCRATCH/bin/ssh"; chmod +x "$SCRATCH/bin/ssh"
win_conf_ok() { :; }; WIN_SSH_KEY=k WIN_KNOWN_HOSTS=h WIN_USER=u WIN_HOST=h WIN_CONNECT_TIMEOUT=5
eval "$(function_from_dp_ci win_ssh)"; eval "$(function_from_dp_ci win_docker_ok | sed 's/WIN_SSH_SECS=\$WIN_DOCKER_ANSWER_SECS/WIN_SSH_SECS=1/')"
PATH="$SCRATCH/bin:$PATH"; from=$SECONDS
WIN_SSH_SECS=1 win_ssh docker info; rc=$?
check "WIN_SSH_SECS=1: ended (exit 124)" same "124" "$rc"
win_docker_ok > /dev/null 2>&1; rc=$?
check "win_docker_ok: exit 2 within seconds, not never" bash -c '[ "$0" = 2 ] && [ "$1" -lt 10 ]' "$rc" "$((SECONDS - from))"
check "  with the same patience as win_vm_ready" grep -qF "dockerv=\$(WIN_SSH_SECS=\$WIN_DOCKER_ANSWER_SECS win_ssh 'docker info" "$DP_CI"

echo "---- 11. Windows' boot optimization of C: ----"
eval "$(function_from_dp_ci win_vm_ready)"   # case 9 stubbed it
win_vm_state() {
  local n; n=$(($(cat "$SCRATCH/n") + 1)); echo "$n" > "$SCRATCH/n"; echo read >> "$CALLS"
  while [ ! -e "$SCRATCH/state-$n" ] && [ "$n" -gt 1 ]; do n=$((n - 1)); done
  cat "$SCRATCH/state-$n"
}
win_docker_repair() { echo "repair $*" >> "$CALLS"; echo "$REPAIR_SAYS"; }
win_ssh() { [ "$SSH" = yes ]; }; prereq() { [ "$FREE" = yes ]; }
vm "29.8.1 45.0 38.6 95.2 off none on" "29.8.1 45.0 38.6 95.2 off none off"
check "on, VM a: turned off, read again, exit 0" same "0 read,boot-off,read" "$(WIN_VM=a ready)"
check "  the last line says off" says "^WIN_VM_READY=ok: .*, Windows' boot optimization off$"
vm "29.8.1 45.0 38.6 95.2 off none on" "29.8.1 45.0 38.6 95.2 off none off"
check "on, VM d: turned off too (dp-ci.sh lists a b c d)" same "0 read,boot-off,read" "$(WIN_VM=d ready)"
vm "29.8.1 45.0 38.6 95.2 off none off"
check "off already: one read" same "0 read" "$(WIN_VM=a ready)"
vm "29.8.1 45.0 38.6 95.2 off none on"; BOOT_SAYS="not turned off: denied"
check "not to be turned off: the run goes on" same "0 read,boot-off,read" "$(WIN_VM=a ready)"
check "  and the last line says on" says "^WIN_VM_READY=ok: .*, Windows' boot optimization on$"
vm "29.8.1 45.0 38.6 95.2 off none on"
check "a VM the owner did not name: left as it is" same "0 read" "$(WIN_BOOT_OPTIMIZE_OFF_VMS=a WIN_VM=b ready)"
check "  and the last line says on" says "^WIN_VM_READY=ok: .*, Windows' boot optimization on$"
vm "29.8.1 45.0 38.6 95.2 off dp-ci-desktop-e2e on"
check "a step still running on the VM: not touched" same "0 read" "$(WIN_VM=a ready)"
vm "29.8.1 45.0 38.6 95.2 off none on"
check "\`ready docker\`: not touched" same "0 read" "$(WIN_VM=a ready docker)"
vm "29.8.1 128.0 38.6 13.8 off none on" "29.8.1 128.0 38.6 13.8 off none off" "29.8.1 42.0 38.6 99.8 off none off"
check "with a shrink due: both" same "0 read,boot-off,read,repair stop-and-start yes no,read" "$(WIN_VM=a ready)"
eval "$real_boot"; win_ps() { cat > "$SCRATCH/boot.ps1"; }
win_boot_optimize_off
check "the script sets these two values and no other" same "Enable 'N' String|EnableAutoLayout 0 DWord" \
  "$(sed -nE 's/.*New-ItemProperty .*-Name (\S+) -Value (\S+) -PropertyType (\S+) -Force\).*/\1 \2 \3/p' "$SCRATCH/boot.ps1" | paste -sd'|')"
check "  in the two keys the state is read from" bash -c 'for k in "Dfrg\BootOptimizeFunction" "CurrentVersion\OptimalLayout"; do grep -qF "$k" "$0" && grep -qF "$k" "$1" || exit 1; done' "$SCRATCH/boot.ps1" "$SCRATCH/state.ps1"
check "  and leaves the weekly task, the services and the VM alone" bash -c '! grep -niE "ScheduledTask|ScheduledDefrag|schtasks|Service |Service$|Stop-|Remove-|Restart|shutdown|New-Item .*-Force" "$0"' "$SCRATCH/boot.ps1"

echo
if [ "$FAILED_CASES" -eq 0 ]; then echo "ALL PASS"; exit 0; fi
echo "$FAILED_CASES FAILED"; exit 1
