#!/bin/bash
# The website's dashboard tours ("Show Me How To Build It") brought to the release that is public (owner, 2026-12-30: "make sure
# this will happen automatically"): the tours that release's own full set recorded, taken over, committed, deployed, and looked at
# on the live site.
#
#   [DRY_RUN=no|yes]  bash asbl/ci/website-tours.sh [<version> <commit>]      without them: the newest public Docker release
#
# Callers: asbl/ci/jenkins/release-docker.sh, MODE=public, after its copy (DOCKER PUBLIC TOURS); asbl/ci/jenkins/release-demos.sh
# (job dp-ci-release-step4-demo-public), which runs it again. In this order:
#   1. a throwaway clone of the website at its origin/master, never the shared checkout;
#   2. the release's tours, complete and green (asbl/ci/release-tours.py; it keeps them with the release's files);
#   3. the website's own scripts/dashboard-tours/make.sh takes them over and says which steps changed; only the tours' folder is
#      committed and pushed (somebody pushed in between: once more on top of theirs, 3 times at most). Nothing changed: no commit;
#   4. what the running site has for every file of that folder, by checksum. The same: done. Else the site is deployed the way
#      it always is (all of origin/master goes live with it) and asked again; then the tours at the public address, where an
#      answer other than 200 (its robot check) is said and does not count.
# DRY_RUN=yes: 1 to 3 without keeping, committing or pushing, and what the site has now; nothing is changed anywhere.
# The last line, exit 0 or 1:  WEBSITE_TOURS PASS|FAIL version=<version>: <what happened, or why not and how to run it again>
#
#   WEBSITE_REPO   the checkout that says where the website's repository is, only read     (default: company-biz beside this one)
#   WEBSITE_LIVE   the live site, a script outside this public repository:
#                    served   paths on stdin, "<sha1>  <path>" as the running site has each, or what is wrong in the sha1's place
#                    deploy   builds and starts the website's origin/master, and waits for it
#   LOG_DIR, RELEASE_STATE_DIR, RELEASE_ARTIFACTS_DIR   as in release-state.sh and release-keep.sh
# Test: asbl/ci/tests/test-website-tours.sh.
set -uo pipefail
cd "$(dirname "$0")/../.." || exit 2
DRY="${DRY_RUN:-no}"
case "$DRY" in no|yes) ;; *) echo "FAIL  DRY_RUN must be no or yes (got '$DRY')"; exit 2 ;; esac
LOG_DIR="${LOG_DIR:-/var/kraft-internalsystems/logs/datapallas-ci}"
WEBSITE_REPO="${WEBSITE_REPO:-$(dirname "$(dirname "$PWD")")/company-biz}"
WEBSITE_LIVE="${WEBSITE_LIVE:-/var/kraft-internalsystems/config/datapallas-ci/website-live.sh}"
SITE=flowkraft/www/reportburster.com
TOURS=images/docs/dashboard-demos
TMP=$(mktemp -d "${TMPDIR:-/tmp}/website-tours.XXXXXX") || exit 2
trap 'rm -rf "$TMP"' EXIT
export GIT_TERMINAL_PROMPT=0

V="${1:-}" C="${2:-}"
fail() {
  echo "WEBSITE_TOURS FAIL version=${V:-?}: the release IS public; only the website's dashboard tours are not this release's: $*. Run it again: Jenkins job dp-ci-release-step4-demo-public, or only this part, bash asbl/ci/website-tours.sh"
  exit 1
}
if [ -z "$C" ]; then
  read -r _ V C < <(for f in "${RELEASE_STATE_DIR:-$LOG_DIR/release-state}"/*/public.docker; do
    grep -qs '^result=PASS' "$f" && echo "$(sed -n 's/^time=//p' "$f") $(sed -n 's/^version=//p' "$f") $(basename "$(dirname "$f")")"
  done | sort | tail -1)
  [ -n "$C" ] || fail "no public Docker release in the release record"
fi
echo "the tours of $V on ${C:0:8}, dry_run=$DRY"

# 1. the website, only the folders this needs in the working copy
git clone -q --reference "$WEBSITE_REPO" --no-checkout --single-branch --branch master \
  "$(git -C "$WEBSITE_REPO" remote get-url origin)" "$TMP/website" || fail "the website's repository cannot be cloned"
web() { git -C "$TMP/website" "$@"; }
web sparse-checkout set "$SITE/scripts/dashboard-tours" "$SITE/config" "$SITE/public/$TOURS" && web checkout -q master || fail "the website cannot be checked out"
MAKE="$TMP/website/$SITE/scripts/dashboard-tours/make.sh"
[ -f "$MAKE" ] || fail "the website has no tours yet: scripts/dashboard-tours/make.sh is not on its master"

# 2. the release's tours; a dry run keeps none
KEPT="${RELEASE_ARTIFACTS_DIR:-$LOG_DIR/release-artifacts}/$V-${C:0:8}/tours"
[ "$DRY" = no ] || [ -d "$KEPT" ] || KEPT="$TMP/tours"
out=$(python3 asbl/ci/release-tours.py "$V" "$C" "$KEPT" 2>&1) || { echo "$out"; fail "$(tail -n 1 <<< "$out" | sed "s/^REFUSED  //")"; }
echo "$out"

# 3. taken over, committed, pushed
pushed=""
for try in 1 2 3; do
  out=$(bash "$MAKE" "$KEPT" 2>&1) || { echo "$out"; fail "the website's make.sh stopped: $(tail -n 1 <<< "$out")"; }
  echo "$out"
  web add -A -- "$SITE/public/$TOURS"
  if web diff --cached --quiet; then echo "the website has these tours already: nothing to commit"; break; fi
  web diff --cached --no-renames --shortstat
  if [ "$DRY" = yes ]; then echo "dry run: would commit and push this, then deploy"; break; fi
  web -c user.name=flowkraft -c user.email=flowkraft@flowkraft.com commit -q -m "Dashboard tours of DataPallas $V" || fail "the commit failed"
  if web push -q origin HEAD:master; then pushed=$(web rev-parse --short=8 HEAD); echo "pushed: $pushed"; break; fi
  [ "$try" -lt 3 ] || fail "the push to the website's master was rejected 3 times"
  echo "the push was rejected: once more on top of what is there now"
  web fetch -q origin master && web reset -q --hard FETCH_HEAD || fail "the website's master cannot be fetched"
done

# 4. the live site
(cd "$TMP/website/$SITE/public" && find "$TOURS" -type f -print0 | xargs -0 sha1sum) | LC_ALL=C sort > "$TMP/want"
differs() {  # differs: how many files the running site answers otherwise, their names in $TMP/differs
  cut -c43- "$TMP/want" | bash "$WEBSITE_LIVE" served | LC_ALL=C sort > "$TMP/served" || fail "the live site could not be asked"
  LC_ALL=C comm -23 "$TMP/want" "$TMP/served" | cut -c43- > "$TMP/differs"
  wc -l < "$TMP/differs"
}
n=$(differs) || { echo "$n"; exit 1; }
echo "the running site: $n of $(wc -l < "$TMP/want") files of the tours are not these"
if [ "$DRY" = yes ]; then echo "WEBSITE_TOURS PASS version=$V: dry run, nothing kept, committed, pushed or deployed"; exit 0; fi
if [ "$n" != 0 ]; then
  bash "$WEBSITE_LIVE" deploy || fail "the deploy of the website failed (above)${pushed:+; the tours are committed, $pushed}"
  n=$(differs) || { echo "$n"; exit 1; }
  [ "$n" = 0 ] || fail "after the deploy the site still serves other files: $n, the first $(head -n 1 "$TMP/differs")"
  did="deployed"
fi
asked=0 same=0
while read -r sum path; do
  asked=$((asked + 1))
  [ "$(curl -s -m 20 -o "$TMP/public" -w '%{http_code}' "https://datapallas.com/$path")" = 200 ] || continue
  [ "$(sha1sum < "$TMP/public" | cut -c1-40)" = "$sum" ] || fail "the public address still answers another $path"
  same=$((same + 1))
done < <(grep '/tour\.json$' "$TMP/want")
echo "the public address: $same of $asked tours answered, each as committed"
echo "WEBSITE_TOURS PASS version=$V: ${pushed:+committed as $pushed, }${did:-nothing changed, the site has them}: the live site serves its $asked tours"
