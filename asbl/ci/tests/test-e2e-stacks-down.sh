#!/bin/bash
# The app containers an earlier run left up in this checkout's testground are taken down before the web and electron
# lanes reset it (e2e_stacks_down in asbl/ci/dp-ci.sh). On 2026-12-04 the Agora's e2e met its own leftovers: the reset
# deleted the folders their bind mounts point into, compose kept them (their config was unchanged), code-server stayed
# unhealthy and the Agora never started. The cases, against a stub docker (first on PATH) that keeps its containers in a
# scratch file:
#   1. this checkout's leftovers (two compose projects) are stopped and removed, one line per project; another
#      checkout's container of the same project name, a container outside compose, and a folder whose name only begins
#      like the testground's stay;
#   2. nothing left: no stop, no removal, nothing printed;
#   3. a container that went away between the listing and the stop: fine, the others are taken down;
#   4. a container that stays after the stop and the removal: the run stops, naming it;
#   5. e2e_web calls it before clean-testground.
# Nothing reaches this host's Docker. Takes a second.
# Callers: a person or an agent, after changing e2e_stacks_down or the start of e2e_web.
#   bash asbl/ci/tests/test-e2e-stacks-down.sh
# Prints PASS or FAIL per case; exit 0 when every case passes, 1 otherwise.
set -uo pipefail
cd "$(dirname "$0")/../../.." || exit 2
DP_CI="${DP_CI:-asbl/ci/dp-ci.sh}"
SCRATCH=$(mktemp -d "${TMPDIR:-/tmp}/test-e2e-stacks-down.XXXXXX") || exit 2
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

FUNCTION_TEXT=$(sed -n '/^e2e_stacks_down() {/,/^}/p' "$DP_CI")
case "$FUNCTION_TEXT" in
  *"e2e_stacks_down() {"*) ;;
  *) echo "FAIL  setup: no e2e_stacks_down in $DP_CI"; exit 1 ;;
esac

# ---- the stub docker: ps -a --format, stop, rm. Its containers are lines "id|project|working dir|name" in
# $STUB/containers; ids in $STUB/vanish go away at the stop (as if removed meanwhile), ids in $STUB/stuck stay
export STUB="$SCRATCH/stub"; mkdir -p "$STUB/bin"
cat > "$STUB/bin/docker" <<'EOF'
#!/bin/bash
C="$STUB/containers"
echo "$*" >> "$STUB/calls"
drop() { grep -v "^$1|" "$C" > "$C.new"; mv "$C.new" "$C"; }
case "$1" in
  ps)
    case "$*" in
      *Label*) cat "$C" ;;
      *) cut -d'|' -f1 "$C" ;;
    esac ;;
  stop|rm)
    what=$1; shift; rc=0
    for id in "$@"; do
      if grep -qxF "$id" "$STUB/vanish"; then drop "$id"; echo "Error: No such container: $id" >&2; rc=1; continue; fi
      grep -q "^$id|" "$C" || { echo "Error: No such container: $id" >&2; rc=1; continue; }
      if [ "$what" = rm ]; then
        if grep -qxF "$id" "$STUB/stuck"; then echo "Error: cannot remove $id" >&2; rc=1; else drop "$id"; fi
      fi
    done
    exit $rc ;;
  *) echo "stub docker: $*" >&2; exit 2 ;;
esac
EOF
chmod +x "$STUB/bin/docker"
export PATH="$STUB/bin:$PATH"

REPO=/ci/checkout
TG="$REPO/frend/reporting/testground"
# set_containers <line...>: the stub's containers; the calls log, vanish and stuck emptied
set_containers() { printf '%s\n' "$@" | sed '/^$/d' > "$STUB/containers"; : > "$STUB/calls"; : > "$STUB/vanish"; : > "$STUB/stuck"; }
# run_it: the function as dp-ci.sh defines it, with REPO set; its output in OUT, its status in RC
run_it() { OUT=$(REPO="$REPO" bash -c "set -uo pipefail"$'\n'"$FUNCTION_TEXT"$'\ne2e_stacks_down' 2>&1); RC=$?; }
left() { cut -d'|' -f4 "$STUB/containers" | sort | tr '\n' ' '; }

# 1. this checkout's leftovers go; the others stay
set_containers \
  "a1|datapallas-agora|$TG/e2e/_apps/flowkraft/agora|datapallas-agora-frend" \
  "a2|datapallas-agora|$TG/e2e/_apps/flowkraft/agora|datapallas-agora-code-server" \
  "g1|grails-playground|$TG/e2e/_apps/grails-playground|grails-playground-app" \
  "k1|datapallas-agora|/srv/another-checkout/frend/reporting/testground/e2e/_apps/flowkraft/agora|another-agora-frend" \
  "x1|||some-other-container" \
  "o1|old|$TG-old/e2e/_apps/x|old-app"
run_it
check "1. status 0" same 0 "$RC"
check "1. this checkout's three containers are gone, the others stay" \
  same "another-agora-frend old-app some-other-container " "$(left)"
check "1. one line per project, with its containers" same \
  "E2E_LEFTOVER_STACK=datapallas-agora taken down: datapallas-agora-frend datapallas-agora-code-server
E2E_LEFTOVER_STACK=grails-playground taken down: grails-playground-app" "$OUT"
check "1. stopped before removed, only its own ids" same "stop a1 a2 g1|rm a1 a2 g1" \
  "$(grep -E '^(stop|rm) ' "$STUB/calls" | tr '\n' '|' | sed 's/|$//')"

# 2. nothing left
set_containers "k1|datapallas-agora|/srv/another-checkout/frend/reporting/testground/e2e/_apps/flowkraft/agora|another-agora-frend"
run_it
check "2. status 0, nothing printed" same "0|" "$RC|$OUT"
check "2. no stop, no removal" same "" "$(grep -E '^(stop|rm) ' "$STUB/calls")"

# 3. one went away meanwhile
set_containers \
  "a1|datapallas-agora|$TG/e2e/_apps/flowkraft/agora|datapallas-agora-frend" \
  "a2|datapallas-agora|$TG/e2e/_apps/flowkraft/agora|datapallas-agora-code-server"
echo a1 > "$STUB/vanish"
run_it
check "3. status 0, the other one taken down" same "0|" "$RC|$(left)"

# 4. one stays
set_containers \
  "a1|datapallas-agora|$TG/e2e/_apps/flowkraft/agora|datapallas-agora-frend" \
  "a2|datapallas-agora|$TG/e2e/_apps/flowkraft/agora|datapallas-agora-code-server"
echo a2 > "$STUB/stuck"
run_it
check "4. status 1" same 1 "$RC"
check "4. the run is told which containers" same \
  "!!! apps: could not take down the containers left in $TG/: datapallas-agora-frend datapallas-agora-code-server " "$OUT"

# 5. e2e_web: before clean-testground
E2E_WEB=$(sed -n '/^  e2e_web() {/,/^  }/p' "$DP_CI")
down_at=$(grep -n 'e2e_stacks_down || return 1' <<< "$E2E_WEB" | cut -d: -f1)
clean_at=$(grep -n 'npm run custom:clean-testground' <<< "$E2E_WEB" | head -1 | cut -d: -f1)
check "5. e2e_web takes the leftovers down before clean-testground" \
  test -n "$down_at" -a -n "$clean_at" -a "${down_at:-0}" -lt "${clean_at:-0}"

[ "$FAILED" = 0 ] && echo "ALL PASS" || echo "SOME FAILED"
exit "$FAILED"
