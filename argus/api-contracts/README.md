> **KRAFT-KEEP-WORKING STATUS** (2026-12-04T16:56:23Z, tmux kraft-dp-api-contracts): DONE — TODOs 1-41 ticked; RUN SUMMARY written; module 6558 tests green; pushed: product main 6362c7fb, website master 968618b9 (the site goes live only on the owner word)

# DataPallas API contracts: guard every API between the components and make them read as one designed whole

- Project: DataPallas
- Repo: /var/kraft-internalsystems/projects/all-repos/src/products/reportburster
- Introduction: DataPallas components talk through several APIs: the CLI, the REST API, the web components, the Agora,
  the agents, Chat2DB, the Groovy DSLs and scripts report authors write, and smaller ones. The public ones, which
  people and outside systems call too, matter most. This module checks every contract with fast tests and an HTML
  report; this README is the living plan for refactoring the APIs and their sign-in into one coherent whole, with no
  regression in what DataPallas does today and nothing kept for backward compatibility.

Draft 1, written by Claude (chat session with the owner) on 2026-12-03, from a read-only investigation of the code the
same day (nothing was run). Draft 0 came first; draft 1 adds sign-in, one way per job in the data API, Chat2DB, the
agents and the smaller APIs, after the owner's question of 13:28; at 14:02 the owner's rule against backward
compatibility outside the bursting scripts; at 14:22, 14:41 and 14:52 the Groovy DSLs, the cube DSL's own personality,
the JSON widget options and the data scripts (TODOs 28-34), and at 15:19 the website's pages (TODO 40). This is a
**living plan**: every run ticks its TODOs, writes what it found into "Findings", and keeps "Conventions" up to date.
New TODOs go at the end, only when they are needed.

On 2026-12-05 the module moved from `bkend/api-contracts` to `argus/api-contracts`, a Maven project of its own,
outside the product's build. The owner's quoted words and the ticked TODOs keep the path they had then.

On 2027-01-01, on the owner's order, what is no contract left the contracts: a contract is what a caller can count on,
not the answers of today's samples. `rest/answers/` (a file per sample, with its columns' and widgets' names) became
`rest/answers.txt`, one line per field of an answer, so an example added to the gallery changes no contract. The SQL
of the sample cubes (`dsl/cube-sql.txt`, `CubeSqlSpec`) is a regression test of the product now: `CubeSampleSqlTest` in
`bkend/server`. And `rest/answers.txt` got what it lacked: the fields of every answer people and systems outside
DataPallas read (`OutsideCalls`), where the controller only says "a map". The ticked TODOs keep the files and the
counts they had then.

## AI AGENTS NEVER CHANGE THE CONTRACTS ON THEIR OWN (the owner, 2026-12-04; binding)

The owner's words, 2026-12-04 21:28Z: "I believe I need a rule like AI Agents to never be allowed to modify
api-contracts automatically by themselves"; 21:33Z: "if I give them the OK I want them to be able to do the change".

- An AI agent never changes this module on its own: the contract files in `contracts/` (`common/known-departures.json`
  included) and the tests in `src/test/`.
- When a contract test fails: if the change was not meant, undo it. If it was meant, stop and show the owner the
  failure message and the lines the change needs; once the owner says OK, make the change, in the same commit as the
  code. An unattended run notes it in its plan, goes on with the work that does not depend on it, and asks the owner.
- A new API needs its contract lines too, so it needs the same OK.
- The contract files, the failure messages and this README say it where an agent meets a failing test.

## THE PUBLIC APIS, AND THE OWNER'S WORDS BY THEIR SPIRIT (read this first; binding for every TODO and every run)

The owner's words of 2026-12-03 16:45 to 17:13 (quoted in "The owner's words").

- **The public APIs matter most.** DataPallas is their first and most common caller, and people and outside systems
  call them too, now or later: a web developer embeds the web components in a website that is not DataPallas and
  configures them from their docs; an admin or a scheduler drives the CLI; another system calls the REST API; a report
  author writes the DSLs, the data scripts, the bursting scripts and the `${...}` variables in the settings; customers
  put the burst markers into their own documents. They are: the web components (attributes, properties, events,
  methods, the embed and share URLs), the REST API, the CLI, the Groovy DSLs and data scripts, the bursting scripts
  and lifecycle (`ctx`), the `${...}` variables, the markers in customers' documents, and the settings and
  configuration files people edit.
- **What that means for every TODO that touches one.** It is written well for the people and outside systems that use
  it, clear and good for what it does (the owner, 16:45: the API surface "must be clear and a good API for what their
  are supposed to do"): its names explain themselves, the website has a page with examples (TODO 40), its contract
  tests check it against the started server or the real code, never as text, and the report shows it first.
- **The API and DataPallas's use of it are judged together** (the owner, 17:04 to 17:13). An API written well for
  people fits DataPallas too, with no adapter, workaround or special case, and it may do more than the screens use
  (optional parts the UI does not offer are fine). The screens stay as they are. A screen changes only for a real
  need: it must move to the changed API, or the API change shows an obvious usability fault in it (a flow more
  cumbersome than it should be). Then it is fixed, with the fewest changes that fix it, and the API is not bent to the
  screen. Never change a screen without a real need, and never leave a real need unfixed. The API and the screens that
  use it are looked at together, through the eyes of the person using them, and both must read "it makes sense, this
  is how it should be": no awkward screen from moving a call without thinking of the user. The TODO's note names each
  screen it changed and the need. The e2e tests of a changed screen (Playwright, Robot Framework) are updated to it by
  reading, never run (TESTS).
- **The other APIs are not skipped or ignored** (the owner, 17:04). The WebSocket, Chat2DB, the agents' and the
  Agora's own routes and the desktop shell's channels are each made good for what they do, guarded by their contract
  tests and aligned by their TODOs (the owner, 13:28: "still try to make them good enough"). "Matter most" says where
  outside readers depend on an API, never what may be left out.
- **Read the owner's words by their spirit, not word by word** (the owner, 16:58). They say what the owner needs; they
  are not a specification. Understand the need behind each and serve it the simplest good way. A reading that adds
  what the owner did not ask for (a feature, an option, a layer, a test, a document, a page) only because a word
  allowed it is the wrong reading: leave it out. Where the literal words and their evident purpose part, follow the
  purpose and say so in one line in the note; where the purpose itself is unclear, take the simpler reading, or stop
  at an open question when it matters. The same holds for this plan's own text (Rules, "How to read the TODOs"). The
  binding sections are read the same way, and their spirit is plain: nothing kept for compatibility (NO BACKWARD
  COMPATIBILITY), every test kept up to date and the UI tests not run (TESTS); reading by spirit never brings back
  what they forbid.

## NO BACKWARD COMPATIBILITY (read this too; binding for every TODO and every run)

The owner's rule of 2026-12-03 14:02 (quoted in "The owner's words"). It is a rule, not a hint, and it overrides every
habit, default, "to be safe" instinct and best practice the implementor may bring.

- **Change the APIs the way they should be written now. Keep nothing for backward compatibility.** Forbidden: an old
  name, path, path variable, parameter, JSON key, DTO field, attribute, event, method, CLI command or option, DSL
  keyword kept next to the new one; aliases; redirects or forwards from old paths; "deprecated" markers; a fallback
  that still reads an old key; code that accepts both the old and the new form; a compatibility flag, setting or shim.
- **The old one is gone in the same commit.** When something is renamed, moved, merged or removed, every caller in
  this repo moves with it in the same run: the Angular UI, the Agora, the web components, the agents' skills, the AI
  prompts, Chat2DB, the portal samples, the shipped samples and docs in the repo, and the existing tests, the e2e and
  Robot Framework tests included (the section TESTS). The website's pages are another repo: TODO 40 brings them up to
  date.
- **Never decide on your own to keep compatibility.** Not "customers might use it", not "to be safe", not "for one
  release", not "because the TODO did not say to remove it". The owner decided: it does not stay. The freedom in Rules
  ("hints", "do better than written", "dont push more than needed") does not reach this rule. Nor write anything that
  treats compatibility as a concern: no breaking-changes list, upgrade or migration guide, deprecation note, API
  version, feature toggle or "compatibility" comment (the owner, 15:09).
- **The only exception, a closed list: the protected area.** (1) Customers' report-bursting scripts:
  `scripts/burst/*.groovy`, the bursting lifecycle scripts and the `ctx` names of `BurstingContext`. (2) The bursting
  settings files (the owner's answer, 14:13), with the variables they use (`${burst_token}`, `${var0}`;
  `Variables.java`), whose names stay as they are (the owner, 16:53). (3) The markers customers put inside their own
  documents: the burst tokens between the delimiters (`{` `}`, a second split `[` `]`), the user variables
  `<0>value</0>` to `<19>` and the skip markers `<s>`, `<skip>`. They live in report designs outside DataPallas that
  no updater can rewrite, so this plan never changes them (Claude's proposal, the owner's yes at 16:47). Nothing else
  is protected, and when in doubt, it is not. The CLI is NOT protected, its `burst` command and options included:
  change it freely when that makes a better CLI (the owner, 14:13). The Groovy DSLs and the data scripts are NOT
  protected either (the owner, 14:22: "dont care abotu backward compatibilty here also (really dont care)"), except
  the `ctx` names the data scripts share with the bursting scripts. (1) and (2) may change too when that makes them
  better (the owner, 16:47: "if needed, we could change but we need to update the automatic migration scripts"), and
  nothing is kept twice: the new form replaces the old one, and the same commit teaches the updater to rewrite the
  customer's old file when they update (scripts: `migrateScriptFile`, `updater.ts:924`; settings files:
  `migrateSettingsFile`, `updater.ts:658`), proved by the updater's upgrade tests (`frend/reporting/e2e/upgrade`, run
  as TESTS allows), extended only where none covers the new rule.
- **How it is checked.** A Phase 3 TODO is ticked only when `git grep` finds none of the names, paths and options it
  replaced anywhere in the repo, outside the CHANGELOG, the updater's migration rules and this README. The rule tests
  (TODO 14) fail when a replaced name comes back. The RUN SUMMARY says, for every Phase 3 TODO, "kept for
  compatibility: nothing", or names the protected-area change and its migration rule.

## TESTS (read this too; binding for every TODO and every run)

The owner's rules of 2026-12-03 15:26, 15:33, 15:34, 16:31, 17:39, 17:50, 17:53, 18:45 and 19:19 (quoted in "The
owner's words").
The plan is implemented fast and accurately: the code is written to a high standard, every test is kept up to date,
and only fast runs are made, often and on purpose: compilation, linting and the fast tests. The UI tests (Playwright,
Robot Framework) are never run while this plan is implemented; their full set runs before the release. Nothing that
works today stops working. The module `argus/api-contracts` is made of tests, one for every contract; elsewhere a new
test is written only when one is meaningfully missing, which overrides any habit of "a new test for every change".

- **Update every test the change touches, the slow ones included, in the same run.** When a name, path, option,
  attribute or keyword changes, every test that uses it moves with it: the Java tests (`bkend/*/src/test`, with their
  resources), the web components' tests (`frend/rb-webcomponents/src/**/*.test.ts`), the Agora's tests, the updater's
  upgrade tests (`frend/reporting/e2e/upgrade`, Jasmine on Node), the Playwright e2e specs
  (`frend/reporting/e2e/specs`, and the portal sample's
  `asbl/src/main/external-resources/db-template/_apps/flowkraft/xx-custom/_examples/xx-e2e-testing-playwright`) and
  the Robot Framework tests (`asbl/src/uat`). Find them with `git grep` for every replaced name.
- **Only fast runs, and as many of them as help** (the owner, 19:19: "only fast tests should be run and are
  encouraged"; 15:33: "they are not so slow"): compilation (Maven on the changed modules, `tsc --noEmit`, `npm run
  check` in `frend/rb-webcomponents`), linting (`npm run lint` in `frend/reporting` and in the Agora), the unit tests,
  the contract tests of `argus/api-contracts`, the Java tests one class at a time (those that start Spring,
  Testcontainers or a database included), the updater's upgrade tests (`npm run custom:test-jasmine` in
  `frend/reporting`), and a build of a changed module when a TODO's Done when needs it. Each run is the narrowest that
  proves the change (one class or file: Maven `-Dtest=<Class>`, `node --experimental-strip-types --test <file>`, `npx
  --yes tsx@4.21.0 --test <file>`, `python3 -m pytest <file>`); a wide change runs the classes it touches, not the
  whole suite. Slow means tens of minutes or hours (the owner, 16:31): starting the DataPallas server once for the
  contract tests, in tens of seconds, is fast and fine. Not run while this plan is implemented: the full JUnit suite,
  a pack, a Docker stack started for testing, and the UI tests (next rule). A server or container started for a test
  publishes its ports on 127.0.0.1 only, never on the host's public addresses.
- **DO NOT RUN THE UI TESTS: no Playwright spec and no Robot Framework test**, not one, not even a single spec or a
  filtered run: the Playwright specs in `frend/reporting/e2e/specs`, the portal sample's `xx-e2e-testing-playwright`,
  the Robot Framework tests in `asbl/src/uat`. Their full set, every Playwright spec and every Robot Framework test,
  runs before the release (the owner, 15:33, 18:45 and 19:19). Their code is updated by reading only; each TODO's note
  lists them and says whether each would have failed without the update.
- **No regressions: what works today keeps working** (the owner, 18:45; Goal). The UI tests run only before the
  release, so a regression they would catch must not reach them: each TODO prevents it while the change is written.
  Before a change, `git grep` finds every caller and every test of what it changes (the Angular UI, the desktop shell,
  the Agora, the web components, the portal and shipped samples, the scripts, the Playwright specs and the Robot
  Framework tests); the change moves all of them in the same commit; the tests that may run, run (the module's, the
  Java tests of the changed modules including the journey tests that start Spring, the updater's upgrade tests, the
  web components' and the Agora's tests). Each Playwright spec and Robot Framework test the change touches is read
  through step by step against the changed code, as the release run will run it, and the note says what was updated
  and why it will pass. Where it is unclear whether something still works, it is checked (the code run, a request to a
  started server), never assumed.
- **Failing tests and broken tools are fixed, whoever broke them** (the owner, 17:39). A test that fails in a run (the
  module's, or an existing one the TODO runs) and a lint tool that cannot run are fixed at their real cause, also when
  this plan did not cause them: the code when the code is wrong, the test when the test is wrong. Never skipped,
  disabled, loosened or marked as expected to fail. The UI tests are not run (above).
- **Each TODO that changes code closes up to ten of the lint findings that matter most** (the owner, 17:39 and 17:50),
  in any language, in the parts it changes and builds anyway (e.g. `bkend/server`, `frend/reporting`, the Agora, the
  web components, Chat2DB). "Matter most" means for people, not for the tool: a finding that can hide a real fault (a
  null that can really reach a dereference, a type error, a comparison that can never be true, an effect that
  re-renders in a loop, the platform's default charset), or one whose fix makes the code plainly better for its next
  reader. Each is fixed the way a careful developer would after understanding the code around it, so the fix makes
  sense for what that code does (the owner, 17:50: "it makes sense given the context which I took the effort to
  understand"). Never a check for a case the context makes impossible, and never a cast, `any`, `@SuppressWarnings`,
  `eslint-disable` or a rule switched off only to quiet the tool. Where the code can state the truth more plainly (a
  field set once and final, a type that cannot be null), that is the fix; where no fix would make the code better, the
  finding is not one of the ten. Ten is a ceiling, not a quota: fewer when fewer are worth it, never a trivial fix to
  reach the number. The TODO's note lists what it closed and why each mattered.
- **New and changed code is lint-clean before each commit, `argus/api-contracts` included** (the owner, 17:50): the
  code this plan writes adds no lint finding, and whatever a linter reports on it is fixed in the same meaningful way.
- **`argus/api-contracts` is made of tests: write every test its contracts need.** The owner, 15:34: the module is
  "the heart of everything", and its implementation is a set of fast tests that prove the API contracts exist and are
  checked; 16:31: slow means the UI tests' "tens of minutes of hours", and "starting servers once which take only few
  tens of seconds I am perfectly fine with". Every API contract gets its test there. The tests run against the real
  DataPallas server, started once for the whole run, execute the real code, never mock the API they check, and mock
  only what is outside DataPallas (language models, Letta, outside web services; "What makes a pass true" in "How the
  contract tests work"): Phase 1 writes today's contracts, and each Phase 3 TODO adds or changes the module's tests
  for every contract it creates or changes. The next bullet does not apply to them. Each is written as a behaviour,
  BDD style, in all three languages (the owner, 17:24, a hard requirement; "How each test is written" in "How the
  contract tests work"), and "fast" is meant in its spirit: the server started once is fine, mocking the API under
  test is not (the owner, 17:24: "where fast must be understood in spirtit and not in word by word").
- **Outside `argus/api-contracts`, no new test unless one is meaningfully missing.** Even a fast test is written only
  when it guards something real that no existing test guards, and it is worth keeping; first extend an existing test.
  A new test follows the naming and conventions of the tests next to it (Java: `<Name>Test` in the package of the
  class it tests; `<name>.test.ts` next to the file in the web components and the Agora), executes the real code and
  mocks only what is outside (network, databases, Docker, language models). A one-off check (e.g. the scratch copy
  with a renamed name that a contract test must fail on) is a throwaway in a scratch folder outside the repo, never
  committed.

## Goal

- **An API refactoring, with no regression** (the owner, 18:45). The plan improves the APIs and breaks nothing that
  works in DataPallas today: what works now keeps working after every TODO, in the desktop app and on the server alike
  (every screen and flow; bursting, generating and distributing documents; dashboards, the canvas and the Agora; the
  embedded web components; the samples; the customers' bursting scripts and settings files, through the updater). An
  API's shape changes (names, paths, options, keywords); what DataPallas does with it does not, because every caller
  in the repo moves with the API in the same commit. The only intended changes in behaviour are the faults this plan
  fixes (Findings) and a screen changed for a real need (the first section at the top). A name, option or mode an
  outside caller used that this plan replaces or removes is not kept (NO BACKWARD COMPATIBILITY); everything in the
  repo works with the new API. The full set of UI tests, every Playwright spec and every Robot Framework test, runs
  before the release and never while this plan is implemented (TESTS), so each change is written with special care not
  to break what works, never leaving that to the release run.
- Every important API contract between DataPallas components is written down in one place, `argus/api-contracts`, and
  guarded by fast tests that execute the real code (the real DataPallas server, started once for the whole run, the
  real parsers, the real Svelte compiler, the real web component bundle) and mock only what is outside DataPallas
  (language models, Letta, outside web services). A pass means the contract holds in the real code; a failure means a
  real API changed.
- The public APIs (the first section at the top) read as good APIs for what they do, for the people and outside
  systems that call them as much as for DataPallas itself, and get the most care; the other APIs are made good too,
  none skipped or ignored.
- A change that breaks a contract without the author meaning it fails a test whose message names the contract and
  says how to make the change on purpose: update the contract file in the same commit, so the diff records the
  decision. An AI agent makes it only once the owner says OK (the first section).
- The CLI, the REST API, the web components, the Agora's calls, the agents' routes and Chat2DB read as members of one
  whole: one name per concept, written in each layer's own style, and each paradigm (jobs, configuration, data and
  queries) designed well for its own use, with one way to do each job.
- The REST API and the CLI are each split into areas drawn around DataPallas's core use cases (bursting, generating
  and distributing documents; the data behind dashboards, datatables, pivot tables and cubes; the canvas; connections;
  embedding), named in their words and the same in both where both serve the use case, and never worse than today for
  the people who call them. The helper APIs (system, files, users and access) stay catch-all areas on purpose.
- Every caller signs in one of three ways, by what it is: a person (the DataPallas session), a machine (its own named
  token, with only the roles it needs), a visitor of an embedded page (a short-lived embed token or a share link).
  Every surface (the REST API, the Agora, Chat2DB, the WebSocket) asks DataPallas the same question the same way.
  Nothing answers without one of the three, except the few endpoints that are open on purpose, each listed with its
  reason.
- The REST API reads like a classic REST API and the CLI like a classic CLI; where both do the same thing they use the
  same meaningful names, and neither takes the other's shape.
- The web components are coherent inside each component and across components: the same thing has the same name and
  the same meaning everywhere, and the flow UI -> server -> UI reads naturally.
- A static HTML report shows the current contracts of each big component, with warnings (tooltips) where something
  is not yet aligned, reusing existing tools' output (springdoc's OpenAPI and Swagger UI) where it exists.
- The smaller APIs (the WebSocket messages, the desktop shell's channels, Chat2DB's routes, the portal samples' calls)
  are written down and guarded too, and made good enough, not perfect.
- The Groovy DSLs (report parameters, chart, tabulator, pivot table, slicer, cube) and the data scripts read like
  good Groovy: natural and self-documenting, with no needless keyword and no Java ceremony (imports, constructors,
  `return`, parameters parsed by hand, helpers copied into every file). Each DSL's keywords mean what they say for what
  that DSL describes, and the same concept has the same keyword in every DSL, under one short set of conventions.
  The JSON options of the JSON-only widgets and the code the canvas generates follow the same conventions.
- No backward compatibility (the section "NO BACKWARD COMPATIBILITY", the owner's rule): every API is written the way
  it should be now, and every caller in the repo moves with it in the same run; no old names, no aliases. The only
  exception is the protected area that section lists: customers' bursting scripts with their lifecycle and `ctx`, and
  the bursting settings files with their `${...}` variables, which change only together with the updater rule that
  rewrites the customer's old file; and the markers in customers' own documents, which never change.

## The owner's words (binding; quoted from the chat of 2026-12-03, times UTC)

11:48, the frame for the whole work:

> 3. web components itself their API as webs components to be coherent for what they need to achieve but also
> coherent between themselves (same things to be called have the same semantic meaing between components) 4. How web
> components communicatef with the server it is probabably the rest API - a different area of it - the coherency must
> follow from the web components API towards the server rest API they shoudl look like they were designed to work well
> together and 'to make sense it reads naturally through the whole flow how information flows fromt eh UI to the
> server and back)

> 7. Everything to be coherent where coherency makes sense (dont push more than needed, dont try to be perfect it is OK
> to be imperfect we need first a 'it works and it is reliable day to day usage application not perfect in theory
> application whic covers each and every case which nonody needs)

> 8. Authentication system to be coherent between all these flows - not adhoc solutions found for different adhock
> problems which happeneded at different times and had to be found a solution and each and every soltun was different
> - investigate from this point of view - try to think and propose me a 'coherent and pragmatic plan to improve the
> current situation make it better even if not perfect'

12:43, the module:

> I am thinking to make a separate new different maven module project next to existing bkend/reporting bkend/server
> like bkend/api-contracts in which we add 1. the junits 2. but also the nodejs needed tests for webs components and
> posisbly the python tests [...] I really want a clear single place to check all contracts

12:52, the report:

> could this bkend/api-contracts/ also generate me a clear static HTML report with the current contracts for each big
> component to easily browse and see the current state + eventual points small warnings (tooltips!) for things which
> are not well enough aligned or not coherent enough and could be improved + [...] our html report ideally should not
> generate the same but use/embed the existing open api generated HTML from its current location) but for things which
> do not exists (web components, python) generate ourselves the equivalent HTML which looks similarly

13:11, this plan:

> while each layer respect its way of doign and naming things done force java into TS svelte and dont force web
> components into Java backed but where it makes sens to align and it is easy to aling align by respecting each others
> specifics

> 3. rest API interface - make it semantics classic API 'what you woudl expect from such a REST api' semantic endpoints
> and arguemnts/parameters, reading the API should be crystal clear how to use it even without reading its docs form
> the conventions, names, and specific docs (OpenAPi) for these

> 4. Where it makes sense the rest and cli must match use the same semantic meanigfull names arguments etc but still
> one should be classic rest one should be classic CLI well thoughtt

> 5. [...] I believe the rest API needs a job like API for managing jobs for repor bursting generation but also a data
> like API for the DataPallas Agora canvas and explore data kind of scenarious- and for the pivot table and OLAP kind of
> queres - different paradigms - again respect each paradigm while still showing coherence 'these were clear designed
> together'

> 6. All tests must be fast unit test kind of tests with mocked external calls services yet executing and checking the
> real actual APIs (mocked what needs to be mocked what is 'external' but the real meat should be actually executed and
> run for real) if I change APIs without paying attention these test must catch protect me

13:28, what the plan must cover (draft 1 answers it):

> Does the current plan Yes No covers 1. security/authentication to be as coherent and as 'common' as coherent as
> possible no matter which flow the data and requests are coming from? (I said ideally as common as possible but be
> wise pragmatic do not take my word for word understand the meaning of what I need - and proopse me good solution dont
> go to extreme into what I ask - this is true for all 2. web components their individual API to be coherent for each
> one what is the purpose of it and follow semantic and naming conventiosn but also in between different components
> keep the same conventions of the parts which make sense and are comomn or similar - rest must be be coherent as a
> good classic rest API but also match the semantics of the rest api 3. rest API with its different sub areas 4. cli
> with its differnt sub areas of use cases be coherent as a good cli but also match the semantics of the rest api 5.
> DataPallas Agora and Pivot tables with their own OLAP kind of needs is the client part & the server rest part good
> for that - while still integrating into the whole product set? 5. Chat2db APis 6. Agents API 7. All other not so
> important but 'still try to make them good enough' APIs which are not core but are needed to make the whole product

13:34, approving draft 1's additions:

> yes add them to the README and write the private plan

14:02, backward compatibility (binding for every TODO; one word left out as `[...]`):

> THE OWNER DOES NOT CARE ABOUT BACKWARD COMPATIBILITY for most of the API surface (except for the report bursting
> lifecycule and scripting report bursting for which there are existing scripts written and, if possible, we should
> pay attention there when we change it - but either there we have some automatic way to migrate old scripts to new
> versions so we might be able to do changes there and change the automatic migration to handle our new changed API
> there) other thant that I do  not care and I specifically dont want anythig of the 'let keep it backward compatible'
> [...] - you cna change whatever it makes sense to create a good API now without caring about keeping backward
> compatibility - I do not want 'with old names still accepted' and I do nto want anythingl like or any alias like to
> be kept only for the sake of backwarfd compatubility 'Keep one jasper and one test-sms, the other as an alias' I want
> to get our APIs written as we would write them properly without worrying (really I do not care) about backward
> compatibility

14:13, answering open question 7 (bursting settings files; the `burst` command lines):

> I agree more with the first - if we change it we need to update also the automatic migration scripts - I agree
> less with the burst cli - we can freely changed, if it makes sense to change no backward compatibility worries here

14:22, the Groovy DSLs (TODOs 28-34):

> We need to add a new big TODO (or set of TODOs) to our document 1. The existing groovy DSLs 2. There is a set of
> different existing DSLs for various uses - find these yourself - they also have junits existing - find them yourself
> - similar with the web components these are APIs also (and important ones) - review them to be meaningfull, cohere,
> effectively achieving what they intent - follow how a good groovy powered DSL shoudl look like (no needed keywords,
> not neeed verbosity the kind of java needless vernosity) make sure the keywords semantics are correct for what each
> DSL is supposed to do, follow naming conventiosn for similar things inside each specific DSL but also across DSL
> they must look coherent individually but also as a set of DSL of the same product, dont care abotu backward
> compatibilty here also (really dont care) but care the DSL to be meaningfull, semantic and very readable even self
> documenting only by reading - follow a mimimum but clear set of convetions across - remove needless protocol like
> 'public static void main(String[] args)' needless protocol - make sure each DSL script will read naturally, be
> coherent in iself but also follow clear naming conventions and conventiosn with all other DSLs from DataPallas -
> does that make sense?

14:41, the JSON widgets, generated code and the cube DSL (answers open question 8; TODOs 28, 31-34):

> 'Seven widgets are set up with JSON only: value, detail, gauge, progress, sankey, trend and map.' JSON api should
> also be coherent and make sense but not as important as the DSL the DSL is written also by human I believe the JSON
> api for other components is generated code from the UI user's actions + the same for this 'The data scripts
> (<reportId>-script.groovy) are where most of the Java-style clutter is, so the plan covers them too.' this is also
> (mostly) generated code but, why not, generated code must also look well, work well and follow conventiosn + related
> with 'Open question 8, for you: should cube keep [vendor]'s snake_case, and pivotTable keep pivottable.js's names?
> My default is camelCase DataPallas words in both, like the other DSLs. A borrowed name stays only where it's also
> the plain word (rows, cols, sql, measure, dimension).' I agree with 'My default is camelCase DataPallas words in
> both' + I do not like that you associated 'should cube keep [vendor]'s snake_case' our DSL with [vendor]? How did
> you come to make this association? Do we have [vendor] mentioned in our code in real code or in comments? I would
> like our cube DSL to be  agood API DSL for configuring cubes effectively but have its own personality - I dont want
> this to make ti a cheap clone of [vendor]? Is it not a cheap clone of [vendor]? How did you come to make the
> association? Can we make it our own good cube config DSL with its own personality? (but, again, do not take my works
> to extreme - if some names and keywords from [vendor] simply make sense and are semantic and clear - keep them - but
> otherwise we must have our own personality - but not at the cost of changing for the sake of not doing the same)

14:52, the cube DSL's own personality (TODO 31; the product names in the quotes are replaced by [vendor] and
[vendor names], as the owner asked here):

> [...] add a separate dedicated TODO about 'out own personality' where we should make sure we have our own
> persoenatliy for our own Cube DSL including to remove references/comments to any similar '"the same vocabulary used
> by [vendor names]".' - even if we borrow ideas and conventiosn from them - even in our plan mention to remove any
> vendor name from comments without actually specifying the cube vendor name - make it a DONE criteria that no
> specific cube vendor name remains in our comments and/or code and that our cube dsl API has its own personality (but
> not at the cost that we change and rename everythign for the sake of changing - I will still read or cube DSL and
> REQUIRE IT MUST be semantically meaningfull to a high degree, it should read like english, it should be self
> documentign only by reading it)

15:04, names that reveal intent, the CLI included (Rules; Conventions, CLI), answering my note on `rbDevPrinciples.md`:

> '"Names that reveal intent" is what the plan asks of the DSL keywords, REST and web components.' + the cli interface
> (which anyway must match the REST interface - but not at all costs rest must still feel and read like a good rest
> interace and cli must still feel and read like a good cli interface even if they borrow and reuse names and
> idetifiers and parameter names to be the same)

15:09, against a breaking-changes list (my draft had added one; removed again):

> which points from rbDevPrinciples.md you said is good to incorporate? is this done already? I am afraid that only by
> adding 'Hand-over (TODO 35): write a "Breaking changes" list for the CHANGELOG and release notes, with each old name
> and its new name, per API. It's documentation only and keeps nothing for compatibility.' or similar the implementor
> will deduce backward compatibility is important and add me extra boilerplace [...] supposed to 'we need to keep this
> backward compatible'

15:19, the website (TODO 40):

> 'One similar item I kept: the hand-over still lists "what changed for the website's API and CLI pages". It's there
> so the website describes the new API, not to help anyone stay compatible. Say the word and I'll drop it too.' Yes,
> actually make it an explicit TODO to update the website with the new cli and REST documentation updated to the
> latest

15:26, the tests (the section TESTS):

> Does the plan clearly says that existing code including unit tests and all related tests including e2e and robot
> framework must be updated as per the API changes - but here there is a nuance - during the impmenetaiton of our plan
> itself I want all fast tests unit tests, compilation, linting to be executed as needed - but I dont want any of the
> slow e2e tests of robot framewkr test to be executed - I need the plan to be implemented fast and accurately -> thus
> all code must be written high quality but only fast unit tests , linting, compilation should be executed during
> implementation - Also I dont want any new test written (even if fast) UNLESS it is meaingfully measing, even if
> indeed we need it and it is really adding serios value and it was missing - new tests must be written following the
> existing namring and conventiosn - make this clear in the plan DO NOT RUN ANY SLOW e2e or robot framework test (but
> update their code to be up to date)

15:33, only the UI tests are not run (the section TESTS):

> 'no Spring/Testcontainers/database tests, no full JUnit suite, no build or pack, no started stack. Their code is
> updated by reading, and each TODO's note says whether each one would have failed without the update.' this I will
> let them run they are not so slow what I actually want to exclude ar ethe UI tests playwrightg and Robot Framework
> (I will run these separately before the release but I dont wnat to run them while implementing this plan)

15:34, `argus/api-contracts` is made of tests (the section TESTS; "[...]" is the rule "No new test unless one is
meaningfully missing", pasted from Claude's reply):

> '[...]' this rule should not apply to our new project [`argus/api-contracts`] in fact our new project is the heart
> of everything its implementation itself should be a set of fast unit tests (mocked external services) to proove the
> api contracts exists and are checked -

15:41, one folder per API (the section "How the contract tests work"):

> now lets speak a bit the folder structure how to organize [`argus/api-contracts`] I suggest a subfolder per each API
> we need to cover rest, web-components, cli (much of the code shared helper with API even if separate interfaces they
> must follow the sanme naming etc but each one with rest or cli specifics), dsl, agora, chat2db, agents etc

15:45, on Claude's proposed tree:

> yes write it into the plan as shown + should we add also an 'other' subfolder for the API/items which dont clear map
> to and exisitng and are not so important but we still need to check (maybe not so much) a bit?

15:46, the languages (answered in "How the contract tests work"):

> how you handle that some will be java code and some other will be python chat2db/ routes.txt samples/ (request,
> stream) and web-components/ custom-elements.json tests: declared API, behaviour per data widget, JSON-only widget
> options might be TS code?

15:52, no Maven plugin: one Java project, a package per API (the section "How the contract tests work"):

> 'Java tests: under <folder>/java/, named <What>ContractTest. One plugin in the pom (build-helper-maven-plugin) adds
> each folder's java/ to Maven.' why we need this? we have a single java project with few package folder subfolders -
> show the proposed folder structure for [`argus/api-contracts`]

15:59, on the next proposed tree:

> chat2db and python are missing?

16:01, the Python lane and the suggested structure (answers open question 5):

> yes write it into the plan with the python lane + suggest this folder structure in the plan (but say it is open to
> changes, if some better things will make sense)

16:12, a `security/` folder (TODO 35) and the existing tests (Context, "Existing tests near the APIs"):

> security subfolder we are missing? + a question please check the existing java units + typescript unit tests which
> ones of the existing tests are actually tests for checking the API of their respective components for instance we
> have junits for the DSL - and we have some junits for spring framework rest API and we have some typescript unit
> test for some web stuff though I am not sure that is related and some tests for authentication side of things can
> you please investigate yourself and list me what you find in this regards?

16:18, on Claude's answer:

> yes write both into the plan

16:25, can tests that mock what is outside prove the real thing? (the section "How the contract tests work", "What
makes a pass true"):

> what I want to ask you I did ask you write all tests in [`argus/api-contracts`] as fast unit test and mock all
> external interfaces (to make them fast) but in the same time I asked you 'these test must actually test the real
> meat' give me confidence if the pass things are working if they failed they were really executed over real targets
> and it means I broke a real API - doest that make sense? is it impossible to meaningfully acheive what I asked for
> instance how can you run tests of the real REST api server if I ask you to mock it - you will need to fool me and
> give me the impression these tests are real only because I asked you something which is not possible and does not
> make sense?

16:31, the real DataPallas server, started once (the sections TESTS and "How the contract tests work", "The started
DataPallas server"):

> yes write these into the plan + I would say even further + start the real DataPallas Server if that makes sense and
> if this makes everything 'much more true' and execute tests over it - would that help? would it add real added
> values and 'truelffulness' - if I remember correctly it is fast to start the spring boot with the app and if you
> start it only once for all the tests (and not for each and every test) it might make sense - but then we have Agora
> you might ask why not start Agora also - does it make sense? is it fast? When I say 'I dont want slow tests I need
> fast ones' I am not absurd I am thinking to tests which take tens of minutes of hours like e2e UI tests - starting
> servers once which take only few tens of seconds I am perfectly fine with

16:37, the Agora (the section "How the contract tests work", "The Agora is not started"; open question 9):

> agora needs docker - so it might be slower - and then if comes 'we execute the tests over production built which is
> slower or dev build which is faster but might not proove anything if passing - or maybe it prooves to test APIs
> endpoints it might not matter if production of dev build APIs either respect a contract or not

16:42, answering open question 9:

> agree, no Agora start - keep it as written

16:45, the public APIs (the first section at the top; the rest of the list came from Claude's answer, approved at
16:47):

> All APIs are important but some are more important - the ones which real humans would also use - and these are 1)
> cli 2) rest 3) DSL humans will write and read DSL configuration 4) web components are supposed to be embedable in
> external websites which are not datapallas in that moment humans will read and use their API to configure them so
> these APIs specifically must be written know that humans will read and write them and their documentation - and the
> same APIs must be consumed by our own application while using thse components but the API surface itself must be
> clear and a good API for what their are supposed to do (not that the other APIs like websocked or chat2db I dont
> care they should also be good - but the ones which are core and people consume are more important) - Do you see
> other APIs which I missed and which the humans will use?

16:47, approving Claude's proposal (the variables and the document markers, TODO 7; the install files in `other/`;
open question 10) and the bursting lifecycle (the section "NO BACKWARD COMPATIBILITY", the protected area):

> Yes the scripting and bursting lifecycle is another one and is important (this is the only one I have backward
> compatible requiremnts - but even this, if needed, we could change but we need to update the automatic migration
> scripts to migrate existing scripts)

16:49, on Claude's label "people use these first" (the first section at the top: the public APIs):

> 'A "people use these first"' this is not strictly true but it does not matter - our DataPallas system is the first
> consumer and the most common one but people and humans or other external systems might need them (and will probably
> will) at some point

16:53, answering open question 10, and on Claude's proposal (Goal, the protected area, TODOs 7 and 40; "[...]" is
Claude's proposal as the owner pasted it: the public APIs, the `variables/` folder, the document markers frozen, the
install files in `other/`):

> agree with open question 10, keep the variable names + write this into the plan if not already - given my comments
> also '[...]'

16:58, the public APIs more prominent, and the owner's words read by their spirit (the first section at the top):

> Highlgth the APIs which people or extenral systems might call (for instance embedding the web components into
> external websites) as more proeminent for the implementor not to ignrore the importance of these APIs - but again
> tell the implementor to understand the spirit of what I need and not to take each and every word I say as bible (and
> because of that to over implement or implement things which I did not ask and the implementor assumed because it
> took my words too strict)

17:04, the other APIs are not skipped, and DataPallas fits the good API (the first section at the top; Phase 3):

> 'The other APIs must still be good, with less polish.' this is like an invitation to skip or ignore them 'with less
> polish.' which I do not want + here 'Each is designed for a reader outside DataPallas, not shaped by what
> DataPallas's own screens need. It quotes you: the API "must be clear and a good API for what their are supposed to
> do".' actually I believe if the API is written well for humans then DataPallas itself would naturally be able to use
> it without 'extra adaptations or hickups' if this is not the case and the API itself indeed is good and meaningfull
> for human then, it is extremely likely, that DataPallas itself hides a usability (it is implemented even int eh UI
> itself) more combersome thant it should - because the API is well written and is simpler -> then the DataPallas must
> be changed to use it properly and in a good usability way 'it makes sense, this is how it should be' + adapt
> existing DataPallas e2e tests as per the new usage (without running the slow e2e tests see the rule of not running
> slow e2e and robot framework tests)

17:11, the API and the screens that use it, judged together (the first section at the top; Phase 3):

> 'Where DataPallas's own code or screens don't fit an API that is good for people, the API is not bent to fit them.
> The misfit most likely shows a DataPallas screen or flow that is more cumbersome than it should be. DataPallas then
> changes to use the API properly, and its screens become as simple to use as the API ("it makes sense, this is how it
> should be").' but in the end both the API + the UI screen (its usage) must be evaluated together as a whole that
> indeed ("it makes sense, this is how it should be" I dont want to see akward UIs because we did things automatically
> without much thinking and consideration for the user and that indeed "it makes sense, this is how it should be" for
> both API and UI usage (but again if API is indeed as it should be the UI would naturally follow=

17:13, the API may do more than the UI; a screen changes only for a real need (the first section at the top; Phase 3):

> + it is OK for the API to me more powerfull (contain optional things) vs the UI - t idea is to keep the UI as is but
> do only minimum necessary changes when a API change 'this is how it makes sense to be' hightligts and obvious UI
> issue (we need to adapt the UI for the new API) if obvious issues are found in the UI they should be fixed but (and
> existing e2e adapted) never do more changes than needed never change UI without a real need - but a real need is a
> real need

17:24, every test a behaviour, BDD style, and "fast" read by its spirit (the section TESTS; "How the contract tests
work", "How each test is written"; "[...]" is three words pointing back to the chat above):

> next thing - [...] the core of it are the new unit tests which are supposed to write here
> [`argus/api-contracts`] + the needed API refactorings to make sure the APIs meet what we discussed and we write them
> as 'contracts' to be automatically unit tested and checked - and these automatic unit tests checks must be fast -
> where fast must be understood in spirtit and not in word by word (I will stupidly mock everything becuase he told me
> fast unit tests - for instance starting real spring boot datapallas server is accepatable it takes only few seconds
> but will make the tests much more realistic and trustable - but the whole set must be trustable and execute as much
> as possible the real target do not mock what we are supposed to test but mock external APIs which are not the target
> we test it) - I spoke too much and I did not say what I want to say - each unit test must be meaningfull in what
> contract of the specific API is actually testing - it should be easy to test what it does and its goal and
> expectations are write each test like BDD testing or part of Behavior-Driven Development) - are you familiar with
> Spock is a BDD-style developer testing and specification framework - use it if it helps but more importantly that
> that is to write the tests itself following such philosophy - it is not a hard requirement to use the spock library
> itself (only if it adds real value) but it is a hard requiremnt to write all tests in that spirt (includign java,
> typescript, python tests) - group the subfolders (packages in java) as per the API is testing and separate files for
> each use case with more tests and separate BDD like tests for each contract which we need to assert - does that make
> sense?

17:28, on Claude's answer (Spock on the JVM; `node:test` and pytest in the same shape; the spec names):

> yes write it into the plan

17:39, failing tests and lint findings (the section TESTS; TODO 3):

> I need to add one more thing now sure if a separate TODO or a ending criteria for eahc of the existing TODOs -
> currently the code linting gives many 'warnings' some more critical some less - this is throught the project in all
> java, node typescirpt or python code - angular also - I would like when taking the opportunity now to refactor the
> APIs to also close the TOP n most important meaningfull linting errors no matter if java typescript angular or
> pythong or nextjs - I let your wiseness to decide what correct N must be when I say fix TOP n linting errors for the
> code you are changing and you are anyway compiling / unit testing - maybe be 5 or 10 or 20 you choose what top N
> gives real value while being realistically that 'we actually need to deliver this in reasonable time' + if there are
> existing tests which fail or real linting error do not ignore them evne if you did not introduce them and we in
> existing code -> FIX AND CLOSE THEM meaningfully in the way in which is actually the proper way to fix it - does
> that makes sense?

17:50, approving Claude's proposal (up to ten lint findings per TODO, the most important first, a ceiling and not a
quota; failing tests and broken tools always fixed; TODO 3), and how a finding is fixed (the section TESTS):

> 'Shall I write it into the plan?' Yes do it + make sure the code for fixing the linting errors is meaningfull for
> what the code is supposed to do and in the context of the code - I dont want to fill my code with meaningless checks
> only to make the linter happy - even if in the specific context of the code execution that would could never happen
> because of how the context is - it is tremendous impotance to fix the linting errors but not for the sake of marking
> a checkbox but to meaningfully improve the code - I dont want to see AI slop only because I asked you to clean the
> linting error - 'it makes sense given the context which I took the effort to understand' is of tremendous importance
> + the linting errors must be fixed in a meaningfully way - like a human would - not robotically without making much
> sense - and fix the 'TOP n' linting errors which are most relevant for humans - not for robots - and, of course,
> linting errors must be fixed (before committing) for the new code you'll be writting also [`argus/api-contracts`]

17:53, the plan checklist, points 5 and 6 (pasted; Rules, Commits; open question 1; the section TESTS):

> 5. Is it says to commit with a clear brief 'to the point' commit message after each TODO is implemeted and without
> adding yourself as Co Author?

> 6. Is it saying clearly no slow e2e or robot framework are allowed to be executed during this plan but fast unit
> tests or even other tests all but not slow UI tests or robot framrwork are allowed and encouraged - the idea is to
> implement this plan with high quality deliverable and in a fast way

18:12, the areas of the REST API and the CLI (Goal; Conventions, "Areas"; TODO 15; "[...]" is an answer about another
plan):

> [...] this is important Does the plan says that most APIs for instance REST, cli (which they should be coherent each
> other) each one has their own sub-areas for the specific use case functionality they carry on? And these sub-areas
> must be wisely choosen / name domain driven design boundaries for what the respective area it is supposed to
> existing and cover? Also usage of how people use (in REST and CLI) most common use cases (read the website mdx docs)
> must play a role when deciding the correct separation - the current separation is a good starting point but it
> should not be assume either correct either wrong - it should be double checked and used as a good starting point and
> asserted wisely if appropriate or not (job report bursting, generation etc, olap deliver data for dashboards
> canvases, datatables with pagination, pivot tables, cubes etc these are use cases) And this separation for the
> correct DDD meaningfull areas must me well thought, meaningfull and wisely decided. One more thing - Do not separate
> boundaries for the sake of making the perfect separation - for instance in teh API / cli itself you might find an
> 'catch all' area for System or 'fs' or similar - this might be the correct decisions for them dont try to separate
> them perfectly also they System and 'fs' are not core use cases of DataPallas (BI data platform) so I dont need to
> 'do perfect separation for System break it or fs break it perfectly' nope - I am not writing an operating system to
> care too much about System or 'fs' so put your effor to properly decide the boundaries of our core BI data use cases
> What is not core to DataPallas but still need it (like helper APIs) it is fine to keep them 'catch all' modules - it
> is even advisable to do so - is this clear?

18:21, how the areas are decided (TODO 15):

> yes write it into the plan + do a quick investigation now how is the current REST and cli separation vs. how it
> should be - read also the mdx docs I want to see how you would do it I dont want to finish with something which is
> worse than today

18:22, the same:

> read the existing e2e test files to understand the use cases

18:45, an API refactoring with no regressions; the UI tests run before the release (Goal; the section TESTS; "[...]"
asks for this review):

> [...] make sure the plan is saying clearly in the goal this is a API refactoring and no regressions should be
> introduced into how the application currently functions (what works now must continue to work, the idea is to
> improve not to introduce regression) + make it clear the full set of e2e tests + robot framewor slow tests will be
> executed before the release (but it must not be executed while implementing the plan only speciall attention must be
> given while writting the plan not to introduce regressions into the working app)

19:19, only fast runs; never the UI tests (the section TESTS; "[...]" is a line about the chain's watchdog caps):

> you are allowed to write good good and run fast compilations, linting and tests only specifically to implement this
> plan faster and hight quality [...] make sure the plan is clear that no tests are allowed no e2e and no robot
> framewokr only fast tests should be run and are encouraged to get hight quality deliverables back

20:41, no stop point, run start to end; the report (When to stop; TODO 17):

> nope, this is exactly what I wanted to avoid to stop me for minon things - NOPE make it run start to end - wisely
> take decisions yourself for instance for report put into the report 'what such a report would expect' the a left
> menu for each individual API and when I clickt eh left menu for the APi the right area would refresh to show me the
> expected info for the choosen API - what you can use existing well established tools to generate the specific part
> of report (openapi spect automatic from spring boot) do it and iframe embed the external report into ours - if such
> a well established tool exist use it if not write it yourself in a way compatible with these tools and maybe you can
> use them for viewing if you write the files into the correct expected format - bottom line - DO NOT WAIT FOR ME - DO
> IT - well correct adjust at the end

## Context / where things are

All paths below are relative to the Repo folder above. Branch main, trunk only. The repo is public
(github.com/flowkraft/datapallas).

The components and their APIs:

- **CLI**: picocli, the whole command tree in `bkend/reporting/src/main/java/com/sourcekraft/documentburster/MainProgram.java`
  (groups `job`, `connection`, `system`, plus `jasper`). Launchers: `asbl/src/main/external-resources/db-template/datapallas.sh`
  and `datapallas.bat`.
- **REST API**: Spring Boot controllers under `bkend/server/src/main/java/com/flowkraft/` (181 live endpoints).
  springdoc-openapi 2.8.6 (`springdoc-openapi-starter-webmvc-ui`, `bkend/server/pom.xml`) is on the classpath; its
  `/v3/api-docs` needs a signed-in caller. The server runs engine work through CLI argument arrays:
  `jobs/services/JobExecutionService.java` (`DocumentBurster.execute`), `starterpacks/services/StarterPacksManagementService.java`
  (`new MainProgram().execute`), and `system/controllers/SystemController.java` (feature-request starts the launcher
  as a process).
- **Web components**: Svelte 5 custom elements in `frend/rb-webcomponents/src/wc/*.wc.svelte` (18 tags), shared code in
  `frend/rb-webcomponents/src/shared`, build entry `src/wc/web-components.ts`, bundle `dist/rb-webcomponents.umd.js`.
  Tests: `npm test` = `node --experimental-strip-types --test src/**/*.test.ts` (39 files).
- **Angular UI**: `frend/reporting/src`, every server call goes through `ApiService.request()` (`BACKEND_URL = '/api'`).
- **DataPallas Agora** (its web app, Next.js): `asbl/src/main/external-resources/db-template/_apps/flowkraft/agora/ui-startpage`
  (below: `AGORA/`). Server calls: `AGORA/lib/rb-api.ts` (its one DataPallas client), `AGORA/lib/chat2db-access.ts`,
  the proxy `AGORA/app/api/dp/[...path]/route.ts`, access rules in `AGORA/middleware.ts` (`AI_ROUTES`).
  Tests: node:test files run with `npx --yes tsx@4.21.0 --test <file>`.
- **Agents**: their routes in the Agora, `AGORA/app/api/` `agents-lc`, `a2a`, `a2a-agent`, `openai`, `voice`,
  `voice-lc`, `workspaces`, `agent-boards`, `agent-plans`, `agent-actions`. Their skills:
  `asbl/src/main/external-resources/db-template/_apps/flowkraft/agora/.skills/*/scripts/*.py`; they call DataPallas
  through `.skills/_shared/datapallas_api.py` (`explore-data-canvases/scripts/canvases.py`).
- **Chat2DB**: FastAPI service in `asbl/src/main/external-resources/db-template/_apps/flowkraft/agora/helpers/chat2db/py`
  (`api.py`: `/api/health`, `/api/connect`, `/api/ask`, `/api/ask/stream`; `chat2db.py`, `datapallas.py`
  (its calls to DataPallas), `letta_chat2db.py`). No port of its own: the Agora reaches it through `AGORA/app/api/chat2db/route.ts` and
  `AGORA/app/api/chat2db/connect/route.ts`, after asking DataPallas (`AGORA/lib/chat2db-access.ts`).
- **The smaller APIs**: the WebSocket (STOMP over SockJS at `/api/ws`, topics in `bkend/server/.../common/Constants.java`
  and `websocket/WebSocketConfiguration.java`; the Angular side `frend/reporting/src/app/providers/websocket.service.ts`);
  the desktop shell's IPC channels (`ipcMain` in `frend/reporting/app/main.ts`, called by the Angular renderer); the
  portal samples, which call DataPallas from their own backends (`_apps/flowkraft/grails-playground/.../RbUtils.groovy`,
  `_apps/flowkraft/next-playground`, the two billing portals under `_apps/flowkraft/xx-custom/_examples`).
- **Sign-in today** (`bkend/server/.../security/SecurityConfig.java`): people sign in to a session (form, LDAP, OIDC,
  SAML; `/api/auth/me` says who); machine callers send the installation key (`X-API-Key`, `ApiKeyAuthenticationFilter.java`);
  embedded pages send a short-lived embed token or a share link (`bkend/server/.../embed/`). A table for named
  per-caller tokens, `api_token`, exists (`iam/IamDatabase.java:187`) and nothing reads it yet. The Agora checks its own
  routes in `AGORA/middleware.ts` and asks DataPallas for Chat2DB's.
- **Groovy scripting**: `BurstingContext` (`bkend/common`); the bursting scripts (`scripts/burst`); the data scripts
  (`<reportId>-script.groovy` in a report's folder), run by `bkend/reporting/.../scripting/Scripting.java` with two
  bindings, `ctx` and `log`, and written by the canvas export
  (`bkend/server/.../exploredata/export/ScriptAssembler.java`).
- **The Groovy DSLs**, each a `*Script` class whose public methods are its keywords, a parser and an options class:
  `reportParameters` (`bkend/common/.../common/reportparameters/ReportParametersScript.java`, with `ParameterTypes`,
  `ParameterValidator`, `ReportParametersHelper`); in `bkend/server/.../reporting/dsl/`: `chart`, `tabulator`,
  `pivotTable` (`pivottable/`), `slicer` (named: `slicer('id') {...}`) and `cube` (with `CubeRules`). `dsl/common/`:
  `BlockFormEmitter` and `BlockFormRules` (options -> DSL text), `DslController` (`/api/dsl/{type}/parse|serialize`),
  `DslCheck` (what is wrong with a text, by line; the words from the setters with `Takes`, a library's own from
  `src/main/resources/dsl/widget-words.txt`) and `DSLPrinciplesReadme.java` (today's DSL rules: one block form, the DSL
  map as the settings and the render input of a canvas widget, a mistake told where it is made). `dsl/jsononly/`: seven widgets configured by JSON only (value, detail, gauge,
  progress, sankey, trend, map; its `README.md` says why; the canvas config panels write them, exported as
  `<reportId>-<kind>-config.json`). Shipped files under
  `asbl/src/main/external-resources/db-template/config`: `*-report-parameters-spec.groovy`, `*-chart-config.groovy`,
  `*-tabulator-config.groovy`, `*-pivot-config.groovy`, `*-cube-config.groovy`. Also writing or reading them: the AI
  prompts (`bkend/server/.../ai/prompts/`: the `*DslConfigure` classes, `DashboardFromCubeDsl`,
  `GroovyScriptFromCubeDsl`, `SqlFromCubeDsl`, `DashboardBuildStepByStep`), the skills
  (`agora/.skills/datapallas-semantic-layer-cubes`, `olap-data-warehouse-analytics`), the Agora
  (`AGORA/lib/explore-data/dsl-sync/*.ts`, `AGORA/lib/explore-data/code-view.ts`,
  `AGORA/components/explore-data/config-panels/DslCustomizer.tsx` and `CodeEditor.tsx`) and the Angular UI (`frend/reporting/src/app/providers/dsl.service.ts`). Tests:
  `bkend/server/src/test/java/com/flowkraft/reporting/dsl/` (`ChartOptionsParserTest`, `ChartDslUnknownKeysTest`,
  `TabulatorOptionsParserTest`, `PivotTableOptionsParserTest`, `SlicerOptionsParserTest`, `CubeOptionsParserTest`,
  `DslFullRoundTripTest`, the helper `CubeDslSamples`), `ReportParametersListDefaultTest` (`bkend/common`); tests that
  use the DSLs: `CubeConditionTest`, `CubeRuntimeServiceTest` (`bkend/server/.../cubes`),
  `BuiltinVariablesJourneyTest`, `EmbeddedReportsAccessTest`, `ReportingServiceRequiredFiltersTest`,
  `DashboardDemosStoriesTest`, and the e2e `frend/reporting/e2e/specs/features/canvas-mechanics.spec.ts`.
- **The website** (another repo, the `company-biz` checkout):
  `/var/kraft-internalsystems/projects/all-repos/src/company-biz/flowkraft/www/reportburster.com`, Next.js with MDX
  pages under `content/docs`. The CLI page `advanced/cli.mdx` (rewritten against the code on 2026-09-10, with a list
  of the CLI's rough edges), the REST pages `advanced/api.mdx` and `advanced/curl.mdx`; the DSLs and scripts in
  `semantic-layer/` (`dsl-reference.mdx`, `cube-examples.mdx`) and `advanced/scripting.mdx`. A push does not put the
  site live; that is a separate step the owner runs.
- **The updater** (`frend/reporting/src/app/areas/electron-nodejs/updater.ts`): when a customer moves to a new
  version, it copies their customized bursting scripts (`scripts/burst/*.groovy`) and settings files and rewrites
  known old names: `migrateScriptFile` (:924, e.g. `extractFilePath` -> `extractedFilePath`, old package names) and
  `migrateSettingsFile` (:658). The updater's upgrade tests are under `frend/reporting/e2e/upgrade` (Jasmine on Node,
  no UI; `npm run custom:test-jasmine`).
- **The build**: `asbl/src/main/java/com/sourcekraft/documentburster/assembly/NoExeAssembler.java` runs, in this
  order, `mvn -pl -asbl clean install -am -U` (every module's JUnit), then `npm run
  custom:compile-and-stage-web-components` (builds the web component bundle), then the rest of the pack. Linux
  (`asbl/ci/dp-ci.sh build`) and the Windows pack (`asbl/pack-datapallas.bat`) both go through it. The root `pom.xml`
  lists the modules twice (two profiles). `bkend/server/target/rb-server.jar` is a Spring Boot fat jar (classes under
  `BOOT-INF/classes`); no module depends on it today. The Linux CI image (`asbl/ci/Dockerfile`, on
  `maven:3.9.9-eclipse-temurin-17`) has Node 20 and `python3` (for node-gyp, :61), but no pip or venv.
- **Contract-style tests today**: only `bkend/server/src/test/java/.../EndpointRoleMatrixTest.java` with
  `bkend/server/src/test/resources/endpoint-role-matrix.txt` (180 `METHOD /path -> ROLE` rows, derived by reflection,
  about 1 s). The OpenAPI snapshot step of `dp-ci.sh` never produced a file (`/v3/api-docs` answered 401 in every run).
  Only JUnit runs in builds; the node test sets run nowhere.
- **Existing tests near the APIs** (each class's opening comment read on 2026-12-03). They test their own component's
  behaviour and stay where they are; the module reuses their samples and set-ups and does not repeat them. Only
  `EndpointRoleMatrixTest` is a contract test (it moves, TODO 4). In `bkend/server/src/test/java/com/flowkraft/`: REST
  over real HTTP (Spring Boot): the `*JourneyTest` classes in `embed/`, `iam/limits/` and `connections/`,
  `cubes/CubeRuntimeCsrfJourneyTest`, `cubes/AccessFilterFrozenChainTest`, `reports/DashboardDemosStoriesTest`;
  controllers called directly: `GroupsEndpointsTest`, `DashboardsEndpointsTest`,
  `ConnectionsControllerLoadConnectionTest`, `AdHocSqlGuardTest`, `JobManConfigurationTest` (the CORS methods),
  `DashboardControllerThemeTest`. Sign-in: `security/` (`EndpointRoleMatrixTest`, `SignInRedirectEntryPointTest`,
  `DashboardFramingTest`), `embed/` (`EmbedTokenAuthorizationManagerTest`, `EmbedTokenServiceTest`,
  `ShareTokenServiceTest`, the two `LockedParams*Test`), `iam/` (`IamServiceTest`, `CapabilitiesTest`, `federation/`,
  `dashboards/`, `reports/`, `limits/`), `cubes/AccessFilterGeneratorTest`; the machine key is exercised only inside
  `TryItLinkJourneyTest` and `UnlimitedCallersJourneyTest`. DSLs: the parser tests in `reporting/dsl/` (Chart,
  Tabulator, PivotTable, Slicer, Cube, `ChartDslUnknownKeysTest`, `DslFullRoundTripTest`, the shared
  `CubeDslSamples`); the cube's SQL (`CubeSqlGeneratorTest`, `CubeRuntimeServiceTest`, `CubeConditionTest`,
  `CubeSampleSqlExecutesTest`, `CubeSampleDesignTest`, `CubeFilesTest`, `GeneratedSqlAllVendorsTest`); parameters
  (`QueriesParameterTypesTest`, `DateParametersTest`, `PublishedScriptParameterTypesTest`,
  `EmptyParameterMeansNoFilterTest`, `SqlParameterLinesOffFormTest`, and the three in
  `bkend/common/.../reportparameters/`); `LimitsSandboxTest` (the DSLs compile in the no-scripts sandbox); data
  scripts (`ScriptAssemblerTest`, `ScriptModeWidgetsTest`, `ScriptsServiceDbSqlTest`). In `bkend/reporting/.../unit/`:
  the CLI (`CommandLineArgumentsTest`, `CommandLineConfigurationTest`, `WrongCommandLineArgumentsTest`,
  `CommandLineWrongProgramSetUpTest`, `DocumentBursterSimpleTest`, `JasperCliFlowTest`; none checks the arguments the
  server builds); the bursting scripts (`documentation/advanced/scripting/` runs the shipped sample scripts; 61 Groovy
  fixtures in `bkend/reporting/src/test/groovy`); the settings (`SettingsTest`, `ConfigurationTest`,
  `CustomConfigurationTest`). TypeScript: the web components' 39 files test helper functions, the nearest to the API
  being `report-query`, `parameter-controls`, `url-start-values`, `slicer-selections`, `pivot-data`, `session-request`
  (the CSRF token) and `dashboard-injection` (a shared dashboard's credential); none checks a component's attributes,
  events or methods. The Agora: `transports.test.ts` and `pictures.test.ts` (request bodies to the hub's chat
  adapter), `a2a.test.ts`, `actions.test.ts`; no test of its routes or middleware. `frend/reporting/e2e/explore-data`
  (Jasmine on Node): `sql-generation.tests.ts`, `cube-parameter-bindings.tests.ts`, `builtins-in-the-*.tests.ts`,
  `skills-wiring.tests.ts`. The key-proxy's two test files. No tests at all: Chat2DB (no Python test in the repo), the
  WebSocket topics, the desktop shell's IPC channels, the Angular app (no unit specs).
- **Variables, document markers and the install files** (read on 2026-12-03). The variables:
  `bkend/common/src/main/java/com/sourcekraft/documentburster/variables/Variables.java` (31 public name constants; the
  user variables read from `<i>value</i>` into `var<i>`, :177-183; the skip markers `<s>`, `<skip>`, :36-40), used as
  FreeMarker `${...}` in the settings' file names, folders, email subjects and bodies and upload paths; the website's
  `variables.mdx` lists them (e.g. `${input_document_name}`, `${burst_index}`, `${now_short_date}`,
  `${now?string["yyyy.MM.dd_HH.mm.ss.SSS"]}`). The burst token delimiters: the shipped
  `bkend/reporting/src/main/external-resources/template/config/burst/settings.xml:224-228` (`<bursttokendelimiters>`:
  `{` `}`, a second split `[` `]`). The install files: `asbl/docker/docker-compose.yml` (service `datapallas-server`,
  `SERVER_PORT` default 9090, `mailhog`); the website's `server/self-host.mdx`, `server/installation.mdx` and
  `server/scheduling.mdx`.
- **Starting the real server in a test** (read on 2026-12-03). Spring Boot starts DataPallas in about ten seconds
  ("Started ServerApplication in 8.368 seconds", the dev CI log of 2026-12-02). 13 test classes in `bkend/server`
  start it on a random port (`@SpringBootTest(classes = ServerApplication.class, webEnvironment = RANDOM_PORT)`, e.g.
  `ShareLinkJourneyTest`, `FullChainAuthorJourneyTest`), on a temporary installation they build first
  (`PORTABLE_EXECUTABLE_DIR` and `AppPaths` pointed at `target/test-output/...`, the shipped `settings.xml` and
  `reporting.xml` copied in, `NorthwindFixture.writableSqliteCopy` for the data), and sign in as a person before their
  requests; such a class takes 3 to 42 seconds in all in the CI build. Spring shares one started server between
  classes with the same configuration. The Agora: no lock file (its Dockerfile runs `npm install --legacy-peer-deps`);
  `next build` takes about a minute in the package's Docker build ("Compiled successfully in 17.5s", page optimization
  done at 61 s, same log); its tests that open its SQLite need `better-sqlite3`'s binary to match the Node and glibc
  that run them (on the server checkout today: `node:20-trixie-slim`).
- **Test tools at hand** (read on 2026-12-03). No Spock in the repo yet. Groovy 4.0.27 in `bkend/server/pom.xml`
  (:325-326); `gmavenplus-plugin` already compiles Groovy in `asbl/pom.xml` (:68). The web components' tests use
  `node:test`'s `describe` and `test` (e.g. `src/shared/auto-refresh.test.ts`).
- **The linters today** (measured on 2026-12-03, Claude's chat; TODO 3 writes the full baseline). Java: Error Prone
  with NullAway runs in `bkend/server`'s compile only (`bkend/server/pom.xml:528`); the CI build of 2026-12-02 printed
  734 warnings there, 731 of them NullAway, 2 DefaultCharset, 1 removal. SpotBugs and PMD run on demand in Argus's
  command (`npm run all` in `argus/`, also ESLint, Prettier, complexity, Spotless, Javadoc). Angular: `ng lint`
  cannot run: ESLint 8.20.0 stops at the first template, inline or HTML, with "Error while loading rule
  '@angular-eslint/template/eqeqeq': Cannot read properties of undefined (reading 'parserServices')". The Agora
  (`eslint.config.mjs`): 71 errors and 96 warnings in 434 files, mostly unused variables (58), `setState` inside
  effects (33, errors), missing hook dependencies (28), `any` (12). The web components: `svelte-check` reports about
  11 type errors (e.g. comparisons that can never be true, a `<script>` left open, a wrong argument count). Python: no
  linter anywhere.

### Findings (2026-12-03, read in the code, nothing run; each run adds to this list and strikes what it fixed)

CLI and REST:

- burst, generate, merge, resume, license and run-seed go through the CLI from REST, so both sides behave the same
  (TODO 18: the starter packs and the feature request too).
  Connections and queries do not: REST calls engine classes directly (`ConnectionsService`, `ReportingService`,
  `QueriesService`) and has drifted: ~~`connection list` defaults to all types in the CLI and to email in REST
  (`ConnectionsController:114`)~~ (fixed, TODO 19: both list all types); run-sql is a raw statement in the CLI (`CliJob:774-818`) and read-only with row and
  time caps in REST (`QueriesService:103-139`); the CLI's schema fetch writes the schema cache, REST's does not; the CLI
  can save an OAuth token, REST never does; inline test-email reuses the connection path segment as a report id
  (`ConnectionsService:149-161`); ~~a cancelled job is "failed" in REST and "cancelled" in the CLI~~ (fixed, TODO 18).
- ~~A connection copied with Duplicate stored the mask `******` as its password (an email's OAuth2 refresh token too):
  `PUT /api/connections/{connectionId}` put a masked secret back only from the file being saved, and a copy has none
  (since f14c385d).~~ (fixed, the e2e loop before 16.7.3, the owner's OK of 2026-12-07 18:32Z: the PUT takes `copyOf?`,
  the connection a new one is a copy of. A secret sent as the mask is the saved one, of the file being saved or else of
  `copyOf`'s, only while the server it goes to (host, port, a JDBC URL; for an email's refresh token also its provider,
  client, tenant and token URL) and the user stay the saved one's; else a 400 asks for it, and the mask is never stored.
  An edit that points a connection at another server types its password again.)
- ~~Three ways into the engine: `DocumentBurster.execute` (logs and log archive), `new MainProgram()` (services: no
  start or end line, no archive), a launcher process (feature-request).~~ (fixed, TODO 18: one, `DocumentBurster.execute`)
- Job tracking lives only in REST, in memory, 100 jobs (`JobStore:25`). ~~Resumes and polling-folder bursts are not
  tracked (`JobsController:284,331`; `PollScheduler:125`); after `PATCH resume` a job stays "running"
  (`JobsController:294`); a pause or cancel is probably overwritten by "done" (`JobExecutionService:104-107`).~~
  (fixed, TODO 18; also: a command that ended with an exit code other than 0 read "done")
- ~~CLI faults: `job status` and `job cancel` call a fixed `http://localhost:9090` (`MainProgram:268,350`); `--json` goes
  into the launchers' log file, so scripts never see it; `test-query` ignores `--sql-query` (`MainProgram:709`);
  `test-sms --id` is never used; `fetch-schema` does what `test-database` does.~~ (fixed, TODO 24: the installation's
  server address and API key; the launchers print a `--json` run's JSON; `test-query` runs the report's own query;
  `test-sms` takes no id; `fetch-schema` and `test-database` each do their own job)
- ~~CLI shape: `system service` takes free-form arguments that `ServicesManager.execute` (`bkend/common`) reads by
  position, so picocli cannot check or list them, and `service <category> <command>` without a service name (the
  synopsis allows it) ends in an index error (`MainProgram:1205`); `test-sms` exists twice (`connection test-sms`,
  `system test-sms`); `jasper` sits outside the three groups~~ (fixed, TODO 24); the licence state is `system license
  check` in the CLI and `GET /api/system/license/status` in REST (paired in `common/areas.txt`, TODO 24).
- ~~Dead code: `JobsService.doResume` and `doBurst` (no callers); `oauth/EmailOAuthController.java` (no
  `@RestController`).~~ (removed, TODO 18)
- Seen by TODOs 4 and 5 (2026-12-03): ~~`jasper` is registered twice, at the root and as `job jasper`
  (`cli/commands.txt`)~~ (fixed, TODO 24: only `job jasper`); the license endpoints are registered as `/api/system/license/`, with the trailing slash
  Angular calls (`rest/endpoints.txt`).
- Seen by TODO 6 (2026-12-03): ~~`config/_defaults/reporting.xml` has `<showadditionaltransformations>` (the class
  reads `showadditionaltransformation`) and `<transformationoptions>`, which no code reads (in
  `known-departures.json`)~~ (fixed, TODO 27: the singular, and the unread block gone); no settings loader sets a JAXB event handler, so an element the code no longer reads is
  skipped silently in customers' files; the `olap-data-warehouse-analytics` skill shows a one-argument
  `ctx.reportData(rows)`, which `BurstingContext` does not have (it takes the id and the rows); three running-total
  measures (`RevenueRunning`, `RevenueYTD`, `InvoicedYTD`) generate SQL only with a date (`cube-sample-sql.txt`).
- Seen by TODO 8 (2026-12-03): ~~`FsService.inspect` (Angular) asks `GET /api/system/fs/inspect/{path}`, while the
  server answers `GET /api/system/fs/inspect?path=` (no caller of `inspect` was found, so it looks dead).~~ (fixed,
  TODO 27: it asks `?path=`)
- Seen by TODO 9 (2026-12-03): ~~32 shipped `*-value-config.json` files have `label`, which neither `ValueOptions` nor
  `rb-value` has, and `g-dd-sales-overview-value-config.json` has `decimals`; the Agora map config panel writes
  `clicksFilter`, which `rb-map` reads and `MapOptions` has not (all in `known-departures.json`).~~ (fixed, TODO 34: a
  value config holds `field` and `format`, the label is the card's; `MapOptions` has `clicksFilter`) The server reads
  the JSON sidecars as plain maps, so none of these fails a load today. ~~`rb-value` takes `apiKey` and never sends it;
  the X-API-Key line is commented out in rb-chart, rb-parameters, rb-pivot-table and rb-report too (only
  rb-cube-renderer sends it).~~ (fixed, TODO 25: no component takes an API key)
- Seen by TODO 10 (2026-12-03): ~~`rb-report` hands its named tables and charts `report-id`, `api-base-url` and
  `api-key` but never its `embed-token`, so on an embedded page they are refused (401) and never ask for their data;
  it asks for its own config and data twice~~ (fixed, TODO 25: they get its embed token; one config and one data
  request); ~~it sends no event and has no public method. `rb-value` sends no event
  when a request fails, and its reload is a document-wide `rb-value-reload` event. The same jobs have different
  names: the failure event is `fetchError`, but `error` in `rb-pivot-table`; reloading is `reload()` (JSON-only
  widgets, which then send no `dataFetched`), `fetchData()` (chart, tabulator, pivot table), `refresh()` (slicer),
  `fetchConfig()` or `reloadNow()` (parameters).~~ (fixed, TODO 26: every data widget sends `dataFetched`,
  `fetchError` and `renderError` and has `reload(params)`) `rb-parameters`, `rb-report` and `rb-slicer` send
  `Content-Type: application/json` on GET. `rb-map` takes its shapes from `/geojson/` on the page's own origin.
- Seen by TODO 12 (2026-12-04): Chat2DB's `POST /api/sql` is the one route that reads no `X-Chat2DB-Key` (connect
  and ask do); its caller is the db-query skill (`db_query.py`), which sends none. (Still so after TODO 39; its SQL
  now runs through DataPallas run-sql with Chat2DB's token, on a database the user connected only. Gone 2026-12-13, in
  16.7.5, by the owner's decision: `/api/sql` and the db-query skill, so no agent reads a database's rows; with them the
  key-proxy's `/_private-query` and the Agora's `/api/sensitive/*`, the sensitive-data pad.) The started installation
  lists no connections and no cubes while Show Samples is off, even though the sample connection answers its schema
  and SQL.
- Seen by TODO 13 (2026-12-04): ~~the desktop app's main process handles 13 channels no renderer sends to (the
  `renderer.init.*` handshake it waits for, `app.relaunch`, `app.shutserver`, `restart_app`,
  `open-html-in-browser`, the eight `jetpack.*` the renderer does itself) and sends 4 no renderer listens to
  (`backend-ready`, `splash-progress`, `renderer.init.retry`, `open-html-in-browser-error`); all in
  `known-departures.json`.~~ (fixed, TODO 27: main handles and sends only what the renderer uses) The WebSocket endpoint and topics match on both sides.
- Seen by TODO 14 (2026-12-04): ~~the rules find 82 departures (`known-departures.json`)~~ (fixed, TODOs 19-34: none
  left but CallerUrlsSpec's `/api/system/license/{action}`, two registered paths by design): web components 35 (six types
  given their own way, e.g. `data` typed `any` in rb-chart; 27 base attributes, events or `reload(params)` lacking on
  the data widgets, rb-report and rb-parameters most; `rows` in rb-drill-rows, `lockedParameters` in rb-parameters),
  Java 38 (bare `{id}` in five controllers, `connectionCode` 9 times, `rowCount` 4 times, `reportData`,
  `executionTimeMillis`, `reportParams`, `filterValues`, `reportCode`, `configPath`, `lockedParameters`, `attrs`), ~~the
  cube DSL 9 (`sql_table`, `sql_alias`, `access_filter`, `drill_members`, `title` for `label`, and four trailing
  underscores: `extends_`, `public_`, `case_`, `else_`)~~ (fixed, TODO 32: `table`, `alias`, `accessFilter`,
  `drillDown`, `label`, `basedOn`, `visible`, `cases`, `otherwise`). The other DSLs' keywords are camelCase already.
- Seen by TODO 15 (2026-12-04): ~~`system test-sms` and `connection test-sms` both test SMS through Twilio, from the
  settings file and from a connection (or `-c`); the e2e spec interface-client-cli calls `system test-sms`.~~ (fixed,
  TODO 24: `connection test-sms` only)
  `/api/analytics/aggregators` and its display names have no caller in the web components or the Agora (only the e2e
  spec interface-client-rest); they move with the pivot (TODO 22), which may also find them unneeded. (TODO 22: moved
  to `/api/queries/pivot/aggregators`, the author's side, kept; the web components' unused client for them removed.)

REST naming and shapes:

- One concept, many names: report = `reportId`, ~~`{id}` (`ReportsController:321,978`), `{reportCode}`
  (`DashboardController:98`), `configPath`~~ (fixed, TODO 19); connection = `connectionId`, ~~`connectionCode`
  (`PivotRequest:37`, `ExploreRequest:19`, `ConnectionSeedController:53,79,94`)~~ (fixed, TODO 19; the connection
  list's items keep `connectionCode`, a field of the engine's `ConnectionFileInfo`); filter values = query string,
  `params`, ~~`reportParams` (`PivotRequest:31`), `filterValues` (run-script)~~ (fixed, TODO 22: `params`); ~~`lockedParams` (embed API) vs
  `lockedParameters` (config DTO); `attrs` (embed token) vs `attributes` (share link)~~ (fixed, TODO 19); ~~rows = `data` vs `rows` (cube); `executionTimeMillis` vs
  `executionTimeMs`~~ (fixed, TODO 22: the rows shape everywhere); ~~cube SQL = `/sql` (viewer root) vs `/generate-sql` (author root)~~ (fixed, TODO 21: `/sql` on both).
- ~~`POST /api/analytics/pivot?reportId=` carries the report in the query string; everything else uses the path.~~
  (fixed, TODO 22: `POST /api/reports/{reportId}/pivot`; the author's pivot of a table is `POST /api/queries/pivot`.)
- ~~`GET /api/reports/{reportId}/data` mixes report parameters and control keys in one query namespace; `componentId`
  stays in the parameter map (`ReportsController:373-375`).~~ (fixed, TODO 22: `page`, `size`, `testMode` and
  `componentId` are the request's own arguments and leave the report's parameters; the data script still reads the
  widget as the variable `componentId`, as the pivot's script does.)
- Error answers come in four shapes; ~~run-sql answers a failure with HTTP 200 `{error}` (`QueriesController:64-72`)~~
  (fixed, TODO 22: run-sql and run-script answer a failure 400 `{error, message}`; the analytics `{error, timestamp}`
  and the cube's `{error}` already answer 4xx and are kept).
- ~~Several ways for one data job (re-check each): a slicer's greyed-out values come from `POST /api/analytics/explore`,
  from diffing two `/data` answers, or from run-sql; a widget's underlying rows from the cube's `/drill`, from `/data`
  with a rows component id, or from the Agora's run-sql; dependent filter options from `parameter-options` and from the
  cube's `filter-options`; the cube's SQL is `/sql` on the viewer root and `/generate-sql` on the author root; the
  pivot table's server engine (`/api/analytics/pivot`) and its browser engine take different request shapes.~~
  (fixed, TODO 21: one way per job, table under Conventions; `/analytics/explore` removed, the canvas greys its
  slicers off their own narrowed value query as a published slicer does; the author's cube SQL is `/cubes/{cubeId}/sql`;
  the server pivot takes the browser engine's `valueFilter`, which also fixes the server keeping only the values the
  reader had unticked.)
- ~~The areas outside the three paradigms (`/api/system` 47 endpoints, of which files `/api/system/fs` 17; users and
  groups `/api/iam` 18; `/api/embed` 4) have not been read against the conventions yet.~~ (fixed, TODO 20 read
  `/api/system` and `/api/iam`, a light touch: typed bodies, the error shape) (TODO 19 read `/api/embed`:
  typed bodies, `attributes`, `{linkId}` and the error shape `{error, message}`; a malformed `ttlSeconds` or
  `expiresInDays` is now refused with 400 instead of read as the default.)
- 38 of 68 request bodies and most answers are `Map<String,Object>`, so their keys are undocumented and unchecked.
  (2026-12-04, after TODO 40: 28 of 66 bodies, `rest/endpoints.txt`.)
- ~~`upload-and-burst`, `upload-and-burst-many`, `upload-and-qa` only upload (`UploadController:31-118`).~~ (Fixed, TODO 23: one `POST /api/jobs/input-files`, one or more `files` parts, answers the stored files' paths.)

Areas, a first reading (Claude, 2026-12-03, from the code, the website's docs and the e2e specs; TODO 15 re-checks):

- Today's REST areas (endpoints): `reports` 31 (authoring and the viewer's data: `config`, `data`,
  `parameter-options`, `cube/{componentId}/...`), `connections` 17, `jobs` 16, `cubes` 13, `analytics` 10,
  `explorations` 9, `queries` 4, `dsl` 2, `embed` 4; helpers `system` 47 (`fs` 17, `license`, `info`, `services`,
  `gallery`, ...), `iam` 18, `auth` 5, `me`, `user-variables`. CLI groups: `job` (burst, generate, merge, resume,
  status, cancel), `connection` (also `run-sql`, `test-query`, `run-seed`), `system`, `jasper` (also reachable as `job
  jasper`).
- How people use them: the website shows the CLI and REST for jobs (burst, generate, merge, QA test runs, scheduling),
  and the data side through the embedded web components and `/api/embed/token`. The e2e specs `interface-client-rest`
  and `interface-client-cli` walk the same job use cases one for one; the portal, dashboard, pivot, datatable, cube
  and canvas specs reach data through `/reports/{reportId}/...`, ~~`/analytics/pivot`~~ (`/reports/{reportId}/pivot`, TODO 22), ~~`/analytics/explore`~~ (removed, TODO 21), `/queries`
  and `/explorations`.
- Where today's split serves the use cases less well: ~~`analytics` is named after its engine and mixes the viewer's
  pivot (`/analytics/pivot?reportId=`), a slicer's values (`explore`), querying files (`file-sample`, `file-schema`,
  `query-file`), the pivot's aggregator names, a cache and a health check~~ (fixed: `explore` removed, TODO 21; the
  cache and the health check under `/system/analytics`, TODO 20; the pivot under its report, the files, the pivot of a
  table and the aggregator names under `/queries`, TODO 22); a connection's schema lives in two areas
  ~~(`/queries/schema/{connectionId}` and `/connections/{connectionId}/metadata/{type}`)~~ (fixed, TODO 19:
  `/connections/{connectionId}/schema`); a cube's DSL is parsed in two (`/cubes/parse-dsl`, `/dsl/{type}/parse`; kept,
  TODO 19: the first answers the cube a file defines, picked by name, with its warnings, the second the DSL's own
  keywords for the editors' round trip); a seed run is a job tracked outside `/jobs` (`run-seed/{jobId}`;
  `seed-status` is the state of the seed tables, not of a run, TODO 18); a merge takes two calls (`merge-prepare-list` writes the list file the CLI reads). Where it serves
  them well: `jobs` and `job`, `reports`, `cubes`, `connections`, `explorations`, `embed`, and the helpers.
- ~~The website's REST page (`advanced/api.mdx`, "API Domains") names paths the server does not have (`/api/jobs/burst`,
  `/generate`, `/merge`, `/api/starter-packs`, `/api/license`).~~ (fixed, TODO 40: "API Areas", every path in
  `rest/endpoints.txt`)
- Claude's proposal, the starting point for TODO 15 (re-check it; the owner reviews it at the end). Today's
  split stays where it serves its use case; it changes only where one use case is spread over several areas or one
  area mixes several:
  - Jobs (burst, generate, merge, distribute, QA test runs, pause, cancel, resume, logs): `/jobs` and `job` kept; a
    merge in one call with the files in its body (`merge-prepare-list` goes); the uploads named for what they do;
    `jasper` only as `job jasper`.
  - Reports (configure a report: settings, template, data source, script): `/reports` kept.
  - Report data (what dashboards, datatables, pivot tables and cubes read, in DataPallas and in portals):
    `/reports/{reportId}/config`, `data`, `parameter-options` and `cube/...` kept; the pivot
    (`/analytics/pivot?reportId=` -> `/reports/{reportId}/pivot`) moves here; a slicer's values are its own value
    query through `data` (TODO 21). One path with Reports, its own OpenAPI tag.
  - Cubes (define, query, drill, SQL): `/cubes` kept; `/cubes/parse-dsl` kept too (TODO 19 found it answers what
    `/dsl/cube/parse` does not: the cube a file defines, picked by name, with its warnings).
  - DSL text (parse and serialize every DSL): `/dsl` kept.
  - Canvas (explore, save, demos, export to a dashboard): `/explorations` kept; its name, canvas or exploration, is
    the glossary's (TODO 14). (TODO 19: `/canvases`.)
  - Queries (ad-hoc SQL, a data script, querying a file): `/queries` kept; it gets `file-sample`, `file-schema` and
    `query-file` from `analytics`; its `schema` moves to the connection. The CLI keeps `connection run-sql` (for a CLI
    user, SQL runs on a connection); the CLI <-> REST mapping pairs it with `/queries/run-sql`.
  - Connections (databases and mail servers: list, test, schema, sample data): `/connections` and `connection` kept;
    one home for the schema (`/connections/{connectionId}/schema`, next to its saved `metadata`); a seed run stays
    here but is tracked as a job (`GET /jobs/{jobId}`; `run-seed/{jobId}` goes; `seed-status`, the state of the seed
    tables, stays: TODO 18).
  - Embedding (embed tokens minted by portals, share links): `/embed` kept, a core public API.
  - Helpers, a light touch only: `/system` (it gets the `analytics` cache and health check), `/iam`, `/auth`, `/me`,
    `/user-variables`, and the CLI's `system`.
  - `analytics` goes: it is named after its engine and holds five use cases.
  - Not done on purpose: no CLI `query` group; no split of `/reports` into authoring and viewing paths (one report,
    and the roles already separate who may do what); no split of `system` or `fs`.
  - What moves with it: the pivot web component, the Agora (slicer values, file queries) and the e2e specs that call
    `/analytics/*` (updated by reading, TESTS). Not worse than today: every call the website documents keeps its
    place, and each move gives one use case one obvious home.

Web components:

- ~~No shared client: 11 components carry their own fetch and cache code; header building is done three ways.~~
  (fixed, TODO 25: `src/shared/rb-client.ts`, one address, one set of headers, one config cache per page)
- ~~The embed token is not sent by Tabulator's remote paging (`RbTabulator:686-695`) nor given to RbReport's named
  children (`RbReport:1139-1172`); the pivot's server engine ignores the path of `api-base-url` (`RbPivotTable:291-295`);
  the slicer ignores run-sql's HTTP 200 `{error}` (`RbSlicer:298-302`).~~ (fixed, TODO 25, through the client)
- ~~The `api-key` attribute is declared on 13 components and sent by one (`RbCubeRenderer:1231`); elsewhere the line is
  commented "TEMP: API key disabled for rollback".~~ (fixed, TODO 25: removed, open question 2)
- ~~Events: six error-event names (fetchError, renderError, initError, chartError, tableError, error); `dataFetched` with
  four detail shapes; four ways to fetch again (`fetchData`, `reload`, `refresh`, the document event `rb-value-reload`);
  `rows` means field names in rb-pivot-table and records in rb-drill-rows; `height` is a size on 7 widgets and a list
  height on rb-slicer; `configDsl` exists on 5 components; rb-value never reads `/config`.~~ (fixed, TODO 26:
  `fetchError`/`renderError`, `dataFetched` with `data`, `reload(params)`; rb-drill-rows takes `data`; one `height`;
  `configDsl` is in `configLoaded`'s detail; rb-value reads `/config`)
- ~~Dead: `src/wc-register.ts` (imports a missing file), `src/wc/services/mockApiService.ts` (unused).~~ (removed,
  TODO 25)

DataPallas Agora:

- ~~`RB_BASE = "/api/dp"` is defined six times (`rb-api.ts:12`, `share-api.ts:10`, `ai-prompt-builder.ts:23`,
  `use-dsl-config.ts:42`, `FilterBar.tsx:36`, `rbApiClient.ts:12`).~~ (fixed, TODO 38: once, in `lib/rb-api.ts`,
  the Agora's one DataPallas client; `rbApiClient.ts` removed)
- The canvas runs SQL built in the browser through `/api/queries/run-sql`; a published dashboard runs through `/data`.
  That is the design (author preview vs viewer). Its cost: constants copied in three places (`__slicer_`, `__drill_`,
  `crossFilterSelect`: web components, Agora, `ScriptAssembler.java`).
- ~~The cube widget calls `/cubes/{cubeId}/sql` on every selection change although the component's own query already returns
  the SQL (`CubeRendererWidget.tsx:103`, `RbCubeRenderer:2333`).~~ (kept, TODO 38: the component's answer is the SQL it
  ran, with the row limit and bound markers; `/sql` gives the form the widget stores and exports)
- ~~`share-api.ts:112-114` writes a fixed port 9090 into the embed snippet; `rbApiClient.ts:32-33` has a dead fallback URL.~~
  (fixed, TODO 38: the address is `DP_PUBLIC_URL`, else the browser's host at DP_API_URL's port, from
  `/api/datapallas-address`; the fallback removed)
- ~~The agents' routes (Context) have not been read against the conventions yet; `canvases.py`, the only skill that
  calls DataPallas, carries its own client code.~~ (fixed, TODO 38: read in `agents/routes.txt`, `/api/workspaces`
  renamed with `{agentId}` and the error shape; the skills' one client is `.skills/_shared/datapallas_api.py`)

Chat2DB:

- ~~It runs SQL through its own path, with its own rules, not through DataPallas run-sql.~~ (fixed, TODO 39: DataPallas
  describes the connection, lists its tables and runs its SQL through run-sql, with Chat2DB's own token
  (`datapallas.py`); Chat2DB opens no database, and its JDBC module, its SQL check and Java left its image)
- ~~Its JSON is snake_case (`connection_code`, `row_count`, `execution_time_ms`); rows come as `data` with `row_count`;
  failures as `{detail}` (FastAPI's default) or as an `error` key in a 200 answer (`api.py`, `_result_to_dict`).~~
  (fixed, TODO 39: camelCase, `connectionId`, the rows as `{data, totalRows, executionTimeMs, truncated}`, failures as
  `{error, message}` and the stream's `{type: "error", message}`; a failed question is an error, never in an answer)

Sign-in:

- ~~Every machine caller holds the same installation key, and with it every role: the Agora, Chat2DB, the agents, the
  portal samples (they mount `config/_internal` read-only to read it: `grails-playground/docker-compose.yml:28`,
  `next-playground/docker-compose.yml:21`) and the desktop shell. A portal that only mints embed tokens holds admin
  rights, and no single caller can be revoked.~~ (fixed, TODOs 36-37: each machine caller its own token and role,
  `security/callers.txt`; the desktop shell keeps the installation key)
- Each surface checks sign-in its own way (Spring Security, `AGORA/middleware.ts`, `chat2db-access.ts`); only the last
  one asks DataPallas instead of deciding itself.

The smaller APIs:

- ~~None of them is written down or tested as a contract: the WebSocket topics and messages, the desktop shell's IPC
  channels, Chat2DB's routes, the portal samples' calls.~~ (fixed, TODOs 12-13: `websocket/`, `desktop-ipc/`,
  `chat2db/`, `security/callers.txt`)

Groovy DSLs and data scripts (re-check each; counts from the shipped files):

- ~~Two shapes in one family. `reportParameters` takes named arguments in parentheses and a Java class as the type, with
  its import: `import java.time.LocalDate` ... `parameter(id: 'startDate', type: LocalDate, label: '...',
  defaultValue: LocalDate.of(2024, 1, 1)) { constraints(required: false, min: LocalDate.of(2020, 1, 1)); ui(control:
  'date', format: 'yyyy-MM-dd') }`. The other five use block form, one keyword per setting: `slicer('countryFilter') {
  field 'ShipCountry'; label 'Country'; control 'multiselect' }`.~~ (fixed, TODO 30: `parameter('startDate') { type
  'date'; label '...'; min '2020-01-01'; max endDate; control 'date' }`, types as words, no import)
- ~~One thing, two names: the 37 shipped parameter files write `ui(control: ...)`, `DSLPrinciplesReadme.java` teaches
  `ui(widget: ...)`; the JSON key `uiHints` becomes the keyword `ui` through an alias in `BlockFormRules`.~~ (fixed,
  TODO 30: `control` sits on the parameter in the DSL and in the JSON; no `ui`, `uiHints` or `widget`)
- ~~The `cube` keywords are, nearly one for one, another product's data-model vocabulary (checked against its public
  reference on 2026-12-03), including words particular to it: `sql_table`, `sql_alias`, `extends`, `public`,
  `primary_key`, `sub_query`, `drill_members`, `rolling_window`, `time_shift`, `case`/`when`/`else`, `relationship`
  with `many_to_one`/`one_to_many`, the measure types (`count_distinct`, ...) and the `${CUBE}` placeholder (290 uses
  in the shipped cube files); next to them the general OLAP words (`dimension`, `measure`, `segment`, `hierarchy`,
  `levels`). The other DSLs are camelCase; Groovy words are dodged with a trailing underscore (`case_`, `else_`,
  `public_`, `extends_`). DataPallas's own: the Groovy block form, `parent` (where a join hangs in the join tree),
  `filter_options`, `share_of_total`, `access_filter`, `condition`, the `median` type, and the SQL engine
  (`CubeSqlGenerator`). Comments and prompts name that product and other BI products: `CubeOptionsScript.java:15,21`,
  `CubeSqlGenerator.java:80,361`, the four cube AI prompts; other comments do too (`LimitsService.java:32`,
  `EmbedTokenService.java:39`, `CallerAttributes.java:25`, `explore-data-visualizations.spec.ts:1293-1297`). A join
  names its table with `name` (`join { name 'cube_demo.crm_accounts'; sql '...' }`).~~ (fixed, TODO 31 and 32: the
  keyword table in Conventions; the parser, the SQL engine, the 23 shipped cube files, the prompts and the UI use it;
  `join('cube_demo.crm_accounts') { on '...' }`; the other products' names are gone from code and comments.)
- ~~`pivotTable` takes pivottable.js's option names, library internals included: `aggregatorName 'Sum'`, `rendererName
  'Table'` (a display name as a value), `hiddenFromDragDrop`, `unusedOrientationCutoff`, `menuLimit`, next to `rows`,
  `cols`, `vals`.~~ (fixed, TODO 29: `values`, `aggregation 'sum'`, `type 'heatmap'` as words, `exclude { field
  'a', 'b' }`, `table`; the tuning lives in `options { }`; the server's pivot request and rb-pivot-table take the
  same names.)
- The same concept under several keywords: the column a thing reads (`field` in tabulator columns, slicers and chart
  datasets; `labelField`, `seriesField`; ~~pivot's `vals`~~), the name a person sees (`label` in chart datasets, slicers
  and parameters; ~~`title` in tabulator columns~~). (TODO 29: pivot's `values`, a tabulator column's `label`; the
  cube's `label`, TODO 32.)
- ~~The data scripts carry Java ceremony and copied protocol (53 shipped `*-script.groovy`):~~ (fixed, TODO 33:
  `params`, `component('id') { }`, `query(sql)`, the common imports implicit; the generator writes the same) Was: 41 begin with imports; 41
  read the parameters through `ctx.variables.getUserVariables(ctx.token ?: '')` and convert them themselves
  (`LocalDate.parse` with a `DateTimeFormatter`, `ParameterTypes.typed` inside a copied closure, comma lists split by
  hand); 43 repeat `if (!componentId || componentId == '<id>')` before each block, after `def componentId =
  ctx.variables?.get('componentId')`; the SQL scripts copy the same helper closures (`asDeclaredType`, `addInList`,
  `numberOrText`) and build SQL in a `StringBuilder`, as the canvas export (`ScriptAssembler.java`) writes them; 8
  copy rows with `new LinkedHashMap(it)`. 38 of the 53 start with `// AUTO-GENERATED by CanvasExportService`: the
  generator writes most of them.
- The JSON-only widgets' options (71 shipped `*-config.json`, one object per component id) mostly share names
  (`field`, `label`, `format`), ~~with departures: `map` says `dimension`, `metric`, `latField`, `lonField`; `trend` and
  `sankey` say `valueField` where value, gauge and progress say `field`; `value` has `decimals` next to `format`; one
  widget has two names (files `*-value-config.json`, component ids `number_...`, the README "Value (Number)").~~
  (fixed, TODO 34: `field`, `regionField`, `latitudeField`, `longitudeField`; the value widget is `value` everywhere
  and its format carries the decimals)
  `dsl/jsononly/README.md` requires each DTO to match its web component's `options`.
- No `slicer` DSL file is shipped; the Agora's DSL mappers (`dsl-sync/*.ts`) have no unit tests (re-check).

- Seen by TODOs 39-40 (2026-12-04), left for the owner:
  - `rb-cube-renderer` sends `selectionChanged` with the selection twice, `selectedDimensions`/`selectedMeasures`/... and
    `dimensions`/`measures`/`segments`/`filters` (`RbCubeRenderer.wc.svelte:997`, added so no host had to change):
    two names for one thing; one goes with its hosts (the Agora, the Angular app, the e2e specs).
  - The Agora's `DslExampleDialog.tsx:19` still titles the value widget "Number (rb-value)" (TODO 34: `value`).
  - The website's dashboard-demo `steps.json` files (25, `public/images/docs/dashboard-demos/*/`) and the screenshots
    of `dashboards.mdx`, the algo-trading post and the parameters page show the old DSL and the "Number" name; the
    product's e2e build-shots write them, which this run may not run.
  - The contract server's container reads one sample script as non-UTF-8 ("Mre Paillarde" in
    `topCustomersByRevenue`): the JVM's default charset there.
  - The website's build needs `prisma generate` after a schema change (the shared `node_modules` held an older client,
    so the payments admin page failed its type check until then).

Linters, the baseline (TODO 3, measured 2026-12-03 in `datapallas-ci` on a scratch copy; a measure, not a target, the
hand-over counts again with the same commands). Commands, from the repo root unless said: the Java compile `mvn -pl
bkend/server clean compile` (javac now prints every warning, not the first 100); SpotBugs `mvn spotbugs:spotbugs -pl
bkend/common,bkend/update,bkend/reporting,bkend/server` and PMD `mvn -fae pmd:pmd` over the same modules, after `mvn
install -DskipTests` (as Argus's prepare step); Angular `npx ng lint` in `frend/reporting` (after `npm install --force`,
the project's install); the Agora `npx eslint .` in `agora/ui-startpage`; `npm run check` in
`frend/rb-webcomponents` (`svelte-check`, then `tsc` of the Vite config, which has 0); ruff `npm run
lint:agora-python` in `argus/api-contracts`. The module's own `npm run lint` (ESLint, `tsc`, ruff) has 0 and its
Groovy compiles with 0 warnings. "Not linted" below: files outside the tsconfigs `.eslintrc.json` names
(`parserOptions.project`: stories, environments, the empty-web barrels, the screenshot specs), which ESLint skips with
an error each; the TODO that changes them closes them. `svelte-check` has no rule ids: its count is per file.

- Java compile of `bkend/server` (Error Prone, NullAway): 774 warnings. `NullAway` 758, `DefaultCharset` 15, `removal`
  1.
- SpotBugs `bkend/common`: 302 findings. `PATH_TRAVERSAL_IN` 93, `EI_EXPOSE_REP2` 44, `EI_EXPOSE_REP` 30,
  `NP_NULL_ON_SOME_PATH_FROM_RETURN_VALUE` 27, `CRLF_INJECTION_LOGS` 19, `UWF_UNWRITTEN_PUBLIC_OR_PROTECTED_FIELD` 16,
  `PA_PUBLIC_PRIMITIVE_ATTRIBUTE` 11, `NP_UNWRITTEN_PUBLIC_OR_PROTECTED_FIELD` 9, `SQL_INJECTION_JDBC` 8,
  `SE_BAD_FIELD` 5, `RV_RETURN_VALUE_IGNORED_NO_SIDE_EFFECT` 4, `RV_RETURN_VALUE_IGNORED_BAD_PRACTICE` 3,
  `DMI_RANDOM_USED_ONLY_ONCE` 3, `REDOS` 2, `GROOVY_SHELL` 2, `OBL_UNSATISFIED_OBLIGATION` 2, `PREDICTABLE_RANDOM` 2,
  `REC_CATCH_EXCEPTION` 2, `DM_DEFAULT_ENCODING` 1, `NP_NULL_ON_SOME_PATH` 1, `RV_RETURN_VALUE_IGNORED` 1,
  `RCN_REDUNDANT_NULLCHECK_OF_NONNULL_VALUE` 1, `CT_CONSTRUCTOR_THROW` 1, `UMAC_UNCALLABLE_METHOD_OF_ANONYMOUS_CLASS`
  1, `SQL_NONCONSTANT_STRING_PASSED_TO_EXECUTE` 1, `HARD_CODE_PASSWORD` 1,
  `RCN_REDUNDANT_NULLCHECK_WOULD_HAVE_BEEN_A_NPE` 1, `UUF_UNUSED_PUBLIC_OR_PROTECTED_FIELD` 1, `HARD_CODE_KEY` 1,
  `MS_SHOULD_BE_FINAL` 1, `MS_CANNOT_BE_FINAL` 1, `ST_WRITE_TO_STATIC_FROM_INSTANCE_METHOD` 1, `SF_SWITCH_NO_DEFAULT`
  1, `DB_DUPLICATE_BRANCHES` 1, `OBL_UNSATISFIED_OBLIGATION_EXCEPTION_EDGE` 1, `TEMPLATE_INJECTION_FREEMARKER` 1,
  `UNENCRYPTED_SOCKET` 1, `URF_UNREAD_PUBLIC_OR_PROTECTED_FIELD` 1.
- SpotBugs `bkend/reporting`: 148 findings. `PATH_TRAVERSAL_IN` 85, `EI_EXPOSE_REP2` 9, `PATH_TRAVERSAL_OUT` 9,
  `RV_RETURN_VALUE_IGNORED_BAD_PRACTICE` 9, `EI_EXPOSE_REP` 4, `REC_CATCH_EXCEPTION` 3, `DM_DEFAULT_ENCODING` 3,
  `DLS_DEAD_LOCAL_STORE` 3, `TEMPLATE_INJECTION_FREEMARKER` 3, `WEAK_TRUST_MANAGER` 3,
  `RCN_REDUNDANT_NULLCHECK_WOULD_HAVE_BEEN_A_NPE` 1, `UC_USELESS_CONDITION` 1, `MS_SHOULD_BE_FINAL` 1,
  `OBL_UNSATISFIED_OBLIGATION_EXCEPTION_EDGE` 1, `XXE_DTD_TRANSFORM_FACTORY` 1, `XXE_XSLT_TRANSFORM_FACTORY` 1,
  `NP_NULL_ON_SOME_PATH` 1, `DM_BOXED_PRIMITIVE_FOR_PARSING` 1, `PREDICTABLE_RANDOM` 1,
  `NP_NULL_ON_SOME_PATH_FROM_RETURN_VALUE` 1, `XPATH_INJECTION` 1, `XXE_DOCUMENT` 1, `PA_PUBLIC_PRIMITIVE_ATTRIBUTE`
  1, `SQL_INJECTION_JDBC` 1, `COMMAND_INJECTION` 1, `CT_CONSTRUCTOR_THROW` 1, `SSL_CONTEXT` 1.
- SpotBugs `bkend/server`: 728 findings. `PATH_TRAVERSAL_IN` 217, `EI_EXPOSE_REP2` 142, `EI_EXPOSE_REP` 117,
  `CRLF_INJECTION_LOGS` 40, `NP_NULL_ON_SOME_PATH_FROM_RETURN_VALUE` 30, `URF_UNREAD_PUBLIC_OR_PROTECTED_FIELD` 25,
  `SQL_INJECTION_JDBC` 22, `VA_FORMAT_STRING_USES_NEWLINE` 18, `DM_DEFAULT_ENCODING` 13,
  `MS_SHOULD_BE_REFACTORED_TO_BE_FINAL` 9, `GROOVY_SHELL` 9, `RV_RETURN_VALUE_IGNORED_BAD_PRACTICE` 8,
  `POTENTIAL_XML_INJECTION` 7, `REC_CATCH_EXCEPTION` 6, `PATH_TRAVERSAL_OUT` 6, `COMMAND_INJECTION` 5,
  `DE_MIGHT_IGNORE` 5, `RV_RETURN_VALUE_IGNORED_NO_SIDE_EFFECT` 5, `MS_SHOULD_BE_FINAL` 4, `OS_OPEN_STREAM` 4,
  `UWF_UNWRITTEN_PUBLIC_OR_PROTECTED_FIELD` 4, `RCN_REDUNDANT_NULLCHECK_OF_NONNULL_VALUE` 4,
  `SQL_NONCONSTANT_STRING_PASSED_TO_EXECUTE` 3, `SQL_PREPARED_STATEMENT_GENERATED_FROM_NONCONSTANT_STRING` 3,
  `DMI_RANDOM_USED_ONLY_ONCE` 3, `NP_NULL_PARAM_DEREF` 2, `NP_UNWRITTEN_PUBLIC_OR_PROTECTED_FIELD` 2,
  `SIC_INNER_SHOULD_BE_STATIC` 2, `DMI_HARDCODED_ABSOLUTE_FILENAME` 2, `DLS_DEAD_LOCAL_STORE` 1, `REDOS` 1,
  `CN_IMPLEMENTS_CLONE_BUT_NOT_CLONEABLE` 1, `CT_CONSTRUCTOR_THROW` 1, `PREDICTABLE_RANDOM` 1, `DM_EXIT` 1,
  `ST_WRITE_TO_STATIC_FROM_INSTANCE_METHOD` 1, `UUF_UNUSED_PUBLIC_OR_PROTECTED_FIELD` 1,
  `SPRING_CSRF_PROTECTION_DISABLED` 1, `BX_UNBOXING_IMMEDIATELY_REBOXED` 1, `OVERLY_PERMISSIVE_FILE_PERMISSION` 1.
- SpotBugs `bkend/update`: 9 findings. `PATH_TRAVERSAL_IN` 4, `RV_RETURN_VALUE_IGNORED_BAD_PRACTICE` 3,
  `COMMAND_INJECTION` 1, `NP_NULL_PARAM_DEREF` 1.
- PMD `bkend/common`: 135 findings. `CyclomaticComplexity` 55, `CognitiveComplexity` 38, `NPathComplexity` 24,
  `NcssCount` 10, `GodClass` 8.
- PMD `bkend/reporting`: 98 findings. `CyclomaticComplexity` 39, `CognitiveComplexity` 20, `NPathComplexity` 19,
  `NcssCount` 11, `GodClass` 9.
- PMD `bkend/server`: 350 findings. `CyclomaticComplexity` 136, `CognitiveComplexity` 87, `NPathComplexity` 80,
  `GodClass` 32, `NcssCount` 15.
- PMD `bkend/update`: 1 findings. `CyclomaticComplexity` 1.
- Angular ESLint, `ng lint` project app: 62 problems. `@angular-eslint/template/eqeqeq` 23, `not linted, outside the
  tsconfigs the lint names (error)` 22, `@angular-eslint/no-output-on-prefix` 9,
  `@angular-eslint/no-empty-lifecycle-method (error)` 5, `@angular-eslint/use-lifecycle-interface` 3.
- Angular ESLint, `ng lint` project e2e: 23 problems. `not linted, outside the tsconfigs the lint names (error)` 23.
- Agora ESLint: 167 problems. `@typescript-eslint/no-unused-vars` 58, `react-hooks/set-state-in-effect (error)` 33,
  `react-hooks/exhaustive-deps` 28, `@typescript-eslint/no-explicit-any (error)` 12, `react/no-unescaped-entities
  (error)` 8, `@next/next/no-img-element` 7, `react-hooks/refs (error)` 6, `react-hooks/immutability (error)` 4,
  `react-hooks/use-memo (error)` 3, `react-hooks/preserve-manual-memoization (error)` 2,
  `import/no-anonymous-default-export` 2, `@typescript-eslint/no-empty-object-type (error)` 1, `react-hooks/purity
  (error)` 1, `jsx-a11y/role-has-required-aria-props` 1, `prefer-const (error)` 1.
- `svelte-check` of the web components, per file: 28 problems. `RbCubeRenderer.wc.svelte` 4, `App.svelte` 4,
  `demo-ready.ts (error)` 3, `RbParameters.wc.svelte` 3, `RbReport.wc.svelte` 3, `cube-tour.ts (error)` 2,
  `RbSlicer.wc.svelte` 2, `cube-tour.test.ts (error)` 1, `dashboard-tour.test.ts (error)` 1, `RbTabulator.wc.svelte
  (error)` 1, `RbPivotTable.wc.svelte (error)` 1, `RbParameters.wc.svelte (error)` 1, `RbMap.wc.svelte` 1,
  `web-components.ts (error)` 1.
- ruff over Chat2DB and the skills' scripts: 163 findings. `UP045` 74, `BLE001` 30, `UP006` 23, `I001` 9, `UP035` 8,
  `F401` 7, `S110` 4, `F541` 3, `TRY004` 2, `RUF012` 1, `S102` 1, `SIM102` 1.

## Conventions (Claude's proposal, draft 1; TODO 14 turns it into `common/glossary.json`, the owner reviews it at the end)

The rule behind all of it: **one name per concept, written in each layer's own style.** Java stays Java, TypeScript
and Svelte stay themselves, the CLI stays a CLI, REST stays REST. Align where it makes sense and is easy; never force
one layer's habits on another.

Case style per layer: Java fields and JSON keys camelCase; URL path segments lower-case nouns, plural for collections,
kebab-case for two words; path variables `{camelCaseId}`; CLI long options kebab-case; HTML attributes kebab-case;
DOM events camelCase (the components' existing style, e.g. `dataFetched`); Groovy variables camelCase.
The bursting lifecycle's `${...}` variables keep their snake_case names (`burst_token`; the owner, 16:53, open
question 10).

| Concept | Java / JSON | REST | CLI | Web component attribute | Groovy DSL | Today's other names (Phase 3 replaces them) |
|---|---|---|---|---|---|---|
| report | `reportId` | `/reports/{reportId}` | `--report-id` | `report-id` | - | `id`, `reportCode`, `configPath`, CLI `-c <settings path>` |
| widget in a report | `componentId` | `.../cube/{componentId}/...` | - | `component-id` | `component('componentId')`, `chart('componentId')` | - |
| connection | `connectionId` | `/connections/{connectionId}` | `--connection-id` | `connection-id` | - | `connectionCode`, CLI `--id` |
| cube definition | `cubeId` | `/cubes/{cubeId}` | - | `cube-id` | - | - |
| canvas | `canvasId` | `/canvases/{canvasId}` | - | - | - | `exploration`, `/explorations` |
| job | `jobId` | `/jobs/{jobId}` | `--job-id` | - | - | `id` |
| filter values | `params` | query string on GET, `params` in bodies | `-p name=value` | `report-params` | `params` | `reportParams`, `filterValues` |
| locked values | `lockedParams` | - | - | - | - | `lockedParameters` |
| caller attributes | `attributes` | - | - | - | - | `attrs` |
| rows in an answer | `data`, `totalRows`, `executionTimeMs`, `truncated` | - | `--json` prints the rows | `dataFetched` detail | - | `rows`, `reportData`, `rowCount`, `executionTimeMillis` |
| error | HTTP status + `{error, message}` | never HTTP 200 for a failure | exit code + `--json` `{status:"error", message}` | `fetchError {message}` | - | HTTP 200 `{error}`, `{status, details}` |

Decided in the glossary (TODO 14, the simplest option): **canvas**, the word people see in the UI, the Agora and the
skill `explore-data-canvases`; `/api/explorations` was the one place that said exploration, and TODO 19 renamed it
`/api/canvases`.

**Sign-in: three kinds of caller, one model on every surface.**

| Caller | Credential | Comes from | Rights |
|---|---|---|---|
| A person (browser, desktop window, Agora) | the DataPallas session; `/api/auth/me` says who | sign-in: form, LDAP, OIDC, SAML | the person's role and groups |
| A machine (portal backend, agent, Chat2DB, Kilo Code, a script) | its own named token in `X-API-Key` | issued and revoked by an admin (`api_token` table) | only the roles it needs, e.g. "mint embed tokens" for a portal |
| A visitor of an embedded page | a short-lived embed token or a share link | minted by the portal's backend with its machine token | one report's data |

The desktop shell keeps the installation key, on the same computer only. Every surface asks DataPallas and relays the
answer, as `chat2db-access.ts` already does; no surface keeps its own copy of the rules. The endpoints open on purpose
(sign-in, `/api/auth/me`, health, static files, the licence endpoints as `SecurityConfig` explains) are listed with
their reason in `rest/roles.txt` and `agora/routes.txt`. Pragmatic, not extreme: no OAuth server and no new
sign-in product; the existing session, the existing key filter and the existing embed tokens, used the same way
everywhere.

**Areas: the REST API and the CLI split by what people do with DataPallas** (the owner, 18:12 to 18:22; TODO 15
decides them, the owner reviews them at the end). An area is a domain boundary around one core use case, named
in its words: burst, generate and distribute documents; configure a report; read a report's data (the dashboards,
datatables with paging, pivot tables and cubes people embed); define and query cubes; explore data on a canvas;
connect to databases and mail servers; embed and share. REST and the CLI share the areas where both serve the use
case, each in its own style (a path prefix, a CLI group); the REST API may have areas the CLI does not need. An area
says what an operation is for; the paradigms below say how it behaves, and one area may use several. The helpers that
are not DataPallas's core (system and files, users and groups, sign-in, licence, services) stay catch-all areas on
purpose, and no effort goes into splitting them. Today's split is the starting point, neither assumed right nor wrong:
each area is checked against how people use DataPallas (the website's docs, the e2e specs' use cases), kept where it
fits, changed where it does not, with a reason; no change for a neater map, and the result is never worse than today
for the people who call it.

| Area | Kind | REST | CLI | Use cases | Why |
| --- | --- | --- | --- | --- | --- |
| `jobs` | core | `/api/jobs`, `/api/jobs/**` | `job`, `job **` | burst, generate, merge, distribute, QA test runs, pause, resume, cancel, logs | kept: the website's CLI and REST pages and the e2e specs interface-client-cli and interface-client-rest walk exactly these, one for one, and REST and the CLI already say the same (`/jobs`, `job`) |
| `reports` | core | `/api/reports`, `/api/reports/**` | - | configure a report: its settings, template, data source and scripts; list, create, duplicate, delete, restore defaults | kept: one report, one resource with its parts as sub-resources; the CLI configures a report through its settings file and needs no group |
| `report-data` | core | `/api/reports/{reportId}/config`, `/api/reports/{reportId}/data`, `/api/reports/{reportId}/parameter-options`, `/api/reports/{reportId}/cube/**`, `/api/reports/{reportId}/pivot` | - | what dashboards, datatables with paging, pivot tables and cubes read, in DataPallas and in portals (the viewer's side) | kept under the report the viewer reads (one path with reports, its own OpenAPI tag); the pivot moved here from analytics (TODO 22), and a slicer's values are its own value query (TODO 21) |
| `cubes` | core | `/api/cubes`, `/api/cubes/**` | - | define a cube, query it, drill, see its SQL (the author's side) | kept: the semantic layer's own resource; `parse-dsl` answers the cube a file defines, picked by name, with its warnings, which `/dsl/cube/parse` (the DSL's own keywords, for the editors) does not |
| `dsl` | core | `/api/dsl/**` | - | parse and serialize the text of every DSL (the Agora's editors) | kept: one home for every DSL's text and its keywords, the editors' round trip |
| `canvases` | core | `/api/canvases`, `/api/canvases/**` | - | explore data on a canvas, save it, the demos, export it to a dashboard | the glossary's word (TODO 14): the UI, the Agora and the skill say canvas; `/api/explorations` until TODO 19 |
| `queries` | core | `/api/queries/**` | - | run ad-hoc SQL or a data script, query a file (the author's side) | kept; the file queries, the author's pivot of a table and the pivot's aggregator names moved here from analytics (TODO 22): they take a connection or an engine, not a report; the CLI runs SQL on a connection (`connection run-sql`), the word a CLI user looks for |
| `connections` | core | `/api/connections`, `/api/connections/**` | `connection`, `connection **` | databases, mail and SMS servers: list, edit, test, schema, sample data, seed | kept; one home for a connection's schema, next to its saved metadata |
| `embedding` | core | `/api/embed/**` | - | the embed tokens portals mint, share links | kept: a core public API, the one portals call |
| `system` | helper | `/api/system/**`, `/api/user-variables` | `system`, `system **` | files, licence, services, info, gallery, preferences, AI prompts, the signed-in author's template values | catch-all on purpose (not DataPallas's core; no split) |
| `users-and-groups` | helper | `/api/iam/**` | - | users, groups and the dashboards they see | catch-all on purpose |
| `sign-in` | helper | `/api/auth/**`, `/api/me/**` | - | sign in and out, the signed-in user and their dashboards | kept as today |
| `pages` | helper | `/`, `/error`, `/dashboard/{reportId}`, `/swagger-ui.html`, `/v3/**` | - | the server's web pages and its API docs | not API calls; listed so every path has a home |

What moves, and why it is better for the people who call it (Phase 3's TODOs carry it; `contracts/common/areas.txt`
holds both tables, `common/areas.test.ts` checks them against the endpoints and commands). Nothing today: TODO 24
moved the last two (the top-level `jasper` went, `job jasper` stays; `system test-sms` went, `connection test-sms`
stays):

| Today | Moves to | TODO | Why |
| --- | --- | --- | --- |

Each command the CLI runs and its REST counterpart, or none and why (TODO 24; the `pair` lines of
`contracts/common/areas.txt`, which `common/areas.test.ts` checks against the commands and endpoints; the REST
endpoints with no command are their areas' own, listed by area on the contracts report's mapping page):

| CLI | REST | Why |
| --- | --- | --- |
| `job burst` | `POST /api/jobs` | type burst: the same job, tracked by the server |
| `job generate` | `POST /api/jobs` | type generate |
| `job merge` | `POST /api/jobs` | type merge |
| `job status` | `GET /api/jobs/{jobId}` | the CLI asks the server this installation names |
| `job cancel` | `DELETE /api/jobs/{jobId}` | the CLI asks the server this installation names |
| `job resume` | `POST /api/jobs/resume` | from the job's resume file |
| `job jasper` | - | a JasperReports file run on its own (a .jrxml, a JDBC URL, an output file), for scripts on the machine; through REST a Jasper report runs as a report (`POST /api/jobs`, type generate) |
| `connection list` | `GET /api/connections` | the same list |
| `connection test-email` | `POST /api/connections/{connectionId}/test-email` | the same test |
| `connection test-sms` | `POST /api/connections/{connectionId}/test-sms` | the SMS settings are a report's: the CLI names the report, REST takes it in the body |
| `connection test-database` | `POST /api/connections/{connectionId}/test-database` | REST also fetches the schema after the test |
| `connection fetch-schema` | `POST /api/connections/{connectionId}/test-database` | REST fetches the schema with the test; the CLI keeps the two apart, so a script runs either |
| `connection test-query` | `GET /api/reports/{reportId}/data` | the report's own query, with its parameters |
| `connection run-seed` | `POST /api/connections/{connectionId}/run-seed` | the same seed script run |
| `connection run-sql` | `POST /api/queries/run-sql` | REST files ad-hoc SQL under queries, the CLI under the connection it runs on |
| `connection oauth-sign-in` | `POST /api/connections/{connectionId}/oauth-sign-in` | REST answers a flow whose events the screen follows; the CLI waits for the sign-in |
| `system license activate` | `POST /api/system/license/activate` | the same activation |
| `system license deactivate` | `POST /api/system/license/deactivate` | the same deactivation |
| `system license check` | `GET /api/system/license/status` | the licence's state |
| `system token issue` | `POST /api/iam/tokens` | the CLI asks the server this installation names |
| `system token list` | `GET /api/iam/tokens` | the CLI asks the server this installation names |
| `system token revoke` | `DELETE /api/iam/tokens/{name}` | the CLI asks the server this installation names |
| `system feature-request` | `POST /api/system/feedback/feature-request` | the same request |
| `system service` | `POST /api/system/services/execute` | the same words: family, command, service name, arguments |
| `system service status` | `GET /api/system/services/status` | the same health status |

**REST, three paradigms that share the names above, the error shape and the sign-in:**

1. **Configuration resources** (reports, connections, cubes, canvases, users and groups): classic CRUD.
   `GET /reports`, `GET /reports/{reportId}`, `POST /reports`, `PUT /reports/{reportId}`, `DELETE /reports/{reportId}`;
   parts as sub-resources (`/reports/{reportId}/settings`, `/template`, `/script`); an action that is not CRUD is a
   `POST` to a verb sub-resource (`/connections/{connectionId}/test-email`), the style the API already uses.
2. **Jobs** (bursting, generation, merge, seed runs, services): asynchronous commands.
   `POST /jobs {type, reportId, ...}` answers 202 with `Location: /jobs/{jobId}` and `{jobId, status}`;
   `GET /jobs`, `GET /jobs/{jobId}`, `PATCH /jobs/{jobId} {action: pause|resume}`, `DELETE /jobs/{jobId}` cancels,
   `GET /jobs/{jobId}/events` streams. The CLI's `job <verb>` uses the same words.
3. **Data and queries** (dashboards, canvases, pivot and OLAP): synchronous reads.
   Viewers: `GET /reports/{reportId}/data?<params>`, `POST /reports/{reportId}/cube/{componentId}/query`,
   `POST /reports/{reportId}/pivot`, `POST /reports/{reportId}/parameter-options`.
   Authors: `POST /queries/run-sql`, `POST /cubes/{cubeId}/query`. Every answer with rows uses the rows shape above.
   Paging and sorting as query parameters (`page`, `size`, `sort`); control keys never mix with report parameters.
   **One way per job:** each data job (rows, greyed-out slicer values, underlying rows, dependent filter options, the
   SQL behind a widget, the pivot) has one endpoint on each root (viewer and author) with the same verb, request and
   answer shape (TODO 21; TODO 22 aligns the names). Pivot and OLAP needs (rows, columns, measures, filters, drill)
   are served by the cube and pivot endpoints in this paradigm, not by a separate API.

   | Job | Viewer (`/reports/{reportId}/...`) | Author (`/cubes/{cubeId}/...`, `/queries/...`) | Same on both |
   |---|---|---|---|
   | Greyed-out slicer values | `GET data?componentId=<slicer>` with the picks as parameters | `POST /queries/run-sql` with the slicer's value SQL and the picks as `__slicer_<field>` parameters | the slicer's own value query, narrowed by the other slicers' picks (`slicerNarrowingLines`); the values the whole list holds and the narrowed one does not are the greys (`slicerGreys`, `RbSlicer`) |
   | A widget's underlying rows (cube widget) | `POST cube/{componentId}/drill` | `POST /cubes/{cubeId}/drill` | verb, request, answer |
   | A widget's underlying rows (Visual-tab widget) | `GET data?componentId=<widget>__rows` | `POST /queries/run-sql` with the canvas's own SQL | the rows SQL is the canvas's (by design: the author path builds its SQL in the browser) |
   | Dependent filter options (cube dimension) | `POST cube/{componentId}/filter-options` | `POST /cubes/{cubeId}/filter-options` | verb, `dimension` and `search`, the answer `{values, truncated}`; the author adds where to ask (`cubeName`, `connectionId`), the viewer the dashboard's `params` |
   | Dependent filter options (report parameter) | `POST parameter-options` | - | viewer only: a report's parameters exist once it is a report |
   | The SQL behind a widget (cube) | `POST cube/{componentId}/sql` | `POST /cubes/{cubeId}/sql` (`POST /cubes/sql` for DSL not saved yet) | verb, the structured request (`dimensions`, `measures`, `segments`, `granularities`, `filters`, `order`, `limit`), `{sql, dialect}`; the author's answer adds `params`, the viewer's `exportSql` when the cube has parameters |
   | The pivot | `POST pivot` | `POST /queries/pivot` with `connectionId` and `table` | one `PivotRequest` for the server engines and the browser engine: `values`, `aggregation` as a word, `exclude` `{field: [values left out]}` |

The helper areas stay catch-all where they are (Areas above). Swagger groups the endpoints by area (OpenAPI tags),
each with a one-line summary.

**CLI:** `datapallas <group> <verb> [arguments]` (`job burst`, `connection test-email`, `system license check`); long
options kebab-case with the glossary names, short options only where a CLI user expects them; exit codes 0 (done), 1
(failed), 2 (bad command line); `--json` prints one JSON object to stdout. Each operation lives once, in the group it
belongs to, nowhere else. Every argument is declared to picocli, so `--help` and the contract list it. No CLI command
is protected, the bursting ones included (the owner's answer to open question 7). It shares the REST API's names for
the same things (`reportId` and `--report-id`) and still reads as a good CLI, not as REST typed on a command line:
groups and verbs a CLI user expects, never a URL's shape; REST keeps its nouns and HTTP verbs the same way (the owner,
15:04).

**Web components:** tags `rb-<noun>`. Every data widget has the same base attributes (`report-id`, `api-base-url`,
`embed-token`, `component-id`, `report-params`, `test-mode`), sends `dataFetched` with the rows shape, `fetchError`
when a request fails and `renderError` when drawing fails, and has `reload(params)`. Interaction events name what
happened (`rowClick`, `crossFilterSelect`). Widgets that wrap a library take its settings as one `options` object.
Names borrowed from a library the users know stay (rb-pivot-table's `rows`, `cols` from pivottable.js) and are
listed as exceptions.

**Groovy DSLs and data scripts** (settled by TODO 28; `DSLPrinciplesReadme.java` carries the same rules). A DSL is
an API that people read and write and the canvas generates: it reads like a description of the report, with nothing a
reader has to skip. Each DSL has one purpose:

| DSL | What a report author describes with it |
|---|---|
| `chart` | a chart of the report's rows: the column its labels come from, its series and values, and how it looks |
| `tabulator` | a table of the report's rows: its columns, what each shows, and how the table pages and sorts |
| `pivotTable` | a pivot of the report's rows: the fields down the side, across the top and in the cells, and how the cells are aggregated and drawn |
| `slicer` | a list of one field's values to pick from; the picks filter the dashboard's other tiles |
| `reportParameters` | the values a report asks for before it runs: each one's type, label, default, limits and the input that asks for it |
| `cube` | a cube over the database: the tables it reads and how they join, the dimensions to slice by and the measures to aggregate |
| data script | where the report's rows come from: the query or code that answers each of its components |
| JSON-only options | how a small widget (value, detail, gauge, progress, sankey, trend, map) shows one or a few fields; the canvas writes them |

The conventions, few on purpose:

1. **One shape.** `<dsl> { keyword value }`; a thing with a name of its own is `keyword('id') { ... }` (a component
   `chart('salesByRegion')`, a parameter `parameter('startDate')`, a cube's `dimension('country')`); a list is
   `keyword 'a', 'b'`; a nested block only where the thing has parts (`columns { column { ... } }`, `datasets`). No
   named-argument maps in parentheses and no second form of the same keyword, no `new`, no `return`, no semicolons,
   no imports.
2. **camelCase words that mean what they say** for that DSL's purpose (the owner's answer to open question 8). A
   word used elsewhere stays when it is simply the clear one (`rows`, `cols`, `sql`, `measure`, `dimension`);
   nothing changes only to be different; a Groovy word is never dodged with a trailing underscore, a better word is
   found. Comments, prompts and docs explain a DSL in its own words and name no other product; a library a DSL
   really feeds may be named.
3. **One keyword per shared concept**, the same in every DSL and in the JSON options (`common/glossary.json`,
   `dslKeywords`): `field` (the column a thing reads; a second column with a role of its own is `<role>Field`, as
   `labelField`, `seriesField`), `label` (the name a person sees), `description`, `type` (what kind of thing: a
   chart's, a pivot's display, a parameter's value, a dimension's), `control` (the input a person uses),
   `defaultValue`, `required`, `min`, `max`, `format` (how a value is written: `number`, `currency`, `percent`,
   `percent100`, `raw`), `currency` (an ISO code), `decimals`, `compact` (1.2K), `height` (a size), `values` (a
   pivot's cell fields),
   `aggregation`, `table`.
4. **Values as words**: `type 'date'`, `aggregation 'sum'`, dates as `'2024-01-01'`; never a Java class, a
   constructor or a library's display name.
5. **A library keeps its own words, in one place.** A widget that feeds a library (Chart.js, Tabulator, the pivot)
   says what it shows in DataPallas's words and passes the library's tuning in its `options { }` block, in the
   library's names; a Tabulator column's own settings (`hozAlign`, `sorter`, ...) stay in the column, as Tabulator
   names them. These are the DSLs' exceptions, with this reason.
6. **A data script gets what it needs ready**: `params`, the report's parameters typed (a date a `LocalDate`, a
   multi-value parameter a list, an empty value `null`); `component('id') { ... }`, a block that answers one
   component, run when that component is asked for or when none is; `query(sql)`, the rows of an SQL text whose
   `:name` placeholders take `params` (a list becomes one `?` per item) and whose line naming an empty parameter (no
   value, or `*`) is left out; the common imports implicit. `ctx` keeps its names (the protected area). The rows
   are handed over explicitly, `ctx.reportData = rows` (in a block: that component's rows; `ctx.reportData('id',
   rows)` works too, with the block's own id), in every sample, doc and generated script; a script or a block that
   simply ends with its rows is the shorter Groovy form, supported and documented once (owner, 2026-12-04).
7. **Generated code follows the same rules**: the canvas writes the DSL files, the JSON options and most data
   scripts, and what it writes reads like a person wrote it (the owner, 14:41).

**The `cube` keywords** (TODO 31; TODO 32 applies them, and a cube still produces the same SQL). A cube describes the
data in DataPallas's own words: a general OLAP term stays where it is simply the clear word, and every other word is
camelCase English that says what it does. Each row says kept (and why it is the clear word) or its new word (and why
it reads better).

| Written today | Becomes | Why |
|---|---|---|
| `cube { }`, `cube('id') { }` | kept | the clear word; one cube per file is named by its file, several in a file each by its id (as `chart`) |
| `dimension`, `measure`, `segment`, `hierarchy`, `join` | kept, each as `keyword('id') { }` | the general OLAP words for what they are; the id in parentheses (rule 1) |
| `name '...'` inside a member | gone | the id in parentheses is the name |
| the `Map` forms (`dimension(Map)`, `levels(List)`, `filters(List)`, ...) | gone | one form per keyword (rule 1) |
| `title` | `label` | the name a person sees, one keyword in every DSL (rule 3) |
| `description`, `sql`, `type`, `format` | kept | they say what they hold: the text, the SQL behind a member, its kind, its display |
| `sql_table` | `table` | the table the cube reads; the same word as pivotTable's |
| `sql_alias` | `alias` | the short name the SQL gives that table |
| `extends_` | `basedOn` | a cube that starts from another: `basedOn 'orders'` reads as what it does; no trailing underscore |
| `public_` | `visible` | `visible false` keeps a member out of the viewer's lists, said as what it does |
| `meta` | kept | free data about the item, the general word for it |
| `currency` | kept | the cube's money, an ISO code: the clear word |
| `access_filter` | `accessFilter` | DataPallas's own word, camelCase: the rows a viewer may see |
| `condition 'Field', 'equals', value` | kept | DataPallas's own word; the operators are the query API's (`equals`, `notIn`, ...) |
| `${CUBE}` | `${table}` | this cube's own table, written as what it is (`${table}.amount`); a cube refuses a member named `table` |
| `${Revenue}` (another member) | kept | a member by its id |
| join: the table in `name` | the id: `join('dash_demo.customers') { }` | the join says what it joins |
| join `sql` | `on` | the join condition, SQL's own word for it: `on '${table}.customer_id = dash_demo.customers.customer_id'` |
| join `parent` | `via` | the table a join is reached through: `join('dash_demo.countries') { via 'dash_demo.customers' }` |
| `relationship` | kept | the clear word for how two tables relate |
| `many_to_one`, `one_to_many`, `one_to_one` | `manyToOne`, `oneToMany`, `oneToOne` | camelCase values (rule 4) |
| `has_many`, `hasMany`, `belongs_to`, `belongsTo`, `has_one`, `hasOne` | gone | one spelling per relationship |
| `primary_key true` | `primaryKey true` | camelCase |
| `sub_query true` | `subQuery true` | camelCase; the SQL term for a value computed by a query of its own |
| `case_ { when sql: '...', label: '...'; else_ label: '...' }` | `cases { when '${table}.score >= 90', "Dean's List"; otherwise 'Failed' }` | `case` and `else` are Groovy words; `cases` holds the `when` lines, `otherwise` is the English for the rest |
| `latitude`, `longitude` | kept | the clear words |
| `order 'asc'`, `'desc'` | kept | SQL's own words, read by everyone |
| `filter_options 'SELECT ...'` | `choices 'SELECT ...'` | the values a filter offers, the same word as `reportParameters` |
| `drill_members 'a', 'b'` | `drillDown 'OrderID', 'OrderDate'` | the fields a drill down shows |
| `filters { filter sql: "..." }` on a measure | `where "${table}.stage = 'won'"` | a measure over some rows reads as SQL's `WHERE`; several `where` lines all apply |
| segment `sql` | `where` | a segment is a named WHERE, the same word as a measure's |
| `share_of_total true` | `shareOfTotal true` | DataPallas's own word, camelCase |
| `rolling_window trailing: 'unbounded'` | `runningTotal 'allTime'` | the two windows the generator builds, said as what they add up |
| `rolling_window type: 'to_date', granularity: 'year'` | `runningTotal 'yearToDate'` (`quarterToDate`, `monthToDate`, `weekToDate`) | as above; no map |
| `time_shift interval: '1 year'` | `earlierBy '1 year'` | the measure as it was that long before each row's period; a shift only looks back, and the word says so |
| dimension types `string`, `number`, `time`, `boolean`, `geo` | kept | the clear words |
| measure type `count`, `sum`, `median` | kept | the clear words, as pivotTable's `aggregation` |
| `count_distinct`, `avg`, `min`, `max` | `countUnique`, `average`, `minimum`, `maximum` | the words pivotTable's `aggregation` uses: one word per concept (rule 3) |
| measure type `number` | `calculated` | a measure computed from other measures (`${Won} / ${Closed}`); `number` said nothing a sum is not |
| formats `currency`, `percent`, `number` | kept | the clear words |

**The Agora** uses the REST names as they are, through one client module. The canvas keeps its author path (SQL
through run-sql); a published dashboard keeps the viewer path (`/data`, `/cube`, `/pivot`); both are written down as
two views of the same data API.

**The agents' routes** follow the REST conventions above (nouns, plural collections, `{agentId}`, the error shape,
status codes); routes that copy an outside protocol (OpenAI-compatible `openai`, A2A) keep that protocol's names,
listed as exceptions. Skills call DataPallas through one shared helper, with the agent's own machine token.

**Chat2DB** keeps Python's style inside and speaks the glossary on the wire: `connectionId`, the rows shape, the error
shape. Its SQL runs through DataPallas run-sql with its own machine token, so one guard applies to every statement a
person or an agent sends.

**The smaller APIs** (WebSocket topics and messages, IPC channels, the portal samples' calls) are written down and
made good enough: a channel or topic nobody uses, a misspelled name or a call to an old path is fixed; nothing is
redesigned.

## How the contract tests work (the safety net)

The structure below is a suggestion, open to changes where something better makes sense (the owner, 16:01): an
improvement is the implementor's to make, with its reason in the note. One folder per API, with the same name
everywhere: `contracts/<api>/` holds the API's contract files (the contracts themselves, plain text or JSON, reviewed
in every diff), and each language's test tree has an `<api>/` folder with the tests that compare the real code with
them. What every API shares is in `common/`. A small API that fits no folder goes into `other/`, one contract file
each, checked lightly (both sides read as text); it moves to a folder of its own if it grows. In this README a
contract file is named by its path under `contracts/` (`rest/endpoints.txt`), a test by its spec name or by its path
in its language's tree (`rest/EndpointsSpec`, `agora/routes.test.ts`, `chat2db/test_routes.py`).

```
argus/api-contracts/
  README.md  pom.xml  package.json  tsconfig.json  requirements.txt (pytest and -r Chat2DB's own, pinned)

  contracts/                              the contracts themselves, one folder per API
    common/          glossary.json  areas.txt  known-departures.json
    security/        sign-in.txt  callers.txt   (TODO 35: how each kind of caller signs in on each surface;
                                                 every machine caller, its credential and its roles)
    rest/            endpoints.txt  roles.txt  answers.txt   (every field of an answer, with its type)
    cli/             commands.txt
    web-components/  custom-elements.json
    dsl/             keywords.txt
    config/          json-only-options.txt
    agora/           routes.txt
    agents/          routes.txt
    chat2db/         routes.txt  samples/*.json   (request, stream events, answer chunks)
    variables/       names.txt  markers.txt   (the ${...} names; the markers inside customers' documents)
    websocket/       topics.txt
    desktop-ipc/     channels.txt
    other/           copied-constants.txt  install.txt

  src/test/groovy/com/flowkraft/contracts/  Spock specs: what runs on the JVM, one file per use case
    common/          ContractFile  SourceText  StartedServer  StartedServerSpec   (the server, once per run)
    security/        SignInSpec
    rest/            EndpointsSpec  RolesSpec  CallerUrlsSpec  AnswersSpec
    cli/             CommandsSpec  ServerArgumentsSpec
    dsl/             KeywordsSpec  ShippedDslFilesSpec
    scripts/         ShippedScriptsSpec
    config/          ShippedConfigSpec
    variables/       VariablesSpec  DocumentMarkersSpec

  src/test/resources/installation/        a report and three cubes of the module's own, for the answers outside
                                          callers get (OutsideCalls): with everything in it, and with only what is needed

  src/test/typescript/                    node --test (tsx), describe per use case: what runs in Node or the browser
    common/          contract-file.ts  source-text.ts  server.ts  naming.test.ts
    security/        sign-in.test.ts  callers.test.ts
    web-components/  declared-api.test.ts  <widget>.test.ts (one per data widget)  json-only-options.test.ts
    agora/           routes.test.ts  client.test.ts   (its DataPallas client and proxy, against the server)
    agents/          routes.test.ts
    chat2db/         agora-side.test.ts   the Agora's request, stream reader and chunk writer, against samples/
    websocket/       topics.test.ts
    desktop-ipc/     channels.test.ts
    other/           copied-constants.test.ts  install.test.ts

  src/test/python/                        pytest, a class per use case: what runs in Python
    common/          contract_file.py     the same compare and the same failure message as Java and TypeScript
                     server.py            the started server's address, from target/contract-server.json
    security/        test_sign_in.py      Chat2DB asks DataPallas before it answers
    chat2db/         test_routes.py       the real FastAPI app's routes and request models (from app.openapi())
                     test_stream.py       /api/ask/stream for real, database and model mocked, against samples/
    agents/          test_skills.py       each skill's script runs against the started server, other HTTP
                                          mocked; every URL it calls exists in rest/endpoints.txt or
                                          agents/routes.txt

  report/                                 the report's scripts (Phase 2), output in target/contracts-report/:
                                          npm run report writes index.html, which opens offline (Argus's
                                          command builds it into Argus's page, argus/README.md); npm run
                                          report:openapi adds springdoc's spec first
```

| API | What its tests check | Language |
|---|---|---|
| `rest` | every endpoint the started server registered; who may call it; every caller's URL exists (Angular, the Agora, the portal samples, the web components' client); the started server's answers to every call from outside (jobs, input files, tokens, sign-in, embedding, a report's data and cubes) have the fields `answers.txt` writes, with their types; `/config` and `/data` are asked for every sample too | Groovy (Spock) |
| `cli` | the command tree; the arguments the server builds parse with the real picocli tree | Groovy (Spock) |
| `dsl` | every DSL's keywords; every shipped DSL file parses with no unknown key | Groovy (Spock) |
| `scripts` | every `ctx.<name>` in the shipped scripts and the prompt examples exists; every shipped script compiles | Groovy (Spock) |
| `config` | every shipped XML and `*-config.json` loads with its real loader, no unknown key | Groovy (Spock) |
| `variables` | every `${...}` name in the shipped settings, scripts, templates and samples exists; real sample documents burst with the tokens, user variables and skip markers `markers.txt` names | Groovy (Spock) |
| `web-components` | the declared API; each data widget's behaviour against the started server; each JSON-only widget reads the options in `config/json-only-options.txt` | TypeScript |
| `security` | how each kind of caller signs in on each surface: the started server accepts each credential where `sign-in.txt` says and refuses a request without one everywhere else; the Agora's middleware and the web components' client send or forward exactly those credentials; Chat2DB asks DataPallas; every line of `callers.txt` names caller, credential and roles (TODO 35) | Groovy (Spock), TypeScript, Python |
| `agora` | every route and the methods it exports; its DataPallas client and proxy, run against the started server; from TODO 35 also its access decision and kind of caller | TypeScript |
| `agents` | the same for the agents' routes; each skill's script runs against the started server (other HTTP mocked) and calls only URLs that exist | TypeScript, Python |
| `chat2db` | Chat2DB's side: the real FastAPI app's routes, request models and stream; the Agora's side: its request, stream reader and chunk writer; both against `samples/` | Python, TypeScript |
| `websocket`, `desktop-ipc`, `other` | both sides, read as text; `other/install.txt`: the shipped compose file's services, ports and folders | TypeScript |
| `common` | the names across APIs | TypeScript (the helpers in all three) |

**Languages.** Each side of an API is tested in the language of its real code, so the test runs that code: Groovy with
Spock for what runs on the JVM (the specs call the Java code directly: the controllers, picocli, the DSL parsers, the
Groovy scripts, the config loaders), TypeScript for what runs in Node or the browser (the web components, the Agora,
the desktop shell), Python for Chat2DB and the skills' scripts. The languages never call each other; they meet in the
contract files and at the started server: a spec writes `config/json-only-options.txt` from the DTOs and a TypeScript
test checks each widget against it; a Python test writes `chat2db/routes.txt` from the real FastAPI app and checks
Chat2DB's stream against `chat2db/samples/`, and a TypeScript test checks the Agora's side against the same samples.
One Maven module with the standard layout: the specs are in `src/test/groovy` (one package per API), compiled by
`gmavenplus-plugin` (already in `asbl/pom.xml`; the one plugin the module needs, since Maven compiles no Groovy by
itself) and run by Surefire on the JUnit Platform; `npm run test:typescript` runs `src/test/typescript` with tsx; `npm
run test:python` runs `src/test/python` with pytest, on the module's pinned `requirements.txt`. Each tree has the same
`common/` helper (compare with a contract file, the same failure message). Every test reads `contracts/` by its path
from the module folder.

**How each test is written: a behaviour, BDD style** (the owner, 17:24 and 17:28; a hard requirement in all three
languages, the Spock library only where it adds real value). Each test states one contract of its API as a behaviour
and reads as its specification: someone who opens it sees at once what the API promises, what the test does and what
it expects. Its name is a sentence in the API's own words saying what holds. Its body has three parts: given (the
state and the inputs), when (exactly one call to the API under test), then (only that contract's expectations); a
check with no action is one expect. Where the same behaviour holds for many cases (every endpoint, role, shipped file,
command), it is one test with a table, each row run and named on its own. One folder or package per API, one file per
use case of that API, one test per contract the use case has; what several share goes in `common/`. On the JVM: Spock,
whose `given:`, `when:`, `then:`, `expect:` and `where:` blocks carry their descriptions and whose assertions show
every value of a failing check (it adds real value here: contracts are tables, the blocks are enforced, and Groovy is
already DataPallas's language). TypeScript: `node:test`, a `describe` per use case and an `it` per contract, with
`// given`, `// when`, `// then`. Python: pytest, a class per use case and a test per contract, `parametrize` with
`ids` for tables, the same three comments. No Cucumber or Gherkin files: the test itself is the specification. The
shape (the names are illustrative):

```groovy
class ReportDataSpec extends StartedServerSpec {

    def "a report's data answers with the fields rest/answers.txt writes"() {
        given: "a shipped sample report on the Northwind data"
        def report = aShippedSampleReport()

        when: "a signed-in person asks for its data"
        def answer = server.get("/api/reports/$report/data")

        then: "the answer has exactly the contract's fields"
        answer.status == 200
        answer.json.keySet() == contract.fieldsOf("data")
    }

    def "#method #path exists as rest/endpoints.txt writes it"() {
        expect:
        server.registeredEndpoints().contains(endpoint)

        where:
        endpoint << contract.endpoints()
        method = endpoint.method
        path = endpoint.path
    }
}
```

**What makes a pass true** (the owner, 16:25). A test executes the real code of the API it checks, never a copy or a
mock of it: a test that mocks the API it checks proves nothing and is not written. It mocks only what sits behind that
API and outside DataPallas: language models, Letta, outside web services, mail and SMS gateways. Every stand-in that
remains (a stream sample in `chat2db/samples/`) is itself checked against its real
provider by another test of the module, so no sample drifts from what the real code sends. Each contract's test names
how it checks, strongest first: `started-server` (requests to the started DataPallas server), `executed` (the real
code run in the test's own process: the FastAPI app, a Next route handler, the web component bundle, picocli, a DSL
parser), `metadata` (what the real framework registered or produced: Spring's request mappings, picocli's command
tree, FastAPI's `openapi()`, the Svelte compiler's output) and `text` (sources read as text). `text` only where
nothing stronger runs here (the desktop shell's channels, `other/`), with the reason in the test; the report shows
each contract's level. A test that needs the started server and finds none fails, saying how to start it; it never
skips.

**The started DataPallas server** (the owner, 16:31). The module's test run starts the real server once, before its
first test, and stops it after its last, also when a test fails; never per test or per class (about ten seconds,
Context "Starting the real server in a test"). It is the shipped `ServerApplication` on a temporary installation made
the way the journey tests make theirs (the shipped settings, a writable Northwind SQLite copy), on 127.0.0.1 and a
free port; the tests sign in the way those tests do. The specs reach it through one shared Spring test context
(Spock's Spring module); the TypeScript and Python tests read its address from `target/contract-server.json`, written
once it answers. So the server's real routing, security, controllers and JSON run under every REST, web components,
Agora, Chat2DB and skills contract. How the three lanes share one server is the implementor's choice, with the reason
in the note (e.g. the Spring Boot Maven plugin's `start` and `stop` goals around the module's tests, or a JUnit
Platform launcher session listener that starts it before the specs and runs the TypeScript and Python lanes after
them). `npm run server` starts it alone, for running one file by hand.

**The Agora is not started** (the owner, 16:37 and 16:42). Its API is plain TypeScript: a route is an exported
`GET` or `POST` function from `Request` to `Response`, and `middleware.ts` is one exported function. The tests import
them with tsx and call them with real `NextRequest` objects from the Agora's own `next`, so they run the same code a
dev or a production build would serve; for a route's contract (path, method, request, answer) the kind of build
changes nothing, as the owner said. Its calls to DataPallas (`rb-api.ts`, `share-api.ts`, `chat2db-access.ts`, the
proxy `app/api/dp/[...path]/route.ts`) go to the started DataPallas server, not to a mock. Starting the Agora would
need its Docker image, `next build` (about a minute, Context) or `next dev` (which compiles each route on its first
request), and would add only what Next does itself: mapping files to URLs (a fixed rule, applied by
`agora/routes.test.ts`), the middleware's `matcher` (applied by the tests to every route) and the Edge runtime. The
package's Docker build already runs `next build`, and the e2e runs the started Agora. The agents' routes need Letta
and a language model, mocked either way. The Agora's packages are installed as its Dockerfile does; no Docker is
needed.

**What these tests do not prove** (the report shows this list next to the results; each has its own proof):

- that the shipped package starts and serves (the start scripts, the Docker images, ports, proxies, TLS): the e2e and
  the owner's release runs;
- the Agora as Next bundles and serves it (the Edge runtime included): the package's `next build` and the e2e;
- databases other than SQLite (each SQL dialect): the Testcontainers tests;
- rendering in a real browser, the UI flows and the desktop shell at run time: the Playwright and Robot Framework
  tests;
- a language model's or Letta's real answers: not tested automatically.

When a test fails: if the change was not meant, undo it. If it was meant, update the contract file in the same
commit; the failure message says exactly which file and lines. An AI agent stops there and shows the owner the failure, and
changes the contract only once the owner says OK (the first section). `known-departures.json` lets today's code pass while
it is not yet aligned; each alignment TODO removes the entries it fixes, and the report shows the rest as warnings.

Who runs them: the pack, automatically (after the product's build, `NoExeAssembler` runs `mvn clean install` in
`argus/api-contracts`, a Maven project of its own; the test run starts the server once, runs the specs, `npm run
test:typescript` and `npm run test:python` against it, and stops it); Argus's command (`argus/README.md`), which
also builds the contracts report into Argus's page (the module's build no longer writes the report); and anyone
by hand (`npm test` in the module runs everything; `mvn test -Dtest=<Spec>` one spec; `npx --yes tsx@4.21.0
--test src/test/typescript/<folder>/<file>.test.ts` one TypeScript file; `python3 -m pytest
src/test/python/<folder>/<file>.py` one Python file; with `npm run server` running for the files that need the
server).

## Open questions for the owner (the run uses the default until answered)

1. Pushes: the commits are one per TODO (the owner's checklist, 17:53; Rules, Commits). Default: one push at the end
   of the run (after the last TODO). Exception: while a release waits between sign-off and upload, commit
   only and say so in the note.
2. The web components' `api-key` attribute (declared on 13, sent by one): remove it or keep it? Default, after the
   owner's 14:02 rule: removed in TODO 25; pages send embed tokens, and a machine key never belongs in a browser page.
3. CLI `connection run-sql`: stay unrestricted (local, trusted caller) or use the same read-only guard as REST?
   Default: stay unrestricted, written down in the CLI help and the report.
4. Should `package.json` also run the existing internal unit sets (rb-webcomponents' 39 files, the Agora's tests,
   Jasmine explore-data) through a `test:units` script, so builds run them too? Default: no, not in this plan.
5. Python: answered by the owner (16:01, quoted above): the Python lane is in this plan, `src/test/python` (pytest)
   for Chat2DB and the skills' scripts, with pip and the module's pinned packages in the Linux CI image (TODO 2).
6. Machine tokens (TODO 36): where does an admin issue them? Default: REST (`/api/iam/tokens`) and the CLI
   (`system token issue|list|revoke`, how a server admin sets up a portal); a screen in the Angular UI later, not in
   this plan.
7. Answered by the owner (14:13, quoted above): (a) the bursting settings files ARE protected: a change to them
   ships with its rule in the updater's `migrateSettingsFile`; (b) the CLI's `burst` command lines are NOT protected:
   changed freely when it makes sense, no backward compatibility.
8. Answered by the owner (14:41, quoted above): camelCase DataPallas words in `cube` and `pivotTable`, and a `cube`
   DSL with its own personality, not a copy of another product's; a word that is simply clear and semantic stays,
   nothing changes only to be different (TODOs 31 and 32).
9. Answered by the owner (16:42, quoted above): the Agora is not started for the contract tests; its routes and
   middleware run in the tests' process against the started DataPallas server ("How the contract tests work", "The
   Agora is not started").
10. Answered by the owner (16:53, quoted above): the variable names stay as they are, snake_case (`${burst_token}`,
    `${input_document_name}`), the bursting lifecycle's own words; the glossary (TODO 14) records them as that layer's
    style.

## Rules and approvals

- **How to read the TODOs:** their details are hints from a planner who read part of the code. The real requirements
  are the Goal, the owner's words above (read by their spirit: the first section at the top) and the existing good
  patterns (`EndpointRoleMatrixTest`, the web components' `src/shared` tests, `ApiService`). Re-check, do better than
  written, and own the result: it works, the code is coherent, it follows those patterns. Not a hint: the section "NO
  BACKWARD COMPATIBILITY" at the top.
- **`rbDevPrinciples.md`** (repo root) is part of the real requirements, its principles 2, the simplest change that
  fully solves it (before ticking a TODO, ask "could this be done even simpler?"); 3, DRY balanced with YAGNI (one
  clear helper instead of copies, no premature framework) and dead code removed; 5, names that reveal intent in the
  DSLs, REST, the CLI and the web components, and balanced granularity (no trivial endpoint, command, attribute or
  keyword, and nothing that does everything). Only these three apply to this plan. Not 5's "Version breaking changes
  clearly", nor the feature toggles of 10: the section "NO BACKWARD COMPATIBILITY" at the top replaces them.
- **"Dont push more than needed":** align what makes sense and is easy; leave a departure listed with its reason when
  aligning it costs more than it gives. No change for symmetry's sake. "Not worth it" means leaving it as it is,
  never keeping the old and the new side by side.
- **No backward compatibility; one protected area.** The section "NO BACKWARD COMPATIBILITY" at the top is binding:
  keep nothing for compatibility outside the protected area it lists, and even there keep nothing twice.
- **Tests:** the section "TESTS" at the top is binding: update every test the change touches, run what the change
  needs except the UI tests (Playwright, Robot Framework), give every contract its test in `argus/api-contracts`, and
  elsewhere write a new test only when one is meaningfully missing. Installing the module's pinned npm and Python
  packages is allowed.
- **Commits: one after each TODO** (the owner's checklist, 17:53), once its Done when holds, with what it changed, the
  contract files that record it and this README's tick and note. The message is brief and to the point: a subject
  under 72 characters that says what the TODO delivered, then at most a few short lines, one per change; no narrative,
  no file lists. No Co-Authored-By trailer and no co-author of any kind. Stage named paths only (never `git add -A`)
  and grep the staged diff for secrets first (the repo is public). Pushes: open question 1. TODO 40 makes its commit
  in the website's repo (`company-biz`) the same way, pushed with the run's push; that checkout is shared with other
  agents, so stage only the pages TODO 40 changed. The site goes live only when the owner says so, with the DataPallas
  version that carries these changes, so its pages never describe an API the customers' version does not have yet.
- The checkout is shared with other runs: never stage, stash or revert files this plan did not change. Never edit files
  under `frend/reporting/` or `asbl/ci/dp-ci.sh` while a `dp-ci.sh` run is going.
- Never read or print an env file, a key file or anything under `config/_internal`; tests use dummy values.
- Approved by the owner's request: deleting the dead code and dead files named in "Findings" when a TODO removes them.
- TODOs 35 to 37 depend on work tracked outside this repo:
  `/var/kraft-internalsystems/projects/all-repos/coordination-project-files/datapallas/plans/plan-datapallas-sign-in-hardening.md`.
  They start only when that file's status line says DONE; a run that reaches them earlier writes that in the TODO's
  note and stops. Commit messages and code comments in this repo say what a change does, never how the old code could
  be misused. The sign-in contract (`security/`, the routes' access decisions) is written by TODO 35, not before;
  until then the contract files, `known-departures.json`, tests, the report, notes and commit messages record sign-in
  only as far as the repo already does (e.g. `rest/roles.txt`, today's `endpoint-role-matrix.txt` moved by TODO 4).
- Not in this plan: trimming the existing test sets (its own plan).
- Watchdog caps: KRAFT_MAX_HOURS=168 KRAFT_MAX_NUDGES=200 (ceilings for the watchdog, as the chain gave this run; not an estimate)

## TODOs

Each TODO's details are hints (see Rules and approvals). Phase 1 writes today's contracts down as they are and changes
no API (TODOs 1 to 3 change only the build and the linters); Phase 2 makes the report; Phase 3 aligns, one paradigm,
component or kind of caller at a time.

Phase 1, the safety net:

- [x] 1. Create the module. `bkend/api-contracts/pom.xml` (same parent as the other `bkend` modules, pinned Spock for
  Groovy 4.0 with `spock-spring`, `gmavenplus-plugin`, test-scope dependencies on rb-server, rb-reporting and
  rb-common, the test run that starts the server once and runs the three lanes against it: "The started DataPallas
  server"), `package.json` (scripts `test`, `server`, `test:groovy`, `test:typescript`, `test:python`, `report`;
  pinned dev packages `happy-dom` and `tsx`), `requirements.txt` (pytest and `-r` Chat2DB's own, pinned),
  `tsconfig.json` (maps the Agora's `@/*` to `AGORA/`), and the folders of "How the contract tests work". Give
  `bkend/server/pom.xml`'s `spring-boot-maven-plugin` the `exec` classifier so `rb-server.jar` becomes a plain jar
  other modules can use, and point the four places that copy the fat jar at `rb-server-exec.jar`: `Dockerfile:239`,
  `asbl/ci/dp-ci.sh:3551`, `NoExeAssembler.java:132` and `:1855` (the shipped name `lib/server/rb-server.jar` does not
  change). Done when: a Maven build of the module by its own pom (TODO 2 adds it to the root's) resolves rb-server's
  classes, the four places name the exec jar and the shipped server starts from it as before (`java -jar`, on
  127.0.0.1), the module's test run starts and stops the server once on 127.0.0.1, with the three lanes run against it
  (no tests yet), and the note lists the other mentions of `rb-server.jar` and why they need no change.
  - Done 2026-12-03 (20:50Z). The module: `pom.xml` (parent `spring-boot-starter-parent` 3.5.3 like bkend/server,
    whose server it starts: the bkend modules have two parents, and this one resolves the server's libraries at the
    server's own versions), Spock 2.3-groovy-4.0, gmavenplus 4.1.1, test-scope rb-server, rb-reporting, rb-common (+
    its test-jar for `NorthwindFixture`); `package.json` (`test`, `test:groovy`, `test:typescript`, `test:python`,
    `server`; pinned `tsx` 4.21.0 and `happy-dom` 21.0.4, with `package-lock.json`); `requirements.txt` (pytest 8.3.4,
    `-r` Chat2DB's); `pytest.ini`; `tsconfig.json` (`@/*` -> AGORA). `report` joins `package.json` with its scripts
    (TODOs 16-17): no script names a file that does not exist yet. Folders appear with their first file.
  - The started server (choice): one singleton, `common/StartedServer.groovy`, starts the shipped `ServerApplication`
    in the test JVM on the first spec that needs it, on 127.0.0.1 and port 0, on a fresh installation in
    `target/contract-server/installation` (the shipped settings and reporting.xml, a writable Northwind SQLite copy),
    and writes `target/contract-server.json`; `StopServerAfterRun` (a JUnit Platform `LauncherSessionListener`) stops
    it when the run ends, failures included. `-DPORTABLE_EXECUTABLE_DIR` comes from the pom (surefire `argLine`, and
    the `exec` plugin for `npm run server`), so `AppPaths` reads it from the JVM's own arguments as with the shipped
    launchers. Specs get beans from the one started context (`StartedServerSpec`), so `spock-spring` is not added: a
    Spring test context of its own would start a second server. The TypeScript and Python lanes run inside the same
    run (`common/LanesSpec`) through `src/test/run-lane.mjs`, the file `npm run test:<lane>` runs too: Node finds the
    test files and tsx on every machine (Node 20 does not expand test globs). One smoke test per lane
    (`common/server.test.ts`, `common/test_server.py`: the server answers on the address the file gives).
  - Proved in the CI image on a scratch copy of the tree (the shared checkout's `target/` belongs to the dp-dev-live
    box): `mvn -pl bkend/server -am install -DskipTests`, then the module's `mvn test`: 3 of 3 (LanesSpec x2, its lanes
    TS 1/1 and pytest 1/1), 1:36 min with compile and the Northwind data; the server started once and was stopped
    (`contract-server.json` removed); `npm run server` listens on `::ffff:127.0.0.1` only (`/proc/net/tcp6`) and
    answers `/api/auth/me` 200; the shipped server from the exec jar (`java -jar rb-server-exec.jar`, SERVE_WEB=true,
    127.0.0.1) "Started ServerApplication in 21.038 seconds" and answers 200. The CI image lacks `python3-venv`: TODO 2.
  - `rb-server.jar` is now the plain classes (1 MB) and `rb-server-exec.jar` the fat jar (394 MB, `exec` classifier).
    Pointed at the exec jar: `Dockerfile:239`, `asbl/ci/dp-ci.sh:3551` (and its comment), `NoExeAssembler.java:132`
    and `:1855`, and a fifth place that copies the fat jar, `frend/reporting/package.json`
    (`custom:compile-and-stage-backend-jars`, twice). Other mentions, no change needed: `Dockerfile:358`,
    `startRbsjServer.bat:13`, `PackageCheckTest.java:40` and the `VERIFIED_04` message name the shipped
    `lib/server/rb-server.jar`; `dp-ci.sh:1905-1910`, `packaged-desktop-app.ts:184-189` and
    `asbl/src/uat/resources/utilities.py:127-150,603` match the shipped jar's process; `ServerApplication.java:51`
    speaks of the packaged jar; `dev-watch-backend.js` uses `target/classes`; the upgrade tests' zip names are other
    files.
- [x] 2. The module in every build. Add it to both module lists of the root `pom.xml`. From then on its tests run
  wherever the build runs tests: the Linux CI build (`asbl/ci/dp-ci.sh build`) and the Windows pack
  (`asbl/pack-datapallas.bat` runs `AssemblerTest`, whose `NoExeAssembler` runs `mvn -pl -asbl clean install -am -U`
  with the tests). The module's test run installs what its lanes import itself, the way their own builds do: its own
  npm packages, its Python packages in a venv under `target/`, the web components' and the Agora's packages. So a
  build machine needs only a JDK, Node and Python 3 with venv. Add what the Linux CI image (`asbl/ci/Dockerfile`)
  lacks. For the Windows build machine, read what it has (its setup, the pack's log); where it lacks something, the
  note says what, for the owner, and the run goes on (the pack is not run here). One code path on every machine: no
  lane skipped, no check of the operating system. Done when: from the root, `mvn -pl bkend/api-contracts -am install
  -DskipTests` and then `mvn -pl bkend/api-contracts install` (the other modules' tests are not run) run the three
  lanes in a container of the Linux CI image, and the note says what the Windows build machine has and needs.
  - Done 2026-12-03 (21:12Z). The root `pom.xml` lists the module in the default profile, after bkend/server. Not in
    the `docker` profile (choice): the Docker image's build copies only the four shipped modules and runs
    `-DskipTests`, so the module would add compile time and nothing to test there; the profile runs no tests.
  - The lanes install what they import themselves (`src/test/run-lane.mjs`), the way each package's own build does,
    only when it is missing or older than its lock or `package.json`: the module's and the web components' packages
    with `npm ci`, the Agora's with `npm install --legacy-peer-deps` (its Dockerfile's way; it has no lock), the
    Python packages into `target/venv` (made with the first of `python3`, `python`, `py` that imports venv; on the
    Windows machine `python3` is the Store's placeholder), reinstalled when `requirements.txt` or Chat2DB's change. No
    check of the operating system, no lane skipped. The CI image (`asbl/ci/Dockerfile`) gets `python3-venv` as its own
    last layer (Debian's python3 has no ensurepip without it); `dp-ci.sh` builds the image from that file itself.
  - Proved on a scratch copy with no `node_modules` and no `target/`, in the image built from the edited Dockerfile
    (tag `datapallas-ci:apicontracts-test`; `datapallas-ci:latest` left to `dp-ci.sh`): from the root, `mvn -pl
    bkend/api-contracts -am install -DskipTests`, then `mvn -pl bkend/api-contracts install`: BUILD SUCCESS, 3 of 3,
    the three npm installs and the venv made by the run, TS 1/1, pytest 1/1, 8:36 min the first time (installs about
    7 min), about 1:30 after.
  - The Windows build machine (win10-dev, read over ssh): JDK 17 in `C:\ci\tools\jdk-17` (not on the PATH of a plain
    ssh session; the pack's own set-up provides it), Maven, Node 20.20.2, Python 3.13.7 with venv and ensurepip. It
    needs nothing new; the pack's first run downloads the npm and pip packages (network). Not run there: whether pip
    finds Python 3.13 wheels for every pin of Chat2DB's `requirements.txt` shows in the next Windows pack, for the
    owner.
- [x] 3. The linters run (the owner, 17:39 and 17:50). Every linter of the repo runs with one known command and gives
  a result. Fix the Angular lint crash (Context, "The linters today") the proper way: ESLint and angular-eslint at
  versions that work together, not the template rules switched off. Add `ruff`, pinned in the module's
  `requirements.txt`, over Chat2DB and the skills' scripts with its default rules. The module's own code gets its
  linters too: its TypeScript under ESLint with the TypeScript recommended rules (pinned), its Python under ruff, its
  Groovy compiled with no warning. Write today's count per linter and per rule into Findings, the baseline the
  hand-over compares with (a measure, not a target): the Java compile (Error Prone, NullAway), SpotBugs and PMD, the
  Angular and Agora ESLint, `svelte-check`, ruff. This TODO fixes the tools; the findings are closed by the TODOs that
  change their code (TESTS). Done when: each linter runs, its counts are in Findings, `ng lint` lints the templates
  again, the Angular app still builds, and the module's own code has no finding.
  - Ticked 2026-12-03: every linter runs and its counts are in Findings ("Linters, the baseline"). Checked in
    `datapallas-ci` on a scratch copy: `ng lint` lints the templates again (`template/eqeqeq` 23) and `ng build` exits 0;
    the module's `npm run lint` and its Groovy compile have 0. Choices: angular-eslint 19.8.1 with typescript-eslint
    8.74.0 and ESLint 8.57.1 (the last 8.x, the project keeps `.eslintrc`), installed with `npm install --force` as
    `dp-ci.sh` installs it, the lock changed only in the ESLint packages; javac's `-Xmaxwarns 100000` in
    `bkend/server/pom.xml`, because the default cap of 100 hid most NullAway warnings; ruff 0.17.6 in the module's
    `requirements.txt`, run by `npm run lint:agora-python`; the web components' `tsc` of the Vite config failed on
    `rollup-plugin-terser` 7, a Rollup 2 plugin (it pulled a second Rollup, 2.79, beside Vite's 4.40): replaced with its
    successor `@rollup/plugin-terser` 0.4.4, same options, same bundle bytes; the hand-written terser declaration and the
    `types` entry went, and the two small Vite plugins are typed `Plugin` (no `any` left in the config).
- [x] 4. The REST contract. Move `EndpointRoleMatrixTest` and its matrix into `rest/` (as `RolesSpec`, rewritten in
  the BDD shape, and `rest/roles.txt`). Add `EndpointsSpec`: from the started server's registered request mappings
  (Spring's own, not the annotations read by hand), writing per endpoint the method, path, path variables, request
  parameters (name, required), body (DTO property names, or `Map` when untyped) and answer type, compared with
  `rest/endpoints.txt` as two behaviours: every endpoint the server registered is in the file, and every line of the
  file exists as written (a row per endpoint). The failure message lists the differing lines and says "if you meant
  it, update rest/endpoints.txt in the same commit". Done when: both tests pass on today's code, run alone in seconds
  once the server is up, and a throwaway change in a scratch copy outside the repo (a renamed path, a removed
  parameter) fails with that message.
  - Ticked 2026-12-03: `mvn test -Dtest=RolesSpec,EndpointsSpec` in the module passes on today's code (RolesSpec 602
    rows in 2.5 s, EndpointsSpec 376 rows in 0.6 s once the server is up; about 1:30 for the whole Maven run with
    the start). A throwaway change in the scratch copy (`/api/system/license/deactivate` renamed, `keepPublished`
    removed from `DELETE /api/explorations/{id}`, `bkend/server` built in the reactor) failed 4 rows of
    EndpointsSpec and 3 of RolesSpec, each naming the line, the other side's line for the same method and path,
    and "If you meant it, update contracts/rest/endpoints.txt in the same commit". Choices: both specs read
    Spring's `requestMappingHandlerMapping` of the started server (`rest/RegisteredEndpoint`); RolesSpec keeps
    the old test's way of proving a door opens (the real `PreAuthorizeAuthorizationManager` asked about each
    controller method, `rest/DoorKeeper`), since requests per role and door would run handlers that write; the
    old admitted/refused tests are one behaviour per door, "opens for exactly the roles decided". Registered
    mappings instead of a scan of `@RestController` classes add `GET /` (the Angular root, a `@Controller`; its
    reason is in `roles.txt`) and show that the license endpoints are registered as `/api/system/license/`
    (trailing slash, as Angular calls them; the old test cut the slash). `rest/endpoints.txt` also lists the
    endpoints Spring Boot (`/error`) and SpringDoc (`/v3/api-docs`, `/swagger-ui.html`) register. The
    capability check is now both ways (a capability added without a tier fails too; `dashboardsOnly` and
    `useAi` back no DataPallas door, said in the spec). Comments naming the old test updated in
    `SecurityConfig`, `AuthController` and one e2e spec (comment only). No product code changed, so no lint
    findings to close; the module's Groovy compiles with 0 warnings.
- [x] 5. The CLI contract. `cli/commands.txt` lists every command, option and parameter of the picocli tree
  (`MainProgram`), written by `CommandsSpec`, which walks `CommandLine.getSubcommands()`.
  `ServerArgumentsSpec` captures the arguments the server really builds (`JobsController` for burst, generate and
  merge with every test option, `GenericSeedExecutor`, `LicenseService`, resume, `PollScheduler`, the services prefix)
  with mocks of what executes them, and parses each with `new CommandLine(new MainProgram()).parseArgs(...)` (parsing
  executes nothing). Done when: both pass, run alone in seconds, and a renamed option in a scratch copy fails one of
  them.
  - Ticked 2026-12-03: `mvn test -Dtest=CommandsSpec,ServerArgumentsSpec` passes on today's code (CommandsSpec 238
    rows in 0.3 s, needs no server; ServerArgumentsSpec 27 rows in 1.4 s once the server is up). In the scratch
    copy `-ta` renamed (`bkend/reporting` built in the reactor) failed 12 rows of CommandsSpec (the line and the
    "exclusive with" of its group, with the update hint) and 2 of ServerArgumentsSpec (picocli's "Unknown option:
    '-ta'" for burst and generate). Choices: the captured arguments come from the started server's own beans
    (JobsController burst/generate/merge with every test option, both resumes, GenericSeedExecutor, LicenseService,
    a PollScheduler on a temp folder polled twice) with `JobExecutionService` replaced by a recorder in the object
    behind the proxy (`cli/CapturedExecution`; no byte-buddy for Spock mocks); the starter packs' prefix and split
    moved into `StarterPacksManagementService.cliArgumentsOf`, so the spec runs the real code (that service starts
    `MainProgram` itself); `JobsService.doResume` left out (dead code, Findings). Options of picocli's exclusive
    test group are written optional (the group is 0..1). Lint: `ExecuteCommandResponseDto.progressId` is
    `@Nullable` (Spring's, a start only), closing 2 NullAway warnings (774 to 772), the code base's first
    `@Nullable`.
- [x] 6. Scripts, DSL and config files. In `scripts/`, `ShippedScriptsSpec`: every `ctx.<name>` in the shipped
  `.groovy` files and in the AI prompt examples exists on `BurstingContext` (reflection); every shipped script
  compiles (`GroovyShell.parse`, nothing runs). In `dsl/`, `ShippedDslFilesSpec`: every shipped DSL file of every type
  parses with its real parser and uses no unknown keyword (the known ones are those `KeywordsSpec` reads from the
  `*Script` classes; the test compares, and no parser changes in Phase 1). `KeywordsSpec` writes `dsl/keywords.txt`:
  per DSL every keyword (the public methods of its `*Script` class, by reflection) with its arguments and the block it
  belongs in, and the bindings a data script gets. `CubeSqlSpec` writes `dsl/cube-sql.txt`: the SQL each shipped
  sample cube generates with the real parser and generator (no database). In `config/`, `ShippedConfigSpec`: every
  shipped XML outside `config/_internal` loads with its real loader and fails on unknown elements. The scripts and
  config tests guard the protected area: a changed `ctx` name, lifecycle script name or bursting settings element
  fails with a message naming the updater rule to add (`migrateScriptFile` or `migrateSettingsFile` in `updater.ts`).
  Done when: they pass in seconds on today's files (departures listed in `known-departures.json` with reasons), and a
  misspelled `ctx` name or a renamed DSL keyword in a scratch copy fails.
  - Ticked 2026-12-03: 1681 rows green in about a minute on today's files (ShippedDslFilesSpec 149 in 15 s,
    ShippedScriptsSpec 357 in 11 s, CubeSqlSpec 894, KeywordsSpec 254, ShippedConfigSpec 27). Throwaways in the
    scratch copy failed as they should: `ctx.setings` in a shipped sample script, `labelField` renamed in
    `ChartOptionsScript` (4 keyword rows, 42 shipped chart files), a renamed `BurstingContext` field. Choices: the
    `ctx` names and the lifecycle script names are contracts of their own (`scripts/ctx.txt`, `scripts/lifecycle.txt`,
    both ways, so a rename fails even where no shipped file uses it); the data script bindings are read by running the
    real `Scripting` on a script that writes its own binding; shipped means `asbl` and the reporting template outside
    `_apps` and `_internal`, the prompts being the AI prompt classes, the configuration screen's help and the Agora
    skills; `cube-sql.txt` asks each member alone (a segment with the first measure), parameters unbound, and keeps
    the generator's own "fails:" answer for the three running totals; a settings file fails on unknown elements only
    (empty values the loader fills on purpose are not counted); cube metadata is checked against the tags the cube code
    reads; `Payslips.xml` (data), WinSW's `rbsj.xml` and a Maven `pom.xml` are not settings. One departure:
    `_defaults/reporting.xml` (Findings). All shipped scripts compile.
- [x] 7. Variables and the markers in customers' documents. In `variables/`, `VariablesSpec` writes
  `variables/names.txt` from `Variables.java` (every built-in name and the user variables `var0` to `var19`) and
  checks that every `${...}` in the shipped settings files, scripts, templates and samples names one of them
  (FreeMarker's own built-ins, such as `?string`, allowed). `DocumentMarkersSpec` bursts shipped sample documents that
  use the markers (e.g. `samples/Invoices-Oct.pdf`; a small document made in the test where no sample uses one) with
  the real burster, distribution off and output in a temp folder, and checks the burst tokens between the shipped
  delimiters, the user variables `<0>value</0>` and the skip markers against `variables/markers.txt`. A renamed or
  removed variable fails with "the variable names stay as they are (open question 10)"; a changed marker fails with
  "the markers live in customers' own documents: never changed (protected area 3, the section "NO BACKWARD
  COMPATIBILITY")". `other/install.test.ts` writes `other/install.txt` from `asbl/docker/docker-compose.yml`
  (services, ports and their settings, mounted folders), checked lightly. Done when: they pass, and a renamed variable
  or delimiter in a scratch copy fails.
  - Ticked 2026-12-03: VariablesSpec 171 rows, DocumentMarkersSpec 30 (the real `PdfBurster` with the shipped
    settings and lifecycle scripts, into a temp folder, about 2 s) and `other/install.test.ts` green; eslint and tsc
    clean. Throwaways failed as they should: `burst_token` renamed in `Variables` (with the open question 10 message),
    the shipped start delimiter `{` changed to `{{` (22 rows, protected area 3 message), a mailhog port changed.
    Choices: the names come from the real `Variables` with the shipped `numberofuservariables` and the reports' `col`
    alias (read from `AbstractReporter`); every `${...}` in the shipped settings files must be a variable, while in
    scripts, templates and samples only the user variables (`var3`, `col3`) are checked, the other `${...}` there
    being report parameters, Groovy strings and Docker variables; the burster's license check is left out; a
    document made with PDFBox carries `<s>`, `<skip>` and the 2nd-split delimiters, which no sample uses; the image
    version in `install.txt` is `<version>` (the release sets it); `yaml` 2.9.1 (exact) added to read the compose
    file.
- [x] 8. Client URLs. In `rest/`, `CallerUrlsSpec` reads, as text, the Angular services (every `apiService`
  call site, all HTTP methods), the Agora's `rb-api.ts`, `share-api.ts`, `chat2db-access.ts`, `rbApiClient.ts`,
  `use-dsl-config.ts`, `FilterBar.tsx` and the portal samples' calls (`RbUtils.groovy`, next-playground, the two
  billing portal examples); it turns each call into `METHOD /api/path/{}` and checks it against `rest/endpoints.txt`.
  `other/copied-constants.test.ts` checks that the copied constants (`__slicer_`, `__drill_`, `crossFilterSelect`) are
  equal in the web components, the Agora and `ScriptAssembler.java` (`other/copied-constants.txt`). Done when: both
  pass on today's code (any real mismatch listed in `known-departures.json`) and a renamed endpoint in a scratch copy
  names every caller.
  - Ticked 2026-12-03: CallerUrlsSpec 147 rows (173 calls in 147 distinct `METHOD path`) and
    `other/copied-constants.test.ts` green in seconds; eslint and tsc clean. Throwaways failed as they should:
    `merge-prepare-list` renamed in `rest/endpoints.txt` named its caller (`jobs.service.ts:107`); `__slicer_`
    changed in `ScriptAssembler` alone. Choices: the Angular app is read whole (`frend/reporting/src/app`, every
    `apiService` call; a name argument resolved from its assignment, both sides of a `? :`); the other callers count a
    URL that starts with their server base (`RB_BASE`, the Agora's proxy for `/api`; `DP_TARGET`; `apiBaseUrl`;
    RbUtils' `baseUrl`), the method from the `method:`/`requestMethod` that follows; the billing portal examples call
    no endpoint (they receive the push) and FilterBar calls through `rb-api.ts`; the copied constants are imported
    from the real modules, the server's read from `ScriptAssembler` (private). Two departures: `fs/inspect` (Findings)
    and the license `{action}` call (activate or deactivate, both registered).
- [x] 9. The web components' declared API and the JSON-only widgets' options. `web-components/declared-api.test.ts`
  parses the 18 `.wc.svelte` files with the components' own installed Svelte compiler and writes, per tag, the
  attributes and properties (type, default), the events (detail keys) and the public methods, in the Custom Elements
  Manifest format, compared with `web-components/custom-elements.json`. The JSON-only widgets (value, detail, gauge,
  progress, sankey, trend, map): `ShippedConfigSpec` (TODO 6) also writes `config/json-only-options.txt` from the
  `dsl/jsononly/*Options.java` DTOs and loads every shipped `*-config.json` into its DTO, failing on an unknown key
  (today's departures in `known-departures.json`); `web-components/json-only-options.test.ts` checks that each
  JSON-only widget reads exactly those options. Done when: they pass, run in seconds, and a renamed attribute, event
  or JSON-only option in a scratch copy fails with a message naming the file to update.
  - Ticked 2026-12-03: `declared-api.test.ts` and `json-only-options.test.ts` pass (8 tests, about 5 s);
    `ShippedConfigSpec` passes (188 features), with `config/json-only-options.txt` (47 options) and
    `web-components/custom-elements.json` (18 tags). A renamed host attribute, a renamed event, a GaugeOptions field
    renamed in the class and the same option renamed in rb-gauge each failed, naming the file to update.
    Departures: `ValueOptions.label` and `ValueOptions.decimals` (shipped value configs) and rb-map's `clicksFilter`
    (Findings).
  - Choice: an attribute is what Svelte registers (the lower-cased prop) plus each kebab name the component reads
    off its own element.
  - Choice: an event named by a constant is written by its value, and one named through a helper's parameter by
    each name its callers pass.
  - Choice: the server reads the sidecars as plain maps, so the load into the DTO is the test's own strict Jackson
    load.
  - Choice: a widget without an `options` prop (rb-value) "reads" the options it has a prop for.
- [x] 10. The web components' behaviour. `npm run test:typescript` builds the bundle first (the build would otherwise
  run it later), then one test file per data widget in `web-components/` loads `dist/rb-webcomponents.umd.js` into
  happy-dom, points each widget at a shipped sample report on the started server, so its requests and answers are
  real, and checks the request (method, URL, headers: the embed token), the events and their details, `reload` or its
  current equivalent, and the failure path (a real error answer, e.g. an unknown report). Charts, maps and the sankey
  are checked at the data and event level only. Today's gaps are recorded as `known-departures.json` entries, not
  hidden. Done when: the files pass and a removed header or event in a scratch copy fails one of them.
  - Ticked 2026-12-03: 13 files, one per data widget (`web-components/rb-*.test.ts`, shared checks in
    `data-widget.ts` and `widget-page.ts`), pass on the started server with the rest of the lane (50 tests, about
    15 s after the server is up). Each widget is put on a happy-dom page with the built bundle, on a shipped
    frend-only sample, and checked for its requests with the embed token, the event that says what it got (against
    the server's own answer), its reload and a refused request. Dropping the embed token from rb-gauge's data request
    and dropping rb-trend's `dataFetched` each failed. rb-report's and rb-value's gaps are in
    `known-departures.json` (Findings).
  - Choice: the started server now has the shipped frend-only samples (`config/samples/_frend`) and the sample
    Northwind file where they look for it; they run in-memory rows or SQLite, and the server completes their
    settings itself.
  - Choice: the tests mint embed tokens at `POST /api/embed/token` with the temporary installation's own API key.
    StartedServer writes that key to `target/contract-server.json`, taken from the running server (never from its
    file), and deletes it when the server stops.
  - Choice: the lane builds the bundle with the components' own `npm run build`, only when it is missing or older
    than its sources (not the package's staging script, which writes into frend/reporting).
  - Choice: "reload or its current equivalent" per widget: `reload()`, `fetchData()`, `refresh()`, `fetchConfig()`,
    or rb-value's `rb-value-reload` page event.
  - Choice: a refused request is a token minted for another report (the server answers 401).
- [x] 11. The server's answers match the samples. In `rest/`, `AnswersSpec` asks the started server for the
  `/config` and `/data` of the shipped sample reports that run on SQLite, nothing stubbed, and checks the answers'
  keys against `rest/answers/`, the reviewed shapes. Done when: it passes, and a key removed from the answer in a
  scratch copy fails it.
  - Ticked 2026-12-03: `AnswersSpec` passes (3171 features, about 25 s after the server is up) against
    `rest/answers/<sample>.txt` for the 8 shipped frend-only samples that run on SQLite or rows of their own. A
    `@JsonIgnore` on `ReportFullConfigDto.reportName` in a scratch copy failed it, once per sample.
  - Choice: the samples asked are the frend-only ones the server completes itself (`config/samples/_frend`); the
    gallery samples get their settings only when the package is assembled. The two named for DuckDB and ClickHouse
    are left out.
  - Choice: a shape is every key of an answer and the keys one level in, each with its JSON type; deeper levels are
    the DSLs' options and the rows' values, which other contracts check. `/data` is asked per component the config
    names, the way the widgets ask.
- [x] 12. The Agora's, the agents' and Chat2DB's contracts. `agora/routes.test.ts` lists every
  `AGORA/app/api/**/route.ts` but the agents', with the methods it exports, compared with `agora/routes.txt` (each
  route's access decision and kind of caller come with the sign-in contract); `agents/routes.test.ts` does the same
  for the agents' routes (`agents-lc`, `a2a`, `a2a-agent`, `openai`, `voice`, `voice-lc`, `workspace`, `agent-boards`,
  `agent-plans`, `agent-actions`) against `agents/routes.txt`. Chat2DB's side (Python): `chat2db/test_routes.py`
  writes `chat2db/routes.txt` from the real FastAPI app (`app.openapi()`: routes and request models), and
  `chat2db/test_stream.py` runs `/api/ask/stream` with the model mocked, Chat2DB asking the started server (the
  database: the Northwind copy if Chat2DB's driver runs it here, else mocked and its level says so), and checks its
  events against `chat2db/samples/`. The Agora's side: `chat2db/agora-side.test.ts` checks with the same samples that
  the Agora's Chat2DB route sends the agreed request to a route in `chat2db/routes.txt`, that the browser transport
  reads the agreed stream events, and that the OpenAI-compatible handler writes the agreed chunk shape.
  `agora/client.test.ts` runs the Agora's DataPallas client and proxy route against the started server. Done when:
  they pass, and a new route or a renamed Chat2DB request field, in a scratch copy, fails.
  - Ticked 2026-12-04: `agora/routes.test.ts` (50 routes) and `agents/routes.test.ts` (44) pass against
    `agora/routes.txt` and `agents/routes.txt`. `chat2db/test_routes.py` and `chat2db/test_stream.py` pass on
    Chat2DB's real app: its own SQLite JDBC driver ran the SQL its stubbed model wrote on the started server's
    Northwind copy (`samples/model-stream.txt` in, `samples/ask-stream.txt` out). `chat2db/agora-side.test.ts` (5)
    and `agora/client.test.ts` (6) pass. In a scratch copy, a new `app/api/contracts-throwaway/route.ts` failed
    `agora/routes.test.ts`; `AskRequest.question` renamed to `query` failed `test_routes.py`, and with the rename
    written into `routes.txt` too, `agora-side.test.ts` failed (the Agora still sends `question`).
  - Choice: the Agora's Chat2DB routes reach the started server through a relay that adds the installation's key for
    the signed-in caller (the server has no users; cookies come with the sign-in contract). Without it the refusal
    is checked: 401, nothing forwarded to Chat2DB.
  - Choice: the client's connection and cube lists are checked equal to the server's own answers: the installation
    lists no samples, and turning the preference on would change it for every test running at the same time.
  - Choice: the handler's chunk shape is checked on a Kilo helper call, which it answers itself in the shape of an
    agent's answer; an agent's own turn needs Letta Code.
  - Choice: the Chat2DB tests leave the JVM up at the end of the process (`jpype.config.destroy_jvm = False`): the
    test client's worker threads stay attached to it, and destroying it waited for them for ever.
  - Choice: `next/server` is mapped to the Agora's own node_modules in `tsconfig.json`, so its routes and the tests
    use one Next.
- [x] 13. The smaller APIs and the skills' calls. Reading the files as text: `websocket/topics.test.ts` writes
  `websocket/topics.txt` from the topics the server sends to (`Constants.java`, `WebSocketConfiguration.java`, every
  `convertAndSend`) and the subscriptions in `websocket.service.ts`; `desktop-ipc/channels.test.ts` writes
  `desktop-ipc/channels.txt` from every `ipcMain.on` and `ipcMain.handle` channel in `frend/reporting/app/main.ts` and
  the renderer's calls to them. A channel or topic that one side has and the other lacks is a `known-departures.json`
  entry. `agents/test_skills.py` (Python) runs each skill script that calls DataPallas or the agents (`canvases.py`,
  `db_query.py`, `a2a.py`) against the started server (only the other HTTP mocked: the Agora's agent routes, the web)
  and checks every URL it calls against `rest/endpoints.txt` or `agents/routes.txt`. A small API found on the way that
  fits no folder gets its file in `other/`. Done when: the files pass in seconds and a renamed channel, topic or route
  in a scratch copy fails.
  - Ticked 2026-12-04: `websocket/topics.test.ts` and `desktop-ipc/channels.test.ts` pass in about 6 s (reading the
    sources as text and with the TypeScript compiler), `agents/test_skills.py` in about 2 s against the started
    server. The WebSocket sides match; the desktop IPC has 18 channels one side lacks, listed in
    `known-departures.json`. In a scratch copy, `WS_TOPIC_TAILER` renamed in `Constants.java`, the channel
    `getApiKey` renamed in `main.ts`, and the op `status` renamed in the Agora's `/api/a2a-agent` each failed.
  - Choice: the skills' other APIs are stubbed and their calls checked against their own contracts: db_query.py
    calls Chat2DB (`chat2db/routes.txt`, its request fields too) and the key-proxy's `/_private-query`; a2a.py calls
    the key-proxy's `/_a2a/<op>`. The key-proxy's doors fit no folder: `other/key-proxy.txt`, written from
    `server.js` and the ops of the Agora's `/api/a2a-agent`, checked in `agents/test_skills.py`.
  - Choice: canvases.py runs create, list, get, update and cube-sql against the started server; cube-sql asks a cube
    that does not exist (the installation lists none), which still checks its URL. The canvas made is deleted.
  - Choice: the renderer's side is every `ipcRenderer` call in `frend/reporting/src`; `splash.html` has none.
- [x] 14. The glossary and the coherence rules. Turn "Conventions" into `common/glossary.json` (concept, name per
  layer, today's other names to replace) and decide the open glossary points with the simplest option. Add the rules
  as tests, each in its API's folder and the cross-API ones in `common/`: web components (same name, same type
  everywhere; the base attributes on every data widget; `dataFetched`, `fetchError`, `renderError`, `reload(params)`;
  no old name outside the exceptions), Java (DTO fields and request parameters use glossary names) and the DSLs, read
  from `dsl/keywords.txt` (camelCase, no trailing underscore, the glossary's keyword for a shared concept). Today's
  departures go into `known-departures.json`, each with file, line, the glossary name and a one-line reason. Done
  when: the rule tests pass on today's code, every departure has a reason, and "Conventions" in this README matches
  the glossary.
  Ticked 2026-12-04: `common/glossary.json` (concepts with the name per layer and otherNames per layer; `decided`;
  the glossary's `exceptions` per layer; `dslKeywords`, which TODO 28 completes); `common/glossary.test.ts` holds it
  equal to the Conventions table, and checks one id per concept in every layer's style and no name both new and old.
  The rules: `web-components/conventions.test.ts`, `rest/GlossaryNamesSpec`, `dsl/KeywordRulesSpec`; departures in
  `known-departures.json` (web components 35, Java 38, DSL 9), each item `<file>:<line> <name>`, each reason naming
  the glossary's name and the TODO that aligns it. All green, with eslint and tsc clean; throwaways (an old name
  added to a Java DTO and to a web component) fail. Choices: canvas over exploration (the simplest option, the UI's
  word); the Java rule reads `@PathVariable`/`@RequestParam`, the fields of `*Request`/`*Response`/`*Dto`/`*Result`
  and the `"word"` keys in controllers, and a bare `id` only as a parameter; the data widgets are the ones with a
  data-widget test (`rb-*.test.ts`); "one options object per wrapped library" and pivottable.js's `rows`, `cols`,
  `vals` are the glossary's exceptions; a bare `{id}` of a share link or an AI prompt is listed (TODOs 19, 20 name it).
- [x] 15. The areas of the REST API and the CLI (the owner, 18:12 to 18:22; Conventions, "Areas"). Decide them; Phase
  3 moves the endpoints and commands. First read how people use DataPallas: the website's docs pages (Context:
  bursting, generation and distribution, dashboards and the web components, OLAP, the semantic layer, the canvas,
  connections, portals, scheduling, the CLI and REST pages) and the use cases the e2e specs and Robot tests walk
  through (`frend/reporting/e2e/specs`, `asbl/src/uat`; read, never run). Then check today's split area by area
  (Findings, "Areas, a first reading", with Claude's proposal): keep an area that fits its use case, change one that
  splits a use case or mixes several, and leave the helper areas catch-all. Write the result into "Conventions" and
  `common/areas.txt`: per area its use cases, REST prefix, CLI group (or none), core or helper, and why; per change,
  what moves where, why it is better for the people who call it, and the Phase 3 TODO that carries it (18 jobs, 19
  configuration and embedding, 20 helpers, 21 and 22 data, 24 CLI). A rule test in `common/`: every endpoint in
  `rest/endpoints.txt` and every command in `cli/commands.txt` belongs to exactly one area, today's misplaced ones
  listed in `known-departures.json`. Done when: the area table is in "Conventions" and `areas.txt`, every change has
  its reason, no documented call or e2e use case is worse off than today (each keeps an obvious home), and the rule
  test passes.
  Ticked 2026-12-04: 13 areas in "Conventions" and `common/areas.txt` (9 core: jobs, reports, report-data, cubes, dsl,
  canvases, queries, connections, embedding; 4 helpers: system, users-and-groups, sign-in, pages), each with its use
  cases, REST patterns, CLI group, kind and why; 19 moves, each with its TODO (18, 19, 20, 21, 22, 24) and why.
  `common/areas.test.ts` gives every endpoint and command one home (the most specific pattern wins), lists the 26
  misplaced ones in `known-departures.json`, rejects a move that names nothing today, and holds the README's tables
  equal to the file; green, eslint and tsc clean; a throwaway endpoint with no area fails. Re-checked against the
  website's docs (the REST and CLI pages name `/jobs`, `job`, `connection`, `system`, `/embed/token`,
  `/cubes/parse-dsl`, `jasper`) and the e2e specs (`/reports` most, then `/connections`, `/embed`, `/jobs`,
  `/explorations`, `/queries`, `/analytics/pivot` and `/explore`): Claude's first reading holds. Choices: report data
  is its own area under `/reports/{reportId}` (one path with reports, its own OpenAPI tag); the pivot's aggregator
  names go with the pivot; `system test-sms` goes (`connection test-sms -c` does the same), found in this re-check;
  `/`, `/error`, `/dashboard/...` and the API docs form the helper area `pages`; every moved call keeps an obvious
  home, and the documented ones (`/cubes/parse-dsl`, `jasper`) are updated on the website by TODO 40.

Phase 2, the report:

- [x] 16. The machine-readable specs the report embeds. `npm run report:openapi` (the report's scripts are in
  `report/`), a separate step that the test run never calls, starts the server the way the tests do (`npm run
  server`), signs in, saves springdoc's `/v3/api-docs` into `target/contracts-report/`; it is written and run once
  (TESTS; ports on 127.0.0.1 only). Next to it: an OpenAPI file for the Agora's routes, written from
  `agora/routes.txt` and `agents/routes.txt`; the CLI's help text per command, from picocli. Done when: the scripts
  exist, `package.json` names them, and the note says how the report behaves when no springdoc spec exists yet.
  Ticked 2026-12-04: `npm run report:openapi` (`report/openapi.ts`) uses a running `npm run server` or starts one the
  same way (127.0.0.1, a free port), signs in with the installation's API key, saves `/v3/api-docs` (OpenAPI 3.1.0,
  151 paths) into `target/contracts-report/openapi/rest.json` and stops what it started; run once (113 s).
  `npm run report:routes` writes `openapi/agora.json` (33 paths) and `agents.json` (30) from the routes files, Next.js
  segments as path parameters, no bodies (the contracts hold none); `npm run report:cli` (`CliHelp`, a pom execution
  `cli-help`) writes picocli's help of each of the 29 commands into `cli/`. eslint and tsc clean. With no springdoc
  spec yet, the report (TODO 17) shows the REST API from `rest/endpoints.txt` alone, with a warning that names
  `npm run report:openapi`; it never starts a server itself. Choices: the scripts are TypeScript run by tsx (tsc
  checks them: `report/` is in tsconfig); the CLI help is picocli's usage text without colours, a file per command.
- [x] 17. The static HTML report (the owner, 20:41). `npm run report` (also run by the module's Maven `package` phase;
  never fails the build) writes `target/contracts-report/index.html`: a left menu, one entry per API, the public APIs
  first; a click shows in the right area what a reader expects of that API: what it is for, who calls it, its area,
  its operations, commands or keywords with inputs, outputs and a shipped example, its sign-in, its warnings, its
  contracts' state. Where a well-established tool renders a part, use it, embedded in an iframe: REST and the Agora's
  and agents' routes as OpenAPI (springdoc, TODO 16) in Swagger UI, the WebSocket as AsyncAPI, the web components'
  Custom Elements Manifest in a viewer for it, the CLI from picocli's documentation output. Where none exists, write
  the data in such a tool's format; own pages only for what has no format (the variables and markers, the DSL
  keywords, the areas with the CLI <-> REST mapping, the glossary). Tools pinned and copied into the report folder, no
  CDN; every page has its data inlined, so the report opens offline by double-click. Each `known-departures.json`
  entry, old name and untyped body is a warning with a tooltip (what, why, file:line); a failing contract shows red;
  each contract shows its check level; a page says "What these tests do not prove". Done when: the report opens
  offline, the menu lists every API, each shows its area with the tool where one exists, and every warning shows.
  Ticked 2026-12-04: `npm run report` (`report/report.ts`; the Maven package phase runs `cli-help`, then it, neither
  failing the build) writes `target/contracts-report/index.html`: a left menu (Overview; the 7 public APIs first, then
  the 6 internal ones; Areas with the CLI <-> REST mapping, Glossary, Warnings, What these tests do not prove); each
  API's page says what it is for, who calls it, its area, its sign-in, shows it in its tool, its contracts with each
  test's check level and last result (red when failing), its warnings and its contract files, and a shipped example.
  Tools, pinned and copied into `vendor/`, data inlined in `views/`: Swagger UI 5.36.0 (springdoc's spec, else
  `rest/endpoints.txt` as OpenAPI with a note naming `npm run report:openapi`; the Agora's and agents' routes),
  the AsyncAPI viewer 3.2.3 (an AsyncAPI 3.0 document written from `websocket/topics.txt`), api-viewer's `<api-docs>`
  1.0.0-pre.10 (the Custom Elements Manifest), picocli's help per command. 196 warnings, each with what, why and where
  in its tooltip: the 145 departures, 39 untyped bodies, 12 CLI options with an old name. Opened offline in headless
  Chromium (`--network none`, a throwaway): Swagger UI, AsyncAPI and api-docs render. `common/report.test.ts` checks
  the menu against `contracts/`, every warning, red for failing, no network URL, the README's list; green, eslint and
  tsc clean; `mvn package -DskipTests` writes it in 26 s. Choices: one `index.html` with every page inlined, the tools
  in iframes; the lanes write their results per test (`target/lane-reports/`: a node:test reporter,
  `src/test/lane-results.mjs`; pytest's JUnit XML) next to surefire's; Swagger UI and AsyncAPI from their standalone
  bundles by `npm pack` (cached in `target/report-tools`; no install), `<api-docs>` bundled with esbuild 0.27.7, the
  version tsx already uses (devDependencies `@api-viewer/docs`, `esbuild`); a tool that cannot be fetched leaves a
  note and the contract files instead; the area logic moved to `common/areas.ts`, shared by its test and the report.

Phase 3, align, one paradigm, component or kind of caller per TODO (each makes the area changes TODO 15 gave it in
`common/areas.txt`, updates its contract files and the module's tests on purpose, with a contract test for every
contract it creates, moves every caller in the repo with it (a DataPallas screen changes only for a real need, with
the fewest changes, judged together with the API: the first section at the top), updates the existing tests it
touches, fixes the failing tests and closes the lint findings TESTS asks for, keeps no old name and no alias (the
section "NO BACKWARD COMPATIBILITY" at the top, including its `git grep` check), removes the `known-departures.json`
entries it fixes, and breaks nothing that works today (TESTS, "No regressions")):

- [x] 18. Jobs. Fix the tracking: resumes and polling-folder bursts get a job id; `PATCH resume` reaches "done"; a
  pause or cancel is never overwritten by "done"; a cancelled job reads "cancelled". One way into the engine: services
  and feature-request go through `DocumentBurster.execute` like the other commands. A typed DTO for `POST /api/jobs`.
  Remove `JobsService.doResume` and `doBurst` and `EmailOAuthController`. Done when: `rest/endpoints.txt` and
  `cli/commands.txt` show the intended change, the module's tests pass, and fast tests prove each tracking fix (no
  test covers job tracking today; TESTS).
  Ticked 2026-12-04: a job's status follows what happened to it. `JobStore` keeps an end (done, failed, cancelled)
  once reached; `finish` (the end of an engine run) keeps a pause; DELETE makes it "cancelled"; `PATCH resume` runs
  the same job again (`executeTracked`) to "done"; `POST /api/jobs/resume` and a polling-folder file are jobs with an
  id (the resume answers 202, `Location` and `{jobId, status}`, as `POST /api/jobs` does). One way into the engine:
  `JobExecutionService.executeSync` (`DocumentBurster.execute`) for jobs, resumes, polling, seed runs, the licence,
  the starter packs and the feature request (in-process now, no launcher); `executeAsync` and
  `JobsService.doResume`/`doBurst`, `ClientServerCommunicationInfo` and `EmailOAuthController` are gone. Typed
  bodies: `JobRequest` for `POST /api/jobs` (a merge takes `files`; `merge-prepare-list` is gone), `JobActionRequest`
  for PATCH, `JobResumeRequest` for the resume. `{id}` -> `{jobId}`; the job map's `id` -> `jobId` (the Angular
  `JobRecord` already said `jobId`); the resume's old keys `id`/`info` are gone. A seed run is followed by
  `GET /api/jobs/{jobId}` (`run-seed/{jobId}` and `GenericSeedExecutor.findRun` gone). `rest/endpoints.txt` and
  `roles.txt` show it; `cli/commands.txt` needs no change (`job status`/`cancel` already take `--job-id`; their fixed
  URL is TODO 24). Fast tests: `JobTrackingTest` (bkend/server, 6, the real controller, poller, store and
  `executeTracked`, the engine run replaced except where it fails) proves each fix; green. Green, one class at a
  time: `OwnerScenarioFullChainTest`, `OperatorAndViewerJourneyTest`, `FullChainAuthorJourneyTest`,
  `UnlimitedCallersJourneyTest`, `CubeDemoSeedTabJourneyTest` (now on `/api/jobs/{jobId}`); the specs
  `ServerArgumentsSpec` (29: typed bodies, merge files, the resume's 202 and job, the feature request's command line),
  `EndpointsSpec`, `RolesSpec`, `CallerUrlsSpec`, `GlossaryNamesSpec`, `AnswersSpec`; `areas.test.ts`,
  `report.test.ts`; Angular tsc and eslint; e2e tsc (its one error is in an Agora file, not touched). Callers moved:
  `jobs.service.ts` (`resumeJobFile`, no `prepareMergeList`), the processing screen (merge with its files, resume by
  the service with its job id), the seed tab (`jobsService.getJobStatus`), `light-set.txt`'s comment. UI specs,
  updated by reading: `interface-client-rest.spec.ts` "05_merge_then_burst_invoices" (one call with `files`; it
  would have failed: 404 on `merge-prepare-list`) and `auth-authorization-server.spec.ts` "(reports) the same resume
  runs for the admin" (202; it would have failed on 200); read and unchanged, still right: the auth spec's job
  submissions, `GET /api/jobs/{jobId}`, the refused resume (refused before any job record), the run-seed helpers,
  the feature-request REST test, `capability-endpoints.ts`. Choices: `seed-status` stays in connections (it reports
  the seed tables, not a run: TODO 15's move was a mistake; its line, README row and departure removed); a command
  that ends with an exit code other than 0 reads "failed" (it read "done"); only a paused job resumes (409
  otherwise); a pause or cancel of an ended job writes no signal file; the engine's one exception handler also tells
  `StartProgress` the reason (nothing outside a start), so a starter pack's Start line keeps it. Lint: 10 NullAway
  warnings closed (`JobExecutionService`, `JobStore`, `JobsController`, `PollScheduler`, the nullable settings file
  of `ReportAccess`), `ProcessingComponent` implements `OnDestroy`. Findings struck; 137 departures left.
- [x] 19. Configuration resources and embedding. Path variables named per the glossary (`{reportId}` in
  `ReportsController` and `DashboardController`; `connectionId` in `ConnectionSeedController` and the analytics DTOs,
  replacing `connectionCode`); `lockedParams` and `attributes` replacing `lockedParameters` and `attrs`; `connection
  list` defaults to all types, as the CLI does; typed DTOs for the `/api/dsl` and `/api/explorations` bodies.
  Embedding (`/api/embed`: the embed tokens portals mint, share links), a core public API (Conventions, "Areas"), gets
  the same: glossary names, the error shape, typed DTOs where a body is a `Map`. Done when: the contract files show
  the intended changes and the module's tests pass.
Ticked 2026-12-04. Path variables per the glossary: /api/reports/{reportId}, /dashboard/{reportId}, /api/connections/{connectionId}/seed*, /api/embed/share-link/{linkId}; connectionId replaces connectionCode in the analytics, seed and DSL bodies; the report config answers reportId and lockedParams (no longer reportCode, lockedParameters); embed tokens answer attributes (no longer attrs).
/api/explorations is /api/canvases (typed CanvasRequest); the schema moved to GET /api/connections/{connectionId}/schema; test-sms takes SmsTestRequest with reportId (default burst), resolved by the new ReportSettingsFiles, which replaces three copies of the same lookup.
Typed DTOs: DslParseRequest, DslSerializeRequest, EmbedTokenRequest, ShareLinkRequest, SmsTestRequest, CanvasRequest. Embed answers errors as {error, message} (ErrorAnswer); an unreadable JSON body is 400 everywhere (was 500).
Decided: connection list with no type = email then database (database filtered by limits), an unknown type = 400. Canvas PUT: absent fields stay unchanged; exportedReportCode is set by the server only. A malformed ttlSeconds or expiresInDays is 400 (was a silent default). /api/cubes/parse-dsl stays: it answers a cube's CubeOptions, /api/dsl/cube/parse the raw DSL; move line and departure removed, README corrected.
Left: the connection list item's connectionCode (ConnectionFileInfo, a file name); RbParameters' lockedParameters prop (TODO 26); the Agora's own /api/explorations Next route.
Tests: build, ConnectionLimitsEnforcement, EmbedControllerRevoke, EmbeddedReportsAccess, ShareLinkJourney, AttributeBagJourney, TryItLinkJourney, FullChainAuthorJourney, UnlimitedCallersJourney, OperatorAndViewerJourney, JobTracking, DashboardDemosStories green; specs (ServerArguments, Endpoints, Roles, CallerUrls, GlossaryNames, Answers) green; areas/glossary/report TS tests green; ng tsc and eslint green; e2e tsc only the known Agora chatSessions.ts error; wc tsc 7 errors, all in untouched tour/demo-ready files.
NullAway closed: GlobalExceptionHandler originalFailure, OAuthEvent fields, EmbedController mint/share/refusal, ExploreDataController state, DslController connectionId (13 warnings).
UI specs touched (by reading), each would have failed without the update: canvas-mechanics, canvas-dashboard.screens, explore-data-use-cases, explore-data-visualizations, interface-client-rest and their helpers (/api/explorations 404), cube-modes-parity and chat2db.screens (old schema path 404), auth-authorization-server (lockedParameters, connectionCode bodies, schema path), auth-embed-share (connectionId body, .message), page-problems.unit.ts (path list). Robot DataPallas-Server-Auth.robot: no change needed.
- [x] 20. The helper areas, a light touch (catch-all on purpose: Conventions, "Areas"). Files (`/api/system/fs`),
  users and groups (`/api/iam`), licence, services, info, gallery, preferences, AI prompts, `/api/user-variables`,
  `/api/me`: glossary names, the error shape, typed DTOs where a body is a `Map` and it is cheap. Only clear faults;
  no redesign and no split of `system` or `fs` (their OpenAPI tags: TODO 23, one per area). Done when: the contract
  files show the intended changes and the module's tests pass.
Ticked 2026-12-04. Light touch, clear faults only. The analytics engines' upkeep moved to the area system: /api/system/analytics/health, /cache/stats and DELETE /cache (new AnalyticsEnginesController, same roles; no client called the old paths). Glossary path names: /api/system/ai-prompts/{promptId}, /api/iam/tenants/{tenantCode}/preferences.
Typed DTOs for every Map body of the helper areas: GroupRequest, UserGroupsRequest, RoleRequest, PreferencesRequest (user and tenant), PasswordRequest, TenantRequest, FeatureRequestDto, UpdateRequestDto; the JSON keys are unchanged. The iam controllers and the AI prompt 404 answer the error shape {error, message} (ErrorAnswer; a missing message reads the reason phrase).
Decided: no split of system or fs, no other renames (users keep {username}, the tenant body keeps code: the tenant's own field). A body of the wrong type (dashboards as text) is now Jackson's 400 instead of the controller's own 400.
Tests: build green; GroupsEndpointsTest (bodies through Jackson, error text read from message), DashboardsEndpointsTest, BuiltinVariablesJourneyTest, EmbeddedReportsAccessTest green; specs (ServerArguments with the typed feature request, Endpoints, Roles, CallerUrls, GlossaryNames re-lined, Answers) green; areas/glossary/report TS tests green. 4 departures and 3 move lines removed.
NullAway: the new code adds none (IamRepository's nullable binds, preference and group-list parameters annotated where null was already handled); the warnings left in the moved upkeep methods (new XAnalyticsService(null)) were there before the move.
UI specs: none touched; the e2e specs reach the iam endpoints by status only and send the same JSON keys, so none would fail. Robot: no change.
- [x] 21. One way per job in the data API (before TODO 22, which then aligns the names). For each data job pick one
  endpoint per root (viewer: `/reports/{reportId}/...`; author: `/cubes/{cubeId}/...`, `/queries/...`) with the same
  verb, request and answer shape on both: greyed-out slicer values, a widget's underlying rows, dependent filter
  options, the SQL behind a widget, and the pivot (its server and browser engines take one request shape). Findings
  lists today's ways. The other ways are removed, and the web components and the Agora move to the chosen way. The
  canvas building SQL in the browser stays (the author path, by design). Done when: "Conventions" has the
  one-way-per-job table, the contract files show the changes, the callers are updated and the module's tests pass.
Ticked 2026-12-04. One way per job, table under Conventions ("One way per job"). Decided: greyed-out slicer values = the slicer's own value query narrowed by the other slicers' picks, on both roots (viewer: data?componentId=, author: run-sql with the __slicer_ parameters); POST /api/analytics/explore removed (ExploreRequest, ExploreResponse, ExploreSelections and both engines' executeExplore gone), the canvas greys through slicerGreys (slicer-filters.ts, with its node:test) exactly as RbSlicer does.
The SQL behind a cube widget: POST /cubes/{cubeId}/sql and /cubes/sql (were generate-sql), the structured keys only (the selectedDimensions/Measures/Segments fallback in CubeSqlGenerator.buildQuery removed; Angular cubes.service sends dimensions/measures/segments, its unused generateSql removed). Underlying rows and dependent filter options: already one way each (drill and filter-options on both roots; parameter-options is viewer only), unchanged.
Pivot: one request shape, the browser engine's valueFilter ({attribute: {value: true}} = left out). PivotRequest.filters -> valueFilter; both processors write (col IS NULL OR col NOT IN (...)); pivot-api.ts sends state.valueFilter as is. This also fixes the server engines keeping only the values the reader had unticked (the old conversion sent the unticked values and the server built IN). The pivot's move to /reports/{reportId}/pivot stays TODO 22.
Tests: build green; Duck/ClickHousePivotProcessorTest (valueFilter cases rewritten), CubeSqlGeneratorTest, ConnectionLimitsEnforcementTest, EmbedTokenAuthorizationManagerTest, FullChainAuthorJourneyTest, UnlimitedCallersJourneyTest green (explore cases removed); specs green (GlossaryNames re-lined); areas/glossary/report TS green; python agents (test_skills: canvases.py calls /sql) green; web components rb-pivot-table and rb-slicer against the started server green; Agora slicer-filters test, tsc, eslint (no new finding), Angular tsc and eslint clean. Lint closed: 4 NullAway (explore DTOs), the Agora explore effect's missing deps.
UI specs touched (by reading): interface-client-rest (3 cube SQL tests, would have failed: 404), auth-authorization-server (4 explore calls removed, would have failed), auth-embed-share (explore door removed, would have failed: 404, not 403), cube-modes-parity (route **/cubes/*/sql; would not have failed, the delay would silently not apply), canvas-mechanics, canvas-dashboard.screens, cubes.screens (comments only). explore-data-test-helper unchanged (the component event keeps its keys). Robot: no change.
- [x] 22. Data and queries. One rows shape for every answer with rows; `params` in every body (replacing
  `reportParams` and `filterValues`); failures answered with an HTTP error status, never 200 `{error}` (callers
  updated, e.g. `failureText` in the Agora's SQL panel); pivot at `POST /api/reports/{reportId}/pivot` (replacing
  `/api/analytics/pivot`); one name for the cube SQL endpoint on both roots; control keys kept out of the report
  parameters in `/data`. Done when: the contract files show the intended changes, the module's tests pass, and the
  Agora's and the components' callers are updated.
Ticked 2026-12-04. One rows shape: {data, totalRows, executionTimeMs, truncated} on /data (ReportDataResult: the Java field reportData -> data, executionTimeMillis -> executionTimeMs, also in the CLI's JSON), run-sql and run-script (truncated always false: they answer every row), the cube's query and drill on both roots (were {rows, truncated}); the pivot keeps its {data, aggregatedData, metadata} answer with metadata.totalRows (was rowCount). Every caller moved: web components (RbChart, RbPivotTable, RbSlicer, RbTabulator, RbCubeRenderer), the Angular app, the Agora (QueryResult.totalRows; SqlPanel, ConfigPanel, QueryBuilder, TabulatorWidget, canvas-door, canvas-store). The components' dataFetched/dataLoaded event details are left for TODO 26, which applies the glossary to the components.
params in every body: run-script reads params (was filterValues), PivotRequest.params (was reportParams). Failures: run-sql and run-script answer 400 {error, message} (were 200 {error}); a refusal stays 403; the Agora's executeQuery/executeScript throw on !ok with the server's message (refusedOrFailed, errorOf), so failureText in the SQL panel gets the same words. Decided: the analytics {error, timestamp} and the cube's {error} answers already use 4xx and keep their shape (the finding stays open for them).
Pivot: POST /api/reports/{reportId}/pivot (the viewer's, no role: report access as /data, an embed token for that report); the author's pivot of a table is POST /api/queries/pivot (REPORT_AUTHOR; a body naming a report answers 400). Decided against areas.txt: the aggregator names went to /api/queries/pivot/aggregators (+ /display-names), REPORT_AUTHOR, with the author's side, since they take an engine, not a report; the file queries keep their names under /api/queries (query-file, file-schema, file-sample). EmbedTokenAuthorizationManager reads the report from the pivot's path; SecurityConfig, RolesSpec and the demo's allowlist (asbl/ci/demo-public, and test-chain.sh) say /api/reports/*/pivot. The web components' pivot client posts to the new path with params, its unused aggregator/health calls removed.
The cube SQL endpoint has one name on both roots since TODO 21 (/sql). /data: page, size, testMode and componentId leave the report's parameters (componentId is fetchReportData's own argument); the data script still reads the widget as the variable componentId, as the pivot's script does (scripts are protected).
Found while here: interface-client-rest still asked /api/analytics/health and capability-endpoints.ts /api/analytics/cache, moved in TODO 20; both now /api/system/analytics/... .
Tests: build green; EmbedTokenAuthorizationManager, ConnectionLimitsEnforcement, DashboardAccess, CubeRuntimeService (the rows shape asserted), ReportingServiceRequiredFilters, ScriptDataPivotTypes, DuckDBPivotProcessor, EmbeddedReportsAccess, ShareLinkJourney, TryItLinkJourney, CubeRuntimeCsrfJourney, FullChainAuthorJourney, OperatorAndViewerJourney, UnlimitedCallersJourney, OwnerScenarioFullChain green; specs green (endpoints, roles, areas, departures; RolesSpec's conditional-pivot test removed with the condition); areas/glossary/report TS green; web components and the Agora client against the started server green (new: a failed query is an HTTP error the client throws with the reason); python agents green; Angular tsc, e2e tsc (the known chatSessions.ts only), svelte-check (the same 11 as before; the web components have no ESLint config of their own, so ESLint did not run there). The README's area table says the new homes, as areas.txt does. Lint closed: the cube query's debug log read the old key (a null dereference on every viewer query), three new XService(null) in AnalyticsController (the processors and a static display-name list instead).
UI specs touched (by reading): auth-authorization-server (pivot paths, run-sql 400 and totalRows, the cube's data: would have failed), auth-embed-share (pivot paths: would have failed), auth-authorization-desktop (params and 400: would have failed, the old key was ignored and the script ran), interface-client-rest (cube data, aggregators, health: would have failed; run-sql 400: would not, it accepted any error), samples, cube-stories (+ helper), cube-modes-parity, explore-data-use-cases (cube data: would have failed; geoLocationsCount reads !ok: would not), dashboard-demos (executionTimeMs: would have failed), dashboard-demos helpers and canvas-mechanics (the rows fallback dropped: would not), capability-endpoints (would have failed since TODO 20), e2e/explore-data fixtures and tests (QueryResult.totalRows: would have failed). Robot: no change.
- [x] 23. Make the REST API read well without its docs. OpenAPI tags per area (TODO 15; the catch-all `system` is one
  tag), a one-line summary per endpoint, parameter descriptions where the name is not enough, and the three endpoints
  whose names promise more than they do (Findings: they only store the files) renamed for what they do. Granularity
  (`rbDevPrinciples.md` 5): no trivial endpoint and none that does everything. Done when: the report's Swagger page
  reads as the areas of TODO 15, and every endpoint has a summary.
Ticked 2026-12-04. Swagger groups the REST API by the areas of TODO 15: one OpenAPI tag per area, in areas.txt's order, described by its use cases (com.flowkraft.common.ApiAreas, an @OpenAPIDefinition; `system` is one tag). A controller names its area with @Tag; ReportsController (reports and report-data), AnalyticsController (report-data and queries) and DashboardsController (users-and-groups and sign-in) name it per endpoint. The server's pages (/, /dashboard/{reportId}) are @Hidden: they are not API calls.
Every endpoint has a one-line @Operation summary (174 added, ReportsController's config summary rewritten in plain words). Parameter descriptions where the name is not enough: the metadata type, the template's output type, scriptType, the DSL's widget type, the list's type and withDetails, /data's testMode and componentId, assetSourceDir, keepPublished, forceProbe/skipProbe, the start progress ids, the gallery prompt type and variant.
The uploads: upload-and-burst, upload-and-burst-many and upload-and-qa only stored the files (the first and the last were the same code), so they are one POST /api/jobs/input-files (one or more `files` parts) that answers each stored file's path, in the order sent, keeping only each file's own name. The Angular JobsService.uploadInputFiles replaces uploadSingle/uploadMultiple/uploadQa; processing.component sends `files` for the burst, mail-merge, QA and merge inputs. Decided: no other endpoint split or merged here (granularity; the smaller APIs' faults stay TODO 27); the website's REST page follows in TODO 40.
Tests: build green; UploadControllerTest new (the files' order and folder, only the file's own name; NullAway clean); specs green (endpoints, roles, caller URLs, glossary, answers); areas/glossary/report TS green; new common/swagger.test.ts against the started server, reading springdoc's /v3/api-docs: the tags are the areas in order with their use cases, and every endpoint is under its area's tag with a one-line summary: green; Angular tsc and eslint on the touched files clean.
UI specs touched: none (no spec or Robot test calls the upload endpoints; the burst/QA/merge specs go through the screens, whose calls changed with the service).
- [x] 24. CLI. The glossary's option names (`--report-id`, `--connection-id`) replace today's, the bursting commands
  included (open question 7); `job status` and `job cancel` use the configured server address; `--json` reaches stdout
  through the launchers; `test-query` uses its `--sql-query` or loses it; `test-sms --id` used or removed;
  `fetch-schema` and `test-database` each do their own job. `system service`: its grammar declared to picocli (or a
  parser a test can call) instead of being read by position in `ServicesManager.execute`, and a command without a
  service name answers with a usage message (`MainProgram:1205`). `test-sms` once, in `connection` (`system test-sms`
  goes); the top-level `jasper` goes (`job jasper` stays), its callers with it. Its groups are the areas the CLI
  serves (TODO 15). Each command's REST counterpart (or none, with why) is recorded in `common/areas.txt`, so the
  report's mapping page (TODO 17) pairs every operation, `system license check` next to REST's `license/status`.
  Granularity: no trivial command and none that does everything. Done when: `cli/commands.txt` shows the intended
  changes, `ServerArgumentsSpec` passes, and the mapping page lists every operation of both sides.
  Ticked 2026-12-04: the CLI speaks the glossary. `--report-id` replaces `-c/--config` on `job burst` (none: the
  burst settings), `job generate` (required; its input defaults to the report id), `job merge`,
  `connection test-query` and `connection test-sms`, found as REST finds it (`ReportSettingsFiles`, moved to
  bkend/common; an id no report has fails before anything runs). `--connection-id` replaces `--id` (test-email,
  test-database, fetch-schema, run-seed, run-sql) and oauth-sign-in's `--email-connection-file`. `job status` and
  `job cancel` call the installation's `backendurl` with its API key (`ServerCall`). The launchers print a `--json`
  run's JSON lines to stdout and keep the run's exit code (the rest stays in the log; checked with a stand-in java).
  `test-query` runs the report's own query with `-p` (`--sql-query` goes: `run-sql` runs SQL); `test-sms` takes no
  `--id` and only `--from`/`--to`; `fetch-schema` and `test-database` each do their own job (`CliJob.doTestDatabase`,
  `doFetchDatabaseSchema`; REST's test calls both, as before). `system service`: `<family> <command>
  <service-name> [args...]` declared to picocli, a missing name answers with its usage (exit 2); `service status`
  lists with `database list northwind` (it ended in an index error). `system test-sms` and the top-level `jasper`
  went (`job jasper` stays, `-p/--param` as elsewhere). The server builds `--report-id` (JobsController) and
  `--connection-id` (GenericSeedExecutor). `areas.txt` pairs every command the CLI runs with its REST counterpart or
  none and why (`pair` lines; `job jasper` has none), the README shows them, the report's mapping page lists them
  under the areas (every endpoint and command of both sides by area); the two moves and their departures are gone.
  `cli/commands.txt` shows it. Choices: `-ta/-tl/-tr` stay (QA flags, no glossary word); the burst CLI changed
  freely (open question 7); `--json` prints only the JSON lines so a script can parse stdout.
  Green: `CommandsSpec`, `ServerArgumentsSpec`, `EndpointsSpec`, `RolesSpec`, `CallerUrlsSpec`, `GlossaryNamesSpec`,
  `AnswersSpec`; `areas.test.ts` (new: every command paired once, each endpoint in endpoints.txt), `glossary.test.ts`,
  `report.test.ts`; reporting `ServerCallTest` (3, a loopback server), `SystemServiceCommandTest` (2),
  `CommandLineArgumentsTest`, `CommandLineConfigurationTest` (new: an unknown report id fails first),
  `JasperCliFlowTest`, `MainProgramCheckExceptionsFlow`; common `ReportSettingsFilesTest` (4); e2e tsc (its one
  error is in an Agora file, not touched). UI spec updated by reading: `interface-client-cli.spec.ts` (report ids
  for `-c` paths, `--connection-id`, `connection test-sms`, a `system service` usage test; it would have failed:
  `-c` and `--id` are unknown options now, exit 2); its top-level `jasper` test went (it would still have passed:
  an unknown command also exits 2). Lint: `generate`'s random-count check that could never be true fixed;
  NullAway (5 closed): `JobStore.create`/`JobRecord` take a nullable signal name, `completedAt` is
  nullable until the job ends, `readAppJsonName` is nullable; `JobTrackingTest` green after.
  Findings struck.
- [x] 25. The web components' shared client. `frend/rb-webcomponents/src/shared/rb-client.ts`: the URL from
  `api-base-url`, the embed token and CSRF headers, the cache; every component uses it, which also fixes the missing
  embed token (Tabulator paging, RbReport's named children), the pivot's base URL and the slicer's ignored error.
  Remove `src/wc-register.ts` and `src/wc/services/mockApiService.ts`, and the `api-key` attribute with its
  commented-out header code from every component (open question 2). `CallerUrlsSpec` (TODO 8) also reads
  `rb-client.ts`, so the client's URLs are checked against `rest/endpoints.txt`. Done when: the behaviour tests pass
  with the fixed gaps removed from `known-departures.json`.
Ticked 2026-12-04: `frend/rb-webcomponents/src/shared/rb-client.ts`, the one client of every component. It sends to the address `api-base-url` names, carries the embed token (or the CSRF token on a session write), caches one config per page and throws one refusal error (message with its status, `code`). Every component uses it: Tabulator's remote paging sends the token; RbReport gives its named children `embed-token` and asks once for config and once for data; the pivot's server engine uses the path of `api-base-url` (one request at a time per table, not per report across the page); the slicer fails on run-sql's HTTP 200 `{error}`; the cube renderer asks through `reportCube`/`authorCube`. `wc-register.ts`, `mockApiService.ts` and the `api-key` attribute are removed (open question 2, default), and so is every host that set it (Agora, cms-webportal blade). `CallerUrlsSpec` reads rb-client.ts. The 9 TODO 25 gaps are gone from `known-departures.json`; custom-elements.json drops apiKey; the conventions keys follow their moved lines. rb-report.test.ts expects one config and `/data`. WidgetPage counts the quiet time from the last request sent or answered, because a child asks once its parent's answer is in. Verified: rb-webcomponents units 360/360 (node 22, incl. the new rb-client.test.ts); TS lane 87/87; CallerUrlsSpec and EndpointsSpec pass; Agora tsc shows 0 errors; svelte-check 10 (11 before: RbParameters' exported interface closed). Decisions: RbPivotTable's 60 s fetch timeout went with its fetch helper; `x-api-key` stays in session-request's own-credential list (the server still exempts it). Seen: RbPivotTable calls `tableClickCallback` with 2 arguments where its type declares 4 (public API, left for TODO 26). UI specs: none touched, and none reads the changed requests or the api-key attribute.
- [x] 26. The web components' purpose and coherence. First each component's purpose in one line (the description in
  `web-components/custom-elements.json`), then for each attribute, event and mode: does the component need it for what
  it does? What it does not need goes or merges (rb-cube-renderer's three modes, rb-slicer's direct-SQL mode,
  `configDsl` on 5 components); a mode that serves another purpose becomes its own component; the `rb-dashboard` alias
  goes. Then apply the glossary: base attributes on every data widget; `dataFetched` with the rows shape,
  `fetchError`, `renderError` and `reload(params)` everywhere, today's other event names and methods removed; one
  meaning for `height`; rb-value reads `/config`. Granularity: no trivial attribute or event, no component that does
  everything. Done when: every component has its purpose line, the rule tests pass with the fixed entries removed from
  `known-departures.json`, and `web-components/custom-elements.json` shows the intended changes.
Ticked 2026-12-04. Every component has its purpose line (`<!-- @component ... -->`, the description in `web-components/custom-elements.json`; a new conventions test requires it). Glossary applied: every data widget sends `dataFetched` (rows in `data`), `fetchError` and `renderError` and has `reload(params)`; initError/chartError/tableError, the pivot's `error`, `fetchData`, `fetchConfig`, `refresh` and the `rb-value-reload` page event are gone. rb-value reads `/config` (its field and format when the attributes do not name them) and has `test-mode`; rb-slicer takes `report-params` and one `height` (a number is px); rb-drill-rows takes `data`; rb-parameters' `lockedParams`; rb-cube-renderer's `reportParams` is a record.
Decided: the cube renderer's three modes stay (one purpose, three askers); the slicer's direct-SQL mode goes (nothing sets a connection; the server's dashboard export no longer writes `table-name`/`connection-code`); `configDsl` is no prop any more, `configLoaded`'s detail hands it over (Angular never read it; both playgrounds now take it from the event); the `rb-dashboard` alias goes: `<rb-report>` everywhere (served page, embed code, Usage tab, gallery template, skills, Agora, EmbeddedReports' tag pattern); the pivot's `tableClickCallback` goes (no host sets it, its type did not match its call); Tabulator's own dataLoaded/dataFiltered and rb-parameters' reloadNow stay. Exceptions (13) are in glossary.json with their reasons.
Contracts: 39 known departures gone (rb-report tells/reloads/fails, rb-value fails, the conventions entries); rb-report's test now checks dataFetched, reload (its rows, then each child's part) and fetchError; custom-elements.json regenerated. frend/rb-webcomponents/README.md rewritten to today's attributes, events and reload.
Tests: wc units 360/360 (node 22), TS lane 88/88, svelte-check 9 (was 10: the pivot's callback error closed), Agora tsc 0, Angular tsc 0, e2e tsc 1 (pre-existing chatSessions.ts), server EmbeddedReportsAccess, ShareLinkJourney, TryItLinkJourney, DashboardDemosGallery, DashboardSettingsExport, OperatorAndViewerJourney, DashboardDemosExportParity, DashboardsDemoDensity, CubeCountrySalesDashboard green; specs CallerUrls, Endpoints, GlossaryNames green. next-playground not type-checked (no node_modules in the checkout).
UI specs touched (by reading): DataPallas-Server-Auth.robot:171, auth-authorization-server.spec, auth-embed-share.spec, canvas-mechanics.spec:7094, dashboard-demos.spec:611, canvas-dashboard.screens, reporting.screens, samples.screens - each would have failed without the update (the page and the embed code now say rb-report); self-service-portals-test-helper (a comment only, would not have failed).
- [x] 27. The smaller APIs, good enough. Fix only the clear faults that TODO 13's files and the report show: a channel
  or topic nobody uses, a call with no receiver, a misspelled name, a portal sample calling an old path. Nothing is
  redesigned. Done when: those `known-departures.json` entries are gone or each carries its reason.
Ticked 2026-12-04. Clear faults only, nothing redesigned. Desktop IPC: main.ts no longer handles or sends the 18 channels the renderer never uses (the `renderer.init.*` handshake, `app.relaunch`, `app.shutserver`, `restart_app`, `open-html-in-browser` and its error, the eight `jetpack.*`, `backend-ready`, `splash-progress`; the splash animates its own bar), and `channels.txt` lists 17 channels, each used on both sides; fs-jetpack stays a dependency (the renderer requires it). `FsService.inspectAsync` asks `/system/fs/inspect?path=`, the path the server answers. `config/_defaults/reporting.xml` writes `showadditionaltransformation` (the name the class reads, same value) and drops the unread `transformationoptions`. 20 entries gone from `known-departures.json`; the ones left carry their reasons (the license action path, and those TODO 34 owns).
Lint closed: two unused imports (`os`, `fs-jetpack`) and an empty else block in main.ts.
Tests: desktop-ipc 2/2, TS lane 87/87 otherwise, CallerUrlsSpec, ShippedConfigSpec, EndpointsSpec green, main.ts and Angular tsc 0 errors. UI specs touched: none (no e2e or Robot spec uses these channels or `inspectAsync`).
- [x] 28. The DSL conventions, settled first (TODOs 29-34 apply them). Read each DSL whole: its `*Script` keywords,
  its parser, `BlockFormRules`, the Agora's mapper, its AI prompt, a few shipped files. Write each DSL's purpose in
  one line (what a report author describes with it) and check every keyword against it: does it say what it means
  here, is it needed, is it Java or library protocol a reader has to skip? No keyword that says nothing, no block that
  does everything (`rbDevPrinciples.md` 5). Then settle the conventions: start from "Conventions", own them, keep them
  few: the shape, the case, one keyword per shared concept across the DSLs (a "Groovy DSL" column in
  `common/glossary.json`), values as words, what a data script gets ready, the exceptions with their reasons (open
  question 8). Write them into "Conventions" and `DSLPrinciplesReadme.java`, replacing what disagrees (its
  `ui(widget:)` against the shipped `ui(control:)`). The JSON-only widgets stay JSON (the canvas writes them); their
  option names join the keyword table (TODO 34). Done when: the conventions agree in the three places, and the note
  has each DSL's purpose line and its list of changes for TODOs 29-34.
Ticked 2026-12-04. Read the `*Script` classes (`dsl/keywords.txt`), `BlockFormRules` and `DSLPrinciplesReadme.java`, the Findings and the shipped files (42 chart, 26 tabulator, 16 pivot configs; the generated data scripts; the parameter files). The conventions now agree in the three places: "Conventions" (Groovy DSLs and data scripts: each DSL's purpose and 7 rules; a "Groovy DSL" column in the table), `DSLPrinciplesReadme.java` (the purposes, the rules, GOOD/BAD per DSL in the new words; its `ui(widget:)` example is gone) and `common/glossary.json` (a `dsl` list per concept, the `dslKeywords` table: field, label, description, type, control, defaultValue, required, min, max, format, height, values, aggregation, table). `glossary.test.ts` reads the new column; KeywordRulesSpec now lists pivot's `vals`, `aggregatorName`, `rendererName`, `tableName` for TODO 29.
Decided: the name a person sees is `label` in every DSL (tabulator's and cube's `title` go; TODO 31's list named `title` as a word that may stay, one keyword per concept wins); a library's tuning moves into the widget's `options { }` (Tabulator's table settings too), a Tabulator column keeps its own settings; `reportParameters` is flat, no `constraints`/`ui` groups, and the `/config` JSON follows; a select's fixed values are `choices` (`options` is the library block); the data script's helper is `query(sql)` with `:name` placeholders, a line naming an empty parameter left out.
Changes for TODO 29 (widget DSLs): chart - drop `labels(List)`, `data(List)`, the `dataset(Map)` forms and NamedChartDelegate's top-level `labelField`/`seriesField`/`datasets`/`labels` (they belong in `data { }`), keep `type`, `data { labelField; seriesField; datasets { dataset { field; label } } }`, `options`, `palette`, `clicksFilter`. tabulator - column `title` -> `label`; `column(Map)` and `column(Map, Closure)` and `data(List)` go; the table's Tabulator settings (`layout`, `pagination`, `paginationSize`, `autoColumns`, `theme`, ...) into `options { }`; `height` stays a keyword. pivotTable - `vals` -> `values`, `aggregatorName` -> `aggregation` ('sum', 'count', ... as words), `rendererName` -> `type` ('table', 'heatmap', ... as words), `tableName` -> `table`, `valueFilter` -> a word for the values left out (`exclude`); `hiddenAttributes`, `hiddenFromAggregators`, `hiddenFromDragDrop`, `menuLimit`, `unusedOrientationCutoff`, `sorters`, `derivedAttributes` into `options { }`; the `List` forms of `rows`/`cols`/`values` and `data(List)` go; `rows`, `cols`, `rowOrder`, `colOrder`, `rowTotals`, `colTotals` stay. slicer - keeps its 9 keywords (already the conventions).
TODO 30 (reportParameters): `parameter('id') { type 'date'; label; description; defaultValue; required; min; max; control; format; choices }`, types as words, no `constraints`/`ui` groups, no imports or named-argument maps, the `/config` JSON with the same flat names (the `uiHints` alias goes).
TODOs 31-32 (cube): the named-item form (`dimension('country') { ... }`, `measure`, `segment`, `join`, `hierarchy`), `label` for `title`, camelCase for the snake_case keywords and values, a word for each trailing-underscore keyword, the `Map` forms gone; TODO 31 writes the keyword table.
TODO 33 (data scripts): bindings `params`, `component('id') { }`, `query(sql)`, the common imports implicit; `ctx` unchanged.
TODO 34 (JSON-only): `field` for the column a widget reads (trend's and sankey's `valueField`, map's `metric`), `<role>Field` for a second one (map `regionField`/`latitudeField`/`longitudeField` for `dimension`/`latField`/`lonField`, sankey `sourceField`/`targetField`), `label`, `format` (value's `decimals` folds in), one name for the value widget (value).
Tests: server build green; glossary.test 3/3; KeywordRulesSpec, KeywordsSpec, GlossaryNamesSpec green with the four entries listed. UI specs touched: none.
- [x] 29. The widget DSLs: `chart`, `tabulator`, `pivotTable`, `slicer`. Apply TODO 28's list to each: keywords
  renamed to what they mean, needless ones removed or merged, library tuning an author rarely needs left to the
  library's own `options` block, one named-item form, one keyword per shared concept. Each change moves in the same
  run with everything that writes or reads it: the `*Script` class and parser, `BlockFormRules` and the emitter, the
  Agora's `dsl-sync/*.ts` mappers and config panels, the web component config they feed (TODO 26's names), the AI
  prompts and their examples, the skills, the shipped files, the docs in the repo, and the DSL parser tests
  (`ChartOptionsParserTest`, `ChartDslUnknownKeysTest`, `TabulatorOptionsParserTest`, `PivotTableOptionsParserTest`,
  `SlicerOptionsParserTest`, `DslFullRoundTripTest`; run one class at a time, TESTS). Done when: `dsl/keywords.txt`
  shows the intended changes, the DSL rule tests pass with the fixed entries removed from `known-departures.json`,
  TODO 6's test parses every shipped file, and the parser tests pass.
Ticked 2026-12-04. pivotTable: `rows`/`cols`/`values` (varargs), `aggregation` and `type` as words, `rowOrder`, `colOrder`, `rowTotals`, `colTotals`, `exclude { status 'Inactive', 'Pending' }`, `table`, and the pivot's tuning (hidden fields, menuLimit, unusedOrientationCutoff, sorters, derivedAttributes) in `options { }`; the List forms, `data(List)`, `vals`, `aggregatorName`, `rendererName`, `tableName`, `valueFilter` are gone. tabulator: `height`, `clicksFilter` (a keyword now), `options { every Tabulator setting + theme }`, `columns { column { label ...; any Tabulator column setting } }`; `column(Map)`, `data(List)`, column `title` and every top-level setting are gone, an unknown top-level keyword is an error. chart: `labels(List)`, `data(List)`, `dataset(Map)`, a `dataset { }` straight in `data { }`, the top-level `labelField`/`seriesField`/`datasets` and `options(Map)` are gone. slicer unchanged.
Moved with them: `/config` pivotTableOptions = the DSL's words (`PivotTableOptions.toConfigMap`), chart `labels`/`data` no longer copied; the pivot request (`PivotRequest`: `values`, `aggregation`, `exclude {field: [values]}`, `table`; `AggregatorType` matched by word, `/pivot/aggregators` answers words); `BlockFormEmitter`'s root-inline mode removed (the roots are explicit methods now); `DashboardFileGenerator` (table seed `{options:{layout, autoColumns}}`, column `label`, autoColumnsDefinitions inside options keep Tabulator's `title`); rb-pivot-table props `values`, `aggregation`, `type`, `exclude`, `options`, methods `changeAggregation(word)`/`changeType(word)` (dropdowns still show the labels, button ids still built from them); rb-tabulator and rb-report turn a server config into Tabulator settings (`shared/tabulator-config.ts`, 3 units); rb-chart's `type` is `string` (empty = the config's), one type for `type` across widgets; the Agora's pivot/tabulator mappers, panels, widgets, defaults; Angular's dsl.service and the two preview tabs; 5 AI prompts, 2 skills, rb-webcomponents README; 16 pivot and 26 tabulator shipped configs and 29 canvases; keywords.txt; 4 KeywordRulesSpec entries removed from known-departures.json; endpoints.txt, 3 pivot answers files, custom-elements.json, glossary (the rb-pivot-table `vals` exception goes).
Decided: a one-item list inside `options { }` comes back as a plain value and the readers take both; the Agora's pivot zone keeps the id `pivotZone-vals` (e2e); PivotWidget's too-large message still sets `el.options = {message}` (as before, no effect); the emitter writes `exclude { }`/`options { }` as blocks.
Checks: PivotTableOptionsParserTest, TabulatorOptionsParserTest, ChartOptionsParserTest, ChartDslUnknownKeysTest, SlicerOptionsParserTest, DslFullRoundTripTest, Duck/ClickHousePivotProcessorTest, ScriptDataPivotTypesTest, CubeCountrySalesDashboardTest, CubeWidgetExportTest, WidgetHeadingExportTest, DashboardSettingsExport/DemosExportParity/DemosGallery/DemosDensityTest, ReportingServiceOptionsUsesTest, the 5 embed/iam journey tests, ConnectionLimitsEnforcementTest, DashboardAccessTest green (one class at a time); KeywordsSpec 200, KeywordRulesSpec 2, ShippedDslFilesSpec 149, GlossaryNamesSpec, EndpointsSpec 368, CallerUrlsSpec 153, AnswersSpec 3169 green; TS lane 88/88; wc units 363/363; svelte-check 9 (baseline), Agora and Angular tsc clean, e2e tsc 1 (baseline). Lint closed: unused import in ReportsController and pivot-data.ts, `(options as any)` in RbTabulator, the `@SuppressWarnings` casts the pivot test needed.
UI specs touched (read only, not run), would they have failed without the update: dashboard-demos recipes (28) yes; recipe-runner.ts yes; canvas-parity.ts yes; self-service-portals-test-helper.ts yes; analytics-olap yes; canvas-mechanics yes; explore-data-use-cases yes; explore-data-visualizations yes (E-3); reporting-dashboards yes; reporting.screens yes; interface-client-rest yes; auth-authorization-server yes (the two /queries/pivot bodies with a table), the others no; auth-embed-share no; apps-grails-nextjs-pivot no; explore-data unit files (auto-pick-helpers, cross-dimensional, canvas-looking-at) yes.
- [x] 30. The `reportParameters` DSL in the same shape as the others, one block per parameter, e.g.
  `parameter('startDate') { type 'date'; label 'Start date'; defaultValue '2024-01-01'; required false; min
  '2020-01-01'; max endDate; control 'date'; format 'yyyy-MM-dd' }` (a hint; TODO 28 decides whether `constraints` and
  `ui` stay as groups). Types as words, so no file needs an import; one name for the UI hints in the DSL and in JSON
  (the `uiHints` -> `ui` alias goes); a reference to another parameter and the built-in variables keep working. Moves
  with it: `ReportParametersScript` and the classes next to it, `BlockFormRules`, the `/config` answer and its readers
  (the web components, the Agora, the Angular UI), `ReportParamsDslConfigure`, the shipped files, the canvas export
  where it writes parameters, `ReportParametersListDefaultTest` and the other tests in Context (TESTS). Done when: no
  shipped parameters file has an import or a named-argument map (git grep), `dsl/keywords.txt` shows the change, TODO
  6's test parses every shipped file, and the existing parameter tests, updated and run, prove the types, the
  defaults, min and max and a reference to another parameter (extended only where none covers one; TESTS).
Ticked 2026-12-04. `reportParameters { parameter('id') { type 'date'; label; description; defaultValue; required; min; max; maxLength; pattern; control; format; choices; searchable } }`: one block per parameter, one keyword per line, flat (TODO 28: no `constraints`/`ui` groups). Types are words (`string`, `integer`, `decimal`, `boolean`, `date`, `datetime`), and so are controls (`text`, `date`, `datetime`, `select`, `multiselect`, `radio`, `checkbox`, `dateRange`). `choices 'SELECT ...'` is SQL; `choices { choice 5, '5'; choice 'Revenue' }` is fixed values. A bare name (`max endDate`) is another parameter. `java.time` is there without an import. Gone: `parameter(id: ...)` maps, `constraints(...)`, `ui(...)`, `uiHints`, `allowedValues` and `options` (both now `choices`), `widget`, `datepicker`, `daterange`/`date-range`, `multi-select`, and Java classes as types (`ParameterTypes.typed` takes only the six words).
Moved with it: `ReportParametersScript` (ParameterDelegate, ChoicesDelegate), `ReportParameter` (flat fields, null fields left out of JSON), `ReportParametersHelper`, `ParameterValidator` (also checks a `decimal`'s min/max), `ParameterTypes`, `DateParameters`; `BlockFormRules`/`BlockFormEmitter` (`NamedItemBlock` replaces `NamedArgsBlock`); `DslController` parse answer (flat keys, in DSL order); `ReportingService`, `LockedParamsValidator`, `ScriptAssembler` (`asDeclaredType('to', 'date', to)`, `dp_today` date, `dp_now` datetime), `CubeVariableBinding`, `SqlOptionRows`, `DSLPrinciplesReadme`. Also the 3 AI prompts (`ReportParamsDslConfigure` + 2) and the 5 hand-written spec files. The 37 g-dd canvases are flat now, and their 74 spec and script files were regenerated with `DashboardDemosExportParityTest -Ddd.write=true`. Front end: rb-parameters, rb-report, rb-cube-renderer, parameter-controls, url-start-values, date-range; the Agora's FilterBar, its config panel (the Allowed values field folds into Choices), ShareDialog, share-api, rb-api, date-parameters, canvas-store; Angular configuration.component (example DSL), reports.service, configuration-repository.service. Plus the rb-webcomponents README, the dashboard-patterns skill and the Agora SQL cases fixture (`paramTypes` words).
Decided: the REST `parameter-options` answer keeps its `options` key (endpoint settled in TODO 21). The canvas keeps defaults typed as the panel wrote them (`10`, `false`, `[]`); the DSL and `/config` carry text. An unknown control is drawn as a text box. A multiselect's page size is fixed at 50 (`pageSize` had no keyword). The cube renderer's internal `'date-range'` filter kind stays (it is not a parameter control). GeneratedSqlAllVendorsTest's live-cube reads use `data` (the answer key since TODO 22; the test had not been updated).
Checks: bkend/common reportparameters tests (ParameterTypesTest, ParameterValidatorTest, ReportParametersListDefaultTest, which now parses every keyword: types, a default, min/max, a reference both ways, both choices forms, and refuses the map form); DslFullRoundTripTest (the emitter's exact text, then parsed back); server classes one at a time: DslFullRoundTripTest, Tabulator/Chart/PivotTableOptionsParserTest, CubeCountrySalesDashboardTest, CubeWidgetExportTest, DashboardDemosExportParityTest, DashboardDemosGalleryTest, DashboardDemosQueriesTest, DashboardDemosStoriesTest, DashboardsDemoDensityTest, ScriptAssemblerTest, EmptyParameterMeansNoFilterTest, PublishedScriptParameterTypesTest, LockedParamsValidatorTest, ReportingServiceOptionsUses/DateRangeToday/RequiredFiltersTest, DateParametersTest, QueriesParameterTypesTest, CubeConditionTest, CubeRuntimeServiceTest, GeneratedSqlAllVendorsTest, BuiltinVariablesJourneyTest, EmbeddedReportsAccessTest, ShareLinkJourneyTest, FullChainAuthorJourneyTest, ReportsServiceTest, all green; specs KeywordsSpec 226, KeywordRulesSpec 2, ShippedDslFilesSpec 149, GlossaryNamesSpec 2, EndpointsSpec 368, CallerUrlsSpec 153, AnswersSpec 3175 (par-employee-hire-dates `parameters[]` keys updated); TS lane 88/88; wc units 370/370; svelte-check 9 (baseline), Agora and Angular tsc clean, e2e tsc 1 (baseline, chatSessions.ts). git grep: of the 42 shipped `-report-parameters-spec.groovy` files, none has an import or a named-argument map.
Lint closed: 19 `as any` (url-start-values.ts 5, RbParameters.wc.svelte 11, FilterBar.tsx 3, the last 3 with their eslint-disable lines), plus the `as ParamRef` and `as Record<string, unknown>` casts in the config panel.
UI specs touched (read only, not run), would they have failed without the update: dashboard-demos recipes 01-25 (37) yes; recipe.ts yes (compile); recipe-runner.ts yes; canvas-parity.ts no, but it compared nothing; demo-catalog.ts no; published-dashboard-checks.ts yes; explore-data-test-helper.ts yes; dashboard-demos.spec yes; canvas-mechanics yes; auth-authorization-server yes; explore-data-use-cases yes; explore-data-visualizations yes; reporting-dashboards yes; reporting yes; docs/reporting.screens yes; blog/algo-trading.screens yes; canvas-id-coverage.ts no (comment); explore-data/sql-generation.tests.ts yes.
- [x] 31. The `cube` DSL's own personality (the owner, 14:52, a TODO of its own). Our cube DSL is DataPallas's API for
  configuring cubes, not a copy of another product's; today most of its words and the `${CUBE}` placeholder are
  another product's (Findings). Ideas and conventions may be borrowed, and a word stays when it is simply the clear,
  semantic word (`cube`, `dimension`, `measure`, `join`, `segment`, `hierarchy`, `levels`, `title`, `description`,
  `sql`, `type`, `format`); nothing is renamed only to be different. The owner reads the result and requires it:
  meaningful to a high degree, reading like English, self-documenting by reading alone. For every keyword, value and
  placeholder, write into "Conventions" either kept (why it is the clear word) or its new camelCase word (why it reads
  better); write one shipped cube in the new words into the note, for the owner. Remove every product name from
  comments and code: the cube files (`CubeOptionsScript.java:15,21`, `CubeSqlGenerator.java:80,361`), the four cube
  prompts (they may still say "follow this reference exactly", naming no one) and the other comments in Findings; a
  tool DataPallas ships and runs stays named where it is used. Done when: a case-insensitive `git grep` for the names
  those comments carry today finds none in code or comments (apart from that tool's own use), "Conventions" has the
  cube keyword table with a reason per row, and the note has the sample cube.
Ticked 2026-12-04. "Conventions" has the `cube` keyword table: every keyword, value and placeholder, kept (why it is the clear word) or its new camelCase word (why it reads better). The general OLAP words stay (`cube`, `dimension`, `measure`, `segment`, `hierarchy`, `join`, `levels`, `relationship`, `sql`, `type`, `format`, `description`, `currency`, `meta`, `latitude`, `longitude`, `order`, `condition`). The rest becomes English that says what it does: `table`, `alias`, `basedOn`, `visible`, `accessFilter`, `${table}`, `join('t') { on; via }`, `manyToOne`, `primaryKey`, `subQuery`, `cases { when; otherwise }`, `choices`, `drillDown`, `where`, `shareOfTotal`, `runningTotal 'allTime'|'yearToDate'`, `earlierBy '1 year'`, and the measure types `countUnique`, `average`, `minimum`, `maximum`, `calculated`. `title` becomes `label`, the id moves into parentheses and the Map forms go (TODO 28).
Names removed from code and comments: `CubeOptionsScript` (principles 1 and 4), `CubeSqlGenerator` (2 comments), the four cube prompts (they now say "DataPallas uses its own Groovy builder DSL; follow this reference exactly"), `LimitsService`, `EmbedTokenService`, `CallerAttributes`, the Agora's `DataStep.tsx` and `field-utils.ts`, and `explore-data-visualizations.spec.ts`. The ordinary word that spells one of the names was reworded in `ChatAgentPage.tsx`, `MarkdownCode.tsx`, `type-formatters.ts` and `explore-data-smart-defaults.spec.ts`, so the grep stays clean. A case-insensitive git grep over the code (java, ts, tsx, groovy, svelte, js, py) now finds the names only where DataPallas ships and runs that tool: the apps manager, `ServicesManager`, the apps test helper, and the dbt project and its guides. README and CHANGELOG are docs, not code, and stay as they are.
Decided: the measure types take pivotTable's `aggregation` words, one word per concept. `${CUBE}` becomes `${table}`, and a member named `table` is refused (TODO 32). `cube { }` and `cube('id') { }` both stay, as for `chart`. The condition operators are the query API's and stay.
The sample cube for the owner, dashboard-demos/dd-crm in the new words (the comment header unchanged and left out here):
```
cube {
  table 'dash_demo.crm_opportunities'
  label 'Demo CRM'
  description 'Opportunities won, lost and still open, win rate and pipeline, by lead source, stage, salesperson and month'
  currency 'EUR'

  join('dash_demo.customers') {
    label 'Customers'
    description 'The customer the opportunity is for'
    on '${table}.customer_id = dash_demo.customers.customer_id'
    relationship 'manyToOne'
  }
  join('dash_demo.employees') {
    label 'Salespeople'
    description 'The salesperson who owns the opportunity'
    on '${table}.owner_employee_id = dash_demo.employees.employee_id'
    relationship 'manyToOne'
  }

  dimension('OpportunityId') {
    label 'Opportunity'
    description 'The opportunity number'
    sql '${table}.opportunity_id'
    type 'number'
    primaryKey true
  }
  dimension('CreatedAt') {
    label 'Created'
    description 'When the opportunity was opened. Group it by month, quarter or year'
    sql '${table}.created_date'
    type 'time'
  }
  dimension('ClosedAt') {
    label 'Closed'
    description 'When the opportunity was won or lost. Empty while it is still open'
    sql '${table}.closed_date'
    type 'time'
  }
  dimension('Stage') {
    label 'Stage'
    description 'prospecting, qualified, proposal or negotiation while it is open; won or lost once it is closed'
    sql '${table}.stage'
    type 'string'
  }
  dimension('LeadSource') {
    label 'Lead Source'
    description 'Where the lead came from: referral, inbound, outbound, paid_search, event or partner'
    sql '${table}.lead_source'
    type 'string'
  }
  dimension('Salesperson') {
    label 'Salesperson'
    description 'The salesperson who owns the opportunity'
    sql 'dash_demo.employees.name'
    type 'string'
  }
  dimension('Segment') {
    label 'Segment'
    description 'The segment the customer is in: Consumer, SMB or Enterprise'
    sql 'dash_demo.customers.segment'
    type 'string'
  }

  measure('Opportunities') {
    label 'Opportunities'
    description 'How many opportunities there are, open and closed'
    type 'count'
  }
  measure('Won') {
    label 'Won'
    description 'How many opportunities were won'
    type 'count'
    where "\${table}.stage = 'won'"
  }
  measure('Lost') {
    label 'Lost'
    description 'How many opportunities were lost'
    type 'count'
    where "\${table}.stage = 'lost'"
  }
  measure('WinRatePct') {
    label 'Win Rate'
    description 'The won opportunities as a share of the closed ones, won or lost, a fraction from 0.0 to 1.0 shown as a percentage. The open ones are not in it. PICK THIS WHEN: comparing lead sources or salespeople that do not work the same number of deals'
    sql '1.0 * ${Won} / NULLIF(${Won} + ${Lost}, 0)'
    type 'calculated'
    format 'percent'
  }
  measure('WonAmount') {
    label 'Won Amount'
    description 'What the won opportunities are worth'
    sql '${table}.amount'
    type 'sum'
    format 'currency'
    where "\${table}.stage = 'won'"
  }
  measure('Pipeline') {
    label 'Pipeline'
    description 'What the opportunities still open are worth. PICK THIS WHEN: the question is what may still come in, not what came in'
    sql '${table}.amount'
    type 'sum'
    format 'currency'
    where "\${table}.stage NOT IN ('won', 'lost')"
  }

  segment('open') {
    label 'Still open'
    description 'Opportunities nobody has won or lost yet'
    where "\${table}.stage NOT IN ('won', 'lost')"
  }
}
```
Checks: the case-insensitive git grep above; bkend/server compiles (only comments and prompt text changed; no test reads the prompts). UI specs touched: explore-data-visualizations.spec.ts and explore-data-smart-defaults.spec.ts, comments only; neither would have failed without the update.
- [x] 32. The `cube` DSL carried through: TODO 31's keyword table and TODO 28's conventions applied (camelCase, no
  trailing underscore, a `join` that says what it joins). The meaning stays: a cube produces the same SQL. Moves with
  it: `CubeOptionsScript`, `CubeOptionsParser`, `CubeRules`, `CubeSqlGenerator`, `BlockFormRules`, the cube prompts
  (`CubeDslConfigure`, `SqlFromCubeDsl`, `GroovyScriptFromCubeDsl`, `DashboardFromCubeDsl`), the skills
  `datapallas-semantic-layer-cubes` and `olap-data-warehouse-analytics`, the Agora's cube panels, the shipped cube
  files and their comments, `CubeDslSamples`, `CubeOptionsParserTest` and the other cube tests (TESTS). Done when:
  `dsl/keywords.txt` shows the new keywords, no shipped, prompt or skill file uses an old keyword or the old
  placeholder (git grep), each shipped sample cube generates the same SQL as before (`dsl/cube-sql.txt` unchanged,
  TODO 6), and every shipped cube file reads in TODO 31's words.
Ticked 2026-12-04. The `cube` DSL speaks TODO 31's table: `cube { table; sql; alias; basedOn; label; description; visible; meta; currency; accessFilter; condition }`, `join('t') { on; relationship 'manyToOne'; via }`, `dimension('Id') { primaryKey; subQuery; choices; drillDown; cases { when 'sql', 'label'; otherwise 'label' } }`, `measure('X') { type 'countUnique'|'average'|'minimum'|'maximum'|'calculated'; where; shareOfTotal; runningTotal 'yearToDate'; earlierBy '1 year' }`, `segment('s') { where }`, `hierarchy('h') { levels }`, `${table}`. A member named `table` is refused (joins excepted). The Map forms are gone.
Moved with it: `CubeOptionsScript` (CubeBuilder, MemberDelegate, CasesDelegate, HierarchyDelegate), `CubeRules` (keys, measure types, relationships, the runningTotal and earlierBy checks, its messages), `CubeSqlGenerator`, `CubeAnalysis`, `CubeDrill` (a drill into a measure with a `where` shows the rows it counted), `CubeFilterOptions`, `CubeOptionsParser`, `CubeOptions` (`table`, `alias`, `basedOn`, `label`, `visible`), and the `/meta` answer (`label`, `drillDown`, `hasChoices`). Comments too, in CubeDates, CubeVariableBinding, CubeParamBindings, CubesController, CubeSqlDialect, CallerAttributes, UserVariablesController, SqlOptionRows, ReportingService, ReportsController, SqlExecutor and contracts/rest/roles.txt. The 23 shipped cube files and the test cubes were rewritten, and so were the 4 cube AI prompts and CubesService's default cube. On the front end: rb-cube-renderer (`drillDownOf`), folder-tips, url-start-values, the Angular cubes example, and the Agora's rb-api and slicer-filters comments. `contracts/dsl/keywords.txt` has the new cube block, and the cube entries are out of `known-departures.json`.
Decided: the member map keeps `name` as its id key. `/meta` says `hasChoices` (true when the dimension has `choices`). No `median` type: the generator never had one, and the e2e keeps `type 'median'` as a refused type. The main table's key in the join tree is `""`. `via` replaces `parent 'CUBE'`: a join with no `via` hangs on the cube's own table. The g-dd widget id `number_customer_id_count_distinct_ordered` stays as it is (it is an id, not a keyword).
Checks: bkend/server builds with its tests compiled. These classes passed, run one at a time: CubeOptionsParserTest, CubeSqlGeneratorTest (its three `filters([[sql: ...]])` leftovers became `where`), CubeConditionTest, AccessFilterGeneratorTest, CubeFilesTest, CubeSampleDesignTest, DashboardsDemoCubeMeasuresTest, CubeRuntimeServiceTest, CubeWidgetExportTest, CubeCountrySalesDashboardTest, DslFullRoundTripTest, AccessFilterFrozenChainTest, CubeRuntimeCsrfJourneyTest, TryItLinkJourneyTest, UnlimitedCallersJourneyTest, UserSettingsRepositoryTest, GeneratedSqlAllVendorsTest and CubeSampleSqlExecutesTest. Specs: KeywordsSpec 212, KeywordRulesSpec 2, ShippedDslFilesSpec 149, GlossaryNamesSpec 2, CubeSqlSpec 894 (cube-sql.txt unchanged). No recorded answer in rest/answers is a cube's, so AnswersSpec and EndpointsSpec are untouched. Front end: wc units 370/370; svelte-check 9 (the baseline); the Agora and Angular tsc clean; e2e tsc 1 (the baseline, chatSessions.ts). A git grep for the old keywords over code, cube files, prompts and specs is clean.
Lint closed: the `any` in rb-cube-renderer's `pairs()` (removed) and two `(member: any)` in its `drillDownOf`, the generator's needless `@SuppressWarnings`, and two helpers that did each other's work (`containsIgnoreCase`, `CubeAnalysis.text`, both replaced by `CubeRules.texts`).
UI specs touched (read only, not run), and whether each would have failed without the update: cubes-definitions.spec.ts yes; cubes.screens.ts yes; interface-client-rest.spec.ts yes; explore-data-use-cases.spec.ts no (comment); auth-authorization-server.spec.ts no (comment); cube-stories.spec.ts no (comment); cube-stories-test-helper.ts no (comment).
- [x] 33. The data scripts without ceremony. Most are generated (`ScriptAssembler.java`), and generated code must read
  well too (the owner, 14:41). What every script copies today, DataPallas gives ready (names are hints; TODO 28
  settles them): the report parameters typed, in one binding (`params.startDate` a `LocalDate`, a multi-value
  parameter a list, an empty value `null`); a block that feeds one component written once (e.g.
  `component('salesByRegion') { ... }`, run when that component is asked for, or when none is) instead of the
  `componentId` guard; one SQL helper for parameters and IN-lists instead of the copied closures and the
  `StringBuilder`; the common imports implicit (an `ImportCustomizer` in `Scripting.java`). `ctx` keeps every name
  (the protected area); the shipped data scripts, the canvas export and the prompts use the new bindings. Moves with
  it: `Scripting.java`, `ScriptAssembler.java`, the shipped data scripts, the AI prompts that write scripts
  (`GroovyScriptFromCubeDsl`, `DashboardBuildStepByStep`), the skills, the docs in the repo. Done when: no shipped
  data script imports a common type, calls `getUserVariables`, parses a parameter by hand or repeats the `componentId`
  guard (git grep); `dsl/keywords.txt` lists the bindings; fast tests prove the typed `params`, the component block
  and the SQL helper's placeholders (`ScriptAssemblerTest` extended; a new test only where none fits; TESTS).
Ticked 2026-12-04. A data script now runs on `DataScript` (bkend/reporting, compiled by `Scripting.dataScriptConfiguration()`). It gets `params`, the request's values typed as the report's parameters spec declares them (a date is a LocalDate, a multiselect a List). It also gets `component('id') { }`, which runs its block only when the request asks for that component or for all of them, and `query(sql)` / `query(sql, values)` / `query(connection, sql[, values])`. These take `:name` placeholders: a filter with no value turns its line off, every value is bound as a `?`, and a GString is refused. `ctx` and `log` keep every name. The common imports are implicit: groovy.sql.Sql, RoundingMode, DateParameters, ParameterTypes, java.time.*, java.time.format.*. The binding parser moved to bkend/common (`SqlParameterLines`, `NamedParameterSql`, `ReportParametersHelper.typedValues`).
Moved with it: ScriptAssembler writes `component('id') { query('''...''') }` with `:name`. ScriptedReporter runs the data script with typed `params` (spec cached per file), and the canvas Script mode (ScriptsService) shares DataScript, so a widget's script is the body of its component block. The 54 shipped data scripts use the new form: 37 g-dd scripts and g-cube-country-sales regenerated; the _frend examples, g-dashboard, g-scr2pdf-adhoc, par-employee-hire-dates and rep-employee-payslip by hand; the g-dd-table-profile canvas likewise. The prompts use it (DashboardBuildStepByStep, DashboardFromCubeDsl, DashboardBuildLayout, GroovyScriptFromCubeDsl, GroovyScriptInputSource, AiPromptConstants, DSLPrinciplesReadme), as do the datapallas-dashboards and olap skills. `contracts/dsl/keywords.txt` lists the bindings, the DataScript methods and the implicit imports (`DataScriptBindings`).
Decided: `:name` over `${name}`, so a value can never be pasted into SQL. `query(sql, values)` exists so a script can give its own values; g-dashboard needs it because `-- All --` means no filter. When the spec does not declare `entityCode`, `params` still carries the request's value. The canvas preview shares DataScript, and the Agora sends the declared parameters to run-script so its `params` are typed alike. The Script mode keeps `ctx.dbSql` only, with no bare `dbSql`. `query()` trims its SQL. The `LocalDate.parse` hits in par-employee-hire-dates and invoice-report-script parse data, not parameters. The e2e fixture scripts (reporting-dashboards.spec.ts, reporting.spec.ts, reporting.screens.ts) define their own `dbSql = ctx.dbSql` and still run, so they were left unchanged. The seed scripts are another runner and were also left as they are.
Checks: the build is green. These classes passed, run one at a time: NamedParameterSqlTest (new), ReportParametersTypedValuesTest (new), SqlParameterLinesOffFormTest, ParameterTypesTest, ReportParametersListDefaultTest, ScriptedReporterTest, ScriptAssemblerTest (extended: typed params, the component block, the SQL helper's placeholders), EmptyParameterMeansNoFilterTest, ScriptsServiceDbSqlTest, PublishedScriptParameterTypesTest, CubeCountrySalesDashboardTest, CubeWidgetExportTest, the DashboardDemos classes and GeneratedSqlAllVendorsTest (its two-mode check now reads the widget's query block). Specs: KeywordsSpec, KeywordRulesSpec, ShippedDslFilesSpec, ShippedScriptsSpec (a data script compiles as the server compiles it), GlossaryNamesSpec, AnswersSpec, EndpointsSpec. Front end: svelte-check 9 (the baseline); the Agora and Angular tsc clean; e2e tsc 1 (the baseline). Done-when git grep over the shipped data scripts: no common import, no getUserVariables, no hand-parsed parameter, no componentId guard.
Lint closed: the `paramTypes` that executeScript no longer needs, the unused regex imports in GeneratedSqlAllVendorsTest, the unused notClosing helpers in four tests, and the stale comments in ScriptAssembler, CubeOptionsScript and CubeParamBindings.
UI specs touched (read only, not run), and whether each would have failed without the update: auth-authorization-desktop.spec.ts yes; dashboard-demos/recipes/23-dd-table-profile.recipe.ts yes.
- [x] 34. The JSON-only widgets' options, a light touch (less important than the DSLs, the owner, 14:41). They stay
  JSON, written by the canvas config panels. Shared concepts use the keyword table's names (`field`, `label`,
  `format`; Findings lists the departures: `map`, `valueField`, `decimals`), and each widget has one name (value or
  number). Moves with it: `dsl/jsononly/*Options.java` and its README, the web components' `options` (TODO 26), the
  Agora's config panels and export, the shipped `*-config.json` files, the AI prompts that write them. Done when:
  `config/json-only-options.txt` shows the intended changes, TODO 9's tests pass (every shipped `*-config.json` loads
  with no unknown key; each widget reads exactly its options), the DSL rule tests check the JSON names too, and the
  fixed entries are gone from `known-departures.json`.
Ticked 2026-12-04. The JSON-only options share the keyword table's names. `field` is the column a widget reads: trend's and sankey's `valueField` and map's `metric` are now `field`. A map's second columns are `regionField`, `latitudeField` and `longitudeField` (they were `dimension`, `latField` and `lonField`). The value widget has one name, `value`, everywhere: the canvas type, the component ids (`value_*`), the Agora's ValueWidget/ValueConfig, its DOM ids (`configPanel-value`, `selectValueField`, ...), the exported CSS (`value-card`, `value-label`, `value-figure`) and the dsl/jsononly README. MapOptions gained `clicksFilter`, which the Canvas writes and rb-map reads.
Moved with it: dsl/jsononly Trend/Sankey/Map/ValueOptions; DashboardFileGenerator (sidecars, map keys, value config), ScriptAssembler, LiveCubeWidgets; rb-trend, rb-sankey, rb-map and rb-cube-renderer; the Agora's config panels, widgets, defaults, auto-pick, canvas-door, slicer-filters and export; the 34 shipped canvases (84 value widgets, the displayConfig keys now the option names); the 37 g-dd folders regenerated, plus g-cube-country-sales; the contracts (json-only-options.txt, custom-elements.json, known-departures.json, the README's Findings).
Decided: `decimals` is dropped, because nothing read it (no Canvas control, and rb-value ignored it); the format says how a value is written. A value config holds `field` and `format`, which is what rb-value reads; the label, prefix and suffix belong to the published card. The displayConfig keys equal the option names, so the canvas and the sidecar say the same thing. The Agora's internal smart-default return names (`picks.valueField`, `dimension`, `latField`) and the map's DOM ids were kept, since they are not the JSON. The widget id `w-dd10-number-average-...` is now `w-dd10-value-average-...` (canvas, recipe, checks). ShippedConfigSpec's departure check is now one feature, because an empty departures list left the old data-driven feature with no data. The prompts and skills point to the samples and name no option, so they needed no change.
Checks: the build is green. These classes passed, run one at a time: DashboardDemosExportParityTest, CubeWidgetExportTest, CubeCountrySalesDashboardTest, EmptyParameterMeansNoFilterTest, ScriptAssemblerTest, WidgetHeadingExportTest, DashboardSettingsExportTest, PublishedScriptParameterTypesTest, the DashboardDemos classes (Queries, RowCounts, Gallery, Twins), DashboardsDemoDensityTest and GeneratedSqlAllVendorsTest. Specs: ShippedConfigSpec (188, every shipped *-config.json loads with no unknown key), KeywordRulesSpec (new feature: the JSON-only options are camelCase words and not a glossary "other" name), KeywordsSpec, GlossaryNamesSpec, ShippedScriptsSpec. The TS lane passed 88 of 88 (declared-api, json-only-options: each widget reads exactly its options). wc units passed 370 of 370. svelte-check shows 9 (the baseline). The Agora tsc is clean, and e2e tsc is clean. known-departures.json has no JSON-only entry left. No `number_` id remains in the samples.
Lint closed: TrendWidget and SankeyWidget each rebuilt `displayConfig` on every render, which churned their useMemo deps; it is now memoised. Also the stale `valueField` carryover comment in ConfigPanel and the Number* comment references.
UI specs touched (read only, not run), and whether each would have failed without the update. All of these would have failed: the 34 dashboard-demos recipes (widget 'value', the option keys) with their runner, canvas-parity, published-dashboard-checks and checks/10-dd-cohort-retention.checks.json; canvas-mechanics.spec.ts; explore-data-use-cases.spec.ts; explore-data-visualizations.spec.ts; explore-data-smart-defaults.spec.ts; samples.spec.ts (value_* ids); explore-data-test-helper and dashboard-test-helper; the explore-data *.tests.ts (auto-pick-helpers, boolean-dim, browsing-raw-tables, category-breakdowns, display-decisions, scalar-kpi, single-number-summaries) with the fixture and canonicalize; canvas-looking-at.unit.ts; and the chat2db, canvas-dashboard and algo-trading screens.
- [x] 35. The sign-in contract. Starts only when the plan named in Rules and approvals says DONE (these files must
  show no open gap). `security/sign-in.txt`: per surface (REST, the Agora, the agents' routes, Chat2DB, the WebSocket,
  the web components), how each kind of caller proves who it is (a person: session and CSRF token; a machine: its key
  or token; a page visitor: embed token or share link) and what answers with none, each with its reason.
  `security/callers.txt`, by reading: every machine caller (the Agora, Chat2DB, each agent and skill, Kilo Code, the
  portal samples, the desktop shell, scripts), the credential it holds and the roles it really needs.
  `agora/routes.txt` and `agents/routes.txt` get each route's access decision (`AGORA/middleware.ts`) and kind of
  caller. The tests, against these files: `SignInSpec` sends real requests to the started server: each credential is
  accepted where `sign-in.txt` says, and all else refuses a request without one; `security/sign-in.test.ts`: the
  Agora's middleware and the web components' client send or forward exactly those credentials;
  `security/test_sign_in.py`: Chat2DB asks DataPallas before it answers; `security/callers.test.ts`: every line names
  all three. Start from the set-ups of the existing sign-in tests (Context). Done when: they pass, and a removed check
  or a new open endpoint or route, in a scratch copy, fails.
  Note (2026-12-04T13:09:27Z, the chat): the watchdog closed the run at 12:24 UTC by mistake: the status line said "sign-in plan is
  DONE", read as the run's own state. TODO 35 had not started: no `contracts/security/` folder, the checkout clean
  apart from this file, HEAD on origin/main. Restarted from TODO 35. A status line names no other plan's state word.
Ticked 2026-12-04. The sign-in contract. `contracts/security/sign-in.txt` lists, per surface (rest, websocket, agora, agents, chat2db, web-components), each caller, its credential and where it is accepted, and each open door with its reason. `contracts/security/callers.txt` lists the 17 machine callers (the desktop shell and screens, the Agora to DataPallas and to Chat2DB, Chat2DB to the Agora's AI, Kilo Code, the canvases and db-query skills, the key-proxy twice, the voice worker both ways, the two portal samples, the two billing-portal jobs, the demo links script), each with its credential, the roles it really needs, and the file and text where its code takes the credential. `agora/routes.txt` and `agents/routes.txt` now give each route `-> access | callers`: useAi, editReports, editReports or dashboardsOnly, or open (the health check, the key-proxy's A2A and sensitive-tools doors, and the voice worker's five routes, each with the key its caller holds).
Tests: `security/SignInSpec` (Groovy, 7 features) sends real requests to the started server. Every registered endpoint outside the open doors answers 401 with no credential, or 302 to sign-in for a dashboard page; it sends a CSRF pair, so only the sign-in can refuse. The open sign-in doors answer. An Authorization header (Bearer or Basic) signs nobody in. The installation key works as X-API-Key, and as ?access_token= on the websocket only. A person's session reads, its writes need the XSRF token, and sign-out ends it. An embed token opens its own report's config only. A share link opens its report through ?token= only. `security/sign-in.test.ts` (5): the Agora's middleware asks /api/auth/me with the cookie only, and on /api/openai with Kilo Code's bearer as X-API-Key; the proxy forwards the cookie and XSRF token and adds no credential; a web component sends its embed token only, and the server answers it; with no token, a read carries nothing and a write carries the XSRF token. `security/callers.test.ts` (17): four fields per line, and the file holds the text. `chat2db/test_sign_in.py` (3): the routes that ask for X-Chat2DB-Key and the open ones are read from the real app and equal sign-in.txt; the keyed doors refuse no key and a wrong key; health and /api/sql answer without one. `agora/routes.test.ts` and `agents/routes.test.ts` each gained a second test: it runs the real middleware per route, anonymous, as each signed-in role (people made with the installation key) and with Kilo Code's bearer, and compares the derived lines both ways.
Decided: test_sign_in.py lives in python/chat2db/, next to the conftest that loads Chat2DB's app. Chat2DB itself never calls DataPallas: the Agora asks DataPallas (agora-side.test.ts already proves it forwards nothing on a refusal), and Chat2DB answers only the Agora's key, which test_sign_in.py proves. /api/sql has no key yet and is written as open, with its reason (Agora network only; its credential comes with TODOs 37 and 39). The licence read is checked as "not refused": a fresh installation has no licence to show, so it answers 500. sign-in.txt's static line spells out SecurityConfig's extension rule and /.well-known/. callers.txt has no billing-portal backend line, because that backend holds no key.
Checks: SignInSpec 7 of 7. TS: sign-in 5 of 5, callers 17 of 17, agora routes 2 of 2, agents routes 2 of 2. pytest test_sign_in.py 3 of 3. eslint and tsc clean, ruff clean. Each mutation, in the scratch copy, failed its test. /api/me/dashboards was permitAll in SecurityConfig: SignInSpec's no-credential feature named it, answering 200. /api/config was added to the middleware's ALWAYS_PUBLIC: agora routes.test.ts and sign-in.test.ts failed. The proxy's XSRF echo was removed: sign-in.test.ts failed. The key was dropped from Chat2DB's /api/ask: two test_sign_in.py tests failed. A first try, /api/connections permitAll, was still refused by its @PreAuthorize, so the endpoint was swapped for one the URL rule alone guards. The copy was restored and the server reinstalled clean.
Lint closed: none. No product code changed; the new test files are clean under eslint, tsc and ruff.
UI specs touched: none. No UI changed, so none would have failed.
- [x] 36. Machine tokens on the server. Starts only when the plan named in Rules and approvals says DONE. Use the
  existing `api_token` table (`IamDatabase.java:187`): an admin issues a named token with the roles it needs, lists
  the tokens (name, roles, created, last used; never the token itself) and revokes one; the token is shown once and
  stored hashed. A role that can only mint embed tokens, for portals. `ApiKeyAuthenticationFilter` accepts a named
  token as that caller with exactly its roles; the installation key is left to the desktop shell (TODO 37). Where they
  are issued: open question 6. Done when: fast tests prove issue, accept with its roles, refuse after revoke and
  refuse an unknown token (new code that no test covers, so they are meaningfully missing; next to the tests in
  `bkend/server/src/test/java/com/flowkraft/security/`); `rest/endpoints.txt`, `rest/roles.txt` and `cli/commands.txt`
  show the new endpoints and commands.
Ticked 2026-12-04. Machine tokens on the server.
MachineTokens (security/) uses the existing api_token table: `label` is the token's name, `scopes` its one role, and a new `last_used_at` column is added when missing. An admin issues a named token with one role, lists the tokens (name, role, created, last used; never the token itself), and revokes one. The token (`dpt_` + 256 random bits) is shown once and stored as its SHA-256 hash, as share links are. Issued at REST `/api/iam/tokens` (GET, POST, DELETE /{name}; ADMIN) and on the CLI with `system token issue|list|revoke` (open question 6's default). The CLI asks the installation's server through ServerCall, as `job status` does, so the token logic lives once. ApiKeyAuthenticationFilter accepts a token as X-API-Key (or ?access_token= on the websocket) and signs its caller in as `token:<name>` with exactly its role's authorities. The installation key is unchanged; TODO 37 leaves it to the desktop shell.
Decided: one role per token, since the roles form a line. A token may hold ADMIN, REPORT_AUTHOR, JOB_OPERATOR, or EMBED_ISSUER. EMBED_ISSUER mints embed tokens and nothing else: it is held by tokens only and sits outside the person roles' line, and POST /api/embed/token reads `hasRole('JOB_OPERATOR') or hasRole('EMBED_ISSUER')`. A token caller is its own Authentication class (MachineTokens.Caller), and LimitsService treats it as administrative for the groups' limits and report grants. A token is not a person in groups, so its role is the whole decision about it; without this, a portal's token was refused every report (403, found by SignInSpec). The class, not the name, decides: a person named `token:x` gets no such exemption, and a unit test proves it. A revoked name can be issued again with a new token. Names are 1 to 64 letters, digits, dots, dashes or underscores. Last used is written at most once a minute per token.
Checks: MachineTokensTest 9 of 9: issue and accept with exactly the role, EMBED_ISSUER alone, refused after revoke, unknown token or other key refused, the list shows no token, the store holds the hash only, name and role rules, the token caller versus a lookalike name, reissue after revoke. All new code with no test before, through the real filter on a real IAM store. WebSocketAccessTest 5 and ShareTokenServiceTest 18 still pass. SignInSpec 8: new feature, a portal's EMBED_ISSUER token mints (200), is refused /api/connections (403), is revoked (204), then refused (401). RolesSpec, with a new feature: an EMBED_ISSUER holder opens exactly the doors roles.txt marks "+ EMBED_ISSUER", asked of the real authorization manager. EndpointsSpec, CommandsSpec, swagger, areas and sign-in.test.ts pass. Contracts: rest/endpoints.txt, rest/roles.txt (3 token doors, the embed door marked), cli/commands.txt (system token), common/areas.txt (the three pairs), security/sign-in.txt (the machine-token line; the websocket line says "or a machine token").
Lint closed: ApiKeyAuthenticationFilter.doFilterInternal's CyclomaticComplexity and NPathComplexity (PMD), split into isStaticFile, keyOf and callerOf. The stale "per-user token ... api_token table" comments in the filter and IamDatabase now describe what exists. LimitsService's four NullAway warnings (limitsFor, currentLimits, effectiveLimitsFor and combine return null for "unlimited" and now say @Nullable). The server compile has 676 NullAway warnings, down from 680, none new; the new code has none. The README's CLI to REST pairs gained the three token rows (areas.test.ts reads them).
UI specs touched: none. No screen changed; the e2e specs mint with the installation key, which is unchanged, so none would have failed.
- [x] 37. Each machine caller its own token, per `security/callers.txt`. The desktop shell keeps the installation key
  (same computer only). The portal samples use a token that can only mint embed tokens, read from their own setting
  instead of `config/_internal`, and their READMEs say how to get one. The Agora's machine calls, Chat2DB, each agent
  and Kilo Code get their own token with the roles they need; the containers that mount `config/_internal` only to
  read the key stop doing so. The Agora and Chat2DB keep asking DataPallas, never deciding themselves. Done when:
  `security/callers.txt` shows each caller with its own token and roles, the samples and compose files read their own
  setting (checked by reading), and the existing tests these touch are updated (TESTS).
Each machine caller its own token.
AgoraCallerTokens (security/) gives each Agora caller a machine token with only the role it needs: chat2db (ADMIN, the Agora's AI is useAi), kilo-code (ADMIN, the agents) and agent-skills (REPORT_AUTHOR, canvases and a cube's SQL). At every start it writes each to config/_internal/tokens/<name>.txt, which their containers already see through the installation they mount. A token still good is kept; one revoked, expired, changed or missing is replaced (the old one revoked). MachineTokens.live(token) checks a kept token without noting a use. Readers: Chat2DB (letta_chat2db.py, `_token_header`), the canvases skill (canvases.py) and Kilo Code (kilo.jsonc) read their own file; the environment variable is DATAPALLAS_TOKEN_FILE, the old DATAPALLAS_API_KEY_FILE name is gone. The desktop shell and its screens keep the installation key. The Agora has no machine calls of its own: it forwards the person's session, and Kilo Code's and Chat2DB's bearer still goes to /api/auth/me, so DataPallas decides.
Portal samples: grails-playground (RbUtils.getDatapallasToken) and next-playground (rb-config.ts) send their own DATAPALLAS_TOKEN, an EMBED_ISSUER token, and their compose files (and the two billing-portal overrides) pass DATAPALLAS_TOKEN and no longer mount config/. The grails README, next-playground's .env.example (it has no README), CONFIGURE_AUTH.md §9 and the Docker Hub README say how to issue one (`system token issue --name <app> --role EMBED_ISSUER`), list and revoke it. RB_API_KEY and RbUtils.clearCache (unused) are gone; the comments that called the portal's credential an administrator's now say it can mint for every report. The skills' docs (datapallas-scripting, datapallas-server) tell users' scripts to use a token of their own.
Decided: the Agora's tokens are written by the server at its start, so nobody copies a token by hand and the containers keep the mounts they need for other files (only the portal samples mounted config/ for the key alone). The portal tokens are issued by an administrator, since a portal may run on another machine. demo-links.sh is unchanged: DEMO_LINKS_KEYFILE can hold a REPORT_AUTHOR token; switching the live demo to one is the owner's (callers.txt says both). The e2e clean-state helper (helpers.ts) keeps config/_internal/tokens/, as it keeps api-key.txt, so a running server's Agora callers keep their files between tests.
Checks: AgoraCallerTokensTest 3 of 3 (new): each caller gets its own token with its role in its file; a good token is kept at the next start; a revoked one and a changed file are replaced and the old tokens refused. MachineTokensTest 9, SignInSpec 8 pass. The started contract server lists exactly agent-skills REPORT_AUTHOR, chat2db ADMIN, kilo-code ADMIN at GET /api/iam/tokens. callers.test.ts 17 of 17 against the new callers.txt (each caller's own token and role, and the file that reads it); sign-in.test.ts 5 (the Kilo Code line now says its own machine token). Python: test_skills.py 4 (the canvases test now issues a REPORT_AUTHOR token and the skill works with it), chat2db 7. By reading: the four compose files parse, pass DATAPALLAS_TOKEN and mount no config; kilo.jsonc parses; RbUtils.groovy parses; the changed TS files transpile with no syntax errors.
Lint closed: in letta_chat2db.py the unused `field` import (F401), two f-strings with no placeholders (F541), the import order (I001), and two blind `except Exception` narrowed to what is really raised (BLE001, with the S110 try-except-pass); canvases.py's import order (I001); rb-config.ts's `eslint-disable no-var-requires` suppression went with the file read. NullAway count unchanged at 676, none in the new code.
UI specs touched: none; frend/reporting/e2e/utils/helpers.ts (the clean-state helper) keeps tokens/. Without it, an Agora test started after a clean state would find no token file and its callers would be refused.
- [x] 38. The Agora's calls and the agents' routes. One client module for the DataPallas API (`RB_BASE` once), using
  the glossary names; the embed snippet uses the configured server address instead of a fixed port; the dead fallback
  URL removed; the cube widget takes the SQL from the component's own answer if that holds. The agents' routes follow
  the REST conventions (names, `{agentId}`, the error shape, status codes), outside protocols (OpenAI-compatible, A2A)
  listed as exceptions. The skills call DataPallas through one shared helper (starting from `canvases.py`) with the
  agent's own token from TODO 37. Done when: `CallerUrlsSpec`, `agents/test_skills.py` and the Agora tests
  pass, `RB_BASE` is defined once, and `agora/routes.txt` and `agents/routes.txt` show the intended changes.
The Agora's one DataPallas client; the workspaces routes; the skills' shared helper.
lib/rb-api.ts (moved from lib/explore-data/) is the Agora's one DataPallas client and the only place with RB_BASE: sign-in (fetchIdentity, fetchFirstRun, logIn, logOut), my dashboards, the AI prompts, the DSL serialize/parse, publish (saveDashboardToDataPallas), share links, report parameters, embed tokens and the letta-code restart joined it, and every page, hook and component calls it (use-dsl-config, FilterBar, ai-prompt-builder, AgentPromptsPanel, PromptsTab, DpSession, SignInNotice, AINavbar, use-my-dashboards, restartLettaCode, RbWebComponentsLoader, app/view). rbApiClient.ts is gone, with its dead fallback URL (the dashboard URL is the server's, or none). share-api.ts keeps the types and the formatting: the embed snippet and the share links start with dataPallasAddress(), from the new GET /api/datapallas-address: DP_PUBLIC_URL (new in agora/docker-compose.yml, empty by default), else the browser's host at DP_API_URL's port, instead of a fixed 9090. CONFIGURE_AUTH.md §8 says what both settings are.
Agents' routes: /api/workspace/{agentKey} is /api/workspaces/{agentId}; both workspace routes answer the error shape ({error, message}, lib/error-answer.ts) with real status codes (no workspace: 503, was 500), the `err: any` gone; the page and the middleware use the new name. agents/routes.txt says the conventions and lists the outside protocols (OpenAI-compatible, A2A) as exceptions; agora/routes.txt adds /api/datapallas-address.
Skills: .skills/_shared/datapallas_api.py is the skills' one client of DataPallas (address, the agent-skills token as X-API-Key, the call, what a refusal and an unreachable server read like). canvases.py loads it from .skills/_shared beside it, else from the installation the agents' container mounts (an agent holds each skill as a folder of its own; _shared is never listed as a skill: its name does not start with a letter or digit). callers.txt names the helper as the file that reads the token.
Decided: the cube widget keeps /cubes/{id}/sql: the component's /query answer is the SQL it ran (row limit + 1, bound markers), not the form the widget stores and exports, so "if that holds" does not hold. /api/agents-lc and /api/voice-lc keep their names for now: the Agora e2e specs being written (apps-agora-*) fake them; agents/routes.txt says they become /api/agents and join /api/voice with those specs. The Letta-style `ready`/`thinking` answers stay (the agents' own protocol). The server-side DP_TARGET copies (middleware, the proxy) stay: they are server code, not browser calls.
Checks: CallerUrlsSpec 154 and EndpointsSpec 374 pass (the Agora's calls read from lib/rb-api.ts and chat2db-access.ts only); agora/client.test.ts 7 against the started server through the Agora's /api/dp proxy (its import moved to @/lib/rb-api), agora/routes.test.ts 2, agents/routes.test.ts 2, chat2db/agora-side.test.ts 5, sign-in.test.ts 5, callers.test.ts 17 (the canvases skill's token now read by .skills/_shared/datapallas_api.py), copied-constants 1, install 1, areas 5; test_skills.py 4 (canvases through the shared helper with its own token); the Agora's tsc --noEmit clean; RB_BASE is defined once (grep).
Lint closed (9, eslint over the 47 touched Agora files, 62 -> 53): probes.ts prefer-const; unused isLoaded state (RbWebComponentsLoader), VisualQuery import (QueryBuilder), useRef import (ChartWidget), saveStatus/saving (CanvasToolbar); four throwaway destructured names in SummarizeStep, now a small without(map, col). Left: the react-hooks setState-in-effect findings (behaviour of components no fast check covers), CanvasToolbar's unused onSave prop (its page's save handler), ruff TRY004 x2 in canvases.py (a bad file is a ValueError, which main answers with exit 2).
UI specs touched: frend/reporting/e2e/explore-data/builtins-in-the-preview.tests.ts and builtins-in-the-bind-chip.tests.ts require @/lib/rb-api (updated by reading; both would have failed to load the moved module).
- [x] 39. Chat2DB's API. The glossary on the wire (`connectionId`, the rows shape, the error shape), with the Agora
  and Athena's SQL tool moved to it. Its SQL runs through DataPallas: the schema from the connection's schema endpoint
  (the areas, TODO 15), the rows from `run-sql`, with its own token from TODO 37; where that costs more than it gives
  (a database only Chat2DB can open), the note says why and that part stays. Done when: `chat2db/routes.txt` and
  `chat2db/samples/` show the intended changes and the `chat2db/` tests pass on both sides (Python and TypeScript).
Chat2DB speaks the glossary, and its SQL runs through DataPallas (2026-12-04).
- Wire: connectionId; rows {data, totalRows, executionTimeMs, truncated}; errors {error, message} (handlers for HTTPException and 422); stream error frame {type:"error", message}; a failed question is a 400 or an error frame, never an error key in an answer. routes.txt regenerated, samples/ask-stream.txt camelCase.
- New helpers/chat2db/py/datapallas.py: connection, schema (areas, TODO 15) and run-sql with the chat2db token (TODO 37). JDBC module rb_connections.py removed; jaydebeapi, JPype1, sqlparse and Java left the image.
- Decided: no database "only Chat2DB can open" (every connection comes from DataPallas), so nothing stays on its own path. The widget row cap now refuses over-cap answers; Chat2DB still cuts to MAX_RESULT_ROWS with truncated. Its local SQL check went (DataPallas decides); db_query's word list and the key-proxy's notReadOnly stay.
- Decided: connect sends only the id; the Agora still refuses a non-database connection (refuseUnlessDatabase) and Chat2DB checks again. Prose "connection code" in Athena's prompt and the skills kept; the wire says connectionId. Key-proxy /_private-query body renamed too (no compatibility).
- Agora and Athena moved: chat2db routes, chat2db-access, chat transports/types, ChatAgentPage; db-query skill, key-proxy server.js; compose gives chat2db DP_API_URL and host.docker.internal.
- Checks: chat2db pytest 6 (Python side, token issued and revoked), agora-side 5, callers 18, sign-in 5, skills 4; Agora tsc 0, chat2db-access.test 5, transports.test 3; key-proxy parses.
- Lint closed: ruff I001 x3 (api.py, chat2db.py, db_query.py), BLE001 x2 (db_query.py), UP006/UP045 in datapallas.py; eslint no-explicit-any x2 and an unused name in transports.ts, the untyped stream frame now a Chat2DBFrame union.
- UI specs touched: none; the Chat2DB e2e specs drive the page and never name the wire fields, so none would have failed. frend unchanged.
- Plan: the two Chat2DB findings struck; Context line names datapallas.py.
- [x] 40. The website, up to date with the new API: the CLI and REST pages, and every page with a DSL example (the
  owner, 15:19; extended on 2026-12-04 at 11:01 UTC: "yes add all of this to TODO 40"). In the website repo (Context).
  - The CLI and REST pages: rewrite `advanced/cli.mdx` and `advanced/api.mdx` (its "API Domains" table becomes the
    areas) against the code as it is after this run, from the contract files (`cli/commands.txt`,
    `rest/endpoints.txt`) and the report: every command, option, endpoint, parameter and example as it is now, and the
    CLI page's rough edges removed where this plan fixed them. The install pages (`server/self-host.mdx`,
    `server/installation.mdx`) where `other/install.txt` changed; `variables.mdx` per `variables/names.txt`.
  - `advanced/scripting.mdx` and `advanced/curl.mdx` are about the burst scripts and `ctx`, the protected area (cURL
    there uploads the burst output by FTP or SFTP; it is not the REST API). They change only where this plan changed
    something they show, and their `ctx.` names stay (checked 2026-12-04).
  - The scripts these pages pull in (`file=` blocks), `lib/code-samples/scripts/`, are a hand copy that drifted from
    the product (on 2026-12-04, 26 of 34 files differed, line endings aside; `curl_ftp.groovy` still runs only the
    Windows curl, fixed in the product by `18549772`). Copy the product's
    `bkend/reporting/src/main/external-resources/template/scripts/` over them, the same files, and make the pages' text
    about a script agree with it (the owner, 2026-12-04: "yes add the code-samples refresh to TODO 40").
  - The top-level `jasper` went (TODO 24; only `job jasper` stays): `datapallas.bat jasper` and `datapallas.sh jasper`
    become `job jasper` outside `content/docs` too, in the product's `tools/jasper-legacy/` (`README.md`, `jr.sh`,
    `jr.bat`) and the website's `content/modernize-bi/jasperreports-alternative.mdx`.
  - The pages with DSL examples (a planner's grep on 2026-12-04; find more the same way, and read each block, since
    words like `title`, `options` or `shown` cannot be found by grep alone). TODOs 29-34's words everywhere:
    - `docs/bi-analytics/web-components/datatables.mdx`, `charts.mdx` and `pivottables.mdx` (its own text names the old
      pivot words too). Their demos live in `lib/mock-reporting/{tab,charts,piv}-examples.ts`: the DSL shown and the
      mock `/config` JSON the web components read. The DSL comes from the product's
      `config/samples/_frend/{tab,charts,piv}-examples/`, per component id; the mock JSON from the real server's
      `/config` answer for those reports; and the new web components bundle goes into `public/rb-webcomponents/` in
      the same commit (today's copy, from July, reads only the old shape).
    - `web-components/parameters.mdx`, `bi-analytics/dashboards.mdx`, `bi-analytics/performance-real-time.mdx`,
      `bi-analytics/index.mdx`; `semantic-layer/dsl-reference.mdx`, `quickstart.mdx`, `ai.mdx`, `embedding.mdx`.
    - Outside `content/docs`, the how-to blog posts: `blog/algo-trading-data-model.mdx`,
      `blog/ibm-db2-business-intelligence-dashboard.mdx`, `blog/mysql-large-scale-report-generation.mdx`. The release
      post `blog/introducing-datapallas-v14.mdx` stays as it was written.
  - The pages describe the API as it is, nothing more: no "previously", "renamed from", "deprecated" or upgrade notes
    (the section "NO BACKWARD COMPATIBILITY").
  - Nothing changed for the reader (the owner, 2026-12-04: "compare with the same which is not deployed on
    datapallas.com and make nothing changed (we refactored without introducing regressions)"). Three checks; they are
    throwaway checks of the website's pages in scratch, not committed, and not the UI tests the rules forbid:
    1. Every Groovy example on these pages and every `*_EXAMPLES_DSL` string parses with the product's own `*Script`
       classes, the way `ShippedDslFilesSpec` parses the shipped files.
    2. The demos, before and after. "Before" is a local build of the website at its commit before this TODO (one look
       that it shows what datapallas.com shows); "after" is the changed site; both served on 127.0.0.1, in the same
       headless browser. Each demo is compared on its own, after its demo-ready event (`components/demo-frame.tsx`),
       animations off: its data as text (table cells, a pivot's rows, columns and totals, a chart's labels and values)
       and its picture. Every difference is named in the note: intended (the web components' commit since July that
       made it) or a regression, fixed. None is left unexplained.
    3. The examples with no demo (cube, parameters, data scripts): the old example through the old engine (the last
       released package) gives the same result as the new example through the new engine: a cube the same SQL,
       parameters the same parameter list, a widget the same `/config` JSON, mapped by the known renames.
  - Also the site's own build and its `vitest` where they run here (TESTS).
  - Done when: a `grep` over `content`, `lib/mock-reporting` and the product's `tools/jasper-legacy/` finds none of the
    replaced names (the release post and the protected `ctx.` names aside); `lib/code-samples/scripts/` equals the
    product's scripts, line endings aside; every command, endpoint and option on the three pages is in the contract
    files; `variables.mdx` lists exactly the names in `variables/names.txt`; the install pages match
    `other/install.txt`; the three checks pass, each difference explained in the note; and the website commit is made
    (Rules, Commits).
The website describes the API as it is now (2026-12-04; three parts done in parallel, checked and joined by the run).
- CLI and REST: `advanced/cli.mdx` rewritten from cli/commands.txt and areas.txt (`--report-id`, `--connection-id`, `job jasper` only, job status/cancel, `system token`, `system service <family> <command> <service-name>`, `--json` on stdout; rough edges kept: `job jasper` has no REST route, `--help` only at the root). `advanced/api.mdx` rewritten: signing in (`X-API-Key` with a machine token, or a person's session), "API Areas" in areas.txt's order, `POST /api/jobs` with `type`, `/api/jobs/input-files`, job status/pause/resume/cancel/list, 202 + Location, errors `{error, message}`. `curl.mdx`, `scripting.mdx`: only what the scripts show changed (`${var0}`, system curl, DuckDB Northwind); `ctx.` names untouched. `self-host.mdx`: `--report-id`, the `tools/jasper-legacy/lib` folder; `installation.mdx` and `server/index.mdx` already matched install.txt (unchanged since f5a15a4a). `variables.mdx` = names.txt (71 = 71) plus the burst-token and skip markers. Also `security/oauth2.mdx` (`--connection-id`).
- `lib/code-samples/scripts/` = the product's template scripts (45 files, `diff -r --strip-trailing-cr` equal; the site keeps CRLF); every `file=` reference resolves (27 site, 182 datazeus).
- `jasper`: `job jasper` in the product's `tools/jasper-legacy/` (README.md, jr.sh, jr.bat, and `JasperLegacyRunner.java`'s comment and option: `-p, --param`, as `job jasper` takes it) and `jasperreports-alternative.mdx`. The plan's `tools/jasper-legacy/` is `asbl/src/main/external-resources/db-template/tools/jasper-legacy/`.
- DSL pages in TODOs 28-34's words: pivottables.mdx (values, aggregation, type, exclude, options; headings "Types"/"Aggregations"), parameters.mdx (flat `parameter('id') { ... }`, `choices`), dashboards.mdx and the IBM DB2 post (the shipped g-dashboard files word for word), performance-real-time.mdx, the cube pages (dsl-reference, quickstart, ai, embedding, index: named items, camelCase, `label`, `${table}`, `visible`, `accessFilter`, `/api/cubes/{cubeId}`, `/api/cubes/sql`, the bundle at `/rb-webcomponents/rb-webcomponents.umd.js`, no `api-key` attribute), the algo-trading post (flat parameters, "Value" for the old "Number" widget), the MySQL post (implicit imports), the web components index and grails-next-apps (no rb-dashboard; `embed-token`). The v14 release post as written.
- Demos: `lib/mock-reporting/{tab,charts,piv}-examples.ts` DSL from the product samples per component id, the mock `/config` JSON = the real server's answer (piv 16/16, charts 11/11; tab 32/35, the 3 differences the site's own curations), rows shape with executionTimeMs; the web components bundle rebuilt from R into `public/rb-webcomponents/` (as custom:compile-and-stage-web-components lays it out). `lib/bi-products/bi-comparison-service.ts` moved to today's tabulator config (settings in `options`, `label`, `reportId`, rows shape).
- Check 1: every Groovy example and `*_EXAMPLES_DSL` string parses with the product's parsers (Chart/Tabulator/PivotTable/CubeOptionsParser, ReportParametersHelper, data scripts with `Scripting.dataScriptConfiguration()`): web components 84/84 (old strings 16/84), other pages 52 OK, 0 fail, 8 burst scripts skipped (HEAD's examples through the new engine: 37 fail).
- Check 2 (Playwright Chromium, before = site at HEAD, after = changed site, both on 127.0.0.1; before matched datapallas.com 11/11 on the charts page): every demo draws on both sides (charts 11, pivots 16, tables 55). Charts data 11/11 equal; pictures differ by intended web component commits: `$` on money axes (0ed77dd9), axis title colour (4e2f9864), no stray grid on pie/doughnut (4b92941a). Pivots: headings as words (aa92398e), whole numbers without `.00` (61a1e767), blue heatmap (aa92398e), cell text colour (4e2f9864). Tables data 53/55 (automaticColumnGeneration headers as words 4e2f9864; virtualDomHorizontal random data), pictures: column widths (90 px floor 8ccb10a5, fitColumns sized to content a8645c54), pager colours (aa92398e, c44cbfeb).
- Regressions check 2 found, fixed at their cause: the /alternative-to comparison tables lost their category groups (the site passed Tabulator settings at the top level; now in `options`): groups back, before = after; a pivot with no cols (or no rows) wrote "450" beside "133.33" (`pivot-renderers.ts` read no cells there; now the totals it draws); a "Profit Margin (%)" axis showed `$` (`chart-name-format.ts`: a series labelled with %/pct/percent is a share; `gross_margin` stays money, as the product's samples use it). New wc units failed before the fixes (3), wc units 373/373, svelte-check 9 (baseline), tsc clean; bundle rebuilt after them; re-run look: avgOrderValueByChannel and fieldVisibility equal to before, the margin axis 20%-100%.
- Check 3 (old example through the last released engine, 16.7.2, vs the new example through the new engine): cube SQL 50 lines per engine (duckdb, postgres) identical; parse/params/widget config 40 pairs, 39 equal, the one difference algo's `pageSize 5` (TODO 30: no keyword, fixed at 50); data scripts 30 runs, 24 identical rows, the 6 differences the DB2 recording (`WHERE 1=1` where an empty `:country` line is left out, `JOIN` case), rows the same.
- Grep (Done when): `content`, `lib/mock-reporting` and `tools/jasper-legacy/` hold none of the replaced names (left: image file names and anchors such as `test-sql-query`, `ctx.reportData`, the v14 post); every command, option and endpoint on cli/api/curl is in the contract files (52 command lines, 99 options, 50 endpoints: 0 unknown; JSON body keys 0 unknown).
- Site (scratch copy, dummy env values): `npm run build` green (177 documents, compiled) after `prisma generate` in the copy (the shared node_modules hold a Prisma client older than the schema: the payments admin page failed on `duplicateOfCustomerId` until then, not this TODO's); `tsc --noEmit` 0 errors; vitest (installed in the copy only) 7 files, 40 tests passed.
- Decided: a mock data answer keeps the site's readable `reportName`; `headerFilterParams([values: [...]])` (the old block form was a Groovy subscript the parser read as nothing); favicon.ico and themes.css staged with the bundle, as the npm script stages them; jr.sh/jr.bat/JasperLegacyRunner take `--param` like `job jasper`.
- Left for the owner (not this TODO's to change): 25 `public/images/docs/dashboard-demos/*/steps.json` and the screenshots of dashboards.mdx, the algo-trading post and the parameters page show the old DSL and the "Number" name; they come from the product's e2e build-shots, which this run may not run. Findings for TODO 41: rb-cube-renderer's `selectionChanged` carries the selection under two names (`selected*` and `dimensions`/`measures`/...); the Agora's DslExampleDialog still says "Number (rb-value)"; the contract server's container reads a sample script as non-UTF-8 ("Mre Paillarde").
- UI specs touched: none (the website has no Playwright or Robot specs in this plan; the product's e2e specs do not read the site).
- [x] 41. Hand-over. Regenerate the report; count the warnings per component and the lint findings per linter against
  TODO 3's baseline (measures, not targets); check that every area change in `common/areas.txt` is done (the areas
  rule test has no departure left), or name the ones left, and why, in the RUN SUMMARY; update "Findings" (strike what
  was fixed) and "Conventions"; write the RUN SUMMARY with the run's commits, what the Windows build machine still
  needs (TODO 2), the existing tests updated, which of them ran, and for each Playwright and Robot Framework test
  whether it would have failed without the update, and per Phase 3 TODO "kept for compatibility: nothing" (or the
  protected-area change and its migration rule). Done when: the RUN SUMMARY is written and every TODO is ticked or has
  a note saying why not.
Hand-over written (RUN SUMMARY, 2026-12-04).
- The report regenerated (`mvn package` in the module: 19 warnings, 49 tests with results); it now lists `security/` ("Sign-in and machine callers", TODO 35's folder was missing from the menu: report.test failed) and the Agora's, the agents' and Chat2DB's sign-in lines say their own tokens.
- Linters counted again with TODO 3's commands (table in the RUN SUMMARY): Java compile 774 -> 686, SpotBugs server 728 -> 685, PMD server 350 -> 327, Agora ESLint 167 -> 142, svelte-check 28 -> 25, ruff 163 -> 98; `bkend/common` rose (SpotBugs +6, PMD +15) where the report settings lookup moved in (TODO 24).
- Areas: every change of `common/areas.txt` done; `areas.test.ts` has no departure; the one departure left anywhere is CallerUrlsSpec's license `{action}` path.
- Findings: 10 struck or brought up to date (jasper twice, test-sms twice, the 82 departures, the helper areas read, Map bodies 28 of 66, the website's REST page, one key for every machine caller, the smaller APIs' contracts, the data scripts' ceremony; Chat2DB's `/api/sql` key still open, noted); the run's open items added. Conventions already say what TODOs 35-40 settled; unchanged.
- The module's whole run found a server fault: two creates of one username at once answered 500 (the check and the insert are two steps); `IamService.createUser` now answers the same duplicate (409) when its insert meets the name; `IamServiceTest` new test failed on the old service (41 run, 1 failure) and passes (41/41). Then the module's whole run: 6558 tests, 0 failures; the module's lint clean.
- Kept for compatibility: nothing, for every Phase 3 TODO (in the RUN SUMMARY).
- UI specs touched: none.

## When to stop

- No stop for the owner's review: the run goes from TODO 1 to TODO 41 in one go (the owner, 20:41: "make it run start
  to end [...] DO NOT WAIT FOR ME - DO IT - well correct adjust at the end"). The owner reviews the conventions, the
  areas, the safety net, the report and the changes at the end.
- Decide yourself, wisely: an open question takes its default, or the better choice the code shows; a choice between
  reasonable options is yours. Note it under the TODO in one line and go on.
- Stop only when every TODO is ticked and the hand-over is written, or when going on needs what only the owner has (a
  key, a live system this plan may not touch) or could lose data: write what is missing in the TODO's note, do the
  TODOs that do not depend on it, then stop.
- At TODO 35, when the plan named in Rules and approvals is not DONE: write that in the note, do the TODOs after it
  that do not depend on it, then stop.

## RUN SUMMARY

Run of 2026-12-03 20:52 UTC to 2026-12-04 (tmux `kraft-dp-api-contracts`, unattended, no stop for review: the owner,
20:41). Every TODO, 1 to 41, is ticked; each decision is noted under its TODO for the owner to correct.

**Commits** (one per TODO, `products/reportburster` main): 1 `7d98cd98`, 2 `ec92da7d`, 3 `21eb8442`, 4 `1189fd6f`,
5 `3bf97909`, 6 `cbcfaaf3`, 7 `f5a15a4a`, 8 `a2775bc5`, 9 `e068ab90`, 10 `73706204`, 11 `31398f33`, 12 `03752ff9`,
13 `87af7038`, 14 `8ecf782b`, 15 `3f358b60`, 16 `938a5c57`, 17 `3bf35d95`, 18 `a2c909f1`, 19 `f08c3105`,
20 `4c7fca2a`, 21 `b99fad6f`, 22 `e7dc857e`, 23 `ab3e9c70`, 24 `a002b01b`, 25 `aa77972b`, 26 `d7809c8f`,
27 `e1d6b63f`, 28 `602efffc`, 29 `ec18bdf3`, 30 `5ae90d5f`, 31 `ed265784`, 32 `d8e7ab02`, 33 `fbf61898`,
34 `0e00da79`, 35 `24368b24`, 36 `4043c761`, 37 `72f484db`, 38 `8cab1c06`, 39 `c98e190e`, 40 `597c4eab`, 41 (this
hand-over). The website (`company-biz`): `f9e35588` (TODO 40, its pages only). Pushed once, at the end (open question
1; no release waited between sign-off and upload). The site goes live only when the owner says so, with the DataPallas
version that carries these changes.

**The Windows build machine** (TODO 2): it has what the module needs (JDK 17, Maven, Node 20, Python 3.13 with venv
and ensurepip); its first pack downloads the npm and pip packages. For the owner: whether pip finds Python 3.13 wheels
for every pin of Chat2DB's `requirements.txt` shows in the next Windows pack (fewer pins since TODO 39: no JDBC
bridge, no Java in its image).

**Kept for compatibility: nothing**, for every Phase 3 TODO (18 to 40): no old name, alias or second path was kept.
No protected area changed: the bursting scripts' `ctx` names and the settings files are as they were, so no updater
migration rule was needed (the data scripts' `componentId` variable and the REST `parameter-options` answer's
`options` key stay because they are not renamed, TODO 22 and TODO 30 notes).

**The areas**: every area change of `common/areas.txt` is done (no `move` line is left, `areas.test.ts` has no
departure; every CLI command is paired with its REST counterpart or none and why). The one departure left in
`known-departures.json` is CallerUrlsSpec's `POST /api/system/license/{action}` (two registered paths, by design).

**Tests.** Existing tests updated, each in the TODO that changed what it reads (the notes name them): the server's
JUnit classes (run one class at a time, TESTS), the module's specs and lanes, the web components' units, the Agora's
node tests, the updater's rules (no change needed), the Python tests. Run: every one named in a note, at its TODO;
the module's whole run once at the end (`module-test.sh`, every lane: Spock, TypeScript, Python): 6558 tests, 0 failures, after two fixes it found: two test files creating one person at once got a 500 from the server (a create that loses the race to its own name's insert now answers 409, as the controller promises; `IamServiceTest` has a test that failed before), and the report's menu lacked `security/` (TODO 35's folder; now "Sign-in and machine callers", and the Agora's, the agents' and Chat2DB's sign-in lines say their own tokens). The report is regenerated (`mvn package`: 19 warnings, 49 tests with results). Playwright and Robot Framework tests were updated by reading only and
never run (TESTS); each note says, per file, whether it would have failed without the update. In short:
- Would have failed without the update: TODO 18 (interface-client-rest merge, auth-authorization-server resume),
  19 (canvas specs, cube-modes-parity, chat2db.screens, auth-authorization-server, auth-embed-share), 21
  (interface-client-rest cube SQL, auth-authorization-server, auth-embed-share), 22 (auth-authorization-server,
  auth-embed-share, auth-authorization-desktop, interface-client-rest, cube-stories, dashboard-demos, explore-data),
  24 (interface-client-cli), 26 (DataPallas-Server-Auth.robot:171, auth specs, canvas-mechanics, dashboard-demos,
  the screens specs), 29, 30 and 34 (the dashboard-demos recipes and runner, canvas-mechanics, explore-data specs,
  reporting specs), 32 (cubes-definitions, cubes.screens, interface-client-rest), 33 (auth-authorization-desktop,
  recipe 23), 38 (two explore-data unit files that load the moved client module).
- Would not have failed (comments, or a check that accepted any answer): cube-modes-parity's delay (21), the
  run-sql error in interface-client-rest (22), the top-level `jasper` test that went (24), comment-only edits in 26,
  31 and 32, canvas-parity in 30 (it compared nothing).
- No spec touched: TODOs 20, 23, 25, 27, 28, 35, 36, 37 (the clean-state helper keeps `tokens/`), 39, 40.

**Linters at the hand-over** (TODO 3's commands, on a synced scratch copy; a measure, not a target), baseline then now:
| Linter | Baseline (TODO 3) | Hand-over |
|---|---|---|
| Java compile of `bkend/server` (Error Prone, NullAway) | 774 | 686 |
| SpotBugs `bkend/common` / `reporting` / `server` / `update` | 302 / 148 / 728 / 9 | 308 / 151 / 685 / 9 |
| PMD `bkend/common` / `reporting` / `server` / `update` | 135 / 98 / 350 / 1 | 150 / 99 / 327 / 1 |
| Angular ESLint, projects app / e2e | 62 / 23 | 61 / 23 |
| Agora ESLint | 167 | 142 |
| `svelte-check` of the web components (per file) | 28 | 25 |
| ruff over Chat2DB and the skills' scripts | 163 | 98 |
| The module's own `npm run lint` and Groovy compile | 0 | 0 |

The rises are where code moved in or was added (`bkend/common`: the report settings lookup, `ReportSettingsFiles`,
moved there in TODO 24; PMD +15 complexity, SpotBugs +6 `PATH_TRAVERSAL_IN` and `EI_EXPOSE_REP`; `bkend/reporting`
+3 `PATH_TRAVERSAL_IN`); the raw reports
are in the run's scratch folder (`lint41/`), the per-rule counts by `lint-count.py`.

**For the owner**: the open questions took their defaults (2: `api-key` removed; 3: CLI run-sql unrestricted; 4: no
`test:units`; 6: tokens by REST and the CLI, a screen later). Findings left open are listed in "Findings" (those this
run fixed are struck); the newest, seen by TODOs 39-40: two names in `selectionChanged`, the "Number" title in the
Agora's DSL example dialog, the website's demo screenshots and `steps.json` (written by the e2e build-shots), the
contract server's charset, `prisma generate` before a website build.
