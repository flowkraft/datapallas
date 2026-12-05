// The report's index.html: a page per API (the public APIs first) and the pages Areas, Glossary, Warnings and "What
// these tests do not prove"; the address's #<id> shows one. Its menu is in Argus's left menu (contractsMenu). All
// data is inlined; the tools' pages (views/) are embedded in iframes.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { areasFile, callables, homes } from '../src/test/typescript/common/areas.ts';
import { type Api, APIS, COMMON_CONTRACTS, type Contract } from './catalogue.ts';
import { moduleDir, reportDir } from './folders.ts';
import {
  contractFile, contractFiles, dataWidgetContracts, glossary, repoDir, type Result, type Warning,
} from './sources.ts';

export const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

/** `text` with its `backticked` parts as code. */
const prose = (text: string) => escape(text).replace(/`([^`]+)`/g, '<code>$1</code>');

export interface Inputs {
  results: Map<string, Result>;
  warnings: Warning[];
  /** Whether springdoc's spec was there (npm run report:openapi). */
  springdoc: boolean;
  /** The CLI help files (npm run report:cli), by file name. */
  cliHelp: Map<string, string>;
}

/** A contract's state in the last run: its CSS class and words. */
export function stateOf(result: Result | undefined): { css: string; words: string } {
  if (!result) return { css: 'not-run', words: 'not run' };
  if (result.failed > 0) return { css: 'failed', words: `${result.failed} failed, ${result.passed} passed` };
  return { css: 'passed', words: `${result.passed} passed` };
}

export function warningHtml(warning: Warning): string {
  const tip = `What: ${warning.what}\nWhy: ${warning.why}\nWhere: ${warning.where}`;
  return `<li class="warning"><span class="warn" tabindex="0" title="${escape(tip)}" data-tip="${escape(tip)}">!</span>`
    + ` <code>${escape(warning.what)}</code> <span class="why">${prose(warning.why)}</span></li>`;
}

const contractsOf = (api: Api): Contract[] => (api.id === 'web-components'
  ? [...api.contracts, ...dataWidgetContracts()] : api.contracts);

function contractsTable(contracts: Contract[], results: Map<string, Result>): string {
  const rows = contracts.map((contract) => {
    const state = stateOf(results.get(contract.test));
    return `<tr class="${state.css}"><td>${prose(contract.what)}</td><td><code>${escape(contract.test)}</code></td>`
      + `<td><span class="level ${contract.level}">${contract.level}</span></td><td class="state">${state.words}</td></tr>`;
  }).join('\n');
  return `<table class="contracts"><tr><th>Contract</th><th>Test</th><th>Check level</th><th>Last run</th></tr>
${rows}</table>`;
}

function fileTable(path: string, open: boolean): string {
  const file = contractFile(path);
  const rows = file.lines.map(({ at, text }) => `<tr><td class="at">${at}</td>${text.split(' | ')
    .map((cell) => `<td>${escape(cell)}</td>`).join('')}</tr>`).join('\n');
  return `<details${open ? ' open' : ''}><summary><code>contracts/${escape(path)}</code> (${file.lines.length} lines)`
    + `</summary><pre class="header">${escape(file.header)}</pre><table class="file">${rows}</table></details>`;
}

function example(path: string): string {
  const file = join(repoDir, path);
  if (!existsSync(file)) return '';
  const lines = readFileSync(file, 'utf8').split('\n');
  const shown = lines.slice(0, 80).join('\n') + (lines.length > 80 ? `\n... (${lines.length - 80} more lines)` : '');
  return `<details><summary>Shipped example: <code>${escape(path)}</code></summary><pre>${escape(shown)}</pre></details>`;
}

function cliView(cliHelp: Map<string, string>): string {
  if (cliHelp.size === 0) {
    return '<p class="note">The help of each command is not in this report yet: <code>npm run report:cli</code> writes '
      + "it (Argus's command runs it). The command tree below is picocli's, from cli/commands.txt.</p>";
  }
  // each file: the command's full name, then its help (CliHelp)
  const commands = [...cliHelp.values()].map((text) => ({
    command: text.slice(0, text.indexOf('\n')), help: text.slice(text.indexOf('\n') + 1),
  })).sort((a, b) => a.command.localeCompare(b.command));
  return `<div class="cli-help">${commands.map(({ command, help }) => `<details><summary><code>${escape(command)}`
    + `</code></summary><pre>${escape(help)}</pre></details>`).join('\n')}</div>`;
}

function view(api: Api, inputs: Inputs): string {
  if (!api.view) return '';
  if (api.view === 'cli-help') return `<h2>The commands (picocli's help)</h2>${cliView(inputs.cliHelp)}`;
  const note = api.view === 'swagger-rest' && !inputs.springdoc
    ? '<p class="note warn-note">springdoc\'s spec is not in this report: <code>npm run report:openapi</code> saves '
      + 'it from a started server. Shown below: the endpoints of contracts/rest/endpoints.txt alone.</p>' : '';
  return `<h2>In its tool</h2>${note}<iframe src="views/${api.view}.html" title="${escape(api.title)}"></iframe>`;
}

function apiSection(api: Api, inputs: Inputs): string {
  const warnings = inputs.warnings.filter((warning) => warning.api === api.id);
  const files = contractFiles(api);
  return `<section id="${api.id}" class="page">
<h1>${escape(api.title)} <span class="badge ${api.isPublic ? 'public' : 'internal'}">${api.isPublic ? 'public API'
    : 'internal API'}</span></h1>
<dl>
<dt>What it is for</dt><dd>${prose(api.purpose)}</dd>
<dt>Who calls it</dt><dd>${prose(api.callers)}</dd>
<dt>Its area</dt><dd>${prose(api.area)}</dd>
<dt>Sign-in</dt><dd>${prose(api.signIn)}</dd>
</dl>
${view(api, inputs)}
<h2>Its contracts</h2>
${contractsTable(contractsOf(api), inputs.results)}
<h2>Warnings (${warnings.length})</h2>
${warnings.length ? `<ul class="warnings">${warnings.map(warningHtml).join('\n')}</ul>` : '<p>None.</p>'}
<h2>The contract files</h2>
${files.map((path) => fileTable(path, !api.view && files.length < 4)).join('\n')}
${api.examples.map(example).join('\n')}
</section>`;
}

function areasSection(): string {
  const { areas, moves, pairs } = areasFile();
  const calls = callables();
  const rows = areas.map((area) => {
    const mine = calls.filter((call) => homes(areas, call.api, call.words).join() === area.id);
    const list = (api: string) => mine.filter((call) => call.api === api).map((call) => `<code>${escape(
      call.item.replace(/^(rest|cli) /, ''))}</code>`).join('<br>') || '-';
    return `<tr><td><code>${area.id}</code><br>${area.kind}</td><td>${prose(area.useCases)}<br><em>${prose(area.why)}`
      + `</em></td><td>${list('rest')}</td><td>${list('cli')}</td></tr>`;
  }).join('\n');
  const moveRows = moves.map((move) => `<tr><td>${move.api} <code>${escape(move.pattern)}</code></td><td>${escape(
    move.to)}</td><td>${escape(move.todo)}</td><td>${prose(move.why)}</td></tr>`).join('\n');
  const pairRows = pairs.map((pair) => `<tr><td><code>${escape(pair.command)}</code></td><td>${pair.rest === '-' ? '-'
    : `<code>${escape(pair.rest)}</code>`}</td><td>${prose(pair.why)}</td></tr>`).join('\n');
  return `<section id="areas" class="page"><h1>Areas, and the CLI &lt;-&gt; REST mapping</h1>
<p>Each area is a domain boundary around one use case (contracts/common/areas.txt, the README's Conventions). Its
endpoints and commands side by side: the same use case in REST and in the CLI.</p>
<table class="areas"><tr><th>Area</th><th>Use cases, and why</th><th>REST today</th><th>CLI today</th></tr>
${rows}</table>
<h2>CLI &lt;-&gt; REST, command by command</h2>
<p>Each command the CLI runs and its REST counterpart, or none and why (the <code>pair</code> lines of areas.txt). The
endpoints with no command are listed by area above.</p>
<table><tr><th>CLI</th><th>REST</th><th>Why</th></tr>${pairRows}</table>
<h2>What moves (Phase 3)</h2>
<table><tr><th>Today</th><th>Moves to</th><th>TODO</th><th>Why</th></tr>${moveRows}</table></section>`;
}

function glossarySection(results: Map<string, Result>): string {
  const { concepts, decided } = glossary();
  const names = (list: string[]) => list.map((name) => `<code>${escape(name)}</code>`).join(', ') || '-';
  const rows = concepts.map((concept) => `<tr><td>${escape(concept.concept)}</td><td>${names(concept.java)}</td>`
    + `<td>${names(concept.rest)}</td><td>${names(concept.cli)}</td><td>${names(concept.webComponent)}</td>`
    + `<td>${names(Object.values(concept.otherNames).flat())}</td></tr>`).join('\n');
  return `<section id="glossary" class="page"><h1>Glossary</h1>
<p>One name per concept, in each layer's own style (contracts/common/glossary.json). Today's other names are warnings
where they are used.</p>
<table><tr><th>Concept</th><th>Java</th><th>REST</th><th>CLI</th><th>Web components</th><th>Other names today</th></tr>
${rows}</table>
<h2>Decided</h2><ul>${Object.entries(decided).map(([question, answer]) => `<li><strong>${escape(question)}</strong>: `
    + `${prose(answer)}</li>`).join('')}</ul>
<h2>The checks every API relies on</h2>${contractsTable(COMMON_CONTRACTS, results)}</section>`;
}

function warningsSection(warnings: Warning[]): string {
  const groups = APIS.map((api) => ({ api, mine: warnings.filter((warning) => warning.api === api.id) }))
    .filter(({ mine }) => mine.length > 0);
  const elsewhere = warnings.filter((warning) => !APIS.some((api) => api.id === warning.api));
  return `<section id="warnings" class="page"><h1>Warnings (${warnings.length})</h1>
<p>What is not aligned yet: each entry of known-departures.json, each untyped body and each old name. Hover or focus the
mark for what, why and where.</p>
${groups.map(({ api, mine }) => `<h2>${escape(api.title)} (${mine.length})</h2><p>On the page <a href="#${api.id}">`
    + `${escape(api.title)}</a>.</p>`).join('\n')}
${elsewhere.length ? `<h2>Of no API above (${elsewhere.length})</h2><ul class="warnings">${elsewhere.map(warningHtml)
    .join('\n')}</ul>` : ''}</section>`;
}

/** The README's list "What these tests do not prove", as it is written there. */
export function notProven(): string[] {
  const readme = readFileSync(join(moduleDir, 'README.md'), 'utf8');
  const start = readme.indexOf('**What these tests do not prove**');
  const block = readme.slice(start, readme.indexOf('\n\n', readme.indexOf('\n- ', start)));
  return block.split('\n- ').slice(1).map((item) => item.replace(/\s*\n\s*/g, ' ').trim());
}

function notProvenSection(): string {
  return `<section id="not-proven" class="page"><h1>What these tests do not prove</h1>
<p>Each has its own proof (the README, "How the contract tests work").</p>
<ul>${notProven().map((item) => `<li>${prose(item)}</li>`).join('\n')}</ul></section>`;
}

function worst(api: Api, results: Map<string, Result>): string {
  const states = contractsOf(api).map((contract) => stateOf(results.get(contract.test)).css);
  return ['failed', 'not-run', 'passed'].find((css) => states.includes(css)) ?? 'not-run';
}

function overview(inputs: Inputs): string {
  const rows = APIS.map((api) => {
    const count = inputs.warnings.filter((warning) => warning.api === api.id).length;
    return `<tr><td><a href="#${api.id}">${escape(api.title)}</a></td><td>${api.isPublic ? 'public' : 'internal'}</td>`
      + `<td class="${worst(api, inputs.results)}">${worst(api, inputs.results).replace('-', ' ')}</td><td>${count}</td></tr>`;
  }).join('\n');
  const run = join(moduleDir, 'target', 'surefire-reports');
  return `<section id="overview" class="page"><h1>DataPallas API contracts</h1>
<p>Each API's contracts, how its tests check them, the state of the last test run${existsSync(run) ? '' : ' (no test run'
    + ' found: <code>npm test</code>)'}, and what is not aligned yet.</p>
<table><tr><th>API</th><th>Kind</th><th>Contracts</th><th>Warnings</th></tr>${rows}</table>
<p class="legend">Check levels, strongest first: <span class="level started-server">started-server</span> requests to
the started server; <span class="level executed">executed</span> the real code run in the test's process;
<span class="level metadata">metadata</span> what the real framework registered; <span class="level text">text</span>
sources read as text.</p></section>`;
}

const STYLE = `
* { box-sizing: border-box; }
body { margin: 0; font: 14px/1.45 system-ui, sans-serif; color: #1d232b; display: flex; height: 100vh; }
main { flex: 1; overflow-y: auto; padding: 8px 28px 40px; }
.page { display: none; } .page.shown { display: block; }
h1 { font-size: 22px; } h2 { font-size: 16px; margin-top: 26px; }
dl { display: grid; grid-template-columns: 130px 1fr; gap: 4px 12px; } dt { font-weight: 600; } dd { margin: 0; }
table { border-collapse: collapse; margin: 6px 0; } td, th { border: 1px solid #d8dde5; padding: 3px 8px;
  vertical-align: top; text-align: left; } th { background: #f3f5f8; }
td.at { color: #8792a2; text-align: right; }
code { font: 12px ui-monospace, monospace; background: #f3f5f8; padding: 0 3px; border-radius: 3px; }
pre { background: #f7f8fa; border: 1px solid #e3e7ed; padding: 8px; overflow-x: auto; font-size: 12px; }
pre.header { white-space: pre-wrap; }
iframe { width: 100%; height: 75vh; border: 1px solid #d8dde5; border-radius: 4px; }
.badge { font-size: 11px; padding: 2px 8px; border-radius: 10px; vertical-align: middle; }
.badge.public { background: #dcfce7; color: #166534; } .badge.internal { background: #e2e8f0; color: #334155; }
tr.failed td, td.failed { background: #fee4e2; color: #b42318; font-weight: 600; }
tr.passed td.state, td.passed { color: #166534; } tr.not-run td.state, td.not-run { color: #8792a2; }
.level { font-size: 11px; padding: 1px 6px; border-radius: 8px; background: #e2e8f0; white-space: nowrap; }
.level.started-server { background: #dcfce7; } .level.executed { background: #e0f2fe; }
.level.metadata { background: #fef9c3; } .level.text { background: #f1f5f9; color: #5b6573; }
ul.warnings { list-style: none; padding: 0; } li.warning { margin: 4px 0; }
.warn { position: relative; display: inline-block; width: 18px; height: 18px; border-radius: 50%; background: #f59e0b;
  color: #fff; font-weight: 700; text-align: center; line-height: 18px; cursor: help; }
.warn:hover::after, .warn:focus::after { content: attr(data-tip); position: absolute; left: 24px; top: -4px; z-index: 5;
  white-space: pre-wrap; width: 520px; background: #1d232b; color: #fff; font-weight: 400; text-align: left;
  padding: 8px 10px; border-radius: 6px; font-size: 12px; line-height: 1.4; }
.why { color: #5b6573; } .note { color: #5b6573; } .warn-note { color: #8a5a00; }
`;

/** The look of Argus's left menu, whose first group is contractsMenu. */
export const MENU_STYLE = `
nav { width: 260px; flex: none; overflow-y: auto; background: #f3f5f8; border-right: 1px solid #d8dde5; padding: 12px 0; }
nav h2 { font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: #5b6573; margin: 14px 16px 4px; }
nav a { display: flex; justify-content: space-between; padding: 5px 16px; color: inherit; text-decoration: none; }
nav a:hover, nav a.current { background: #e2e8f0; }
nav .count { color: #8a5a00; font-size: 12px; }
nav .count.failed { color: #b42318; font-weight: 600; }
`;

const SCRIPT = `
function show() {
  var id = location.hash.slice(1) || 'overview';
  if (!document.getElementById(id)) id = 'overview';
  document.querySelectorAll('.page').forEach(function (page) { page.classList.toggle('shown', page.id === id); });
}
addEventListener('hashchange', show); show();
`;

/** The contracts' entries of Argus's left menu: Overview, the public APIs, the internal ones, then the pages across
 * the APIs. `link` makes each entry's address from its page's id. */
export function contractsMenu(inputs: Pick<Inputs, 'results' | 'warnings'>, link: (id: string) => string): string {
  const entry = (api: Api) => {
    const count = inputs.warnings.filter((warning) => warning.api === api.id).length;
    const failed = worst(api, inputs.results) === 'failed';
    return `<a href="${escape(link(api.id))}">${escape(api.title)}<span class="count${failed ? ' failed' : ''}">`
      + `${failed ? 'failing' : count || ''}</span></a>`;
  };
  return `<a href="${escape(link('overview'))}">Overview</a>
<h2>Public APIs</h2>
${APIS.filter((api) => api.isPublic).map(entry).join('\n')}
<h2>Internal APIs</h2>
${APIS.filter((api) => !api.isPublic).map(entry).join('\n')}
<h2>Across the APIs</h2>
<a href="${escape(link('areas'))}">Areas (CLI &lt;-&gt; REST)</a>
<a href="${escape(link('glossary'))}">Glossary</a>
<a href="${escape(link('warnings'))}">Warnings<span class="count">${inputs.warnings.length}</span></a>
<a href="${escape(link('not-proven'))}">What these tests do not prove</a>`;
}

export function indexHtml(inputs: Inputs): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>DataPallas API contracts</title>
<style>${STYLE}</style>
</head>
<body>
<main>
${overview(inputs)}
${APIS.map((api) => apiSection(api, inputs)).join('\n')}
${areasSection()}
${glossarySection(inputs.results)}
${warningsSection(inputs.warnings)}
${notProvenSection()}
</main>
<script>${SCRIPT}</script>
</body>
</html>
`;
}

/** The CLI help files `npm run report:cli` wrote, by file name. */
export function cliHelpFiles(): Map<string, string> {
  const folder = join(reportDir, 'cli');
  if (!existsSync(folder)) return new Map();
  return new Map(readdirSync(folder).filter((file) => file.endsWith('.txt')).sort()
    .map((file) => [file, readFileSync(join(folder, file), 'utf8')]));
}
