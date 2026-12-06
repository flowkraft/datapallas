// Argus's page (page/argus-page.ts), built into a temporary folder on sample outputs: SpotBugs ran on bkend/common and
// wrote its page, PMD failed on every module with a log, Spotless ran on bkend/server without writing its page, the
// other tools have not run. Every entry of the menu has its page, nothing loads from the network, "not run yet" and a
// failed tool's log show, and every text from outside is escaped.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';

import { Window } from 'happy-dom';

import { buildArgusPage, LOG_TAIL_LINES } from '../page/argus-page.ts';
import { QUALITY_TOOLS, toolLog, toolPage } from '../page/quality-tools.ts';
import { type RunSummary, SUMMARY_FILE } from '../page/run-summary.ts';

describe("Argus's page", () => {
  const out = mkdtempSync(join(tmpdir(), 'argus-report-'));
  const window = new Window();
  const parse = (file: string) => new window.DOMParser().parseFromString(readFileSync(join(out, file), 'utf8'),
    'text/html');
  const write = (file: string, text: string) => {
    mkdirSync(dirname(join(out, file)), { recursive: true });
    writeFileSync(join(out, file), text);
  };
  const menu = () => [...parse('index.html').querySelectorAll('nav a')];
  /** The entry of the part labelled `label` in the group of the tool `toolId`. */
  const entry = (label: string, toolId: string) => {
    const group = QUALITY_TOOLS.find((tool) => tool.id === toolId)?.title;
    const details = [...parse('index.html').querySelectorAll('nav details')]
      .find((one) => one.querySelector('summary')?.firstChild?.textContent === group);
    return [...details?.querySelectorAll('a') ?? []].find((link) => link.firstChild?.textContent?.startsWith(label));
  };

  before(async () => {
    write(toolPage('spotbugs', 'common'), '<!DOCTYPE html><title>SpotBugs</title><h1>SpotBugs: common</h1>');
    write(toolLog('pmd'), [...Array.from({ length: 100 }, (_, at) => `[INFO] line ${at}`),
      '[ERROR] <script>alert(1)</script> failed'].join('\n'));
    const summary: RunSummary = {
      started: '2026-12-05T23:00:00Z', finished: '2026-12-05T23:40:00Z', commit: 'c0ffee12', results: [
        { tool: 'spotbugs', part: 'common', result: 'ok', count: 12 },
        ...['common', 'update', 'reporting', 'server'].map((part) => ({ tool: 'pmd', part, result: 'rc1' as const })),
        { tool: 'spotless', part: 'server', result: 'ok', count: 3 },
      ],
    };
    write(SUMMARY_FILE, JSON.stringify(summary));
    await buildArgusPage(out, false);
  });

  after(async () => {
    await window.happyDOM.close();
    rmSync(out, { recursive: true, force: true });
  });

  it('shows the API contracts first, then one group per quality tool, closed, and every entry has its page', () => {
    // when
    const groups = [...parse('index.html').querySelectorAll('nav details > summary')]
      .map((summary) => summary.firstChild?.textContent ?? '');
    const missing = menu().map((link) => link.getAttribute('href') ?? '').filter((href) => {
      const [file, id] = href.split('#');
      return !existsSync(join(out, file)) || (id !== undefined && !parse(file).getElementById(id));
    });

    // then
    assert.deepEqual(groups, ['API contracts', ...QUALITY_TOOLS.map((tool) => tool.title)]);
    assert.ok(groups.includes('JaCoCo (Code Coverage)'));
    assert.deepEqual([...parse('index.html').querySelectorAll('nav details[open]')], []);
    for (const tool of QUALITY_TOOLS) assert.match(tool.title, /^\S.* \([A-Z]\w*( [A-Z]\w*)?\)$/, tool.title);
    assert.deepEqual(missing, []);
    assert.ok(menu().some((link) => link.getAttribute('href') === 'api-contracts/index.html#rest'));
    assert.equal(parse('index.html').querySelector('iframe')?.getAttribute('name'), 'view');
    assert.equal(parse('index.html').querySelector('base')?.getAttribute('target'), 'view');
  });

  it("shows a tool's own page once it ran, with its count", () => {
    // when
    const spotbugs = entry('bkend/common', 'spotbugs');

    // then
    assert.equal(spotbugs?.getAttribute('href'), toolPage('spotbugs', 'common'));
    assert.equal(spotbugs?.querySelector('.count')?.textContent, '12');
  });

  it('says "not run yet" for a tool that has not run', () => {
    // when
    const eslint = entry('Angular app', 'eslint');
    const status = parse(eslint?.getAttribute('href') ?? '');

    // then
    assert.equal(eslint?.getAttribute('class'), 'not-run');
    assert.match(status.body.textContent ?? '', /Not run yet\. npm run all in argus\//);
  });

  it("shows the end of a failed tool's log, escaped, and says when a tool wrote no page", () => {
    // when
    const pmd = entry('bkend/server', 'pmd');
    const status = parse(pmd?.getAttribute('href') ?? '');
    const spotless = parse(entry('bkend/server', 'spotless')?.getAttribute('href') ?? '');

    // then
    assert.equal(pmd?.querySelector('.count')?.textContent, 'rc1');
    assert.match(status.body.textContent ?? '', /ended with exit code 1/);
    const shown = status.querySelector('pre')?.textContent?.split('\n') ?? [];
    assert.equal(shown.length, LOG_TAIL_LINES);
    assert.equal(shown.at(-1), '[ERROR] <script>alert(1)</script> failed');
    assert.equal(status.querySelector('script'), null);
    assert.match(spotless.body.textContent ?? '', /ended well but wrote no page/);
  });

  it('loads nothing from the network, so it opens offline by double-click', () => {
    // given
    const pages = ['index.html', 'overview.html', ...readdirSync(join(out, 'status')).map((file) => join('status', file))];

    // when
    const remote = pages.flatMap((file) => [...readFileSync(join(out, file), 'utf8')
      .matchAll(/\b(?:src|href)="((?:https?:)?\/\/[^"]*)"/g)].map((found) => `${file}: ${found[1]}`));

    // then
    assert.deepEqual(remote, []);
    assert.ok(pages.length > 2 + QUALITY_TOOLS.length);
  });
});
