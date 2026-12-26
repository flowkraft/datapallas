#!/bin/bash
# The SQL the product writes, run on all nine databases: GeneratedSqlAllVendorsTest with generatedSql.vendors=all. A part of
# step 1 of every release (release-state.sh, REQUIRED_STEP1: step1.sql-databases-full). Every `mvn test` runs it on SQLite and
# DuckDB only; the other seven need a container each, one after the other.
#
#   bash asbl/ci/dp-ci.sh sql-databases                  all nine, about 15 minutes
#   bash asbl/ci/dp-ci.sh sql-databases oracle db2       only these, to prove a fix; never counts for a release
#   DRY_RUN=yes ...                                      says what it would run, starts nothing
#
# WHICH COMMIT: RELEASE_PIN (a release's), else this checkout's when origin/main has nothing newer (a fix not pushed yet), else
# origin/main. Never what is not committed.
# HOW: `start` here runs the container dp-ci-sql-databases, detached; its log is <LOG_DIR>/<UTC>-sql-databases-<commit>.log.
# Inside it:
#   1. waits while a dp-ci run goes on: Oracle, Db2 and SQL Server want gigabytes, and an e2e run has its own databases;
#   2. takes the commit out of git into its own file system, with a copy of the Maven cache: the checkout, dp-dev and the
#      shared cache are not touched, and nothing is left when the container is gone;
#   3. installs bkend/common and bkend/reporting there and runs the test. It starts each database from the product's own
#      compose file, publishes no port, and takes it down with its volume before the next one;
#   4. the verdict: green only when Maven is green and every database asked for has its line with 0 failed everywhere.
# LOG LINES: SQL_DATABASES_COMMIT=, the test's own summary (one line per database, then "not asked, and why"),
# SQL_DATABASES_RESULT asked=9 green=9 [red=<names>], PIPELINE_RESULT=SUCCESS|FAILED.
# Callers: dp-ci.sh sql-databases, which asbl/ci/jenkins/release-step1.sh runs for E2E_TARGET=sql-databases (a release's round).
set -uo pipefail
case "${DRY_RUN:-no}" in no|0) DRY=no ;; *) DRY=yes ;; esac
ALL="sqlite duckdb postgres mysql mariadb sqlserver oracle db2 clickhouse"
NAME=dp-ci-sql-databases
NETWORK=generated-sql-vendors     # the compose override of the test names it
LOG_DIR="${LOG_DIR:-/var/kraft-internalsystems/logs/datapallas-ci}"
CI_IMAGE="${CI_IMAGE:-datapallas-ci}"
now() { date -u +%Y-%m-%dT%H:%M:%SZ; }

# verdict <log> <maven's exit code> <database>...: the RESULT line; 0 when every one asked for is green
verdict() {
  local log="$1" rc="$2" db line green=0 red=""; shift 2
  for db in "$@"; do
    # a database that never started has "1 failed" in its line; one with no line at all did not run either
    line=$(grep -aE "^$db +[0-9]+ hint checks, " "$log" | tail -1)
    if [ -n "$line" ] && ! grep -qE '(^|[^0-9])[1-9][0-9]* failed' <<< "$line"; then green=$((green + 1)); else red="$red${red:+,}$db"; fi
  done
  echo "SQL_DATABASES_RESULT asked=$# green=$green${red:+ red=$red} maven_rc=$rc"
  [ "$rc" = 0 ] && [ -z "$red" ]
}

case "${1:-}" in
  start)   # start <repo> [<database>...]
    repo="$2"; shift 2
    for db in "$@"; do case " $ALL " in *" $db "*) ;; *) echo "FAIL  no database '$db': $ALL"; exit 2 ;; esac; done
    [ "$#" -gt 0 ] || set -- $ALL
    if [ -n "${RELEASE_PIN:-}" ]; then sha="$RELEASE_PIN"
    else
      [ "$DRY" = yes ] || git -C "$repo" fetch -q origin || { echo "FAIL  could not fetch origin"; exit 2; }
      sha=HEAD; git -C "$repo" merge-base --is-ancestor origin/main HEAD || sha=origin/main
      [ -z "$(git -C "$repo" status --porcelain --untracked-files=no)" ] || echo "WARN  this checkout has changes that are not committed: they are not in this run"
    fi
    sha=$(git -C "$repo" rev-parse --short --verify "$sha^{commit}") || { echo "FAIL  no such commit"; exit 2; }
    git -C "$repo" cat-file -e "$sha:asbl/ci/sql-databases.sh" 2>/dev/null || { echo "FAIL  $sha has no asbl/ci/sql-databases.sh"; exit 2; }
    log="$LOG_DIR/$(date -u +%Y%m%dT%H%M%SZ)-sql-databases-$sha.log"
    if [ "$DRY" = yes ]; then
      echo "WOULD  run the generated SQL of $sha on $# database(s), one after the other: $* (container $NAME)"; exit 0
    fi
    [ -z "$(docker ps -q --filter "name=^$NAME\$")" ] || { echo "FAIL  $NAME runs already: docker logs, or $LOG_DIR/sql-databases-latest.log"; exit 2; }
    docker image inspect "$CI_IMAGE" >/dev/null 2>&1 || docker build -q -t "$CI_IMAGE" "$repo/asbl/ci" >/dev/null || { echo "FAIL  docker build $CI_IMAGE"; exit 1; }
    docker network inspect "$NETWORK" >/dev/null 2>&1 || docker network create "$NETWORK" >/dev/null || { echo "FAIL  docker network create $NETWORK"; exit 1; }
    mkdir -p "$LOG_DIR" && : > "$log" && ln -sfn "$log" "$LOG_DIR/sql-databases-latest.log"
    docker run -d --rm --name "$NAME" --network "$NETWORK" --memory 6g --memory-swap -1 --ulimit core=0 \
      -v /var/run/docker.sock:/var/run/docker.sock -v "$repo:/repo:ro" -v dp-ci-m2:/m2:ro -v "$LOG_DIR:$LOG_DIR" \
      "$CI_IMAGE" bash -c 'git config --global --add safe.directory "*"; git -C /repo show "$1:asbl/ci/sql-databases.sh" > /run.sh && exec bash /run.sh inside "$@"' _ "$sha" "$log" "$@" >/dev/null ||
      { echo "FAIL  docker run $NAME"; exit 1; }
    echo "STARTED  $NAME  commit=$sha  databases: $*"
    echo "log:     $log   (also $LOG_DIR/sql-databases-latest.log)"
    echo "stop:    docker stop $NAME" ;;
  inside)  # inside <commit> <log> <database>...
    sha="$2" log="$3"; shift 3
    exec >> "$log" 2>&1
    echo "PIPELINE_START $(now)  task=sql-databases  commit=$sha"
    echo "SQL_DATABASES_COMMIT=$sha"
    # whatever ends this container, no database of it stays
    down() { docker ps -aq --filter "label=com.docker.compose.project=$NETWORK" | xargs -r docker rm -fv >/dev/null 2>&1; }
    trap 'kill $(jobs -p) 2>/dev/null; down; echo "PIPELINE_RESULT=FAILED  $(now) stopped"; exit 1' TERM INT
    said=""
    while [ -n "$(docker ps -q --filter 'name=^dp-ci$')" ]; do
      [ -n "$said" ] || { echo "waiting: a dp-ci run goes on"; said=1; }
      sleep 20 & wait $!
    done
    mkdir -p /x && git -C /repo archive "$sha" pom.xml bkend xtra-tools/bild asbl/src/main/external-resources frend/reporting/e2e/_resources | tar -x -C /x &&
      cp -a /m2/. /root/.m2/ || { echo "FAIL  the copy of $sha"; echo "PIPELINE_RESULT=FAILED  $(now)"; exit 1; }
    rc=0
    for module in common reporting; do
      (cd "/x/bkend/$module" && mvn -B -q install -DskipTests) || { rc=1; echo "FAIL  mvn install bkend/$module"; break; }
    done
    if [ "$rc" = 0 ]; then
      cd /x/bkend/server || exit 1
      mvn -B test -Dtest=GeneratedSqlAllVendorsTest "-DgeneratedSql.vendors=$(IFS=,; echo "$*")" & wait $!; rc=$?
    fi
    down
    if verdict "$log" "$rc" "$@"; then echo "PIPELINE_RESULT=SUCCESS  $(now)"; else echo "PIPELINE_RESULT=FAILED  $(now)"; exit 1; fi ;;
  verdict) shift; verdict "$@" ;;   # for the tests: <log> <maven's exit code> <database>...
  *) sed -n '2,8p' "$0"; exit 2 ;;
esac
