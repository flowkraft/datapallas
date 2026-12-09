#!/bin/bash
# Every e2e run gets an Agora of its own, as a new installation's (agora_e2e_state and agora_compose_project in
# asbl/ci/dp-ci.sh): its compose project is named AGORA_E2E_PROJECT and that project's volumes are removed. From
# 4a60dc66 on, the release lane (E2E_PACKAGE empty: every full run) came there with the testground just emptied, so
# nothing was named, "0 volume(s) removed", and the run's Agora was the project "datapallas-agora" on the volumes of every
# run before it: round 3 of 2026-12-09 met an earlier run's like on Athena's answer, and its own click took it back. The
# cases, against a stub docker and a stub npx (first on PATH) that keep their state in scratch files:
#   1. the release lane: an empty testground is filled first, the project is named, and only its own volumes go;
#   2. the loop lane: the testground already filled and named (agora_from_sources ran first): nothing filled again;
#   3. a compose file that starts with neither name: the run stops, and no volume is removed;
#   4. the testground cannot be filled: the run stops, and no volume is removed;
#   5. dp-dev's `off` on a missing file: fine, nothing printed; on a named one: the installation's name again.
# Nothing reaches this host's Docker. Takes a second.
# Callers: a person or an agent, after changing agora_e2e_state or agora_compose_project.
#   bash asbl/ci/tests/test-agora-e2e-state.sh
# Prints PASS or FAIL per case; exit 0 when every case passes, 1 otherwise.
set -uo pipefail
cd "$(dirname "$0")/../../.." || exit 2
DP_CI="${DP_CI:-asbl/ci/dp-ci.sh}"
SCRATCH=$(mktemp -d "${TMPDIR:-/tmp}/test-agora-e2e-state.XXXXXX") || exit 2
trap 'rm -rf "$SCRATCH"' EXIT
FAILED=0
check() {  # check <what> <command...>: PASS when the command succeeds
  local what="$1"; shift
  if "$@"; then echo "PASS  $what"; else echo "FAIL  $what"; FAILED=1; fi
}
same() {  # same <expected> <actual>
  [ "$1" = "$2" ] && return 0
  printf '      expected: %s\n      actual:   %s\n' "$1" "$2"; return 1
}

PROJECT_LINE=$(grep -m1 '^AGORA_E2E_PROJECT=' "$DP_CI")
NAMING=$(sed -n '/^agora_compose_project() {/,/^}/p' "$DP_CI")
STATE=$(sed -n '/^  agora_e2e_state() {/,/^  }/p' "$DP_CI")
for part in "$PROJECT_LINE" "$NAMING" "$STATE"; do
  [ -n "$part" ] || { echo "FAIL  setup: AGORA_E2E_PROJECT, agora_compose_project or agora_e2e_state not found in $DP_CI"; exit 1; }
done

# ---- the stubs. docker: `volume ls -q --filter label=com.docker.compose.project=<p>` lists the names of the lines
# "<name>|<project>" in $STUB/volumes; `volume rm` drops them. npx (the gulp task): writes the Agora's compose file as the
# package has it, unless $STUB/gulp-fails exists. Every call goes into $STUB/calls.
export STUB="$SCRATCH/stub"; mkdir -p "$STUB/bin"
cat > "$STUB/bin/docker" <<'EOF'
#!/bin/bash
echo "docker $*" >> "$STUB/calls"
V="$STUB/volumes"
case "$1 $2" in
  "volume ls")
    a="$*"; p=${a##*com.docker.compose.project=}
    grep "|$p\$" "$V" | cut -d'|' -f1 ;;
  "volume rm")
    shift 2
    for n in "$@"; do grep -v "^$n|" "$V" > "$V.new"; mv "$V.new" "$V"; done ;;
  *) echo "stub docker: unexpected $*" >&2; exit 9 ;;
esac
EOF
cat > "$STUB/bin/npx" <<'EOF'
#!/bin/bash
echo "npx $*" >> "$STUB/calls"
[ -f "$STUB/gulp-fails" ] && { echo "gulp: the package is missing" >&2; exit 1; }
d="$REPO/frend/reporting/testground/e2e/_apps/flowkraft/agora"
mkdir -p "$d" && printf 'name: datapallas-agora\n# the Agora\nservices: {}\n' > "$d/docker-compose.yml"
EOF
chmod +x "$STUB/bin/docker" "$STUB/bin/npx"

# one case's world: a checkout with an empty testground, these volumes, and the functions loaded
fresh() {
  export REPO="$SCRATCH/repo$1"; mkdir -p "$REPO/frend/reporting/testground/e2e"
  : > "$STUB/calls"; rm -f "$STUB/gulp-fails"
  printf '%s\n' "datapallas-agora-e2e_agora-data|datapallas-agora-e2e" "datapallas-agora-e2e_letta-code-data|datapallas-agora-e2e" \
    "datapallas-agora_agora-data|datapallas-agora" "ai-hub_ai-hub-data|ai-hub" > "$STUB/volumes"
}
COMPOSE() { echo "$REPO/frend/reporting/testground/e2e/_apps/flowkraft/agora/docker-compose.yml"; }
run_state() { (PATH="$STUB/bin:$PATH"; eval "$PROJECT_LINE"; eval "$NAMING"; eval "$STATE"; agora_e2e_state) > "$SCRATCH/out" 2>&1; }
run_naming() { (PATH="$STUB/bin:$PATH"; eval "$PROJECT_LINE"; eval "$NAMING"; agora_compose_project "$1") > "$SCRATCH/out" 2>&1; }
volumes() { cut -d'|' -f1 "$STUB/volumes" | tr '\n' ' '; }

# 1. the release lane
fresh 1
run_state; rc=$?
check "1 release lane: succeeds" same 0 "$rc"
check "1 release lane: the testground is filled first" grep -q "^npx gulp e2e-package-javastuff-if-needed" "$STUB/calls"
check "1 release lane: the project is named" same "name: datapallas-agora-e2e" "$(head -1 "$(COMPOSE)")"
check "1 release lane: only the e2e project's volumes go" same "datapallas-agora_agora-data ai-hub_ai-hub-data " "$(volumes)"
check "1 release lane: says how many" grep -q "AGORA_E2E_STATE=fresh (compose project datapallas-agora-e2e, 2 volume(s) removed)" "$SCRATCH/out"

# 2. the loop lane: filled and named before
fresh 2
mkdir -p "$(dirname "$(COMPOSE)")"; printf 'name: datapallas-agora-e2e\nservices: {}\n' > "$(COMPOSE)"
run_state; rc=$?
check "2 loop lane: succeeds" same 0 "$rc"
check "2 loop lane: nothing filled again" same "" "$(grep '^npx' "$STUB/calls")"
check "2 loop lane: the e2e project's volumes go" same "datapallas-agora_agora-data ai-hub_ai-hub-data " "$(volumes)"

# 3. a compose file that starts with neither name
fresh 3
mkdir -p "$(dirname "$(COMPOSE)")"; printf '# the Agora\nname: datapallas-agora\n' > "$(COMPOSE)"
run_state; rc=$?
check "3 unnamed file: the run stops" same 1 "$rc"
check "3 unnamed file: says why" grep -q "starts with neither" "$SCRATCH/out"
check "3 unnamed file: no volume removed" same "" "$(grep 'volume rm' "$STUB/calls")"

# 4. the testground cannot be filled
fresh 4
touch "$STUB/gulp-fails"
run_state; rc=$?
check "4 no package: the run stops" same 1 "$rc"
check "4 no package: says why" grep -q "could not fill the testground from the package" "$SCRATCH/out"
check "4 no package: no volume removed" same "" "$(grep 'volume rm' "$STUB/calls")"

# 5. dp-dev's off
fresh 5
run_naming off; rc=$?
check "5 off, no file: fine" same 0 "$rc"
check "5 off, no file: nothing printed" same "" "$(cat "$SCRATCH/out")"
mkdir -p "$(dirname "$(COMPOSE)")"; printf 'name: datapallas-agora-e2e\nservices: {}\n' > "$(COMPOSE)"
run_naming off; rc=$?
check "5 off, named file: the installation's name again" same "0 name: datapallas-agora" "$rc $(head -1 "$(COMPOSE)")"

exit "$FAILED"
