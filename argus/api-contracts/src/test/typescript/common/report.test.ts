// The contracts report (report/build.ts), written into a temporary folder without its tools: its entries in Argus's
// menu list every API of contracts/, the public ones first; every warning shows with what, why and where; a failing
// contract shows red; nothing loads from the network, so it opens offline; and it shows what these tests do not prove.
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';

import { Window } from 'happy-dom';

import { buildReport } from '../../../../report/build.ts';
import { APIS } from '../../../../report/catalogue.ts';
import { moduleDir } from '../../../../report/folders.ts';
import { contractsMenu, notProven, stateOf } from '../../../../report/page.ts';
import type { Warning } from '../../../../report/sources.ts';

describe('the contracts report', () => {
  const out = mkdtempSync(join(tmpdir(), 'contracts-report-'));
  const window = new Window();
  let warnings: Warning[] = [];
  let menu = '';
  let html = '';

  before(async () => {
    const inputs = await buildReport(out, false);
    warnings = inputs.warnings;
    menu = contractsMenu(inputs, (id) => `#${id}`);
    html = readFileSync(join(out, 'index.html'), 'utf8');
  });

  after(async () => {
    await window.happyDOM.close();
    rmSync(out, { recursive: true, force: true });
  });

  const page = () => new window.DOMParser().parseFromString(html, 'text/html');

  it("lists every API of contracts/ in Argus's menu, the public APIs first", () => {
    // given
    const folders = readdirSync(join(moduleDir, 'contracts'), { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name !== 'common').map((entry) => entry.name);

    // when
    const links = [...new window.DOMParser().parseFromString(menu, 'text/html').querySelectorAll('a')]
      .map((link) => link.getAttribute('href'));
    const listed = APIS.filter((api) => links.includes(`#${api.id}`));

    // then
    assert.deepEqual(folders.filter((folder) => !listed.some((api) => api.folders.includes(folder))), []);
    assert.deepEqual(listed.map((api) => api.isPublic), [...listed.map((api) => api.isPublic)].sort().reverse());
    assert.ok(APIS.every((api) => page().getElementById(api.id)), 'each menu entry has its page');
  });

  it('shows every warning once, with what, why and where in its tooltip', () => {
    // when
    const tips = [...page().querySelectorAll('.warn')].map((mark) => mark.getAttribute('data-tip') ?? '');

    // then
    assert.ok(warnings.length > 0);
    assert.deepEqual(tips.sort(), warnings.map((warning) => `What: ${warning.what}\nWhy: ${warning.why}\nWhere: `
      + `${warning.where}`).sort());
  });

  it('shows a failing contract red, and one that did not run as not run', () => {
    // when
    const failed = stateOf({ passed: 3, failed: 1 });
    const notRun = stateOf(undefined);

    // then
    assert.deepEqual(failed, { css: 'failed', words: '1 failed, 3 passed' });
    assert.equal(notRun.css, 'not-run');
    assert.match(html, /tr\.failed td[^{]*\{[^}]*#b42318/);
  });

  it('loads nothing from the network, so it opens offline by double-click', () => {
    // given
    const pages = ['index.html', ...readdirSync(join(out, 'views')).map((file) => join('views', file))];

    // when
    const remote = pages.flatMap((file) => [...readFileSync(join(out, file), 'utf8')
      .matchAll(/\b(?:src|href)="((?:https?:)?\/\/[^"]*)"/g)].map((found) => `${file}: ${found[1]}`));

    // then
    assert.deepEqual(remote, []);
    assert.ok(pages.includes(join('views', 'swagger-rest.html')));
  });

  it("shows the README's list of what these tests do not prove", () => {
    // when
    const items = [...page().querySelectorAll('#not-proven li')].map((item) => item.textContent ?? '');

    // then
    assert.ok(notProven().length >= 4);
    assert.equal(items.length, notProven().length);
  });
});
