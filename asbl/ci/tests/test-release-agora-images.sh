#!/bin/bash
# asbl/ci/release-agora-images.sh with docker and curl replaced by stubs: nothing real is saved, loaded, created or pushed.
# The cases: list reads the compose file's refs and refuses one on another version; ids gives each ref's image id; check
# passes the recorded images, loads a missing one from the kept file, refuses one built again since; save keeps every
# ref in one file and refuses a missing image; push with UPLOAD=no only says what it would run; push with UPLOAD=yes loads the kept file
# first, then, the repository public: pushes each tag and reads each digest back; missing: creates it public through
# Docker Hub's API, the credentials never on a command line; private, a kept file of other refs, no kept file, or a
# digest read back different: refused, nothing pushed after it.
# Callers: a person or an agent, after changing the release's Agora images. Takes a few seconds.
#   bash asbl/ci/tests/test-release-agora-images.sh
# Prints PASS or FAIL per case; exit 0 when every case passes, 1 otherwise.
set -uo pipefail
cd "$(dirname "$0")/../../.." || exit 2
SCRIPT="$PWD/asbl/ci/release-agora-images.sh"
SCRATCH=$(mktemp -d "${TMPDIR:-/tmp}/test-release-agora-images.XXXXXX") || exit 2
trap 'rm -rf "$SCRATCH"' EXIT
FAILED_CASES=0
check() {  # check <what> <command...>: PASS when the command succeeds
  local what="$1"; shift
  if "$@"; then echo "PASS  $what"; else echo "FAIL  $what"; FAILED_CASES=$((FAILED_CASES + 1)); fi
}
has() {  # has <text> <file>: the text is in it, or what it holds is printed
  grep -qF -- "$1" "$2" && return 0
  printf '      no "%s" in %s:\n' "$1" "$2"; sed 's/^/        /' "$2" | tail -15; return 1
}
hasnt() {  # hasnt <text> <file>
  ! grep -qF -- "$1" "$2" 2>/dev/null && return 0
  printf '      "%s" in %s:\n' "$1" "$2"; grep -F -- "$1" "$2" | sed 's/^/        /' | head -5; return 1
}

STUB="$SCRATCH/stub"; mkdir -p "$STUB/bin"
export STUB
cat > "$STUB/bin/docker" <<'EOF'
#!/bin/bash
# docker stub: images in $STUB/images (one ref per line); every call in $STUB/docker.log
echo "docker $*" >> "$STUB/docker.log"
hexof() { printf '%s' "$1$([ -f "$STUB/readback-differs" ] && [ "${2:-}" = back ] && echo x)" | sha256sum | cut -c1-64; }
case "$1 ${2:-}" in
  "image inspect") grep -qx "$3" "$STUB/images" 2>/dev/null || exit 1
    # its id: the ref's own, another once it is listed in $STUB/rebuilt (built again from other sources)
    [ "${4:-}" != --format ] || echo "sha256:$(printf '%s%s' "$3" "$(grep -qx "$3" "$STUB/rebuilt" 2>/dev/null && echo again)" | sha256sum | cut -c1-64)" ;;
  "save -o") tar=$3; shift 3
    python3 - "$tar" "$@" <<'PY'
import io, json, sys, tarfile
with tarfile.open(sys.argv[1], "w") as t:
    data = json.dumps([{"Config": "blobs/sha256/x", "RepoTags": [r], "Layers": []} for r in sys.argv[2:]]).encode()
    info = tarfile.TarInfo("manifest.json"); info.size = len(data); t.addfile(info, io.BytesIO(data))
PY
    ;;
  "load -q") : > "$STUB/rebuilt"; python3 -c 'import json, sys, tarfile
t = tarfile.open(sys.argv[1]); print("\n".join(r for e in json.load(t.extractfile("manifest.json")) for r in e["RepoTags"]))' "$4" >> "$STUB/images" ;;
  "push "*) [ ! -f "$STUB/push-fails" ] || { echo "denied"; exit 1; }
    echo "${2##*:}: digest: sha256:$(hexof "$2") size: 1234" ;;
  "buildx imagetools") echo "Name: $4"; echo "Digest: sha256:$(hexof "$4" back)" ;;
  *) exit 0 ;;
esac
EOF
cat > "$STUB/bin/curl" <<'EOF'
#!/bin/bash
# curl stub for Docker Hub's API: the repository's state in $STUB/repo (missing, private or public); every command line
# in $STUB/curl.log, what came on stdin in $STUB/curl.stdin
echo "curl $*" >> "$STUB/curl.log"
out=""; fmt=""; url=""; stdin=no
while [ "$#" -gt 0 ]; do
  case "$1" in
    -o) out=$2; shift ;;
    -w) fmt=$2; shift ;;
    -K|--data-binary) [ "$2" = - ] || [ "$2" = @- ] && stdin=yes; shift ;;
    -H|--max-time) shift ;;
    http*) url=$1 ;;
  esac
  shift
done
[ "$stdin" = no ] || cat >> "$STUB/curl.stdin"
state=$(cat "$STUB/repo")
case "$url" in
  */v2/users/login/) echo '{"token": "jwt-of-the-test"}' ;;
  */v2/repositories/) [ -f "$STUB/create-fails" ] || echo public > "$STUB/repo"; printf '{}\n201' ;;
  */v2/repositories/*/)
    case "$state" in
      public)  body='{"is_private": false}'; code=200 ;;
      private) body='{"is_private": true}'; code=200 ;;
      *)       body='{"message": "object not found"}'; code=404 ;;
    esac
    if [ -n "$out" ]; then printf '%s' "$body" > "$out"; else printf '%s' "$body"; fi
    [ -z "$fmt" ] || printf '%s' "$code" ;;
esac
EOF
chmod +x "$STUB/bin/docker" "$STUB/bin/curl"
export PATH="$STUB/bin:$PATH"

COMPOSE="$SCRATCH/docker-compose.yml"
cat > "$COMPOSE" <<'EOF'
services:
  agora-frend:
    container_name: datapallas-agora-frend
    image: flowkraft/datapallas-agora:9.9.9-frend
    build:
      context: ./ui-startpage
  letta-code:
    image: flowkraft/datapallas-agora:9.9.9-letta-code
    build:
      context: .
  livekit:
    image: livekit/livekit-server:v1.13.7
  chat2db:
    image: flowkraft/datapallas-agora:9.9.9-chat2db
    build:
      context: ./helpers/chat2db
EOF
export AGORA_COMPOSE="$COMPOSE" RELEASE_DOCKERHUB_API="https://hub.example"
REFS="flowkraft/datapallas-agora:9.9.9-frend flowkraft/datapallas-agora:9.9.9-letta-code flowkraft/datapallas-agora:9.9.9-chat2db"
reset() { rm -f "$STUB"/*.log "$STUB/curl.stdin" "$STUB/push-fails" "$STUB/readback-differs" "$STUB/create-fails" "$STUB/rebuilt"; echo "${1:-public}" > "$STUB/repo"; : > "$STUB/images"; }
OUT="$SCRATCH/out"

# list
reset
bash "$SCRIPT" list 9.9.9 > "$OUT"; rc=$?
listed_the_three_refs() {
  [ "$rc" = 0 ] && [ "$(tr '\n' ' ' < "$OUT")" = "$REFS " ]
}
check "list: the compose file's three refs on the version, the pulled livekit left out" listed_the_three_refs
sed 's/9.9.9-letta-code/9.9.8-letta-code/' "$COMPOSE" > "$SCRATCH/other.yml"
AGORA_COMPOSE="$SCRATCH/other.yml" bash "$SCRIPT" list 9.9.9 > "$OUT"; rc=$?
refused_a_ref_on_another_version() {
  [ "$rc" = 1 ] && has "AGORA_FAIL" "$OUT" && has "9.9.8-letta-code" "$OUT"
}
check "list: a service on another version is refused, named" refused_a_ref_on_another_version

# save
reset; printf '%s\n' $REFS > "$STUB/images"
KEPT="$SCRATCH/kept"; mkdir -p "$KEPT"
bash "$SCRIPT" save 9.9.9 "$KEPT/datapallas-agora-images.tar" > "$OUT"; rc=$?
saved_every_ref_in_one_file() {
  [ "$rc" = 0 ] && has "AGORA_SAVED 3 images" "$OUT" && has "docker save -o $KEPT/datapallas-agora-images.tar $REFS" "$STUB/docker.log"
}
check "save: every ref in one docker save file" saved_every_ref_in_one_file
reset; printf '%s\n' flowkraft/datapallas-agora:9.9.9-frend flowkraft/datapallas-agora:9.9.9-chat2db > "$STUB/images"
bash "$SCRIPT" save 9.9.9 "$SCRATCH/none.tar" > "$OUT"; rc=$?
refused_a_missing_image() {
  [ "$rc" = 1 ] && has "AGORA_FAIL flowkraft/datapallas-agora:9.9.9-letta-code is not on this host" "$OUT" && [ ! -e "$SCRATCH/none.tar" ] &&
  hasnt "docker save" "$STUB/docker.log"
}
check "save: a missing image is refused, named, nothing saved" refused_a_missing_image

# ids, then check against them (the kept file saved above)
reset; printf '%s\n' $REFS > "$STUB/images"
IDS=$(bash "$SCRIPT" ids 9.9.9); rc=$?
ids_named_each_ref() {
  [ "$rc" = 0 ] && [ "$(wc -w <<< "$IDS")" = 3 ] && [[ "$IDS" =~ ^flowkraft/datapallas-agora:9.9.9-frend@sha256:[0-9a-f]{64}\ flowkraft/datapallas-agora:9.9.9-letta-code@sha256: ]]
}
check "ids: each ref with its image id" ids_named_each_ref
bash "$SCRIPT" check 9.9.9 "$IDS" "$KEPT/datapallas-agora-images.tar" > "$OUT"; rc=$?
passed_the_recorded_images() { [ "$rc" = 0 ] && has "AGORA_CHECKED 3 images" "$OUT" && hasnt "docker load" "$STUB/docker.log"; }
check "check: the recorded images, nothing loaded" passed_the_recorded_images
reset; printf '%s\n' flowkraft/datapallas-agora:9.9.9-frend flowkraft/datapallas-agora:9.9.9-chat2db > "$STUB/images"
bash "$SCRIPT" check 9.9.9 "$IDS" "$KEPT/datapallas-agora-images.tar" > "$OUT"; rc=$?
loaded_a_missing_image_from_the_kept_file() {
  [ "$rc" = 0 ] && has "AGORA_LOAD flowkraft/datapallas-agora:9.9.9-letta-code is not on this host" "$OUT" && has "AGORA_CHECKED 3 images" "$OUT"
}
check "check: a missing image loaded from the kept file, then checked" loaded_a_missing_image_from_the_kept_file
reset; printf '%s\n' $REFS > "$STUB/images"; echo flowkraft/datapallas-agora:9.9.9-chat2db > "$STUB/rebuilt"
bash "$SCRIPT" check 9.9.9 "$IDS" "$KEPT/datapallas-agora-images.tar" > "$OUT"; rc=$?
refused_an_image_built_again() {
  [ "$rc" = 1 ] && has "AGORA_FAIL flowkraft/datapallas-agora:9.9.9-chat2db is sha256:" "$OUT" && has "a build ran meanwhile" "$OUT"
}
check "check: an image built again since the proofs is refused, named" refused_an_image_built_again

# push, UPLOAD=no
reset
UPLOAD=no bash "$SCRIPT" push 9.9.9 "$KEPT" > "$OUT"; rc=$?
only_said_what_it_would_run() {
  [ "$rc" = 0 ] && has "AGORA_WOULD docker load -i $KEPT/datapallas-agora-images.tar" "$OUT" && has "$REFS" "$OUT" &&
  hasnt "docker load" "$STUB/docker.log" && hasnt "docker push" "$STUB/docker.log" && [ ! -e "$STUB/curl.log" ]
}
check "push UPLOAD=no: what it would run, nothing loaded, asked or pushed" only_said_what_it_would_run

# push, UPLOAD=yes, the repository public: no API write, the kept file loaded first, each tag pushed and read back
reset public
DOCKERHUB_USER=the-user DOCKERHUB_TOKEN=the-secret-token UPLOAD=yes bash "$SCRIPT" push 9.9.9 "$KEPT" > "$OUT"; rc=$?
first_load=$(grep -n "^docker load" "$STUB/docker.log" | head -1 | cut -d: -f1)
first_push=$(grep -n "^docker push" "$STUB/docker.log" | head -1 | cut -d: -f1)
loaded_the_kept_file_then_pushed_each_tag() {
  [ "$rc" = 0 ] && [ -n "$first_load" ] && [ -n "$first_push" ] && [ "$first_load" -lt "$first_push" ] &&
  [ "$(grep -c "^docker push" "$STUB/docker.log")" = 3 ] && [ "$(grep -c "^docker buildx imagetools inspect" "$STUB/docker.log")" = 3 ] &&
  has "AGORA_REPO flowkraft/datapallas-agora is on Docker Hub, public" "$OUT" &&
  grep -qE '^AGORA_DIGESTS=frend@sha256:[0-9a-f]{64},letta-code@sha256:[0-9a-f]{64},chat2db@sha256:[0-9a-f]{64}$' "$OUT" &&
  hasnt "/v2/users/login/" "$STUB/curl.log"
}
check "push, public repository: the kept file loaded before the first push, three tags pushed and read back, the digests said" loaded_the_kept_file_then_pushed_each_tag

# push, UPLOAD=yes, no repository yet: created public through the API, the credentials only ever on stdin
reset missing
DOCKERHUB_USER=the-user DOCKERHUB_TOKEN=the-secret-token UPLOAD=yes bash "$SCRIPT" push 9.9.9 "$KEPT" > "$OUT"; rc=$?
created_the_repository_public_then_pushed() {
  [ "$rc" = 0 ] && has "AGORA_REPO flowkraft/datapallas-agora created on Docker Hub, public" "$OUT" &&
  has "https://hub.example/v2/users/login/" "$STUB/curl.log" && has "https://hub.example/v2/repositories/" "$STUB/curl.log" &&
  has '"is_private": false' "$STUB/curl.log" && [ "$(grep -c "^docker push" "$STUB/docker.log")" = 3 ]
}
check "push, no repository: created public through Docker Hub's API, then the three tags pushed" created_the_repository_public_then_pushed
kept_the_credentials_off_command_lines() {
  hasnt "the-secret-token" "$STUB/curl.log" && hasnt "jwt-of-the-test" "$STUB/curl.log" && hasnt "the-secret-token" "$STUB/docker.log" &&
  has "the-secret-token" "$STUB/curl.stdin" && has "Authorization: Bearer jwt-of-the-test" "$STUB/curl.stdin"
}
check "push, no repository: the token and the API's token never on a command line, both on stdin" kept_the_credentials_off_command_lines
reset missing; touch "$STUB/create-fails"
UPLOAD=yes bash "$SCRIPT" push 9.9.9 "$KEPT" > "$OUT"; rc=$?
refused_when_the_api_did_not_create_it() {
  [ "$rc" = 1 ] && has "could not be created public" "$OUT" && hasnt "docker push" "$STUB/docker.log"
}
check "push, the API does not create it: refused, nothing pushed" refused_when_the_api_did_not_create_it

# refused before any push
reset private
UPLOAD=yes bash "$SCRIPT" push 9.9.9 "$KEPT" > "$OUT"; rc=$?
refused_a_private_repository() {
  [ "$rc" = 1 ] && has "private" "$OUT" && hasnt "docker push" "$STUB/docker.log"
}
check "push, a private repository: refused, nothing pushed" refused_a_private_repository
# a kept file of the frend only, saved from a compose file of that one service
reset; printf '%s\n' flowkraft/datapallas-agora:9.9.9-frend > "$STUB/images"
mkdir -p "$SCRATCH/kept-other"
sed '/letta-code/,/context: \.$/d; /chat2db/,/helpers\/chat2db/d' "$COMPOSE" > "$SCRATCH/one.yml"
AGORA_COMPOSE="$SCRATCH/one.yml" bash "$SCRIPT" save 9.9.9 "$SCRATCH/kept-other/datapallas-agora-images.tar" > /dev/null
reset public
UPLOAD=yes bash "$SCRIPT" push 9.9.9 "$SCRATCH/kept-other" > "$OUT"; rc=$?
refused_a_kept_file_of_other_refs() {
  [ "$rc" = 1 ] && has "holds flowkraft/datapallas-agora:9.9.9-frend, the compose file names" "$OUT" &&
  hasnt "docker load" "$STUB/docker.log" && hasnt "docker push" "$STUB/docker.log"
}
check "push, a kept file of other refs than the compose file's: refused, nothing loaded or pushed" refused_a_kept_file_of_other_refs
reset public
UPLOAD=yes bash "$SCRIPT" push 9.9.9 "$SCRATCH/no-such-folder" > "$OUT"; rc=$?
refused_without_a_kept_file() {
  [ "$rc" = 1 ] && has "no $SCRATCH/no-such-folder/datapallas-agora-images.tar" "$OUT" && hasnt "docker push" "$STUB/docker.log"
}
check "push, no kept file: refused, nothing pushed" refused_without_a_kept_file
reset public; touch "$STUB/readback-differs"
UPLOAD=yes bash "$SCRIPT" push 9.9.9 "$KEPT" > "$OUT"; rc=$?
stopped_at_a_digest_read_back_different() {
  [ "$rc" = 1 ] && has "AGORA_FAIL the registry's flowkraft/datapallas-agora:9.9.9-frend is sha256:" "$OUT" &&
  [ "$(grep -c "^docker push" "$STUB/docker.log")" = 1 ]
}
check "push, a digest read back different: refused at that tag, none after it" stopped_at_a_digest_read_back_different

echo
if [ "$FAILED_CASES" = 0 ]; then echo "ALL PASS  test-release-agora-images"; exit 0; fi
echo "FAILED $FAILED_CASES case(s)  test-release-agora-images"; exit 1
