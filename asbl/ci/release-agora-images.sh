#!/bin/bash
# release-agora-images.sh - the Agora's prebuilt images in a release: flowkraft/datapallas-agora:<version>-<service>, one
# tag per service the Agora's compose file builds and names (asbl/.../_apps/flowkraft/agora/docker-compose.yml). A user's
# first start of the Agora pulls them instead of building the Agora from its source (which stays in the agora folder and
# rebuilds from the apps manager). The release builds them once, proves them and pushes exactly the ones it proved:
#   DOCKER RELEASE STEP 2/6  dp-ci.sh build builds them from the docker bundle's agora (agora_images); `ids` recorded in
#                            .docker-proven beside the server image's id, `save` as a file against the nightly cleanup
#   DOCKER RELEASE STEP 3/6  the docker-server lane starts them in the light set (its app_images_refresh keeps them: their
#                            sources' record is the build's)
#   DOCKER RELEASE STEP 5/6  `check` (each the recorded one, a missing one loaded from the file), then the file kept
#                            beside the server image, as datapallas-agora-images.tar (a file of the docker set)
#   stage-docker             `push` (release-publish.sh, with :<version> of the server, UPLOAD=yes only): the kept file
#                            loaded (its tags back on the proven images, whatever a later build tagged since), the
#                            repository created public by Docker Hub's API when it is not there, each tag pushed and its
#                            digest read back
#
# Usage
#   bash asbl/ci/release-agora-images.sh list <version>            the refs, one per line, from the compose file
#   bash asbl/ci/release-agora-images.sh ids <version>             "<ref>@<image id>" of each, one line, space-separated
#   bash asbl/ci/release-agora-images.sh save <version> <tar>      docker save of all of them into <tar>
#   bash asbl/ci/release-agora-images.sh check <version> <ids> <tar>
#       each image is the one <ids> recorded (a missing one loaded from <tar>, then checked): rc 0, else rc 1 naming it
#   UPLOAD=no|yes bash asbl/ci/release-agora-images.sh push <version> <kept folder>
#       UPLOAD=no: what it would run, nothing loaded, created or pushed. UPLOAD=yes: logged in already (the caller's
#       DOCKER_CONFIG); DOCKERHUB_USER and DOCKERHUB_TOKEN in the environment for the API. Ends with
#       AGORA_DIGESTS=<service>@<digest>,... (the record's agora=), or FAIL.
# list and ids print only what they are asked; every other line starts with AGORA_. rc 0 = done, 1 = failed (said
# why, AGORA_FAIL), 2 = usage.
#
# RELEASE_AGORA_REPO, AGORA_COMPOSE and RELEASE_DOCKERHUB_API are variables so a test can point them at fixtures
# (asbl/ci/tests/test-release-agora-images.sh: docker and curl stubbed, nothing real pushed).
set -uo pipefail
cd "$(dirname "$0")/../.." || exit 2
RELEASE_AGORA_REPO="${RELEASE_AGORA_REPO:-flowkraft/datapallas-agora}"
AGORA_COMPOSE="${AGORA_COMPOSE:-asbl/src/main/external-resources/db-template/_apps/flowkraft/agora/docker-compose.yml}"
RELEASE_DOCKERHUB_API="${RELEASE_DOCKERHUB_API:-https://hub.docker.com}"
AGORA_FILE=datapallas-agora-images.tar   # its name in the kept folder (release-docker.sh step 5)
UPLOAD="${UPLOAD:-no}"

fail() { echo "AGORA_FAIL $*"; exit 1; }

# the refs the compose file names, each on <version>: a service on another version is a set-version.sh miss
list() {
  local v=$1 refs bad
  [ -f "$AGORA_COMPOSE" ] || fail "no compose file $AGORA_COMPOSE"
  refs=$(sed -n "s|^    image: \($RELEASE_AGORA_REPO:[^ ]*\)\$|\1|p" "$AGORA_COMPOSE")
  [ -n "$refs" ] || fail "$AGORA_COMPOSE names no $RELEASE_AGORA_REPO image"
  bad=$(grep -v "^$RELEASE_AGORA_REPO:$v-[a-z0-9-]*\$" <<< "$refs")
  [ -z "$bad" ] || fail "$AGORA_COMPOSE names $(echo $bad), not <version> $v (asbl/ci/set-version.sh)"
  printf '%s\n' "$refs"
}

# the refs a kept file holds (its manifest.json's RepoTags), one per line
refs_in() {
  python3 - "$1" <<'PY'
import json, sys, tarfile
with tarfile.open(sys.argv[1]) as t:
    m = json.load(t.extractfile("manifest.json"))
print("\n".join(sorted(r for e in m for r in (e.get("RepoTags") or []))))
PY
}

# the repository on Docker Hub: there and public, else created public through the API; another registry: its first push
repo_public() {  # rc 0 = public, 1 = there but private, 2 = not there (or not readable)
  local code body
  body=$(mktemp) || return 2
  code=$(curl -sS -o "$body" -w '%{http_code}' --max-time 30 "$RELEASE_DOCKERHUB_API/v2/repositories/$RELEASE_AGORA_REPO/" 2>/dev/null)
  if [ "$code" = 200 ]; then
    python3 -c 'import json, sys; sys.exit(0 if json.load(open(sys.argv[1])).get("is_private") is False else 1)' "$body"
    code=$?; rm -f "$body"; return "$code"
  fi
  rm -f "$body"; return 2
}
repo_ensure() {
  local reg="${RELEASE_AGORA_REPO%%/*}" jwt out
  case "$reg" in *.*|*:*|localhost) echo "AGORA_REPO $RELEASE_AGORA_REPO: another registry than Docker Hub, its first push creates it"; return 0 ;; esac
  repo_public; case $? in
    0) echo "AGORA_REPO $RELEASE_AGORA_REPO is on Docker Hub, public"; return 0 ;;
    1) fail "$RELEASE_AGORA_REPO is on Docker Hub but private: users could not pull it; nothing pushed" ;;
  esac
  # the credentials go to curl on stdin, never on a command line
  jwt=$(python3 -c 'import json, os; print(json.dumps({"username": os.environ.get("DOCKERHUB_USER", ""), "password": os.environ.get("DOCKERHUB_TOKEN", "")}))' |
    curl -sS --max-time 30 -H 'Content-Type: application/json' --data-binary @- "$RELEASE_DOCKERHUB_API/v2/users/login/" 2>/dev/null |
    python3 -c 'import json, sys; print(json.load(sys.stdin).get("token", ""))' 2>/dev/null)
  [ -n "$jwt" ] || fail "Docker Hub's API refused DOCKERHUB_USER and DOCKERHUB_TOKEN: $RELEASE_AGORA_REPO not created, nothing pushed"
  out=$(printf 'header = "Authorization: Bearer %s"\n' "$jwt" |
    curl -sS --max-time 30 -K - -H 'Content-Type: application/json' -w '\n%{http_code}' \
      --data-binary "{\"namespace\": \"${RELEASE_AGORA_REPO%%/*}\", \"name\": \"${RELEASE_AGORA_REPO#*/}\", \"is_private\": false, \"description\": \"DataPallas Agora: the images of its services, one tag per service (<version>-<service>)\"}" \
      "$RELEASE_DOCKERHUB_API/v2/repositories/" 2>&1)
  repo_public || fail "$RELEASE_AGORA_REPO could not be created public through Docker Hub's API (HTTP $(tail -1 <<< "$out")): nothing pushed"
  echo "AGORA_REPO $RELEASE_AGORA_REPO created on Docker Hub, public (Docker Hub's API)"
}

cmd="${1:-}"; [ "$#" -gt 0 ] && shift
case "$cmd" in
  list)
    [ "$#" = 1 ] || { echo "usage: $0 list <version>"; exit 2; }
    list "$1" ;;
  ids)
    [ "$#" = 1 ] || { echo "usage: $0 ids <version>"; exit 2; }
    refs=$(list "$1") || { echo "$refs"; exit 1; }
    out=""
    for r in $refs; do
      id=$(docker image inspect "$r" --format '{{.Id}}' 2>/dev/null) || fail "$r is not on this host"
      out+="${out:+ }$r@$id"
    done
    echo "$out" ;;
  check)
    [ "$#" = 3 ] || { echo "usage: $0 check <version> <ids> <tar>"; exit 2; }
    refs=$(list "$1") || { echo "$refs"; exit 1; }
    [ "$(tr ' ' '\n' <<< "$2" | sed 's/@.*//' | sort)" = "$(sort <<< "$refs")" ] ||
      fail "the recorded images ($2) are not the ones the compose file names ($(echo $refs))"
    loaded=no
    for pair in $2; do
      r=${pair%@*}; want=${pair##*@}
      have=$(docker image inspect "$r" --format '{{.Id}}' 2>/dev/null)
      if [ -z "$have" ] && [ "$loaded" = no ]; then
        [ -s "$3" ] || fail "$r is not on this host and there is no $3 to load it from"
        echo "AGORA_LOAD $r is not on this host (its nightly image cleanup?): loading $3"
        docker load -q -i "$3" >/dev/null || fail "docker load -i $3"
        loaded=yes; have=$(docker image inspect "$r" --format '{{.Id}}' 2>/dev/null)
      fi
      [ "$have" = "$want" ] || fail "$r is ${have:-not on this host}, the proofs ran $want (a build ran meanwhile?)"
    done
    echo "AGORA_CHECKED $(wc -w <<< "$2") images, each the one recorded" ;;
  save)
    [ "$#" = 2 ] || { echo "usage: $0 save <version> <tar>"; exit 2; }
    refs=$(list "$1") || { echo "$refs"; exit 1; }
    for r in $refs; do docker image inspect "$r" >/dev/null 2>&1 || fail "$r is not on this host: the release's images are built by its Linux proof"; done
    # shellcheck disable=SC2086  # refs, one word each
    docker save -o "$2" $refs || { rm -f "$2"; fail "docker save of the Agora's images into $2"; }
    echo "AGORA_SAVED $(wc -w <<< "$refs") images into $2: $(echo $refs)" ;;
  push)
    [ "$#" = 2 ] || { echo "usage: UPLOAD=no|yes $0 push <version> <kept folder>"; exit 2; }
    v=$1; tar="$2/$AGORA_FILE"
    if [ "$UPLOAD" != yes ]; then
      [ -s "$tar" ] || echo "AGORA_NOTE no $tar: the upload would refuse (DOCKER RELEASE STEP 5/6 keeps it)"
      echo "AGORA_WOULD docker load -i $tar, then $RELEASE_AGORA_REPO created public through Docker Hub's API if it is not there, then docker push of each of: $(list "$v" | tr '\n' ' ')(each digest read back)"
      exit 0
    fi
    [ -s "$tar" ] || fail "no $tar: the kept Agora images (DOCKER RELEASE STEP 5/6); nothing pushed"
    refs=$(list "$v") || { echo "$refs"; exit 1; }
    have=$(refs_in "$tar") || fail "$tar is not a docker save file"
    [ "$have" = "$(sort <<< "$refs")" ] || fail "$tar holds $(echo $have), the compose file names $(echo $refs): nothing pushed"
    docker load -q -i "$tar" >/dev/null || fail "docker load -i $tar"
    repo_ensure
    digests=""
    for r in $refs; do
      out=$(docker push "$r" 2>&1) || { printf '%s\n' "$out" | tail -3; fail "docker push $r"; }
      pushed=$(printf '%s\n' "$out" | sed -n 's/.*: digest: \(sha256:[0-9a-f]\{64\}\) .*/\1/p' | tail -1)
      got=$(docker buildx imagetools inspect "$r" 2>/dev/null | sed -n 's/^Digest: *\(sha256:[0-9a-f]\{64\}\)$/\1/p' | head -1)
      [ -n "$pushed" ] && [ "$got" = "$pushed" ] || fail "the registry's $r is ${got:-unreadable}, not the pushed ${pushed:-?}"
      echo "AGORA_PUSHED $r $pushed"
      digests+="${digests:+,}${r##*:$v-}@$pushed"
    done
    echo "AGORA_DIGESTS=$digests" ;;
  -h|--help) sed -n '2,32p' "$0" ;;
  *) echo "usage: $0 list|ids|save|check|push ... (--help)"; exit 2 ;;
esac
