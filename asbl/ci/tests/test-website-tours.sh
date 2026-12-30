#!/bin/bash
# asbl/ci/website-tours.sh from start to end: a release's kept tours, a local repository in place of the website's, and stand-ins
# for the website's make.sh, for the live site (served, deploy) and for curl at the public address. Nothing real is reached.
#   bash asbl/ci/tests/test-website-tours.sh        a few seconds; PASS or FAIL per check, exit 1 when one fails
set -uo pipefail
cd "$(dirname "$0")/../../.." || exit 2
SCRATCH=$(mktemp -d "${TMPDIR:-/tmp}/test-website-tours.XXXXXX") || exit 2
trap 'rm -rf "$SCRATCH"' EXIT
FAILED=0
check() { local what="$1"; shift; if "$@"; then echo "PASS  $what"; else echo "FAIL  $what"; FAILED=$((FAILED + 1)); fi; }
has() { case "$2" in *"$1"*) return 0 ;; esac; printf '      no "%s" in:\n%s\n' "$1" "$(tail -15 <<< "$2" | sed 's/^/        /')"; return 1; }

SITE=flowkraft/www/reportburster.com TOURS=images/docs/dashboard-demos
export LIVE="$SCRATCH/live" ORIGIN="$SCRATCH/website.git" CALLS="$SCRATCH/calls" SOMEBODY="$SCRATCH/somebody-pushes" SITE TOURS
export LOG_DIR="$SCRATCH/logs" WEBSITE_REPO="$SCRATCH/checkout" WEBSITE_LIVE="$SCRATCH/live.sh"
unset RELEASE_STATE_DIR RELEASE_ARTIFACTS_DIR DRY_RUN
as() { git -c user.name=somebody -c user.email=somebody@invalid "$@"; }

# the live site: LIVE is a link to the folder of what was deployed last
deployed() { local d; d=$(mktemp -d "$SCRATCH/deployed.XXXXXX"); git -C "$ORIGIN" archive "master:$SITE/public" | tar -x -C "$d"; ln -sfn "$d" "$LIVE"; }
export SCRATCH; export -f deployed
cat > "$WEBSITE_LIVE" <<'LIVE_SH'
echo "$1" >> "$CALLS"
if [ "$1" = served ]; then
  while read -r p; do if [ -f "$LIVE/$p" ]; then (cd "$LIVE" && sha1sum "$p"); else echo "404  $p"; fi; done
elif [ -n "${DEPLOY_RED:-}" ]; then echo "the build broke"; exit 1
elif [ -z "${DEPLOY_OLD:-}" ]; then deployed; fi
LIVE_SH
mkdir "$SCRATCH/bin"
cat > "$SCRATCH/bin/curl" <<'CURL'
#!/bin/bash
while [ $# -gt 1 ]; do [ "$1" != -o ] || out=$2; shift; done
if [ -n "${ROBOT_CHECK:-}" ]; then echo "are you a robot" > "$out"; printf 403
elif [ -n "${PUBLIC_OLD:-}" ]; then echo old > "$out"; printf 200
else cp "$LIVE/${1#https://datapallas.com/}" "$out" && printf 200; fi
CURL
chmod +x "$SCRATCH/bin/curl"; export PATH="$SCRATCH/bin:$PATH"

# the website: a page, a file beside the tours, make.sh (which lets somebody else push while it works, when asked)
git init -q -b master "$WEBSITE_REPO"; git init -q --bare -b master "$ORIGIN"; git -C "$WEBSITE_REPO" remote add origin "$ORIGIN"
(cd "$WEBSITE_REPO" && mkdir -p "$SITE/scripts" "$SITE/config" "$SITE/public/$TOURS" && echo page > "$SITE/page.tsx" &&
  echo '{}' > "$SITE/config/brief-tours.json" && echo x > "$SITE/public/$TOURS/kept.txt" && as add -A && as commit -q -m "the website" && as push -q origin master)
add_make() {
  mkdir -p "$WEBSITE_REPO/$SITE/scripts/dashboard-tours"
  cat > "$WEBSITE_REPO/$SITE/scripts/dashboard-tours/make.sh" <<'MAKE'
set -e
site=$(cd "$(dirname "$0")/../.." && pwd)
[ -z "${MAKE_RED:-}" ] || { echo "config/brief-tours.json tells what this tour no longer has"; exit 1; }
echo by-make > "$site/config/not-a-tour.txt"
cp -r "$1"/. "$site/public/$TOURS/"
if [ -e "$SOMEBODY" ]; then
  mv "$SOMEBODY" "$SOMEBODY.did"; git clone -q "$ORIGIN" "$SOMEBODY.clone"; cd "$SOMEBODY.clone"; echo theirs > theirs.txt; git add theirs.txt
  git -c user.name=somebody -c user.email=somebody@invalid commit -q -m theirs; git push -q origin master
fi
MAKE
  (cd "$WEBSITE_REPO" && as add -A && as commit -q -m "make.sh" && as push -q origin master)
}
release() {  # release <version> <commit> <time> <words of its tour>: public, its tours kept
  local kept="$LOG_DIR/release-artifacts/$1-${2:0:8}/tours"
  mkdir -p "$LOG_DIR/release-state/$2" "$kept/orders" "$kept/pictures"
  printf 'result=PASS\nversion=%s\ntime=%s\ncommit=%s\n' "$1" "$3" "$2" > "$LOG_DIR/release-state/$2/public.docker"
  echo "{\"step\": \"$4\", \"picture\": \"/pictures/$2.webp\"}" > "$kept/orders/tour.json"; echo "$4" > "$kept/pictures/$2.webp"
}
A=aaaaaaaa11 B=bbbbbbbb22 D=dddddddd33 E=eeeeeeee44
head_of() { git -C "$ORIGIN" rev-parse master; }
run() {  # run [VAR=value...] [-- <version> <commit>]: the output in OUT, the exit code in RC, the live site's calls in CALLED
  local env=(); while [ $# -gt 0 ] && [ "$1" != -- ]; do env+=("$1"); shift; done; [ $# = 0 ] || shift
  : > "$CALLS"; BEFORE=$(head_of)
  OUT=$(env ${env[@]+"${env[@]}"} bash asbl/ci/website-tours.sh "$@" 2>&1); RC=$?
  LAST=$(tail -n 1 <<< "$OUT"); CALLED=$(tr '\n' ' ' < "$CALLS")
}
red() { [ "$RC" = 1 ] && has "WEBSITE_TOURS FAIL version=$1: the release IS public" "$LAST" && has "$2" "$LAST" && has "Run it again: Jenkins job dp-ci-release-step4-demo-public" "$LAST"; }
green() { [ "$RC" = 0 ] && has "WEBSITE_TOURS PASS version=$1: " "$LAST" && has "$2" "$LAST"; }
unchanged() { [ "$(head_of)" = "$BEFORE" ]; }
calls() { [ "$CALLED" = "$1" ] || { echo "      the live site was called: $CALLED"; return 1; }; }

release 1.0.0 $A 2026-01-01T00:00:00Z one
run
check "no tours on the website yet: red, and says exactly that" red 1.0.0 "the website has no tours yet: scripts/dashboard-tours/make.sh is not on its master"
add_make; deployed

run DRY_RUN=yes
check "a dry run: green" green 1.0.0 "dry run, nothing kept, committed, pushed or deployed"
check "  it says what it would do" has "dry run: would commit and push this, then deploy" "$OUT"
check "  nothing pushed" unchanged
check "  nothing deployed" calls "served "

run
check "changed: committed, deployed, green" green 1.0.0 ", deployed: the live site serves its 1 tours"
check "  one commit, by the website's author, only the tours' folder" [ "$(git -C "$ORIGIN" log --format='%an: %s' --name-only "$BEFORE..master" | grep . | tr '\n' ' ')" = \
  "flowkraft: Dashboard tours of DataPallas 1.0.0 $SITE/public/$TOURS/orders/tour.json $SITE/public/$TOURS/pictures/$A.webp " ]
check "  the live site was asked, deployed once, asked again" calls "served deploy served "

run
check "unchanged: green, said in one line" green 1.0.0 "nothing changed, the site has them"
check "  no commit" unchanged
check "  no deploy" calls "served "

release 1.2.0 $B 2026-03-01T00:00:00Z two; release 1.1.0 $D 2026-02-01T00:00:00Z older; touch "$SOMEBODY"
run
check "the push rejected once: green on the second try (the newest public release when none is named)" green 1.2.0 "deployed"
check "  their commit and ours are both there" [ "$(git -C "$ORIGIN" log --format=%s -2 master | tr '\n' ' ')" = "Dashboard tours of DataPallas 1.2.0 theirs " ]

release 1.3.0 $E 2026-04-01T00:00:00Z three
run DEPLOY_RED=1 -- 1.3.0 $E
check "the deploy red: red, and says the tours are committed" red 1.3.0 "the deploy of the website failed (above); the tours are committed, "
run DEPLOY_OLD=1 -- 1.3.0 $E
check "the site serves the old tour after the deploy: red, names a file" red 1.3.0 "after the deploy the site still serves other files: 2, the first $TOURS/"
run PUBLIC_OLD=1 -- 1.3.0 $E
check "the public address answers the old tour: red" red 1.3.0 "the public address still answers another $TOURS/orders/tour.json"
check "  run again after a red deploy: no new commit" unchanged
check "  but deployed" calls "served deploy served "
run ROBOT_CHECK=1 -- 1.3.0 $E
check "the public address asks for a robot check: green" green 1.3.0 "nothing changed"
check "  and said" has "the public address: 0 of 1 tours answered" "$OUT"

run MAKE_RED=1
check "the website's make.sh stops: red, with its reason" red 1.3.0 "the website's make.sh stopped: config/brief-tours.json tells what this tour no longer has"
mv "$LOG_DIR/release-artifacts/1.3.0-${E:0:8}" "$SCRATCH/taken-away"
run
check "the release has no complete set of tours: red, with the collector's reason" red 1.3.0 "the tours of 1.3.0: ${E:0:8} has no step files of the tours"
check "  nothing pushed" unchanged
check "  the live site not asked" calls ""

echo ""
if [ "$FAILED" = 0 ]; then echo "TEST_WEBSITE_TOURS PASS"; exit 0; fi
echo "TEST_WEBSITE_TOURS FAIL ($FAILED checks)"; exit 1
