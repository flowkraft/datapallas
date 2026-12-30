#!/bin/bash
# Job dp-ci-release-step2-release-docker: the Docker release, MODE=rehearsal (the default), MODE=upload or MODE=public. Built
# once, on this host (owner, 2026-10-22: "docker image should be built once, prefereably on Linux and published from Linux"),
# proven as a user meets it on Linux and on Windows without a registry (the zip the build made, installed the way the
# self-host page says, datapallas.com/docs/server/self-host, against the image the build made), kept, and only then uploaded
# where users do not get it, when UPLOAD=yes. Plain script, run on the host: Jenkins calls it over SSH, it also runs by hand.
#
#   MODE=rehearsal|upload|public UPLOAD=no|yes DRY_RUN=no|yes  bash asbl/ci/jenkins/release-docker.sh   (--help: this text)
#
# The day before a release (plan-pre-release-artifacts-ready): MODE=rehearsal UPLOAD=no, and step 3 the same way (each step is
# one channel: neither needs the other; the one-press job runs both together, one VM part at a time). It builds
# the image and the docker zip once, proves both on Linux and on Windows, keeps them and uploads nothing: about 3-5 h (the
# build ~40 min when there is none of the commit yet, the Linux proof ~1 h, the Windows proof 1-3 h: the image copied to the
# VM, then the light set, whose Agora app builds its images there when the VM does not have them yet), seconds for the rest.
# It leaves <artifacts>/<version>-<commit>/datapallas-server-docker.zip, the image tagged <repo>:<version> in this host's
# Docker daemon, the docker lines of MANIFEST.txt (sha256, image id, each proof) and failure-report-docker.md beside them
# (<artifacts> = /var/kraft-internalsystems/logs/datapallas-ci/release-artifacts; asbl/ci/release-keep.sh says what each holds).
# Release day: MODE=upload UPLOAD=yes uploads exactly those files (release-publish.sh upload-kept docker), then MODE=public.
#
# MODE=rehearsal: build, prove, keep, upload, in that order; nothing users get changes. Every part runs to its end whatever
# the one before it said (a red proof does not stop the other proof or the keeping); only the upload refuses a red run.
#   DOCKER RELEASE STEP 1/6  the version gate and the prerequisites: this checkout on origin/main (nothing built), then
#                            release-state.sh version-check docker. Nothing to release ends here, green. Then the
#                            prerequisites, within seconds (asbl/ci/release-publish.sh preflight docker: the Windows VM of
#                            part 4, and with UPLOAD=yes the tools, the publish credentials and that they work): any
#                            missing = FAILED, each named with what to provide, nothing built. Then the step 1 guard: step
#                            1 not green on this commit = REFUSED, within seconds, naming step 1 (it never runs a step 1 lane;
#                            E2E_APPROVAL as always)
#   DOCKER RELEASE STEP 2/6  the build of origin/main, only when there is none yet (dp-ci.sh build-if-needed): the image
#                            <repo>:<version>-<commit> and asbl/dist/datapallas-server-docker.zip, the artifact proven below
#   DOCKER RELEASE STEP 3/6  Linux proof, no registry: the docker-server lane installs that zip as the self-host page says,
#                            its compose's <repo>:<version> being the build's image (never pulled), the light set, then the
#                            one-command docker run of that image (E2E_DOCKER_ONE_COMMAND=yes)
#   DOCKER RELEASE STEP 4/6  Windows proof, no registry: the windows-vm-docker lane (dp-ci.sh win docker-e2e) carries the
#                            same image to the VM (docker save, copy, docker load, tagged as the compose names it), and the
#                            same Agora images, each checked against the build's record (E2E_AGORA_IDS; never built on
#                            the VM), installs the same zip in Docker Desktop, the light set
#   Parts 3 and 4 both run, so one run shows every problem. Both run in E2E_MODE=production-packaged: each test's clean
#   state comes from the installed zip itself, no e2e package (asbl/ci/dp-ci.sh, E2E_MODE).
#   DOCKER RELEASE STEP 5/6  keep, red or green: the zip, the image and the Agora's images (the build made them beside it,
#                            each the one proven: asbl/ci/release-agora-images.sh; kept as datapallas-agora-images.tar)
#                            (asbl/ci/release-keep.sh keep docker): the zip copied to
#                            <artifacts>/<version>-<commit>/ (the same sha256 already there = reused; another = the earlier
#                            set moved to replaced/, never deleted), the image tagged <repo>:<version>, the manifest lines
#   DOCKER RELEASE STEP 6/6  a red proof: rehearsal.docker FAIL, nothing pushed or staged. Green: the guard (origin/main still
#                            this commit, or moved since by never-shipped files only: release-state.sh moved-main; the step
#                            1 guard as in part 1; the image and the zip still the ones proven: image id, sha256), then
#                            the upload (release-publish.sh stage-docker): UPLOAD=yes: :<version> pushed (never :latest),
#                            the Agora's <version>-<short> tags of flowkraft/datapallas-agora pushed (the repository made
#                            public through Docker Hub's API on the first release)
#                            and the docker zip in rehearsal/<version>-<commit>/, both checked, then
#                            rehearsal.docker PASS (upload=yes), which MODE=public copies. UPLOAD=no (the default): the
#                            exact commands it would run, nothing written to Docker Hub or the bucket, no credential read;
#                            rehearsal.docker PASS upload=no, which MODE=public never copies.
#   Then, whatever happened from part 2 on: the docker channel's verdict in the manifest, the failure report (every failure of
#   the two proofs with its test, its step, its error and its evidence, then grouped; release-keep.sh) and the summary: each
#   artifact, the proofs that covered it, where it sits.
# MODE=upload: release day's upload of what a rehearsal kept, no rebuild (release-publish.sh upload-kept docker): this
#   checkout on origin/main, the folder of its version's kept run (on its commit, or one main moved past by never-shipped
#   files only), each file and the image checked against the manifest and
#   the passed rehearsal's record (any other = refused, naming it), the version gate, step 1 (every lane, or E2E_APPROVAL),
#   then :<version> pushed and the docker zip staged, recorded as rehearsal.docker PASS upload=yes. Needs UPLOAD=yes to upload;
#   UPLOAD=no or DRY_RUN=yes: every check, then the commands it would run, nothing written. Minutes.
# MODE=public: the public release, the deliberate act: it refuses at once unless UPLOAD=yes. It never replaces public files
# with files that did not pass a rehearsal that uploaded them.
#   DOCKER RELEASE STEP 1/6  the version gate, as above: this version already public = nothing to release, green
#   then the newest PASSED, uploaded rehearsal of this version (release-state.sh rehearsed docker <version>, on whichever
#   commit), and the prerequisites of what follows, all at the start (preflight docker public: the Cloudflare token too;
#   with copy when only the copy follows, which needs no VM):
#     found: DOCKER PUBLIC, the copy, minutes (release-publish.sh publish docker): the rehearsed zip to newest/ and
#            <version>/, :latest pointed at the rehearsed :<version>, newest/docker-version.txt, public.docker recorded;
#     none:  "no passed rehearsal of <version> on the docker channel: rehearsing first", the rehearsal above on origin/main
#            (UPLOAD=yes), then the copy, only when the rehearsal is green. A red rehearsal leaves the public files as they are.
#   DOCKER PUBLIC DEMO, after a copy that passed: step 4 inside MODE=public (owner, 2026-12-17: "it would simply run with
#   every release without anything having to approve or manually run"): demo.datapallas.com installs the release just made
#   public (asbl/ci/jenkins/release-demos.sh, DEMO=demo.datapallas.com RESET_DEMO_DATA=yes: with no backward compatibility the
#   new version starts from the bundle's own data; what visitors made stays in the previous version's folder). A demo that
#   fails leaves the release public (public=PASS stays): one DOCKER_RELEASE_DEMO FAIL line says so and names the job to run
#   it again, dp-ci-release-step4-demo-public, and the run ends non-zero. DRY_RUN=yes runs nothing of the demo: it says what
#   the demo would get.
#   DOCKER PUBLIC TOURS, after the demo, whatever the demo said (owner, 2026-12-30: "make sure this will happen automatically"):
#   the website gets the dashboard tours this release's own full set recorded (asbl/ci/website-tours.sh: commit, deploy, a look
#   at the live site). One WEBSITE_TOURS PASS or FAIL line; a FAIL leaves the release public and ends the run non-zero, and the
#   same step 4 job runs it again. DRY_RUN=yes runs nothing of it either.
# DRY_RUN=yes, all modes: builds, proves, keeps, pushes, uploads and copies nothing: the gate, the prerequisites (UPLOAD=yes:
# the bucket listed, not written), the guards, which rehearsal it would copy or that it would rehearse first, and what each
# part would do. One Windows run at a time: part 4 refuses to start while another Windows run is going (the prerequisites check
# it first). RELEASE_PUBLISH_ENV, RELEASE_DOWNLOAD_BASE and RELEASE_ARTIFACTS_DIR are the ones of release-publish.sh and
# release-keep.sh (a test points them at a fixture).
# IN PARTS (DOCKER_RELEASE_PART, MODE=rehearsal only; asbl/ci/jenkins/release-orchestrator.sh runs the host's parts while the VM
# packs): linux = parts 1/6 to 3/6 (the build and the Linux proof; the VM is not checked: it may be packing); or the same in
# two, so step 1's auth file runs between them: build = parts 1/6 and 2/6 (the build, the folder begun, the image saved as a
# file), then linux-proof = part 1/6, then 3/6 on the build already made; windows = part 1/6, then 4/6 on the build already
# made (none = FAILED, nothing built); keep = part 1/6, then 5/6 and 6/6 with the verdicts the two proofs recorded in the
# kept folder (release-keep.sh step-verdict). Only the linux and build parts begin the folder's step list and build; the
# later parts prove and keep exactly the build they recorded (.docker-proven). Empty (the default) = the whole step, as the
# job runs it. RELEASE_PIN (dp-ci.sh) keeps every part on one commit.
set -uo pipefail
case "${1:-}" in -h|--help|help) sed -n '2,84p' "$0"; exit 0 ;; esac
cd "$(dirname "$0")/../../.." || exit 2
. asbl/ci/marks.sh

MODE="${MODE:-rehearsal}"
case "$MODE" in rehearsal|upload|public) ;; *) echo "FAIL  MODE must be rehearsal, upload or public (got '$MODE')"; exit 2 ;; esac
DRY="${DRY_RUN:-no}"
case "$DRY" in no|yes) ;; *) echo "FAIL  DRY_RUN must be no or yes (got '$DRY')"; exit 2 ;; esac
UPLOAD="${UPLOAD:-no}"
case "$UPLOAD" in no|yes) ;; *) echo "FAIL  UPLOAD must be no or yes (got '$UPLOAD')"; exit 2 ;; esac
export UPLOAD   # release-publish.sh reads it at every upload
PART="${DOCKER_RELEASE_PART:-}"
case "$PART" in ""|linux|build|linux-proof|windows|keep) ;; *) echo "FAIL  DOCKER_RELEASE_PART must be empty, linux, build, linux-proof, windows or keep (got '$PART')"; exit 2 ;; esac
[ -z "$PART" ] || [ "$MODE" = rehearsal ] || { echo "FAIL  DOCKER_RELEASE_PART is for MODE=rehearsal (got MODE=$MODE)"; exit 2; }
export DOCKER_RELEASE_PART="$PART"   # release-publish.sh preflight docker checks the VM only when this run has the Windows proof
RELEASE_DOWNLOAD_BASE="${RELEASE_DOWNLOAD_BASE:-https://downloads.datapallas.com/file/datapallas}"
RELEASE_IMAGE_REPO="${RELEASE_IMAGE_REPO:-flowkraft/datapallas-server}"
LOG_DIR="${LOG_DIR:-/var/kraft-internalsystems/logs/datapallas-ci}"
. asbl/ci/win-vm.sh   # the Windows proof's VM: WIN_VM [a] (its pid file and its newest log)
STATE="bash asbl/ci/release-state.sh"
KEEP="bash asbl/ci/release-keep.sh"

main() {
  local out gate rc v c reh
  echo "DOCKER RELEASE: mode=$MODE upload=$UPLOAD dry_run=$DRY${PART:+ part=$PART}  checkout: $(git log -1 --format='%h %s')"
  if [ "$MODE" = public ] && [ "$UPLOAD" != yes ]; then
    echo "REFUSED: MODE=public publishes, the deliberate act: run it with UPLOAD=yes. Nothing was built, proven, pushed or copied."
    echo "DOCKER_RELEASE_RESULT refused: MODE=public needs UPLOAD=yes"
    return 1
  fi
  if [ "$MODE" = upload ]; then
    mark_start "DOCKER UPLOAD" "release day: the kept docker zip and image uploaded, no rebuild (release-publish.sh upload-kept docker)"
    out=$(DRY_RUN=1 bash asbl/ci/dp-ci.sh build-if-needed 2>&1) ||
      { printf '%s\n' "$out"; echo "FAILED: could not put this checkout on origin/main (dp-ci.sh build-if-needed, above)"; return 1; }
    echo "this checkout on origin/main: $(git log -1 --format='%h %s')"
    DRY_RUN=$DRY bash asbl/ci/release-publish.sh upload-kept docker; rc=$?
    mark_end "$rc"
    return "$rc"
  fi

  mark_start "DOCKER RELEASE STEP 1/6" "the version gate, the prerequisites and the step 1 guard (this release's full lane): settings.xml of origin/main against the released Docker version"
  # this checkout on origin/main first, so the gate reads the version that would be released (DRY_RUN=1: no build)
  out=$(DRY_RUN=1 bash asbl/ci/dp-ci.sh build-if-needed 2>&1) ||
    { printf '%s\n' "$out"; echo "FAILED: could not put this checkout on origin/main (dp-ci.sh build-if-needed, above)"; return 1; }
  echo "this checkout on $([ -n "${RELEASE_PIN:-}" ] && echo "the pinned commit (RELEASE_PIN)" || echo origin/main): $(git log -1 --format='%h %s')"
  gate=$($STATE version-check docker); rc=$?
  printf '%s\n' "$gate"
  case "$rc" in
    0) v=$(printf '%s\n' "$gate" | sed -n 's/^RELEASE_VERSION=\([^ ]*\) .*/\1/p') ;;
    3) echo "DOCKER_RELEASE_RESULT nothing to release: nothing built, pushed, installed or copied"; mark_end 0; return 0 ;;
    *) echo "FAILED: refused by the version gate (above)"; return 1 ;;
  esac
  c=$(git rev-parse HEAD)
  if [ "$MODE" = public ]; then
    if reh=$($STATE rehearsed docker "$v"); then
      set -- $reh   # REHEARSED <commit> <time>
      echo "MODE=public: copying the rehearsal of $v that passed on ${2:0:8} ($3): nothing is built or tested again"
      prerequisites public copy || return 1
      mark_end 0
      copy "$v" "$2"; return $?
    fi
    printf '%s\n' "$reh"
    echo "no passed rehearsal of $v on the docker channel: rehearsing first (on ${c:0:8}, origin/main), then the copy"
  fi
  prerequisites $([ "$MODE" = public ] && echo public) || return 1
  RELEASE_COMMIT="$c" $STATE step1-guard || return 1
  rehearse "$v" "$c" || return 1
  [ "$MODE" = public ] || return 0
  if [ "$DRY" = yes ]; then
    echo "dry run: then would copy that rehearsal to the public places (release-publish.sh publish docker $v ${c:0:8}), install $v on demo.datapallas.com (release-demos.sh) and bring its dashboard tours to the website (website-tours.sh)"
    return 0
  fi
  copy "$v" "$c"
}

# prerequisites [public] [copy]: what the run needs, checked within seconds, before anything slow (release-publish.sh preflight)
prerequisites() {
  DRY_RUN=$DRY bash asbl/ci/release-publish.sh preflight docker "$@" ||
    { echo "FAILED: prerequisites missing (above): nothing built, pushed, installed or copied"; return 1; }
}

# newest_log <link> <since epoch>: the log the link names, when it was written since then (the run just started), else nothing
newest_log() {
  local l; l=$(readlink -f "$1" 2>/dev/null) || return 0
  [ -f "$l" ] && [ "$(stat -c %Y "$l")" -ge "$2" ] && echo "$l"
}

# rehearse <version> <commit>: DOCKER RELEASE STEP 2/6 .. 6/6: build, prove on Linux and Windows, keep, then the upload
rehearse() {
  local v="$1" c="$2" dry=0 out rc tag image_id zip=asbl/dist/datapallas-server-docker.zip zip_sha light rehearsal url
  local res_linux=NOT_RUN res_windows=NOT_RUN res_keep=NOT_RUN t0 log json folder image_tar agora_ids agora_tar
  local agora=asbl/ci/release-agora-images.sh
  [ "$DRY" = yes ] && dry=1
  out=$(mktemp) || return 1
  if [ -z "$PART" ] || [ "$PART" = linux ] || [ "$PART" = build ]; then
    mark_next "DOCKER RELEASE STEP 2/6" "the build of origin/main, only when there is none yet (dp-ci.sh build-if-needed)"
    DRY_RUN=$dry bash asbl/ci/dp-ci.sh build-if-needed 2>&1 | tee "$out"; rc=${PIPESTATUS[0]}
  else
    # a later part: the build the linux or build part made, never a new one (DRY_RUN=1 only finds it)
    mark_next "DOCKER RELEASE STEP 2/6" "the build the linux or build part made of ${c:0:8} (DOCKER_RELEASE_PART=$PART: nothing is built here)"
    # build-if-needed finds the build by its image in the daemon, which this host's nightly image cleanup (below) may have
    # emptied since the linux part: the image back from the file that part saved, first
    image_tar="${RELEASE_ARTIFACTS_DIR:-$LOG_DIR/release-artifacts}/$v-${c:0:8}/.incoming-datapallas-server-image.tar"
    if [ "$dry" != 1 ] && ! docker image inspect "$RELEASE_IMAGE_REPO:$v-$(git rev-parse --short HEAD)" >/dev/null 2>&1 && [ -s "$image_tar" ]; then
      echo "$RELEASE_IMAGE_REPO:$v-$(git rev-parse --short HEAD) is not in this host's Docker daemon any more: loading it from $image_tar"; docker load -q -i "$image_tar"
    fi
    DRY_RUN=1 bash asbl/ci/dp-ci.sh build-if-needed 2>&1 | tee "$out"; rc=${PIPESTATUS[0]}
    [ "$dry" = 1 ] || grep -q '^BUILD_TAG=' "$out" || { echo "FAILED: no build of ${c:0:8} on this host: the linux or build part builds it (DOCKER_RELEASE_PART=linux or build)"; rc=1; }
  fi
  tag=$(sed -n 's/^BUILD_TAG=//p' "$out" | tail -1); rm -f "$out"
  [ "$rc" = 0 ] || { echo "FAILED: no build of ${c:0:8} (above)"; [ "$dry" = 1 ] || finish_red "$v" "$c" "the build failed: nothing to prove or keep"; return 1; }
  [ "$(git rev-parse HEAD)" = "$c" ] || { echo "FAILED: origin/main moved during the run (${c:0:8} -> $(git rev-parse --short HEAD)): run it again"; return 1; }
  # the light set: asbl/ci/light-set.txt, the one list every lane reads; each proof asks its lane for it by the word
  # (E2E_SPEC=light on docker-server, no filter on windows-vm-docker). Read here first, so a bad list stops the run before
  # its proofs start.
  light=asbl/ci/light-set.txt
  bash asbl/ci/dp-ci.sh light-set docker-server windows-vm-docker >/dev/null || { echo "FAILED: the light set, $light (above)"; return 1; }
  if [ "$dry" = 1 ]; then
    if [ -z "$PART" ] || [ "$PART" = linux ] || [ "$PART" = linux-proof ]; then
      mark_next "DOCKER RELEASE STEP 3/6" "Linux proof (dry run)"
      echo "dry run: would install asbl/dist/datapallas-server-docker.zip of the build on this host against the build's image (no registry), the light set ($light) in E2E_MODE=production-packaged, the one-command run"
    fi
    if [ -z "$PART" ] || [ "$PART" = windows ]; then
      mark_next "DOCKER RELEASE STEP 4/6" "Windows proof (dry run)"
      echo "dry run: would load the build's image on the VM (docker save, copy, docker load) and install the same zip in its Docker Desktop, the light set in E2E_MODE=production-packaged"
    fi
    if [ -n "$PART" ] && [ "$PART" != keep ]; then
      echo "dry run: DOCKER_RELEASE_PART=$PART ends here; the keeping, the guard and the upload are the keep part's"
      mark_end 0; return 0
    fi
    [ "$PART" != keep ] || echo "dry run: would take the two proofs' verdicts from the kept folder (release-keep.sh step-verdict)"
    mark_next "DOCKER RELEASE STEP 5/6" "keep (dry run)"
    echo "dry run: would keep the zip and the Agora's images ($(bash "$agora" list "$v" | tr '\n' ' ')as datapallas-agora-images.tar) in ${RELEASE_ARTIFACTS_DIR:-$LOG_DIR/release-artifacts}/$v-${c:0:8}/ and tag the image $RELEASE_IMAGE_REPO:$v, with the manifest lines, red or green"
    mark_next "DOCKER RELEASE STEP 6/6" "the guard and the upload (dry run, UPLOAD=$UPLOAD)"
    echo "dry run: would check that origin/main is still ${c:0:8} (or moved by never-shipped files only; under RELEASE_PIN: that this run tested the pinned commit), step 1 still green, the image and the zip still the proven ones"
    if [ "$UPLOAD" = yes ]; then echo "dry run: would push the build's image as :$v (never :latest) and the Agora's images (each <version>-<short> of flowkraft/datapallas-agora, created public through Docker Hub's API when it is not there), stage datapallas-server-docker.zip in rehearsal/$v-${c:0:8}/ and record rehearsal.docker"
    else echo "dry run: UPLOAD=no: would print the push and the upload it skips, write nothing, and record rehearsal.docker upload=no"; fi
    echo "dry run: then would write the failure report and the summary beside the manifest"
    mark_end 0; return 0
  fi
  if [ -z "$PART" ] || [ "$PART" = linux ] || [ "$PART" = build ]; then
    folder=$($KEEP begin docker "$v" "$c") || { echo "FAILED: the artifacts folder of $v on ${c:0:8} (above)"; return 1; }
    $KEEP step docker "$v" "$c" "DOCKER RELEASE STEP 2/6" PASS "the build: $RELEASE_IMAGE_REPO:$tag and $zip" >/dev/null
  else
    # a later part: the folder the linux part began (beginning again would empty its step list)
    folder="${RELEASE_ARTIFACTS_DIR:-$LOG_DIR/release-artifacts}/$v-${c:0:8}"
    [ -f "$folder/MANIFEST.txt" ] || { echo "FAILED: no kept folder of $v on ${c:0:8} ($folder): run DOCKER_RELEASE_PART=linux (or build) first"; return 1; }
  fi
  [ -n "$tag" ] || { echo "FAILED: dp-ci.sh build-if-needed printed no BUILD_TAG (above)"; finish_red "$v" "$c" "no BUILD_TAG"; return 1; }
  image_tar="$folder/.incoming-datapallas-server-image.tar"
  image_id=$(docker image inspect "$RELEASE_IMAGE_REPO:$tag" --format '{{.Id}}' 2>/dev/null) ||
    { echo "FAILED: the build's image $RELEASE_IMAGE_REPO:$tag is not on this host"; finish_red "$v" "$c" "the build's image is missing"; return 1; }
  [ -s "$zip" ] || { echo "FAILED: $zip is missing (the build's)"; finish_red "$v" "$c" "the build's zip is missing"; return 1; }
  zip_sha=$(sha256sum "$zip" | cut -d' ' -f1)
  # the Agora's prebuilt images the build made beside it (dp-ci.sh agora_images): proven with it, kept and pushed as they are
  agora_tar="$folder/.incoming-datapallas-agora-images.tar"
  if [ -z "$PART" ] || [ "$PART" = linux ] || [ "$PART" = build ]; then
    agora_ids=$(bash "$agora" ids "$v") ||
      { echo "FAILED: the build's Agora images: $agora_ids"; finish_red "$v" "$c" "the build's Agora images are missing"; return 1; }
  fi
  # In parts, the artifact under proof is the one the linux part built and proved: it writes its image id and zip sha256
  # into the folder, the later parts prove and keep exactly that (another one = a build ran meanwhile: refused, as below)
  if [ "$PART" = linux ] || [ "$PART" = build ]; then
    printf 'image_id=%s\nzip_sha256=%s\nagora_ids=%s\n' "$image_id" "$zip_sha" "$agora_ids" > "$folder/.docker-proven"
  elif [ -n "$PART" ]; then
    [ -s "$folder/.docker-proven" ] || { echo "FAILED: no build recorded by the linux or build part in $folder/.docker-proven"; finish_red "$v" "$c" "no proven build"; return 1; }
    image_id=$(sed -n 's/^image_id=//p' "$folder/.docker-proven"); zip_sha=$(sed -n 's/^zip_sha256=//p' "$folder/.docker-proven")
    agora_ids=$(sed -n 's/^agora_ids=//p' "$folder/.docker-proven")
    if { [ "$PART" = windows ] || [ "$PART" = linux-proof ]; } && { [ "$(docker image inspect "$RELEASE_IMAGE_REPO:$tag" --format '{{.Id}}' 2>/dev/null)" != "$image_id" ] || [ "$(sha256sum "$zip" | cut -d' ' -f1)" != "$zip_sha" ]; }; then
      echo "FAILED: the image or the zip is not the one recorded in $folder/.docker-proven (a build ran meanwhile?): no $([ "$PART" = windows ] && echo Windows || echo Linux) proof"; finish_red "$v" "$c" "the image or the zip changed"; return 1
    fi
  fi
  echo "the artifact under proof: $RELEASE_IMAGE_REPO:$tag ($image_id) and $zip (sha256 $zip_sha)"
  # The image as a file as well, saved before the proofs: this host's nightly cleanup (twice a night, about 04:01Z and 04:27Z
  # in winter, an hour earlier in summer) deletes every image no container uses and strips one a container uses down to one
  # tag; it took this one during the Windows proof of 889001e6 (keep FAIL). Both proofs take the image from this file when
  # the daemon lost it (E2E_BUILD_IMAGE_FILE), step 5 loads it back from here, and keeps the file beside the zip.
  # (the linux-proof, windows and keep parts keep the file the linux or build part saved, when there is one)
  { [ "$PART" = linux-proof ] || [ "$PART" = windows ] || [ "$PART" = keep ]; } && [ -s "$image_tar" ] || docker save -o "$image_tar" "$RELEASE_IMAGE_REPO:$tag" ||
    { echo "FAILED: docker save $RELEASE_IMAGE_REPO:$tag"; rm -f "$image_tar"; finish_red "$v" "$c" "the image could not be saved as a file"; return 1; }
  { [ "$PART" = linux-proof ] || [ "$PART" = windows ] || [ "$PART" = keep ]; } && [ -s "$agora_tar" ] || bash "$agora" save "$v" "$agora_tar" ||
    { echo "FAILED: the Agora's images were not saved as a file (above)"; rm -f "$agora_tar"; finish_red "$v" "$c" "the Agora's images could not be saved as a file"; return 1; }
  if [ "$PART" = build ]; then
    mark_end 0   # 2/6: the build there, the folder begun, the image saved as a file
    echo "DOCKER_RELEASE_RESULT commit=${c:0:8} version=$v part=build build=PASS (then DOCKER_RELEASE_PART=linux-proof on this host, windows on the VM, and keep)"
    return 0
  fi

  if [ -z "$PART" ] || [ "$PART" = linux ] || [ "$PART" = linux-proof ]; then
  mark_next "DOCKER RELEASE STEP 3/6" "Linux proof, no registry: $zip installed as the self-host page says against $RELEASE_IMAGE_REPO:$tag, the light set ($light), the one-command run"
  # E2E_DOCKER_FROM_URL empty = the build's own zip and image (docker-server never pulls them); retries 1, as the Windows light set has
  # E2E_IN_HOST_LANES_RUNNER=yes (the orchestrator, with the runners): in the host lanes' runner, whose start copied the image in
  # and where no nightly cleanup takes it: the image file is this host's fallback, and is not mounted there
  local proof=(bash asbl/ci/jenkins/follow-ci.sh run bash asbl/ci/dp-ci.sh e2e) proof_logs="$LOG_DIR" proof_image="$image_tar"
  if [ "${E2E_IN_HOST_LANES_RUNNER:-no}" = yes ]; then
    proof=(bash asbl/ci/e2e-runners.sh host-lane); proof_logs=$(bash asbl/ci/e2e-runners.sh host-lane-log-dir); proof_image=""
  fi
  t0=$(date +%s)
  if E2E_TARGET=docker-server E2E_MODE=production-packaged E2E_SPEC=light E2E_GREP="" E2E_RETRIES=1 E2E_DOCKER_FROM_URL="" E2E_DOCKER_ONE_COMMAND=yes \
     E2E_BUILD_IMAGE_FILE="$proof_image" FOLLOW_PIDFILE="" "${proof[@]}"; then res_linux=PASS; else res_linux=FAIL; fi
  log=$(newest_log "$proof_logs/latest.log" "$t0"); json="${log:+${log%.log}-playwright.json}"
  echo "DOCKER_RELEASE_LINUX_PROOF=$res_linux log=${log:-none} report=${json:-none}"
  $KEEP step docker "$v" "$c" "DOCKER RELEASE STEP 3/6" "$res_linux" "Linux proof: the docker zip installed as the self-host page says, the light set ($light), the one-command run" "$log" "$json"
  mark_end "$([ "$res_linux" = PASS ] && echo 0 || echo 1)"
  fi
  if [ "$PART" = linux ]; then
    echo "DOCKER_RELEASE_RESULT commit=${c:0:8} version=$v part=linux build=PASS linux=$res_linux (then DOCKER_RELEASE_PART=windows on the VM, and keep)"
    [ "$res_linux" = PASS ]; return
  fi
  if [ "$PART" = linux-proof ]; then
    echo "DOCKER_RELEASE_RESULT commit=${c:0:8} version=$v part=linux-proof linux=$res_linux (then DOCKER_RELEASE_PART=keep)"
    [ "$res_linux" = PASS ]; return
  fi
  if [ -z "$PART" ] || [ "$PART" = windows ]; then
  [ -z "$PART" ] || mark_end 0   # a later part: 2/6, the build found, closes here
  mark_start "DOCKER RELEASE STEP 4/6" "Windows proof, no registry: the same image loaded on the VM, the same zip installed in its Docker Desktop, the light set"
  # empty filters = the lane's light set ($light, retries 1); E2E_DOCKER_FROM_URL empty = the build's image copied over, the build's zip
  t0=$(date +%s)
  if E2E_MODE=production-packaged E2E_SPEC="" E2E_GREP="" E2E_RETRIES="" E2E_DOCKER_FROM_URL="" E2E_BUILD_IMAGE_FILE="$image_tar" FOLLOW_PIDFILE="$(win_vm_pidfile)" \
     E2E_AGORA_IDS="$agora_ids" E2E_AGORA_IMAGES_FILE="$agora_tar" \
     bash asbl/ci/jenkins/follow-ci.sh run bash asbl/ci/jenkins/win-e2e.sh docker-e2e; then res_windows=PASS; else res_windows=FAIL; fi
  log=$(newest_log "$(win_vm_latest_log)" "$t0")
  json=$([ -n "$log" ] && grep -aoP '^WIN_E2E_REPORT=\K\S+' "$log" | tail -1)
  [ -n "$json" ] || json="${log:+${log%.log}-step-playwright.json}"
  echo "DOCKER_RELEASE_WINDOWS_PROOF=$res_windows log=${log:-none} report=${json:-none}"
  $KEEP step docker "$v" "$c" "DOCKER RELEASE STEP 4/6" "$res_windows" "Windows proof: the same image and zip in the VM's Docker Desktop, the light set ($light)" "$log" "$json"
  mark_end "$([ "$res_windows" = PASS ] && echo 0 || echo 1)"
  fi
  if [ "$PART" = windows ]; then
    echo "DOCKER_RELEASE_RESULT commit=${c:0:8} version=$v part=windows windows=$res_windows (then DOCKER_RELEASE_PART=keep)"
    [ "$res_windows" = PASS ]; return
  fi
  if [ "$PART" = keep ]; then
    # the two proofs ran in their own parts: their verdicts as they recorded them in the kept folder (none = NOT_RUN)
    res_linux=$($KEEP step-verdict docker "$v" "$c" "DOCKER RELEASE STEP 3/6"); res_linux="${res_linux:-NOT_RUN}"
    res_windows=$($KEEP step-verdict docker "$v" "$c" "DOCKER RELEASE STEP 4/6"); res_windows="${res_windows:-NOT_RUN}"
    echo "the proofs, as their parts recorded them in $folder: linux=$res_linux windows=$res_windows"
    mark_end 0
  fi

  mark_start "DOCKER RELEASE STEP 5/6" "keep, red or green: $zip, $RELEASE_IMAGE_REPO:$tag and the Agora's images into $folder (asbl/ci/release-keep.sh)"
  # the step's own log, so the failure report quotes why a keep failed (it said "(no log)" for chain b's)
  {
    if ! docker image inspect "$RELEASE_IMAGE_REPO:$tag" >/dev/null 2>&1; then
      echo "$RELEASE_IMAGE_REPO:$tag is not in this host's Docker daemon any more (its nightly image cleanup?): loading it from $image_tar"
      docker load -q -i "$image_tar" || echo "FAILED: docker load -i $image_tar"
    fi
    if [ "$(docker image inspect "$RELEASE_IMAGE_REPO:$tag" --format '{{.Id}}' 2>/dev/null)" = "$image_id" ] && [ "$(sha256sum "$zip" | cut -d' ' -f1)" = "$zip_sha" ] &&
       bash "$agora" check "$v" "$agora_ids" "$agora_tar" &&
       $KEEP keep docker "$v" "$c" "datapallas-server-docker.zip=$zip" "datapallas-agora-images.tar=$agora_tar" "image=$RELEASE_IMAGE_REPO:$tag" "image-file=$image_tar"; then res_keep=PASS
    else
      echo "FAILED: not kept: the image, the Agora's images or the zip changed since the proofs (a build ran meanwhile?), or the copy failed (above)"; res_keep=FAIL
      echo "  the image $RELEASE_IMAGE_REPO:$tag is $(docker image inspect "$RELEASE_IMAGE_REPO:$tag" --format '{{.Id}}' 2>/dev/null | grep . || echo 'not on this host'), the proofs ran $image_id"
      echo "  the zip $zip has sha256 $(sha256sum "$zip" 2>/dev/null | cut -d' ' -f1), the proofs installed $zip_sha"
    fi
  } > "$folder/keep-docker.log" 2>&1
  cat "$folder/keep-docker.log"
  rm -f "$image_tar" "$agora_tar"   # kept (moved into the folder) or not: no stray copy of the images
  $KEEP step docker "$v" "$c" "DOCKER RELEASE STEP 5/6" "$res_keep" "keep: the zip and the image in $folder" "$folder/keep-docker.log" >/dev/null
  mark_end "$([ "$res_keep" = PASS ] && echo 0 || echo 1)"

  if [ "$res_linux" != PASS ] || [ "$res_windows" != PASS ] || [ "$res_keep" != PASS ]; then
    mark_start "DOCKER RELEASE STEP 6/6" "no upload: the run is red"
    RELEASE_COMMIT="$c" $STATE record rehearsal.docker FAIL "version=$v" "linux=$res_linux" "windows=$res_windows" "keep=$res_keep" "upload=NOT_RUN" "image=$RELEASE_IMAGE_REPO:$tag"
    echo "DOCKER_RELEASE_RESULT commit=${c:0:8} version=$v rehearsal=FAIL linux=$res_linux windows=$res_windows keep=$res_keep upload=NOT_RUN (nothing pushed or staged: Docker Hub and the bucket are as they were)"
    [ "$MODE" = public ] && echo "MODE=public: the rehearsal is red, nothing copied: the public files are as they were"
    mark_end 1
    $KEEP finish docker "$v" "$c" FAIL "${RELEASE_LOG:-}"
    return 1
  fi

  mark_start "DOCKER RELEASE STEP 6/6" "guard: origin/main still ${c:0:8}, step 1 still green on it, the image and the zip still the ones proven; then the upload, UPLOAD=$UPLOAD"
  # origin/main may have moved since the start by never-shipped files only (a test or CI fix): what ${c:0:8} built and
  # proved still stands (release-state.sh moved-main prints which); a move by what ships refuses, as before
  if ! { git fetch -q origin && $STATE moved-main "$c" "$(git rev-parse origin/main)"; }; then
    echo "FAILED: origin/main moved since the start by what ships (or could not be read): nothing pushed or staged; run it again"; finish_red "$v" "$c" "origin/main moved"; return 1
  fi
  RELEASE_COMMIT="$c" $STATE step1-guard || { finish_red "$v" "$c" "the step 1 guard refused"; return 1; }
  [ "$(docker image inspect "$RELEASE_IMAGE_REPO:$tag" --format '{{.Id}}' 2>/dev/null)" = "$image_id" ] && [ "$(sha256sum "$zip" | cut -d' ' -f1)" = "$zip_sha" ] &&
    bash "$agora" check "$v" "$agora_ids" "$folder/datapallas-agora-images.tar" ||
    { echo "FAILED: the image, the Agora's images or the zip changed since the proofs (a build ran meanwhile?): nothing pushed or staged; run it again"; finish_red "$v" "$c" "the image or the zip changed"; return 1; }
  echo "ok: the image, the Agora's images and the zip are the ones proven"

  if [ "$UPLOAD" = yes ]; then echo "the upload, UPLOAD=yes: :$v pushed, the docker zip in rehearsal/$v-${c:0:8}/ (release-publish.sh stage-docker)"
  else echo "the upload, UPLOAD=no: nothing pushed or uploaded, the commands it would run printed (release-publish.sh stage-docker)"; fi
  RELEASE_COMMIT="$c" RELEASE_PROVEN_IMAGE_ID="$image_id" RELEASE_PROVEN_ZIP_SHA256="$zip_sha" bash asbl/ci/release-publish.sh stage-docker || {
    RELEASE_COMMIT="$c" $STATE record rehearsal.docker FAIL "version=$v" "linux=PASS" "windows=PASS" "upload=FAIL"; echo "FAILED: not uploaded (above)"
    echo "DOCKER_RELEASE_RESULT commit=${c:0:8} version=$v rehearsal=FAIL linux=PASS windows=PASS upload=FAIL"
    $KEEP step docker "$v" "$c" "DOCKER RELEASE STEP 6/6" FAIL "the upload (release-publish.sh stage-docker, UPLOAD=$UPLOAD)" >/dev/null
    mark_end 1; $KEEP finish docker "$v" "$c" FAIL "${RELEASE_LOG:-}"; return 1; }
  if [ "$UPLOAD" != yes ]; then
    RELEASE_COMMIT="$c" $STATE record rehearsal.docker PASS "version=$v" "linux=PASS" "windows=PASS" "upload=no" "image=$RELEASE_IMAGE_REPO:$tag" "zip_sha256=$zip_sha"
    echo "DOCKER_RELEASE_RESULT commit=${c:0:8} version=$v rehearsal=PASS linux=PASS windows=PASS upload=no (proven and kept; nothing pushed or staged, nothing for MODE=public to copy: release day uploads the kept files, MODE=upload UPLOAD=yes)"
    $KEEP step docker "$v" "$c" "DOCKER RELEASE STEP 6/6" PASS "UPLOAD=no: nothing pushed or uploaded, the commands printed" >/dev/null
    mark_end 0; $KEEP finish docker "$v" "$c" PASS "${RELEASE_LOG:-}"
    return 0
  fi
  rehearsal=$(RELEASE_COMMIT="$c" $STATE get rehearsal.docker-stage rehearsal)
  url="$RELEASE_DOWNLOAD_BASE/${rehearsal%/}/datapallas-server-docker.zip"
  RELEASE_COMMIT="$c" $STATE record rehearsal.docker PASS "version=$v" "linux=PASS" "windows=PASS" "upload=yes" "zip=$url"
  echo "DOCKER_RELEASE_RESULT commit=${c:0:8} version=$v rehearsal=PASS linux=PASS windows=PASS upload=yes"
  $KEEP step docker "$v" "$c" "DOCKER RELEASE STEP 6/6" PASS "UPLOAD=yes: :$v pushed, the zip staged in ${rehearsal:-rehearsal/}" >/dev/null
  mark_end 0; $KEEP finish docker "$v" "$c" PASS "${RELEASE_LOG:-}"
}

# finish_red <version> <commit> <why>: a run that stopped short still writes its verdict, its failure report and its summary
finish_red() {
  $KEEP step docker "$1" "$2" "DOCKER RELEASE" FAIL "the run stopped: $3" >/dev/null
  $KEEP finish docker "$1" "$2" FAIL "${RELEASE_LOG:-}"
}

# copy <version> <commit>: MODE=public's copy of the rehearsal that passed on <commit>, then the public demo (demo) and the
# website's dashboard tours (tours)
copy() {
  local rc
  mark_start "DOCKER PUBLIC" "the rehearsal of $1 on ${2:0:8} copied to the public places (release-publish.sh publish docker)"
  DRY_RUN=$DRY bash asbl/ci/release-publish.sh publish docker "$1" "$2"; rc=$?
  mark_end "$rc"
  if [ "$rc" != 0 ]; then echo "DOCKER_RELEASE_RESULT commit=${2:0:8} version=$1 public=FAIL"; return "$rc"
  elif [ "$DRY" = yes ]; then echo "DOCKER_RELEASE_RESULT commit=${2:0:8} version=$1 public=DRY_RUN (nothing copied)"
  else echo "DOCKER_RELEASE_RESULT commit=${2:0:8} version=$1 public=PASS"; fi
  demo "$1"; rc=$?
  tours "$1" "$2" && return "$rc"
}

# demo <version>: DOCKER PUBLIC DEMO (the header): demo.datapallas.com installs the release the copy just made public
demo() {
  local rc
  mark_start "DOCKER PUBLIC DEMO" "demo.datapallas.com installs $1 (asbl/ci/jenkins/release-demos.sh, RESET_DEMO_DATA=yes)"
  if [ "$DRY" = yes ]; then
    echo "dry run: would install $1 on demo.datapallas.com once it is public (DEMO=demo.datapallas.com RESET_DEMO_DATA=yes bash asbl/ci/jenkins/release-demos.sh): nothing run"
    mark_end 0
    return 0
  fi
  WEBSITE_TOURS=no DEMO=demo.datapallas.com RESET_DEMO_DATA=yes DRY_RUN=no bash asbl/ci/jenkins/release-demos.sh; rc=$?
  mark_end "$rc"
  if [ "$rc" = 0 ]; then echo "DOCKER_RELEASE_DEMO PASS version=$1: demo.datapallas.com runs it"
  else echo "DOCKER_RELEASE_DEMO FAIL version=$1: the release IS public; only demo.datapallas.com did not take it (above). Run it again: Jenkins job dp-ci-release-step4-demo-public, RESET_DEMO_DATA=yes"; fi
  return "$rc"
}

# tours <version> <commit>: DOCKER PUBLIC TOURS (the header): the website's dashboard tours become this release's
tours() {
  local rc=0
  mark_start "DOCKER PUBLIC TOURS" "the website gets the dashboard tours of $1 (asbl/ci/website-tours.sh)"
  if [ "$DRY" = yes ]; then echo "dry run: would bring the dashboard tours of $1 to the website once it is public (bash asbl/ci/website-tours.sh $1 ${2:0:8}): nothing run"
  else DRY_RUN=no bash asbl/ci/website-tours.sh "$1" "$2"; rc=$?; fi
  mark_end "$rc"
  return "$rc"
}

mark_run main
rc=$?
if [ "$rc" -eq 0 ]; then echo "DOCKER_RELEASE=SUCCESS mode=$MODE upload=$UPLOAD dry_run=$DRY"; else echo "DOCKER_RELEASE=FAILED mode=$MODE upload=$UPLOAD dry_run=$DRY"; fi
exit "$rc"
