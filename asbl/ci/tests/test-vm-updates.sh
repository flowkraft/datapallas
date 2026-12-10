#!/bin/bash
# release-machines.sh THE VMS' UPDATES (machines_vm_updates): a round holds Windows Update and the Store's app updates on
# each VM it uses, from before the VM's first Windows lane to the round's end, and lets go only what it held (owner,
# 2026-12-10: "yes, hold Store updates too in TODO 4"). The cases:
#   1. hold: the VM confirms = exit 0 with what it held; an update still installing = REFUSED, exit 2; no answer = REFUSED;
#   2. let-go: the VM confirms = exit 0; the VM off = WARN, nothing asked; no answer = WARN, exit 0;
#   3. dry: one WOULD line, nothing asked;
#   4. the PowerShell: the Pause* values and the Store policy, the marker file, a hold by hand left as it is, the let-go
#      lifting only what the marker names, the wait and the pause's length filled in;
#   5. the orchestrator: the hold after the disk check and before the first lane, written in started.txt; the let-go
#      once, before a VM's shutdown and at the round's end;
#   6. release-rehearsal.sh stop: the held updates let go before the VMs are shut down.
# release-machines.sh is sourced; the VM is a fake asbl/ci/dp-ci.sh in a scratch folder that answers the PowerShell from
# a scenario: no VM, no SSH, nothing changed. Takes a second.
# Callers: a person or an agent, from the shell, after changing how a round holds the VMs' updates.
#   bash asbl/ci/tests/test-vm-updates.sh
# Prints PASS or FAIL per case; exit 0 when every case passes, 1 otherwise.
set -uo pipefail
cd "$(dirname "$0")/../../.." || exit 2
REPO_DIR=$PWD
SCRATCH=$(mktemp -d "${TMPDIR:-/tmp}/test-vm-updates.XXXXXX") || exit 2
trap 'rm -rf "$SCRATCH"' EXIT
FAILED_CASES=0
check() {  # check <what> <command...>: PASS when the command succeeds
  local what="$1"; shift
  if "$@"; then echo "PASS  $what"; else echo "FAIL  $what"; FAILED_CASES=$((FAILED_CASES + 1)); fi
}
# shellcheck source=/dev/null
. "$REPO_DIR/asbl/ci/release-machines.sh"
machines_domain_of() { echo "win10-$1"; }
VM_STATE=running
machines_vm_state() { echo "$VM_STATE"; }

# the fake VM: asbl/ci/dp-ci.sh win ps in a scratch folder; each call recorded (hold|let-go), answered from $SCRATCH/answer
mkdir -p "$SCRATCH/vm/asbl/ci"
cat > "$SCRATCH/vm/asbl/ci/dp-ci.sh" <<'FAKE'
#!/bin/bash
script=$(cat)
if grep -q "'hold' -eq 'hold'" <<< "$script"; then w=hold; elif grep -q "'let-go' -eq 'hold'" <<< "$script"; then w=let-go; else w=other; fi
echo "$WIN_VM $w" >> "$FAKE_CALLS"
cat "$FAKE_DIR/answer" 2>/dev/null
FAKE
export FAKE_CALLS="$SCRATCH/calls" FAKE_DIR="$SCRATCH"
answer() { printf '%s\n' "$1" > "$SCRATCH/answer"; : > "$FAKE_CALLS"; }
updates() { ( cd "$SCRATCH/vm" && machines_vm_updates "$@" ) > "$SCRATCH/out" 2>&1; echo $?; }
calls() { paste -sd, "$FAKE_CALLS"; }

echo "---- 1. hold ----"
answer "$(printf 'something\nUPDATES_HELD Windows Update paused until 2026-12-17T01:00:00Z; the Store'"'"'s app updates off (policy AutoDownload=2)')"
rc=$(updates hold a)
check "confirmed: exit 0, one hold call (got: rc $rc, calls $(calls))" [ "$rc:$(calls)" = "0:a hold" ]
check "  the line says what was held" grep -q "^VM      a (win10-a) updates held: Windows Update paused until 2026-12-17T01:00:00Z; the Store's app updates off" "$SCRATCH/out"
answer "UPDATES_BUSY Windows Update is still installing an update after 1800 s"
rc=$(updates hold a)
check "an update installing: exit 2" [ "$rc" = 2 ]
check "  REFUSED with the reason" grep -q "^REFUSED VM a (win10-a) updates: Windows Update is still installing an update after 1800 s: its lanes would meet it" "$SCRATCH/out"
answer "ssh: connect to host: timed out"
rc=$(updates hold a)
check "no answer: exit 2, REFUSED" bash -c '[ "$1" = 2 ] && grep -q "^REFUSED VM a (win10-a) updates: not held, the VM did not confirm (ssh: connect" "$0"' "$SCRATCH/out" "$rc"

echo "---- 2. let-go ----"
answer "UPDATES_LET_GO Windows Update resumed; the Store's app updates back on"
rc=$(updates let-go a)
check "confirmed: exit 0, one let-go call (got: rc $rc, calls $(calls))" [ "$rc:$(calls)" = "0:a let-go" ]
check "  the line says what was let go" grep -q "^VM      a (win10-a) updates let go: Windows Update resumed; the Store's app updates back on" "$SCRATCH/out"
VM_STATE=off; answer "unused"
rc=$(updates let-go a)
check "the VM off: exit 0, WARN, nothing asked" bash -c '[ "$1" = 0 ] && grep -q "^WARN    VM a (win10-a) updates: the VM is off" "$0" && [ ! -s "$2" ]' "$SCRATCH/out" "$rc" "$FAKE_CALLS"
VM_STATE=running; answer "ssh: connect to host: timed out"
rc=$(updates let-go a)
check "no answer: exit 0, WARN with the command to run" bash -c '[ "$1" = 0 ] && grep -q "^WARN    VM a (win10-a) updates: not let go, .*vm-updates a let-go" "$0"' "$SCRATCH/out" "$rc"

echo "---- 3. dry ----"
answer "unused"
rc=$(updates hold a dry)
check "hold dry: WOULD, nothing asked" bash -c '[ "$1" = 0 ] && grep -q "^WOULD   VM a (win10-a) updates: wait while one installs" "$0" && [ ! -s "$2" ]' "$SCRATCH/out" "$rc" "$FAKE_CALLS"
rc=$(updates let-go a dry)
check "let-go dry: WOULD, nothing asked" bash -c '[ "$1" = 0 ] && grep -q "^WOULD   VM a (win10-a) updates: lift what the round held" "$0" && [ ! -s "$2" ]' "$SCRATCH/out" "$rc" "$FAKE_CALLS"

echo "---- 4. the PowerShell ----"
MACHINES_VM_UPDATES_WAIT_SECS=1800 MACHINES_VM_UPDATES_HOLD_DAYS=7
hold=$(machines_vm_updates_script hold); letgo=$(machines_vm_updates_script let-go)
check "the wait and the pause's length filled in" bash -c 'grep -q "\$waited -lt 1800)" <<< "$0" && grep -q "AddDays(7)" <<< "$0" && ! grep -q "@[A-Z]*@" <<< "$0"' "$hold"
check "the six Pause* values (UX\\Settings)" bash -c 'for n in PauseUpdatesStartTime PauseFeatureUpdatesStartTime PauseQualityUpdatesStartTime PauseUpdatesExpiryTime PauseFeatureUpdatesEndTime PauseQualityUpdatesEndTime; do grep -q "$n" <<< "$0" || exit 1; done; grep -qF "HKLM:\\SOFTWARE\\Microsoft\\WindowsUpdate\\UX\\Settings" <<< "$0"' "$hold"
check "the Store: policy AutoDownload=2, a DWord" bash -c 'grep -qF "HKLM:\\SOFTWARE\\Policies\\Microsoft\\WindowsStore" <<< "$0" && grep -q "Set-ItemProperty \$sp -Name AutoDownload -Value 2 -Type DWord" <<< "$0"' "$hold"
check "waits on the installer (IsBusy), then UPDATES_BUSY" bash -c 'grep -q "Microsoft.Update.Installer).IsBusy" <<< "$0" && grep -q "UPDATES_BUSY" <<< "$0"' "$hold"
check "a pause by hand (no marker) left as it is" bash -c 'grep -q "paused by hand until .*left as it is" <<< "$0" && grep -q "\$byHand = .*-gt \$now" <<< "$0"' "$hold"
check "a Store policy by hand left as it is" bash -c 'grep -q "\$p -eq 2 -and -not (\$mine -contains .store.)" <<< "$0"' "$hold"
check "the marker written with what was set" bash -c 'grep -qF "C:\\dp-ci\\updates-held-by-a-release-round.txt" <<< "$0" && grep -q "Set-Content -Path \$mark -Value \$rec" <<< "$0"' "$hold"
check "let-go: nothing without the marker" bash -c 'grep -q "if (-not (Test-Path \$mark)) { .UPDATES_LET_GO nothing" <<< "$0"' "$letgo"
check "let-go: the pause lifted only when it is still the round's" bash -c 'grep -q "PauseUpdatesExpiryTime -eq \$w\[0\].Substring(3)" <<< "$0" && grep -q "pause changed since the round set it" <<< "$0"' "$letgo"
check "let-go: the Store policy removed only when the marker names it" bash -c 'grep -B1 "Remove-ItemProperty \$sp -Name AutoDownload" <<< "$0" | grep -q "\$mine -contains .store."' "$letgo"
check "the dispatch: vm-updates <name> hold|let-go" bash -c 'grep -q "^    vm-updates) " "$0" && grep -q "machines_vm_updates \"\$3\" \"\$2\"; exit \$?" "$0"' asbl/ci/release-machines.sh

echo "---- 5. the orchestrator ----"
orch=asbl/ci/jenkins/release-orchestrator.sh
track=$(awk '/^vm_lanes_track\(\) \{/,/^}/' "$orch")
check "held after the disk check, before the first lane" \
  bash -c 'd=$(grep -n "machines_vm_disk_ready \"\$v\" release" <<< "$0" | cut -d: -f1); h=$(grep -n "machines_vm_updates hold \"\$v\"" <<< "$0" | cut -d: -f1); b=$(grep -n "for lane in \$(machines_lanes_of" <<< "$0" | tail -1 | cut -d: -f1); [ -n "$d" ] && [ -n "$h" ] && [ -n "$b" ] && [ "$d" -lt "$h" ] && [ "$h" -lt "$b" ]' "$track"
check "  only when the disk passed, and a refusal reds the lanes" bash -c 'grep -B4 "machines_vm_updates hold" <<< "$0" | grep -q "if ! grep -q .\^REFUSED. \"\$PARTS/.vm-\$v-disk\"" && grep -q "machines_vm_updates hold .*>> \"\$PARTS/.vm-\$v-disk\"" <<< "$0"' "$track"
check "  written in started.txt (kind updates, real runs only)" bash -c 'grep -q "\[ \"\$DRY\" = yes \] || printf .*updates-%s.tupdates.t%s.treal" <<< "$0"' "$track"
# vm_updates_let_go run on its own: once, and only when started.txt names the hold
eval "$(awk '/^vm_updates_let_go\(\) \{/,/^}/' "$orch")"
machines_vm_updates() { echo "$1 $2 ${3:-}" >> "$SCRATCH/letgo-calls"; }
PARTS="$SCRATCH/parts"; mkdir -p "$PARTS"; DRY=no; : > "$SCRATCH/letgo-calls"
printf '2026-12-10T01:00:00Z\tvm-a\tdomain\ta\treal\tVM a started\n' > "$PARTS/started.txt"
vm_updates_let_go a >/dev/null
check "let-go: nothing when the run held nothing" [ ! -s "$SCRATCH/letgo-calls" ]
printf '2026-12-10T01:00:01Z\tupdates-a\tupdates\ta\treal\theld\n' >> "$PARTS/started.txt"
vm_updates_let_go a >/dev/null; vm_updates_let_go a >/dev/null
check "let-go: once when held, its rc written (got: $(paste -sd, "$SCRATCH/letgo-calls"))" bash -c '[ "$(paste -sd, "$0")" = "let-go a " ] && [ -e "$1/updates-a.rc" ]' "$SCRATCH/letgo-calls" "$PARTS"
check "vm_down lets go first, before the shutdown" bash -c 'awk "/^vm_down\\(\\) \\{/,/^}/" "$0" | sed -n 2p | grep -q "^  vm_updates_let_go \"\$1\""' "$orch"
check "the round's end lets go every VM it used, before the zram swap goes" bash -c 'f=$(awk "/^finish\\(\\) \\{/,/^}/" "$0"); a=$(grep -n "for vm in \$RUN_VMS; do vm_updates_let_go \"\$vm\"; done" <<< "$f" | cut -d: -f1); b=$(grep -n "machines_host_zram_swap_off" <<< "$f" | cut -d: -f1); [ -n "$a" ] && [ -n "$b" ] && [ "$a" -lt "$b" ]' "$orch"

echo "---- 6. the stop ----"
stopf=$(awk '/^stop_what_the_runs_started\(\) \{/,/^}/' asbl/ci/jenkins/release-rehearsal.sh)
check "stop collects the updates lines" bash -c 'grep -q "updates)   updates=\"\$updates \$name\" ;;" <<< "$0"' "$stopf"
check "  and lets them go before the VMs' shutdown" bash -c 'a=$(grep -n "machines_vm_updates let-go \"\$vm\"" <<< "$0" | cut -d: -f1); b=$(grep -n "machines_vm_shutdown \"\$vm\"" <<< "$0" | cut -d: -f1); [ -n "$a" ] && [ -n "$b" ] && [ "$a" -lt "$b" ]' "$stopf"

echo
if [ "$FAILED_CASES" -eq 0 ]; then echo "ALL PASS"; exit 0; else echo "$FAILED_CASES FAILED"; exit 1; fi
