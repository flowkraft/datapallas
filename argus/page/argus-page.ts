// Argus's page, target/argus-report/index.html: the left menu (Overview, the API contracts, then one group per quality
// tool; each group opens and closes) and an iframe filling the right area, which shows the clicked entry. The contracts
// report is written beside it (api-contracts/, by the module's buildReport); each tool's page is where its step of
// Argus's command wrote it (quality-tools.ts). A part that has not run, or that failed, gets a page of Argus's own
// (status/). Everything opens offline: no address leaves the folder, and every text from outside is escaped.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { buildReport } from '../api-contracts/report/build.ts';
import { contractsMenu, escape, type Inputs, MENU_STYLE } from '../api-contracts/report/page.ts';
import { argusReportDir } from './folders.ts';
import { type Part, QUALITY_TOOLS, type QualityTool, toolLog, toolPage } from './quality-tools.ts';
import { type PartResult, readSummary, resultOf, type RunSummary } from './run-summary.ts';

/** How many of a failed tool's last log lines its page shows. */
export const LOG_TAIL_LINES = 60;

/** One entry of a tool's group: the part, its result in the last run, and the page it shows. */
export interface Entry {
  part: Part;
  result?: PartResult;
  href: string;
}

export interface Group {
  tool: QualityTool;
  entries: Entry[];
}

const STYLE = `
* { box-sizing: border-box; }
body { margin: 0; font: 14px/1.45 system-ui, sans-serif; color: #1d232b; display: flex; height: 100vh; }
nav > a.top { font-weight: 600; }
nav details { margin-top: 6px; }
nav summary { cursor: pointer; padding: 5px 12px; font-weight: 600; }
nav summary .count { float: right; margin-right: 4px; }
nav details a { padding-left: 28px; }
nav details h2 { margin-left: 28px; }
nav a.not-run { color: #8792a2; }
iframe { flex: 1; height: 100vh; border: 0; }
`;

const PAGE_STYLE = `
body { margin: 0; padding: 8px 28px 40px; font: 14px/1.45 system-ui, sans-serif; color: #1d232b; }
h1 { font-size: 22px; } code { font: 12px ui-monospace, monospace; background: #f3f5f8; padding: 0 3px; }
pre { background: #f7f8fa; border: 1px solid #e3e7ed; padding: 8px; overflow-x: auto; font-size: 12px; }
table { border-collapse: collapse; } td, th { border: 1px solid #d8dde5; padding: 3px 8px; text-align: left; }
th { background: #f3f5f8; } .failed { color: #b42318; font-weight: 600; } .not-run { color: #8792a2; }
.ok { color: #166534; }
`;

/** Selects the clicked entry, keeps it in the address (#<its page>) and shows it again when the page is reopened, its
 * group opened (the groups start closed). */
const SCRIPT = `
var links = Array.prototype.slice.call(document.querySelectorAll('nav a'));
var view = document.querySelector('iframe');
function choose(href) {
  links.forEach(function (a) {
    var current = a.getAttribute('href') === href;
    a.classList.toggle('current', current);
    if (current && a.closest('details')) a.closest('details').open = true;
  });
}
links.forEach(function (a) {
  a.addEventListener('click', function () {
    choose(a.getAttribute('href'));
    try { history.replaceState(null, '', '#' + a.getAttribute('href')); } catch (e) { /* the address stays */ }
  });
});
var asked = decodeURIComponent(location.hash.slice(1));
if (links.some(function (a) { return a.getAttribute('href') === asked; })) { view.src = asked; choose(asked); }
`;

/** One of Argus's own pages, in its look: `body` is HTML, with everything from outside escaped. */
export const page = (title: string, body: string) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escape(title)}</title>
<style>${PAGE_STYLE}</style>
</head>
<body>
${body}
</body>
</html>
`;

const stateCss = (result: PartResult | undefined) => !result ? 'not-run' : result.result === 'ok' ? 'ok' : 'failed';

const stateWords = (result: PartResult | undefined) => !result ? 'not run yet'
  : result.result === 'ok' ? 'ok' : `ended with exit code ${result.result.slice(2)}`;

/** The last LOG_TAIL_LINES lines of a tool's log, or none when it has no log. */
function logTail(out: string, tool: string): string | undefined {
  const file = join(out, toolLog(tool));
  if (!existsSync(file)) return undefined;
  return readFileSync(file, 'utf8').trimEnd().split('\n').slice(-LOG_TAIL_LINES).join('\n');
}

/** Argus's own page for a part that shows no tool page: not run yet, failed, or run without writing its page. */
function statusPage(out: string, tool: QualityTool, part: Part, result: PartResult | undefined): string {
  const title = `${tool.title}: ${part.label}`;
  if (!result) {
    return page(title, `<h1>${escape(title)}</h1>
<p class="not-run">Not run yet. <code>npm run all</code> in <code>argus/</code> runs every tool and writes this page
again (argus/README.md).</p>
<p>${escape(tool.title)} checks ${escape(tool.checks)}.</p>`);
  }
  const tail = logTail(out, tool.id);
  const own = existsSync(join(out, toolPage(tool.id, part.id)))
    ? `<p>What it wrote: <a href="../${escape(toolPage(tool.id, part.id))}">its page</a>.</p>` : '';
  const why = result.result === 'ok' ? 'It ended well but wrote no page.'
    : `It ${escape(stateWords(result))} (recorded, never gating).`;
  return page(title, `<h1>${escape(title)}</h1>
<p class="failed">${why}</p>
${own}
${tail === undefined ? `<p>It left no log (${escape(toolLog(tool.id))}).</p>`
    : `<p>The end of its log, <a href="../${escape(toolLog(tool.id))}">${escape(toolLog(tool.id))}</a>:</p>
<pre>${escape(tail)}</pre>`}`);
}

/** The part's entry: the tool's own page when it ran and wrote one, Argus's status page otherwise. */
function entryOf(out: string, summary: RunSummary | undefined, tool: QualityTool, part: Part): Entry {
  const result = resultOf(summary, tool.id, part.id);
  const own = toolPage(tool.id, part.id);
  if (result?.result === 'ok' && existsSync(join(out, own))) return { part, result, href: own };
  const href = `status/${tool.id}-${part.id}.html`;
  writeFileSync(join(out, href), statusPage(out, tool, part, result));
  return { part, result, href };
}

const countWords = (result: PartResult | undefined) => !result ? ''
  : result.result !== 'ok' ? result.result : result.count === undefined ? '' : String(result.count);

function groupHtml({ tool, entries }: Group): string {
  const failed = entries.some((entry) => stateCss(entry.result) === 'failed');
  const counts = entries.flatMap((entry) => entry.result?.count === undefined ? [] : [entry.result.count]);
  const total = failed ? 'failed' : counts.length ? String(counts.reduce((sum, count) => sum + count, 0)) : '';
  return `<details><summary>${escape(tool.title)}<span class="count${failed ? ' failed' : ''}">${total}</span>`
    + `</summary>
${entries.map((entry) => `<a href="${escape(entry.href)}" class="${stateCss(entry.result)}"`
    + ` title="${escape(`${tool.title}, ${entry.part.label}: ${stateWords(entry.result)}`)}">${escape(entry.part.label)}`
    + `<span class="count${stateCss(entry.result) === 'failed' ? ' failed' : ''}">${escape(countWords(entry.result))}`
    + '</span></a>').join('\n')}
</details>`;
}

function overviewPage(summary: RunSummary | undefined, groups: Group[]): string {
  const run = summary
    ? `<p>The last run: started ${escape(summary.started)}${summary.finished ? `, ended ${escape(summary.finished)}`
      : ', not ended (still running, or stopped)'}${summary.commit ? `, on commit <code>${escape(summary.commit)}</code>`
      : ''}.</p>`
    : '<p class="not-run">Argus has not run here yet: <code>npm run all</code> in <code>argus/</code> (argus/README.md).</p>';
  const rows = groups.flatMap(({ tool, entries }) => entries.map((entry) => `<tr><td>${escape(tool.title)}</td>`
    + `<td><a href="${escape(entry.href)}">${escape(entry.part.label)}</a></td>`
    + `<td class="${stateCss(entry.result)}">${escape(stateWords(entry.result))}</td>`
    + `<td>${entry.result?.count ?? ''}</td></tr>`)).join('\n');
  return page('Argus: DataPallas quality', `<h1>Argus: DataPallas quality</h1>
${run}
<p>The API contracts are the first group of the menu; each quality tool follows, one entry per Java module or app.</p>
<table><tr><th>Tool</th><th>Part</th><th>Last run</th><th>Findings</th></tr>
${rows}</table>`);
}

function indexPage(inputs: Inputs, groups: Group[]): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Argus: DataPallas quality</title>
<base target="view">
<style>${MENU_STYLE}${STYLE}</style>
</head>
<body>
<nav>
<a href="overview.html" class="top current">Overview</a>
<details><summary>API contracts</summary>
${contractsMenu(inputs, (id) => `api-contracts/index.html#${id}`)}
</details>
${groups.map(groupHtml).join('\n')}
</nav>
<iframe name="view" src="overview.html" title="The chosen entry of the menu"></iframe>
<script>${SCRIPT}</script>
</body>
</html>
`;
}

/** Writes Argus's page into `out` from what the last run left there; `copyTools: false` leaves the contracts report's
 * tools out (its pages then say so). */
export async function buildArgusPage(out = argusReportDir, copyTools = true): Promise<{ groups: Group[] }> {
  rmSync(join(out, 'status'), { recursive: true, force: true });
  mkdirSync(join(out, 'status'), { recursive: true });
  const inputs = await buildReport(join(out, 'api-contracts'), copyTools);
  const summary = readSummary(out);
  const groups = QUALITY_TOOLS.map((tool) => ({
    tool, entries: tool.parts.map((part) => entryOf(out, summary, tool, part)),
  }));
  writeFileSync(join(out, 'overview.html'), overviewPage(summary, groups));
  writeFileSync(join(out, 'index.html'), indexPage(inputs, groups));
  return { groups };
}
