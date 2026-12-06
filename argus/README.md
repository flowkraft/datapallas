# Argus, DataPallas's quality page

Argus is DataPallas's own quality page. One command runs the API contracts and every quality tool, and writes one
static HTML page with a left menu: the API contracts first, then one group per quality tool. A click shows that
entry's report in an iframe on the right. Each tool's own HTML report is used where the tool has one; for a tool that
has none, Argus writes a simple page from the tool's output. Each report is in this one place.

The owner, 2026-12-05:

- 19:50: "can we iframe embed all these quality tools their own ht,l report and have a cli command trigger them all
  somehow?"
- 19:51: "have a left menu with one api-contracs + sub entries for all the sub modules of api contracts (which you
  should know) + next to api-contracts additional left menu entries one per quality tool + when clicking each show
  their respective html iframe embedded".
- 21:34: "I do not need the same in 2x different places".
- 21:42, on `dp-ci.sh quality` calling Argus: "this will be good now, we need to run this in ci host when we want it".

```
argus/
  README.md  package.json  tsconfig.json  eslint.config.mjs
  api-contracts/   the API contracts: a Maven project of its own, its tests and its report (its README.md)
  run/             the command: run-all.ts (npm run all, all-without-junit), argus-run.ts, argus-steps.ts (the steps),
                   tool-starters.ts (how a step starts Maven, npm, npx and ESLint)
  page/            the page: argus-page.ts (the menu, the overview, Argus's status pages), quality-tools.ts (the
                   tools and their parts, in the menu's order), run-summary.ts, build-page.ts (npm run page),
                   serve-page.ts (npm run serve)
  tool-pages/      Argus's pages for what has no HTML of its own: javac-warnings.ts (Error Prone), spotless-console.ts,
                   prettier-check.ts; eslint-run.ts (ESLint's own HTML page through its API); report-counts.ts
  quality/         pmd-complexity.xml, the PMD rules the poms use
  test/            Argus's unit tests (npm test): sample outputs, every tool stubbed, nothing started
  target/          what a run writes (ignored by git): argus-report/, agora-copy/
```

## Run it

Argus's npm scripts are the one way to run it, the same on a laptop (Linux, Windows, macOS) and in CI:

- `npm run all`: every step, the Java unit tests among them, then the page.
- `npm run all-without-junit`: the same without the unit tests; JaCoCo then shows the last pages there are.
- `npm run all -- <step> ...` runs only those steps, for example `npm run all -- prepare spotbugs`, and
  `npm run all -- --without <step>` leaves a step out. The steps, in their order: `jacoco prepare junit api-contracts
  error-prone javadoc compodoc eslint prettier spotbugs spotless pmd cpd complexity`. The tools read what the `prepare`
  step left, so after a change of the code `prepare` goes first. The steps that did not run keep their last results on
  the page. An unknown step exits 2 and lists the steps.
- `npm run page` writes the page again from what the last run left.
- The page is `argus/target/argus-report/index.html`. It opens offline, by double-click. `npm run serve` serves it on
  `http://127.0.0.1:8046/` (`npm run serve -- <port>` for another port), on this machine only; VS Code's Remote SSH
  forwards the port to the browser.
- The run ends with one line, also in the console log:
  `ARGUS_RESULT parts=N ok=N failed=N <tool>/<part>=<ok|rcN>[:count] ... exit=<0|1>`. A part is a tool on a Java
  module or an app; `rcN` is the exit code it ended with, `count` its number of findings (for `junit`, the failed
  tests). The run exits 1 only when the page could not be written.

On a laptop with the tools (a JDK 17, Maven, Node 20 with npm, and Python 3 with venv for the contracts' Python
tests), from the repo folder:

```
cd argus/api-contracts && npm ci
cd .. && npm ci
npm run all
```

On a laptop with Docker only: build the CI image once, then run Argus in it, from the repo folder (in PowerShell,
`${PWD}` for `$PWD`). The two volumes keep Maven's and npm's downloads for the next run. The container runs as root,
so on Linux the files it writes in the repo are root's.

```
docker build -t datapallas-ci asbl/ci
docker run --rm -v "$PWD":/repo -w /repo -v datapallas-m2:/root/.m2 -v datapallas-npm:/root/.npm datapallas-ci \
  bash -c "cd argus/api-contracts && npm ci && cd .. && npm ci && npm run all"
```

On the CI host, from the repo folder: `bash asbl/ci/dp-ci.sh quality`, with the same arguments as `npm run all`
(`dp-ci.sh quality --without junit`, `dp-ci.sh quality prepare spotbugs`). It runs the CI container (`dp-ci`, the one
the Jenkins jobs use), sets up Maven as every `dp-ci.sh` task does, runs `npm ci` in both folders (the page uses the
contracts report's code), then `npm run all` with those arguments.

The order of the steps:

1. `jacoco` copies the JaCoCo pages the last test run left (`bkend/<module>/target/site/jacoco`), before `prepare`
   cleans them away: `npm run all-without-junit` shows these. A module without one shows "No coverage yet".
2. `prepare`: the Maven setup every DataPallas build needs (the parent POMs, and the jars that are not on Maven
   Central, by the lines of `xtra-tools/bild/common-scripts/maven/lib-repository/install-jars.cmd`), then
   `mvn clean install -DskipTests` of the four Java modules (`clean`, so javac compiles every class again and prints
   every Error Prone warning), the Angular app's npm packages (`npm install --force --no-save`; the log says WARN if
   npm rewrote its `package*.json`), and the Agora copied to `target/agora-copy` with its ESLint plugins installed
   there, so no `node_modules` or lock file lands in `db-template`, which is packaged.
3. `junit`: the unit tests of bkend/common, bkend/reporting and bkend/server (the modules `dp-ci.sh junit` runs),
   `mvn test` on what `prepare` compiled, so nothing is compiled again. JaCoCo writes its pages as they run, and they
   replace the copied ones. A failed test is counted, never a stop: `junit/<module>=ok:<failed tests>`; `rcN` means
   the module has no test results.
4. `api-contracts`: the module's tests (`mvn clean test`; they start the server `prepare` installed), springdoc's spec
   (`npm run report:openapi`) and the CLI's help (`npm run report:cli`) for its report.
5. Then each quality tool.

What a run writes, in `target/argus-report/`: `index.html` (the menu), `overview.html`, `api-contracts/` (the
contracts report), `tools/<tool>/<part>/` (each part's page), `status/` (Argus's page for a part that has not run or
failed), `logs/<step>.log` (each command and its output) and `summary.json` (each part's result and count, written as
each part ends).

## The menu

- **Overview**: when the last run started and ended, its commit, and a table of every tool and part with its result
  and its number of findings.
- **API contracts**: the contracts report's entries, each opening the report at its place: Overview, the public APIs,
  the internal APIs, and across the APIs (Areas, Glossary, Warnings, What these tests do not prove). The report shows
  each contract's last test result, red when it failed (`api-contracts/README.md`).
- **One group per quality tool**, named by the tool and, in brackets, what it is for (`JaCoCo (Code Coverage)`), with
  an entry per Java module or app. The group shows the sum of its findings, or "failed"; an entry shows its count or
  `rcN`, grey when it has not run yet. A click shows the tool's own page. A part that failed, or has not run yet, shows
  Argus's page instead: its result and the end of the tool's log.
- The groups start closed; a reopened page opens the group of the entry it shows (the address keeps it after `#`).

## The tools

| Tool | What it checks | Parts | The page |
|---|---|---|---|
| JaCoCo (Code Coverage) | what the Java unit tests cover (the `junit` step runs them; bkend/update has none that run) | common, update, reporting, server | JaCoCo's own, copied from `target/site/jacoco` |
| SpotBugs (Bug Finder) | bug patterns, and the find-sec-bugs security rules | the four modules | SpotBugs' own (`target/spotbugs.html`); the count from `spotbugsXml.xml` |
| PMD (Java Complexity) | the complexity rules of `quality/pmd-complexity.xml` | the four modules | PMD's own (`target/reports/pmd.html`); the count from `pmd.xml` |
| CPD (Duplicate Code) | copied and pasted code | the four modules | CPD's own (`target/reports/cpd.html`); the count from `cpd.xml` |
| Error Prone + NullAway (Compiler Checks) | javac's `[DefaultCharset]` and `[NullAway]` warnings | the four modules | Argus's: the warnings read from the `prepare` step's compile (`logs/prepare.log`) |
| Spotless (Java Formatting) | Java formatting | the four modules | Argus's: the files `spotless:check` lists, read from its console |
| ESLint (Frontend Lint) | the apps' own lint rules | the Angular app, the Agora | ESLint's own HTML, from a run through ESLint's API with the app's own ESLint |
| ESLint (Frontend Complexity) | complexity, depth, length, parameters, cognitive complexity | the Angular app, the Agora | ESLint's own HTML |
| Prettier (Frontend Formatting) | formatting | each app twice: as ESLint warnings (`prettier/prettier`, TS and HTML), and `prettier --check` (also SCSS, CSS, JSON) | ESLint's own HTML; Argus's list of the files `prettier --check` would change |
| Javadoc (API Docs) | the library modules' API documentation | common, reporting | Javadoc's own site (`target/reports/apidocs`) |
| Compodoc (Angular Docs) | the Angular app's documentation and its coverage | the Angular app | Compodoc's own site, written into Argus's folder |

The tools' settings stay where the tools read them: the plugin blocks of the root `pom.xml` and `bkend/server/pom.xml`
(Javadoc, SpotBugs with find-sec-bugs, PMD and CPD, Spotless, Error Prone with NullAway: the versions are there), the
Angular app's `.eslintrc.json`, `.eslintrc.prettier.json` and `.eslintrc.complexity.json`, and the Agora's
`eslint.config.mjs`, `eslint.prettier.config.mjs` and `eslint.complexity.config.mjs`. The steps are in
`run/argus-steps.ts`, the menu's order in `page/quality-tools.ts`.

## Report only

Argus never gates anything: no build, release or commit waits for it, and no Jenkins job runs it. A tool that fails
shows as failed on the page and in the `ARGUS_RESULT` line, and the next tools still run. Nothing is fixed or
formatted: no `spotless:apply`, no `prettier --write`, no `eslint --fix`. The `prepare` step installs the four Java
modules into the local Maven repository, as any build does, and is meant to change no tracked file (its log says
WARN when npm rewrote the Angular app's `package*.json`).

## The first real run: what to look at

No quality tool had run before Argus (the Jenkins job that was meant to run them never did). What these tools write
was read from their documentation and their plugins' descriptors; the first run shows whether each part was right:

- **Error Prone + NullAway** touch every Java compile (Linux and the Windows package build). Check that the warnings
  of each module are on its page: the `-J` flags, `bkend/server`'s own compiler settings and the line format
  `tool-pages/javac-warnings.ts` reads (`[WARNING] <file>:[line,col] [Check] message`) are unproven.
- **Spotless**: `tool-pages/spotless-console.ts` reads `spotless:check`'s console, written from the documented message
  format and run under `--fail-never`. Check that each module's check ran (`logs/spotless.log` says "the check did not
  run on" otherwise) and that the files listed are the ones Spotless names.
- **SpotBugs**: its HTML is `target/spotbugs.html` (`htmlOutput`, read from the plugin's goal).
- **PMD and CPD**: the PMD 7 rule names in `quality/pmd-complexity.xml`; the pages in `target/reports/` (`pmd.html`,
  `cpd.html`, with their `css/` and `images/`); the counts read from `pmd.xml` and `cpd.xml`.
- **Javadoc**: `target/reports/apidocs`, where maven-javadoc-plugin writes when `javadoc:javadoc` runs on its own
  (not by `mvn site`).
- **The Agora's ESLint configs** (its lint, Prettier and complexity configs) and the ESLint packages `prepare` installs
  in the Agora's copy (`sonarjs` among them, unpinned there; the Angular app pins its own).
- **The API contracts**: one full run of the module's tests had `agora/routes.test.ts` red (REPORT_AUTHOR did not pass
  `/api/dp`, `/api/config`, `/api/datapallas-address`), green when run alone. If it is red again, it is the owner's to
  decide: AI agents never change the contracts or their tests on their own (`api-contracts/README.md`).
