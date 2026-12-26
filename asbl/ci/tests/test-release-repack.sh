#!/bin/bash
# The links-only repack (asbl/ci/release-repack.sh, owner 2026-12-17: the green release rebuilt with nothing but the
# docs' new addresses, no test run again) and what release day does with it (release-publish.sh upload-kept). The cases:
#   1. the check (release-repack.sh check <kept commit> <commit>) on scratch commits on this one (K): R, every
#      datapallas.com/docs address of README.md moved, a never-shipped file added and asbl/ci as it is in this checkout,
#      is OK, naming each; refused: README.md changed beyond an address, a shipped file added, an address moved to
#      another site, the version changed, a never-shipped change only, the same commit, the two the wrong way round;
#   2. the address check (release-repack.sh addresses) on small kept folders of K and R made here (README.md in a zip, in
#      a jar in a zip, in image layers where a later layer deletes the old one, by name and by an opaque folder): PASS
#      for both channels; FAIL when the repack still holds an old address, and when an old one is gone with no new one
#      in its place;
#   3. the run with DRY_RUN=yes in a sandbox on R (origin/main R, the kept run of K green, its rehearsals passed): the
#      owner's approval accepted ("owner approved ..."), printed and not recorded; refused with another text, with
#      none, and without K's passed rehearsals;
#   4. upload-kept with DRY_RUN=yes on R's kept folder (fixtures/make-kept-files.py) with repack.<channel> and
#      approval.repack on R, the rehearsals and step 1 on K only: each channel accepted through the repack, the check
#      from inside before the upload lines; refused: approval.repack missing, its text not "owner approved", the files
#      not the ones the repack kept, a red repack, no repack record (as before the repack: no rehearsal on R);
#   5. a part R's folder already holds, kept by its passed steps and unchanged, is taken by the run, not built again (the
#      dry run says so): both parts; the docker part only when the pack's step is red; none before the folder exists;
#      REPACK_COMMIT=R from a checkout past R by a never-shipped file: both kept parts taken; refused when a part would
#      have to be built (the pack's step red), and for K, which main moved past by a shipped file.
# Every commit is a scratch one in a scratch object folder, every folder a scratch one; docker, curl, ssh and virsh are
# stubs. Nothing is built, pushed, uploaded or started. Takes about 2 minutes.
# Callers: a person or an agent, from the shell, after changing release-repack.sh, release-repack.py or upload-kept.
#   bash asbl/ci/tests/test-release-repack.sh
# Prints PASS or FAIL per check; exit 0 when every check passes, 1 otherwise.
set -uo pipefail
cd "$(dirname "$0")/../../.." || exit 2
REPO_ROOT=$PWD
SCRATCH=$(mktemp -d "${TMPDIR:-/tmp}/test-release-repack.XXXXXX") || exit 2
trap 'rm -rf "$SCRATCH"' EXIT
FAILED_CASES=0
check() {  # check <what> <command...>: PASS when the command succeeds; returns 1 on a FAIL (so the caller can show why)
  local what="$1"; shift
  if "$@"; then echo "PASS  $what"; else echo "FAIL  $what"; FAILED_CASES=$((FAILED_CASES + 1)); return 1; fi
}
has() {  # has <text> <text to search>: found, or what was searched is printed
  case "$2" in *"$1"*) return 0 ;; esac
  printf '      no "%s" in:\n%s\n' "$1" "$(printf '%s\n' "$2" | sed 's/^/        /' | tail -12)"; return 1
}
lacks() {  # lacks <text> <text to search>: not found, or the lines with it are printed
  case "$2" in *"$1"*) printf '      "%s" found:\n%s\n' "$1" "$(printf '%s\n' "$2" | grep -F -- "$1" | sed 's/^/        /' | head -5)"; return 1 ;; esac
  return 0
}
before() {  # before <first text> <later text> <output>: both there, the first on an earlier line
  local a b
  a=$(printf '%s\n' "$3" | grep -n -F -m1 -- "$1" | cut -d: -f1); b=$(printf '%s\n' "$3" | grep -n -F -m1 -- "$2" | cut -d: -f1)
  [ -n "$a" ] && [ -n "$b" ] && [ "$a" -lt "$b" ] && return 0
  printf '      "%s" (line %s) not before "%s" (line %s) in:\n%s\n' "$1" "${a:-none}" "$2" "${b:-none}" \
    "$(printf '%s\n' "$3" | sed 's/^/        /' | tail -15)"; return 1
}
# ran <rc wanted> <rc> <output> <text>...: the exit code and every text, or the output's end is printed
ran() {
  local want="$1" rc="$2" out="$3" t; shift 3
  if [ "$rc" != "$want" ]; then printf '      exit %s, not %s:\n%s\n' "$rc" "$want" "$(printf '%s\n' "$out" | tail -12 | sed 's/^/        /')"; return 1; fi
  for t in "$@"; do has "$t" "$out" || return 1; done
}
sha() { sha256sum "$1" | cut -d' ' -f1; }

# ---- the stubs (as test-inside-check.sh's) ----
STUBS="$SCRATCH/stubs"; mkdir -p "$STUBS"
export STUB_CALLS="$SCRATCH/calls.log"; : > "$STUB_CALLS"
cat > "$STUBS/docker" <<'STUB'
#!/bin/bash
# stub docker: records the call; an image asked for by name or id is STUB_IMAGE_ID (none when unset), with no label
echo "docker $*" >> "$STUB_CALLS"
case "$1 ${2:-}" in
  "image inspect") case "$*" in *Labels*) exit 1 ;; esac; [ -n "${STUB_IMAGE_ID:-}" ] || exit 1; echo "$STUB_IMAGE_ID" ;;
  *) exit 1 ;;
esac
STUB
cat > "$STUBS/curl" <<'STUB'
#!/bin/bash
# stub curl: records the call; every address answers 404 (Docker Hub: no such tag; the download site: no version file yet)
echo "curl $*" >> "$STUB_CALLS"
while [ "$#" -gt 0 ]; do case "$1" in -o) : > "$2"; shift 2 ;; *) shift ;; esac; done
printf 404
STUB
cat > "$STUBS/ssh" <<'STUB'
#!/bin/bash
# stub ssh: records the call; the VM never answers
echo "ssh $*" | cut -c1-300 >> "$STUB_CALLS"
echo "ssh: connect to host vm.invalid port 22: Connection timed out" >&2; exit 255
STUB
cat > "$STUBS/virsh" <<'STUB'
#!/bin/bash
# stub virsh: every VM is running, 24 GB defined
case "${1:-}" in
  domstate) echo running ;;
  dumpxml)  printf "<domain>\n  <memory unit='KiB'>25165824</memory>\n  <currentMemory unit='KiB'>25165824</currentMemory>\n</domain>\n" ;;
  *)        exit 1 ;;
esac
STUB
chmod +x "$STUBS/docker" "$STUBS/curl" "$STUBS/ssh" "$STUBS/virsh"
export PATH="$STUBS:$PATH"
# made-up settings: no settings file of this host is read (the Windows VM's, the publish credentials)
export WIN_CI_CONF="$SCRATCH/no-win-ci.env" WIN_HOST=vm.invalid WIN_USER=ci WIN_SSH_KEY="$SCRATCH/no-key" WIN_KNOWN_HOSTS="$SCRATCH/no-known-hosts"
export RELEASE_PUBLISH_ENV="$SCRATCH/no-release-publish.env" RELEASE_REHEARSAL_CONF="$SCRATCH/no-release-rehearsal.conf"
export RELEASE_STATE_DIR="$SCRATCH/state" RELEASE_ARTIFACTS_DIR="$SCRATCH/artifacts" LOG_DIR="$SCRATCH/logs"
unset E2E_APPROVAL E2E_APPROVAL_USER RELEASE_PIN RELEASE_KEPT_DIR STUB_IMAGE_ID REPACK_APPROVAL REPACK_APPROVAL_USER REPACK_KEPT_DIR DRY_RUN UPLOAD
FIXTURE="python3 -I $REPO_ROOT/asbl/ci/tests/fixtures/make-kept-files.py"

echo "---- the scratch commits ----"
SETTINGS=bkend/reporting/src/main/external-resources/template/config/burst/settings.xml
V=$(git show "HEAD:$SETTINGS" | grep -m1 -oP '(?<=<version>)[^<]+')
# K: this commit as a release packs it (fixtures/make-kept-files.py --release-commit), in a scratch object folder that
# every git command below reads
export GIT_ALTERNATE_OBJECT_DIRECTORIES="$SCRATCH/objects"; mkdir -p "$GIT_ALTERNATE_OBJECT_DIRECTORIES"
K=$($FIXTURE --release-commit "$REPO_ROOT" HEAD "$V" "$GIT_ALTERNATE_OBJECT_DIRECTORIES") ||
  { echo "FAIL  fixtures/make-kept-files.py --release-commit"; exit 1; }
COMMON_OBJECTS="$(cd "$(git rev-parse --git-common-dir)" && pwd)/objects"
wgit() {  # git writing into the scratch object folder and a scratch index, never into the repository
  GIT_OBJECT_DIRECTORY="$SCRATCH/objects" GIT_ALTERNATE_OBJECT_DIRECTORIES="$COMMON_OBJECTS" GIT_INDEX_FILE="$SCRATCH/index" \
    GIT_AUTHOR_NAME=test-release-repack GIT_AUTHOR_EMAIL=tests@example.com GIT_COMMITTER_NAME=test-release-repack \
    GIT_COMMITTER_EMAIL=tests@example.com git "$@"
}
put() {  # put <path> <file>: that content at <path> in the scratch index (the mode it has, 100644 when new)
  local mode blob
  mode=$(wgit ls-files -s -- "$1" | cut -d' ' -f1); blob=$(wgit hash-object -w -- "$2") || return 1
  wgit update-index --add --cacheinfo "${mode:-100644},$blob,$1"
}
NEVER=asbl/ci/tests/fixtures/added-by-test-release-repack.txt   # a never-shipped file each scratch commit adds
ADDED=bkend/reporting/added-by-test-release-repack.txt          # a shipped one, R_ADDED's
# scratch_commit <what> <edit>...: a scratch commit on K: asbl/ci as it is in this checkout, $NEVER added, then each edit
# (a function below); prints the commit
scratch_commit() {
  local what="$1" e tree; shift
  rm -f "$SCRATCH/index"
  wgit read-tree "$K" && wgit add -A -- asbl/ci || return 1
  echo "a never-shipped file test-release-repack.sh adds" > "$SCRATCH/never.txt"; put "$NEVER" "$SCRATCH/never.txt" || return 1
  for e in "$@"; do "$e" || return 1; done
  tree=$(wgit write-tree) && echo "scratch: $what (test-release-repack.sh)" | wgit commit-tree "$tree" -p "$K"
}
git show "$K:README.md" > "$SCRATCH/README-K.md"
sed 's#datapallas\.com/docs/#datapallas.com/docs/moved-for-the-test/#g' "$SCRATCH/README-K.md" > "$SCRATCH/README-R.md"
moved()   { put README.md "$SCRATCH/README-R.md"; }
text()    { sed '1s/$/ changed by the test/' "$SCRATCH/README-R.md" > "$SCRATCH/README-text.md" && put README.md "$SCRATCH/README-text.md"; }
site()    { sed '0,/datapallas\.com\/docs\//s//datapallas.org\/docs\//' "$SCRATCH/README-K.md" > "$SCRATCH/README-site.md" && put README.md "$SCRATCH/README-site.md"; }
added()   { echo "https://datapallas.com/docs/added-by-the-test" > "$SCRATCH/added.txt" && put "$ADDED" "$SCRATCH/added.txt"; }
version() { git show "$K:$SETTINGS" | sed "0,/<version>$V<\/version>/s//<version>$V.1<\/version>/" > "$SCRATCH/settings.xml" && put "$SETTINGS" "$SCRATCH/settings.xml"; }
N_OLD=$(grep -o 'datapallas\.com/docs/' "$SCRATCH/README-K.md" | wc -l)
check "README.md of ${K:0:8} has datapallas.com/docs addresses to move ($N_OLD)" test "$N_OLD" -gt 0 || exit 1
R=$(scratch_commit "README.md's datapallas.com/docs addresses moved" moved)
R_TEXT=$(scratch_commit "the same, and README.md's first line changed" moved text)
R_ADDED=$(scratch_commit "the same, and a shipped file added" moved added)
R_SITE=$(scratch_commit "README.md's first address moved to another site" site)
R_VERSION=$(scratch_commit "the same as R, and the version changed" moved version)
R_NEVER=$(scratch_commit "a never-shipped file only")
check "the scratch commits on ${K:0:8} made" bash -c 'for c in "$@"; do [ ${#c} = 40 ] || exit 1; done' _ "$R" "$R_TEXT" "$R_ADDED" "$R_SITE" "$R_VERSION" "$R_NEVER" || exit 1

echo "---- 1. the check: links only ----"
repack_check() { bash asbl/ci/release-repack.sh check "$1" "$2" 2>&1; }
out=$(repack_check "$K" "$R"); rc=$?
check "R: REPACK_CHECK OK (exit 0)" ran 0 "$rc" "$out" "REPACK_CHECK OK ${K:0:8}..${R:0:8} ($V): 1 shipped file(s) changed in datapallas.com/docs addresses only"
check "  the never-shipped file named" has "NEVER_SHIPPED $NEVER" "$out"
check "  README.md named with its moved addresses" has "LINKS README.md: datapallas.com/docs/" "$out"
check "  the addresses removed and added" bash -c '[[ "$0" == *"REMOVED datapallas.com/docs/"* ]] && [[ "$0" == *"ADDED datapallas.com/docs/moved-for-the-test/"* ]]' "$out"
# refused <what> <commit> <text> [<kept commit>]: REPACK_CHECK REFUSED naming it, exit 1
refused() {
  local out rc; out=$(repack_check "${4:-$K}" "$2"); rc=$?
  check "$1: REFUSED (exit 1), naming it" ran 1 "$rc" "$out" "REPACK_CHECK REFUSED" "$3"
}
refused "README.md changed beyond an address" "$R_TEXT" "README.md: its lines differ by more than an address, line 1"
refused "a shipped file added" "$R_ADDED" "$ADDED: added, not a changed address"
refused "an address moved to another site" "$R_SITE" "README.md: its lines differ by more than an address"
refused "the version changed" "$R_VERSION" "the version is $V at ${K:0:8} and $V.1 at ${R_VERSION:0:8}: a repack keeps its version"
refused "a never-shipped change only" "$R_NEVER" "never-shipped): nothing to repack, upload-kept takes the kept files of ${K:0:8} as they are"
refused "the same commit" "$K" "the same commit: nothing to repack"
refused "the two the wrong way round" "$K" "${R:0:8} is not in the history of ${K:0:8}" "$R"

echo "---- 2. the addresses in the built files ----"
cat > "$SCRATCH/make-address-files.py" <<'PY'
"""make-address-files.py <folder> <commit> <old readme> <new readme> kept|repack: a channel's six kept files, small,
each holding README.md's text (old for kept, new for repack) where a release's files hold the product's: a zip, a jar
in a zip, an image layer. The repack's image also holds the old text in lower layers, deleted above (a whiteout by name,
at the top and in a folder, and an opaque folder): those do not count."""
import io, json, os, sys, tarfile, zipfile
folder, commit, old, new, mode = sys.argv[1:6]
old, new = open(old, 'rb').read(), open(new, 'rb').read()
text = new if mode == 'repack' else old
os.makedirs(folder, exist_ok=True)
def zip_bytes(entries):
    b = io.BytesIO()
    with zipfile.ZipFile(b, 'w') as z:
        for n, d in entries:
            z.writestr(n, d)
    return b.getvalue()
def tar_bytes(entries):
    b = io.BytesIO()
    with tarfile.open(fileobj=b, mode='w') as t:
        for n, d in entries:
            i = tarfile.TarInfo(n); i.size = len(d); t.addfile(i, io.BytesIO(d))
    return b.getvalue()
def image(tag, layers):
    names = ['%d/layer.tar' % i for i in range(len(layers))]
    return tar_bytes([('manifest.json', json.dumps([{'Config': 'config.json', 'RepoTags': [tag], 'Layers': names}]).encode()),
                      ('config.json', b'{}')] + [(n, tar_bytes(l)) for n, l in zip(names, layers)])
def write(name, data):
    with open(os.path.join(folder, name), 'wb') as f:
        f.write(data)
write('datapallas.zip', zip_bytes([('DataPallas/README.md', text)]))
write('datapallas-server.zip', zip_bytes([('DataPallas/lib/burst/rb-docs.jar', zip_bytes([('README.md', text)]))]))
write('datapallas-src.zip', zip_bytes([('DataPallas/README.md', text)]))
write('datapallas-server-docker.zip', zip_bytes([('DataPallas/README.md', text)]))
if mode == 'repack':
    layers = [[('top.md', old), ('app/README.md', old), ('app/sub/old.md', old)],
              [('.wh.top.md', b''), ('app/.wh.README.md', b''), ('app/README-moved.md', new)],
              [('app/sub/.wh..wh..opq', b'')]]
else:
    layers = [[('app/README.md', old)]]
write('datapallas-server-image.tar', image('flowkraft/datapallas-server:test', layers))
write('datapallas-agora-images.tar', image('flowkraft/agora:test', [[('app/plain.txt', b'no address here')]]))
write('MANIFEST.txt', ('version=test\ncommit=%s\n' % commit).encode())
PY
ADDR_PY="python3 -I $SCRATCH/make-address-files.py"
$ADDR_PY "$SCRATCH/addr-kept" "$K" "$SCRATCH/README-K.md" "$SCRATCH/README-R.md" kept &&
  $ADDR_PY "$SCRATCH/addr-repack" "$R" "$SCRATCH/README-K.md" "$SCRATCH/README-R.md" repack || { echo "FAIL  make-address-files.py"; exit 1; }
addresses() { bash asbl/ci/release-repack.sh addresses "$@" 2>&1; }
for ch in windows docker; do
  out=$(addresses "$SCRATCH/addr-kept" "$SCRATCH/addr-repack" "$ch"); rc=$?
  check "the repack's $ch files: ADDRESSES PASS (exit 0)" ran 0 "$rc" "$out" "ADDRESSES PASS" "the kept file $N_OLD old address(es), 0 new; the repack 0 old, $N_OLD new"
done
check "  the docs addresses read from the shipped files' changes only (README.md)" has "changed in 1 shipped file(s)" "$out"
check "  the Agora's images, with no address: PASS" has "PASS  datapallas-agora-images.tar: the kept file 0 old address(es), 0 new; the repack 0 old, 0 new" "$out"
cp -a "$SCRATCH/addr-repack" "$SCRATCH/addr-stale"; cp "$SCRATCH/addr-kept/datapallas-src.zip" "$SCRATCH/addr-stale/"
out=$(addresses "$SCRATCH/addr-kept" "$SCRATCH/addr-stale" windows); rc=$?
check "an old address left in the repack: ADDRESSES FAIL (exit 1), naming where" ran 1 "$rc" "$out" "ADDRESSES FAIL: 1 file(s) above" \
  "FAIL  datapallas-src.zip" "an old address in the repack: datapallas-src.zip!DataPallas/README.md: datapallas.com/docs/"
cp -a "$SCRATCH/addr-repack" "$SCRATCH/addr-lost"
echo "the addresses are gone" > "$SCRATCH/README-none.md"
$ADDR_PY "$SCRATCH/addr-none" "$R" "$SCRATCH/README-K.md" "$SCRATCH/README-none.md" repack >/dev/null && cp "$SCRATCH/addr-none/datapallas.zip" "$SCRATCH/addr-lost/"
out=$(addresses "$SCRATCH/addr-kept" "$SCRATCH/addr-lost" windows); rc=$?
check "an old address gone with no new one: ADDRESSES FAIL (exit 1)" ran 1 "$rc" "$out" "FAIL  datapallas.zip" "the new addresses grew by 0, not by the $N_OLD old one(s) the kept file held"

echo "---- 3. the run, DRY_RUN=yes: the owner's approval ----"
# sandbox <dir> <commit>: a sparse clone of <commit> (origin a local bare repository on it), asbl/ci as in this checkout
sandbox() {
  git init -q --bare "$1.origin.git"
  { echo "$COMMON_OBJECTS"; echo "$SCRATCH/objects"; } > "$1.origin.git/objects/info/alternates"
  git -C "$1.origin.git" update-ref refs/heads/main "$2"
  git clone -q --shared --no-checkout "$1.origin.git" "$1"
  git -C "$1" sparse-checkout set --no-cone /asbl/ci/ /pom.xml /bkend/server/pom.xml /argus/api-contracts/pom.xml /frend/reporting/package.json \
    /frend/reporting/package-lock.json /frend/reporting/app/package.json /frend/reporting/app/package-lock.json "/$SETTINGS" \
    /asbl/src/main/external-resources/db-template/_apps/flowkraft/agora/docker-compose.yml
  git -C "$1" checkout -q main
  cp -a asbl/ci/. "$1/asbl/ci/"
}
SANDBOX="$SCRATCH/sandbox"; sandbox "$SANDBOX" "$R"
check "the sandbox on R: no change to a tracked file" bash -c '[ -z "$(git -C "$0" status --porcelain --untracked-files=no)" ]' "$SANDBOX" ||
  git -C "$SANDBOX" status --porcelain --untracked-files=no | head -5 | sed 's/^/        /'
# the kept run of K, green on both channels, and its record: the rehearsals passed, step 1 green
KEPT_K="$RELEASE_ARTIFACTS_DIR/$V-${K:0:8}"
$FIXTURE "$KEPT_K" "$REPO_ROOT" "$K" "$V" >/dev/null || { echo "FAIL  the fixture could not make the kept files of K"; exit 1; }
printf 'docker.result=PASS\nwindows.result=PASS\n' >> "$KEPT_K/MANIFEST.txt"
( cd "$SANDBOX" &&
  RELEASE_COMMIT="$K" bash asbl/ci/release-state.sh full-lane --choose >/dev/null 2>&1
  RELEASE_COMMIT="$K" bash asbl/ci/release-state.sh record rehearsal.docker PASS "version=$V" linux=PASS windows=PASS \
    "zip_sha256=$(sha "$KEPT_K/datapallas-server-docker.zip")" >/dev/null
  RELEASE_COMMIT="$K" bash asbl/ci/release-state.sh record rehearsal.windows PASS "version=$V" pack=PASS server_light=PASS \
    electron_light=PASS robot=PASS "sha256=datapallas.zip:$(sha "$KEPT_K/datapallas.zip") datapallas-server.zip:$(sha "$KEPT_K/datapallas-server.zip") datapallas-src.zip:$(sha "$KEPT_K/datapallas-src.zip")" >/dev/null
  FULL=$(sed -n 's/^lane=//p' "$RELEASE_STATE_DIR/full-e2e/$V")
  RELEASE_COMMIT="$K" bash asbl/ci/release-state.sh record "step1.$FULL-full" PASS >/dev/null
  RELEASE_COMMIT="$K" bash asbl/ci/release-state.sh record step1.docker-server-auth PASS >/dev/null
  RELEASE_COMMIT="$K" bash asbl/ci/release-state.sh record step1.sql-databases-full PASS >/dev/null )
dry_run() { ( cd "$SANDBOX" && DRY_RUN=yes bash asbl/ci/release-repack.sh run 2>&1 ); }
out=$(REPACK_APPROVAL="Owner approved in chat: repackage with the new URLs, no slow e2e" REPACK_APPROVAL_USER="the owner (test)" dry_run); rc=$?
check "the owner's approval: accepted, printed, the dry run's plan (exit 0)" ran 0 "$rc" "$out" "REPACK $V: ${K:0:8} (kept in $KEPT_K) -> ${R:0:8}" \
  "REPACK_CHECK OK ${K:0:8}..${R:0:8}" "REPACK_APPROVAL ACCEPTED on ${R:0:8} by the owner (test) at " \
  "REPACK_APPROVAL text: Owner approved in chat: repackage with the new URLs, no slow e2e" "REPACK_RESULT dry run: $V on ${R:0:8} from ${K:0:8}"
check "  the approval before the plan" before "REPACK_APPROVAL ACCEPTED" "dry run: would build ${R:0:8}" "$out"
check "  no part of R kept yet: none taken" lacks "would take" "$out"
check "  nothing recorded (no approval.repack, no repack.*)" bash -c '[ ! -e "$0/approval.repack" ] && ! ls "$0"/repack.* >/dev/null 2>&1' "$RELEASE_STATE_DIR/$R"
out=$(REPACK_APPROVAL="approved by the team" dry_run); rc=$?
check "an approval that does not say 'owner approved': refused, the text shown (exit 1)" ran 1 "$rc" "$out" \
  "REPACK_APPROVAL NOT ACCEPTED" "REPACK_APPROVAL text: approved by the team"
check "  nothing would be built" lacks "would build" "$out"
out=$(dry_run); rc=$?
check "no approval: refused (exit 1)" ran 1 "$rc" "$out" "REPACK_APPROVAL MISSING"
out=$(RELEASE_STATE_DIR="$SCRATCH/state-empty" REPACK_APPROVAL="owner approved" dry_run); rc=$?
check "K's rehearsals not passed: refused before the approval (exit 1)" ran 1 "$rc" "$out" "REPACK REFUSED: rehearsal.docker did not pass on ${K:0:8}"
check "  the approval not asked" lacks "REPACK_APPROVAL" "$out"

echo "---- 4. upload-kept, DRY_RUN=yes, through the repack's record ----"
KEPT_R="$RELEASE_ARTIFACTS_DIR/$V-${R:0:8}"
IMAGE_ID=$($FIXTURE "$KEPT_R" "$REPO_ROOT" "$R" "$V") || { echo "FAIL  the fixture could not make the kept files of R"; exit 1; }
printf 'docker.result=PASS\nwindows.result=PASS\n' >> "$KEPT_R/MANIFEST.txt"
export STUB_IMAGE_ID="$IMAGE_ID"
SUMS_W="datapallas.zip:$(sha "$KEPT_R/datapallas.zip") datapallas-server.zip:$(sha "$KEPT_R/datapallas-server.zip") datapallas-src.zip:$(sha "$KEPT_R/datapallas-src.zip")"
record_repack() {  # record_repack <state dir> <channel> PASS|FAIL <sha256=...>: repack.<channel> on R
  ( cd "$SANDBOX" && RELEASE_STATE_DIR="$1" RELEASE_COMMIT="$R" bash asbl/ci/release-state.sh record "repack.$2" "$3" "version=$V" \
      "repack_of=$K" "sha256=$4" build=PASS inside=PASS addresses=PASS "tests=one install check each, no test set" >/dev/null )
}
record_repack "$RELEASE_STATE_DIR" docker PASS "datapallas-server-docker.zip:$(sha "$KEPT_R/datapallas-server-docker.zip")" &&
  record_repack "$RELEASE_STATE_DIR" windows PASS "$SUMS_W" || { echo "FAIL  release-state.sh record repack.<channel>"; exit 1; }
printf '%s\n' result=APPROVED "commit=$R" "repack_of=$K" "version=$V" time=2026-12-17T21:18:00Z "user=the owner (test)" \
  "text=owner approved in chat: repackage with the new URLs" "tests=none ran again" > "$RELEASE_STATE_DIR/$R/approval.repack"
upload_kept() { ( cd "$SANDBOX" && DRY_RUN=yes UPLOAD=no bash asbl/ci/release-publish.sh upload-kept "$1" 2>&1 ); }
UPLOAD_LINE="UPLOAD=no  would run: rclone lsf -R"   # each stage's first upload line: the cleanup of earlier rehearsals
for ch in docker windows; do
  out=$(upload_kept "$ch"); rc=$?
  check "upload-kept $ch: accepted through repack.$ch, every check passed (exit 0)" ran 0 "$rc" "$out" \
    "UPLOAD_KEPT $ch of $V on ${R:0:8} from $KEPT_R" "REPACK_ACCEPTED $ch $V on ${R:0:8}: a links-only repack of ${K:0:8}, approved by the owner (test)" \
    "ok: the kept $ch files are the ones repack.$ch kept on ${R:0:8}, a links-only repack of ${K:0:8}, whose rehearsal.$ch passed" \
    "UPLOAD_KEPT CHECKED $ch"
  check "  the check from inside before the upload lines" before "INSIDE PASS the $ch files" "$UPLOAD_LINE" "$out"
done
# refused_upload <what> <text> <change>: a copy of the record changed by <change> (run in it), upload-kept docker refused
refused_upload() {
  local dir="$SCRATCH/state-$RANDOM" out rc
  cp -a "$RELEASE_STATE_DIR" "$dir"
  ( cd "$dir/$R" && eval "$3" ) || { check "$1: the change" false; return; }
  out=$(RELEASE_STATE_DIR="$dir" upload_kept docker); rc=$?
  check "$1: REFUSED (exit 1), naming it, nothing staged" ran 1 "$rc" "$out" "UPLOAD_KEPT REFUSED: nothing pushed, uploaded or recorded" "$2" &&
    check "  no upload line" lacks "would run" "$out"
}
refused_upload "approval.repack missing" "no owner's approval of a repack of ${K:0:8} (approval.repack)" 'rm approval.repack'
refused_upload "approval.repack not saying 'owner approved'" "approval.repack does not say 'owner approved'" \
  'sed -i "s/^text=.*/text=approved by the team/" approval.repack'
refused_upload "the files not the ones the repack kept" "the kept docker files are not the ones the repack on ${R:0:8} kept" \
  "sed -i 's/^sha256=.*/sha256=datapallas-server-docker.zip:$(sha "$KEPT_K/datapallas-server-docker.zip")/' repack.docker"
refused_upload "a red repack" "repack.docker is FAIL" 'sed -i "s/^result=PASS/result=FAIL/" repack.docker'
refused_upload "no repack record (as before the repack)" "the release record has no passed rehearsal.docker of $V on ${R:0:8}" 'rm repack.docker repack.windows'

echo "---- 5. a part R already kept is taken, not built again ----"
keep_step() { ( cd "$SANDBOX" && bash asbl/ci/release-keep.sh step "$1" "$V" "$R" "$2" "$3" "test-release-repack.sh" >/dev/null ); }
echo "image_id=$IMAGE_ID" > "$KEPT_R/.docker-proven"
keep_step docker "DOCKER RELEASE STEP 2/6" PASS; keep_step docker "REPACK keep" PASS
keep_step windows "RELEASE STEP 1/5" PASS; keep_step windows "RELEASE STEP 1/5 keep" PASS
out=$(REPACK_APPROVAL="owner approved" dry_run); rc=$?
check "both parts kept on R by their passed steps: the dry run would take them (exit 0)" ran 0 "$rc" "$out" \
  "dry run: would take the docker part kept in $KEPT_R" "dry run: would take the Windows pack kept in $KEPT_R"
check "  nothing would be built" lacks "would build" "$out"
keep_step windows "RELEASE STEP 1/5" FAIL
out=$(REPACK_APPROVAL="owner approved" dry_run); rc=$?
check "the pack's step red: the docker part taken, the pack made again (exit 0)" ran 0 "$rc" "$out" "dry run: would take the docker part kept in $KEPT_R"
check "  the pack not taken, it would be made again" bash -c '[[ "$0" != *"would take the Windows pack"* ]] && [[ "$0" == *"would build"*"the Windows pack on VM"* ]] && [[ "$0" != *"would build"*"the Agora"* ]]' "$out"
# D: R and one more never-shipped file, origin/main on it
rm -f "$SCRATCH/index"; echo "one more never-shipped file" > "$SCRATCH/never2.txt"
D=$(wgit read-tree "$R" && put asbl/ci/tests/fixtures/added-by-test-release-repack-2.txt "$SCRATCH/never2.txt" &&
    tree=$(wgit write-tree) && echo "scratch: a never-shipped file on R (test-release-repack.sh)" | wgit commit-tree "$tree" -p "$R")
SANDBOX_D="$SCRATCH/sandbox-d"; sandbox "$SANDBOX_D" "$D"
dry_run_d() { ( cd "$SANDBOX_D" && DRY_RUN=yes bash asbl/ci/release-repack.sh run 2>&1 ); }
out=$(REPACK_APPROVAL="owner approved" REPACK_COMMIT="$R" dry_run_d); rc=$?
check "REPACK_COMMIT=R from D (past R by a never-shipped file), the pack's step red: refused, a part to build (exit 1)" ran 1 "$rc" "$out" \
  "MOVED_MAIN ok" "REPACK REFUSED: a part of ${R:0:8} that is not kept yet is built on it, and this checkout ${D:0:8} is past it"
keep_step windows "RELEASE STEP 1/5" PASS
out=$(REPACK_APPROVAL="owner approved" REPACK_COMMIT="$R" dry_run_d); rc=$?
check "REPACK_COMMIT=R from D, both parts kept: taken (exit 0)" ran 0 "$rc" "$out" "REPACK $V: ${K:0:8} (kept in $KEPT_K) -> ${R:0:8}" \
  "dry run: would take the docker part kept in $KEPT_R" "dry run: would take the Windows pack kept in $KEPT_R" "REPACK_RESULT dry run: $V on ${R:0:8} from ${K:0:8}" \
  "install them with one test each: the kept image and docker zip (E2E_KEPT_BUILD) on this host and in the VM's Docker Desktop"
out=$(REPACK_APPROVAL="owner approved" REPACK_COMMIT="$K" dry_run); rc=$?
check "REPACK_COMMIT=K from R (past K by README.md, shipped): refused (exit 1)" ran 1 "$rc" "$out" \
  "REPACK REFUSED: origin/main ${R:0:8} is not ${K:0:8} moved past by never-shipped files only"

check "nothing pushed, uploaded or loaded" lacks "docker push" "$(cat "$STUB_CALLS")"
check "  no image loaded either" lacks "docker load" "$(cat "$STUB_CALLS")"

echo
if [ "$FAILED_CASES" = 0 ]; then echo "ALL PASS"; exit 0; fi
echo "FAILED: $FAILED_CASES"; exit 1
