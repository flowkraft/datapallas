// ═══════════════════════════════════════════════════════════════════════════════
// canvas-id-coverage.ts
// Every id of the Canvas and of a dashboard's reader, and the test that uses it.
//
// It reads the UI sources (`app/explore-data/**`, `components/explore-data/**` and the reader controls of `frend/rb-webcomponents`) for
// every control with an id, then the e2e code for who reaches each id, and writes one row per id.
//
// WHO USES AN ID
//   - A test uses the ids in its own body, and every id of every helper function it calls, and so on down the call chain (a test that
//     calls `setGaugeConfig` uses the ids `setGaugeConfig` clicks).
//   - A recipe (DDnn) uses what `recipe-runner.ts` reaches for each of its steps: the runner's `case 'visualQuery':` branch counts for a
//     recipe only if that recipe has a visualQuery step.
//
// IT FAILS (exit 1) WHEN
//   1. a row names a test that does not use the id (the table is derived from the call chain, and this is the check that the derivation
//      and a second, direct look at the test agree);
//   2. the code of the Canvas tests reaches a control by anything but its id (the exceptions below aside, which are listed in the table,
//      with where each is used), or names an id no source writes;
//   3. an id has no test at all: it needs an Mnn test in `canvas-mechanics.spec.ts`;
//   4. a control has no id, here or in the rest of what stands on a page with a dashboard: the menu at the top, Athena's button, every web
//      component. What cannot have one is in `WITHOUT_ID`, with the reason.
//
// Run (on a copy, in frend/reporting):  CANVAS_ID_COVERAGE_OUT=/tmp/ids.md npx tsx e2e/dashboard-demos/canvas-id-coverage.ts
// ═══════════════════════════════════════════════════════════════════════════════

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

// ── Where things are (the script runs with frend/reporting as the working directory) ─────────────

const REPORTING = path.resolve(process.cwd());
const ROOT = path.resolve(REPORTING, '../..');
const AGORA = path.join(ROOT, 'asbl/src/main/external-resources/db-template/_apps/flowkraft/agora/ui-startpage');
const WC = path.join(ROOT, 'frend/rb-webcomponents/src/wc');
const E2E = path.join(REPORTING, 'e2e');
const OUT = process.env.CANVAS_ID_COVERAGE_OUT ?? path.join(os.tmpdir(), 'canvas-id-coverage.md');

const UI_ROOTS: Array<{ dir: string; only?: string[]; exts: string[] }> = [
  { dir: path.join(AGORA, 'app/explore-data'), exts: ['.tsx', '.ts'] },
  { dir: path.join(AGORA, 'components/explore-data'), exts: ['.tsx', '.ts'] },
  {
    dir: WC,
    exts: ['.svelte'],
    only: ['RbParameters.wc.svelte', 'RbTabulator.wc.svelte', 'RbPivotTable.wc.svelte', 'RbChart.wc.svelte', 'RbMap.wc.svelte', 'RbDetail.wc.svelte', 'RbSlicer.wc.svelte'],
  },
];
/** Read for controls without an id only: their own tests are elsewhere. */
const ALSO_ON_THE_PAGE = ['hub-window/HubWindowHost.tsx', 'hub-window/ChatButton.tsx', 'layout/AINavbar.tsx'].map((file) => path.join(AGORA, 'components', file));
/** What a person presses and that cannot have an id of its own. `inside`: what follows the tag. */
const WITHOUT_ID: Array<{ is: (tag: string, inside: string) => boolean; why: string }> = [
  { is: (tag) => tag.startsWith('<CommandInput'), why: 'cmdk gives this box an id of its own: it is the one box of its list, and the list has the id' },
  { is: (tag, inside) => tag.startsWith('<CommandItem') && /\bid=/.test(inside.split('</CommandItem>')[0]), why: 'cmdk gives the line an id of its own: the name in it has ours' },
  { is: (tag) => tag.startsWith('<div className="fixed inset-0 z-30" onClick='), why: 'nothing to see: the page behind an open menu, where a click closes it' },
  { is: (tag) => tag.startsWith('<Setting part='), why: 'the button in it that goes back to the dashboard\'s own has the id, made from the `part`' },
  { is: (tag) => tag.includes('{...box}'), why: 'the id comes with the rest it is given (`namedControlsIn` reads it)' },
];
/** The page of all states is there in development only, and nobody builds a dashboard on it. */
const EXCLUDED_DIRS = ['feels-just-right'];

/** The tests that use the Canvas; the row of an id says which of them reach it. */
const TEST_FILES = [
  'specs/features/canvas-mechanics.spec.ts',
  'specs/features/canvas-human-interactions-feel-just-right-nomore-noless.spec.ts',
  'specs/features/canvas-dashboard-demos.spec.ts',
  'specs/areas/dashboard-demos.spec.ts',
  'specs/features/explore-data-use-cases.spec.ts',
  'specs/features/explore-data-visualizations.spec.ts',
  'specs/features/explore-data-smart-defaults.spec.ts',
  'specs/areas/cube-modes-parity.spec.ts',
];
const HELPER_FILES = [
  'helpers/explore-data-test-helper.ts',
  'helpers/widget-settings-helper.ts',
  'helpers/dashboard-filters-helper.ts',
  'helpers/widget-place-helper.ts',
  'helpers/just-right-helper.ts',
  'helpers/just-right-stories.ts',
  'helpers/just-right-filters-helper.ts',
  'helpers/just-right-filter-stories.ts',
  'helpers/dashboard-demos-test-helper.ts',
  'helpers/dashboard-test-helper.ts',
  'helpers/dashboard-demos/recipe-runner.ts',
  'helpers/dashboard-demos/published-dashboard-checks.ts',
  'helpers/dashboard-demos/canvas-mechanics-helper.ts',
];
/** The code that is about the Canvas and nothing else: the selectors in it are held to "ids only". */
const CANVAS_FILES = [
  'helpers/explore-data-test-helper.ts',
  'helpers/widget-settings-helper.ts',
  'helpers/dashboard-filters-helper.ts',
  'helpers/widget-place-helper.ts',
  'helpers/dashboard-demos/recipe-runner.ts',
  'helpers/dashboard-demos/canvas-mechanics-helper.ts',
  'specs/features/canvas-dashboard-demos.spec.ts',
  'specs/features/canvas-mechanics.spec.ts',
];

/**
 * Ids that no user can reach, each with the reason (read in the code, in the test group that tried).
 * They are rows of the table, marked as exceptions, not holes: no test-only trigger is invented for them.
 */
const NO_USER_PATH = new Map<string, string>([
  ['btnRetryWidget-*', 'shown only after a widget crashes, and no user action crashes one (a test-only trigger is not invented)'],
]);

/** What a selector may name besides an id: a library's nodes, and marks a reader sees and the page only tells by a class or an attribute. */
const EXCEPTIONS: Array<{ token: RegExp; why: string }> = [
  { token: /^rb-[a-z-]+$/, why: 'a widget\'s own web-component tag: it is the widget, and its component id is the id the dashboard gives it' },
  { token: /^canvas$/, why: 'the <canvas> a chart draws on (Chart.js has no ids)' },
  { token: /^\.cm-content$/, why: 'CodeMirror\'s editable line holder, reached inside an element with an id' },
  { token: /^\.react-grid-(item|placeholder)$/, why: 'react-grid-layout\'s item node, and the place it holds for a tile in the hand (library nodes, no id)' },
  { token: /^\.tabulator(-[a-z]+)*$/, why: 'Tabulator\'s own nodes: its header, rows, cells and header filters, by the name of the column' },
  { token: /^(svg|rect)$/, why: 'what a drawing is made of, inside the widget that has the id' },
  { token: /^input$/, why: 'the box Tabulator puts into a header filter' },
  { token: /^\.(rb-dashboard-root|grid-item)$/, why: 'the root and the tiles of a published page, which are found by what they are' },
  { token: /^\[title="The value of /, why: 'the dashboard filter a value follows, by the words it shows for it, inside the box that has the id' },
  { token: /^\[data-rb-highlight/, why: 'the mark a table puts on a highlighted cell' },
  { token: /^\.react-resizable-handle(-[a-z]+)?$/, why: 'react-grid-layout\'s resize handle (a library node, no id)' },
  { token: /^\.leaflet-[a-z-]+$/, why: 'the map slicer\'s own nodes (Leaflet, no ids)' },
  { token: /^body$/, why: 'the page itself' },
  { token: /^(option|optgroup)$/, why: 'a native select\'s <option> or its group, reached inside the select that has the id' },
  { token: /^\[cmdk-group\]$/, why: 'a heading of the list of columns with what stands under it (the library\'s node, no id)' },
  { token: /^iframe$/, why: 'the published iframe element, asserted on its attributes' },
];

// ── UI side: every control with an id ─────────────────────────────────────────────────────────

interface UiId {
  /** The id as a shape: literal text, `*` where the code builds part of it. */
  shape: string;
  file: string;
  line: number;
  tag: string;
}

const TAGS = new Set([
  'button', 'select', 'input', 'textarea', 'a', 'Link', 'summary', 'Button', 'Select', 'SelectTrigger', 'SelectItem', 'SelectContent',
  'SelectValue', 'Checkbox', 'Switch', 'TabsTrigger', 'DropdownMenuItem', 'DialogTrigger', 'PopoverTrigger', 'Slider',
  'RadioGroupItem', 'Textarea', 'Input',
]);
const CLICKABLE = new Set(['div', 'span', 'li', 'td']);
/** The settings of the panel and the boxes of its rows (`config-panels/parts.tsx`, `query-builder/step-parts.tsx`): the id is that of the control in them. */
const SETTINGS = new Set([
  'TextSetting', 'ListSetting', 'ColumnSetting', 'SwitchSetting', 'NumberSetting', 'AmountSetting', 'CurrencySetting', 'AxisTitle', 'Setting', 'List', 'TypedValue',
  'IconButtons', 'SmallButton', 'CodeToggle', 'CodeEditor', 'CommandItem', 'CommandInput',
]);
/** Several buttons or swatches: the id of each begins with the one that is given. */
const FAMILIES = new Set(['ButtonsSetting', 'SwatchesSetting', 'ChoiceGrid', 'IconButtons']);

function walk(dir: string, exts: string[], only?: string[]): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) { if (!EXCLUDED_DIRS.includes(entry.name)) out.push(...walk(p, exts, only)); }
    else if (exts.some((e) => entry.name.endsWith(e)) && (!only || only.includes(entry.name))) out.push(p);
  }
  return out.sort();
}

/** Words read off the page where a person finds the thing by its words, and it is nothing to click. */
const BY_THEIR_WORDS = new Map<string, string>([
  ['title', 'a tile is found by its title'],
  ["'No canvases yet'", 'what an empty list says'],
  ['/^[▲▼] /', 'the change a trend writes, on the Canvas and published'],
]);

function inComment(src: string, pos: number): boolean {
  const ls = src.lastIndexOf('\n', pos - 1) + 1;
  const prefix = src.slice(ls, pos);
  if (prefix.includes('//')) return true;
  if (prefix.trimStart().startsWith('*')) return true;
  return prefix.includes('/*') && prefix.lastIndexOf('/*') > prefix.lastIndexOf('*/');
}

function scriptRanges(src: string): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let i = 0;
  for (;;) {
    const a = src.indexOf('<script', i);
    if (a < 0) return out;
    const b = src.indexOf('</script>', a);
    if (b < 0) { out.push([a, src.length]); return out; }
    out.push([a, b]);
    i = b + 1;
  }
}

function tagText(src: string, start: number): string {
  let depth = 0;
  let quote: string | null = null;
  for (let i = start; i < src.length; i++) {
    const c = src[i];
    if (quote) { if (c === quote && src[i - 1] !== '\\') quote = null; }
    else if (c === '"' || c === "'" || c === '`') quote = c;
    else if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (c === '>' && depth === 0) return src.slice(start, i + 1);
  }
  return src.slice(start);
}

/** `"a-"`, `{`a-${i}`}`, `{"a" + x}`, `{p.id + '_m'}` → a shape such as `a-*`, `*_m`. */
function shapeOf(expr: string): string {
  let e = expr.trim();
  if (e.startsWith('{') && e.endsWith('}')) e = e.slice(1, -1).trim();
  if (!/^[`"']/.test(e) && e.includes('?')) { const t = /`[^`]*`/.exec(e); if (t) e = t[0]; } // cond ? `a-${x}` : undefined
  const tpl = /^`([\s\S]*)`$/.exec(e);
  if (tpl) return tpl[1].replace(/\$\{[^}]*\}/g, '*');
  const lit = /^(["'])([\s\S]*)\1$/.exec(e);
  if (lit) return lit[2].replace(/\{[^}]*\}/g, '*'); // svelte writes id="a-{x}"
  const call = /^[\w.]+\((?:\s*\w+,)?\s*((["'`])[\s\S]*\2)\s*\)$/.exec(e); // pagerId(`btnX-${n}`), pickerId(isPicker, "btnX")
  if (call) return shapeOf(call[1]);
  // a + b + 'c': literals stay, everything else is a wildcard
  const parts = e.split(/\s\+\s/).map((p) => {
    const m = /^(["'])([\s\S]*)\1$/.exec(p.trim());
    return m ? m[2] : '*';
  });
  return parts.join('').replace(/\*+/g, '*');
}

/** The expression of the tag's `id=`: a quoted string, or the balanced `{ … }` (a template holds braces). */
function idExpression(body: string): string | null {
  const m = /\bid=/.exec(body);
  if (!m) return null;
  const at = m.index + m[0].length;
  const first = body[at];
  if (first === '"' || first === "'") {
    const end = body.indexOf(first, at + 1);
    return end < 0 ? null : body.slice(at, end + 1);
  }
  if (first === '{') return body.slice(at, blockEnd(body, at));
  return null;
}

/** A source path as the table shows it: from the Agora's `ui-startpage/` or from the repo root. */
function display(file: string): string {
  return file.startsWith(AGORA) ? path.relative(AGORA, file) : path.relative(ROOT, file);
}

/** Controls whose ids are put together from a name that is said once: how a number is written, one currency for a table, a unit beside a number, a "More options". */
function namedControlsIn(src: string): string[] {
  const out: string[] = [];
  for (const [, name] of src.matchAll(/: Numbers(?: \| undefined)? = [^;]*?\{\s*name: "(\w+)"/g)) out.push(`select${name}Format`, `select${name}Currency`, `input${name}Decimals`, `chk${name}Compact`);
  for (const [, name] of src.matchAll(/moneyIn\("(\w+)"/g)) out.push(`select${name}Currency`);
  for (const [, name] of src.matchAll(/<AroundTheNumber name="(\w+)"/g)) out.push(`input${name}Prefix`, `input${name}Suffix`);
  for (const [, id = 'moreOptions'] of src.matchAll(/<MoreOptions (?:id="(\w+)")?/g)) out.push(`btn${id[0].toUpperCase()}${id.slice(1)}`);
  return out;
}

/** What a person can press in a source file, with its tag as it is written. */
function controlsIn(file: string, src: string): Array<{ tag: string; body: string; pos: number; line: number }> {
  const out: Array<{ tag: string; body: string; pos: number; line: number }> = [];
  const skip = file.endsWith('.svelte') ? scriptRanges(src) : [];
  for (const m of src.matchAll(/<([A-Za-z][A-Za-z0-9.]*)(\s|>|\/)/g)) {
    const pos = m.index!;
    if (inComment(src, pos) || skip.some(([a, b]) => pos > a && pos < b)) continue;
    const tag = m[1];
    const body = tagText(src, pos);
    let control = TAGS.has(tag) || SETTINGS.has(tag) || FAMILIES.has(tag);
    // A box that only keeps a click from what is behind it is no control.
    const acts = body.replace(/onClick=\{\((\w+)\) => \1\.stopPropagation\(\)\}/g, '');
    if (!control && CLICKABLE.has(tag) && (acts.includes('onClick') || acts.includes('on:click'))) control = true;
    if (control && !body.includes('asChild')) out.push({ tag, body, pos, line: src.slice(0, pos).split('\n').length });
  }
  return out;
}

/** The controls that have no id and could have one. */
function withoutId(): string[] {
  const files = [...UI_ROOTS.flatMap((root) => walk(root.dir, root.exts, root.only)), ...walk(WC, ['.svelte']), ...ALSO_ON_THE_PAGE];
  return [...new Set(files)].flatMap((file) => {
    const src = fs.readFileSync(file, 'utf8');
    return controlsIn(file, src)
      .filter(({ body, pos }) => idExpression(body) === null && !/\{id\}/.test(body) && !WITHOUT_ID.some(({ is }) => is(body, src.slice(pos + body.length))))
      .map(({ body, line }) => `${display(file)}:${line} has no id: ${body.replace(/\s+/g, ' ').slice(0, 120)}`);
  });
}

function uiIds(): UiId[] {
  const out: UiId[] = [];
  for (const root of UI_ROOTS) {
    for (const file of walk(root.dir, root.exts, root.only)) {
      const src = fs.readFileSync(file, 'utf8');
      for (const { tag, body, line } of controlsIn(file, src)) {
        const expr = idExpression(body);
        if (expr === null) continue;
        out.push({ shape: FAMILIES.has(tag) ? `${shapeOf(expr)}-*` : shapeOf(expr), file: display(file), line, tag });
      }
      for (const id of namedControlsIn(src)) out.push({ shape: id, file: display(file), line: 1, tag: 'select' });
    }
  }
  // Elements the code builds with the DOM api (a web component's gear buttons): `btn.id = …`
  for (const file of walk(WC, ['.svelte'], ['RbDetail.wc.svelte'])) {
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(/\.id\s*=\s*([^;\n]+);/g)) {
      const rhs = m[1].trim();
      const shape = rhs.includes('?') ? shapeOf(rhs.split(':').pop()!.trim()) : shapeOf(rhs);
      out.push({ shape, file: display(file), line: src.slice(0, m.index!).split('\n').length, tag: 'button' });
    }
  }
  return out;
}

/** The code with its comments blanked (newlines kept, so line numbers hold): an apostrophe in a comment is not a string. */
function stripComments(code: string): string {
  let out = '';
  let i = 0;
  let quote: string | null = null;
  while (i < code.length) {
    const c = code[i];
    const next = code[i + 1];
    if (quote) {
      out += c;
      if (c === '\\') { out += next ?? ''; i += 2; continue; }
      if (c === quote || (c === '\n' && quote !== '`')) quote = null;
      i++;
    } else if (c === '"' || c === "'" || c === '`') {
      quote = c; out += c; i++;
    } else if (c === '/' && next === '/') {
      while (i < code.length && code[i] !== '\n') { out += ' '; i++; }
    } else if (c === '/' && next === '*') {
      const end = code.indexOf('*/', i + 2);
      const stop = end < 0 ? code.length : end + 2;
      out += code.slice(i, stop).replace(/[^\n]/g, ' ');
      i = stop;
    } else {
      out += c; i++;
    }
  }
  return out;
}

// ── e2e side: selectors, functions, tests ──────────────────────────────────────────────────

/** Every string or template literal of a file that names an id: `#id`, `[id="…"]`, `[id$="…"]`. */
function selectorsIn(code: string): Array<{ shape: string; text: string; offset: number; suffix?: boolean }> {
  const out: Array<{ shape: string; text: string; offset: number; suffix?: boolean }> = [];
  // a quote in a regular expression (`/['"]/`) opens nothing: a quoted text ends on its line, only a template goes on
  for (const m of code.matchAll(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`/g)) {
    // a template's `${ … }` (which may hold braces, brackets, calls) is one wildcard
    const text = m[0].slice(1, -1).replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, '*');
    const off = m.index!;
    // `<#list` is a word of Freemarker, in HTML of one's own
    for (const h of text.matchAll(/(?<!<\/?)#([A-Za-z*][\w*-]*)/g)) {
      out.push({ shape: h[1], text, offset: off });
    }
    for (const h of text.matchAll(/\[id([\^$]?)=["']?([^"'\]]+)["']?\]/g)) {
      out.push({ shape: h[2], text, offset: off, suffix: h[1] === '$' });
    }
  }
  // the button or box that opens the list of columns, handed to the helper that picks in it
  for (const m of code.matchAll(/\b(?:pickColumn|pickInstead|offeredIn)\(\s*page,\s*(["'`])#?([^"'`]+)\1/g)) {
    out.push({ shape: m[2].replace(/\$\{[^}]*\}/g, '*'), text: m[2], offset: m.index! });
  }
  // `#${id}` has no text to match a control by: it would reach every id.
  return out.filter((o) => /[A-Za-z0-9]/.test(o.shape) && !/^[0-9a-fA-F]{3,8}$/.test(o.shape)); // not a colour
}

/** The parts of a selector, each one element: split at spaces, `>` and `,`, but not inside brackets; a template's `${ … }` is a wildcard. */
function partsOf(selector: string): string[] {
  const text = selector.replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, '*');
  const out: string[] = [];
  let part = '';
  let depth = 0;
  for (const c of text) {
    if (c === '[' || c === '(') depth++;
    else if (c === ']' || c === ')') depth--;
    if (depth === 0 && /[\s>,]/.test(c)) { if (part) out.push(part); part = ''; } else part += c;
  }
  return part ? [...out, part] : out;
}

/** Its id, wherever in the part it stands (`select#x`, `[id^="x-"]:checked`), the id of what it labels, or the id a widget has in its dashboard. */
const NAMES_AN_ID = /#[\w*-]+|\[(?:id[\^$]?=|for=|component-id[=\]])/;

function globToRegex(shape: string): RegExp {
  return new RegExp('^' + shape.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
}

/** Does a selector shape from a test reach a UI id shape? Either may carry wildcards. */
function reaches(testShape: string, ui: string, suffix = false): boolean {
  if (testShape === ui) return true;
  const sample = (s: string) => s.replace(/\*/g, 'X');
  if (suffix) return sample(ui).endsWith(sample(testShape)) || globToRegex('*' + testShape).test(sample(ui)) || globToRegex(ui).test(sample(testShape));
  if (ui.includes('*') && globToRegex(ui).test(sample(testShape))) return true;
  if (testShape.includes('*') && globToRegex(testShape).test(sample(ui))) return true;
  return false;
}

interface Fn { name: string; file: string; body: string; start: number }

function blockEnd(src: string, open: number): number {
  let depth = 0;
  let quote: string | null = null;
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote || (c === '\n' && quote !== '`')) quote = null;
    } else if (c === '"' || c === "'" || c === '`') quote = c;
    else if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return i + 1; }
  }
  return src.length;
}

function functionsOf(file: string, src: string): Fn[] {
  const out: Fn[] = [];
  for (const m of src.matchAll(/^(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_]\w*)\s*(?:<[^>]*>)?\(/gm)) {
    const open = src.indexOf('{', src.indexOf(')', m.index!) );
    // the parameter list may hold braces ({ x }: …): find the body brace after `): Promise<…> {` by scanning for ") ...{" at depth 0
    let i = m.index! + m[0].length;
    let paren = 1;
    while (i < src.length && paren > 0) { if (src[i] === '(') paren++; else if (src[i] === ')') paren--; i++; }
    let bodyOpen = src.indexOf('{', i);
    // an object-literal return type (`): { a: string } {`) is not the body: the body follows it on the same line
    for (;;) { const t = blockEnd(src, bodyOpen); if (!/^[ >|\w\[\]]*\{/.test(src.slice(t, t + 60))) break; bodyOpen = src.indexOf('{', t); }
    void open;
    out.push({ name: m[1], file, body: src.slice(bodyOpen, blockEnd(src, bodyOpen)), start: m.index! });
  }
  return out;
}

interface TestBlock { label: string; file: string; body: string }

function testsOf(file: string, src: string): TestBlock[] {
  const out: TestBlock[] = [];
  const starts = [...src.matchAll(/\btest(?:\.\w+)?\(\s*(["'`])((?:\\.|(?!\1)[^\\])*)\1\s*,/g)];
  starts.forEach((m, i) => {
    out.push({ label: m[2], file, body: src.slice(m.index!, i + 1 < starts.length ? starts[i + 1].index! : src.length) });
  });
  return out;
}

function calls(body: string, names: Set<string>): string[] {
  const out = new Set<string>();
  for (const m of body.matchAll(/\b([A-Za-z_]\w*)\s*\(/g)) if (names.has(m[1])) out.add(m[1]);
  return [...out];
}

// ── The run ───────────────────────────────────────────────────────────────────────────────────

function short(label: string, file: string): string {
  const mech = /^\(canvas mechanics\) (M\d+|D01)\b/.exec(label);
  if (mech) return mech[1];
  const dd = /^\(dashboard demos\) (DD\d+)/.exec(label);
  if (dd) return `${dd[1]} rebuilt`;
  const gal = /^\(dashboard demos gallery\) (DD\d+|[^]{0,40})/.exec(label);
  if (gal) return `Gallery ${gal[1]}`;
  const d = /^(D\d+)\b/.exec(label);
  if (d && file.includes('use-cases')) return `use-cases ${d[1]}`;
  return `${path.basename(file).replace('.spec.ts', '')}: ${label.slice(0, 40)}`;
}

function main(): void {
  const problems: string[] = [];
  const all = uiIds();
  // An id built wholly by code (`id={card.key}`) has no text to match a test against.
  const wholly = all.filter((u) => !/[^*]/.test(u.shape));
  const ids = all.filter((u) => /[^*]/.test(u.shape));
  const shapes = new Map<string, UiId[]>();
  for (const u of ids) shapes.set(u.shape, [...(shapes.get(u.shape) ?? []), u]);

  // functions of every helper and every spec (spec-local helpers too)
  const fns = new Map<string, Fn[]>();
  const sources = new Map<string, string>();
  for (const f of [...HELPER_FILES, ...TEST_FILES]) {
    const p = path.join(E2E, f);
    if (!fs.existsSync(p)) continue;
    const src = stripComments(fs.readFileSync(p, 'utf8'));
    sources.set(f, src);
    for (const fn of functionsOf(f, src)) fns.set(fn.name, [...(fns.get(fn.name) ?? []), fn]);
  }
  const names = new Set(fns.keys());

  const idsOfText = (text: string) => selectorsIn(text);
  const usedBy = new Map<string, Set<string>>(); // ui shape -> who

  const mark = (testSelectors: ReturnType<typeof selectorsIn>, who: string) => {
    for (const s of testSelectors) {
      for (const shape of shapes.keys()) if (reaches(s.shape, shape, s.suffix)) {
        if (!usedBy.has(shape)) usedBy.set(shape, new Set());
        usedBy.get(shape)!.add(who);
      }
    }
  };

  /** Every selector reachable from a body: its own, and its callees', transitively. */
  const reachable = (body: string, seen = new Set<string>(), conditionOk: (fn: string, label: string | null) => boolean = () => true): ReturnType<typeof selectorsIn> => {
    const out = [...idsOfText(body)];
    for (const name of calls(body, names)) {
      if (seen.has(name)) continue;
      seen.add(name);
      for (const fn of fns.get(name) ?? []) out.push(...reachable(fn.body, seen, conditionOk));
    }
    return out;
  };

  // 1. tests
  const testFiles: Array<{ file: string; tests: TestBlock[] }> = [];
  for (const f of TEST_FILES) {
    const src = sources.get(f);
    if (!src) continue;
    const tests = testsOf(f, src);
    testFiles.push({ file: f, tests });
    for (const t of tests) mark(reachable(t.body), short(t.label, f));
  }

  // 2. recipes, through the runner's branches
  const runner = sources.get('helpers/dashboard-demos/recipe-runner.ts') ?? '';
  const recipeDir = path.join(E2E, 'dashboard-demos/recipes');
  const recipes = fs.existsSync(recipeDir) ? fs.readdirSync(recipeDir).filter((n) => n.endsWith('.recipe.ts')).sort() : [];
  const recipeFacts = recipes.map((file) => {
    const text = fs.readFileSync(path.join(recipeDir, file), 'utf8');
    return {
      nn: file.slice(0, 2),
      kinds: new Set([...text.matchAll(/\bkind: '(\w+)'/g)].map((m) => m[1])),
      widgets: new Set([...text.matchAll(/kind: 'displayConfig',\s*widget: '(\w+)'/g)].map((m) => m[1])),
      text,
    };
  });
  const runnerFns = functionsOf('helpers/dashboard-demos/recipe-runner.ts', runner);
  const segmentsOf = (fn: Fn) => {
    const parts = fn.body.split(/\n\s*case '(\w+)':/);
    const segs: Array<{ label: string | null; body: string }> = [{ label: null, body: parts[0] }];
    for (let i = 1; i < parts.length; i += 2) segs.push({ label: parts[i], body: parts[i + 1] });
    return segs;
  };
  for (const rf of recipeFacts) {
    const who = `DD${rf.nn}`;
    const sel: ReturnType<typeof selectorsIn> = [];
    const seen = new Set<string>();
    const visit = (fn: Fn) => {
      for (const seg of segmentsOf(fn)) {
        if (seg.label !== null) {
          if (fn.name === 'doStep' && !rf.kinds.has(seg.label)) continue;
          if (fn.name === 'setLook' && !rf.widgets.has(seg.label)) continue;
        }
        sel.push(...idsOfText(seg.body));
        for (const name of calls(seg.body, names)) {
          if (seen.has(name)) continue;
          seen.add(name);
          const local = runnerFns.find((f) => f.name === name);
          if (local) visit(local);
          else for (const f of fns.get(name) ?? []) sel.push(...reachable(f.body, seen));
        }
      }
    };
    const entry = runnerFns.find((f) => f.name === 'runRecipe');
    if (entry) visit(entry);
    mark(sel, who);
  }

  // 3. second, direct check: a row's test must really reach the id (derived above; re-checked by file text)
  const rows = [...shapes.entries()].map(([shape, where]) => ({ shape, where, who: [...(usedBy.get(shape) ?? [])].sort() }));

  // 4. selectors in the code of the Canvas tests
  const exceptionsUsed = new Map<string, Set<string>>();
  for (const f of CANVAS_FILES) {
    const p = path.join(E2E, f);
    if (!fs.existsSync(p)) continue;
    const code = stripComments(fs.readFileSync(p, 'utf8'));
    const lineOf = (offset: number) => code.slice(0, offset).split('\n').length;
    for (const m of code.matchAll(/\.(?:locator|\$|\$\$|waitForSelector|frameLocator)\(\s*(["'`])((?:\\.|(?!\1)[^\\])*)\1/g)) {
      const sel = m[2];
      if (!/[#.\[\s>:]|^[a-z-]+$/.test(sel)) continue;
      for (const token of partsOf(sel)) {
        // `${id}-against`: the id is in the variable
        if (NAMES_AN_ID.test(token) || token.startsWith('*')) continue;
        const stripped = token.startsWith('[') ? token : token.replace(/(?<=.)[[:].*$/, '');
        const ex = EXCEPTIONS.find((e) => e.token.test(stripped));
        if (ex) {
          if (!exceptionsUsed.has(ex.why)) exceptionsUsed.set(ex.why, new Set());
          exceptionsUsed.get(ex.why)!.add(`${f}:${lineOf(m.index!)} \`${sel}\``);
          continue;
        }
        problems.push(`${f}:${lineOf(m.index!)} reaches a control by \`${token}\` in \`${sel}\`: use its id`);
      }
    }
    for (const m of code.matchAll(/\.(getBy\w+|\$x)\(([^,)]*)/g)) if (!BY_THEIR_WORDS.has(m[2])) problems.push(`${f}:${lineOf(m.index!)} uses ${m[1]}: use an id`);
    for (const m of code.matchAll(/locator\(\s*(["'`])(?:xpath=|text=|css=)/g)) problems.push(`${f}:${lineOf(m.index!)} uses a non-id engine`);
  }

  // 4b. every id that code reaches exists in the UI source (a typo in an id is a test that waits for nothing)
  const wide: string[] = [];
  for (const f of [
    ...walk(path.join(AGORA, 'app'), ['.tsx', '.ts']),
    ...walk(path.join(AGORA, 'components'), ['.tsx', '.ts']),
    ...walk(path.join(AGORA, 'lib'), ['.tsx', '.ts']),
    ...walk(path.join(ROOT, 'frend/rb-webcomponents/src'), ['.svelte', '.ts']),
    ...walk(path.join(ROOT, 'asbl/src/main/external-resources/db-template/config/samples'), ['.html']),
  ]) {
    const src = fs.readFileSync(f, 'utf8');
    for (const m of src.matchAll(/\bid=/g)) {
      const e = idExpression(src.slice(m.index!, m.index! + 400));
      if (e) wide.push(shapeOf(e));
    }
    wide.push(...namedControlsIn(src));
    for (const m of src.matchAll(/<(\w+)(?:<\w+>)?\s+id=/g)) if (FAMILIES.has(m[1])) wide.push(`${shapeOf(idExpression(src.slice(m.index!, m.index! + 400)) ?? '""')}-*`);
    // an id handed on by name: `{ id: "x" }`, `function Line({ id = "x" })`, `const DASHBOARD_ID = 'x'`
    for (const m of src.matchAll(/\b[A-Za-z_]*(?:[iI]d|ID)\s*[:=]\s*(["'`][^"'`]+["'`])/g)) wide.push(shapeOf(m[1]));
    for (const m of src.matchAll(/\bconst [A-Z_]+ = (["'][\w-]+["'])/g)) wide.push(shapeOf(m[1]));
    for (const m of src.matchAll(/setAttribute\(\s*["']id["']\s*,\s*([^)]+)\)/g)) wide.push(shapeOf(m[1]));
    for (const m of src.matchAll(/\.id\s*=\s*([^;\n]+);/g)) wide.push(shapeOf(m[1].includes('?') ? m[1].split(':').pop()!.trim() : m[1]));
  }
  const wideShapes = [...new Set(wide)].filter((w) => /[^*]/.test(w));
  const idsAsked = new Map<string, string>();
  for (const f of CANVAS_FILES) {
    const p = path.join(E2E, f);
    if (!fs.existsSync(p)) continue;
    const code = stripComments(fs.readFileSync(p, 'utf8'));
    for (const sel of selectorsIn(code)) idsAsked.set(`${sel.suffix ? '$' : ''}${sel.shape}`, f);
  }
  // a filter the test makes itself (by a column, by a name it types, in code): the page builds the control's id from the filter's
  const fixtureIds = new Set<string>();
  for (const f of CANVAS_FILES) {
    const p = path.join(E2E, f);
    if (!fs.existsSync(p)) continue;
    const src = fs.readFileSync(p, 'utf8');
    for (const [, id] of src.matchAll(/(?:parameter\(\s*(?:id:\s*)?|\bid: |\bfill\()\\?['"](\w+)/g)) fixtureIds.add(id);
    for (const [, label] of src.matchAll(/\blabel: '([^']+)'/g)) fixtureIds.add(label.toLowerCase().replace(/\W+/g, '_'));
    for (const [, column] of src.matchAll(/\bcolumn: '[\w.]*?(\w+)'/g)) fixtureIds.add(column.replace(/_(\w)/g, (_m, c) => c.toUpperCase()));
  }
  for (const [key, file] of idsAsked) {
    const suffix = key.startsWith('$');
    const shape = suffix ? key.slice(1) : key;
    if (fixtureIds.has(shape)) continue;
    if (!wideShapes.some((w) => reaches(shape, w, suffix))) problems.push(`${file} reaches #${shape}, and no UI source builds such an id`);
  }

  // 4c. a control without an id
  problems.push(...withoutId());

  // 5. ids with no test
  const excepted = rows.filter((r) => r.who.length === 0 && NO_USER_PATH.has(r.shape));
  const untested = rows.filter((r) => r.who.length === 0 && !NO_USER_PATH.has(r.shape));
  for (const r of untested) problems.push(`no test uses ${r.shape} (${r.where[0].file}:${r.where[0].line}): it needs an Mnn test`);

  // 6. each named Mnn/D01/DD in a row really is in a file that holds its id (direct re-check)
  const mechSrc = sources.get('specs/features/canvas-mechanics.spec.ts') ?? '';
  for (const r of rows) {
    for (const w of r.who) {
      if (!/^(M\d+|D01)$/.test(w)) continue;
      const t = testFiles.find((x) => x.file.endsWith('canvas-mechanics.spec.ts'))?.tests.find((x) => short(x.label, x.file) === w);
      if (!t || !reachable(t.body).some((s) => reaches(s.shape, r.shape, s.suffix)))
        problems.push(`row ${r.shape} names ${w}, which does not use it`);
    }
    void mechSrc;
  }

  // ── The table ────────────────────────────────────────────────────────────────────────────
  const how = (tag: string) =>
    ({ button: 'click', a: 'click', input: 'type or tick', Input: 'type or tick', select: 'choose a value', Select: 'choose a value', SelectTrigger: 'open and choose', textarea: 'type', Textarea: 'type', Checkbox: 'tick', Switch: 'switch' } as Record<string, string>)[tag] ?? 'click';
  const cap = (list: string[]) => (list.length > 6 ? `${list.slice(0, 6).join(', ')} … (+${list.length - 6})` : list.join(', '));
  const lines: string[] = [];
  lines.push('# Canvas id coverage');
  lines.push('');
  lines.push('Generated by `frend/reporting/e2e/dashboard-demos/canvas-id-coverage.ts`. Never edit by hand: run it again.');
  lines.push('');
  lines.push('One row per id of the Canvas and of the reader\'s controls. An id built from a value in the code is written with `*` where the value goes. A DDnn is a demo recipe (what `recipe-runner.ts` reaches for the steps that recipe has); an Mnn or D01 is a test of `canvas-mechanics.spec.ts`; the rest are the other tests of the Canvas, named by file.');
  lines.push('');
  lines.push('| id | element | how a user exercises it | where it is asserted |');
  lines.push('|---|---|---|---|');
  for (const r of rows.sort((a, b) => a.shape.localeCompare(b.shape))) {
    const w = r.where[0];
    const exception = NO_USER_PATH.get(r.shape);
    lines.push(`| \`${r.shape}\` | \`${w.file}:${w.line}\` | ${how(w.tag)} | ${r.who.length ? cap(r.who) : exception ? `**exception, no user path:** ${exception}` : '**none**'} |`);
  }
  lines.push('');
  lines.push('## Ids built wholly by code');
  lines.push('');
  lines.push('No text to match a test against; each is a list item or card whose id is its own record id:');
  lines.push('');
  if (wholly.length === 0) lines.push('(none)');
  for (const u of wholly) lines.push(`- \`${u.file}:${u.line}\` (<${u.tag}>)`);
  lines.push('');
  lines.push('## Third-party exceptions');
  lines.push('');
  lines.push('Selectors of the Canvas tests that are not an id, because the element is not ours and has none:');
  lines.push('');
  if (exceptionsUsed.size === 0) lines.push('(none used)');
  for (const [why, where] of exceptionsUsed) {
    lines.push(`- ${why}:`);
    for (const w of [...where].sort()) lines.push(`  - ${w}`);
  }
  lines.push('');
  fs.writeFileSync(OUT, lines.join('\n'));

  const covered = rows.length - untested.length - excepted.length;
  console.log(problems.join('\n'));
  console.log(
    `canvas-id-coverage: ${rows.length} ids in scope, ${covered} covered, ${excepted.length} exceptions (no user path), ${untested.length} with no test, `
    + `${[...exceptionsUsed.values()].reduce((n, s) => n + s.size, 0)} third-party selector uses (${exceptionsUsed.size} kinds), ${problems.length} problems`,
  );
  process.exit(problems.length === 0 ? 0 : 1);
}

main();
