#!/bin/bash
# dp-ci.sh win_agora_images_load: a release's Windows Docker proof runs the Agora images step 2 built on Linux, the ones that
# ship, and never builds them on the VM (owner, 2026-12-10: "windows will never have, during releases, to built itself
# datapallas-agora but only to start it run the pre built version like a normal user"). The cases:
#   1. image_save_digest on made-up `docker save` files: the manifest's digest when the file holds the tag and its config is
#      the recorded id; nothing (exit 1) for another config, another tag, a manifest whose bytes do not hash to its name;
#      agora_ids_in_file reads the tags and ids of a file;
#   2. the copy: the host's images checked against the record first; then one image at a time (save, copy, load, delete
#      the VM's file, check), the host's file deleted before the next save; an image already on the VM not copied again;
#   3. refusals: the record not matching (nothing saved), a saved image not the recorded one (nothing copied), the VM
#      holding another image after the load;
#   4. win_app_images_drop <images>: the PowerShell skips the build of exactly those images (the Agora's), says so, and
#      builds every other image a service names as before, with the CI's Docker config; a failed build ends it with exit 1
#      before the record of the sources is written, and every lane stops on it;
#   5. the callers: win_docker_e2e loads them only when given ids (a release; E2E_AGORA_IDS, or the kept file), after the
#      server image, and asks win_app_images_drop not to build; release-docker.sh's Windows proof passes the record;
#   6. E2E_AGORA_FROM_DOCKER_HUB=yes (the first-time Windows user check after an upload): win_app_images_drop's PowerShell
#      builds none of the Agora's images and says so, the app's first start pulls them; win_docker_e2e with
#      E2E_DOCKER_FROM_URL reads the digest of the rehearsal that staged the download (its folder names the commit; for
#      a published release in newest/, its docker-version.txt does).
# The functions are read from dp-ci.sh and run with stubs: no VM, no ssh, no docker. Takes a second.
# Callers: a person or an agent, from the shell, after changing how the Windows Docker proof gets the Agora's images.
#   bash asbl/ci/tests/test-win-agora-images.sh
# Prints PASS or FAIL per case; exit 0 when every case passes, 1 otherwise.
set -uo pipefail
cd "$(dirname "$0")/../../.." || exit 2
DP_CI="${DP_CI:-asbl/ci/dp-ci.sh}"
SCRATCH=$(mktemp -d "${TMPDIR:-/tmp}/test-win-agora-images.XXXXXX") || exit 2
trap 'rm -rf "${SCRATCH:?}"' EXIT
FAILED_CASES=0
check() {  # check <what> <command...>: PASS when the command succeeds
  local what="$1"; shift
  if "$@"; then echo "PASS  $what"; else echo "FAIL  $what"; FAILED_CASES=$((FAILED_CASES + 1)); fi
}
function_from_dp_ci() {  # a top-level function of dp-ci.sh, as text (as test-win-run-watch.sh reads them)
  local start end
  start=$(grep -n -m1 "^$1() {" "$DP_CI" | cut -d: -f1)
  [ -n "$start" ] || { echo "echo 'no function $1 in $DP_CI'; false"; return 1; }
  for end in $(awk -v s="$start" 'NR > s && $0 == "}" {print NR}' "$DP_CI"); do
    sed -n "${start},${end}p" "$DP_CI" | bash -n 2>/dev/null && { sed -n "${start},${end}p" "$DP_CI"; return 0; }
  done
  return 1
}
for f in image_save_digest agora_ids_in_file win_agora_images_load win_app_images_drop; do eval "$(function_from_dp_ci "$f")"; done
real_image_save_digest=$(declare -f image_save_digest)

# fake_save <out.tar.gz> <ref> <config hex> [bad]: a one-image file as `docker save` writes it (OCI index.json + manifest
# blob + manifest.json); bad = the manifest blob's bytes do not hash to its name. Prints the manifest's digest.
fake_save() {
  python3 - "$@" <<'PY'
import hashlib, io, json, sys, tarfile
out, ref, cfg = sys.argv[1], sys.argv[2], sys.argv[3]
bad = len(sys.argv) > 4
man = json.dumps({"schemaVersion": 2, "config": {"digest": "sha256:" + cfg, "size": 2}, "layers": []}).encode()
md = hashlib.sha256(man).hexdigest()
if bad: man = man + b" "
files = {"blobs/sha256/" + cfg: b"{}", "blobs/sha256/" + md: man,
         "index.json": json.dumps({"manifests": [{"digest": "sha256:" + md}]}).encode(),
         "manifest.json": json.dumps([{"Config": "blobs/sha256/" + cfg, "RepoTags": [ref], "Layers": []}]).encode()}
with tarfile.open(out, "w:gz") as t:
    for n, b in files.items():
        i = tarfile.TarInfo(n); i.size = len(b); t.addfile(i, io.BytesIO(b))
print("sha256:" + md)
PY
}
A=$(printf 'a%.0s' {1..64}); B=$(printf 'b%.0s' {1..64})

echo "---- 1. the ids in a file ----"
md=$(fake_save "$SCRATCH/one.tar.gz" "flowkraft/datapallas-agora:16.7.3-fe" "$A")
got=$(image_save_digest "$SCRATCH/one.tar.gz" "flowkraft/datapallas-agora:16.7.3-fe" "sha256:$A"); rc=$?
check "the manifest's digest when tag and config match (got: rc $rc ${got:0:20})" [ "$rc:$got" = "0:$md" ]
got=$(image_save_digest "$SCRATCH/one.tar.gz" "flowkraft/datapallas-agora:16.7.3-fe" "sha256:$B"); rc=$?
check "another config: exit 1, nothing" [ "$rc:$got" = "1:" ]
got=$(image_save_digest "$SCRATCH/one.tar.gz" "flowkraft/datapallas-agora:16.7.3-ch2db" "sha256:$A"); rc=$?
check "another tag: exit 1, nothing" [ "$rc:$got" = "1:" ]
fake_save "$SCRATCH/bad.tar.gz" "flowkraft/datapallas-agora:16.7.3-fe" "$A" bad >/dev/null
got=$(image_save_digest "$SCRATCH/bad.tar.gz" "flowkraft/datapallas-agora:16.7.3-fe" "sha256:$A"); rc=$?
check "a manifest whose bytes are not its name: exit 1" [ "$rc:$got" = "1:" ]
gunzip -c "$SCRATCH/one.tar.gz" > "$SCRATCH/one.tar"
check "agora_ids_in_file: <ref>@<id>" [ "$(agora_ids_in_file "$SCRATCH/one.tar")" = "flowkraft/datapallas-agora:16.7.3-fe@sha256:$A" ]

echo "---- 2. the copy ----"
# the stubs: the record check, docker save on this host, the VM's images (one file per ref holding its id), every call
CALLS="$SCRATCH/calls"; VMIMG="$SCRATCH/vm-images"; TMPS="$SCRATCH/tmps"
mkdir -p "$VMIMG" "$TMPS" "$SCRATCH/repo/asbl/ci"
REPO="$SCRATCH/repo"
cat > "$REPO/asbl/ci/release-agora-images.sh" <<'FAKE'
#!/bin/bash
echo "check $2 $3 $4" >> "$CALLS"; exit "${CHECK_RC:-0}"
FAKE
export CALLS CHECK_RC=0
mktemp() { command mktemp -p "$TMPS" "$@"; }
docker() { [ "$1" = save ] && { echo "save $2 (host files: $(ls "$TMPS" | wc -l))" >> "$CALLS"; printf 'image %s' "$2"; }; }
declare -A DIGEST=()   # ref -> the digest its saved file gives; empty = not the recorded image
image_save_digest() { [ -n "${DIGEST[$2]:-}" ] && echo "${DIGEST[$2]}"; }
LOADS_AS=""            # empty = a load gives the file's digest; else this id
LAST_SCP_REF=""
vm_file() { echo "$VMIMG/$(tr / + <<< "$1")"; }
win_scp() { LAST_SCP_REF=$(gzip -dc "$1" | sed 's/^image //'); echo "scp $LAST_SCP_REF" >> "$CALLS"; }
win_ssh() {
  local r
  case "$1" in
    "docker image inspect "*) r=${1#docker image inspect }; r=${r% --format*}; cat "$(vm_file "$r")" 2>/dev/null ;;
    "docker load "*) echo "load $LAST_SCP_REF" >> "$CALLS"
      # CUT_LOADS (a file: the load runs in a pipe's subshell): that many loads cut, as Docker Desktop's proxy cut one
      r=$(cat "$CUT_LOADS"); if [ "$r" -gt 0 ]; then echo $((r - 1)) > "$CUT_LOADS"; echo "request returned 502 Bad Gateway"; return; fi
      echo "${LOADS_AS:-${DIGEST[$LAST_SCP_REF]}}" > "$(vm_file "$LAST_SCP_REF")" ;;
    "del "*) echo "del" >> "$CALLS" ;;
  esac
}
CUT_LOADS="$SCRATCH/cut-loads"
R1=flowkraft/datapallas-agora:16.7.3-fe R2=flowkraft/datapallas-agora:16.7.3-cs
IDS="$R1@sha256:$A $R2@sha256:$B"
reset() {
  : > "$CALLS"; find "${VMIMG:?}" "${TMPS:?}" -mindepth 1 -delete
  DIGEST=(["$R1"]=sha256:d1 ["$R2"]=sha256:d2); LOADS_AS=""; CHECK_RC=0; echo 0 > "$CUT_LOADS"
}
load() { win_agora_images_load 16.7.3 "$IDS" /kept/agora.tar > "$SCRATCH/out" 2>&1; echo $?; }
reset; rc=$(load)
check "exit 0 (got: $rc)" [ "$rc" = 0 ]
want="check 16.7.3 $IDS /kept/agora.tar|save $R1 (host files: 1)|scp $R1|load $R1|del|save $R2 (host files: 1)|scp $R2|load $R2|del"
check "  the record first, then one image at a time, only one host file at a time (got: $(paste -sd'|' "$CALLS"))" [ "$(paste -sd'|' "$CALLS")" = "$want" ]
check "  the VM's ids are the files' digests" [ "$(cat "$(vm_file "$R1")") $(cat "$(vm_file "$R2")")" = "sha256:d1 sha256:d2" ]
check "  says each copy, then the total" bash -c 'grep -q "^WIN_AGORA_IMAGE=$1 copying to the VM (1 of 2" "$0" && grep -q "^WIN_AGORA_IMAGES=2 on the VM, each the build.s record; none built there" "$0"' "$SCRATCH/out" "$R1"
check "  no file left on this host" [ -z "$(ls "$TMPS")" ]
: > "$CALLS"; rc=$(load)
check "again: both already on the VM, nothing copied (got: $(paste -sd'|' "$CALLS"))" [ "$rc:$(grep -c '^scp' "$CALLS")" = "0:0" ]
check "  says so" grep -q "^WIN_AGORA_IMAGE=$R1 already on the VM (1 of 2)" "$SCRATCH/out"

echo "---- 3. refusals ----"
reset; CHECK_RC=1; rc=$(load)
check "the record not matching: exit 1, nothing saved (got: $(paste -sd'|' "$CALLS"))" [ "$rc:$(grep -c '^save' "$CALLS")" = "1:0" ]
check "  FAIL said" grep -q "^FAIL  the Agora's images on this host are not the build's record" "$SCRATCH/out"
reset; DIGEST["$R1"]=""; rc=$(load)
check "a saved image not the recorded one: exit 1, nothing copied" [ "$rc:$(grep -c '^scp' "$CALLS")" = "1:0" ]
check "  FAIL said, no host file left" bash -c 'grep -q "^FAIL  the saved $1 is not the build.s sha256:" "$0" && [ -z "$(ls "$2")" ]' "$SCRATCH/out" "$R1" "$TMPS"
reset; LOADS_AS=sha256:other; rc=$(load)
check "the VM holding another image after the load: exit 1, at the first image" [ "$rc:$(grep -c '^scp' "$CALLS")" = "1:1" ]
check "  loaded once more from the same file, then the file deleted (got: $(paste -sd'|' "$CALLS"))" [ "$(grep -v '^check' "$CALLS" | paste -sd'|')" = "save $R1 (host files: 1)|scp $R1|load $R1|load $R1|del" ]
check "  FAIL with both ids" grep -qF "FAIL  $R1 on the VM is 'sha256:other', not the build's (sha256:d1, config sha256:$A)" "$SCRATCH/out"
reset; echo 1 > "$CUT_LOADS"; rc=$(load)
check "a load cut (502), the next one whole: exit 0, one copy, two loads of it (got: $(paste -sd'|' "$CALLS"))" [ "$rc:$(grep -v '^check' "$CALLS" | paste -sd'|')" = "0:save $R1 (host files: 1)|scp $R1|load $R1|load $R1|del|save $R2 (host files: 1)|scp $R2|load $R2|del" ]
check "  says so, with what the VM had" grep -qF "WIN_AGORA_IMAGE_LOAD_AGAIN=$R1: after the load the VM has 'not there', not the build's; once more from the same file" "$SCRATCH/out"
reset; echo 2 > "$CUT_LOADS"; rc=$(load)
check "two loads cut: exit 1, FAIL, the VM's file deleted (got: $(paste -sd'|' "$CALLS"))" [ "$rc:$(grep -v '^check' "$CALLS" | paste -sd'|')" = "1:save $R1 (host files: 1)|scp $R1|load $R1|load $R1|del" ]
check "  FAIL said" grep -qF "FAIL  $R1 on the VM is 'not there', not the build's (sha256:d1, config sha256:$A)" "$SCRATCH/out"

echo "---- 4. win_app_images_drop <images> ----"
app_images_plan() { echo "drop apps/flowkraft/agora - k1"; }
win_ps() { cat > "$SCRATCH/ps-$PS_NAME"; }
win_docker_config() { echo "docker config" >> "$CALLS"; }
: > "$CALLS"
WIN_REPO='C:\ci\repo' APPS_IN_REPO=asbl/src/main/external-resources/db-template/_apps
PS_NAME=build; win_app_images_drop
PS_NAME=nobuild; win_app_images_drop "$R1" "$R2"
line_of() { grep -nF -- "$2" "$1" | head -1 | cut -d: -f1; }   # line_of <file> <text>: its first line, nothing when it is not there
order() {  # order <file> <text...>: each text is in the file, one after the other
  local file=$1 last=0 at; shift
  for text in "$@"; do at=$(line_of "$file" "$text"); [ -n "$at" ] && [ "$at" -gt "$last" ] || return 1; last=$at; done
}
check "the CI's Docker config: written on the VM, and set before the first docker command" \
  bash -c "$(declare -f line_of order)"'; [ "$(sort -u "$1")" = "docker config" ] && order "$0" "DOCKER_CONFIG = '"'C:\\dp-ci\\docker-config'"'" "& docker image inspect"' "$SCRATCH/ps-build" "$CALLS"
check "a failed build: its last lines, FAIL, exit 1" \
  order "$SCRATCH/ps-build" '& docker compose build -q @services' 'if ($rc -ne 0) {' '$said | Select-Object -Last 15' '"FAIL  docker compose build' '    exit 1' 'WIN_APP_IMAGE_BUILT='
check "  the record of the sources is written after the build, never before" \
  order "$SCRATCH/ps-build" 'Build-Pinned $dir $folder $config $why $true' 'Set-Content -LiteralPath $record'
win_ps() { cat > /dev/null; echo "FAIL  docker compose build"; return 1; }
check "  and the function says no" bash -c "$(declare -f win_app_images_drop app_images_plan win_docker_config win_ps)"'; set -o pipefail; CALLS=/dev/null; win_app_images_drop >/dev/null; [ $? = 1 ]'
win_ps() { cat > "$SCRATCH/ps-$PS_NAME"; }
check "  and every lane stops on it (calls: $(grep -cE '^  win_app_images_drop( |$)' "$DP_CI"))" \
  bash -c '[ "$(grep -cE "^  win_app_images_drop( |$)" "$0")" = 4 ] && [ "$(grep -cE "^  win_app_images_drop.* \|\| return 1$" "$0")" = 4 ]' "$DP_CI"
check "the images named: \$noBuild = @('<ref>','<ref>'); none: @()" bash -c 'grep -qxF "\$noBuild = @('"'"'$2'"'"','"'"'$3'"'"')" "$0" && grep -qxF "\$noBuild = @()" "$1"' "$SCRATCH/ps-nobuild" "$SCRATCH/ps-build" "$R1" "$R2"
check "  Build-Pinned leaves out only the services whose image is named, says so, then builds the rest" \
  bash -c 'grep -qF "\$loaded = @(\$services | Where-Object { \$noBuild -contains \$config.services.\$_.image })" "$0" && grep -qF "\$services = @(\$services | Where-Object { \$loaded -notcontains \$_ })" "$0" && a=$(grep -n "\"WIN_APP_IMAGE_NOT_BUILT=.*a release runs the images" "$0" | cut -d: -f1); b=$(grep -n "docker compose build -q @services" "$0" | cut -d: -f1); [ -n "$a" ] && [ -n "$b" ] && [ "$a" -lt "$b" ] && ! sed -n "${a}p" "$0" | grep -q "return"' "$SCRATCH/ps-nobuild"
check "  only the Agora's images are built in place, the others left to compose at the app's start" \
  bash -c 'grep -qF "Where-Object { \$_.Value.build -and \$_.Value.image -like '"'"'flowkraft/datapallas-agora:*'"'"' }" "$0" && ! grep -q "seeded" "$0"' "$SCRATCH/ps-nobuild"

echo "---- 5. the callers ----"
e2e=$(function_from_dp_ci win_docker_e2e)
check "win_docker_e2e: the ids from release-docker.sh (E2E_AGORA_IDS, E2E_AGORA_IMAGES_FILE)" bash -c 'grep -qF "agora_ids=\"\${E2E_AGORA_IDS:-}\" agora_file=\"\${E2E_AGORA_IMAGES_FILE:-}\"" <<< "$0"' "$e2e"
check "  or from the kept file with E2E_KEPT_BUILD, loaded here first" bash -c 'grep -qF "agora_ids=\$(agora_ids_in_file \"\$agora_file\")" <<< "$0" && grep -qF "docker load -q -i \"\$agora_file\"" <<< "$0"' "$e2e"
check "  the Agora's refs (none in a test run) not built by win_app_images_drop" bash -c 'grep -qxF "  win_app_images_drop \$(for pair in \$agora_ids; do echo \"\${pair%@*}\"; done) || return 1" <<< "$0"' "$e2e"
check "  loaded after the server image is tagged, only with ids" \
  bash -c 'a=$(grep -nF "if (\\\$LASTEXITCODE -ne 0) { \"FAIL  docker tag failed\"; exit 1 }" <<< "$0" | cut -d: -f1); b=$(grep -nF "if [ -n \"\$agora_ids\" ]; then win_agora_images_load \"\$version\" \"\$agora_ids\" \"\$agora_file\" || return 1; fi" <<< "$0" | cut -d: -f1); [ -n "$a" ] && [ -n "$b" ] && [ "$a" -lt "$b" ]' "$e2e"
check "release-docker.sh's Windows proof passes the record and the file" \
  bash -c 'grep -B2 "bash asbl/ci/jenkins/win-e2e.sh docker-e2e" "$0" | grep -qF "E2E_AGORA_IDS=\"\$agora_ids\" E2E_AGORA_IMAGES_FILE=\"\$agora_tar\""' asbl/ci/jenkins/release-docker.sh

echo "---- 6. E2E_AGORA_FROM_DOCKER_HUB=yes ----"
PS_NAME=hub; E2E_AGORA_FROM_DOCKER_HUB=yes win_app_images_drop
check "the switch reaches the PowerShell: \$fromDockerHub = \$true; unset: \$false" \
  bash -c 'grep -qxF "\$fromDockerHub = \$true" "$0" && grep -qxF "\$fromDockerHub = \$false" "$1" && grep -qxF "\$fromDockerHub = \$false" "$2"' \
  "$SCRATCH/ps-hub" "$SCRATCH/ps-build" "$SCRATCH/ps-nobuild"
check "  Build-Pinned says WIN_APP_IMAGE_NOT_BUILT and returns before any docker compose build" \
  bash -c 'a=$(grep -nF "if (\$fromDockerHub) {" "$0" | cut -d: -f1); b=$(grep -nF "the app'"'"'s first start pulls them from Docker Hub" "$0" | cut -d: -f1); c=$(grep -nF "& docker compose build -q @services" "$0" | cut -d: -f1); r=$(awk -v a="$a" "NR > a && /^    return\$/ {print NR; exit}" "$0"); [ -n "$a" ] && [ -n "$b" ] && [ -n "$r" ] && [ -n "$c" ] && [ "$a" -lt "$b" ] && [ "$b" -lt "$r" ] && [ "$r" -lt "$c" ]' "$SCRATCH/ps-hub"
staged_of() {  # the sed of win_docker_e2e that reads the staged commit from E2E_DOCKER_FROM_URL, run on $1
  local line; line=$(grep -F "staged=\$(printf" <<< "$e2e" | head -1)
  [ -n "$line" ] || return 1
  E2E_DOCKER_FROM_URL="$1" bash -c "$line; printf '%s' \"\$staged\""
}
check "win_docker_e2e: a staged download's commit from its folder (rehearsal/16.7.3-e4945990/)" \
  [ "$(staged_of https://downloads.example.com/file/b/rehearsal/16.7.3-e4945990/datapallas-server-docker.zip)" = e4945990 ]
check "  newest/: no rehearsal folder in the URL" \
  [ -z "$(staged_of https://downloads.example.com/file/b/newest/datapallas-server-docker.zip)" ]
published_of() {  # both lines of win_docker_e2e that read the commit, run on $1, curl stood in for by $2 (a version file or fail)
  local lines; lines=$(grep -F -e "staged=\$(printf" -e 'docker-version.txt" 2>/dev/null' <<< "$e2e" | head -2)
  [ "$(wc -l <<< "$lines")" = 2 ] || return 1
  E2E_DOCKER_FROM_URL="$1" VERSION_FILE="$2" CURLS="$SCRATCH/curls" bash -c '
    curl() { echo "${@: -1}" >> "$CURLS"; [ "$VERSION_FILE" = fail ] && return 22; printf "%s\n" "$VERSION_FILE"; }
    '"$lines"'; printf "%s" "$staged"'
}
: > "$SCRATCH/curls"
check "  a published release (newest/): the commit its docker-version.txt names, read next to the zip" \
  [ "$(published_of https://downloads.example.com/file/b/newest/datapallas-server-docker.zip "$(printf 'version=16.7.5\ncommit=8580ae1a908a83261ddeeed9a880f9ae40edc410\nimage=x')")" = 8580ae1a908a83261ddeeed9a880f9ae40edc410 ] \
  && grep -qxF https://downloads.example.com/file/b/newest/docker-version.txt "$SCRATCH/curls"
check "  no version file there: none, the VM's commit as before" \
  [ -z "$(published_of https://downloads.example.com/file/b/16.7.5/datapallas-server-docker.zip fail)" ]
: > "$SCRATCH/curls"
check "  a staged download: its folder's commit, no version file asked for" \
  [ "$(published_of https://downloads.example.com/file/b/rehearsal/16.7.3-e4945990/datapallas-server-docker.zip fail)" = e4945990 ] \
  && [ ! -s "$SCRATCH/curls" ]
check "  the digest read for that commit, else the VM's" \
  bash -c 'grep -qF "want=\$(RELEASE_COMMIT=\"\${staged:-\$vmc}\" bash \"\$REPO/asbl/ci/release-state.sh\" get rehearsal.docker-stage digest" <<< "$0"' "$e2e"
eval "$real_image_save_digest"

echo
if [ "$FAILED_CASES" -eq 0 ]; then echo "ALL PASS"; exit 0; else echo "$FAILED_CASES FAILED"; exit 1; fi
