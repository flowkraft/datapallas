// ═══════════════════════════════════════════════════════════════════════════════
// canvas-parity.ts
// Is the canvas a recipe built the canvas that ships? (section 9.4)
//
// `normalizeCanvas` reduces a canvas — the shipped `*.canvas.json`, or what the server saved for the
// rebuilt one — to what a person's choices decide. `assertSameCanvas` compares the two and, when
// they differ, says which widget and which setting, in the order the Canvas shows them.
//
// WIDGETS ARE MATCHED BY ORDER AND TYPE. The rebuilt widgets get new ids, so ids are never compared;
// the Nth widget of each side must be the same type, and then everything below it must agree.
//
// WHAT IS LEFT OUT, AND WHY (each is a line in KNOWN_GAPS or in `normalizeWidget`)
//
//   ids, `queryResults`, `selectedWidgetId`, `editMode`, `filterValues`, versions, `columns`, `shape`:
//     the state of the session, not a choice.
//   A SQL / script widget's leftover Visual query: it started on a table, the query replaced it.
//   `generatedSql` whitespace: the builder's text, compared with its blanks collapsed.
//   A param's `control` / `widget`: the shipped files say `control`, the dialog writes `widget`;
//     ShareDialog reads `control ?? widget`, so they are one setting.
//   `required: false`, a `[]` default and a default compared as text: the same value written two ways.
//   Tabulator `options.autoColumns: true` / `options.pagination: false`: the widget's defaults. `paginationCounter`: the panel
//     writes it with the rows per page.
//   `columnSettings`: only `columnTitle` is compared (a cube seeds number formats of its own), and of a cube's columns only the
//     titles the shipped canvas says: the others are the cube's labels, which it gives by itself.
//   The widget's own bookkeeping, which no person chooses: `_auto_*` (what the auto-pick filled in),
//     and what it marks as filled in where the shipped canvas says nothing (a cube's
//     number format, the canvas's currency, a chart's title, order, top, stacking and goal); and a Visual query's `kind: 'table'`, empty bucket maps,
//     `executeVersion` and the `sql` it echoes next to `generatedSql`.
//   What an earlier widget type left behind: a value's `field` and number format on a chart, table, pivot or
//     detail, a table's `{options: {layout, autoColumns}}` or a chart's DSL on a value, gauge, progress,
//     trend or sankey.
//   A gauge `min` of 0: the box shows 0, and typing 0 over 0 writes nothing.
//   The panel's three default gauge bands, when the shipped gauge has none of its own.
//   A cube dimension's grain: `OrderDate.month` and `OrderDate` + `granularities` say one thing.
//   `ASC` / `DESC` in the builder's SQL: its case is not a choice.
// ═══════════════════════════════════════════════════════════════════════════════

import { expect } from '@playwright/test';

type Json = Record<string, any>;

/**
 * What the Canvas cannot say today. Each entry is a FINDING the run reports, not a hole in the
 * test: the shipped canvas holds a value for which the Canvas has no control, so the rebuilt one
 * cannot. The entry names the setting; the comparison then skips exactly that and nothing else.
 */
export const KNOWN_GAPS: ReadonlyArray<{
  /** The widget type the gap is on. */
  widget: string;
  /** The key of `displayConfig` left out of the comparison. */
  key: string;
  /** Why the Canvas cannot set it. */
  why: string;
  /** When set, only the keys inside `key` listed here are left out (a band's colour, not its limit). */
  only?: (cfg: Json) => boolean;
}> = [
  {
    widget: 'map',
    key: 'regionField',
    why: 'the Map panel offers a region field only for a region map; a pin or grid map is placed by its two coordinates',
    only: (cfg) => cfg.mapType !== undefined && cfg.mapType !== 'region',
  },
  {
    widget: 'map',
    key: 'region',
    why: 'the Map panel starts every map on the world countries and keeps the pick when the type changes; a pin or grid map reads no region',
    only: (cfg) => cfg.mapType !== undefined && cfg.mapType !== 'region',
  },
  {
    widget: 'gauge',
    key: 'bands',
    why: 'the Gauge panel gives its colored ranges the colors of their place; others are for the code view',
    only: (cfg) => Array.isArray(cfg.bands) && cfg.bands.some((b) => b?.color !== undefined),
  },
];

// ── Reading a canvas ──────────────────────────────────────────────────────────

/** The state of a canvas, whichever way it comes: `{state: {...}}`, `{state: "…json…"}` or the state itself. */
export function stateOf(canvas: Json): Json {
  const s = canvas.state ?? canvas;
  return typeof s === 'string' ? JSON.parse(s) : s;
}

const collapse = (s: unknown) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : s);

function normalizeParam(p: Json): Json {
  let def = p.defaultValue;
  if (Array.isArray(def) && def.length === 0) def = undefined;
  if (def === '' || def === null) def = undefined;
  const out: Json = {
    id: p.id,
    type: p.type,
    label: p.label,
    defaultValue: def === undefined ? undefined : Array.isArray(def) ? def.map(String) : String(def),
    required: p.required === false ? undefined : p.required,
    min: p.min,
    max: p.max,
    maxLength: p.maxLength,
    pattern: p.pattern,
    control: p.control,
    format: p.format,
    choices: p.choices,
    searchable: p.searchable,
  };
  return stripUndefined(out);
}

function stripUndefined(o: any): any {
  if (Array.isArray(o)) return o.map(stripUndefined);
  if (o && typeof o === 'object') {
    const r: Json = {};
    for (const [k, v] of Object.entries(o)) if (v !== undefined) r[k] = stripUndefined(v);
    return r;
  }
  return o;
}

function normalizeDataSource(ds: Json | null | undefined): Json | null {
  if (!ds) return null;
  // A SQL or script widget started on a table and keeps that table's leftovers in a Visual query
  // it no longer reads; what it answers with is its `sql` / `script`, so only that is compared.
  if (ds.mode === 'sql') return stripUndefined({ mode: 'sql', sql: collapse(ds.sql) });
  if (ds.mode === 'script') return stripUndefined({ mode: 'script', script: String(ds.script).replace(/\r\n/g, '\n').trim() });
  const out: Json = { ...ds };
  if (out.generatedSql !== undefined) out.generatedSql = upperDirection(collapse(out.generatedSql));
  // A Visual query is read by its `generatedSql`; the `sql` next to it is that text, run.
  delete out.sql;
  delete out.executeVersion;
  // The rows behind a click (#21) are written from the Visual query whenever the Canvas runs it, and
  // the 25 originals were shipped before it: the query they come from is compared, they are not.
  delete out.rowsSql;
  delete out.rowsFields;
  if (out.script !== undefined) out.script = String(out.script).replace(/\r\n/g, '\n').trim();
  const vq = out.visualQuery;
  if (vq) {
    out.visualQuery = {
      ...vq,
      aggregations: undefined,
      summarize: (vq.summarize ?? []).map((a: Json) => ({ ...a, aggregation: String(a.aggregation).replace(/ /g, '_') })),
      groupBy: vq.groupBy ?? [],
      sort: (vq.sort ?? []).map((x: Json) => ({ ...x, direction: String(x.direction).toUpperCase() })),
      filters: vq.filters ?? [],
    };
    if (out.visualQuery.kind === 'table') delete out.visualQuery.kind;
    for (const k of ['groupByBuckets', 'groupByNumericBuckets']) {
      const m = out.visualQuery[k];
      if (m && typeof m === 'object' && Object.keys(m).length === 0) delete out.visualQuery[k];
    }
    const cube = out.visualQuery.cubeSelection;
    if (cube) {
      const grains: Json = cube.granularities ?? {};
      out.visualQuery.cubeSelection = {
        ...cube,
        paramBindings: cube.paramBindings ?? [],
        dimensions: (cube.dimensions ?? []).map((d: string) => {
          const dot = String(d).indexOf('.');
          return dot > 0 && grains[d.slice(0, dot)] === d.slice(dot + 1) ? d.slice(0, dot) : d;
        }),
      };
    }
  }
  return stripUndefined(out);
}

/** The DSL of another widget type: a table's default layout, or a chart's `data` block. */
function isLeftoverDsl(dsl: Json | undefined): boolean {
  if (!dsl || typeof dsl !== 'object') return false;
  const keys = Object.keys(dsl).filter((k) => k !== 'currency').sort().join(',');
  const optionKeys = Object.keys(dsl.options ?? {}).sort().join(',');
  return (keys === 'options' && optionKeys === 'autoColumns,layout') || dsl.data !== undefined;
}

/** The settings the Canvas fills in by itself for the data at hand, by their mark: where they are kept. */
const FILLED_IN: Record<string, (display: Json) => [Json | undefined, string]> = {
  _auto_format: (d) => [d, 'format'],
  _auto_currency: (d) => [d, 'currency'],
  _auto_decimals: (d) => [d, 'decimals'],
  _auto_dslFormat: (d) => [d.dslConfig, 'format'],
  _auto_dslCurrency: (d) => [d.dslConfig, 'currency'],
  _auto_widgetTitle: (d) => [d, 'widgetTitle'],
  _auto_chartSort: (d) => [d.dslConfig, 'sort'],
  _auto_chartTopN: (d) => [d.dslConfig, 'topN'],
  _auto_chartStacked: (d) => [d.dslConfig, 'stacked'],
  _auto_chartGoal: (d) => [d.dslConfig, 'goalField'],
  _auto_pivotRowOrder: (d) => [d.dslConfig, 'rowOrder'],
  _auto_pivotColOrder: (d) => [d.dslConfig, 'colOrder'],
};

/** Take out of a rebuilt display what the Canvas filled in and the shipped one does not say. */
function dropFilledIn(marks: string[], rebuilt: Json, shipped: Json): void {
  for (const mark of marks) {
    const [at, key] = FILLED_IN[mark](rebuilt);
    const [there] = FILLED_IN[mark](shipped);
    if (at && there?.[key] === undefined) delete at[key];
  }
  if (rebuilt.dslConfig && Object.keys(rebuilt.dslConfig).length === 0) delete rebuilt.dslConfig;
}

/** Take out of a rebuilt display the labels its cube gave the columns, where the shipped one says no title for them. */
function dropCubeLabels(rebuilt: Json, shipped: Json): void {
  if (!rebuilt.columnSettings) return;
  const said = Object.entries(rebuilt.columnSettings).filter(([field]) => shipped.columnSettings?.[field] !== undefined);
  if (said.length > 0) rebuilt.columnSettings = Object.fromEntries(said);
  else delete rebuilt.columnSettings;
}

const upperDirection = (s: unknown) => (typeof s === 'string' ? s.replace(/\b(asc|desc)\b/gi, (m) => m.toUpperCase()) : s);

function normalizeDisplay(type: string, cfg: Json | null | undefined): Json {
  const out: Json = { ...(cfg ?? {}) };
  for (const gap of KNOWN_GAPS) {
    if (gap.widget === type && (!gap.only || gap.only(out))) delete out[gap.key];
  }
  for (const k of Object.keys(out)) {
    if (k.startsWith('_auto_')) delete out[k];
  }
  if (type === 'gauge' && out.min === 0) delete out.min;
  if (['chart', 'tabulator', 'pivot', 'detail'].includes(type)) {
    for (const k of ['field', 'format', 'decimals', ...(type === 'detail' ? [] : ['currency'])]) delete out[k];
  }
  if (!['chart', 'tabulator', 'pivot', 'detail'].includes(type) && isLeftoverDsl(out.dslConfig)) delete out.dslConfig;
  if (out.columnSettings) {
    const titles: Json = {};
    for (const [field, s] of Object.entries<Json>(out.columnSettings)) {
      if (s && s.columnTitle !== undefined) titles[field] = { columnTitle: s.columnTitle };
    }
    out.columnSettings = titles;
    if (Object.keys(titles).length === 0) delete out.columnSettings;
  }
  const dsl = out.dslConfig;
  if ((type === 'tabulator' || type === 'detail') && dsl) {
    // Turning a widget into a table seeds `{ options: { layout: 'fitColumns', autoColumns: true } }`
    // (widget-settings.ts), which is also what the export writes for a table with no DSL: those
    // defaults say nothing a shipped canvas without them does not.
    const d: Json = { ...dsl };
    const o: Json = { ...(d.options ?? {}) };
    if (o.autoColumns === true) delete o.autoColumns;
    if (o.pagination === false) delete o.pagination;
    delete o.paginationCounter;
    if (o.layout === 'fitColumns') delete o.layout;
    if (Object.keys(o).length === 0) delete d.options;
    else d.options = o;
    if (Object.keys(d).length === 0) delete out.dslConfig;
    else out.dslConfig = d;
  }
  return stripUndefined(out);
}

export interface NormalWidget {
  type: string;
  grid: { x: number; y: number; w: number; h: number };
  dataSource: Json | null;
  display: Json;
  /** The marks of what the Canvas filled in by itself (`FILLED_IN`). */
  filledIn: string[];
}

export interface NormalCanvas {
  name: string;
  params: Json[];
  widgets: NormalWidget[];
}

export function normalizeCanvas(canvas: Json): NormalCanvas {
  const st = stateOf(canvas);
  return {
    name: String(st.name ?? canvas.name ?? ''),
    params: ((st.parametersConfig?.parameters ?? []) as Json[]).map(normalizeParam),
    widgets: ((st.widgets ?? []) as Json[]).map((w) => ({
      type: w.type,
      grid: { x: w.gridPosition.x, y: w.gridPosition.y, w: w.gridPosition.w, h: w.gridPosition.h },
      dataSource: normalizeDataSource(w.dataSource),
      display: normalizeDisplay(w.type, w.displayConfig),
      filledIn: Object.keys(FILLED_IN).filter((mark) => w.displayConfig?.[mark] === true),
    })),
  };
}

// ── Comparing two ─────────────────────────────────────────────────────────────

/** Every difference between two normalised values as `path: shipped ≠ rebuilt`. */
function diffs(a: any, b: any, at: string, out: string[]): void {
  if (JSON.stringify(a) === JSON.stringify(b)) return;
  const isObj = (v: any) => v && typeof v === 'object' && !Array.isArray(v);
  if (isObj(a) && isObj(b)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diffs(a[k], b[k], `${at}.${k}`, out);
    return;
  }
  if (Array.isArray(a) && Array.isArray(b) && a.length === b.length) {
    a.forEach((v, i) => diffs(v, b[i], `${at}[${i}]`, out));
    return;
  }
  out.push(`${at}: shipped ${JSON.stringify(a)} ≠ rebuilt ${JSON.stringify(b)}`);
}

/**
 * How a comparison reads a canvas built another way: a "(low-code)" twin against its original
 * (TODO 9 of the low-code plan, check 2). Without options the comparison is the whole canvas.
 */
export interface ParityOptions {
  /** Leave every widget's data source out: the twin builds it on the Visual tab or a cube. */
  withoutDataSource?: boolean;
  /**
   * Per widget, by its place: the rebuilt widget's column names under the shipped one's. A display
   * names its widget's columns (a value's `field`, a chart's fields), and a twin's widget answers with
   * its own names at the same places.
   */
  columnNames?: Array<Record<string, string> | undefined>;
}

/**
 * The keys whose value is text a reader sees, never a column: a label that happens to read like a
 * column ("Headcount" over the cube's `Headcount`) is the same words in both canvases.
 */
const TEXT_KEYS = new Set([
  'label', 'text', 'title', 'subtitle', 'widgetTitle', 'widgetSubtitle', 'columnTitle',
  'noDataMessage', 'prefix', 'suffix',
]);

/** A display with its column names put under other ones: every value and key that is one of them, text left as written. */
function renamedDisplay(display: Json, names: Record<string, string>): Json {
  const walk = (v: any, key?: string): any => {
    if (typeof v === 'string') {
      if (key !== undefined && TEXT_KEYS.has(key)) return v;
      return Object.prototype.hasOwnProperty.call(names, v) ? names[v] : v;
    }
    if (Array.isArray(v)) return v.map((x) => walk(x));
    if (v && typeof v === 'object') {
      const out: Json = {};
      for (const [k, x] of Object.entries(v)) out[Object.prototype.hasOwnProperty.call(names, k) ? names[k] : k] = walk(x, k);
      return out;
    }
    return v;
  };
  return walk(display);
}

/** The differences between the shipped canvas and the rebuilt one, in the order the Canvas shows them. */
export function canvasDifferences(rebuilt: Json, shipped: Json, options: ParityOptions = {}): string[] {
  const r = normalizeCanvas(rebuilt);
  const s = normalizeCanvas(shipped);
  const out: string[] = [];
  diffs(s.params, r.params, 'filters', out);
  if (s.widgets.length !== r.widgets.length) {
    out.push(`widgets: shipped ${s.widgets.length} (${s.widgets.map((w) => w.type).join(', ')}) ≠ rebuilt ${r.widgets.length} (${r.widgets.map((w) => w.type).join(', ')})`);
  }
  for (let i = 0; i < Math.min(s.widgets.length, r.widgets.length); i++) {
    const at = `widget ${i + 1} (${s.widgets[i].type})`;
    if (s.widgets[i].type !== r.widgets[i].type) {
      out.push(`${at}: shipped type ${s.widgets[i].type} ≠ rebuilt ${r.widgets[i].type}`);
      continue;
    }
    diffs(s.widgets[i].grid, r.widgets[i].grid, `${at}.grid`, out);
    if (!options.withoutDataSource) diffs(s.widgets[i].dataSource, r.widgets[i].dataSource, `${at}.dataSource`, out);
    dropFilledIn(r.widgets[i].filledIn, r.widgets[i].display, s.widgets[i].display);
    if (r.widgets[i].dataSource?.visualQuery?.cubeId) dropCubeLabels(r.widgets[i].display, s.widgets[i].display);
    const names = options.columnNames?.[i];
    diffs(s.widgets[i].display, names ? renamedDisplay(r.widgets[i].display, names) : r.widgets[i].display, `${at}.display`, out);
  }
  return out;
}

/** Fail with the list of differences, or pass when the rebuilt canvas is the shipped one. */
export function assertSameCanvas(rebuilt: Json, shipped: Json, options: ParityOptions = {}): void {
  const found = canvasDifferences(rebuilt, shipped, options);
  expect(found, `the rebuilt canvas differs from the shipped one:\n  ${found.join('\n  ')}\n`).toEqual([]);
}
