#!/bin/bash
# A links-only repack: the green release kept on one commit, rebuilt on a later commit whose only shipped change is
# datapallas.com/docs addresses in links, with no test run again, on the owner's decision (owner, 2026-12-17, release
# 16.8.0: the website's AI docs moved with no redirects, "repackage all needed ... without running again any slow e2e").
# It stands in for a new execution of steps 2 and 3 (about 10 h on the VM) when nothing but such addresses changed;
# release day then uploads the repack's kept files as it uploads a rehearsal's (release-publish.sh upload-kept, which reads
# the repack's record below). Run on the host, by hand or by a release run; never by a Jenkins job.
#
#   bash asbl/ci/release-repack.sh check [<kept commit> [<commit>]]
#       Part 1, read-only: may <commit> (HEAD) be a repack of <kept commit> (the commit of the newest green kept run of its
#       version in its history)? Every file the two differ in is placed as asbl/ci/reuse-or-rebuild.sh places it: a
#       never-shipped file (a test, CI) may change in any way; every other one (shipped, or one no rule places) must be
#       changed, not added or deleted, keep its mode, and differ only in datapallas.com/docs addresses
#       (asbl/ci/release-repack.py links: each such address replaced by one mark, the two versions are the same bytes).
#       Refused too: the two of different versions, <kept commit> not in <commit>'s history, a packer that names a
#       never-shipped path (the list cannot be trusted there), and no shipped change at all (nothing to repack:
#       upload-kept takes the kept files as they are). One line per file, then REPACK_CHECK OK or REPACK_CHECK REFUSED;
#       exit 0 or 1.
#
#   REPACK_APPROVAL='owner approved ...' [REPACK_APPROVAL_USER=<who>] [REPACK_COMMIT=<commit>] DRY_RUN=no|yes
#   bash asbl/ci/release-repack.sh run [docker|windows]
#       The repack of this checkout (on origin/main, no change to a tracked file), both channels or one. REPACK_COMMIT:
#       the repack of that commit instead, when origin/main moved past it by never-shipped files only (release-state.sh
#       moved-main, the rule of upload-kept): only parts it already kept can then be taken (a part to build needs the
#       checkout on it: refused), and the checks' tests run from this checkout, not pinned;
#       1. the check above, against the newest kept run of this version in its history that is green on both channels
#          (MANIFEST.txt docker.result and windows.result PASS, REPACK_KEPT_DIR another), and the passed rehearsals of
#          that commit (release-state.sh require rehearsal.<channel>): a repack stands in for steps 2 and 3 only after
#          them;
#       2. the owner's decision, as E2E_APPROVAL takes it (release-state.sh): REPACK_APPROVAL must say "owner approved"
#          (any case); empty or any other text = refused, the text shown. Accepted: printed with who
#          (REPACK_APPROVAL_USER, else the shell user), when and the text verbatim, and recorded on the commit as
#          approval.repack (result=APPROVED, repack_of=<kept commit>, user, time, text, and that no test ran again);
#       3. every part rebuilt on this commit, as steps 2 and 3 build them, pinned to it (RELEASE_PIN), at the same time:
#          the image, its zip and the Agora's images (release-docker.sh DOCKER_RELEASE_PART=build: the version gate, the
#          step 1 guard, the build, the folder begun) and the Windows pack on the VM (win-e2e.sh release,
#          WIN_RELEASE_HALF=pack: the pack kept); then the docker files kept as step 2 keeps them (release-keep.sh keep
#          docker: the zip, the image and its file, the Agora's images, with their sha256s). A part this commit's folder
#          already holds, kept by its passed steps and unchanged since (release-keep.sh check), is taken as it is: a run
#          that stopped after it does not build it again;
#       4. fast checks only, no test set: the files checked from inside (release-keep.sh inside, each this version and
#          this commit); the addresses (release-repack.py addresses: each kept file of the repack against the same file of
#          the kept run, every archive inside them read: no old address left, each old one replaced by its new one);
#          the install steps the proofs use, each with one quick test of the light set (LANE_SPEC, LANE_GREP: the app's UI
#          opens on the installed files and does a round trip to the server): the docker zip on this host
#          (docker-server, E2E_MODE=production-packaged), the server zip on the VM (windows-vm-server, RELEASE_KEPT) and
#          the docker zip in the VM's Docker Desktop (windows-vm-docker); the host's and the VM's run at the same time.
#          Both docker installs take the kept image and zip (E2E_KEPT_BUILD, as release-rerun.sh's re-runs do: checked
#          against the manifest); run from a checkout past this commit, E2E_REUSE_BUILD=image-and-zips lets
#          reuse-or-rebuild.sh say whether that image stands for it (nothing it ships changed since), never the newest build;
#       5. each channel's verdict: release-keep.sh finish (the manifest's <channel>.result, the failure report) and
#          repack.<channel> on the commit (release-state.sh record: PASS with repack_of, approval, the files' sha256s,
#          each check; FAIL naming the red one). Only a PASS uploads, through upload-kept.
#       DRY_RUN=yes: parts 1 and 2 (the approval printed, not recorded), then what the rest would do; nothing built, kept
#       or recorded. Hours (the pack about 1 h 45, the Docker Desktop install about 40 min); run it detached.
#
#   bash asbl/ci/release-repack.sh accepted <commit> docker|windows
#       Part 5, what release-publish.sh upload-kept asks for a kept folder whose commit has a repack.<channel> record:
#       REPACK_ACCEPTED (exit 0) when repack.<channel> is PASS, of a kept commit in <commit>'s history, approval.repack
#       there says "owner approved" for that kept commit, and the check above still passes; else REPACK_REFUSED <why>
#       (exit 1). The files' sha256s are upload-kept's to compare (the record's sha256= against the manifest).
#
#   bash asbl/ci/release-repack.sh addresses <kept folder> <folder> docker|windows
#       Part 4's address check alone, on two kept folders (their manifests name the commits).
#
# What upload-kept then does with a repack (release-publish.sh): the kept folder of the repack's commit, its files against
# its manifest and against repack.<channel>'s sha256s, the rehearsal of the kept commit for the parts its upload waits
# for, step 1 as always (a lane carried from an earlier commit of the same version: release-state.sh, STEP 1 CLOSED FOR
# A VERSION), the version gate; the upload's record names repack_of. Nothing else changes: without a repack record every
# check is today's, and a repack record that is red or not accepted is refused.
#
# RELEASE_STATE_DIR, RELEASE_ARTIFACTS_DIR, RELEASE_IMAGE_REPO and LOG_DIR are the ones of release-state.sh and
# release-keep.sh (a test points them at a fixture). asbl/ci/tests/test-release-repack.sh tests parts 1, 2, 4's address
# check and 5.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
cd "$HERE/../.." || exit 2

RELEASE_STATE_DIR="${RELEASE_STATE_DIR:-/var/kraft-internalsystems/logs/datapallas-ci/release-state}"
RELEASE_ARTIFACTS_DIR="${RELEASE_ARTIFACTS_DIR:-/var/kraft-internalsystems/logs/datapallas-ci/release-artifacts}"
RELEASE_IMAGE_REPO="${RELEASE_IMAGE_REPO:-flowkraft/datapallas-server}"
LOG_DIR="${LOG_DIR:-/var/kraft-internalsystems/logs/datapallas-ci}"
SETTINGS_XML=bkend/reporting/src/main/external-resources/template/config/burst/settings.xml
PY="python3 -I $HERE/release-repack.py"
STATE="bash $HERE/release-state.sh"
KEEP="bash $HERE/release-keep.sh"
APPROVAL_RE='owner[[:space:]]+approved'
# the one quick test of the light set each install runs (asbl/ci/light-set.txt, "logs", every lane): the app's UI opens on
# the installed files, clears the logs through the server and reads them back; seconds on Linux, under a minute on the VM
LANE_SPEC='[\\/](specs[\\/]components[\\/]log-files-viewer-all-together\.spec\.ts)$'
LANE_GREP='(^| )(specs[\\/]components[\\/]log-files-viewer-all-together\.spec\.ts (.* )?should handle correctly pressing the Clear All Quarantined and Log Files button$)'
# place_path, shipped_test_files and packers_verdict: the one rule of what ships (RR_REPO: this repository)
. "$HERE/reuse-or-rebuild.sh"

version_at() { git show "$1:$SETTINGS_XML" 2>/dev/null | grep -m1 -oP '(?<=<version>)[^<]+'; }
field() { sed -n "s/^$2=//p" "$1" 2>/dev/null | head -1; }
full() { git rev-parse --verify -q "${1:-none}^{commit}" 2>/dev/null; }

# kept_of <version> <commit>: "<folder> <its commit>" of the newest kept run of <version> on a commit in <commit>'s history
# (not <commit> itself: that is the repack's own folder) green on both channels; REPACK_KEPT_DIR another; nothing when none
kept_of() {
  local d k best="" best_k=""
  if [ -n "${REPACK_KEPT_DIR:-}" ]; then echo "${REPACK_KEPT_DIR%/} $(field "$REPACK_KEPT_DIR/MANIFEST.txt" commit)"; return; fi
  for d in "$RELEASE_ARTIFACTS_DIR/$1"-*/; do
    d="${d%/}"; k=$(field "$d/MANIFEST.txt" commit)
    [ -n "$k" ] && [ "$k" != "$2" ] && [ "$(field "$d/MANIFEST.txt" version)" = "$1" ] || continue
    [ "$(field "$d/MANIFEST.txt" docker.result)" = PASS ] && [ "$(field "$d/MANIFEST.txt" windows.result)" = PASS ] || continue
    git merge-base --is-ancestor "$k" "$2" 2>/dev/null || continue
    [ -z "$best_k" ] || git merge-base --is-ancestor "$best_k" "$k" || continue
    best="$d" best_k="$k"
  done
  [ -n "$best" ] && echo "$best $best_k"
}

# placed <kept commit> <commit>: each file the two differ in, "NEVER_SHIPPED <path>" or "SHIPPED <path>", placed as
# asbl/ci/reuse-or-rebuild.sh places it (a file no rule places counts as shipped)
placed() {
  local tests p parts kind
  tests=$(mktemp) || return 2
  shipped_test_files "$1" "$2" > "$tests"
  while IFS= read -r p; do
    [ -n "$p" ] || continue
    IFS='|' read -r parts kind <<< "$(place_path "$p" "$tests")"
    if [ "$kind" = never-shipped ]; then echo "NEVER_SHIPPED $p"; else echo "SHIPPED $p"; fi
  done < <(git diff --no-renames --name-only "$1" "$2")
  rm -f "$tests"
}

# check <kept commit> <commit>: part 1 (the header); REPACK_QUIET=yes prints the last line only
check() {
  local k c vk vc list shipped n_never n_shipped out rc
  k=$(full "$1") c=$(full "$2")
  refused() { echo "REPACK_CHECK REFUSED ${k:0:8}..${c:0:8}: $1"; return 1; }
  [ -n "$k" ] && [ -n "$c" ] || { k="$1" c="$2"; refused "git cannot read '$1' or '$2'"; return 1; }
  [ "$k" != "$c" ] || { refused "the same commit: nothing to repack"; return 1; }
  git merge-base --is-ancestor "$k" "$c" || { refused "${k:0:8} is not in the history of ${c:0:8}"; return 1; }
  vk=$(version_at "$k"); vc=$(version_at "$c")
  [ -n "$vk" ] && [ "$vk" = "$vc" ] || { refused "the version is ${vk:-unreadable} at ${k:0:8} and ${vc:-unreadable} at ${c:0:8}: a repack keeps its version"; return 1; }
  packers_verdict "$k" && packers_verdict "$c" ||
    { refused "a packer names a never-shipped path, so no file counts as never-shipped: $RR_PACKERS_FIRST"; return 1; }
  list=$(placed "$k" "$c") || return 2
  [ "${REPACK_QUIET:-no}" = yes ] || printf '%s\n' "$list" | grep '^NEVER_SHIPPED '
  n_never=$(printf '%s\n' "$list" | grep -c '^NEVER_SHIPPED ')
  shipped=$(printf '%s\n' "$list" | sed -n 's/^SHIPPED //p')
  n_shipped=$(printf '%s\n' "$shipped" | grep -c .)
  [ "$n_shipped" -gt 0 ] || { refused "no shipped file changed ($n_never never-shipped): nothing to repack, upload-kept takes the kept files of ${k:0:8} as they are"; return 1; }
  out=$(printf '%s\n' "$shipped" | tr '\n' '\0' | xargs -0 $PY links "$PWD" "$k" "$c"); rc=$?
  [ "${REPACK_QUIET:-no}" = yes ] || printf '%s\n' "$out"
  case "$rc" in
    0) echo "REPACK_CHECK OK ${k:0:8}..${c:0:8} ($vc): $n_shipped shipped file(s) changed in datapallas.com/docs addresses only, $n_never never-shipped" ;;
    *) refused "$(printf '%s\n' "$out" | grep -cE '^(NOT_LINKS|UNREADABLE) ') shipped file(s) changed beyond a datapallas.com/docs address: $(printf '%s\n' "$out" | grep -E '^(NOT_LINKS|UNREADABLE) ' | head -3 | sed 's/^[A-Z_]* //' | paste -sd';' -)"; return 1 ;;
  esac
}

# approve <kept commit> <commit> <version>: part 2 (the header); DRY_RUN=yes prints, records nothing
approve() {
  local k="$1" c="$2" v="$3" user now dir tmp
  user="${REPACK_APPROVAL_USER:-}"; [ -n "$user" ] || user="(run by hand as $(id -un))"
  now=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  if [ -z "${REPACK_APPROVAL:-}" ]; then
    echo "REPACK_APPROVAL MISSING: a repack stands in for steps 2 and 3 only on the owner's decision: REPACK_APPROVAL='owner approved ...' (the owner's words)"
    return 1
  fi
  if ! printf '%s' "$REPACK_APPROVAL" | grep -qiE "$APPROVAL_RE"; then
    echo "REPACK_APPROVAL NOT ACCEPTED: the text does not say 'owner approved', so it is no approval and the repack is refused. The text:"
    printf '%s\n' "$REPACK_APPROVAL" | sed 's/^/REPACK_APPROVAL text: /'
    return 1
  fi
  echo "REPACK_APPROVAL ACCEPTED on ${c:0:8} by $user at $now: $v repacked from ${k:0:8} with the links of ${k:0:8}..${c:0:8} only, no test run again"
  printf '%s\n' "$REPACK_APPROVAL" | sed 's/^/REPACK_APPROVAL text: /'
  case "${DRY_RUN:-no}" in yes|1) echo "REPACK_APPROVAL dry run: approval.repack not recorded"; return 0 ;; esac
  dir="$RELEASE_STATE_DIR/$c"; mkdir -p "$dir" || return 2
  tmp=$(mktemp "$dir/.approval.repack.XXXXXX") || return 2
  { echo "result=APPROVED"; echo "commit=$c"; echo "repack_of=$k"; echo "version=$v"; echo "time=$now"; echo "user=$user"
    echo "text=$(printf '%s' "$REPACK_APPROVAL" | tr '\r\n' '  ')"
    echo "tests=none ran again: a links-only repack (asbl/ci/release-repack.sh); the rehearsals and step 1 that count are those of ${k:0:8}"
  } > "$tmp" && mv -f "$tmp" "$dir/approval.repack" || { rm -f "$tmp"; echo "FAIL  could not record approval.repack in $dir"; return 2; }
  echo "REPACK_APPROVAL recorded approval.repack on ${c:0:8}"
}

# accepted <commit> <channel>: part 5 (the header)
accepted() {
  local c ch="${2:-}" f a k v out
  c=$(full "${1:-}")
  case "$ch" in docker|windows) ;; *) echo "usage: $0 accepted <commit> docker|windows"; return 2 ;; esac
  no() { echo "REPACK_REFUSED $ch on ${c:0:8}: $1"; return 1; }
  [ -n "$c" ] || { echo "REPACK_REFUSED $ch: git cannot read '${1:-}'"; return 1; }
  f="$RELEASE_STATE_DIR/$c/repack.$ch"; a="$RELEASE_STATE_DIR/$c/approval.repack"
  [ -f "$f" ] || { no "no repack.$ch record"; return 1; }
  [ "$(field "$f" result)" = PASS ] || { no "repack.$ch is $(field "$f" result) ($(grep -E '=FAIL$|^reason=' "$f" | paste -sd' ' -))"; return 1; }
  k=$(field "$f" repack_of); v=$(field "$f" version)
  printf '%s' "$k" | grep -qE '^[0-9a-f]{40}$' || { no "repack.$ch names no kept commit (repack_of='$k')"; return 1; }
  [ -n "$(field "$f" sha256)" ] || { no "repack.$ch names no file (sha256=)"; return 1; }
  [ "$(field "$a" result)" = APPROVED ] && [ "$(field "$a" repack_of)" = "$k" ] ||
    { no "no owner's approval of a repack of ${k:0:8} (approval.repack)"; return 1; }
  field "$a" text | grep -qiE "$APPROVAL_RE" || { no "approval.repack does not say 'owner approved'"; return 1; }
  out=$(REPACK_QUIET=yes check "$k" "$c") || { no "${out#REPACK_CHECK REFUSED }"; return 1; }
  echo "$out"
  echo "REPACK_ACCEPTED $ch $v on ${c:0:8}: a links-only repack of ${k:0:8}, approved by $(field "$a" user) at $(field "$a" time): $(field "$a" text)"
  echo "REPACK_ACCEPTED no test ran again on ${c:0:8}; the rehearsal that counts is rehearsal.$ch of ${k:0:8}"
}

# addresses <kept folder> <folder> <channel>: part 4's address check; the addresses changed are read from the shipped
# files' changes only (a never-shipped file, a test say, may name any address)
addresses() {
  local kf="${1%/}" rf="${2%/}" ch="${3:-}" files k c paths rc
  case "$ch" in docker) files="datapallas-server-docker.zip datapallas-server-image.tar datapallas-agora-images.tar" ;;
                windows) files="datapallas.zip datapallas-server.zip datapallas-src.zip" ;;
                *) echo "usage: $0 addresses <kept folder> <folder> docker|windows"; return 2 ;; esac
  k=$(field "$kf/MANIFEST.txt" commit); c=$(field "$rf/MANIFEST.txt" commit)
  paths=$(mktemp) || return 2
  placed "$k" "$c" | sed -n 's/^SHIPPED //p' > "$paths"
  # shellcheck disable=SC2086  # the file names, one word each
  $PY addresses "$PWD" "$k" "$c" "$kf" "$rf" "$paths" $files; rc=$?
  rm -f "$paths"
  return "$rc"
}

# newest_log <link> <since epoch>: the log the link names, when written since then (as release-docker.sh reads it)
newest_log() {
  local l; l=$(readlink -f "$1" 2>/dev/null) || return 0
  [ -f "$l" ] && [ "$(stat -c %Y "$l")" -ge "$2" ] && echo "$l"
}

# step <channel> <label> PASS|FAIL <what> [<log>] [<report>]: one step of the repack in the kept folder's step list
step() { $KEEP step "$1" "$V" "$C" "$2" "$3" "$4" "${5:-}" "${6:-}" >/dev/null; }

# the host's checks, run beside the VM's: each channel's files from inside and their addresses (this host's CPU), then
# the docker zip installed on this host
host_checks() {
  local t0 log json rc ch
  mark_start "REPACK STEP 4/6 HOST" "the files from inside, their addresses, the docker zip installed on this host"
  for ch in $CHS; do
    $KEEP inside "$R" "$ch" > "$RUN_DIR/inside-$ch.log" 2>&1; rc=$?; cat "$RUN_DIR/inside-$ch.log"
    step "$ch" "REPACK inside" "$(verdict "$rc")" "the $ch files from inside: this version, this commit" "$RUN_DIR/inside-$ch.log"
    echo "inside_$ch=$(verdict "$rc")" >> "$RUN_DIR/results"
    addresses "$K_DIR" "$R" "$ch" > "$RUN_DIR/addresses-$ch.log" 2>&1; rc=$?; cat "$RUN_DIR/addresses-$ch.log"
    step "$ch" "REPACK addresses" "$(verdict "$rc")" "the new addresses in place of the old ones, against ${K:0:8}'s kept files" "$RUN_DIR/addresses-$ch.log"
    echo "addresses_$ch=$(verdict "$rc")" >> "$RUN_DIR/results"
  done
  if [ "$DO_DOCKER" = 1 ]; then
    t0=$(date +%s)
    E2E_TARGET=docker-server E2E_MODE=production-packaged E2E_SPEC="$LANE_SPEC" E2E_GREP="$LANE_GREP" E2E_RETRIES=0 E2E_DOCKER_FROM_URL="" \
      E2E_KEPT_BUILD="$R" E2E_REUSE_BUILD=image-and-zips E2E_TARGETED_RUN_PACKAGE_SHORTCUT=no FOLLOW_PIDFILE="" \
      bash asbl/ci/jenkins/follow-ci.sh run bash asbl/ci/dp-ci.sh e2e > "$RUN_DIR/linux-start.log" 2>&1; rc=$?
    log=$(newest_log "$LOG_DIR/latest.log" "$t0"); json="${log:+${log%.log}-playwright.json}"
    grep -aE '^(E2E_RESULT|PIPELINE_RESULT)' "$RUN_DIR/linux-start.log" | tail -2
    echo "REPACK_LINUX_START=$(verdict "$rc") log=${log:-none}"
    step docker "REPACK Linux start" "$(verdict "$rc")" "the docker zip installed on this host as the self-host page says, its UI opens (one test)" "$log" "$json"
    echo "linux_start=$(verdict "$rc")" >> "$RUN_DIR/results"
  fi
  mark_end 0
}

# the VM's checks, one driver on the VM at a time: the server zip, then the docker zip in Docker Desktop
vm_checks() {
  local t0 log json rc
  mark_start "REPACK STEP 4/6 VM" "the server zip and the docker zip installed on the VM"
  if [ "$DO_WINDOWS" = 1 ]; then
    t0=$(date +%s)
    RELEASE_KEPT="$R" E2E_MODE=production-packaged E2E_SPEC="$LANE_SPEC" E2E_GREP="$LANE_GREP" E2E_RETRIES=0 FOLLOW_PIDFILE="$(win_vm_pidfile)" \
      bash asbl/ci/jenkins/follow-ci.sh run bash asbl/ci/jenkins/win-e2e.sh server-e2e > "$RUN_DIR/vm-server-start.log" 2>&1; rc=$?
    log=$(newest_log "$(win_vm_latest_log)" "$t0"); json=$([ -n "$log" ] && grep -aoP '^WIN_E2E_REPORT=\K\S+' "$log" | tail -1)
    grep -aE '^(WIN_E2E_RESULT|PIPELINE_RESULT)' "$RUN_DIR/vm-server-start.log" | tail -2
    echo "REPACK_VM_SERVER_START=$(verdict "$rc") log=${log:-none}"
    step windows "REPACK VM server start" "$(verdict "$rc")" "datapallas-server.zip installed on the VM, startServer.bat, its UI opens (one test)" "$log" "$json"
    echo "server_start=$(verdict "$rc")" >> "$RUN_DIR/results"
  fi
  if [ "$DO_DOCKER" = 1 ]; then
    t0=$(date +%s)
    E2E_MODE=production-packaged E2E_SPEC="$LANE_SPEC" E2E_GREP="$LANE_GREP" E2E_RETRIES=0 E2E_DOCKER_FROM_URL="" \
      E2E_KEPT_BUILD="$R" E2E_REUSE_BUILD=image-and-zips \
      FOLLOW_PIDFILE="$(win_vm_pidfile)" bash asbl/ci/jenkins/follow-ci.sh run bash asbl/ci/jenkins/win-e2e.sh docker-e2e > "$RUN_DIR/vm-docker-start.log" 2>&1; rc=$?
    log=$(newest_log "$(win_vm_latest_log)" "$t0"); json=$([ -n "$log" ] && grep -aoP '^WIN_E2E_REPORT=\K\S+' "$log" | tail -1)
    grep -aE '^(WIN_E2E_RESULT|PIPELINE_RESULT)' "$RUN_DIR/vm-docker-start.log" | tail -2
    echo "REPACK_VM_DOCKER_START=$(verdict "$rc") log=${log:-none}"
    step docker "REPACK VM Docker start" "$(verdict "$rc")" "the docker zip in the VM's Docker Desktop with the same image, its UI opens (one test)" "$log" "$json"
    echo "vm_docker_start=$(verdict "$rc")" >> "$RUN_DIR/results"
  fi
  mark_end 0
}
verdict() { [ "$1" = 0 ] && echo PASS || echo FAIL; }

# kept_part docker|windows: this commit's folder already holds the part, kept by its passed steps (the build and its keep;
# the pack and its keep) and unchanged since (release-keep.sh check): taken as it is, not built again (a run that stopped
# after it). Reads nothing when the folder is not there (a dry run creates nothing)
kept_part() {
  [ -f "$R/MANIFEST.txt" ] || return 1
  case "$1" in
    docker)  [ "$($KEEP step-verdict docker "$V" "$C" "DOCKER RELEASE STEP 2/6")" = PASS ] &&
             [ "$($KEEP step-verdict docker "$V" "$C" "REPACK keep")" = PASS ] && [ -s "$R/.docker-proven" ] ;;
    windows) [ "$($KEEP step-verdict windows "$V" "$C" "RELEASE STEP 1/5")" = PASS ] &&
             [ "$($KEEP step-verdict windows "$V" "$C" "RELEASE STEP 1/5 keep")" = PASS ] ;;
  esac && $KEEP check "$R" "$1" >/dev/null 2>&1
}

# run [docker|windows]: the header
run() {
  local chs="${1:-docker windows}" dry=0 kept main rc rc_d=0 rc_w=0 ch res reds n tag image_id zip_sha sums agora=asbl/ci/release-agora-images.sh
  local take_d=0 take_w=0 pid_d="" pid_w="" head out
  case "$chs" in docker|windows|"docker windows") ;; *) echo "usage: $0 run [docker|windows]"; return 2 ;; esac
  case "${DRY_RUN:-no}" in no) ;; yes|1) dry=1 ;; *) echo "FAIL  DRY_RUN must be no or yes (got '$DRY_RUN')"; return 2 ;; esac
  DO_DOCKER=0 DO_WINDOWS=0 CHS="$chs"
  case " $chs " in *" docker "*) DO_DOCKER=1 ;; esac
  case " $chs " in *" windows "*) DO_WINDOWS=1 ;; esac
  unset E2E_APPROVAL   # the parts' step 1 guards read the record as always: an approval of step 1 is no repack's
  git fetch -q origin && main=$(full origin/main) || { echo "REPACK REFUSED: origin/main could not be read"; return 1; }
  head=$(full HEAD)
  [ "$head" = "$main" ] || { echo "REPACK REFUSED: this checkout ${head:0:8} is not origin/main ${main:0:8}: the repack is of what main would release"; return 1; }
  [ -z "$(git status --porcelain --untracked-files=no)" ] || { echo "REPACK REFUSED: this checkout has changes to tracked files: a repack is of a commit"; return 1; }
  C=$(full "${REPACK_COMMIT:-HEAD}") || { echo "REPACK REFUSED: git cannot read REPACK_COMMIT='${REPACK_COMMIT:-}'"; return 1; }
  if [ "$C" != "$head" ]; then
    out=$(env -u RELEASE_PIN $STATE moved-main "$C" "$main"); rc=$?
    printf '%s\n' "$out"
    [ "$rc" = 0 ] || { echo "REPACK REFUSED: origin/main ${main:0:8} is not ${C:0:8} moved past by never-shipped files only (above): the repack is of what main would release"; return 1; }
  fi
  V=$(version_at "$C")
  kept=$(kept_of "$V" "$C") || true
  [ -n "$kept" ] || { echo "REPACK REFUSED: no kept run of $V green on both channels in the history of ${C:0:8} ($RELEASE_ARTIFACTS_DIR/$V-<commit8>)"; return 1; }
  K_DIR="${kept% *}" K="${kept##* }"
  echo "REPACK $V: ${K:0:8} (kept in $K_DIR) -> ${C:0:8}, channels: $chs$([ "$dry" = 1 ] && echo ', dry run')"
  mark_start "REPACK STEP 1/6" "the links-only check of ${K:0:8}..${C:0:8}, and the rehearsals of ${K:0:8}"
  check "$K" "$C" || { mark_end 1; return 1; }
  for ch in $chs; do
    RELEASE_COMMIT="$K" $STATE require "rehearsal.$ch" || { echo "REPACK REFUSED: rehearsal.$ch did not pass on ${K:0:8}: a repack follows a green execution only"; mark_end 1; return 1; }
  done
  mark_next "REPACK STEP 2/6" "the owner's decision (REPACK_APPROVAL)"
  approve "$K" "$C" "$V" || { mark_end 1; return 1; }
  R="$RELEASE_ARTIFACTS_DIR/$V-${C:0:8}"
  [ "$DO_DOCKER" = 1 ] && kept_part docker && take_d=1
  [ "$DO_WINDOWS" = 1 ] && kept_part windows && take_w=1
  if [ "$C" != "$head" ] && { [ "$DO_DOCKER$take_d" = 10 ] || [ "$DO_WINDOWS$take_w" = 10 ]; }; then
    echo "REPACK REFUSED: a part of ${C:0:8} that is not kept yet is built on it, and this checkout ${head:0:8} is past it (REPACK_COMMIT): only kept parts can be taken from a later checkout"
    mark_end 1; return 1
  fi
  if [ "$dry" = 1 ]; then
    mark_end 0
    [ "$take_d" = 1 ] && echo "dry run: would take the docker part kept in $R (its build and keep passed, its files unchanged), not build it again"
    [ "$take_w" = 1 ] && echo "dry run: would take the Windows pack kept in $R (its pack and keep passed, its files unchanged), not pack again"
    out=""   # the parts not taken: built
    [ "$DO_DOCKER$take_d" = 10 ] && out="the image, its zip and the Agora's images (release-docker.sh DOCKER_RELEASE_PART=build) and keep them in $R; "
    [ "$DO_WINDOWS$take_w" = 10 ] && out="${out}the Windows pack on VM ${WIN_VM:-a} (win-e2e.sh release, WIN_RELEASE_HALF=pack), kept in $R"
    [ -z "$out" ] || echo "dry run: would build ${C:0:8} pinned (RELEASE_PIN): $out"
    echo "dry run: then would check the kept files from inside and their addresses against $K_DIR, and install them with one test each: $([ "$DO_DOCKER" = 1 ] && echo "the kept image and docker zip (E2E_KEPT_BUILD) on this host and in the VM's Docker Desktop; ")$([ "$DO_WINDOWS" = 1 ] && echo "the server zip on the VM")"
    echo "dry run: then would write each channel's verdict (release-keep.sh finish) and record repack.<channel> on ${C:0:8}: nothing built, kept or recorded"
    echo "REPACK_RESULT dry run: $V on ${C:0:8} from ${K:0:8}"
    return 0
  fi
  if [ "$C" = "$head" ]; then export RELEASE_PIN="$C"
  else unset RELEASE_PIN; echo "REPACK the checks' tests run from this checkout ${head:0:8}, past ${C:0:8} by never-shipped files only (not pinned)"; fi
  RUN_DIR="$LOG_DIR/runs/$(date -u +%Y%m%dT%H%M%SZ)-release-repack-$V-${C:0:8}"; mkdir -p "$RUN_DIR" || return 2
  : > "$RUN_DIR/results"
  exec > >(tee -a "$RUN_DIR/run.log") 2>&1   # the run's console, beside its steps' logs
  echo "REPACK_RUN_DIR=$RUN_DIR"

  # shellcheck disable=SC1091  # the VM's driver lock and logs (win_vm_pidfile, win_vm_latest_log), before the pack
  . "$HERE/win-vm.sh"
  mark_next "REPACK STEP 3/6" "the parts rebuilt on ${C:0:8}: the image, its zip and the Agora's images on this host, the Windows pack on the VM, at the same time"
  if [ "$take_d" = 1 ]; then
    echo "the docker part kept in $R is taken as it is (its build and keep passed, its files unchanged)"
    step docker "REPACK taken" PASS "the docker part an earlier run of this repack built and kept, unchanged (release-keep.sh check)"
  elif [ "$DO_DOCKER" = 1 ]; then
    MODE=rehearsal UPLOAD=no DRY_RUN=no DOCKER_RELEASE_PART=build bash asbl/ci/jenkins/release-docker.sh > "$RUN_DIR/docker-build.log" 2>&1 &
    pid_d=$!
  fi
  if [ "$take_w" = 1 ]; then
    echo "the Windows pack kept in $R is taken as it is (its pack and keep passed, its files unchanged)"
    step windows "REPACK taken" PASS "the Windows pack an earlier run of this repack made and kept, unchanged (release-keep.sh check)"
  elif [ "$DO_WINDOWS" = 1 ]; then
    # each part begins its own channel in the same folder (release-keep.sh begin); a minute apart, the folder's first
    # MANIFEST.txt lines are never written by both at once
    [ -z "$pid_d" ] || sleep 60
    MODE=rehearsal UPLOAD=no DRY_RUN=no WIN_RELEASE_HALF=pack FOLLOW_PIDFILE="$(win_vm_pidfile)" \
      bash asbl/ci/jenkins/follow-ci.sh run bash asbl/ci/jenkins/win-e2e.sh release > "$RUN_DIR/windows-pack.log" 2>&1 &
    pid_w=$!
  fi
  [ -n "$pid_d" ] && { wait "$pid_d"; rc_d=$?; grep -aE '^(DOCKER_RELEASE_RESULT|DOCKER_RELEASE=|FAILED|REFUSED)' "$RUN_DIR/docker-build.log" | tail -3; }
  [ -n "$pid_w" ] && { wait "$pid_w"; rc_w=$?; grep -aE '^(RELEASE_RESULT|PIPELINE_RESULT|FAILED|REFUSED)' "$RUN_DIR/windows-pack.log" | tail -3; }
  [ "$DO_DOCKER" = 1 ] && echo "build=$([ "$rc_d" = 0 ] && echo PASS || echo FAIL)$([ "$take_d" = 1 ] && echo ' taken')" >> "$RUN_DIR/results"
  [ "$DO_WINDOWS" = 1 ] && echo "pack=$([ "$rc_w" = 0 ] && echo PASS || echo FAIL)$([ "$take_w" = 1 ] && echo ' taken')" >> "$RUN_DIR/results"
  [ "$(git rev-parse HEAD)" = "$head" ] || { echo "REPACK FAILED: the checkout moved off ${head:0:8} during the build"; rc_d=1 rc_w=1; }
  [ "$take_d" = 1 ] && echo "keep_docker=PASS taken" >> "$RUN_DIR/results"

  if [ -n "$pid_d" ] && [ "$rc_d" = 0 ]; then
    mark_next "REPACK STEP 3/6 KEEP" "the docker files kept as step 2 keeps them (release-keep.sh keep docker)"
    tag="$V-$(git rev-parse --short HEAD)"
    image_id=$(sed -n 's/^image_id=//p' "$R/.docker-proven"); zip_sha=$(sed -n 's/^zip_sha256=//p' "$R/.docker-proven")
    AGORA_IDS=$(sed -n 's/^agora_ids=//p' "$R/.docker-proven")
    if [ "$(docker image inspect "$RELEASE_IMAGE_REPO:$tag" --format '{{.Id}}' 2>/dev/null)" = "$image_id" ] &&
       [ "$(sha256sum asbl/dist/datapallas-server-docker.zip | cut -d' ' -f1)" = "$zip_sha" ] &&
       bash "$agora" check "$V" "$AGORA_IDS" "$R/.incoming-datapallas-agora-images.tar" &&
       $KEEP keep docker "$V" "$C" "datapallas-server-docker.zip=asbl/dist/datapallas-server-docker.zip" \
         "datapallas-agora-images.tar=$R/.incoming-datapallas-agora-images.tar" "image=$RELEASE_IMAGE_REPO:$tag" \
         "image-file=$R/.incoming-datapallas-server-image.tar" > "$RUN_DIR/keep-docker.log" 2>&1; then
      cat "$RUN_DIR/keep-docker.log"; step docker "REPACK keep" PASS "the zip, the image and the Agora's images kept in $R" "$RUN_DIR/keep-docker.log"
      echo "keep_docker=PASS" >> "$RUN_DIR/results"
    else
      cat "$RUN_DIR/keep-docker.log" 2>/dev/null; echo "FAILED: the docker files not kept (the build's image, zip or Agora's images changed, or the copy failed)"
      step docker "REPACK keep" FAIL "the docker files not kept" "$RUN_DIR/keep-docker.log"; rc_d=1
      echo "keep_docker=FAIL" >> "$RUN_DIR/results"
    fi
    rm -f "$R/.incoming-datapallas-server-image.tar" "$R/.incoming-datapallas-agora-images.tar"
  fi

  mark_next "REPACK STEP 4/6" "fast checks: from inside, the addresses, the installs with one test each (this host and the VM at the same time)"
  if [ "$rc_d" = 0 ] && [ "$rc_w" = 0 ]; then
    host_checks > "$RUN_DIR/host-checks.log" 2>&1 &
    local pid_h=$!
    vm_checks > "$RUN_DIR/vm-checks.log" 2>&1 &
    local pid_v=$!
    wait "$pid_h"; wait "$pid_v"
    grep -aE '^(PASS|FAIL|INSIDE|ADDRESSES|REPACK_|MISMATCH|      an old)' "$RUN_DIR/host-checks.log" "$RUN_DIR/vm-checks.log" | sed 's#^[^:]*/##'
  else
    echo "not run: a part was not rebuilt (above)"
  fi

  mark_next "REPACK STEP 5/6" "each channel's verdict: the manifest, the failure report, repack.<channel> on ${C:0:8}"
  reds=""
  for ch in $chs; do
    case "$ch" in
      docker)  res=PASS; for p in build keep_docker inside_docker addresses_docker linux_start vm_docker_start; do
                 [ "$(field "$RUN_DIR/results" "$p" | cut -d' ' -f1)" = PASS ] || { res=FAIL; reds="$reds docker:$p=$(field "$RUN_DIR/results" "$p" | grep . || echo NOT_RUN)"; }
               done
               sums="datapallas-server-docker.zip:$(sha256sum "$R/datapallas-server-docker.zip" 2>/dev/null | cut -d' ' -f1)"
               $KEEP finish docker "$V" "$C" "$res" "$RUN_DIR/run.log" | tail -3
               RELEASE_COMMIT="$C" $STATE record repack.docker "$res" "version=$V" "repack_of=$K" "approval=$(field "$RELEASE_STATE_DIR/$C/approval.repack" time)" \
                 "image=$(sed -n 's/^docker\.image=\([^ ]*\) .*/\1/p' "$R/MANIFEST.txt" | tail -1)" \
                 "image_id=$(sed -n 's/^docker\.image=[^ ]* id=\([^ ]*\) .*/\1/p' "$R/MANIFEST.txt" | tail -1)" \
                 "built_as=$(sed -n 's/^docker\.image=.* built_as=//p' "$R/MANIFEST.txt" | tail -1)" "sha256=$sums" \
                 "build=$(field "$RUN_DIR/results" build)" "keep=$(field "$RUN_DIR/results" keep_docker)" "inside=$(field "$RUN_DIR/results" inside_docker)" \
                 "addresses=$(field "$RUN_DIR/results" addresses_docker)" "linux_start=$(field "$RUN_DIR/results" linux_start)" \
                 "vm_docker_start=$(field "$RUN_DIR/results" vm_docker_start)" "tests=one install check each, no test set" "checks_from=$head" "run=$RUN_DIR" ;;
      windows) res=PASS; for p in pack inside_windows addresses_windows server_start; do
                 [ "$(field "$RUN_DIR/results" "$p" | cut -d' ' -f1)" = PASS ] || { res=FAIL; reds="$reds windows:$p=$(field "$RUN_DIR/results" "$p" | grep . || echo NOT_RUN)"; }
               done
               sums=""; for n in datapallas.zip datapallas-server.zip datapallas-src.zip; do sums="$sums $n:$(sha256sum "$R/$n" 2>/dev/null | cut -d' ' -f1)"; done
               $KEEP finish windows "$V" "$C" "$res" "$RUN_DIR/run.log" | tail -3
               RELEASE_COMMIT="$C" $STATE record repack.windows "$res" "version=$V" "repack_of=$K" "approval=$(field "$RELEASE_STATE_DIR/$C/approval.repack" time)" \
                 "sha256=${sums# }" "pack=$(field "$RUN_DIR/results" pack)" "inside=$(field "$RUN_DIR/results" inside_windows)" \
                 "addresses=$(field "$RUN_DIR/results" addresses_windows)" "server_start=$(field "$RUN_DIR/results" server_start)" \
                 "tests=one install check, no test set" "checks_from=$head" "run=$RUN_DIR" ;;
    esac
  done
  mark_end 0
  if [ -z "$reds" ]; then
    echo "REPACK_RESULT PASS $V on ${C:0:8} (repack of ${K:0:8}): $chs kept in $R; release day: MODE=upload, upload-kept takes them through repack.<channel>"
    return 0
  fi
  echo "REPACK_RESULT FAIL $V on ${C:0:8} (repack of ${K:0:8}):$reds (each step's log in $RUN_DIR)"
  return 1
}

. "$HERE/marks.sh"
cmd="${1:-}"; [ "$#" -gt 0 ] && shift
case "$cmd" in
  check)
    k="${1:-}"; c="${2:-HEAD}"
    if [ -z "$k" ]; then
      v=$(version_at "$(full "$c")"); kept=$(kept_of "$v" "$(full "$c")") || true
      [ -n "$kept" ] || { echo "REPACK_CHECK REFUSED: no kept run of $v green on both channels in the history of $c"; exit 1; }
      k="${kept##* }"
    fi
    check "$k" "$c"; exit $? ;;
  run)       run "$@"; exit $? ;;
  accepted)  accepted "$@"; exit $? ;;
  addresses) addresses "$@"; exit $? ;;
  *) sed -n '2,56p' "$0"; exit 2 ;;
esac
