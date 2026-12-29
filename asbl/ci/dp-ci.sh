#!/bin/bash
# =============================================================================
# DataPallas CI on the Linux host (internalsystems), run from anywhere:  bash asbl/ci/dp-ci.sh <subcommand> [args]
#
# THE MAP: each subcommand on one line, with the Jenkins job that runs it (folder datapallas; each job's own description
# and asbl/ci/jenkins/jenkins.md say when to use which). The details of each follow below the release order.
#   build                                  the full build of the checkout as it is: by hand only (the jobs use build-if-needed)
#   build-if-needed                        origin/main, then `build` only when it is not built yet: dp-ci-release-step1-e2e-prerelease,
#                                          dp-ci-release-step2-release-docker
#   e2e                                    the real e2e (web, electron-linux, docker-server): dp-ci-release-step1-e2e-prerelease
#   e2e-loop                               the fix-and-retry loop, one spec file: dp-ci-e2e-nightly-or-by-hand (by hand)
#   junit                                  the Java unit tests: dp-ci-dev-junit
#   sql-databases [<database>...]          the SQL the product writes, on all nine databases or only on these: a part of step 1
#                                          of every release (asbl/ci/jenkins/release-orchestrator.sh), and by hand
#   quality [--without <step>] [<step>...] Argus, the quality page (argus/), never gating: by hand only (no job runs it)
#   dev [--live | --pinned <sha> | --refresh-content [--pinned]]
#                                          the dev web server: dp-ci-dev-server (start, stop; --refresh-content by hand)
#   publish-demo-datapallas.com <TAG> [--reset]
#                                          any image to demo.datapallas.com, by hand only: no job runs it (a release's
#                                          public demo is installed by dp-ci-release-step4-demo-public)
#   prereq <check...>                      what a job needs, checked in seconds: every heavy job runs it first
#   win e2e | docker-e2e | server-e2e      the Windows VM's e2e targets windows-vm-electron, windows-vm-docker, windows-vm-server:
#                                          dp-ci-release-step1-e2e-prerelease (docker-e2e also dp-ci-release-step2-release-docker)
#   win release                            the Windows release, MODE=rehearsal|public: dp-ci-release-step3-release-windows-vm
#   win prereq e2e|docker-e2e|server-e2e|release
#                                          a Windows lane's checks, in seconds: the lanes and the release jobs run them first
#   win sync | win prepare                 the VM's checkout to origin/main | that, plus its package rebuilt when stale: by hand
#                                          (every Windows lane syncs first; windows-vm-electron also prepares)
#   win package | package-pull             a release round with more VMs: a VM's e2e package copied from the pack's instead of
#                                          built again | the copy made on the pack's VM (asbl/ci/jenkins/release-orchestrator.sh)
#   win check | ssh | ps | run | poll | stop
#                                          the VM itself: does it answer, a command, a PowerShell script, a task on its desktop:
#                                          by hand
# The release jobs of steps 0, 2 and 4 run scripts of their own (asbl/ci/jenkins/release-set-version.sh, release-docker.sh,
# release-demos.sh), which call the subcommands above; the release record is asbl/ci/release-state.sh.
#
# THE RELEASE, in order (asbl/ci/jenkins/jenkins.md, "The release, in order"): Jenkins jobs, on origin/main.
#   0 dp-ci-release-step0-set-version           asbl/ci/jenkins/release-set-version.sh: a bigger version written into the version
#                                               files (asbl/ci/set-version.sh), one commit pushed to main; left as it is, nothing
#   1 dp-ci-release-step1-e2e-prerelease        `e2e` / `win ...` per target; every lane green on one commit, recorded (the
#                                               full set on the release's full lane, web or docker-server, alternated:
#                                               asbl/ci/release-state.sh full-lane; the sign-in file; `sql-databases`)
#   2 dp-ci-release-step2-release-docker        asbl/ci/jenkins/release-docker.sh. MODE=rehearsal: build once here, prove (the
#                                               light set on the build's zip and image on Linux and in the VM's Docker
#                                               Desktop, no registry), then upload (UPLOAD=yes: :<version> and the zip staged in
#                                               rehearsal/). MODE=public (UPLOAD=yes): a passed rehearsal copied to newest/ and
#                                               :latest (owner only)
#   3 dp-ci-release-step3-release-windows-vm    `win release`, the same two modes and UPLOAD for the Windows files: pack,
#                                               prove (the server light set on the pack's datapallas-server.zip, the electron
#                                               light set, the Robot UAT), upload (2 and 3 in either order, never at once as
#                                               jobs: one VM; the one-press job runs them together, one VM part at a time;
#                                               the two public runs one after the other)
#   4 dp-ci-release-step4-demo-public           asbl/ci/jenkins/release-demos.sh: demo.datapallas.com installs the release
# Steps 2 and 3 start with their channel's version gate (asbl/ci/release-state.sh version-check docker|windows: settings.xml
# against that channel's released version; the same = nothing to release, green, naming step 0) and refuse unless step 1
# is green on the commit they rehearse (REFUSED, naming step 1). Each channel is released on its own. MODE=public never
# copies anything that did not pass: with no passed rehearsal of the version it rehearses first. UPLOAD=no (the default
# of both) builds and proves and uploads nothing, printing each command it skips; MODE=public refuses it.
#
# THE DETAILS. Variables come from the environment; [x] is the default.
#
#   bash asbl/ci/dp-ci.sh build
#       Compile (no unit tests), assemble the packages (asbl/dist), tag the Docker image flowkraft/datapallas-server:
#       <version>-<commit>, scan it with Trivy (<log>-trivy/trivy.json); from the checkout as it is. About 40 min. Writes the
#       package stamp (asbl/target/package/.built-from), so an e2e right after it does not rebuild the package.
#
#   bash asbl/ci/dp-ci.sh build-if-needed
#       This checkout on origin/main (a fast-forward, never a reset), then `build` only when the newest successful build is
#       not of this commit, its image and datapallas-server-docker.zip still here; ends with BUILD_TAG=<version>-<commit>. The jobs that
#       install what `build` makes run it first themselves. DRY_RUN=1 [0] = only say whether a build is needed. One build
#       per commit: a second one asking while the first builds waits for that build, then builds nothing (build-once.sh).
#
#   E2E_SPEC=<regex> E2E_GREP=<regex> bash asbl/ci/dp-ci.sh e2e
#       The REAL e2e, the release check, through the SAME gulp flow as `npm run custom:start-server-and-e2e-web`, on this
#       checkout put on origin/main first (a fast-forward: local changes to tracked files stop the run, commits not pushed
#       yet are tested as they are). The NoExe package (asbl/target/package/verified-db-noexe, which the testground is
#       copied from: _apps, db-template, config) must be built from THIS commit: it is rebuilt first when its stamp says
#       otherwise (= asbl/pack-prepare-for-e2e.bat: Maven, then NoExeAssembler builds the whole project again WITH its
#       JUnit suite; no image; 25 min on 2026-12-13), except where a targeted run's shortcut allows less
#       (E2E_TARGETED_RUN_PACKAGE_SHORTCUT below). E2E_PACKAGE does not apply here.
#       E2E_SPEC   a regex on the spec file's path; anchor it for one file, e.g. E2E_SPEC='/variables\.spec\.ts$'.
#                  E2E_SPEC=light (E2E_GREP empty) = the light set, asbl/ci/light-set.txt (the Docker release's Linux proof).
#       E2E_GREP   a regex on the test titles. Both empty = the full suite without auth-authorization-server (it changes
#                  accounts and roles later specs use) and let-me-update-migrate-configuration (Electron only), which run
#                  on their own; either set = a targeted run.
#       E2E_TARGET [web] | electron-linux (electron is the same) | docker-server. docker-server tests what
#                  datapallas-server-docker.zip ships: the bundle unpacked fresh into frend/reporting/testground/docker-server
#                  and started with the image of the last successful `build`; it never builds or pulls, and aborts unless the
#                  running container uses exactly that image (DOCKER_SERVER_IMAGE=<tag> <id> in the log).
#       E2E_MODE   [dev] | production-packaged (frend/reporting/e2e/utils/paths.ts). dev: each test's clean state comes from
#                  the build tree's verified-db-noexe package. production-packaged: the shipped zip, unzipped and started as a
#                  user does; an untouched copy of the installation is kept right after the unzip (<folder>-pristine) and
#                  each test's clean state comes from it, so no verified-db-noexe is needed. On docker-server here, and on win
#                  docker-e2e and server-e2e; web and electron-linux test the dev tree and refuse it.
#       E2E_DOCKER_FROM_URL=<zip url>  (a staged Docker release, by hand): that bundle downloaded instead, its image pulled,
#                  the running digest = the one the rehearsal pushed (release record), then the self-host page's
#                  one-command `docker run`. By hand only since the Docker release proves before it uploads (it uses
#                  the build's own zip and image, below): it checks a staged download as a user gets it.
#       E2E_DOCKER_ONE_COMMAND=yes [no]  (docker-server, the Docker release's Linux proof): after the tests, the self-host
#                  page's one-command `docker run` of the image the bundle ran, as E2E_DOCKER_FROM_URL does.
#       E2E_RETRIES how often a failed test runs again: [empty = 2 for the full suite, 0 for a targeted run]. The Windows
#                  lanes have their own: windows-vm-electron full 1, the light set of windows-vm-electron (E2E_SPEC=light),
#                  windows-vm-docker and windows-vm-server 1, targeted 0.
#       E2E_TIMEOUT_SECS the whole run's limit: [259200 = 72 h for the full suite, 72000 = 20 h for a targeted run].
#       Stuck tests cost minutes, not hours (0 switches one off): E2E_MAX_WAIT_MS [40 min per wait], E2E_MAX_TEST_MS
#                  [90 min per test], E2E_ACTION_TIMEOUT_MS [5 min per click], E2E_CLEAN_STATE_ATTEMPTS [60],
#                  E2E_FAILFAST [1], E2E_START_EVIDENCE_MS [5 min], E2E_STALL_MS [10 min], E2E_REPEAT_EACH [1],
#                  E2E_SLOW_MO [0 ms; 750 = watch it in slow motion].
#       E2E_AGENTS_SETUP_MS [the tests' own 5 min; the Windows VM lanes 20 min]: the Agora's wait for its agents.
#       E2E_ROTATION_DATE [today, UTC], YYYY-MM-DD: whose day's vendor and app rotation to run, e.g. a failed run's.
#       E2E_LICENSE_INSTANCE_ID [dp-ci-linux-e2e; the VM: dp-ci-win-e2e]: one licence-server instance for all CI runs, so
#                  an interrupted run cannot leave activations of the test key behind.
#       E2E_CHROMIUM_EXECUTABLE [the image's Chrome for Testing 138 = Electron 37's Chromium; bundled = Playwright's
#                  Chromium 120]. DEBUG is passed through (DEBUG=pw:browser prints the browser's own stderr).
#       E2E_DD_SCREENSHOTS=1 [off]: the dashboard-demo specs also take the "How it was built" pictures, written into the
#                  docs site's public/images/docs (DOCS_SITE [<all-repos>/src/company-biz/flowkraft/www/reportburster.com]).
#       E2E_TARGETED_RUN_PACKAGE_SHORTCUT [yes] | no  a targeted run (E2E_SPEC or E2E_GREP set) whose package is of an
#                  earlier commit asks the release's rule (asbl/ci/reuse-or-rebuild.sh) before the full rebuild: nothing
#                  the package ships changed = it runs on the package as it is; only plain db-template files changed =
#                  they are copied in, as e2e-loop's E2E_PACKAGE=package-rsync-simple-file-changes does; anything else =
#                  the full rebuild. Seconds instead of 25 min. The line E2E_PACKAGE_SHORTCUT mode=as-is|copied-plain-files
#                  built_from=<commit> commit_under_test=<commit> files_copied=<n> says which package ran; a "package:" line
#                  says why when it is not taken. Never for the runs a release counts (the full set, the light set, the
#                  sign-in file, RELEASE_PIN, E2E_REUSE_BUILD, a runner, release-rerun.sh's re-runs, which set it to no).
#                  no = every stale package rebuilt in full, as before 2026-12-13. prepare_package's
#                  targeted_run_package_shortcut has the details.
#       E2E_REUSE_BUILD="<parts>" [empty]  a re-run between the two executions of steps 2 and 3, set only by
#                  asbl/ci/release-rerun.sh: for each part named (e2e-package, image-and-zips), where a lane wants a build of
#                  exactly the commit under test (the e2e package's stamp, the image's tag, the same on the VM: reuse_build_ok),
#                  a build of an earlier commit is used when asbl/ci/reuse-or-rebuild.sh says nothing that part ships changed
#                  since; otherwise the lane stops and builds nothing. A part not named, and empty: the exact commit, as always.
#       E2E_KEPT_BUILD=<artifacts folder> [empty]  with image-and-zips in E2E_REUSE_BUILD: the docker-server lane and win
#                  docker-e2e install that execution's kept image and datapallas-server-docker.zip (asbl/ci/release-keep.sh)
#                  instead of the newest build's (kept_build_tag). Empty = the newest successful build, as always.
#       E2E_BUILD_IMAGE_FILE=<file> [empty]  the build's image as `docker save` wrote it, set by
#                  asbl/ci/jenkins/release-docker.sh (its part folder's copy): docker-server loads the image back from it
#                  when this host's daemon lost it, and win docker-e2e copies it to the VM from it instead of the daemon
#                  (image_back_from_file, image_file_id). Empty = the daemon only, as always.
#       E2E_AGORA_IDS="<ref>@<image id> ..." and E2E_AGORA_IMAGES_FILE=<file> [empty]  the Agora's images step 2 built and
#                  recorded (asbl/ci/release-agora-images.sh ids, and the file it saved them in), set by
#                  asbl/ci/jenkins/release-docker.sh for its Windows proof: win docker-e2e copies exactly them to the VM and
#                  builds none there (win_agora_images_load). With E2E_KEPT_BUILD, the kept datapallas-agora-images.tar is
#                  used the same way. Empty = a test run: the VM builds the Agora's from the sources when they changed.
#       E2E_AGORA_FROM_DOCKER_HUB=yes [empty]  the Windows lanes build none of the Agora's images on the VM
#                  (win_app_images_drop says WIN_APP_IMAGE_NOT_BUILT for each missing one): the app's first start pulls
#                  flowkraft/datapallas-agora:<version>-<short> from Docker Hub, as a user's does. By hand, after an upload,
#                  with the VM's Agora images removed first (the first-time Windows user check). Empty = built from the
#                  sources when missing or changed, as always.
#       RELEASE_PIN=<commit> [empty]  an execution of steps 2 and 3 pinned to one commit, set only by
#                  asbl/ci/jenkins/release-orchestrator.sh: every lane, build and pack puts this checkout and the VM's on that
#                  commit (the same fast-forward, then exactly on it: sync_host_repo, win_sync_repo), not on origin/main, so
#                  main may move during the execution. Empty = origin/main, as always.
#                  A build under RELEASE_PIN is a release's build, and clean (RELEASE_CLEAN_BUILD below).
#       RELEASE_CLEAN_BUILD=yes [empty]  `build` makes the release's images clean: the server image's base images pulled
#                  fresh before DockerAssembler's `docker build --no-cache` (release_base_images_pull), the Agora's images
#                  built with `docker compose build --pull --no-cache`, and the build's log says BUILD_CLEAN=yes. Set by
#                  itself for a build under RELEASE_PIN (every part of a release round), or by hand. The owner, 2026-12-10:
#                  "a release must always be generated from clean scratch not from cached docker images"; 2026-11-03:
#                  "there I do want to have a clean build to be 10000% sure I ship the latest". Test runs keep the cache
#                  (owner, 2026-11-01: rebuild only when the inputs changed). Under RELEASE_PIN, build-if-needed counts only
#                  a build whose log says BUILD_CLEAN=yes, so a release never ships a test run's build of its commit.
#       Ends with one parsable line: E2E_RESULT mode=... passed=N failed=N ... exit=N. Watch a run: bash asbl/ci/e2e-watch.sh.
#       Host firewall: an e2e run opens two ufw rules tagged dp-ci-e2e (host -> Docker networks, containers -> DataPallas
#       on 9090), because ufw denies both by default; a detached watcher removes them when dp-ci is gone, however the run
#       ended. Check: ufw status | grep -c dp-ci-e2e
#       IN A RUNNER (a Docker engine of its own, asbl/ci/e2e-runners.sh run <n>, which sets these; never by hand):
#       E2E_RUNNER=<1-5>, DOCKER_HOST=unix://<socket folder>/<n>/docker.sock (that runner's engine; anything else is
#       refused), E2E_RUNNER_LOG_DIR (its own log folder: its logs, its build log copy, its app image records) and
#       E2E_RUNNER_FILES (a regex: its share of the full set; the full set's two exclusions still apply, the mode stays
#       full). This script then runs from the runner's own copy of the checkout, and only differs where an engine of its
#       own must: no ufw rule (the runner's networks are not under this host's ufw), no dp-dev stop or start (dp-dev is
#       on this host's engine), the CI image copied in, never built, and an app image kept when its key record in that
#       log folder is the sources' key (a loaded image has no build cache). Only `e2e` runs in a runner.
#
#   E2E_SPEC=<regex> E2E_GREP=<regex> [E2E_PACKAGE=<mode>] bash asbl/ci/dp-ci.sh e2e-loop
#       The fix-and-retry LOOP: the same run as `e2e`, targeted (E2E_SPEC or E2E_GREP is required), on E2E_TARGET [web] or
#       electron-linux, on this checkout put on origin/main first as for `e2e`, and it NEVER rebuilds the package (only
#       builds one when there is none, about 30 min). The jars and the UI are built from the tree on every run; the package supplies the content
#       (db-template, config, samples, scripts). E2E_PACKAGE says what happens to it:
#         [package-reuse-as-is]              run on the package exactly as it stands (a fix to specs, helpers, Java, the UI). Instant.
#         package-rsync-simple-file-changes  copy the plain db-template files changed since the package was built (commits;
#                                            untracked files are left out, as the packers leave them) into the package and the testground; stops with "use
#                                            package-repackage" when one of them is not a verbatim copy (generated, transformed
#                                            or named by the assembler). Seconds.
#         package-repackage                  package the content again on the jars already built
#                                            (AssemblerTest#refreshContentForE2E), about 3.5 min. Not a full rebuild: that is
#                                            `dp-ci.sh build` (about 40 min).
#       The old values reuse and content are refused, naming the new one. The log names the package it ran on: an
#       `E2E_PACKAGE mode=... built_from=... commit_under_test=... files_copied=<n>` line. The loop also serves the Agora
#       start page from the `ui-startpage` sources (`next dev`, the Dockerfile's devserver stage, image
#       datapallas-agora-fe:dev; line AGORA_FROM_SOURCES=<path>): a Canvas change needs no image build. `e2e` keeps the
#       production image. Every variable of `e2e` above applies (E2E_RETRIES: 0, a targeted run).
#
#   JUNIT_MODULE=<bkend/common|bkend/reporting|bkend/server|asbl> JUNIT_TEST=<surefire -Dtest pattern> bash asbl/ci/dp-ci.sh junit
#       The Java unit tests of the checkout as it is: one class or pattern (e.g. 'Jasper*Test', 'ReportsServiceTest#method');
#       JUNIT_TEST [empty = every test of the module]; JUNIT_MODULE [empty = the three bkend modules]. One class 1-4 min, all
#       about 24 min. asbl only with JUNIT_TEST: its AssemblerTest holds the four full packs, and its target/ (the package) is
#       kept.
#       The website's docs pages are checked too, here and by `build` (bkend/server's DocsPagesTest): a run without the
#       website is refused (DOCS_SITE [<all-repos>/src/company-biz/flowkraft/www/reportburster.com]). DOCS_WRITE=1 with
#       JUNIT_TEST=DocsPagesTest, after a live example's text has changed: writes what the examples draw from.
#
#   bash asbl/ci/dp-ci.sh quality [--without <step>] [<step>...]
#       Argus (argus/README.md), the quality page: `npm run all` in argus/, in the CI container, with these arguments as
#       they are (`--without junit`: no unit tests; step names: only those steps; the same on a laptop). It compiles the
#       Java modules without their tests, runs their unit tests (JaCoCo's coverage), the API contracts' tests and the
#       quality tools (lint, bug finder, format check, complexity, docs) one after the other, and writes its page,
#       argus/target/argus-report/index.html in this checkout. Never gating: a tool or test that fails is recorded and
#       the run goes on. Ends with one parsable line:
#       ARGUS_RESULT parts=N ok=N failed=N <tool>/<part>=<ok|rcN>[:<count>] ... exit=0
#
#   bash asbl/ci/dp-ci.sh dev [--live | --pinned <sha> | --refresh-content [--pinned]]
#       --live [the default]: the dev web server (`npm run custom:start-server-and-ui-web`) in frend/reporting/testground/e2e,
#       from this checkout as it is saved, hot-reloading, in container datapallas-dev: https://dp-dev-live.bkstg.flowkraft.com
#       (https://dp-dev.bkstg.flowkraft.com is an alias). It also runs the Agora as `next dev` from its sources, hot-reloading,
#       in the app's own container datapallas-agora-fe (Letta Code, the key-proxy, the voice keys: the agents work there):
#       https://dp-dev-agora.bkstg.flowkraft.com. build, e2e and junit stop it while they run (they rebuild the backend and
#       reset testground/e2e) and start it again when they end.
#       --pinned <sha>: a separate clone parked at that commit (asbl/ci/dp-dev-pinned.sh), so a test session cannot move;
#       <sha> must be a commit this checkout has; no hot reload; container datapallas-pinned: https://dp-dev-pinned.bkstg.flowkraft.com.
#       --refresh-content [--pinned]: content is served from a copy of the package. In --live an edited db-template file
#       that the site already has is mirrored onto it at once (dev-watch-content); a new sample or dataset is not, and a
#       pinned site mirrors nothing: this packages the content again on the built jars (about 3 min) and copies it in.
#       A private dev site of one agent: DP_DEV_CONTAINER, DP_DEV_URL, DP_DEV_M2, DP_AGORA_URL (below, next to DEV_URL).
#       Log <LOG_DIR>/dev-latest.log; stop: docker stop datapallas-dev (datapallas-pinned).
#
#   bash asbl/ci/dp-ci.sh publish-demo-datapallas.com <TAG> [--reset]
#       ON DEMAND, owner only: https://demo.datapallas.com runs flowkraft/datapallas-server:<TAG> (a build's
#       <version>-<commit> tag). Prints tag, image, commit, dirty flag, the last full e2e result and what runs now; then
#       .env + docker compose up -d + smoke test (SMOKE_TIMEOUT_SECS [300]), rollback when the smoke test fails.
#       DRY_RUN=1 = print only; FORCE=1 = allow a -dirty image. PUBLISH_TARGET_ENV=<file> replaces the target settings
#       (tests use a throwaway target). By hand only, no job runs this: a release is installed on
#       demo.datapallas.com by dp-ci-release-step4-demo-public (asbl/ci/demo-public/install-release.sh). Target settings:
#       the root-only file /var/kraft-internalsystems/config/datapallas-ci/demo-datapallas-com.env (TARGET_HOST local or
#       an ssh host, TARGET_COMPOSE_DIR, TARGET_DATA_DIR, TARGET_APP, TARGET_URL). --reset wipes the site's data folder and
#       starts it again from the image defaults. When that file has DEMO_SITE_ENV (the website's settings file), a publish
#       ends with asbl/ci/demo-links.sh --target <file>: three share links, the tour button, the website told.
#
#   bash asbl/ci/dp-ci.sh prereq <check...>
#       What a job needs, checked in seconds before anything slow; the checks only read. One line per check, OK <what> or
#       MISSING <what>: <what to do> (NOT CHECKED when it needs one listed MISSING), then PREREQUISITES OK (exit 0) or
#       PREREQUISITES MISSING (<n>): nothing was started ... (exit 1). Checks: docker (this host's engine), vm (the VM's
#       settings and an answer over SSH), vm-docker (its Docker Desktop), vm-java (Java 17 on its PATH as the registry has
#       it), vm-mvn (Maven on that PATH), vm-free (no other Windows run), publish-target
#       publish-demo-datapallas.com (its settings and docker-compose.yml). Every Linux task checks docker itself first
#       (not a dry build-if-needed, which starts nothing), and each Windows lane its own set at its top.
#
#   bash asbl/ci/dp-ci.sh light-set [<lane>...]
#       The light set (asbl/ci/light-set.txt) as each lane runs it, printed, nothing started: its entries, then the
#       E2E_SPEC and E2E_GREP it hands to Playwright. Lanes: docker-server, windows-vm-docker, windows-vm-server,
#       windows-vm-electron [all four]. A bad entry is a FAIL line and exit 2, as the lane itself would stop.
#
#   bash asbl/ci/dp-ci.sh win <subcommand>
#       The Windows VM (win10-dev). Runs ON THE HOST, not in a container: it drives the VM over SSH with root's key and
#       does not touch this repo, dp-dev or the firewall (the host reaches the VM without a ufw rule). The VM's settings:
#       WIN_CI_CONF [/var/kraft-internalsystems/config/datapallas-ci/win-ci.env], root only (mode 600), with WIN_HOST,
#       WIN_USER, WIN_SSH_KEY, WIN_KNOWN_HOSTS and WIN_REPO (the VM's checkout; the e2e and release lanes need it); the
#       environment may set them instead. Never print that file.
#       WIN_VM [a] picks the VM (RELEASE_WINDOWS_VMS in the machines file, asbl/ci/release-machines.sh): a is win10-dev,
#       win-ci.env alone; another VM <name> reads win-ci.env, then its own WIN_VM_CONF_DIR/win-ci-<name>.env [/root],
#       root only, of which only WIN_HOST counts (the same account, key and checkout path). Each VM has its own pid file
#       (asbl/ci/win-vm.sh): one Windows run per VM at a time.
#       check                   the VM answers and the PowerShell quoting path is intact.
#       ssh <words...>          a command through cmd.exe (quote-free commands only).
#       ps < script.ps1         a PowerShell script from stdin, sent as -EncodedCommand, so nothing in it needs escaping:
#                               use it for anything real.
#       run <step> <dir> <command...> | poll <step> [offset] | stop <step>
#                               a command on the VM's desktop session as a scheduled task, waited for | its log | stopped.
#                               WIN_RUN_TIMEOUT caps it [3 h], WIN_RUN_STALL stops it after that long with no log growth
#                               [20 min]; the lanes set their own (below).
#       sync | prepare          the VM's checkout fast-forwarded to origin/main (stops on local changes) | that, then its
#                               package rebuilt with asbl/pack-prepare-for-e2e.bat unless it was built from that commit.
#       package                 a release round's part windows-package-<vm> (more VMs): sync, then the VM's package from
#                               the pack's (WIN_PACKAGE_ARCHIVE, once its record <archive>.sha256 is there), checked by its
#                               sha256 and its file count and stamped last; nothing when the stamp is the commit's already;
#                               its own prepare (as `prepare`) when no copy can be made (<archive>.none, WIN_PACKAGE_PULL_RC
#                               ended without a record) or the copy failed. WIN_PACKAGE_WAIT_SECS [32400], WIN_PACKAGE_POLL [30].
#       package-pull <archive> <commit> <ticks>
#                               the round's part windows-package-from-pack, on the pack's VM while it packs: once this pack's
#                               asbl\pack-datapallas.log (written after <ticks> on the VM's clock: the pack's
#                               WIN_PACK_LOG_SINCE= line) holds 'FINISHED Assembler:NoExeAssembler' and the checks of the
#                               pack's own stamp hold, verified-db-noexe as one tar archive brought to <archive> on this host
#                               (sha256 checked) with its record <archive>.sha256; else <archive>.none with why, exit 1.
#                               WIN_PACKAGE_PACK_RC (the pack part's exit code file: it ended), WIN_PACKAGE_WAIT_SECS [28800],
#                               WIN_PACKAGE_POLL [60].
#       package-ready <commit> <ticks> | package-archive <archive> | package-put <archive>
#                               by hand: one look (YES, WAIT <why>, NO <why>) | the VM's package archived to this host, only
#                               when its stamp is its checkout's commit | an archive and its record put on the VM, which must
#                               be on the record's commit, its stamp written last.
#       e2e                     windows-vm-electron: the desktop app on the VM, E2E_SPEC/E2E_GREP as in `e2e` (on Windows the
#                               path has backslashes: write the separator as [\\/]); both empty = the full suite without
#                               auth-authorization-server and the files of asbl/ci/electron-full-set-leaves-out.txt
#                               (cube-stories, dashboard-demos: a share link in a plain browser, no app); E2E_SPEC=light = the
#                               light set (asbl/ci/light-set.txt), what a release needs of this lane.
#                               Caps: WIN_RUN_TIMEOUT [full 64 h, targeted 3 h; win-ci.env sets 6 h for targeted runs],
#                               WIN_RUN_STALL [full 105 min, targeted 80 min].
#                               E2E_MODE=production-packaged: datapallas.zip of the pack kept in RELEASE_KEPT=<artifacts
#                               folder>, unzipped, and its DataPallas.exe started by the tests as a user starts it; no
#                               prepare, no gulp, no Maven - see win_desktop_packaged_e2e.
#       docker-e2e              windows-vm-docker: DataPallas Server in the VM's Docker Desktop, from datapallas-server-docker.zip
#                               as the self-host page installs it, with the image `build` made from the VM's commit copied
#                               over and loaded, no registry (also the Docker release's Windows proof); with
#                               E2E_DOCKER_FROM_URL, a staged download instead, by hand, as in `e2e`.
#       server-e2e              windows-vm-server: DataPallas Server on the VM's own Java 17, from datapallas-server.zip as the
#                               installation page installs it (startServer.bat): the pack's, kept (RELEASE_KEPT=<artifacts
#                               folder>) or made again first (REBUILD_PACK=yes, then kept for the re-runs after it:
#                               win_keep_rerun_pack), never this host's (`build` makes none) - see win_server_e2e.
#                               Both server lanes take E2E_MODE as in `e2e`, and run the light set (asbl/ci/light-set.txt) when
#                               E2E_SPEC and E2E_GREP are empty, or with E2E_SPEC=light. Caps: WIN_RUN_TIMEOUT [the light set LIGHT_SET_CAP_SERVER_LANES,
#                               a targeted run 3 h], WIN_RUN_STALL [80 min].
#       release                 the Windows release's files (MODE=rehearsal|public, UPLOAD=no|yes, DRY_RUN=no|yes): pack-datapallas.bat once
#                               (RELEASE_PACK_TIMEOUT [28800 = 8 h]), the server light set on its datapallas-server.zip, the
#                               Electron light set, the Robot UAT on its very files (RELEASE_ROBOT_TIMEOUT
#                               [21600 = 6 h]), then, UPLOAD=yes, datapallas.zip, datapallas-server.zip and datapallas-src.zip
#                               staged in rehearsal/<version>-<commit>/; MODE=public copies a passed rehearsal to newest/ - see
#                               win_release. WIN_RELEASE_HALF=pack|after-pack [empty = the whole]: the two halves the
#                               orchestrator runs around step 2's Windows Docker proof on one VM; with more VMs, after the
#                               pack, each lane alone on its VM (server-light, electron-light, robot), then verdict.
#       robot                   the Robot UAT again on a kept pack, between the two executions (asbl/ci/release-rerun.sh runs
#                               it through asbl/ci/jenkins/win-e2e.sh robot): the VM on origin/main, the kept zips of
#                               RELEASE_KEPT (an artifacts folder, asbl/ci/release-keep.sh) put back in its asbl\dist, then
#                               run-tests.bat, every suite or only ROBOT_TEST (its --test). REBUILD_PACK=yes: pack-datapallas.bat
#                               first, and the suites on that new pack, which is kept for the re-runs after it
#                               (win_keep_rerun_pack). Uploads and records nothing - see win_robot_rerun.
#       ready [docker]          the VM made ready, as every Windows run above starts, no person needed (win_vm_ready): Docker
#                               Desktop restarted when it does not answer; its disk file shrunk when much of it is empty (images
#                               and volumes compared before and after); WSL's crash dumps off in .wslconfig; Windows' 3-day
#                               boot optimization of C: off (VMs a b c d); then exit 2 when C:
#                               is still too full, with what fills it (3: an image or a volume gone). docker = only the restart.
#                               Nothing is touched while a run uses the VM, or with DRY_RUN=yes.
#       prereq e2e|docker-e2e|server-e2e|release
#                               `ready`, then that lane's checks (prereq above): e2e = vm vm-docker vm-java vm-mvn vm-free;
#                               docker-e2e = vm vm-docker docker vm-free; server-e2e = vm vm-docker vm-java vm-free; release = vm vm-free.
#       The e2e lanes are started by asbl/ci/jenkins/win-e2e.sh (a detached driver; the tests run on the VM as a scheduled
#       task). Each lane marks its parts START/END with the time they took (asbl/ci/marks.sh): grep -aE '^######## ' <log>.
#
# Internal, set by this script or its callers, not by hand: LOG_DIR, WIN_E2E_LOG, WIN_RUN_ENV, WIN_RUN_WATCH, WIN_RUN_BARE,
# WIN_RUN_EVERY, WIN_SCP_EXTRA, WIN_CONNECT_TIMEOUT, WIN_HOST_KEY_CHECKING, DEV_MODE, PINNED_SHA, PUBLISH_TAG, PUBLISH_RESET,
# PUBLISH_SETTINGS_FILE, TARGET_*, RESTART_DEV, TEST_LICENSE_KEY, DATAPALLAS_TEST_EMAIL_SERVER_CONTAINER, DP_API_URL,
# DEMO_LINKS_WAIT_SECS.
#
# The launcher returns within seconds. The work runs in a detached container named dp-ci, owned by the Docker daemon,
# so closing SSH / Code Server / the browser has no effect on it. It builds IN this repo folder (like
# C:\Projects\reportburster on Windows) and never runs git reset/clean here. One dp-ci run at a time.
#
# Watch:  grep -aE '^(PIPELINE_START|PIPELINE_RESULT|>>> STEP|<<< STEP|!!! ABORT)' <log>
# Stop:   docker stop dp-ci
# dp-dev: log <LOG_DIR>/dev-latest.log, stop: docker stop datapallas-dev
# The comments below cite sections of the CI plan this script was built from (plan §..., W1 ...); that plan is not in
# this repository: each one names a decision already described where it is cited.
# =============================================================================
set -uo pipefail

REPO=$(cd "$(dirname "$0")/../.." && pwd)
LOG_DIR=/var/kraft-internalsystems/logs/datapallas-ci
# A runner's lane (asbl/ci/e2e-runners.sh run <n>): its own log folder. On the host (not --inside) its engine is checked
# first: a runner's lane on this host's engine would meet the host's own e2e set (the same names and ports)
E2E_RUNNER="${E2E_RUNNER:-}"
if [ -n "$E2E_RUNNER" ]; then
  [[ "$E2E_RUNNER" =~ ^[1-5]$ ]] || { echo "FAIL  E2E_RUNNER=$E2E_RUNNER: a runner is 1 to 5 (asbl/ci/e2e-runners.sh)"; exit 2; }
  [ -n "${E2E_RUNNER_LOG_DIR:-}" ] || { echo "FAIL  E2E_RUNNER=$E2E_RUNNER without E2E_RUNNER_LOG_DIR: run it through asbl/ci/e2e-runners.sh run $E2E_RUNNER"; exit 2; }
  if [ "${1:-}" != --inside ]; then
    case "${DOCKER_HOST:-}" in
      unix://*/"$E2E_RUNNER"/docker.sock) ;;
      *) echo "FAIL  E2E_RUNNER=$E2E_RUNNER, but DOCKER_HOST='${DOCKER_HOST:-}' is not that runner's socket: run it through asbl/ci/e2e-runners.sh run $E2E_RUNNER"; exit 2 ;;
    esac
    case "${1:-}" in e2e|prereq) ;; *) echo "FAIL  only e2e runs in a runner (E2E_RUNNER=$E2E_RUNNER): '${1:-}' runs on this host's engine"; exit 2 ;; esac
  fi
  LOG_DIR="$E2E_RUNNER_LOG_DIR"
fi
CI_IMAGE=datapallas-ci
CONTAINER=dp-ci
DEV_CONTAINER=${DP_DEV_CONTAINER:-datapallas-dev}      # dp-dev; the bkstg reverse proxy reaches it by this name
# A private dev site of one agent runs from that agent's own clone (its dp-ci.sh) with its own container, so it never collides with dp-dev:
#   DP_DEV_CONTAINER=datapallas-dev-kate DP_DEV_URL=https://dp-kate.bkstg.flowkraft.com DP_DEV_M2=dp-kate-m2 bash asbl/ci/dp-ci.sh dev
# (log: <LOG_DIR>/dev-kate-latest.log, stop: docker stop datapallas-dev-kate). The defaults are the shared dp-dev.
DEV_URL=${DP_DEV_URL:-https://dp-dev.bkstg.flowkraft.com}
DEV_M2=${DP_DEV_M2:-dp-ci-m2}
DEV_LOG_LINK=${DEV_CONTAINER#datapallas-}-latest.log   # datapallas-dev -> dev-latest.log
DEV_NETWORK=bridge_current_host_cross_containers_net  # the reverse proxy's network
APPS_NETWORK=datapallas                               # the apps' own network (their docker-compose files)
RPROXY_CONTAINER=ints-rproxy-gateway-bkstg            # the bkstg reverse proxy; its per-host files:
RPROXY_CONF_DIR=/var/kraft-internalsystems/rproxy-gateway-bkstg/config/nginx/reverse-proxy-confs/bkstg.flowkraft.com
DEV_PORT=14201                                        # TCP forwarder to `ng serve` (localhost:4201) in that container
AGORA_PORT=3000                                      # the Agora (agora_dev), in --live only
# The route to that dev Agora: nginx file dp-dev-agora.subdomain.conf on this host sends it to
# $DEV_CONTAINER:$AGORA_PORT, behind the same Authelia login as dp-dev itself. A private dev site
# passes its own (DP_AGORA_URL, and its own nginx file pointing at its own container).
AGORA_URL=${DP_AGORA_URL:-https://dp-dev-agora.bkstg.flowkraft.com}
PINNED_CONTAINER=datapallas-pinned                    # dp-dev-pinned; the reverse proxy reaches it by this name
PINNED_REPO=/var/kraft-internalsystems/projects/dp-pinned/reportburster  # the pinned clone, never this checkout
SERVER_IMAGE_REPO=flowkraft/datapallas-server
# mark_start / mark_end / mark_next / mark_run: the START/END lines of a run's parts, with their times (host side)
. "$REPO/asbl/ci/marks.sh"

# reuse_listed <part>: is that part (e2e-package, image-and-zips) one a re-run may take from an earlier commit (E2E_REUSE_BUILD)?
reuse_listed() { case " ${E2E_REUSE_BUILD:-} " in *" $1 "*) return 0 ;; *) return 1 ;; esac; }

# reuse_build_ok <part> <built from> <under test> [<checkout>]: may a re-run use a build of an earlier commit? A re-run
# between the two executions of steps 2 and 3 (asbl/ci/release-rerun.sh names the part in E2E_REUSE_BUILD) tests a fix to the
# tests or the CI on the build already there, when the one rule (asbl/ci/reuse-or-rebuild.sh) says nothing that part ships
# changed since. It is called only where an exact-commit check has just failed, and for a part not named it answers no at
# once, printing nothing: every other run keeps that check exactly as it was. With a checkout given, changes to its tracked
# files mean no (a dirty tree is no commit), and so does a build of one. rc 0 = use it; the answer goes to stderr, so a
# caller that prints a value on stdout (win_vm_build_tag) is not disturbed.
reuse_build_ok() {
  reuse_listed "$1" || return 1
  local part="$1" built="$2" under="$3" tree="${4:-}"
  case "$built" in *-dirty)
    echo "REUSE_BUILD $part built from $built cannot be used for ${under:0:8}: a build of a dirty tree is of no commit" >&2; return 1 ;;
  esac
  (
    . "$REPO/asbl/ci/reuse-or-rebuild.sh"
    reuse_or_rebuild "$built" "${under%-dirty}" "$tree"
    case "$part" in
      e2e-package)    answer=$RR_E2E_PACKAGE why=$RR_WHY_E2E_PACKAGE ;;
      image-and-zips) answer=$RR_IMAGE_AND_ZIPS why=$RR_WHY_IMAGE_AND_ZIPS ;;
      *) echo "!!! reuse_build_ok: no part '$part'" >&2; exit 2 ;;
    esac
    if [ "$answer" = reuse ]; then
      echo "REUSE_BUILD $part built from ${built:0:8} used for ${under:0:8}: nothing it ships changed since (asbl/ci/reuse-or-rebuild.sh, E2E_REUSE_BUILD)" >&2
      exit 0
    fi
    echo "REUSE_BUILD $part built from ${built:0:8} cannot be used for ${under:0:8}: it ships what changed since: $why${RR_NOTE:+ ($RR_NOTE)}" >&2
    exit 1
  )
}

# kept_build_tag <under test> [<checkout>]: E2E_KEPT_BUILD=<artifacts folder> (a re-run, asbl/ci/release-rerun.sh): the image
# that execution kept, <version>-<commit> as its MANIFEST's built_as names it, loaded back from the folder's image file when
# this host's daemon lost it (its nightly cleanup), the same way release-docker.sh keeps it; then the zip and the image checked
# against the manifest (release-keep.sh check), and used only when reuse_build_ok says the image may stand for the commit
# under test. Prints the tag; rc 2 with the reason otherwise. The caller installs the folder's datapallas-server-docker.zip
# with it, never asbl/dist's.
kept_build_tag() {
  local kept="${E2E_KEPT_BUILD%/}" under="$1" tag tagsha
  tag=$(sed -n 's/^docker\.image=.* built_as=[^ :]*:\([^ ]*\)$/\1/p' "$kept/MANIFEST.txt" 2>/dev/null | tail -1)
  [ -n "$tag" ] && [ -s "$kept/datapallas-server-docker.zip" ] ||
    { echo "FAIL  E2E_KEPT_BUILD=$kept: no kept image (a docker.image line with built_as) or no datapallas-server-docker.zip there" >&2; return 2; }
  if ! docker image inspect "$SERVER_IMAGE_REPO:$tag" >/dev/null 2>&1; then
    [ -s "$kept/datapallas-server-image.tar" ] ||
      { echo "FAIL  $SERVER_IMAGE_REPO:$tag is not on this host and $kept keeps no datapallas-server-image.tar" >&2; return 2; }
    echo "KEPT_BUILD $SERVER_IMAGE_REPO:$tag is not in this host's Docker daemon: loading it from $kept/datapallas-server-image.tar" >&2
    docker load -q -i "$kept/datapallas-server-image.tar" >&2 || { echo "FAIL  docker load -i $kept/datapallas-server-image.tar" >&2; return 2; }
  fi
  bash "$REPO/asbl/ci/release-keep.sh" check "$kept" docker >&2 ||
    { echo "FAIL  $kept: the zip or the image is not the one the execution kept (above)" >&2; return 2; }
  # two git versions may abbreviate the same commit to different lengths (as in win_vm_build_tag)
  tagsha="${tag#*-}"
  [ "${under#"$tagsha"}" != "$under" ] || [ "${tagsha#"$under"}" != "$tagsha" ] ||
    reuse_build_ok image-and-zips "$tagsha" "$under" ${2:+"$2"} ||
    { echo "FAIL  the kept image is of '$tagsha', the commit under test is '${under:0:8}', and it cannot stand for it (above)" >&2; return 2; }
  echo "KEPT_BUILD $SERVER_IMAGE_REPO:$tag and $kept/datapallas-server-docker.zip (E2E_KEPT_BUILD)" >&2
  echo "$tag"
}

# This host's nightly image cleanup runs twice a night: it deletes every image no container uses, and it strips an image a
# container uses down to one tag. Whatever a run asks the daemon for by tag after a night may be gone: a run that has the
# image as a file (E2E_BUILD_IMAGE_FILE, a kept build's) takes it from there.
# image_file_id <file>: the id of the image a `docker save` file holds (its config's digest, the id this host's daemon gives
# it), read from the file's manifest without loading it; nothing when the file holds no image.
image_file_id() {
  local id
  id=$(tar -xOf "$1" manifest.json 2>/dev/null | grep -oE '"Config":"[^"]*"' | head -1 | grep -oE '[0-9a-f]{64}')
  [ -n "$id" ] && echo "sha256:$id"
}

# agora_ids_in_file <file>: "<ref>@<image id>" of each image a `docker save` file holds (its manifest.json: each tag with
# its config's digest, the id this host's daemon gives), space-separated, as release-agora-images.sh ids prints them
agora_ids_in_file() {
  tar -xOf "$1" manifest.json 2>/dev/null | python3 -c 'import json, re, sys
m = json.load(sys.stdin)
print(" ".join(sorted(r + "@sha256:" + re.search("[0-9a-f]{64}", e["Config"]).group(0) for e in m for r in (e.get("RepoTags") or []))))'
}

# image_save_digest <gzipped docker save file> <ref> <image id>: the id the VM's Docker Desktop gives the image of this
# one-image file once loaded. Its containerd image store names an image by its manifest's digest, not by its config's (the
# id here, and the build's record): checked on 2026-12-10, alpine's config 444018b9 loaded there as 82821e20, the
# digest in the file's index.json. So: the file holds <ref>, its config is <image id>, and the manifest the index names
# (its bytes hashed) has that config; prints the manifest's digest. Empty and exit 1 otherwise.
image_save_digest() {
  python3 - "$@" <<'PY'
import hashlib, json, re, sys, tarfile
path, ref, want = sys.argv[1], sys.argv[2], sys.argv[3].replace("sha256:", "")
small = {}
with tarfile.open(path, "r:gz") as t:
    for m in t:
        if m.isfile() and m.size < 1 << 20 and (m.name in ("manifest.json", "index.json") or m.name.startswith("blobs/sha256/")):
            small[m.name] = t.extractfile(m).read()
entries = [e for e in json.loads(small.get("manifest.json", b"[]")) if ref in (e.get("RepoTags") or [])]
if len(entries) != 1 or re.search("[0-9a-f]{64}", entries[0]["Config"]).group(0) != want:
    sys.exit(1)
for d in json.loads(small.get("index.json", b"{}")).get("manifests", []):
    blob = small.get("blobs/sha256/" + d["digest"].split(":")[-1])
    if blob and hashlib.sha256(blob).hexdigest() == d["digest"].split(":")[-1] \
            and json.loads(blob).get("config", {}).get("digest") == "sha256:" + want:
        print(d["digest"])
        sys.exit(0)
sys.exit(1)
PY
}

# image_back_from_file <image> <file>: <image> loaded back from <file> when this host's daemon lost it; nothing when it is
# there or there is no file. The caller's id check follows, as before.
image_back_from_file() {
  docker image inspect "$1" >/dev/null 2>&1 && return 0
  [ -s "${2:-}" ] || return 0
  echo "$1 is not in this host's Docker daemon any more (its nightly image cleanup?): loading it from $2" >&2
  docker load -q -i "$2" >&2 || echo "FAIL  docker load -i $2" >&2
}

# A publish target: the site's compose folder (docker-compose.yml + .env with DATAPALLAS_IMAGE=...), its data
# folder, the app container, the public URL (empty = no URL check) and the host: "local", or an ssh host reached
# with root's ssh key. PUBLISH_TARGET_ENV=<file> replaces these settings; the tests of the publish commands use it
# so that they never touch a real site.
DEMO_DATAPALLAS_COM_CONF=/var/kraft-internalsystems/config/datapallas-ci/demo-datapallas-com.env
load_publish_target() {
  case "$1" in
    publish-demo-datapallas.com)
      if [ -z "${PUBLISH_TARGET_ENV:-}" ]; then
        if [ ! -f "$DEMO_DATAPALLAS_COM_CONF" ]; then
          echo "FAIL  demo.datapallas.com is not set up yet (plan §3 O6): $DEMO_DATAPALLAS_COM_CONF does not exist."
          echo "      Create it, root only (chmod 600), with these settings:"
          echo "        TARGET_HOST=local                  # or an ssh host (user@host) reachable with root's ssh key"
          echo "        TARGET_COMPOSE_DIR=/abs/path       # folder with docker-compose.yml and .env (DATAPALLAS_IMAGE=...)"
          echo "        TARGET_DATA_DIR=/abs/path          # the site's data folder (seeded on the first publish)"
          echo "        TARGET_APP=<app container name>"
          echo "        TARGET_URL=                        # empty = no public URL check (the public edge answers 404 on /)"
          echo "      and, to feed the website from it, the DEMO_* lines of asbl/ci/demo-links.sh (DEMO_URL, DEMO_SITE_*)."
          echo "      asbl/ci/demo-public/setup.sh writes this file for you."
          return 1
        fi
        case "$(stat -c %a "$DEMO_DATAPALLAS_COM_CONF")" in
          600|400) ;;
          *) echo "FAIL  $DEMO_DATAPALLAS_COM_CONF must be readable by root only: chmod 600 $DEMO_DATAPALLAS_COM_CONF"; return 1 ;;
        esac
        # shellcheck disable=SC1090
        . "$DEMO_DATAPALLAS_COM_CONF" || return 1
        PUBLISH_SETTINGS_FILE="$DEMO_DATAPALLAS_COM_CONF"
        echo "publish target settings from $DEMO_DATAPALLAS_COM_CONF"
      fi
      ;;
  esac
  if [ -n "${PUBLISH_TARGET_ENV:-}" ]; then
    # shellcheck disable=SC1090
    . "$PUBLISH_TARGET_ENV" || { echo "FAIL  cannot read PUBLISH_TARGET_ENV=$PUBLISH_TARGET_ENV"; return 1; }
    PUBLISH_SETTINGS_FILE="$PUBLISH_TARGET_ENV"
    echo "publish target settings from $PUBLISH_TARGET_ENV"
  fi
  local v missing=""
  for v in TARGET_HOST TARGET_COMPOSE_DIR TARGET_DATA_DIR TARGET_APP; do
    [ -n "${!v:-}" ] || missing="$missing $v"
  done
  [ -z "$missing" ] || { echo "FAIL  publish target settings missing:$missing"; return 1; }
  if [ "$TARGET_HOST" = local ]; then
    [ -f "$TARGET_COMPOSE_DIR/docker-compose.yml" ] || { echo "FAIL  no docker-compose.yml in $TARGET_COMPOSE_DIR"; return 1; }
  else
    ssh -o BatchMode=yes -o ConnectTimeout=20 "$TARGET_HOST" "test -f '$TARGET_COMPOSE_DIR/docker-compose.yml'" ||
      { echo "FAIL  $TARGET_HOST: no $TARGET_COMPOSE_DIR/docker-compose.yml (or ssh to $TARGET_HOST failed)"; return 1; }
  fi
}

# --- Host firewall for e2e runs (plan §3 O14) -----------------------------------------------------------------------
# ufw on internalsystems denies incoming AND outgoing traffic by default. That also blocks the host (and the
# host-network dp-ci container) from reaching its own Docker containers on their published ports — the JasperReports
# legacy renderer, MailHog, the DB starter packs — and blocks containers calling DataPallas back on 9090 (Agora,
# Next.js, Grails). An e2e run needs both, so the launcher opens exactly two rules tagged dp-ci-e2e for the length of
# the run and a detached watcher removes them once dp-ci is gone. Nothing permanent; setup-firewall.sh is untouched.
# The databases needed a third rule for a while (plan §3 O18): the shipped server reached a starter pack through
# host.docker.internal:<published port>, so ufw dropped it. §4 F2n removed the need - server and packs share the
# 'datapallas' network now and talk to each other directly - so the window is back to these two rules.
FIREWALL_TAG=dp-ci-e2e
FIREWALL_DOCKER_NETS=172.16.0.0/12

# deletes every rule tagged $FIREWALL_TAG (highest rule number first, so the numbers of the rest do not shift)
firewall_close() {  # $1 = log file
  local n
  for n in $(ufw status numbered | sed -n "s/^\[ *\([0-9]\+\)\].*# $FIREWALL_TAG *\$/\1/p" | sort -rn); do
    ufw --force delete "$n" >/dev/null
  done
  echo "FIREWALL closed  $(date -u +%Y-%m-%dT%H:%M:%SZ)  remaining $FIREWALL_TAG rules: $(ufw status | grep -c "# $FIREWALL_TAG")" >>"$1"
}

firewall_open() {  # $1 = log file
  local outside leftovers
  # the rules cover 172.16.0.0/12 only, so every Docker network must be inside it. An internal network
  # (`internal: true`) is the exception: its containers reach neither the host nor anything outside the
  # network, so no traffic of it goes through these rules and its subnet can be anything (virgil's
  # agents_key_proxy_net, 10.89.77.0/28, is one).
  outside=$(docker network ls -q | xargs -r docker network inspect -f '{{.Name}} {{.Internal}} {{range .IPAM.Config}}{{.Subnet}} {{end}}' |
    python3 -c '
import ipaddress, sys
pool = ipaddress.ip_network(sys.argv[1])
for line in sys.stdin:
    name, internal, *subnets = line.split()
    if internal == "true":
        continue
    for subnet in subnets:
        net = ipaddress.ip_network(subnet, strict=False)
        if net.version == 4 and not net.subnet_of(pool):
            print(name, subnet)
' "$FIREWALL_DOCKER_NETS")
  if [ -n "$outside" ]; then
    echo "FAIL  Docker networks outside $FIREWALL_DOCKER_NETS, the e2e firewall rules would not cover them (plan §3 O14):"
    echo "$outside"
    return 1
  fi
  # leftovers from a run that could not clean up (crash, reboot)
  leftovers=$(ufw status | grep -c "# $FIREWALL_TAG")
  [ "$leftovers" = 0 ] || { echo "removing $leftovers leftover $FIREWALL_TAG firewall rules" | tee -a "$1"; firewall_close "$1"; }
  if ! ufw allow out to "$FIREWALL_DOCKER_NETS" comment "$FIREWALL_TAG" >/dev/null ||
     ! ufw allow in from "$FIREWALL_DOCKER_NETS" to any port 9090 proto tcp comment "$FIREWALL_TAG" >/dev/null; then
    echo "FAIL  could not open the e2e firewall rules"
    firewall_close "$1"
    return 1
  fi
  { echo "FIREWALL open  $(date -u +%Y-%m-%dT%H:%M:%SZ)  (plan §3 O14; closed when $CONTAINER is gone)"
    ufw status | grep "# $FIREWALL_TAG"; } >>"$1"
}

# a watcher outside any SSH session: waits for dp-ci to end (or to be gone already) and closes the rules. The close
# code is copied into the watcher's command line, so later edits of this file cannot affect a running watcher.
firewall_close_when_run_ends() {  # $1 = log file
  # Waits for EVERY dp-ci run to be gone, not just the one that started it: when a run is stopped and the
  # next one starts right away, the old watcher used to close the window the new run had just opened (seen
  # 2026-09-16: rules opened 08:22:07, closed 08:22:08, and that run reached neither the apps nor the host).
  setsid nohup bash -c "$(declare -p FIREWALL_TAG CONTAINER); $(declare -f firewall_close)
    while docker ps -q --filter name=\"^\$CONTAINER\\\$\" | grep -q .; do
      docker wait \"\$CONTAINER\" >/dev/null 2>&1 || sleep 2
    done
    firewall_close $(printf '%q' "$1")" >/dev/null 2>&1 </dev/null &
}

# dp-dev frames three demo dashboards into the dev website through share links (asbl/ci/demo-links.sh; the same script feeds
# datapallas.com from demo.datapallas.com, see publish_provision), and every run that
# stops dp-dev also resets the testground those links live in: when dp-dev comes back they are gone, and the frames stay hidden
# without a word. So a watcher outside any SSH session waits for THIS run's container to be gone (its EXIT trap starts dp-dev again)
# and then has that script put the links back; the script itself waits until dp-dev answers. It only ever logs, so it cannot touch the
# run's result. Not "every dp-ci run": a long Windows run that never stops dp-dev must not hold it up. The shared dp-dev only: a
# private dev site (DP_DEV_CONTAINER) must not rewrite the shared website's .env.local.
demo_links_in_background() {
  [ "$DEV_CONTAINER" = datapallas-dev ] && [ -f "$REPO/asbl/ci/demo-links.sh" ] || return 0
  setsid nohup bash "$REPO/asbl/ci/demo-links.sh" >>"$LOG_DIR/demo-links.log" 2>&1 </dev/null &
}
demo_links_when_run_ends() {
  [ "$DEV_CONTAINER" = datapallas-dev ] && [ -f "$REPO/asbl/ci/demo-links.sh" ] || return 0
  setsid nohup bash -c "$(declare -p CONTAINER REPO LOG_DIR)
    while docker ps -q --filter name=\"^\$CONTAINER\\\$\" | grep -q .; do
      docker wait \"\$CONTAINER\" >/dev/null 2>&1 || sleep 2
    done
    bash \"\$REPO/asbl/ci/demo-links.sh\"" >>"$LOG_DIR/demo-links.log" 2>&1 </dev/null &
}

# =============================================================================
# WINDOWS VM LANE (plan §4 Phase W)
# =============================================================================
# The Windows half of a release runs on the libvirt VM win10-dev, driven from here and watched here:
# JUnit (W6), the Electron e2e suite (W7), packaging (W8) and the Robot UAT (W9).
#
# Reachability (W1). The VM is on libvirt's NAT network `default` (virbr0, host 192.168.122.1); its
# IP is pinned by a DHCP reservation on its NIC MAC, so a reboot cannot move it:
#     virsh net-dumpxml default | grep '<host mac'
#     -> one <host mac=... name=... ip=.../> line, the VM's own NIC MAC
# (That reservation named the wrong MAC until 2026-09-21 — virbr0's own — which would have gone live
# on the next network restart and moved the VM off .215. Check both views agree: --inactive and live.)
#
# On the VM: OpenSSH server, service Automatic, key-only (PasswordAuthentication no), the public key
# in C:\ProgramData\ssh\administrators_authorized_keys (icacls: Administrators + SYSTEM only), and one
# inbound rule `dp-ci-ssh` scoped to -RemoteAddress 192.168.122.1, so only this host can reach port 22.
# sshd lives in C:\Program Files\OpenSSH-Win64 — outside Chocolatey, so the baseline's choco removal
# (W3) cannot take our access with it. Setup script and log on the VM: C:\dp-ci\setup-sshd.ps1 / .log.
# The private key is root-only here and is never printed.
#
# ONE Windows account, the VM's existing local admin (O2: the CI runs on win10-dev itself, no clone).
# No CI account was created and no auto-logon is configured: Windows 10 allows one active console
# session, so a separate auto-logon session would be disconnected the moment the owner opens the VM in
# Guacamole — killing any GUI test running in it. With one account the console the owner watches IS
# the session the tests run in, which is what W2/W9 need and what makes a run watchable.
#
# WHERE THE CONNECTION SETTINGS LIVE. This repository is PUBLIC, so the machine's address, the account
# name and the key path are not written here: no account name, no host, no key, no credential of any
# kind belongs in a tracked file. They are read from a root-only file outside the repository, the same
# way the publish targets are (see load_publish_target above):
#
#     /var/kraft-internalsystems/config/datapallas-ci/win-ci.env   (chmod 600, root:root)
#         WIN_HOST=...
#         WIN_USER=...
#         WIN_SSH_KEY=/root/.ssh/<key>
#         WIN_REPO=<the VM's checkout path>   (only the Windows lane needs it)
#         WIN_KNOWN_HOSTS=/root/.ssh/<known_hosts file>
#
# The environment overrides the file, so a one-off run can point somewhere else without editing it.
WIN_CI_CONF="${WIN_CI_CONF:-/var/kraft-internalsystems/config/datapallas-ci/win-ci.env}"
if [ -r "$WIN_CI_CONF" ]; then
  case "$(stat -c %a "$WIN_CI_CONF")" in
    600|400) . "$WIN_CI_CONF" ;;
    *) echo "FAIL  $WIN_CI_CONF must be readable by root only: chmod 600 $WIN_CI_CONF" >&2; exit 1 ;;
  esac
fi
WIN_HOST="${WIN_HOST:-}"
WIN_USER="${WIN_USER:-}"
WIN_SSH_KEY="${WIN_SSH_KEY:-}"
# Where the VM's own checkout lives (W5). Kept with the other VM facts in win-ci.env rather than in
# this file: the repository is public, and a machine's directory layout is nobody else's business.
WIN_REPO="${WIN_REPO:-}"
WIN_KNOWN_HOSTS="${WIN_KNOWN_HOSTS:-}"
WIN_CONNECT_TIMEOUT="${WIN_CONNECT_TIMEOUT:-10}"
# WIN_VM: which VM (the header, `win`). Its address only: an unreadable or open file, or one without WIN_HOST, stops
# here, never falling back to VM a's address
. "$REPO/asbl/ci/win-vm.sh"
WIN_VM="${WIN_VM:-a}"
WIN_VM_CONF=""
if [ "$WIN_VM" != a ]; then
  win_vm_name_ok "$WIN_VM" || { echo "FAIL  WIN_VM=$WIN_VM: a VM's name is lowercase letters and digits" >&2; exit 2; }
  WIN_VM_CONF="${WIN_VM_CONF_DIR:-/root}/win-ci-$WIN_VM.env"
  [ -r "$WIN_VM_CONF" ] || { echo "FAIL  WIN_VM=$WIN_VM: no settings file $WIN_VM_CONF (its WIN_HOST; root only, chmod 600)" >&2; exit 2; }
  case "$(stat -c %a "$WIN_VM_CONF")" in
    600|400) ;;
    *) echo "FAIL  $WIN_VM_CONF must be readable by root only: chmod 600 $WIN_VM_CONF" >&2; exit 1 ;;
  esac
  WIN_HOST=$(unset WIN_HOST; . "$WIN_VM_CONF" >/dev/null 2>&1; printf '%s' "${WIN_HOST:-}")
  [ -n "$WIN_HOST" ] || { echo "FAIL  WIN_VM=$WIN_VM: no WIN_HOST in $WIN_VM_CONF" >&2; exit 2; }
fi

# Every win_* entry point goes through this first, so an unconfigured machine fails with a sentence that
# says what to do instead of an ssh error that does not.
win_conf_ok() {
  local missing=
  [ -n "$WIN_HOST" ]       || missing="$missing WIN_HOST"
  [ -n "$WIN_USER" ]       || missing="$missing WIN_USER"
  [ -n "$WIN_SSH_KEY" ]    || missing="$missing WIN_SSH_KEY"
  [ -n "$WIN_KNOWN_HOSTS" ] || missing="$missing WIN_KNOWN_HOSTS"
  [ -z "$missing" ] || { echo "FAIL  not configured:$missing - set them in $WIN_CI_CONF (chmod 600) or in the environment" >&2; return 1; }
}

# No firewall window, deliberately. W1 asked for a `dp-ci-win` window like the e2e one; it is not
# needed: the rule that blocks the e2e containers is an INPUT rule, and the host reaching a guest
# across virbr0 is not INPUT (ufw's routed policy is allow). Proven by `dp-ci.sh win check` answering
# while `ufw status | grep -c dp-ci-win` is 0 — which is also W1's "done when". A window nothing needs
# is only a wider surface, so dp-ci-win does not exist. setup-firewall.sh is untouched either way.

# Quoting, decided once (W1) so no caller has to think about it again. Windows OpenSSH hands the
# command line to cmd.exe, whose quoting rules are not POSIX — and differ again inside PowerShell.
# Hence exactly two entry points:
#   win_ssh <words...>   Handed to cmd.exe, which is already sshd's default shell on Windows — so do
#                        NOT wrap the command in `cmd /c`: that nests a second cmd and the quoting
#                        collapses (`win_ssh cmd /c ver` -> `'ver"' is not recognized`). Plain
#                        `win_ssh ver` is right. Short, quote-free commands only.
#   win_ps  < script     PowerShell, script on stdin, shipped as -EncodedCommand (UTF-16LE base64).
#                        Nothing is interpreted on the way: quotes, %, &, |, <, >, ^, backslashes and
#                        newlines arrive byte-for-byte, so nothing ever needs escaping. Use a quoted
#                        heredoc (<<'PS'). This is the entry point for everything non-trivial, and
#                        `win check` exercises it against the characters cmd.exe would otherwise eat.
# Both return the remote command's exit code; 255 is ssh's own "could not connect".
win_ssh() {  # runs "$@" on the VM through cmd.exe; WIN_SSH_SECS=<n> ends it after n seconds (a hung Docker never answers)
  win_conf_ok || return 1
  local opts=( -i "$WIN_SSH_KEY"
    -o BatchMode=yes
    -o StrictHostKeyChecking="${WIN_HOST_KEY_CHECKING:-accept-new}"
    -o UserKnownHostsFile="$WIN_KNOWN_HOSTS"
    -o ConnectTimeout="$WIN_CONNECT_TIMEOUT"
    -o ServerAliveInterval=15       # a step can be silent for minutes; notice a dead VM within ~1 min
    -o ServerAliveCountMax=4 )
  ${WIN_SSH_SECS:+timeout "$WIN_SSH_SECS"} ssh "${opts[@]}" "$WIN_USER@$WIN_HOST" "$@"
}

win_scp() {  # win_scp <local-file> <remote-path>   (remote path in C:/forward/slash form)
  win_conf_ok || return 1
  scp -q -i "$WIN_SSH_KEY" \
      -o BatchMode=yes \
      -o StrictHostKeyChecking=accept-new \
      -o UserKnownHostsFile="$WIN_KNOWN_HOSTS" \
      -o ConnectTimeout="$WIN_CONNECT_TIMEOUT" \
      "$1" "$WIN_USER@$WIN_HOST:$2"
}

win_pull() {  # win_pull <remote-path> <local-path>   (remote path in C:/forward/slash form)
  win_conf_ok || return 1
  scp -q -i "$WIN_SSH_KEY" \
      -o BatchMode=yes \
      -o StrictHostKeyChecking="${WIN_HOST_KEY_CHECKING:-accept-new}" \
      -o UserKnownHostsFile="$WIN_KNOWN_HOSTS" \
      -o ConnectTimeout="$WIN_CONNECT_TIMEOUT" \
      ${WIN_SCP_EXTRA:-} \
      "$WIN_USER@$WIN_HOST:$1" "$2"
}

win_ps() {   # PowerShell script on stdin -> the VM, nothing interpreted on the way
  # PowerShell emits its progress stream to stderr as CLIXML noise ("#< CLIXML <Objs ...>") around
  # every command that reports progress; silencing it once here keeps every caller's output readable.
  local tmp b64 rc remote
  tmp=$(mktemp) || { echo "FAIL  could not create a temp file"; return 1; }
  { printf '%s\n' "\$ProgressPreference='SilentlyContinue'"; cat; } > "$tmp"

  # Windows caps a command line at 8191 characters, and -EncodedCommand is UTF-16LE base64, so the
  # payload is ~2.7x the script. Anything bigger has to travel as a FILE or the command line is
  # silently truncated ("The command line is too long."). Small scripts still go inline: one round
  # trip, and nothing is left on the VM's disk.
  b64=$(iconv -f UTF-8 -t UTF-16LE < "$tmp" | base64 -w0) || {
    rm -f "$tmp"; echo "FAIL  could not encode the PowerShell script"; return 1; }

  if [ "${#b64}" -lt 6000 ]; then
    win_ssh powershell -NoProfile -NonInteractive -EncodedCommand "$b64"; rc=$?
  else
    remote="C:/dp-ci/tmp/ps-$$-$(date +%s%N).ps1"
    win_ssh "if not exist C:\\dp-ci\\tmp md C:\\dp-ci\\tmp" >/dev/null 2>&1
    if ! win_scp "$tmp" "$remote"; then
      rm -f "$tmp"; echo "FAIL  could not copy the PowerShell script to the VM"; return 1; fi
    win_ssh powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$remote"; rc=$?
    win_ssh del "$(printf '%s' "$remote" | tr '/' '\\')" >/dev/null 2>&1
  fi
  rm -f "$tmp"
  return $rc
}

# -----------------------------------------------------------------------------
# W2. Run a step on the VM's DESKTOP, and watch it from Linux.
#
# Why this exists: Windows OpenSSH lands every command in session 0, the services session. Nothing
# with a window can run there - Electron starts and dies, and a GUI test would see nothing. Measured,
# not assumed: `(Get-Process -Id $PID).SessionId` over win_ssh answers 0, while `query session` shows
# the CI account's console as session 1.
#
# The primitive is a scheduled task created with /it (interactive only), which Windows runs inside
# that console session. Deliberately WITHOUT /ru and /rp: the task is created by the CI account for
# the CI account, so Windows asks for no password - and this CI never handles one. (Adding /ru turns
# the same command into a password prompt, for no gain: /it already pins it to that account's desktop.)
#
# The step is a .cmd file on the VM, not a command line: the task's /tr is then just a path, so
# nothing of the command is ever parsed by schtasks, cmd.exe quoting rules, or the SSH layer.
#
#   C:\dp-ci\runs\<step>\step.cmd    what runs
#   C:\dp-ci\runs\<step>\step.log    everything it printed
#   C:\dp-ci\runs\<step>\step.exit   EXIT=<code>, written only when it is over (EXIT=97 and a second line
#                                     saying why when the step could not write step.log, so did not run)
#
# Because the task belongs to the scheduler and not to sshd, dropping the SSH connection - or this
# script being killed - does not kill the step. That is the whole point: a two-hour e2e must not
# depend on a TCP connection staying up for two hours.
WIN_RUNS='C:\dp-ci\runs'
WIN_RUN_WATCH="${WIN_RUN_WATCH:-}"

# Refuse rather than hang. A task created with /it when nobody is logged on at the console is created
# happily and then runs nowhere: the step would sit there with an empty log until the timeout, which
# is the worst failure mode of the lot - it looks exactly like a slow build.
win_console_ok() {
  local out
  # query.exe prints the table and THEN exits 1, because it cannot enumerate the services session.
  # So its exit code says nothing; only the output does. Emptiness is the real failure.
  out=$(win_ssh query session 2>&1)
  [ -n "$out" ] || { echo "FAIL  could not read the VM's session list" >&2; return 1; }
  # The account name is never echoed: a CI log gets pasted around, and this repo is public.
  if printf '%s\n' "$out" | grep -qiE "^[[:space:]>]*console[[:space:]]+${WIN_USER}[[:space:]]+[0-9]+[[:space:]]+Active"; then
    return 0
  fi
  cat >&2 <<'MSG'
FAIL  the VM has no Active Console session for the CI account, so a desktop step cannot run.
      Two ways out:
        (a) log in once on the VM's desktop through Guacamole, or
        (b) enable auto-logon for that account, so the desktop is there after every reboot.
MSG
  return 1
}

# win_run_start <step> <windows-working-dir> <command...>   - launch, do not wait.
win_run_start() {
  local step="${1:-}" wdir="${2:-}"; shift 2 2>/dev/null || true
  local cmd="$*" dir tmp
  [ -n "$step" ] && [ -n "$wdir" ] && [ -n "$cmd" ] || { echo "FAIL  win_run_start <step> <working-dir> <command...>" >&2; return 2; }
  case "$step" in *[!A-Za-z0-9_-]*) echo "FAIL  step name may only contain letters, digits, - and _" >&2; return 2 ;; esac
  win_console_ok || return 1

  # WIN_RUN_ELEVATE=1: the task itself runs elevated. A step that installs or uninstalls software - the
  # Robot UAT does, in every prerequisites and different-java-versions test - meets a UAC prompt when it runs
  # unelevated, and that prompt sits on the VM's desktop with nobody to answer it: the teardown of
  # 2026-10-25 stalled there (group H). A scheduled task launched with /rl highest is already elevated, so
  # no prompt appears. It needs an administrator account on the VM: without one schtasks says "Access is
  # denied" and the task is never created - named below, not discovered as an empty log an hour later.
  local rl="" elev_note=""
  if [ "${WIN_RUN_ELEVATE:-}" = 1 ]; then
    rl="/rl highest "
    elev_note=" (WIN_RUN_ELEVATE=1: is the CI account an administrator on the VM?)"
  fi

  # One driver per step name. Two drivers on the same name do not just interleave their logs: when
  # the first one finishes it calls win_run_stop, which kills the process tree of the step the SECOND
  # one started, and that step dies with no exit marker and no explanation. Refuse instead.
  if win_ssh schtasks /query /tn "dp-ci-$step" 2>/dev/null | grep -qi running; then
    echo "FAIL  a step called '$step' is already running on the VM." >&2
    echo "      Wait for it, watch it with: $0 win poll $step [offset]" >&2
    echo "      or stop it with:            $0 win stop $step" >&2
    return 1
  fi
  dir="$WIN_RUNS\\$step"

  # Built here and copied over, never interpolated into a command line. CRLF because cmd.exe treats a
  # lone LF at the end of a line as part of the command.
  # Two files, on purpose. run.cmd is what the scheduled task points at, so /tr stays a BARE PATH:
  # schtasks parses its own /tr argument, and a redirection inside it is rejected outright
  # ("Invalid argument/option - '>'"). Keeping the redirection in a .cmd sidesteps schtasks quoting,
  # cmd.exe quoting and SSH quoting all at once. %~dp0 is run.cmd's own folder, trailing slash included.
  tmp=$(mktemp) || return 1
  {
    echo '@echo off'
    # The private toolchain, same as the Linux image: JDK 17 + Maven 3.9.9 + Node 20. JAVAC_COMPILER_PATH
    # is what keeps asbl/Utils.java off the broken Temurin that is still installed machine-wide (F-6.8).
    if [ "${WIN_RUN_BARE:-}" = 1 ]; then
      # WIN_RUN_BARE=1: a step that must meet the machine as a user's does - the Java installed on it, never the
      # CI's (the server installed as its page says, the Robot UAT). No toolchain, and the environment read
      # again from the registry (Chocolatey's refreshenv), so not even the session's copy of it is left.
      echo 'set "JAVA_HOME="'
      echo 'set "PATH=%PATH:C:\ci\tools\jdk-17\bin;=%"'
      echo 'where /q refreshenv && call refreshenv >nul'
    else
      echo 'set "JAVA_HOME=C:\ci\tools\jdk-17"'
      echo 'set "JAVAC_COMPILER_PATH=C:\ci\tools\jdk-17\bin\javac.exe"'
      echo 'set "PATH=C:\ci\tools\jdk-17\bin;C:\ci\tools\maven\bin;C:\ci\tools\node;%PATH%"'
    fi
    # Anything else the step needs, one NAME=VALUE per line. It has to be written INTO the file:
    # environment variables do not survive the SSH boundary, and the scheduled task does not inherit
    # our environment either - it inherits the console session's. Quoted the `set "N=V"` way, so a
    # value containing & | < > ^ (the e2e regexes do) is data and not cmd.exe syntax.
    if [ -n "${WIN_RUN_ENV:-}" ]; then
      while IFS= read -r kv; do
        [ -n "$kv" ] || continue
        echo "set \"$kv\""
      done <<< "$WIN_RUN_ENV"
    fi
    echo "cd /d \"$wdir\" || exit /b 90"
    echo "echo ===== step $step on the desktop, %DATE% %TIME% ====="
    echo "call $cmd"
  } | sed 's/$/\r/' > "$tmp"
  win_ssh "if not exist \"$dir\" md \"$dir\"" >/dev/null 2>&1
  win_scp "$tmp" "$(printf '%s' "$dir\\step.cmd" | tr '\\' '/')" || { rm -f "$tmp"; echo "FAIL  could not copy the step to the VM" >&2; return 1; }

  {
    echo '@echo off'
    # DPRAN says the step itself ran. When step.log cannot be opened (a program left running by an earlier
    # run of this step still holds it: a UAT's chromedriver.exe, 2026-10-26), cmd skips the redirected call
    # and ERRORLEVEL stays 0, so the step came back EXIT=0 without having run. That is a failure: EXIT=97,
    # and step.exit's second line says why (win_run prints it).
    echo 'set "DPRAN="'
    echo 'call :step > "%~dp0step.log" 2>&1'
    # The redirection goes FIRST, deliberately. Written the natural way round,
    # `echo EXIT=%ERRORLEVEL%>"...step.exit"`, cmd reads the digit glued to the `>` as a file HANDLE
    # - `0>` is "redirect stdin" - so on success it redirected handle 0 and wrote an empty file. The
    # step then had no exit code at all, and every failure came back looking like EXIT=0.
    echo 'set DPRC=%ERRORLEVEL%'
    echo 'if not defined DPRAN goto nolog'
    echo '>"%~dp0step.exit" echo EXIT=%DPRC%'
    echo 'exit /b %DPRC%'
    echo ':step'
    echo 'set "DPRAN=1"'
    echo 'call "%~dp0step.cmd"'
    echo 'exit /b %ERRORLEVEL%'
    echo ':nolog'
    echo '('
    echo '  echo EXIT=97'
    echo '  echo !!! the step did not run: %~dp0step.log could not be written. Another process holds it open, a program left running by an earlier run of this step.'
    echo ') >"%~dp0step.exit"'
    echo 'exit /b 97'
  } | sed 's/$/\r/' > "$tmp"
  win_scp "$tmp" "$(printf '%s' "$dir\\run.cmd" | tr '\\' '/')" || { rm -f "$tmp"; echo "FAIL  could not copy the launcher to the VM" >&2; return 1; }
  rm -f "$tmp"

  # The task itself redirects into step.log, so /tr stays a bare path with no quoting to get wrong.
  # /st is in the past on purpose: the trigger never fires by itself, `schtasks /run` is what starts it.
  win_ps <<PS
\$ErrorActionPreference = "Continue"
# Both go before the task is created, not inside step.cmd: otherwise the first poll can read the
# PREVIOUS run's step.exit in the moment before the new step starts, and call it finished.
Remove-Item "$dir\\step.log" -ErrorAction SilentlyContinue
Remove-Item "$dir\\step.exit" -ErrorAction SilentlyContinue
& schtasks /create /f /tn "dp-ci-$step" /sc once /st 00:00 /it ${rl}/tr "$dir\\run.cmd" | Out-Null
if (\$LASTEXITCODE -ne 0) { "FAIL  could not create the task$elev_note"; exit 1 }
& schtasks /run /tn "dp-ci-$step" | Out-Null
if (\$LASTEXITCODE -ne 0) { "FAIL  could not start the task"; exit 1 }
"STARTED $step"
PS
}

# win_run_poll <step> <byte-offset>   - print new log bytes, then @@OFF/@@EXIT markers for the caller.
win_run_poll() {
  local step="${1:-}" off="${2:-0}" dir
  [ -n "$step" ] || { echo "FAIL  win_run_poll <step> [offset]" >&2; return 2; }
  dir="$WIN_RUNS\\$step"
  win_ps <<PS
\$ErrorActionPreference = "SilentlyContinue"
\$log = "$dir\\step.log"; \$off = [int64]$off; \$len = \$off
if (Test-Path \$log) {
  # Opened with FileShare ReadWrite: the step is writing to this very file right now.
  \$fs = [IO.File]::Open(\$log, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite)
  \$len = \$fs.Length
  if (\$off -lt \$len) { \$fs.Position = \$off; \$sr = New-Object IO.StreamReader(\$fs); \$sr.ReadToEnd() }
  \$fs.Close()
}
"@@OFF \$len"
\$w = "$WIN_RUN_WATCH"
# the watch file's length through an opened file: Get-Item's (the folder listing) can stay stale while the step writes it
if (\$w -and (Test-Path \$w)) {
  try { \$wf = [IO.File]::Open(\$w, 'Open', 'Read', 'ReadWrite'); "@@WATCH " + \$wf.Length; \$wf.Close() }
  catch { "@@WATCH " + (Get-Item \$w).Length }
} else { "@@WATCH 0" }
if (Test-Path "$dir\\step.exit") {
  \$m = (Get-Content "$dir\\step.exit" -Raw)
  if (\$m) { \$m = \$m.Trim() }
  if (\$m) { "@@EXIT " + \$m } else { "@@EXIT EMPTY" }
} else { "@@EXIT NONE" }
PS
}

# win_run_stop <step>   - end the task and everything it started, then forget the task.
win_run_stop() {
  local step="${1:-}"
  [ -n "$step" ] || { echo "FAIL  win_run_stop <step>" >&2; return 2; }
  win_ps <<PS
\$ErrorActionPreference = "SilentlyContinue"
& schtasks /end /tn "dp-ci-$step" 2>&1 | Out-Null
\$t = Get-ScheduledTask -TaskName "dp-ci-$step" -ErrorAction SilentlyContinue
if (\$t) {
  # /end stops the task; the tree it spawned (node, java, electron) outlives it, so kill that too.
  Get-CimInstance Win32_Process -Filter "Name='cmd.exe'" |
    Where-Object { \$_.CommandLine -like "*$step\\*.cmd*" } |
    ForEach-Object { & taskkill /pid \$_.ProcessId /t /f 2>&1 | Out-Null }
}
& schtasks /delete /f /tn "dp-ci-$step" 2>&1 | Out-Null
"STOPPED $step"
PS
}

# win_run <step> <windows-working-dir> <command...>   - launch on the desktop and watch to the end.
# WIN_RUN_TIMEOUT  overall seconds before it is killed (default 3h - an Electron e2e is long).
# WIN_RUN_STALL    seconds with no new log output before it is called stalled (default 20m; 0 = never).
#                  Callers whose step can legitimately go quiet for longer must raise it - win_e2e does.
# WIN_RUN_EVERY    seconds between polls (default 20).
# WIN_RUN_WATCH    a second file on the VM whose change of size also counts as progress. The Windows pack
#                  scripts redirect Maven into their OWN log (asbl\pack-*.log) and print almost
#                  nothing themselves, so step.log can sit unchanged for half an hour while the build
#                  is perfectly healthy - and the stall timer would then kill it. Point this at that
#                  log. Nothing about the scripts changes; this only teaches the watcher where to look.
# WIN_RUN_DUMPS_EVERY  seconds between two clearings of the VM's WSL crash dumps while the step runs (default 90;
#                  win_wsl_crashes_clear). One line at the end says what they held; they never count as progress.
# WIN_RUN_DOCKER=1 the step needs Docker Desktop (the e2e sets: their apps start through it). Every WIN_RUN_DOCKER_EVERY
#                  seconds (default 90) Docker on the VM is asked to answer within 60 s (win_docker_answers). Silent for
#                  longer than a slow wake-up (WIN_DOCKER_ANSWER_SECS, as at the run's start) stops the step with one
#                  line, "WIN_DOCKER_HUNG <time> ...", exit 124: what fails after it is the VM's, not the tests'. In 16.7.3
#                  Docker Desktop on VM a hung twice in the middle of a set, and each later test failed at its own pace.
win_run() {
  local step="${1:-}"
  [ $# -ge 3 ] || { echo "FAIL  win_run <step> <windows-working-dir> <command...>" >&2; return 2; }
  local timeout="${WIN_RUN_TIMEOUT:-10800}" stall="${WIN_RUN_STALL:-1200}" every="${WIN_RUN_EVERY:-20}"
  local start now off=0 last_out chunk code line quiet watch=0 watch_prev=0
  local dumps_every="${WIN_RUN_DUMPS_EVERY:-90}" dumps_at dumps=0 dumps_bytes=0 freed
  local docker_need="${WIN_RUN_DOCKER:-}" docker_every="${WIN_RUN_DOCKER_EVERY:-90}" docker_at docker_quiet=""

  win_run_start "$@" || return 1
  start=$(date +%s); last_out=$start; dumps_at=$start; docker_at=$start
  echo ">>> $step started on the VM desktop  $(date -u +%Y-%m-%dT%H:%M:%SZ)"

  while :; do
    sleep "$every"
    if [ $(( $(date +%s) - dumps_at )) -ge "$dumps_every" ]; then
      dumps_at=$(date +%s)
      freed=$(win_wsl_crashes_clear)
      if [[ "$freed" =~ ^WSL_CRASHES\ ([0-9]+)\ ([0-9]+)$ ]]; then
        dumps=$(( dumps + BASH_REMATCH[1] )); dumps_bytes=$(( dumps_bytes + BASH_REMATCH[2] ))
      fi
    fi
    if [ "$docker_need" = 1 ] && [ $(( $(date +%s) - docker_at )) -ge "$docker_every" ]; then
      docker_at=$(date +%s)
      win_docker_answers 60
      case $? in
        0) docker_quiet="" ;;
        1) docker_quiet="${docker_quiet:-$docker_at}"; now=$(date +%s)
           if [ $(( now - docker_quiet )) -ge "${WIN_DOCKER_ANSWER_SECS:-180}" ]; then
             echo "WIN_DOCKER_HUNG $(date -u +%Y-%m-%dT%H:%M:%SZ) Docker Desktop on the VM has not answered for $(( now - docker_quiet ))s: $step stopped; what failed from then on is the VM's, not the tests'"
             win_run_stop "$step"; return 124
           fi ;;
      esac
    fi
    chunk=$(win_run_poll "$step" "$off" 2>&1) || { echo "WARN  could not reach the VM; retrying"; continue; }
    code=""
    while IFS= read -r line; do
      # PowerShell sends CRLF. Without stripping the CR, "@@EXIT NONE\r" misses its own case and is
      # read as a finish code - which ends the watch, and kills a step that is running perfectly well.
      line="${line%$'\r'}"
      case "$line" in
        '@@OFF '*)  [ "${line#@@OFF }" -ge 0 ] 2>/dev/null && off="${line#@@OFF }" ;;
        '@@WATCH '*) watch="${line#@@WATCH }" ;;
        '@@EXIT NONE') ;;
        '@@EXIT EMPTY') code=EMPTY ;;
        '@@EXIT '*) code="${line#@@EXIT }" ;;
        *) printf '%s\n' "$line"; last_out=$(date +%s) ;;
      esac
    done <<< "$chunk"

    if [ -n "$code" ]; then
      echo "<<< $step finished  $code  $(date -u +%Y-%m-%dT%H:%M:%SZ)"
      [ "$dumps" = 0 ] || echo "WIN_WSL_CRASHES_FREED_DURING $step=$dumps files, $(awk -v b="$dumps_bytes" 'BEGIN { printf "%.2f", b / 1073741824 }') GB"
      win_run_stop "$step" >/dev/null 2>&1
      case "$code" in
        EXIT=0) return 0 ;;
        EXIT=*) return "${code#EXIT=}" ;;
        EMPTY)  echo "!!! $step wrote an empty exit marker - it finished, but its exit code is lost." >&2
                echo "    Read the log; do NOT read this as success." >&2; return 125 ;;
        *)      return 1 ;;
      esac
    fi

    # A watch file that changed size is the step working, just not talking: grown, or a new one smaller than the one
    # before. The pack scripts delete the previous run's log only after their cleaning, so the first polls read that
    # one: on 2026-11-30 the 16.7.0 pack's new log never grew past the 3.5 MB of the run before it, and the pack was
    # killed as stalled at 7211 s while healthy (counting growth past the biggest size seen only).
    if [ "$watch" != "$watch_prev" ] && [ "$watch" -ge 0 ] 2>/dev/null; then watch_prev="$watch"; last_out=$(date +%s); fi

    now=$(date +%s)
    quiet=$(( now - last_out ))
    if [ "$stall" -gt 0 ] && [ "$quiet" -ge "$stall" ]; then
      echo "!!! $step printed nothing for ${quiet}s - treating it as stalled and killing it"
      win_run_stop "$step"; return 124
    fi
    if [ $(( now - start )) -ge "$timeout" ]; then
      echo "!!! $step is still going after ${timeout}s - killing it"
      win_run_stop "$step"; return 124
    fi
  done
}

# ---------------------------------------------------------------------------
# the number from Playwright's summary line "<N> <what>" (e.g. "8 passed (50.6s)"), 0 when absent.
# Top level, not nested in the Linux task, because the Windows lane exits before that function is ever
# defined - and both lanes must count a run the same way or their numbers cannot be compared.
e2e_count() {
  local n
  n=$(grep -aE "^(stdout:)? *[0-9]+ $1( \(.*\))? *$" "$2" | tail -1 | grep -oE "[0-9]+" | head -1)
  echo "${n:-0}"
}

# E2E_MODE, checked: prints dev (the default) or production-packaged, fails (rc 2) on anything else. Top level for the same
# reason as e2e_count: the Linux and the Windows lanes both read it.
e2e_mode_checked() {
  case "${E2E_MODE:-dev}" in
    dev|production-packaged) echo "${E2E_MODE:-dev}" ;;
    *) echo "FAIL  E2E_MODE must be dev or production-packaged (got '$E2E_MODE')" >&2; return 2 ;;
  esac
}

# pristine_install_copy <installation folder>: E2E_MODE=production-packaged's untouched copy of a freshly unzipped
# installation, made before its first start, in <its parent>-pristine/; prints the copy's folder, the tests'
# E2E_PRISTINE_INSTALL_DIR, which each test's clean state is restored from.
pristine_install_copy() {
  local copy_root
  copy_root="$(dirname "$1")-pristine"
  rm -rf "$copy_root" && mkdir -p "$copy_root" && cp -a "$1" "$copy_root/" ||
    { echo "FAIL  could not copy $1 to $copy_root" >&2; return 1; }
  echo "$copy_root/$(basename "$1")"
}

# W7. The Electron e2e, on the VM's own desktop.
#
# Same shape as the Linux lane's e2e_web(): clean the testground, then run the ONE gulp task that
# `npm run custom:start-server-and-e2e-electron` ends in. We call the gulp task rather than the npm
# script for exactly the reason the Linux lane does - the npm script also pulls in `precustom:`, the
# Jasmine updater suite, which is a unit suite and not part of an e2e verdict. Nothing under frend/
# changes: this only chooses which existing entry point to call.
#
# What is deliberately NOT here, compared with Linux: no xvfb (W2 gives a real desktop) and no
# E2E_CHROMIUM_EXECUTABLE (the target IS Electron, so the engine under test is the product's own).
# gulp's _refreshEnv() overwrites PATH from the registry before it checks for java and mvn, so the
# toolchain has to be on the Machine PATH for this to work at all - see plan 6.8/6.8.1.
# Put the VM's checkout on origin/main before a Windows run, so it tests pushed code and says which. Strictly a
# fast-forward: never reset, clean or checkout -- (plan §0.3). A tree with local changes or a history that cannot
# fast-forward stops the run and changes nothing. The Linux lane tests this host's working tree as it is, so a
# difference between the two (unpushed or uncommitted work here) is printed, not hidden.
# RELEASE_PIN=<commit> (an execution pinned by the orchestrator, sync_host_repo): the VM goes to that commit instead, by the
# same fast-forward, and must then be exactly on it.
win_sync_repo() {
  local vm host dirty target="origin/main"
  [ -z "${RELEASE_PIN:-}" ] || target=$(git -C "$REPO" rev-parse --verify -q "$RELEASE_PIN^{commit}") ||
    { echo "FAIL  no commit $RELEASE_PIN (RELEASE_PIN) in this checkout." >&2; return 2; }
  win_ssh "git -C $WIN_REPO fetch -q origin" >/dev/null 2>&1 ||
    { echo "FAIL  the VM could not fetch origin (no network to GitHub?) - not running on code of unknown age." >&2; return 2; }
  dirty=$(win_ssh "git -C $WIN_REPO status --porcelain --untracked-files=no" 2>&1 | tr -d '\r')
  [ -z "$dirty" ] || {
    echo "FAIL  the VM's checkout has local changes to tracked files; nothing was touched:" >&2
    printf '%s\n' "$dirty" | head -10 >&2; return 2; }
  win_ssh "git -C $WIN_REPO merge -q --ff-only $target" >/dev/null 2>&1 ||
    { echo "FAIL  the VM's checkout cannot fast-forward to ${target:0:11} (diverged or not on main); nothing was changed." >&2; return 2; }
  if [ "$target" != origin/main ]; then
    vm=$(win_ssh "git -C $WIN_REPO rev-parse HEAD" 2>/dev/null | tr -d '\r' | tail -1)
    [ "$vm" = "$target" ] ||
      { echo "FAIL  the VM is at ${vm:0:8}, the execution is pinned to ${target:0:8}: a checkout past the pin is never moved back; nothing was changed." >&2; return 2; }
    echo "PINNED  the VM on ${target:0:8} (RELEASE_PIN)" >&2
  fi
  vm=$(win_ssh "git -C $WIN_REPO rev-parse --short HEAD" 2>/dev/null | tr -d '\r' | tail -1)
  host=$(git -C "$REPO" rev-parse --short HEAD 2>/dev/null)
  echo "WIN_E2E_COMMIT=$vm"
  WIN_LANE_COMMIT=$vm
  [ "$vm" = "$host" ] || echo "WARN  this host is at $host, the VM tests $vm: the Linux lane and this one are not testing the same commit." >&2
  [ -z "$(git -C "$REPO" status --porcelain --untracked-files=no 2>/dev/null)" ] ||
    echo "WARN  this host has uncommitted changes; the VM cannot see them." >&2
  return 0
}

# The Windows twin of prepare_package: the VM's package (asbl\\target\\package) is what its testground is copied
# from, and nothing else rebuilds it. Runs asbl\\pack-prepare-for-e2e.bat UNCHANGED, on the desktop, when the
# stamp left by the last successful run is not the VM's commit.
win_prepare_package() {
  local vm built pkg="$WIN_REPO\\asbl\\target\\package"
  vm=$(win_ssh "git -C $WIN_REPO rev-parse --short HEAD" 2>/dev/null | tr -d '\r' | tail -1)
  [ -n "$vm" ] || { echo "FAIL  could not read the VM's commit" >&2; return 2; }
  built=$(win_ssh "type $pkg\\.built-from" 2>/dev/null | tr -d '\r' | tail -1)
  if [ "$built" = "$vm" ] && win_ssh "if exist $pkg\\verified-db-noexe\\DataPallas echo yes" 2>/dev/null | grep -q yes; then
    echo "WIN_E2E_PACKAGE=current ($vm)"
    return 0
  fi
  # a re-run between the executions (e2e-package in E2E_REUSE_BUILD, reuse_build_ok): the package of an earlier commit when
  # nothing it ships changed since; asbl/ci/release-rerun.sh reads this line to know which package the lane used
  if [ -n "$built" ] && reuse_listed e2e-package && win_ssh "if exist $pkg\\verified-db-noexe\\DataPallas echo yes" 2>/dev/null | grep -q yes &&
     reuse_build_ok e2e-package "$built" "$vm"; then
    echo "WIN_E2E_PACKAGE=reused ($built for $vm)"
    return 0
  fi
  if reuse_listed e2e-package; then
    echo "FAIL  the VM's package is built from '${built:-nothing}', not usable for $vm, and a re-run builds nothing (E2E_REUSE_BUILD): rebuild it first (asbl/ci/release-rerun.sh with REBUILD=yes)" >&2
    return 2
  fi
  echo "WIN_E2E_PACKAGE=stale (built from '${built:-nothing}', the VM is at $vm) - running pack-prepare-for-e2e.bat on the desktop"
  win_ssh "if exist $pkg\\.built-from del /q $pkg\\.built-from" >/dev/null 2>&1
  # The package's web-component bundle is built by `vite build` in frend\rb-webcomponents, which needs its devDependencies
  # (daisyui). The Linux lane installs them in npm_install; nothing did here, so the bundle was missing from the package
  # of the 2026-10-19 run-all C build while the prepare step still ended with BUILD SUCCESS.
  win_run npmwc "$WIN_REPO\\frend\\rb-webcomponents" 'npm ci --force' || {
    echo "!!! npm ci in frend\\rb-webcomponents failed on the VM" >&2; return 1; }
  win_wc_lock_stamp
  # A build killed by an earlier run (win_run_stop only ends the step's own cmd.exe) can leave Maven and its test JVM
  # alive, holding the files this step deletes: the 2026-10-03 rerun then "finished" in 3 minutes with exit 0 and no
  # package. Only processes of the CI's private toolchain (C:\ci\tools) are touched.
  win_ps >/dev/null 2>&1 <<'PS'
Get-CimInstance Win32_Process -Filter "Name='java.exe'" |
  Where-Object { $_.CommandLine -like '*C:\ci\tools\*' } |
  ForEach-Object { & taskkill /pid $_.ProcessId /t /f 2>&1 | Out-Null }
PS
  # mvn writes to the bat's own log, so that file growing is the proof of life. The step runs the product's whole
  # JUnit suite (NoExeAssembler's `mvn clean install` has no -DskipTests) and one test class is quiet for 13+
  # minutes, so the silence budget is the same as the cap: 40 minutes of it killed the first run (2026-10-03).
  WIN_RUN_WATCH="$WIN_REPO\\asbl\\pack-prepare-for-e2e.log" WIN_RUN_TIMEOUT=14400 WIN_RUN_STALL=7200 \
    win_run prepare "$WIN_REPO\\asbl" 'pack-prepare-for-e2e.bat' || {
      echo "!!! the prepare step failed; its log is asbl\\pack-prepare-for-e2e.log on the VM" >&2; return 1; }
  win_ssh "if not exist $pkg\\verified-db-noexe\\DataPallas exit /b 1" >/dev/null 2>&1 ||
    { echo "!!! the prepare step did not produce verified-db-noexe" >&2; return 1; }
  win_ssh ">\"$pkg\\.built-from\" echo $vm" >/dev/null 2>&1
  echo "WIN_E2E_PACKAGE=built ($vm)"
}

# win_wc_lock_stamp: after an npm ci in frend\\rb-webcomponents, the lock it installed from, so a green pack can tell its
# package was built on the same modules (win_package_inputs_check). Shared by win_prepare_package and win_npm_fresh.
win_wc_lock_stamp() {
  win_ps >/dev/null 2>&1 <<PS
\$wc = '$WIN_REPO\\frend\\rb-webcomponents'
(Get-FileHash -Algorithm SHA256 (Join-Path \$wc 'package-lock.json')).Hash.ToLower() | Set-Content -NoNewline (Join-Path \$wc 'node_modules\\.npm-ci-lock.sha256')
PS
}

# win_npm_fresh: before every pack-datapallas.bat, the npm modules it builds on, installed fresh for the VM's commit the
# way the Linux lanes' npm_install does: frend\\rb-webcomponents by `npm ci --force` (exactly its lock), frend\\reporting
# by `npm install --force --no-save` (its lock is behind package.json, which npm ci refuses; --no-save leaves git
# untouched). Each node_modules is deleted first and must be gone. The owner, 2026-12-10: "the packaging on windows must be
# clean". Before this, nothing installed frend\\reporting's modules on the VM: the 16.7.2 pack's `npm prune --force` ran on
# modules of an unknown day, older than package.json. The pack's own clean (dist, target, our Maven artifacts) is
# unchanged; the .bat stays as it is. Measured on the CI VM: frend\\reporting's install about 16 minutes (959 s, cold).
# WIN_NPM_FRESH_DRY=yes prints the plan and runs nothing (a dry release).
win_npm_fresh() {
  local wc="$WIN_REPO\\frend\\rb-webcomponents" rep="$WIN_REPO\\frend\\reporting" d out
  if [ "${WIN_NPM_FRESH_DRY:-no}" = yes ]; then
    echo "dry run: would delete the node_modules of frend\\rb-webcomponents and frend\\reporting on the VM, then npm ci --force and npm install --force --no-save there (win_npm_fresh), before the pack"
    return 0
  fi
  for d in "$wc" "$rep"; do
    out=$(win_ps 2>&1 <<PS | tr -d '\r'
\$m = Join-Path '$d' 'node_modules'
if (Test-Path \$m) { & cmd.exe /d /c "rmdir /s /q \`"\$m\`"" 2>&1 | Out-Null }
if (Test-Path \$m) { 'NPM_FRESH_GONE=no' } else { 'NPM_FRESH_GONE=yes' }
PS
)
    printf '%s\n' "$out" | grep -qx 'NPM_FRESH_GONE=yes' ||
      { echo "FAIL  the npm modules in $d\\node_modules could not be deleted on the VM (a process still holds them?): the pack does not run on old modules"; return 1; }
  done
  echo "WIN_NPM_FRESH=deleted the node_modules of frend\\rb-webcomponents and frend\\reporting"
  WIN_RUN_ENV="" WIN_RUN_TIMEOUT=3600 WIN_RUN_STALL=1800 win_run npm-fresh-wc "$wc" 'npm ci --force' ||
    { echo "FAIL  npm ci --force in frend\\rb-webcomponents failed on the VM: no pack"; return 1; }
  win_wc_lock_stamp
  WIN_RUN_ENV="" WIN_RUN_TIMEOUT=5400 WIN_RUN_STALL=1800 win_run npm-fresh-reporting "$rep" 'npm install --force --no-save' ||
    { echo "FAIL  npm install --force --no-save in frend\\reporting failed on the VM: no pack"; return 1; }
  echo "WIN_NPM_FRESH=installed: npm ci --force in frend\\rb-webcomponents, npm install --force --no-save in frend\\reporting"
}

# win_package_inputs_check <the pack's commit> [stable]: the PowerShell lines that check the pack's NoExe package is the e2e
# package of that commit, as pack-prepare-for-e2e.bat would make it: the package there, the checkout still on that commit
# with no tracked file changed, and frend\rb-webcomponents' modules installed from that commit's lock (the hash
# win_prepare_package records at its npm ci). A check not met ends the script with a 'NO <why>' line. Shared by
# win_stamp_package_after_pack (the pack's own VM) and win_package_ready (a copy for the round's other VMs), which end the
# script with 'YES'. stable: only the checks a pack cannot change while it goes (the commit, the modules' lock), which
# win_package_ready asks at every look, so a copy that can never be made is known at once, not when the pack's line comes.
win_package_inputs_check() {
  local pkg="$WIN_REPO\\asbl\\target\\package" stable="${2:-}"
  cat <<PS
\$repo = '$WIN_REPO'
\$wc = Join-Path \$repo 'frend\\rb-webcomponents'
PS
  [ "$stable" = stable ] || cat <<PS
if (-not (Test-Path '$pkg\\verified-db-noexe\\DataPallas')) { 'NO the pack left no verified-db-noexe in asbl\\target\\package'; exit 0 }
PS
  cat <<PS
if ((& git -C \$repo rev-parse HEAD) -ne '$1') { 'NO the checkout is no longer on the commit the pack packed'; exit 0 }
PS
  [ "$stable" = stable ] || cat <<PS
if (& git -C \$repo status --porcelain --untracked-files=no) { 'NO the pack left tracked files changed'; exit 0 }
PS
  cat <<PS
\$rec = Join-Path \$wc 'node_modules\\.npm-ci-lock.sha256'
if (-not (Test-Path \$rec)) { 'NO no record of the npm ci that installed the rb-webcomponents modules'; exit 0 }
if ((Get-Content -Raw \$rec).Trim() -ne (Get-FileHash -Algorithm SHA256 (Join-Path \$wc 'package-lock.json')).Hash.ToLower()) {
  'NO the rb-webcomponents modules come from another package-lock.json'; exit 0 }
PS
}

# win_stamp_package_after_pack <the pack's commit>: after a green pack, the VM's e2e package is the one pack-prepare-for-e2e.bat
# would make (the pack's first assembler is the same NoExeAssembler, on the same files), but the pack's clean removed its
# stamp: written again, the prepare's own way, so the lanes after the pack prepare nothing. Only when the pack changed none
# of the package's inputs (win_package_inputs_check). Otherwise nothing is written, and the next lane prepares, as before.
# Never fails the pack: it says why it wrote no stamp.
win_stamp_package_after_pack() {
  local pkg="$WIN_REPO\\asbl\\target\\package" out vm why
  out=$({ win_package_inputs_check "$1"; echo "'YES'"; } | win_ps 2>&1 | tr -d '\r')
  if [ "$(printf '%s\n' "$out" | tail -1)" = YES ] && vm=$(win_ssh "git -C $WIN_REPO rev-parse --short HEAD" 2>/dev/null | tr -d '\r' | tail -1) &&
     [ -n "$vm" ] && win_ssh ">\"$pkg\\.built-from\" echo $vm" >/dev/null 2>&1; then
    echo "WIN_E2E_PACKAGE=kept by the pack ($vm): its NoExe package is the e2e package of this commit, the lanes after it prepare nothing"
  else
    why=$(printf '%s\n' "$out" | sed -n 's/^NO //p' | tail -1)
    echo "WIN_E2E_PACKAGE=not stamped after the pack (${why:-the VM did not answer the check}): the next lane prepares it"
  fi
  return 0
}

# ---- one e2e package per pin, from the pack (a release round with more VMs) ----
# The pack's first assembler is the NoExeAssembler that pack-prepare-for-e2e.bat runs alone, and the pack's later
# assemblers only read its asbl\target\package\verified-db-noexe. So once this pack's asbl\pack-datapallas.log holds
# 'FINISHED Assembler:NoExeAssembler' (printed after its verify(), about an hour in), the round's other VMs take a copy of
# that folder instead of building their own (an hour each, and the product's whole JUnit suite): one archive, made on the
# pack's VM while the pack goes on, brought to this host and checked by its sha256 (win_package_pull), then put on each
# VM, its stamp written last (win_package_put). A VM whose stamp is the pin's already takes nothing. When no copy can be
# made (the pack red before that line, a check of win_package_inputs_check not met, a copy red), the VM prepares its own,
# as before (win_package_from_pack). The record beside the archive tells each VM's part which it is: <archive>.sha256
# ("sha256 <hex>", "files <n>", "commit <full>"), or <archive>.none (one line: why there is no copy).
WIN_PACKAGE_LINE='FINISHED Assembler:NoExeAssembler'   # AssemblerTest#assembleDataPallasAndDataPallasServer, after verify()

# win_package_ready <the pin> <the pack's start on the VM's clock, in ticks>: one look at the pack's VM (WIN_VM): 'YES'
# (this pack's NoExeAssembler finished and win_package_inputs_check holds), 'WAIT <why>' (not yet) or 'NO <why>' (no copy
# can be made: the checks a pack cannot change are asked first, at every look). This pack's log is the one written after
# the pack started, on the VM's own clock (WIN_PACK_LOG_SINCE=, which win_release prints before pack-datapallas.bat): an
# earlier pack's log, which holds the line too, is never read as this one's. The VM's clock, not this host's: a VM may
# start hours off until its time service corrects it.
win_package_ready() {
  local out
  case "${2:-}" in ''|*[!0-9]*) echo "NO the pack's start on the VM's clock is unknown (no WIN_PACK_LOG_SINCE= number)"; return 0 ;; esac
  out=$({ win_package_inputs_check "$1" stable; cat <<PS
\$log = '$WIN_REPO\\asbl\\pack-datapallas.log'
if (-not (Test-Path \$log)) { 'WAIT this pack has written no asbl\\pack-datapallas.log yet'; exit 0 }
if ((Get-Item \$log).LastWriteTimeUtc.Ticks -lt [long]'$2') { 'WAIT asbl\\pack-datapallas.log is an earlier pack''s (written before this pack started)'; exit 0 }
if (-not (Select-String -Path \$log -SimpleMatch '$WIN_PACKAGE_LINE' -Quiet)) { 'WAIT this pack''s NoExeAssembler has not finished yet'; exit 0 }
PS
    win_package_inputs_check "$1"; echo "'YES'"; } | win_ps 2>&1 | tr -d '\r' | grep -E '^(YES|WAIT|NO)( |$)' | tail -1)
  echo "${out:-WAIT the VM did not answer the check}"
}

# win_package_archive <archive on this host> <commit>: on the VM (WIN_VM), the archive of its verified-db-noexe (tar.exe,
# in C:\dp-ci\tmp), brought to <archive>, its sha256 checked here, the VM's copy removed, and the record <archive>.sha256
# written last (the archive's sha256, its file count, <commit>). Exit 1 with the reason on its last line.
win_package_archive() {
  local archive="$1" commit="$2" remote_tar out sha files t0
  t0=$(date +%s)
  remote_tar="C:\\dp-ci\\tmp\\$(basename "$archive")"
  rm -f "$archive" "$archive.part" "$archive.sha256"
  out=$(win_ps 2>&1 <<PS | tr -d '\r'
\$pkg = '$WIN_REPO\\asbl\\target\\package'
\$tar = '$remote_tar'
New-Item -ItemType Directory -Force (Split-Path \$tar) | Out-Null
Remove-Item \$tar -Force -ErrorAction SilentlyContinue
& tar.exe -cf \$tar -C \$pkg verified-db-noexe 2>&1 | Select-Object -Last 3
if (\$LASTEXITCODE -ne 0) { "FAIL tar.exe exit \$LASTEXITCODE"; exit 1 }
'FILES ' + (Get-ChildItem -Recurse -File -Force (Join-Path \$pkg 'verified-db-noexe')).Count
'SHA256 ' + (Get-FileHash -Algorithm SHA256 \$tar).Hash.ToLower()
PS
)
  sha=$(sed -n 's/^SHA256 \([0-9a-f]\{64\}\)$/\1/p' <<< "$out" | tail -1)
  files=$(sed -n 's/^FILES \([0-9][0-9]*\)$/\1/p' <<< "$out" | tail -1)
  if [ -z "$sha" ] || [ -z "$files" ]; then echo "the archive on VM $WIN_VM failed: $(tail -3 <<< "$out" | paste -sd' ')"; return 1; fi
  if ! win_pull "$(printf '%s' "$remote_tar" | tr '\\' '/')" "$archive.part"; then
    win_ssh "del /q $remote_tar" >/dev/null 2>&1; rm -f "$archive.part"
    echo "the archive could not be brought from VM $WIN_VM to this host"; return 1
  fi
  win_ssh "del /q $remote_tar" >/dev/null 2>&1   # the VM's copy is never left behind
  [ "$(sha256sum "$archive.part" | cut -d' ' -f1)" = "$sha" ] ||
    { rm -f "$archive.part"; echo "the archive brought to this host is not VM $WIN_VM's (sha256)"; return 1; }
  mv "$archive.part" "$archive"
  printf 'sha256 %s\nfiles %s\ncommit %s\n' "$sha" "$files" "$commit" > "$archive.sha256.tmp" && mv "$archive.sha256.tmp" "$archive.sha256"
  echo "WIN_E2E_PACKAGE_ARCHIVE=$archive sha256=${sha:0:16}... files=$files took=$(( $(date +%s) - t0 ))s"
}

# win_package_archive_by_hand <archive on this host>: `dp-ci.sh win package-archive`, for a person or an agent who moves a
# package without a round (a measure, a VM made again): the VM's package only when its stamp is its checkout's commit,
# which the record then names; the round's own path is win_package_pull, with its checks.
win_package_archive_by_hand() {
  local pkg="$WIN_REPO\\asbl\\target\\package" short built full
  [ -n "${1:-}" ] || { echo "usage: dp-ci.sh win package-archive <archive on this host>"; return 2; }
  short=$(win_ssh "git -C $WIN_REPO rev-parse --short HEAD" 2>/dev/null | tr -d '\r' | tail -1)
  full=$(win_ssh "git -C $WIN_REPO rev-parse HEAD" 2>/dev/null | tr -d '\r' | tail -1)
  built=$(win_ssh "type $pkg\\.built-from" 2>/dev/null | tr -d '\r' | tail -1)
  [ -n "$short" ] && [ "$built" = "$short" ] ||
    { echo "FAIL  VM $WIN_VM's package is built from '${built:-nothing}', its checkout is at ${short:-?}: nothing archived"; return 1; }
  win_package_archive "$1" "$full"
}

# win_package_pull <archive on this host> <the pin> <the pack's start on the VM's clock, in ticks>: on the pack's VM
# (WIN_VM), while the pack goes on: waits for win_package_ready (a look every WIN_PACKAGE_POLL seconds, 60), then
# win_package_archive. No copy (the pack's part ended, WIN_PACKAGE_PACK_RC there, before its NoExeAssembler finished; a
# check not met; WIN_PACKAGE_WAIT_SECS passed, 8 h as the pack's own cap; the archive or its copy red): <archive>.none
# with why, exit 1, and each VM prepares its own. Exit 0 with the archive and its record there.
win_package_pull() {
  local archive="$1" pin="$2" since="${3:-}" ready why="" began
  rm -f "$archive" "$archive.part" "$archive.sha256" "$archive.none"
  began=$(date +%s)
  echo "WIN_E2E_PACKAGE_WAIT VM $WIN_VM's asbl\\pack-datapallas.log, written after ${since:-?} on the VM's clock, to hold '$WIN_PACKAGE_LINE'; a look every ${WIN_PACKAGE_POLL:-60}s"
  while :; do
    ready=$(win_package_ready "$pin" "$since")
    case "$ready" in YES) break ;; NO\ *) why="a check not met: ${ready#NO }"; break ;; esac
    if [ -n "${WIN_PACKAGE_PACK_RC:-}" ] && [ -f "$WIN_PACKAGE_PACK_RC" ]; then
      # the pack ended: one last look, its line may have come just before its end
      ready=$(win_package_ready "$pin" "$since")
      case "$ready" in
        YES) ;;
        NO\ *) why="a check not met: ${ready#NO }" ;;
        *) why="the pack ended before its NoExeAssembler finished (${ready#WAIT })" ;;
      esac
      break
    fi
    [ $(( $(date +%s) - began )) -lt "${WIN_PACKAGE_WAIT_SECS:-28800}" ] ||
      { why="no '$WIN_PACKAGE_LINE' after $(( ($(date +%s) - began) / 60 )) min (${ready#WAIT })"; break; }
    sleep "${WIN_PACKAGE_POLL:-60}"
  done
  if [ -z "$why" ]; then
    echo "WIN_E2E_PACKAGE_READY at=$(date -u +%Y-%m-%dT%H:%M:%SZ) after=$(( $(date +%s) - began ))s: this pack's NoExeAssembler finished, the checks hold"
    why=$(win_package_archive "$archive" "$pin") && { printf '%s\n' "$why"; return 0; }
    why=$(tail -1 <<< "$why")
  fi
  rm -f "$archive" "$archive.part"
  echo "$why" > "$archive.none"
  echo "WIN_E2E_PACKAGE_NONE $why: each VM of the round prepares its own"
  return 1
}

# win_package_put <archive on this host>: on a VM of the round (WIN_VM), the pack's e2e package from the archive and the
# record win_package_archive wrote, for the commit the record names, which the VM's checkout must be on: the old package
# and its stamp removed first, the archive copied and checked (sha256), unpacked into asbl\target\package and counted,
# the two POMs of that commit installed into the VM's Maven repository (step package-poms, below), then the stamp
# (.built-from) written last, as win_prepare_package writes it. Exit 1 with nothing stamped on any failure.
win_package_put() {
  local archive="$1" pkg="$WIN_REPO\\asbl\\target\\package" sha files commit vm short remote_tar out t0
  t0=$(date +%s)
  sha=$(sed -n 's/^sha256 //p' "$archive.sha256" 2>/dev/null); files=$(sed -n 's/^files //p' "$archive.sha256" 2>/dev/null)
  commit=$(sed -n 's/^commit //p' "$archive.sha256" 2>/dev/null)
  [ -n "$sha" ] && [ -n "$files" ] && [ -n "$commit" ] && [ -f "$archive" ] || { echo "FAIL  no archive with its record at $archive"; return 1; }
  vm=$(win_ssh "git -C $WIN_REPO rev-parse HEAD" 2>/dev/null | tr -d '\r' | tail -1)
  [ "$vm" = "$commit" ] || { echo "FAIL  VM $WIN_VM's checkout is at ${vm:0:8}, the package is of ${commit:0:8}"; return 1; }
  short=$(win_ssh "git -C $WIN_REPO rev-parse --short HEAD" 2>/dev/null | tr -d '\r' | tail -1)
  [ -n "$short" ] || { echo "FAIL  could not read VM $WIN_VM's commit"; return 1; }
  remote_tar="C:\\dp-ci\\tmp\\$(basename "$archive")"
  # the old package and its stamp first: a copy that fails half way leaves no package stamped as this commit's
  win_ssh "if exist $pkg\\.built-from del /q $pkg\\.built-from" >/dev/null 2>&1
  out=$(win_ps 2>&1 <<PS | tr -d '\r'
\$pkg = '$pkg'
Remove-Item (Join-Path \$pkg 'verified-db-noexe') -Recurse -Force -ErrorAction SilentlyContinue
if (Test-Path (Join-Path \$pkg 'verified-db-noexe')) { 'FAIL the old verified-db-noexe could not be removed (a process holds its files?)'; exit 1 }
New-Item -ItemType Directory -Force \$pkg, (Split-Path '$remote_tar') | Out-Null
'EMPTY'
PS
)
  grep -qx EMPTY <<< "$out" || { echo "FAIL  $(tail -1 <<< "$out")"; return 1; }
  win_scp "$archive" "$(printf '%s' "$remote_tar" | tr '\\' '/')" || { echo "FAIL  could not copy the archive to VM $WIN_VM"; return 1; }
  out=$(win_ps 2>&1 <<PS | tr -d '\r'
\$pkg = '$pkg'
\$tar = '$remote_tar'
\$sha = (Get-FileHash -Algorithm SHA256 \$tar).Hash.ToLower()
if (\$sha -ne '$sha') { "FAIL the archive on the VM is not the pack's (sha256 \$sha)"; Remove-Item \$tar -Force; exit 1 }
& tar.exe -xf \$tar -C \$pkg 2>&1 | Select-Object -Last 3
\$rc = \$LASTEXITCODE
Remove-Item \$tar -Force -ErrorAction SilentlyContinue
if (\$rc -ne 0) { "FAIL tar.exe exit \$rc"; exit 1 }
if (-not (Test-Path (Join-Path \$pkg 'verified-db-noexe\\DataPallas'))) { 'FAIL no verified-db-noexe\\DataPallas after unpacking'; exit 1 }
'FILES ' + (Get-ChildItem -Recurse -File -Force (Join-Path \$pkg 'verified-db-noexe')).Count
PS
)
  [ "$(sed -n 's/^FILES //p' <<< "$out" | tail -1)" = "$files" ] ||
    { echo "FAIL  the package unpacked on VM $WIN_VM: $(grep -E '^(FAIL|FILES)' <<< "$out" | tail -1) (the pack's: $files files)"; return 1; }
  # The parent POMs, as pack-prepare-for-e2e.bat and the Linux lane's maven_setup install them: the Electron lane's server
  # start (custom:compile-and-stage-backend-jars) builds bkend/common, reporting and server one by one, outside the
  # reactor, and each resolves its parent rb-product-DataPallas of this version from the VM's Maven repository. A VM that
  # only took copies has there the parents of its own last build: 16.6.4's first round on 2 VMs found 16.6.2's on VM b,
  # whose Electron light set then stopped in Maven before any test ("rb-product-DataPallas:pom:16.6.4 ... absent").
  WIN_RUN_TIMEOUT=1800 win_run package-poms "$WIN_REPO" \
    'mvn -B -ntp install -f xtra-tools/bild/common-scripts/maven/pom.xml && call mvn -B -ntp install -N -f pom.xml' ||
    { echo "FAIL  the parent POMs of $short not installed on VM $WIN_VM (step package-poms, above)"; return 1; }
  win_ssh ">\"$pkg\\.built-from\" echo $short" >/dev/null 2>&1 || { echo "FAIL  could not write the stamp on VM $WIN_VM"; return 1; }
  echo "WIN_E2E_PACKAGE=copied from the pack ($short): $files files, sha256 ${sha:0:16}..., took=$(( $(date +%s) - t0 ))s"
}

# win_package_from_pack: the part windows-package-<vm> of a release round with more VMs (asbl/ci/jenkins/release-orchestrator.sh,
# through win-e2e.sh package): the VM's checkout on the pin (win_sync_repo), then its e2e package: nothing when its stamp is
# that commit's already; else the pack's copy (WIN_PACKAGE_ARCHIVE, once its record <archive>.sha256 is there); else its own
# prepare (win_prepare_package), as when no copy can be made (<archive>.none, or the pull's part ended without a record:
# WIN_PACKAGE_PULL_RC) or the copy failed. Waits WIN_PACKAGE_WAIT_SECS at most (9 h: the pack's own cap, and an hour).
win_package_from_pack() {
  local archive="${WIN_PACKAGE_ARCHIVE:-}" pkg="$WIN_REPO\\asbl\\target\\package" vm built why="" began
  win_sync_repo || return $?
  vm=$(win_ssh "git -C $WIN_REPO rev-parse --short HEAD" 2>/dev/null | tr -d '\r' | tail -1)
  built=$(win_ssh "type $pkg\\.built-from" 2>/dev/null | tr -d '\r' | tail -1)
  if [ -n "$vm" ] && [ "$built" = "$vm" ] && win_ssh "if exist $pkg\\verified-db-noexe\\DataPallas echo yes" 2>/dev/null | grep -q yes; then
    echo "WIN_E2E_PACKAGE=current ($vm): no copy needed"
    return 0
  fi
  if [ -z "$archive" ]; then why="no archive named (WIN_PACKAGE_ARCHIVE)"
  else
    echo "WIN_E2E_PACKAGE_WAIT the pack's copy (this VM's is built from '${built:-nothing}', the VM is at $vm): $archive.sha256"
    began=$(date +%s)
    while [ ! -f "$archive.sha256" ] && [ ! -f "$archive.none" ]; do
      if [ -n "${WIN_PACKAGE_PULL_RC:-}" ] && [ -f "$WIN_PACKAGE_PULL_RC" ]; then
        # the pull writes its record before it ends: none now = it ended without one
        [ -f "$archive.sha256" ] || [ -f "$archive.none" ] || why="the pull ended with no archive and no reason"
        break
      fi
      [ $(( $(date +%s) - began )) -lt "${WIN_PACKAGE_WAIT_SECS:-32400}" ] || { why="no copy after $(( ($(date +%s) - began) / 60 )) min"; break; }
      sleep "${WIN_PACKAGE_POLL:-30}"
    done
    if [ -z "$why" ] && [ -f "$archive.sha256" ]; then
      win_package_put "$archive" && return 0
      why="the copy failed (above)"
    elif [ -z "$why" ]; then why=$(cat "$archive.none" 2>/dev/null)
    fi
  fi
  echo "WIN_E2E_PACKAGE=not copied from the pack (${why:-no reason given}): VM $WIN_VM prepares its own"
  win_prepare_package
}

# Docker Desktop is a hard prerequisite of both Windows lanes, not an optional extra: every containerised
# app the specs start (analytics-olap, apps-agora, apps-cms-wordpress, apps-custom and the
# grails/nextjs family) goes through e2e/helpers/docker-test-helper.ts. With the daemon down they
# do NOT fail fast - each one walks into "Please start Docker before - Docker is NEEDED to run
# this", gets retried, and the run carries on for hours collecting failures that mean nothing.
# The 2026-09-21 full run lost its first 2h19m and ~20 tests that way (plan 6.18). Five seconds
# of asking the VM, before the testground is touched, is the whole fix. Docker Desktop does not start
# by itself after a VM restart. Each lane asks at its very top, before the sync (prereq vm-docker), after win_vm_ready has
# restarted one that does not answer.
win_docker_ok() {
  local dockerv
  dockerv=$(WIN_SSH_SECS=$WIN_DOCKER_ANSWER_SECS win_ssh 'docker info --format "{{.ServerVersion}}"' 2>&1 | tr -d '\r' | tail -1)
  case "$dockerv" in
    ''|*[Ee]rror*|*'cannot connect'*|*'not running'*|*'dockerDesktopLinuxEngine'*)
      echo "FAIL  Docker Desktop is not running on the VM - the e2e suite needs it." >&2
      echo "      docker info said: ${dockerv:-<no output>}" >&2
      echo "      Start it in the VM's desktop session, wait until 'docker info' answers, re-run." >&2
      return 2 ;;
  esac
  echo "WIN_E2E_DOCKER=$dockerv"
}

# win_docker_answers <secs>: Docker Desktop on the VM answers `docker info` within <secs> (win_run asks while an e2e set
# runs): 0 it did, 1 it did not (no answer, or an error instead of its version), 2 the VM itself was not reached
# (ssh's 255: not Docker's silence; win_run's poll says so).
win_docker_answers() {
  local out rc
  out=$(WIN_SSH_SECS="$1" win_ssh 'docker info --format "{{.ServerVersion}}"' 2>&1); rc=$?
  [ "$rc" != 255 ] || return 2
  [[ "$(printf '%s\n' "$out" | tr -d '\r' | tail -1)" =~ ^[0-9]+\.[0-9]+ ]]
}

# What gulp's _startServerAndDoX finds on the VM before it starts the server (frend/reporting/scripts-dev/gulp/utils.js):
# PATH and JAVA_HOME read again from the registry, Machine then User (_refreshEnv), `java -version` runs (_isJavaAvailable),
# mvn or mvn.cmd in a folder of that PATH (_isMavenAvailable). Prints VM_JAVA=<version>|missing|unknown and
# VM_MVN=found|missing. Only reads.
win_java_probe() {
  win_ps 2>/dev/null <<'PS' | tr -d '\r'
$m = [Environment]::GetEnvironmentVariable('Path', 'Machine'); $u = [Environment]::GetEnvironmentVariable('Path', 'User')
if ($m -or $u) { $env:Path = (@($m, $u) | Where-Object { $_ }) -join ';' }
$h = [Environment]::GetEnvironmentVariable('JAVA_HOME', 'Machine'); if (-not $h) { $h = [Environment]::GetEnvironmentVariable('JAVA_HOME', 'User') }
if ($h) { $env:JAVA_HOME = $h }
$v = @(& cmd.exe /c 'java -version 2>&1')
if ($LASTEXITCODE -ne 0) { 'VM_JAVA=missing' } elseif (($v -join "`n") -match 'version "([^"]+)"') { 'VM_JAVA=' + $matches[1] } else { 'VM_JAVA=unknown' }
$mvn = @($env:Path.Split(';') | Where-Object { $d = $_; $d -and @('mvn', 'mvn.cmd' | Where-Object { try { Test-Path -LiteralPath (Join-Path $d $_) -PathType Leaf } catch { $false } }).Count })
if ($mvn.Count) { 'VM_MVN=found' } else { 'VM_MVN=missing' }
PS
}

# prereq <check...>: what a job needs, checked in seconds before it starts anything slow. Every Linux task checks docker
# first (the launcher below), each Windows lane its own set at its top, and a caller checks before its own slow part
# (dp-ci.sh prereq ..., dp-ci.sh win prereq <lane>: step 1's Jenkinsfile, jenkins/release-demos.sh, the release preflight
# asbl/ci/release-publish.sh). One line per check, OK <what> or MISSING <what>: <what to do>, every check run even after
# one fails (NOT CHECKED: it needs something MISSING above); then PREREQUISITES OK, exit 0, or PREREQUISITES MISSING
# (<n>), exit 1. The checks only read. Names only: never the VM's address, never a value of win-ci.env.
#   docker                 this host's Docker engine answers (docker info)
#   vm                     win-ci.env's settings, and the VM answers over SSH
#   vm-docker              Docker Desktop runs on the VM (win_docker_ok)
#   vm-java                Java 17 runs from the VM's PATH as the registry has it (gulp's java test, win_java_probe); it is
#                          also the Java startServer.bat runs on
#   vm-mvn                 Maven on that PATH (gulp's Maven test); without it gulp tests the Install screen, not the app
#   vm-free                no other Windows run is going (win-e2e.pid; a run checking from inside its own driver is not "other")
#   publish-target <task>  the publish target of publish-demo-datapallas.com (load_publish_target),
#                          nothing published
prereq() {
  local c n names miss=0 vm_ok=0 v pid p t java="" pidfile
  while [ "$#" -gt 0 ]; do
    c=$1; shift
    case "$c" in
      docker)
        if v=$(timeout 30 docker info --format '{{.ServerVersion}}' 2>/dev/null) && [ -n "$v" ]; then
          echo "OK the Docker engine on this host answers ($v)"
        else
          echo "MISSING a running Docker engine on this host: start it (systemctl start docker), then run the job again"
          miss=$((miss + 1))
        fi ;;
      vm)
        names=""
        for n in WIN_HOST WIN_USER WIN_SSH_KEY WIN_KNOWN_HOSTS WIN_REPO; do [ -n "${!n}" ] || names="$names $n"; done
        if [ -n "$names" ]; then
          names="${names# }"; echo "MISSING ${names// /, } in $WIN_CI_CONF: the Windows VM's settings (root-only, chmod 600; see its comments at the top of asbl/ci/dp-ci.sh)"
          miss=$((miss + 1))
        elif ! win_ssh ver >/dev/null 2>&1; then
          echo "MISSING an answer from the Windows VM over SSH (the VM of $WIN_CI_CONF): start the VM, or repair its SSH, then run the job again"
          miss=$((miss + 1))
        else
          echo "OK the Windows VM answers over SSH"; vm_ok=1
        fi ;;
      vm-docker)
        if [ "$vm_ok" != 1 ]; then
          echo "NOT CHECKED Docker Desktop on the Windows VM: it needs the VM above"
        elif v=$(win_docker_ok 2>/dev/null); then
          echo "OK Docker Desktop runs on the Windows VM (${v#WIN_E2E_DOCKER=})"
        else
          echo "MISSING Docker Desktop running on the Windows VM (a Windows run restarts it first: the WIN_DOCKER lines above, when there are any, say how that went): start it in the VM's desktop session, wait until docker info answers, then run the job again"
          miss=$((miss + 1))
        fi ;;
      vm-java|vm-mvn)
        if [ "$vm_ok" != 1 ]; then
          echo "NOT CHECKED $([ "$c" = vm-java ] && echo 'Java 17' || echo Maven) on the Windows VM: it needs the VM above"
          continue
        fi
        [ -n "$java" ] || java=$(win_java_probe)
        if [ "$c" = vm-mvn ]; then
          if [ "$(printf '%s\n' "$java" | sed -n 's/^VM_MVN=//p')" = found ]; then
            echo "OK Maven (mvn) on the Windows VM's PATH (as the registry has it, read the way gulp reads it)"
          else
            echo "MISSING Maven (mvn) on the Windows VM: no mvn or mvn.cmd in a folder of the PATH the registry gives (Machine, then User, as gulp reads it); windows-vm-electron's gulp builds and starts the server with it, and without it tests the Install screen instead of the app (exit=no-server). Put Maven's bin folder on the machine PATH (choco install maven), then run the job again"
            miss=$((miss + 1))
          fi
          continue
        fi
        v=$(printf '%s\n' "$java" | sed -n 's/^VM_JAVA=//p')
        n=${v%%.*}; [ "$n" = 1 ] && { n=${v#1.}; n=${n%%.*}; }   # 1.8.0 -> 8
        case "$v" in
          ''|missing)
            echo "MISSING Java 17 on the Windows VM: java -version does not run from the PATH the registry gives (Machine, then User, as gulp reads it); windows-vm-electron's gulp starts the server with it and windows-vm-server's startServer.bat runs on it. Install it on the machine (choco install temurin17, as ensure_java_is_installed('17') in asbl/src/uat/resources/utilities.py does), then run the job again"
            miss=$((miss + 1)) ;;
          *)
            if [ "$n" -ge 17 ] 2>/dev/null; then
              echo "OK Java $v runs on the Windows VM (its PATH as the registry has it, read the way gulp reads it)"
            else
              echo "MISSING Java 17 on the Windows VM: the PATH the registry gives runs Java '$v'; windows-vm-electron's gulp starts the server with it and windows-vm-server's startServer.bat runs on it. Install Java 17 on the machine (choco install temurin17), then run the job again"
              miss=$((miss + 1))
            fi ;;
        esac ;;
      vm-free)
        pidfile=$(win_vm_pidfile)
        pid=$(cat "$pidfile" 2>/dev/null)
        p=$$
        while [ -n "$pid" ] && [ -n "$p" ] && [ "$p" -gt 1 ] && [ "$p" != "$pid" ]; do p=$(ps -o ppid= -p "$p" 2>/dev/null | tr -d ' '); done
        if [ -n "$pid" ] && [ "$p" != "$pid" ] && kill -0 "$pid" 2>/dev/null; then
          echo "MISSING a free Windows VM: another Windows run is going (pid $pid, $pidfile); wait until it ends (follow it: FOLLOW_PIDFILE=$pidfile bash asbl/ci/jenkins/follow-ci.sh attach), then run the job again"
          miss=$((miss + 1))
        else
          echo "OK no other Windows run is going"
        fi ;;
      publish-target)
        t=${1:-}; [ "$#" -gt 0 ] && shift
        case "$t" in
          publish-demo-datapallas.com) ;;
          *) echo "FAIL  prereq: publish-target needs publish-demo-datapallas.com (got '$t')"; return 2 ;;
        esac
        if v=$( (load_publish_target "$t") 2>&1 ); then
          echo "OK the publish target of $t (its settings and its docker-compose.yml; nothing published)"
        else
          v=$(printf '%s\n' "$v" | sed -n 's/^FAIL  //p' | head -1)
          echo "MISSING a ready publish target for $t: ${v:-its settings could not be read}; set it up (bash asbl/ci/dp-ci.sh $t with DRY_RUN=1 says how), then run the job again"
          miss=$((miss + 1))
        fi ;;
      *) echo "FAIL  prereq: unknown check '$c' (docker, vm, vm-docker, vm-java, vm-mvn, vm-free, publish-target <task>)"; return 2 ;;
    esac
  done
  if [ "$miss" = 0 ]; then echo "PREREQUISITES OK"; return 0; fi
  echo "PREREQUISITES MISSING ($miss): nothing was started. Fix what is listed above, then run the job again."
  return 1
}
# win prereq <lane>: what that Windows lane needs, for a caller to check before its own slow part (the lane checks the same
# at its top, but after the caller's build), plus vm-free: the caller is about to start a Windows run. First the VM is made
# ready, as at a lane's start (win_vm_ready), so what it can repair is not left to a person
win_prereq() {
  case "${1:-}" in e2e|docker-e2e|server-e2e|release)
    win_vm_ready || { echo "PREREQUISITES MISSING (1): nothing was started. Fix what is listed above, then run the job again."; return 1; } ;;
  esac
  case "${1:-}" in
    e2e)        prereq vm vm-docker vm-java vm-mvn vm-free ;;
    docker-e2e) prereq vm vm-docker docker vm-free ;;
    server-e2e) prereq vm vm-docker vm-java vm-free ;;
    release)    prereq vm vm-free ;;
    *) echo "usage: $0 win prereq e2e|docker-e2e|server-e2e|release"; return 2 ;;
  esac
}

# A build killed at its cap (win_run_stop only ends the step's process tree) leaves the app stacks its tests
# started running, and Docker Desktop's bind mounts keep their files open: after the killed run-all C #29,
# nine datapallas-agora-* containers held testground\e2e\_apps\...\synapse\homeserver.log, and #30's
# clean-testground retried for 20+ minutes until they were stopped by hand. Linux unlinks open files (its web
# and electron lanes take leftovers down for another reason: e2e_stacks_down), and its docker-server lane
# takes its stacks down itself. Only compose projects whose working directory is inside this checkout's
# testground are touched, and without -v.
# win_stacks_down server   also takes down, with -v, what the Docker server started through docker.sock: compose
# records the working dir the server passed, which is the container's own /app or the bundle's folder in
# whatever form Docker Desktop shows it to the container (the same rule as docker_server_down on Linux).
win_stacks_down() {
  local server=0
  [ "${1:-}" = server ] && server=1
  win_ps 2>&1 <<PS | tr -d '\r'
\$ErrorActionPreference = "Continue"
\$testground = '$WIN_REPO\\frend\\reporting\\testground\\'
\$server = $server
\$projects = @{}
foreach (\$id in (& docker ps -aq)) {
  # PowerShell 5.1 strips the quotes of {{.Label "..."}}, so the labels are read as JSON.
  \$labels = (& docker inspect \$id --format '{{json .Config.Labels}}') | ConvertFrom-Json
  \$dir = \$labels.'com.docker.compose.project.working_dir'
  \$project = \$labels.'com.docker.compose.project'
  if (-not (\$project -and \$dir)) { continue }
  if (\$dir.StartsWith(\$testground, [StringComparison]::OrdinalIgnoreCase)) { \$projects[\$project] = '' }
  elseif (\$server -and (\$dir -match '^/app(/|\$)' -or (\$dir -replace '\\\\', '/') -match '/frend/reporting/testground/docker-server/')) { \$projects[\$project] = '-v' }
}
foreach (\$project in \$projects.Keys) {
  if (\$projects[\$project]) { & docker compose -p \$project down -v --remove-orphans 2>&1 | Out-Null }
  else { & docker compose -p \$project down --remove-orphans 2>&1 | Out-Null }
  "WIN_E2E_LEFTOVER_STACK=\$project taken down"
}
PS
}

# e2e_stacks_down: the app containers an earlier run left up in this checkout's testground, stopped and removed before
# the web and electron lanes reset it (clean-testground). A killed run leaves them, and so does a spec whose stop never
# reaches the server after a failed start. Their bind mounts point into folders the reset deletes, and compose, finding
# their config unchanged, keeps them as they are: in the Agora's e2e (2026-12-04) code-server stayed unhealthy
# ("current working directory is outside of container mount namespace root") and the Agora never started.
# The Linux side of win_stacks_down, but container by container, not by compose project: this engine also runs other
# checkouts' stacks (an agent's own dev box), whose project names can be the same. Only containers whose compose
# working directory is inside this checkout's testground are touched; their volumes and networks stay.
e2e_stacks_down() {
  local tg="$REPO/frend/reporting/testground/" left
  left=$(docker ps -a --format '{{.ID}}|{{.Label "com.docker.compose.project"}}|{{.Label "com.docker.compose.project.working_dir"}}|{{.Names}}' |
    awk -F'|' -v tg="$tg" '$2 != "" && index($3, tg) == 1') || { echo "!!! apps: could not list the containers left in $tg"; return 1; }
  [ -n "$left" ] || return 0
  # shellcheck disable=SC2046  # container ids, one word each
  docker stop $(cut -d'|' -f1 <<< "$left") >/dev/null 2>&1
  # shellcheck disable=SC2046
  docker rm $(cut -d'|' -f1 <<< "$left") >/dev/null 2>&1
  # judged by what is still there: one that went away meanwhile is fine
  if docker ps -a --format '{{.ID}}' | grep -qxF -f <(cut -d'|' -f1 <<< "$left"); then
    echo "!!! apps: could not take down the containers left in $tg: $(cut -d'|' -f4 <<< "$left" | tr '\n' ' ')"; return 1
  fi
  awk -F'|' '{ names[$2] = names[$2] " " $4 } END { for (p in names) print "E2E_LEFTOVER_STACK=" p " taken down:" names[p] }' <<< "$left" | sort
}

# Playwright workers that are killed leave their playwright-artifacts-* folders in %TEMP% behind: on 2026-10-20
# there were 398 of them, 30.85 GB, with 12.9 GB free on C:. Each run makes its own new ones.
# WSL writes a crash dump into %TEMP%\wsl-crashes for each process that crashes in Docker Desktop's VM, keeping the
# last 10: on 2026-12-10 the Agora's voice worker died of SIGILL every 30 s there (no AVX in the VM's nested WSL2),
# 10 dumps of about 767 MB, 7.06 GB of C:. Those dumps go too (owner, 2026-12-10: "yes, tell the run to add the
# cleanup"), the dump files only; one line says what was freed.
# A DataPallas.exe start that fails leaves its unpacked app behind, NSIS's ns*.tmp folder in %TEMP%, 0.33 GB each (fix
# round 1's report, 16.7.4). Those folders go too, straight in %TEMP% only, except one a running DataPallas.exe uses: a
# running program inside it, or made since such a start (a start still unpacking). One line says what was freed.
win_temp_clean() {
  win_ps 2>&1 <<'PS' | tr -d '\r'
$left = @(Get-ChildItem -Path $env:TEMP -Directory -Filter 'playwright-artifacts-*' -ErrorAction SilentlyContinue)
$left | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
$freed = @($left | Where-Object { -not (Test-Path -LiteralPath $_.FullName) }).Count
"WIN_E2E_TEMP_FREED=$freed folders"
$dumps = @(Get-ChildItem -LiteralPath (Join-Path $env:TEMP 'wsl-crashes') -File -Filter 'wsl-crash-*.dmp' -ErrorAction SilentlyContinue)
$dumps | Remove-Item -Force -ErrorAction SilentlyContinue
$gone = @($dumps | Where-Object { -not (Test-Path -LiteralPath $_.FullName) })
$gb = [math]::Round(($gone | Measure-Object -Property Length -Sum).Sum / 1GB, 2)
"WIN_WSL_CRASHES_FREED=$($gone.Count) files, $gb GB"
$exes = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | ForEach-Object { $_.ExecutablePath } | Where-Object { $_ })
$since = Get-CimInstance Win32_Process -Filter "Name='DataPallas.exe'" -ErrorAction SilentlyContinue | Sort-Object CreationDate | Select-Object -First 1 -ExpandProperty CreationDate
$ns = @(Get-ChildItem -Path $env:TEMP -Directory -Filter 'ns*.tmp' -ErrorAction SilentlyContinue | Where-Object { $_.Name -like 'ns*.tmp' } | Where-Object {
  $in = $_.FullName + '\'; -not ($exes | Where-Object { $_.StartsWith($in, [StringComparison]::OrdinalIgnoreCase) }) -and -not ($since -and $_.CreationTime -ge $since) })
$nsBytes = @{}; foreach ($d in $ns) { $nsBytes[$d.FullName] = [int64](Get-ChildItem -LiteralPath $d.FullName -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum }
$ns | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
$nsGone = @($ns | Where-Object { -not (Test-Path -LiteralPath $_.FullName) })
$nsGb = [math]::Round((@($nsGone | ForEach-Object { $nsBytes[$_.FullName] }) | Measure-Object -Sum).Sum / 1GB, 2)
"WIN_NS_TMP_FREED=$($nsGone.Count) folders, $nsGb GB"
PS
}

# win_wsl_crashes_clear: the same dump files, cleared again while a step runs (win_run calls it every WIN_RUN_DUMPS_EVERY
# seconds): each Agora start in a light set writes 10 more, 7.5 GB, so clearing them before the run only was not enough. On
# 2026-12-11 they filled C: in the middle of a Canvas test (ENOSPC, 12.2 GB free at the start). A dump WSL is still writing
# stays for the next time. Prints "WSL_CRASHES <files> <bytes>", what it freed.
win_wsl_crashes_clear() {
  win_ps 2>/dev/null <<'PS' | tr -d '\r' | grep '^WSL_CRASHES '
$dumps = @(Get-ChildItem -LiteralPath (Join-Path $env:TEMP 'wsl-crashes') -File -Filter 'wsl-crash-*.dmp' -ErrorAction SilentlyContinue)
$dumps | Remove-Item -Force -ErrorAction SilentlyContinue
$gone = @($dumps | Where-Object { -not (Test-Path -LiteralPath $_.FullName) })
"WSL_CRASHES $($gone.Count) $([int64]($gone | Measure-Object -Property Length -Sum).Sum)"
PS
}

# ---------------------------------------------------------------------------
# THE VM MADE READY (win_vm_ready; owner, 2026-12-11: "Yes, do it NOW", "instead of us or me having to remember and do them
# adhoc and manually and still get blocked during the night when I sleep"). That night C: filled up in the middle of the
# Electron light set, Docker Desktop hung 23 s later, 38 tests failed, and the VM waited 5 hours for a person. So every
# Windows run starts with this, no person needed:
#   1. Docker Desktop does not answer (WIN_DOCKER_ANSWER_SECS): its own processes are ended by id and it is started again by
#      the VM's task dp-ci-dockerup, which is waited for (WIN_DOCKER_START_SECS); a second try stops WSL in between. Only
#      then prereq vm-docker says MISSING.
#   2. Docker's disk file (docker_data.vhdx) never gives space back to C: by itself: with WIN_DOCKER_SHRINK_GB or more empty
#      inside it (WIN_DOCKER_SHRINK_SHORT_GB when C: is short), its free blocks are trimmed, Docker Desktop and WSL are
#      stopped, diskpart compacts the file, and Docker is started again, whether that worked or not. The images, the volumes
#      and what each named volume holds are listed before and after: a difference stops the run. Nothing is pruned or reset.
#   3. WSL's crash dumps off at their source: maxCrashDumpCount=-1 under [wsl2] in the VM's .wslconfig (its other lines
#      kept), taken at the WSL restart of 2, or at one made for it. Microsoft's WSL source: a negative count starts no
#      collector (WslCoreVm.cpp). win_wsl_crashes_clear stays, for a VM where it does not hold.
#   4. C: under WIN_MIN_FREE_C_GB after all that (a lane of a release round, RELEASE_PIN: WIN_MIN_FREE_C_LANE_GB, the round's
#      start asked for the whole): the run stops here, and says what fills the disk.
#   5. Windows' own boot optimization of C: off (owner, 2026-12-11: "yes, tell the fix round to turn it off"). Every 3 days
#      its SysMain service starts defrag.exe to re-order the boot files, whenever nobody types on the VM: 13 min in the
#      middle of the Electron light set that day, in which saved files and DataPallas.exe's start hung, and tests went red.
#      A virtual disk gains nothing from it. Two values, one for each end of that one job: SysMain starts it no more
#      (OptimalLayout, EnableAutoLayout=0), the defrag service does not run it (BootOptimizeFunction, Enable=N). The weekly
#      defragmentation and retrim (the task ScheduledDefrag) stays as it is. Only on the VMs of WIN_BOOT_OPTIMIZE_OFF_VMS.
# Never while a run uses the VM: another run's pidfile, or a step's task still running on the VM, and nothing is touched. One
# at a time per VM (a lock on this host): a run that starts during a repair waits for its end, then finds the VM ready.
# Fine already = one read, a few seconds. Sizes are in GB of 10^9 bytes, as Docker and release-machines.sh count them.
WIN_MIN_FREE_C_GB=12            # release-machines.sh MACHINES_VM_MIN_FREE_C_GB, where it is counted
WIN_MIN_FREE_C_LANE_GB=7        # the most one lane writes: the Windows Docker proof's image file 5.9 GB, its logs 1 GB
WIN_DOCKER_SHRINK_GB=40         # a lot: 83 GB were empty on 2026-12-11. Docker stands still for minutes, so not for a little
WIN_DOCKER_SHRINK_SHORT_GB=5
WIN_DOCKER_ANSWER_SECS=180      # after some minutes with no container Docker Desktop stops its WSL; it took 60 s to wake up
WIN_DOCKER_START_SECS=600
WIN_DOCKER_SHRINK_SECS=3600
WIN_BOOT_OPTIMIZE_OFF_VMS="a b c d"   # the owner's yes names all four VMs; a VM not listed here is left as it is

# win_ps_limited: the PowerShell the scripts below start with: a program run with a time limit, as a hung Docker never answers
win_ps_limited() {
  cat <<'PS'
function Invoke-Limited($exe, $arguments, $secs) {
  $i = New-Object Diagnostics.ProcessStartInfo($exe, $arguments)
  $i.UseShellExecute = $false; $i.CreateNoWindow = $true; $i.RedirectStandardOutput = $true; $i.RedirectStandardError = $true
  try { $p = [Diagnostics.Process]::Start($i) } catch { return @{ rc = 'not started'; out = $_.Exception.Message } }
  $o = $p.StandardOutput.ReadToEndAsync(); $e = $p.StandardError.ReadToEndAsync()
  if (-not $p.WaitForExit($secs * 1000)) { try { $p.Kill() } catch { }; return @{ rc = "no answer in $secs s"; out = '' } }
  $t = ''; foreach ($r in $o, $e) { if ($r.Wait(5000)) { $t += $r.Result } }
  @{ rc = $p.ExitCode; out = ($t -replace "`0", '').Trim() }   # wsl.exe's own messages are UTF-16
}
function Get-DockerVersion($secs) {
  $r = Invoke-Limited 'docker.exe' 'info --format {{.ServerVersion}}' $secs
  if ($r.rc -eq 0 -and $r.out -match '^\d[^\s]*') { $matches[0] } else { 'no' }
}
# a shell script in Docker Desktop's own distribution, in the folder of Docker's disk. Only dockerd is sure to have that disk
# mounted (measured 2026-12-11: a new wsl session saw an empty folder there), so it is reached through dockerd, $p
function Invoke-InDockerDisk($sh, $secs) {
  $sh = 'p=$(pidof dockerd | cut -d" " -f1); grep -q " /mnt/docker-desktop-disk " /proc/$p/mounts && cd /proc/$p/root/mnt/docker-desktop-disk || exit 9; ' + $sh
  $b = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes($sh))
  Invoke-Limited 'wsl.exe' "-d docker-desktop sh -c `"echo $b | base64 -d | sh`"" $secs
}
$inv = [Globalization.CultureInfo]::InvariantCulture
$vhdx = Join-Path $env:LOCALAPPDATA 'Docker\wsl\disk\docker_data.vhdx'
$wslconfig = Join-Path $env:USERPROFILE '.wslconfig'
function Get-VhdxGb { if (Test-Path -LiteralPath $vhdx) { $f = [IO.File]::Open($vhdx, 'Open', 'Read', 'ReadWrite,Delete'); $n = $f.Length / 1e9; $f.Close(); $n } else { 0 } }
function Get-FreeGb { (New-Object IO.DriveInfo('C')).AvailableFreeSpace / 1e9 }
PS
}

# win_vm_state: one line, only reading: VM_STATE docker=<version>|no vhdx=<GB> used=<GB>|unknown c_free=<GB> dumps=on|off
# bootopt=on|off busy=none|<the steps' tasks still running on the VM>. used = the file system inside Docker's disk file. Empty: no answer
win_vm_state() {
  { win_ps_limited; sed "s/@ANSWER@/$WIN_DOCKER_ANSWER_SECS/" <<'PS'
$docker = Get-DockerVersion @ANSWER@
$used = 'unknown'
if ($docker -ne 'no') { $d = Invoke-InDockerDisk 'stat -f -c "FS %b %f %S" .' 60; if ($d.rc -eq 0 -and $d.out -match '(?m)^FS (\d+) (\d+) (\d+)\s*$') { $used = [string]::Format($inv, '{0:F1}', ([double]$matches[1] - [double]$matches[2]) * [double]$matches[3] / 1e9) } }
$dumps = 'on'
if ((Test-Path -LiteralPath $wslconfig) -and (Select-String -LiteralPath $wslconfig -Pattern '^\s*maxCrashDumpCount\s*=\s*-\d' -Quiet)) { $dumps = 'off' }
$bootopt = 'on'
$defrag = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Dfrg\BootOptimizeFunction' -ErrorAction SilentlyContinue
$layout = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\OptimalLayout' -ErrorAction SilentlyContinue
if ($defrag.Enable -eq 'N' -and $layout.EnableAutoLayout -eq 0) { $bootopt = 'off' }
$busy = @(Get-ScheduledTask -ErrorAction SilentlyContinue | Where-Object { $_.TaskName -like 'dp-ci-*' -and "$($_.State)" -eq 'Running' -and $_.TaskName -notin 'dp-ci-dockerup', 'dp-ci-autologon' } | ForEach-Object { $_.TaskName })
'VM_STATE docker=' + $docker + [string]::Format($inv, ' vhdx={0:F1} used={1} c_free={2:F1}', (Get-VhdxGb), $used, (Get-FreeGb)) + ' dumps=' + $dumps + ' bootopt=' + $bootopt + ' busy=' + $(if ($busy.Count) { $busy -join ',' } else { 'none' })
PS
  } | win_ps 2>/dev/null | tr -d '\r' |
    grep -m1 -E '^VM_STATE docker=[^ ]+ vhdx=[0-9.]+ used=([0-9.]+|unknown) c_free=[0-9.]+ dumps=(on|off) bootopt=(on|off) busy=[^ ]+$'
}

# win_docker_repair restart|stop-and-start [shrink yes|no] [dumps off yes|no]: 1, 2 and 3 above, on the VM. restart: Docker
# Desktop does not answer. Prints what it did; its last line is REPAIR_RESULT ok, or REPAIR_RESULT differs <what> when an
# image or a volume is not there after the shrink
win_docker_repair() {
  { win_ps_limited; sed -e "s/@HOW@/$1/" -e "s/@SHRINK@/${2:-no}/" -e "s/@DUMPSOFF@/${3:-no}/" \
      -e "s/@START@/$WIN_DOCKER_START_SECS/" -e "s/@SHRINKSECS@/$WIN_DOCKER_SHRINK_SECS/" <<'PS'
$env:DOCKER_CONFIG = 'C:\dp-ci\docker-config'
function Format-Gb($n) { [string]::Format($inv, '{0:F1} GB', $n) }
# Docker Desktop's own processes, by their program's folder, and the wsl.exe they started
function Get-DockerProcess {
  $all = @(Get-CimInstance Win32_Process)
  $own = @($all | Where-Object { "$($_.ExecutablePath)" -like 'C:\Program Files\Docker\*' -and $_.Name -ne 'com.docker.service' })
  $ids = @($own | ForEach-Object { $_.ProcessId })
  $own + @($all | Where-Object { $_.Name -eq 'wsl.exe' -and $ids -contains $_.ParentProcessId })
}
function Stop-DockerDesktop($asked) {
  if ($asked) { $r = Invoke-Limited 'docker.exe' 'desktop stop --timeout 180' 200; "WIN_DOCKER_STOP=docker desktop stop: $($r.rc)" }
  $ended = @()
  for ($k = 0; $k -lt 8; $k++) {
    $left = @(Get-DockerProcess)
    if (-not $left.Count) { break }
    foreach ($p in $left) { $ended += "$($p.Name) $($p.ProcessId)"; Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
    Start-Sleep 5
  }
  if ($ended.Count) { 'WIN_DOCKER_STOP=ended by id: ' + (@($ended | Select-Object -Unique) -join ', ') }
}
# WSL stopped, only when Docker Desktop's are its only distributions; $script:wslDown says whether
function Stop-Wsl {
  $script:wslDown = $false
  $l = Invoke-Limited 'wsl.exe' '-l -q' 30
  $other = @($l.out -split '\s+' | Where-Object { $_ -and $_ -notmatch '^docker-desktop(-data)?$' })
  if ($l.rc -ne 0 -or $other.Count) { "WIN_WSL=left running: wsl -l: $($l.rc) $($other -join ' ')"; return }
  $r = Invoke-Limited 'wsl.exe' '--shutdown' 120
  if ($r.rc -eq 0) { $script:wslDown = $true; 'WIN_WSL=stopped' } else { "WIN_WSL=not stopped: $($r.rc); WslService is $((Get-Service WslService -ErrorAction SilentlyContinue).Status)" }
}
# $script:up says whether Docker answers; the VM's own task starts it on its desktop, and is made here when it is missing
function Start-DockerDesktop {
  $cmd = 'C:\dp-ci\dockerup.cmd'
  $task = Get-ScheduledTask -TaskName 'dp-ci-dockerup' -ErrorAction SilentlyContinue
  if (-not $task -or -not (Test-Path -LiteralPath $cmd)) {
    [IO.File]::WriteAllText($cmd, "@echo off`r`nstart `"`" `"C:\Program Files\Docker\Docker\Docker Desktop.exe`"`r`nexit /b 0`r`n")
    & schtasks /create /f /tn dp-ci-dockerup /sc once /st 00:00 /it /tr $cmd 2>&1 | Out-Null
  }
  $from = [DateTime]::UtcNow; $script:up = $false
  & schtasks /run /tn dp-ci-dockerup 2>&1 | Out-Null
  while (([DateTime]::UtcNow - $from).TotalSeconds -lt @START@) {
    Start-Sleep 5
    $v = Get-DockerVersion 20
    if ($v -ne 'no') { $script:up = $true; "WIN_DOCKER_STARTED=$v after $([int]([DateTime]::UtcNow - $from).TotalSeconds) s"; return }
  }
  'WIN_DOCKER_STARTED=no: no answer in @START@ s'
}
function Invoke-DiskPart($lines, $secs) {
  $f = Join-Path $env:TEMP 'dp-ci-diskpart.txt'
  [IO.File]::WriteAllText($f, ($lines -join "`r`n") + "`r`n")
  Invoke-Limited 'diskpart.exe' "/s `"$f`"" $secs
  Remove-Item -LiteralPath $f -ErrorAction SilentlyContinue
}
# what must be the same after the shrink, one line each: "image <name:tag@id>", "volume <name>", "kb <n> <volume>" (what it
# holds); $null when not readable. Kept in a file until compared, so a Docker that comes back only in a later run is too
$keptFile = 'C:\dp-ci\docker-kept-before-shrink.txt'
function Get-Kept {
  $i = Invoke-Limited 'docker.exe' 'image ls -a --no-trunc --format {{.Repository}}:{{.Tag}}@{{.ID}}' 120
  $v = Invoke-Limited 'docker.exe' 'volume ls -q' 120
  $k = Invoke-InDockerDisk 'cd data/docker/volumes && for v in */; do n=$(du -sk "$v" | cut -f1); echo "kb $n ${v%/}"; done' 600
  if ($i.rc -ne 0 -or $v.rc -ne 0 -or $k.rc -ne 0) { return $null }
  $n = '\r?\n'
  @($i.out -split $n | Where-Object { $_ } | Sort-Object -Unique | ForEach-Object { "image $_" }) +
    @($v.out -split $n | Where-Object { $_ } | ForEach-Object { "volume $_" }) + @($k.out -split $n | Where-Object { $_ -match '^kb \d+ \S+$' })
}
function Get-VolumeKb($lines) { $h = @{}; foreach ($l in $lines) { if ($l -match '^kb (\d+) (\S+)$') { $h[$matches[2]] = [double]$matches[1] } }; $h }
# the last line of all: REPAIR_RESULT ok|differs <what>. Compared once Docker answers again, when a shrink left its list
function Write-Result {
  if (-not $script:up -or -not (Test-Path -LiteralPath $keptFile)) { 'REPAIR_RESULT ok'; return }
  $before = @([IO.File]::ReadAllLines($keptFile)); $after = @(Get-Kept)
  if (-not $after.Count -or -not $after[0]) { 'REPAIR_RESULT differs the images and volumes could not be listed after the shrink'; return }
  $gone = @($before | Where-Object { $_ -match '^(image|volume) ' -and $after -notcontains $_ })
  # the unnamed volume of a container run with --rm goes with it when Docker stops: said, not a loss
  $unnamed = @($gone | Where-Object { $_ -match '^volume [0-9a-f]{64}$' })
  $lost = @($gone | Where-Object { $unnamed -notcontains $_ })
  # a volume in use changes a little between the two lists; one that holds less than half of its data is a loss
  $was = Get-VolumeKb $before; $is = Get-VolumeKb $after
  $lost += @($was.Keys | Where-Object { $_ -notmatch '^[0-9a-f]{64}$' -and $was[$_] -ge 1024 -and [double]$is[$_] -lt $was[$_] / 2 } | ForEach-Object { "volume $_ held $($was[$_]) KB, now $([double]$is[$_]) KB" })
  $n = foreach ($k in 'image', 'volume') { "$($k)s $(@($before -like "$k *").Count) -> $(@($after -like "$k *").Count)" }
  "WIN_DOCKER_KEPT=$($n -join ', '), their data $(Format-Gb (($was.Values | Measure-Object -Sum).Sum * 1024 / 1e9)) -> $(Format-Gb (($is.Values | Measure-Object -Sum).Sum * 1024 / 1e9))" + $(if ($unnamed.Count) { "; $($unnamed.Count) unnamed volumes gone with their --rm containers" })
  if ($lost.Count) { Move-Item -LiteralPath $keptFile "$keptFile.lost" -Force; 'REPAIR_RESULT differs ' + ($lost -join '; ') + " (the whole list before: $keptFile.lost)" }
  else { Remove-Item -LiteralPath $keptFile; 'REPAIR_RESULT ok' }
}

if ('@HOW@' -eq 'restart') {
  # one that started a moment ago may only need its time
  $young = @(Get-DockerProcess | Where-Object { $_.Name -eq 'com.docker.backend.exe' -and ([DateTime]::Now - $_.CreationDate).TotalSeconds -lt 300 })
  if ($young.Count) {
    for ($k = 0; $k -lt 12; $k++) { $v = Get-DockerVersion 20; if ($v -ne 'no') { $script:up = $true; "WIN_DOCKER_STARTED=$v, it was still starting"; Write-Result; exit 0 }; Start-Sleep 10 }
  }
  Stop-DockerDesktop $false
  Start-DockerDesktop
  if (-not $script:up) { Stop-DockerDesktop $false; Stop-Wsl; Start-DockerDesktop }
  Write-Result
  exit 0
}

$shrink = '@SHRINK@' -eq 'yes'
if ($shrink) {
  $kept = @(Get-Kept)
  if ($kept.Count -and $kept[0]) { [IO.File]::WriteAllLines($keptFile, [string[]]$kept) }
  else { 'WIN_DOCKER_DISK=not shrunk: the images and volumes could not be listed first'; $shrink = $false }
}
if ($shrink) {
  $r = Invoke-InDockerDisk 'nsenter -t $p -m fstrim -v /mnt/docker-desktop-disk' 900
  "WIN_DOCKER_DISK_TRIM=$($r.rc) $($r.out)"
}
if (-not $shrink -and '@DUMPSOFF@' -ne 'yes') { 'REPAIR_RESULT ok'; exit 0 }
$size = Get-VhdxGb; $free = Get-FreeGb
Stop-DockerDesktop $true
if ('@DUMPSOFF@' -eq 'yes') {
  $old = @(); if (Test-Path -LiteralPath $wslconfig) { $old = @([IO.File]::ReadAllLines($wslconfig) | Where-Object { $_ -notmatch '^\s*maxCrashDumpCount\s*=' }) }
  $new = New-Object Collections.Generic.List[string]; $in2 = $false; $done = $false
  foreach ($l in $old) {
    if ($l -match '^\s*\[') { if ($in2 -and -not $done) { $new.Add('maxCrashDumpCount=-1'); $done = $true }; $in2 = $l -match '^\s*\[wsl2\]\s*$' }
    $new.Add($l)
  }
  if (-not $done) { if (-not $in2) { $new.Add('[wsl2]') }; $new.Add('maxCrashDumpCount=-1') }
  [IO.File]::WriteAllText($wslconfig, ($new -join "`r`n") + "`r`n")
}
Stop-Wsl
if ($shrink) {
  # WSL lets go of the disk file a moment after it stops
  $let = $false
  for ($k = 0; $script:wslDown -and -not $let -and $k -lt 12; $k++) { try { [IO.File]::Open($vhdx, 'Open', 'ReadWrite', 'None').Close(); $let = $true } catch { Start-Sleep 5 } }
  if (-not $let) { 'WIN_DOCKER_DISK=not shrunk: WSL still holds it' }
  else {
    $from = [DateTime]::UtcNow
    $r = Invoke-DiskPart @("select vdisk file=`"$vhdx`"", 'attach vdisk readonly', 'compact vdisk', 'detach vdisk') @SHRINKSECS@
    if ($r.rc -ne 0) {
      'WIN_DOCKER_DISK_COMPACT=failed: ' + $r.rc + ' ' + (($r.out -split '\r?\n' | Where-Object { $_.Trim() } | Select-Object -Last 2) -join ' ')
      [void](Invoke-DiskPart @("select vdisk file=`"$vhdx`"", 'detach vdisk') 120)
    }
    "WIN_DOCKER_DISK=$(Format-Gb $size) -> $(Format-Gb (Get-VhdxGb)) in $([int]([DateTime]::UtcNow - $from).TotalSeconds) s; C: $(Format-Gb $free) -> $(Format-Gb (Get-FreeGb)) free"
  }
}
Start-DockerDesktop
if (-not $script:up) { Stop-DockerDesktop $false; Stop-Wsl; Start-DockerDesktop }
if ($script:up) {
  $c = Invoke-Limited 'wsl.exe' '-d docker-desktop cat /proc/sys/kernel/core_pattern' 60
  if ($c.rc -ne 0) { "WIN_WSL_CRASH_DUMPS=not read: $($c.rc)" }
  elseif ($c.out -match 'wsl-capture-crash') { 'WIN_WSL_CRASH_DUMPS=still on, whatever .wslconfig says: the runs clear them' }
  else { 'WIN_WSL_CRASH_DUMPS=off (maxCrashDumpCount=-1)' }
}
Write-Result
PS
  } | win_ps 2>&1 | tr -d '\r'
}

# win_boot_optimize_off: 5 above, on the VM: the two values set, nothing else of either key touched
win_boot_optimize_off() {
  win_ps <<'PS' 2>&1 | tr -d '\r'
$ErrorActionPreference = 'Stop'
try {
  $defrag = 'HKLM:\SOFTWARE\Microsoft\Dfrg\BootOptimizeFunction'
  $layout = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\OptimalLayout'
  foreach ($key in $defrag, $layout) { if (-not (Test-Path -LiteralPath $key)) { [void](New-Item -Path $key) } }
  [void](New-ItemProperty -LiteralPath $defrag -Name Enable -Value 'N' -PropertyType String -Force)
  [void](New-ItemProperty -LiteralPath $layout -Name EnableAutoLayout -Value 0 -PropertyType DWord -Force)
  'WIN_BOOT_OPTIMIZE=turned off: BootOptimizeFunction Enable=N, OptimalLayout EnableAutoLayout=0'
} catch { "WIN_BOOT_OPTIMIZE=not turned off: $($_.Exception.Message)" }
PS
}

# win_c_fills: what fills C: on the VM, the biggest first: what the runs write, Docker's disk file, Windows' own files
win_c_fills() {
  { win_ps_limited; sed "s/@REPO@/$(printf '%s' "$WIN_REPO" | sed 's/[\\&/]/\\&/g')/g" <<'PS'
$places = @($vhdx, "$env:TEMP", '@REPO@\frend\reporting\testground', '@REPO@\frend\reporting\test-results', '@REPO@\asbl\target', '@REPO@\asbl\dist',
  'C:\dp-ci', 'C:\DataPallas', 'C:\DataPallas-Server', "$env:USERPROFILE\.m2", "$env:LOCALAPPDATA\npm-cache", "$env:LOCALAPPDATA\Docker\log",
  'C:\pagefile.sys', 'C:\hiberfil.sys', 'C:\Windows\SoftwareDistribution')
$until = [DateTime]::UtcNow.AddSeconds(240)
$places | Where-Object { Test-Path -LiteralPath $_ } | ForEach-Object {
  $i = Get-Item -LiteralPath $_ -Force
  $n = if ($i.PSIsContainer) { if ([DateTime]::UtcNow -gt $until) { 0 } else { (Get-ChildItem -LiteralPath $_ -Recurse -Force -File -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum } } else { $i.Length }
  [pscustomobject]@{ gb = [double]$n / 1e9; what = "$_".Replace($env:USERPROFILE, '~') }
} | Where-Object { $_.gb -ge 0.1 } | Sort-Object gb -Descending | Select-Object -First 10 | ForEach-Object { [string]::Format($inv, 'FILLS {0,7:F1} GB  {1}', $_.gb, $_.what) }
PS
  } | win_ps 2>/dev/null | tr -d '\r' | sed -n 's/^FILLS /        /p'
}

# win_vm_ready [docker]: 1 to 5 above, at the start of every Windows run, of `win prereq` and, through release-machines.sh, of
# a release round; docker = only 1. Exit 0; 2 = C: too full; 3 = an image or a volume gone after a shrink: the run must stop.
# A Docker that does not come back is prereq vm-docker's to say
win_vm_ready() { ( flock 9; win_vm_ready_alone "$@" ) 9> "$(win_vm_pidfile).ready-lock"; }
win_vm_ready_alone() {
  local st docker vhdx used c dumps bootopt busy shrink=no off=no need="$WIN_MIN_FREE_C_GB" f last
  [ -z "${RELEASE_PIN:-}" ] || need="$WIN_MIN_FREE_C_LANE_GB"
  case "${DRY_RUN:-no}" in yes|1) echo "WIN_VM_READY=dry run: the VM is left as it is"; return 0 ;; esac
  win_ssh ver >/dev/null 2>&1 || { echo "WIN_VM_READY=not checked: the VM does not answer over SSH"; return 0; }
  prereq vm-free >/dev/null || { echo "WIN_VM_READY=not touched: another Windows run is going on this VM"; return 0; }
  win_vm_read() {
    st=$(win_vm_state)
    [ -n "$st" ] || { win_wsl_crashes_clear >/dev/null; st=$(win_vm_state); }   # a full C: does not even take the script
    [ -n "$st" ] || { echo "WIN_VM_READY=not checked: the VM's state could not be read"; return 1; }
    read -r docker vhdx used c dumps bootopt busy <<< "$(sed -E 's/[^ =]+=//g; s/^VM_STATE //' <<< "$st")"
  }
  win_c_short() { awk -v c="$c" -v need="$need" 'BEGIN { exit !(c < need) }'; }
  # what the repair prints, as it comes; 3 when an image or a volume is gone
  win_vm_repair() {
    f=$(mktemp) || return 1
    win_docker_repair "$@" | tee "$f"; last=$(tail -1 "$f"); rm -f "$f"
    case "$last" in 'REPAIR_RESULT differs '*)
      echo "MISSING Docker's images and volumes on the Windows VM as they were before its disk file was shrunk: ${last#REPAIR_RESULT differs }. Look at the VM before any run uses it"
      return 3 ;;
    esac
  }
  win_vm_read || return 0
  [ "$busy" = none ] || { echo "WIN_VM_READY=not touched: a step still runs on the VM ($busy)"; return 0; }
  # first what the runs clear anyway: a full C: stops Docker
  if win_c_short; then win_temp_clean; win_vm_read || return 0; fi

  if [ "$docker" = no ]; then
    echo "WIN_DOCKER=Docker Desktop does not answer on the VM ($WIN_DOCKER_ANSWER_SECS s at most): restarted"
    win_vm_repair restart || return $?
    win_vm_read || return 0
  fi
  [ "${1:-}" != docker ] || { echo "WIN_VM_READY=Docker $docker"; return 0; }

  # a Windows setting, apart from Docker and the disk: it stops no run, the last line says how it stands
  if [ "$bootopt" = on ] && [[ " $WIN_BOOT_OPTIMIZE_OFF_VMS " == *" ${WIN_VM:-a} "* ]]; then
    win_boot_optimize_off
    win_vm_read || return 0
  fi

  if [ "$docker" != no ]; then
    [ "$dumps" = off ] || off=yes
    shrink=$(awk -v v="$vhdx" -v u="$used" -v c="$c" -v need="$need" -v big="$WIN_DOCKER_SHRINK_GB" -v small="$WIN_DOCKER_SHRINK_SHORT_GB" \
      'BEGIN { e = v - u; print (u != "unknown" && (e >= big || (c < need && e >= small))) ? "yes" : "no" }')
  fi
  if [ "$shrink" = yes ] || [ "$off" = yes ]; then
    [ "$shrink" = no ] || echo "WIN_VM_READY=Docker Desktop stopped to shrink its disk file: $vhdx GB with $used GB used, C: has $c GB free"
    [ "$off" = no ] || echo "WIN_VM_READY=Docker Desktop and WSL restarted to turn WSL's crash dumps off"
    win_vm_repair stop-and-start "$shrink" "$off" || return $?
    win_vm_read || return 0
  fi

  if win_c_short; then
    echo "MISSING room on C: of the Windows VM: $c GB free, this run needs $need GB (win_vm_ready in asbl/ci/dp-ci.sh). What fills it:"
    win_c_fills
    echo "        Free what is not needed there, then run the job again"
    return 2
  fi
  echo "WIN_VM_READY=$([ "$docker" = no ] && echo "Docker Desktop does not answer, not after its restart either" || echo "ok: Docker $docker"), its disk file $vhdx GB ($used GB used), C: $c GB free, WSL crash dumps $dumps, Windows' boot optimization $bootopt"
}

# The apps the tests start (the Agora, the playgrounds) run from images compose builds from their _apps sources, and
# compose reuses an image that already exists: on 2026-11-01 the VM's Agora image dated from 2026-10-21, so a Canvas fix
# (00e6242f) never reached the tests. Removing every app's images at each lane start then cost the VM a 37 min Agora
# build each time, so an app's built images go only when what they are built from changed (app_images_plan). A record
# per app holds what its images are built from; it is written once they are gone, so a failed drop is tried again.
APPS_IN_REPO=asbl/src/main/external-resources/db-template/_apps
# What NoExeAssembler copies into an app's folder from elsewhere ("<app folder> <path>"), part of what its images are
# built from: the portal plugin's paystub views (the Agora's prompt copy goes into no image)
APPS_ASSEMBLED_FROM="cms-webportal-playground bkend/reporting/src/main/external-resources/template/samples/webportal"

# app_sources_key <commit> <folder>: one hash of what the app's images are built from at <commit>: its folder, the build
# contexts its compose file names (the Agora's code-server: ../__devcontainer) and what the assembler copies into it;
# "-" when one of them is not in <commit>. The paths are sorted with LC_ALL=C, so every caller gets the same key: under
# en_US.UTF-8 (Jenkins) sort ignores the underscores of agora and __devcontainer, under C (a shell, an agent) it does
# not, and the Agora's key differed by caller; 16.6.2's Windows Docker proof then rebuilt its unchanged images (32 min)
app_sources_key() {
  local commit=$1 folder=$2 path object key=""
  for path in $( { echo "$APPS_IN_REPO/$folder"
      git -C "$REPO" show "$commit:$APPS_IN_REPO/$folder/docker-compose.yml" 2>/dev/null |
        sed -nE "s/^\s*(context|build):\s*[\"']?([^\"' #]+).*/\2/p" |
        while read -r path; do echo "$APPS_IN_REPO/$(realpath -m --relative-to=/ "/$folder/$path")"; done
      awk -v f="$folder" '$1 == f { print $2 }' <<< "$APPS_ASSEMBLED_FROM"; } | LC_ALL=C sort -u); do
    object=$(git -C "$REPO" rev-parse --verify -q "$commit:$path") || { echo -; return; }
    key+="$path $object"$'\n'
  done
  printf '%s' "$key" | sha1sum | cut -c1-40
}

# app_images_plan <commit> <records>: for each folder of _apps with a docker-compose.yml at <commit>, "keep <folder> <key>
# <key>" when <records> ("<folder> <key>" lines) holds the key of its sources at <commit>, else "drop <folder> <recorded
# key or -> <key or ->". A commit this checkout does not have gives no keys: every app is dropped and none recorded.
app_images_plan() {
  local commit=$1 records=$2 known=yes compose folder key recorded
  git -C "$REPO" cat-file -e "$commit^{commit}" 2>/dev/null || { known=no; commit=HEAD; }
  git -C "$REPO" ls-tree -r --name-only "$commit" -- "$APPS_IN_REPO" | grep '/docker-compose\.yml$' | while read -r compose; do
    folder=${compose#"$APPS_IN_REPO"/}; folder=${folder%/docker-compose.yml}
    key=-; [ "$known" = no ] || key=$(app_sources_key "$commit" "$folder")
    recorded=$(awk -v f="$folder" '$1 == f { print $2 }' <<< "$records")
    if [ "$key" != - ] && [ "$key" = "$recorded" ]; then echo "keep $folder $key $key"; else echo "drop $folder ${recorded:--} $key"; fi
  done
}

# app_built_images <compose folder> [pinned|local]: the images compose builds there, one per service with a build: the
# one the service names (image:, the Agora's prebuilt flowkraft/datapallas-agora:<version>-<short>), else
# <project>-<service>. pinned: only the services that name theirs, as "<service> <image>" lines; local: only the others.
app_built_images() {
  (cd "$1" && docker compose config --format json 2>/dev/null) | WHICH="${2:-}" python3 -c 'import json, os, sys
c = json.load(sys.stdin)
built = [(s, v.get("image") or c["name"] + "-" + s, "image" in v) for s, v in c["services"].items() if "build" in v]
which = os.environ["WHICH"]
if which == "pinned":
    print("\n".join(s + " " + i for s, i, named in built if named))
else:
    print(*(i for _, i, named in built if which != "local" or not named))'
}

# app_pinned_images_build <compose folder> <why>: builds each of the Agora's images a service names
# ($RELEASE_AGORA_REPO:<version>-<short>) that is missing, or every one with "all". Compose pulls a missing image a
# service names before it builds it, and Docker Hub has the release's Agora images under the same <version>-<short> tags
# as a later commit of that version: a lane must run the images of its own sources, so it builds them first (from the
# layer cache when nothing changed). Only the Agora's: the other images a service names (bkend-boot-groovy-playground:latest,
# billing-portal-bkend:latest) are on no registry, and compose builds them at the app's start, as it always did; built
# here, billing-portal-bkend's stopped 16.7.3's docker-server lanes (its compose file is a seed's _custom/overrides,
# copied into its blueprint at the app's seed: it has no Dockerfile where it sits). clean (4th argument, a release's
# build, RELEASE_CLEAN_BUILD): every base image pulled fresh and no layer cache (--pull --no-cache).
app_pinned_images_build() {
  local dir=$1 why=$2 all=${3:-} clean=${4:-} pinned service image services="" flags="-q"
  pinned=$(app_built_images "$dir" pinned) || { echo "!!! apps: the compose file in $dir does not load"; return 1; }
  while read -r service image; do
    [ -n "$service" ] || continue
    case "$image" in "${RELEASE_AGORA_REPO:-flowkraft/datapallas-agora}":*) ;; *) continue ;; esac
    [ -n "$all" ] || ! docker image inspect "$image" >/dev/null 2>&1 || continue
    services+=" $service"
  done <<< "$pinned"
  [ -n "$services" ] || return 0
  [ "$clean" != clean ] || flags="--pull --no-cache -q"
  # shellcheck disable=SC2086  # service names, one word each; the flags, words
  (cd "$dir" && timeout 3600 docker compose build $flags $services) ||
    { echo "!!! apps: docker compose build $flags$services failed in $dir ($why)"; return 1; }
  echo "APP_IMAGE_BUILT=$(basename "$dir"):$services ($why$([ "$clean" = clean ] && echo ', clean: base images pulled, no layer cache'))"
}

# app_images_refresh <_apps folder> <commit>: app_images_plan on this host's Docker, for the bundle's _apps; the records
# are in LOG_DIR, which the CI container mounts at the same path. The Agora's images an app's services name are not
# removed but built again from these sources (app_pinned_images_build): when they changed, and when one is missing (from
# the layer cache, so the same sources give the very same image); a failed build stops the lane rather than let compose
# pull the published one. The other images a service names are left to compose, at the app's start.
app_images_refresh() {
  local apps=$1 records="$LOG_DIR/app-images" record what folder old new why built present left image
  mkdir -p "$records" || return 1
  app_images_plan "$2" "$(for record in "$records"/*.key; do
      [ -f "$record" ] && echo "$(basename "$record" .key | tr + /) $(head -1 "$record")"; done)" |
  while read -r what folder old new; do
    if [ "$what" = keep ]; then
      echo "APP_IMAGE_KEPT=$folder (sources ${new:0:8})"
      [ ! -f "$apps/$folder/docker-compose.yml" ] || app_pinned_images_build "$apps/$folder" "$folder: missing" || exit 1
      continue
    fi
    [ -f "$apps/$folder/docker-compose.yml" ] || continue
    record="$records/$(echo "$folder" | tr / +).key"; rm -f "$record"
    why="$folder: $([ "$old" = - ] && echo 'no record' || echo "${old:0:8}") -> $([ "$new" = - ] && echo unknown || echo "${new:0:8}")"
    # --rmi local removes the images compose built here; one a service names with image: is built again below
    built=$(app_built_images "$apps/$folder" local) ||
      { echo "APP_IMAGE_NOT_REMOVED=? ($why): its compose file does not load, no record"; continue; }
    present=$(for image in $built; do docker image inspect "$image" >/dev/null 2>&1 && echo "$image"; done)
    (cd "$apps/$folder" && docker compose down --rmi local --remove-orphans) >/dev/null 2>&1
    left=$(for image in $present; do docker image inspect "$image" >/dev/null 2>&1 && echo "$image"; done)
    for image in $present; do grep -qx "$image" <<< "$left" || echo "APP_IMAGE_REMOVED=$image ($why)"; done
    for image in $left; do echo "APP_IMAGE_NOT_REMOVED=$image ($why): no record, the next lane tries again"; done
    [ -n "$present" ] || echo "APP_IMAGE_REMOVED=none built ($why)"
    if [ -z "$left" ] && [ "$new" != - ]; then echo "$new" > "$record"; fi
    app_pinned_images_build "$apps/$folder" "$why" all || { rm -f "$record"; exit 1; }
  done
}

# win_app_images_drop [<image>...]: app_images_refresh on the VM, for the commit the lane tests (WIN_LANE_COMMIT, from win_sync_repo);
# the images named (a release's Windows Docker proof: the Agora's) are not built, step 2's are loaded instead
# (win_agora_images_load); the others are built as before;
# the repository's _apps folders give the same compose project names as the bundle's and the testground's copies. As there,
# the Agora's images an app's services name (flowkraft/datapallas-agora:<version>-<short>) are not removed but built
# again from the sources when they changed, and built when missing, so the lane never runs the release's from Docker Hub. As
# there, a failed build stops the lane (exit 1, the build's last lines, no record): the app's start would download the
# published Agora of the same version, and on 2026-12-27 six tests met it. The build uses the CI's own Docker config
# (win_docker_config); without it no base image could be asked for over SSH. The other images a service names are left to
# compose, at the app's start.
win_app_images_drop() {
  local records plan
  win_docker_config || return 1
  records=$(win_ps 2>/dev/null <<'PS' | tr -d '\r'
Get-ChildItem -Path (Join-Path $env:LOCALAPPDATA 'dp-ci\app-images') -Filter *.key -ErrorAction SilentlyContinue |
  ForEach-Object { ($_.BaseName -replace '\+', '/') + ' ' + (Get-Content -LiteralPath $_.FullName -TotalCount 1) }
PS
)
  plan=$(app_images_plan "${WIN_LANE_COMMIT:-}" "$records")
  { printf "\$apps = '%s\\\\%s'\n\$noBuild = @(%s)\n\$plan = @'\n%s\n'@\n" "$WIN_REPO" "${APPS_IN_REPO//\//\\}" \
      "$(printf "'%s'," "$@" | sed 's/,$//; s/^'"''"'$//')" "$plan"
    # E2E_AGORA_FROM_DOCKER_HUB=yes: none of the Agora's images built here, the app's first start pulls them
    printf '$fromDockerHub = $%s\n' "$([ "${E2E_AGORA_FROM_DOCKER_HUB:-}" = yes ] && echo true || echo false)"
    cat <<'PS'
$ErrorActionPreference = 'Continue'
$env:DOCKER_CONFIG = 'C:\dp-ci\docker-config'
$records = Join-Path $env:LOCALAPPDATA 'dp-ci\app-images'
New-Item -ItemType Directory -Force -Path $records | Out-Null
function Test-Image($name) { & docker image inspect $name 2>$null | Out-Null; $LASTEXITCODE -eq 0 }
function Short($key, $none) { if ($key -eq '-') { $none } else { $key.Substring(0, 8) } }
function Config-Of($dir) {
  Push-Location -LiteralPath $dir
  $c = (& docker compose config --format json 2>$null) -join "`n" | ConvertFrom-Json
  Pop-Location
  $c
}
function Build-Pinned($dir, $folder, $config, $why, $all) {
  $services = @($config.services.PSObject.Properties |
    Where-Object { $_.Value.build -and $_.Value.image -like 'flowkraft/datapallas-agora:*' } |
    Where-Object { $all -or -not (Test-Image $_.Value.image) } | ForEach-Object { $_.Name })
  if ($fromDockerHub) {
    if ($services) { "WIN_APP_IMAGE_NOT_BUILT=${folder}: $($services -join ' ') ($why): E2E_AGORA_FROM_DOCKER_HUB=yes, the app's first start pulls them from Docker Hub" }
    return
  }
  $loaded = @($services | Where-Object { $noBuild -contains $config.services.$_.image })
  if ($loaded) { "WIN_APP_IMAGE_NOT_BUILT=${folder}: $($loaded -join ' ') ($why): a release runs the images its step 2 built, loaded next" }
  $services = @($services | Where-Object { $loaded -notcontains $_ })
  if (-not $services) { return }
  Push-Location -LiteralPath $dir
  $said = @(& docker compose build -q @services 2>&1 | ForEach-Object { "$_" })
  $rc = $LASTEXITCODE
  Pop-Location
  if ($rc -ne 0) {
    $said | Select-Object -Last 15
    "FAIL  docker compose build $($services -join ' ') failed on the VM ($why), its last lines are above"
    exit 1
  }
  "WIN_APP_IMAGE_BUILT=${folder}: $($services -join ' ') ($why)"
}
foreach ($line in ($plan -split "`r?`n")) {
  $what, $folder, $old, $new = $line.Trim() -split ' '
  if (-not $folder) { continue }
  $dir = Join-Path $apps ($folder -replace '/', '\')
  $compose = Test-Path -LiteralPath (Join-Path $dir 'docker-compose.yml')
  if ($what -eq 'keep') {
    "WIN_APP_IMAGE_KEPT=$folder (sources $(Short $new))"
    if ($compose) { $config = Config-Of $dir; if ($config) { Build-Pinned $dir $folder $config "${folder}: missing" $false } }
    continue
  }
  if (-not $compose) { continue }
  $record = Join-Path $records (($folder -replace '/', '+') + '.key')
  Remove-Item -LiteralPath $record -ErrorAction SilentlyContinue
  $why = $folder + ': ' + (Short $old 'no record') + ' -> ' + (Short $new 'unknown')
  Push-Location -LiteralPath $dir
  $config = (& docker compose config --format json 2>$null) -join "`n" | ConvertFrom-Json
  # --rmi local removes the images compose built here; one a service names with image: is built again below
  $built = @($config.services.PSObject.Properties | Where-Object { $_.Value.build -and -not $_.Value.image } |
    ForEach-Object { $config.name + '-' + $_.Name })
  $present = @($built | Where-Object { Test-Image $_ })
  & docker compose down --rmi local --remove-orphans 2>&1 | Out-Null
  Pop-Location
  $left = @($present | Where-Object { Test-Image $_ })
  $present | Where-Object { $left -notcontains $_ } | ForEach-Object { "WIN_APP_IMAGE_REMOVED=$_ ($why)" }
  $left | ForEach-Object { "WIN_APP_IMAGE_NOT_REMOVED=$_ ($why): no record, the next lane tries again" }
  if (-not $config) { "WIN_APP_IMAGE_NOT_REMOVED=? ($why): its compose file does not load, no record" }
  elseif (-not $present) { "WIN_APP_IMAGE_REMOVED=none built ($why)" }
  if ($config) { Build-Pinned $dir $folder $config $why $true }
  if ($config -and -not $left -and $new -ne '-') { Set-Content -LiteralPath $record -Value $new -Encoding Ascii }
}
exit 0
PS
  } | win_ps 2>&1 | tr -d '\r'
}

# win_agora_images_load <version> <ids> <file>: a release's Windows Docker proof on the Agora's images its step 2 built on
# Linux, the ones that ship, never built on the VM (owner, 2026-12-10: "windows will never have, during releases, to built
# itself datapallas-agora but only to start it run the pre built version like a normal user"). Each image this host has
# under its <version>-<short> tag is checked against the build's record first (release-agora-images.sh check: one the
# nightly cleanup took is loaded back from <file>), then copied to the VM as the server image is (docker save, scp,
# docker load), one image at a time, each file deleted after its load (C: holds the largest: release-machines.sh, THE VMS'
# DISK), and its id there checked (image_save_digest). A load that does not leave the build's image is done once more
# from the same file: Docker Desktop's Windows proxy cut the 2.6 GB code-server load after 5.5 minutes with a 502 (run 1
# of 16.7.3, 2026-12-10, no reason in its logs) while longer loads went through. The lane's compose then starts them as a
# user's does: the images are there, so nothing is built or pulled. Exit 0, or 1 with FAIL.
win_agora_images_load() {
  local version=$1 ids=$2 file=$3 pair ref want vm_id digest tmp n=0 total
  total=$(wc -w <<< "$ids")
  bash "$REPO/asbl/ci/release-agora-images.sh" check "$version" "$ids" "$file" ||
    { echo "FAIL  the Agora's images on this host are not the build's record (above): nothing copied to the VM" >&2; return 1; }
  win_ssh "if not exist C:\\dp-ci\\tmp md C:\\dp-ci\\tmp" >/dev/null 2>&1
  for pair in $ids; do
    ref=${pair%@*}; want=${pair##*@}; n=$((n + 1))
    tmp=$(mktemp --suffix=.tar.gz) || return 1
    docker save "$ref" | gzip -1 > "$tmp" || { rm -f "$tmp"; echo "FAIL  docker save $ref failed" >&2; return 1; }
    digest=$(image_save_digest "$tmp" "$ref" "$want") ||
      { rm -f "$tmp"; echo "FAIL  the saved $ref is not the build's $want" >&2; return 1; }
    vm_id=$(win_ssh "docker image inspect $ref --format {{.Id}}" 2>/dev/null | tr -d '\r' | tail -1)
    if [ "$vm_id" = "$digest" ] || [ "$vm_id" = "$want" ]; then
      rm -f "$tmp"; echo "WIN_AGORA_IMAGE=$ref already on the VM ($n of $total)"; continue
    fi
    echo "WIN_AGORA_IMAGE=$ref copying to the VM ($n of $total, $(du -m "$tmp" | cut -f1) MB: scp, docker load)"
    win_scp "$tmp" C:/dp-ci/tmp/datapallas-agora-image.tar.gz || { rm -f "$tmp"; echo "FAIL  could not copy $ref to the VM" >&2; return 1; }
    rm -f "$tmp"
    win_ssh "docker load -q -i C:\\dp-ci\\tmp\\datapallas-agora-image.tar.gz" 2>&1 | tr -d '\r'
    vm_id=$(win_ssh "docker image inspect $ref --format {{.Id}}" 2>/dev/null | tr -d '\r' | tail -1)
    if [ "$vm_id" != "$digest" ] && [ "$vm_id" != "$want" ]; then
      echo "WIN_AGORA_IMAGE_LOAD_AGAIN=$ref: after the load the VM has '${vm_id:-not there}', not the build's; once more from the same file"
      win_ssh "docker load -q -i C:\\dp-ci\\tmp\\datapallas-agora-image.tar.gz" 2>&1 | tr -d '\r'
      vm_id=$(win_ssh "docker image inspect $ref --format {{.Id}}" 2>/dev/null | tr -d '\r' | tail -1)
    fi
    win_ssh "del /q C:\\dp-ci\\tmp\\datapallas-agora-image.tar.gz" >/dev/null 2>&1
    [ "$vm_id" = "$digest" ] || [ "$vm_id" = "$want" ] ||
      { echo "FAIL  $ref on the VM is '${vm_id:-not there}', not the build's ($digest, config $want)" >&2; return 1; }
  done
  echo "WIN_AGORA_IMAGES=$total on the VM, each the build's record; none built there"
}

win_e2e() {
  local mode=targeted out code retries spec gexp e2e_mode left_out
  e2e_mode=$(e2e_mode_checked) || return 2
  spec="${E2E_SPEC:-}"; gexp="${E2E_GREP:-}"
  # A full run here is the whole suite minus auth-authorization-server. That file is SERVER ONLY: it opens the
  # web UI (E2E_BASE_URL, else ng serve on :4201), and the Electron flow serves no web UI. It runs alone on
  # Linux (web, docker-server). Its last test also changes burst's password on purpose, so every later spec
  # that signs in as burst failed after it (reporting-dashboards got a 401 in run-all C #33). Plan 5.2a's
  # "it has no target guard, so it belongs here" was wrong (.docs/linux-windows-full-cicd-release-plan.md
  # 6.34). let-me-update-migrate-configuration stays in: it is Electron-only. The files of
  # asbl/ci/electron-full-set-leaves-out.txt (cube-stories, dashboard-demos) stay out, as in the lane's quarters
  # (packaged-lane.sh quarter_files): they open a share link in a plain browser and never start the app, which is this
  # lane's server. A run that names one of them in E2E_SPEC runs it.
  if [ -z "$spec" ] && [ -z "$gexp" ]; then
    mode=full
    left_out=$(electron_leaves_out_regex) || return 2
    spec="^(?!.*(auth-authorization-server|$left_out)).*\.spec\.ts\$"
  elif [ "$spec" = light ] && [ -z "$gexp" ]; then
    # E2E_SPEC=light: the light set (asbl/ci/light-set.txt, its entries for this lane), what a release needs of this lane
    # since the full set alternates between web and docker-server (asbl/ci/release-state.sh full-lane)
    mode=light
    light_set_filters windows-vm-electron || return 2
    spec="$LIGHT_SET_SPEC" gexp="$LIGHT_SET_GREP"
  fi
  # A targeted run shows each failure as it is; a full run, and the light set as on the other Windows lanes, retry a
  # failed test once, so one run still collects every failure instead of stopping at the first flake (plan W7).
  if [ "$mode" = full ] || [ "$mode" = light ]; then retries="${E2E_RETRIES:-1}"; else retries="${E2E_RETRIES:-0}"; fi
  if [ "$e2e_mode" = production-packaged ]; then
    win_desktop_packaged_e2e "$mode" "$spec" "$gexp" "$retries"
    return $?
  fi

  # what the lane needs, in seconds, before the sync and the package rebuild (hours): the VM, its Docker Desktop, and the
  # Java and Maven gulp looks for (without them it tests the Install screen, exit=no-server, at the very end)
  win_vm_ready || return 2
  prereq vm vm-docker vm-java vm-mvn || return 2
  mark_start "windows-vm-electron STEP 1/2" "the VM's package: sync to origin/main, pack-prepare-for-e2e.bat when it is not from that commit"
  win_sync_repo || return $?
  win_prepare_package || return $?
  mark_next "windows-vm-electron STEP 2/2" "the tests: gulp utils:start-server-and-e2e-electron, then the reports pulled"

  win_stacks_down
  win_temp_clean
  win_app_images_drop || return 1

  out="${WIN_E2E_LOG:-${LOG_DIR:-/var/kraft-internalsystems/logs/datapallas-ci}/win-e2e-$(date -u +%Y%m%dT%H%M%SZ).log}"
  mkdir -p "$(dirname "$out")" 2>/dev/null

  # The same caps as the Linux lane, so a stuck test costs minutes and not hours, and so the two
  # lanes mean the same thing by "passed". Read by playwright.config.ts, fluent-tester.ts and
  # e2e/utils/helpers.ts - all of them already there, none of them OS-specific.
  # Raised from 900000/3600000 on 2026-09-22. These ceilings are the ONLY thing that made
  # apps-custom fail here and pass on the owner's laptop: unset, a startApp wait is 5000 s, so the
  # laptop never noticed that starting an app BUILDS its image on first use. Measured cold on the
  # CI VM: npm install 959 s + next build 157 s = ~19 min, well past the old 15 min wait ceiling.
  # A seeded app cannot be pre-warmed the way plan .docs/linux-cicd-plan.md R1 suggests for the
  # blueprint apps (Agora, CloudBeaver, BI, WordPress): docker compose names the image after the
  # project DIRECTORY, and a scaffolded copy's directory does not exist until the test creates it,
  # so its build cannot happen before the run. 40 min clears the measured build twice over and
  # still bounds a hung wait; the 90 min test ceiling leaves room for the one test that starts two
  # apps cold. The real runaway guards are unchanged and much tighter: WIN_RUN_STALL kills a run
  # with no info.log growth for 30 min, WIN_RUN_TIMEOUT caps the whole run.
  # E2E_AGENTS_SETUP_MS: the Agora's wait for its agents (apps-agora T16), the tests' own 5 min on Linux. This VM's
  # Docker Desktop runs inside it (nested virtualization). Measured 2026-12-10: a first start needs about 14 min here
  # (Letta Code ready after 3.7 to 5.5 min, then about 200 memory seed writes at about 3 s each, 0.4 s on Linux).
  # 20 min leaves room for the slowest start seen; the test still checks every agent created. win_web_e2e: the same.
  WIN_RUN_ENV=$(printf '%s\n' \
    "E2E_SPEC=$spec" \
    "E2E_GREP=$gexp" \
    "E2E_RETRIES=$retries" \
    "E2E_REPEAT_EACH=${E2E_REPEAT_EACH:-1}" \
    "E2E_SLOW_MO=${E2E_SLOW_MO:-0}" \
    "E2E_MAX_WAIT_MS=${E2E_MAX_WAIT_MS:-2400000}" \
    "E2E_MAX_TEST_MS=${E2E_MAX_TEST_MS:-5400000}" \
    "E2E_ACTION_TIMEOUT_MS=${E2E_ACTION_TIMEOUT_MS:-300000}" \
    "E2E_CLEAN_STATE_ATTEMPTS=${E2E_CLEAN_STATE_ATTEMPTS:-60}" \
    "E2E_FAILFAST=${E2E_FAILFAST:-1}" \
    "E2E_START_EVIDENCE_MS=${E2E_START_EVIDENCE_MS:-300000}" \
    "E2E_STALL_MS=${E2E_STALL_MS:-600000}" \
    "E2E_AGENTS_SETUP_MS=${E2E_AGENTS_SETUP_MS:-1200000}" \
    "E2E_ROTATION_DATE=${E2E_ROTATION_DATE:-$(date -u +%F)}" \
    "E2E_LICENSE_INSTANCE_ID=${E2E_LICENSE_INSTANCE_ID:-dp-ci-win-e2e}" \
    "E2E_JSON_REPORT=$WIN_RUNS\\e2e\\playwright.json")
  export WIN_RUN_ENV

  echo "WIN_E2E_SET=$mode  spec='$spec'  grep='$gexp'  retries=$retries"
  echo "WIN_E2E_LOG=$out"
  # The product's own running log, written throughout every run. While Playwright is between files the
  # step's stdout can be quiet for minutes, and without a growing file to look at the stall timer
  # would kill a perfectly healthy run.
  WIN_RUN_WATCH="${WIN_RUN_WATCH:-$WIN_REPO\\frend\\reporting\\testground\\e2e\\logs\\info.log}"
  win_electron_caps "$mode"
  export WIN_RUN_WATCH

  WIN_RUN_DOCKER=1 win_run e2e "$WIN_REPO\\frend\\reporting" \
    'npm run custom:clean-testground && call npx gulp utils:start-server-and-e2e-electron' 2>&1 | tee "$out"

  # gulp does not return Playwright's exit code, so the verdict is the line it prints - the same line
  # the Linux lane parses.
  # W7 wants the evidence on this side, not only on the VM: the machine-readable result of every test
  # (its errors and attachment paths included) and the product's own running log. Best effort - a run
  # that died before Playwright wrote its report still has a verdict to print.
  win_pull "$(printf '%s' "$WIN_RUNS\\e2e\\playwright.json" | tr '\\' '/')" "${out%.log}-playwright.json" \
    2>/dev/null && echo "WIN_E2E_REPORT=${out%.log}-playwright.json"
  # the same two reports as the Linux lane, for Jenkins: the HTML report (a folder, scp -r) and the JUnit XML
  win_pull "$(printf '%s' "$WIN_RUNS\\e2e\\playwright.xml" | tr '\\' '/')" "${out%.log}-playwright.xml" 2>/dev/null
  WIN_SCP_EXTRA=-r win_pull "$(printf '%s' "$WIN_RUNS\\e2e\\playwright-html" | tr '\\' '/')" "${out%.log}-playwright-html" 2>/dev/null
  win_pull "$(printf '%s' "$WIN_REPO\\frend\\reporting\\testground\\e2e\\logs\\info.log" | tr '\\' '/')" \
    "${out%.log}-info.log" 2>/dev/null && echo "WIN_E2E_INFOLOG=${out%.log}-info.log"

  code=$(grep -aoE "Main Playwright process exited with code [0-9]+" "$out" | tail -1 | grep -oE "[0-9]+$")
  echo "--- Playwright result ---"
  grep -aoE "[0-9]+ (passed|failed|flaky|skipped|did not run|interrupted)( \([^)]*\))?" "$out" | tail -6
  # The silent-skip branch of gulp's _startServerAndDoX(): no java or no mvn on the REGISTRY PATH and
  # the suite runs against the Install screen instead of the application, looking green. That is a
  # failed run, not a passed one (plan 6.8).
  if grep -aq "Spring Boot server will NOT be started" "$out"; then
    echo "!!! the chain skipped the server and tested the Install screen - this is NOT a result." >&2
    echo "    The private toolchain is not on the Machine PATH; see plan 6.8.1." >&2
    echo "WIN_E2E_RESULT mode=$mode spec='$spec' grep='$gexp' exit=no-server"
    return 1
  fi
  echo "WIN_E2E_RESULT mode=$mode spec='$spec' grep='$gexp'" \
    "passed=$(e2e_count passed "$out") failed=$(e2e_count failed "$out") flaky=$(e2e_count flaky "$out")" \
    "skipped=$(e2e_count skipped "$out") didnotrun=$(e2e_count "did not run" "$out") exit=${code:-none}"
  [ "$code" = "0" ]
}

# win_electron_caps <full|light|targeted>: WIN_RUN_TIMEOUT and WIN_RUN_STALL of windows-vm-electron, in both E2E_MODEs
win_electron_caps() {
  local mode="$1"
  # A full Electron suite is hours, and the VM runs it about twice as slowly as Linux (the Linux full
  # run took 10 h 22 min). Run-all C's build #29 was cut at the old 20 h cap (72000 s) with 24 spec
  # files never started. 230400 s (64 h), plus the package rebuild and the results, fit inside the
  # 72 h of the run-all D plan and of its Jenkins job. The targeted cap stays.
  WIN_RUN_TIMEOUT="${WIN_RUN_TIMEOUT:-$([ "$mode" = full ] && echo 230400 || echo 10800)}"
  # A quiet test is not a stalled run. One wait may block for E2E_MAX_WAIT_MS (40 min) and one whole
  # test for E2E_MAX_TEST_MS (90 min) without printing a single line, so win_run's 20-minute silence
  # budget is certain to shoot a healthy suite sooner or later - it killed the 2026-09-21 full run
  # at 8h38m, mid-test, after 1213s of quiet, with 16 spec files still to go (plan 6.23). The budget
  # has to sit above the longest silence the caps themselves allow. Raised with those caps on
  # 2026-09-22 and in the same proportion as before: targeted = 2x the wait ceiling, full = a little
  # over the whole-test ceiling. Leaving these at 1800/4200 would have re-created the 2026-09-21 kill
  # on the very cold image build the new ceilings exist to allow. A dead run is still bounded, and
  # much sooner, by WIN_RUN_TIMEOUT above.
  WIN_RUN_STALL="${WIN_RUN_STALL:-$([ "$mode" = full ] && echo 6300 || echo 4800)}"
  export WIN_RUN_TIMEOUT WIN_RUN_STALL
}

# windows-vm-electron with E2E_MODE=production-packaged (win_e2e chose the set): datapallas.zip of the pack kept in RELEASE_KEPT
# (asbl/ci/release-keep.sh), or of a new pack (REBUILD_PACK=yes), unzipped as a user unzips it, with an untouched copy beside it for each test's clean state. The
# tests start its DataPallas.exe as a user starts it (e2e/utils/packaged-desktop-app.ts): the splash, then the app's own
# Java server. No package, no gulp, no Maven: Playwright straight away on the VM's desktop, as the server lanes run it.
win_desktop_packaged_e2e() {
  local mode="$1" spec="$2" gexp="$3" retries="$4" step=desktop-e2e kept="" sha="" from="" rc pristine
  local root="$WIN_REPO\\frend\\reporting\\testground\\desktop"
  win_lane_pack_given "windows-vm-electron (E2E_MODE=production-packaged)" datapallas.zip || return 2
  if [ "${REBUILD_PACK:-no}" != yes ]; then
    kept="${RELEASE_KEPT%/}"
    sha=$(kept_windows_zip_sha "$kept" datapallas.zip) || return 2
    from="the pack kept in $kept (built from $(sed -n 's/^commit=//p' "$kept/MANIFEST.txt" | cut -c1-8))"
  fi
  # the VM, its Docker Desktop (apps start through it, as they do for a user) and the machine's Java 17 (the app's server)
  win_vm_ready || return 2
  prereq vm vm-docker vm-java || return 2
  mark_start "windows-vm-electron STEP 1/2" "install: datapallas.zip extracted, an untouched copy beside it"
  win_sync_repo || return $?
  win_desktop_down   # an app left by a killed run, before its folder is replaced
  win_stacks_down
  win_temp_clean
  if [ "${REBUILD_PACK:-no}" = yes ]; then
    win_pack_anew datapallas.zip || return 1
    kept="$WIN_PACK_DIR" sha="$WIN_PACK_SHA" from="$WIN_PACK_FROM"
  fi
  win_put_dist "$kept" "datapallas.zip:$sha" || return 1
  echo "WIN_DESKTOP_PACKAGE=datapallas.zip of $from, sha256 $sha"
  win_app_images_drop || return 1
  win_bundle_extract "$WIN_REPO\\asbl\\dist\\datapallas.zip" "$root" DataPallas.exe || return 1
  pristine=$(win_pristine_install_copy "$root") || return 1

  mark_next "windows-vm-electron STEP 2/2" "the tests ($mode set): DataPallas.exe started by the tests, Playwright on the VM's desktop"
  win_electron_caps "$mode"
  win_web_e2e windows-vm-electron "$step" "$root\\DataPallas" "$mode" "$spec" "$gexp" "$retries" \
    "TEST_ENV=electron" "E2E_PRISTINE_INSTALL_DIR=$pristine"
  rc=$?
  win_pull "$(printf '%s' "$root\\DataPallas\\logs\\info.log" | tr '\\' '/')" "${WIN_WEB_OUT%.log}-info.log" 2>/dev/null &&
    echo "WIN_E2E_INFOLOG=${WIN_WEB_OUT%.log}-info.log"
  win_desktop_down
  win_stacks_down
  [ "$rc" = 0 ] || return 1
  win_web_result windows-vm-electron "$mode" "$spec" "$gexp"
}

# DataPallas.exe and the Java server it started (rb-server), stopped: the tests quit the app as a user does, this is for a
# run that was killed
win_desktop_down() {
  win_ps 2>&1 <<'PS' | tr -d '\r'
Stop-Process -Name DataPallas -Force -ErrorAction SilentlyContinue
Get-CimInstance Win32_Process | Where-Object { $_.Name -like 'java*' -and $_.CommandLine -like '*rb-server*' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
exit 0
PS
}

# The two Windows lanes of DataPallas Server. Each tests the package a user gets, installed the way its download page tells
# a user to, with the tests in a browser on the VM's desktop at http://localhost:9090:
#   windows-vm-docker  datapallas-server-docker.zip (DockerAssembler) in Docker Desktop   https://datapallas.com/docs/server/self-host
#                      as `dp-ci.sh build` made it from the commit the VM tests
#   windows-vm-server  datapallas-server.zip (DataPallasServerSpringBootAssembler) on the  https://datapallas.com/docs/server/installation
#                      machine's own Java 17, the Windows pack's (pack-datapallas.bat): the only one made since 16.6.2
# Both are light on purpose (owner, 2026-10-22: as light as it can be while still proving it; no duplication of what the
# other lanes prove): each runs only what its package adds. E2E_SPEC / E2E_GREP replace the default set (retries 0 then).
# Order: push, `dp-ci.sh build-if-needed` (the server checkout on origin/main, what the VM tests, built when it is not yet;
# job dp-ci-release-step1-e2e-prerelease runs it first for these targets), then the lanes, one at a time: they share the
# VM's desktop, port 9090 and Docker Desktop, so jenkins/win-e2e.sh keeps one pid file for all three Windows lanes and
# refuses a second driver, and dp-ci-release-step1-e2e-prerelease queues a second build. No `dp-ci.sh build` during a
# run: it replaces the zips the lanes install.

# The newest successful build on this host, which must be of the commit the VM tests; prints its IMAGE_TAG
# (<version>-<commit>). Its asbl/dist/datapallas-server-docker.zip and its image are what windows-vm-docker installs.
win_vm_build_tag() {
  local vm f tag= tagsha
  vm=$(win_ssh "git -C $WIN_REPO rev-parse --short HEAD" 2>/dev/null | tr -d '\r' | tail -1)
  [ -n "$vm" ] || { echo "FAIL  could not read the VM's commit" >&2; return 2; }
  for f in $(ls -1 "$LOG_DIR"/*-build-*.log 2>/dev/null | sort -r); do
    grep -aq '^PIPELINE_RESULT=SUCCESS' "$f" || continue
    tag=$(grep -aoP '^IMAGE_TAG=\K\S+' "$f" | tail -1)
    [ -n "$tag" ] && { echo "WIN_BUILD=$(basename "$f") -> $tag" >&2; break; }
  done
  [ -n "$tag" ] || { echo "FAIL  no successful build log with an IMAGE_TAG line - run dp-ci.sh build-if-needed first" >&2; return 2; }
  tagsha="${tag#*-}"
  # two git versions may abbreviate the same commit to different lengths; a re-run between the executions
  # (image-and-zips in E2E_REUSE_BUILD) may use a build of an earlier commit (reuse_build_ok, which answers on stderr)
  [ "${vm#"$tagsha"}" != "$vm" ] || [ "${tagsha#"$vm"}" != "$tagsha" ] || reuse_build_ok image-and-zips "$tagsha" "$vm" ||
    { echo "FAIL  the build is of '$tagsha', the VM tests '$vm' - run dp-ci.sh build-if-needed first" >&2; return 2; }
  echo "$tag"
}

# win_lane_pack_given <lane> <zip name>: a lane that installs the Windows pack's <zip name> is told which pack: RELEASE_KEPT=<a
# kept folder holding one> or REBUILD_PACK=yes; a FAIL line and exit 2 otherwise
win_lane_pack_given() {
  [ "${REBUILD_PACK:-no}" = yes ] || [ -n "${RELEASE_KEPT:-}" ] && return 0
  echo "FAIL  $1 installs the Windows pack's $2, the only one made: RELEASE_KEPT=<a kept folder" \
       "holding a pack (asbl/ci/release-keep.sh)> or REBUILD_PACK=yes (packs first, about 1 h 30)" >&2
  return 2
}

# win_pack_anew <zip name>: REBUILD_PACK=yes - pack-datapallas.bat on the VM's checkout, then its zips brought down and kept
# for the re-runs after it (win_keep_rerun_pack). Sets WIN_PACK_DIR (that kept folder, which the caller installs <zip name>
# from and leaves in place), WIN_PACK_SHA (<zip name>'s sha256) and WIN_PACK_FROM.
win_pack_anew() {
  local vmc
  win_npm_fresh || return 1
  WIN_RUN_ENV="" WIN_RUN_WATCH="$WIN_REPO\\asbl\\pack-datapallas.log" WIN_RUN_TIMEOUT="${RELEASE_PACK_TIMEOUT:-28800}" WIN_RUN_STALL=7200 \
    win_run release-pack "$WIN_REPO\\asbl" pack-datapallas.bat ||
    { echo "FAIL  the pack failed: asbl\\pack-datapallas.log on the VM (dp-ci.sh win poll release-pack)"; return 1; }
  vmc=$(win_ssh "git -C $WIN_REPO rev-parse HEAD" 2>/dev/null | tr -d '\r' | tail -1)
  # a green pack keeps the VM's e2e package, as win_release does: its clean removed the stamp win_prepare_package reads,
  # and a re-run that reuses that package (E2E_REUSE_BUILD) may not build it again
  win_stamp_package_after_pack "$vmc"
  win_keep_rerun_pack "$vmc" || return 1
  WIN_PACK_SHA=$(kept_windows_zip_sha "$WIN_PACK_DIR" "$1") || return 1
  WIN_PACK_FROM="a new pack of ${vmc:0:8} (REBUILD_PACK=yes), kept in $WIN_PACK_DIR"
}

# win_keep_rerun_pack <commit>: the zips of a pack a re-run made (REBUILD_PACK=yes) brought down from the VM's asbl\dist, each
# checked against its sha256 there, and kept in RERUN_PACKS_DIR/<commit, 8>/ with a MANIFEST.txt in release-keep.sh's form
# (commit=, windows.file=<name> size= sha256=), so the Windows pack is made once per commit for the re-runs, not once per
# part (owner, 2026-12-10): asbl/ci/release-rerun.sh takes it for a later re-run while asbl/ci/reuse-or-rebuild.sh says
# nothing the pack ships changed since. It is apart from the release's kept folders (RELEASE_ARTIFACTS_DIR): release-publish.sh
# upload-kept never sees it. An earlier pack of the same commit is replaced; only the newest RERUN_PACKS_KEEP [3] folders
# stay. Sets WIN_PACK_DIR; exit 1 with a FAIL line, nothing kept, when a zip cannot be brought down or is not the pack's.
win_keep_rerun_pack() {
  local c="$1" root="${RERUN_PACKS_DIR:-${LOG_DIR:-/var/kraft-internalsystems/logs/datapallas-ci}/rerun-packs}" inc n sha old
  WIN_PACK_DIR=""
  printf '%s' "$c" | grep -qE '^[0-9a-f]{40}$' || { echo "FAIL  the new pack is not kept: the VM's commit could not be read"; return 1; }
  mkdir -p "$root" && inc=$(mktemp -d "$root/.incoming.XXXXXX") || { echo "FAIL  the new pack is not kept: $root cannot be written"; return 1; }
  { echo "commit=$c"
    echo "windows.time=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
    echo "windows.made_by=a re-run's pack (REBUILD_PACK=yes)${WIN_E2E_LOG:+, $WIN_E2E_LOG}"
  } > "$inc/MANIFEST.txt"
  for n in datapallas.zip datapallas-server.zip datapallas-src.zip; do
    sha=$(win_dist_sha "$n")
    printf '%s' "$sha" | grep -qE '^[0-9a-f]{64}$' &&
      win_pull "$(printf '%s' "$WIN_REPO\\asbl\\dist\\$n" | tr '\\' '/')" "$inc/$n" &&
      [ "$(sha256sum "$inc/$n" 2>/dev/null | cut -d' ' -f1)" = "$sha" ] ||
      { echo "FAIL  the new pack is not kept: its $n could not be brought down, or is not the pack's (sha256)"; rm -rf "$inc"; return 1; }
    echo "windows.file=$n size=$(stat -c %s "$inc/$n") sha256=$sha" >> "$inc/MANIFEST.txt"
  done
  rm -rf "${root:?}/${c:0:8}" && mv "$inc" "$root/${c:0:8}" ||
    { echo "FAIL  the new pack is not kept: it could not be moved to $root/${c:0:8}"; rm -rf "$inc"; return 1; }
  WIN_PACK_DIR="$root/${c:0:8}"
  echo "WIN_PACK_KEPT=$WIN_PACK_DIR (built from ${c:0:8}: the re-runs after it take it while nothing it ships changes)"
  for old in $(ls -1dt "$root"/*/ 2>/dev/null | tail -n +$((${RERUN_PACKS_KEEP:-3} + 1))); do
    rm -rf "$old" && echo "WIN_PACK_PRUNED=${old%/} (only the newest ${RERUN_PACKS_KEEP:-3} re-run packs stay)"
  done
  return 0
}

# kept_windows_zip_sha <kept folder> <zip name>: the sha256 its MANIFEST.txt gives the Windows pack's <zip name>
# (asbl/ci/release-keep.sh), or a FAIL line and exit 2 when it keeps none.
kept_windows_zip_sha() {
  local name_re sha
  name_re=$(printf '%s' "$2" | sed 's/[.]/\\./g')
  sha=$(sed -n "s/^windows\.file=$name_re size=[0-9]* sha256=\([0-9a-f]\{64\}\)\$/\1/p" "$1/MANIFEST.txt" 2>/dev/null)
  [ -n "$sha" ] || { echo "FAIL  RELEASE_KEPT='$1' keeps no $2 (no windows.file line for it in its MANIFEST.txt)" >&2; return 2; }
  echo "$sha"
}

# win_bundle_extract <local zip> <VM folder> <file DataPallas\ must hold>: the zip copied to the VM and extracted into an
# empty folder, nothing changed in it - what a user's unzip gives.
win_bundle_extract() {
  local name zip keep=0
  if [ -f "$1" ]; then
    name=$(basename "$1"); zip="C:\\dp-ci\\tmp\\$name"
    win_ssh "if not exist C:\\dp-ci\\tmp md C:\\dp-ci\\tmp" >/dev/null 2>&1
    win_scp "$1" "C:/dp-ci/tmp/$name" || { echo "FAIL  could not copy $name to the VM" >&2; return 1; }
  else
    # a path on the VM: the release extracts the very file the pack made, and leaves it where it is
    name="${1##*\\}"; zip="$1"; keep=1
  fi
  win_ps 2>&1 <<PS | tr -d '\r'
\$ErrorActionPreference = "Continue"
\$root = '$2'; \$zip = '$zip'
if (Test-Path \$root) { Remove-Item -Recurse -Force \$root }
if (Test-Path \$root) { "FAIL  could not remove the previous installation (a file in it is still open)"; exit 1 }
New-Item -ItemType Directory -Force \$root | Out-Null
& tar.exe -xf \$zip -C \$root
\$rc = \$LASTEXITCODE
if ($keep -eq 0) { Remove-Item \$zip -ErrorAction SilentlyContinue }
if (\$rc -ne 0 -or -not (Test-Path "\$root\\DataPallas\\$3")) { "FAIL  could not extract $name"; exit 1 }
"WIN_BUNDLE=$name extracted"
PS
}

# win_pristine_install_copy <VM folder a bundle was extracted into>: pristine_install_copy on the VM - <folder>\DataPallas
# copied to <folder>-pristine\DataPallas right after the unzip, before the first start; prints the copy's folder.
win_pristine_install_copy() {
  win_ps 2>&1 <<PS | tr -d '\r' >&2 || return 1
\$ErrorActionPreference = "Continue"
\$copyRoot = '$1-pristine'
if (Test-Path \$copyRoot) { Remove-Item -Recurse -Force \$copyRoot }
& robocopy.exe '$1\\DataPallas' "\$copyRoot\\DataPallas" /E /R:0 /W:0 /NFL /NDL /NJH /NJS /NP | Out-Null
if (\$LASTEXITCODE -ge 8) { "FAIL  could not copy $1\\DataPallas to \$copyRoot (robocopy exit \$LASTEXITCODE)"; exit 1 }
exit 0
PS
  echo "$1-pristine\\DataPallas"
}

# win_bundle_download <url> <VM folder> <file DataPallas\ must hold>: the zip downloaded on the VM (curl.exe, as a user
# gets it from the page), then extracted like a copied one (win_bundle_extract); the download stays in C:\dp-ci\tmp.
win_bundle_download() {
  local name="${1##*/}"
  win_ps 2>&1 <<PS | tr -d '\r' || return 1
\$ErrorActionPreference = "Continue"
New-Item -ItemType Directory -Force 'C:\\dp-ci\\tmp' | Out-Null
& curl.exe -fsSL --max-time 1800 -o 'C:\\dp-ci\\tmp\\$name' '$1'
if (\$LASTEXITCODE -ne 0) { "FAIL  could not download $1 on the VM"; exit 1 }
"WIN_BUNDLE_DOWNLOAD=$1 sha256 " + (Get-FileHash -Algorithm SHA256 'C:\\dp-ci\\tmp\\$name').Hash.ToLower()
PS
  win_bundle_extract "C:\\dp-ci\\tmp\\$name" "$2" "$3"
}

# http://localhost:9090 on the VM, the address the page sends the user to. GET / is public: the web UI has to load before
# anyone can sign in. 10 minutes, twice Linux's: Docker Desktop runs nested and the VM is slow.
win_wait_9090() {
  win_ps 2>&1 <<'PS' | tr -d '\r'
for ($i = 0; $i -lt 120; $i++) {
  try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 5 'http://localhost:9090' | Out-Null; "WIN_SERVER_URL=http://localhost:9090 answering"; exit 0 } catch { Start-Sleep 5 }
}
"FAIL  http://localhost:9090 did not answer within 10 minutes"; exit 1
PS
}

# win_web_e2e <target> <step> <installation> <mode> <spec> <grep> <retries> [NAME=VALUE...]
# The tests in a browser on the VM's desktop against http://localhost:9090, the way the Linux docker-server lane runs them:
# no gulp, Playwright straight away, PORTABLE_EXECUTABLE_DIR = the installation the tests read and write. The licence key is
# the one the dev chain's npm script passes, read from package.json like the Linux lane does. Sets WIN_WEB_OUT (its log).
win_web_e2e() {
  local target="$1" step="$2" inst="$3" mode="$4" spec="$5" gexp="$6" retries="$7" key
  shift 7
  WIN_WEB_OUT="${WIN_E2E_LOG:-${LOG_DIR:-/var/kraft-internalsystems/logs/datapallas-ci}/win-$step-$(date -u +%Y%m%dT%H%M%SZ).log}"
  mkdir -p "$(dirname "$WIN_WEB_OUT")" 2>/dev/null
  : > "$WIN_WEB_OUT"
  # the reports of an earlier run must not be pulled as this one's
  win_ps >/dev/null 2>&1 <<PS
Remove-Item -Recurse -Force '$WIN_RUNS\\$step\\playwright.json', '$WIN_RUNS\\$step\\playwright.xml', '$WIN_RUNS\\$step\\playwright-html' -ErrorAction SilentlyContinue
PS
  key=$(grep -aoE 'TEST_LICENSE_KEY=[0-9a-f]+' "$REPO/frend/reporting/package.json" | head -1 | cut -d= -f2)
  [ -n "$key" ] || { echo "FAIL  TEST_LICENSE_KEY not found in frend/reporting/package.json" >&2; return 1; }
  WIN_RUN_ENV=$(printf '%s\n' \
    "TEST_ENV=web" \
    "RUNNING_IN_E2E=true" \
    "TEST_LICENSE_KEY=$key" \
    "E2E_BASE_URL=http://localhost:9090" \
    "PORTABLE_EXECUTABLE_DIR=$inst" \
    "E2E_MODE=${E2E_MODE:-dev}" \
    "E2E_SPEC=$spec" \
    "E2E_GREP=$gexp" \
    "E2E_RETRIES=$retries" \
    "E2E_REPEAT_EACH=${E2E_REPEAT_EACH:-1}" \
    "E2E_SLOW_MO=${E2E_SLOW_MO:-0}" \
    "E2E_MAX_WAIT_MS=${E2E_MAX_WAIT_MS:-2400000}" \
    "E2E_MAX_TEST_MS=${E2E_MAX_TEST_MS:-5400000}" \
    "E2E_ACTION_TIMEOUT_MS=${E2E_ACTION_TIMEOUT_MS:-300000}" \
    "E2E_CLEAN_STATE_ATTEMPTS=${E2E_CLEAN_STATE_ATTEMPTS:-60}" \
    "E2E_FAILFAST=${E2E_FAILFAST:-1}" \
    "E2E_START_EVIDENCE_MS=${E2E_START_EVIDENCE_MS:-300000}" \
    "E2E_STALL_MS=${E2E_STALL_MS:-600000}" \
    "E2E_AGENTS_SETUP_MS=${E2E_AGENTS_SETUP_MS:-1200000}" \
    "E2E_ROTATION_DATE=${E2E_ROTATION_DATE:-$(date -u +%F)}" \
    "E2E_LICENSE_INSTANCE_ID=${E2E_LICENSE_INSTANCE_ID:-dp-ci-win-e2e}" \
    "E2E_JSON_REPORT=$WIN_RUNS\\$step\\playwright.json" \
    "$@")
  export WIN_RUN_ENV

  echo "WIN_E2E_SET=$mode  E2E_MODE=${E2E_MODE:-dev}  target=$target  spec='$spec'  grep='$gexp'  retries=$retries"
  [ $# -eq 0 ] || echo "WIN_E2E_ENV $*"
  echo "WIN_E2E_LOG=$WIN_WEB_OUT"
  WIN_RUN_WATCH="${WIN_RUN_WATCH:-$inst\\logs\\info.log}"
  # the light set's cap (LIGHT_SET_CAP_SERVER_LANES, from its estimate), else 3 h
  WIN_RUN_TIMEOUT="${WIN_RUN_TIMEOUT:-$([ "$mode" = light ] && echo "$LIGHT_SET_CAP_SERVER_LANES" || echo 10800)}"
  WIN_RUN_STALL="${WIN_RUN_STALL:-4800}"
  export WIN_RUN_WATCH WIN_RUN_TIMEOUT WIN_RUN_STALL

  # Playwright runs in the foreground of the step, so the step prints its exit code in the line the Linux lanes parse
  # (`call echo %%ERRORLEVEL%%` reads it after npx has finished, not when the line is read).
  # It stops on its own 10 min before the lane's limit (--global-timeout), so it still writes its report: the tests it
  # ran and the one it interrupted. Killed by the limit, it wrote none (chain b on 889001e6: 3 h, no failed test named).
  local pw_limit_ms=$(( WIN_RUN_TIMEOUT > 1200 ? (WIN_RUN_TIMEOUT - 600) * 1000 : WIN_RUN_TIMEOUT * 1000 ))
  WIN_RUN_DOCKER=1 win_run "$step" "$WIN_REPO\\frend\\reporting" \
    "npx playwright test -c e2e/playwright.config.ts e2e/ --global-timeout=$pw_limit_ms & call echo Main Playwright process exited with code %%ERRORLEVEL%%" 2>&1 | tee "$WIN_WEB_OUT"
  WIN_RUN_ENV=""

  win_pull "$(printf '%s' "$WIN_RUNS\\$step\\playwright.json" | tr '\\' '/')" "${WIN_WEB_OUT%.log}-playwright.json" \
    2>/dev/null && echo "WIN_E2E_REPORT=${WIN_WEB_OUT%.log}-playwright.json"
  win_pull "$(printf '%s' "$WIN_RUNS\\$step\\playwright.xml" | tr '\\' '/')" "${WIN_WEB_OUT%.log}-playwright.xml" 2>/dev/null
  WIN_SCP_EXTRA=-r win_pull "$(printf '%s' "$WIN_RUNS\\$step\\playwright-html" | tr '\\' '/')" "${WIN_WEB_OUT%.log}-playwright-html" 2>/dev/null
  return 0
}

# win_web_result <target> <mode> <spec> <grep> [extra words]: the verdict line, as the other lanes print it
win_web_result() {
  local out="$WIN_WEB_OUT" code
  code=$(grep -aoE "Main Playwright process exited with code [0-9]+" "$out" | tail -1 | grep -oE "[0-9]+$")
  echo "--- Playwright result ---"
  grep -aoE "[0-9]+ (passed|failed|flaky|skipped|did not run|interrupted)( \([^)]*\))?" "$out" | tail -6
  echo "WIN_E2E_RESULT mode=$2 target=$1 spec='$3' grep='$4'" \
    "passed=$(e2e_count passed "$out") failed=$(e2e_count failed "$out") flaky=$(e2e_count flaky "$out")" \
    "skipped=$(e2e_count skipped "$out") didnotrun=$(e2e_count "did not run" "$out") exit=${code:-none}${5:+ $5}"
  [ "$code" = "0" ]
}

# Target windows-vm-docker: datapallas-server-docker.zip as the self-host page installs it - extracted, `cd DataPallas`,
# `docker compose up -d` under the VM's Docker Desktop - then http://localhost:9090, signed in as burst.
# The one step that cannot be the user's: their compose pulls the released image from Docker Hub, and an unreleased build
# is not there. So the image the build made is copied to the VM (docker save / load) and given the version tag the
# bundle's compose names; the compose file is not touched, and the run aborts unless the container runs exactly that image
# (the same rule as the Linux docker-server lane).
# What the container runs is the Linux image the docker-server lane already tests on Linux, every spec. What only this
# lane tests is where it meets Windows: the bundle's folders bind-mounted from NTFS, the server starting apps through
# Docker Desktop's docker.sock with Windows host paths, the published port. Hence a light set and not the full suite:
# asbl/ci/light-set.txt, below.
# Unlike Linux, the images compose builds for the apps are kept between runs: the Agora's take hours to build on the VM,
# and what is in them is the Linux docker-server lane's to prove; starting them from Windows is this one's.
# A release builds none of them here: its Windows proof loads the Agora's images step 2 built and recorded, the ones that
# ship (E2E_AGORA_IDS, win_agora_images_load).
# The specs run from the VM's checkout and the node_modules already in it, as the Electron lane's do.

# THE LIGHT SET: asbl/ci/light-set.txt, one list for the four lanes that run one (the Docker release's Linux proof on
# docker-server, windows-vm-docker, windows-vm-server, windows-vm-electron); what is in it, and why, is in that file.
# light_set_filters <lane> turns the entries that lane can run into the two filters every lane already hands to
# playwright.config.ts: LIGHT_SET_SPEC for E2E_SPEC (its testMatch: the entries' files) and LIGHT_SET_GREP for E2E_GREP
# (its grep: every test of a whole-file entry, the one test of an entry with a title). Playwright matches the grep
# against "<project> <spec file> <describe titles> <test title>", joined by spaces, so an entry is its file's path then,
# for one test, its title at the very end. A lane is asked for it by the word (E2E_SPEC=light; the two server lanes also
# with no filter at all) and makes the filters itself, so the release record still calls the run light
# (release-state.sh record-step1).
LIGHT_SET_LIST="$REPO/asbl/ci/light-set.txt"
# The light set's caps on the VM: its estimate with headroom, so that a cap stops a hang and never a long set (one test is
# bounded by E2E_MAX_TEST_MS, a silent run by WIN_RUN_STALL). Estimated 2026-10-30 from each test's last minutes; the
# report of plan-2026-10-28-faster-releases-trusted-light-set (TODO 8) has them test by test:
#   - windows-vm-docker: 42.6 min on Linux docker-server, at that lane's own ratios in chain d (3.5x for a UI test, 1.4x
#     for an app), plus the beforeAll hooks a picked test now pays first (under a minute each): about 2 h 10. About twice
#     that: 4 h 30.
#   - windows-vm-server has no numbers yet, so it takes the same cap.
#   - windows-vm-electron: 61 min (the VM's last full Electron run), with two apps new to it that may build cold there.
#     About three times that: 3 h.
LIGHT_SET_CAP_SERVER_LANES=16200   # WIN_RUN_TIMEOUT of a light run on windows-vm-docker and windows-vm-server (win_release RELEASE STEP 2/5)
LIGHT_SET_CAP_ELECTRON=10800       # the release's electron light set (win_release RELEASE STEP 3/5, RELEASE_LIGHT_TIMEOUT)
# the spec files a full run of windows-vm-electron, and its quarters (packaged-lane.sh), leave out; why is in that file
ELECTRON_LEAVES_OUT_LIST="$REPO/asbl/ci/electron-full-set-leaves-out.txt"

# light_set_regex <text>: a regex matching <text> as written, in plain ASCII, the way release-rerun.sh's js_escape writes
# a title: each regex character escaped; " % and ! as "." (any character), because the Windows lanes carry the regex in
# a cmd.exe `set "NAME=value"` line (win_run), where those three are not data; a character past ASCII (the titles' em
# dashes) as "." too, so the line means the same in whatever code page cmd.exe reads it.
light_set_regex() {
  printf '%s' "$1" | LC_ALL=C sed -e 's/[][\\^$.|?*+(){}]/\\&/g' -e 's/["%!]/./g' -e 's/[\xc0-\xff][\x80-\xbf]*/./g'
}

# electron_leaves_out_regex: the files of ELECTRON_LEAVES_OUT_LIST as one regex on a spec file's path, either separator,
# exactly those files (win_e2e's full run); rc 2 when the list is missing
electron_leaves_out_regex() {
  local file files=""
  [ -s "$ELECTRON_LEAVES_OUT_LIST" ] || { echo "FAIL  $ELECTRON_LEAVES_OUT_LIST is missing" >&2; return 2; }
  while read -r file; do
    files="$files${files:+|}$(light_set_regex "$file" | sed 's#/#[\\\\/]#g')"
  done < <(grep -v '^[[:space:]]*\(#\|$\)' "$ELECTRON_LEAVES_OUT_LIST")
  printf '%s\n' "[\\\\/]($files)\$"
}

# light_set_filters <lane>: LIGHT_SET_SPEC and LIGHT_SET_GREP of that lane (above), LIGHT_SET_COUNT its entries and
# LIGHT_SET_ENTRIES the same as "zone<TAB>file<TAB>title" lines (light_set_print). The lane takes the entries whose lanes
# field is all or its group: server = docker-server, web, windows-vm-docker and windows-vm-server; electron =
# windows-vm-electron and electron (the list's "Lane limits"). A malformed entry, a spec file that is not there, or a grep
# longer than cmd.exe takes stops it (rc 2): a lane never runs a set other than the list's.
light_set_filters() {
  local lane="$1" group zone lanes file title file_re files="" tests=""
  case "$lane" in
    docker-server|web|windows-vm-docker|windows-vm-server) group=server ;;
    windows-vm-electron|electron) group=electron ;;
    *) echo "FAIL  light set: no lane '$lane' (docker-server, windows-vm-docker, windows-vm-server, windows-vm-electron)" >&2; return 2 ;;
  esac
  LIGHT_SET_SPEC="" LIGHT_SET_GREP="" LIGHT_SET_ENTRIES="" LIGHT_SET_COUNT=0
  [ -s "$LIGHT_SET_LIST" ] || { echo "FAIL  light set: $LIGHT_SET_LIST is missing" >&2; return 2; }
  while IFS=$'\037' read -r zone lanes file title; do
    [ "$zone" != '!bad' ] ||
      { echo "FAIL  light set: line $lanes of $LIGHT_SET_LIST is not 'zone | lanes | spec file | test title': $file" >&2; return 2; }
    case "$lanes" in
      all|"$group") ;;
      server|electron) continue ;;
      *) echo "FAIL  light set: '$zone' is for the lanes '$lanes': all, server or electron" >&2; return 2 ;;
    esac
    case "$file" in specs/*.spec.ts) ;; *) echo "FAIL  light set: '$zone': '$file' is not a spec file under specs/" >&2; return 2 ;; esac
    [ -f "$REPO/frend/reporting/e2e/$file" ] || { echo "FAIL  light set: '$zone': no frend/reporting/e2e/$file" >&2; return 2; }
    # the file's path with either separator, as Windows names it with backslashes
    file_re=$(light_set_regex "$file" | sed 's#/#[\\\\/]#g')
    case "|$files|" in *"|$file_re|"*) ;; *) files="$files${files:+|}$file_re" ;; esac
    if [ -z "$title" ]; then
      tests="$tests${tests:+|}$file_re "
    else
      tests="$tests${tests:+|}$file_re (.* )?$(light_set_regex "$title")\$"
    fi
    LIGHT_SET_ENTRIES="$LIGHT_SET_ENTRIES${LIGHT_SET_ENTRIES:+$'\n'}$zone"$'\t'"$file"$'\t'"$title"
    LIGHT_SET_COUNT=$((LIGHT_SET_COUNT + 1))
  done < <(awk -F '|' '/^[[:space:]]*(#|$)/ { next }
    { for (i = 1; i <= NF; i++) gsub(/^[[:space:]]+|[[:space:]]+$/, "", $i)
      if (NF < 3 || NF > 4 || $1 == "" || $3 == "") print "!bad\037" NR "\037" $0
      else print $1 "\037" $2 "\037" $3 "\037" $4 }' "$LIGHT_SET_LIST")
  [ "$LIGHT_SET_COUNT" -gt 0 ] || { echo "FAIL  light set: no entry of $LIGHT_SET_LIST is for $lane" >&2; return 2; }
  LIGHT_SET_SPEC="[\\\\/]($files)\$"
  LIGHT_SET_GREP="(^| )($tests)"
  # cmd.exe reads at most 8191 characters a line, and win_run writes the grep into one: set "E2E_GREP=<grep>"
  [ "${#LIGHT_SET_GREP}" -le 7500 ] ||
    { echo "FAIL  light set: its E2E_GREP for $lane is ${#LIGHT_SET_GREP} characters, more than one cmd.exe line holds (7500 of 8191): fewer single tests" >&2; return 2; }
}

# light_set_print <lane>: the lane's light set as light_set_filters makes it, its entries then its two filters
light_set_print() {
  light_set_filters "$1" || return 2
  echo "LIGHT_SET lane=$1 entries=$LIGHT_SET_COUNT list=asbl/ci/light-set.txt"
  printf '%s\n' "$LIGHT_SET_ENTRIES" | awk -F '\t' '{ printf "  %-20s %s  %s\n", $1, $2, ($3 == "" ? "(the whole file)" : "\"" $3 "\"") }'
  echo "E2E_SPEC=$LIGHT_SET_SPEC"
  echo "E2E_GREP=$LIGHT_SET_GREP"
}

# The Docker CLI on the VM must not ask the Windows credential store. Over SSH there is no interactive
# logon session, so docker-credential-wincred answers "A specified logon session does not exist. It may
# already have been terminated." and every registry call dies - which is how the release's compose pull
# (docker compose up -d --pull always) failed on 2026-10-25. A config without credsStore is not enough:
# when the config holds no auths entry at all, the CLI picks the platform's store by itself (wincred on
# Windows), so {"auths":{}} still failed over SSH on the VM (Docker 29.8.1). One entry for a host that
# never exists keeps the CLI on its plain file store, and the pull goes out anonymously, which is all a
# public demo image needs; a private registry would need a real login in an interactive session, never a
# secret written here.
win_docker_config() {
  local tmp
  tmp=$(mktemp) || return 1
  printf '{"auths":{"none.invalid":{}}}' > "$tmp"
  win_ssh "if not exist C:\\dp-ci\\docker-config md C:\\dp-ci\\docker-config" >/dev/null 2>&1
  win_scp "$tmp" C:/dp-ci/docker-config/config.json || {
    rm -f "$tmp"; echo "FAIL  could not write the Docker CLI config on the VM" >&2; return 1; }
  rm -f "$tmp"
}

# win_vm_disk_test: a test run's disk rule on the VM (release-machines.sh vm-disk <vm> test, THE VMS' DISK): exit 2 when short
win_vm_disk_test() { bash "$REPO/asbl/ci/release-machines.sh" vm-disk "${WIN_VM:-a}" test; }

win_docker_e2e() {
  local target=windows-vm-docker mode=targeted retries spec gexp tag version image_id vm_id running_id tmp want="" vmc
  local image_file="" file_id e2e_mode pristine="" agora_ids="" agora_file="" staged=""
  local zip="$REPO/asbl/dist/datapallas-server-docker.zip" step=docker-e2e
  local root="$WIN_REPO\\frend\\reporting\\testground\\docker-server"
  local inst="$root\\DataPallas"
  e2e_mode=$(e2e_mode_checked) || return 2
  # what the lane needs, in seconds, before the sync: the VM, its Docker Desktop and, unless a release's download is
  # tested, this host's Docker engine (the image is copied from it)
  win_vm_ready || return 2
  prereq vm vm-docker $([ -z "${E2E_DOCKER_FROM_URL:-}" ] && echo docker) || return 2
  # a test run's disk (release-machines.sh, THE VMS' DISK): Docker's unused images and build cache deleted only when the
  # VM is short; a release round (RELEASE_PIN) did it with its own rule before its first lane
  if [ -z "${RELEASE_PIN:-}" ]; then win_vm_disk_test || return 2; fi
  if [ -n "${E2E_DOCKER_FROM_URL:-}" ]; then
    # A staged Docker release (by hand): the self-host install from the download, as on Linux (docker_server_up): the zip
    # from E2E_DOCKER_FROM_URL, the image its compose names pulled from the registry, and the running image must be
    # the one the release pushed. Docker Desktop numbers images its own way: the check is on RepoDigests, not the id.
    mark_start "$target STEP 1/3" "the release: the VM on origin/main, the digest step 2 pushed"
    win_sync_repo || return $?
    vmc=$(win_ssh "git -C $WIN_REPO rev-parse HEAD" 2>/dev/null | tr -d '\r' | tail -1)
    # the record of the rehearsal that staged the download (its folder rehearsal/<version>-<commit>/ names the commit), so
    # a main moved since (CI or tests only) checks it too; a published release (newest/, after MODE=public): the commit its
    # docker-version.txt names, whose rehearsal record keeps the digest; any other URL: the VM's commit, as before
    staged=$(printf '%s\n' "$E2E_DOCKER_FROM_URL" | sed -n 's#.*/rehearsal/[^/]*-\([0-9a-f]\{7,40\}\)/[^/]*$#\1#p')
    [ -n "$staged" ] || staged=$(curl -fsS --max-time 60 "${E2E_DOCKER_FROM_URL%/*}/docker-version.txt" 2>/dev/null | sed -n 's/^commit=\([0-9a-f]\{7,40\}\)$/\1/p')
    want=$(RELEASE_COMMIT="${staged:-$vmc}" bash "$REPO/asbl/ci/release-state.sh" get rehearsal.docker-stage digest 2>/dev/null)
    [ -n "$want" ] || { echo "FAIL  no rehearsal.docker-stage digest recorded for '${staged:-${vmc:0:8}}' - rehearse the Docker release first" >&2; return 2; }
    echo "WIN_DOCKER_IMAGE=the release's $SERVER_IMAGE_REPO@$want, pulled by compose"
  else
    mark_start "$target STEP 1/3" "the image: the build of the VM's commit, copied to the VM when it is not there yet"
    win_sync_repo || return $?
    if [ -n "${E2E_KEPT_BUILD:-}" ]; then
      # a re-run between the executions on the image and the zip an execution kept (kept_build_tag), not the newest build's
      tag=$(kept_build_tag "$(win_ssh "git -C $WIN_REPO rev-parse --short HEAD" 2>/dev/null | tr -d '\r' | tail -1)") || return 2
      zip="${E2E_KEPT_BUILD%/}/datapallas-server-docker.zip"
      image_file="${E2E_KEPT_BUILD%/}/datapallas-server-image.tar"
      # and the Agora's images it kept (step 5 checked them against the build's record): their tags back on them here, as
      # the upload loads them, then on the VM (win_agora_images_load)
      if [ -s "${E2E_KEPT_BUILD%/}/datapallas-agora-images.tar" ]; then
        agora_file="${E2E_KEPT_BUILD%/}/datapallas-agora-images.tar"
        agora_ids=$(agora_ids_in_file "$agora_file")
        [ -n "$agora_ids" ] && docker load -q -i "$agora_file" >/dev/null ||
          { echo "FAIL  the kept Agora images $agora_file could not be read or loaded" >&2; return 2; }
      fi
    else
      tag=$(win_vm_build_tag) || return $?
      image_file="${E2E_BUILD_IMAGE_FILE:-}"
      agora_ids="${E2E_AGORA_IDS:-}" agora_file="${E2E_AGORA_IMAGES_FILE:-}"
    fi
    # The copy to the VM comes after the VM's package, about an hour later: from the build's image file when there is one,
    # so this host's nightly image cleanup in that hour changes nothing; from the daemon otherwise, as before. The file
    # must hold the image the daemon has under the tag (when it still has it).
    [ -s "$image_file" ] || image_file=""
    image_id=$(docker image inspect "$SERVER_IMAGE_REPO:$tag" --format '{{.Id}}' 2>/dev/null)
    if [ -n "$image_file" ]; then
      file_id=$(image_file_id "$image_file")
      [ -n "$file_id" ] && [ "${image_id:-$file_id}" = "$file_id" ] ||
        { echo "FAIL  $image_file holds image '${file_id:-none}', not the build's $SERVER_IMAGE_REPO:$tag ($image_id)" >&2; return 2; }
      image_id="$file_id"
    fi
    [ -n "$image_id" ] ||
      { echo "FAIL  image $SERVER_IMAGE_REPO:$tag is not on this host - run dp-ci.sh build-if-needed first" >&2; return 2; }
    [ -s "$zip" ] || { echo "FAIL  $zip is missing - run dp-ci.sh build-if-needed first" >&2; return 2; }
    version=$(printf '%s' "$tag" | cut -d- -f1)
  fi

  # The tests' clean state copies config/ from the VM's package (asbl\\target\\package\\verified-db-noexe) over the
  # installation, so a package of another commit puts that commit's config back: in 16.6.1 the CLI test ran on the
  # old classpath of config/_internal/documentburster.xml (fixed in the zip) and failed.
  # production-packaged restores it from the installation's own untouched copy instead: no package.
  if [ "$e2e_mode" = dev ]; then win_prepare_package || return $?; fi

  spec="${E2E_SPEC:-}"; gexp="${E2E_GREP:-}"
  # no filter, or E2E_SPEC=light: the light set (asbl/ci/light-set.txt)
  if [ -z "$gexp" ] && { [ -z "$spec" ] || [ "$spec" = light ]; }; then
    mode=light; light_set_filters windows-vm-docker || return 2; spec="$LIGHT_SET_SPEC" gexp="$LIGHT_SET_GREP"
  fi
  if [ "$mode" = light ]; then retries="${E2E_RETRIES:-1}"; else retries="${E2E_RETRIES:-0}"; fi

  # the previous run's bundle, and anything its server started, before its folder is replaced
  win_stacks_down server
  win_temp_clean
  # shellcheck disable=SC2046  # the Agora's refs, one word each
  win_app_images_drop $(for pair in $agora_ids; do echo "${pair%@*}"; done) || return 1

  if [ -z "$want" ]; then
    # The image, once per commit: about 2 GB, so it is copied only when the VM does not have this tag yet.
    vm_id=$(win_ssh "docker image inspect $SERVER_IMAGE_REPO:$tag --format {{.Id}}" 2>/dev/null | tr -d '\r' | tail -1)
    case "$vm_id" in
      sha256:*) echo "WIN_DOCKER_IMAGE=$SERVER_IMAGE_REPO:$tag already on the VM" ;;
      *)
        tmp=$(mktemp --suffix=.tar.gz) || return 1
        if [ -n "$image_file" ]; then
          echo "WIN_DOCKER_IMAGE=$SERVER_IMAGE_REPO:$tag copying to the VM from $image_file (scp, docker load)"
          gzip -1 < "$image_file" > "$tmp" || { rm -f "$tmp"; echo "FAIL  could not read $image_file" >&2; return 1; }
        else
          echo "WIN_DOCKER_IMAGE=$SERVER_IMAGE_REPO:$tag copying to the VM (docker save, scp, docker load)"
          docker save "$SERVER_IMAGE_REPO:$tag" | gzip -1 > "$tmp" || { rm -f "$tmp"; echo "FAIL  docker save failed" >&2; return 1; }
        fi
        win_ssh "if not exist C:\\dp-ci\\tmp md C:\\dp-ci\\tmp" >/dev/null 2>&1
        win_scp "$tmp" C:/dp-ci/tmp/datapallas-server-image.tar.gz || { rm -f "$tmp"; echo "FAIL  could not copy the image to the VM" >&2; return 1; }
        rm -f "$tmp"
        win_ssh "docker load -q -i C:\\dp-ci\\tmp\\datapallas-server-image.tar.gz" 2>&1 | tr -d '\r'
        win_ssh "del /q C:\\dp-ci\\tmp\\datapallas-server-image.tar.gz" >/dev/null 2>&1
        vm_id=$(win_ssh "docker image inspect $SERVER_IMAGE_REPO:$tag --format {{.Id}}" 2>/dev/null | tr -d '\r' | tail -1)
        case "$vm_id" in sha256:*) ;; *) echo "FAIL  the image did not load on the VM" >&2; return 1 ;; esac ;;
    esac
    win_ps 2>&1 <<PS | tr -d '\r' || return 1
\$ErrorActionPreference = "Continue"
\$repo = '$SERVER_IMAGE_REPO'; \$tag = '$tag'; \$version = '$version'
# older builds' images: 2 GB each, on a disk that has run out before
foreach (\$t in (& docker images \$repo --format '{{.Tag}}')) {
  if (\$t -ne \$tag -and \$t -ne \$version) { & docker rmi "\${repo}:\$t" 2>&1 | Out-Null; "removed the old image \${repo}:\$t" }
}
# the name the bundle's compose pins
& docker tag "\${repo}:\$tag" "\${repo}:\$version"
if (\$LASTEXITCODE -ne 0) { "FAIL  docker tag failed"; exit 1 }
PS
    # a release: the Agora's images step 2 built, the ones that ship; a test run builds them from the sources (above)
    if [ -n "$agora_ids" ]; then win_agora_images_load "$version" "$agora_ids" "$agora_file" || return 1; fi
  fi

  mark_next "$target STEP 2/3" "install: datapallas-server-docker.zip extracted, docker compose up -d, :9090 answers"
  if [ -n "$want" ]; then
    win_bundle_download "$E2E_DOCKER_FROM_URL" "$root" docker-compose.yml || return 1
  else
    win_bundle_extract "$zip" "$root" docker-compose.yml || return 1
  fi
  if [ "$e2e_mode" = production-packaged ]; then pristine=$(win_pristine_install_copy "$root") || return 1; fi
  # "cd DataPallas" and "docker compose up -d", as the page says; from the download, with no local copy of the image
  win_docker_config || return 1
  win_ps 2>&1 <<PS | tr -d '\r' || { win_docker_down "$inst"; return 1; }
\$ErrorActionPreference = "Continue"
\$env:DOCKER_CONFIG = 'C:\dp-ci\docker-config'
Set-Location '$inst'
\$extra = @()
if ('$want' -ne '') {
  \$img = (& docker compose config --images) | Where-Object { \$_ -like '${SERVER_IMAGE_REPO}:*' } | Select-Object -First 1
  if (\$img) { & docker image rm \$img 2>&1 | Out-Null; "untagged the local \$img (none on a user's machine)" }
  \$extra = @('--pull', 'always')
}
& docker compose up -d @extra 2>&1 | ForEach-Object { "compose: \$_" }
if (\$LASTEXITCODE -ne 0) { "FAIL  docker compose up -d failed"; exit 1 }
# compose writes its progress to stderr, and under 2>&1 PowerShell 5.1 makes each line an error record:
# \$? stays false and powershell.exe exits 1 although compose succeeded, so the step failed every time
exit 0
PS
  win_wait_9090 || { win_docker_down "$inst"; return 1; }
  running_id=$(win_ssh "docker inspect datapallas-server --format {{.Image}}" 2>/dev/null | tr -d '\r' | tail -1)
  if [ -n "$want" ]; then
    case "$(win_ssh "docker image inspect $running_id --format \"{{json .RepoDigests}}\"" 2>/dev/null | tr -d '\r' | tail -1)" in
      *"\"$SERVER_IMAGE_REPO@$want\""*) echo "DOCKER_SERVER_IMAGE=$SERVER_IMAGE_REPO@$want (pulled; on the VM: $running_id)" ;;
      *) echo "FAIL  the container runs image '$running_id', not the release's $SERVER_IMAGE_REPO@$want - aborting" >&2
         win_docker_down "$inst"; return 1 ;;
    esac
  else
    [ "$running_id" = "$vm_id" ] ||
      { echo "FAIL  the container runs image '$running_id', the build made $vm_id - aborting" >&2; win_docker_down "$inst"; return 1; }
    echo "DOCKER_SERVER_IMAGE=$SERVER_IMAGE_REPO:$tag $image_id (on the VM: $vm_id)"
  fi
  mark_next "$target STEP 3/3" "the tests ($mode set) in a browser on the VM, then the server's log"

  win_web_e2e "$target" "$step" "$inst" "$mode" "$spec" "$gexp" "$retries" "E2E_DOCKER_SERVER=datapallas-server" \
    ${pristine:+"E2E_PRISTINE_INSTALL_DIR=$pristine"} ||
    { win_docker_down "$inst"; return 1; }
  # the server's whole log of the run: clean state empties the bundle's logs between tests
  win_ssh "docker logs datapallas-server" > "${WIN_WEB_OUT%.log}-datapallas-server.log" 2>&1 &&
    echo "DOCKER_SERVER_LOG=${WIN_WEB_OUT%.log}-datapallas-server.log"
  win_docker_down "$inst"
  win_web_result "$target" "$mode" "$spec" "$gexp"
}

# Stops the bundle (the page's "docker compose down") and what its server started; keeps the folder, which is the
# evidence of the run (config, logs, output), until the next run replaces it.
win_docker_down() {
  echo "--- datapallas-server container log (last 300 lines) ---"
  win_ssh "docker logs --tail 300 datapallas-server" 2>&1 | tr -d '\r' | sed 's/^/datapallas-server: /'
  win_ps 2>&1 <<PS | tr -d '\r'
Set-Location '$1' -ErrorAction SilentlyContinue
if (\$?) { & docker compose down 2>&1 | Out-Null; "WIN_DOCKER_SERVER=stopped" }
PS
  win_stacks_down server
}

# Target windows-vm-server: datapallas-server.zip (DataPallasServerSpringBootAssembler) as the installation page installs
# it - Java 17 on the machine, the zip extracted, startServer.bat, http://localhost:9090 - then the same light set as
# windows-vm-docker, a plain web run against it (no E2E_DOCKER_SERVER: the installation is the extracted folder itself).
# Java is the machine's, the Java 17 installed on it (Temurin, through Chocolatey) - a bare step, so never the CI's
# private JDK, which is on no machine-wide setting (since 2026-10-22). The server runs in the foreground on the
# desktop, as when a user double-clicks startServer.bat, and is stopped with shutServer.bat at the end.
# Owner, 2026-10-22: this lane runs the light set and nothing else; the Robot UAT suites
# (asbl/src/uat/tests/DataPallas-Server*.robot: auth, poll folder, Windows service) run in `win release`.
# Which datapallas-server.zip it installs:
#   RELEASE_KEPT=<artifacts folder>  the pack's, as asbl/ci/release-keep.sh kept it (step 3's RELEASE STEP 2/5, which hands
#                                    it its own pack; Sunday's scheduled set, asbl/ci/jenkins/scheduled-e2e.sh): put back
#                                    in the VM's asbl\dist after the prepare (win_put_dist, checked by its sha256 in the
#                                    folder's MANIFEST.txt) and extracted from there
#   REBUILD_PACK=yes                 a new pack first (pack-datapallas.bat, as step 3's RELEASE STEP 1/5): its zip brought
#                                    down here and checked, since the prepare empties asbl\dist, then put back the same way
#   neither                          refused (rc 2), as `win robot` refuses: `dp-ci.sh build` makes no datapallas-server.zip
#                                    since 16.6.2, so this host has none to install (owner, 2026-11-02)
win_server_e2e() {
  local mode=targeted retries spec gexp step=server-e2e zip
  local root="$WIN_REPO\\frend\\reporting\\testground\\server"
  local inst="$root\\DataPallas"
  local kept="" sha="" from="" rc e2e_mode pristine=""
  e2e_mode=$(e2e_mode_checked) || return 2
  win_lane_pack_given server-e2e datapallas-server.zip || return 2
  if [ "${REBUILD_PACK:-no}" != yes ]; then
    kept="${RELEASE_KEPT%/}"
    sha=$(kept_windows_zip_sha "$kept" datapallas-server.zip) || return 2
    from="the pack kept in $kept (built from $(sed -n 's/^commit=//p' "$kept/MANIFEST.txt" | cut -c1-8))"
  fi
  # what the lane needs, in seconds, before the sync: the VM, its Docker Desktop (apps-agora starts apps through it, as
  # it does for a user) and the machine's Java 17 (startServer.bat)
  win_vm_ready || return 2
  prereq vm vm-docker vm-java || return 2
  mark_start "windows-vm-server STEP 1/2" "install: datapallas-server.zip extracted, startServer.bat on the machine's Java, :9090 answers"
  win_sync_repo || return $?
  if [ "${REBUILD_PACK:-no}" = yes ]; then
    # the pack before the prepare: it empties asbl\target, whose package the prepare builds again
    win_server_down "$inst" >/dev/null
    win_stacks_down server
    win_temp_clean
    win_pack_anew datapallas-server.zip || return 1
    kept="$WIN_PACK_DIR" sha="$WIN_PACK_SHA" from="$WIN_PACK_FROM"
  fi
  # The tests' clean state copies config/ from the VM's package (asbl\\target\\package\\verified-db-noexe) over the
  # installation, so a package of another commit puts that commit's config back: in 16.6.1 the CLI test ran on the
  # old classpath of config/_internal/documentburster.xml (fixed in the zip) and failed.
  # production-packaged restores it from the installation's own untouched copy instead: no package.
  if [ "$e2e_mode" = dev ]; then
    win_prepare_package || return $?
  fi
  win_put_dist "$kept" "datapallas-server.zip:$sha" || return 1
  zip="$WIN_REPO\\asbl\\dist\\datapallas-server.zip"   # a path on the VM: win_bundle_extract extracts it where it is
  echo "WIN_SERVER_PACKAGE=datapallas-server.zip of $from, sha256 $sha"

  spec="${E2E_SPEC:-}"; gexp="${E2E_GREP:-}"
  # no filter, or E2E_SPEC=light: the light set (asbl/ci/light-set.txt)
  if [ -z "$gexp" ] && { [ -z "$spec" ] || [ "$spec" = light ]; }; then
    mode=light; light_set_filters windows-vm-server || return 2; spec="$LIGHT_SET_SPEC" gexp="$LIGHT_SET_GREP"
  fi
  if [ "$mode" = light ]; then retries="${E2E_RETRIES:-1}"; else retries="${E2E_RETRIES:-0}"; fi

  win_server_down "$inst"   # a server left by a killed run, before its folder is replaced
  win_stacks_down
  win_temp_clean
  win_app_images_drop || return 1
  # startRbsjServer.bat quietly moves to 9091 when 9090 is taken, and the tests would then talk to whatever holds 9090
  win_ps 2>&1 <<'PS' | tr -d '\r' || return 1
$l = Get-NetTCPConnection -LocalPort 9090 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($l) { "FAIL  port 9090 is taken by " + (Get-Process -Id $l.OwningProcess -ErrorAction SilentlyContinue).ProcessName; exit 1 }
# a free port is the good case, but Get-NetTCPConnection found nothing and left $? false: without this exit,
# powershell.exe -EncodedCommand exits 1 and the lane stopped here, silently, every time 9090 was free
exit 0
PS
  win_bundle_extract "$zip" "$root" startServer.bat || return 1
  if [ "$e2e_mode" = production-packaged ]; then pristine=$(win_pristine_install_copy "$root") || return 1; fi

  # "Start the server by running startServer.bat"
  WIN_RUN_ENV="" WIN_RUN_BARE=1 win_run_start dp-server "$inst" startServer.bat || return 1
  win_wait_9090 || {
    echo "--- startServer.bat output ---"
    win_run_poll dp-server 0 2>&1 | tr -d '\r' | grep -v '^@@' | tail -40
    win_server_down "$inst"; return 1; }

  mark_next "windows-vm-server STEP 2/2" "the tests ($mode set) in a browser on the VM, then the server's log"
  win_web_e2e windows-vm-server "$step" "$inst" "$mode" "$spec" "$gexp" "$retries" \
    ${pristine:+"E2E_PRISTINE_INSTALL_DIR=$pristine"} ||
    { win_server_down "$inst"; return 1; }
  win_pull "$(printf '%s' "$inst\\logs\\rbsj-server.log" | tr '\\' '/')" "${WIN_WEB_OUT%.log}-rbsj-server.log" 2>/dev/null &&
    echo "WIN_SERVER_LOG=${WIN_WEB_OUT%.log}-rbsj-server.log"
  win_server_down "$inst"
  win_stacks_down
  win_web_result windows-vm-server "$mode" "$spec" "$gexp"
}

# shutServer.bat, then the task that ran startServer.bat ended in any case; keeps the folder (config, logs, output) as
# the evidence of the run until the next run replaces it.
win_server_down() {
  win_ps 2>&1 <<PS | tr -d '\r'
if (-not (Test-Path '$1\\shutServer.bat')) { exit 0 }
Set-Location '$1'
& cmd.exe /c shutServer.bat 2>&1 | Out-Null
for (\$i = 0; \$i -lt 30; \$i++) {
  if (-not (Get-NetTCPConnection -LocalPort 9090 -State Listen -ErrorAction SilentlyContinue)) { "WIN_SERVER=stopped by shutServer.bat"; exit 0 }
  Start-Sleep 2
}
"WARN  something still listens on 9090 a minute after shutServer.bat"
PS
  win_run_stop dp-server >/dev/null 2>&1
}

# The Windows release's upload (UPLOAD=yes): the VM itself copies the three zips to the bucket, with its own rclone,
# WIN_RCLONE_VERSION from rclone's download site, checked against WIN_RCLONE_SHA256 and kept in WIN_RCLONE_DIR (the one
# thing this release installs on the VM). The Backblaze key never reaches the VM's disk or a log: release-publish.sh
# pipes the remote's fields from this host's rclone config into the ssh session's stdin, never into a variable, an
# argument or a file; the PowerShell of win_stage_upload goes inline as -EncodedCommand (never as a script file, as a
# long win_ps would) and holds no value itself; it reads the fields from stdin into memory and hands them to that one
# rclone process only, as its environment (RCLONE_CONFIG_DPRELEASE_*, with --config NUL: no config file read or
# written). It prints counts and destinations, never rclone's own output. The cleanup of earlier rehearsals, the check
# by download and the public copy stay on this host, with its credentials (release-publish.sh).
WIN_RCLONE_VERSION=1.68.2
WIN_RCLONE_SHA256=812bf76cc02c04cf6327f3683f3d5a88e47d36c39db84c1a745777496be7d993   # rclone-v1.68.2-windows-amd64.zip
WIN_RCLONE_DIR='C:\dp-ci\tools\rclone'

# win_rclone_ensure [check|print]: WIN_RCLONE_VERSION in WIN_RCLONE_DIR on the VM, installed when it is not there (a
# minute; nothing done when it is). check = only say whether it is there (a dry run); print = the VM untouched, only what
# it would do (UPLOAD=no).
win_rclone_ensure() {
  local url="https://downloads.rclone.org/v$WIN_RCLONE_VERSION/rclone-v$WIN_RCLONE_VERSION-windows-amd64.zip"
  if [ "${1:-}" = print ]; then
    echo "UPLOAD=no  would run: on the VM, when $WIN_RCLONE_DIR\\rclone.exe is not rclone v$WIN_RCLONE_VERSION: $url downloaded, its sha256 checked ($WIN_RCLONE_SHA256), rclone.exe put in $WIN_RCLONE_DIR"
    return 0
  fi
  win_ps 2>&1 <<PS | tr -d '\r'
\$ErrorActionPreference = 'Stop'
\$dir = '$WIN_RCLONE_DIR'; \$exe = Join-Path \$dir 'rclone.exe'; \$want = 'rclone v$WIN_RCLONE_VERSION'
\$have = ''
if (Test-Path \$exe) { try { \$have = (& \$exe version 2>\$null | Select-Object -First 1) } catch { \$have = '' } }
if (\$have -eq \$want) { "OK rclone on the Windows VM: \$want in \$dir (already there)"; exit 0 }
if ('${1:-}' -eq 'check') { "NOTE rclone on the Windows VM: \$want not in \$dir yet (\$(if (\$have) { \$have } else { 'none' })): a run with UPLOAD=yes installs it"; exit 0 }
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
\$tmp = Join-Path \$env:TEMP ('rclone-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force -Path \$tmp | Out-Null
try {
  Invoke-WebRequest -UseBasicParsing -Uri '$url' -OutFile (Join-Path \$tmp 'r.zip')
  \$sha = (Get-FileHash -Algorithm SHA256 (Join-Path \$tmp 'r.zip')).Hash.ToLower()
  if (\$sha -ne '$WIN_RCLONE_SHA256') { "MISSING rclone on the Windows VM: the download of $url is not the expected file (sha256 \$sha): nothing installed"; exit 1 }
  Expand-Archive -Path (Join-Path \$tmp 'r.zip') -DestinationPath \$tmp -Force
  New-Item -ItemType Directory -Force -Path \$dir | Out-Null
  Copy-Item -Force (Join-Path \$tmp 'rclone-v$WIN_RCLONE_VERSION-windows-amd64\rclone.exe') \$exe
} catch { "MISSING rclone on the Windows VM: the install from $url failed: \$(\$_.Exception.Message)"; exit 1 }
finally { Remove-Item -Recurse -Force \$tmp -ErrorAction SilentlyContinue }
\$have = (& \$exe version 2>\$null | Select-Object -First 1)
if (\$have -ne \$want) { "MISSING rclone on the Windows VM: \$exe says '\$have', not \$want"; exit 1 }
"OK rclone on the Windows VM: \$want installed in \$dir"
PS
  return "${PIPESTATUS[0]}"
}

# the PowerShell of win_stage_upload, the same every time: what it uploads, where and with which key all come on stdin
win_stage_upload_ps() {
  cat <<'PS'
$ProgressPreference = 'SilentlyContinue'
$files = @(); $vals = @{}
while ($null -ne ($l = [Console]::In.ReadLine())) {
  if ($l -eq 'end') { break }
  $k, $v = $l -split ' ', 2
  switch ($k) {
    'exe'  { $exe = $v }
    'dir'  { $dir = $v }
    'dest' { $dest = $v }
    'file' { $files += $v }
    'env'  { $n, $x = $v -split '=', 2; $vals[$n] = $x }
  }
}
$ok = 0
foreach ($f in $files) {
  $name, $want = $f -split ':', 2
  $src = Join-Path $dir $name
  if (-not (Test-Path $src)) { "VM_UPLOAD $name -> $dest/$name FAILED: not in $dir"; continue }
  if ((Get-FileHash -Algorithm SHA256 $src).Hash.ToLower() -ne $want) { "VM_UPLOAD $name -> $dest/$name FAILED: not the pack's (sha256 differs), not uploaded"; continue }
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $exe
  $psi.Arguments = 'copyto --config NUL -q "' + $src + '" "' + $dest + '/' + $name + '"'
  $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
  $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
  foreach ($n in $vals.Keys) { $psi.EnvironmentVariables[$n] = $vals[$n] }
  $p = [System.Diagnostics.Process]::Start($psi)
  $e = $p.StandardError.ReadToEndAsync(); $null = $p.StandardOutput.ReadToEnd(); $p.WaitForExit(); $null = $e.Result
  if ($p.ExitCode -eq 0) { $ok++; "VM_UPLOAD $name -> $dest/$name uploaded" } else { "VM_UPLOAD $name -> $dest/$name FAILED (rclone exit $($p.ExitCode); its output is not shown, it could hold the key)" }
}
$vals.Clear()
"VM_UPLOAD $ok of $($files.Count) uploaded to $dest/"
if ($ok -ne $files.Count) { exit 1 }
PS
}

# win_stage_upload [--print] <bucket path of the folder> <name>:<sha256>...: the VM uploads those files of its asbl\dist
# (each first checked against its sha256: the pack's) to <bucket path>/<name> with WIN_RCLONE_DIR's rclone. stdin: the
# rclone remote's fields, one <FIELD>=<value> line each (TYPE=b2, ACCOUNT=..., KEY=...): they go straight on to the VM
# (sed, ssh), never into a variable, an argument, a file or the log. --print: nothing done, only the command per file.
win_stage_upload() {
  local print=0 folder f b64
  [ "${1:-}" = --print ] && { print=1; shift; }
  folder="$1"; shift
  if [ "$print" = 1 ]; then
    for f in "$@"; do
      echo "UPLOAD=no  would run: on the VM, over SSH: $WIN_RCLONE_DIR\\rclone.exe copyto --config NUL -q ${WIN_REPO:-<the VM checkout>}\\asbl\\dist\\${f%%:*} dprelease:$folder/${f%%:*}  (its sha256 checked first; the Backblaze key only in that process's environment, RCLONE_CONFIG_DPRELEASE_*)"
    done
    return 0
  fi
  win_conf_ok || return 1
  # one constant script, no value in it: everything it needs comes on stdin, after the values of the arguments above
  b64=$(win_stage_upload_ps | iconv -f UTF-8 -t UTF-16LE | base64 -w0)
  { printf 'exe %s\n' "$WIN_RCLONE_DIR\\rclone.exe"
    printf 'dir %s\n' "$WIN_REPO\\asbl\\dist"
    printf 'dest %s\n' "dprelease:$folder"
    for f in "$@"; do printf 'file %s\n' "$f"; done
    sed -n 's/^\([A-Z0-9_]\{1,64\}\)=/env RCLONE_CONFIG_DPRELEASE_\1=/p'
    echo end
  } | win_ssh powershell -NoProfile -NonInteractive -EncodedCommand "$b64" 2>&1 | tr -d '\r'
  return "${PIPESTATUS[1]}"
}

# win_dist_sha <name>: the sha256 of asbl\dist\<name> on the VM, or 'missing'
win_dist_sha() {
  win_ps 2>/dev/null <<PS | tr -d '\r' | tail -1
\$f = '$WIN_REPO\\asbl\\dist\\$1'
if (Test-Path \$f) { (Get-FileHash -Algorithm SHA256 \$f).Hash.ToLower() } else { 'missing' }
PS
}

# win_put_dist [--check] <folder on this host> <name>:<sha256>...: the VM's asbl\dist holds those very files. Each one that is
# missing there or another file is copied from <folder> (asbl/ci/release-keep.sh's artifacts folder) and checked again.
# --check: only said, nothing copied. The release's Robot UAT reads asbl\dist after the electron light set's prepare
# (pack-prepare-for-e2e.bat) emptied it, and release day's upload (release-publish.sh upload-kept) uploads from there.
win_put_dist() {
  local check=0 folder f n want have bad=0
  [ "${1:-}" = --check ] && { check=1; shift; }
  folder="$1"; shift
  win_conf_ok || return 1
  [ "$check" = 1 ] || win_ssh "if not exist $WIN_REPO\\asbl\\dist md $WIN_REPO\\asbl\\dist" >/dev/null 2>&1
  for f in "$@"; do
    n=${f%%:*}; want=${f#*:}
    have=$(win_dist_sha "$n")
    if [ "$have" = "$want" ]; then echo "DIST  $n  in the VM's asbl\\dist is the kept file (sha256 ${want:0:16}...)"; continue; fi
    if [ "$check" = 1 ]; then echo "DIST  $n  in the VM's asbl\\dist is ${have:-unreadable}, not the kept ${want:0:16}...: would copy $folder/$n there"; continue; fi
    [ "$(sha256sum "$folder/$n" 2>/dev/null | cut -d' ' -f1)" = "$want" ] || { echo "FAIL  $folder/$n is not the kept file (sha256)"; bad=1; continue; }
    win_scp "$folder/$n" "$(printf '%s' "$WIN_REPO\\asbl\\dist\\$n" | tr '\\' '/')" || { echo "FAIL  could not copy $n to the VM"; bad=1; continue; }
    have=$(win_dist_sha "$n")
    if [ "$have" = "$want" ]; then echo "DIST  $n  copied from $folder to the VM's asbl\\dist (it was ${have:-another file} before), checked"
    else echo "FAIL  $n in the VM's asbl\\dist after the copy: sha256 ${have:-unreadable}, not ${want:0:16}..."; bad=1; fi
  done
  return "$bad"
}

# win_robot_suites <results folder on this host> [<test name>]: the Robot UAT on what the VM's asbl\dist holds, as a user meets
# the product: step 3's RELEASE STEP 4/5, and a re-run of the suites or of one failed test between the executions
# (win_robot_rerun). Every suite, or only <test name> (run-tests.bat --test, robot -t). The results come down into <results
# folder>; the verdict is their output.xml, since run-tests.bat does not pass Robot's exit code on. Sets WIN_ROBOT_RESULT
# (PASS only when something passed and nothing failed or was skipped) and prints the ROBOT_RESULT line.
win_robot_suites() {
  local dest="$1" test="${2:-}" uat="$WIN_REPO\\asbl\\src\\uat" counts pass fail skip
  WIN_ROBOT_RESULT=FAIL
  # the suite's own set-up, once: its venv. Before it, what an earlier UAT run left: a chromedriver.exe that
  # still holds that run's step.log open, so the step cannot write its log and does not run (win_run's
  # EXIT=97), and an earlier run's results folder must never be read as this run's verdict (2026-10-26)
  win_ps 2>&1 <<PS | tr -d '\r'
Get-Process chromedriver -ErrorAction SilentlyContinue | Stop-Process -Force
Remove-Item '$uat\\results' -Recurse -Force -ErrorAction SilentlyContinue
if (-not (Test-Path '$uat\\.venv\\Scripts\\activate.bat')) {
  Set-Location '$uat'
  & powershell -NoProfile -ExecutionPolicy Bypass -File requirements-install.ps1 2>&1 | Select-Object -Last 5
}
PS
  # WIN_RUN_ELEVATE: the suites install and uninstall Java and Chocolatey, so the task itself must be
  # elevated (a UAC prompt on the VM's desktop has nobody to answer it; group H of 2026-10-25).
  WIN_RUN_ENV="" WIN_RUN_BARE=1 WIN_RUN_WATCH="" WIN_RUN_ELEVATE=1 WIN_RUN_TIMEOUT="${RELEASE_ROBOT_TIMEOUT:-21600}" WIN_RUN_STALL=5400 \
    win_run release-robot "$uat" run-tests.bat ${test:+--test "\"$test\""}
  # run-tests.bat does not pass Robot's exit code on: the verdict is the suite's own output.xml
  rm -rf "$dest"
  WIN_SCP_EXTRA=-r win_pull "$(printf '%s' "$uat\\results" | tr '\\' '/')" "$dest" 2>/dev/null
  counts=$(python3 - "$dest/output.xml" <<'PY' 2>/dev/null
import sys, xml.etree.ElementTree as ET
s = ET.parse(sys.argv[1]).getroot().find('statistics/total/stat')
print(s.get('pass', 0), s.get('fail', 0), s.get('skip', 0))
PY
)
  if [ -n "$counts" ]; then
    read -r pass fail skip <<< "$counts"
    echo "ROBOT_RESULT passed=$pass failed=$fail skipped=$skip report=$dest/report.html"
    [ "$fail" = 0 ] && [ "$skip" = 0 ] && [ "$pass" -gt 0 ] && WIN_ROBOT_RESULT=PASS
  else
    echo "ROBOT_RESULT no output.xml - the suite did not finish (see the step output above)"
  fi
  return 0
}

# Between the two executions (asbl/ci/release-rerun.sh run robot, through asbl/ci/jenkins/win-e2e.sh robot): the Robot UAT
# again on a kept pack, after a fix to the suites (asbl/src/uat, never shipped) or the CI. The VM on origin/main; the zips
# RELEASE_KEPT (an artifacts folder of asbl/ci/release-keep.sh) kept, put back in the VM's asbl\dist (win_put_dist, each one
# checked by its sha256 in the folder's MANIFEST); then win_robot_suites: every suite, or only ROBOT_TEST. REBUILD_PACK=yes
# instead packs first (pack-datapallas.bat, as step 3's RELEASE STEP 1/5) and runs the suites on that new pack:
# release-rerun.sh asks for it when asbl/ci/reuse-or-rebuild.sh says the pack ships what changed; that new pack is kept for
# the re-runs after it (win_keep_rerun_pack). It records and uploads nothing; release-rerun.sh writes the re-run's lines.
# rc 0 = the suites passed.
win_robot_rerun() {
  local kept="${RELEASE_KEPT%/}" test="${ROBOT_TEST:-}" base files vmc
  # the name goes on a cmd.exe line inside quotes: none of cmd's or Robot's own special characters
  case "$test" in *[!A-Za-z0-9\ _.,:\(\)\'*?/-]*)
    echo "FAIL  ROBOT_TEST may hold letters, digits, spaces and _ . , : ( ) ' * ? / - only: '$test'" >&2; return 2 ;;
  esac
  base="${WIN_E2E_LOG:-${LOG_DIR:-/var/kraft-internalsystems/logs/datapallas-ci}/win-robot-$(date -u +%Y%m%dT%H%M%SZ)-step.log}"
  base="${base%.log}"
  win_vm_ready || return 2
  prereq vm vm-free || return 2
  if [ "${REBUILD_PACK:-no}" = yes ]; then
    mark_start "ROBOT RE-RUN 1/2" "the pack, made again (REBUILD_PACK=yes): the VM on origin/main, asbl\\pack-datapallas.bat"
    win_sync_repo || return $?
    win_server_down "$WIN_REPO\\frend\\reporting\\testground\\server\\DataPallas" >/dev/null
    win_stacks_down server
    win_temp_clean
    win_npm_fresh || return 1
    WIN_RUN_ENV="" WIN_RUN_WATCH="$WIN_REPO\\asbl\\pack-datapallas.log" WIN_RUN_TIMEOUT="${RELEASE_PACK_TIMEOUT:-28800}" WIN_RUN_STALL=7200 \
      win_run release-pack "$WIN_REPO\\asbl" pack-datapallas.bat ||
      { echo "FAIL  the pack failed: asbl\\pack-datapallas.log on the VM (dp-ci.sh win poll release-pack)"; return 1; }
    vmc=$(win_ssh "git -C $WIN_REPO rev-parse HEAD" 2>/dev/null | tr -d '\r' | tail -1)
    echo "ROBOT_PACK=rebuilt ($vmc)"
    # the suites read the VM's asbl\dist: a pack not kept costs only a later re-run its reuse
    win_keep_rerun_pack "$vmc" || echo "WARN  this new pack is not kept (above): a later re-run of its commit packs again"
  else
    mark_start "ROBOT RE-RUN 1/2" "the kept pack: the VM on origin/main, the zips of $kept back in its asbl\\dist"
    files=$(sed -n 's/^windows\.file=\([A-Za-z0-9._-]*\) size=[0-9]* sha256=\([0-9a-f]\{64\}\)$/\1:\2/p' "$kept/MANIFEST.txt" 2>/dev/null)
    [ -n "$kept" ] && [ -n "$files" ] ||
      { echo "FAIL  RELEASE_KEPT='$kept' keeps no Windows pack (no windows.file lines in its MANIFEST.txt)" >&2; return 2; }
    win_sync_repo || return $?
    win_put_dist "$kept" $files || return 1
    echo "ROBOT_PACK=kept ($kept, built from $(sed -n 's/^commit=//p' "$kept/MANIFEST.txt"))"
  fi
  mark_next "ROBOT RE-RUN 2/2" "asbl\\src\\uat\\run-tests.bat${test:+ --test \"$test\"} on that pack"
  win_robot_suites "$base-robot" "$test"
  echo "WIN_ROBOT_REPORT=$base-robot/output.xml"
  mark_end "$([ "$WIN_ROBOT_RESULT" = PASS ] && echo 0 || echo 1)"
  [ "$WIN_ROBOT_RESULT" = PASS ]
}

# Job dp-ci-release-step3-release-windows-vm (`dp-ci.sh win release`): the Windows release, MODE=rehearsal (the default),
# MODE=upload or MODE=public, UPLOAD=no (the default) or yes, DRY_RUN=no|yes. Pack, prove, keep, upload, in that order:
# nothing is uploaded before both light sets and the Robot UAT passed, and nothing at all unless UPLOAD=yes. Never at
# the same time as the Docker job's Windows part (one VM). One rehearsal makes one pack, so every check below is of the very
# files that are kept and staged; their sha256 are printed and kept in <log>-step-release-files.txt (owner, 2026-10-22).
# The day before a release (plan-pre-release-artifacts-ready): MODE=rehearsal UPLOAD=no: about 9-16 h on the VM
# (the pack 2-4 h, the server light set 1-2 h, the electron light set 1-2 h, the Robot UAT 2-5 h; caps
# RELEASE_PACK_TIMEOUT 8 h, LIGHT_SET_CAP_SERVER_LANES 4.5 h, RELEASE_LIGHT_TIMEOUT 3 h = LIGHT_SET_CAP_ELECTRON,
# RELEASE_ROBOT_TIMEOUT 6 h). It leaves datapallas.zip, datapallas-server.zip and datapallas-src.zip
# in <artifacts>/<version>-<commit>/ (release-keep.sh), the windows lines of MANIFEST.txt and failure-report-windows.md, and
# step3.windows-vm-server-light and step3.windows-vm-electron-light recorded on the commit. Release day: MODE=upload
# UPLOAD=yes, then MODE=public.
# Step 3 is the Windows channel alone, its parts one at a time on the VM in this order (owner, 2026-11-02 and 2026-11-03):
# the pack, kept; the server light set on the pack's kept datapallas-server.zip; the electron light set on its kept
# datapallas.zip; Robot last, since it removes the machine's Java the server runs on. Both light sets run in
# E2E_MODE=production-packaged: the zips that ship, unzipped and started as a user starts them, no e2e package.
# MODE=rehearsal: a real release into places users do not get; nothing users get changes. Every part runs whatever the one
# before it said (a red light set does not skip the UAT); only the upload refuses a red run.
#   first              the version gate (release-state.sh version-check windows: settings.xml against the released
#                      Windows version; nothing to release ends here, green, with no pack), the prerequisites within
#                      seconds (asbl/ci/release-publish.sh preflight files: the tools, the publish credentials and that
#                      they work; the VM, its Docker Desktop, Java and Maven, which the light sets need; any missing =
#                      FAILED, each named with what to provide, the VM untouched), this host's checkout and the VM's both
#                      on origin/main, and the step 1 guard (release-state.sh step1-guard: step 1 not green on this commit =
#                      REFUSED within seconds, naming step 1; it never runs a step 1 lane)
#   1/5 pack           asbl\pack-datapallas.bat on the VM: empties dist, target and the project's Maven cache, builds
#                      everything again (DataPallas.exe included), and leaves datapallas.zip, datapallas-server.zip and
#                      datapallas-src.zip in asbl\dist. It builds no Docker image and needs no Docker Desktop: the Docker
#                      release is built once, on Linux, by step 2. Then the three zips brought down to this host and kept
#                      (asbl/ci/release-keep.sh keep windows: <artifacts>/<version>-<commit>/, each checked against the pack's
#                      sha256; an earlier set of the same commit moves to replaced/, never deleted).
#   2/5 server light   the pack's own datapallas-server.zip, the kept copy put back in asbl\dist when needed
#                      (win_put_dist, sha256 checked), installed as the installation page says and its light set run:
#                      dp-ci.sh win server-e2e with RELEASE_KEPT=<the kept folder>, E2E_MODE=production-packaged and
#                      E2E_SPEC=light (asbl/ci/light-set.txt,
#                      the entries for windows-vm-server, retries 1, cap LIGHT_SET_CAP_SERVER_LANES), recorded as
#                      step3.windows-vm-server-light on the commit. No kept pack = not run (a failure of the run).
#   3/5 electron light the pack's own datapallas.zip, unzipped, its DataPallas.exe started as a user starts it, and its light
#                      set run: dp-ci.sh win e2e with RELEASE_KEPT=<the kept folder>, E2E_MODE=production-packaged and
#                      E2E_SPEC=light (asbl/ci/light-set.txt, the entries for windows-vm-electron, auth-authorization-desktop
#                      whole, retries 1), recorded as step3.windows-vm-electron-light on the commit. No kept pack = not run.
#   4/5 Robot UAT      the pack's zips put back in asbl\dist from the kept copy when the prepare emptied it (win_put_dist,
#                      sha256 checked), then asbl\src\uat\run-tests.bat, unchanged: extracts datapallas.zip and
#                      datapallas-server.zip and runs every .robot file as a user meets the product - Java and Chocolatey
#                      removed and installed, the exe, the command line, the server and its Windows service. A bare step:
#                      the machine's Java, never the CI's; elevated (WIN_RUN_ELEVATE=1), so its installs and teardowns
#                      meet no UAC prompt nobody could answer. No pack = not run (a failure of the run).
#   5/5 kept, upload   what it kept (each file against the manifest), then, only when parts 1-4 are green: still
#                      origin/main (or moved since by never-shipped files only: release-state.sh moved-main) and step 1
#                      green (UPLOAD=no: only said), then (asbl/ci/release-publish.sh stage-files):
#                      UPLOAD=yes: this host deletes the Windows files of earlier rehearsals (its own credentials), the VM
#                      itself uploads datapallas.zip, datapallas-server.zip and datapallas-src.zip from its asbl\dist to
#                      rehearsal/<version>-<commit>/ (each checked against the pack's sha256 first; its own rclone, put in
#                      place before the pack by win_rclone_ensure; the Backblaze key only in that rclone's environment,
#                      through the SSH session's stdin: win_stage_upload), this host checks each by download, recorded as
#                      rehearsal.windows (MODE=public copies it). No public link moves.
#                      UPLOAD=no: the exact commands it would run, nothing uploaded, no credential read, rclone not
#                      installed; recorded as rehearsal.windows PASS upload=no, which MODE=public never copies.
#                      rehearsal.windows names its four parts, pack, server_light, electron_light and robot: PASS only
#                      with each one PASS (release-state.sh refuses any other PASS; the upload reads them).
#   Then, whatever happened: the windows channel's verdict in the manifest, the failure report (every failure of the light
#   set and the UAT, with its test, its step, its error and its evidence, then grouped; release-keep.sh) and the summary.
#   Green only when all five are (or when there is nothing to release). A red one means a new commit and the steps
#   again, never a patched zip.
# MODE=upload: release day's upload of what a rehearsal kept, no new pack (release-publish.sh upload-kept windows: the kept
#   files checked against the manifest and the record, put back in the VM's asbl\dist when needed, then stage-files). Minutes.
# MODE=public: the public release, the deliberate act: refused at once unless UPLOAD=yes. It never replaces public files
# with files that did not pass a rehearsal that uploaded them. First the
# version gate, as above (this version already public on Windows = nothing to release, green), the prerequisites (preflight
# files public: the Cloudflare token too), then the newest PASSED rehearsal of this version (release-state.sh rehearsed
# windows <version>, on whichever commit):
#   found: WINDOWS PUBLIC, the copy, minutes, the VM untouched (release-publish.sh publish windows): the rehearsed zips to
#          newest/ and <version>/, newest/windows-version.txt, public.windows recorded;
#   none:  "no passed rehearsal of <version> on the windows channel: rehearsing first", the rehearsal above on
#          origin/main, then the copy, only when the rehearsal is green. A red rehearsal leaves the public files as they are.
# DRY_RUN=yes, all modes: packs, tests, keeps, stages and copies nothing, and the VM is not touched: the gate, the
# prerequisites (the bucket listed, not written), the guard, which rehearsal it would copy or that it would rehearse first,
# and what each part would do (DRY_RUN=1 counts as yes).
# TWO HALVES (WIN_RELEASE_HALF, MODE=rehearsal only; asbl/ci/jenkins/release-orchestrator.sh): `pack` = the checks above and
# part 1/5, the pack kept, its files' list beside the zips (release-files-windows.txt); `after-pack` = the checks again, that
# kept pack (each file against the manifest; none = the light sets and Robot not run, nothing uploaded), parts 2/5 to
# 5/5, the verdict. The step list is begun only by the half that packs, so the verdict and the failure report cover all five
# parts. In between, the VM runs step 2's Windows Docker proof. RELEASE_PIN puts both checkouts on the pinned commit (sync_host_repo).
# THE LANES ALONE (more VMs, each lane on the VM the layout names; asbl/ci/release-machines.sh): `server-light`,
# `electron-light` and `robot` = the checks and the kept pack as after-pack does, then that part only, recorded in the kept
# folder's step list (Robot on the pack's VM: it puts the pack's zips back in asbl\dist); `verdict` = the checks and the kept
# pack, then part 5/5 and the channel's verdict from the parts the lanes recorded (release-keep.sh step-verdict).
# A GREEN PACK KEEPS THE VM'S E2E PACKAGE: the pack's first assembler (NoExeAssembler) makes the package
# pack-prepare-for-e2e.bat makes, but the pack's clean removed its stamp; win_stamp_package_after_pack writes it again when
# the pack changed none of its inputs, so the lanes after the pack prepare nothing.
# win_release_runs <lane>: this win_release run runs that part (the whole step, after-pack, or that lane's half): $half is
# win_release's
win_release_runs() { [ -z "$half" ] || [ "$half" = after-pack ] || [ "$half" = "$1" ]; }
win_release() {
  local base vmc hostc files ok=1 rc gate res_pack=NOT_RUN res_server_light=NOT_RUN res_electron_light=NOT_RUN res_robot=NOT_RUN
  local res_keep=NOT_RUN res_stage=NOT_RUN mode dry reh n folder inc server_log server_evidence light_log kept="" log keep="bash $REPO/asbl/ci/release-keep.sh" half after
  mode="${MODE:-rehearsal}"
  # WIN_RELEASE_HALF: the orchestrator runs step 3 in two halves around step 2's Windows Docker proof, so the VM's parts
  # never overlap: pack (the checks and part 1/5), then after-pack (the checks, the pack kept by the first half, parts 2/5
  # to 5/5 and the channel's verdict). Empty = the whole step in one run, as the job runs it
  half="${WIN_RELEASE_HALF:-}"
  case "$half" in
    ""|pack|after-pack|server-light|electron-light|robot|verdict) ;;
    *) echo "FAIL  WIN_RELEASE_HALF must be empty, pack, after-pack, server-light, electron-light, robot or verdict (got '$half')" >&2; return 2 ;;
  esac
  after=""; case "$half" in ""|pack) ;; *) after=yes ;; esac   # a half that takes the pack the pack half kept
  case "$mode" in rehearsal|upload|public) ;; *) echo "FAIL  MODE must be rehearsal, upload or public (got '$mode')" >&2; return 2 ;; esac
  case "${DRY_RUN:-no}" in no|0) dry=no ;; yes|1) dry=yes ;; *) echo "FAIL  DRY_RUN must be no or yes (got '$DRY_RUN')" >&2; return 2 ;; esac
  UPLOAD="${UPLOAD:-no}"
  case "$UPLOAD" in no|yes) export UPLOAD ;; *) echo "FAIL  UPLOAD must be no or yes (got '$UPLOAD')" >&2; return 2 ;; esac
  echo "WINDOWS RELEASE: mode=$mode upload=$UPLOAD dry_run=$dry${half:+ half=$half}"
  [ -z "$half" ] || [ "$mode" = rehearsal ] || { echo "FAIL  WIN_RELEASE_HALF is for MODE=rehearsal (got MODE=$mode)" >&2; return 2; }
  if [ "$mode" = public ] && [ "$UPLOAD" != yes ]; then
    echo "REFUSED: MODE=public publishes, the deliberate act: run it with UPLOAD=yes. Nothing was packed, tested, staged or copied."
    echo "RELEASE_RESULT refused: MODE=public needs UPLOAD=yes"
    return 1
  fi
  if [ "$mode" = upload ]; then
    mark_start "WINDOWS UPLOAD" "release day: the kept Windows zips uploaded, no new pack (release-publish.sh upload-kept windows)"
    (cd "$REPO" && sync_host_repo) || return 2
    DRY_RUN=$dry bash "$REPO/asbl/ci/release-publish.sh" upload-kept windows; rc=$?
    mark_end "$rc"
    return "$rc"
  fi
  base="${WIN_E2E_LOG:-${LOG_DIR:-/var/kraft-internalsystems/logs/datapallas-ci}/win-release-$(date -u +%Y%m%dT%H%M%SZ)-step.log}"
  base="${base%.log}"
  log="${base%-step}.log"
  mkdir -p "$(dirname "$base")" 2>/dev/null
  if [ -n "$after" ]; then
    mark_start "RELEASE STEP 1/5" "the version gate, the prerequisites, the step 1 guard and the VM's rclone (UPLOAD=yes); no pack in this half (WIN_RELEASE_HALF=$half): the VM on its commit, the pack the first half kept"
  else
    mark_start "RELEASE STEP 1/5" "the version gate and the prerequisites; then a copy of a passed rehearsal (MODE=public), or the step 1 guard, the VM's rclone (UPLOAD=yes) and the pack: the VM on origin/main, asbl\\pack-datapallas.bat, the files' sha256, the zips kept on this host"
  fi
  (cd "$REPO" && sync_host_repo) || return 2
  gate=$(bash "$REPO/asbl/ci/release-state.sh" version-check windows); rc=$?
  printf '%s\n' "$gate"
  case "$rc" in
    0) RELEASE_VERSION=$(printf '%s\n' "$gate" | sed -n 's/^RELEASE_VERSION=\([^ ]*\) .*/\1/p') ;;
    3) echo "RELEASE_RESULT nothing to release: nothing packed, staged or copied"; return 0 ;;
    *) echo "RELEASE_RESULT refused by the version gate (above): no pack"; return 1 ;;
  esac
  hostc=$(git -C "$REPO" rev-parse HEAD)
  # what the run needs, within seconds, before anything slow (the files' checks are the same for a copy: none needs the VM)
  DRY_RUN=$dry bash "$REPO/asbl/ci/release-publish.sh" preflight files $([ "$mode" = public ] && echo public) ||
    { echo "FAILED: prerequisites missing (above): nothing packed, staged or copied"; return 1; }
  if [ "$mode" = public ]; then
    if reh=$(bash "$REPO/asbl/ci/release-state.sh" rehearsed windows "$RELEASE_VERSION"); then
      set -- $reh   # REHEARSED <commit> <time>
      echo "MODE=public: copying the rehearsal of $RELEASE_VERSION that passed on ${2:0:8} ($3): nothing is packed or tested again"
      mark_end 0
      win_release_copy "$RELEASE_VERSION" "$2" "$dry"; return $?
    fi
    printf '%s\n' "$reh"
    echo "no passed rehearsal of $RELEASE_VERSION on the windows channel: rehearsing first (on ${hostc:0:8}, origin/main), then the copy"
  fi
  # the VM, its Docker Desktop, Java and Maven (parts 2 and 3, the light sets, need them), in seconds, before the step 1 guard
  # and the pack (a copy above needs none); the checks only read, so a dry run makes them too
  DRY_RUN=$dry win_vm_ready || { echo "FAILED: the Windows VM is not ready (above): nothing packed, staged or copied"; return 1; }
  prereq vm vm-docker vm-java vm-mvn || { echo "FAILED: prerequisites missing (above): nothing packed, staged or copied"; return 1; }
  RELEASE_COMMIT="$hostc" bash "$REPO/asbl/ci/release-state.sh" step1-guard || return 1
  # the VM's rclone for the upload at the end: in place before the pack, so a failed install shows in a minute, not hours
  # later (a dry run only says whether it is there; UPLOAD=no only what it would do)
  if [ "$UPLOAD" != yes ]; then win_rclone_ensure print
  elif [ "$dry" = yes ]; then win_rclone_ensure check
  else win_rclone_ensure || { echo "FAILED: no rclone on the Windows VM for the upload (above): nothing packed, staged or copied"; return 1; }
  fi
  if [ "$dry" = yes ]; then
    if [ -n "$after" ]; then echo "dry run: would put the VM on ${hostc:0:8} and take the pack the first half kept in ${RELEASE_ARTIFACTS_DIR:-$LOG_DIR/release-artifacts}/$RELEASE_VERSION-${hostc:0:8}/ (WIN_RELEASE_HALF=$half: no pack here)"
    else WIN_NPM_FRESH_DRY=yes win_npm_fresh
      echo "dry run: would put the VM on ${hostc:0:8}, run asbl\\pack-datapallas.bat there, print the zips' sha256 and keep them in ${RELEASE_ARTIFACTS_DIR:-$LOG_DIR/release-artifacts}/$RELEASE_VERSION-${hostc:0:8}/"
      echo "dry run: after a green pack, would stamp its NoExe package as the VM's e2e package of ${hostc:0:8} (asbl\\target\\package\\.built-from) when the pack changed none of its inputs, so the lanes after it prepare nothing"; fi
    if [ "$half" = pack ]; then
      mark_end 0
      echo "RELEASE_RESULT dry run, WIN_RELEASE_HALF=pack: then parts 2/5 to 5/5 in the second half (WIN_RELEASE_HALF=after-pack); nothing packed or kept"
      return 0
    fi
    if win_release_runs server-light; then
    mark_next "RELEASE STEP 2/5" "the server light set on the pack's datapallas-server.zip (dry run)"
    light_set_filters windows-vm-server || return 2
    echo "dry run: would run dp-ci.sh win server-e2e with RELEASE_KEPT=${RELEASE_ARTIFACTS_DIR:-$LOG_DIR/release-artifacts}/$RELEASE_VERSION-${hostc:0:8}, E2E_MODE=production-packaged and E2E_SPEC=light (asbl/ci/light-set.txt: $LIGHT_SET_COUNT entries): the pack's kept datapallas-server.zip put back in asbl\\dist when needed (sha256 checked) and installed; and record step3.windows-vm-server-light"
    fi
    if win_release_runs electron-light; then
    mark_next "RELEASE STEP 3/5" "the electron light set (dry run)"
    light_set_filters windows-vm-electron || return 2
    echo "dry run: would run dp-ci.sh win e2e with RELEASE_KEPT=${RELEASE_ARTIFACTS_DIR:-$LOG_DIR/release-artifacts}/$RELEASE_VERSION-${hostc:0:8}, E2E_MODE=production-packaged and E2E_SPEC=light (asbl/ci/light-set.txt: $LIGHT_SET_COUNT entries): the pack's kept datapallas.zip put back in asbl\\dist when needed (sha256 checked), unzipped and started as a user starts it; and record step3.windows-vm-electron-light"
    fi
    if win_release_runs robot; then
    mark_next "RELEASE STEP 4/5" "Robot Framework UAT (dry run)"
    echo "dry run: would put the pack's zips back in asbl\\dist when needed and run asbl\\src\\uat\\run-tests.bat on them"
    fi
    case "$half" in server-light|electron-light|robot)
      mark_end 0
      echo "RELEASE_RESULT dry run, WIN_RELEASE_HALF=$half: that part only, recorded in the kept folder's step list; the channel's verdict: WIN_RELEASE_HALF=verdict"
      return 0 ;;
    esac
    [ "$half" = verdict ] && echo "dry run: would read the parts the lanes recorded (RELEASE STEP 2/5 to 4/5, release-keep.sh step-verdict) in the kept folder"
    mark_next "RELEASE STEP 5/5" "what it kept, the upload (dry run, UPLOAD=$UPLOAD)"
    if [ "$UPLOAD" = yes ]; then echo "dry run: would delete earlier Windows rehearsals here, have the VM upload datapallas.zip, datapallas-server.zip and datapallas-src.zip to rehearsal/$RELEASE_VERSION-${hostc:0:8}/ with its rclone, check them here by download and record rehearsal.windows"
    else echo "dry run: UPLOAD=no: would print the uploads it skips, write nothing, and record rehearsal.windows upload=no"; fi
    echo "dry run: then would write the failure report and the summary beside the manifest"
    mark_end 0
    [ "$mode" = public ] && echo "dry run: then would copy that rehearsal to the public places (release-publish.sh publish windows $RELEASE_VERSION ${hostc:0:8})"
    echo "RELEASE_RESULT dry run: nothing packed, tested, kept, staged or copied"
    return 0
  fi
  win_sync_repo || return $?
  vmc=$(win_ssh "git -C $WIN_REPO rev-parse HEAD" 2>/dev/null | tr -d '\r' | tail -1)
  [ -n "$vmc" ] || { echo "FAIL  could not read the VM's commit" >&2; return 2; }
  [ "$vmc" = "$hostc" ] || { echo "FAIL  the VM is at ${vmc:0:8}, this host at ${hostc:0:8}: origin/main moved during the start, run it again" >&2; return 2; }
  echo "RELEASE_COMMIT=${vmc:0:8} RELEASE_VERSION=$RELEASE_VERSION"
  if [ -n "$after" ]; then
    # the second half: the folder the first half began (beginning again would empty its step list)
    folder="${RELEASE_ARTIFACTS_DIR:-${LOG_DIR:-/var/kraft-internalsystems/logs/datapallas-ci}/release-artifacts}/$RELEASE_VERSION-${vmc:0:8}"
    [ -f "$folder/MANIFEST.txt" ] || { echo "FAILED: no kept folder of $RELEASE_VERSION on ${vmc:0:8} ($folder): run WIN_RELEASE_HALF=pack first"; return 1; }
  else
    folder=$($keep begin windows "$RELEASE_VERSION" "$vmc") || { echo "FAILED: the artifacts folder (above)"; return 1; }
  fi
  echo "RELEASE_ARTIFACTS=$folder"
  if [ -n "$after" ]; then
    # the pack the first half made and kept: its files' list beside the zips (written there only once the zips were kept),
    # and each kept file checked against the manifest
    if [ -s "$folder/release-files-windows.txt" ]; then
      res_pack=PASS
      cp "$folder/release-files-windows.txt" "$base-release-files.txt"
      if $keep check "$folder" windows; then res_keep=PASS; else res_keep=FAIL; fi
      echo "the pack of ${vmc:0:8} kept by the first half, in $folder: keep=$res_keep"
    else
      echo "no pack of ${vmc:0:8} kept by the first half in $folder (its pack or its keep was red, or it did not run)"
      res_pack="NOT_RUN(no kept pack)"
    fi
  else
    rm -f "$folder/release-files-windows.txt"   # written again below once this pack is kept: a red pack leaves none
    win_server_down "$WIN_REPO\\frend\\reporting\\testground\\server\\DataPallas" >/dev/null
    win_stacks_down server
    win_temp_clean

    # the pack's start on the VM's own clock: its asbl\pack-datapallas.log is this pack's when written after it (the bat
    # deletes the old one first). A round with more VMs copies the pack's e2e package to its other VMs once that log holds
    # the NoExeAssembler's line (win_package_pull, which reads this line)
    local npm_rc
    win_npm_fresh; npm_rc=$?
    echo "WIN_PACK_LOG_SINCE=$(win_ps 2>/dev/null <<< '[DateTime]::UtcNow.Ticks' | tr -d '\r' | grep -E '^[0-9]+$' | tail -1)"
    rc=$npm_rc
    if [ "$npm_rc" -eq 0 ]; then
      WIN_RUN_ENV="" WIN_RUN_WATCH="$WIN_REPO\\asbl\\pack-datapallas.log" WIN_RUN_TIMEOUT="${RELEASE_PACK_TIMEOUT:-28800}" WIN_RUN_STALL=7200 \
        win_run release-pack "$WIN_REPO\\asbl" pack-datapallas.bat
      rc=$?
    fi
    if [ "$npm_rc" -ne 0 ]; then
      res_pack="FAIL(the npm modules, exit $rc: win_npm_fresh above; no pack)"
    elif [ "$rc" -ne 0 ]; then
      # First the lines that name the failure, then the log's end. A failing test of the pack ends the log in a Maven
      # stack trace naming the fork, not the test or its error (2026-10-26: "git ls-files did not finish" sat 100 lines
      # above the last 60), and the failure report quotes the last 40 lines of this step.
      echo "--- asbl\\pack-datapallas.log, the lines naming the failure ---"
      win_ps 2>&1 <<PS | tr -d '\r'
Select-String -Path '$WIN_REPO\\asbl\\pack-datapallas.log' -Pattern '<<< (FAILURE|ERROR)!', 'BUILD FAILED', '^\[ERROR\] Failed to execute goal' -Context 0,1 -ErrorAction SilentlyContinue |
  Select-Object -First 8 | ForEach-Object { \$_.Line; \$_.Context.PostContext }
PS
      echo "--- asbl\\pack-datapallas.log (last 20 lines) ---"
      win_ps 2>&1 <<PS | tr -d '\r'
Get-Content '$WIN_REPO\\asbl\\pack-datapallas.log' -Tail 20 -ErrorAction SilentlyContinue
PS
      res_pack="FAIL(exit $rc)"
    else
      # what the pack made: the three zips with their sha256
      files=$(win_ps 2>&1 <<PS | tr -d '\r'
\$ok = \$true
foreach (\$n in 'datapallas.zip', 'datapallas-server.zip', 'datapallas-src.zip') {
  \$f = Join-Path '$WIN_REPO\\asbl\\dist' \$n
  if (Test-Path \$f) { "RELEASE_FILE " + (Get-FileHash -Algorithm SHA256 \$f).Hash.ToLower() + "  " + (Get-Item \$f).Length + "  " + \$n }
  else { "FAIL  \$n is not in asbl\\dist"; \$ok = \$false }
}
if (\$ok) { exit 0 } else { exit 1 }
PS
)
      rc=$?
      printf '%s\n' "$files"
      if [ "$rc" -ne 0 ]; then
        res_pack="FAIL(output)"
      else
        res_pack=PASS
        { echo "commit   $vmc"
          echo "version  $RELEASE_VERSION"
          printf '%s\n' "$files" | sed -n 's/^RELEASE_FILE /sha256   /p'
        } > "$base-release-files.txt"
        echo "RELEASE_FILES=$base-release-files.txt"
        # kept on this host at once: the light sets' prepare below empties asbl\dist
        res_keep=FAIL
        if inc=$(mktemp -d "$folder/.incoming-windows.XXXXXX"); then
          kept=""
          for n in datapallas.zip datapallas-server.zip datapallas-src.zip; do
            win_pull "$(printf '%s' "$WIN_REPO\\asbl\\dist\\$n" | tr '\\' '/')" "$inc/$n" &&
              [ "$(sha256sum "$inc/$n" | cut -d' ' -f1)" = "$(sed -n "s/^sha256   \([0-9a-f]\{64\}\)  [0-9]*  $n\$/\1/p" "$base-release-files.txt")" ] ||
              { echo "FAIL  $n brought down from the VM is not the pack's (sha256) or could not be copied"; kept=""; break; }
            kept="$kept $n=$inc/$n"
          done
          [ -n "$kept" ] && $keep keep windows "$RELEASE_VERSION" "$vmc" $kept && res_keep=PASS
          rm -rf "$inc"
          # the files' list beside the kept zips, for the second half (WIN_RELEASE_HALF=after-pack): its Robot UAT and upload
          [ "$res_keep" = PASS ] && cp "$base-release-files.txt" "$folder/release-files-windows.txt"
        fi
      fi
    fi
    $keep step windows "$RELEASE_VERSION" "$vmc" "RELEASE STEP 1/5" "${res_pack%%(*}" "the pack: asbl\\pack-datapallas.bat on the VM ($res_pack)" "$log" >/dev/null
    [ "$res_pack" = PASS ] && $keep step windows "$RELEASE_VERSION" "$vmc" "RELEASE STEP 1/5 keep" "$res_keep" "the three zips brought down and kept in $folder" "$log" >/dev/null
    [ "$res_pack" = PASS ] && win_stamp_package_after_pack "$vmc"
  fi

  mark_end "$([ "$res_pack" = PASS ] && echo 0 || echo 1)"
  if [ "$half" = pack ]; then
    echo "RELEASE_RESULT commit=${vmc:0:8} version=$RELEASE_VERSION half=pack pack=$res_pack keep=$res_keep (parts 2/5 to 5/5 and the verdict: WIN_RELEASE_HALF=after-pack)"
    [ "$res_pack" = PASS ] && [ "$res_keep" = PASS ]; return
  fi
  if win_release_runs server-light; then
  mark_start "RELEASE STEP 2/5" "the server light set on ${vmc:0:8}: the pack's datapallas-server.zip from $folder, installed as the installation page says, then dp-ci.sh win server-e2e with E2E_SPEC=light (asbl/ci/light-set.txt, its windows-vm-server entries); recorded as step3.windows-vm-server-light"
  # Before Robot, which removes the machine's Java the server runs on (owner, 2026-11-03). The lane installs the zip that
  # ships, not a build of its own: RELEASE_KEPT hands it the pack kept above, put back in asbl\dist when needed and checked
  # by its sha256; E2E_MODE=production-packaged, so each test's clean state comes from that installation, not from an e2e
  # package. In a subshell so its settings stay its own; the light set's cap (LIGHT_SET_CAP_SERVER_LANES).
  server_log="$base-server-light.log"
  if [ "$res_pack" != PASS ] || [ "$res_keep" != PASS ]; then
    echo "not run: there is no kept pack (pack=$res_pack keep=$res_keep) whose datapallas-server.zip it would install"
    res_server_light="NOT_RUN(no kept pack)"
  elif ( export RELEASE_KEPT="$folder" REBUILD_PACK=no E2E_MODE=production-packaged E2E_SPEC=light E2E_GREP="" E2E_RETRIES="" WIN_E2E_LOG="$server_log" \
           WIN_RUN_WATCH="" WIN_RUN_STALL="" WIN_RUN_TIMEOUT="$LIGHT_SET_CAP_SERVER_LANES"; mark_run win_server_e2e ); then
    res_server_light=PASS
  else res_server_light=FAIL; fi
  RELEASE_COMMIT="$vmc" RELEASE_LOG="$server_log" bash "$REPO/asbl/ci/release-state.sh" record step3.windows-vm-server-light \
    "$([ "$res_server_light" = PASS ] && echo PASS || echo FAIL)" "version=$RELEASE_VERSION" "lane=$res_server_light" \
    "zip=$folder/datapallas-server.zip" "by=step 3, dp-ci.sh win release RELEASE STEP 2/5"
  server_evidence="$server_log"
  [ -f "$server_log" ] || server_evidence="$log"
  $keep step windows "$RELEASE_VERSION" "$vmc" "RELEASE STEP 2/5" "${res_server_light%%(*}" "the server light set (E2E_SPEC=light, asbl/ci/light-set.txt) on the pack's datapallas-server.zip ($res_server_light)" "$server_evidence" "${server_log%.log}-playwright.json" >/dev/null
  mark_end "$([ "$res_server_light" = PASS ] && echo 0 || echo 1)"
  fi

  if win_release_runs electron-light; then
  mark_start "RELEASE STEP 3/5" "the electron light set on ${vmc:0:8}: the pack's datapallas.zip from $folder, unzipped and started as a user starts it, then dp-ci.sh win e2e with E2E_MODE=production-packaged and E2E_SPEC=light (asbl/ci/light-set.txt, its windows-vm-electron entries); recorded as step3.windows-vm-electron-light"
  # the zip that ships, as the server light set above: RELEASE_KEPT, E2E_MODE=production-packaged; in a subshell so its
  # settings stay its own; the light set's cap (LIGHT_SET_CAP_ELECTRON)
  light_log="$base-electron-light.log"
  if [ "$res_pack" != PASS ] || [ "$res_keep" != PASS ]; then
    echo "not run: there is no kept pack (pack=$res_pack keep=$res_keep) whose datapallas.zip it would install"
    res_electron_light="NOT_RUN(no kept pack)"
  elif ( export RELEASE_KEPT="$folder" REBUILD_PACK=no E2E_MODE=production-packaged E2E_SPEC=light E2E_GREP="" E2E_RETRIES="" \
         WIN_E2E_LOG="$light_log" WIN_RUN_WATCH="" WIN_RUN_STALL="" WIN_RUN_TIMEOUT="${RELEASE_LIGHT_TIMEOUT:-$LIGHT_SET_CAP_ELECTRON}"
         mark_run win_e2e ); then res_electron_light=PASS; else res_electron_light=FAIL; fi
  RELEASE_COMMIT="$vmc" RELEASE_LOG="$light_log" bash "$REPO/asbl/ci/release-state.sh" record step3.windows-vm-electron-light \
    "$([ "$res_electron_light" = PASS ] && echo PASS || echo FAIL)" "version=$RELEASE_VERSION" "lane=$res_electron_light" \
    "zip=$folder/datapallas.zip" "by=step 3, dp-ci.sh win release RELEASE STEP 3/5"
  # The lane can die before it writes its own log (the pack leaves the checkout dirty, the driver never starts):
  # then this run's log is the only evidence there is, and the failure report must cite it instead of a file
  # nobody will ever find (2026-10-25, group E: the report pointed at a log that did not exist).
  light_evidence="$light_log"
  [ -f "$light_log" ] || light_evidence="$log"
  $keep step windows "$RELEASE_VERSION" "$vmc" "RELEASE STEP 3/5" "${res_electron_light%%(*}" "the electron light set (E2E_SPEC=light, asbl/ci/light-set.txt) on the pack's datapallas.zip ($res_electron_light)" "$light_evidence" "${light_log%.log}-playwright.json" >/dev/null
  mark_end "$([ "$res_electron_light" = PASS ] && echo 0 || echo 1)"
  fi

  if win_release_runs robot; then
  mark_start "RELEASE STEP 4/5" "Robot Framework UAT: the pack's zips in asbl\\dist (put back from the kept copy when needed), then asbl\\src\\uat\\run-tests.bat"
  if [ "$res_pack" != PASS ]; then
    echo "not run: there is no pack ($res_pack) to test"
  elif ! win_put_dist "$folder" $(sed -n 's/^sha256   \([0-9a-f]\{64\}\)  [0-9]*  \([A-Za-z0-9._-]*\)$/\2:\1/p' "$base-release-files.txt"); then
    echo "not run: the pack's zips are not in the VM's asbl\\dist and could not be put back (above)"
  else
    win_robot_suites "$base-robot"
    res_robot=$WIN_ROBOT_RESULT
  fi
  $keep step windows "$RELEASE_VERSION" "$vmc" "RELEASE STEP 4/5" "$res_robot" "the Robot UAT (asbl\\src\\uat\\run-tests.bat, all seven suites) on the pack's zips" "$log" "$([ -d "$base-robot" ] && echo "$base-robot/output.xml")" >/dev/null
  mark_end "$([ "$res_robot" = PASS ] && echo 0 || echo 1)"
  fi

  case "$half" in
    server-light|electron-light|robot)
      n="res_${half//-/_}"
      echo "RELEASE_RESULT commit=${vmc:0:8} version=$RELEASE_VERSION half=$half ${half//-/_}=${!n} (the channel's verdict: WIN_RELEASE_HALF=verdict)"
      [ "${!n}" = PASS ]; return ;;
    verdict)
      # the parts each lane's half recorded in the kept folder's step list (each on its own VM)
      res_server_light=$($keep step-verdict windows "$RELEASE_VERSION" "$vmc" "RELEASE STEP 2/5"); res_server_light="${res_server_light:-NOT_RUN}"
      res_electron_light=$($keep step-verdict windows "$RELEASE_VERSION" "$vmc" "RELEASE STEP 3/5"); res_electron_light="${res_electron_light:-NOT_RUN}"
      res_robot=$($keep step-verdict windows "$RELEASE_VERSION" "$vmc" "RELEASE STEP 4/5"); res_robot="${res_robot:-NOT_RUN}"
      echo "the parts, as the lanes recorded them in $folder: server_light=$res_server_light electron_light=$res_electron_light robot=$res_robot" ;;
  esac

  mark_start "RELEASE STEP 5/5" "what it kept, then the upload, UPLOAD=$UPLOAD: datapallas.zip, datapallas-server.zip, datapallas-src.zip to rehearsal/$RELEASE_VERSION-${vmc:0:8}/, checked by download"
  [ "$res_keep" = PASS ] && bash "$REPO/asbl/ci/release-keep.sh" check "$folder" windows
  # what the Windows upload waits for (owner, 2026-11-03): the pack, both light sets and Robot, each green
  if [ "$res_pack" != PASS ] || [ "$res_keep" != PASS ] || [ "$res_server_light" != PASS ] || [ "$res_electron_light" != PASS ] ||
     [ "$res_robot" != PASS ]; then
    echo "not uploaded: the run is red (pack=$res_pack keep=$res_keep server_light=$res_server_light electron_light=$res_electron_light robot=$res_robot)"
    RELEASE_COMMIT="$vmc" RELEASE_LOG="$log" bash "$REPO/asbl/ci/release-state.sh" record rehearsal.windows FAIL \
      "version=$RELEASE_VERSION" "pack=$res_pack" "keep=$res_keep" "server_light=$res_server_light" \
      "electron_light=$res_electron_light" "robot=$res_robot"
    ok=0
  # hours after the start: still origin/main, or moved by never-shipped files only (a test or CI fix: release-state.sh
  # moved-main prints which), and step 1 green on it (a later step-1 run may have recorded red); UPLOAD=no:
  # nothing is uploaded, so an incomplete step 1 is said, and release day's upload checks it again
  elif ! { git -C "$REPO" fetch -q origin && bash "$REPO/asbl/ci/release-state.sh" moved-main "$vmc" "$(git -C "$REPO" rev-parse origin/main)"; }; then
    echo "not uploaded: origin/main moved since the start by what ships (or could not be read)"
    res_stage=FAIL; ok=0
  elif [ "$UPLOAD" = yes ] && ! RELEASE_COMMIT="$vmc" bash "$REPO/asbl/ci/release-state.sh" require step1; then
    echo "not uploaded: step 1 is not green on ${vmc:0:8}"
    res_stage=FAIL; ok=0
  else
    [ "$UPLOAD" = yes ] || RELEASE_COMMIT="$vmc" DRY_RUN=yes bash "$REPO/asbl/ci/release-state.sh" require step1 ||
      echo "UPLOAD=no  the upload would be refused now: step 1 is not complete on ${vmc:0:8} (above); release day's upload checks it again"
    # the VM uploads the three zips itself, from its asbl\dist (release-publish.sh stage-files -> win stage-upload); this
    # host cleans earlier rehearsals first and checks each upload by download. UPLOAD=no: the commands, nothing written.
    # RELEASE_PROVEN_PARTS: the parts that proved them, which its record of the upload names
    if RELEASE_COMMIT="$vmc" RELEASE_LOG="$log" RELEASE_PROVEN_PARTS="pack=PASS server_light=PASS electron_light=PASS robot=PASS" \
       bash "$REPO/asbl/ci/release-publish.sh" stage-files "$RELEASE_VERSION" "$base-release-files.txt"; then
      res_stage=PASS
      if [ "$UPLOAD" != yes ]; then
        RELEASE_COMMIT="$vmc" RELEASE_LOG="$log" bash "$REPO/asbl/ci/release-state.sh" record rehearsal.windows PASS \
          "version=$RELEASE_VERSION" "pack=PASS" "server_light=PASS" "electron_light=PASS" "robot=PASS" "upload=no" "kept=$folder" \
          "sha256=$(sed -n 's/^sha256   \([0-9a-f]\{64\}\)  [0-9]*  \([A-Za-z0-9._-]*\)$/\2:\1/p' "$base-release-files.txt" | tr '\n' ' ' | sed 's/ $//')"
        res_stage=SKIPPED
      fi
    else
      res_stage=FAIL; ok=0
    fi
    $keep step windows "$RELEASE_VERSION" "$vmc" "RELEASE STEP 5/5" "$([ "$res_stage" = FAIL ] && echo FAIL || echo PASS)" "the upload, UPLOAD=$UPLOAD ($res_stage)" "$log" >/dev/null
  fi

  mark_end "$(case "$res_stage" in PASS|SKIPPED) echo 0 ;; *) echo 1 ;; esac)"
  echo ""
  [ -f "$base-release-files.txt" ] && cat "$base-release-files.txt"
  $keep finish windows "$RELEASE_VERSION" "$vmc" "$([ "$ok" = 1 ] && echo PASS || echo FAIL)" "$log"
  echo "RELEASE_RESULT commit=${vmc:0:8} version=$RELEASE_VERSION pack=$res_pack keep=$res_keep server_light=$res_server_light electron_light=$res_electron_light robot=$res_robot stage=$res_stage upload=$UPLOAD$([ "$res_stage" = SKIPPED ] && echo " (proven and kept; nothing uploaded, nothing for MODE=public to copy: release day uploads the kept files, MODE=upload UPLOAD=yes)")"
  if [ "$ok" != 1 ]; then
    [ "$mode" = public ] && echo "MODE=public: the rehearsal is red, nothing copied: the public files are as they were"
    return 1
  fi
  [ "$mode" = public ] || return 0
  win_release_copy "$RELEASE_VERSION" "$vmc" "$dry"
}

# win_release_copy <version> <commit> <dry>: MODE=public's copy of the Windows rehearsal that passed on <commit>
win_release_copy() {
  local rc
  mark_start "WINDOWS PUBLIC" "the rehearsal of $1 on ${2:0:8} copied to the public places (release-publish.sh publish windows)"
  DRY_RUN="$3" bash "$REPO/asbl/ci/release-publish.sh" publish windows "$1" "$2"; rc=$?
  mark_end "$rc"
  if [ "$rc" != 0 ]; then echo "RELEASE_RESULT commit=${2:0:8} version=$1 public=FAIL"
  elif [ "$3" = yes ]; then echo "RELEASE_RESULT commit=${2:0:8} version=$1 public=DRY_RUN (nothing copied)"
  else echo "RELEASE_RESULT commit=${2:0:8} version=$1 public=PASS"; fi
  return "$rc"
}

# W1 "done when": the VM answers, and no firewall window was needed to make it answer.
win_check() {
  local rc probe fw ver
  local expected='a"b%c&d|e<f>g^h\i j'      # every character cmd.exe would mangle on the way
  win_conf_ok || { echo "WIN_CHECK_RESULT ssh=FAIL reason=not-configured"; return 1; }
  # deliberately not echoed: the host, the account name and the key path. A CI log is pasted around.
  echo "target: configured from $WIN_CI_CONF${WIN_VM_CONF:+, then $WIN_VM_CONF (VM $WIN_VM)}"
  [ -r "$WIN_SSH_KEY" ] || { echo "WIN_CHECK_RESULT ssh=FAIL reason=no-readable-key"; return 1; }
  ver=$(win_ssh ver 2>&1); rc=$?          # bare `ver`, not `cmd /c ver` — see the quoting note above
  if [ $rc != 0 ]; then
    echo "$ver"
    echo "WIN_CHECK_RESULT ssh=FAIL exit=$rc  (255 = could not connect: VM off, IP moved, sshd stopped)"
    return 1
  fi
  probe=$(win_ps <<'PS'
Write-Output 'a"b%c&d|e<f>g^h\i j'
PS
)
  probe=${probe%$'\r'}                       # PowerShell ends lines with CRLF
  fw=$(ufw status 2>/dev/null | grep -c dp-ci-win)
  echo "windows: $(printf '%s' "$ver" | tr -d '\r' | tr -s ' ')"
  [ "$probe" = "$expected" ] || echo "QUOTING_BROKEN sent=[$expected] got=[$probe]"
  echo "WIN_CHECK_RESULT ssh=OK quoting=$([ "$probe" = "$expected" ] && echo OK || echo BROKEN) dp_ci_win_rules=$fw"
  [ "$probe" = "$expected" ] && [ "$fw" = 0 ]
}

# The apps DataPallas starts (Agora, playgrounds, CloudBeaver, ...) work from dp-dev as from an installation:
# - their servers find DataPallas as `datapallas-server` on the `datapallas` network, the Docker server's own name
#   and network (asbl/docker/docker-compose.yml): Grails' RbUtils tries it first. The Agora and the proxy are on
#   $DEV_NETWORK too, where the public demo has that same name: they are told $DEV_CONTAINER, which only dp-dev has
#   (with the shared name the dev Canvas read from and published to the demo);
# - a browser finds each app at https://<dev host>-<port>.<domain>: DP_APPS_URL is the Apps URL DataPallas uses
#   until one is saved in More Settings, and dev_app_proxies() makes those hosts on the reverse proxy;
# - the sign-in cookie covers the whole domain, so the app hosts see the same signed-in user.
# One dev site at a time can hold the `datapallas-server` name (the apps' container names are fixed anyway).
dev_app_proxies() {  # $1 = the dev site's host label (dp-dev), $2 = its domain (bkstg.flowkraft.com)
  local made=() port target conf
  # the proxy reaches each app by container name on the apps' network: host-published ports are dropped by ufw. First,
  # and also without its files: a run that starts dp-dev again does it from inside its own container, which does not see
  # them, and a proxy the nightly backup had replaced while dp-dev was down stayed off the network (502, 2026-12-28)
  docker network inspect "$APPS_NETWORK" -f '{{range .Containers}}{{.Name}} {{end}}' | tr ' ' '\n' | grep -qx "$RPROXY_CONTAINER" ||
    docker network connect "$APPS_NETWORK" "$RPROXY_CONTAINER" || return 1
  [ -d "$RPROXY_CONF_DIR" ] || { echo "dp-dev apps: no reverse-proxy files at $RPROXY_CONF_DIR, app hosts not made"; return 0; }
  # one host per published port of every app (read from the apps' docker-compose files), made when missing and made
  # again when its app's container has another name now (the old host of a renamed app gives 502)
  while read -r port target; do
    conf="$RPROXY_CONF_DIR/$1-$port.subdomain.conf"
    grep -qF "\"http://$target\";" "$conf" 2>/dev/null && continue
    cat >"$conf" <<EOF
# made by asbl/ci/dp-ci.sh (dev_app_proxies): app port $port of $1, behind the same Authelia login
server {
    listen      443 ssl http2;
    server_name $1-$port.$2;
    ssl_certificate         /etc/letsencrypt/live/$2/fullchain.pem;
    ssl_certificate_key     /etc/letsencrypt/live/$2/privkey.pem;
    ssl_trusted_certificate /etc/letsencrypt/live/$2/chain.pem;
    include nginxconfig.io/general.conf;
    include nginxconfig.io/security.conf;
    include nginxconfig.io/authelia-location.conf;
    location ^~ / {
        proxy_http_version                 1.1;
        proxy_cache_bypass                 \$http_upgrade;
        proxy_set_header Upgrade           \$http_upgrade;
        proxy_set_header Connection        \$connection_upgrade;
        proxy_set_header Host              \$host;
        proxy_set_header X-Real-IP         \$remote_addr;
        proxy_set_header Forwarded         \$proxy_add_forwarded;
        proxy_set_header X-Forwarded-For   \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_connect_timeout              600s;
        proxy_send_timeout                 600s;
        proxy_read_timeout                 600s;
        include nginxconfig.io/authelia-authrequest.conf;
        resolver   127.0.0.11  valid=30s;
        set \$backend_url "http://$target";
        proxy_pass \$backend_url;
    }
}
server {
    listen 80;
    server_name $1-$port.$2;
    return 301 https://\$server_name\$request_uri;
}
EOF
    made+=("$conf")
  done < <(echo "9090 $DEV_CONTAINER:9090"
           python3 - "$REPO/asbl/src/main/external-resources/db-template/_apps" <<'PY'
import glob, re, sys
for f in sorted(glob.glob(sys.argv[1] + "/**/docker-compose.yml", recursive=True)):
    if "/xx-custom/" in f:
        continue
    service = name = None
    for line in open(f):
        m = re.match(r"^  ([\w-]+):\s*$", line)
        if m:
            service = name = m.group(1)
        m = re.match(r"^\s+container_name:\s*(\S+)", line)
        if m:
            name = m.group(1)
        # a port published on 127.0.0.1 only as well (the Code Server): the proxy reaches the container by name
        m = re.match(r'^\s+-\s*"?(?:(?:\$\{\w+:-)?\d+\.\d+\.\d+\.\d+\}?:)?(?:\$\{\w+:-)?(\d+)\}?:(\d+)"?', line)
        if m and service:
            print(m.group(1), "%s:%s" % (name, m.group(2)))
PY
          )
  [ ${#made[@]} = 0 ] && return 0
  if docker exec "$RPROXY_CONTAINER" nginx -t >/dev/null 2>&1; then
    docker exec "$RPROXY_CONTAINER" nginx -s reload >/dev/null 2>&1 && echo "dp-dev apps: ${#made[@]} app hosts added or updated on the reverse proxy"
  else
    rm -f "${made[@]}"
    echo "FAIL  nginx refused the new app hosts, removed them again"; return 1
  fi
}

# The compose project of the Agora the e2e loop lane starts (agora_e2e_state): its volumes (datapallas-agora-e2e_*) and its
# images (datapallas-agora-e2e-*) are its own. dp-dev's Agora runs from the same testground folder (agora_dev) as "agora".
AGORA_E2E_PROJECT=datapallas-agora-e2e
# agora_compose_project on|off: names the testground Agora's compose project AGORA_E2E_PROJECT (the `name:` line first in
# its compose file), or gives it its own name again ("datapallas-agora", as on any installation). `on` fails when the
# file is missing or starts with neither name: a run's Agora that kept the installation's name would run on the volumes
# of every run before it.
agora_compose_project() {
  local f="$REPO/frend/reporting/testground/e2e/_apps/flowkraft/agora/docker-compose.yml"
  [ -f "$f" ] || { [ "$1" = off ] && return 0; echo "!!! agora: no $f to name"; return 1; }
  python3 - "$f" "$1" "$AGORA_E2E_PROJECT" <<'AGORANAME'
import sys
f, how, name = sys.argv[1:4]
s = open(f, newline='').read()
own, e2e = "name: datapallas-agora\n", "name: %s\n" % name
if how == "on" and s.startswith(own): s = e2e + s[len(own):]
elif how == "off" and s.startswith(e2e): s = own + s[len(e2e):]
elif how == "on" and not s.startswith(e2e): sys.exit("!!! agora: %s starts with neither %r nor %r" % (f, own.strip(), e2e.strip()))
else: sys.exit(0)
open(f, "w", newline='').write(s)
AGORANAME
}

# dp-dev runs in its own container on the reverse-proxy network (like www-datapallas-com-dev), NOT on the
# host network: the reverse proxy cannot reach host-network ports (ufw drops them).
start_dev_container() {
  local sha log host="${DEV_URL#*://}"
  host="${host%%/*}"
  sha=$(git -C "$REPO" rev-parse --short HEAD 2>/dev/null)
  [ -z "$(git -C "$REPO" status --porcelain 2>/dev/null)" ] || sha="$sha-dirty"
  log="$LOG_DIR/$(date -u +%Y%m%dT%H%M%SZ)-dev-$sha.log"
  ln -sfn "$log" "$LOG_DIR/$DEV_LOG_LINK"
  # created as compose itself would, so the apps' `docker compose up` takes it as their own
  docker network inspect "$APPS_NETWORK" >/dev/null 2>&1 ||
    docker network create --label com.docker.compose.network=default "$APPS_NETWORK" >/dev/null || return 1
  docker rm -f "$DEV_CONTAINER" >/dev/null 2>&1
  # dp-dev's Agora is the project "datapallas-agora" again, on its own volumes: an e2e run of the loop lane named the testground's
  # Agora its own (agora_e2e_state), and a run that was stopped can leave that Agora's containers, which have the same
  # fixed names; with no run on, they go (as e2e_stacks_down takes them down at a run's start)
  agora_compose_project off || echo "dp-dev: the testground's Agora still names the e2e's compose project"
  docker ps -q --filter "name=^dp-ci\$" | grep -q . ||
    docker ps -aq --filter "label=com.docker.compose.project=$AGORA_E2E_PROJECT" | xargs -r docker rm -f >/dev/null
  # The Agora's LiveKit TCP media port, away from its default 7881, as the e2e moves it (TASK=e2e below): another LiveKit
  # on this host holds 7881, and then the Agora's compose fails on it and starts none of the Agora (the dev script's own
  # start and the server's, which passes its environment on to the app's compose).
  # RUNNING_IN_DOCKER as the Docker server's image sets it (Dockerfile): the backend runs in a container here too, where
  # localhost is this container, so a starter pack's database is reached by its name on the datapallas network
  # (ContainerAddresses), as in the Docker server. Without it the wait dialled localhost:5432 for its full 30 minutes.
  docker run -d --rm --name "$DEV_CONTAINER" --network "$DEV_NETWORK" --ulimit core=0 \
    -v "$REPO":"$REPO" -w "$REPO" \
    -v /var/run/docker.sock:/var/run/docker.sock \
    -v "$DEV_M2":/root/.m2 -v dp-ci-npm:/root/.npm -v dp-ci-cache:/root/.cache \
    -v "$LOG_DIR":"$LOG_DIR" \
    -e REPO="$REPO" -e TASK=dev -e SHA="$sha" -e LOG="$log" \
    -e DP_API_URL="http://$DEV_CONTAINER:9090/api" -e DP_APPS_URL="https://${host%%.*}-{port}.${host#*.}" \
    -e SERVER_SERVLET_SESSION_COOKIE_DOMAIN="${host#*.}" -e DP_DEV_CONTAINER="$DEV_CONTAINER" -e LIVEKIT_RTC_TCP_PORT=7891 \
    -e RUNNING_IN_DOCKER=true \
    "$CI_IMAGE" bash "$REPO/asbl/ci/dp-ci.sh" --inside >/dev/null || return 1
  docker network connect --alias datapallas-server "$APPS_NETWORK" "$DEV_CONTAINER" || return 1
  dev_app_proxies "${host%%.*}" "${host#*.}" || echo "dp-dev apps: the app hosts are not in place"
  echo "dp-dev:  $DEV_CONTAINER started, $DEV_URL answers once the backend and UI have compiled (a few minutes)"
  echo "agora:  $AGORA_URL - the Agora start page and the Canvas, from the sources, hot-reloading"
  echo "log:     $log   (also $LOG_DIR/$DEV_LOG_LINK)"
}

# The pinned dev site: a SEPARATE clone parked at one commit, its own container, its own maven repo,
# so nothing another agent commits can change what is being tested. The clone is built by
# asbl/ci/dp-dev-pinned.sh -- taken from THIS checkout, not from the pinned tree, so pinning to a
# commit older than this feature still works. The pinned tree is only ever read and built.
start_pinned_dev() {
  local sha="$1" log
  mkdir -p "$(dirname "$PINNED_REPO")" "$LOG_DIR"
  if [ ! -d "$PINNED_REPO/.git" ]; then
    echo "cloning $REPO -> $PINNED_REPO (once)"
    git clone -q "$REPO" "$PINNED_REPO" || return 1
  fi
  git -C "$PINNED_REPO" remote set-url origin "$REPO" 2>/dev/null
  git -C "$PINNED_REPO" fetch -q origin || return 1
  git -C "$PINNED_REPO" rev-parse --verify -q "$sha^{commit}" >/dev/null ||
    { echo "FAIL  $sha is not a commit in $PINNED_REPO"; return 1; }
  # Only TRACKED changes matter: a checkout would lose those. Build output that is merely untracked
  # (frend/reporting/src/assets/web-components/themes.css, for one) survives it and must not block.
  if [ -n "$(git -C "$PINNED_REPO" status --porcelain --untracked-files=no)" ]; then
    echo "FAIL  $PINNED_REPO has local changes -- look at them before they are lost"; return 1
  fi
  git -C "$PINNED_REPO" checkout -q --detach "$sha" || return 1
  echo "pinned at $(git -C "$PINNED_REPO" log --oneline -1)"
  log="$LOG_DIR/$(date -u +%Y%m%dT%H%M%SZ)-dev-pinned-$sha.log"
  ln -sfn "$log" "$LOG_DIR/dev-pinned-latest.log"
  docker rm -f "$PINNED_CONTAINER" >/dev/null 2>&1
  docker run -d --name "$PINNED_CONTAINER" --network "$DEV_NETWORK" --ulimit core=0 \
    -v "$PINNED_REPO":"$PINNED_REPO" -w "$PINNED_REPO" \
    -v "$REPO/asbl/ci":/dp-ci-driver:ro \
    -v /var/run/docker.sock:/var/run/docker.sock \
    -v dp-pinned-m2:/root/.m2 -v dp-ci-npm:/root/.npm -v dp-ci-cache:/root/.cache \
    -v "$LOG_DIR":"$LOG_DIR" \
    -e REPO="$PINNED_REPO" -e TASK=dev -e DEV_MODE=pinned -e SHA="$sha" -e LOG="$log" \
    "$CI_IMAGE" bash /dp-ci-driver/dp-dev-pinned.sh >/dev/null || return 1
  echo "dp-dev-pinned:  $PINNED_CONTAINER started on $sha"
  echo "log:            $log   (also $LOG_DIR/dev-pinned-latest.log)"
  echo "it answers at https://dp-dev-pinned.bkstg.flowkraft.com once the assembly and the UI are built"
  echo "stop:           docker stop $PINNED_CONTAINER"
}

# dp-ci.sh dev --refresh-content: the content half of the dev loop.
# A dev server hot-reloads its code, but it reads its samples, templates and scripts from
# testground/e2e -- a copy of the assembled package, made once and never refreshed since. This
# packages the content again on the jars that are already built (not the package rebuild, about 30 min) and
# copies it over testground/e2e, leaving the running server's own state alone. Content is read per
# request, so there is nothing to restart afterwards.
refresh_dev_content() {
  local container="$1" log rc
  docker ps --filter "name=^${container}$" --format '{{.Names}}' | grep -q . ||
    { echo "FAIL  $container is not running -- start it first"; return 1; }
  mkdir -p "$LOG_DIR"
  log="$LOG_DIR/$(date -u +%Y%m%dT%H%M%SZ)-dev-refresh-content.log"
  ln -sfn "$log" "$LOG_DIR/refresh-content-latest.log"
  echo "refreshing the content of $container   (log $log)"
  docker exec "$container" bash -c "cd '$REPO_IN_CONTAINER'/frend/reporting && npm run custom:dev-refresh-content" >"$log" 2>&1
  rc=$?
  tail -3 "$log"
  [ $rc = 0 ] || echo "FAIL  the content refresh failed -- see $log"
  return $rc
}

# -----------------------------------------------------------------------------
# INSIDE the dp-ci container
# -----------------------------------------------------------------------------
if [ "${1:-}" = "--inside" ]; then
  exec >>"$LOG" 2>&1
  cd "$REPO" || exit 1
  git config --global --add safe.directory '*'
  # npm scripts in frend/reporting use cmd.exe syntax (%npm_package_version%). npm runs them through a
  # small sh wrapper here instead: package.json must stay exactly as it runs on Windows.
  install -m 755 asbl/ci/npm-script-shell.sh /usr/local/bin/dp-npm-script-shell ||
    { echo "!!! cannot install asbl/ci/npm-script-shell.sh"; exit 1; }
  export npm_config_script_shell=/usr/local/bin/dp-npm-script-shell
  # the launcher stopped dp-dev for this run: start it again however the run ends
  [ "${RESTART_DEV:-0}" = 1 ] && trap 'echo ""; echo "restarting dp-dev ($DEV_CONTAINER)"; start_dev_container' EXIT
  VERSION=$(grep -m1 -oP '(?<=<revision>)[^<]+' pom.xml)

  step() {
    local n="$1"; shift
    echo ""
    echo "=============================================================="
    echo ">>> STEP $n START  $(date -u +%Y-%m-%dT%H:%M:%SZ)  :: $*"
    echo "=============================================================="
    local t0=$SECONDS
    "$@"
    local rc=$? s=$((SECONDS - t0))
    echo "<<< STEP $n END rc=$rc  $(date -u +%Y-%m-%dT%H:%M:%SZ)  took=${s}s ($((s / 60))m$((s % 60))s)"
    if [ $rc -ne 0 ]; then
      echo "!!! ABORTING PIPELINE at step $n (rc=$rc)"
      echo "PIPELINE_RESULT=FAILED_AT_STEP_$n  $(date -u +%Y-%m-%dT%H:%M:%SZ)"
      exit $rc
    fi
  }

  # Same as pack-datapallas.bat: drop cached project artifacts, install the parent POM, plus the
  # vendored jars that are not on Maven Central (lib-repository/install-jars.cmd).
  maven_setup() {
    rm -rf /root/.m2/repository/com/sourcekraft /root/.m2/repository/com/flowkraft
    local L=xtra-tools/bild/common-scripts/maven/lib-repository/burst
    mvn -B install -U -f xtra-tools/bild/common-scripts/maven/pom.xml &&
    # the root POM too: modules built one by one outside the reactor (the e2e chain's
    # compile-and-stage-backend-jars) resolve their parent rb-product-DataPallas from ~/.m2
    mvn -B install -N -f pom.xml &&
    mvn -B install:install-file -Dfile=$L/pherialize-1.2.1.jar -DgroupId=de.ailis.pherialize -DartifactId=pherialize -Dversion=1.2.1 -Dpackaging=jar &&
    mvn -B install:install-file -Dfile=$L/jpdfunit-1.1.jar -DgroupId=net.sf.jpdfunit -DartifactId=jpdfunit -Dversion=1.1 -Dpackaging=jar &&
    mvn -B install:install-file -Dfile=$L/pdfbox-0.7.2.jar -DgroupId=pdfbox -DartifactId=pdfbox -Dversion=0.7.2 -Dpackaging=jar
  }

  # rb-webcomponents: npm ci installs exactly its package-lock.json.
  # frend/reporting: its package-lock.json is behind package.json, which npm ci refuses, so it gets
  # the same `npm install --force` as the Dockerfile. --no-save keeps the lock file (and git) untouched.
  npm_install() {
    # Compare the files before and after, not against git: package.json may carry uncommitted edits.
    local before
    before=$(md5sum frend/reporting/package.json frend/reporting/package-lock.json)
    (cd frend/rb-webcomponents && npm ci --force) &&
    (cd frend/reporting && npm install --force --no-save) || return 1
    [ "$before" = "$(md5sum frend/reporting/package.json frend/reporting/package-lock.json)" ] ||
      echo "WARN  npm rewrote frend/reporting/package*.json during this run"
  }

  # Same as pack-datapallas.bat STEP 2.
  mvn_build() {
    mvn -B clean install -pl asbl -am -DskipTests -U
  }

  # What the e2e runs is the product as it is PACKAGED, not as it is in the tree: the testground is a copy of
  # asbl/target/package/verified-db-noexe (the Agora apps, db-template, config, scripts), and only the Java
  # jars and the Angular UI are rebuilt from source on every run. A package from an older commit therefore
  # tests old code under a new commit's name (2026-10-03: a 22 Sep package, still sending `LIMIT 500` to SQL
  # Server, was run as if it were current). So the package carries a stamp of the commit it was built from, and an
  # e2e rebuilds it whenever the stamp is not this commit. A tree with uncommitted changes is never "current".
  # prepare_package is asbl/pack-prepare-for-e2e.bat: clean + install without tests + AssemblerTest#prepareForE2E.
  PKG_STAMP=asbl/target/package/.built-from
  package_stamp() { mkdir -p "$(dirname "$PKG_STAMP")" && printf '%s\n' "$SHA" > "$PKG_STAMP"; }

  # package-rsync-simple-file-changes. The db-template files that differ between the commit the package was built from and the tree as
  # it is (commits: the launcher refuses a tree with changes to tracked files) are copied into the package and the testground, but only where a copy is all the
  # assembler would have done with them: the package must hold the file byte for byte as it was at that commit (the assembler overlays
  # the bkend/reporting template and rewrites many configs and samples afterwards), and the assembler code must not name it (it may
  # generate or check it). One path that fails either test, or a deleted file, and nothing is copied: use package-repackage. A file the
  # package already holds as it is in the tree (copied by an earlier run) is left alone and not counted.
  PKG_RSYNC_COPIED=0
  package_rsync() {
    local from="$1" src=asbl/src/main/external-resources/db-template top=asbl/target/package/verified-db-noexe/DataPallas
    local tg=frend/reporting/testground/e2e st path rel why f d
    local -a copy=() refused=()
    git cat-file -e "$from^{commit}" 2>/dev/null ||
      { echo "!!! package-rsync-simple-file-changes: the package's commit '$from' is not in this clone - use package-repackage"; return 2; }
    while IFS=$'\t' read -r st path; do
      [ -n "$path" ] || continue
      rel=${path#"$src"/}; why=""
      if [ -f "$top/$rel" ] && cmp -s "$path" "$top/$rel"; then continue; fi
      if grep -rqF -- "$(basename "$rel")" asbl/src/main/java; then why="the assembler names it"
      else
        case "$st" in
          M) git show "$from:$path" 2>/dev/null | cmp -s - "$top/$rel" || why="the package does not hold it as a verbatim copy" ;;
          A) [ -e "$top/$rel" ] && why="new in the tree, but the package already has another file there" ;;
          *) why="$st (only changed or new files are copied)" ;;
        esac
      fi
      if [ -n "$why" ]; then refused+=("$rel: $why"); else copy+=("$rel"); fi
    done < <(git diff --name-status --no-renames "$from" -- "$src")
    # A package holds git's tracked files only (the packers copy from `git ls-files`), so an untracked file is not copied.
    git ls-files --others --exclude-standard -- "$src" | sed 's/^/left out (untracked, a package holds tracked files only): /'
    if [ ${#refused[@]} -gt 0 ]; then
      for f in "${refused[@]}"; do echo "refused: $f"; done
      echo "!!! package-rsync-simple-file-changes copied nothing: ${#refused[@]} changed path(s) are not plain copies - use package-repackage"
      return 2
    fi
    for rel in "${copy[@]}"; do
      for d in "$top" "$tg"; do
        [ -d "$d" ] || continue
        mkdir -p "$(dirname "$d/$rel")" && cp -p "$src/$rel" "$d/$rel" || return 1
      done
      echo "copied: $rel"
    done
    PKG_RSYNC_COPIED=${#copy[@]}
    # A package changed by a shortcut is no longer the one its first line names: the second line keeps it from ever being taken for a
    # package built from a clean commit (the stamp rule below then rebuilds it).
    [ "$PKG_RSYNC_COPIED" = 0 ] || printf '%s\nrsync %s files_copied=%s\n' "$from" "$SHA" "$PKG_RSYNC_COPIED" > "$PKG_STAMP"
    return 0
  }

  # ---- THE TARGETED-RUN PACKAGE SHORTCUT (E2E_TARGETED_RUN_PACKAGE_SHORTCUT, default yes) ----
  # WHY. On 2026-12-13 one test (`dp-ci.sh e2e` with E2E_SPEC and E2E_GREP) waited 25 minutes before it started: the
  # package was built from the commit before, so the stamp rule in prepare_package rebuilt it in full. That rebuild is
  # Maven's clean install, then AssemblerTest#prepareForE2E, whose NoExeAssembler builds the whole project again WITH its
  # JUnit suite (121 + 516 + 1228 + 6615 tests that day). The only changes since were plain files under db-template (the
  # Agora's sources, the Code Server's settings). Every e2e run compiles the jars and serves the Angular UI from the tree
  # anyway; the package only supplies the CONTENT (_apps, db-template, config, samples, scripts). The loop's E2E_PACKAGE
  # modes already knew that, but only in `dp-ci.sh e2e-loop` and only when asked for.
  #
  # WHAT, for a targeted run whose package was built from an earlier commit, in this order:
  #   1. ask the release's own rule (asbl/ci/reuse-or-rebuild.sh, the one a release's re-runs use) what changed for the e2e
  #      package between the commit the package was built from and the commit under test;
  #   2. "reuse" (nothing the package ships changed: specs, test helpers, CI scripts, unit tests): run on the package as it
  #      is; its stamp stays one line, the commit it was really built from;
  #   3. "rebuild", and every file the rule names is under db-template: copy them in with package_rsync, exactly as
  #      E2E_PACKAGE=package-rsync-simple-file-changes does (only files the package holds verbatim and the assembler does
  #      not name; one that fails, and nothing is copied); the stamp gets the second line that marks a changed package;
  #   4. anything else (Java, the UI, a pom.xml, the assembler, a path the rule cannot place, a file package_rsync refuses,
  #      a copy that failed): not taken, and prepare_package rebuilds in full, as before. A half-done copy does no harm:
  #      the full rebuild starts with a clean.
  #   The run says which package it used, on one line: E2E_PACKAGE_SHORTCUT mode=as-is|copied-plain-files
  #   built_from=<commit> commit_under_test=<commit> files_copied=<n>. Not taken: one "package:" line says why.
  #
  # WHEN IT IS NOT TAKEN (the full rebuild, as before):
  #   - a full run (E2E_SPEC and E2E_GREP empty), the light set (E2E_SPEC=light) and the sign-in file (an E2E_SPEC naming
  #     auth-authorization-server): those are the runs a release counts, always on a package of their own commit;
  #   - any other run of a release: RELEASE_PIN (an execution of steps 2 and 3), E2E_REUSE_BUILD (a re-run between the
  #     executions, which has its own reuse in prepare_package), E2E_RUNNER (a runner: the release's full set),
  #     and asbl/ci/release-rerun.sh's re-runs, which set E2E_TARGETED_RUN_PACKAGE_SHORTCUT=no;
  #   - E2E_PACKAGE given (the loop's own modes, in prepare_package);
  #   - a tree with changes (SHA ends in -dirty): it is no commit, nothing to compare;
  #   - no package, or no stamp;
  #   - a stamp of two lines: a package a shortcut changed already. Its first line names a commit the package no longer
  #     is, and package_rsync compares from that commit, so it would miss a file an earlier shortcut copied in and a later
  #     commit changed back: such a package is rebuilt in full, and shortcuts never pile up on each other.
  # TURN IT OFF: E2E_TARGETED_RUN_PACKAGE_SHORTCUT=no (every stale package rebuilt in full, as before 2026-12-13).
  #
  # targeted_run_package_shortcut <the stamp as read>: rc 0 = the package is ready for this run; rc 1 = not taken (the
  # "package:" line says why): the caller rebuilds in full.
  targeted_run_package_shortcut() {
    local package_stamp_text="$1" package_built_from_commit rule_output rule_answer rule_note path
    local db_template=asbl/src/main/external-resources/db-template/ not_taken="package: no targeted-run shortcut"
    local -a changes_the_package_holds=() changes_outside_db_template=()
    package_built_from_commit=$(head -n 1 <<<"$package_stamp_text")
    case "${E2E_TARGETED_RUN_PACKAGE_SHORTCUT:-yes}" in
      yes) ;;
      no) echo "$not_taken: E2E_TARGETED_RUN_PACKAGE_SHORTCUT=no"; return 1 ;;
      *)  echo "$not_taken: E2E_TARGETED_RUN_PACKAGE_SHORTCUT='$E2E_TARGETED_RUN_PACKAGE_SHORTCUT' is neither yes nor no"; return 1 ;;
    esac
    [ -z "${E2E_PACKAGE:-}" ] || { echo "$not_taken: E2E_PACKAGE=$E2E_PACKAGE was asked for"; return 1; }
    if [ -z "${E2E_SPEC:-}" ] && [ -z "${E2E_GREP:-}" ]; then
      echo "$not_taken: a full run (E2E_SPEC and E2E_GREP empty) always tests a package built from its own commit"; return 1
    fi
    case "${E2E_SPEC:-}" in
      light) echo "$not_taken: E2E_SPEC=light, the light set, is a release's check"; return 1 ;;
      *auth-authorization-server*) echo "$not_taken: the sign-in file (auth-authorization-server) is a release's lane"; return 1 ;;
    esac
    [ -z "${RELEASE_PIN:-}" ] || { echo "$not_taken: a release's execution (RELEASE_PIN)"; return 1; }
    [ -z "${E2E_REUSE_BUILD:-}" ] || { echo "$not_taken: a release's re-run (E2E_REUSE_BUILD=$E2E_REUSE_BUILD)"; return 1; }
    [ -z "${E2E_RUNNER:-}" ] || { echo "$not_taken: a runner's lane (E2E_RUNNER=$E2E_RUNNER)"; return 1; }
    [ "${SHA%-dirty}" = "$SHA" ] || { echo "$not_taken: the tree has changes ($SHA), so it is no commit to compare"; return 1; }
    if [ -z "$package_built_from_commit" ] || [ ! -d asbl/target/package/verified-db-noexe/DataPallas ]; then
      echo "$not_taken: there is no stamped package to start from"; return 1
    fi
    if [ "$(grep -c . <<<"$package_stamp_text")" != 1 ]; then
      echo "$not_taken: a shortcut changed this package already (its stamp has two lines); it is rebuilt in full once"; return 1
    fi
    # The rule runs in a subshell: sourcing it defines its functions and RR_* variables, none of which stay here.
    rule_output=$(
      . "$REPO/asbl/ci/reuse-or-rebuild.sh"
      reuse_or_rebuild "$package_built_from_commit" "$SHA" "$REPO"
      printf '%s\n%s\n%s\n' "${RR_E2E_PACKAGE:-}" "${RR_WHY_E2E_PACKAGE:-}" "${RR_NOTE:-}"
    )
    rule_answer=$(sed -n 1p <<<"$rule_output")
    read -r -a changes_the_package_holds <<<"$(sed -n 2p <<<"$rule_output")"
    rule_note=$(sed -n '3,$p' <<<"$rule_output")
    if [ -n "$rule_note" ]; then
      echo "$not_taken: the rule (asbl/ci/reuse-or-rebuild.sh) cannot answer: $rule_note"; return 1
    fi
    if [ "$rule_answer" = reuse ]; then
      echo "package: built from $package_built_from_commit; nothing it ships changed up to $SHA (asbl/ci/reuse-or-rebuild.sh) - used as it is, nothing rebuilt"
      echo "E2E_PACKAGE_SHORTCUT mode=as-is built_from=$package_built_from_commit commit_under_test=$SHA files_copied=0"
      return 0
    fi
    if [ "$rule_answer" != rebuild ] || [ ${#changes_the_package_holds[@]} = 0 ]; then
      echo "$not_taken: the rule gave no usable answer ('$rule_answer', naming ${#changes_the_package_holds[@]} file(s))"; return 1
    fi
    for path in "${changes_the_package_holds[@]}"; do
      case "$path" in "$db_template"*) ;; *) changes_outside_db_template+=("$path") ;; esac
    done
    if [ ${#changes_outside_db_template[@]} -gt 0 ]; then
      echo "$not_taken: ${#changes_outside_db_template[@]} change(s) the package holds are not db-template files a copy can bring in: ${changes_outside_db_template[*]:0:5}$([ ${#changes_outside_db_template[@]} -gt 5 ] && echo ' ...')"
      return 1
    fi
    echo "package: built from $package_built_from_commit; only db-template files changed up to $SHA (${#changes_the_package_holds[@]}) - copying them in, as E2E_PACKAGE=package-rsync-simple-file-changes does"
    if ! package_rsync "$package_built_from_commit"; then
      echo "$not_taken: not every changed db-template file is a plain copy in the package (above), so the package is rebuilt in full"
      return 1
    fi
    echo "E2E_PACKAGE_SHORTCUT mode=copied-plain-files built_from=$package_built_from_commit commit_under_test=$SHA files_copied=$PKG_RSYNC_COPIED"
    return 0
  }

  prepare_package() {
    local built from copied=0 t0 e2e_mode; built=$(cat "$PKG_STAMP" 2>/dev/null); from=$(head -n 1 <<<"$built")
    e2e_mode=$(e2e_mode_checked) || return 2
    if [ "$e2e_mode" = production-packaged ]; then
      echo "package: none needed (E2E_MODE=production-packaged: each test's clean state comes from the installation's own copy)"
      return 0
    fi
    # E2E_PACKAGE (the loop: job dp-ci-e2e-nightly-or-by-hand by hand, targeted runs only; empty = the stamp rule below, unchanged). Every e2e run compiles the
    # jars and serves the UI from the tree; the package only supplies the CONTENT (_apps, db-template, config, samples, scripts, sample
    # databases). So a fix that changes none of that need not rebuild it:
    #   package-reuse-as-is               = run on the package exactly as it stands (specs, helpers, Java, Angular UI);
    #   package-rsync-simple-file-changes = copy in the plain db-template files changed since the package was built (package_rsync);
    #   package-repackage                 = package the content again on the jars already built (AssemblerTest#refreshContentForE2E),
    #                                       minutes, not the 26 of a full rebuild.
    # Either shortcut that changes the package adds a second line to its stamp, and the run says which package it ran on (the
    # E2E_PACKAGE line), so it is never mistaken for a run on this commit's own package.
    if [ -n "${E2E_PACKAGE:-}" ]; then
      case "$E2E_PACKAGE" in
        package-reuse-as-is|package-rsync-simple-file-changes|package-repackage) ;;
        reuse)   echo "!!! E2E_PACKAGE=reuse is gone: use package-reuse-as-is"; return 2 ;;
        content) echo "!!! E2E_PACKAGE=content is gone: use package-repackage"; return 2 ;;
        *) echo "!!! E2E_PACKAGE must be package-reuse-as-is, package-rsync-simple-file-changes or package-repackage (got '$E2E_PACKAGE')"; return 2 ;;
      esac
      if [ -z "${E2E_SPEC:-}" ] && [ -z "${E2E_GREP:-}" ]; then
        echo "!!! E2E_PACKAGE=$E2E_PACKAGE is for targeted runs: a full run always starts from a package built from its own commit"; return 2
      fi
      # package-repackage writes the whole package again, so the one that a failed repackage left half made is no reason to build
      if [ -z "$built" ] || { [ "$E2E_PACKAGE" != package-repackage ] && [ ! -d asbl/target/package/verified-db-noexe/DataPallas ]; }; then
        echo "package: E2E_PACKAGE=$E2E_PACKAGE asked for, but there is no stamped package to start from - building it"
      else
        case "$E2E_PACKAGE" in
          package-repackage)
            t0=$SECONDS
            # Step 1 (maven_setup) drops the project's own artifacts from ~/.m2, so the asbl module's dependencies are installed
            # first, and rb-reporting, which the licence lists of the package ask for (NoExeAssembler, DONE_02a); no clean, no
            # tests: what an earlier run compiled is reused. Then only the content is packaged again.
            # The packaging copies rb-reporting.jar and rb-server-exec.jar from the tree. dp-dev, restarted after every run, cleans
            # and rebuilds bkend/server/target, so a run started while it rebuilds finds no jar (build 15, 2026-10-12):
            # build the two jars first when either is missing (no clean, no tests).
            if [ ! -f bkend/reporting/target/rb-reporting.jar ] || [ ! -f bkend/server/target/rb-server-exec.jar ]; then
              echo "package: the jars are not in the tree (dp-dev was rebuilding them) - building them first"
              mvn -B install -pl bkend/server -am -DskipTests || return 1
            fi
            { mvn -B install -pl asbl,bkend/reporting -am -DskipTests && mvn -B test -pl asbl -Dtest=AssemblerTest#refreshContentForE2E; } || return 1
            # The package now holds this tree's content: a later rsync compares against this commit; the second line still rules
            # it out as a clean build of any commit.
            printf '%s\nrepackaged from %s\n' "${SHA%-dirty}" "$from" > "$PKG_STAMP"
            echo "package: repackaged in $(( (SECONDS - t0) / 60 )) min $(( (SECONDS - t0) % 60 )) s" ;;
          package-rsync-simple-file-changes)
            package_rsync "$from" || return 2
            copied=$PKG_RSYNC_COPIED ;;
        esac
        echo "E2E_PACKAGE mode=$E2E_PACKAGE built_from=$from commit_under_test=$SHA files_copied=$copied"
        return 0
      fi
    fi
    if [ "${SHA%-dirty}" = "$SHA" ] && [ "$built" = "$SHA" ] && [ -d asbl/target/package/verified-db-noexe/DataPallas ]; then
      echo "package: built from $SHA, the commit under test - nothing to rebuild"
      return 0
    fi
    # A re-run between the executions (e2e-package in E2E_REUSE_BUILD, reuse_build_ok): the package of an earlier commit when
    # nothing it ships changed since. Only a package built from a clean commit (a one-line stamp): one a shortcut changed never is.
    if [ "$(grep -c . <<<"$built")" = 1 ] && [ -d asbl/target/package/verified-db-noexe/DataPallas ] &&
       reuse_build_ok e2e-package "$from" "$SHA" "$REPO"; then
      echo "package: built from $from, reused for $SHA (E2E_REUSE_BUILD) - nothing rebuilt"
      return 0
    fi
    if reuse_listed e2e-package; then
      echo "!!! package: built from '${built:-nothing}', not usable for $SHA, and a re-run builds nothing (E2E_REUSE_BUILD): rebuild it first (asbl/ci/release-rerun.sh with REBUILD=yes)"
      return 2
    fi
    # A targeted run may not need the full rebuild below (targeted_run_package_shortcut, above: why, what, when not).
    targeted_run_package_shortcut "$built" && return 0
    echo "package: built from '${built:-nothing}', commit under test is $SHA - rebuilding it (pack-prepare-for-e2e.bat)"
    rm -f "$PKG_STAMP"
    mvn_build &&
    mvn -B test -pl asbl -Dtest=AssemblerTest#prepareForE2E || return 1
    [ -d asbl/target/package/verified-db-noexe/DataPallas ] || { echo "!!! the prepare step did not produce verified-db-noexe"; return 1; }
    package_stamp
  }

  # Same as pack-datapallas.bat STEP 3, Linux entry point. NoExeAssembler runs the backend build
  # WITH its JUnit tests, then the server zip and the Docker image are assembled.
  # release_base_images_pull <Dockerfile>: a release's build (RELEASE_CLEAN_BUILD=yes) pulls every base image its FROM
  # lines name, so DockerAssembler's `docker build --no-cache` builds on today's images, not this host's cached ones (on
  # 2026-12-10 its node:20-alpine dated from 2026-04-15). A FROM of an earlier stage is no image; a FROM with a variable
  # cannot be named here, so it fails rather than build on a cached image.
  release_base_images_pull() {
    local f=$1 img name stages=" " pulled=""
    [ -f "$f" ] || { echo "!!! clean build: no $f"; return 1; }
    while read -r img name; do
      [ -n "$img" ] || continue
      case "$img" in *'$'*) echo "!!! clean build: $f has FROM $img, a variable this cannot resolve"; return 1 ;; esac
      if [ "$img" != scratch ] && [ "${stages#* $img }" = "$stages" ]; then
        docker pull -q "$img" >/dev/null || { echo "!!! clean build: docker pull $img failed"; return 1; }
        pulled+=" $img"
      fi
      [ -z "$name" ] || stages+="$name "
    done < <(awk 'toupper($1) == "FROM" { i = 2; while ($i ~ /^--/) i++; n = ""; if (toupper($(i + 1)) == "AS") n = $(i + 2); print $i, n }' "$f")
    echo "BASE_IMAGES_PULLED=${pulled# } ($f)"
  }

  assemble() {
    if [ "${RELEASE_CLEAN_BUILD:-}" = yes ]; then release_base_images_pull Dockerfile || return 1; fi
    mvn -B test -pl asbl -Dtest=AssemblerTest#assembleDataPallasServerLinux
    local rc=$?
    echo "--- JUnit summary (surefire reports) ---"
    cat bkend/*/target/surefire-reports/*.txt argus/*/target/surefire-reports/*.txt 2>/dev/null | grep -h "^Tests run:" |
      awk -F'[:,]' '{r+=$2; f+=$4; e+=$6; s+=$8} END {printf "Tests run: %d, Failures: %d, Errors: %d, Skipped: %d\n", r, f, e, s}'
    grep -l -E "FAILURE|ERROR" bkend/*/target/surefire-reports/*.txt argus/*/target/surefire-reports/*.txt 2>/dev/null | sed 's/^/FAILED: /'
    [ $rc -ne 0 ] || image_package_check || rc=1
    return $rc
  }

  # The package check (asbl PackageCheck: the commit's template files and what the build makes, nothing else)
  # on the image's own file list. Each pack's verify() has already checked its zip.
  image_package_check() {
    local list rc
    list=$(mktemp) || return 1
    docker run --rm --entrypoint find "$SERVER_IMAGE_REPO:$VERSION" /app /opt/datapallas -type f > "$list" ||
      { rm -f "$list"; echo "!!! package check: could not list the files of $SERVER_IMAGE_REPO:$VERSION"; return 1; }
    java asbl/src/main/java/com/sourcekraft/documentburster/assembly/PackageCheck.java --image-file-list "$list"
    rc=$?
    rm -f "$list"
    return $rc
  }

  # JUnit gate. The module's dependencies are installed first through the root reactor (-am also builds
  # rb-update, which rb-reporting needs; bkend/server has spring-boot-starter-parent but is a reactor module),
  # without tests; then only the module's tests run, from a clean target/ so the summary shows just this run.
  junit_tests() {
    local modules="${JUNIT_MODULE:-bkend/common bkend/reporting bkend/server}" m rc=0
    local filter=()
    [ -n "${JUNIT_TEST:-}" ] && filter=("-Dtest=$JUNIT_TEST" -Dsurefire.failIfNoSpecifiedTests=false)
    echo "JUNIT_MODULE='${JUNIT_MODULE:-}'  JUNIT_TEST='${JUNIT_TEST:-}'  (module empty = all three; test empty = every test)"
    for m in $modules; do
      case "$m" in
        bkend/common|bkend/reporting|bkend/server) ;;
        asbl) [ -n "${JUNIT_TEST:-}" ] ||
                { echo "!!! JUNIT_MODULE=asbl needs JUNIT_TEST: the module's AssemblerTest holds the four full packs"; return 2; } ;;
        *) echo "!!! JUNIT_MODULE must be bkend/common, bkend/reporting, bkend/server or asbl (got '$m')"; return 2 ;;
      esac
    done
    for m in $modules; do
      echo "--- $m: dependencies ---"
      mvn -B install -pl "$m" -am -DskipTests || return 1
      echo "--- $m: tests ---"
      if [ "$m" = asbl ]; then
        # no clean: asbl/target/package is the package the e2e and the dev loop run
        rm -rf asbl/target/surefire-reports
        mvn -B test -f "$m/pom.xml" "${filter[@]}" || rc=1
      else
        mvn -B clean test -f "$m/pom.xml" "${filter[@]}" || rc=1
      fi
      echo "--- JUnit summary $m ---"
      for f in "$m"/target/surefire-reports/*.txt; do
        [ -f "$f" ] || continue
        printf '%s  %s\n' "$(grep -h -m1 '^Tests run:' "$f")" "$(basename "$f" .txt)"
      done
      cat "$m"/target/surefire-reports/*.txt 2>/dev/null | grep -h "^Tests run:" |
        awk -F'[:,]' '{r+=$2; f+=$4; e+=$6; s+=$8; c++} END {printf "TOTAL classes: %d, Tests run: %d, Failures: %d, Errors: %d, Skipped: %d\n", c, r, f, e, s}'
      grep -l -E "FAILURE|ERROR" "$m"/target/surefire-reports/*.txt 2>/dev/null | sed 's/^/FAILED: /'
    done
    return $rc
  }

  # agora_dev_origins: what the dev Agora's `next dev` accepts besides localhost (next.config.ts reads it from
  # AGORA_ALLOWED_DEV_ORIGINS): the domain of the dev site's app hosts, from DP_APPS_URL (https://dp-dev-{port}.<domain>),
  # so *.<domain>. Next.js 16.5 refuses its live-reload connection to any other address, and the Agora's pages opened
  # there stayed on "Loading..." (dp-dev, 2026-12-23). Nothing without DP_APPS_URL (the e2e opens the Agora at localhost).
  agora_dev_origins() {
    [ -n "${DP_APPS_URL:-}" ] || return 0
    local h="${DP_APPS_URL#*://}"
    h="${h%%/*}"
    echo "*.${h#*.}"
  }

  # The Agora start page served from the ui-startpage SOURCES instead of from the
  # datapallas-agora-fe image. What it changes, and why:
  #   - the start page is a Next app, and `next dev` compiles the page that is asked for from the
  #     files as they are. The sources are bind-mounted over /app, so a Canvas change costs that
  #     page's recompile and no image build at all - and a run can no longer test an image somebody
  #     built by hand two commits ago, which is what every Canvas change used to pay for.
  #   - only the TESTGROUND's copy of the app's compose file is touched: the product's own file is
  #     never changed, the service keeps its name, its port, its environment and its dependencies,
  #     and the image it builds is tagged :dev, so this app's production :latest is left alone.
  #   - the dev image is built here and not left to the product's `compose up` (which builds only
  #     what is missing): it carries node_modules, and those have to match today's package.json.
  #     With the layer cache warm it takes seconds.
  #   - it runs as the production image's user, uid 1001 (nextjs, nogroup): the key-proxy (uid 1001 too) reads
  #     the files the hub writes with mode 600, and the hub's volumes, shared with dp-dev's Agora (one compose
  #     project per host), keep one owner. As root (the dev stage's default) the hub wrote them root-owned, the
  #     key-proxy could not read its config, and no agent's model call got through (the Agora e2e, 2026-12-04).
  #     So next dev's output is the checkout's ui-startpage/.next (gitignored), given to that user, and not a
  #     volume the image fills as root.
  # Docker creates the mount points of the nested mounts (config/_internal, workspace, data) inside
  # the bind-mounted folder, so a few empty untracked directories appear under ui-startpage.
  agora_from_sources() {
    local u="$REPO/asbl/src/main/external-resources/db-template/_apps/flowkraft/agora/ui-startpage"
    local f="$REPO/frend/reporting/testground/e2e/_apps/flowkraft/agora/docker-compose.yml"
    if [ ! -f "$f" ]; then
      # The testground is emptied before every run and filled from the package by this gulp task,
      # which is the first thing the e2e chain does. It is idempotent (it looks for datapallas.bat
      # and does nothing when the content is there), so running it here only means the app's compose
      # file exists before it is pointed at the sources; the chain then finds nothing left to do.
      (cd "$REPO/frend/reporting" && npx gulp e2e-package-javastuff-if-needed) ||
        { echo "!!! agora: could not fill the testground from the package"; return 1; }
    fi
    [ -f "$f" ] || { echo "!!! agora: $f is missing even with the testground filled from the package"; return 1; }
    echo "agora: building the dev image from the sources (cached after the first time)"
    timeout 3600 docker build --target devserver -t datapallas-agora-fe:dev "$u" >/dev/null ||
      { echo "!!! agora: docker build --target devserver failed"; return 1; }
    python3 - "$f" "$u" "$(agora_dev_origins)" <<'AGORAPY' || { echo "!!! agora: could not point the app's compose file at the sources"; return 1; }
import re, sys
f, u, origins = sys.argv[1], sys.argv[2], sys.argv[3]
s = open(f, newline='').read()
i, j = s.index("\n  datapallas-agora-fe:\n"), s.index("\n  datapallas-agora-tools:\n")
blk = s[i:j]
def one(old, new):
    global blk
    assert blk.count(old) == 1, old
    blk = blk.replace(old, new)
# already pointed at the sources: dev --live starting again on the same testground (an e2e run starts from a fresh one)
pointed = "      target: devserver\n" in blk
if pointed and '    user: "1001:65533"\n' not in blk:
    sys.exit("pointed at the sources by an older dp-ci.sh, without the hub's user: the next e2e run makes a fresh testground")
if not pointed:
    # the version of the prebuilt image the service names (flowkraft/datapallas-agora:<version>-fe)
    v = re.search(r"\n    image: flowkraft/datapallas-agora:([^\s]+)-fe\n", blk).group(1)
    # the dev stage of the app's own Dockerfile, built from the sources in this checkout
    one("      context: ./ui-startpage\n      dockerfile: Dockerfile\n",
        "      context: %s\n      dockerfile: Dockerfile\n      target: devserver\n" % u)
    # its own tag, so the production image of this app is never overwritten; the production image's user and group
    # (nextjs, nogroup), so every file the hub writes is the one it writes in production
    one("    container_name: datapallas-agora-fe\n    image: flowkraft/datapallas-agora:%s-fe\n" % v,
        '    container_name: datapallas-agora-fe\n    image: datapallas-agora-fe:dev\n    user: "1001:65533"\n')
    # `next dev` compiles what is asked for; that uid has no home in the dev image, npm and next keep their few files there
    one("      - NODE_ENV=production\n", "      - NODE_ENV=development\n      - HOME=/tmp\n")
    # the modules stay in the container; next dev writes into the sources' .next, given to that user below
    one("    volumes:\n",
        "    volumes:\n      - %s:/app\n      - /app/node_modules\n" % u)
# the addresses next dev accepts besides localhost (agora_dev_origins), set again at every start, a testground pointed
# at the sources by an earlier start included
blk = re.sub(r"      - AGORA_ALLOWED_DEV_ORIGINS=.*\n", "", blk)
if origins:
    one("      - HOME=/tmp\n", "      - HOME=/tmp\n      - AGORA_ALLOWED_DEV_ORIGINS=%s\n" % origins)
open(f, "w", newline='').write(s[:i] + blk + s[j:])
AGORAPY
    mkdir -p "$u/.next" && chown -R 1001:65533 "$u/.next" ||
      { echo "!!! agora: could not give $u/.next to the hub's user"; return 1; }
    # next dev rewrites next-env.d.ts whenever the content it would write differs (Next 16.5.3 added a line), and that
    # user may not write the root-owned sources: the rewrite failed (EACCES) and the start page never answered (dp-dev,
    # 2026-12-22). The file is gitignored, so giving it to that user changes nothing in git.
    touch "$u/next-env.d.ts" && chown 1001:65533 "$u/next-env.d.ts" ||
      { echo "!!! agora: could not give $u/next-env.d.ts to the hub's user"; return 1; }
    echo "AGORA_FROM_SOURCES=$u (image datapallas-agora-fe:dev, stage devserver, user 1001)"
  }

  # agora_images_build: the loop lane's Agora images, from the testground's agora (the package's, with the changed files
  # E2E_PACKAGE copied in), as app_images_build builds every app on the release lane. The product's `compose up` builds only
  # a missing image, so an image left by an earlier run hides every change to its sources: the Agora e2e (2026-12-04) ran
  # the key-proxy, letta-code, voice-worker, chat2db and code-server images of 2026-11-30 under sources changed since.
  # The layer cache answers in seconds when nothing changed; the hub's own image is the dev one agora_from_sources built
  # (cached here); the tools profile is not built.
  agora_images_build() {
    local d="$REPO/frend/reporting/testground/e2e/_apps/flowkraft/agora" t0=$SECONDS
    echo "agora: building the Agora's images from the testground (cached unless their sources changed)"
    (cd "$d" && timeout 3600 docker compose build -q) || { echo "!!! agora: docker compose build failed in $d"; return 1; }
    echo "AGORA_IMAGES_BUILT in $((SECONDS - t0)) s"
  }

  # agora_e2e_state: the loop lane's Agora has a state of its own, fresh at every run, as a new installation's.
  # dp-dev's Agora runs from this same testground folder (agora_dev): both were the compose project "datapallas-agora" and shared
  # its volumes, those of a person's Agora (dp-dev's AI accounts, its agents' conversations, its meetings) and the e2e's.
  # Every e2e start connected dp-dev's Other account to the scripted provider and made the scripted model the agents'
  # main model, and dp-dev's OpenCode Go account and its agents' long conversations failed the Agora e2e (2026-12-04,
  # round 6). The testground's compose file (clean-testground renews it at every run) names the project
  # AGORA_E2E_PROJECT; start_dev_container takes the name out again. The project's volumes go here, after
  # e2e_stacks_down took its containers down: only volumes compose made for that project.
  agora_e2e_state() {
    local v f="$REPO/frend/reporting/testground/e2e/_apps/flowkraft/agora/docker-compose.yml"
    # The release lane comes here with the testground just emptied (clean-testground). Without the compose file nothing
    # was named, and from 4a60dc66 on each such run's Agora was the project "datapallas-agora", on the volumes of every
    # run before it ("0 volume(s) removed"; round 3 of 2026-12-09 met an earlier run's like on Athena's answer). So the
    # testground is filled first, as agora_from_sources and app_images_build do (the gulp task is idempotent).
    [ -f "$f" ] || (cd "$REPO/frend/reporting" && npx gulp e2e-package-javastuff-if-needed) ||
      { echo "!!! agora: could not fill the testground from the package"; return 1; }
    agora_compose_project on || { echo "!!! agora: could not name the e2e's compose project $AGORA_E2E_PROJECT"; return 1; }
    v=$(docker volume ls -q --filter "label=com.docker.compose.project=$AGORA_E2E_PROJECT") ||
      { echo "!!! agora: could not list the volumes of $AGORA_E2E_PROJECT"; return 1; }
    # shellcheck disable=SC2086  # volume names, one word each
    [ -z "$v" ] || docker volume rm $v >/dev/null || { echo "!!! agora: could not remove the e2e's Agora volumes:" $v; return 1; }
    echo "AGORA_E2E_STATE=fresh (compose project $AGORA_E2E_PROJECT, $(wc -w <<< "$v") volume(s) removed)"
  }

  # app_image_current_in_runner <compose folder> <folder under _apps>: in a runner (E2E_RUNNER), the app's images are
  # there and its key record (LOG_DIR/app-images, as app_images_refresh keeps them) is the key of its sources now.
  # Why: asbl/ci/e2e-runners.sh copies this host's images in with docker save | docker load, which keeps the ids but no
  # build cache, so a `docker compose build` there would build every app again (the Agora: about 30 min)
  app_image_current_in_runner() {
    local dir=$1 folder=$2 record key built image
    [ -n "${E2E_RUNNER:-}" ] || return 1
    record="$LOG_DIR/app-images/$(echo "$folder" | tr / +).key"
    key=$(app_sources_key HEAD "$folder")
    [ "$key" != - ] && [ -f "$record" ] && [ "$(head -1 "$record")" = "$key" ] || return 1
    built=$(app_built_images "$dir") || return 1
    for image in $built; do docker image inspect "$image" >/dev/null 2>&1 || return 1; done
  }

  # The owner's e2e chain, unchanged: clean testground -> gulp starts the Spring Boot server from
  # testground/e2e + `ng serve` on 4201 -> Playwright (TEST_ENV=web, or Electron) -> server killed. gulp itself
  # does not return Playwright's exit code, so the verdict is read from the line gulp prints.
  # The release lane starts the apps from the images compose finds on the host, and compose builds only an
  # image that is missing: an image left by an earlier run hides every change to an app's sources (run-all A
  # #25: M110 met a Canvas older than its commit). Building each app here answers from the layer cache in
  # seconds when nothing changed and rebuilds only the changed layers when something did. A failed build
  # stops the run rather than testing an old image.
  app_images_build() {
    local t="$REPO/frend/reporting/testground/e2e/_apps" c folder
    [ -d "$t" ] || (cd "$REPO/frend/reporting" && npx gulp e2e-package-javastuff-if-needed) ||
      { echo "!!! apps: could not fill the testground from the package"; return 1; }
    for c in $(find "$t" -name docker-compose.yml -not -path '*/xx-custom/*' | sort); do
      folder=${c#"$t"/}; folder=${folder%/docker-compose.yml}
      if app_image_current_in_runner "$(dirname "$c")" "$folder"; then
        echo "apps: $folder current in runner $E2E_RUNNER (its key record is its sources' key): not built"; continue
      fi
      echo "apps: building $(basename "$(dirname "$c")") (cached unless its sources changed)"
      (cd "$(dirname "$c")" && timeout 3600 docker compose build -q) ||
        { echo "!!! apps: docker compose build failed for $c"; return 1; }
      # in a runner, the record of what it just built, so its next lane keeps it
      [ -z "${E2E_RUNNER:-}" ] || { mkdir -p "$LOG_DIR/app-images" && app_sources_key HEAD "$folder" > "$LOG_DIR/app-images/$(echo "$folder" | tr / +).key"; }
    done
  }

  e2e_web() {
    local out=/tmp/e2e-web.out code mode=targeted target="${E2E_TARGET:-web}" one_command="" e2e_mode apps agora_images agora_ids
    case "$target" in
      web|electron|docker-server) ;;
      *) echo "!!! E2E_TARGET must be web, electron or docker-server (got '$target')"; return 2 ;;
    esac
    e2e_mode=$(e2e_mode_checked) || return 2
    [ "$e2e_mode" = dev ] || [ "$target" = docker-server ] ||
      { echo "!!! E2E_MODE=$e2e_mode needs E2E_TARGET=docker-server (the shipped zip and image); $target tests the dev tree"; return 2; }
    # read by e2e/utils/paths.ts; docker_server_up adds E2E_PRISTINE_INSTALL_DIR in production-packaged mode
    export E2E_MODE="$e2e_mode"
    if [ "${E2E_SPEC:-}" = light ] && [ -z "${E2E_GREP:-}" ]; then
      # E2E_SPEC=light: the light set (asbl/ci/light-set.txt), as the Docker release's Linux proof runs it on docker-server
      light_set_filters "$target" || return 2
      export E2E_SPEC="$LIGHT_SET_SPEC" E2E_GREP="$LIGHT_SET_GREP"
      mode=light
    elif [ -z "${E2E_SPEC:-}" ] && [ -z "${E2E_GREP:-}" ]; then
      # Full suite minus the two specs that run on their own: auth-authorization-server creates accounts and
      # changes roles (no other spec may find them), let-me-update-migrate-configuration is Electron-only.
      # playwright.config.ts uses E2E_SPEC as testMatch, so no shared file changes.
      export E2E_SPEC='^(?!.*(auth-authorization-server|let-me-update-migrate-configuration)).*\.spec\.ts$'
      mode=full
      # a runner's share of the full set (asbl/ci/e2e-runners.sh): its files, inside the same two exclusions; still full
      if [ -n "${E2E_RUNNER_FILES:-}" ]; then
        export E2E_SPEC="^(?!.*(auth-authorization-server|let-me-update-migrate-configuration))(?=.*(?:$E2E_RUNNER_FILES)).*\.spec\.ts\$"
        echo "E2E_RUNNER=${E2E_RUNNER:-} E2E_RUNNER_FILES='$E2E_RUNNER_FILES'"
      fi
    fi
    # Nothing declares a deployment shape any more: there is one, and every target runs the same secured
    # backend. The web and electron targets start it through the npm scripts, the docker-server target is the
    # shipped image -- what differs is which CALLER the tests use (the Electron shell signs its own requests
    # with the installation key; a browser signs in as burst), and that is the product's own behaviour.
    if [ "$target" = docker-server ]; then
      docker_server_up || return 1
    else
      # The product's startTestEmailServer.sh runs MailHog as a container named "mailhog" by default. On this
      # host another stack may use that name, so the e2e runs use their own container.
      export DATAPALLAS_TEST_EMAIL_SERVER_CONTAINER="${DATAPALLAS_TEST_EMAIL_SERVER_CONTAINER:-dp-e2e-mailhog}"
      e2e_stacks_down || return 1
      (cd frend/reporting && npm run custom:clean-testground) || return 1
      # The loop lane serves the start page from the sources (`agora_from_sources` above). E2E_PACKAGE
      # is what tells the two lanes apart: the task dispatch at the bottom sets it on the loop lane and
      # empties it on the release lane, which proves the image DataPallas ships. A failure here stops
      # the run rather than quietly testing whatever image happens to be on the host. Both lanes give the e2e's
      # Agora its own fresh state (agora_e2e_state), never dp-dev's.
      if [ -n "${E2E_PACKAGE:-}" ]; then { agora_from_sources && agora_e2e_state && agora_images_build; } || return 1
      else { agora_e2e_state && app_images_build; } || return 1; fi
    fi
    # The Agora this run tests. When somebody deletes one of its images meanwhile, the next start takes the published one of
    # this version from Docker Hub without a word (2026-12-26: six tests met it), so the verdict below looks at them again.
    if [ "$target" = docker-server ]; then apps="$DOCKER_SERVER_DIR/_apps"; else apps="$REPO/frend/reporting/testground/e2e/_apps"; fi
    agora_images=$(app_built_images "$apps/flowkraft/agora")
    # shellcheck disable=SC2086  # image names, one word each; none is known where the run is to download them
    agora_ids=$(docker image inspect -f '{{.Id}}' $agora_images 2>/dev/null) || agora_ids=""
    # stuck tests cost tens of minutes, not hours (plan §4 D0); read by e2e/utils/constants.ts,
    # fluent-tester.ts, utils/helpers.ts and playwright.config.ts. Unset outside this script, so
    # Windows and Electron runs outside CI are unchanged. Same values as the Windows lane above, and
    # for the same reason: a cold `docker compose up` builds the image, which outlasts a 15 min wait.
    export E2E_MAX_WAIT_MS="${E2E_MAX_WAIT_MS:-2400000}" E2E_MAX_TEST_MS="${E2E_MAX_TEST_MS:-5400000}" \
      E2E_ACTION_TIMEOUT_MS="${E2E_ACTION_TIMEOUT_MS:-300000}" E2E_CLEAN_STATE_ATTEMPTS="${E2E_CLEAN_STATE_ATTEMPTS:-60}" \
      E2E_FAILFAST="${E2E_FAILFAST:-1}" E2E_START_EVIDENCE_MS="${E2E_START_EVIDENCE_MS:-300000}" \
      E2E_STALL_MS="${E2E_STALL_MS:-600000}" E2E_REPEAT_EACH="${E2E_REPEAT_EACH:-1}" E2E_SLOW_MO="${E2E_SLOW_MO:-0}"
    # every CI run is the same licence-server instance (plan §4 D2 processing-license); read by e2e/utils/helpers.ts
    export E2E_LICENSE_INSTANCE_ID="${E2E_LICENSE_INSTANCE_ID:-dp-ci-linux-e2e}"
    # web runs use the Chromium of Electron's engine, baked into the CI image (asbl/ci/Dockerfile, plan §4 D2);
    # read by e2e/playwright.config.ts. E2E_CHROMIUM_EXECUTABLE=bundled uses Playwright's bundled Chromium instead.
    export E2E_CHROMIUM_EXECUTABLE="${E2E_CHROMIUM_EXECUTABLE:-/opt/chrome-for-testing/chrome-linux64/chrome}"
    [ "$E2E_CHROMIUM_EXECUTABLE" = bundled ] && E2E_CHROMIUM_EXECUTABLE=""
    echo "E2E_CHROMIUM_EXECUTABLE=${E2E_CHROMIUM_EXECUTABLE:-(Playwright bundled)}"
    # Retries and the time limit follow the mode: a targeted run shows each failure as it is; a full run retries
    # a failed test twice (owner, 2026-09-16) and runs to the end of the last file however many tests fail, so
    # one run collects every failure. Read by e2e/playwright.config.ts (retries).
    if [ "$mode" = full ]; then E2E_RETRIES="${E2E_RETRIES:-2}" E2E_TIMEOUT_SECS="${E2E_TIMEOUT_SECS:-259200}"; fi
    export E2E_RETRIES="${E2E_RETRIES:-0}" E2E_TIMEOUT_SECS="${E2E_TIMEOUT_SECS:-72000}"
    # every result with its error, retries and trace paths, next to the run log; read by e2e/playwright.config.ts
    export E2E_JSON_REPORT="${LOG%.log}-playwright.json"
    echo "E2E_SET=$mode"
    echo "E2E_MODE=$E2E_MODE${E2E_PRISTINE_INSTALL_DIR:+ E2E_PRISTINE_INSTALL_DIR=$E2E_PRISTINE_INSTALL_DIR}"
    echo "E2E_RETRIES=$E2E_RETRIES E2E_TIMEOUT_SECS=$E2E_TIMEOUT_SECS E2E_JSON_REPORT=$E2E_JSON_REPORT"
    echo "E2E_CAPS max_wait_ms=$E2E_MAX_WAIT_MS max_test_ms=$E2E_MAX_TEST_MS action_timeout_ms=$E2E_ACTION_TIMEOUT_MS" \
      "clean_state_attempts=$E2E_CLEAN_STATE_ATTEMPTS failfast=$E2E_FAILFAST start_evidence_ms=$E2E_START_EVIDENCE_MS" \
      "stall_ms=$E2E_STALL_MS repeat_each=$E2E_REPEAT_EACH slow_mo=$E2E_SLOW_MO"
    echo "E2E_TARGET=$target"
    echo "E2E_SPEC='${E2E_SPEC:-}'  E2E_GREP='${E2E_GREP:-}'"
    # xvfb-run: playwright.config.ts sets headless:false (headed, like on Windows), so a virtual X display is needed
    if [ "$target" = docker-server ]; then
      # No gulp, no ng serve, no Spring Boot from source: the server under test is the container, and the
      # tests read and write the bundle folder the container has bind-mounted.
      # The dev chain gets the test licence key from package.json's _custom:playwright-tests-web; read it from
      # there too, so both targets use the same key and it is not copied into this script.
      local test_license_key
      test_license_key=$(grep -oP '"_custom:playwright-tests-web":.*?TEST_LICENSE_KEY=\K[0-9a-fA-F]+' frend/reporting/package.json | head -1)
      [ -n "$test_license_key" ] || { echo "!!! docker-server: TEST_LICENSE_KEY not found in frend/reporting/package.json"; docker_server_down; return 1; }
      (cd frend/reporting && TEST_ENV=web RUNNING_IN_E2E=true TEST_LICENSE_KEY="$test_license_key" \
        E2E_BASE_URL="$DOCKER_SERVER_URL" PORTABLE_EXECUTABLE_DIR="$DOCKER_SERVER_DIR" \
        timeout --kill-after=60 "${E2E_TIMEOUT_SECS:-72000}" \
        xvfb-run -a --server-args="-screen 0 1920x1080x24" \
        npx playwright test -c e2e/playwright.config.ts e2e/) 2>&1 | tee "$out"
      # Playwright runs in the foreground here, so its own exit code is the verdict; the dev chain prints
      # the line below through gulp instead.
      echo "Main Playwright process exited with code ${PIPESTATUS[0]}" >> "$out"
      e2e_openapi
      docker_server_down
      if [ -n "${E2E_DOCKER_FROM_URL:-}" ] || [ "${E2E_DOCKER_ONE_COMMAND:-}" = yes ]; then docker_one_command || one_command=FAIL; fi
    else
      (cd frend/reporting && timeout --kill-after=60 "${E2E_TIMEOUT_SECS:-72000}" \
        xvfb-run -a --server-args="-screen 0 1920x1080x24" npx gulp "utils:start-server-and-e2e-$target") 2>&1 | tee "$out"
    fi
    code=$(grep -aoE "Main Playwright process exited with code [0-9]+" "$out" | tail -1 | grep -oE "[0-9]+$")
    echo "--- Playwright result ---"
    grep -aoE "[0-9]+ (passed|failed|flaky|skipped|did not run|interrupted)( \([^)]*\))?" "$out" | tail -6
    echo "Playwright exit code: ${code:-none (Playwright never ran or was killed)}"
    # shellcheck disable=SC2086
    [ -z "$agora_ids" ] || [ "$agora_ids" = "$(docker image inspect -f '{{.Id}}' $agora_images 2>/dev/null)" ] ||
      { echo "!!! agora: its images are not the ones this run started with, so some tests met another Agora"; code=other-agora; }
    echo "E2E_RESULT mode=$mode spec='${E2E_SPEC:-}' grep='${E2E_GREP:-}'" \
      "passed=$(e2e_count passed "$out") failed=$(e2e_count failed "$out") flaky=$(e2e_count flaky "$out")" \
      "skipped=$(e2e_count skipped "$out") didnotrun=$(e2e_count "did not run" "$out") exit=${code:-none} target=$target"
    [ "$code" = "0" ] && [ "$one_command" != FAIL ]
  }

  # springdoc OpenAPI + Swagger UI (J11): while the shipped server is still up at the end of a docker-server run, save its /v3/api-docs as
  # openapi.json and build a static Swagger UI page next to it (swagger-ui-dist from npm, fetched here), in <log>-openapi, which the dp-ci-release-step1-e2e-prerelease
  # job pulls and publishes next to the Playwright report. Never fails the run: a missing document or an npm problem is printed and the run goes on.
  e2e_openapi() {
    local out tmp code files="swagger-ui.css swagger-ui-bundle.js swagger-ui-standalone-preset.js favicon-32x32.png"
    out="${LOG%.log}-openapi"; mkdir -p "$out" || return 0
    code=$(curl -s -m 60 -o "$out/openapi.json" -w '%{http_code}' "$DOCKER_SERVER_URL/v3/api-docs" 2>/dev/null)
    echo "openapi: GET $DOCKER_SERVER_URL/v3/api-docs -> ${code:-no answer}"
    [ "$code" = 200 ] || { echo "openapi: no document saved (the endpoint needs a login, or the server has no springdoc); not gating"; rm -f "$out/openapi.json"; return 0; }
    tmp=$(mktemp -d) &&
    (cd "$tmp" && npm pack swagger-ui-dist@5 --silent >/dev/null && tar xzf swagger-ui-dist-*.tgz && for f in $files; do cp "package/$f" "$out/"; done) ||
      { echo "openapi: could not get swagger-ui-dist from npm; openapi.json is kept without the page"; rm -rf "$tmp"; return 0; }
    rm -rf "$tmp"
    cat > "$out/swagger-initializer.js" <<'JS'
window.onload = function () {
  window.ui = SwaggerUIBundle({ url: 'openapi.json', dom_id: '#swagger-ui', deepLinking: true,
    presets: [SwaggerUIBundle.presets.apis, SwaggerUIStandalonePreset], layout: 'StandaloneLayout' });
};
JS
    cat > "$out/index.html" <<'HTML'
<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>DataPallas API (Swagger UI)</title>
<link rel="stylesheet" href="swagger-ui.css"></head>
<body><div id="swagger-ui"></div>
<script src="swagger-ui-bundle.js"></script><script src="swagger-ui-standalone-preset.js"></script><script src="swagger-initializer.js"></script></body></html>
HTML
    echo "openapi: saved $out/openapi.json and the Swagger UI page"
    return 0
  }

  # E2E_TARGET=docker-server (plan §3 O13, §4 F2a G0): the tests run against the product as it ships — the
  # unpacked datapallas-server-docker.zip plus the flowkraft/datapallas-server image built by the last
  # successful `dp-ci.sh build` on this host. Nothing is built or pulled here: a missing image or zip is a
  # failure, and so is a container running any other image.
  # E2E_DOCKER_FROM_URL=<zip url> (a staged Docker release, by hand): the self-host install from the download instead, as a
  # user does it (datapallas.com/docs/server/self-host): that zip, the image its compose names pulled from the registry
  # (the local tag of that name removed first; the build's <version>-<commit> tag keeps the layers), and the running
  # image must be the one the release pushed (the digest rehearsal.docker-stage recorded for this commit). After the
  # tests, the page's other way in: the image alone, `docker run --rm -p <port>:9090 <image>`, must answer 200.
  DOCKER_SERVER_DIR=""
  DOCKER_SERVER_IMAGE=""
  DOCKER_SERVER_IMAGE_ID=""
  DOCKER_SERVER_URL="http://localhost:9090"
  docker_server_up() {
    local zip="$REPO/asbl/dist/datapallas-server-docker.zip" root="$REPO/frend/reporting/testground/docker-server"
    local f tag image_id running_id i want pull=never

    if [ -n "${E2E_DOCKER_FROM_URL:-}" ]; then
      want=$(bash "$REPO/asbl/ci/release-state.sh" get rehearsal.docker-stage digest 2>/dev/null)
      [ -n "$want" ] || { echo "!!! docker-server: no rehearsal.docker-stage digest recorded for this commit — rehearse the Docker release first"; return 1; }
      zip="$root.zip"; pull=always
      mkdir -p "${root%/*}" && rm -f "$zip" || return 1
      curl -fsSL --max-time 1800 -o "$zip" "$E2E_DOCKER_FROM_URL" ||
        { echo "!!! docker-server: cannot download $E2E_DOCKER_FROM_URL"; return 1; }
      echo "docker-server: downloaded $E2E_DOCKER_FROM_URL (sha256 $(sha256sum "$zip" | cut -c1-16)...), the release image $want"
    elif [ -n "${E2E_KEPT_BUILD:-}" ]; then
      # A re-run between the executions on the image and the zip an execution kept, not the newest build's (kept_build_tag
      # checks them and that they may stand for this commit); then as below: the image's id, the released tag on it.
      tag=$(kept_build_tag "$SHA" "$REPO") || { echo "!!! docker-server: E2E_KEPT_BUILD=$E2E_KEPT_BUILD cannot be used (above)"; return 1; }
      zip="${E2E_KEPT_BUILD%/}/datapallas-server-docker.zip"
      echo "docker-server: the kept image $SERVER_IMAGE_REPO:$tag and $zip (E2E_KEPT_BUILD)"
      image_id=$(docker image inspect "$SERVER_IMAGE_REPO:$tag" --format '{{.Id}}' 2>/dev/null) || return 1
      docker tag "$SERVER_IMAGE_REPO:$tag" "$SERVER_IMAGE_REPO:$(printf '%s' "$tag" | cut -d- -f1)" || return 1
    else
      for f in $(ls -1 "$LOG_DIR"/*-build-*.log 2>/dev/null | sort -r); do
        grep -aq '^PIPELINE_RESULT=SUCCESS' "$f" || continue
        tag=$(grep -aoP '^IMAGE_TAG=\K\S+' "$f" | tail -1)
        [ -n "$tag" ] && { echo "docker-server: image of the newest successful build $(basename "$f") -> $tag"; break; }
      done
      [ -n "${tag:-}" ] || { echo "!!! docker-server: no successful build log with an IMAGE_TAG line — run 'dp-ci.sh build' first"; return 1; }
      # The image must come from the commit under test: the tag is <version>-<commit>. An image from an older
      # build would test old code under this commit's name (nothing is built here, so the only safe answer is no),
      # unless a re-run between the executions (image-and-zips in E2E_REUSE_BUILD) finds that nothing the image ships changed since.
      [ "${tag#*-}" = "$SHA" ] || reuse_build_ok image-and-zips "${tag#*-}" "$SHA" "$REPO" ||
        { echo "!!! docker-server: the image was built from '${tag#*-}', the commit under test is '$SHA' — run 'dp-ci.sh build-if-needed' first"; return 1; }
      image_back_from_file "$SERVER_IMAGE_REPO:$tag" "${E2E_BUILD_IMAGE_FILE:-}"
      image_id=$(docker image inspect "$SERVER_IMAGE_REPO:$tag" --format '{{.Id}}' 2>/dev/null) ||
        { echo "!!! docker-server: image $SERVER_IMAGE_REPO:$tag is not on this host — run 'dp-ci.sh build' first"; return 1; }
      [ -s "$zip" ] || { echo "!!! docker-server: $zip is missing — run 'dp-ci.sh build' first"; return 1; }

      # The bundle's compose pins the released tag, and that is the file customers run: give the locally built
      # image that name here (never pulled: --pull never below, and the id check proves which image runs).
      docker tag "$SERVER_IMAGE_REPO:$tag" "$SERVER_IMAGE_REPO:$(printf '%s' "$tag" | cut -d- -f1)" || return 1
    fi

    rm -rf "$root" && mkdir -p "$root" || return 1
    unzip -q "$zip" -d "$root" || { echo "!!! docker-server: cannot unpack $zip"; return 1; }
    DOCKER_SERVER_DIR="$root/DataPallas"
    [ -f "$DOCKER_SERVER_DIR/docker-compose.yml" ] || { echo "!!! docker-server: $DOCKER_SERVER_DIR/docker-compose.yml missing"; return 1; }
    if [ "${E2E_MODE:-dev}" = production-packaged ]; then
      E2E_PRISTINE_INSTALL_DIR=$(pristine_install_copy "$DOCKER_SERVER_DIR") || return 1
      export E2E_PRISTINE_INSTALL_DIR
    fi
    DOCKER_SERVER_IMAGE=$(cd "$DOCKER_SERVER_DIR" && docker compose config --images | grep "^$SERVER_IMAGE_REPO:" | head -1)
    # a user's machine has no copy of it: compose pulls the release's (--pull always below)
    [ "$pull" = always ] && { docker image rm "$DOCKER_SERVER_IMAGE" >/dev/null 2>&1 || true; }

    # The apps the tests start (next-playground, grails-playground, agora, …) are built by compose from the
    # bundle's _apps sources, and compose reuses an image that already exists: an image left by an earlier run
    # would hide every change to those sources, so an app's images go when its sources changed.
    app_images_refresh "$DOCKER_SERVER_DIR/_apps" "$SHA" || { echo "!!! docker-server: an app's images could not be built (above)"; return 1; }

    # The bundle's other images (mailhog) are ordinary public ones: pull any the host lacks (a docker prune
    # removes them), the DataPallas image never.
    local img
    for img in $(cd "$DOCKER_SERVER_DIR" && docker compose config --images | grep -v "^$SERVER_IMAGE_REPO:"); do
      docker image inspect "$img" >/dev/null 2>&1 || docker pull -q "$img" ||
        { echo "!!! docker-server: cannot pull $img"; return 1; }
    done
    (cd "$DOCKER_SERVER_DIR" && docker compose up -d --pull "$pull") || { echo "!!! docker-server: compose up failed"; docker_server_down; return 1; }

    for i in $(seq 1 60); do
      curl -fsS -o /dev/null -m 5 "$DOCKER_SERVER_URL" && break
      sleep 5
    done
    curl -fsS -o /dev/null -m 5 "$DOCKER_SERVER_URL" || { echo "!!! docker-server: $DOCKER_SERVER_URL did not answer within 5 minutes"; docker_server_down; return 1; }

    running_id=$(docker inspect datapallas-server --format '{{.Image}}' 2>/dev/null)
    if [ -n "${E2E_DOCKER_FROM_URL:-}" ]; then
      case " $(docker image inspect "$running_id" --format '{{join .RepoDigests " "}}' 2>/dev/null) " in
        *" $SERVER_IMAGE_REPO@$want "*) ;;
        *) echo "!!! docker-server: the container runs $DOCKER_SERVER_IMAGE as $running_id, not the release's $SERVER_IMAGE_REPO@$want — aborting"
           docker_server_down; return 1 ;;
      esac
      echo "DOCKER_SERVER_IMAGE=$DOCKER_SERVER_IMAGE $SERVER_IMAGE_REPO@$want (pulled)"
    else
      [ "$running_id" = "$image_id" ] ||
        { echo "!!! docker-server: the container runs image $running_id, the build made $image_id — aborting"; docker_server_down; return 1; }
      echo "DOCKER_SERVER_IMAGE=$SERVER_IMAGE_REPO:$tag $image_id"
    fi
    DOCKER_SERVER_IMAGE_ID="$running_id"
    # The whole server log of the run, next to the run log: clean state empties the bundle's logs between tests,
    # and the last lines printed by docker_server_down do not reach back to a failure hours earlier.
    docker logs -f datapallas-server > "${LOG%.log}-datapallas-server.log" 2>&1 &
    echo "DOCKER_SERVER_LOG=${LOG%.log}-datapallas-server.log"
    echo "DOCKER_SERVER_DIR=$DOCKER_SERVER_DIR"
    # Tools that live inside the installation (the JasperReports legacy CLI, and the CLI in general) run
    # inside the container on this target, the way a customer runs them. Unset for every other target.
    export E2E_DOCKER_SERVER=datapallas-server
    # The dev chain's npm script passes the test licence key to Playwright; this target starts Playwright
    # itself, so it takes the same key from that script — one source of truth. Without it the specs fall back
    # to a dummy key and the licence server answers "Unknown license key".
    export TEST_LICENSE_KEY="${TEST_LICENSE_KEY:-$(grep -aoE 'TEST_LICENSE_KEY=[0-9a-f]+' "$REPO/frend/reporting/package.json" | head -1 | cut -d= -f2)}"
  }

  # Stops the bundle but keeps the folder: its config, logs and output are the evidence of the run.
  # The server's own output lives in the container, and clean state empties the bundle's logs between tests,
  # so the last lines go into the run log before the container is gone — otherwise a failure on this target
  # has no server-side evidence at all.
  docker_server_down() {
    [ -n "$DOCKER_SERVER_DIR" ] || return 0
    echo "--- datapallas-server container log (last 4000 lines) ---"
    docker logs --tail 4000 datapallas-server 2>&1 | sed 's/^/datapallas-server: /' || true
    (cd "$DOCKER_SERVER_DIR" && docker compose down) >/dev/null 2>&1 || true
    # What the server itself started through docker.sock (database starter packs, apps) outlives the bundle when
    # a test could not stop it (a killed run): F2 run 1 left supabase-northwind restarting for days. Compose
    # records the working dir the server passed: the bundle's host folder (--project-directory), or the
    # container's own /app when a call site forgot it.
    local project
    for project in $(docker ps -a --format '{{.Label "com.docker.compose.project"}}|{{.Label "com.docker.compose.project.working_dir"}}' |
                     awk -F'|' -v dir="$DOCKER_SERVER_DIR" '$1 != "" && ($2 ~ /^\/app(\/|$)/ || index($2, dir "/") == 1) {print $1}' |
                     sort -u); do
      echo "docker-server: removing compose project '$project', started by the server and still running"
      docker compose -p "$project" down -v --remove-orphans >/dev/null 2>&1 || true
    done
  }

  # The self-host page's one command, `docker run --rm -p 9090:9090 <image>`: the release's image alone must answer 200
  # within 3 minutes. Run after the bundle is down, on a free local port; stopped (and so removed) after. The image is the
  # one the bundle ran (docker_server_up checked it), by its id and never pulled: after a night this host's image cleanup
  # may have taken its tag, and `docker run <tag>` would pull the public image of that name instead.
  docker_one_command() {
    local port code="" i name=dp-ci-one-command
    for port in $(seq 19090 19190); do (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null || break; done
    image_back_from_file "$DOCKER_SERVER_IMAGE_ID" "${E2E_BUILD_IMAGE_FILE:-}"
    docker image inspect "$DOCKER_SERVER_IMAGE_ID" >/dev/null 2>&1 ||
      { echo "DOCKER_ONE_COMMAND result=FAIL image=$DOCKER_SERVER_IMAGE id=${DOCKER_SERVER_IMAGE_ID:-none} (the image the bundle ran is not on this host any more; never pulled)"; return 1; }
    docker run -d --rm --pull never --name "$name" -p "127.0.0.1:$port:9090" "$DOCKER_SERVER_IMAGE_ID" >/dev/null ||
      { echo "DOCKER_ONE_COMMAND result=FAIL image=$DOCKER_SERVER_IMAGE id=$DOCKER_SERVER_IMAGE_ID (docker run failed)"; return 1; }
    for i in $(seq 1 36); do
      code=$(curl -s -L -o /dev/null -m 5 -w '%{http_code}' "http://127.0.0.1:$port/" 2>/dev/null)
      [ "$code" = 200 ] && break
      sleep 5
    done
    docker stop "$name" >/dev/null 2>&1
    echo "DOCKER_ONE_COMMAND result=$([ "$code" = 200 ] && echo PASS || echo FAIL) image=$DOCKER_SERVER_IMAGE id=$DOCKER_SERVER_IMAGE_ID port=$port http=${code:-none}"
    [ "$code" = 200 ]
  }

  # dp-dev: the owner's everyday web dev chain, unchanged (`npm run custom:start-server-and-ui-web`): gulp compiles
  # and starts the Spring Boot server from testground/e2e (9090), then `ng serve` (4201). ng serve listens on
  # localhost only, so a small TCP forwarder makes it reachable for the reverse proxy on $DEV_PORT. The proxy sends
  # Host/Origin "localhost:4201", which Angular's dev server requires. Nothing in package.json changes.
  # tcp_forward <port> <target port> <host>...: listens on 0.0.0.0:<port> and passes every connection on to
  # <target port> of the first host that takes it, in the order given. Plain TCP, so WebSockets (hot reload) pass too.
  tcp_forward() {
    node -e '
      // pipe() ends the other side gracefully (pending data is flushed); destroy() only on errors,
      // otherwise large responses get cut off (nginx: "upstream prematurely closed connection").
      const net = require("net");
      const [PORT, TARGET, ...HOSTS] = process.argv.slice(1);
      net.createServer((c) => {
        let u = null;
        c.on("error", () => { c.destroy(); if (u) u.destroy(); });
        c.on("close", () => { if (u) u.destroy(); });
        const attempt = (i) => {
          const s = net.connect({ port: Number(TARGET), host: HOSTS[i] });
          let up = false;
          s.on("connect", () => {
            up = true; u = s;
            if (c.destroyed) return s.destroy();
            c.pipe(s); s.pipe(c);
          });
          s.on("error", () => {
            s.destroy();
            if (!up && i + 1 < HOSTS.length) attempt(i + 1); else c.destroy();
          });
        };
        attempt(0);
      }).listen(Number(PORT), "0.0.0.0");
    ' "$@"
  }

  dev_server() {
    # ng serve binds "localhost", which may be ::1 or 127.0.0.1: try both, in that order.
    tcp_forward "$DEV_PORT" 4201 ::1 127.0.0.1 &
    rproxy_rejoin_apps_network &
    # dp-dev is reachable from the internet, and it is secured -- not because anything here says so, but
    # because every DataPallas is. The browser reaching it through ng serve holds no installation key, so it
    # meets the login screen and signs in as a real account, exactly like a browser pointed at a Server.
    # DataPallas.security.enabled=false is the only way to relax that, and nothing reachable should use it.
    # A backend change should cost seconds, not a rebuild. DevTools restarts the context in about two
    # seconds as soon as a class under bkend/server/target/classes changes -- this is what recompiles it.
    # Only in --live: a pinned site is meant to stay exactly where it was pinned.
    # ... and a content change should cost nothing at all: the server serves samples, templates and
    # scripts out of testground/e2e, so a file edited under db-template is mirrored straight onto it.
    if [ "${DEV_MODE:-live}" = live ]; then
      (cd frend/reporting && npm run custom:dev-watch-backend) &
      (cd frend/reporting && npm run custom:dev-watch-content) &
      agora_dev &
    fi
    (cd frend/reporting && npm run custom:start-server-and-ui-web)
  }

  # The reverse proxy reaches the app hosts (dev_app_proxies) by container name on the apps' network, which the
  # launcher joined it to. The nightly backup takes the proxy's compose stack down and up again: the new container is
  # on its own network only, and every app host answered 502 the next morning (2026-12-16). So it is joined again each
  # time it starts, for as long as this dev site runs.
  rproxy_rejoin_apps_network() {
    docker events --filter type=container --filter "container=$RPROXY_CONTAINER" --filter event=start --format '{{.Action}}' |
      while read -r _; do
        docker network connect "$APPS_NETWORK" "$RPROXY_CONTAINER" 2>/dev/null &&
          echo "dp-dev apps: $RPROXY_CONTAINER started again, joined to $APPS_NETWORK again  $(date -u +%Y-%m-%dT%H:%M:%SZ)"
      done
  }

  # The reverse proxy reaches the Agora's pages (dp-dev-8440, -8442, -7880: dev_app_proxies) by container name. The three
  # services it reaches also join the proxy's network, as this host's other apps do in their own compose files: compose
  # puts them on it at every start (this one, the UI's Start), however often the proxy is replaced (the nightly backup
  # recreates it, and the Agora gave 502 on 2026-12-16). Only the testground's copy of the compose file is changed: the
  # product's file never names this host's network, and an e2e run starts from a fresh testground.
  agora_join_rproxy_network() {
    python3 - "$REPO/frend/reporting/testground/e2e/_apps/flowkraft/agora/docker-compose.yml" "$DEV_NETWORK" <<'AGORANET'
import re, sys
f, net = sys.argv[1:3]
s = open(f, newline='').read()
decl = "  # dp-dev only (dp-ci.sh agora_join_rproxy_network): the reverse proxy's network\n  %s:\n    external: true\n" % net
if decl in s:
    sys.exit(0)  # done by an earlier start on the same testground
nets = "    networks:\n      - agora-network\n      - default\n"
for svc in ("datapallas-agora-fe", "datapallas-agora-cs", "datapallas-agora-lk"):
    head = "\n  %s:\n" % svc
    if head not in s:
        sys.exit("!!! agora: no service %s in %s" % (svc, f))
    i = s.index(head)
    m = re.compile(r"\n  [a-z0-9-]+:\n").search(s, i + 1)
    j = m.start() if m else len(s)
    if s[i:j].count(nets) != 1:
        sys.exit("!!! agora: %s does not list its networks as expected in %s" % (svc, f))
    s = s[:i] + s[i:j].replace(nets, nets + "      - %s\n" % net) + s[j:]
own = "\n  agora-network:\n    driver: bridge\n"
if s.count(own) != 1:
    sys.exit("!!! agora: the networks of %s are not as expected" % f)
s = s.replace(own, own + decl)
open(f, "w", newline='').write(s)
AGORANET
  }

  # The Agora of dp-dev: the app's own container, datapallas-agora-fe, running `next dev` from the sources of this
  # checkout (agora_from_sources above), so it hot-reloads like the rest of the UI AND is wired as an installation's is:
  # its compose service mounts Letta Code's token, the key-proxy's files, Letta Code's data and the voice keys. (It was
  # `next dev` inside this container, which had none of them, so every agent showed "not on Letta Code yet".)
  # The route stays $DEV_CONTAINER:$AGORA_PORT: tcp_forward passes it on to the container.
  # It runs as the hub's user, uid 1001, with next dev's output in the sources' .next, as the e2e loop lane does
  # (agora_from_sources). node_modules comes from the image just built: the old container's anonymous volume goes
  # with it (compose rm -v), or it would outlive a package.json change.
  # The Agora's containers have fixed names, one set per host, and they belong to dp-dev: a private dev site
  # (DP_DEV_CONTAINER) keeps `next dev` in its own container (agora_next_dev), as before.
  # Packaging still builds the hub the production way; this is only the dev lane. Never fatal: a dev server
  # without the Agora is still a usable dev server.
  agora_dev() {
    [ "$DEV_CONTAINER" = datapallas-dev ] || { agora_next_dev; return 0; }
    local u="$REPO/asbl/src/main/external-resources/db-template/_apps/flowkraft/agora/ui-startpage"
    local t="$REPO/frend/reporting/testground/e2e/_apps/flowkraft/agora"
    agora_from_sources || { echo "agora: not started"; return 0; }
    agora_join_rproxy_network || echo "agora: its pages are on the apps' network only, reached while the reverse proxy is on it"
    # Started from here, so DP_API_URL is this container's (its own name: see dev_app_proxies)
    (cd "$t" && docker compose rm -sfv datapallas-agora-fe >/dev/null 2>&1; docker compose up -d datapallas-agora-fe) ||
      { echo "agora: docker compose up datapallas-agora-fe failed, not started"; return 0; }
    # This lane starts the fe with its depends_on (all but code-server at once, as by hand); DataPallas's own start starts the fe
    # alone and the rest after it, in the background (AgoraBackgroundSetup). code-server comes after the fe here too
    (cd "$t" && docker compose up -d datapallas-agora-cs >/dev/null 2>&1 || echo "agora: docker compose up datapallas-agora-cs failed") &
    tcp_forward "$AGORA_PORT" 3000 datapallas-agora-fe &
    echo "agora: datapallas-agora-fe runs next dev from $u, at $AGORA_URL"
  }

  # A private dev site's Agora: `next dev` in its own container, on port $AGORA_PORT. It has no Letta Code token
  # and no key-proxy, so its agents do not answer; the pages and the Canvas work.
  agora_next_dev() {
    local d="$REPO/asbl/src/main/external-resources/db-template/_apps/flowkraft/agora/ui-startpage"
    [ -d "$d" ] || { echo "agora: no sources at $d, next dev not started"; return 0; }
    cd "$d" || return 0
    # better-sqlite3 has no prebuilt binary for this image and compiles here; the tools image carries
    # make/g++/python3 for exactly that.
    npm install --legacy-peer-deps --no-package-lock ||
      { echo "agora: npm install failed, next dev not started"; return 0; }
    # Where the DataPallas backend is, as seen from HERE. The shipped default names
    # host.docker.internal, which is what a container started by an installation needs; this dev
    # server runs in the same container as the backend, and that name resolves to nothing here, so
    # Explore Data would not load a single table.
    export DP_API_URL="${DP_API_URL:-http://localhost:9090/api}"
    # Reachable from outside this container, which is what the route needs (next dev would otherwise
    # be free to listen on the loopback only). The port stays the one package.json asks for.
    export HOSTNAME=0.0.0.0
    # Opened at the dev site's address, not localhost: next dev has to accept it (agora_dev_origins)
    AGORA_ALLOWED_DEV_ORIGINS="$(agora_dev_origins)"
    export AGORA_ALLOWED_DEV_ORIGINS
    # The SQLite file the start page keeps its own state in: the production image is built with the
    # schema already pushed, a dev run has to push it once. Idempotent, under a second afterwards.
    npm run db:push >/dev/null 2>&1 || echo "agora: db:push failed, the start page may have no state of its own"
    echo "agora: next dev on port $AGORA_PORT, at $AGORA_URL"
    npm run dev
  }

  # agora_images: the Agora's prebuilt images (flowkraft/datapallas-agora:<version>-<short>), built once per build from
  # the docker bundle's agora (the files datapallas-server-docker.zip ships), from the layer cache when nothing changed,
  # and the record of their sources (LOG_DIR/app-images, as app_images_refresh keeps it): the release's proofs then run
  # these very images, and the release keeps and pushes them (asbl/ci/release-agora-images.sh)
  agora_images() {
    local d=asbl/target/package/verified-docker/DataPallas/_apps/flowkraft/agora folder=flowkraft/agora
    [ -f "$d/docker-compose.yml" ] || { echo "!!! agora: $d/docker-compose.yml is missing (assemble)"; return 1; }
    app_pinned_images_build "$d" "the build of $SHA" all "$([ "${RELEASE_CLEAN_BUILD:-}" = yes ] && echo clean)" || return 1
    mkdir -p "$LOG_DIR/app-images" && app_sources_key HEAD "$folder" > "$LOG_DIR/app-images/$(echo "$folder" | tr / +).key"
    echo "AGORA_IMAGES $(app_built_images "$d" pinned | cut -d' ' -f2 | tr '\n' ' ')"
  }

  # A unique tag per build, so a publish can name exactly this image (DockerAssembler re-points
  # :<version> and :latest on every build).
  tag_image() {
    docker tag "$SERVER_IMAGE_REPO:$VERSION" "$SERVER_IMAGE_REPO:$VERSION-$SHA" || return 1
    echo "IMAGE_TAG=$VERSION-$SHA"
  }

  # Trivy (J15): scans the image tag_image has just tagged. Report only: JSON for Jenkins (<log>-trivy/trivy.json, pulled by the jobs dp-ci-release-step1-e2e-prerelease and dp-ci-release-step2-release-docker)
  # plus the HIGH/CRITICAL table in this log. Never fails the build (a scan or database-download problem is printed and the run goes on).
  trivy_scan() {
    local out img="$SERVER_IMAGE_REPO:$VERSION-$SHA"
    out="${LOG%.log}-trivy"; mkdir -p "$out" || return 0
    trivy image --quiet --severity HIGH,CRITICAL --format json --output "$out/trivy.json" "$img" ||
      echo "trivy: JSON scan of $img failed (not gating)"
    trivy image --quiet --severity HIGH,CRITICAL --format table "$img" ||
      echo "trivy: table scan of $img failed (not gating)"
    return 0
  }

  # The CI cleans up after itself: once a build succeeded, older builds' images (about 2 GB each) go, whatever this
  # host's nightly cleanup takes or leaves.
  # Kept: the newest build's, any a container uses (running or stopped), and the one an execution of steps 2 and 3 still
  # needs (its linux part saved it as .incoming-datapallas-server-image.tar beside .docker-proven, until its keep takes
  # the file). A kept build stays as a file in its release-artifacts folder and is loaded back from there when needed.
  # Never fails the build.
  old_server_images_drop() {
    local newest used live f id refs
    newest=$(docker image inspect "$SERVER_IMAGE_REPO:$VERSION-$SHA" --format '{{.Id}}' 2>/dev/null) || return 0
    used=$(docker ps -aq | xargs -r docker inspect --format '{{.Image}}' 2>/dev/null)
    live=$(for f in "${RELEASE_ARTIFACTS_DIR:-$LOG_DIR/release-artifacts}"/*/.incoming-datapallas-server-image.tar; do
             [ -e "$f" ] && sed -n 's/^image_id=//p' "${f%/*}/.docker-proven" 2>/dev/null; done)
    for id in $(docker images "$SERVER_IMAGE_REPO" --no-trunc --format '{{.ID}}' | sort -u); do
      [ "$id" = "$newest" ] && continue
      if grep -qxF "$id" <<< "$used"; then echo "SERVER_IMAGE_KEPT=$id (a container uses it)"; continue; fi
      if grep -qxF "$id" <<< "$live"; then echo "SERVER_IMAGE_KEPT=$id (an execution's part still needs it)"; continue; fi
      # by each tag (by its id, an image with several tags is refused); a digest-only image (pulled by digest) by its id
      refs=$(docker images "$SERVER_IMAGE_REPO" --no-trunc --format '{{.ID}} {{.Repository}}:{{.Tag}}' |
             awk -v id="$id" '$1 == id {print ($2 ~ /:<none>$/ ? id : $2)}' | sort -u)
      # shellcheck disable=SC2086
      if docker rmi $refs >/dev/null 2>&1; then echo "SERVER_IMAGE_REMOVED=$id ($(echo $refs))"
      else echo "SERVER_IMAGE_KEPT=$id (docker rmi refused)"; fi
    done
    return 0
  }

  # --- publish (plan §4 B1/B2): summary -> refuse/dry-run -> [--reset] .env + compose up -> smoke -> rollback on failure
  # Every step on the site goes through on_target, so a local site and one on another host run the same code.
  on_target() {
    if [ "$TARGET_HOST" = local ]; then
      bash -c "$1"
    else
      ssh -o BatchMode=yes -o ConnectTimeout=20 "$TARGET_HOST" "$1"
    fi
  }
  q() { printf '%q' "$1"; }

  publish_summary() {
    local tag="${PUBLISH_TAG:-}" commit dirty=no e2e running
    PUBLISH_IMAGE="$SERVER_IMAGE_REPO:$tag"
    docker image inspect "$PUBLISH_IMAGE" >/dev/null 2>&1 || { echo "!!! image $PUBLISH_IMAGE does not exist on this host"; return 1; }
    commit="${tag#*-}"                      # <version>-<commit>[-dirty]
    [ "$commit" != "$tag" ] || commit="unknown (tag is not <version>-<commit>)"
    case "$commit" in *-dirty) dirty=yes ;; esac
    e2e=$(for f in $(ls -1 "$LOG_DIR"/*-e2e-"$commit".log 2>/dev/null | sort); do grep -a '^E2E_RESULT mode=full' "$f"; done | tail -1)
    running=$(on_target "docker inspect -f '{{.Config.Image}} (image id {{.Image}})' $(q "$TARGET_APP") 2>/dev/null") ||
      running="nothing (no container $TARGET_APP)"
    echo "PUBLISH target:   ${TARGET_URL:-(no public URL)}  host=$TARGET_HOST  app=$TARGET_APP  compose=$TARGET_COMPOSE_DIR  data=$TARGET_DATA_DIR"
    echo "PUBLISH image:    $PUBLISH_IMAGE  id=$(docker image inspect -f '{{.Id}}' "$PUBLISH_IMAGE" | cut -c8-19)  created=$(docker image inspect -f '{{.Created}}' "$PUBLISH_IMAGE")"
    echo "PUBLISH commit:   $commit  dirty=$dirty$([ "$dirty" = yes ] && echo ' (= uncommitted changes on top of that commit)')"
    echo "PUBLISH full e2e: ${e2e:-no full e2e run for this commit}"
    echo "PUBLISH runs now: $running"
    [ "${PUBLISH_RESET:-0}" = 1 ] && echo "PUBLISH --reset:  the data folder $TARGET_DATA_DIR will be wiped and seeded again"
    if [ "$dirty" = yes ] && [ "${FORCE:-0}" != 1 ]; then
      echo "!!! refusing to publish a -dirty image (built from uncommitted changes): commit + build first, or FORCE=1"
      return 1
    fi
  }

  # --reset: the site starts again from the image defaults (everything visitors created is gone)
  publish_wipe_data() {
    case "$TARGET_DATA_DIR" in
      *..*|*" "*) echo "!!! refusing to wipe TARGET_DATA_DIR=$TARGET_DATA_DIR (.. or spaces in the path)"; return 1 ;;
      /*/*/*) ;;
      *) echo "!!! refusing to wipe TARGET_DATA_DIR=$TARGET_DATA_DIR (must be an absolute path at least 3 levels deep)"; return 1 ;;
    esac
    echo "--reset: stopping the site and wiping $TARGET_DATA_DIR"
    on_target "docker compose -f $(q "$TARGET_COMPOSE_DIR/docker-compose.yml") down && mkdir -p $(q "$TARGET_DATA_DIR") && find $(q "$TARGET_DATA_DIR") -mindepth 1 -delete"
  }

  publish_deploy() {
    local envf="$TARGET_COMPOSE_DIR/.env" compose="$TARGET_COMPOSE_DIR/docker-compose.yml" pkg=asbl/target/package/verified-docker/DataPallas
    PUBLISH_PREVIOUS_ENV="$TARGET_COMPOSE_DIR/.env.before-publish"
    if [ "$TARGET_HOST" != local ] && ! on_target "docker image inspect $(q "$PUBLISH_IMAGE") >/dev/null 2>&1"; then
      echo "copying $PUBLISH_IMAGE to $TARGET_HOST (docker save | ssh docker load) ..."
      docker save "$PUBLISH_IMAGE" | on_target "docker load" || return 1
    fi
    on_target "if [ -f $(q "$envf") ]; then cp -p $(q "$envf") $(q "$PUBLISH_PREVIOUS_ENV"); else : > $(q "$PUBLISH_PREVIOUS_ENV"); fi" || return 1
    echo "saved the current .env as $PUBLISH_PREVIOUS_ENV"
    if [ "${PUBLISH_RESET:-0}" = 1 ]; then
      publish_wipe_data || return 1
    fi
    if [ -z "$(on_target "mkdir -p $(q "$TARGET_DATA_DIR") && ls -A $(q "$TARGET_DATA_DIR") | head -1")" ]; then
      [ -d "$pkg" ] || { echo "!!! $pkg (from a build) is needed to seed $TARGET_DATA_DIR"; return 1; }
      echo "empty data folder: seeding $TARGET_DATA_DIR from $pkg"
      tar -C "$pkg" --exclude=./docker-compose.yml --exclude=./README.md -cf - . | on_target "tar -C $(q "$TARGET_DATA_DIR") -xpf -" || return 1
    fi
    on_target "{ grep -v '^DATAPALLAS_IMAGE=' $(q "$PUBLISH_PREVIOUS_ENV"); echo DATAPALLAS_IMAGE=$(q "$PUBLISH_IMAGE"); } > $(q "$envf.new") && mv $(q "$envf.new") $(q "$envf")" || return 1
    echo "wrote $envf: DATAPALLAS_IMAGE=$PUBLISH_IMAGE"
    on_target "docker compose -f $(q "$compose") up -d"
  }

  publish_smoke() {
    local deadline=$(( $(date +%s) + ${SMOKE_TIMEOUT_SECS:-300} )) code=""
    while [ "$(date +%s)" -lt "$deadline" ]; do
      code=$(on_target "docker exec $(q "$TARGET_APP") curl -s -o /dev/null -m 10 -w '%{http_code}' http://localhost:9090/" 2>/dev/null)
      [ "$code" = 200 ] && break
      sleep 5
    done
    echo "smoke: http://localhost:9090/ inside $TARGET_APP -> ${code:-no answer} (expected 200)"
    [ "$code" = 200 ] || return 1
    if [ -n "${TARGET_URL:-}" ]; then
      code=$(curl -s -o /dev/null -m 20 -w '%{http_code}' "$TARGET_URL")
      echo "smoke: $TARGET_URL -> $code (expected 302 = login redirect)"
      [ "$code" = 302 ] || return 1
    fi
  }

  publish_rollback() {
    local compose="$TARGET_COMPOSE_DIR/docker-compose.yml" prev
    prev=$(on_target "sed -n 's/^DATAPALLAS_IMAGE=//p' $(q "$PUBLISH_PREVIOUS_ENV")" 2>/dev/null)
    echo "!!! publish failed: rolling back"
    on_target "cp -p $(q "$PUBLISH_PREVIOUS_ENV") $(q "$TARGET_COMPOSE_DIR/.env")"
    if [ -n "$prev" ] && on_target "docker image inspect $(q "$prev") >/dev/null 2>&1"; then
      echo "rollback: back to $prev"
      on_target "docker compose -f $(q "$compose") up -d"
    else
      echo "rollback: no previous image (${prev:-none}): docker compose down"
      on_target "docker compose -f $(q "$compose") down"
    fi
  }

  # A site that frames the instance (demo.datapallas.com -> datapallas.com) needs three share links on it and the tour button on its
  # Country Sales page; both are gone after --reset, and the website must be told the new tokens (asbl/ci/demo-links.sh does all of it).
  # Never fails the publish: the site IS published at this point, and rolling back would not help; it says what to run instead.
  publish_provision() {
    [ -n "${PUBLISH_SETTINGS_FILE:-}" ] && grep -q '^DEMO_SITE_ENV=' "$PUBLISH_SETTINGS_FILE" || return 0
    local out rc
    echo ""
    echo "provisioning the website feed (asbl/ci/demo-links.sh --target $PUBLISH_SETTINGS_FILE)"
    out=$(DEMO_LINKS_WAIT_SECS=${DEMO_LINKS_WAIT_SECS:-600} bash "$REPO/asbl/ci/demo-links.sh" --target "$PUBLISH_SETTINGS_FILE" 2>&1); rc=$?
    printf '%s\n' "$out"
    if [ "$rc" -eq 0 ]; then
      echo "PUBLISH_PROVISION ok"
    else
      echo "!!! the site is published, but its website feed is NOT set up: after the cause is fixed, run"
      echo "!!!   bash asbl/ci/demo-links.sh --target $PUBLISH_SETTINGS_FILE"
      echo "PUBLISH_PROVISION failed"
    fi
    return 0
  }

  publish_apply() {
    publish_deploy && publish_smoke && { publish_provision; return 0; }
    publish_rollback
    return 1
  }

  # ---- quality: Argus (argus/README.md), DataPallas's quality page: the unit tests, the API contracts, every quality tool ----
  # Argus's own command runs them one after the other in this container (JDK, Maven, Node, Python), never gating: a tool
  # that fails is recorded on the page and the run goes on. The page: argus/target/argus-report/index.html (open it by
  # double-click, or with `npm run serve` in argus/). Its last line: ARGUS_RESULT parts=N ok=N failed=N
  # <tool>/<part>=<ok|rcN>[:<count>] ... exit=0; Argus exits 1 only when its page could not be written.
  # npm ci in both folders first: the page uses the contracts report's code (argus/api-contracts/report/). ARGUS_ARGS:
  # the launcher's arguments after `quality`, given to `npm run all` as they are (Argus checks the step names).
  argus_all() {
    local args=()
    read -r -a args <<< "${ARGUS_ARGS:-}"
    (cd argus/api-contracts && npm ci) && (cd argus && npm ci && npm run all -- "${args[@]}")
  }

  echo "PIPELINE_START $(date -u +%Y-%m-%dT%H:%M:%SZ)  task=$TASK  commit=$SHA  version=$VERSION"
  case "$TASK" in
    publish-*)
      step 1 publish_summary
      if [ "${DRY_RUN:-0}" = 1 ]; then
        echo "DRY_RUN=1: nothing changed"
      else
        step 2 publish_apply
      fi
      echo ""
      echo "PIPELINE_RESULT=SUCCESS  $(date -u +%Y-%m-%dT%H:%M:%SZ)"
      exit 0
      ;;
  esac
  step 1 maven_setup
  if [ "$TASK" = "quality" ]; then
    step 2 argus_all
    echo ""
    echo "PIPELINE_RESULT=SUCCESS  $(date -u +%Y-%m-%dT%H:%M:%SZ)"
    exit 0
  fi
  if [ "$TASK" = "junit" ]; then
    step 2 junit_tests
    echo ""
    echo "PIPELINE_RESULT=SUCCESS  $(date -u +%Y-%m-%dT%H:%M:%SZ)"
    exit 0
  fi
  step 2 npm_install
  if [ "$TASK" = "dev" ]; then
    step 3 dev_server
    exit 0
  fi
  if [ "$TASK" = "e2e" ]; then
    step 3 prepare_package
    step 4 e2e_web
    echo ""
    echo "PIPELINE_RESULT=SUCCESS  $(date -u +%Y-%m-%dT%H:%M:%SZ)"
    exit 0
  fi
  step 3 mvn_build
  step 4 assemble
  package_stamp
  step 5 tag_image
  step 6 trivy_scan
  step 7 old_server_images_drop
  step 8 agora_images
  [ "${RELEASE_CLEAN_BUILD:-}" != yes ] ||
    echo "BUILD_CLEAN=yes (a release's build: the server image's base images pulled, built with --no-cache; the Agora's images with --pull --no-cache)"
  echo ""
  echo "PIPELINE_RESULT=SUCCESS  $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  exit 0
fi

# -----------------------------------------------------------------------------
# LAUNCHER (on the host)
# -----------------------------------------------------------------------------
TASK="${1:-}"
# e2e-loop = the fix-and-retry loop: the same run as e2e, targeted, web or electron-linux, never a package rebuild (job dp-ci-e2e-nightly-or-by-hand, by hand).
# e2e = the real e2e, the release check (job dp-ci-release-step1-e2e-prerelease): E2E_PACKAGE does not apply to it, so a stray value in the environment
# cannot skip the package rule.
[ "$TASK" = e2e-dev ] && { echo "FAIL  e2e-dev is now e2e-loop (Jenkins job dp-ci-e2e-nightly-or-by-hand, by hand)"; exit 2; }
if [ "$TASK" = e2e-loop ]; then
  if [ -z "${E2E_SPEC:-}" ] && [ -z "${E2E_GREP:-}" ]; then echo "FAIL  e2e-loop runs one spec file: set E2E_SPEC (e.g. /variables\.spec\.ts\$) or E2E_GREP. The full suite is the real e2e (dp-ci.sh e2e)."; exit 2; fi
  E2E_PACKAGE="${E2E_PACKAGE:-package-reuse-as-is}"
  case "$E2E_PACKAGE" in
    package-reuse-as-is|package-rsync-simple-file-changes|package-repackage) ;;
    reuse)   echo "FAIL  E2E_PACKAGE=reuse is gone: use package-reuse-as-is"; exit 2 ;;
    content) echo "FAIL  E2E_PACKAGE=content is gone: use package-repackage"; exit 2 ;;
    *) echo "FAIL  E2E_PACKAGE must be package-reuse-as-is, package-rsync-simple-file-changes or package-repackage (got '$E2E_PACKAGE')"; exit 2 ;;
  esac
  E2E_TARGET="${E2E_TARGET:-web}"
  case "$E2E_TARGET" in web|electron) ;; electron-linux) E2E_TARGET=electron ;; *) echo "FAIL  e2e-loop runs on web or electron-linux (got '$E2E_TARGET'); docker-server and the Windows VM are release checks: dp-ci.sh e2e"; exit 2 ;; esac
  export E2E_TARGET
  TASK=e2e
elif [ "$TASK" = e2e ]; then
  E2E_PACKAGE=""
fi
case "$TASK" in
  build|build-if-needed|e2e|junit|sql-databases|quality|dev|win|prereq|light-set|publish-demo-datapallas.com) ;;
  # release: reserved for the real software release (plan §3 O7)
  *) echo "usage: $0 build|build-if-needed|e2e|e2e-loop|junit|sql-databases [<database>...]|quality [--without <step>] [<step>...]|dev|win <check|ssh|ps|run|poll|stop|e2e|docker-e2e|server-e2e|release|sync|prepare|prereq>|prereq <check...>|light-set [<lane>...]|publish-demo-datapallas.com <TAG> [--reset]"; exit 2 ;;
esac

# quality [--without <step>] [<step>...]: given to Argus's `npm run all` in the container as they are (Argus checks the
# step names); only words reach it, nothing the shell would read
ARGUS_ARGS=""
if [ "$TASK" = quality ]; then
  for a in "${@:2}"; do
    [[ "$a" =~ ^(--without|[a-z][a-z-]*)$ ]] || { echo "FAIL  quality takes step names and --without <step> (got '$a'): argus/README.md"; exit 2; }
  done
  ARGUS_ARGS="${*:2}"
fi

# light-set [<lane>...]: the light set each lane runs (asbl/ci/light-set.txt), printed; nothing started
if [ "$TASK" = light-set ]; then
  shift
  [ "$#" -gt 0 ] || set -- docker-server windows-vm-docker windows-vm-server windows-vm-electron
  for lane in "$@"; do light_set_print "$lane" || exit 2; done
  exit 0
fi

# prereq <check...>: only the checks asked for, nothing started (a caller checks before its own slow part; see prereq)
if [ "$TASK" = prereq ]; then
  [ "$#" -gt 1 ] || { echo "usage: $0 prereq <check...>   (docker, vm, vm-docker, vm-java, vm-mvn, vm-free, publish-target <task>)"; exit 2; }
  shift; prereq "$@"; exit $?
fi

# An e2e tests the newest pushed code, whichever lane runs it: put this host's checkout on origin/main first (the
# Windows lane does the same on the VM, win_sync_repo). Strictly a fast-forward; changes to tracked files, or a history
# that cannot fast-forward, stop the run and change nothing. Commits not pushed yet are tested as they are (and said so).
# RELEASE_PIN=<commit> (an execution of steps 2 and 3 pinned by asbl/ci/jenkins/release-orchestrator.sh): the checkout goes to
# that commit instead, by the same fast-forward, and must then be exactly on it; every part of the execution builds and tests
# it while main moves. No fetch when the commit is here already: the two tracks start their parts at the same moment.
sync_host_repo() {
  local dirty ahead="" pin
  if [ -n "${RELEASE_PIN:-}" ]; then
    git cat-file -e "$RELEASE_PIN^{commit}" 2>/dev/null || git fetch -q origin ||
      { echo "FAIL  could not fetch origin for the pinned commit $RELEASE_PIN." >&2; return 2; }
    pin=$(git rev-parse --verify -q "$RELEASE_PIN^{commit}") || { echo "FAIL  no commit $RELEASE_PIN (RELEASE_PIN)." >&2; return 2; }
  else
    git fetch -q origin || { echo "FAIL  could not fetch origin - not running on code of unknown age." >&2; return 2; }
  fi
  dirty=$(git status --porcelain --untracked-files=no)
  [ -z "$dirty" ] || { echo "FAIL  this checkout has local changes to tracked files; nothing was touched:" >&2
    printf '%s\n' "$dirty" | head -10 >&2; return 2; }
  if [ -n "${pin:-}" ]; then
    git merge -q --ff-only "$pin" >/dev/null 2>&1
    [ "$(git rev-parse HEAD)" = "$pin" ] ||
      { echo "FAIL  this checkout is at $(git rev-parse --short HEAD), the execution is pinned to ${pin:0:8}: a checkout past the pin, or off its history, is never moved back; nothing was changed." >&2; return 2; }
    echo "PINNED  this checkout on ${pin:0:8} (RELEASE_PIN), whatever origin/main is now" >&2
    return 0
  fi
  git merge -q --ff-only origin/main >/dev/null 2>&1 ||
    ahead=$(git rev-list --count origin/main..HEAD)
  if [ -n "$ahead" ]; then
    [ "$(git rev-list --count HEAD..origin/main)" = 0 ] ||
      { echo "FAIL  this checkout and origin/main have diverged; nothing was changed." >&2; return 2; }
    echo "WARN  $ahead commit(s) here are not pushed; testing them as they are." >&2
  fi
  return 0
}
# The Windows lane runs here on the host, before any container exists: it only talks to the VM over
# SSH. It deliberately skips the "one dp-ci run at a time" interlock below - reading the VM's state
# is safe while a Linux run is going, and W6-W9 will take the interlock themselves when they need it.
if [ "$TASK" = "win" ]; then
  case "${2:-}" in
    check) win_check; exit $? ;;
    ssh)   shift 2; win_ssh "$@"; exit $? ;;
    ps)    win_ps; exit $? ;;
    run)   shift 2; win_run "$@"; exit $? ;;
    poll)  shift 2; win_run_poll "$@"; exit $? ;;
    stop)  shift 2; win_run_stop "$@"; exit $? ;;
    # mark_run: a lane that stops early still closes its open STEP line, with its exit code
    e2e)   shift 2; mark_run win_e2e "$@"; exit $? ;;
    docker-e2e) mark_run win_docker_e2e; exit $? ;;
    server-e2e) mark_run win_server_e2e; exit $? ;;
    release) mark_run win_release; exit $? ;;
    robot) mark_run win_robot_rerun; exit $? ;;   # release-rerun.sh run robot (through win-e2e.sh robot): the Robot UAT again on a kept pack
    stage-upload) shift 2; win_stage_upload "$@"; exit $? ;;   # release-publish.sh stage-files: the VM's upload (stdin: the remote's fields)
    put-dist) shift 2; win_put_dist "$@"; exit $? ;;
    rclone-ensure) shift 2; win_rclone_ensure "$@"; exit $? ;;   # release-publish.sh upload-kept: the VM's rclone for its upload   # release-publish.sh upload-kept: the kept zips back in the VM's asbl\dist
    sync)  win_sync_repo; exit $? ;;
    prepare) win_sync_repo && win_prepare_package; exit $? ;;
    # one e2e package per pin, from the pack (a round with more VMs): see win_package_from_pack and win_package_pull
    package) win_package_from_pack; exit $? ;;
    package-pull) shift 2; win_package_pull "$@"; exit $? ;;
    package-ready) shift 2; win_package_ready "$@"; exit 0 ;;
    package-archive) shift 2; win_package_archive_by_hand "$@"; exit $? ;;
    package-put) shift 2; win_package_put "$@"; exit $? ;;
    ready) shift 2; win_vm_ready "$@"; exit $? ;;
    prereq) shift 2; win_prereq "$@"; exit $? ;;
    *)     echo "usage: $0 win check | $0 win ssh <words...> | $0 win ps < script.ps1"
           echo "       $0 win run <step> <windows-working-dir> <command...>   (runs on the desktop, waits)"
           echo "       $0 win poll <step> [offset] | $0 win stop <step>"
           echo "       $0 win sync         (fast-forward the VM's checkout to origin/main; win e2e does this first)"
           echo "       $0 win prepare      (sync, then rebuild the VM's package when it is not from the VM's commit; win e2e does this too)"
           echo "       $0 win package      (a release round with more VMs: sync, then the pack's copy of the e2e package, WIN_PACKAGE_ARCHIVE; else the VM's own prepare)"
           echo "       $0 win package-pull <archive> <commit> <ticks> | package-ready <commit> <ticks> | package-archive <archive> | package-put <archive>"
           echo "                           (the pack's e2e package: made on the pack's VM once its NoExeAssembler finished | one look | by hand: archived | put on the VM)"
           echo "       $0 win ready [docker]   (the VM made ready for a run, as every Windows run starts: Docker Desktop restarted when it does not answer, its disk file shrunk, WSL crash dumps off, Windows' boot optimization off, room on C:)"
           echo "       $0 win prereq e2e|docker-e2e|server-e2e|release   (what that lane needs, checked in seconds: the VM over SSH, its Docker Desktop, Java and Maven, no other Windows run)"
           echo "       $0 win e2e          (Electron e2e on the desktop; E2E_SPEC=light = the light set; other E2E_SPEC/E2E_GREP = targeted)"
           echo "       $0 win docker-e2e   (DataPallas Server in Docker Desktop, installed as the self-host page says; a light set by default)"
           echo "       $0 win server-e2e   (DataPallas Server on the VM's Java 17, installed as the installation page says; the same light set)"
           echo "       $0 win release      (the Windows release: pack-datapallas.bat and the zips kept, the electron light set, the Robot UAT on the pack's zips, then staged; MODE=upload: the kept zips uploaded)"
           echo "       $0 win robot        (between the executions: RELEASE_KEPT=<artifacts folder> its pack back in asbl\\dist, then the Robot UAT, ROBOT_TEST=<name> only that test; REBUILD_PACK=yes packs first)"
           echo "       $0 win stage-upload [--print] <bucket path> <name>:<sha256>...   (the VM uploads asbl\\dist files; stdin: the rclone remote's FIELD=value lines; release-publish.sh stage-files runs it)"
           echo "       $0 win rclone-ensure [check|print]   (the VM's pinned rclone, installed when missing; release-publish.sh upload-kept runs it)"
           echo "       $0 win put-dist [--check] <folder> <name>:<sha256>...   (the VM's asbl\\dist gets those files from <folder> when it holds others; release-publish.sh upload-kept runs it)"; exit 2 ;;
  esac
fi
# Every Linux task needs this host's Docker engine. Without it the "one run at a time" check below passes silently and the
# run fails at its first docker build, so it is checked first, in seconds (the Windows lanes above only talk to the VM).
# Not for a dry build-if-needed, which starts nothing: release-docker.sh runs one before its version gate, and "nothing to
# release" stays green whatever the state of this host (its own prerequisites, after the gate, check the engine).
if [ "$TASK" != build-if-needed ] || [ "${DRY_RUN:-0}" != 1 ]; then prereq docker || exit 1; fi
# sql-databases: in a container of its own, on a commit out of git: it moves nothing here and waits by itself for a dp-ci run
if [ "$TASK" = sql-databases ]; then exec bash "$REPO/asbl/ci/sql-databases.sh" start "$REPO" "${@:2}"; fi
PUBLISH_FLAGS=""
PUBLISH_SETTINGS_FILE=""
PUBLISH_TAG=""
PUBLISH_RESET=0
if [ "${TASK#publish-}" != "$TASK" ]; then
  for a in "${@:2}"; do
    case "$a" in
      --reset) [ "$TASK" = publish-demo-datapallas.com ] || { echo "FAIL  --reset is only for publish-demo-datapallas.com"; exit 2; }
               PUBLISH_RESET=1 ;;
      -*) echo "FAIL  unknown option $a"; exit 2 ;;
      *) PUBLISH_TAG="$a" ;;
    esac
  done
  load_publish_target "$TASK" || exit 1
  [ -n "$PUBLISH_TAG" ] || { echo "FAIL  no TAG given: pass the <version>-<commit> tag of the image to publish"; exit 2; }
  if [ "$TARGET_HOST" = local ]; then
    mkdir -p "$TARGET_DATA_DIR" || exit 1
    PUBLISH_FLAGS="-v $TARGET_COMPOSE_DIR:$TARGET_COMPOSE_DIR -v $TARGET_DATA_DIR:$TARGET_DATA_DIR"
  else
    PUBLISH_FLAGS="-v /root/.ssh:/root/.ssh:ro"   # on_target runs ssh as root inside dp-ci
  fi
  # a site that feeds a website (demo-links.sh --target): the settings file, and root's ssh key when the website is on another host
  if [ -n "$PUBLISH_SETTINGS_FILE" ] && grep -q '^DEMO_SITE_ENV=' "$PUBLISH_SETTINGS_FILE"; then
    PUBLISH_FLAGS="$PUBLISH_FLAGS -v $PUBLISH_SETTINGS_FILE:$PUBLISH_SETTINGS_FILE:ro"
    [ "$TARGET_HOST" != local ] || PUBLISH_FLAGS="$PUBLISH_FLAGS -v /root/.ssh:/root/.ssh:ro"
  fi
fi

# One exception, an execution pinned by the orchestrator (RELEASE_PIN): build-if-needed on a checkout already on the pin
# moves nothing and only reads which build there is, so the host's run (the Linux proof, a step 1 lane) is no reason to
# refuse it; the VM's parts start that way beside it. A build it must start is `dp-ci.sh build`, refused here.
checkout_already_on_pin() {
  [ -n "${RELEASE_PIN:-}" ] && [ "$(git -C "$REPO" rev-parse HEAD 2>/dev/null)" = "$(git -C "$REPO" rev-parse --verify -q "$RELEASE_PIN^{commit}" 2>/dev/null)" ]
}
if docker ps -a --filter "name=^${CONTAINER}\$" --format '{{.Names}}' | grep -q .; then
  [ "$TASK" = "dev" ] && { echo "FAIL  a $CONTAINER run is working (it rebuilds the backend and resets testground/e2e) - start dp-dev after it ends"; exit 1; }
  if [ "$TASK" = build-if-needed ] && checkout_already_on_pin; then
    echo "note: a $CONTAINER run is going; this checkout is on the pinned commit already (RELEASE_PIN), so nothing moves: reading which build there is" >&2
  else
    echo "FAIL  a $CONTAINER container already exists — one run at a time (docker logs -f $CONTAINER)"; exit 1
  fi
fi

cd "$REPO" || exit 1
if [ "$TASK" = "dev" ]; then
  # Two dev sites. They differ only in WHICH checkout their container runs, never in the code:
  #   --live          THIS checkout, hot-reloading, and whatever anyone else commits into it meanwhile
  #                   -> https://dp-dev-live.bkstg.flowkraft.com  (dp-dev is an alias for it)
  #   --pinned <sha>  a separate clone parked at one commit, so a test session cannot move under you
  #                   -> https://dp-dev-pinned.bkstg.flowkraft.com
  # --live is the default: that is what a plain "dp-ci.sh dev" has always meant.
  DEV_MODE=live; PINNED_SHA=""
  case "${2:-}" in
    ""|--live) ;;
    --pinned) DEV_MODE=pinned; PINNED_SHA="${3:-}"
              [ -n "$PINNED_SHA" ] || { echo "usage: $0 dev --pinned <commit>"; exit 2; } ;;
    # code hot-reloads by itself; content does not, because it is served from a copy of the package
    --refresh-content) DEV_MODE=refresh ;;
    *) echo "usage: $0 dev [--live | --pinned <commit> | --refresh-content [--pinned]]"; exit 2 ;;
  esac
  if [ "$DEV_MODE" = refresh ]; then
    if [ "${3:-}" = --pinned ]; then
      REPO_IN_CONTAINER="$PINNED_REPO" refresh_dev_content "$PINNED_CONTAINER"
    else
      REPO_IN_CONTAINER="$REPO" refresh_dev_content "$DEV_CONTAINER"
    fi
    exit $?
  fi
  mkdir -p "$LOG_DIR"
  echo "building the $CI_IMAGE tools image (cached after the first time)..."
  docker build -q -t "$CI_IMAGE" "$REPO/asbl/ci" >/dev/null || { echo "FAIL  docker build $CI_IMAGE"; exit 1; }
  if [ "$DEV_MODE" = pinned ]; then
    start_pinned_dev "$PINNED_SHA" || { echo "FAIL  could not start the pinned dev site"; exit 1; }
    exit 0
  fi
  start_dev_container || { echo "FAIL  docker run $DEV_CONTAINER"; exit 1; }
  demo_links_in_background
  echo "stop:    docker stop $DEV_CONTAINER"
  exit 0
fi
if [ "$TASK" = e2e ]; then sync_host_repo || exit 2; fi
# build-if-needed: what a job that installs the files `build` makes runs first. This checkout on origin/main, then `build`
# only when the newest successful build is not of this commit - the rule docker-server, the Windows server lanes and the
# publish commands read a build by. The build is a run of its own (its own log, its own STEP lines), followed to its end.
if [ "$TASK" = build-if-needed ]; then
  sync_host_repo || exit 2
  SHA=$(git rev-parse --short HEAD)
  [ -z "$(git status --porcelain)" ] || SHA="$SHA-dirty"
  newest_build() {
    local f t
    for f in $(ls -1 "$LOG_DIR"/*-build-*.log 2>/dev/null | sort -r); do
      grep -aq '^PIPELINE_RESULT=SUCCESS' "$f" || continue
      t=$(grep -aoP '^IMAGE_TAG=\K\S+' "$f" | tail -1)
      [ -n "$t" ] && { echo "$t $(basename "$f")"; return 0; }
    done
  }
  # built: the newest successful build is of this commit, and its image and datapallas-server-docker.zip are still here;
  # under RELEASE_PIN (a release's), a clean one: its log says BUILD_CLEAN=yes (RELEASE_CLEAN_BUILD)
  is_built() {
    read -r tag blog <<< "$(newest_build)"
    [ -n "${tag:-}" ] && [ "${tag#*-}" = "$SHA" ] && docker image inspect "$SERVER_IMAGE_REPO:$tag" >/dev/null 2>&1 &&
      [ -s asbl/dist/datapallas-server-docker.zip ] &&
      { [ -z "${RELEASE_PIN:-}" ] || grep -aq '^BUILD_CLEAN=yes' "$LOG_DIR/$blog"; }
  }
  clean_note=""
  [ -z "${RELEASE_PIN:-}" ] || clean_note="; a release's build (RELEASE_PIN) must be clean, BUILD_CLEAN=yes in its log: base images pulled, no layer cache"
  if is_built; then
    echo "BUILD: $SHA is built already ($blog) - nothing to build"
  elif [ "${DRY_RUN:-0}" = 1 ]; then
    echo "BUILD: $SHA is not built (newest successful build: '${tag:-none}'; its image and datapallas-server-docker.zip must be on this host$clean_note) - a real run builds it first (dp-ci.sh build, about 40 min)"
    exit 0
  else
    echo "BUILD: $SHA is not built (newest successful build: '${tag:-none}'; its image and datapallas-server-docker.zip must be on this host$clean_note) - building it first (dp-ci.sh build, about 40 min)"
    # one build per commit: a part that asks while another one builds waits for that build, then builds nothing
    . "$REPO/asbl/ci/build-once.sh"
    mkdir -p "$LOG_DIR"
    build_once "$LOG_DIR/build-if-needed.lock" is_built \
      env FOLLOW_PIDFILE="" bash "$REPO/asbl/ci/jenkins/follow-ci.sh" run bash "$REPO/asbl/ci/dp-ci.sh" build ||
      { echo "FAIL  the build of $SHA failed (its log above)"; exit 1; }
    [ "$BUILD_ONCE" != meanwhile ] || echo "BUILD: $SHA was built meanwhile, by the part that held the lock ($blog) - nothing built here"
    read -r tag blog <<< "$(newest_build)"
    [ "${tag#*-}" = "$SHA" ] || { echo "FAIL  the build ended, but the newest successful build is of '${tag#*-}', not $SHA"; exit 1; }
  fi
  echo "BUILD_TAG=$tag"
  exit 0
fi
SHA=$(git rev-parse --short HEAD)
[ -z "$(git status --porcelain)" ] || SHA="$SHA-dirty"
echo "E2E_COMMIT=$SHA"

# this container's memory ceiling, set at its creation, on this host's engine as in a runner (release-machines.sh, THE MEMORY
# CEILINGS); what the tests start stays as the e2e proved it
CI_CONTAINER_LIMIT_GB="${RELEASE_CI_CONTAINER_LIMIT_GB:-12}"
E2E_FLAGS=""
if [ "$TASK" = "e2e" ]; then
  # host network: specs start app containers whose published ports must answer on localhost.
  # The Agora's LiveKit TCP media port, away from its default 7881: another LiveKit on this machine may hold it, and
  # then the Agora does not start. Its UDP media port stays the product's default (7882), below the ephemeral port
  # ranges, and all its ports open on 127.0.0.1 (the default), so the e2e runs what users get on a desktop install,
  # the browser on the host network. The server passes its environment on to the app's compose, which
  # publishes the port this names (_apps/flowkraft/agora/helpers/livekit/README.md).
  E2E_FLAGS="--network host --shm-size=2g -e LIVEKIT_RTC_TCP_PORT=7891"
fi
# A re-run's kept build (E2E_KEPT_BUILD, asbl/ci/release-rerun.sh), read where it is: under this host's log folder it is
# mounted with it; a runner's lane, whose log folder is its own, mounts it read-only (the runner has it, e2e-runners.sh)
KEPT_FLAGS=""
case "${E2E_KEPT_BUILD:-}/" in /|"$LOG_DIR"/*) ;; *) KEPT_FLAGS="-v ${E2E_KEPT_BUILD%/}:${E2E_KEPT_BUILD%/}:ro" ;; esac
DOCS_SITE="${DOCS_SITE:-$(dirname "$(dirname "$REPO")")/company-biz/flowkraft/www/reportburster.com}"
DOCS_FLAGS=""
# The docs pages, for the unit tests that check them (DocsPagesTest): these three folders only, so no settings file of the
# website is in the container
if [ "$TASK" = build ] || [ "$TASK" = junit ]; then
  [ -d "$DOCS_SITE/content/docs" ] || { echo "FAIL  no docs pages at $DOCS_SITE, and the unit tests check them (set DOCS_SITE)"; exit 2; }
  DOCS_FLAGS="-e DOCS_SITE=$DOCS_SITE -e DOCS_WRITE=${DOCS_WRITE:-} -v $DOCS_SITE/content/docs:$DOCS_SITE/content/docs:ro -v $DOCS_SITE/public:$DOCS_SITE/public:ro -v $DOCS_SITE/lib/mock-reporting:$DOCS_SITE/lib/mock-reporting"
  [ "${DOCS_WRITE:-}" = 1 ] || DOCS_FLAGS="$DOCS_FLAGS:ro"
fi
# The "How it was built" pictures: the helpers write them next to the docs site checkout as it sits beside this
# repo on a developer's machine (<parent of the repo>/kraft-src-company-biz/...); here that folder is the docs
# site's own, mounted at that place, so the pictures land in the site and outlive the run's container.
if [ "${E2E_DD_SCREENSHOTS:-}" = 1 ]; then
  [ -d "$DOCS_SITE/public" ] || { echo "FAIL  E2E_DD_SCREENSHOTS=1: no docs site at $DOCS_SITE (set DOCS_SITE)"; exit 2; }
  mkdir -p "$DOCS_SITE/public/images/docs"
  DOCS_FLAGS="-v $DOCS_SITE/public/images/docs:$(dirname "$REPO")/kraft-src-company-biz/flowkraft/www/reportburster.com/public/images/docs"
fi

# a release's build is clean (RELEASE_CLEAN_BUILD, above): a build under RELEASE_PIN, or asked by hand; no other task's
if [ "$TASK" = build ]; then
  [ -z "${RELEASE_PIN:-}" ] || RELEASE_CLEAN_BUILD=yes
  [ "${RELEASE_CLEAN_BUILD:-}" != yes ] || echo "a clean build (RELEASE_CLEAN_BUILD=yes$([ -n "${RELEASE_PIN:-}" ] && echo ', a release'\''s: RELEASE_PIN')): base images pulled, no layer cache"
else
  RELEASE_CLEAN_BUILD=""
fi

mkdir -p "$LOG_DIR"
LOG="$LOG_DIR/$(date -u +%Y%m%dT%H%M%SZ)-$TASK-$SHA.log"
# Made here, not by the container's first line: follow-ci.sh looks for this file the moment this launcher returns, and in
# a runner it returns before the container has written anything (no firewall step to wait for). 16.6.3's first runner
# lane was stopped 10 s after a good start with "no log to follow". The container appends to it (--inside).
: >> "$LOG"
ln -sfn "$LOG" "$LOG_DIR/latest.log"

if [ -n "$E2E_RUNNER" ]; then
  # a runner never builds the CI image: asbl/ci/e2e-runners.sh start copied this host's in (one image for every engine)
  docker image inspect "$CI_IMAGE" >/dev/null 2>&1 ||
    { echo "FAIL  runner $E2E_RUNNER has no $CI_IMAGE image: asbl/ci/e2e-runners.sh start $E2E_RUNNER copies it in"; exit 1; }
else
  echo "building the $CI_IMAGE tools image (cached after the first time)..."
  docker build -q -t "$CI_IMAGE" "$REPO/asbl/ci" >>"$LOG" 2>&1 || { echo "FAIL  docker build $CI_IMAGE — see $LOG"; exit 1; }
fi

RESTART_DEV=0
# build, e2e and junit rebuild the backend / reset testground/e2e under dp-dev; publishing does not touch it. A runner's
# lane has its own checkout and engine: dp-dev, on this host's, is not in its way
if [ -z "$E2E_RUNNER" ] && [ "${TASK#publish-}" = "$TASK" ] && docker ps -q --filter "name=^${DEV_CONTAINER}\$" | grep -q .; then
  echo "stopping dp-dev ($DEV_CONTAINER) while this run works; it starts again when the run ends"
  docker stop "$DEV_CONTAINER" >/dev/null
  RESTART_DEV=1
fi

# the ufw rules are for this host's engine (a runner's networks are inside the runner, not under this host's ufw)
if [ "$TASK" = "e2e" ] && [ -z "$E2E_RUNNER" ]; then
  firewall_open "$LOG" || { [ "$RESTART_DEV" = 1 ] && start_dev_container; exit 1; }
fi

# --ulimit core=0: the host's core_pattern is the bare word "core", so a crashing process dumps into
# its own cwd -- which is this repo. A Chromium renderer segfaulted once (2026-09-15, bundled
# chromium-1097, gone since the pinned chrome-for-testing) and left 536 MB of browser memory sitting
# in frend/reporting/, one `git add -A` away from being committed. Crashes still show up as
# "[RENDERER crash]" in the run log, which is the part worth keeping.
# --memory-swap -1: the ceiling is of RAM, and what it holds idle may move to swap when RAM runs short
docker run -d --rm --name "$CONTAINER" $E2E_FLAGS $KEPT_FLAGS $PUBLISH_FLAGS $DOCS_FLAGS --ulimit core=0 \
  --memory "${CI_CONTAINER_LIMIT_GB}g" --memory-swap -1 \
  -v "$REPO":"$REPO" -w "$REPO" \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -v dp-ci-m2:/root/.m2 -v dp-ci-npm:/root/.npm -v dp-ci-cache:/root/.cache \
  -v "$LOG_DIR":"$LOG_DIR" \
  -e REPO="$REPO" -e TASK="$TASK" -e SHA="$SHA" -e LOG="$LOG" -e RESTART_DEV="$RESTART_DEV" \
  -e LICENSE_CURL_TIMEOUT_SECS=15 -e LICENSE_CURL_ATTEMPTS=1 \
  -e JUNIT_MODULE="${JUNIT_MODULE:-}" -e JUNIT_TEST="${JUNIT_TEST:-}" -e ARGUS_ARGS="$ARGUS_ARGS" \
  -e E2E_SPEC="${E2E_SPEC:-}" -e E2E_GREP="${E2E_GREP:-}" -e E2E_TIMEOUT_SECS="${E2E_TIMEOUT_SECS:-}" -e E2E_RETRIES="${E2E_RETRIES:-}" \
  -e E2E_TARGET="${E2E_TARGET:-web}" -e E2E_MODE="${E2E_MODE:-}" \
  -e E2E_MAX_WAIT_MS="${E2E_MAX_WAIT_MS:-}" -e E2E_MAX_TEST_MS="${E2E_MAX_TEST_MS:-}" -e E2E_ACTION_TIMEOUT_MS="${E2E_ACTION_TIMEOUT_MS:-}" \
  -e E2E_CLEAN_STATE_ATTEMPTS="${E2E_CLEAN_STATE_ATTEMPTS:-}" -e E2E_FAILFAST="${E2E_FAILFAST:-}" \
  -e E2E_START_EVIDENCE_MS="${E2E_START_EVIDENCE_MS:-}" -e E2E_STALL_MS="${E2E_STALL_MS:-}" -e E2E_REPEAT_EACH="${E2E_REPEAT_EACH:-}" \
  -e E2E_LICENSE_INSTANCE_ID="${E2E_LICENSE_INSTANCE_ID:-}" \
  -e DEBUG="${DEBUG:-}" \
  -e E2E_CHROMIUM_EXECUTABLE="${E2E_CHROMIUM_EXECUTABLE:-}" \
  -e E2E_SLOW_MO="${E2E_SLOW_MO:-}" -e E2E_DD_SCREENSHOTS="${E2E_DD_SCREENSHOTS:-}" \
  -e E2E_ROTATION_DATE="${E2E_ROTATION_DATE:-}" -e E2E_PACKAGE="${E2E_PACKAGE:-}" -e E2E_DOCKER_FROM_URL="${E2E_DOCKER_FROM_URL:-}" -e E2E_DOCKER_ONE_COMMAND="${E2E_DOCKER_ONE_COMMAND:-}" \
  -e E2E_REUSE_BUILD="${E2E_REUSE_BUILD:-}" -e E2E_KEPT_BUILD="${E2E_KEPT_BUILD:-}" -e E2E_BUILD_IMAGE_FILE="${E2E_BUILD_IMAGE_FILE:-}" \
  -e E2E_RUNNER="$E2E_RUNNER" -e E2E_RUNNER_LOG_DIR="${E2E_RUNNER_LOG_DIR:-}" -e E2E_RUNNER_FILES="${E2E_RUNNER_FILES:-}" \
  -e RELEASE_CLEAN_BUILD="${RELEASE_CLEAN_BUILD:-}" -e RELEASE_PIN="${RELEASE_PIN:-}" \
  -e E2E_TARGETED_RUN_PACKAGE_SHORTCUT="${E2E_TARGETED_RUN_PACKAGE_SHORTCUT:-}" \
  -e PUBLISH_TAG="$PUBLISH_TAG" -e PUBLISH_RESET="$PUBLISH_RESET" -e PUBLISH_SETTINGS_FILE="$PUBLISH_SETTINGS_FILE" -e DRY_RUN="${DRY_RUN:-0}" -e FORCE="${FORCE:-0}" -e SMOKE_TIMEOUT_SECS="${SMOKE_TIMEOUT_SECS:-300}" \
  -e TARGET_HOST="${TARGET_HOST:-}" -e TARGET_COMPOSE_DIR="${TARGET_COMPOSE_DIR:-}" -e TARGET_DATA_DIR="${TARGET_DATA_DIR:-}" \
  -e TARGET_APP="${TARGET_APP:-}" -e TARGET_URL="${TARGET_URL:-}" \
  "$CI_IMAGE" bash "$REPO/asbl/ci/dp-ci.sh" --inside >/dev/null ||
  { echo "FAIL  docker run $CONTAINER"; [ "$TASK" = "e2e" ] && [ -z "$E2E_RUNNER" ] && firewall_close "$LOG"
    [ "$RESTART_DEV" = 1 ] && start_dev_container; exit 1; }
if [ "$TASK" = "e2e" ] && [ -z "$E2E_RUNNER" ]; then firewall_close_when_run_ends "$LOG"; fi
if [ "$RESTART_DEV" = 1 ]; then demo_links_when_run_ends; fi

echo "STARTED  $CONTAINER  task=$TASK  commit=$SHA${E2E_RUNNER:+  in runner $E2E_RUNNER ($DOCKER_HOST)}"
echo "log:     $LOG   (also $LOG_DIR/latest.log)"
echo "watch:   grep -aE '^(PIPELINE_START|PIPELINE_RESULT|>>> STEP|<<< STEP|!!! ABORT)' $LOG_DIR/latest.log"
echo "stop:    ${E2E_RUNNER:+DOCKER_HOST=$DOCKER_HOST }docker stop $CONTAINER"
if [ "$TASK" = "e2e" ] && [ -z "$E2E_RUNNER" ]; then
  echo "firewall: $(ufw status | grep -c "# $FIREWALL_TAG") rules tagged $FIREWALL_TAG open until $CONTAINER is gone (plan §3 O14)"
fi
