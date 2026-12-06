// The steps of Argus's command (`npm run all`), in their order, ported from the recipe `dp-ci.sh quality` ran before
// Argus (its prepare step and one function per tool): JaCoCo's pages of the last JUnit run, the prepare step, the API
// contracts, then each quality tool. Each step records one result per part (a Java module, an app): `ok` when the tool
// left a complete report, `rc<N>` when it did not (N its exit code, 1 when it gave none). A step never stops the run;
// it only reports, it never fixes (no `spotless:apply`, no `prettier --write`, no `eslint --fix`).
//
// Why this order: JaCoCo first, because the prepare's `mvn clean install` removes the pages the last JUnit run left in
// target/site/jacoco; `clean`, so javac compiles every class again and prints every Error Prone warning (javac skips
// the classes that are up to date). The API contracts after the prepare, because their tests start the rb-server the
// prepare installs. The Java tools run with `--fail-never`, so a module that fails does not skip the modules after it;
// a part's result is whether its report is there.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

import { escape } from '../api-contracts/report/page.ts';
import { page } from '../page/argus-page.ts';
import { QUALITY_TOOLS, toolLog, toolPage } from '../page/quality-tools.ts';
import type { PartResult, PartState } from '../page/run-summary.ts';
import { errorProneWarnings, javacWarningsPage } from '../tool-pages/javac-warnings.ts';
import { prettierCheckPage, unformattedFiles } from '../tool-pages/prettier-check.ts';
import { cpdDuplications, pmdViolations, spotbugsBugs } from '../tool-pages/report-counts.ts';
import { spotlessDifferences, spotlessPage } from '../tool-pages/spotless-console.ts';
import type { CommandResult, ToolStarters } from './tool-starters.ts';

/** What a step gets from Argus's command. */
export interface StepContext {
  /** The repository's root. */
  repo: string;
  /** Argus's report folder (target/argus-report). */
  out: string;
  /** The Agora's scratch copy. */
  agoraCopy: string;
  start: ToolStarters;
  /** The step's log, logs/<step>.log in `out`. */
  log: string;
  /** Appends a line to the step's log. */
  note(text: string): void;
  /** The step's result on `part`; `count` is the number of findings, when the tool counts them. */
  record(part: string, result: PartState, count?: number): void;
  /** A result of this run, or of the last run when this one has not run that step. */
  resultOf(tool: string, part: string): PartResult | undefined;
}

export interface ArgusStep {
  /** Its name for `npm run all -- <name>`: the tool's id, or `prepare`, or `api-contracts`. */
  id: string;
  what: string;
  /** The parts it records a result for. */
  parts: string[];
  run(context: StepContext): Promise<void>;
}

const JAVA_MODULES = ['common', 'update', 'reporting', 'server'];
const JAVADOC_MODULES = ['common', 'reporting'];
const ANGULAR_APP = 'frend/reporting';
const ANGULAR_SOURCES = ['src/**/*.ts', 'src/**/*.html'];
const AGORA_APP = 'asbl/src/main/external-resources/db-template/_apps/flowkraft/_ai-hub/ui-startpage';
/** What the Agora's ESLint configs need besides its own packages (eslint.{prettier,complexity}.config.mjs). */
const AGORA_ESLINT_PACKAGES = ['eslint-plugin-prettier', 'prettier', 'eslint-plugin-sonarjs', '@typescript-eslint/parser'];
const PRETTIER_RAN = /Checking formatting|Code style issues|All matched files/;

const modulesArgument = (modules: string[]) => modules.map((module) => `bkend/${module}`).join(',');
const moduleTarget = (context: StepContext, module: string, path: string) =>
  join(context.repo, 'bkend', module, 'target', path);
const failed = (code: number): PartState => `rc${code || 1}`;
const errorText = (error: unknown) => (error instanceof Error ? error.stack ?? error.message : String(error));

const toolOf = (id: string) => QUALITY_TOOLS.find((tool) => tool.id === id);
const partsOf = (id: string) => toolOf(id)?.parts.map((part) => part.id) ?? [];
const titleOf = (id: string, part: string) =>
  `${toolOf(id)?.title ?? id}: ${toolOf(id)?.parts.find((one) => one.id === part)?.label ?? part}`;

const run = (context: StepContext, command: string, args: string[], cwd = context.repo): Promise<CommandResult> =>
  context.start.command(command, args, { cwd, log: context.log });

/** The folder of a part's page, made. */
function partDir(context: StepContext, tool: string, part: string): string {
  const dir = dirname(join(context.out, toolPage(tool, part)));
  mkdirSync(dir, { recursive: true });
  return dir;
}

function writePage(context: StepContext, tool: string, part: string, html: string): void {
  writeFileSync(join(partDir(context, tool, part), 'index.html'), html);
}

/**
 * One Maven goal over `modules` that leaves a report in each module's target/: `remove` (paths in target/) is removed
 * first, so nothing of an earlier run is taken for this one; a module whose `report` is there is `ok`, and `copy` puts
 * its page into the part's folder (and returns the count of findings, when the tool has one).
 */
async function mavenReports(context: StepContext, tool: string, modules: string[], goal: string, remove: string[],
  report: string, copy: (module: string, dir: string) => number | undefined): Promise<void> {
  for (const module of modules) {
    for (const path of remove) rmSync(moduleTarget(context, module, path), { recursive: true, force: true });
  }
  const maven = await run(context, 'mvn', ['-B', '--fail-never', goal, '-pl', modulesArgument(modules)]);
  for (const module of modules) {
    if (!existsSync(moduleTarget(context, module, report))) {
      context.note(`${tool}: bkend/${module} has no target/${report}`);
      context.record(module, failed(maven.code));
      continue;
    }
    context.record(module, 'ok', copy(module, partDir(context, tool, module)));
  }
}

/** PMD's or CPD's page (`html` in target/reports/) with what it links to (Maven's css/ and images/), as index.html. */
function copyMavenReport(reports: string, html: string, dir: string): void {
  cpSync(reports, dir, { recursive: true, filter: (from) => !from.endsWith('.html') || basename(from) === html });
  renameSync(join(dir, html), join(dir, 'index.html'));
}

const countIn = (file: string, count: (xml: string) => number) =>
  (existsSync(file) ? count(readFileSync(file, 'utf8')) : undefined);

/** ESLint's run on one part: its own HTML page and the count of problems. */
async function eslintPart(context: StepContext, tool: string, part: string, appDir: string,
  options: Record<string, unknown>, patterns: string[]): Promise<void> {
  try {
    const { html, count } = await context.start.eslint(appDir, options, patterns);
    writePage(context, tool, part, html);
    context.note(`${tool} ${part}: ESLint in ${appDir} on ${patterns.join(' ')}: ${count} problem(s)`);
    context.record(part, 'ok', count);
  } catch (error) {
    context.note(`${tool} ${part}: ESLint in ${appDir} wrote no report: ${errorText(error)}`);
    context.record(part, 'rc1');
  }
}

/** Whether the prepare step left the Agora's scratch copy with its packages; says so in the log when not. */
function agoraReady(context: StepContext): boolean {
  if (existsSync(join(context.agoraCopy, 'node_modules'))) return true;
  context.note(`The Agora's scratch copy ${context.agoraCopy} has no node_modules: run the prepare step.`);
  return false;
}

/** ESLint on the Angular app (ESLint 8, .eslintrc) and on the Agora's copy (ESLint 9, flat configs). */
async function eslintApps(context: StepContext, tool: string, angular: { config?: string; patterns: string[] },
  agora: { config?: string }, agoraPart = 'agora', angularPart = 'angular'): Promise<void> {
  const app = join(context.repo, ANGULAR_APP);
  await eslintPart(context, tool, angularPart, app, angular.config
    ? { useEslintrc: false, overrideConfigFile: join(app, angular.config) } : {}, angular.patterns);
  if (!agoraReady(context)) {
    context.record(agoraPart, 'rc1');
    return;
  }
  await eslintPart(context, tool, agoraPart, context.agoraCopy, agora.config
    ? { overrideConfigFile: join(context.agoraCopy, agora.config) } : {}, ['.']);
}

/** `prettier --check` in `cwd`: the files it would format differently, on Argus's page. */
async function prettierCheck(context: StepContext, part: string, cwd: string, patterns: string[]): Promise<void> {
  const check = await run(context, 'npx', ['--no', 'prettier', '--check', ...patterns], cwd);
  if (!PRETTIER_RAN.test(check.output)) {
    context.note(`prettier ${part}: Prettier did not run`);
    context.record(part, failed(check.code));
    return;
  }
  const files = unformattedFiles(check.output);
  writePage(context, 'prettier', part, prettierCheckPage(titleOf('prettier', part), files));
  context.record(part, 'ok', files.length);
}

/** The app's package.json and lock file, to see whether npm rewrote them. */
const angularPackageFiles = (context: StepContext) => ['package.json', 'package-lock.json']
  .map((file) => join(context.repo, ANGULAR_APP, file))
  .map((file) => (existsSync(file) ? readFileSync(file, 'utf8') : '')).join('\0');

/** dp-ci.sh's npm_install: rb-webcomponents installs its lock file exactly; the Angular app gets `npm install --force
 * --no-save` (its lock file is behind its package.json, which `npm ci` refuses), and git stays untouched. */
async function installAngularApp(context: StepContext): Promise<PartState> {
  const before = angularPackageFiles(context);
  const components = await run(context, 'npm', ['ci', '--force'], join(context.repo, 'frend/rb-webcomponents'));
  if (components.code !== 0) return failed(components.code);
  const app = await run(context, 'npm', ['install', '--force', '--no-save'], join(context.repo, ANGULAR_APP));
  if (angularPackageFiles(context) !== before) context.note('WARN  npm rewrote frend/reporting/package*.json');
  return app.code === 0 ? 'ok' : failed(app.code);
}

/** The Agora copied without its node_modules and .next, and its ESLint packages installed there: no node_modules or
 * lock file ever lands in db-template, which is packaged. */
async function copyAgora(context: StepContext): Promise<PartState> {
  const source = join(context.repo, AGORA_APP);
  const left = [join(source, 'node_modules'), join(source, '.next')];
  rmSync(context.agoraCopy, { recursive: true, force: true });
  cpSync(source, context.agoraCopy, { recursive: true, filter: (from) => !left.includes(from) });
  const install = await run(context, 'npm', ['install', '--no-save', '--no-package-lock', '--force',
    ...AGORA_ESLINT_PACKAGES], context.agoraCopy);
  return install.code === 0 ? 'ok' : failed(install.code);
}

export const ARGUS_STEPS: ArgusStep[] = [
  {
    id: 'jacoco',
    what: "the JaCoCo pages the last JUnit run left (Argus does not run the product's tests)",
    parts: partsOf('jacoco'),
    async run(context) {
      for (const module of JAVA_MODULES) {
        const site = moduleTarget(context, module, 'site/jacoco');
        const dir = partDir(context, 'jacoco', module);
        if (existsSync(join(site, 'index.html'))) {
          cpSync(site, dir, { recursive: true });
          context.note(`jacoco: bkend/${module}: ${site} copied`);
        } else {
          const title = titleOf('jacoco', module);
          writeFileSync(join(dir, 'index.html'), page(title, `<h1>${escape(title)}</h1>
<p class="not-run">No coverage yet: run <code>bash asbl/ci/dp-ci.sh junit</code>. JaCoCo writes this page when the
module's JUnit tests run (<code>bkend/${escape(module)}/target/site/jacoco</code>); Argus shows the last one and does not
run the tests itself.</p>`));
          context.note(`jacoco: bkend/${module}: no ${site}`);
        }
        context.record(module, 'ok');
      }
    },
  },
  {
    id: 'prepare',
    what: "the Java modules compiled and installed without tests, the apps' npm packages, the Agora's scratch copy",
    parts: ['java', 'angular', 'agora'],
    async run(context) {
      const maven = await run(context, 'mvn', ['-B', 'clean', 'install', '-pl', modulesArgument(JAVA_MODULES), '-am',
        '-DskipTests']);
      context.record('java', maven.code === 0 ? 'ok' : failed(maven.code));
      context.record('angular', await installAngularApp(context));
      context.record('agora', await copyAgora(context));
    },
  },
  {
    id: 'api-contracts',
    what: "the API contracts' tests (they start the server), springdoc's spec and the CLI's help for their report",
    parts: ['tests', 'openapi', 'cli'],
    async run(context) {
      const module = join(context.repo, 'argus/api-contracts');
      const report = join(module, 'target/contracts-report');
      const tests = await run(context, 'mvn', ['-B', 'clean', 'test'], module);
      context.record('tests', tests.code === 0 ? 'ok' : failed(tests.code));
      const openapi = await run(context, 'npm', ['run', 'report:openapi'], module);
      context.record('openapi', existsSync(join(report, 'openapi/rest.json')) ? 'ok' : failed(openapi.code));
      const cli = await run(context, 'npm', ['run', 'report:cli'], module);
      const cliDir = join(report, 'cli');
      context.record('cli', existsSync(cliDir) && readdirSync(cliDir).length ? 'ok' : failed(cli.code));
    },
  },
  {
    id: 'error-prone',
    what: "javac's Error Prone and NullAway warnings, read from the prepare step's compile",
    parts: partsOf('error-prone'),
    async run(context) {
      const prepareLog = join(context.out, toolLog('prepare'));
      const java = context.resultOf('prepare', 'java');
      if (!java || !existsSync(prepareLog)) {
        context.note(`No compile to read: run the prepare step (javac prints the warnings in its log, ${prepareLog}).`);
        for (const module of JAVA_MODULES) context.record(module, 'rc1');
        return;
      }
      const warnings = errorProneWarnings(readFileSync(prepareLog, 'utf8'));
      for (const module of JAVA_MODULES) {
        const found = warnings.filter((warning) => warning.module === module);
        writePage(context, 'error-prone', module, javacWarningsPage(titleOf('error-prone', module), found));
        context.note(`error-prone: bkend/${module}: ${found.length} warning(s) in ${prepareLog}`);
        context.record(module, java.result, found.length);
      }
    },
  },
  {
    id: 'javadoc',
    what: "the library modules' Javadoc",
    parts: partsOf('javadoc'),
    // Run on its own (not by `mvn site`), maven-javadoc-plugin 3.11.2 writes into target/reports/apidocs.
    run: (context) => mavenReports(context, 'javadoc', JAVADOC_MODULES, 'javadoc:javadoc', ['reports/apidocs'],
      'reports/apidocs/index.html', (module, dir) => {
        cpSync(moduleTarget(context, module, 'reports/apidocs'), dir, { recursive: true });
        return undefined;
      }),
  },
  {
    id: 'compodoc',
    what: "the Angular app's documentation",
    parts: partsOf('compodoc'),
    async run(context) {
      const dir = partDir(context, 'compodoc', 'angular');
      const compodoc = await run(context, 'npx', ['--no', 'compodoc', '-p', 'src/tsconfig.app.json', '-d', dir,
        '--silent'], join(context.repo, ANGULAR_APP));
      context.record('angular', existsSync(join(dir, 'index.html')) ? 'ok' : failed(compodoc.code));
    },
  },
  {
    id: 'eslint',
    what: "ESLint with the apps' own rules",
    parts: partsOf('eslint'),
    run: (context) => eslintApps(context, 'eslint', { patterns: ANGULAR_SOURCES }, {}),
  },
  {
    id: 'prettier',
    what: 'Prettier, as ESLint warnings (prettier/prettier) and with prettier --check',
    parts: partsOf('prettier'),
    async run(context) {
      await eslintApps(context, 'prettier', { config: '.eslintrc.prettier.json', patterns: ANGULAR_SOURCES },
        { config: 'eslint.prettier.config.mjs' }, 'agora-rule', 'angular-rule');
      await prettierCheck(context, 'angular-check', join(context.repo, ANGULAR_APP),
        ['src/**/*.{ts,html,scss,css,json}']);
      if (agoraReady(context)) await prettierCheck(context, 'agora-check', context.agoraCopy, ['.']);
      else context.record('agora-check', 'rc1');
    },
  },
  {
    id: 'spotbugs',
    what: 'SpotBugs and find-sec-bugs',
    parts: partsOf('spotbugs'),
    run: (context) => mavenReports(context, 'spotbugs', JAVA_MODULES, 'spotbugs:spotbugs',
      ['spotbugs.html', 'spotbugsXml.xml'], 'spotbugs.html', (module, dir) => {
        cpSync(moduleTarget(context, module, 'spotbugs.html'), join(dir, 'index.html'));
        return countIn(moduleTarget(context, module, 'spotbugsXml.xml'), spotbugsBugs);
      }),
  },
  {
    id: 'spotless',
    what: 'Spotless, checked (never applied)',
    parts: partsOf('spotless'),
    async run(context) {
      const maven = await run(context, 'mvn', ['-B', '--fail-never', 'spotless:check', '-pl',
        modulesArgument(JAVA_MODULES)]);
      const differences = spotlessDifferences(maven.output);
      for (const module of JAVA_MODULES) {
        if (!new RegExp(`--- spotless\\S*:check \\(\\S+\\) @ rb-${module} ---`).test(maven.output)) {
          context.note(`spotless: the check did not run on bkend/${module} (rb-${module})`);
          context.record(module, failed(maven.code));
          continue;
        }
        const found = differences.get(`rb-${module}`) ?? [];
        writePage(context, 'spotless', module, spotlessPage(titleOf('spotless', module), found));
        context.record(module, 'ok', found.length);
      }
    },
  },
  {
    id: 'pmd',
    what: 'PMD with the complexity rules',
    parts: partsOf('pmd'),
    run: (context) => mavenReports(context, 'pmd', JAVA_MODULES, 'pmd:pmd', ['reports/pmd.html', 'pmd.xml'],
      'reports/pmd.html', (module, dir) => {
        copyMavenReport(moduleTarget(context, module, 'reports'), 'pmd.html', dir);
        return countIn(moduleTarget(context, module, 'pmd.xml'), pmdViolations);
      }),
  },
  {
    id: 'cpd',
    what: "CPD, PMD's copy-paste detector",
    parts: partsOf('cpd'),
    run: (context) => mavenReports(context, 'cpd', JAVA_MODULES, 'pmd:cpd', ['reports/cpd.html', 'cpd.xml'],
      'reports/cpd.html', (module, dir) => {
        copyMavenReport(moduleTarget(context, module, 'reports'), 'cpd.html', dir);
        return countIn(moduleTarget(context, module, 'cpd.xml'), cpdDuplications);
      }),
  },
  {
    id: 'complexity',
    what: "ESLint's complexity rules",
    parts: partsOf('complexity'),
    run: (context) => eslintApps(context, 'complexity', { config: '.eslintrc.complexity.json',
      patterns: ['src/**/*.ts'] }, { config: 'eslint.complexity.config.mjs' }),
  },
];
