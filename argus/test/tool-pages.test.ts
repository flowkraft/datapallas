// The readers of the tools that have no page of their own (tool-pages/), each on a short sample of what the tool prints:
// Spotless's documented check output, prettier --check's lines, javac's Error Prone warnings; ESLint run through its
// API on a sample folder (one run, its own HTML page and the count); the counts of PMD's, CPD's, SpotBugs' and surefire's XML.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { ESLint } from 'eslint';

import { type EslintClass, eslintRun } from '../tool-pages/eslint-run.ts';
import { errorProneWarnings, javacWarningsPage } from '../tool-pages/javac-warnings.ts';
import { prettierCheckPage, unformattedFiles } from '../tool-pages/prettier-check.ts';
import { cpdDuplications, pmdViolations, spotbugsBugs, surefireCounts } from '../tool-pages/report-counts.ts';
import { spotlessDifferences, spotlessPage } from '../tool-pages/spotless-console.ts';

describe("the tools' pages Argus writes", () => {
  it("reads Spotless's differences by module, a file without a hunk on line 1", () => {
    // given
    const consoleText = [
      '[INFO] --- spotless:2.43.0:check (default-cli) @ rb-common ---',
      '[ERROR] Failed to execute goal com.diffplug.spotless:spotless-maven-plugin:2.43.0:check (default-cli) on project '
        + 'rb-common: The following files had format violations:',
      '[ERROR]     src/main/java/com/x/Foo.java',
      '[ERROR]         @@ -10,7 +10,7 @@',
      '[ERROR]         -\tint  x=1;',
      '[ERROR]         +\tint x = 1;',
      '[ERROR]     src/main/java/com/x/Bar.java',
      "[ERROR] Run 'mvn spotless:apply' to fix these violations.",
      '[ERROR] Failed to execute goal com.diffplug.spotless:spotless-maven-plugin:2.43.0:check (default-cli) on project '
        + 'rb-server: The following files had format violations:',
      '[ERROR]     src/main/java/com/y/<Baz>.java',
      '[ERROR]         @@ -3 +3 @@',
      '[ERROR]         -a',
      '[ERROR]         +b',
      "[ERROR] Run 'mvn spotless:apply' to fix these violations.",
    ].join('\n');

    // when
    const found = spotlessDifferences(consoleText);

    // then
    assert.deepEqual([...found.keys()], ['rb-common', 'rb-server']);
    assert.deepEqual(found.get('rb-common'), [
      { file: 'src/main/java/com/x/Foo.java', line: 10, change: '- int  x=1; | + int x = 1;' },
      { file: 'src/main/java/com/x/Bar.java', line: 1, change: 'format differs' },
    ]);
    assert.match(spotlessPage('Spotless: bkend/server', found.get('rb-server') ?? []), /&lt;Baz&gt;\.java/);
  });

  it('lists the files prettier --check would format, without its closing line', () => {
    // given
    const output = ['Checking formatting...', '[warn] src/app/a.component.ts', '[warn] src/styles.scss',
      '[warn] Code style issues found in 2 files. Run Prettier with --write to fix.'].join('\n');

    // when
    const files = unformattedFiles(output);

    // then
    assert.deepEqual(files, ['src/app/a.component.ts', 'src/styles.scss']);
    assert.match(prettierCheckPage('Prettier', files), /2 file\(s\)/);
    assert.deepEqual(unformattedFiles('Checking formatting...\nAll matched files use Prettier code style!'), []);
  });

  it("reads javac's DefaultCharset and NullAway warnings once each, by module, and nothing else", () => {
    // given
    const repo = '/var/x/reportburster';
    const nullAway = `[WARNING] ${repo}/bkend/common/src/test/java/com/s/CubeTest.java:[266,22] [NullAway] `
      + 'dereferenced expression script is @Nullable';
    const consoleText = [
      nullAway, '    (see http://t.uber.com/nullaway )',
      `[WARNING] ${repo}/bkend/server/src/main/java/com/f/Io.java:[12,40] [DefaultCharset] Implicit use of the `
        + 'platform default charset',
      '    (see https://errorprone.info/bugpattern/DefaultCharset)',
      `[WARNING] ${repo}/bkend/server/src/main/java/com/f/Io.java:[20,5] [deprecation] old() in Io has been deprecated`,
      nullAway,
    ].join('\n');

    // when
    const warnings = errorProneWarnings(consoleText);

    // then
    assert.deepEqual(warnings.map((warning) => [warning.module, warning.file, warning.line, warning.check]), [
      ['common', 'bkend/common/src/test/java/com/s/CubeTest.java', 266, 'NullAway'],
      ['server', 'bkend/server/src/main/java/com/f/Io.java', 12, 'DefaultCharset'],
    ]);
    assert.match(javacWarningsPage('Error Prone', warnings), /dereferenced expression script is @Nullable/);
  });

  it("runs ESLint once through its API: ESLint's own HTML page and the count", async () => {
    // given
    const app = mkdtempSync(join(tmpdir(), 'argus-eslint-'));
    writeFileSync(join(app, 'eslint.config.mjs'), "export default [{ rules: { 'no-unused-vars': 'warn' } }];\n");
    writeFileSync(join(app, 'sample.js'), 'const unused = 1;\n');

    try {
      // when
      const { html, count } = await eslintRun(ESLint as unknown as EslintClass, { cwd: app }, ['sample.js']);

      // then
      assert.equal(count, 1);
      assert.match(html, /ESLint Report/);
      assert.match(html, /unused/);
    } finally {
      rmSync(app, { recursive: true, force: true });
    }
  });

  it("counts PMD's violations, CPD's duplications, SpotBugs' bugs and surefire's tests from their XML", () => {
    // given
    const pmdXml = '<pmd><file name="A.java"><violation beginline="1" rule="NPathComplexity">x</violation>'
      + '<violation beginline="9" rule="CyclomaticComplexity">y</violation></file></pmd>';
    const cpdXml = '<pmd-cpd><duplication lines="20" tokens="100"><file path="A.java"/><file path="B.java"/>'
      + '</duplication></pmd-cpd>';
    const spotbugsXml = '<BugCollection><BugInstance type="DM_DEFAULT_ENCODING"/><BugInstance type="EI_EXPOSE_REP"/>'
      + '<BugInstance type="SQL_INJECTION"/></BugCollection>';
    const surefireXml = '<?xml version="1.0" encoding="UTF-8"?>\n<testsuite xmlns:xsi="x" name="a.ATest" time="1.2" '
      + 'tests="12" errors="1" skipped="2" failures="3">\n<testcase name="one" classname="a.ATest" time="0.1"/>';

    // then
    assert.equal(pmdViolations(pmdXml), 2);
    assert.equal(cpdDuplications(cpdXml), 1);
    assert.equal(spotbugsBugs(spotbugsXml), 3);
    assert.equal(pmdViolations('<pmd></pmd>'), 0);
    assert.deepEqual(surefireCounts(surefireXml), { tests: 12, failed: 4 });
    assert.deepEqual(surefireCounts('<testsuite name="b.BTest" tests="5">'), { tests: 5, failed: 0 });
  });
});
