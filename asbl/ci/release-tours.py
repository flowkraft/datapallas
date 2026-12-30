#!/usr/bin/env python3
"""The dashboard tours of a release, brought together in one folder: what the website shows as "Show Me How To Build It".

The full set of step 1 rebuilds every sample dashboard and records each one's tour beside its log, in <log>-tours/ (frend/reporting/
e2e/helpers/dashboard-demos/tour-shots.ts). The tours of one release can lie in several of these folders: the full set runs in
runners, each with its own log, and a test that was red there and passed alone since was recorded again by its re-run.

  release-tours.py <version> <commit> [<folder>]
      <commit> is the one made public. The tours go to <folder>, by default the release's kept files (release-keep.sh):
      <RELEASE_ARTIFACTS_DIR>/<version>-<commit, 8>/tours/, one set per release. A set that is there is complete, and is taken as it is.

Which run: the release record's full set of this version (release-state.sh, full-e2e/<version>), then the re-runs of its lane since
(release-rerun.sh's record), the newest recording of a tour counts. Which tours: the ones the commit has step files of (STEPS).
REFUSED, exit 1, nothing written, everything that is wrong named in the last line: a tour or one of its pictures is missing; a test
that records tours was red or skipped when it last ran; a tour was recorded on another commit and what tours show has changed since
(SHOWN: the dashboards, how they are built, the Canvas; a fix elsewhere in the product changes no tour).
What helps then: that test alone, bash asbl/ci/release-rerun.sh run <lane> --test "<file> :: <test>", and this again.

LOG_DIR, RELEASE_STATE_DIR, RELEASE_ARTIFACTS_DIR and RELEASE_RERUN_RECORD as in release-state.sh, release-keep.sh and release-rerun.sh.
Caller: asbl/ci/website-tours.sh. Test: asbl/ci/tests/test-release-tours.sh.
"""
import json
import os
import re
import shutil
import subprocess
import sys

LOG_DIR = os.environ.get("LOG_DIR") or "/var/kraft-internalsystems/logs/datapallas-ci"
STATE_DIR = os.environ.get("RELEASE_STATE_DIR") or os.path.join(LOG_DIR, "release-state")
ARTIFACTS_DIR = os.environ.get("RELEASE_ARTIFACTS_DIR") or os.path.join(LOG_DIR, "release-artifacts")
RERUN_RECORD = os.environ.get("RELEASE_RERUN_RECORD") or os.path.join(LOG_DIR, "release-reruns.tsv")
REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DEMOS = "frend/reporting/e2e/dashboard-demos/"
STEPS = DEMOS + "tours/steps/"
TEMPLATE = "asbl/src/main/external-resources/db-template/"
SHOWN = [DEMOS, TEMPLATE + "config/samples/", ":(glob)" + TEMPLATE + "_apps/flowkraft/agora/ui-startpage/*/explore-data/**"]
RECORDS_TOURS = re.compile(r"(^|/)canvas-dashboard-demos[^/]*\.spec\.ts$")


class Refused(Exception):
    pass


def git(*args):
    return subprocess.run(["git", "-C", REPO, *args], capture_output=True, text=True)


def fields(path, what):
    try:
        return dict(line.rstrip("\n").split("=", 1) for line in open(path, encoding="utf-8") if "=" in line)
    except OSError:
        raise Refused("%s (%s)" % (what, path))


def runs_of(version):
    """(commit, its test report, its folders of tours) of every run that counts, the oldest first."""
    choice = fields(os.path.join(STATE_DIR, "full-e2e", version), "no full set of %s in the release record" % version)
    lane, commit = choice.get("lane", ""), choice.get("ran_commit", "")
    verdict = fields(os.path.join(STATE_DIR, commit or "none", "step1.%s-full" % lane), "the full set of %s has not run" % version)
    try:
        log = open(verdict["log"], encoding="utf-8", errors="replace").read()
    except (KeyError, OSError):
        raise Refused("the log of %s's full set is gone (%s)" % (version, verdict.get("log")))
    # in several runners the lane's log names theirs; else it is the one log, which names its own report
    logs = re.findall(r"^E2E_RUNNER \d+ log=(\S+)\.log ", log, re.M) or re.findall(r" E2E_JSON_REPORT=(\S+)-playwright\.json$", log, re.M)
    runs = [(commit, verdict.get("report", ""), [path + "-tours" for path in logs])]
    since = verdict.get("run_time") or verdict["time"]
    if os.path.isfile(RERUN_RECORD):
        for line in open(RERUN_RECORD, encoding="utf-8"):
            time, part, test, on, _, _, report = line.rstrip("\n").split("\t")[:7]
            run = (on, report, [re.sub(r"playwright\.json$", "tours", report)])
            if part == lane and time > since and RECORDS_TOURS.search(test.split(" :: ")[0]) and run not in runs:
                runs.append(run)
    return runs


def tests_of(report):
    """{title: status} of the tests that record tours."""
    found = {}

    def walk(suite, file):
        file = suite.get("file") or file
        for spec in suite.get("specs", []):
            if RECORDS_TOURS.search(spec.get("file") or file):
                found[spec["title"]] = spec["tests"][-1]["status"]
        for child in suite.get("suites", []):
            walk(child, file)

    try:
        for suite in json.load(open(report, encoding="utf-8"))["suites"]:
            walk(suite, "")
    except (OSError, ValueError, KeyError) as e:
        raise Refused("the test report %s cannot be read (%s)" % (report, e))
    return found


def collect(version, commit, to):
    names = [os.path.basename(p)[:-len(".txt")] for p in git("ls-tree", "--name-only", commit, STEPS).stdout.split() if p.endswith(".txt")]
    if not names:
        raise Refused("%s has no step files of the tours (%s): which tours it has is not known" % (commit[:8], STEPS))
    status, recorded = {}, {}
    for on, report, folders in runs_of(version):
        status.update(tests_of(report))
        for folder in folders:
            for name in names:
                if os.path.isfile(os.path.join(folder, name, "tour.json")):
                    recorded[name] = (folder, on)

    wrong = ["no tour of %s" % name for name in names if name not in recorded]
    wrong += ["the test was %s: %s" % ("red" if s == "unexpected" else s, title) for title, s in status.items() if s not in ("expected", "flaky")]
    for on in sorted({on for _, on in recorded.values()} - {commit}):
        changed = git("diff", "--name-only", on, commit, "--", *SHOWN)
        if changed.returncode or changed.stdout:
            of = [name for name in names if recorded.get(name, ("", ""))[1] == on]
            wrong.append("recorded on %s, and what tours show has changed until %s (%s): %s"
                         % (on[:8], commit[:8], " ".join(changed.stdout.split()[:3]) or changed.stderr.strip(), " ".join(of)))
    part = to.rstrip("/") + ".part"
    shutil.rmtree(part, ignore_errors=True)
    os.makedirs(os.path.join(part, "pictures"))
    for name, (folder, _) in sorted(recorded.items()):
        os.mkdir(os.path.join(part, name))
        tour = shutil.copy(os.path.join(folder, name, "tour.json"), os.path.join(part, name))
        for picture in sorted(set(re.findall(r"/pictures/([0-9a-f]+\.webp)", open(tour, encoding="utf-8").read()))):
            try:
                shutil.copy(os.path.join(folder, "pictures", picture), os.path.join(part, "pictures"))
            except OSError:
                wrong.append("a picture of %s is missing: %s" % (name, picture))
    if wrong:
        shutil.rmtree(part)
        raise Refused("; ".join(wrong))
    os.rename(part, to)


def main():
    if len(sys.argv) not in (3, 4):
        print(__doc__)
        return 2
    version, commit = sys.argv[1:3]
    to = sys.argv[3] if len(sys.argv) == 4 else os.path.join(ARTIFACTS_DIR, "%s-%s" % (version, commit[:8]), "tours")
    try:
        if not os.path.isdir(to):
            collect(version, commit, to)
    except Refused as e:
        print("REFUSED  the tours of %s: %s" % (version, e))
        return 1
    pictures = [e.stat().st_size for e in os.scandir(os.path.join(to, "pictures"))]
    print("TOURS  %d of %s on %s, %d pictures, %d MB: %s"
          % (len(os.listdir(to)) - 1, version, commit[:8], len(pictures), sum(pictures) / 1e6, to))
    return 0


if __name__ == "__main__":
    sys.exit(main())
