#!/bin/bash
# The targeted-run package shortcut of asbl/ci/dp-ci.sh (prepare_package -> targeted_run_package_shortcut,
# E2E_TARGETED_RUN_PACKAGE_SHORTCUT): a targeted `dp-ci.sh e2e` whose e2e package was built from an earlier commit asks the
# release's rule first, and rebuilds in full (Maven + the JUnit suite, 25 min) only when it must. The cases:
#   1. nothing the package ships changed (a spec only): the package is used as it is, no Maven, the stamp unchanged, the
#      line E2E_PACKAGE_SHORTCUT mode=as-is; the rule is asked with the stamp's commit, the commit under test and the checkout;
#   2. a plain db-template file changed: copied into the package and the testground, no Maven, the stamp gets its second
#      line, the line E2E_PACKAGE_SHORTCUT mode=copied-plain-files ... files_copied=1;
#   3. the full rebuild, as before, with the reason on a "package:" line: a Java change; a db-template file package_rsync
#      refuses (the assembler names it); a rule that cannot answer (RR_NOTE); a full run; the light set; the sign-in file;
#      RELEASE_PIN; E2E_REUSE_BUILD; a runner; the switch at no; a switch value that is neither yes nor no; a dirty tree;
#      a stamp of two lines; no package;
#   4. E2E_PACKAGE given: the loop's own path, the shortcut never asked;
#   5. the wiring: prepare_package asks the shortcut after the E2E_REUSE_BUILD refusal and before the full rebuild; the
#      launcher hands E2E_TARGETED_RUN_PACKAGE_SHORTCUT and RELEASE_PIN to the CI container; release-rerun.sh's Linux
#      re-runs set the switch to no; the header documents it.
# prepare_package, package_rsync and the shortcut are taken from dp-ci.sh as they are; they run in a scratch git repository
# whose asbl/ci/reuse-or-rebuild.sh is a stand-in (the files git says changed, frend/reporting/e2e/ left out as the real
# rule leaves it out), with Maven a stub that records its calls. Nothing is built or started. Takes a few seconds.
# Callers: a person or an agent, from the shell, after changing prepare_package or the shortcut.
#   bash asbl/ci/tests/test-e2e-package-shortcut.sh
# Prints PASS or FAIL per case; exit 0 when every case passes, 1 otherwise.
set -uo pipefail
cd "$(dirname "$0")/../../.." || exit 2
HERE=$(pwd)
DP_CI="$HERE/asbl/ci/dp-ci.sh"
RERUN="$HERE/asbl/ci/release-rerun.sh"
SCRATCH=$(mktemp -d "${TMPDIR:-/tmp}/test-e2e-package-shortcut.XXXXXX") || exit 2
trap 'rm -rf "$SCRATCH"' EXIT
FAILED_CASES=0
check() {  # check <what> <command...>: PASS when the command succeeds
  local what="$1"; shift
  if "$@"; then echo "PASS  $what"; else echo "FAIL  $what"; FAILED_CASES=$((FAILED_CASES + 1)); fi
}
same() {  # same <expected> <actual>: equal, or both printed
  [ "$1" = "$2" ] && return 0
  printf '      expected: %s\n      actual:   %s\n' "$1" "$2"; return 1
}
has() {  # has <text> <output>: the output holds the text, else it is printed
  grep -qF -- "$1" <<< "$2" && return 0
  echo "      no \"$1\" in:"; printf '%s\n' "$2" | tail -8 | sed 's/^/        /'; return 1
}
before() {  # before <text> <later text> <text to search>: the first line with <text> comes before the first with <later text>
  local a b; a=$(grep -n -m1 -F -- "$1" <<< "$3" | cut -d: -f1); b=$(grep -n -m1 -F -- "$2" <<< "$3" | cut -d: -f1)
  [ -n "$a" ] && [ -n "$b" ] && [ "$a" -lt "$b" ] || { echo "      \"$1\" at line ${a:-none}, \"$2\" at line ${b:-none}"; return 1; }
}
# function_from_dp_ci <name> [indent]: the function's definition in dp-ci.sh, up to the first closing brace at its indent
# at which the text parses (as test-packaged-lanes.sh takes it)
function_from_dp_ci() {
  local indent="${2:-}" start end
  start=$(grep -n -m1 "^$indent$1() {" "$DP_CI" | cut -d: -f1)
  [ -n "$start" ] || { echo "echo 'no function $1 in $DP_CI'; false"; return 1; }
  for end in $(awk -v s="$start" -v closing="$indent}" 'NR > s && $0 == closing {print NR}' "$DP_CI"); do
    sed -n "${start},${end}p" "$DP_CI" | bash -n 2>/dev/null && { sed -n "${start},${end}p" "$DP_CI"; return 0; }
  done
  return 1
}
unset E2E_MODE E2E_SPEC E2E_GREP E2E_PACKAGE E2E_REUSE_BUILD E2E_RUNNER RELEASE_PIN E2E_TARGETED_RUN_PACKAGE_SHORTCUT

# ---- the scratch repository: commit A (the package's), and from A: B (a plain db-template change), C (a db-template file
# the assembler names), D (Java), E (a spec only) ----
REPO="$SCRATCH/repo"; mkdir -p "$REPO"; cd "$REPO" || exit 2
DT=asbl/src/main/external-resources/db-template
PKG=asbl/target/package/verified-db-noexe/DataPallas
TG=frend/reporting/testground/e2e
git init -q . && git config user.email t@t.invalid && git config user.name t && git config commit.gpgsign false
mkdir -p "$DT/_apps/agora" "$DT/config" asbl/src/main/java asbl/ci bkend frend/reporting/e2e
printf 'asbl/target/\nfrend/reporting/testground/\n' > .gitignore
echo "page v1" > "$DT/_apps/agora/page.txt"
echo "<generated>1</generated>" > "$DT/config/generated.xml"
echo 'class NoExeAssembler { String f = "generated.xml"; }' > asbl/src/main/java/NoExeAssembler.java
echo "class Foo {}" > bkend/Foo.java
echo "test('one')" > frend/reporting/e2e/one.spec.ts
# the stand-in for the release's rule: what git says changed, the e2e suite left out (never shipped); FAKE_RR_NOTE = a rule
# that cannot answer. Each call is recorded.
cat > asbl/ci/reuse-or-rebuild.sh <<'EOF'
reuse_or_rebuild() {
  echo "rule $1 $2 $3" >> "$CALLS"
  RR_NOTE="${FAKE_RR_NOTE:-}"
  RR_WHY_E2E_PACKAGE=$(git -C "$3" diff --no-renames --name-only "$1" "$2" | grep -v '^frend/reporting/e2e/' | paste -sd' ')
  if [ -n "$RR_NOTE" ]; then RR_E2E_PACKAGE=rebuild RR_WHY_E2E_PACKAGE="(unknown commit)"
  elif [ -z "$RR_WHY_E2E_PACKAGE" ]; then RR_E2E_PACKAGE=reuse
  else RR_E2E_PACKAGE=rebuild; fi
}
EOF
git add -A && git commit -qm A && A=$(git rev-parse --short HEAD)
commit_from_a() {  # commit_from_a <name> <file> <content>: a commit on A changing that file; prints its short hash
  git checkout -q "$A" && echo "$3" > "$2" && git commit -qam "$1" && git rev-parse --short HEAD
}
B=$(commit_from_a B "$DT/_apps/agora/page.txt" "page v2")
C=$(commit_from_a C "$DT/config/generated.xml" "<generated>2</generated>")
D=$(commit_from_a D bkend/Foo.java "class Foo { int x; }")
E=$(commit_from_a E frend/reporting/e2e/one.spec.ts "test('one, fixed')")

# ---- the functions as dp-ci.sh has them, Maven a stub ----
for f in reuse_listed reuse_build_ok e2e_mode_checked; do eval "$(function_from_dp_ci "$f")"; done
eval "$(grep -m1 '^  PKG_STAMP=' "$DP_CI")"
eval "$(grep -m1 '^  package_stamp() {' "$DP_CI")"
for f in package_rsync targeted_run_package_shortcut prepare_package; do eval "$(function_from_dp_ci "$f" "  ")"; done
CALLS="$SCRATCH/calls"
mvn_build() { echo "mvn_build" >> "$CALLS"; }
mvn() { echo "mvn $*" >> "$CALLS"; mkdir -p "$PKG"; }

# fresh <tree commit> <stamp text>: the checkout on that commit, the package as built from A (generated.xml as the assembler
# rewrote it, so not a verbatim copy), the testground a copy of it, that stamp; no calls yet
fresh() {
  git checkout -q -f "$1" && rm -rf asbl/target frend/reporting/testground && mkdir -p "$PKG/_apps/agora" "$PKG/config" &&
    echo "page v1" > "$PKG/_apps/agora/page.txt" && echo "<generated rewritten>1</generated>" > "$PKG/config/generated.xml" &&
    mkdir -p "$(dirname "$TG")" && cp -r "$PKG" "$TG" && printf '%s' "$2" > "$PKG_STAMP" && : > "$CALLS"
}
# run_prepare <SHA> [VAR=value ...]: prepare_package as the e2e step runs it, targeted unless the variables say otherwise
PKG_RSYNC_COPIED=0
run_prepare() {
  local sha="$1" kv; shift
  OUT=$(E2E_SPEC='/features/one\.spec\.ts$' E2E_GREP=''; for kv in "$@"; do export "$kv"; done
        SHA="$sha"; prepare_package 2>&1); RC=$?
}
mvn_calls() { grep -c '^mvn' "$CALLS"; }

# ---- 1. nothing the package ships changed: used as it is ----
fresh "$E" "$A"$'\n'; run_prepare "$E"
check "a spec only changed: rc 0, no Maven, the stamp still the one line $A" same "0 0 $A" "$RC $(mvn_calls) $(cat "$PKG_STAMP")"
check "  the run says the package was used as it is" has "E2E_PACKAGE_SHORTCUT mode=as-is built_from=$A commit_under_test=$E files_copied=0" "$OUT"
check "  the rule was asked with the stamp's commit, the commit under test and the checkout" same "rule $A $E $REPO" "$(grep '^rule' "$CALLS")"

# ---- 2. a plain db-template file changed: copied in ----
fresh "$B" "$A"$'\n'; run_prepare "$B"
check "a plain db-template change: rc 0, no Maven" same "0 0" "$RC $(mvn_calls)"
check "  the file copied into the package and the testground" same "page v2 page v2" "$(cat "$PKG/_apps/agora/page.txt") $(cat "$TG/_apps/agora/page.txt")"
check "  the stamp: the package's commit, then the copy's line" same "$A|rsync $B files_copied=1" "$(paste -sd'|' "$PKG_STAMP")"
check "  the run says the files were copied" has "E2E_PACKAGE_SHORTCUT mode=copied-plain-files built_from=$A commit_under_test=$B files_copied=1" "$OUT"

# ---- 3. the full rebuild, as before, each with its reason ----
full_rebuild() {  # full_rebuild <what> <reason text>: Maven ran (clean install, then prepareForE2E), the stamp is the commit, the reason said
  check "$1: the full rebuild, the stamp then $SHA_UNDER_TEST" same "0 2 $SHA_UNDER_TEST" "$RC $(mvn_calls) $(cat "$PKG_STAMP")"
  check "  the reason said: $2" has "$2" "$OUT"
  check "  no E2E_PACKAGE_SHORTCUT line" same 0 "$(grep -c '^E2E_PACKAGE_SHORTCUT' <<< "$OUT")"
}
SHA_UNDER_TEST=$D; fresh "$D" "$A"$'\n'; run_prepare "$D"
full_rebuild "a Java change" "change(s) the package holds are not db-template files a copy can bring in: bkend/Foo.java"
SHA_UNDER_TEST=$C; fresh "$C" "$A"$'\n'; run_prepare "$C"
full_rebuild "a db-template file the assembler names" "not every changed db-template file is a plain copy in the package"
check "  package_rsync copied nothing" same "<generated rewritten>1</generated>" "$(cat "$TG/config/generated.xml")"
SHA_UNDER_TEST=$B
fresh "$B" "$A"$'\n'; run_prepare "$B" FAKE_RR_NOTE="git cannot read it"
full_rebuild "a rule that cannot answer" "the rule (asbl/ci/reuse-or-rebuild.sh) cannot answer: git cannot read it"
fresh "$B" "$A"$'\n'; run_prepare "$B" E2E_SPEC=
full_rebuild "a full run" "a full run (E2E_SPEC and E2E_GREP empty)"
check "  the rule not even asked" same 0 "$(grep -c '^rule' "$CALLS")"
fresh "$B" "$A"$'\n'; run_prepare "$B" E2E_SPEC=light
full_rebuild "the light set" "E2E_SPEC=light, the light set, is a release's check"
fresh "$B" "$A"$'\n'; run_prepare "$B" E2E_SPEC='/features/auth-authorization-server\.spec\.ts$'
full_rebuild "the sign-in file" "the sign-in file (auth-authorization-server) is a release's lane"
fresh "$B" "$A"$'\n'; run_prepare "$B" RELEASE_PIN="$B"
full_rebuild "RELEASE_PIN" "a release's execution (RELEASE_PIN)"
fresh "$B" "$A"$'\n'; run_prepare "$B" E2E_REUSE_BUILD=image-and-zips
full_rebuild "E2E_REUSE_BUILD" "a release's re-run (E2E_REUSE_BUILD=image-and-zips)"
fresh "$B" "$A"$'\n'; run_prepare "$B" E2E_RUNNER=1
full_rebuild "a runner" "a runner's lane (E2E_RUNNER=1)"
fresh "$B" "$A"$'\n'; run_prepare "$B" E2E_TARGETED_RUN_PACKAGE_SHORTCUT=no
full_rebuild "the switch at no" "E2E_TARGETED_RUN_PACKAGE_SHORTCUT=no"
fresh "$B" "$A"$'\n'; run_prepare "$B" E2E_TARGETED_RUN_PACKAGE_SHORTCUT=off
full_rebuild "a switch value neither yes nor no" "E2E_TARGETED_RUN_PACKAGE_SHORTCUT='off' is neither yes nor no"
fresh "$B" "$A"$'\n'; run_prepare "$B" E2E_TARGETED_RUN_PACKAGE_SHORTCUT=yes
check "the switch at yes: the same as empty, the file copied" same "0 0" "$RC $(mvn_calls)"
SHA_UNDER_TEST="$B-dirty"; fresh "$B" "$A"$'\n'; run_prepare "$B-dirty"
full_rebuild "a dirty tree" "the tree has changes ($B-dirty), so it is no commit to compare"
SHA_UNDER_TEST=$B; fresh "$B" "$A"$'\n'"rsync $E files_copied=1"$'\n'; run_prepare "$B"
full_rebuild "a stamp of two lines" "a shortcut changed this package already (its stamp has two lines)"
fresh "$B" "$A"$'\n'; rm -rf asbl/target/package/verified-db-noexe; run_prepare "$B"
full_rebuild "no package" "there is no stamped package to start from"
fresh "$B" ""; run_prepare "$B"
full_rebuild "no stamp" "there is no stamped package to start from"

# ---- 4. E2E_PACKAGE given: the loop's path ----
fresh "$B" "$A"$'\n'; run_prepare "$B" E2E_PACKAGE=package-reuse-as-is
check "E2E_PACKAGE=package-reuse-as-is: the loop's line, no Maven, the rule not asked, no shortcut line" same "0 0 0 1 0" \
  "$RC $(mvn_calls) $(grep -c '^rule' "$CALLS") $(grep -c "^E2E_PACKAGE mode=package-reuse-as-is built_from=$A" <<< "$OUT") $(grep -c '^E2E_PACKAGE_SHORTCUT' <<< "$OUT")"

# ---- 5. the wiring ----
cd "$HERE" || exit 2
BODY=$(function_from_dp_ci prepare_package "  ")
SHORTCUT_CALL='targeted_run_package_shortcut "$built" && return 0'
shortcut_in_order() {
  before "if reuse_listed e2e-package; then" "$SHORTCUT_CALL" "$BODY" &&
    before "$SHORTCUT_CALL" "rebuilding it (pack-prepare-for-e2e.bat)" "$BODY"
}
check "prepare_package asks the shortcut after the E2E_REUSE_BUILD refusal and before the full rebuild" shortcut_in_order
check "the launcher hands E2E_TARGETED_RUN_PACKAGE_SHORTCUT to the CI container" \
  grep -qF -- '-e E2E_TARGETED_RUN_PACKAGE_SHORTCUT="${E2E_TARGETED_RUN_PACKAGE_SHORTCUT:-}"' "$DP_CI"
check "the launcher hands RELEASE_PIN to the CI container" grep -qF -- '-e RELEASE_PIN="${RELEASE_PIN:-}"' "$DP_CI"
check "release-rerun.sh's Linux re-runs turn the shortcut off" grep -qE '^ +E2E_TARGETED_RUN_PACKAGE_SHORTCUT=no\)' "$RERUN"
check "the header documents the switch" grep -qF '#       E2E_TARGETED_RUN_PACKAGE_SHORTCUT [yes] | no' "$DP_CI"

echo
if [ "$FAILED_CASES" = 0 ]; then echo "ALL PASS"; exit 0; fi
echo "$FAILED_CASES FAILED"; exit 1
