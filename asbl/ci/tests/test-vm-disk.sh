#!/bin/bash
# release-machines.sh THE VMS' DISK (machines_vm_disk_ready): a release round deletes Docker's unused images and build
# cache on each VM before its Windows lanes and checks C: and Docker's room, refusing with the numbers; a test run deletes
# them only when short; the press counts them as free (owner, 2026-12-10: "can this be automated into the cicd scripts for
# the windows lane?"). The cases:
#   1. the rules on numbers (machines_vm_disk_verdict): ok; C: short; Docker short; the press counting the reclaimable;
#      Docker not answering (only C:'s rule);
#   2. release: the deletion asked first, then ok, the freed space said;
#   3. release, still short after the deletion: REFUSED with the numbers, exit 2;
#   4. test: not short = no deletion; short = the deletion, then the rules again;
#   5. the VM not answering: press = WARN and exit 0, release = REFUSED and exit 2;
#   6. the press: machines_check --press asks each running VM and refuses when one is short;
#   7. the repairs of dp-ci.sh win ready: a release first has Docker answer; a disk still short after the deletion has
#      Docker's disk file shrunk, then the rules again; the press counts what that gives back; a lost image or volume refuses;
#   8. the callers: the orchestrator asks before a VM's first lane and reds its lanes on REFUSED; dp-ci.sh's Docker lane
#      asks in test mode outside a round.
# release-machines.sh is sourced; the VM is a fake asbl/ci/dp-ci.sh in a scratch folder that answers the PowerShell
# from a scenario: no VM, no SSH, nothing deleted. Takes a second.
# Callers: a person or an agent, from the shell, after changing the VMs' disk rules.
#   bash asbl/ci/tests/test-vm-disk.sh
# Prints PASS or FAIL per case; exit 0 when every case passes, 1 otherwise.
set -uo pipefail
cd "$(dirname "$0")/../../.." || exit 2
REPO_DIR=$PWD
SCRATCH=$(mktemp -d "${TMPDIR:-/tmp}/test-vm-disk.XXXXXX") || exit 2
trap 'rm -rf "$SCRATCH"' EXIT
FAILED_CASES=0
check() {  # check <what> <command...>: PASS when the command succeeds
  local what="$1"; shift
  if "$@"; then echo "PASS  $what"; else echo "FAIL  $what"; FAILED_CASES=$((FAILED_CASES + 1)); fi
}
# shellcheck source=/dev/null
. "$REPO_DIR/asbl/ci/release-machines.sh"
MACHINES_VM_MIN_FREE_C_GB=12 MACHINES_VM_DOCKER_NEED_GB=24
machines_domain_of() { echo "win10-$1"; }

# the fake VM: asbl/ci/dp-ci.sh win ps in a scratch folder; each call recorded (prune yes|no), answered from
# $SCRATCH/answer-no or answer-yes (the DISK lines for a script without or with the deletion). win ready [docker] is recorded
# in ready-calls; the full one answers $SCRATCH/ready-rc and, as a shrink would, puts answer-shrunk in answer-no's place
mkdir -p "$SCRATCH/vm/asbl/ci"
cat > "$SCRATCH/vm/asbl/ci/dp-ci.sh" <<'FAKE'
#!/bin/bash
if [ "$2" = ready ]; then
  echo "$WIN_VM ready${3:+ $3} pin=${RELEASE_PIN:-none}" >> "$FAKE_DIR/ready-calls"; [ -z "${3:-}" ] || exit 0
  [ ! -s "$FAKE_DIR/answer-shrunk" ] || cp "$FAKE_DIR/answer-shrunk" "$FAKE_DIR/answer-no"
  exit "$(cat "$FAKE_DIR/ready-rc" 2>/dev/null || echo 0)"
fi
script=$(cat)
if grep -q "'yes' -eq 'yes'" <<< "$script"; then p=yes; else p=no; fi
echo "$WIN_VM $p" >> "$FAKE_CALLS"
cat "$FAKE_DIR/answer-$p" 2>/dev/null
FAKE
export FAKE_CALLS="$SCRATCH/calls" FAKE_DIR="$SCRATCH"
answers() {  # answers <without the deletion> <with it> [<after the shrink> [<win ready's exit code>]]
  printf '%s\n' "$1" > "$SCRATCH/answer-no"; printf '%s\n' "$2" > "$SCRATCH/answer-yes"; : > "$FAKE_CALLS"; : > "$SCRATCH/ready-calls"
  rm -f "$SCRATCH/answer-shrunk" "$SCRATCH/ready-rc"; [ -z "${3:-}" ] || echo "$3" > "$SCRATCH/answer-shrunk"; echo "${4:-0}" > "$SCRATCH/ready-rc"
}
ready() { ( cd "$SCRATCH/vm" && machines_vm_disk_ready "$@" ) > "$SCRATCH/out" 2>&1; echo $?; }

echo "---- 1. the rules ----"
v=$(machines_vm_disk_verdict release 15.5 128.1 3.5 0 yes)
check "ok: C: 15.5 of 12, Docker 124.6 + 3.5 (got: $v)" bash -c '[[ "$0" == "ok C: 15.5 GB free (rule 12 GB); Docker 128.1 GB for the images: 124.6 GB free inside its disk file (128.1 GB) + 3.5 GB of C: (rule 24 GB)" ]]' "$v"
v=$(machines_vm_disk_verdict release 9.0 128.1 3.5 0 yes)
check "C: short (got: $v)" bash -c '[[ "$0" == "short C: has 9.0 GB free, under the 12 GB a round writes there (MACHINES_VM_MIN_FREE_C_GB)" ]]' "$v"
v=$(machines_vm_disk_verdict release 14.0 30.0 20.0 0 yes)
check "Docker short: 10 inside + 2 of C: = 12 (got: $v)" bash -c '[[ "$0" == "short Docker has 12.0 GB for the images (10.0 GB free inside its disk file, 2.0 GB of C: above its rule), under the 24 GB"* ]]' "$v"
v=$(machines_vm_disk_verdict press 14.0 119.3 100.0 96.0 yes)
check "press: the reclaimable counted (19.3 + 96 inside) (got: $v)" bash -c '[[ "$0" == "ok "*"117.3 GB for the images: 115.3 GB free inside its disk file (119.3 GB), 96.0 GB reclaimable counted + 2.0 GB of C:"* ]]' "$v"
v=$(machines_vm_disk_verdict release 14.0 119.3 100.0 96.0 yes)
check "release: the same numbers short before the deletion (got: ${v:0:40})" bash -c '[[ "$0" == short* ]]' "$v"
v=$(machines_vm_disk_verdict release 14.0 0 0 0 no)
check "Docker not answering: only C:'s rule (got: $v)" bash -c '[[ "$0" == "ok C: 14.0 GB free (rule 12 GB); Docker does not answer"* ]]' "$v"

echo "---- 2. release: the deletion, then ok ----"
answers "DISK c_free=14.0 vhdx=119.3 docker_used=100.0 reclaimable=96.0 docker=yes" \
        "$(printf 'DISK_FREED images: Total reclaimed space: 89.9GB; build cache: Total: 26.2GB\nDISK c_free=14.0 vhdx=119.3 docker_used=2.5 reclaimable=0.0 docker=yes')"
rc=$(ready a release)
check "exit 0, one call, with the deletion (got: rc $rc, calls $(paste -sd, "$FAKE_CALLS"))" [ "$rc:$(paste -sd, "$FAKE_CALLS")" = "0:a yes" ]
check "  the line with the numbers and what was freed" grep -q '^VM      a (win10-a) disk: C: 14.0 GB free (rule 12 GB); Docker 118.8 GB .*; freed: images: Total reclaimed space: 89.9GB' "$SCRATCH/out"

echo "---- 3. release, short after the deletion ----"
answers "DISK c_free=8.0 vhdx=20.0 docker_used=2.5 reclaimable=0.0 docker=yes" "DISK c_free=8.0 vhdx=20.0 docker_used=2.5 reclaimable=0.0 docker=yes"
rc=$(ready a release)
check "exit 2" [ "$rc" = 2 ]
check "  REFUSED with both rules' numbers" grep -q '^REFUSED VM a (win10-a) disk: C: has 8.0 GB free, under the 12 GB.*; Docker has 17.5 GB for the images' "$SCRATCH/out"

echo "---- 4. test: delete only when short ----"
answers "DISK c_free=14.0 vhdx=119.3 docker_used=30.0 reclaimable=25.0 docker=yes" "unused"
rc=$(ready a test)
check "not short: exit 0, no deletion (got: $(paste -sd, "$FAKE_CALLS"))" [ "$rc:$(paste -sd, "$FAKE_CALLS")" = "0:a no" ]
answers "DISK c_free=14.0 vhdx=119.3 docker_used=110.0 reclaimable=96.0 docker=yes" \
        "$(printf 'DISK_FREED images: x; build cache: y\nDISK c_free=14.0 vhdx=119.3 docker_used=14.0 reclaimable=0.0 docker=yes')"
rc=$(ready a test)
check "short: the deletion, then ok (got: rc $rc, calls $(paste -sd, "$FAKE_CALLS"))" [ "$rc:$(paste -sd, "$FAKE_CALLS")" = "0:a no,a yes" ]
check "  says it was short, then ok" bash -c 'grep -q "disk: short (" "$0" && grep -q "^VM      a (win10-a) disk: C: 14.0" "$0"' "$SCRATCH/out"

echo "---- 5. the VM not answering ----"
answers "ssh: connect to host: timed out" "ssh: connect to host: timed out"
rc=$(ready a press)
check "press: WARN, exit 0" bash -c '[ "$1" = 0 ] && grep -q "^WARN    VM a (win10-a) disk: not asked now" "$0"' "$SCRATCH/out" "$rc"
rc=$(ready a release)
check "release: REFUSED, exit 2" bash -c '[ "$1" = 2 ] && grep -q "^REFUSED VM a (win10-a) disk: its free space could not be read" "$0"' "$SCRATCH/out" "$rc"
: > "$FAKE_CALLS"
rc=$( ( cd "$SCRATCH/vm" && machines_vm_disk_ready a release dry ) > "$SCRATCH/out" 2>&1; echo $?)
check "dry: one WOULD line, nothing asked" bash -c '[ "$1" = 0 ] && grep -q "^WOULD   VM a (win10-a) disk: delete Docker" "$0" && [ ! -s "$2" ]' "$SCRATCH/out" "$rc" "$FAKE_CALLS"

echo "---- 6. the press ----"
check "machines_check --press asks each running VM (machines_vm_disk_ready ... press over \$growing)" \
  bash -c 'awk "/^machines_check\\(\\) \\{/,/^}/" "$0" | grep -q "for v in \$growing; do" && awk "/^machines_check\\(\\) \\{/,/^}/" "$0" | grep -q "machines_vm_disk_ready \"\$v\" press"' asbl/ci/release-machines.sh
press_one() {  # the press's VM loop alone, VM a answering $1: prints refused=<0|1>
  answers "$1" "unused"
  ( cd "$SCRATCH/vm" && refused=0 growing=" a"
    eval "$(awk '/# each running VM.s disk \(THE VMS. DISK\)/,/^    done$/' "$REPO_DIR/asbl/ci/release-machines.sh")"
    echo "refused=$refused" ) | tail -1
}
check "a running VM short: refused=1" [ "$(press_one "DISK c_free=5.0 vhdx=10.0 docker_used=9.0 reclaimable=0.0 docker=yes")" = refused=1 ]
check "a running VM fine: refused=0" [ "$(press_one "DISK c_free=15.0 vhdx=119.0 docker_used=2.0 reclaimable=0.0 docker=yes")" = refused=0 ]

echo "---- 7. the repairs ----"
answers "DISK c_free=14.0 vhdx=45.0 docker_used=2.5 reclaimable=0.0 docker=yes" "DISK c_free=14.0 vhdx=45.0 docker_used=2.5 reclaimable=0.0 docker=yes"
rc=$(ready a release)
check "release: first Docker answers, and nothing more when the disk is fine" [ "$rc:$(paste -sd, "$SCRATCH/ready-calls")" = "0:a ready docker pin=none" ]
answers "unused" "$(printf 'DISK_FREED images: x; build cache: y\nDISK c_free=8.0 vhdx=128.1 docker_used=2.5 reclaimable=0.0 docker=yes')" \
        "DISK c_free=95.0 vhdx=41.0 docker_used=2.5 reclaimable=0.0 docker=yes"
rc=$(RELEASE_PIN=abc1234 ready a release)
check "release, C: short after the deletion: the shrink (the round's rule, not a lane's), the rules again, ok" \
  [ "$rc:$(paste -sd, "$FAKE_CALLS"):$(paste -sd, "$SCRATCH/ready-calls")" = "0:a yes,a no:a ready docker pin=none,a ready pin=none" ]
check "  says both, and what the deletion freed" bash -c 'grep -q "disk: still short (C: has 8.0 GB" "$0" && grep -q "^VM      a (win10-a) disk: C: 95.0 GB free .*; freed: images: x; build cache: y$" "$0"' "$SCRATCH/out"
answers "DISK c_free=8.0 vhdx=128.1 docker_used=30.0 reclaimable=0.0 docker=yes" "DISK c_free=8.0 vhdx=128.1 docker_used=30.0 reclaimable=0.0 docker=yes" \
        "DISK c_free=100.0 vhdx=36.1 docker_used=30.0 reclaimable=0.0 docker=yes"
rc=$(ready a test)
check "test, C: short: the deletion, the shrink, ok" [ "$rc:$(paste -sd, "$FAKE_CALLS"):$(paste -sd, "$SCRATCH/ready-calls")" = "0:a no,a yes,a no:a ready pin=none" ]
answers "unused" "DISK c_free=8.0 vhdx=128.1 docker_used=2.5 reclaimable=0.0 docker=yes" "" 3
rc=$(ready a release)
check "an image or a volume gone after the shrink: REFUSED, exit 2" bash -c '[ "$1" = 2 ] && grep -q "^REFUSED VM a (win10-a) disk: an image or a volume of its Docker is gone" "$0"' "$SCRATCH/out" "$rc"
v=$(machines_vm_disk_verdict press 8.0 128.1 38.6 33.0 yes)
check "press: C: short, 122.5 GB to give back: not refused (got: $v)" bash -c '[[ "$0" == "ok C: 130.5 GB free (rule 12 GB); Docker 118.5 GB for the images"* ]]' "$v"
v=$(machines_vm_disk_verdict press 8.0 40.0 38.6 2.0 yes)
check "press: C: short, 3.4 GB to give back: refused (got: ${v:0:40})" bash -c '[[ "$0" == "short C: has 8.0 GB free"* ]]' "$v"
check "the memory script keeps WSL's crash dumps off (.wslconfig is written whole)" grep -qF "'maxCrashDumpCount=-1'" <(WIN_VM_DOCKER_MEMORY_GB=16 machines_vm_docker_memory_script)

echo "---- 8. the callers ----"
orch=asbl/ci/jenkins/release-orchestrator.sh
ready=$(awk '/^vm_ready\(\) \{/,/^}/' "$orch")
check "the orchestrator: vm_ready asks in release mode, 1 with VM_WHY on REFUSED" \
  bash -c 'grep -q "machines_vm_disk_ready \"\$v\" release" <<< "$0" && grep -q "VM_WHY=\$(grep -m1 .\^REFUSED. \"\$PARTS/.vm-\$v-disk\"" <<< "$0" && tail -2 <<< "$0" | grep -q "return 1"' "$ready"
check "  both tracks call it before their first lane, and red their lanes when it refuses" \
  bash -c 't=$(awk "/^track_vm\\(\\) \\{/,/^}/" "$0"); m=$(awk "/^vm_lanes_track\\(\\) \\{/,/^}/" "$0"); grep -q "if ! vm_up a || ! vm_ready a; then" <<< "$t" && grep -A1 "if ! vm_up a || ! vm_ready a; then" <<< "$t" | grep -q "vm_red \"\$VM_WHY\"" && grep -q "if ! vm_up \"\$v\" || ! vm_ready \"\$v\"; then" <<< "$m" && grep -A1 "if ! vm_up \"\$v\" || ! vm_ready \"\$v\"; then" <<< "$m" | grep -q "vm_red \"\$VM_WHY\"" && a=$(grep -n "vm_ready \"\$v\"" <<< "$m" | cut -d: -f1) && b=$(grep -n "for lane in \$(machines_lanes_of" <<< "$m" | tail -1 | cut -d: -f1) && [ "$a" -lt "$b" ] && a=$(grep -n "vm_ready a" <<< "$t" | cut -d: -f1) && b=$(grep -n "run_part windows-pack" <<< "$t" | cut -d: -f1) && [ "$a" -lt "$b" ]' "$orch"
check "dp-ci.sh's Docker lane: test mode outside a round" \
  bash -c 'awk "/^win_docker_e2e\\(\\) \\{/,/^}/" "$0" | grep -q "\[ -z \"\${RELEASE_PIN:-}\" \]; then win_vm_disk_test || return 2" && grep -q "^win_vm_disk_test() { bash \"\$REPO/asbl/ci/release-machines.sh\" vm-disk \"\${WIN_VM:-a}\" test; }" "$0"' asbl/ci/dp-ci.sh

echo
if [ "$FAILED_CASES" -eq 0 ]; then echo "ALL PASS"; exit 0; else echo "$FAILED_CASES FAILED"; exit 1; fi
