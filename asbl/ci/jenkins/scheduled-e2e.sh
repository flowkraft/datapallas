#!/bin/bash
# The nightly e2e of main. The Jenkins job dp-ci-e2e-nightly-or-by-hand starts it every night on its timer while NIGHTLY_ON is ticked; a person
# or an agent runs the same from a shell. It tests main between releases with the release's own lanes, and builds only what
# changed since the builds already here. It never counts for a release: it writes nothing in the release record
# (asbl/ci/release-state.sh) or the re-run record (asbl/ci/release-rerun.sh).
#
# THE NIGHTS: a rotation of 16 pairs; each night runs the next pair not yet run
#   A pair is one part of the full set's 4-job layout (asbl/ci/full-set-runners.txt: full-set-runners.py files 4 <part>)
#   on one production-packaged lane (E2E_MODE=production-packaged: the shipped zips and image, started as a user starts
#   them):
#     docker-server        Linux: the docker-server zip and its image (dp-ci.sh e2e)
#     windows-vm-docker    Windows: the same on the VM's Docker Desktop (win-e2e.sh docker-e2e)
#     windows-vm-server    Windows: the pack's datapallas-server.zip (win-e2e.sh server-e2e)
#     windows-vm-electron  Windows: the pack's datapallas.zip, DataPallas.exe (win-e2e.sh e2e)
#   Pair k (1 to 16) runs lane (k-1) mod 4 of that list with part ((k-1) mod 4 + (k-1) div 4) mod 4 + 1: four nights in
#   a row take the four lanes and the four parts, and every pair runs once in 16 nights (plan lists them).
#   The two files the full set leaves out run on their lanes. A server lane's night (docker-server, windows-vm-docker,
#   windows-vm-server) runs auth-authorization-server after its part, alone: its last test changes burst's password,
#   which other specs sign in with. A desktop night runs let-me-update-migrate-configuration with its part.
#   The rotation moves by nights run: a night takes the next pair when it starts and moves the rotation on once its sets
#   ran, green or red. A skipped night, a dry run and a stopped night leave their pair next. A red pair whose fixes
#   reached main (a Proceed, or a fix round of fix-prove-then-rerun-automatically ended DONE) runs first the next night,
#   then the rotation goes on where it was. The rotation's place: <LOG_DIR>/scheduled-e2e-rotation (next=<1-16>, and
#   first=<the red pair> while one waits to run again).
#   The sets run one after the other, each whatever the verdict of the one before. Retries 1, as the release's lanes. A
#   Windows part may take 16 h (WIN_RUN_TIMEOUT: a quarter of the full Electron set's 64 h; a targeted run's 3 h would
#   cut it).
#
# THE BUILDS: only what changed, by the rule release-rerun.sh run applies (asbl/ci/reuse-or-rebuild.sh). For the build a
# lane takes: the commit it was made from, then the rule from that commit to the commit under test (origin/main, fetched):
#   image-and-zips  docker-server and windows-vm-docker: the newest successful build log's IMAGE_TAG (<version>-<commit>),
#                   as dp-ci.sh picks it. reuse: named in E2E_REUSE_BUILD. rebuild: dp-ci.sh build-if-needed first
#                   (about 40 min)
#   windows-pack    windows-vm-server and windows-vm-electron: the newest kept folder with a Windows pack
#                   (asbl/ci/release-keep.sh): its MANIFEST's commit. reuse: RELEASE_KEPT=<that folder>. rebuild:
#                   REBUILD_PACK=yes, the lane packs first
#   A build checked here is checked again where the lane takes it (dp-ci.sh reuse_build_ok). A night after a CI- or
#   test-only commit builds nothing. No lane here takes an e2e package: the packaged mode tests the shipped files.
#   The lanes' builds and launchers are asbl/ci/jenkins/packaged-lane.sh, shared with e2e-by-hand.sh.
#
# THE SWITCH: in Jenkins the nights' on/off is the job's tick box NIGHTLY_ON (Configure -> Save; unticked, a timed build
#   runs nothing and never calls this script; seed keeps it). Without Jenkins, this host's switch: the nights on or off (<LOG_DIR>/scheduled-e2e-switch: state, since, by; no
#   file: on). A night only reads it: while off it does nothing at all, not even the clean-up, and says "OFF off since
#   <date>, by <who>". Set by the on and off subcommands, or RUN_EVERY_NIGHT on start: on switches the nights on and
#   runs one now, off switches them off and runs nothing. Off stays off until someone switches it on.
#
# SUBCOMMANDS
#   start      first the switch (THE SWITCH), then the clean-up (see clean), then the checks; then the night starts
#              detached and this returns. Exit 5 started (a "log:" line), 0 skipped (SKIPPED: <why>) or off (OFF ...),
#              2 a wrong input (nothing started). It skips:
#              - while a night is still going, its fix round included when the night waits for it
#                (fix-prove-then-rerun-automatically; the pid file below);
#              - while the CI is busy: a dp-ci run, a Windows run, a release run, or a release round open until the
#                version is public (asbl/ci/jenkins/release-rehearsal.sh busy).
#   follow [--from <byte>] [--for <seconds>]   the newest night's console from that byte; without --for, until the night's
#              tests end (its NIGHT END line); with it, at most that long (the job's polls). The last line is
#              FOLLOW next=<byte to go on from> state=<state> ended=<yes: the NIGHT END line is out, no>
#   status     one line:  NIGHT state=<state> switch=on|off night=<date>-<day> pair=<k>/16 sets=<sets> commit=<commit>
#              result=<its result.txt> [fix=<its fix round's state>]
#   on|off     the nights switched on or off, by SCHEDULED_STARTED_BY (THE SWITCH); a night going goes on. Prints
#              SWITCH <on|off> since <UTC>, by <who>
#   label [<night folder>]   the build's label for the job's build list, of that night (the newest by default):
#              "2026-11-15 Sunday, pair 2/16: windows-vm-docker-part-2 PASS, windows-vm-docker-auth-authorization-server going"
#   reports [<night folder>]   the report files of that night (the newest by default), as its result.txt lists them:
#              REPORT <set> <path>  a line (the result itself, the summary, the flaky tests, a fix's diff and report:
#              set "night"; each set's Playwright JSON and its JUnit XML; never the HTML folders, which stay on the host)
#   stop       the night going stops: its own processes, then what its set started (the dp-ci containers, the
#              docker-server bundle, the Windows driver and the VM's steps, each only when made since the set began),
#              then its fix run. A release press calls it (release-rehearsal.sh start): a release goes before a night
#   fix status|wait|proceed|abort <night folder> [--for <seconds> | <who>]   the night's fix round (asbl/ci/jenkins/fix-round.sh,
#              its header: the record and its states). proceed (only when its fix waits for review): that diff committed
#              and pushed, then the night's pair runs first the next night. abort: nothing reaches main
#   plan       the switch, the next 16 nights' pairs, in the order they run, then the next night's sets and each
#              build's answer, reuse or rebuild. Runs nothing
#   clean      the Playwright HTML reports older than 14 days go: the *-playwright-html folders at the top of LOG_DIR, and
#              the dashboard tours runs recorded, *-tours, there and in the runners' log folders (a release's are kept with
#              its files: asbl/ci/release-tours.py); never anything under evidence/, runs/, release-artifacts/ or another
#              folder, and no log or report file
#   help       this header
#
# INPUTS (environment; the job's parameters, the same names and defaults):
#   ON_FAILURES [fix-prove-then-wait-for-review]   what a red night leads to. A fix round is the fixer (RELEASE_FIXER in the
#                       settings file, as for the release round, asbl/ci/jenkins/fix-round.sh): every failure's root cause
#                       found, fixed and proven alone; flaky tests (passed on a retry) are only listed.
#                       fix-prove-then-wait-for-review: the fix round works in a scratch clone and commits nothing; its diff
#                         and report wait in the night's folder for a person's proceed or abort (fix ...). The night ends at
#                         once: the next nights run meanwhile. One such fix is open at a time: while one is, a red night
#                         only reports. A timed night always takes this one (the job's default)
#                       fix-prove-then-rerun-automatically: the fixer pushes each proven fix itself; the night waits for it
#                         (the next night skips meanwhile); after a DONE round the red pair runs first the next night
#                       fix (the old job's value) is taken as fix-prove-then-wait-for-review
#                       report-only: the night ends red with its result, no agent
#                       With no fixer set, both fix values act as report-only and say so
#   DRY_RUN [no]        yes: the night prints each set's builds and the command it would run, and runs, builds and starts
#                       nothing (the fixer gets DRY_RUN=yes); clean only lists
#   RUN_EVERY_NIGHT [empty: the switch decides]   on|off: set the switch first (THE SWITCH); the Jenkins job never passes it
#   SCHEDULED_STARTED_BY   REQUIRED by start, on and off: who starts it or switches (the job passes its build's cause,
#                       "Started by timer" at night)
#   STOP_BY [someone]   for stop: who stops it, written in the night's log and state (a release press, a build's Abort)
#   LOG_DIR [/var/kraft-internalsystems/logs/datapallas-ci], RUN_RECORD_DIR [<LOG_DIR>/runs],
#   RELEASE_ARTIFACTS_DIR [<LOG_DIR>/release-artifacts], RELEASE_REHEARSAL_CONF [/root/release-rehearsal.conf]
#   For the tests (asbl/ci/tests/test-scheduled-e2e.sh): SCHEDULED_DATE (the night's date in its label), SCHEDULED_COMMIT
#   (the commit under test, nothing fetched), SCHEDULED_BUSY (replaces release-rehearsal.sh busy), SCHEDULED_FOLLOW_CI [bash asbl/ci/jenkins/follow-ci.sh] (what runs a lane),
#   SCHEDULED_DP_CI [bash asbl/ci/dp-ci.sh] (the build and the VM's stop),
#   SCHEDULED_FIX_ROUND [bash asbl/ci/jenkins/fix-round.sh] (a night's fix round: start, status, wait, proceed, abort),
#   SCHEDULED_POLL [60] (seconds between two looks at a fix round that the night waits for)
#
# THE NIGHT'S FOLDER  <RUN_RECORD_DIR>/<UTC>-scheduled-e2e/, in the release orchestrator's format, so the fixer and the job
#   read it as they read a release run's:
#   run.log      the console: the NIGHT lines, each set's builds and its lane's console
#   night.state  key=value: state (running|fixing|green|red|stopped), why, night, pair, sets, commit, on_failures, dry_run,
#                started_by, started, updated, driver_pid, set (the set going), fix_run, fix_plan
#   fix-round.state   the fix round's own record (asbl/ci/jenkins/fix-round.sh), with fix.diff and fix-report.md in review
#   started.txt  what each set starts, written before it starts (the kinds of release-orchestrator.sh's started.txt)
#   <set>.rc     each set's exit code
#   result.txt   result, dry_run, run_kind=scheduled, night, pair, sets, version, pin, kept (empty), step1=not-run, summary,
#                flaky; then one line per set: part <TAB> <set> <TAB> host|windows-vm <TAB> PASS|FAIL|NOT_RUN <TAB> <log>
#                <TAB> <reports> <TAB> <why>
#   flaky.txt    the tests that passed only on a retry (release-orchestrator.sh flaky)
#   The night's process holds <LOG_DIR>/scheduled-e2e.pid while it lives, its fix round included.
#
# EXIT CODES of status and follow (and the state they name): 0 green; 1 red (its fix round may still go: fixing);
#   2 no night yet; 4 stopped; 5 running
#
# EXAMPLES
#   SCHEDULED_STARTED_BY=<name> DRY_RUN=yes bash asbl/ci/jenkins/scheduled-e2e.sh start
#   bash asbl/ci/jenkins/scheduled-e2e.sh plan                       # the next 16 pairs, the next night's builds
#   SCHEDULED_STARTED_BY=<name> ON_FAILURES=report-only bash asbl/ci/jenkins/scheduled-e2e.sh start
#   SCHEDULED_STARTED_BY=<name> bash asbl/ci/jenkins/scheduled-e2e.sh off  # no nights until switched on again
#   bash asbl/ci/jenkins/scheduled-e2e.sh follow
#   DRY_RUN=yes bash asbl/ci/jenkins/scheduled-e2e.sh clean
#
# Callers: the Jenkins job dp-ci-e2e-nightly-or-by-hand; release-rehearsal.sh (stop, before a release); a person or an agent.
set -uo pipefail
cd "$(dirname "$0")/../../.." || exit 2
REPO=$PWD
SELF="$REPO/asbl/ci/jenkins/$(basename "$0")"   # the detached night runs this file again, from anywhere

LOG_DIR="${LOG_DIR:-/var/kraft-internalsystems/logs/datapallas-ci}"
RUN_RECORD_DIR="${RUN_RECORD_DIR:-$LOG_DIR/runs}"
RELEASE_ARTIFACTS_DIR="${RELEASE_ARTIFACTS_DIR:-$LOG_DIR/release-artifacts}"
RELEASE_REHEARSAL_CONF="${RELEASE_REHEARSAL_CONF:-/root/release-rehearsal.conf}"
SCHEDULED_BUSY="${SCHEDULED_BUSY:-bash asbl/ci/jenkins/release-rehearsal.sh busy}"
SCHEDULED_FOLLOW_CI="${SCHEDULED_FOLLOW_CI:-bash asbl/ci/jenkins/follow-ci.sh}"
SCHEDULED_DP_CI="${SCHEDULED_DP_CI:-bash asbl/ci/dp-ci.sh}"
SCHEDULED_POLL="${SCHEDULED_POLL:-60}"
ON_FAILURES="${ON_FAILURES:-fix-prove-then-wait-for-review}"
DRY_RUN="${DRY_RUN:-no}"
NIGHT_PID="$LOG_DIR/scheduled-e2e.pid"   # release-rehearsal.sh reads it: a night going is stopped before a release
ROTATION_FILE="$LOG_DIR/scheduled-e2e-rotation"   # next=<1-16>: the pair the next night runs
SWITCH_FILE="$LOG_DIR/scheduled-e2e-switch"       # state=on|off since= by=: the nights' switch (no file: on)
RUN_EVERY_NIGHT="${RUN_EVERY_NIGHT:-}"
HTML_REPORTS_KEPT_DAYS=14                # the plan's design: old HTML reports go, so the disk stays free
FIX_ROUND="${SCHEDULED_FIX_ROUND:-bash asbl/ci/jenkins/fix-round.sh}"

now() { date -u +%Y-%m-%dT%H:%M:%SZ; }
say() { echo "NIGHT   $(now) $*"; }
print_header() { sed -n '2,/^set -uo pipefail$/p' "$SELF" | sed '$d'; }
usage() { print_header; exit 2; }

# ---- the rotation: the pair a night runs, its sets, and what each set takes ----
ROTATION_PAIRS=16
AUTH_SPEC=specs/features/auth-authorization-server.spec.ts               # server lanes only, alone after the part

pair_lane() { echo "${PACKAGED_LANES[$((($1 - 1) % 4))]}"; }
pair_part() { local i=$(($1 - 1)); echo $(((i % 4 + i / 4) % 4 + 1)); }
pair_name() { echo "pair $1/$ROTATION_PAIRS, $(pair_lane "$1") part $(pair_part "$1")/4"; }
# pair_sets <pair>: its sets in the order they run: <lane>-part-<n>, then on a server lane <lane>-auth-authorization-server
pair_sets() {
  local lane; lane=$(pair_lane "$1")
  echo "$lane-part-$(pair_part "$1")"
  [ "$lane" = windows-vm-electron ] || echo "$lane-auth-authorization-server"
}
rotation_value() {   # rotation_value next|first: that pair (1-16) in the rotation file, or nothing
  local pair; pair=$(sed -n "s/^$1=//p" "$ROTATION_FILE" 2>/dev/null | tail -1)
  [[ "$pair" =~ ^[1-9][0-9]?$ ]] && [ "$pair" -le "$ROTATION_PAIRS" ] && echo "$pair"
}
rotation_write() {  # rotation_write <next> <first or empty>, in one move
  local tmp; tmp=$(mktemp "$ROTATION_FILE.XXXXXX") || return 1
  { echo "next=$1"; [ -z "$2" ] || echo "first=$2"; echo "updated=$(now)"; } > "$tmp" && mv -f "$tmp" "$ROTATION_FILE"
}
rotation_place() { rotation_value next || echo 1; }   # where the rotation is: pair 1 when there is none yet
# the pair the next night runs: a red pair whose fixes reached main first, else the rotation's place
rotation_next() { rotation_value first || rotation_place; }
# rotation_move_past <pair>: the night ran it; a red pair run again is no longer first, the rotation's own pair moves on
rotation_move_past() {
  local next first
  next=$(rotation_place) first=$(rotation_value first)
  [ "$first" != "$1" ] || first=""
  [ "$next" != "$1" ] || next=$(($1 % ROTATION_PAIRS + 1))
  rotation_write "$next" "$first"
}
rotation_red_pair_first() { rotation_write "$(rotation_place)" "$1"; }   # its fixes reached main: it runs next

set_lane() { case "$1" in *-part-[1-4]) echo "${1%-part-*}" ;; *) echo "${1%-auth-authorization-server}" ;; esac; }
# set_spec_files <set>: the spec files it runs, paths under frend/reporting/e2e/
set_spec_files() {
  case "$1" in
    *-part-[1-4]) quarter_files "$(set_lane "$1")" "${1##*-part-}" ;;   # packaged-lane.sh
    *)            echo "$AUTH_SPEC" ;;
  esac
}
# shellcheck source=run-result.sh
. asbl/ci/jenkins/run-result.sh
# the lanes: their builds and their launchers, shared with e2e-by-hand.sh
LANE_DP_CI="$SCHEDULED_DP_CI" LANE_FOLLOW_CI="$SCHEDULED_FOLLOW_CI" LANE_COMMIT="${SCHEDULED_COMMIT:-}"
# shellcheck source=packaged-lane.sh
. asbl/ci/jenkins/packaged-lane.sh


# ---- the night's folder ----
newest_night() { ls -1d "$RUN_RECORD_DIR"/*-scheduled-e2e/ 2>/dev/null | sort | tail -1 | sed 's#/$##'; }
state_get() { sed -n "s/^$2=//p" "$1/night.state" 2>/dev/null | tail -1; }
# state_set <night folder> <key=value>...: those keys rewritten in one move (a reader never sees half a file)
state_set() {
  local dir="$1" tmp keys; shift
  keys=$(printf '%s\n' "$@" updated= | sed 's/=.*//' | paste -sd'|')
  tmp=$(mktemp "$dir/.night.state.XXXXXX") || return 1
  { grep -v -E "^($keys)=" "$dir/night.state" 2>/dev/null; printf '%s\n' "$@" | tr -d '\r'; echo "updated=$(now)"; } > "$tmp" &&
    mv -f "$tmp" "$dir/night.state"
}
night_process_alive() { local pid; pid=$(cat "$NIGHT_PID" 2>/dev/null); [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; }
# night_state <folder>: its recorded state, or stopped when it says running or fixing and its process is gone (a reboot)
night_state() {
  local state; state=$(state_get "$1" state)
  case "$state" in running|fixing)
    [ "$(state_get "$1" driver_pid)" = "$(cat "$NIGHT_PID" 2>/dev/null)" ] && night_process_alive || state=stopped ;;
  esac
  echo "${state:-none}"
}
exit_code_of_state() { case "$1" in green) echo 0 ;; red|fixing) echo 1 ;; stopped) echo 4 ;; running) echo 5 ;; *) echo 2 ;; esac; }
status_line() {
  local dir="$1"
  [ -n "$dir" ] || { echo "NIGHT state=none switch=$(switch_state): no night yet"; return; }
  echo "NIGHT state=$(night_state "$dir") switch=$(switch_state) night=$(state_get "$dir" night | tr ' ' '-') pair=$(state_get "$dir" pair)/$ROTATION_PAIRS sets=$(state_get "$dir" sets | tr ' ' ',') commit=$(state_get "$dir" commit | cut -c1-8) result=$dir/result.txt$([ ! -f "$dir/fix-round.state" ] || echo " fix=$(sed -n 's/^state=//p' "$dir/fix-round.state" | tail -1)")"
}

# ---- one set ----
# run_set <night folder> <n> <of> <set> <commit>: its lane run (packaged-lane.sh: its build, then its launcher through
# follow-ci.sh); its .rc and its part line (SET_LINE). Returns the lane's exit code
run_set() {
  local dir="$1" n="$2" of="$3" set="$4" under="$5" lane files spec kind name what
  lane=$(set_lane "$set")
  say "SET $n/$of START $set"
  state_set "$dir" set="$set"
  while IFS=$'\t' read -r kind name what; do
    [ -n "$kind" ] && printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$(now)" "$set" "$kind" "$name" "$([ "$DRY_RUN" = yes ] && echo dry-run || echo real)" "$what" >> "$dir/started.txt"
  done <<< "$(what_lane_starts "$lane")"
  if files=$(set_spec_files "$set") && spec=$(python3 asbl/ci/full-set-runners.py spec $files); then
    run_packaged_lane "$lane" "$spec" "" 1 "$(case "$set" in windows-*-part-*) echo "$WINDOWS_QUARTER_TIMEOUT" ;; esac)" "$under"
  else
    LANE_RC=1 LANE_LOG="" LANE_JSON="" LANE_WHY="its spec files could not be read (asbl/ci/full-set-runners.py, above)"
  fi
  echo "$LANE_RC" > "$dir/$set.rc"
  SET_LINE=$(part_line "$set" "$(lane_machine "$lane")" "$LANE_RC" "${LANE_LOG:-$dir/run.log}" "$LANE_JSON" "$LANE_WHY")
  say "SET $n/$of END $set rc=$LANE_RC${LANE_LOG:+ log $LANE_LOG}"
  return "$LANE_RC"
}

# write_result <night folder> <green|red> <part lines>: result.txt and flaky.txt, as the release orchestrator writes them
write_result() {
  local dir="$1" under; under=$(state_get "$dir" commit)
  write_run_result "$dir" "$2" "a scheduled night (asbl/ci/jenkins/scheduled-e2e.sh)" "$3" dry_run="$DRY_RUN" run_kind=scheduled \
    night="$(state_get "$dir" night)" pair="$(state_get "$dir" pair)/$ROTATION_PAIRS" sets="$(state_get "$dir" sets)" \
    version="$(version_at "$under")" pin="$under" kept= step1=not-run summary="$dir/run.log" flaky="$dir/flaky.txt"
}

# open_review_fix: the night folder whose fix round for review is still open (fixing or waiting), newest first, or nothing
open_review_fix() {
  local dir
  for dir in $(ls -1d "$RUN_RECORD_DIR"/*-scheduled-e2e/ 2>/dev/null | sort -r); do
    dir="${dir%/}"
    grep -qx kind=review "$dir/fix-round.state" 2>/dev/null || continue
    case "$($FIX_ROUND status "$dir" 2>/dev/null)" in "FIX_ROUND state=fixing "*|"FIX_ROUND state=waiting "*) echo "$dir"; return ;; esac
  done
}
fix_round_started() {  # fix_round_started <night folder> <review|push>: the round started (its output printed), else why
  local out
  out=$($FIX_ROUND start "$1" "$2" 2>&1); printf '%s\n' "$out"
  grep -q '^FIX_RUN=' <<< "$out"
}
# fix_round_for_review <night folder>: the fix round in a scratch clone; the night ends, its fix waits in its own record
fix_round_for_review() {
  local dir="$1" open
  open=$(open_review_fix)
  if [ -n "$open" ]; then
    state_set "$dir" state=red why="red; the fix of the night of $(state_get "$open" night) is still open ($open): this night only reports"
    say "NIGHT END result=red: the fix of the night of $(state_get "$open" night) is still open (fix status $open): this night only reports"
  elif ! fix_round_started "$dir" review; then
    state_set "$dir" state=red why="red; the fix round could not start (the fixer's output above)"
    say "NIGHT END result=red: the fix round could not start (above)"
  else
    state_set "$dir" state=red fix_run="$(sed -n 's/^fix_run=//p' "$dir/fix-round.state")" fix_plan="$(sed -n 's/^fix_plan=//p' "$dir/fix-round.state")" \
      why="red; its fix round works in a scratch clone: nothing reaches main before a proceed (fix status $dir)"
    say "NIGHT END result=red: fix round 1 started for review: $(state_get "$dir" fix_plan). Nothing reaches main before a proceed; the night ends, the next nights run meanwhile (fix status $dir)"
  fi
}
# fix_round_then_rerun <night folder>: the fixer pushes its fixes; waited for, holding the pid file (the next night skips,
# a release press stops it); a DONE round makes the night's pair run first the next night
fix_round_then_rerun() {
  local dir="$1" last
  if ! fix_round_started "$dir" push; then
    state_set "$dir" state=red why="red; the fix round could not start (the fixer's output above)"
    say "NIGHT END result=red: the fix round could not start (above)"; return
  fi
  state_set "$dir" state=fixing fix_run="$(sed -n 's/^fix_run=//p' "$dir/fix-round.state")" fix_plan="$(sed -n 's/^fix_plan=//p' "$dir/fix-round.state")" \
    why="red; fix round $(sed -n 's/^fix_run=//p' "$dir/fix-round.state") going: it pushes its fixes"
  say "NIGHT END result=red: fix round 1 started: $(state_get "$dir" fix_plan) (run $(state_get "$dir" fix_run)). This night's process waits for it; the next night skips while it goes"
  last=$(FIX_ROUND_POLL="$SCHEDULED_POLL" $FIX_ROUND wait "$dir")
  state_set "$dir" state=red why="red; fix round 1: ${last#FIX_ROUND }"
  if grep -q '^FIX_ROUND state=done ' <<< "$last"; then
    rotation_red_pair_first "$(state_get "$dir" pair)"
    say "FIX ROUND 1 END: its fixes are on main; pair $(state_get "$dir" pair) runs first the next night ($last)"
  else
    say "FIX ROUND 1 END: $last"
  fi
}

# the night itself, in the folder start made (started detached by start)
night() {
  local dir="$1" under sets set n=0 of parts="" failed=0
  echo $$ > "$NIGHT_PID"
  trap 'rm -f "$NIGHT_PID"' EXIT
  state_set "$dir" driver_pid=$$
  . asbl/ci/marks.sh
  RUN_WHO=$(state_get "$dir" started_by) RUN_WHAT="scheduled e2e $(state_get "$dir" night)" RUN_T0=$(state_get "$dir" started)
  RUN_DIR="$dir" RUN_HISTORY="${RUN_HISTORY:-$RUN_RECORD_DIR/history.tsv}"
  echo "STARTED_BY=$RUN_WHO  $RUN_T0  :: $RUN_WHAT"
  under=$(commit_under_test) || { state_set "$dir" state=red why="the commit under test could not be read (git fetch origin)"
    say "NIGHT END result=red: the commit under test could not be read (git fetch origin)"; run_record_end FAIL -; exit 1; }
  sets=$(state_get "$dir" sets)
  state_set "$dir" commit="$under"
  say "the night of $(state_get "$dir" night), $(pair_name "$(state_get "$dir" pair)"): $sets, on ${under:0:8} (origin/main$([ "$DRY_RUN" = yes ] && echo ", dry run: nothing runs"))"
  of=$(wc -w <<< "$sets")
  for set in $sets; do
    n=$((n + 1))
    mark_start "NIGHT SET $n/$of" "$set"
    run_set "$dir" "$n" "$of" "$set" "$under" || failed=$((failed + 1))
    mark_end "$(cat "$dir/$set.rc")"
    parts="${parts:+$parts$'\n'}$SET_LINE"
  done
  # the pair ran: the next night takes the next one (a dry run ran nothing)
  [ "$DRY_RUN" = yes ] || rotation_move_past "$(state_get "$dir" pair)"
  if [ "$failed" = 0 ]; then
    write_result "$dir" green "$parts"; state_set "$dir" state=green why="every set passed" set=
    say "NIGHT END result=green: every set passed ($sets)"
    run_record_end "$([ "$DRY_RUN" = yes ] && echo DRY-RUN || echo SUCCESS)" "$under"; exit 0
  fi
  write_result "$dir" red "$parts"; state_set "$dir" set=
  run_record_end FAILURE "$under"
  if [ "$ON_FAILURES" = report-only ]; then
    state_set "$dir" state=red why="red: $failed set(s) failed; report-only"
    say "NIGHT END result=red: $failed set(s) failed (ON_FAILURES=report-only: no fix round; the result: $dir/result.txt)"
  elif ! $FIX_ROUND fixer-set >/dev/null; then
    state_set "$dir" state=red why="red: $failed set(s) failed; no fixer set ($RELEASE_REHEARSAL_CONF), so report-only"
    say "NIGHT END result=red: $failed set(s) failed; no fixer set (RELEASE_FIXER in $RELEASE_REHEARSAL_CONF): report-only"
  elif [ "$ON_FAILURES" = fix-prove-then-wait-for-review ]; then
    fix_round_for_review "$dir"
  else
    fix_round_then_rerun "$dir"
  fi
  exit 1
}

# ---- the subcommands ----
clean_html_reports() {
  local found=0 dir old=+$((HTML_REPORTS_KEPT_DAYS * 24 * 60))
  while IFS= read -r dir; do
    [ -n "$dir" ] || continue
    found=$((found + 1))
    if [ "$DRY_RUN" = yes ]; then echo "WOULD   delete $dir"; else rm -rf -- "$dir" && echo "DELETED $dir"; fi
  done < <({ find "$LOG_DIR" -mindepth 1 -maxdepth 1 -type d -name '*-playwright-html' -mmin "$old"
             find "$LOG_DIR" "$LOG_DIR"/runners/* -mindepth 1 -maxdepth 1 -type d -name '*-tours' -mmin "$old"; } 2>/dev/null | sort)
  echo "CLEAN   $found Playwright HTML report(s) and folder(s) of tours older than $HTML_REPORTS_KEPT_DAYS days $([ "$DRY_RUN" = yes ] && echo "would go (dry run)" || echo gone)"
}

# ---- the nights' switch ----
switch_get() { sed -n "s/^$1=//p" "$SWITCH_FILE" 2>/dev/null | tail -1; }
switch_state() { [ "$(switch_get state)" = off ] && echo off || echo on; }
switch_line() {
  if [ ! -f "$SWITCH_FILE" ]; then echo "SWITCH  on (never switched: on by default)"
  else echo "SWITCH  $(switch_state) since $(switch_get since), by $(switch_get by)"; fi
}
# switch_set on|off <who>: the switch written in one move (a dry run prints it, writes nothing), then its line
switch_set() {
  local tmp
  if [ "$DRY_RUN" = yes ]; then echo "WOULD   switch the nights $1 (by $2)"; return 0; fi
  tmp=$(mktemp "$SWITCH_FILE.XXXXXX") || return 1
  printf 'state=%s\nsince=%s\nby=%s\n' "$1" "$(now)" "$2" > "$tmp" && mv -f "$tmp" "$SWITCH_FILE" || return 1
  switch_line
}
# switch_cmd on|off: SCHEDULED_STARTED_BY switches the nights; a night going is not stopped (stop does that)
switch_cmd() {
  local who="${SCHEDULED_STARTED_BY:-}"
  case "$DRY_RUN" in yes|no) ;; *) echo "FAIL  DRY_RUN must be yes or no (got '$DRY_RUN')"; exit 2 ;; esac
  [ -n "$who" ] || { echo "MISSING SCHEDULED_STARTED_BY: who switches the nights"; exit 2; }
  switch_set "$1" "$who" || { echo "FAIL  cannot write $SWITCH_FILE"; exit 2; }
  [ "$1" = on ] || ! night_process_alive || echo "a night is going: it goes on (bash asbl/ci/jenkins/scheduled-e2e.sh stop stops it)"
  exit 0
}

start_night() {
  local who night date pair sets dir out
  [ "$ON_FAILURES" != fix ] || ON_FAILURES=fix-prove-then-wait-for-review   # the old job's value: a fix pushed only after a proceed
  case "$ON_FAILURES" in fix-prove-then-wait-for-review|fix-prove-then-rerun-automatically|report-only) ;;
    *) echo "FAIL  ON_FAILURES must be fix-prove-then-wait-for-review, fix-prove-then-rerun-automatically or report-only (got '$ON_FAILURES')"; exit 2 ;;
  esac
  case "$DRY_RUN" in yes|no) ;; *) echo "FAIL  DRY_RUN must be yes or no (got '$DRY_RUN')"; exit 2 ;; esac
  who="${SCHEDULED_STARTED_BY:-}"
  [ -n "$who" ] || { echo "MISSING SCHEDULED_STARTED_BY: who starts this night (the job passes its build's cause)"; exit 2; }
  # the switch (D11): a timed night only reads it; a press with on switches the nights on and runs one, with off only
  # switches them off. While off, a timed night does nothing at all
  case "$RUN_EVERY_NIGHT" in
    "")  if [ "$(switch_state)" = off ]; then
           echo "OFF     off since $(switch_get since), by $(switch_get by): no night (on again: scheduled-e2e.sh on)"; exit 0
         fi ;;
    on)  [ "$(switch_state)" = on ] || switch_set on "$who" || { echo "FAIL  cannot write $SWITCH_FILE"; exit 2; } ;;
    off) switch_set off "$who" || { echo "FAIL  cannot write $SWITCH_FILE"; exit 2; }
         echo "OFF     the nights are off from now, by $who: no night (on again: scheduled-e2e.sh on)"; exit 0 ;;
    *)   echo "FAIL  RUN_EVERY_NIGHT must be on or off, or empty for a timed night (got '$RUN_EVERY_NIGHT')"; exit 2 ;;
  esac
  clean_html_reports
  if night_process_alive; then
    dir=$(newest_night)
    echo "SKIPPED: the night of $(state_get "$dir" night) is still going ($(state_get "$dir" why || true); $(status_line "$dir"))"; exit 0
  fi
  out=$($SCHEDULED_BUSY 2>&1)
  case "$out" in BUSY*) echo "SKIPPED: the CI is busy: ${out#BUSY }"; exit 0 ;; FREE*) ;;
    *) echo "SKIPPED: could not tell whether the CI is busy (release-rehearsal.sh busy said: $(printf '%s' "$out" | tail -1))"; exit 0 ;; esac
  date="${SCHEDULED_DATE:-$(date -u +%F)}"
  night="$date $(date -u -d "$date" +%A)" || { echo "FAIL  SCHEDULED_DATE must be a date (got '$date')"; exit 2; }
  pair=$(rotation_next)
  sets=$(pair_sets "$pair" | paste -sd' ')
  # one folder per start, named by its time, so the newest sorts last (a second start in the same second waits one)
  dir="$RUN_RECORD_DIR/$(date -u +%Y%m%dT%H%M%SZ)-scheduled-e2e"
  while [ -e "$dir" ]; do sleep 1; dir="$RUN_RECORD_DIR/$(date -u +%Y%m%dT%H%M%SZ)-scheduled-e2e"; done
  mkdir -p "$dir" || { echo "FAIL  cannot make $dir"; exit 2; }
  state_set "$dir" state=running why="started" night="$night" pair="$pair" sets="$sets" on_failures="$ON_FAILURES" dry_run="$DRY_RUN" \
    started_by="$who" started="$(now)"
  # setsid: the night leads a process group of its own (stop ends it whole), and no SSH session or Jenkins build holds it.
  # The pid is written here, before this returns, so a follow right after sees the night alive
  ON_FAILURES="$ON_FAILURES" DRY_RUN="$DRY_RUN" setsid nohup bash "$SELF" night "$dir" >> "$dir/run.log" 2>&1 < /dev/null &
  echo "$!" > "$NIGHT_PID"
  state_set "$dir" driver_pid="$!"
  echo "STARTED the night of $night, $(pair_name "$pair"): $sets$([ "$DRY_RUN" = yes ] && echo " (dry run)")"
  echo "log: $dir/run.log"
  exit 5
}

# follow_night [--from <byte>] [--for <seconds>]: as release-rehearsal.sh follow, for the newest night
follow_night() {
  local from=0 for_seconds="" dir log size state t0
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --from) from="${2:-0}"; shift 2 ;;
      --for)  for_seconds="${2:-}"; shift 2 ;;
      *) usage ;;
    esac
  done
  [[ "$from" =~ ^[0-9]+$ ]] && { [ -z "$for_seconds" ] || [[ "$for_seconds" =~ ^[0-9]+$ ]]; } || usage
  dir=$(newest_night)
  [ -n "$dir" ] || { echo "FOLLOW next=0 state=none"; exit 2; }
  log="$dir/run.log" t0=$SECONDS
  print_new_bytes() {
    local size; size=$(stat -c %s "$log" 2>/dev/null || echo 0)
    if [ "$size" -gt "$from" ]; then tail -c +"$((from + 1))" "$log" | head -c "$((size - from))"; from=$size; fi
  }
  while :; do
    print_new_bytes
    state=$(night_state "$dir")
    # the tests ended (a fix round may go on: the night's process waits for it), or the night ended or is gone
    if { grep -aq '^NIGHT   [^ ]* NIGHT END ' "$log" 2>/dev/null && [ "$state" != running ]; } ||
       { [ "$state" != running ] && [ "$state" != fixing ]; }; then
      sleep 1; print_new_bytes; break
    fi
    [ -z "$for_seconds" ] || [ $((SECONDS - t0)) -lt "$for_seconds" ] || break
    sleep 2
  done
  local ended=no
  ! grep -aq '^NIGHT   [^ ]* NIGHT END ' "$log" 2>/dev/null || ended=yes
  echo
  echo "FOLLOW next=$from state=$state ended=$ended"
  exit "$(exit_code_of_state "$state")"
}

night_label() {
  local dir="${1:-}" set rc word line=""
  [ -z "$dir" ] || [ -f "$dir/night.state" ] || { echo "FAIL  not a night's folder: '$dir'"; exit 2; }
  dir="${dir:-$(newest_night)}"
  [ -n "$dir" ] || { echo "no night yet"; return; }
  for set in $(state_get "$dir" sets); do
    if [ -f "$dir/$set.rc" ]; then [ "$(cat "$dir/$set.rc")" = 0 ] && word=PASS || word=FAIL
    elif [ "$(state_get "$dir" set)" = "$set" ] && [ "$(night_state "$dir")" = running ]; then word=going
    else word="not run"; fi
    line="${line:+$line, }$set $word"
  done
  [ "$(night_state "$dir")" != stopped ] || line="$line; stopped"
  if [ -f "$dir/fix-round.state" ]; then
    case "$($FIX_ROUND status "$dir" 2>/dev/null | sed -n 's/^FIX_ROUND state=\([a-z-]*\) .*/\1/p')" in
      fixing)    line="$line; fix round going" ;;
      waiting)   line="$line; its fix waits for review" ;;
      no-fix)    line="$line; fix round ended, no fix" ;;
      proceeded) line="$line; its fix is on main" ;;
      aborted)   line="$line; its fix aborted" ;;
      *)         line="$line; fix round ended" ;;
    esac
  fi
  echo "$(state_get "$dir" night), pair $(state_get "$dir" pair)/$ROTATION_PAIRS: $line$([ "$(state_get "$dir" dry_run)" = yes ] && echo " (dry run)")"
}

night_reports() {
  local dir="${1:-}" file set report
  [ -z "$dir" ] || [ -f "$dir/night.state" ] || { echo "FAIL  not a night's folder: '$dir'"; exit 2; }
  dir="${dir:-$(newest_night)}"
  [ -n "$dir" ] && [ -f "$dir/result.txt" ] || return 0
  echo "REPORT night $dir/result.txt"
  for file in summary flaky; do
    report=$(sed -n "s/^$file=//p" "$dir/result.txt" | head -1)
    [ -n "$report" ] && [ -e "$report" ] && echo "REPORT night $report"
  done
  for file in fix-report.md fix.diff; do [ ! -f "$dir/$file" ] || echo "REPORT night $dir/$file"; done
  awk -F'\t' '$1 == "part" { print $2 "\t" $6 }' "$dir/result.txt" | while IFS=$'\t' read -r set reports; do
    for report in $reports; do
      case "$report" in
        *.json) [ -e "$report" ] && echo "REPORT $set $report"
                [ -e "${report%.json}.xml" ] && echo "REPORT $set ${report%.json}.xml" ;;
      esac
    done
  done
}

# stop_night: its process group, what its set going started (only when made since the set began), its fix run
stop_night() {
  local dir pid state utc set_name kind name real what since containers container created step
  dir=$(newest_night)
  [ -n "$dir" ] || { echo "NOTHING TO STOP: no night yet"; exit 4; }
  state=$(night_state "$dir")
  case "$state" in running|fixing) ;; *) echo "the night had ended already ($state): nothing to stop"; status_line "$dir"; exit 4 ;; esac
  pid=$(state_get "$dir" driver_pid)
  kill -TERM -- "-$pid" 2>/dev/null
  for _ in $(seq 1 30); do night_process_alive || break; sleep 1; done
  night_process_alive && kill -KILL -- "-$pid" 2>/dev/null
  rm -f "$NIGHT_PID"
  # what the set going started: its started.txt lines, for a set with no exit code yet
  while IFS=$'\t' read -r utc set_name kind name real what; do
    [ "$real" = real ] && [ ! -e "$dir/$set_name.rc" ] || continue
    since=$(date -u -d "$utc" +%s 2>/dev/null || echo 0)
    case "$kind" in
      container|compose)
        if [ "$kind" = container ]; then containers="$name"
        else containers=$(docker ps --filter "label=com.docker.compose.project.working_dir=$name" --format '{{.Names}}' 2>/dev/null); fi
        for container in $containers; do
          created=$(docker inspect -f '{{.Created}}' "$container" 2>/dev/null) || continue   # gone already (--rm)
          [ "$(date -u -d "$created" +%s 2>/dev/null || echo 0)" -ge "$since" ] || { echo "LEFT    container $container: older than the set"; continue; }
          docker stop "$container" >/dev/null 2>&1 && echo "STOPPED container $container" || echo "WARN    docker stop $container failed"
        done ;;
      pidfile)
        pid=$(cat "$name" 2>/dev/null)
        if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null && [ "$(stat -c %Y "$name")" -ge "$since" ]; then
          kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null
          for _ in $(seq 1 20); do kill -0 "$pid" 2>/dev/null || break; sleep 0.5; done
          kill -0 "$pid" 2>/dev/null && { kill -KILL -- "-$pid" 2>/dev/null || kill -KILL "$pid" 2>/dev/null; }
          echo "STOPPED process $pid of $name"
        fi ;;
      vm)
        # the VM's scheduled tasks of the set's lane; ending one not there does nothing
        for step in $(lane_vm_steps "$name"); do
          [[ "$($SCHEDULED_DP_CI win stop "$step" 2>&1)" == *"STOPPED $step"* ]] && echo "STOPPED the VM's step $step"
        done ;;
    esac
  done < "$dir/started.txt" 2>/dev/null
  [ "$state" != fixing ] || [ ! -f "$dir/fix-round.state" ] || $FIX_ROUND abort "$dir" "${STOP_BY:-someone}"
  state_set "$dir" state=stopped why="stopped by ${STOP_BY:-someone} at $(now) (it was $state)"
  say "STOPPED by ${STOP_BY:-someone} (it was $state)" >> "$dir/run.log"
  status_line "$dir"
  exit 4
}

plan_night() {
  local place red_first pairs under n pair set build
  [ "$#" = 0 ] || usage
  place=$(rotation_place) red_first=$(rotation_value first)
  under=$(DRY_RUN=yes commit_under_test) || { echo "FAIL  no commit under test"; exit 2; }
  switch_line
  echo "PLAN    the next $ROTATION_PAIRS nights, in the order they run (a skipped or off night leaves its pair next), on ${under:0:8}"
  pairs=$(for n in $(seq 0 $((ROTATION_PAIRS - 1))); do echo $(((place + n - 1) % ROTATION_PAIRS + 1)); done)
  [ -z "$red_first" ] || pairs=$(printf '%s\n%s\n' "$red_first" "$pairs" | head -n "$ROTATION_PAIRS")
  n=0
  for pair in $pairs; do
    n=$((n + 1))
    printf 'NIGHT   %2d  %s: %s%s\n' "$n" "$(pair_name "$pair")" "$(pair_sets "$pair" | paste -sd' ')" \
      "$([ "$n" = 1 ] && [ -n "$red_first" ] && echo " (again: its fix is on main)")"
  done
  for set in $(pair_sets "$(rotation_next)"); do
    echo "SET     the next night's $set ($(lane_machine "$(set_lane "$set")")): $(set_spec_files "$set" | grep -c .) spec file(s)"
    for build in $(lane_builds "$(set_lane "$set")"); do build_answer "$build" "$under"; done
  done
}

# night_fix status|wait|proceed|abort <night folder> [...]: fix-round.sh on that night's fix; a proceed that put the fix
# on main makes the night's pair run first the next night
night_fix() {
  local action="${1:-}" dir="${2:-}" out rc
  case "$action" in status|wait|proceed|abort) ;; *) usage ;; esac
  [ -f "$dir/night.state" ] || { echo "FAIL  not a night's folder: '$dir' (status prints its result.txt's folder)"; exit 2; }
  shift 2
  out=$($FIX_ROUND "$action" "$dir" "$@" 2>&1); rc=$?; printf '%s\n' "$out"
  if [ "$action" = proceed ] && [ "$rc" = 0 ] && grep -q '^FIX_COMMIT=' <<< "$out" && [ "$DRY_RUN" != yes ]; then
    rotation_red_pair_first "$(state_get "$dir" pair)"
    echo "the night's pair $(state_get "$dir" pair) runs first the next night"
  fi
  exit "$rc"
}

cmd="${1:-help}"; shift || true
case "$cmd" in
  start)   start_night ;;
  night)   [ -d "${1:-}" ] || usage; night "$1" ;;
  follow)  follow_night "$@" ;;
  status)  dir=$(newest_night); status_line "$dir"; exit "$(exit_code_of_state "$([ -n "$dir" ] && night_state "$dir")")" ;;
  label)   night_label "$@" ;;
  reports) night_reports "$@" ;;
  stop)    stop_night ;;
  plan)    plan_night "$@" ;;
  fix)     night_fix "$@" ;;
  on|off)  switch_cmd "$cmd" ;;
  clean)   case "$DRY_RUN" in yes|no) ;; *) echo "FAIL  DRY_RUN must be yes or no"; exit 2 ;; esac; clean_html_reports ;;
  help|-h|--help) print_header ;;
  *) usage ;;
esac
