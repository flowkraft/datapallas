#!/bin/bash
# PROOFS_APPROVAL (asbl/ci/release-state.sh, one release only): the owner's written decision that steps 2 and 3 run no
# proof (step 2's Linux and Windows Docker proofs, step 3's two light sets and Robot). The cases:
#   1. no text: proofs-approval exits 1 and records nothing (the part runs as always);
#   2. a text without "owner approved": refused (exit 2), the text shown, nothing recorded;
#   3. a part that is no proof (the pack, a part of the other channel, no channel): refused (exit 2), nothing recorded;
#   4. "owner approved" (any case): exit 0, who and the text printed, <channel>_<part> added to approval.proofs;
#      DRY_RUN=yes prints it and records nothing;
#   5. a rehearsal with parts APPROVED: record refuses a PASS while approval.proofs does not name each of them (a docker
#      approval counts for no windows part, a red part stays red), records it once it does; require then says ok and
#      names the parts not run;
#   6. release-keep.sh: a step APPROVED is kept in the step list, read back by step-verdict, and is no failure;
#   7. release-publish.sh preflight docker (UPLOAD=no, a dry run): with the approval, the Windows VM is not checked (the
#      Windows proof is not run), said in a NOTE line. Without one it asks the VM, which this test never does.
# Every folder is a scratch one; nothing is built, started or uploaded. Takes a few seconds.
# Callers: a person or an agent, from the shell, after changing PROOFS_APPROVAL.
#   bash asbl/ci/tests/test-proofs-approval.sh
# Prints PASS or FAIL per case; exit 0 when every case passes, 1 otherwise.
set -uo pipefail
cd "$(dirname "$0")/../../.." || exit 2
SCRATCH=$(mktemp -d "${TMPDIR:-/tmp}/test-proofs-approval.XXXXXX") || exit 2
trap 'rm -rf "$SCRATCH"' EXIT
FAILED_CASES=0
check() {  # check <what> <command...>: PASS when the command succeeds
  local what="$1"; shift
  if "$@"; then echo "PASS  $what"; else echo "FAIL  $what"; FAILED_CASES=$((FAILED_CASES + 1)); fi
}
export RELEASE_STATE_DIR="$SCRATCH/state" LOG_DIR="$SCRATCH/logs" RELEASE_ARTIFACTS_DIR="$SCRATCH/artifacts"
mkdir -p "$RELEASE_STATE_DIR" "$LOG_DIR" "$RELEASE_ARTIFACTS_DIR"
unset PROOFS_APPROVAL E2E_APPROVAL E2E_APPROVAL_USER DRY_RUN RELEASE_LOG
STATE="bash asbl/ci/release-state.sh"
C=$(git rev-parse HEAD); export RELEASE_COMMIT="$C"
A="$RELEASE_STATE_DIR/$C/approval.proofs"

echo "---- 1. no text ----"
out=$($STATE proofs-approval docker linux 2>&1); rc=$?
check "no PROOFS_APPROVAL: exit 1, nothing printed or recorded" \
  bash -c '[ "$0" = 1 ] && [ -z "$1" ] && [ ! -e "$2" ]' "$rc" "$out" "$A"

echo "---- 2. a text without the phrase ----"
out=$(PROOFS_APPROVAL="skip the proofs" $STATE proofs-approval docker linux 2>&1); rc=$?
check "refused (exit 2), the text shown, nothing recorded" \
  bash -c '[ "$0" = 2 ] && [[ "$1" == *"PROOFS_APPROVAL NOT ACCEPTED"* ]] && [[ "$1" == *"PROOFS_APPROVAL text: skip the proofs"* ]] && [ ! -e "$2" ]' "$rc" "$out" "$A"

echo "---- 3. a part that is no proof ----"
for p in "windows pack" "docker robot" "windows linux" "linux" ""; do
  out=$(PROOFS_APPROVAL="owner approved" $STATE proofs-approval $p 2>&1); rc=$?
  check "'$p': refused (exit 2), nothing recorded" \
    bash -c '[ "$0" = 2 ] && [[ "$1" == *usage* ]] && [ ! -e "$2" ]' "$rc" "$out" "$A"
done

echo "---- 4. owner approved ----"
out=$(DRY_RUN=yes PROOFS_APPROVAL="owner approved" $STATE proofs-approval docker linux 2>&1); rc=$?
check "DRY_RUN=yes: accepted and printed, nothing recorded" \
  bash -c '[ "$0" = 0 ] && [[ "$1" == *"PROOFS_APPROVAL ACCEPTED"* ]] && [[ "$1" == *"dry run"* ]] && [ ! -e "$2" ]' "$rc" "$out" "$A"
out=$(PROOFS_APPROVAL="Owner  APPROVED: 16.7.0 without e2e" E2E_APPROVAL_USER=tester $STATE proofs-approval docker linux 2>&1); rc=$?
check "exit 0, who and the text printed, docker_linux recorded with them" \
  bash -c '[ "$0" = 0 ] && [[ "$1" == *"PROOFS_APPROVAL ACCEPTED on ${2:0:8} by tester"* ]] && [[ "$1" == *"PROOFS_APPROVAL text: Owner  APPROVED: 16.7.0 without e2e"* ]] &&
           grep -q "^result=APPROVED$" "$3" && grep -q "^docker_linux=.* by tester: Owner  APPROVED: 16.7.0 without e2e$" "$3"' "$rc" "$out" "$C" "$A"

echo "---- 5. a rehearsal with parts APPROVED ----"
out=$($STATE record rehearsal.docker PASS linux=APPROVED windows=APPROVED 2>&1); rc=$?
check "rehearsal.docker PASS, windows APPROVED but not in approval.proofs: refused, nothing recorded" \
  bash -c '[ "$0" = 2 ] && [[ "$1" == *"not: windows=APPROVED."* ]] && [ ! -e "$2" ]' "$rc" "$out" "$RELEASE_STATE_DIR/$C/rehearsal.docker"
PROOFS_APPROVAL="owner approved" $STATE proofs-approval docker windows >/dev/null
out=$($STATE record rehearsal.docker PASS linux=FAIL windows=APPROVED 2>&1); rc=$?
check "a red part stays red: rehearsal.docker PASS with linux FAIL refused" \
  bash -c '[ "$0" = 2 ] && [[ "$1" == *"not: linux=FAIL."* ]]' "$rc" "$out"
out=$($STATE record rehearsal.docker PASS linux=APPROVED windows=APPROVED 2>&1); rc=$?
check "both docker parts approved: recorded PASS" bash -c '[ "$0" = 0 ]' "$rc"
out=$($STATE require rehearsal.docker 2>&1); rc=$?
check "require rehearsal.docker ok, naming the parts not run" \
  bash -c '[ "$0" = 0 ] && [[ "$1" == *"not run, owner approved (approval.proofs): linux=APPROVED windows=APPROVED"* ]]' "$rc" "$out"
out=$($STATE record rehearsal.windows PASS pack=PASS server_light=APPROVED electron_light=PASS robot=PASS 2>&1); rc=$?
check "a docker approval counts for no windows part: rehearsal.windows server_light APPROVED refused" \
  bash -c '[ "$0" = 2 ] && [[ "$1" == *"not: server_light=APPROVED."* ]]' "$rc" "$out"
for p in server_light electron_light robot; do PROOFS_APPROVAL="owner approved" $STATE proofs-approval windows "$p" >/dev/null; done
out=$($STATE record rehearsal.windows PASS pack=APPROVED server_light=APPROVED electron_light=APPROVED robot=APPROVED 2>&1); rc=$?
check "the pack is never approved: rehearsal.windows with pack APPROVED refused" \
  bash -c '[ "$0" = 2 ] && [[ "$1" == *"not: pack=APPROVED."* ]]' "$rc" "$out"
out=$($STATE record rehearsal.windows PASS pack=PASS server_light=APPROVED electron_light=APPROVED robot=APPROVED 2>&1); rc=$?
check "the three windows proofs approved, the pack PASS: recorded PASS, require ok" \
  bash -c '[ "$0" = 0 ] && '"$STATE"' require rehearsal.windows | grep -q "server_light=APPROVED electron_light=APPROVED robot=APPROVED"' "$rc"
check "approval.proofs: one header, five parts" \
  bash -c '[ "$(grep -c "^result=" "$0")" = 1 ] && [ "$(grep -cE "^(docker|windows)_[a-z_]+=" "$0")" = 5 ]' "$A"

echo "---- 6. release-keep.sh ----"
KEEP="bash asbl/ci/release-keep.sh"
F=$($KEEP begin docker 9.9.9 "$C" 2>&1)
$KEEP step docker 9.9.9 "$C" "DOCKER RELEASE STEP 2/6" PASS "the build" >/dev/null
out=$($KEEP step docker 9.9.9 "$C" "DOCKER RELEASE STEP 3/6" APPROVED "Linux proof: not run" 2>&1); rc=$?
check "a step APPROVED is kept" bash -c '[ "$0" = 0 ] && [[ "$1" == *"STEP  DOCKER RELEASE STEP 3/6 APPROVED"* ]]' "$rc" "$out"
check "  step-verdict reads it back" bash -c '[ "$('"$KEEP"' step-verdict docker 9.9.9 "$0" "DOCKER RELEASE STEP 3/6")" = APPROVED ]' "$C"
$KEEP step docker 9.9.9 "$C" "DOCKER RELEASE STEP 4/6" FAIL "Windows proof" >/dev/null
out=$($KEEP failures "$F" docker 2>&1)
check "  no failure for it; a FAIL step still is one" \
  bash -c '[[ "$0" != *"STEP 3/6"* ]] && [[ "$0" == *"STEP 4/6"* ]]' "$out"
out=$($KEEP step docker 9.9.9 "$C" "DOCKER RELEASE STEP 5/6" SKIPPED "keep" 2>&1); rc=$?
check "  any other verdict still refused" bash -c '[ "$0" = 2 ]' "$rc"

echo "---- 7. release-publish.sh preflight docker ----"
out=$(PROOFS_APPROVAL="owner approved" UPLOAD=no DRY_RUN=yes RELEASE_PUBLISH_ENV="$SCRATCH/no-release-publish.env" \
      bash asbl/ci/release-publish.sh preflight docker 2>&1)
check "approved: the Windows VM is not checked, said in a NOTE line" \
  bash -c '[[ "$0" == *"NOTE the Windows VM is not checked: PROOFS_APPROVAL says owner approved"* ]] && [[ "$0" != *"Windows VM answers"* ]]' "$out"
check "  the dry run recorded nothing" bash -c '[ "$(grep -c "^docker_windows=" "$0")" = 1 ]' "$A"

if [ "$FAILED_CASES" = 0 ]; then echo "ALL PASS  test-proofs-approval"; exit 0; fi
echo "FAILED  $FAILED_CASES case(s)  test-proofs-approval"; exit 1
