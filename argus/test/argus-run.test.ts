// Argus's command (run/argus-run.ts) on a sample repository in a temporary folder, with the start of every tool
// stubbed: the stubs print what the tools print and write the files they write, and nothing real starts. The order of
// the steps, a failed tool not stopping the others, the results and counts in the summary file, the page written after
// failures, one step run alone, the unit tests' step and a run without it, and the `serve` script's server.
import assert from 'node:assert/strict';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';
import { after, describe, it } from 'node:test';

import { SUMMARY_FILE, type RunSummary } from '../page/run-summary.ts';
import { serveFolder } from '../page/static-server.ts';
import { runArgus, unknownSteps } from '../run/argus-run.ts';
import { ARGUS_STEPS } from '../run/argus-steps.ts';
import type { ToolStarters } from '../run/tool-starters.ts';

const JAVA_MODULES = ['common', 'update', 'reporting', 'server'];
const AGORA_APP = 'asbl/src/main/external-resources/db-template/_apps/flowkraft/_ai-hub/ui-startpage';
const LIB_REPOSITORY = 'xtra-tools/bild/common-scripts/maven/lib-repository';
const MODULES = '-pl bkend/common,bkend/update,bkend/reporting,bkend/server';
const JUNIT_MODULES = ['common', 'reporting', 'server'];
const JUNIT = '.: mvn -B --fail-never -Dmaven.test.failure.ignore=true test -pl bkend/common,bkend/reporting,bkend/server';
const folders: string[] = [];

interface Sample {
  repo: string;
  out: string;
  agoraCopy: string;
}

function write(file: string, text: string): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

/** A repository with what the steps read before any tool ran: install-jars.cmd (CRLF, as in the repo), JaCoCo's page
 * of bkend/common, the two apps. */
function sampleRepo(): Sample {
  const root = mkdtempSync(join(tmpdir(), 'argus-run-'));
  folders.push(root);
  const repo = join(root, 'repo');
  write(join(repo, LIB_REPOSITORY, 'install-jars.cmd'), ':: the jars\r\n\r\ncall mvn install:install-file '
    + '-Dfile=./burst/a-1.jar -DgroupId=a -DartifactId=a -Dversion=1 -Dpackaging=jar\r\n');
  write(join(repo, 'bkend/common/target/site/jacoco/index.html'), '<title>JaCoCo of common</title>');
  write(join(repo, 'frend/reporting/package.json'), '{}\n');
  write(join(repo, AGORA_APP, 'package.json'), '{}\n');
  write(join(repo, AGORA_APP, 'node_modules/left-out/index.js'), '');
  write(join(repo, AGORA_APP, '.next/left-out.txt'), '');
  mkdirSync(join(repo, 'argus/api-contracts'), { recursive: true });
  return { repo, out: join(root, 'argus-report'), agoraCopy: join(root, 'agora-copy') };
}

interface StubOptions {
  /** `spotbugs`: SpotBugs ends with exit code 1 and writes nothing; `eslint-agora`: ESLint fails on the Agora; `junit`:
   * the unit tests' build breaks before any test ran; `jar`: a jar of install-jars.cmd does not install. */
  failing?: string[];
  /** The modules Spotless's check runs on. */
  spotlessModules?: string[];
}

/** Stubs that answer like the tools and list each start, as `<folder>: <command line>` and `eslint <folder> ...`. */
function stubTools({ repo, out, agoraCopy }: Sample, { failing = [], spotlessModules = JAVA_MODULES }: StubOptions = {}):
  ToolStarters & { started: string[] } {
  const started: string[] = [];
  const where = (dir: string) => (dir === agoraCopy ? '<agora>' : relative(repo, dir).replace(/\\/g, '/') || '.');
  const target = (module: string, path: string) => join(repo, 'bkend', module, 'target', path);
  const answer = (args: string[], cwd: string): { code: number; output: string } => {
    const line = args.join(' ');
    if (line.includes('rev-parse')) return { code: 0, output: 'c0ffee12\n' };
    if (line.includes('clean install')) {
      return { code: 0, output: [...JAVA_MODULES.map((module) => `[INFO] --- compiler:3.13.0:compile `
        + `(default-compile) @ rb-${module} ---`), `[WARNING] ${repo}/bkend/common/src/main/java/A.java:[3,9] `
        + '[NullAway] dereferenced expression x is @Nullable', '    (see http://t.uber.com/nullaway )'].join('\n') };
    }
    if (line.includes('install:install-file') && failing.includes('jar')) return { code: 1, output: '[ERROR] no jar\n' };
    if (line.includes('maven.test.failure.ignore')) {
      if (failing.includes('junit')) return { code: 1, output: '[ERROR] the build broke\n' };
      for (const module of JUNIT_MODULES) {
        write(target(module, 'surefire-reports/TEST-a.ATest.xml'), `<testsuite name="a.ATest" tests="3" `
          + `failures="${module === 'server' ? 1 : 0}" errors="0">`);
        write(target(module, 'site/jacoco/index.html'), `<title>JaCoCo of ${module}, tested</title>`);
      }
    }
    if (line.startsWith('install') && cwd === agoraCopy) mkdirSync(join(agoraCopy, 'node_modules'), { recursive: true });
    if (line === 'run report:openapi') write(join(cwd, 'target/contracts-report/openapi/rest.json'), '{}');
    if (line === 'run report:cli') write(join(cwd, 'target/contracts-report/cli/datapallas.txt'), 'Usage: datapallas');
    if (line.includes('javadoc:javadoc')) {
      for (const module of ['common', 'reporting']) write(target(module, 'reports/apidocs/index.html'), 'Javadoc');
    }
    if (line.includes('compodoc')) write(join(args[args.indexOf('-d') + 1], 'index.html'), 'Compodoc');
    if (line.includes('prettier --check')) {
      return { code: 1, output: 'Checking formatting...\n[warn] src/a.ts\n[warn] Code style issues found in the above '
        + 'file. Run Prettier with --write to fix.\n' };
    }
    if (line.includes('spotbugs:spotbugs')) {
      if (failing.includes('spotbugs')) return { code: 1, output: '[ERROR] spotbugs broke\n' };
      for (const module of JAVA_MODULES) {
        write(target(module, 'spotbugs.html'), 'SpotBugs');
        write(target(module, 'spotbugsXml.xml'), '<BugCollection><BugInstance/><BugInstance/></BugCollection>');
      }
    }
    if (line.includes('spotless:check')) {
      return { code: 0, output: [...spotlessModules.map((module) => `[INFO] --- spotless:2.43.0:check (default-cli) `
        + `@ rb-${module} ---`), '[ERROR] Failed to execute goal com.diffplug.spotless:spotless-maven-plugin:2.43.0:'
        + 'check (default-cli) on project rb-common: The following files had format violations:',
      '[ERROR]     src/main/java/A.java', '[ERROR]         @@ -1 +1 @@', '[ERROR]         -a', '[ERROR]         +b',
      "[ERROR] Run 'mvn spotless:apply' to fix these violations.", 'Build failures were ignored.'].join('\n') };
    }
    for (const [goal, name, xml] of [['pmd:pmd', 'pmd', '<pmd><violation/></pmd>'],
      ['pmd:cpd', 'cpd', '<pmd-cpd><duplication/></pmd-cpd>']]) {
      if (!line.includes(goal)) continue;
      for (const module of JAVA_MODULES) {
        write(target(module, `reports/${name}.html`), name);
        write(target(module, 'reports/css/maven-base.css'), '');
        write(target(module, `${name}.xml`), xml);
      }
    }
    return { code: 0, output: '' };
  };
  return {
    started,
    command: async (command, args, { cwd, log }) => {
      started.push(`${where(cwd)}: ${[command, ...args].join(' ').replaceAll(out, '<out>').replace(/\\/g, '/')}`);
      const { code, output } = answer(args, cwd);
      if (log) appendFileSync(log, `$ ${command} ${args.join(' ')}\n${output}`);
      return { code, output };
    },
    eslint: async (appDir, options, patterns) => {
      const config = typeof options.overrideConfigFile === 'string' ? ` ${basename(options.overrideConfigFile)}` : '';
      started.push(`eslint ${where(appDir)}${config} ${patterns.join(' ')}`);
      if (failing.includes('eslint-agora') && appDir === agoraCopy && !config) throw new Error('broken config');
      return { html: '<!DOCTYPE html><title>ESLint Report</title>', count: 3 };
    },
  };
}

const run = (sample: Sample, tools: ToolStarters, steps: { only?: string[]; without?: string[] } = {},
  print: (line: string) => void = () => undefined) => runArgus({ ...sample, ...steps, start: tools, copyTools: false, print });

const summaryOf = ({ out }: Sample) => JSON.parse(readFileSync(join(out, SUMMARY_FILE), 'utf8')) as RunSummary;

describe("Argus's command", () => {
  after(() => {
    for (const folder of folders) rmSync(folder, { recursive: true, force: true });
  });

  it('runs every step in its order, then writes the page; no tool starts for real', async () => {
    // given
    const sample = sampleRepo();
    const tools = stubTools(sample);
    const printed: string[] = [];

    // when
    const { exitCode } = await run(sample, tools, {}, (line) => printed.push(line));

    // then
    assert.deepEqual(tools.started, [
      '.: git rev-parse --short=8 HEAD',
      '.: mvn -B install -N -f xtra-tools/bild/common-scripts/maven/pom.xml',
      '.: mvn -B install -N -f pom.xml',
      `${LIB_REPOSITORY}: mvn -B install:install-file -Dfile=./burst/a-1.jar -DgroupId=a -DartifactId=a -Dversion=1 `
        + '-Dpackaging=jar',
      `.: mvn -B clean install ${MODULES} -am -DskipTests`,
      'frend/rb-webcomponents: npm ci --force',
      'frend/reporting: npm install --force --no-save',
      '<agora>: npm install --no-save --no-package-lock --force eslint-plugin-prettier prettier eslint-plugin-sonarjs '
        + '@typescript-eslint/parser',
      JUNIT,
      'argus/api-contracts: mvn -B clean test',
      'argus/api-contracts: npm run report:openapi',
      'argus/api-contracts: npm run report:cli',
      '.: mvn -B --fail-never javadoc:javadoc -pl bkend/common,bkend/reporting',
      'frend/reporting: npx --no -- compodoc -p src/tsconfig.app.json -d <out>/tools/compodoc/angular --silent',
      'eslint frend/reporting src/**/*.ts src/**/*.html',
      'eslint <agora> .',
      'eslint frend/reporting .eslintrc.prettier.json src/**/*.ts src/**/*.html',
      'eslint <agora> eslint.prettier.config.mjs .',
      'frend/reporting: npx --no -- prettier --check src/**/*.{ts,html,scss,css,json}',
      '<agora>: npx --no -- prettier --check .',
      `.: mvn -B --fail-never spotbugs:spotbugs ${MODULES}`,
      `.: mvn -B --fail-never spotless:check ${MODULES}`,
      `.: mvn -B --fail-never pmd:pmd ${MODULES}`,
      `.: mvn -B --fail-never pmd:cpd ${MODULES}`,
      'eslint frend/reporting .eslintrc.complexity.json src/**/*.ts',
      'eslint <agora> eslint.complexity.config.mjs .',
    ]);
    assert.deepEqual(printed.filter((line) => line.startsWith('--- argus: ')).map((line) => line.split(':')[1].trim()),
      ARGUS_STEPS.map((step) => step.id));
    assert.match(printed.at(-2) ?? '', /^Argus's page is .*index\.html$/);
    assert.match(printed.at(-1) ?? '', /^ARGUS_RESULT parts=\d+ ok=\d+ failed=0 jacoco\/common=ok .* exit=0$/);
    assert.equal(exitCode, 0);
    assert.ok(existsSync(join(sample.out, 'index.html')));
    assert.ok(existsSync(join(sample.agoraCopy, 'package.json')));
    assert.ok(!existsSync(join(sample.agoraCopy, '.next')) && !existsSync(join(sample.agoraCopy, 'node_modules/left-out')));
  });

  it('records a failed tool and goes on with the others; the page is written after it', async () => {
    // given
    const sample = sampleRepo();

    // when
    const { results, resultLine, exitCode } = await run(sample,
      stubTools(sample, { failing: ['spotbugs', 'eslint-agora'] }));

    // then
    const at = (tool: string, part: string) => results.findIndex((one) => one.tool === tool && one.part === part);
    assert.deepEqual(results.filter((one) => one.result !== 'ok').map((one) => `${one.tool}/${one.part}=${one.result}`), [
      'eslint/agora=rc1', 'spotbugs/common=rc1', 'spotbugs/update=rc1', 'spotbugs/reporting=rc1', 'spotbugs/server=rc1',
    ]);
    for (const [tool, part] of [['spotless', 'server'], ['pmd', 'server'], ['cpd', 'server'], ['complexity', 'angular'],
      ['complexity', 'agora']]) {
      assert.ok(at(tool, part) > at('spotbugs', 'server'), `${tool}/${part} ran after SpotBugs failed`);
      assert.equal(results[at(tool, part)].result, 'ok');
    }
    assert.match(resultLine, / failed=5 .*spotbugs\/common=rc1 .*exit=0$/);
    assert.equal(exitCode, 0);
    const index = readFileSync(join(sample.out, 'index.html'), 'utf8');
    assert.match(index, /href="status\/spotbugs-common\.html"/);
    assert.match(readFileSync(join(sample.out, 'status/spotbugs-common.html'), 'utf8'), /spotbugs broke/);
    assert.match(readFileSync(join(sample.out, 'logs/eslint.log'), 'utf8'), /wrote no report: Error: broken config/);
  });

  it("writes each tool's result and count on each part into the summary file", async () => {
    // given
    const sample = sampleRepo();

    // when
    const { results, resultLine } = await run(sample, stubTools(sample));

    // then
    const summary = summaryOf(sample);
    assert.equal(summary.commit, 'c0ffee12');
    assert.ok(summary.started <= (summary.finished ?? ''));
    assert.deepEqual(summary.results, results);
    assert.equal(results.length, ARGUS_STEPS.reduce((sum, step) => sum + step.parts.length, 0));
    const find = (tool: string, part: string) => summary.results.find((one) => one.tool === tool && one.part === part);
    assert.deepEqual(find('spotbugs', 'common'), { tool: 'spotbugs', part: 'common', result: 'ok', count: 2 });
    assert.deepEqual([find('pmd', 'server')?.count, find('cpd', 'common')?.count], [1, 1]);
    assert.deepEqual([find('spotless', 'common')?.count, find('spotless', 'server')?.count], [1, 0]);
    assert.deepEqual([find('error-prone', 'common')?.count, find('error-prone', 'server')?.count], [1, 0]);
    assert.deepEqual([find('prettier', 'angular-check')?.count, find('eslint', 'angular')?.count], [1, 3]);
    assert.deepEqual([find('prepare', 'java')?.result, find('api-contracts', 'cli')?.result], ['ok', 'ok']);
    assert.equal(find('jacoco', 'common')?.result, 'ok');
    assert.deepEqual(find('junit', 'common'), { tool: 'junit', part: 'common', result: 'ok', count: 0 });
    assert.equal(find('junit', 'server')?.count, 1);
    assert.equal(readFileSync(join(sample.out, 'tools/jacoco/common/index.html'), 'utf8'),
      '<title>JaCoCo of common, tested</title>');
    assert.match(readFileSync(join(sample.out, 'tools/jacoco/update/index.html'), 'utf8'),
      /No coverage: Argus's <code>junit<\/code> step runs the unit tests of bkend\/common, bkend\/reporting, bkend\/server/);
    assert.match(readFileSync(join(sample.out, 'logs/junit.log'), 'utf8'), /bkend\/server: 3 test\(s\), 1 failed or in error/);
    assert.ok(existsSync(join(sample.out, 'tools/pmd/common/css/maven-base.css')));
    assert.ok(!existsSync(join(sample.out, 'tools/pmd/common/cpd.html')));
    assert.match(readFileSync(join(sample.out, 'tools/error-prone/common/index.html'), 'utf8'), /NullAway/);
    assert.match(resultLine, new RegExp(`^ARGUS_RESULT parts=${results.length} ok=${results.length} failed=0 `));
    assert.match(resultLine, / spotbugs\/common=ok:2 .* exit=0$/);
  });

  it("runs one step alone and keeps the other steps' results of the last run", async () => {
    // given
    const sample = sampleRepo();
    await run(sample, stubTools(sample));
    const tools = stubTools(sample, { spotlessModules: ['common', 'update', 'reporting'] });

    // when
    const { results } = await run(sample, tools, { only: ['spotless'] });

    // then
    assert.deepEqual(tools.started, ['.: git rev-parse --short=8 HEAD', `.: mvn -B --fail-never spotless:check ${MODULES}`]);
    assert.deepEqual(results.map((one) => `${one.part}=${one.result}`),
      ['common=ok', 'update=ok', 'reporting=ok', 'server=rc1']);
    const summary = summaryOf(sample);
    assert.equal(summary.results.filter((one) => one.tool === 'spotless').length, 4);
    assert.ok(summary.results.some((one) => one.tool === 'spotbugs' && one.part === 'server' && one.result === 'ok'));
    assert.deepEqual(unknownSteps(['spotless', 'nothing']), ['nothing']);
    await assert.rejects(run(sample, tools, { only: ['nothing'] }), /Not Argus's steps: nothing/);
    await assert.rejects(run(sample, tools, { without: ['nothing'] }), /Not Argus's steps: nothing/);
  });

  it("stops the Java part of the prepare step at a failed Maven setup; the apps' part goes on", async () => {
    // given
    const sample = sampleRepo();
    const tools = stubTools(sample, { failing: ['jar'] });

    // when
    const { results } = await run(sample, tools, { only: ['prepare'] });

    // then
    assert.deepEqual(results.map((one) => `${one.part}=${one.result}`), ['java=rc1', 'angular=ok', 'agora=ok']);
    assert.ok(!tools.started.some((line) => line.includes('clean install')));
    assert.match(readFileSync(join(sample.out, 'logs/prepare.log'), 'utf8'), /\[ERROR\] no jar/);
  });

  it('leaves the unit tests out with `without`: JaCoCo shows the pages the last test run left', async () => {
    // given
    const sample = sampleRepo();
    const tools = stubTools(sample);

    // when
    const { results } = await run(sample, tools, { without: ['junit'] });

    // then
    assert.ok(!tools.started.includes(JUNIT));
    assert.ok(tools.started.includes('argus/api-contracts: mvn -B clean test'));
    assert.ok(!results.some((one) => one.tool === 'junit'));
    assert.equal(readFileSync(join(sample.out, 'tools/jacoco/common/index.html'), 'utf8'), '<title>JaCoCo of common</title>');
    assert.match(readFileSync(join(sample.out, 'tools/jacoco/reporting/index.html'), 'utf8'),
      /No coverage yet\. .*<code>npm run all-without-junit<\/code> leaves them out/s);
  });

  it("runs the unit tests alone: counts the failed tests, writes JaCoCo's pages again, keeps the rest", async () => {
    // given
    const sample = sampleRepo();
    await run(sample, stubTools(sample), { without: ['junit'] });
    const tools = stubTools(sample);

    // when
    const { results, resultLine } = await run(sample, tools, { only: ['junit'] });

    // then
    assert.deepEqual(tools.started, ['.: git rev-parse --short=8 HEAD', JUNIT]);
    assert.deepEqual(results.map((one) => `${one.tool}/${one.part}=${one.result}:${one.count ?? '-'}`), [
      'junit/common=ok:0', 'jacoco/common=ok:-', 'junit/reporting=ok:0', 'jacoco/reporting=ok:-', 'junit/server=ok:1',
      'jacoco/server=ok:-',
    ]);
    assert.match(resultLine, / junit\/server=ok:1 /);
    const summaryTools = summaryOf(sample).results.map((one) => one.tool);
    assert.deepEqual(summaryTools.slice(0, 5), ['jacoco', 'jacoco', 'jacoco', 'jacoco', 'prepare']);
    assert.equal(summaryTools.filter((tool) => tool === 'junit').length, 3);
    assert.equal(readFileSync(join(sample.out, 'tools/jacoco/reporting/index.html'), 'utf8'),
      '<title>JaCoCo of reporting, tested</title>');
    assert.match(readFileSync(join(sample.out, 'tools/jacoco/update/index.html'), 'utf8'), /No coverage: /);
  });

  it('records a module without test results as failed; its old results and JaCoCo page are gone', async () => {
    // given
    const sample = sampleRepo();
    write(join(sample.repo, 'bkend/server/target/surefire-reports/TEST-old.xml'), '<testsuite tests="9" failures="0">');

    // when
    const { results } = await run(sample, stubTools(sample, { failing: ['junit'] }), { only: ['junit'] });

    // then
    assert.deepEqual(results.filter((one) => one.tool === 'junit').map((one) => `${one.part}=${one.result}`),
      ['common=rc1', 'reporting=rc1', 'server=rc1']);
    assert.match(readFileSync(join(sample.out, 'tools/jacoco/common/index.html'), 'utf8'), /No coverage yet/);
  });

  it('serves the page folder on 127.0.0.1 only, and nothing outside it', async () => {
    // given
    const sample = sampleRepo();
    write(join(sample.out, 'index.html'), '<title>Argus</title>');
    write(join(sample.out, 'tools/pmd/common/index.html'), '<title>PMD</title>');
    const server = await serveFolder(sample.out, 0);
    const { address, port } = server.address() as AddressInfo;
    const get = (path: string) => fetch(`http://127.0.0.1:${port}${path}`);

    try {
      // then
      assert.equal(address, '127.0.0.1');
      const index = await get('/');
      assert.equal(index.status, 200);
      assert.match(index.headers.get('content-type') ?? '', /text\/html/);
      assert.equal(await index.text(), '<title>Argus</title>');
      assert.equal(await (await get('/tools/pmd/common/')).text(), '<title>PMD</title>');
      assert.equal((await get('/..%2frepo%2ffrend%2freporting%2fpackage.json')).status, 404);
      assert.equal((await get('/missing.html')).status, 404);
    } finally {
      server.close();
    }
  });
});
