// ═══════════════════════════════════════════════════════════════════════════════
// canvas-mechanics.spec.ts
// Each capability of the Canvas WORKS: one dedicated test per capability no Dashboard Demo exercises
// (M01–M31 and what the id coverage added after them), and one test that proves every defect fixed in
// TODO 5e (D01) (Phase C, section 9.7).
//
// Why it is not enough by itself: a capability can work behind a panel nobody would want. Whether a
// person sees the right settings at the right time, no more and no less, and cannot get stuck, is what
// `canvas-human-interactions-feel-just-right-nomore-noless.spec.ts` proves, state by state. A new
// capability gets its test here; a new state of a widget gets its contract, which that spec reads.
//
// Each test is independent: it makes its own canvas (`E2E mech Mnn <name>`) on the shipped DuckDB
// connection over `dash_demo`, never reads another test's canvas, and takes its canvas, and any
// report or share link it made, back in a `finally`. Each has both halves: the positive one (the
// capability does its job, asserted on content) and the negative one (the case where it must not act,
// or the error it must show). A user's path throughout: clicks, keys and drags on the real controls;
// the API is used only to read back what was stored, or to make the backend fail where a test says so.
//
// Controls are reached by their ids. Where the Canvas does something that looks wrong, the test
// asserts what it does today and the finding is in the RUN SUMMARY of C-rebuild-e2e.md.
//
// How to run (the owner does; written and type-checked, never run by the phase that wrote it):
//   E2E_SPEC='canvas-mechanics' bash asbl/ci/dp-ci.sh e2e
//   E2E_SPEC='canvas-mechanics' E2E_GREP='canvas mechanics\) M06' bash asbl/ci/dp-ci.sh e2e   (one capability)
//   E2E_SPEC='canvas-mechanics' E2E_GREP='canvas mechanics\) D01' bash asbl/ci/dp-ci.sh e2e   (the defect fixes)
//
// Needs the web components staged first: npm run custom:compile-and-stage-web-components.
// ═══════════════════════════════════════════════════════════════════════════════

import * as http from 'http';
import type { AddressInfo } from 'net';
import {
  type Browser,
  type BrowserContext,
  type Download,
  expect,
  type FrameLocator,
  type Locator,
  type Page,
  type Route,
} from '@playwright/test';
import {
  Constants,
} from '../../utils/constants';
import {
  Helpers,
} from '../../utils/helpers';
import {
  addAggregation,
  addComputedColumn,
  addCubeToCanvas,
  addCustomWidget,
  addFilterBarParam,
  addFormula,
  addGroupBy,
  addPercentageOfRows,
  addSlicer,
  addTableToCanvas,
  addUIElement,
  addVisualFilter,
  addVisualSort,
  addWidgetFromQuery,
  aggregateOnlyWhere,
  askCube,
  bindCubeMember,
  bindVisualFilterToParam,
  boundCubeMembers,
  createFreshCanvas,
  duplicateWidget,
  editorLines,
  getLastWidgetId,
  glanceAtFinetune,
  glanceAtVisual,
  goToVisualTab,
  matchAnyFilter,
  offeredIn,
  openDataTab,
  openDisplayTab,
  openMoreOptions,
  pickColumn,
  pickOption,
  pickVisualCube,
  pickVisualTable,
  publishDashboard,
  reach,
  runGroovyScript,
  runSqlQuery,
  selectConnection,
  selectLastWidget,
  selectWidget,
  setAggregationCondition,
  setConditionValue,
  setTimeBucket,
  setVisualLimit,
  showAggregationAs,
  showColumns,
  switchToWidget,
  unbindCubeMember,
  visualizeAs,
  waitForAnswer,
  waitForWidgetData,
  writeOwnHtml,
  writeSqlQuery,
} from '../../helpers/explore-data-test-helper';
import {
  addPivotField,
  closeColumnSettings,
  dragPivotChip,
  type NumberFormat,
  openColumnSettings,
  openDslEditor,
  setChart,
  setChartType,
  setClicksFilter,
  setColumn,
  setDashboardSettings,
  setGaugeConfig,
  setGaugeField,
  setMapConfig,
  setNumberFormat,
  setPivot,
  setProgressConfig,
  setSankeyConfig,
  setTabulatorOptions,
  setTrendConfig,
  setValueField,
  setValueFormat,
  setWidgetDsl,
  setWidgetSubtitle,
  setWidgetTitle,
} from '../../helpers/widget-settings-helper';
import {
  addDashboardFilters,
  addFilter,
  closeFilters,
  type DashboardFilter,
  moveFilter,
  openFilters,
} from '../../helpers/dashboard-filters-helper';
import {
  placeOf,
  placeWidget,
} from '../../helpers/widget-place-helper';
import {
  AGORA_APP_ID,
  AGORA_BASE_URL,
  CANVAS_LIST_URL,
  canvasIdOf,
  deleteCanvasViaUI,
  deleteReportAsAdmin,
  frozenRows,
  readCanvas,
  readShowSamples,
  selectConnectionByCode,
  SERVER_URL,
  setShowSamples,
  withFreshCanvas,
} from '../../helpers/dashboard-demos/canvas-mechanics-helper';
import {
  DASH_DEMO_CONNECTION,
} from '../../helpers/dashboard-demos/demo-catalog';
import {
  canvasComponentId,
  getCanvasComponentIds,
} from '../../helpers/dashboard-test-helper';
import {
  openPublished,
  reloadDashboard,
} from '../../helpers/dashboard-demos/published-dashboard-checks';
import {
  stateOf,
} from '../../helpers/dashboard-demos/canvas-parity';
import { electronBeforeAfterAllTest } from '../../utils/common-setup';
import { FluentTester } from '../../helpers/fluent-tester';
import { SelfServicePortalsTestHelper } from '../../helpers/areas/self-service-portals-test-helper';
import { reseedDashDemoData, type AdminFetch } from '../../helpers/dashboard-demos-test-helper';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const test = electronBeforeAfterAllTest as any;

const adminFetch: AdminFetch = (url, init = {}) =>
  fetch(url, { ...init, headers: { ...(init.headers as Record<string, string>), ...Helpers.apiKeyHeader() } });

// ── Group A ─────────────────────────────────────────────────────────────────

/** What the server saved for a canvas: its name and the state (widgets, parametersConfig). */
async function aStored(page: Page, canvasId: string): Promise<Record<string, any>> {
  const canvas = await readCanvas(page, canvasId);
  return { name: canvas.name as string, ...JSON.parse((canvas.state as string) || '{}') };
}

/** Widgets with a header on the canvas (a divider has none). */
async function aWidgetCount(page: Page): Promise<number> {
  return page.locator('[id^="widgetHeader-"]').count();
}

/** Click a widget's header and wait until it is the selected one (its delete button only shows then). */
async function aSelectWidget(page: Page, widgetId: string): Promise<void> {
  await page.locator(`#widgetHeader-${widgetId}`).click();
  await page.locator(`#btnDeleteWidget-${widgetId}`).waitFor({ state: 'visible', timeout: 10_000 });
}

/** Rename the canvas as a person does: the name button, the box, Enter. */
async function aRenameCanvas(page: Page, name: string): Promise<void> {
  await page.locator('#btnCanvasName').click();
  await page.locator('#txtDashboardName').waitFor({ state: 'visible', timeout: 5_000 });
  await page.locator('#txtDashboardName').fill(name);
  await page.keyboard.press('Enter');
  await expect(page.locator('#txtDashboardName')).toHaveCount(0);
}

/** Wait until the autosave has put the canvas name on the server. */
async function aWaitStoredName(page: Page, canvasId: string, name: string): Promise<void> {
  await expect
    .poll(async () => (await aStored(page, canvasId)).name, { timeout: 20_000, intervals: [500] })
    .toBe(name);
}

/** A canvas made like `withFreshCanvas` makes it, but with NO connection picked yet: the state a brand-new canvas is in. */
async function aWithBareCanvas(page: Page, name: string, fn: (canvasId: string) => Promise<void>): Promise<void> {
  await createFreshCanvas(page, CANVAS_LIST_URL, name);
  const canvasId = canvasIdOf(page);
  try {
    await fn(canvasId);
  } finally {
    await deleteCanvasViaUI(page, canvasId);
  }
}

/** Click Undo until `done()` holds; returns how many clicks it took. Each click waits for the autosave to catch up. */
async function aUndoUntil(page: Page, done: () => Promise<boolean>, max = 10): Promise<number> {
  for (let clicks = 1; clicks <= max; clicks++) {
    await expect(page.locator('#btnCanvasUndo')).toBeEnabled();
    await page.locator('#btnCanvasUndo').click();
    await page.waitForTimeout(1_800); // 1.2 s autosave debounce + the save itself
    if (await done()) return clicks;
  }
  throw new Error(`Undo did not reach the wanted state in ${max} clicks`);
}

/** The first widget's chart type as saved. */
async function aStoredChartType(page: Page, canvasId: string): Promise<string | undefined> {
  const widgets = (await aStored(page, canvasId)).widgets as Array<Record<string, any>>;
  return widgets[0]?.displayConfig?.dslConfig?.type;
}

/** Drag a widget's header by (dx, dy) pixels with the real mouse. */
async function aDragHeader(page: Page, widgetId: string, dx: number, dy: number): Promise<void> {
  const box = await page.locator(`#widgetHeader-${widgetId}`).boundingBox();
  if (!box) throw new Error(`widget ${widgetId} has no header on screen`);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 8 });
  await page.mouse.move(x + dx, y + dy, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(500);
}

// ── Group B ─────────────────────────────────────────────────────────────────

/** The slug the server gives a canvas' first publish (CanvasExportService.slugify). */
function bSlug(name: string): string {
  const s = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return s.substring(0, Math.min(50, s.length));
}

/** The digits of what a tile writes out ("5,234" -> "5234"). */
function bDigits(text: string): string {
  return text.replace(/[^0-9]/g, '');
}

/** The status a GET answers on the DataPallas server, with the browser's own session. */
async function bStatusOf(page: Page, path: string): Promise<number> {
  const answer = await page.request.get(`${SERVER_URL}${path}`, { maxRedirects: 0 });
  return answer.status();
}

/** The rows a published widget answers with for some filter values. */
async function bData(
  page: Page,
  reportId: string,
  componentId: string,
  params: Record<string, string> = {},
): Promise<Array<Record<string, unknown>>> {
  const query = Object.entries(params)
    .map(([k, v]) => `&${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('');
  const answer = await page.request.get(
    `${SERVER_URL}/api/reports/${reportId}/data?componentId=${encodeURIComponent(componentId)}${query}`,
  );
  expect(answer.status(), `${reportId}/${componentId} answers its data call`).toBe(200);
  const body = await answer.json();
  return (body.data ?? []) as Array<Record<string, unknown>>;
}

/** The one number a one-row, one-column answer holds. */
function bOnlyNumber(rows: Array<Record<string, unknown>>): number {
  expect(rows.length, 'a single-number widget answers one row').toBe(1);
  return Number(Object.values(rows[0])[0]);
}

/** A value widget from a SQL statement. */
async function bAddSqlNumber(page: Page, sql: string, field: string): Promise<void> {
  await addWidgetFromQuery(page);
  await runSqlQuery(page, sql);
  await switchToWidget(page, 'value');
  await setValueField(page, field);
}

/** A fresh canvas on the demo connection that the test itself deletes (the list tests delete it as their subject). */
async function bNewCanvas(page: Page, name: string): Promise<string> {
  await createFreshCanvas(page, CANVAS_LIST_URL, name);
  await selectConnectionByCode(page, DASH_DEMO_CONNECTION);
  return canvasIdOf(page);
}

/** Take a canvas back from the list if it is still there. */
async function bDeleteCanvasIfPresent(page: Page, canvasId: string | undefined): Promise<void> {
  if (!canvasId) return;
  await page.goto(CANVAS_LIST_URL);
  await page.waitForLoadState('networkidle');
  if ((await page.locator(`[id="btnDeleteCanvas-${canvasId}"]`).count()) > 0) {
    await deleteCanvasViaUI(page, canvasId);
  }
}

/** The ids of the parameters the server has saved for a canvas. */
async function bSavedParamIds(page: Page, canvasId: string): Promise<string[]> {
  const state = stateOf(await readCanvas(page, canvasId));
  return ((state.parametersConfig?.parameters ?? []) as Array<{ id: string }>).map((p) => p.id);
}

/** One order channel, and the filter of a dashboard whose reader picks one: the channels of the orders, or all of them. */
const B_CHANNEL = 'mobile_app';
const B_CHANNEL_FILTER: DashboardFilter = { label: 'Channel', column: 'dash_demo.orders.channel' };
// One condition per line: a filter with no value is left out with the line that uses it, so "All" counts every order.
const B_CHANNEL_COUNT_SQL = 'SELECT count(*) AS orders FROM dash_demo.orders\nWHERE channel = ${channel}';

// ── Group C ─────────────────────────────────────────────────────────────────

/**
 * The numbers these five tests hold the Canvas to, counted in the rows the demo data is seeded from
 * (`frozenRows`: the shipped `orders.psv.gz` and `products.psv.gz`), never typed in. The data is re-seeded
 * for one fixed day before the suite, so they hold.
 */
const cOrders = frozenRows('orders');
const cProducts = frozenRows('products');
const cCount = (rows: Array<Record<string, string>>, column: string): Record<string, number> =>
  rows.reduce<Record<string, number>>((n, r) => ({ ...n, [r[column]]: (n[r[column]] ?? 0) + 1 }), {});
const C_TRUTHS = {
  ORDERS: cOrders.length,
  PRODUCTS: cProducts.length,
  PRODUCT_CATEGORIES: Object.keys(cCount(cProducts, 'category')).length,
  CHANNELS: Object.keys(cCount(cOrders, 'channel')).sort(),
  ORDERS_BY_STATUS: cCount(cOrders, 'status'),
  TOP_N: 20, // TOP_N of lib/explore-data/widget-settings.ts
};

/** The visualisation element a widget draws (`rb-chart`, `rb-tabulator`, `rb-pivot-table`). */
const cViz = (page: Page, widgetId: string): Locator => page.locator(`[id="widgetViz-${widgetId}"]`);

interface CChartState {
  type: string;
  labels: string[];
  datasets: Array<{ label: string }>;
}

/** What a chart in the Canvas is drawing right now, from the Chart.js instance behind `<rb-chart>`. */
async function cReadChart(page: Page, widgetId: string): Promise<CChartState | null> {
  return cViz(page, widgetId).evaluate((el) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const chart = (el as any).getChartInstance?.();
    if (!chart) return null;
    return {
      type: String(chart.config.type),
      labels: (chart.data.labels ?? []).map(String),
      datasets: (chart.data.datasets ?? []).map((d: { label?: unknown }) => ({ label: String(d.label) })),
    };
  });
}

/** Wait until the chart satisfies `ok`, then hand back what it draws. */
async function cWaitChart(
  page: Page,
  widgetId: string,
  ok: (s: CChartState) => boolean,
  message: string,
): Promise<CChartState> {
  await expect
    .poll(async () => {
      const s = await cReadChart(page, widgetId);
      return s !== null && ok(s);
    }, { message, timeout: 30_000, intervals: [500] })
    .toBe(true);
  return (await cReadChart(page, widgetId)) as CChartState;
}

const cSame = (a: string[], b: string[]) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

interface CPivotState {
  state: { rows: string[]; cols: string[]; values: string[]; aggregation: string; type: string; rowOrder?: string; colOrder?: string };
  rowKeys: string[];
  colKeys: string[];
  /** `<row>::<col>` → the aggregated value of that cell. */
  cells: Record<string, number>;
}

/** What a pivot is computing: its state and every cell, from `<rb-pivot-table>`'s own PivotData. */
async function cReadPivot(locator: Locator): Promise<CPivotState | null> {
  return locator.evaluate((el) => {
    // On the Canvas the locator is the pivot itself (`widgetViz-<id>`); published, it is the pivot's
    // own box (`widgetPivot-<cid>`), inside the pivot's shadow root.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const pivot = ((el.getRootNode() as ShadowRoot).host ?? el) as any;
    const data = pivot.getPivotData?.();
    if (!data) return null;
    const rowKeys: string[][] = data.getRowKeys();
    const colKeys: string[][] = data.getColKeys();
    const cells: Record<string, number> = {};
    // A pivot with rows only has no column keys: its cells are the row totals, under an empty column.
    for (const r of rowKeys) for (const c of colKeys.length ? colKeys : [[]]) cells[`${r.join('|')}::${c.join('|')}`] = Number(data.getAggregator(r, c).value());
    return { state: pivot.getState(), rowKeys: rowKeys.map((k) => k.join('|')), colKeys: colKeys.map((k) => k.join('|')), cells };
  });
}

async function cWaitPivot(
  locator: Locator,
  ok: (p: CPivotState) => boolean,
  message: string,
): Promise<CPivotState> {
  // Hands back the very snapshot the poll accepted, not a second read: a published pivot asks the server
  // again 150 ms after a change, and a read while that answer is coming shows the rows it counts meanwhile.
  let accepted: CPivotState | null = null;
  await expect
    .poll(async () => {
      const p = await cReadPivot(locator);
      if (p === null || !ok(p)) return false;
      accepted = p;
      return true;
    }, { message, timeout: 30_000, intervals: [500] })
    .toBe(true);
  return accepted as unknown as CPivotState;
}

/** The sum of a pivot's cells, for "the cells add up to the table's rows". */
const cSumCells = (p: CPivotState) => Object.values(p.cells).reduce((a, b) => a + b, 0);

/**
 * Drag a field of the pivot into another list with the mouse, as a person does (dnd-kit's pointer sensor
 * needs a real press, a few moves and a release). `zone` is `rows`, `cols` or `vals` (Values). A field that is not
 * in the pivot is put in with `addPivotField`.
 */
async function cDragPivotField(page: Page, field: string, zone: 'rows' | 'cols' | 'vals'): Promise<void> {
  await dragPivotChip(page, field, zone);
  await page.waitForTimeout(600);
}

/** Select a widget already on the canvas by clicking its header. */
async function cSelectWidget(page: Page, widgetId: string): Promise<void> {
  await page.locator(`[id="widgetHeader-${widgetId}"]`).click();
  await page.waitForTimeout(2_000);
}

/** A widget as the server stored it (the autosave has landed when this answers true). */
async function cStoredWidget(page: Page, canvasId: string, widgetId: string): Promise<Record<string, any> | undefined> {
  const saved = stateOf(await readCanvas(page, canvasId));
  return (saved.widgets as Array<Record<string, any>>).find((w) => w.id === widgetId);
}

/** The Tabulator options the Canvas handed `<rb-tabulator>` (in its `config`), and how many rows it holds. */
async function cReadTabulator(page: Page, widgetId: string): Promise<{ options: Record<string, any>; rows: number }> {
  return cViz(page, widgetId).evaluate((el) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const t = el as any;
    return { options: JSON.parse(JSON.stringify(t.config?.options ?? {})), rows: (t.data ?? []).length };
  });
}

/** The number in a column's cell of the top row a table draws (`tabCell-<cid>-0-<field>`). */
async function cFirstRowCell(page: Page, componentId: string, field: string): Promise<number | null> {
  const cell = page.locator(`[id="tabCell-${componentId}-0-${field}"]`);
  if ((await cell.count()) === 0) return null;
  const n = Number(((await cell.textContent()) ?? '').replace(/[^0-9.\-]/g, ''));
  return Number.isNaN(n) ? null : n;
}

/** Types a widget's code over what is there, whatever it is worth: `setWidgetDsl` fails when the code is not taken. */
async function cTypeDslAndStay(page: Page, dsl: string): Promise<void> {
  await openDslEditor(page);
  const editor = page.locator('#dslEditorInput');
  await editor.click();
  await page.keyboard.press('Control+a');
  await page.keyboard.insertText(dsl);
  await page.waitForTimeout(3_000);
}

// ── Group D ─────────────────────────────────────────────────────────────────

/** The channels the orders carry, counted in the rows the seed loads. */
const D_ORDER_CHANNELS = new Set(frozenRows('orders').map((o) => o.channel)).size;

/** The widgets the server has saved for a canvas, in canvas order. */
async function dStoredWidgets(page: Page, canvasId: string): Promise<Array<Record<string, any>>> {
  return stateOf(await readCanvas(page, canvasId)).widgets as Array<Record<string, any>>;
}

/** The "N rows returned" line under the query editor (the number of rows, read off the page). */
/** The line under typed SQL or a script that says how many rows it gave. A question by clicks has none: its rows are the widget's. */
function dRowCount(page: Page) {
  return page.locator('#queryRowCount');
}

/** How many widgets are on the canvas right now. */
async function dWidgetCount(page: Page): Promise<number> {
  return page.locator('[id^="widgetHeader-"]').count();
}

/** The table buttons the schema browser lists, as ids. */
async function dListedTableIds(page: Page): Promise<string[]> {
  return page.locator('#schemaBrowserTablesList [id^="btnTable-"]').evaluateAll((els) => els.map((el) => el.id));
}

/** The sample connection's schema, as the server answers it (what the schema browser is drawn from). */
async function dSchemaOf(connectionCode: string): Promise<{ tables: Array<{ tableName: string; schemaName?: string; columns: Array<{ columnName: string; typeName: string }> }> }> {
  const response = await fetch(`${SERVER_URL}/api/connections/${encodeURIComponent(connectionCode)}/schema`, {
    headers: Helpers.apiKeyHeader(),
  });
  expect(response.status, 'the schema of the sample connection can be read').toBe(200);
  return response.json();
}

/** Open the settings of a record's column and fill them: title, format, decimals; then back. */
async function dSetDetailColumn(
  page: Page,
  widgetId: string,
  field: string,
  { title, ...how }: { title: string } & NumberFormat,
): Promise<void> {
  await openColumnSettings(page, widgetId, field);
  await page.locator('#inputColumnTitle').fill(title);
  await setNumberFormat(page, 'Column', how);
  await closeColumnSettings(page);
}

// ── Group E ─────────────────────────────────────────────────────────────────

/** `22060` as a pattern that reads it with or without thousands separators. */
function eNumberPattern(n: number): RegExp {
  return new RegExp(String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',?'));
}

/** The rows the widget `<id>` was handed: the `data` of what it draws (`#widgetViz-<id>`). */
async function eWidgetRows(page: Page, widgetId: string): Promise<Array<Record<string, unknown>>> {
  let rows: Array<Record<string, unknown>> = [];
  await expect
    .poll(
      async () => {
        rows = await page.evaluate((id) => {
          const viz = document.getElementById(`widgetViz-${id}`) as (HTMLElement & { data?: unknown }) | null;
          // A chart is handed its rows together with what it draws from them.
          const data = (viz?.data as { reportData?: unknown } | undefined)?.reportData ?? viz?.data;
          return Array.isArray(data) ? (JSON.parse(JSON.stringify(data)) as Array<Record<string, unknown>>) : [];
        }, widgetId);
        return rows.length;
      },
      { timeout: 30_000, intervals: [500] },
    )
    .toBeGreaterThan(0);
  return rows;
}

/** The first value of the first row, as a number. */
function eScalar(rows: Array<Record<string, unknown>>): number {
  return Number(Object.values(rows[0])[0]);
}

/** Everything the widget shows as text. */
async function eWidgetText(page: Page, widgetId: string): Promise<string> {
  return page.locator(`#widget-${widgetId}`).innerText();
}

/** A new widget on a `dash_demo` table, in the Visual tab; returns its id. */
async function eNewVisualWidget(page: Page, table: string): Promise<string> {
  await addTableToCanvas(page, `dash_demo.${table}`);
  const id = await getLastWidgetId(page);
  await page.locator('#btnQueryTab-visual').click();
  await page.waitForTimeout(500);
  return id;
}

interface EFilter { column: string; operator: string; value?: string; valueTo?: string }

/** How many rows of `table` pass the filters, counted by the Visual query itself (COUNT of `field`). */
async function eCountWhere(page: Page, table: string, field: string, filters: EFilter[]): Promise<number> {
  const id = await eNewVisualWidget(page, table);
  for (const [i, f] of filters.entries()) {
    await addVisualFilter(page, i, f.column, f.operator, f.value);
    if (f.valueTo !== undefined) await setConditionValue(page, `inputFilterValueTo-${i}`, f.valueTo);
  }
  await addAggregation(page, 0, 'COUNT', field);
  await waitForAnswer(page);
  return eScalar(await eWidgetRows(page, id));
}

/** One aggregate of `total_amount` over the orders, by the Visual query. */
async function eAggregateOf(page: Page, id: string, func: 'MIN' | 'MAX' | 'AVG'): Promise<number> {
  await page.locator('#selectAggFunc-0').selectOption(func);
  await page.waitForTimeout(300);
  await waitForAnswer(page);
  const rows = await eWidgetRows(page, id);
  // The old rows stay until the new answer lands: wait for the column of this aggregate.
  await expect
    .poll(async () => Object.keys((await eWidgetRows(page, id))[0]).join(','), { timeout: 20_000 })
    .toContain(func.toLowerCase());
  return eScalar(await eWidgetRows(page, id)) ?? eScalar(rows);
}

/** What the server saved for the widgets of a canvas, once the autosave has landed `until`. */
async function eStoredWidgets(
  page: Page,
  canvasId: string,
  until: (widgets: Array<Record<string, any>>) => boolean,
): Promise<Array<Record<string, any>>> {
  let widgets: Array<Record<string, any>> = [];
  await expect
    .poll(
      async () => {
        widgets = stateOf(await readCanvas(page, canvasId)).widgets as Array<Record<string, any>>;
        return until(widgets);
      },
      { timeout: 30_000, intervals: [1_000] },
    )
    .toBe(true);
  return widgets;
}

/** The colour the first dataset of the chart `#widgetViz-<id>` is drawn with. */
async function eFirstDatasetColour(page: Page, widgetId: string): Promise<string> {
  const colour = await page.evaluate((id) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const bg = (document.getElementById(`widgetViz-${id}`) as any)?.getChartInstance?.()?.data?.datasets?.[0]?.backgroundColor;
    return Array.isArray(bg) ? String(bg[0]) : String(bg ?? '');
  }, widgetId);
  return colour.toLowerCase();
}

/** Leaflet draws a region, a pin or a grid cell as one interactive path inside the widget's own box. */
async function eMapShapes(page: Page, widgetId: string): Promise<number> {
  // The map draws on a canvas, so its shapes are not elements; it writes their number on its container.
  const container = page.locator(`[id="widgetMap-${widgetId}"]`);
  if ((await container.count()) === 0) return 0;
  return Number((await container.getAttribute('data-shape-count')) ?? 0);
}

/** Pick Finetune → SQL or Script in the current widget. */
async function eOpenFinetune(page: Page, mode: 'sql' | 'script'): Promise<void> {
  await openDataTab(page);
  await page.locator('#btnQueryTab-finetune').click();
  await page.locator(`#btnQueryLanguage-${mode}`).click();
  await page.locator(mode === 'sql' ? '#sqlEditorInput' : '#scriptEditorInput').waitFor({ state: 'visible', timeout: 10_000 });
}

/** Build the prompt of the AI dialog open on the page and return it; the dialog is left open. */
async function eBuildAiPrompt(page: Page, requirement: string): Promise<string> {
  await page.locator('#txtAiRequirement').fill(requirement);
  await page.locator('#btnBuildPrompt').click();
  await expect(page.locator('#txtAiHelpPrompt'), 'the prompt is built').toHaveValue(/\S/, { timeout: 30_000 });
  return page.locator('#txtAiHelpPrompt').inputValue();
}

/** Build the prompt of the DSL help dialog open on the page and return it; the dialog is left open. */
async function eBuildDslPrompt(page: Page, requirement: string): Promise<string> {
  await page.locator('#txtDslRequirement').fill(requirement);
  await page.locator('#btnBuildDslPrompt').click();
  await expect(page.locator('#txtDslPrompt'), 'the DSL prompt is built').toHaveValue(/\S/, { timeout: 30_000 });
  return page.locator('#txtDslPrompt').inputValue();
}

async function eClipboardText(page: Page): Promise<string> {
  // Chromium writes plain text to the Windows clipboard with CRLF line endings, and that is right for a
  // Windows user who pastes it; the tests compare the text, so its line endings are made LF.
  return (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n');
}

// ── Group F ─────────────────────────────────────────────────────────────────

/** The ids of the widgets on the canvas, in the order they were added (their `widgetHeader-` ids). */
async function fWidgetIds(page: Page): Promise<string[]> {
  const headers = await page.locator('[id^="widgetHeader-"]').evaluateAll((els) => els.map((el) => el.id));
  return headers.map((id) => id.replace(/^widgetHeader-/, ''));
}

/** Select a widget the way a person does: click its header. */
async function fSelectWidget(page: Page, widgetId: string): Promise<void> {
  await page.locator(`[id="widgetHeader-${widgetId}"]`).click();
  await page.waitForTimeout(1_000);
}

/** A SQL widget shown as a table; returns its id. */
async function fAddTabulator(page: Page, sql: string): Promise<string> {
  await addWidgetFromQuery(page);
  await runSqlQuery(page, sql);
  await switchToWidget(page, 'tabulator');
  return getLastWidgetId(page);
}

/** What a table writes out, by the id of its element: `widgetViz-<id>` on the Canvas, `widgetTabulator-<cid>` published. */
async function fTabulatorText(page: Page, elementId: string): Promise<string> {
  const tile = page.locator(`[id="${elementId}"]`);
  await tile.waitFor({ state: 'visible', timeout: 30_000 });
  return tile.evaluate((el) => `${el.textContent ?? ''} ${el.shadowRoot?.textContent ?? ''}`);
}

/** Open the settings of a table's column and choose its format, then go back. */
async function fSetColumnFormat(page: Page, widgetId: string, field: string, format: string): Promise<void> {
  await openColumnSettings(page, widgetId, field);
  await page.locator('#selectColumnFormat').selectOption(format);
  await closeColumnSettings(page);
}

/** Open a saved canvas again, as a person does with the address bar, and wait for its widgets. */
async function fReopenCanvas(page: Page, canvasId: string, widgetId: string): Promise<void> {
  await page.goto(`${AGORA_BASE_URL}/explore-data/${canvasId}`);
  await page.locator('#btnCanvasName').waitFor({ state: 'visible', timeout: 30_000 });
  await page.locator(`[id="widgetHeader-${widgetId}"]`).waitFor({ state: 'visible', timeout: 30_000 });
}

/** The canvas the server saved, its `state` read as the object it is. */
async function fSavedState(page: Page, canvasId: string): Promise<{ widgets: Array<Record<string, any>> }> {
  return JSON.parse((await readCanvas(page, canvasId)).state);
}

// ── Group G1 ─────────────────────────────────────────────────────────────────

/** Two filters: several of 120 order ids (three pages of 50, 50, 20), and one of the channels as buttons. */
const G1_FILTERS: DashboardFilter[] = [
  {
    label: 'Pick',
    choices: 'SELECT DISTINCT CAST(order_id AS VARCHAR) AS value, CAST(order_id AS VARCHAR) AS label FROM dash_demo.orders ORDER BY 1 LIMIT 120',
    pick: 'several',
  },
  { label: 'Mode', column: 'dash_demo.orders.channel', pick: 'buttons' },
];

/** One number of the orders: a canvas that can be published. */
async function g1AddNumber(page: Page): Promise<void> {
  await addWidgetFromQuery(page);
  await runSqlQuery(page, 'SELECT count(*) AS orders FROM dash_demo.orders');
  await switchToWidget(page, 'value');
  await setValueField(page, 'orders');
}

/** The text of a multiselect's count label. */
async function g1Count(page: Page, id: string): Promise<string> {
  return (await page.locator(`#${id}_lblCount`).innerText()).trim();
}

/** Add an attribute row and fill its name and value. Returns the row's position, the suffix of its ids. */
async function g1AddAttr(page: Page, name: string, value: string): Promise<number> {
  const n = await page.locator('[id^="shareAttrName-"]').count();
  await page.locator('#btnAddShareAttribute').click();
  await expect(page.locator(`[id="shareAttrName-${n}"]`)).toBeVisible();
  await page.locator(`[id="shareAttrName-${n}"]`).fill(name);
  await page.locator(`[id="shareAttrValue-${n}"]`).fill(value);
  return n;
}

// ── Group G2 ─────────────────────────────────────────────────────────────────

/** The column settings the server saved for one field of the canvas's first widget (undefined when none). */
async function g2Stored(page: Page, canvasId: string, field: string): Promise<Record<string, any> | undefined> {
  return (await dStoredWidgets(page, canvasId))[0]?.displayConfig?.columnSettings?.[field];
}

/** Open a column's settings, run `edit` on them, then go back to the widget's own. */
async function g2Edit(page: Page, widgetId: string, field: string, edit: () => Promise<void>): Promise<void> {
  await openColumnSettings(page, widgetId, field);
  await edit();
  await closeColumnSettings(page);
}

/** Wait until the table widget `<id>` writes out text that matches. */
async function g2TableShows(page: Page, widgetId: string, pattern: RegExp, message: string): Promise<void> {
  await expect.poll(() => fTabulatorText(page, `widgetViz-${widgetId}`), { message, timeout: 20_000 }).toMatch(pattern);
}

/** Wait until the table widget `<id>` no longer writes out text that matches. */
async function g2TableLacks(page: Page, widgetId: string, pattern: RegExp, message: string): Promise<void> {
  await expect.poll(() => fTabulatorText(page, `widgetViz-${widgetId}`), { message, timeout: 20_000 }).not.toMatch(pattern);
}

/** Open a column's settings from the panel's own list of columns, and go back (nothing is changed on the way). */
async function g2OpenFromListAndClose(page: Page, field: string): Promise<void> {
  await openDisplayTab(page);
  await page.locator(`[id="btnEditColumn-${field}"]`).click();
  await page.locator('#panelColumnSettings').waitFor({ state: 'visible', timeout: 5_000 });
  await closeColumnSettings(page);
}

// ── Group G3 ─────────────────────────────────────────────────────────────────

/** The widget id of the divider on the canvas: the divider has no header, so `getLastWidgetId` cannot find it. */
async function g3DividerId(page: Page): Promise<string> {
  const holder = page.locator('[id^="widgetDivider-"]').first();
  await holder.waitFor({ state: 'visible', timeout: 15_000 });
  return (await holder.getAttribute('id'))!.replace('widgetDivider-', '');
}

/** A canvas row as the canvas list reads it (`state` is a JSON string). */
function g3FakeCanvas(): Record<string, unknown> {
  return { id: 'e2e-mech-m45-fake', name: 'E2E mech M45 fake', state: '{"widgets":[]}', updatedAt: new Date().toISOString() };
}

/** Answer the canvas list (GET /canvases) with `rows`; every other call (create, delete) goes through. */
async function g3AnswerCanvasList(page: Page, rows: unknown[]): Promise<void> {
  await page.route(/\/canvases$/, async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) });
  });
}

// ── Group G4 ─────────────────────────────────────────────────────────────────

// Spec-level helpers used from the other groups: eNewVisualWidget, eWidgetRows, eScalar, eStoredWidgets,
// cDragPivotField.

/** The rows the widget has once `ok` holds for them (the old rows stay until the new answer lands). */
async function g4RowsWhere(
  page: Page,
  widgetId: string,
  ok: (rows: Array<Record<string, unknown>>) => boolean,
  message: string,
): Promise<Array<Record<string, unknown>>> {
  let rows: Array<Record<string, unknown>> = [];
  await expect
    .poll(
      async () => {
        rows = await eWidgetRows(page, widgetId);
        return ok(rows);
      },
      { message, timeout: 30_000, intervals: [500] },
    )
    .toBe(true);
  return rows;
}

/** The aggregate of a one-value widget, once it equals `expected`. */
async function g4ScalarIs(page: Page, widgetId: string, expected: number, message: string): Promise<void> {
  await expect
    .poll(async () => eScalar(await eWidgetRows(page, widgetId)), { message, timeout: 30_000, intervals: [500] })
    .toBe(expected);
}

/** `sum(field)` of the frozen rows per value of `by`, sorted ascending. */
function g4SumBy(rows: Array<Record<string, string>>, by: string, field: string): number[] {
  const sums: Record<string, number> = {};
  for (const r of rows) sums[r[by]] = (sums[r[by]] ?? 0) + Number(r[field]);
  return Object.values(sums).sort((a, b) => a - b);
}

/** The radius of every bubble the chart of a widget draws, sorted ascending. */
async function g4Radii(page: Page, widgetId: string): Promise<number[]> {
  const radii = await page.evaluate((id) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const chart = (document.getElementById(`widgetViz-${id}`) as any)?.getChartInstance?.();
    const points: Array<{ r?: number }> = (chart?.data?.datasets ?? []).flatMap((ds: { data?: Array<{ r?: number }> }) => ds.data ?? []);
    return points.map((p) => Number(p.r));
  }, widgetId);
  return radii.sort((a, b) => a - b);
}

/** Whether the bars of a widget's chart stack, and how many series it draws. */
async function g4ChartStack(page: Page, widgetId: string): Promise<{ stacked: boolean; series: number }> {
  return page.evaluate((id) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const chart = (document.getElementById(`widgetViz-${id}`) as any)?.getChartInstance?.();
    return {
      stacked: chart?.options?.scales?.y?.stacked === true,
      series: (chart?.data?.datasets ?? []).length,
    };
  }, widgetId);
}

/** The colour of the first name of a widget's Sankey, as it is drawn. */
async function g4SankeyColour(page: Page, widgetId: string): Promise<string> {
  const colour = await page.locator(`[id="widgetSankey-${widgetId}"] svg rect`).first().getAttribute('fill', { timeout: 10_000 }).catch(() => null);
  return (colour ?? '').toLowerCase();
}

// ── Group G5 ─────────────────────────────────────────────────────────────────

/** What the pivot tests below are held to, counted in the seeded rows (`frozenRows`), never typed in. */
const g5Orders = frozenRows('orders');
const g5Distinct = (column: string): string[] => [...new Set(g5Orders.map((r) => r[column]))].sort();
const g5Statuses = g5Distinct('status');
const g5Channels = g5Distinct('channel');

/** The same token the pivot puts in the ids of its controls (RbPivotTable `pvtIdToken`). */
const g5Token = (v: unknown): string => String(v).replace(/[^A-Za-z0-9_-]+/g, '_');

/** Orders per `<status>::<channel>` cell, optionally only for some statuses. */
function g5Counts(statuses: string[] = g5Statuses): Record<string, number> {
  const n: Record<string, number> = {};
  for (const s of statuses) for (const c of g5Channels) n[`${s}::${c}`] = 0;
  for (const r of g5Orders) if (statuses.includes(r.status)) n[`${r.status}::${r.channel}`] += 1;
  return n;
}

/** total_amount summed per `<status>::<channel>` cell. */
function g5Sums(statuses: string[] = g5Statuses): Record<string, number> {
  const n: Record<string, number> = {};
  for (const s of statuses) for (const c of g5Channels) n[`${s}::${c}`] = 0;
  for (const r of g5Orders) if (statuses.includes(r.status)) n[`${r.status}::${r.channel}`] += Number(r.total_amount);
  return n;
}

/** Orders per value of one column (what a "by value" sort orders the keys by). */
const g5Totals = (column: string): Record<string, number> =>
  g5Orders.reduce<Record<string, number>>((n, r) => ({ ...n, [r[column]]: (n[r[column]] ?? 0) + 1 }), {});

const g5NonDecreasing = (keys: string[], totals: Record<string, number>, desc = false): boolean =>
  keys.every((k, i) => i === 0 || (desc ? totals[keys[i - 1]] >= totals[k] : totals[keys[i - 1]] <= totals[k]));

/** Every cell of `p` equals `truth` (a missing truth cell is 0; Sum cells compared to 2 decimals). */
function g5ExpectCells(p: CPivotState, truth: Record<string, number>, what: string): void {
  for (const [cell, value] of Object.entries(p.cells)) {
    expect(value, `${what}: ${cell}`).toBeCloseTo(truth[cell] ?? 0, 2);
  }
}

/**
 * `g5ExpectCells` as a yes or no, for a wait: a published pivot counts on the server, so after the
 * reader changes the aggregator or the value field its cells keep the old numbers until the answer
 * arrives, and only then are they worth checking.
 */
const g5CellsMatch = (p: CPivotState, truth: Record<string, number>): boolean =>
  Object.entries(p.cells).every(([cell, value]) => Math.abs(value - (truth[cell] ?? 0)) < 0.005);

/**
 * Build the pivot the reader tests need (rows = status, columns = channel, Count, no value field, open to rearranging),
 * publish the dashboard and open it. Hands back the pivot element and the prefix of its control ids.
 */
async function g5PublishPivot(
  page: Page,
  canvasId: string,
): Promise<{ reportId: string; pivot: Locator }> {
  await addWidgetFromQuery(page);
  await runSqlQuery(page, 'SELECT status, channel, total_amount FROM dash_demo.orders');
  await switchToWidget(page, 'pivot');
  await setWidgetDsl(page, [
    'pivotTable {',
    "  rows 'status'",
    "  cols 'channel'",
    "  aggregation 'count'",
    "  type 'table'",
    "  rowOrder 'key_a_to_z'",
    "  colOrder 'key_a_to_z'",
    '  fieldList true',
    '}',
    '',
  ].join('\n'));
  const cid = (await getCanvasComponentIds(page, canvasId)).pivot[0];
  const published = await publishDashboard(page);
  await openPublished(page, published.reportId);
  const pivot = page.locator(`[id="widgetPivot-${cid}"]`);
  await expect(pivot, 'the published pivot is on the page').toBeVisible({ timeout: 60_000 });
  await cWaitPivot(pivot, (x) => cSame(x.rowKeys, g5Statuses) && cSame(x.colKeys, g5Channels),
    'the published pivot counts orders per status and channel');
  return { reportId: published.reportId, pivot };
}

// ── Group P ─────────────────────────────────────────────────────────────────

/** The seeded orders — the same frozen rows the pivot group reads, and the truth these numbers
 *  come from: a slicer's effect is counted in the file the database was filled from. */
const pOrders = g5Orders;
const pCount = (ok: (r: Record<string, string>) => boolean): number => pOrders.filter(ok).length;
const pChannels = g5Channels;
/** The devices the orders really ship on (a sales_rep order has none, and a slicer lists no NULL). */
const pDevices = [...new Set(pOrders.map((r) => r.device))].filter((d) => d !== '').sort();
/** The devices one channel ships on: `mobile_app` only ships on a phone, which is what makes a
 *  grey-out worth asserting - the other devices are excluded by that one pick. */
const pDevicesOf = (channel: string): string[] =>
  [...new Set(pOrders.filter((r) => r.channel === channel).map((r) => r.device))].filter((d) => d !== '').sort();
/** Every channel-and-device pair the orders hold: the rows a query grouped by both answers. */
const pPairs = [...new Set(pOrders.map((r) => `${r.channel}/${r.device}`))];
/** Orders per channel, for the rows a chart grouped by channel is handed. */
function pPerChannel(ok: (r: Record<string, string>) => boolean = () => true): Record<string, number> {
  const n: Record<string, number> = {};
  for (const r of pOrders) if (ok(r)) n[r.channel] = (n[r.channel] ?? 0) + 1;
  return n;
}

/** A value as `rb-slicer` writes it into its own ids (its `safeId`). */
const pSafeId = (value: string): string => value.replace(/[^a-zA-Z0-9_-]/g, '_');

/** One value of one slicer, by its own id (the slicer's id is the widget's). */
const pValue = (page: Page, slicer: string, value: string): Locator =>
  page.locator(`[id="slicerValue-${slicer}-${pSafeId(value)}"]`);

/** Pick a value, or drop it again: one click on the value, the way a reader does it. */
async function pClick(page: Page, slicer: string, value: string): Promise<void> {
  await pValue(page, slicer, value).click();
  await page.waitForTimeout(500);
}

/** Wait until the rows a widget was handed satisfy `ok`, then hand them back. */
async function pWaitRows(
  page: Page,
  widgetId: string,
  ok: (rows: Array<Record<string, unknown>>) => boolean,
  message: string,
): Promise<Array<Record<string, unknown>>> {
  await expect
    .poll(async () => ok(await eWidgetRows(page, widgetId)), { message, timeout: 30_000, intervals: [1_000] })
    .toBe(true);
  return eWidgetRows(page, widgetId);
}

/** What a chart grouped by channel draws, as `channel → the bar's value`. A chart is not handed
 *  rows the way a table is (`eWidgetRows` finds nothing on `rb-chart`): its numbers live in its own
 *  instance, which is where `cReadChart` reads the labels from too. */
async function pChartCounts(page: Page, widgetId: string): Promise<Record<string, number>> {
  return cViz(page, widgetId).evaluate((el) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const chart = (el as any).getChartInstance?.();
    if (!chart) return {};
    const labels: string[] = (chart.data.labels ?? []).map(String);
    const values: unknown[] = chart.data.datasets?.[0]?.data ?? [];
    return Object.fromEntries(labels.map((label, i) => [label, Number(values[i])]));
  });
}

/**
 * Click the bar a label stands for, where the chart draws it.
 *
 * A chart is one canvas element: there is no element per bar to find by id, so Chart.js is asked
 * which pixel its bar occupies and the mouse is clicked there. It has to be a real click - that is
 * the only kind `rb-chart` listens for, and `intersect: true` means a click beside the bar is not a
 * click on it. The position is polled because a published tile is replaced by a copy of itself
 * whenever the selections change, and the copy draws its chart again from scratch.
 */
async function pClickBar(chart: Locator, label: string): Promise<void> {
  let at: { x: number; y: number } | null = null;
  await expect
    .poll(async () => {
      if ((await chart.count()) === 0) return false;
      await chart.scrollIntoViewIfNeeded().catch(() => {});
      at = await chart.evaluate((el, wanted) => {
        // On the Canvas the locator is the chart itself (`widgetViz-<id>`); published, it is the
        // chart's own box (`widgetChart-<cid>`), inside the chart's shadow root.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const instance = (((el.getRootNode() as ShadowRoot).host ?? el) as any).getChartInstance?.();
        if (!instance) return null;
        const index = (instance.data.labels ?? []).findIndex((l: unknown) => String(l) === wanted);
        if (index < 0) return null;
        const bar = instance.getDatasetMeta(0)?.data?.[index];
        if (!bar) return null;
        const point = typeof bar.getCenterPoint === 'function' ? bar.getCenterPoint() : { x: bar.x, y: bar.y };
        const box = instance.canvas.getBoundingClientRect();
        return { x: box.x + point.x, y: box.y + point.y };
      }, label);
      return at !== null;
    }, { message: `the chart draws a bar for ${label}`, timeout: 60_000, intervals: [1_000] })
    .toBe(true);
  await chart.page().mouse.click(at!.x, at!.y);
  await chart.page().waitForTimeout(500);
}

/**
 * What a PUBLISHED tile shows, by its own component id.
 *
 * Not the `data` property the canvas's `eWidgetRows` reads: a published widget fetches its own rows
 * and never writes them back into that property (`RbValue` keeps a `displayValue`, `RbTabulator`
 * hands its rows to Tabulator), so what a reader sees is what there is to read. A published tile is
 * also replaced by a copy of itself when the parameters change (`refreshDataWidgets`), so it is
 * looked up again on every read.
 */
async function pPublishedText(page: Page, componentId: string): Promise<string> {
  const tile = page.locator(`[id="widgetValue-${componentId}"]`);
  if ((await tile.count()) === 0) return '';
  return tile.innerText();
}

/** The number a published KPI has written out, commas and all. */
async function pPublishedNumberIs(page: Page, componentId: string, want: number, message: string): Promise<void> {
  await expect
    .poll(async () => bDigits(await pPublishedText(page, componentId)), { message, timeout: 60_000, intervals: [1_000] })
    .toBe(String(want));
}

/** A value of the data as a dashboard writes it: `mobile_app` is "Mobile app", `web` is "Web". */
const asWritten = (value: string): string => `${value.charAt(0).toUpperCase()}${value.slice(1).replace(/_/g, ' ')}`;

/** The cells a published table shows, row by row, in its own column order. An answer of no rows at
 *  all is one of the answers worth asserting, which is why this does not wait for rows. */
async function pPublishedCells(page: Page, componentId: string): Promise<string[][]> {
  return page.locator(`[id^="tabRow-${componentId}-"]`).evaluateAll((rows, cid) =>
    rows.map((row) =>
      Array.from(row.querySelectorAll(`[id^="tabCell-${cid}-"]`)).map((cell) => (cell as HTMLElement).innerText.trim()),
    ),
  componentId);
}

/** Wait until the cells a published table shows satisfy `ok`, then hand them back. */
async function pWaitCells(
  page: Page,
  componentId: string,
  ok: (cells: string[][]) => boolean,
  message: string,
): Promise<string[][]> {
  await expect
    .poll(async () => ok(await pPublishedCells(page, componentId)), { message, timeout: 60_000, intervals: [1_000] })
    .toBe(true);
  return pPublishedCells(page, componentId);
}

/** What a widget says about the slicer fields that do not reach it. */
const pNotFiltered = (page: Page, widgetId: string): Locator =>
  page.locator(`[id="widgetNotFiltered-${widgetId}"]`);

test.describe('Canvas mechanics', () => {
  let externalBrowser: Browser | null = null;
  let electronPage: Page | null = null;
  let page: Page;
  let showedSamplesBefore = false;

  test.beforeAll(async ({ beforeAfterAll }: { beforeAfterAll: unknown }) => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const app = beforeAfterAll as any;
    electronPage = process.env.TEST_ENV === 'electron' ? await app.firstWindow() : app.context.pages()[0];
    await Helpers.signInIfLoginFormIsShown(electronPage!);

    // The data first: every number a test asserts is a row of the demo data seeded for one fixed day.
    await reseedDashDemoData(adminFetch, SERVER_URL);

    await SelfServicePortalsTestHelper.startApp(new FluentTester(electronPage!).gotoApps(), AGORA_APP_ID);
    const result = await SelfServicePortalsTestHelper.createExternalBrowser();
    externalBrowser = result.browser;
    await Helpers.signInBrowserContext(result.context);
    await SelfServicePortalsTestHelper.waitForServerReady(result.page, AGORA_BASE_URL);
    page = result.page;

    // The sample connection the tests live on is hidden until this preference is on.
    showedSamplesBefore = await readShowSamples(page);
    await setShowSamples(page, true);
  });

  test.afterAll(async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    if (page && !showedSamplesBefore) await setShowSamples(page, false);
    if (externalBrowser) await externalBrowser.close();
    if (electronPage) {
      await SelfServicePortalsTestHelper.stopApp(new FluentTester(electronPage).gotoApps(), AGORA_APP_ID);
    }
  });

  // ────────────────────────────────────────────────────────────────────────────
  // M01 — Rename a canvas
  // ────────────────────────────────────────────────────────────────────────────
  test('(canvas mechanics) M01 Rename a canvas', async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    const original = 'E2E mech M01 Rename';
    const renamed = 'E2E mech M01 Renamed on purpose';

    await withFreshCanvas(page, original, async (canvasId) => {
      // + the toolbar shows the new name, the server has it, a reload shows it, and so does the canvas list's card.
      await aRenameCanvas(page, renamed);
      await expect(page.locator('#btnCanvasName')).toHaveText(renamed);
      await aWaitStoredName(page, canvasId, renamed);
      await page.reload();
      await expect(page.locator('#btnCanvasName')).toHaveText(renamed, { timeout: 30_000 });
      await page.goto(CANVAS_LIST_URL);
      await expect(page.locator(`#canvasCard-${canvasId}`)).toContainText(renamed, { timeout: 30_000 });

      // − Escape takes back what was typed: the box closes and the name is the one it had, here and on the server.
      await page.goto(`${AGORA_BASE_URL}/explore-data/${canvasId}`);
      await page.locator('#btnCanvasName').click();
      await page.locator('#txtDashboardName').fill('Typed then Escape');
      await page.keyboard.press('Escape');
      await expect(page.locator('#txtDashboardName')).toHaveCount(0);
      await expect(page.locator('#btnCanvasName')).toHaveText(renamed);

      // − A name of nothing is none: Enter on an empty box keeps the name before.
      await aRenameCanvas(page, '');
      await expect(page.locator('#btnCanvasName')).toHaveText(renamed);
      await page.waitForTimeout(2_000); // longer than the autosave debounce
      expect((await aStored(page, canvasId)).name).toBe(renamed);
    });
  });

  // ────────────────────────────────────────────────────────────────────────────
  // M02 — Delete a widget
  // ────────────────────────────────────────────────────────────────────────────
  test('(canvas mechanics) M02 Delete a widget', async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);

    await withFreshCanvas(page, 'E2E mech M02 Delete a widget', async (canvasId) => {
      await addUIElement(page, 'text', { textContent: 'first widget' });
      const textId = await getLastWidgetId(page);
      await addTableToCanvas(page, 'dash_demo.orders');
      const tableId = await getLastWidgetId(page);
      expect(await aWidgetCount(page)).toBe(2);

      // − Delete and Backspace typed inside the SQL editor edit its text and delete no widget (the typing guard).
      await aSelectWidget(page, tableId);
      await eOpenFinetune(page, 'sql');
      await page.locator('#sqlEditorInput').click();
      await page.keyboard.press('Control+a');
      await page.keyboard.type('SELECT 1 AS one');
      await page.keyboard.press('Backspace');
      await page.keyboard.press('Home');
      await page.keyboard.press('Delete');
      await expect(page.locator('#sqlEditorInput')).toContainText('ELECT 1 AS on');
      expect(await aWidgetCount(page)).toBe(2);

      // − The same inside the Text widget's own box.
      await aSelectWidget(page, textId);
      await page.locator('#txtWidgetTextContent').click();
      await page.keyboard.press('End');
      await page.keyboard.press('Backspace');
      await page.keyboard.press('Home');
      await page.keyboard.press('Delete');
      await expect(page.locator('#txtWidgetTextContent')).toHaveValue('irst widge');
      expect(await aWidgetCount(page)).toBe(2);

      // + The widget's own x button deletes the selected widget.
      await aSelectWidget(page, tableId);
      await page.locator(`#btnDeleteWidget-${tableId}`).click();
      await expect(page.locator(`#widget-${tableId}`)).toHaveCount(0);
      expect(await aWidgetCount(page)).toBe(1);

      // + Selecting the other and pressing Delete (focus on the page, not in a box) deletes it too.
      await aSelectWidget(page, textId);
      await page.keyboard.press('Delete');
      await expect(page.locator(`#widget-${textId}`)).toHaveCount(0);
      expect(await aWidgetCount(page)).toBe(0);

      // + Both are gone from the stored state, not just from the screen.
      await expect
        .poll(async () => ((await aStored(page, canvasId)).widgets as unknown[]).length,
          { timeout: 20_000, intervals: [500] })
        .toBe(0);
    });
  });

  // ────────────────────────────────────────────────────────────────────────────
  // M03 — Undo and redo with the toolbar
  // ────────────────────────────────────────────────────────────────────────────
  test('(canvas mechanics) M03 Undo and redo with the toolbar', async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);

    await aWithBareCanvas(page, 'E2E mech M03 Undo and redo', async (canvasId) => {
      // − A brand-new canvas has nothing to undo or redo: both buttons are disabled.
      await expect(page.locator('#btnCanvasUndo')).toBeDisabled();
      await expect(page.locator('#btnCanvasRedo')).toBeDisabled();

      // + The orders per channel, as bars and then as a ring.
      await selectConnectionByCode(page, DASH_DEMO_CONNECTION);
      await addTableToCanvas(page, 'dash_demo.orders');
      await addGroupBy(page, 'channel');
      await addAggregation(page, 0, 'COUNT', '*');
      await switchToWidget(page, 'chart');
      await setChartType(page, 'bar');
      await expect.poll(() => aStoredChartType(page, canvasId), { timeout: 20_000, intervals: [500] }).toBe('bar');
      await setChartType(page, 'doughnut');
      await expect.poll(() => aStoredChartType(page, canvasId), { timeout: 20_000, intervals: [500] }).toBe('doughnut');

      // + Undo steps back: first the chart type (to bar), then, further back, the widget itself.
      // The widget was made in several steps, so the test undoes until the wanted state shows, and asserts that it is
      // reached by going back.
      const toBar = await aUndoUntil(page, async () => (await aStoredChartType(page, canvasId)) === 'bar');
      expect(toBar, 'the chart type came back by undoing').toBeGreaterThanOrEqual(1);
      expect(await aWidgetCount(page), 'the widget is still there at bar').toBe(1);

      const toEmpty = await aUndoUntil(page, async () =>
        ((await aStored(page, canvasId)).widgets as unknown[]).length === 0);
      expect(toEmpty).toBeGreaterThanOrEqual(1);
      await expect.poll(() => aWidgetCount(page), { timeout: 10_000 }).toBe(0);

      // + Redo steps forward: once brings the widget back, and it is not yet the ring.
      await expect(page.locator('#btnCanvasRedo')).toBeEnabled();
      await page.locator('#btnCanvasRedo').click();
      await expect.poll(() => aWidgetCount(page), { timeout: 10_000 }).toBe(1);
      await page.waitForTimeout(1_800);
      expect(await aStoredChartType(page, canvasId)).not.toBe('doughnut');

      // + Redo until the end brings the ring back.
      for (let i = 0; i < 10 && (await aStoredChartType(page, canvasId)) !== 'doughnut'; i++) {
        if (!(await page.locator('#btnCanvasRedo').isEnabled())) break;
        await page.locator('#btnCanvasRedo').click();
        await page.waitForTimeout(1_800);
      }
      expect(await aStoredChartType(page, canvasId)).toBe('doughnut');

      // − Opened again, the canvas begins as it was left: there is nothing to undo, and the keys of Undo do not empty it.
      await page.reload();
      await expect.poll(() => aWidgetCount(page), { timeout: 30_000 }).toBe(1);
      await expect(page.locator('#btnCanvasUndo')).toBeDisabled();
      await page.keyboard.press('Control+z');
      await page.waitForTimeout(1_800);
      expect([await aWidgetCount(page), await aStoredChartType(page, canvasId)]).toEqual([1, 'doughnut']);
    });
  });

  // ────────────────────────────────────────────────────────────────────────────
  // M04 — Autosave
  // ────────────────────────────────────────────────────────────────────────────
  test('(canvas mechanics) M04 Autosave', async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);

    await withFreshCanvas(page, 'E2E mech M04 Autosave', async (canvasId) => {
      const putOnly = (pattern: string, handler: (route: Route) => Promise<void>) =>
        page.route(pattern, async (route) => {
          if (route.request().method() !== 'PUT') return route.continue();
          return handler(route);
        });
      const PUT_URL = '**/api/dp/canvases/*';
      const textBox = page.locator('#txtWidgetTextContent');

      await addUIElement(page, 'text', { textContent: 'first' });
      const textId = await getLastWidgetId(page);
      await aSelectWidget(page, textId);
      await expect(page.locator('#saveStatus')).toContainText('Saved', { timeout: 20_000 });

      try {
        // + The indicator walks "Unsaved changes" -> "Saving…" -> "Saved · …" (the save is slowed so "Saving…" can be seen).
        await putOnly(PUT_URL, async (route) => {
          await new Promise((resolve) => setTimeout(resolve, 1_500));
          await route.continue();
        });
        await textBox.fill('Autosave one');
        await expect(page.locator('#saveStatus')).toContainText('Unsaved changes');
        await expect(page.locator('#saveStatus')).toContainText('Saving…', { timeout: 10_000 });
        // − A change made while it saves is not called saved with it. + It is saved after it.
        await textBox.fill('Autosave one, and more');
        await expect(page.locator('#saveStatus')).toContainText('Unsaved changes', { timeout: 10_000 });
        await expect(page.locator('#saveStatus')).toContainText('Saved ·', { timeout: 20_000 });
        await page.unroute(PUT_URL);

        // + A reload shows the change.
        await page.reload();
        await expect(page.locator(`#widget-${textId}`)).toContainText('Autosave one, and more', { timeout: 30_000 });

        // + Ctrl+S saves at once: a PUT leaves within 900 ms of the keys, well before the 1.2 s debounce.
        await aSelectWidget(page, textId);
        await textBox.fill('Autosave two');
        await Promise.all([
          page.waitForRequest((r) => r.method() === 'PUT' && r.url().includes('/canvases/'), { timeout: 900 }),
          page.keyboard.press('Control+s'),
        ]);
        await expect(page.locator('#saveStatus')).toContainText('Saved', { timeout: 20_000 });
        await expect
          .poll(async () => JSON.stringify((await aStored(page, canvasId)).widgets), { timeout: 20_000, intervals: [500] })
          .toContain('Autosave two');

        // − With the save refused (500) the indicator says "Save failed" and the change stays on screen.
        await putOnly(PUT_URL, async (route) => {
          await route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"refused on purpose"}' });
        });
        await textBox.fill('Autosave three');
        await expect(page.locator('#saveStatus')).toContainText('Save failed', { timeout: 20_000 });
        await expect(page.locator(`#widget-${textId}`)).toContainText('Autosave three');
        await expect(textBox).toHaveValue('Autosave three');
        expect(JSON.stringify((await aStored(page, canvasId)).widgets), 'the refused save wrote nothing')
          .not.toContain('Autosave three');
      } finally {
        // Back to a working save, and the change is then saved (so leaving the page asks nothing).
        await page.unroute(PUT_URL);
        await page.keyboard.press('Control+s');
        await expect(page.locator('#saveStatus')).toContainText('Saved', { timeout: 20_000 });
      }
      await expect
        .poll(async () => JSON.stringify((await aStored(page, canvasId)).widgets), { timeout: 20_000, intervals: [500] })
        .toContain('Autosave three');
    });
  });

  // ────────────────────────────────────────────────────────────────────────────
  // M05 — Edit / Preview, and the full-screen preview
  // ────────────────────────────────────────────────────────────────────────────
  test('(canvas mechanics) M05 Edit / Preview and the full-screen preview', async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    const name = 'E2E mech M05 Preview';

    await withFreshCanvas(page, name, async (canvasId) => {
      await addUIElement(page, 'text', { textContent: 'Preview me' });
      const textId = await getLastWidgetId(page);
      await aSelectWidget(page, textId);
      await expect(page.locator('#configPanel')).toBeVisible();
      await expect(page.locator(`#widgetResizeGrip-${textId}`)).toHaveCount(1);
      const gridOf = async () =>
        String(JSON.stringify(((await aStored(page, canvasId)).widgets as Array<Record<string, any>> | undefined)?.[0]?.gridPosition));
      // A text starts as wide as the canvas. Half as wide, it has room to be dragged.
      await expect.poll(gridOf, { timeout: 20_000, intervals: [500] }).toContain('"w":12');
      await placeWidget(page, { x: 0, y: 0, w: 6, h: 1 }, textId);
      await expect.poll(gridOf, { timeout: 20_000, intervals: [500] }).toContain('"w":6');

      // + Control: in Edit mode a drag of the header does move the widget (the negative below means something).
      const before = await gridOf();
      await aDragHeader(page, textId, 260, 0);
      await expect.poll(gridOf, { timeout: 20_000, intervals: [500] }).not.toBe(before);

      // + Preview: the left panel, the config panel and every resize grip are gone, and a click opens no panel.
      await page.locator('#btnEditPreview').click();
      await expect(page.locator('#btnCollapseLeftPanel')).toHaveCount(0);
      await expect(page.locator('#configPanel')).toHaveCount(0);
      await expect(page.locator('[id^="widgetResizeGrip-"]')).toHaveCount(0);
      await page.locator(`#widgetHeader-${textId}`).click();
      await expect(page.locator('#configPanel')).toHaveCount(0);
      await expect(page.locator('#btnExpandRightPanel')).toHaveCount(0);

      // − In Preview, dragging the header moves nothing: the stored gridPosition is unchanged.
      const moved = await gridOf();
      await aDragHeader(page, textId, -200, 120);
      await page.waitForTimeout(2_500); // longer than the autosave debounce
      expect(await gridOf()).toBe(moved);

      // + Back to Edit: the panels come back.
      await page.locator('#btnEditPreview').click();
      await expect(page.locator('#btnCollapseLeftPanel')).toBeVisible();
      await expect(page.locator(`#widgetResizeGrip-${textId}`)).toHaveCount(1);

      // + Full-screen preview: its own page with the canvas name and the widget; Close Preview returns to the editor.
      await expect.poll(async () => (await aStored(page, canvasId)).name).toBe(name);
      await page.locator('#btnFullScreenPreview').click();
      await page.waitForURL(new RegExp(`/explore-data/${canvasId}/preview$`), { timeout: 30_000 });
      await expect(page.locator('#previewCanvasName')).toHaveText(name, { timeout: 30_000 });
      await expect(page.locator(`#widget-${textId}`)).toContainText('Preview me');
      await expect(page.locator('#configPanel')).toHaveCount(0);
      await page.locator('#btnClosePreview').click();
      await page.waitForURL(new RegExp(`/explore-data/${canvasId}$`), { timeout: 30_000 });
      await expect(page.locator('#btnCanvasName')).toHaveText(name, { timeout: 30_000 });
    });
  });

  // ────────────────────────────────────────────────────────────────────────────
  // M06 — Share dialog
  // ────────────────────────────────────────────────────────────────────────────
  test('(canvas mechanics) M06 Share dialog', async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    let reportId: string | undefined;
    let reader: Page | undefined;
    let readerContext: BrowserContext | undefined;

    try {
      await withFreshCanvas(page, 'E2E mech M06 Share dialog', async (canvasId) => {
        // A dashboard with one filter to pick from and one number that answers to it.
        await addDashboardFilters(page, [B_CHANNEL_FILTER]);
        await bAddSqlNumber(page, B_CHANNEL_COUNT_SQL, 'orders');
        const published = await publishDashboard(page);
        reportId = published.reportId;
        const numberIds = (await getCanvasComponentIds(page, canvasId)).value;

        // The truth this link must show: the orders of the locked channel, asked as the signed-in author.
        const truth = bOnlyNumber(await bData(page, reportId, numberIds[0], { channel: B_CHANNEL }));
        expect(truth, 'the locked channel has orders').toBeGreaterThan(0);

        // Publish, then Share: lock the channel, expire in 7 days, create, copy.
        await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: AGORA_BASE_URL });
        await page.locator('#btnShareDashboard').click();
        await page.locator('#shareDialog').waitFor({ state: 'visible', timeout: 10_000 });
        await page.locator('#shareLockParam-channel').check();
        const lockValue = page.locator('#shareLockValue-channel');
        await lockValue.waitFor({ state: 'visible', timeout: 10_000 });
        // The lock's control is a filter bar of its own, with its form named after it: the page's
        // filter bar is still the one #formReportParameters.
        await expect(page.locator('#shareLockValue-channel_formReportParameters')).toBeVisible();
        await expect(page.locator('#formReportParameters')).toHaveCount(1);
        await lockValue.locator('#channel').selectOption(B_CHANNEL);
        await page.locator('#shareExpiry').selectOption('7');
        await page.locator('#btnCreateShareLink').click();
        await page.locator('#shareNewUrl').waitFor({ state: 'visible', timeout: 15_000 });
        const url = await page.locator('#shareNewUrl').inputValue();
        await page.locator('#btnCopyShareUrl').click();
        expect(
          await page.evaluate(() => navigator.clipboard.readText()),
          'the clipboard holds the link the dialog shows',
        ).toBe(url);

        // The links table lists it with its lock and an expiry (not "Never").
        const row = page.locator('#tableShareLinks [id^="shareLink-"]');
        await expect(row, 'one link is listed').toHaveCount(1);
        await expect(row).toContainText(`channel = ${B_CHANNEL}`);
        await expect(row, 'the 7-day link has an expiry').not.toContainText('Never');

        // A fresh, signed-out browser context opens it: the value is fixed, the control dead, the number the truth.
        readerContext = await page.context().browser()!.newContext();
        reader = await readerContext.newPage();
        await reader.goto(url, { waitUntil: 'networkidle', timeout: 60_000 });
        await expect(reader.locator('#publishedDashboard'), 'the link opens the dashboard with no sign-in')
          .toBeVisible({ timeout: 60_000 });
        await expect(reader.locator('#channel'), 'the locked control cannot be changed').toBeDisabled({ timeout: 30_000 });
        await expect(reader.locator('#channel_lockedNote')).toHaveText('Fixed by this link');
        await expect
          .poll(async () => bDigits(await reader!.locator(`[id="widgetValue-${numberIds[0]}"]`).innerText()), { timeout: 60_000, intervals: [500] })
          .toBe(String(truth));

        // And what the link carries is a credential that works for the data behind the tile.
        const token = new URL(url).searchParams.get('token')!;
        // A share link's token travels as the `token` query parameter, as the page sends it;
        // the X-Embed-Token header is for embed tokens, which are another credential.
        const dataUrl = `${SERVER_URL}/api/reports/${reportId}/data?componentId=${encodeURIComponent(numberIds[0])}&token=${encodeURIComponent(token)}`;
        const allowed = await readerContext.request.get(dataUrl);
        expect(allowed.status(), 'the live link answers its data call').toBe(200);

        // Negative: revoke it, and the same link is refused.
        const linkId = (await row.getAttribute('id'))!.substring('shareLink-'.length);
        await page.locator(`[id="btnRevokeShareLink-${linkId}"]`).click();
        await expect(page.locator('#tableShareLinks [id^="shareLink-"]'), 'the revoked link leaves the table')
          .toHaveCount(0, { timeout: 15_000 });
        const refused = await readerContext.request.get(dataUrl);
        expect([401, 403], `the revoked link is refused (${refused.status()})`).toContain(refused.status());
        await page.locator('#btnShareClose').click();
      });
    } finally {
      if (readerContext) await readerContext.close();
      if (reportId) await deleteReportAsAdmin(reportId);
    }
  });

  // ────────────────────────────────────────────────────────────────────────────
  // M19 — Parameters
  // ────────────────────────────────────────────────────────────────────────────
  test('(canvas mechanics) M19 Parameters', async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    let reportId: string | undefined;

    try {
      await withFreshCanvas(page, 'E2E mech M19 Parameters', async (canvasId) => {
        // A filter that has to have a value, and starts with one, so that the page opens valid.
        const [region] = await addDashboardFilters(page, [{ label: 'Region', asks: 'text', startsWith: 'DE', required: true }]);
        expect(region).toBe('region');

        // − a condition of a question offers it first, and what the server knows of whoever looks in a group of its own.
        await addTableToCanvas(page, 'dash_demo.orders');
        await addVisualFilter(page, 0, 'channel', 'equals');
        const offered = async (heading: string) => (await offeredIn(page, 'inputFilterValue-0-with'))[heading];
        expect(await offered('A filter of this dashboard')).toEqual([region]);
        expect(await offered('Set by the server for whoever looks')).toContain('dp_user_email');

        // + a filter made from a column offers what is in it, one that asks for a day is a calendar; both join the offer.
        const [channel, since] = await addDashboardFilters(page, [B_CHANNEL_FILTER, { label: 'Since', asks: 'day' }]);
        await expect(page.locator(`#${since}`), 'a day is asked with a calendar').toHaveAttribute('type', 'date');
        await expect(page.locator(`#${channel} option`), 'every channel, and all of them').toHaveCount(D_ORDER_CHANNELS + 1);
        expect(await offered('A filter of this dashboard')).toEqual(expect.arrayContaining([region, channel]));

        // Bind the filter to Channel and count the orders: the number that must narrow to the truth.
        await bindVisualFilterToParam(page, 0, channel);
        await addAggregation(page, 0, 'COUNT', 'order_id');
        await waitForAnswer(page);
        await switchToWidget(page, 'value');
        await setValueField(page, 'order_id_count');

        // The truth, said another way: the same orders counted by a SQL widget with the channel typed in.
        await bAddSqlNumber(
          page,
          `SELECT count(order_id) AS literal_count FROM dash_demo.orders WHERE channel = '${B_CHANNEL}'`,
          'literal_count',
        );

        // + readers see the filters in the order of this list: the channel is taken by its grip and put first.
        await openFilters(page);
        await moveFilter(page, channel, region);
        const asRead = async () => {
          const places = await Promise.all([region, channel, since].map(async (id) => ({ id, box: (await page.locator(`#${id}`).boundingBox())! })));
          return places.sort((a, b) => (Math.abs(a.box.y - b.box.y) > 20 ? a.box.y - b.box.y : a.box.x - b.box.x)).map((p) => p.id);
        };
        await expect.poll(asRead).toEqual([channel, region, since]);

        // Remove Since: it leaves the bar and the stored state.
        await page.locator(`#btnRemoveParam-${since}`).click();
        await closeFilters(page);
        await expect(page.locator(`#${since}`), 'the removed filter is off the bar').toHaveCount(0);
        await expect
          .poll(() => bSavedParamIds(page, canvasId), { timeout: 20_000, intervals: [1_000] })
          .toEqual([channel, region]);

        // Publish and meet the dashboard as a reader.
        const published = await publishDashboard(page);
        reportId = published.reportId;
        const numberIds = (await getCanvasComponentIds(page, canvasId)).value;

        const narrowed = bOnlyNumber(await bData(page, reportId, numberIds[0], { region: 'DE', channel: B_CHANNEL }));
        const literal = bOnlyNumber(await bData(page, reportId, numberIds[1], { region: 'DE' }));
        expect(narrowed, 'bound to the Channel filter, the count narrows to the channel').toBe(literal);
        expect(narrowed).toBeGreaterThan(0);

        const root = await openPublished(page, reportId, { region: 'DE', channel: B_CHANNEL });
        await expect
          .poll(async () => bDigits(await root.locator(`[id="widgetValue-${numberIds[0]}"]`).innerText()), { timeout: 60_000, intervals: [500] })
          .toBe(String(literal));

        // + a Required filter left empty says so; − filled again, it says nothing.
        await expect(page.locator(`#${region}_errors`), 'a valid filter shows no message').toHaveCount(0);
        await page.locator(`#${region}`).fill('');
        await expect(page.locator(`#${region}_errors`)).toContainText('required');
        await page.locator(`#${region}`).fill('DE');
        await expect(page.locator(`#${region}_errors`)).toHaveCount(0);
      });
    } finally {
      if (reportId) await deleteReportAsAdmin(reportId);
    }
  });

  // ────────────────────────────────────────────────────────────────────────────
  // M20 — Publish: disabled states and errors
  // ────────────────────────────────────────────────────────────────────────────
  test('(canvas mechanics) M20 Publish disabled states and errors', async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    const publishedName = 'E2E mech M20 Publish states';
    const brokenName = 'E2E mech M20 Publish error';
    let reportId: string | undefined;

    try {
      await withFreshCanvas(page, publishedName, async (canvasId) => {
        const publish = page.locator('#btnPublishDashboard');

        // + an empty canvas cannot be published, and says why.
        await expect(publish).toBeDisabled();
        await expect(publish).toHaveAttribute('title', 'Add at least one widget before publishing');

        // + only a Text and a Divider: the dialog opens but warns, and the confirm stays dead.
        await addUIElement(page, 'text', { textContent: '## Only words' });
        await addUIElement(page, 'divider');
        await expect(publish).toBeEnabled();
        await publish.click();
        await expect(page.locator('#publishWarnNoDataWidget')).toBeVisible({ timeout: 10_000 });
        await expect(page.locator('#btnPublishConfirm')).toBeDisabled();
        await page.locator('#btnPublishCancel').click();
        expect(await bStatusOf(page, `/dashboard/${bSlug(publishedName)}`), 'nothing was published').toBe(404);

        // + with a data widget it publishes, and then there is nothing left to publish.
        await bAddSqlNumber(page, 'SELECT count(*) AS orders FROM dash_demo.orders', 'orders');
        const published = await publishDashboard(page);
        reportId = published.reportId;
        await expect(publish).toBeDisabled({ timeout: 10_000 });
        await expect(publish).toHaveAttribute('title', 'No changes to publish');
        expect(canvasIdOf(page)).toBe(canvasId);
      });

      // − a script widget that does not compile: the publish says so and writes no report.
      await withFreshCanvas(page, brokenName, async (canvasId) => {
        await addWidgetFromQuery(page);
        await runGroovyScript(page, 'def broken = ((');
        await page.locator('#btnPublishDashboard').click();
        await page.locator('#btnPublishConfirm').click();
        await expect(page.locator('#publishError'), 'the compile error is shown').toBeVisible({ timeout: 60_000 });
        expect(((await page.locator('#publishError').innerText()) ?? '').trim().length).toBeGreaterThan(0);
        await expect(page.locator('#publishSuccess')).toHaveCount(0);
        expect(await bStatusOf(page, `/dashboard/${bSlug(brokenName)}`), 'no report was written').toBe(404);
        const saved = await readCanvas(page, canvasId);
        expect(saved.exportedReportCode ?? saved.exported_report_code ?? '', 'the canvas was not marked published').toBeFalsy();
        await page.locator('#btnPublishCancel').click();
      });
    } finally {
      if (reportId) await deleteReportAsAdmin(reportId);
    }
  });

  // ────────────────────────────────────────────────────────────────────────────
  // M21 — Canvas list
  // ────────────────────────────────────────────────────────────────────────────
  test('(canvas mechanics) M21 Canvas list', async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    const name = 'E2E mech M21 Canvas list';
    let reportId: string | undefined;
    let canvasId: string | undefined;

    try {
      canvasId = await bNewCanvas(page, name);
      await bAddSqlNumber(page, 'SELECT count(*) AS orders FROM dash_demo.orders', 'orders');
      reportId = (await publishDashboard(page)).reportId;
      expect(await bStatusOf(page, `/dashboard/${reportId}`), 'the dashboard is published').toBe(200);

      const card = page.locator(`#canvasCard-${canvasId}`);
      const dialog = page.locator('#dlgDeleteCanvas');
      const openDelete = async () => {
        await card.hover();
        await page.locator(`#btnDeleteCanvas-${canvasId}`).click();
        await dialog.waitFor({ state: 'visible', timeout: 5_000 });
        await expect(dialog).toContainText(name);
      };

      await page.goto(CANVAS_LIST_URL);
      await page.waitForLoadState('networkidle');
      await expect(card).toContainText(name);
      await expect(card).toContainText('1 widget');

      // + Cancel, Escape and a click on the backdrop each close the dialog and keep the canvas.
      await openDelete();
      await page.locator('#btnCancelDeleteCanvas').click();
      await expect(dialog).toBeHidden();
      await expect(card).toBeVisible();

      await openDelete();
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(card).toBeVisible();

      await openDelete();
      await page.locator('#overlayDeleteCanvas').click({ position: { x: 5, y: 5 } });
      await expect(dialog).toBeHidden();
      await expect(card).toBeVisible();

      // + clicking the card opens that canvas.
      await card.click({ position: { x: 12, y: 12 } });
      await page.waitForURL(new RegExp(`/explore-data/${canvasId}$`), { timeout: 15_000 });
      await expect(page.locator('#btnCanvasName')).toContainText(name);
      await page.goto(CANVAS_LIST_URL);
      await page.waitForLoadState('networkidle');

      // − the confirm deletes the canvas, and its published dashboard goes with it.
      await openDelete();
      await page.locator('#btnConfirmDeleteCanvas').click();
      await expect(card).toHaveCount(0, { timeout: 15_000 });
      expect(await bStatusOf(page, `/api/canvases/${canvasId}`), 'the canvas is gone').toBe(404);
      expect(await bStatusOf(page, `/dashboard/${reportId}`), 'its published dashboard is gone').toBe(404);
    } finally {
      await bDeleteCanvasIfPresent(page, canvasId);
      if (reportId) await deleteReportAsAdmin(reportId);
    }
  });

  test('(canvas mechanics) M07 Chart axes by hand', async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    await withFreshCanvas(page, 'E2E mech M07 Chart axes', async () => {
      // The money of the orders and their shipping fees, per channel: one name, two numbers.
      await addTableToCanvas(page, 'dash_demo.orders');
      await addAggregation(page, 0, 'SUM', 'total_amount');
      await addAggregation(page, 1, 'SUM', 'shipping_fee');
      await addGroupBy(page, 'channel');
      await waitForAnswer(page);
      await switchToWidget(page, 'chart');
      const id = await getLastWidgetId(page);
      await setChartType(page, 'bar');

      // + the channels stand along X, and each number is a series of its own, called as a reader would.
      await openDisplayTab(page);
      await expect(page.locator('#selectChartYAxis-0')).toHaveValue('total_amount_sum');
      await expect(page.locator('#selectChartYAxis-1')).toHaveValue('shipping_fee_sum');
      const isTwoNumbers = (s: CChartState) =>
        cSame([...new Set(s.labels)], C_TRUTHS.CHANNELS) && cSame(s.datasets.map((d) => d.label), ['Total amount', 'Shipping fee']);
      await cWaitChart(page, id, isTwoNumbers, 'a bar per channel for each of the two numbers');
      // − one name alone gives nothing to choose: no list for X, none for the colors.
      await expect(page.locator('#selectChartXAxis-0')).toHaveCount(0);
      await expect(page.locator('#selectChartXAxis-1')).toHaveCount(0);

      // + grouped by the status too, the second name gives the colors: a series per status.
      const statuses = Object.keys(C_TRUTHS.ORDERS_BY_STATUS);
      await addGroupBy(page, 'status');
      await waitForAnswer(page);
      await openDisplayTab(page);
      await expect(page.locator('#selectChartXAxis-0')).toHaveValue('channel');
      await expect(page.locator('#selectChartXAxis-1')).toHaveValue('status');
      await cWaitChart(page, id,
        (s) => cSame(s.labels, C_TRUTHS.CHANNELS) && cSame(s.datasets.map((d) => d.label), statuses),
        'the channels along X, a color for each status');
      // − a chart in colors shows one number, and does not offer another.
      await expect(page.locator('#selectChartYAxis-1')).toHaveCount(0);
      await expect(page.locator('#btnAddChartYAxis')).toHaveCount(0);

      // + the status along X instead: the two names change places.
      await setChart(page, { x: 'status' });
      await expect(page.locator('#selectChartXAxis-1')).toHaveValue('channel');
      await cWaitChart(page, id,
        (s) => cSame(s.labels, statuses) && cSame(s.datasets.map((d) => d.label), C_TRUTHS.CHANNELS),
        'the statuses along X, a color for each channel');

      // − without the status the channels are along X again, and the two numbers are back.
      await openDataTab(page);
      await page.locator('[id="btnRemoveGroupBy-status"]').click();
      await waitForAnswer(page);
      await cWaitChart(page, id, isTwoNumbers, 'the two numbers per channel again');
    });
  });

  test('(canvas mechanics) M12 Pivot', async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    await withFreshCanvas(page, 'E2E mech M12 Pivot', async () => {
      // Every order row (SQL has no row cap), so the cells can be held to the truths.
      await addWidgetFromQuery(page);
      await runSqlQuery(page, 'SELECT status, channel, total_amount FROM dash_demo.orders');
      await switchToWidget(page, 'pivot');
      const id = await getLastWidgetId(page);
      const pivot = cViz(page, id);
      await openDisplayTab(page);
      await page.locator('#configPanel-pivot').waitFor({ state: 'visible', timeout: 10_000 });

      // Switching to a pivot lays the fields out by itself; take every one of them out first.
      const assigned = page.locator('[id^="btnRemovePivotField-"]');
      for (let left = await assigned.count(); left > 0; left = await assigned.count()) {
        await assigned.first().click();
        await expect(assigned).toHaveCount(left - 1);
      }

      // + each list offers what makes sense in it: the names for the rows, the amounts for the values.
      await page.locator('#btnAddPivotField-rows').click();
      await expect(page.locator('[id="btnPickPivotField-channel"]')).toBeVisible();
      await expect(page.locator('[id="btnPickPivotField-total_amount"]')).toHaveCount(0);
      await page.keyboard.press('Escape');
      await page.locator('#btnAddPivotField-vals').click();
      await expect(page.locator('[id="btnPickPivotField-total_amount"]')).toBeVisible();
      await page.keyboard.press('Escape');

      // − an empty pivot says so, and offers a way out.
      await expect(page.locator(`[id="btnFix-${id}"]`)).toHaveText('Lay it out for me');

      // + a name dropped into Values is counted: a name cannot be added up.
      await addPivotField(page, 'channel', 'rows');
      await addPivotField(page, 'status', 'rows');
      await cDragPivotField(page, 'status', 'vals');
      let p = await cWaitPivot(pivot, (x) => x.state.values.join() === 'status' && x.rowKeys.length === C_TRUTHS.CHANNELS.length, 'the statuses counted, per channel');
      expect(cSumCells(p), 'every order has a status').toBe(C_TRUTHS.ORDERS);
      for (const field of ['channel', 'status']) await page.locator(`[id="btnRemovePivotField-${field}"]`).click();
      await expect(assigned).toHaveCount(0);

      // + Rows = status, Values = total_amount, counted: the cells are the orders per status.
      await addPivotField(page, 'status', 'rows');
      await addPivotField(page, 'total_amount', 'vals');
      await page.locator('#selectPivotAggregation').selectOption('count');
      p = await cWaitPivot(pivot,
        (x) => x.state.aggregation === 'count' && x.rowKeys.length === Object.keys(C_TRUTHS.ORDERS_BY_STATUS).length,
        'one row per status, counted');
      for (const [status, n] of Object.entries(C_TRUTHS.ORDERS_BY_STATUS)) {
        expect(p.cells[`${status}::`], `${status} orders`).toBe(n);
      }
      expect(cSumCells(p), 'the cells add up to every order').toBe(C_TRUTHS.ORDERS);

      // + Columns = channel: still every order, now in four columns.
      await addPivotField(page, 'channel', 'cols');
      p = await cWaitPivot(pivot, (x) => cSame(x.colKeys, C_TRUTHS.CHANNELS), 'a column per channel');
      expect(cSumCells(p), 'the cells still add up to every order').toBe(C_TRUTHS.ORDERS);

      // + the aggregation: Average x Count = Sum, cell by cell.
      const counts = p.cells;
      await page.locator('#selectPivotAggregation').selectOption('sum');
      const sums = (await cWaitPivot(pivot, (x) => x.state.aggregation === 'sum', 'summed')).cells;
      await page.locator('#selectPivotAggregation').selectOption('average');
      const averages = (await cWaitPivot(pivot, (x) => x.state.aggregation === 'average', 'averaged')).cells;
      for (const cell of Object.keys(counts)) {
        if (counts[cell] === 0) continue;
        expect(averages[cell] * counts[cell], `${cell}: average x count`).toBeCloseTo(sums[cell], 0);
      }

      // + the rows start by the largest, and under More options they are sorted by name, from either end.
      await openMoreOptions(page);
      await expect(page.locator('#selectPivotRowOrder')).toHaveValue('value_z_to_a');
      await page.locator('#selectPivotRowOrder').selectOption('key_a_to_z');
      p = await cWaitPivot(pivot, (x) => x.state.rowOrder === 'key_a_to_z', 'rows sorted A→Z');
      expect(p.rowKeys).toEqual(Object.keys(C_TRUTHS.ORDERS_BY_STATUS).sort());
      await page.locator('#selectPivotRowOrder').selectOption('key_z_to_a');
      p = await cWaitPivot(pivot, (x) => x.state.rowOrder === 'key_z_to_a', 'rows sorted Z→A');
      expect(p.rowKeys).toEqual(Object.keys(C_TRUTHS.ORDERS_BY_STATUS).sort().reverse());

      // + a field taken out can be added again.
      await page.locator('[id="btnRemovePivotField-channel"]').click();
      await page.locator('#btnAddPivotField-cols').click();
      await expect(page.locator('[id="btnPickPivotField-channel"]')).toBeVisible();
      await page.keyboard.press('Escape');

      // − shown as a bar chart, the orders of one status and channel would hide each other: it draws none, says why, and offers the pivot.
      await switchToWidget(page, 'chart');
      await expect(page.locator(`[id="widgetNeeds-${id}"]`))
        .toContainText('several rows have the same "status" and "channel": each bar would show only a part.', { timeout: 30_000 });
      await expect(page.locator(`[id="btnShowAs-${id}"]`)).toHaveText('Show it as a pivot');

      // + asked for the orders of each status, the widget is a chart.
      await runSqlQuery(page, 'SELECT status, COUNT(*) AS orders FROM dash_demo.orders GROUP BY status');
      await cWaitChart(page, id, (s) => cSame(s.labels, Object.keys(C_TRUTHS.ORDERS_BY_STATUS)), 'a bar per status');
      expect(await page.locator(`[id="widgetViz-${id}"]`).evaluate((el) => el.tagName), 'and no pivot is left: it draws a chart')
        .toBe('RB-CHART');

      // + a fresh pivot on a table asks a question of it with one click, and lays the answer out.
      await addTableToCanvas(page, 'dash_demo.products');
      await switchToWidget(page, 'pivot');
      const autoId = await getLastWidgetId(page);
      await page.locator(`[id="btnAutoSummarize-${autoId}"]`).click();
      const auto = await cWaitPivot(cViz(page, autoId),
        (x) => (x.state.rows.length + x.state.cols.length) >= 1 && x.state.values.length >= 1,
        'auto-pick fills rows/columns and values');
      expect(auto.rowKeys.length, 'and the pivot has cells').toBeGreaterThan(0);
    });
  });

  test('(canvas mechanics) M13 A table and its pages', async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    await withFreshCanvas(page, 'E2E mech M13 Tabulator', async () => {
      await addTableToCanvas(page, 'dash_demo.products');
      await switchToWidget(page, 'tabulator');
      const id = await getLastWidgetId(page);

      // − untouched, a table on the Canvas has no pages: its rows scroll in its tile.
      await expect.poll(async () => (await cReadTabulator(page, id)).rows, { timeout: 30_000 }).toBe(C_TRUTHS.PRODUCTS);
      await expect(page.locator('[id$="btnTabulatorPage-2"]')).toHaveCount(0);

      // + 10 rows per page: 200 products are 20 pages, so page 2 and page 3 are there.
      await setTabulatorOptions(page, { pageSize: 10 });
      await expect
        .poll(async () => (await cReadTabulator(page, id)).options.paginationSize, { timeout: 15_000 })
        .toBe(10);
      await expect(page.locator('[id$="btnTabulatorPage-2"]')).toBeVisible({ timeout: 15_000 });
      await expect(page.locator('[id$="btnTabulatorPage-3"]')).toBeVisible();

      // + 100 per page: 200 products are exactly two pages (the pager has no page 3).
      await setTabulatorOptions(page, { pageSize: 100 });
      await expect.poll(async () => (await cReadTabulator(page, id)).options.paginationSize, { timeout: 15_000 }).toBe(100);
      await expect(page.locator('[id$="btnTabulatorPage-2"]')).toBeVisible({ timeout: 15_000 });
      await expect(page.locator('[id$="btnTabulatorPage-3"]')).toHaveCount(0);

      // − the box emptied: no pager at all, and the table holds every product.
      await setTabulatorOptions(page, { pageSize: 'all' });
      await expect.poll(async () => (await cReadTabulator(page, id)).options.paginationSize, { timeout: 15_000 }).toBeUndefined();
      await expect(page.locator('[id$="btnTabulatorPage-2"]')).toHaveCount(0);
      expect((await cReadTabulator(page, id)).rows, 'every product, no page cut').toBe(C_TRUTHS.PRODUCTS);

      // − "capped by the query limit": a limit of 50 leaves 50 rows, still without pages.
      await setVisualLimit(page, 50);
      await waitForAnswer(page);
      await expect.poll(async () => (await cReadTabulator(page, id)).rows, { message: 'the query limit caps the table', timeout: 30_000 }).toBe(50);
    });
  });

  test('(canvas mechanics) M14 Chart helpers', async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    await withFreshCanvas(page, 'E2E mech M14 Chart helpers', async (canvasId) => {
      // + a bar chart over 200 products shows the top 20; a longer top shows them all; the emptied box is the top 20 again.
      await addTableToCanvas(page, 'dash_demo.products');
      await addGroupBy(page, 'sku');
      await addAggregation(page, 0, 'SUM', 'list_price');
      await waitForAnswer(page);
      await switchToWidget(page, 'chart');
      const barId = await getLastWidgetId(page);
      await setChartType(page, 'bar');
      let chart = await cWaitChart(page, barId, (s) => s.labels.length === C_TRUTHS.TOP_N, 'the top 20 bars');
      expect(chart.type).toBe('bar');
      await setChart(page, { top: C_TRUTHS.PRODUCTS });
      await cWaitChart(page, barId, (s) => s.labels.length === C_TRUTHS.PRODUCTS, 'the top 200 is every product');
      await page.locator('#inputChartTopN').fill('');
      await page.locator('#inputChartTopN').press('Enter');
      await cWaitChart(page, barId, (s) => s.labels.length === C_TRUTHS.TOP_N, 'nothing typed is the top 20 again');

      // + a table with nothing summarized asks a first question for the person, and it counts the rows.
      await addTableToCanvas(page, 'dash_demo.orders');
      await switchToWidget(page, 'chart');
      const autoId = await getLastWidgetId(page);
      await expect(page.locator(`[id="btnAutoSummarize-${autoId}"]`)).toBeVisible({ timeout: 15_000 });
      await page.locator(`[id="btnAutoSummarize-${autoId}"]`).click();
      await expect(page.locator(`[id="btnAutoSummarize-${autoId}"]`), 'the prompt goes once summarized').toHaveCount(0, { timeout: 30_000 });
      await expect
        .poll(async () => {
          const w = await cStoredWidget(page, canvasId, autoId);
          return (w?.dataSource?.visualQuery?.summarize ?? []).some((a: { aggregation: string }) => a.aggregation.toUpperCase() === 'COUNT');
        }, { message: 'the stored query now counts', timeout: 30_000, intervals: [1_000] })
        .toBe(true);

      // + a chart that is left with one number is no chart: the widget says what it needs, and one click shows it as a value.
      await addTableToCanvas(page, 'dash_demo.customers');
      const numId = await getLastWidgetId(page);
      await addGroupBy(page, 'segment');
      await addAggregation(page, 0, 'COUNT', '*');
      await waitForAnswer(page);
      await switchToWidget(page, 'chart');
      await page.locator('[id="btnRemoveGroupBy-segment"]').click();
      await expect(page.locator(`[id="widgetNeeds-${numId}"]`)).toBeVisible({ timeout: 15_000 });
      await page.locator(`[id="btnShowAs-${numId}"]`).click();
      await expect
        .poll(async () => (await cStoredWidget(page, canvasId, numId))?.type, { message: 'the widget is a value', timeout: 30_000, intervals: [1_000] })
        .toBe('value');

      // − more than 5 slices are not drawn as a pie unless the person picked it; picked, it stays.
      await addTableToCanvas(page, 'dash_demo.products');
      await addGroupBy(page, 'category');
      await addAggregation(page, 0, 'COUNT', '*');
      await waitForAnswer(page);
      const pieId = await getLastWidgetId(page);
      chart = await cWaitChart(page, pieId, (s) => s.labels.length === C_TRUTHS.PRODUCT_CATEGORIES, 'one bar per category');
      expect(['pie', 'doughnut'], 'more than 5 slices are not a pie by default').not.toContain(chart.type);
      await setChartType(page, 'pie');
      chart = await cWaitChart(page, pieId, (s) => s.type === 'pie', 'an explicit pie stays a pie');
      expect(chart.labels.length).toBe(C_TRUTHS.PRODUCT_CATEGORIES);
    });
  });

  test('(canvas mechanics) M25 DSL editing', async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    let reportId: string | undefined;
    try {
      await withFreshCanvas(page, 'E2E mech M25 DSL editing', async () => {
        // ── A Tabulator written in DSL, with initialSort.
        await addTableToCanvas(page, 'dash_demo.products');
        await switchToWidget(page, 'tabulator');
        const tabId = await getLastWidgetId(page);

        // + "Show Example" opens the tabulator DSL example.
        await openDslEditor(page);
        await page.locator('#btnShowDslExample').click();
        await expect(page.locator('#dslExampleInput')).toContainText('tabulator', { timeout: 15_000 });
        await page.locator('#btnCloseDslExample').click();

        const tabulatorDsl = [
          'tabulator {',
          '  options {',
          "    layout 'fitColumns'",
          '    autoColumns true',
          '    pagination true',
          '    paginationSize 10',
          "    initialSort([[column: 'list_price', dir: 'desc']])",
          '  }',
          '}',
          '',
        ].join('\n');
        await setWidgetDsl(page, tabulatorDsl);

        // + the Canvas sorts: options carry initialSort and the first row is the dearest product.
        await expect
          .poll(async () => (await cReadTabulator(page, tabId)).options.initialSort, { message: 'initialSort reaches the table', timeout: 20_000 })
          .toEqual([{ column: 'list_price', dir: 'desc' }]);
        const dearest = await cViz(page, tabId).evaluate((el) =>
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          Math.max(...((el as any).data as Array<{ list_price: unknown }>).map((r) => Number(r.list_price))));
        await expect
          .poll(async () => cFirstRowCell(page, tabId, 'list_price'), { message: 'the Canvas draws the dearest product first', timeout: 20_000 })
          .toBeCloseTo(dearest, 2);

        // ── A pivot written in DSL, with its type.
        await addWidgetFromQuery(page);
        await runSqlQuery(page, 'SELECT status, channel, total_amount FROM dash_demo.orders');
        await switchToWidget(page, 'pivot');
        const pivotId = await getLastWidgetId(page);
        const pivotDsl = [
          'pivotTable {',
          "  rows 'status'",
          "  cols 'channel'",
          "  values 'total_amount'",
          "  aggregation 'sum'",
          "  type 'rowHeatmap'",
          '}',
          '',
        ].join('\n');
        await setWidgetDsl(page, pivotDsl);
        const canvasPivot = await cWaitPivot(cViz(page, pivotId),
          (x) => x.state.type === 'rowHeatmap' && cSame(x.colKeys, C_TRUTHS.CHANNELS),
          'the Canvas renders the DSL pivot with its type');
        expect(canvasPivot.state.rows).toEqual(['status']);

        // + the same two on the published page.
        const canvasId = canvasIdOf(page);
        const published = await publishDashboard(page);
        reportId = published.reportId;
        const pubIds = await getCanvasComponentIds(page, canvasId);
        const pubTable = pubIds.tabulator[0];
        await openPublished(page, published.reportId);
        await expect(page.locator(`[id="widgetTabulator-${pubTable}"]`)).toBeVisible({ timeout: 60_000 });
        await expect
          .poll(async () => cFirstRowCell(page, pubTable, 'list_price'), { message: 'the published table sorts the same way', timeout: 60_000 })
          .toBeCloseTo(dearest, 2);
        await cWaitPivot(page.locator(`[id="widgetPivot-${pubIds.pivot[0]}"]`),
          (x) => x.state.type === 'rowHeatmap',
          'the published pivot has the DSL type');

        // ── The Filters dialog has its own example.
        await page.goBack();
        await page.locator('#btnCanvasName').waitFor({ state: 'visible', timeout: 30_000 });
        await page.locator('#btnConfigureFilters').click();
        await page.locator('#btnFilterDslToggle').click();
        await page.locator('#btnShowFilterDslExample').click();
        await expect(page.locator('#dslExampleInput')).toContainText('parameter', { timeout: 15_000 });
        await page.locator('#btnCloseDslExample').click();
        await page.locator('#btnCloseFilterConfig').click();

        // − an invalid DSL shows "DSL error" and the table keeps rendering its last good config.
        await cSelectWidget(page, tabId);
        await cTypeDslAndStay(page, 'tabulator {\n  layout \n  initialSort([[\n');
        await expect(page.locator('#dslSyncError'), 'the editor says the DSL is wrong').toBeVisible({ timeout: 20_000 });
        const kept = await cReadTabulator(page, tabId);
        expect(kept.options.initialSort, 'the table keeps its last good config').toEqual([{ column: 'list_price', dir: 'desc' }]);
        expect(await cFirstRowCell(page, tabId, 'list_price')).toBeCloseTo(dearest, 2);

        // + a setting changed above it writes the code anew, and the unfinished code is not lost: one click brings it back.
        await setTabulatorOptions(page, { search: true });
        await expect(page.locator('#dslSyncError')).toHaveCount(0);
        await expect(page.locator('#dslEditorInput')).toContainText('headerFilter');
        await page.locator('#btnBringBackCode').click();
        await expect(page.locator('#dslEditorInput')).toContainText('initialSort([[');
        await expect(page.locator('#dslSyncError'), 'as wrong as it was').toBeVisible({ timeout: 20_000 });
      });
    } finally {
      if (reportId) await deleteReportAsAdmin(reportId);
    }
  });

test('(canvas mechanics) M08 Error states', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M08 Error states', async () => {
    await addWidgetFromQuery(page);
    const id = await getLastWidgetId(page);

    // + a SQL error in a query that never answered: the line under the editor has the database's message.
    await runSqlQuery(page, 'SELECT nope FROM dash_demo.orders');
    await expect(page.locator('#queryErrorLine'), 'the query line shows the database message').toContainText(/nope/i, { timeout: 30_000 });
    await expect(dRowCount(page), 'a failed query reports no rows').toHaveCount(0);

    // + fixing the SQL clears the message and shows the data.
    await runSqlQuery(page, 'SELECT order_id, channel FROM dash_demo.orders LIMIT 5');
    await expect(dRowCount(page)).toContainText('5 rows returned', { timeout: 30_000 });
    await expect(page.locator('#queryErrorLine'), 'the fixed query leaves no error line').toHaveCount(0);

    // + a widget that had an answer keeps it while its new query is wrong: the message stands under the code, not on the dashboard.
    //   (A query that worked and fails later, with a reader's value, is said on the widget: M63.)
    await runSqlQuery(page, 'SELECT nope FROM dash_demo.orders');
    await expect(page.locator('#queryErrorLine')).toContainText(/nope/i, { timeout: 30_000 });
    await expect(page.locator(`#widgetError-${id}`), 'no error on the dashboard').toHaveCount(0);
    expect((await eWidgetRows(page, id)).length, 'the last answer that worked is still drawn').toBe(5);

    // − the next query that works takes its place, and the message is gone.
    await runSqlQuery(page, 'SELECT order_id, channel FROM dash_demo.orders LIMIT 6');
    await g4RowsWhere(page, id, (r) => r.length === 6, 'the new answer');
    await expect(page.locator('#queryErrorLine')).toHaveCount(0);
  });
});

test('(canvas mechanics) M09 Finetune → Visual', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M09 Finetune and Visual', async () => {
    // Orders per channel, by clicks.
    await addTableToCanvas(page, 'dash_demo.orders');
    await addGroupBy(page, 'channel');
    await addAggregation(page, 0, 'COUNT', 'order_id');
    await waitForAnswer(page);
    const id = await getLastWidgetId(page);
    await g4RowsWhere(page, id, (r) => r.length === D_ORDER_CHANNELS, 'a row per channel');

    // + another question, written in Finetune, is there as clicks in Visual, and nothing was asked on the way.
    await runSqlQuery(page, 'SELECT order_id FROM dash_demo.orders LIMIT 3');
    await expect(dRowCount(page), 'the SQL answers').toContainText('3 rows returned', { timeout: 30_000 });
    await goToVisualTab(page);
    await expect(page.locator('[id="btnColumn-order_id"]'), 'its column is picked').toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[id="btnColumn-channel"]')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#inputLimit'), 'and so are its first 3 rows').toHaveValue('3');
    await expect(page.locator('#visualNote'), 'the clicks say all of it').toHaveCount(0);
    // − the Run button belongs to typed SQL: clicks answer by themselves.
    await expect(page.locator('#btnRunSqlQuery')).toHaveCount(0);

    // + a click there changes the SQL.
    await setVisualLimit(page, 4);
    await g4RowsWhere(page, id, (r) => r.length === 4, 'a row more');
    expect(await glanceAtFinetune(page), 'Finetune shows the SQL of the clicks').toMatch(/LIMIT 4\s*$/);

    // + SQL that names no limit asks for all rows, and the box of the limit says so.
    await runSqlQuery(page, 'SELECT channel, COUNT(*) AS orders FROM dash_demo.orders GROUP BY channel');
    await g4RowsWhere(page, id, (r) => r.length === D_ORDER_CHANNELS, 'a row per channel again');
    await goToVisualTab(page);
    const limit = await reach(page, '#inputLimit');
    await expect(limit, 'nobody typed a limit').toHaveValue('');
    await expect(limit).toHaveAttribute('placeholder', 'all');

    // − SQL that clicks cannot say stays as it is: Visual says why, and the widget keeps its answer (M60 goes on from there).
    await runSqlQuery(page, 'SELECT channel, ROW_NUMBER() OVER (ORDER BY COUNT(*) DESC) AS place FROM dash_demo.orders GROUP BY channel');
    expect(await glanceAtVisual(page), 'Visual says that clicks cannot').toContain('more than clicks can say');
    await g4RowsWhere(page, id, (r) => r.length === D_ORDER_CHANNELS && r.every((x) => 'place' in x), 'its answer stays');
  });
});

test('(canvas mechanics) M10 Detail column settings', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M10 Detail column settings', async (canvasId) => {
    // A one-row Detail whose numbers are in the query itself, so the expected text needs no seed.
    await addWidgetFromQuery(page);
    await runSqlQuery(page, "SELECT 'Acme' AS company, 12345.678 AS score");
    await switchToWidget(page, 'detail');
    const detailId = await getLastWidgetId(page);
    const detail = page.locator(`[id="widgetViz-${detailId}"]`);
    await expect(detail).toContainText('Acme', { timeout: 30_000 });

    // + the settings of one field: a new title, an amount in dollars, 0 decimals.
    await dSetDetailColumn(page, detailId, 'score', { title: 'Final score', format: 'currency', currency: 'USD', decimals: 0 });
    await expect(detail, 'the new title shows').toContainText('Final score');
    await expect(detail, 'the value is currency with no decimals').toContainText(/\$\s?12,346(?![.\d])/);

    // + and it is still there after a reload (it was stored, not just drawn).
    await expect
      .poll(async () => (await dStoredWidgets(page, canvasId))[0]?.displayConfig?.columnSettings?.score?.columnTitle, { timeout: 20_000 })
      .toBe('Final score');
    await page.reload();
    await expect(detail).toContainText('Final score', { timeout: 60_000 });
    await expect(detail).toContainText(/\$\s?12,346(?![.\d])/);

    // − Reset brings back the default display.
    await openColumnSettings(page, detailId, 'score');
    await page.locator('#btnResetColumnSettings').click();
    await closeColumnSettings(page);
    await expect(detail).not.toContainText('Final score');
    await expect(detail).not.toContainText('$');
    await expect
      .poll(async () => (await dStoredWidgets(page, canvasId))[0]?.displayConfig?.columnSettings?.score, { timeout: 20_000 })
      .toBeUndefined();
  });
});

test('(canvas mechanics) M15 Visualize as', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M15 Visualize as', async (canvasId) => {
    await addTableToCanvas(page, 'dash_demo.orders');
    // the autosave lands 1.2 s after the last change, and the table's first query keeps changing the canvas
    await expect
      .poll(async () => (await dStoredWidgets(page, canvasId)).length, { message: 'one widget on the canvas', timeout: 20_000 })
      .toBe(1);

    // − while nobody picked a type, a table that is summarized moves to the type that fits.
    await addGroupBy(page, 'channel');
    await addAggregation(page, 0, 'COUNT', '*');
    await waitForAnswer(page);
    await expect
      .poll(async () => (await dStoredWidgets(page, canvasId))[0]?.type, { timeout: 20_000 })
      .not.toBe('tabulator');

    // + every type is there; those the data does not fit are disabled and say what they need.
    const offered = await visualizeAs(page);
    expect(offered.fits).toEqual(['tabulator', 'chart', 'pivot', 'detail']);
    await expect(page.locator('#btnVisualizeAs-trend')).toHaveAttribute('aria-disabled', 'true');
    await expect(page.locator('#btnVisualizeAs-trend')).toContainText('needs a date');

    // + exactly one is marked as the best: the type the widget moved to.
    expect(offered.best).toEqual([(await dStoredWidgets(page, canvasId))[0]?.type]);

    // + after a manual pick the type is pinned: another number in the question does not switch it.
    await switchToWidget(page, 'tabulator');
    await expect
      .poll(async () => (await dStoredWidgets(page, canvasId))[0]?.displayConfig?._auto_type, { timeout: 20_000 })
      .toBeUndefined();
    await addAggregation(page, 1, 'SUM', 'total_amount');
    await g4RowsWhere(page, await getLastWidgetId(page),
      (r) => r.length === D_ORDER_CHANNELS && r.every((x) => 'total_amount_sum' in x), 'the second number is there');
    await page.waitForTimeout(3_000);
    expect((await dStoredWidgets(page, canvasId))[0]?.type, 'the picked type survives another question').toBe('tabulator');
  });
});

test('(canvas mechanics) M16 Detect columns; add a cube from the schema browser', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M16 Columns and cubes', async (canvasId) => {
    // + after a SQL run the Display tab lists the query's columns by itself.
    await addWidgetFromQuery(page);
    await runSqlQuery(page, 'SELECT order_id, channel, total_amount FROM dash_demo.orders LIMIT 5');
    await switchToWidget(page, 'tabulator');
    await openDisplayTab(page);
    for (const column of ['order_id', 'channel', 'total_amount']) {
      await expect(page.locator(`#btnEditColumn-${column}`), `the Display tab lists ${column}`).toBeVisible({ timeout: 15_000 });
    }
    // − and "Run the query", which is for SQL that was typed and never run, is not offered.
    await expect(page.locator('#btnDetectColumns')).toHaveCount(0);
    await openDataTab(page);

    // + a click on a cube adds a widget on it, and picking its fields gives it data.
    const before = await dWidgetCount(page);
    await addCubeToCanvas(page, 'dd-sales');
    expect(await dWidgetCount(page), 'the cube adds one widget').toBe(before + 1);
    await askCube(page, { dimensions: ['Channel'], measures: ['Revenue'] });
    await g4RowsWhere(page, await getLastWidgetId(page), (r) => r.length === D_ORDER_CHANNELS, 'the cube answers a row per channel');
    await expect
      .poll(async () => (await dStoredWidgets(page, canvasId))[1]?.dataSource?.visualQuery?.cubeId, { timeout: 20_000 })
      .toBe('dd-sales');
  });
});

test('(canvas mechanics) M17 Schema browser', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M17 Schema browser', async () => {
    const everyTable = await dListedTableIds(page);
    expect(everyTable, 'the sample connection lists its tables').toContain('btnTable-dash_demo.orders');
    const nameOf = (id: string) => id.replace('btnTable-', '').split('.').pop()!.toLowerCase();
    // + the empty canvas names what is there to start from, and SQL is the last of the list, in sight below all those tables.
    await expect(page.locator('#canvasGridArea')).toContainText('Pick a table or a cube on the left');
    const ownSql = page.locator('#btnAddFromQuery');
    await expect(ownSql).toBeInViewport({ ratio: 1 });

    // + the search shows only the matching tables and cubes. A cube is found by its name, and after those by what it says of itself.
    const cubesListed = () => page.locator('[id^="btnCube-"]').evaluateAll((els) => els.map((el) => ({ id: el.id, name: el.textContent ?? '', says: el.getAttribute('title') ?? '' })));
    const everyCube = await cubesListed();
    await page.locator('#txtSchemaSearch').fill('invoice');
    const wanted = everyTable.filter((id) => nameOf(id).includes('invoice'));
    expect(wanted, 'invoices is a table of the demo data').toContain('btnTable-dash_demo.invoices');
    await expect.poll(() => dListedTableIds(page), { timeout: 15_000 }).toEqual(wanted);
    const has = (text: string) => text.toLowerCase().includes('invoice');
    const wantedCubes = [...everyCube.filter((c) => has(c.name)), ...everyCube.filter((c) => !has(c.name) && has(c.says))];
    expect(wantedCubes.map((c) => c.id), 'the finance cube says that it holds invoices').toContain('btnCube-dd-finance');
    await expect.poll(cubesListed, { message: 'the cubes left in the list match the search', timeout: 15_000 }).toEqual(wantedCubes);

    // + "Clear search" restores the list.
    await page.locator('#btnClearSchemaSearch').click();
    await expect.poll(() => dListedTableIds(page), { timeout: 15_000 }).toEqual(everyTable);
    expect(await cubesListed(), 'every cube is back').toEqual(everyCube);

    // − a search matching nothing says so.
    await page.locator('#txtSchemaSearch').fill('zzz_no_such_table');
    await expect(page.locator('#schemaNoMatch')).toBeVisible();
    await expect(page.locator('#schemaBrowserTablesList')).toHaveCount(0);
    await expect(ownSql, 'no table found: SQL is still there').toBeInViewport({ ratio: 1 });
    await page.locator('#btnClearSchemaSearch').click();
    await expect(page.locator('#schemaNoMatch')).toHaveCount(0);

    // + collapsing "Tables" hides them, and opening it brings them back.
    await page.locator('#btnToggleTablesGroup').click();
    await expect(page.locator('#schemaBrowserTablesList')).toHaveCount(0);
    await page.locator('#btnToggleTablesGroup').click();
    await expect(page.locator('#schemaBrowserTablesList')).toBeVisible();

    // + "Show columns" on orders lists its columns with their types (the server's own schema is the truth).
    const schema = await dSchemaOf('rbt-sample-northwind-duckdb-4f2');
    const orders = schema.tables.find((t) => t.tableName === 'orders' && t.schemaName === 'dash_demo');
    expect(orders, 'the server knows dash_demo.orders').toBeTruthy();
    await page.locator('[id="btnToggleTableColumns-dash_demo.orders"]').click();
    for (const column of orders!.columns) {
      await expect(
        page.locator(`[id="schemaColumn-dash_demo.orders-${column.columnName}"]`),
        `orders lists ${column.columnName} with its type`,
      ).toHaveAttribute('title', `${column.columnName} (${column.typeName})`);
    }

    // + a table of another schema says which one it is, and the search finds it by that name too.
    await expect(page.locator('[id="btnTable-dash_demo.orders"]')).toContainText('dash_demo');
    await page.locator('#txtSchemaSearch').fill('dash_demo.');
    await expect.poll(() => dListedTableIds(page), { timeout: 15_000 }).toEqual(everyTable.filter((id) => id.startsWith('btnTable-dash_demo.')));
    await page.locator('#btnClearSchemaSearch').click();

    // − who clicks a table twice gets one widget, and one Undo takes it back.
    await page.locator('[id="btnTable-dash_demo.orders"]').dblclick();
    await waitForAnswer(page);
    expect(await dWidgetCount(page), 'one widget').toBe(1);
    await page.locator('#btnCanvasUndo').click();
    await expect.poll(() => dWidgetCount(page), { timeout: 10_000 }).toBe(0);

    // − a connection whose tables cannot be read says so, and reads them when it can.
    const SCHEMA = /\/connections\/[^/]+\/schema$/;
    await page.route(SCHEMA, (route) => route.fulfill({ status: 500, body: '{}' }));
    try {
      await page.locator('#selectConnection').selectOption('rbt-sample-northwind-sqlite-4f2');
      await expect(page.locator('#schemaUnread')).toBeVisible({ timeout: 15_000 });
    } finally {
      await page.unroute(SCHEMA);
    }
    await page.locator('#btnReadTables').click();
    await expect(page.locator('#schemaUnread')).toHaveCount(0);
    await expect(page.locator('[id="btnTable-Customers"]')).toBeVisible({ timeout: 15_000 });
  });
});

test('(canvas mechanics) M18 Panels and left tabs', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M18 Panels and tabs', async () => {
    // + the left tabs switch between the data source and the UI elements.
    await page.locator('#btnLeftTabElements').click();
    await expect(page.locator('#btnAddElement-text')).toBeVisible();
    await expect(page.locator('#selectConnection')).toHaveCount(0);
    await page.locator('#btnLeftTabData').click();
    await expect(page.locator('#selectConnection')).toBeVisible();
    await expect(page.locator('#btnAddElement-text')).toHaveCount(0);

    // + the left panel collapses and expands.
    await page.locator('#btnCollapseLeftPanel').click();
    await expect(page.locator('#selectConnection')).toHaveCount(0);
    await expect(page.locator('#btnExpandLeftPanel')).toBeVisible();
    await page.locator('#btnExpandLeftPanel').click();
    await expect(page.locator('#selectConnection')).toBeVisible();

    // + the right panel opens with a selected widget, collapses and expands.
    await expect(page.locator('#configPanel')).toHaveCount(0);
    await addUIElement(page, 'text');
    await expect(page.locator('#configPanel')).toBeVisible();
    await page.locator('#btnCollapseRightPanel').click();
    await expect(page.locator('#configPanel')).toHaveCount(0);
    await expect(page.locator('#btnExpandRightPanel')).toBeVisible();
    await page.locator('#btnExpandRightPanel').click();
    await expect(page.locator('#configPanel')).toBeVisible();

    // − selecting another widget opens the right panel even after it was collapsed by hand.
    await page.locator('#btnCollapseRightPanel').click();
    await expect(page.locator('#configPanel')).toHaveCount(0);
    await addUIElement(page, 'divider');
    await expect(page.locator('#configPanel')).toBeVisible({ timeout: 15_000 });

    // − and deselecting closes it.
    await page.keyboard.press('Escape');
    await expect(page.locator('#configPanel')).toHaveCount(0);
    await expect(page.locator('#btnExpandRightPanel')).toBeVisible();
  });
});

test('(canvas mechanics) M11 Map settings', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M11 Map settings', async (canvasId) => {
    const orders = frozenRows('orders');
    const cities = frozenRows('geo_cities');

    // + region: orders by country_code, coloured as world countries.
    const regionId = await eNewVisualWidget(page, 'orders');
    await addGroupBy(page, 'country_code');
    await addAggregation(page, 0, 'COUNT', 'order_id');
    await waitForAnswer(page);
    await switchToWidget(page, 'map');
    await setMapConfig(page, {
      type: 'region', region: 'world_countries', regionField: 'country_code', field: 'order_id_count',
    });
    const countries = new Set(orders.map((r) => r.country_code)).size;
    await expect
      .poll(() => eMapShapes(page, regionId), { timeout: 60_000, intervals: [1_000] })
      .toBeGreaterThanOrEqual(countries);

    // + pin: one pin per city of geo_cities.
    const pinId = await eNewVisualWidget(page, 'geo_cities');
    await waitForAnswer(page);
    await switchToWidget(page, 'map');
    await setMapConfig(page, { type: 'pin', latitudeField: 'latitude', longitudeField: 'longitude' });
    await expect
      .poll(() => eMapShapes(page, pinId), { timeout: 60_000, intervals: [1_000] })
      .toBe(cities.length);

    // + grid: cities counted per latitude/longitude cell are drawn as cells, not as an error.
    await addWidgetFromQuery(page);
    const gridId = await getLastWidgetId(page);
    await runSqlQuery(page,
      'SELECT latitude, longitude, COUNT(*) AS cities FROM dash_demo.geo_cities GROUP BY latitude, longitude');
    await switchToWidget(page, 'map');
    await setMapConfig(page, { type: 'grid', latitudeField: 'latitude', longitudeField: 'longitude', field: 'cities' });
    await expect
      .poll(() => eMapShapes(page, gridId), { timeout: 60_000, intervals: [1_000] })
      .toBeGreaterThan(0);
    expect(await eWidgetText(page, gridId), 'a grid with its fields shows no error').not.toContain('Grid map needs');

    // The three types and their fields are what the server saved.
    const stored = await eStoredWidgets(page, canvasId, (w) => {
      const types = w.filter((x) => x.type === 'map').map((x) => x.displayConfig?.mapType);
      return types.join() === 'region,pin,grid' && w.find((x) => x.displayConfig?.mapType === 'grid')?.displayConfig?.field === 'cities';
    });
    const maps = stored.filter((w) => w.type === 'map').map((w) => w.displayConfig);
    expect(maps.map((m) => m.mapType)).toEqual(['region', 'pin', 'grid']);
    expect(maps[0]).toMatchObject({ region: 'world_countries', regionField: 'country_code', field: 'order_id_count' });
    expect(maps[1]).toMatchObject({ latitudeField: 'latitude', longitudeField: 'longitude' });
    expect(maps[2]).toMatchObject({ latitudeField: 'latitude', longitudeField: 'longitude', field: 'cities' });

    // − data that has no latitude or longitude: points are not offered, and the map of countries stays.
    const noLatLonId = await eNewVisualWidget(page, 'orders');
    await addGroupBy(page, 'country_code');
    await addAggregation(page, 0, 'COUNT', 'order_id');
    await waitForAnswer(page);
    await switchToWidget(page, 'map');
    await openDisplayTab(page);
    await page.locator('#configPanel-map').waitFor({ state: 'visible', timeout: 10_000 });
    await expect(page.locator('#btnMapType-pin'), 'no points without a position').toHaveCount(0);
    await expect
      .poll(() => eMapShapes(page, noLatLonId), { timeout: 60_000, intervals: [1_000] })
      .toBeGreaterThanOrEqual(countries);
  });
});

test('(canvas mechanics) M22 Gauge, Trend and Progress settings', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;
  try {
    await withFreshCanvas(page, 'E2E mech M22 Gauge Trend Progress', async (canvasId) => {
      const orders = frozenRows('orders');
      const completed = orders.filter((r) => r.status === 'completed').length;

      // Gauge: the share of completed orders, 0..1, in percent, with three colored ranges of its own.
      await addWidgetFromQuery(page);
      const gaugeId = await getLastWidgetId(page);
      await runSqlQuery(page,
        "SELECT AVG(CASE WHEN status = 'completed' THEN 1.0 ELSE 0.0 END) AS completed_rate FROM dash_demo.orders");
      await switchToWidget(page, 'gauge');
      await setGaugeField(page, 'completed_rate');
      await setGaugeConfig(page, { min: 0, max: 1, format: 'percent', bands: [0.5, 0.8] });
      await setWidgetTitle(page, 'Completed orders');

      // Trend: orders per month, titled and formatted.
      await addWidgetFromQuery(page);
      const trendId = await getLastWidgetId(page);
      await runSqlQuery(page,
        "SELECT strftime(order_ts, '%Y-%m') AS order_month, COUNT(*) AS orders FROM dash_demo.orders GROUP BY 1 ORDER BY 1");
      await switchToWidget(page, 'trend');
      await setTrendConfig(page, { date: 'order_month', value: 'orders', format: 'number' });
      await setWidgetTitle(page, 'Orders per month');

      // Progress: completed orders against all orders as the goal.
      await addWidgetFromQuery(page);
      const progressId = await getLastWidgetId(page);
      await runSqlQuery(page, "SELECT COUNT(*) AS completed_orders FROM dash_demo.orders WHERE status = 'completed'");
      await switchToWidget(page, 'progress');
      await setProgressConfig(page, { field: 'completed_orders', goal: orders.length, format: 'number' });
      await setWidgetTitle(page, 'Completed against all orders');

      // + on the Canvas: what each widget was handed.
      const options = await page.evaluate((ids) => {
        const read = (id: string) =>
          JSON.parse(JSON.stringify(
            ((document.getElementById(`widgetViz-${id}`) as unknown as { options?: unknown })?.options) ?? {}));
        return { gauge: read(ids.g), trend: read(ids.t), progress: read(ids.p) };
      }, { g: gaugeId, t: trendId, p: progressId });
      expect(options.gauge).toMatchObject({ min: 0, max: 1, widgetTitle: 'Completed orders', format: 'percent' });
      expect(options.gauge.bands, 'the last range goes to the end of the scale').toEqual([{ to: 0.5 }, { to: 0.8 }, {}]);
      expect(options.trend).toMatchObject({ widgetTitle: 'Orders per month', format: 'number' });
      expect(options.progress).toMatchObject({ goal: orders.length, widgetTitle: 'Completed against all orders', format: 'number' });
      const trendRows = await eWidgetRows(page, trendId);
      expect(trendRows.reduce((sum, r) => sum + Number(r.orders), 0), 'the trend counts every order').toBe(orders.length);

      // + on the published page: each setting is on the tile a reader sees.
      const published = await publishDashboard(page);
      reportId = published.reportId;
      const ids = await getCanvasComponentIds(page, canvasId);
      const dashboard = await openPublished(page, published.reportId);
      const gauge = dashboard.locator(`[id="widgetGauge-${ids.gauge[0]}"]`);
      await expect(gauge).toContainText('Completed orders', { timeout: 60_000 });
      await expect(gauge).toContainText(/91\.9%|92%/);
      const trend = dashboard.locator(`[id="widgetTrend-${ids.trend[0]}"]`);
      await expect(trend).toContainText('Orders per month', { timeout: 60_000 });
      await expect(trend).toContainText(eNumberPattern(Number(trendRows[trendRows.length - 1].orders)));
      const progress = dashboard.locator(`[id="widgetProgress-${ids.progress[0]}"]`);
      await expect(progress).toContainText('Completed against all orders', { timeout: 60_000 });
      await expect(progress).toContainText(eNumberPattern(completed));
      await expect(progress).toContainText(new RegExp(`of ${eNumberPattern(orders.length).source}`));
      await expect(progress).toContainText(`${Math.round((completed / orders.length) * 100)}%`);

      // − An emptied box shares the scale evenly again, and "None" takes the ranges away.
      await page.goto(`${AGORA_BASE_URL}/explore-data/${canvasId}`);
      await page.locator(`[id="widgetHeader-${gaugeId}"]`).waitFor({ state: 'visible', timeout: 30_000 });
      await selectWidget(page, gaugeId);
      await openDisplayTab(page);
      await expect(page.locator('#inputGaugeBand-0')).toHaveValue('50', { timeout: 15_000 });
      await page.locator('#inputGaugeBand-0').fill('');
      await expect(page.locator('#inputGaugeBand-0'), 'half way to the next one').toHaveAttribute('placeholder', '40');
      await page.locator('#btnGaugeBands-0').click();
      await expect(page.locator('#inputGaugeBand-0')).toHaveCount(0);
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

test('(canvas mechanics) M23 Visual filter operators', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M23 Visual filter operators', async () => {
    const orders = frozenRows('orders');
    const customers = frozenRows('customers');
    const products = frozenRows('products');
    const amount = (r: Record<string, string>) => Number(r.total_amount);

    // + number: between, inclusive at both ends.
    expect(await eCountWhere(page, 'orders', 'order_id',
      [{ column: 'total_amount', operator: 'between', value: '100', valueTo: '200' }]))
      .toBe(orders.filter((r) => amount(r) >= 100 && amount(r) <= 200).length);

    // + string: in and not in, comma separated.
    expect(await eCountWhere(page, 'orders', 'order_id',
      [{ column: 'channel', operator: 'in', value: 'web, mobile_app' }]))
      .toBe(orders.filter((r) => ['web', 'mobile_app'].includes(r.channel)).length);
    expect(await eCountWhere(page, 'orders', 'order_id',
      [{ column: 'channel', operator: 'not_in', value: 'web, mobile_app' }]))
      .toBe(orders.filter((r) => !['web', 'mobile_app'].includes(r.channel)).length);

    // + null tests on a date column that is empty for orders never delivered.
    expect(await eCountWhere(page, 'orders', 'order_id', [{ column: 'delivered_ts', operator: 'is_null' }]))
      .toBe(orders.filter((r) => r.delivered_ts === '').length);
    expect(await eCountWhere(page, 'orders', 'order_id', [{ column: 'delivered_ts', operator: 'is_not_null' }]))
      .toBe(orders.filter((r) => r.delivered_ts !== '').length);

    // + text: starts with.
    expect(await eCountWhere(page, 'customers', 'customer_id',
      [{ column: 'name', operator: 'starts_with', value: 'Anna' }]))
      .toBe(customers.filter((r) => r.name.startsWith('Anna')).length);

    // + date: on or after, and before, one day cut the table in two with nothing lost or counted twice
    // (the seed moves the dates, so the cut is not read off the frozen rows; the total is the truth).
    const onOrAfter = await eCountWhere(page, 'orders', 'order_id',
      [{ column: 'order_ts', operator: 'greater_or_equal', value: '2025-01-01' }]);
    const before = await eCountWhere(page, 'orders', 'order_id',
      [{ column: 'order_ts', operator: 'less_than', value: '2025-01-01' }]);
    expect(onOrAfter, 'some orders are on or after the day').toBeGreaterThan(0);
    expect(before, 'some orders are before the day').toBeGreaterThan(0);
    expect(onOrAfter + before, 'the two halves are every order').toBe(orders.length);

    // + boolean: =
    expect(await eCountWhere(page, 'products', 'product_id',
      [{ column: 'discontinued', operator: 'equals', value: 'true' }]))
      .toBe(products.filter((r) => r.discontinued === 'true').length);

    // − "Type a value instead" takes the condition away from the dashboard's filter, and a value can be picked again.
    await addDashboardFilters(page, [{ ...B_CHANNEL_FILTER, startsWith: 'web' }]);
    const id = await eNewVisualWidget(page, 'orders');
    await addAggregation(page, 0, 'COUNT', 'order_id');
    await waitForAnswer(page);
    await expect(page.locator('#inputFilterValue-0-against'), 'a new widget on the orders follows the filter Channel').toHaveText('Channel');
    await expect
      .poll(async () => eScalar(await eWidgetRows(page, id)), { timeout: 20_000 })
      .toBe(orders.filter((r) => r.channel === 'web').length);
    await page.locator('#inputFilterValue-0-free').click();
    await expect(page.locator('#inputFilterValue-0-against'), 'it follows nothing any more').toHaveCount(0);
    await setConditionValue(page, 'inputFilterValue-0', 'marketplace');
    await waitForAnswer(page);
    await expect
      .poll(async () => eScalar(await eWidgetRows(page, id)), { timeout: 20_000 })
      .toBe(orders.filter((r) => r.channel === 'marketplace').length);
  });
});

test('(canvas mechanics) M24 AI help prompt builders', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M24 AI help', async () => {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: AGORA_BASE_URL });

    // SQL: the prompt carries the table and its columns; a second table joins it; Copy fills the clipboard.
    await addTableToCanvas(page, 'dash_demo.orders');
    await eOpenFinetune(page, 'sql');
    await runSqlQuery(page, 'SELECT order_id, total_amount FROM dash_demo.orders LIMIT 5');
    const sqlBefore = await page.locator('#sqlEditorInput').innerText();
    await page.locator('#btnAiHelpSql').click();
    const sqlPrompt = await eBuildAiPrompt(page, 'Revenue by channel for completed orders');
    expect(sqlPrompt).toMatch(/"tableName":\s*"dash_demo\.orders"/);
    expect(sqlPrompt).toContain('"name": "total_amount"');
    expect(sqlPrompt).toContain('DuckDB');
    await page.locator('#btnAiHelpPickTables').click();
    await page.locator('[id="chkPickTable-dash_demo.customers"]').check();
    await page.locator('#btnPickTables').click();
    await expect
      .poll(() => page.locator('#txtAiHelpPrompt').inputValue(), { timeout: 30_000 })
      .toMatch(/"tableName":\s*"dash_demo\.customers"/);
    await page.locator('#btnCopyToClipboard').click();
    expect(await eClipboardText(page)).toBe(await page.locator('#txtAiHelpPrompt').inputValue());

    // − Close leaves the widget's SQL as it was.
    await page.locator('#btnCloseAiHelp').click();
    await expect(page.locator('#txtAiRequirement')).toHaveCount(0);
    expect(await page.locator('#sqlEditorInput').innerText()).toBe(sqlBefore);

    // Script.
    await eOpenFinetune(page, 'script');
    await page.locator('#btnAiHelpScript').click();
    const scriptPrompt = await eBuildAiPrompt(page, 'Rows of orders as a list of maps');
    expect(scriptPrompt).toMatch(/"tableName":\s*"dash_demo\.orders"/);
    await page.locator('#btnDismissAiHelp').click();
    await expect(page.locator('#txtAiRequirement')).toHaveCount(0);

    // DSL: a chart's DSL editor.
    await goToVisualTab(page);
    await addGroupBy(page, 'channel');
    await addAggregation(page, 0, 'COUNT', 'order_id');
    await waitForAnswer(page);
    await switchToWidget(page, 'chart');
    await setChartType(page, 'bar');
    await openDslEditor(page);
    await page.locator('#btnAiHelpDsl').click();
    const dslPrompt = await eBuildDslPrompt(page, 'Show the bars in descending order');
    expect(dslPrompt.length).toBeGreaterThan('Show the bars in descending order'.length);
    await page.locator('#btnCopyDslPrompt').click();
    expect(await eClipboardText(page)).toBe(dslPrompt);
    await page.locator('#btnCloseDslHelp').click();
    await expect(page.locator('#txtDslRequirement')).toHaveCount(0);

    // Filters.
    await openFilters(page);
    await page.locator('#btnFilterDslToggle').click();
    await page.locator('#btnAiHelpFilters').click();
    const filtersPrompt = await eBuildDslPrompt(page, 'A date range and a channel list');
    expect(filtersPrompt.length).toBeGreaterThan('A date range and a channel list'.length);
    await page.locator('#btnCloseDslHelp').click();
    await expect(page.locator('#txtDslRequirement')).toHaveCount(0);
    await page.locator('#btnDoneFilters').click();

    // Started from "Custom widget" the widget has no table: the ones a person picks are what the AI gets, for both languages.
    await addWidgetFromQuery(page);
    for (const language of ['sql', 'script'] as const) {
      await eOpenFinetune(page, language);
      await page.locator(language === 'sql' ? '#btnAiHelpSql' : '#btnAiHelpScript').click();
      await expect(page.locator('#btnAiHelpPickTables')).toHaveText(language === 'sql' ? 'Pick tables' : 'Pick more tables');
      expect(await eBuildAiPrompt(page, 'Revenue by customer')).not.toContain('[INSERT');
      if (language === 'sql') {
        await page.locator('#btnAiHelpPickTables').click();
        await page.locator('[id="chkPickTable-dash_demo.orders"]').check();
        await page.locator('[id="chkPickTable-dash_demo.customers"]').check();
        await page.locator('#btnPickTables').click();
      }
      for (const part of [/"tableName":\s*"dash_demo\.orders"/, /"tableName":\s*"dash_demo\.customers"/, /"name": "total_amount"/]) {
        await expect(page.locator('#txtAiHelpPrompt')).toHaveValue(part, { timeout: 30_000 });
      }
      await page.locator('#btnCloseAiHelp').click();
    }
  });
});

test('(canvas mechanics) M26 The SQL of the clicks', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M26 SQL of the clicks', async () => {
    await eNewVisualWidget(page, 'orders');
    await addGroupBy(page, 'channel');
    await addAggregation(page, 0, 'SUM', 'total_amount');
    await waitForAnswer(page);

    // + Finetune shows the SQL the clicks write, with the table and the sum.
    const sql = await glanceAtFinetune(page);
    expect(sql).toContain('"dash_demo"."orders"');
    expect(sql).toMatch(/SUM\("total_amount"\)/);
    expect(sql).toMatch(/GROUP BY\s+"channel"/);

    // − a look at it changes nothing: the clicks are as they were, and so is the SQL.
    await expect(page.locator('[id="btnRemoveGroupBy-channel"]')).toBeVisible();
    await expect(page.locator('#selectAggField-0')).toHaveAttribute('value', 'total_amount');
    expect(await glanceAtFinetune(page)).toBe(sql);
  });
});

test('(canvas mechanics) M27 Pastel and Mono palettes', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M27 Palettes', async (canvasId) => {
    const id = await eNewVisualWidget(page, 'orders');
    await addGroupBy(page, 'channel');
    await addAggregation(page, 0, 'COUNT', 'order_id');
    await waitForAnswer(page);
    await switchToWidget(page, 'chart');
    await setChartType(page, 'bar');
    const defaultColour = await eFirstDatasetColour(page, id);

    // + pastel and mono change the drawn colour and are stored in the chart's DSL.
    await setChart(page, { palette: 'pastel' });
    await expect.poll(() => eFirstDatasetColour(page, id), { timeout: 15_000 }).toBe('#a8dadc');
    let stored = await eStoredWidgets(page, canvasId, (w) => w[0]?.displayConfig?.dslConfig?.palette === 'pastel');
    expect(stored[0].displayConfig.dslConfig.palette).toBe('pastel');

    await setChart(page, { palette: 'mono' });
    await expect.poll(() => eFirstDatasetColour(page, id), { timeout: 15_000 }).toBe('#64748b');
    stored = await eStoredWidgets(page, canvasId, (w) => w[0]?.displayConfig?.dslConfig?.palette === 'mono');
    expect(stored[0].displayConfig.dslConfig.palette).toBe('mono');

    // − Default restores the default colours and drops the key.
    await setChart(page, { palette: 'default' });
    await expect.poll(() => eFirstDatasetColour(page, id), { timeout: 15_000 }).toBe(defaultColour);
    stored = await eStoredWidgets(page, canvasId, (w) => w[0]?.displayConfig?.dslConfig?.palette === undefined);
    expect(stored[0].displayConfig.dslConfig.palette).toBeUndefined();
  });
});

test('(canvas mechanics) M28 a web page on the dashboard: its address, its title, a wrong address', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;
  try {
    await withFreshCanvas(page, 'E2E mech M28 iFrame', async () => {
      // A data widget so the dashboard has something to publish besides the frames.
      await addTableToCanvas(page, 'dash_demo.geo_cities');

      // + a page with a title of its own.
      await addUIElement(page, 'iframe');
      await selectLastWidget(page);
      await page.locator('#txtIframeUrl').fill(`${SERVER_URL}/`);
      await page.locator('#inputWidgetTitle').fill('Mechanics frame');

      // − what is no address is said under the box, and the canvas is not published with a page that has none.
      await addUIElement(page, 'iframe');
      await selectLastWidget(page);
      await page.locator('#txtIframeUrl').fill('our web page');
      await expect(page.locator('#txtIframeUrl'), 'the box says it is no address').toHaveAttribute('aria-invalid', 'true');
      await page.locator('#btnPublishDashboard').click();
      await page.locator('#btnPublishConfirm').click();
      await expect(page.locator('#publishError'), 'and so does publishing').toContainText('has no address yet');

      // + "Show it" leads back to it; with an address and no title it is published too.
      await page.locator('#btnPublishShowWidget').click();
      await page.locator('#txtIframeUrl').fill(`${SERVER_URL}/?second`);

      const published = await publishDashboard(page);
      reportId = published.reportId;
      const template = await fetch(`${SERVER_URL}/api/reports/${published.reportId}/template`, {
        headers: Helpers.apiKeyHeader(),
      }).then((r) => r.text());
      const rules = 'sandbox="allow-scripts allow-same-origin allow-popups allow-forms"';
      expect(template, 'its title is over it, and is what a screen reader calls it').toContain(`title="Mechanics frame" ${rules}`);
      expect(template, 'a page without a title is called by its site').toContain(`title="${new URL(SERVER_URL).host}" ${rules}`);
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

test('(canvas mechanics) M29 Escape closes what is open, and only then unselects; Delete never reaches the widget behind', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M29 Escape', async () => {
    await addTableToCanvas(page, 'dash_demo.geo_cities');

    // + Escape with a widget selected closes the config panel and clears the selection.
    await selectLastWidget(page);
    await expect(page.locator('#configPanel')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#configPanel'), 'the config panel closed').toBeHidden({ timeout: 10_000 });

    // − Escape typed inside the filter dialog closes only the dialog; the widget stays selected.
    await selectLastWidget(page);
    await expect(page.locator('#configPanel')).toBeVisible();
    await openFilters(page);
    const region = await addFilter(page, { label: 'Region', asks: 'text' });
    await page.locator(`#inputParamLabel-${region}`).click();
    await page.keyboard.press('Escape');
    await expect(page.locator('#dlgFilterBarConfig'), 'the dialog closed').toHaveCount(0);
    await expect(page.locator('#configPanel'), 'the selection stayed').toBeVisible();

    // − A list of the panel, closed with Escape: the panel stays, however often it is pressed there.
    const slicer = await addSlicer(page, 'dash_demo.orders', 'channel');
    await page.locator('#btnSlicerStart').click();
    await expect(page.locator('#itemSlicerStart-web')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#itemSlicerStart-web'), 'the list closed').toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.locator('#selectSlicerField'), 'the slicer is still selected').toBeVisible();

    // − Delete on a button of the panel, or while a dialog is open, takes no widget away.
    await page.keyboard.press('Delete');
    await page.locator('#btnPublishDashboard').click();
    await page.locator('#dlgExportDialog').waitFor({ state: 'visible', timeout: 5_000 });
    await page.keyboard.press('Delete');
    await page.keyboard.press('Escape');
    await expect(page.locator('#dlgExportDialog'), 'the dialog closed').toHaveCount(0);
    await expect(page.locator(`#widgetActive[data-widget-id="${slicer}"]`), 'the slicer is there, and selected').toHaveCount(1);
  });
});

test('(canvas mechanics) M30 Sort direction', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M30 Sort direction', async () => {
    const amounts = frozenRows('orders').map((r) => Number(r.total_amount));
    const lowest = Math.min(...amounts);
    const highest = Math.max(...amounts);

    const id = await eNewVisualWidget(page, 'orders');
    // + a table that nobody limited says that it stops; − five rows are as many as were asked for.
    const note = page.locator(`[id="widgetTableNote-${id}"]`);
    await expect(note).toContainText('First 500 rows.');
    await setVisualLimit(page, 5);
    await addVisualSort(page, 0, 'total_amount', 'ASC');
    await waitForAnswer(page);
    await expect(note).toHaveCount(0);

    // + ascending starts at the lowest amount, descending at the highest.
    await expect
      .poll(async () => Number((await eWidgetRows(page, id))[0].total_amount), { timeout: 20_000 })
      .toBeCloseTo(lowest, 2);
    await page.locator('#selectSortDir-0').selectOption('DESC');
    await waitForAnswer(page);
    await expect
      .poll(async () => Number((await eWidgetRows(page, id))[0].total_amount), { timeout: 20_000 })
      .toBeCloseTo(highest, 2);

    // − removing the sort removes ORDER BY from the statement, and the first rows are neither extreme.
    expect(await glanceAtFinetune(page)).toMatch(/ORDER BY .*DESC/);
    await page.locator('#btnRemoveSort-0').click();
    await waitForAnswer(page);
    expect(await glanceAtFinetune(page)).not.toContain('ORDER BY');
    await expect
      .poll(async () => Number((await eWidgetRows(page, id))[0].total_amount), { timeout: 20_000 })
      .not.toBeCloseTo(highest, 2);
    expect(Number((await eWidgetRows(page, id))[0].total_amount)).not.toBeCloseTo(lowest, 2);
  });
});

test('(canvas mechanics) M31 MIN, MAX and AVG', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M31 MIN MAX AVG', async () => {
    const amounts = frozenRows('orders').map((r) => Number(r.total_amount));
    const id = await eNewVisualWidget(page, 'orders');
    await addAggregation(page, 0, 'MIN', 'total_amount');
    await waitForAnswer(page);

    // + each aggregation of total_amount equals its truth.
    expect(await eAggregateOf(page, id, 'MIN')).toBeCloseTo(Math.min(...amounts), 2);
    expect(await eAggregateOf(page, id, 'MAX')).toBeCloseTo(Math.max(...amounts), 2);
    expect(await eAggregateOf(page, id, 'AVG')).toBeCloseTo(amounts.reduce((a, b) => a + b, 0) / amounts.length, 1);

    // − AVG over a filter nothing passes is empty, never NaN.
    await addVisualFilter(page, 0, 'total_amount', 'greater_than', '1000000000');
    await waitForAnswer(page);
    await expect
      .poll(async () => (await eWidgetText(page, id)).includes('NaN'), { timeout: 10_000 })
      .toBe(false);
    const rows = await eWidgetRows(page, id);
    expect(Object.values(rows[0])[0], 'the average of nothing is null').toBeNull();
  });
});

test('(canvas mechanics) D01 every TODO 5e defect fix works', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  const canvasName = 'E2E mech D01 defect fixes';
  const OLD_TEXT_HINT = 'Edit text in the Display tab';
  const NEW_TEXT_HINT = 'Write its text in the panel on the right';
  const OLD_CONNECTION_HINT = "any widget's Data tab";
  const NEW_CONNECTION_HINT = 'Pick a connection in the left panel (Data Source) first';
  let reportId: string | undefined;

  try {
    await withFreshCanvas(page, canvasName, async (canvasId) => {
      // Three widgets, in this order: a Text (T), a table of orders (B), a table of customers (C).
      await addUIElement(page, 'text', { textContent: 'Orders and customers' });
      const tId = (await fWidgetIds(page))[0];
      const bId = await fAddTabulator(page, 'SELECT order_id, total_amount, status FROM dash_demo.orders LIMIT 20');
      const cId = await fAddTabulator(page, 'SELECT customer_id, segment FROM dash_demo.customers LIMIT 20');
      expect(await fWidgetIds(page), 'the canvas holds T, B and C').toEqual([tId, bId, cId]);

      // 1. TODO 5e item 1: the redo shortcut (Ctrl/Cmd+Shift+Z) fires.
      //    + delete a widget → Ctrl+Z brings it back → Ctrl+Shift+Z removes it again.
      //    − Ctrl+Shift+Z typed inside the SQL editor does not redo on the canvas.
      await fSelectWidget(page, tId);
      await page.locator(`[id="btnDeleteWidget-${tId}"]`).click();
      await expect.poll(() => fWidgetIds(page), { message: 'the Text widget is deleted' }).toEqual([bId, cId]);
      await page.keyboard.press('Control+z');
      await expect.poll(() => fWidgetIds(page), { message: 'Ctrl+Z brings it back' }).toEqual([tId, bId, cId]);
      await page.keyboard.press('Control+Shift+Z');
      await expect.poll(() => fWidgetIds(page), { message: 'Ctrl+Shift+Z redoes the delete' }).toEqual([bId, cId]);
      await page.keyboard.press('Control+z');
      await expect.poll(() => fWidgetIds(page), { message: 'and Ctrl+Z brings it back once more' }).toEqual([tId, bId, cId]);
      await fSelectWidget(page, bId);
      await page.locator('#btnQueryTab-finetune').click();
      const sqlEditor = page.locator('#sqlEditorInput');
      await sqlEditor.waitFor({ state: 'visible', timeout: 5_000 });
      await sqlEditor.click();
      await page.keyboard.press('Control+Shift+Z');
      await page.waitForTimeout(500);
      expect(await fWidgetIds(page), 'Ctrl+Shift+Z inside the SQL editor redoes nothing on the canvas')
        .toEqual([tId, bId, cId]);
      await page.waitForTimeout(2_500); // autosave

      // 2. TODO 5e item 2: the canvas list shows Share for a published canvas.
      //    + publish → back to /explore-data → #btnShareCanvas-{id} is visible and opens #shareDialog.
      //    − a second, never-published canvas shows no #btnShareCanvas-{id}.
      const published = await publishDashboard(page);
      reportId = published.reportId;
      await page.goto(CANVAS_LIST_URL);
      await page.locator(`[id="canvasCard-${canvasId}"]`).hover();
      await expect(page.locator(`[id="btnShareCanvas-${canvasId}"]`), 'the published canvas offers Share')
        .toBeVisible({ timeout: 15_000 });
      await page.locator(`[id="btnShareCanvas-${canvasId}"]`).click();
      await expect(page.locator('#shareDialog'), 'Share opens the share dialog').toBeVisible({ timeout: 10_000 });
      await page.locator('#overlayShareDialog').click({ position: { x: 5, y: 5 } });
      await expect(page.locator('#shareDialog')).toBeHidden({ timeout: 5_000 });
      const neverPublished = 'E2E mech D01 never published';
      await createFreshCanvas(page, CANVAS_LIST_URL, neverPublished);
      const otherId = canvasIdOf(page);
      try {
        await page.goto(CANVAS_LIST_URL);
        await expect(page.locator(`[id="canvasCard-${otherId}"]`), 'the new canvas is on the list')
          .toBeVisible({ timeout: 15_000 });
        await expect(page.locator(`[id="btnShareCanvas-${otherId}"]`), 'a never-published canvas offers no Share')
          .toHaveCount(0);
      } finally {
        await deleteCanvasViaUI(page, otherId);
      }

      // 3. TODO 5e item 3: Tabulator column settings are saved.
      //    + the settings of a Tabulator column → new title + currency → reload the canvas → still there → publish → the published Tabulator shows them.
      //    − a Tabulator with no column settings stores no columnSettings field and renders its columns as before.
      await fReopenCanvas(page, canvasId, bId);
      await fSelectWidget(page, bId);
      await setColumn(page, 'total_amount', { title: 'Order total', format: 'currency' });
      await page.waitForTimeout(2_500); // autosave
      await fReopenCanvas(page, canvasId, bId);
      const saved = await fSavedState(page, canvasId);
      const byId = (id: string) => saved.widgets.find((w) => w.id === id)!;
      expect(byId(bId).displayConfig.columnSettings?.total_amount, 'the column settings are stored and survive a reload')
        .toMatchObject({ columnTitle: 'Order total', format: 'currency' });
      expect(await fTabulatorText(page, `widgetViz-${bId}`), 'the reloaded canvas shows the new title').toContain('Order total');
      const again = await publishDashboard(page);
      expect(again.reportId, 'publishing again keeps the report').toBe(reportId);
      await openPublished(page, reportId);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const pubB = `widgetTabulator-${canvasComponentId(byId(bId) as any)}`;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const pubC = `widgetTabulator-${canvasComponentId(byId(cId) as any)}`;
      await expect.poll(() => fTabulatorText(page, pubB), { message: 'the published table shows the new title', timeout: 60_000 })
        .toContain('Order total');
      expect(byId(cId).displayConfig.columnSettings, 'an untouched Tabulator stores no columnSettings').toBeUndefined();
      const untouched = await fTabulatorText(page, pubC);
      // A published table made from its data heads a query-named column the way a reader writes it
      // (shared/column-titles): `segment` is "Segment".
      expect(untouched, 'and renders its columns as before').toContain('Segment');
      expect(untouched).not.toContain('Order total');

      // 4. TODO 5e item 4: the two DSL toggles have distinct ids.
      //    + with a widget selected, open #btnConfigureFilters → #btnDslToggle and #btnFilterDslToggle are each found exactly once; each opens its own editor.
      //    − no element carries #btnDslToggle inside the filter dialog.
      await fReopenCanvas(page, canvasId, bId);
      await fSelectWidget(page, bId);
      await openDisplayTab(page);
      await expect(page.locator('#btnDslToggle'), 'the widget DSL toggle is found once').toHaveCount(1);
      await openFilters(page);
      await expect(page.locator('#btnDslToggle'), 'still once with the filter dialog open').toHaveCount(1);
      await expect(page.locator('#btnFilterDslToggle'), 'the filter DSL toggle is found once').toHaveCount(1);
      await expect(page.locator('#dlgFilterBarConfig #btnDslToggle'), 'the filter dialog holds no #btnDslToggle').toHaveCount(0);
      await page.locator('#btnFilterDslToggle').click();
      await expect(page.locator('#filterDslEditorContainer'), 'the filter toggle opens the filter editor').toBeVisible();
      await page.locator('#btnDoneFilters').click();
      await page.locator('#dlgFilterBarConfig').waitFor({ state: 'hidden', timeout: 5_000 });
      await page.locator('#btnDslToggle').click();
      await expect(page.locator('#dslEditorContainer'), 'the widget toggle opens the widget editor').toBeVisible();

      // 5. TODO 5e item 5: the Text widget's empty-state hint names the right place.
      //    + a Text widget whose text was deleted shows the new wording.
      //    − the old "Edit text in the Display tab" appears nowhere on the page.
      await fSelectWidget(page, tId);
      await page.locator('#txtWidgetTextContent').fill('');
      await expect(page.locator(`[id="txtTextEmptyHint-${tId}"]`), 'the empty Text widget says where to write')
        .toHaveText(NEW_TEXT_HINT);
      await expect(page.locator('body'), 'the old wording is nowhere').not.toContainText(OLD_TEXT_HINT);

      // 6. TODO 5e item 6: the publish "no connection" warning points to the left panel.
      //    + a canvas with #option-conn-none selected → #btnPublishDashboard → the warning names the left panel.
      //    − the old "any widget's Data tab" wording appears nowhere in the dialog.
      await page.locator('#selectConnection').selectOption('');
      await page.locator('#btnPublishDashboard').click();
      await page.locator('#dlgExportDialog').waitFor({ state: 'visible', timeout: 5_000 });
      await expect(page.locator('#publishWarnNoConnection'), 'the warning names the left panel')
        .toHaveText(NEW_CONNECTION_HINT);
      await expect(page.locator('#dlgExportDialog'), 'the old wording is nowhere in the dialog')
        .not.toContainText(OLD_CONNECTION_HINT);
      await page.locator('#btnPublishCancel').click();
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

  // ──────────────────────────────────────────────────────────
  // M32 — Multi-select and radio controls
  // ──────────────────────────────────────────────────────────
  test('(canvas mechanics) M32 Multi-select and radio controls', async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);

    await withFreshCanvas(page, 'E2E mech M32 Multi-select and radio', async () => {
      await addDashboardFilters(page, G1_FILTERS);
      const open = async () => {
        await page.locator('#pick').click();
        await expect(page.locator('#pick_modal')).toBeVisible();
      };

      // + the dialog opens with paging (120 options, 50 a page); − Previous is dead on page 1.
      await open();
      await expect(page.locator('#pick_modal [id^="pick_cb_"]')).toHaveCount(50);
      await expect(page.locator('#pick_btnPrevPage')).toBeDisabled();
      const page1 = await page.locator('#pick_lblPagePos').innerText();
      await page.locator('#pick_btnNextPage').click();
      await expect(page.locator('#pick_lblPagePos'), 'Next moves the page').not.toHaveText(page1);
      await expect(page.locator('#pick_btnPrevPage')).toBeEnabled();
      await page.locator('#pick_btnPrevPage').click();
      await expect(page.locator('#pick_lblPagePos')).toHaveText(page1);

      // + None empties, All fills (the count says so).
      await page.locator('#pick_btnNone').click();
      await expect(page.locator('#pick_lblCount')).toContainText('0 selected');
      await page.locator('#pick_btnAll').click();
      await expect(page.locator('#pick_lblCount')).toContainText('All');

      // + the search narrows the list to what was typed; − clearing it brings the page back.
      const firstId = await page.locator('#pick_modal [id^="pick_cb_"]').first().getAttribute('id');
      const firstValue = firstId!.substring('pick_cb_'.length);
      await page.locator('#pick_search').fill(firstValue);
      const found = await page.locator('#pick_modal [id^="pick_cb_"]').count();
      expect(found, 'the search finds the typed option').toBeGreaterThan(0);
      expect(found, 'and fewer than a full page').toBeLessThan(50);
      await page.locator('#pick_search').fill('');
      await expect(page.locator('#pick_modal [id^="pick_cb_"]')).toHaveCount(50);

      // + OK commits All; − Cancel then throws a later draft away; − a click on the backdrop does the same.
      await page.locator('#pick_btnOk').click();
      await expect(page.locator('#pick_modal')).not.toBeVisible();
      await open();
      await expect(page.locator('#pick_lblCount'), 'OK kept All').toContainText('All');
      await page.locator('#pick_btnNone').click();
      await page.locator('#pick_btnCancel').click();
      await expect(page.locator('#pick_modal')).not.toBeVisible();
      await open();
      await expect(page.locator('#pick_lblCount'), 'Cancel kept the old selection').not.toContainText('0 selected');
      await page.locator('#pick_btnNone').click();
      await page.locator('#pick_modalOverlay').click({ position: { x: 5, y: 5 } });
      await expect(page.locator('#pick_modal')).not.toBeVisible();
      await open();
      await expect(page.locator('#pick_lblCount'), 'the backdrop kept the old selection').not.toContainText('0 selected');

      // + OK commits the draft.
      await page.locator('#pick_btnNone').click();
      await page.locator('#pick_btnOk').click();
      await expect(page.locator('#pick_modal')).not.toBeVisible();
      await open();
      await expect(page.locator('#pick_lblCount'), 'OK kept the empty selection').toContainText('0 selected');
      await page.locator('#pick_btnCancel').click();

      // Radio: one option is on, the others off; picking another swaps them.
      const radios = page.locator('#mode [id^="mode_rb_"]');
      expect(await radios.count(), 'All, and a radio per channel').toBe(1 + g5Channels.length);
      const firstRb = (await radios.nth(0).getAttribute('id'))!;
      const secondRb = (await radios.nth(1).getAttribute('id'))!;
      await page.locator(`[id="${firstRb}"]`).check();
      await expect(page.locator(`[id="${firstRb}"]`)).toBeChecked();
      await expect(page.locator(`[id="${secondRb}"]`)).not.toBeChecked();
      await page.locator(`[id="${secondRb}"]`).check();
      await expect(page.locator(`[id="${secondRb}"]`)).toBeChecked();
      await expect(page.locator(`[id="${firstRb}"]`)).not.toBeChecked();
    });
  });

  // ──────────────────────────────────────────────────────────
  // M33 — Share link attributes
  // ──────────────────────────────────────────────────────────
  test('(canvas mechanics) M33 Share link attributes', async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    let reportId: string | undefined;

    try {
      await withFreshCanvas(page, 'E2E mech M33 Share attributes', async () => {
        await g1AddNumber(page);
        reportId = (await publishDashboard(page)).reportId;

        await page.locator('#btnShareDashboard').click();
        await page.locator('#shareDialog').waitFor({ state: 'visible', timeout: 10_000 });

        // − a bad name is refused and no link is made.
        const bad = await g1AddAttr(page, 'Bad Name', 'x');
        await page.locator('#btnCreateShareLink').click();
        await expect(page.locator('#shareError')).toContainText('cannot be used as an attribute name');
        await expect(page.locator('#tableShareLinks [id^="shareLink-"]')).toHaveCount(0);

        // − Remove takes the row away.
        await page.locator(`[id="btnRemoveShareAttribute-${bad}"]`).click();
        await expect(page.locator('[id^="shareAttrName-"]')).toHaveCount(0);

        // + a good name and value make a link that lists them in "For".
        await g1AddAttr(page, 'team', 'sales');
        await page.locator('#btnCreateShareLink').click();
        await page.locator('#shareNewUrl').waitFor({ state: 'visible', timeout: 15_000 });
        const row = page.locator('#tableShareLinks [id^="shareLink-"]');
        await expect(row).toHaveCount(1);
        await expect(row).toContainText('team');
        await expect(row).toContainText('sales');

        // Take the link back, then close.
        const linkId = (await row.getAttribute('id'))!.substring('shareLink-'.length);
        await page.locator(`[id="btnRevokeShareLink-${linkId}"]`).click();
        await page.locator('#btnShareClose').click();
        await expect(page.locator('#shareDialog')).not.toBeVisible();
      });
    } finally {
      if (reportId) await deleteReportAsAdmin(reportId);
    }
  });

  // ──────────────────────────────────────────────────────────
  // M34 — Apply reloads without a question (published page, #18)
  // ──────────────────────────────────────────────────────────
  test('(canvas mechanics) M34 Apply reloads without a question', async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    let reportId: string | undefined;

    try {
      await withFreshCanvas(page, 'E2E mech M34 Apply at once', async () => {
        await addDashboardFilters(page, [B_CHANNEL_FILTER]);
        await g1AddNumber(page);
        reportId = (await publishDashboard(page)).reportId;

        await openPublished(page, reportId);
        await page.evaluate(() => ((window as unknown as { __m34: number }).__m34 = 1));

        // + Apply reloads the widgets in place: no Yes/No question, and the page itself stays.
        await expect(page.locator('#btnReloadDashboard')).toHaveText('Apply');
        await page.locator('#btnReloadDashboard').click();
        await expect(page.locator('#btnConfirmReload'), 'no question asked').toHaveCount(0);
        await expect(page.locator('#btnCancelReload')).toHaveCount(0);
        await expect(page.locator('#btnReloadDashboard')).toBeVisible();
        expect(await page.evaluate(() => (window as unknown as { __m34?: number }).__m34), 'the page did not navigate').toBe(1);
      });
    } finally {
      if (reportId) await deleteReportAsAdmin(reportId);
    }
  });

  // ──────────────────────────────────────────────────────────
  // M35 — Filter bar dialog
  // ──────────────────────────────────────────────────────────
  test('(canvas mechanics) M35 Filter bar dialog', async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);

    await withFreshCanvas(page, 'E2E mech M35 Filter bar dialog', async () => {
      // + an empty bar offers a Configure tile that opens the dialog.
      await page.locator('#btnConfigureFilterBar').click();
      await expect(page.locator('#dlgFilterBarConfig')).toBeVisible();

      // − a click on the backdrop closes it and nothing is added.
      await page.locator('#overlayFilterBarConfig').click({ position: { x: 5, y: 5 } });
      await expect(page.locator('#dlgFilterBarConfig')).not.toBeVisible();
      await expect(page.locator('#formReportParameters')).toHaveCount(0);

      // + under a filter's More options stands the name SQL knows it by, which the author may type over (M65 types one). The only filter
      //   of a dashboard is open already.
      await addDashboardFilters(page, [B_CHANNEL_FILTER]);
      await openFilters(page);
      await page.locator('#btnMoreFilterOptions').click();
      const idInput = page.locator('[id="inputParamId-channel"]');
      await expect(idInput).toBeVisible();
      await expect(idInput).toHaveValue('channel');
      await expect(idInput, 'the id can be typed over').toBeEditable();
      await page.locator('#btnCloseFilterConfig').click();
      await expect(page.locator('#dlgFilterBarConfig')).not.toBeVisible();
      // − with a filter in place the empty-bar tile is gone.
      await expect(page.locator('#btnConfigureFilterBar')).toHaveCount(0);

      // + a slicer that would list every single day says where a period is picked, and opens the dialog there.
      await addSlicer(page, 'dash_demo.orders', 'order_ts');
      await page.locator('#btnSlicerUseFilterBar').click();
      await expect(page.locator('#dlgFilterBarConfig')).toBeVisible();
      await page.locator('#btnDoneFilters').click();
    });
  });

  // ──────────────────────────────────────────────────────────
  // M36 — Publish dialog
  // ──────────────────────────────────────────────────────────
  test('(canvas mechanics) M36 Publish dialog', async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    let reportId: string | undefined;

    try {
      await withFreshCanvas(page, 'E2E mech M36 Publish dialog', async () => {
        await g1AddNumber(page);

        // − the X and the backdrop close the dialog without publishing.
        await page.locator('#btnPublishDashboard').click();
        await expect(page.locator('#dlgExportDialog')).toBeVisible();
        await page.locator('#btnCloseExportDialog').click();
        await expect(page.locator('#dlgExportDialog')).not.toBeVisible();
        await page.locator('#btnPublishDashboard').click();
        await expect(page.locator('#dlgExportDialog')).toBeVisible();
        await page.locator('#overlayExportDialog').click({ position: { x: 5, y: 5 } });
        await expect(page.locator('#dlgExportDialog')).not.toBeVisible();
        await expect(page.locator('#btnShareDashboard'), 'nothing was published').toHaveCount(0);

        // + confirm: the success view links to the page; Close ends it.
        await page.locator('#btnPublishDashboard').click();
        await page.locator('#btnPublishConfirm').click();
        const link = page.locator('#lnkViewPublishedDashboard');
        await link.waitFor({ state: 'visible', timeout: 60_000 });
        const href = (await link.getAttribute('href'))!;
        expect(href).toContain('/dashboard/');
        reportId = href.split('/dashboard/')[1].split(/[?#]/)[0];
        await page.locator('#btnPublishClose').click();
        await expect(page.locator('#dlgExportDialog')).not.toBeVisible();
        await expect(page.locator('#btnShareDashboard')).toBeVisible();
      });
    } finally {
      if (reportId) await deleteReportAsAdmin(reportId);
    }
  });

  // ────────────────────────────────────────────────────────────────────────────
  // M37 — Column settings: number options of a Tabulator column
  // ────────────────────────────────────────────────────────────────────────────
  test('(canvas mechanics) M37 Column settings number options', async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    await withFreshCanvas(page, 'E2E mech M37 Column number settings', async (canvasId) => {
      const widgetId = await fAddTabulator(page, 'SELECT 12345.678 AS score');

      // − nothing touched: the number is drawn plain and nothing is stored.
      await g2TableShows(page, widgetId, /12,345\.68/, 'the plain number');
      expect(await g2Stored(page, canvasId, 'score'), 'no column settings yet').toBeUndefined();

      // + "Currency": nobody said which one, so the amount has no sign, and the column asks.
      const currency = page.locator('#selectColumnCurrency');
      await g2Edit(page, widgetId, 'score', async () => {
        await expect(currency, '− a plain number has no currency').toHaveCount(0);
        await page.locator('#selectColumnFormat').selectOption('currency');
        await expect(currency.locator('option:checked')).toHaveText('Which one?');
      });
      await g2TableShows(page, widgetId, /(?<![$€])12,345\.68/, 'an amount without a sign');

      // + EUR: the answer is the whole dashboard's, and the column follows it.
      await g2Edit(page, widgetId, 'score', async () => {
        await currency.selectOption('EUR');
        await expect(currency, 'its place is under "More options" now').toBeHidden();
      });
      await g2TableShows(page, widgetId, /€12,345\.68/, 'euro sign');

      // + this column in dollars, and back to the dashboard's euros with one click.
      await g2Edit(page, widgetId, 'score', async () => {
        await openMoreOptions(page);
        await currency.selectOption('USD');
        await expect(page.locator('#btnFromDashboard-currency')).toHaveText('Back to EUR');
      });
      await g2TableShows(page, widgetId, /\$12,345\.68/, 'its own currency');
      await g2Edit(page, widgetId, 'score', async () => {
        await openMoreOptions(page);
        await page.locator('#btnFromDashboard-currency').click();
        await expect(page.locator('#btnFromDashboard-currency')).toHaveCount(0);
      });
      await g2TableShows(page, widgetId, /€12,345\.68/, 'the euro is back');

      // + Decimals 0.
      await g2Edit(page, widgetId, 'score', async () => {
        await setNumberFormat(page, 'Column', { decimals: 0 });
      });
      await g2TableShows(page, widgetId, /€12,346(?![.\d])/, 'no decimals');

      // + Prefix and suffix, under "More options".
      await g2Edit(page, widgetId, 'score', async () => {
        await openMoreOptions(page);
        await page.locator('#inputColumnPrefix').fill('net ');
        await page.locator('#inputColumnSuffix').fill(' /yr');
      });
      await g2TableShows(page, widgetId, /net €12,346 \/yr/, 'prefix and suffix');

      // + Short numbers; − switched off, the full number is back.
      await g2Edit(page, widgetId, 'score', async () => {
        await setNumberFormat(page, 'Column', { compact: true });
      });
      await g2TableShows(page, widgetId, /€12K/, 'the short number');
      await g2TableLacks(page, widgetId, /12,346/, 'the long number is gone');
      await g2Edit(page, widgetId, 'score', async () => {
        await setNumberFormat(page, 'Column', { compact: false });
      });
      await g2TableShows(page, widgetId, /12,346/, 'the long number is back');

      // + "Percent": a %, and neither a currency nor short numbers to choose.
      await g2Edit(page, widgetId, 'score', async () => {
        await page.locator('#selectColumnFormat').selectOption('percent100');
        await openMoreOptions(page);
        await expect(currency, '− percent has no currency').toHaveCount(0);
        await expect(page.locator('#chkColumnCompact'), '− and no short form').toHaveCount(0);
      });
      await g2TableShows(page, widgetId, /12,346%/, 'percent');

      // + "As in the data": the number as the query gave it, with nothing left to say about its decimals.
      await g2Edit(page, widgetId, 'score', async () => {
        await page.locator('#selectColumnFormat').selectOption('raw');
        await openMoreOptions(page);
        await expect(page.locator('#inputColumnDecimals')).toHaveCount(0);
      });
      await g2TableShows(page, widgetId, /net 12345\.678 \/yr/, 'as in the data');

      // + every setting was stored.
      await expect
        .poll(async () => g2Stored(page, canvasId, 'score'), { message: 'the settings are stored', timeout: 20_000 })
        .toMatchObject({ format: 'raw', decimals: 0, prefix: 'net ', suffix: ' /yr' });
      expect((await g2Stored(page, canvasId, 'score'))?.currency, 'the currency is the dashboard\'s, the column has none').toBeUndefined();
      expect((await g2Stored(page, canvasId, 'score'))?.compact, 'the switched off short form is not stored').toBeUndefined();

      // + the same settings open from the list of columns in the panel, and going back keeps what was set.
      await g2OpenFromListAndClose(page, 'score');
      expect((await g2Stored(page, canvasId, 'score'))?.decimals, 'the settings are kept').toBe(0);
      await g2TableShows(page, widgetId, /net 12345\.678/, 'the table still shows them');

      // − Reset takes them all away.
      await g2Edit(page, widgetId, 'score', async () => {
        await page.locator('#btnResetColumnSettings').click();
      });
      await g2TableShows(page, widgetId, /12,345\.68/, 'reset brings the plain number back');
      await expect
        .poll(async () => g2Stored(page, canvasId, 'score'), { timeout: 20_000 })
        .toBeUndefined();
    });
  });

  // ────────────────────────────────────────────────────────────────────────────
  // M38 — Column settings: how fine a date column of a Tabulator is written
  // ────────────────────────────────────────────────────────────────────────────
  test('(canvas mechanics) M38 Column settings date granularity', async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    await withFreshCanvas(page, 'E2E mech M38 Column date settings', async (canvasId) => {
      const widgetId = await fAddTabulator(page, "SELECT TIMESTAMP '2026-05-15 12:00:00' AS shipped_on");

      // − nothing touched: the day is drawn.
      await g2TableShows(page, widgetId, /May 15, 2026/, 'the full date');
      expect(await g2Stored(page, canvasId, 'shipped_on'), 'no column settings yet').toBeUndefined();

      // + Year, then Quarter, then Month.
      await g2Edit(page, widgetId, 'shipped_on', async () => {
        await expect(page.locator('#inputColumnDecimals'), '− a date has no decimals').toHaveCount(0);
        await page.locator('#selectColumnFormat').selectOption('year');
      });
      await g2TableShows(page, widgetId, /2026/, 'year');
      await g2TableLacks(page, widgetId, /May/, 'year only');
      await g2Edit(page, widgetId, 'shipped_on', async () => {
        await page.locator('#selectColumnFormat').selectOption('quarter');
      });
      await g2TableShows(page, widgetId, /Q2 2026/, 'quarter');
      await g2Edit(page, widgetId, 'shipped_on', async () => {
        await page.locator('#selectColumnFormat').selectOption('month');
      });
      await g2TableShows(page, widgetId, /May 2026/, 'month');
      await g2TableLacks(page, widgetId, /May 15/, 'no day any more');
      await expect
        .poll(async () => (await g2Stored(page, canvasId, 'shipped_on'))?.dateUnit, { message: 'the unit is stored', timeout: 20_000 })
        .toBe('month');

      // + "Automatic" takes the unit away again.
      await g2Edit(page, widgetId, 'shipped_on', async () => {
        await page.locator('#selectColumnFormat').selectOption('');
      });
      await g2TableShows(page, widgetId, /May 15, 2026/, 'the full date is back');
      await expect
        .poll(async () => (await g2Stored(page, canvasId, 'shipped_on'))?.dateUnit, { timeout: 20_000 })
        .toBeUndefined();

      // + "As in the data": the text the query gave.
      await g2Edit(page, widgetId, 'shipped_on', async () => {
        await page.locator('#selectColumnFormat').selectOption('raw');
      });
      await g2TableShows(page, widgetId, /2026-05-15/, 'as in the data');
    });
  });

  // ────────────────────────────────────────────────────────────────────────────
  // M39 — Detail: visible columns and a column's settings
  // ────────────────────────────────────────────────────────────────────────────
  test('(canvas mechanics) M39 Detail visible columns', async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    await withFreshCanvas(page, 'E2E mech M39 Detail visible columns', async (canvasId) => {
      await addWidgetFromQuery(page);
      await runSqlQuery(page, "SELECT 'Acme' AS company, 12345.678 AS score, 'Berlin' AS city");
      await switchToWidget(page, 'detail');
      const detailId = await getLastWidgetId(page);
      const detail = page.locator(`[id="widgetViz-${detailId}"]`);
      await expect(detail).toContainText('Berlin', { timeout: 30_000 });
      await openDisplayTab(page);
      await page.locator('#configPanel-detail').waitFor({ state: 'visible', timeout: 10_000 });

      const hidden = async () => (await dStoredWidgets(page, canvasId))[0]?.displayConfig?.hiddenColumns;

      const eye = (column: string) => page.locator(`[id="btnToggleColumn-${column}"]`);

      // − all three are shown and nothing is hidden.
      for (const column of ['company', 'score', 'city']) {
        await expect(eye(column)).toHaveAttribute('aria-pressed', 'true');
      }

      // + hide city: its value goes, the others stay, and the hidden list is stored.
      await eye('city').click();
      await expect(detail).not.toContainText('Berlin');
      await expect(detail).toContainText('Acme');
      await expect.poll(hidden, { message: 'city is stored as hidden', timeout: 20_000 }).toEqual(['city']);

      // + hide company too.
      await eye('company').click();
      await expect(detail).not.toContainText('Acme');
      await expect.poll(hidden, { timeout: 20_000 }).toEqual(expect.arrayContaining(['city', 'company']));

      // − the last one in sight stays: its eye does nothing.
      await expect(eye('score')).toHaveAttribute('aria-disabled', 'true');

      // − show city again: the value is back and only company stays hidden.
      await eye('city').click();
      await expect(detail).toContainText('Berlin');
      await expect(detail).not.toContainText('Acme');
      await expect.poll(hidden, { timeout: 20_000 }).toEqual(['company']);
      await eye('company').click();
      await expect(detail).toContainText('Acme');
      await expect.poll(async () => (await hidden()) ?? [], { timeout: 20_000 }).toEqual([]);

      // + a record's column takes the same settings as a table's: a suffix on the score, and no decimals.
      await g2Edit(page, detailId, 'score', async () => {
        await openMoreOptions(page);
        await page.locator('#inputColumnSuffix').fill(' pts');
        await page.locator('#inputColumnDecimals').fill('0');
      });
      await expect(detail).toContainText('12,346 pts');
      await expect
        .poll(async () => g2Stored(page, canvasId, 'score'), { timeout: 20_000 })
        .toMatchObject({ suffix: ' pts', decimals: 0 });

      // + opened from the panel's list and left again: nothing changes.
      await g2OpenFromListAndClose(page, 'score');
      await expect(detail).toContainText('pts');
    });
  });

  // ────────────────────────────────────────────────────────────────────────────
  // M40 — DSL help and DSL example dialogs
  // ────────────────────────────────────────────────────────────────────────────
  test('(canvas mechanics) M40 DSL help and example dialogs', async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    await withFreshCanvas(page, 'E2E mech M40 DSL dialogs', async () => {
      await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: AGORA_BASE_URL });
      await addTableToCanvas(page, 'dash_demo.products');
      await switchToWidget(page, 'tabulator');
      await openDslEditor(page);

      // + the DSL help dialog links to the AI assistant that was set up; Dismiss closes it.
      await page.locator('#btnAiHelpDsl').click();
      await expect(page.locator('#txtDslRequirement')).toBeVisible();
      const link = page.locator('#lnkDslAiUrl');
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute('href', /^https?:\/\//);
      await expect(link).toHaveAttribute('target', '_blank');
      await page.locator('#btnDismissDslHelp').click();
      await expect(page.locator('#txtDslRequirement')).toHaveCount(0);
      await expect(link).toHaveCount(0);

      // + it opens again on a new click.
      await page.locator('#btnAiHelpDsl').click();
      await expect(page.locator('#txtDslRequirement')).toBeVisible();
      await page.locator('#btnCloseDslHelp').click();
      await expect(page.locator('#txtDslRequirement')).toHaveCount(0);

      // − Dismiss on the example leaves the clipboard as it was.
      await page.evaluate(() => navigator.clipboard.writeText('g2 sentinel'));
      await page.locator('#btnShowDslExample').click();
      await expect(page.locator('#dslExampleInput')).toContainText('tabulator', { timeout: 15_000 });
      await page.locator('#btnDismissDslExample').click();
      await expect(page.locator('#dslExampleContainer')).toHaveCount(0);
      expect(await eClipboardText(page), 'dismiss copies nothing').toBe('g2 sentinel');

      // + Copy puts the example on the clipboard.
      await page.locator('#btnShowDslExample').click();
      await expect(page.locator('#dslExampleInput')).toContainText('tabulator', { timeout: 15_000 });
      await page.locator('#btnCopyDslExample').click();
      await expect
        .poll(() => eClipboardText(page), { message: 'the example is on the clipboard', timeout: 10_000 })
        .toContain('tabulator');
      await page.locator('#btnCloseDslExample').click();
      await expect(page.locator('#dslExampleContainer')).toHaveCount(0);
    });
  });

  // ────────────────────────────────────────────────────────────────────────────
  // M41 — AI help dialog: assistant link and the table picker's close button
  // ────────────────────────────────────────────────────────────────────────────
  test('(canvas mechanics) M41 AI help assistant link and table picker', async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    await withFreshCanvas(page, 'E2E mech M41 AI help link', async () => {
      await addTableToCanvas(page, 'dash_demo.orders');
      await eOpenFinetune(page, 'sql');
      await runSqlQuery(page, 'SELECT order_id, total_amount FROM dash_demo.orders LIMIT 5');
      await page.locator('#btnAiHelpSql').click();
      const prompt = await eBuildAiPrompt(page, 'Revenue by channel');

      // + the link to the AI assistant opens in a new tab.
      const link = page.locator('#lnkAiHelpAssistant');
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute('href', /^https?:\/\//);
      await expect(link).toHaveAttribute('target', '_blank');

      // + the table picker opens; its X closes it and leaves the dialog and the prompt as they were.
      await page.locator('#btnAiHelpPickTables').click();
      await expect(page.locator('#btnPickTables')).toBeVisible();
      await page.locator('#btnCloseAiHelpTablePicker').click();
      await expect(page.locator('#btnPickTables')).toHaveCount(0);
      await expect(page.locator('#btnCloseAiHelpTablePicker')).toHaveCount(0);
      await expect(page.locator('#txtAiHelpPrompt')).toBeVisible();
      expect(await page.locator('#txtAiHelpPrompt').inputValue(), 'closing the picker changes nothing').toBe(prompt);

      // − with the dialog closed there is no link.
      await page.locator('#btnCloseAiHelp').click();
      await expect(link).toHaveCount(0);
    });
  });

  // ────────────────────────────────────────────────────────────────────────────
  // M42 — Schema browser pickers: the Cubes group and the AI prompt's table picker
  // ────────────────────────────────────────────────────────────────────────────
  test('(canvas mechanics) M42 Schema browser: Cubes group and the AI table picker', async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);

    await withFreshCanvas(page, 'E2E mech M42 Schema pickers', async () => {
      // + The Cubes group in the left panel: collapsing hides the cubes, opening brings them back.
      const cubeButtons = page.locator('[id^="btnCube-"]');
      await expect.poll(() => cubeButtons.count(), { timeout: 15_000 }).toBeGreaterThan(0);
      const cubeCount = await cubeButtons.count();
      await page.locator('#btnToggleCubesGroup').click();
      await expect(cubeButtons, 'a collapsed Cubes group lists no cube').toHaveCount(0);
      await page.locator('#btnToggleCubesGroup').click();
      await expect(cubeButtons, 'opened again it lists them all').toHaveCount(cubeCount);

      // The same schema browser is the AI prompt's table picker: SQL widget -> AI help -> Pick tables.
      await addTableToCanvas(page, 'dash_demo.orders');
      await eOpenFinetune(page, 'sql');
      await page.locator('#btnAiHelpSql').click();
      await eBuildAiPrompt(page, 'Orders by channel');
      const promptBefore = await page.locator('#txtAiHelpPrompt').inputValue();

      await page.locator('#btnAiHelpPickTables').click();
      await expect(page.locator('#btnPickTables')).toBeVisible();

      // + In the picker a cube is a checkbox: ticking and unticking it flips it.
      const pickCube = page.locator('[id="chkPickCube-dd-sales"]');
      await expect(pickCube).toBeVisible({ timeout: 15_000 });
      await expect(pickCube, 'no cube is ticked to begin with').not.toBeChecked();
      await pickCube.check();
      await expect(pickCube).toBeChecked();
      await pickCube.uncheck();
      await expect(pickCube).not.toBeChecked();

      // + The picker's own Cubes group (its ids carry the picker's prefix) folds its checkboxes away.
      const pickerGroup = page.locator('#aiPick-btnToggleCubesGroup');
      await pickerGroup.click();
      await expect(page.locator('[id^="chkPickCube-"]'), 'a collapsed group lists no checkbox').toHaveCount(0);
      await pickerGroup.click();
      await expect(pickCube).toBeVisible();

      // − Close (in the picker) leaves without picking: the dialog is closed and the prompt is as it was.
      await page.locator('#btnCloseSchemaBrowser').click();
      await expect(page.locator('#btnPickTables')).toHaveCount(0);
      expect(await page.locator('#txtAiHelpPrompt').inputValue(), 'the prompt did not change').toBe(promptBefore);

      // − The picker's x does the same.
      await page.locator('#btnAiHelpPickTables').click();
      await expect(page.locator('#btnPickTables')).toBeVisible();
      await page.locator('#btnCloseAiHelpTablePicker').click();
      await expect(page.locator('#btnPickTables')).toHaveCount(0);
      expect(await page.locator('#txtAiHelpPrompt').inputValue(), 'the prompt did not change').toBe(promptBefore);

      await page.locator('#btnCloseAiHelp').click();
      await expect(page.locator('#txtAiRequirement')).toHaveCount(0);
    });
  });

  // ────────────────────────────────────────────────────────────────────────────
  // M43 — The Divider: select it, delete it
  // ────────────────────────────────────────────────────────────────────────────
  test('(canvas mechanics) M43 Divider', async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);

    await withFreshCanvas(page, 'E2E mech M43 Divider', async (canvasId) => {
      await addUIElement(page, 'divider');
      const dividerId = await g3DividerId(page);
      const divider = page.locator(`[id="widgetDivider-${dividerId}"]`);
      const deleteButton = page.locator(`[id="btnDeleteDivider-${dividerId}"]`);
      await expect.poll(async () => ((await aStored(page, canvasId)).widgets as unknown[]).length, { timeout: 20_000, intervals: [500] }).toBe(1);

      // − A divider nobody selected has no delete button (a divider just added is selected, so deselect it).
      await page.keyboard.press('Escape');
      await expect(deleteButton).toHaveCount(0);

      // + Selecting it (a click) shows its delete button.
      await divider.click();
      await expect(deleteButton).toBeVisible({ timeout: 10_000 });

      // − In Preview (not editing) the same selected divider offers no delete.
      await page.locator('#btnEditPreview').click();
      await expect(deleteButton).toHaveCount(0);
      await page.locator('#btnEditPreview').click();
      await divider.click();
      await expect(deleteButton).toBeVisible({ timeout: 10_000 });

      // + The button removes the divider from the canvas and from the stored state.
      await deleteButton.click();
      await expect(divider).toHaveCount(0);
      await expect.poll(async () => ((await aStored(page, canvasId)).widgets as unknown[]).length, { timeout: 20_000, intervals: [500] }).toBe(0);
    });
  });

  // ────────────────────────────────────────────────────────────────────────────
  // M44 — Clicking the empty grid deselects
  // ────────────────────────────────────────────────────────────────────────────
  test('(canvas mechanics) M44 Click the empty canvas to deselect', async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);

    await withFreshCanvas(page, 'E2E mech M44 Deselect', async () => {
      await addUIElement(page, 'text', { textContent: 'select me' });
      const textId = await getLastWidgetId(page);

      // − Clicking the widget itself keeps it selected (its click does not reach the grid).
      await aSelectWidget(page, textId);
      await page.locator(`#widgetHeader-${textId}`).click();
      await expect(page.locator('#configPanel')).toBeVisible();

      // + A click on the grid's own padding (no widget under it) deselects: the config panel and the delete button go.
      await page.locator('#canvasGridArea').click({ position: { x: 4, y: 4 } });
      await expect(page.locator('#configPanel')).toBeHidden();
      await expect(page.locator(`#btnDeleteWidget-${textId}`)).toBeHidden();

      // − Deselecting deletes nothing: the widget is still there.
      await expect(page.locator(`#widget-${textId}`)).toContainText('select me');
    });
  });

  // ────────────────────────────────────────────────────────────────────────────
  // M45 — The canvas list's empty state
  // ────────────────────────────────────────────────────────────────────────────
  test('(canvas mechanics) M45 Canvas list empty state', async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    let createdId: string | undefined;

    try {
      // − With a canvas on the list (answered on purpose) there is no empty state.
      await g3AnswerCanvasList(page, [g3FakeCanvas()]);
      await page.goto(CANVAS_LIST_URL);
      await expect(page.locator('#canvasCard-e2e-mech-m45-fake')).toBeVisible({ timeout: 30_000 });
      await expect(page.getByText('No canvases yet')).toHaveCount(0);
      await page.unroute(/\/canvases$/);

      // + With nothing on the list (answered on purpose) the empty state says so, with no second New Canvas button: the one
      //   New Canvas at the top creates a canvas and opens it.
      await g3AnswerCanvasList(page, []);
      await page.goto(CANVAS_LIST_URL);
      await expect(page.getByText('No canvases yet')).toBeVisible({ timeout: 30_000 });
      await expect(page.locator('#btnNewCanvasEmpty')).toHaveCount(0);
      await page.locator('#btnNewCanvas').click();
      await page.waitForURL(/\/explore-data\/[^/]+$/, { timeout: 30_000 });
      createdId = canvasIdOf(page);
      await expect(page.locator('#btnCanvasName')).toHaveText('Untitled Canvas', { timeout: 30_000 });
    } finally {
      await page.unroute(/\/canvases$/);
      if (createdId) await deleteCanvasViaUI(page, createdId);
    }
  });

test('(canvas mechanics) M46 Remove aggregation, filter and computed rows', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M46 Remove rows', async () => {
    const orders = frozenRows('orders');

    // + an aggregation row: removing the second leaves the first, and its column leaves the answer.
    const agg = await eNewVisualWidget(page, 'orders');
    await addAggregation(page, 0, 'COUNT', 'order_id');
    await addAggregation(page, 1, 'SUM', 'total_amount');
    await waitForAnswer(page);
    await g4RowsWhere(page, agg, (r) => Object.keys(r[0]).length === 2, 'two aggregates answer in two columns');
    await page.locator('#btnRemoveAgg-1').click();
    await expect(page.locator('#selectAggFunc-1'), 'the second aggregation row is gone').toHaveCount(0);
    await waitForAnswer(page);
    const one = await g4RowsWhere(page, agg, (r) => Object.keys(r[0]).length === 1, 'one aggregate answers in one column');
    expect(eScalar(one), 'the remaining aggregation still counts every order').toBe(orders.length);

    // − removing the last aggregation hands back the table's own rows.
    await page.locator('#btnRemoveAgg-0').click();
    await expect(page.locator('#selectAggFunc-0'), 'no aggregation row is left').toHaveCount(0);
    await waitForAnswer(page);
    await g4RowsWhere(page, agg, (r) => 'total_amount' in r[0] && 'order_id' in r[0], 'the table answers with its own columns');

    // + a filter row: removing the first leaves the second, which moves up to position 0.
    const flt = await eNewVisualWidget(page, 'orders');
    await addVisualFilter(page, 0, 'channel', 'equals', 'web');
    await addVisualFilter(page, 1, 'status', 'equals', 'completed');
    await addAggregation(page, 0, 'COUNT', 'order_id');
    await waitForAnswer(page);
    await g4ScalarIs(page, flt,
      orders.filter((r) => r.channel === 'web' && r.status === 'completed').length, 'both filters narrow the count');
    await page.locator('#btnRemoveFilter-0').click();
    await expect(page.locator('#selectFilterCol-1'), 'one filter row is left').toHaveCount(0);
    await expect(page.locator('#selectFilterCol-0'), 'the second filter moved up').toHaveAttribute('value', 'status');
    await waitForAnswer(page);
    await g4ScalarIs(page, flt, orders.filter((r) => r.status === 'completed').length, 'only the status filter narrows the count');

    // − removing the last filter counts every order again.
    await page.locator('#btnRemoveFilter-0').click();
    await expect(page.locator('#selectFilterCol-0'), 'no filter row is left').toHaveCount(0);
    await waitForAnswer(page);
    await g4ScalarIs(page, flt, orders.length, 'no filter counts every order');

    // + a computed column: it is in the answer, and removing the first leaves the second.
    const cmp = await eNewVisualWidget(page, 'orders');
    await addComputedColumn(page, 0, 'double_amount', 'total_amount', '*', '2');
    await addComputedColumn(page, 1, 'half_amount', 'total_amount', '/', '2');
    await waitForAnswer(page);
    const both = await g4RowsWhere(page, cmp, (r) => 'double_amount' in r[0] && 'half_amount' in r[0], 'both computed columns are answered');
    expect(Number(both[0].double_amount)).toBeCloseTo(2 * Number(both[0].total_amount), 0);
    expect(Number(both[0].half_amount)).toBeCloseTo(Number(both[0].total_amount) / 2, 0);
    await page.locator('#btnRemoveComputed-0').click();
    await expect(page.locator('#inputComputedName-1'), 'one computed row is left').toHaveCount(0);
    await expect(page.locator('#inputComputedName-0'), 'the second computed column moved up').toHaveValue('half_amount');
    await waitForAnswer(page);
    await g4RowsWhere(page, cmp, (r) => !('double_amount' in r[0]) && 'half_amount' in r[0], 'the removed column left the answer');

    // − removing the last computed column leaves the table's own columns only.
    await page.locator('#btnRemoveComputed-0').click();
    await expect(page.locator('#inputComputedName-0'), 'no computed row is left').toHaveCount(0);
    await waitForAnswer(page);
    await g4RowsWhere(page, cmp, (r) => !('half_amount' in r[0]) && 'total_amount' in r[0], 'only the table columns remain');
  });
});

test('(canvas mechanics) M47 Two dates of the dashboard around a condition, and days picked instead', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M47 Between two filters', async () => {
    const orders = frozenRows('orders');

    // Both ends of the range are days of the dashboard, far in the future, so the range holds no order.
    await addDashboardFilters(page, [
      { label: 'Since', asks: 'day', startsWith: '2099-01-01' },
      { label: 'Until', asks: 'day', startsWith: '2099-12-31' },
    ]);
    const id = await eNewVisualWidget(page, 'orders');
    await addVisualFilter(page, 0, 'order_ts', 'between');
    await bindVisualFilterToParam(page, 0, 'since');
    await bindVisualFilterToParam(page, 0, 'until', 'valueTo');
    await addAggregation(page, 0, 'COUNT', 'order_id');
    await waitForAnswer(page);
    const [from, to] = [page.locator('#inputFilterValue-0-against'), page.locator('#inputFilterValueTo-0-against')];
    await expect(from, 'the first day follows Since').toHaveText('Since');
    await expect(to, 'the last day follows Until').toHaveText('Until');
    await g4ScalarIs(page, id, 0, 'a range that starts in 2099 holds no order');

    // + a day picked instead of Since: the last day still follows Until.
    await page.locator('#inputFilterValue-0-free').click();
    await expect(from, 'it follows nothing any more').toHaveCount(0);
    await expect(to, 'the last day still follows Until').toHaveText('Until');
    await setConditionValue(page, 'inputFilterValue-0', '2000-01-01');
    await waitForAnswer(page);
    await g4ScalarIs(page, id, orders.length, 'from the picked day to Until holds every order');

    // + the last day picked too: now it decides.
    await page.locator('#inputFilterValueTo-0-free').click();
    await expect(to).toHaveCount(0);
    await setConditionValue(page, 'inputFilterValueTo-0', '2000-01-02');
    await waitForAnswer(page);
    await g4ScalarIs(page, id, 0, 'a range of two days in 2000 holds no order');

    // − a wide range counts every order again, and neither end follows a filter.
    await setConditionValue(page, 'inputFilterValueTo-0', '2099-12-31');
    await waitForAnswer(page);
    await g4ScalarIs(page, id, orders.length, 'a wide range holds every order');
    await expect(from).toHaveCount(0);
    await expect(to).toHaveCount(0);
  });
});

test('(canvas mechanics) M48 A number grouped in steps, and the width of the steps', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M48 Numeric steps', async () => {
    const amounts = frozenRows('orders').map((r) => Number(r.total_amount));
    /** What the steps of this width hold, as the frozen rows say it. */
    const stepsOf = (width: number): string => {
      const counts = new Map<number, number>();
      for (const amount of amounts) counts.set(Math.floor(amount / width) * width, (counts.get(Math.floor(amount / width) * width) ?? 0) + 1);
      return JSON.stringify([...counts].sort(([a], [b]) => a - b));
    };
    const drawn = (rows: Array<Record<string, unknown>>): string =>
      JSON.stringify(rows.map((r) => [Number(r.total_amount), Number(r.order_id_count)]).sort(([a], [b]) => a - b));

    // + grouped by an amount, orders fall into a handful of steps by themselves: nobody wants a group per cent.
    const id = await eNewVisualWidget(page, 'orders');
    await addGroupBy(page, 'total_amount');
    await addAggregation(page, 0, 'COUNT', 'order_id');
    await waitForAnswer(page);
    const width = page.locator('#inputGroupStep-total_amount');
    await expect(width, 'the width suits the range of the amounts').toHaveValue('10000');
    await g4RowsWhere(page, id, (r) => drawn(r) === stepsOf(10_000), 'every order is in the step its amount falls into');

    // + finer steps, by typing how wide.
    await width.fill('1000');
    await width.press('Enter');
    await waitForAnswer(page);
    await g4RowsWhere(page, id, (r) => drawn(r) === stepsOf(1_000), 'steps of a thousand');

    // − emptied, every amount is its own group, as many as a question that groups gives.
    await width.fill('');
    await width.press('Enter');
    await waitForAnswer(page);
    expect(new Set(amounts).size, 'there are more amounts than that').toBeGreaterThan(10_000);
    await g4RowsWhere(page, id, (r) => r.length === 10_000, 'a group per amount');

    // − a column that is no number has no steps.
    await addGroupBy(page, 'channel');
    await expect(page.locator('#inputGroupStep-channel')).toHaveCount(0);
  });
});

test('(canvas mechanics) M49 Pick a table or a cube, and a cube follows the filter of the dashboard', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M49 Pick and bind', async () => {
    const orders = frozenRows('orders');
    const products = frozenRows('products');
    const channels = new Set(orders.map((r) => r.channel)).size;

    await addDashboardFilters(page, [{ ...B_CHANNEL_FILTER, startsWith: 'web' }]);
    const id = await eNewVisualWidget(page, 'orders');

    // + the picker moves the widget to another table; its own rows are counted.
    await pickVisualTable(page, 'dash_demo.products');
    await expect(page.locator('#btnPickTableOrCube'), 'the picker names the table').toContainText('products');
    await addAggregation(page, 0, 'COUNT', 'product_id');
    await waitForAnswer(page);
    await g4ScalarIs(page, id, products.length, 'the products are counted');

    // + the picker moves the widget to a cube.
    await pickVisualCube(page, 'dd-sales');
    await expect(page.locator('#btnPickTableOrCube'), 'the picker names the cube').toContainText('Demo Sales');
    // + the dashboard has a filter made from the column behind the cube's Channel: the cube follows it by itself.
    await askCube(page, { dimensions: ['Channel'], measures: ['Revenue'] });
    await g4RowsWhere(page, id, (r) => r.length === 1, 'only the web channel');
    expect(await boundCubeMembers(page), 'the panel says which field follows it').toEqual(['Channel']);

    // − this widget need not follow it: every channel is in.
    await unbindCubeMember(page, 'Channel');
    expect(await boundCubeMembers(page), 'the row is gone').toEqual([]);
    await g4RowsWhere(page, id, (r) => r.length === channels, 'a row per channel');

    // + and it can again, told by hand.
    await bindCubeMember(page, { member: 'Channel', operator: 'equals', param: 'channel' });
    await g4RowsWhere(page, id, (r) => r.length === 1, 'only the web channel again');

    // + a filter made afterwards narrows the cube as it narrows the widgets on tables.
    const before = Number((await eWidgetRows(page, id))[0].Revenue);
    await addDashboardFilters(page, [{ label: 'Country', column: 'dash_demo.geo_cities.country', startsWith: 'Germany' }]);
    await g4RowsWhere(page, id, (r) => r.length === 1 && Number(r[0].Revenue) < before, 'the web orders of one country');

    // − a table is not a cube: picking one again names the table.
    await pickVisualTable(page, 'dash_demo.orders');
    await expect(page.locator('#btnPickTableOrCube')).toContainText('orders');
    await expect(page.locator('#btnPickTableOrCube')).not.toContainText('Demo Sales');
  });
});

test('(canvas mechanics) M50 value widget auto-summarize', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M50 Auto-summarize', async () => {
    const orders = frozenRows('orders');

    // + a value widget on a table with nothing summarized asks for a metric; one click counts the rows.
    const id = await eNewVisualWidget(page, 'orders');
    await switchToWidget(page, 'value');
    await expect(page.locator(`[id="btnAutoSummarize-${id}"]`), 'the widget asks for a metric').toBeVisible();
    await page.locator(`[id="btnAutoSummarize-${id}"]`).click();
    await expect(page.locator(`[id="btnAutoSummarize-${id}"]`), 'the prompt is gone').toHaveCount(0);
    await g4ScalarIs(page, id, orders.length, 'the row count of the orders is shown');
    await expect(page.locator('#selectAggFunc-0'), 'the metric is now an aggregation of the query').toHaveValue('COUNT');

    // − a value widget that already has an aggregation is not asked.
    const summed = await eNewVisualWidget(page, 'orders');
    await addAggregation(page, 0, 'COUNT', 'order_id');
    await switchToWidget(page, 'value');
    await g4ScalarIs(page, summed, orders.length, 'the chosen aggregation is shown');
    await expect(page.locator(`[id="btnAutoSummarize-${summed}"]`)).toHaveCount(0);
  });
});

test('(canvas mechanics) M51 Chart stacked bars and bubble size', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M51 Stacked and bubble', async (canvasId) => {
    const orders = frozenRows('orders');

    // + the bars of a count, split by a second name, stand on each other by themselves: together they are all orders of the channel.
    const bars = await eNewVisualWidget(page, 'orders');
    await addGroupBy(page, 'channel');
    await addGroupBy(page, 'status');
    await addAggregation(page, 0, 'COUNT', 'order_id');
    await waitForAnswer(page);
    await switchToWidget(page, 'chart');
    await setChartType(page, 'bar');
    await expect.poll(async () => (await g4ChartStack(page, bars)).stacked, { timeout: 15_000 }).toBe(true);
    expect((await g4ChartStack(page, bars)).series, 'one series per status').toBeGreaterThan(1);
    await expect(page.locator('#btnChartStacked-on'), 'the panel says so').toHaveAttribute('aria-pressed', 'true');

    // + Off draws them side by side, On puts them on each other again; the choice of a person is stored as theirs.
    for (const [choice, stacked] of [['off', false], ['on', true]] as const) {
      await setChart(page, { stacked: choice });
      await expect.poll(async () => (await g4ChartStack(page, bars)).stacked, { timeout: 15_000 }).toBe(stacked);
      const chosen = await eStoredWidgets(page, canvasId, (w) => w[0]?.displayConfig?.dslConfig?.stacked === stacked && !w[0].displayConfig._auto_chartStacked);
      expect(chosen[0].displayConfig.dslConfig.stacked).toBe(stacked);
    }

    // − with no second dimension there is nothing to stack, and no choice is offered.
    await openDataTab(page);
    await page.locator('#btnRemoveGroupBy-status').click();
    await waitForAnswer(page);
    await openDisplayTab(page);
    await expect(page.locator('#btnChartStacked-on')).toHaveCount(0);
    await expect(page.locator('#btnChartStacked-off')).toHaveCount(0);

    // − a bubble takes three numbers: two say where it stands, the third how large it is. With two it is not to be had.
    const bubbles = await eNewVisualWidget(page, 'orders');
    await addGroupBy(page, 'channel');
    await addAggregation(page, 0, 'SUM', 'total_amount');
    await addAggregation(page, 1, 'SUM', 'tax_amount');
    await waitForAnswer(page);
    await switchToWidget(page, 'chart');
    await openDisplayTab(page);
    await expect(page.locator('#btnChartType-bubble')).toHaveAttribute('aria-disabled', 'true');

    // + with three it is, and by itself the third is the size. The eye reads the area, so the radius goes with the root of the number.
    await openDataTab(page);
    await addAggregation(page, 2, 'SUM', 'shipping_fee');
    await waitForAnswer(page);
    await setChartType(page, 'bubble');
    const areLargeBy = async (field: string) => {
      const sums = g4SumBy(orders, 'channel', field);
      await expect
        .poll(async () => {
          const radii = await g4Radii(page, bubbles);
          const largest = Math.max(...radii);
          return radii.length === sums.length && radii.every((r, i) => Math.abs(r / largest - Math.sqrt(sums[i] / Math.max(...sums))) < 0.01);
        }, { message: `each bubble is as large as the ${field} of its channel`, timeout: 20_000, intervals: [500] })
        .toBe(true);
    };
    await areLargeBy('shipping_fee');

    // + another number as the size is stored and drawn, and so is the first one again.
    for (const field of ['tax_amount', 'shipping_fee']) {
      await setChart(page, { bubbleSize: `${field}_sum` });
      await areLargeBy(field);
      const stored = await eStoredWidgets(page, canvasId, (w) => w[1]?.displayConfig?.dslConfig?.bubbleSizeField === `${field}_sum`);
      expect(stored[1].displayConfig.dslConfig.bubbleSizeField).toBe(`${field}_sum`);
    }
  });
});

test('(canvas mechanics) M52 Sankey colour palette', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M52 Sankey palette', async (canvasId) => {
    const id = await eNewVisualWidget(page, 'orders');
    await addGroupBy(page, 'channel');
    await addGroupBy(page, 'status');
    await addAggregation(page, 0, 'COUNT', 'order_id');
    await waitForAnswer(page);
    await switchToWidget(page, 'sankey');
    await setSankeyConfig(page, { source: 'channel', target: 'status' });
    await expect.poll(() => g4SankeyColour(page, id), { timeout: 20_000 }).toBe('#509ee3');

    await openDisplayTab(page);
    const pick = (palette: string) => page.locator(`#btnSankeyPalette-${palette}`).click();

    // + warm, cool and mono change the colours the flows are drawn in, and are stored.
    for (const [palette, colour] of [['warm', '#d62728'], ['cool', '#1f77b4'], ['mono', '#64748b']] as const) {
      await pick(palette);
      await expect.poll(() => g4SankeyColour(page, id), { timeout: 15_000 }).toBe(colour);
      const stored = await eStoredWidgets(page, canvasId, (w) => w[0]?.displayConfig?.palette === palette);
      expect(stored[0].displayConfig.palette).toBe(palette);
    }

    // − Default restores the default colours.
    await pick('default');
    await expect.poll(() => g4SankeyColour(page, id), { timeout: 15_000 }).toBe('#509ee3');
    const stored = await eStoredWidgets(page, canvasId, (w) => w[0]?.type === 'sankey' && w[0]?.displayConfig?.palette === undefined);
    expect(stored[0].displayConfig.palette, 'the colours of the dashboard, nothing of its own').toBeUndefined();

    // + each name carries its number, and is on its own once the numbers are switched off.
    const web = pCount((o) => o.channel === 'web');
    const flow = page.locator(`[id="widgetSankey-${id}"] svg`);
    await expect(flow).toContainText(`Web${web.toLocaleString('en-US')}`);
    await (await reach(page, '#chkSankeyLabels')).uncheck();
    await expect(flow).not.toContainText(web.toLocaleString('en-US'));
    await expect(flow).toContainText('Web');

    // − a click on a name filters nothing until the author wants it to; + then it filters what stands beside it, as a slicer does.
    const kpi = await eNewVisualWidget(page, 'orders');
    await addAggregation(page, 0, 'COUNT', 'order_id');
    await waitForAnswer(page);
    await switchToWidget(page, 'value');
    await g4ScalarIs(page, kpi, pOrders.length, 'every order');
    const completed = flow.locator('.rb-sankey-name', { hasText: 'Completed' });
    await selectWidget(page, id);
    await completed.click();
    await expect(page.locator('#selectionBar')).toHaveCount(0);
    await openDisplayTab(page);
    await (await reach(page, '#chkSankeyClicksFilter')).check();
    await completed.click();
    await expect(page.locator('[id="btnRemoveSelection-status-completed"]')).toBeVisible({ timeout: 15_000 });
    await g4ScalarIs(page, kpi, pCount((o) => o.status === 'completed'), 'the completed orders, the name that was clicked');
  });
});

test('(canvas mechanics) M53 Auto pivot layout', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M53 Auto pivot layout', async (canvasId) => {
    const placed = (w: Array<Record<string, any>>) => {
      const d = w[0]?.displayConfig?.dslConfig ?? {};
      return (d.rows ?? []).length + (d.cols ?? []).length + (d.values ?? []).length;
    };

    // − once a question is asked a new pivot lays itself out, so nothing is left to put right.
    const id = await eNewVisualWidget(page, 'orders');
    await switchToWidget(page, 'pivot');
    await page.locator(`[id="btnAutoSummarize-${id}"]`).click();
    await eStoredWidgets(page, canvasId, (w) => placed(w) > 0);
    await expect(page.locator(`[id="btnFix-${id}"]`), 'a laid out pivot has nothing to put right').toHaveCount(0);

    // Empty every list, field by field.
    await openDisplayTab(page);
    for (let i = 0; i < 12; i++) {
      const out = page.locator('[id^="btnRemovePivotField-"]').first();
      if ((await out.count()) === 0) break;
      await out.click();
      await page.waitForTimeout(300);
    }
    await eStoredWidgets(page, canvasId, (w) => placed(w) === 0);

    // + with nothing placed the pivot says so, and one click lays it out.
    const button = page.locator(`[id="btnFix-${id}"]`);
    await expect(button, 'an empty pivot asks for a layout').toBeVisible();
    await button.click();
    await expect(button, 'the prompt is gone').toHaveCount(0);
    await eStoredWidgets(page, canvasId, (w) => placed(w) > 0);
    await expect(page.locator(`[id="widgetViz-${id}"]`), 'the pivot draws again').toBeVisible();
  });
});

test('(canvas mechanics) M54 Published pivot: renderer, aggregator, value field and sort order', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId = '';
  try {
    await withFreshCanvas(page, 'E2E mech M54 Pivot reader', async (canvasId) => {
      const { reportId: published, pivot } = await g5PublishPivot(page, canvasId);
      reportId = published;
      const counts = g5Counts();
      let p = await cReadPivot(pivot) as CPivotState;
      g5ExpectCells(p, counts, 'as published, orders per status and channel');
      expect(p.state.rowOrder, 'the order it was given').toBe('key_a_to_z');

      // + the type: Table → Table Row Heatmap (the label in the id is the label with its spaces made "_").
      await page.locator('[id$="btnPivotRenderer"]').click();
      const heatmap = g5Token('Table Row Heatmap');
      await page.locator(`[id$="btnPivotRenderer-${heatmap}"]`).click();
      p = await cWaitPivot(pivot, (x) => x.state.type === 'rowHeatmap', 'the reader changed the type');
      // − a type only paints: the numbers do not move.
      g5ExpectCells(p, counts, 'after the type change');
      expect(cSame(p.rowKeys, g5Statuses)).toBe(true);

      // + the value field: Sum needs one. Choosing Sum alone has none yet…
      await page.locator('[id$="btnPivotAggregator"]').click();
      await page.locator(`[id$="btnPivotAggregator-${g5Token('Sum')}"]`).click();
      p = await cWaitPivot(pivot, (x) => x.state.aggregation === 'sum', 'the reader changed the aggregation to sum');
      // − …so the orders go on being counted: no cell is empty, and none says a sum it does not have.
      p = await cWaitPivot(pivot, (x) => x.state.aggregation === 'sum' && g5CellsMatch(x, counts), 'without a number to sum the orders are counted');
      expect(p.state.values, 'Sum has no value field until one is picked').toEqual([]);
      await expect(page.locator('[id$="btnPivotVal-0"]'), 'the picker shows it is empty').toContainText('(select)');

      // + picking total_amount sums it per cell: the seeded rows' sums.
      await page.locator('[id$="btnPivotVal-0"]').click();
      await page.locator(`[id$="btnPivotVal-0-${g5Token('total_amount')}"]`).click();
      p = await cWaitPivot(pivot, (x) => x.state.values.join() === 'total_amount' && g5CellsMatch(x, g5Sums()), 'the reader picked total_amount and the server summed it');
      g5ExpectCells(p, g5Sums(), 'total_amount summed per status and channel');
      await expect(page.locator('[id$="btnPivotVal-0"]')).toContainText('Total amount');

      // + back to Count: the picker goes away (Count takes no field) and the counts are back.
      await page.locator('[id$="btnPivotAggregator"]').click();
      await page.locator(`[id$="btnPivotAggregator-${g5Token('Count')}"]`).click();
      p = await cWaitPivot(pivot, (x) => x.state.aggregation === 'count' && g5CellsMatch(x, counts), 'Count again and the server counted');
      await expect(page.locator('[id$="btnPivotVal-0"]'), 'Count takes no value field').toHaveCount(0);
      g5ExpectCells(p, counts, 'counted again');

      // + the row sort cycles key → value ascending → value descending → key; the cells never change.
      const statusTotals = g5Totals('status');
      await page.locator('[id$="btnPivotRowOrder"]').click();
      p = await cWaitPivot(pivot, (x) => x.state.rowOrder === 'value_a_to_z' && g5CellsMatch(x, counts), 'rows by value, ascending');
      expect(g5NonDecreasing(p.rowKeys, statusTotals), `rows ordered by their order count: ${p.rowKeys}`).toBe(true);
      await page.locator('[id$="btnPivotRowOrder"]').click();
      p = await cWaitPivot(pivot, (x) => x.state.rowOrder === 'value_z_to_a' && g5CellsMatch(x, counts), 'rows by value, descending');
      expect(g5NonDecreasing(p.rowKeys, statusTotals, true), `rows ordered by their order count, descending: ${p.rowKeys}`).toBe(true);
      await page.locator('[id$="btnPivotRowOrder"]').click();
      p = await cWaitPivot(pivot, (x) => x.state.rowOrder === 'key_a_to_z' && g5CellsMatch(x, counts), 'rows by key again');
      expect(p.rowKeys, 'back to A→Z').toEqual(g5Statuses);
      // − sorting the rows leaves the columns where they were, and the numbers alone.
      expect(p.colKeys).toEqual(g5Channels);
      g5ExpectCells(p, counts, 'after sorting the rows');

      // + the column sort is its own cycle.
      const channelTotals = g5Totals('channel');
      await page.locator('[id$="btnPivotColOrder"]').click();
      p = await cWaitPivot(pivot, (x) => x.state.colOrder === 'value_a_to_z' && g5CellsMatch(x, counts), 'columns by value, ascending');
      expect(g5NonDecreasing(p.colKeys, channelTotals), `columns ordered by their order count: ${p.colKeys}`).toBe(true);
      await page.locator('[id$="btnPivotColOrder"]').click();
      p = await cWaitPivot(pivot, (x) => x.state.colOrder === 'value_z_to_a' && g5CellsMatch(x, counts), 'columns by value, descending');
      expect(g5NonDecreasing(p.colKeys, channelTotals, true), `columns descending: ${p.colKeys}`).toBe(true);
      // − and the rows stayed A→Z while the columns moved.
      expect(p.rowKeys).toEqual(g5Statuses);
      g5ExpectCells(p, counts, 'after sorting the columns');
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

test('(canvas mechanics) M55 Published pivot: filter a field\'s values', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId = '';
  try {
    await withFreshCanvas(page, 'E2E mech M55 Pivot filter', async (canvasId) => {
      const { reportId: published, pivot } = await g5PublishPivot(page, canvasId);
      reportId = published;
      const valueBtn = (v: string) => page.locator(`[id$="btnPivotFilterValue-status-${g5Token(v)}"]`);
      const onlyBtn = (v: string) => page.locator(`[id$="btnPivotFilterOnly-status-${g5Token(v)}"]`);
      const first = g5Statuses[0];

      // + the filter pops up for the field, listing every status.
      await expect(page.locator('[id$="dlgPivotFilter-status"]'), 'closed until asked').toHaveCount(0);
      await page.locator('[id$="btnPivotFilter-status"]').click();
      await expect(page.locator('[id$="dlgPivotFilter-status"]')).toBeVisible();
      for (const s of g5Statuses) await expect(valueBtn(s), `${s} is listed`).toBeVisible();

      // + unticking one value drops its row, and only its row.
      await valueBtn(first).click();
      let p = await cWaitPivot(pivot, (x) => !x.rowKeys.includes(first), `${first} left the pivot`);
      const rest = g5Statuses.filter((s) => s !== first);
      expect(p.rowKeys).toEqual(rest);
      // − the other rows keep their counts.
      g5ExpectCells(p, g5Counts(rest), `without ${first}`);
      await valueBtn(first).click();
      p = await cWaitPivot(pivot, (x) => cSame(x.rowKeys, g5Statuses), `${first} is back`);

      // + the search narrows the list to the values that contain the text.
      const term = first.toLowerCase();
      const matching = g5Statuses.filter((s) => s.toLowerCase().includes(term));
      expect(matching.length, 'the seeded statuses allow a search that keeps some and drops some').toBeLessThan(g5Statuses.length);
      await page.locator('[id$="txtPivotFilterSearch-status"]').fill(term);
      for (const s of g5Statuses) await expect(valueBtn(s), `${s} ${matching.includes(s) ? 'matches' : 'does not match'} "${term}"`).toHaveCount(matching.includes(s) ? 1 : 0);

      // + Deselect All takes out the listed (matching) values only.
      await page.locator('[id$="btnPivotFilterDeselectAll-status"]').click();
      const unmatched = g5Statuses.filter((s) => !matching.includes(s));
      p = await cWaitPivot(pivot, (x) => cSame(x.rowKeys, unmatched), 'the matching values are out');
      g5ExpectCells(p, g5Counts(unmatched), 'only the values that were not searched for remain');

      // + Select All brings every value back (it clears the whole filter; see FINDINGS).
      await page.locator('[id$="btnPivotFilterSelectAll-status"]').click();
      p = await cWaitPivot(pivot, (x) => cSame(x.rowKeys, g5Statuses), 'every status is back');
      g5ExpectCells(p, g5Counts(), 'all orders again');

      // + with the search cleared, Deselect All takes out everything: nothing is left to count.
      await page.locator('[id$="txtPivotFilterSearch-status"]').fill('');
      await page.locator('[id$="btnPivotFilterDeselectAll-status"]').click();
      p = await cWaitPivot(pivot, (x) => x.rowKeys.length === 0, 'with every status unticked no row is left');
      expect(Object.values(p.cells).reduce((a, b) => a + b, 0), 'and no order is counted').toBe(0);
      await page.locator('[id$="btnPivotFilterSelectAll-status"]').click();
      await cWaitPivot(pivot, (x) => cSame(x.rowKeys, g5Statuses), 'Select All restores them');

      // + "only" keeps exactly one value, the way the seeded rows count it.
      const only = g5Statuses[g5Statuses.length - 1];
      // the "only" link shows while the pointer is over its value, so the reader points at the value first
      await valueBtn(only).hover();
      await onlyBtn(only).click();
      p = await cWaitPivot(pivot, (x) => cSame(x.rowKeys, [only]), `only ${only} is left`);
      g5ExpectCells(p, g5Counts([only]), `${only} per channel`);
      // − "only" must not also toggle the value it sits on: the value stays ticked, the rest are unticked.
      await expect(valueBtn(only)).toHaveClass(/selected/);
      for (const s of g5Statuses.filter((v) => v !== only)) await expect(valueBtn(s), `${s} is unticked`).not.toHaveClass(/selected/);

      // + closing the box keeps the filter (closing is not resetting).
      await page.locator('[id$="btnClosePivotFilter-status"]').click();
      await expect(page.locator('[id$="dlgPivotFilter-status"]')).toHaveCount(0);
      p = await cReadPivot(pivot) as CPivotState;
      expect(p.rowKeys, 'the filter outlives the box').toEqual([only]);

      // + the filter's mark is on the field, and reopening shows the same ticks.
      await page.locator('[id$="btnPivotFilter-status"]').click();
      await expect(valueBtn(only)).toHaveClass(/selected/);
      await page.locator('[id$="btnPivotFilterSelectAll-status"]').click();
      await cWaitPivot(pivot, (x) => cSame(x.rowKeys, g5Statuses), 'Select All clears the filter');
      await page.locator('[id$="btnClosePivotFilter-status"]').click();
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

test('(canvas mechanics) M56 A slicer filters every widget built on its table', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M56 Slicer', async () => {
    // The widgets first, while there is no slicer yet: a KPI and a bar chart built in the Visual tab,
    // and two pasted-SQL tables - one whose result carries the slicers' own columns and one that
    // carries neither. Each answers for the whole table here, which is what the slicers then change.
    const kpi = await eNewVisualWidget(page, 'orders');
    await addAggregation(page, 0, 'COUNT', 'order_id');
    await waitForAnswer(page);
    await switchToWidget(page, 'value');
    await g4ScalarIs(page, kpi, pOrders.length, 'the KPI counts every order');

    const chart = await eNewVisualWidget(page, 'orders');
    await addAggregation(page, 0, 'COUNT', 'order_id');
    await addGroupBy(page, 'channel');
    await waitForAnswer(page);
    await switchToWidget(page, 'chart');
    await setChartType(page, 'bar');
    await cWaitChart(page, chart, (s) => cSame([...new Set(s.labels)], pChannels), 'a bar per channel');
    expect(await pChartCounts(page, chart), 'the bars are the seeded orders per channel')
      .toEqual(pPerChannel());

    const sqlWithColumns = await fAddTabulator(page,
      'SELECT channel, device, COUNT(*) AS n FROM dash_demo.orders GROUP BY channel, device');
    await pWaitRows(page, sqlWithColumns, (rows) => rows.length === pPairs.length,
      'the pasted query answers a row per channel and device');

    const sqlBlind = await fAddTabulator(page, 'SELECT COUNT(*) AS n FROM dash_demo.orders');
    await g4ScalarIs(page, sqlBlind, pOrders.length, 'the pasted count counts every order');

    // Two slicers on two fields of the same table. A slicer is added like any other element and reads
    // a table like any other widget.
    const channelSlicer = await addSlicer(page, 'dash_demo.orders', 'channel');
    const deviceSlicer = await addSlicer(page, 'dash_demo.orders', 'device');
    await expect(pValue(page, channelSlicer, 'web'), 'the slicer lists the values of its field').toBeVisible();

    // − a slicer with nothing picked is not a filter: every widget still answers for the whole table.
    await g4ScalarIs(page, kpi, pOrders.length, 'with nothing picked the KPI is unchanged');
    await g4ScalarIs(page, sqlBlind, pOrders.length, 'and so is the pasted count');
    await cWaitChart(page, chart, (s) => cSame([...new Set(s.labels)], pChannels), 'and every bar is still there');

    // + a value picked in the channel slicer filters every widget the slicer reaches - the Visual KPI,
    //   the Visual chart and the pasted query whose result has that column - to the seeded rows.
    await pClick(page, channelSlicer, 'web');
    const web = (r: Record<string, string>) => r.channel === 'web';
    await g4ScalarIs(page, kpi, pCount(web), 'the KPI counts the web orders');
    await cWaitChart(page, chart, (s) => cSame([...new Set(s.labels)], ['web']), 'one bar is left');
    expect(await pChartCounts(page, chart), 'and it is as high as the web orders are many')
      .toEqual(pPerChannel(web));
    await pWaitRows(page, sqlWithColumns,
      (rows) => rows.length === pDevicesOf('web').length && rows.every((r) => String(r.channel) === 'web'),
      'the pasted query keeps its web rows only');

    // − the pasted query whose result has neither column is NOT filtered - a condition on a column
    //   that is not there would fail the whole query - and the widget says so itself.
    await g4ScalarIs(page, sqlBlind, pOrders.length, 'the count a slicer cannot reach still counts every order');
    await expect(pNotFiltered(page, sqlBlind), 'it names the fields that do not reach it')
      .toHaveText('not filtered by channel, device');
    for (const reached of [kpi, chart, sqlWithColumns]) {
      await expect(pNotFiltered(page, reached), 'a widget the slicers do reach says nothing').toHaveCount(0);
    }

    // + a second field ANDs with the first: one pair of values, one row, its own count.
    await pClick(page, deviceSlicer, 'mobile');
    const webMobile = (r: Record<string, string>) => r.channel === 'web' && r.device === 'mobile';
    await g4ScalarIs(page, kpi, pCount(webMobile), 'the KPI counts the web orders on a phone');
    await pWaitRows(page, sqlWithColumns,
      (rows) => rows.length === 1 && String(rows[0].channel) === 'web' && String(rows[0].device) === 'mobile'
        && Number(rows[0].n) === pCount(webMobile),
      'the pasted query is down to that one pair');

    // + Clear all drops every pick at once, and every widget answers for the whole table again.
    await page.locator('#btnClearSelections').click();
    await g4ScalarIs(page, kpi, pOrders.length, 'Clear all brings every order back');
    await cWaitChart(page, chart, (s) => cSame([...new Set(s.labels)], pChannels), 'and every bar');
    await pWaitRows(page, sqlWithColumns, (rows) => rows.length === pPairs.length, 'and every pair');
    await expect(page.locator('#btnClearSelections'), 'with nothing picked there is nothing to clear')
      .toHaveCount(0);

    // + the grey-outs: mobile_app orders only ever ship on a phone, so with mobile_app picked the
    //   other devices are the values that would answer no row at all, and the slicer dims them.
    await pClick(page, channelSlicer, 'mobile_app');
    for (const device of pDevicesOf('mobile_app')) {
      await expect(pValue(page, deviceSlicer, device), `a mobile_app order can ship on a ${device}`)
        .toHaveAttribute('data-state', 'associated', { timeout: 30_000 });
    }
    for (const device of pDevices.filter((d) => !pDevicesOf('mobile_app').includes(d))) {
      await expect(pValue(page, deviceSlicer, device), `no mobile_app order ships on a ${device}`)
        .toHaveAttribute('data-state', 'excluded', { timeout: 30_000 });
    }
    // − a pick does NOT dim the slicer it was made in: a slicer's values are a list, and a second pick
    //   is OR-ed into it, so every other value of that field stays live.
    await expect(pValue(page, channelSlicer, 'mobile_app'), 'the picked value shows as picked')
      .toHaveAttribute('data-state', 'selected');
    await expect(pValue(page, channelSlicer, 'web'), 'and its neighbour is still worth picking')
      .toHaveAttribute('data-state', 'associated');

    // + two values of one slicer are counted together, not against each other.
    await pClick(page, channelSlicer, 'web');
    await g4ScalarIs(page, kpi, pCount((r) => r.channel === 'mobile_app' || r.channel === 'web'),
      'the KPI counts the mobile_app orders and the web orders');
    await cWaitChart(page, chart, (s) => cSame([...new Set(s.labels)], ['mobile_app', 'web']), 'two bars are left');
  });
});

test('(canvas mechanics) M57 The same slicers on the published dashboard, and a locked link only narrows', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;
  let readerContext: BrowserContext | undefined;

  try {
    await withFreshCanvas(page, 'E2E mech M57 Published slicer', async (canvasId) => {
      // The same dashboard as M56, with the two things a published page adds: a filter bar, so a
      // share link has something to lock, and a pasted query that uses it. The query's result
      // carries both slicer fields, so both slicers reach it - and the filter bar's own condition sits
      // on its own line, so "All channels" (the default) counts every order.
      await addDashboardFilters(page, [B_CHANNEL_FILTER]);

      const kpi = await eNewVisualWidget(page, 'orders');
      await addAggregation(page, 0, 'COUNT', 'order_id');
      await waitForAnswer(page);
      await switchToWidget(page, 'value');
      await g4ScalarIs(page, kpi, pOrders.length, 'the KPI counts every order');

      const table = await fAddTabulator(page,
        'SELECT channel, device, COUNT(*) AS n FROM dash_demo.orders\nWHERE channel = ${channel}\nGROUP BY channel, device');
      await pWaitRows(page, table, (rows) => rows.length === pPairs.length,
        'the pasted query answers a row per channel and device');

      const channelSlicer = await addSlicer(page, 'dash_demo.orders', 'channel');
      const deviceSlicer = await addSlicer(page, 'dash_demo.orders', 'device');
      await expect(pValue(page, channelSlicer, 'web'), 'the slicer lists the values of its field').toBeVisible();
      await expect(pValue(page, deviceSlicer, 'mobile'), 'and so does the second one').toBeVisible();

      // The names the published dashboard calls these widgets, which is how a reader's page is read.
      // A slicer is named after the field it filters by, and that name exists once the autosave has
      // landed the field: read a moment too early, a slicer answers under `slicer_<its id>` and
      // nothing on the published page is found by it.
      let ids: Record<string, string[]> = {};
      await expect
        .poll(async () => {
          ids = await getCanvasComponentIds(page, canvasId);
          return (ids['slicer'] ?? []).join(',');
        }, { message: 'the saved canvas names both slicers after their fields', timeout: 30_000, intervals: [1_000] })
        .toMatch(/^slicer_channel_[^,]+,slicer_device_[^,]+$/);
      const pubKpi = ids.value[0];
      const pubTable = ids.tabulator[0];
      const pubChannelSlicer = ids['slicer'][0];
      const pubDeviceSlicer = ids['slicer'][1];

      const published = await publishDashboard(page);
      reportId = published.reportId;

      // The share link is made while the author is still on the canvas: locked to one channel, so
      // the reader below meets a dashboard whose filter bar cannot be moved.
      await page.locator('#btnShareDashboard').click();
      await page.locator('#shareDialog').waitFor({ state: 'visible', timeout: 10_000 });
      await page.locator('#shareLockParam-channel').check();
      const lockValue = page.locator('#shareLockValue-channel');
      await lockValue.waitFor({ state: 'visible', timeout: 10_000 });
      await lockValue.locator('#channel').selectOption(B_CHANNEL);
      await page.locator('#btnCreateShareLink').click();
      await page.locator('#shareNewUrl').waitFor({ state: 'visible', timeout: 15_000 });
      const shareUrl = await page.locator('#shareNewUrl').inputValue();
      await page.locator('#btnShareClose').click();

      // ── The same clicks, on the published page ───────────────────────────
      await openPublished(page, reportId);
      await expect(pValue(page, pubChannelSlicer, 'web'), 'the published slicer lists its own values')
        .toBeVisible({ timeout: 60_000 });

      // − nothing picked is not a filter here either.
      await pPublishedNumberIs(page, pubKpi, pOrders.length, 'the published KPI counts every order');
      await pWaitCells(page, pubTable, (cells) => cells.length === pPairs.length,
        'and the published query answers a row per channel and device');
      await expect(page.locator('#selectionBar'), 'with nothing picked there is nothing to show')
        .toHaveCount(0);

      // + one value picked: the same numbers the canvas gave for the same click.
      await pClick(page, pubChannelSlicer, 'web');
      await pPublishedNumberIs(page, pubKpi, pCount((r) => r.channel === 'web'),
        'the published KPI counts the web orders');
      await pWaitCells(page, pubTable,
        (cells) => cells.length === pDevicesOf('web').length && cells.every((row) => row[0] === asWritten('web')),
        'and the published query keeps its web rows only');
      await expect(page.locator('#selectionBar'), 'the chips bar says what is picked').toBeVisible();
      await expect(page.locator(`[id="btnRemoveSelection-channel-web"]`), 'one chip, for that one pick')
        .toBeVisible();

      // + a second field ANDs with the first, on the published page as on the canvas.
      await pClick(page, pubDeviceSlicer, 'mobile');
      const webMobile = (r: Record<string, string>) => r.channel === 'web' && r.device === 'mobile';
      await pPublishedNumberIs(page, pubKpi, pCount(webMobile), 'the KPI counts the web orders on a phone');
      await pWaitCells(page, pubTable,
        (cells) => cells.length === 1 && cells[0][0] === asWritten('web') && cells[0][1] === asWritten('mobile')
          && bDigits(cells[0][2]) === String(pCount(webMobile)),
        'and the query is down to that one pair');

      // + Clear all drops both picks, and the dashboard answers for everything again.
      await page.locator('#btnClearSelections').click();
      await pPublishedNumberIs(page, pubKpi, pOrders.length, 'Clear all brings every order back');
      await pWaitCells(page, pubTable, (cells) => cells.length === pPairs.length, 'and every pair');
      await expect(page.locator('#selectionBar'), 'and the chips bar goes with the picks')
        .toHaveCount(0);

      // + the grey-outs, which a published slicer reads off its own list, narrowed by the
      //   other slicers' picks: a mobile_app order only ever ships on a phone, so with
      //   mobile_app picked the other devices are the values that would answer no row.
      await pClick(page, pubChannelSlicer, 'mobile_app');
      for (const device of pDevicesOf('mobile_app')) {
        await expect(pValue(page, pubDeviceSlicer, device), `a mobile_app order can ship on a ${device}`)
          .toHaveAttribute('data-state', 'associated', { timeout: 60_000 });
      }
      for (const device of pDevices.filter((d) => !pDevicesOf('mobile_app').includes(d))) {
        await expect(pValue(page, pubDeviceSlicer, device), `no mobile_app order ships on a ${device}`)
          .toHaveAttribute('data-state', 'excluded', { timeout: 60_000 });
      }
      // − and a slicer's own pick leaves its own list alone: its neighbour is still worth picking.
      await expect(pValue(page, pubChannelSlicer, 'web'), 'the other channels stay live')
        .toHaveAttribute('data-state', 'associated');

      // ── A share link with a locked filter-bar value: a pick only narrows ──
      readerContext = await page.context().browser()!.newContext();
      const reader = await readerContext.newPage();
      await reader.goto(shareUrl, { waitUntil: 'networkidle', timeout: 60_000 });
      await expect(reader.locator('#publishedDashboard'), 'the link opens the dashboard with no sign-in')
        .toBeVisible({ timeout: 60_000 });
      await expect(reader.locator('#channel'), 'the locked control cannot be changed')
        .toBeDisabled({ timeout: 30_000 });

      // The lock is what the reader starts from: the one channel it fixed.
      const lockedRows = (cells: string[][]) =>
        cells.length > 0 && cells.every((row) => row[0] === asWritten(B_CHANNEL));
      await pWaitCells(reader, pubTable, lockedRows, 'the locked link answers for its own channel only');

      // + a slicer pick of the locked value changes nothing: it narrows to what is already there.
      await pClick(reader, pubChannelSlicer, B_CHANNEL);
      await pWaitCells(reader, pubTable,
        (cells) => lockedRows(cells) && cells.length === pDevicesOf(B_CHANNEL).length,
        'picking the locked channel leaves the same rows');

      // − a slicer pick of ANOTHER value cannot widen past the lock: it narrows to nothing.
      await pClick(reader, pubChannelSlicer, B_CHANNEL);
      await pClick(reader, pubChannelSlicer, 'web');
      await pWaitCells(reader, pubTable, (cells) => cells.length === 0,
        'a slicer cannot reach rows the link locked away');
      await expect(reader.locator(`[id="btnRemoveSelection-channel-web"]`), 'the pick itself was taken')
        .toBeVisible();

      // + and a device pick narrows inside the lock, as a slicer should.
      await reader.locator('#btnClearSelections').click();
      await pClick(reader, pubDeviceSlicer, pDevicesOf(B_CHANNEL)[0]);
      await pWaitCells(reader, pubTable,
        (cells) => cells.length === 1 && cells[0][0] === asWritten(B_CHANNEL)
          && cells[0][1] === asWritten(pDevicesOf(B_CHANNEL)[0]),
        'the one pair the lock and the pick leave');
    });
  } finally {
    if (readerContext) await readerContext.close();
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

test('(canvas mechanics) M58 Clicks that filter the dashboard, in the Canvas and published', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;

  try {
    await withFreshCanvas(page, 'E2E mech M58 Cross-filter', async (canvasId) => {
      // A KPI and a pasted-SQL table to be filtered, and the bar chart whose clicks will do the
      // filtering. The chart is built last, so it is the widget the Display tab configures - and
      // there is no slicer anywhere on this dashboard: a click is the only way to select here.
      const kpi = await eNewVisualWidget(page, 'orders');
      await addAggregation(page, 0, 'COUNT', 'order_id');
      await waitForAnswer(page);
      await switchToWidget(page, 'value');
      await g4ScalarIs(page, kpi, pOrders.length, 'the KPI counts every order');

      const table = await fAddTabulator(page,
        'SELECT channel, device, COUNT(*) AS n FROM dash_demo.orders GROUP BY channel, device');
      await pWaitRows(page, table, (rows) => rows.length === pPairs.length,
        'the pasted query answers a row per channel and device');

      const chart = await eNewVisualWidget(page, 'orders');
      await addAggregation(page, 0, 'COUNT', 'order_id');
      await addGroupBy(page, 'channel');
      await waitForAnswer(page);
      await switchToWidget(page, 'chart');
      await setChartType(page, 'bar');
      await cWaitChart(page, chart, (s) => cSame([...new Set(s.labels)], pChannels), 'a bar per channel');

      // - with the box unticked a click selects nothing and nothing moves, so no dashboard made
      //   before this existed starts filtering by itself: it opens the rows behind the bar (#21).
      await pClickBar(cViz(page, chart), 'web');
      await expect(page.locator('#widgetDrillModal'), 'an unticked chart opens the rows behind its bar')
        .toBeVisible();
      await expect(page.locator('#selectionBar'), 'an unticked chart selects nothing').toHaveCount(0);
      await g4ScalarIs(page, kpi, pOrders.length, 'and the KPI still counts every order');

      // + ticked, the rows still open over the bars are put away, and the same click selects the
      //   value its bar stands for, and every widget on the table answers for it - the chart itself
      //   excepted, because a widget is not filtered by the field its own clicks select. That is
      //   also what leaves a bar to click again.
      await setClicksFilter(page, 'chart', true);
      await expect(page.locator('#widgetDrillModal'), 'ticking the box closes the rows that were open')
        .toHaveCount(0);
      await pClickBar(cViz(page, chart), 'web');
      const web = (r: Record<string, string>) => r.channel === 'web';
      await g4ScalarIs(page, kpi, pCount(web), 'the KPI counts the web orders');
      await pWaitRows(page, table,
        (rows) => rows.length === pDevicesOf('web').length && rows.every((r) => String(r.channel) === 'web'),
        'the pasted query keeps its web rows only');
      await expect(page.locator('#selectionBar'), 'the chips bar shows a pick with no slicer on the page')
        .toBeVisible();
      await expect(page.locator('[id="btnRemoveSelection-channel-web"]'), 'one chip, for that one click')
        .toBeVisible();
      await cWaitChart(page, chart, (s) => cSame([...new Set(s.labels)], pChannels),
        'the chart that was clicked keeps every bar');

      // + a second click on the same bar takes the selection back, and the dashboard is as it was.
      await pClickBar(cViz(page, chart), 'web');
      await g4ScalarIs(page, kpi, pOrders.length, 'clicking again brings every order back');
      await pWaitRows(page, table, (rows) => rows.length === pPairs.length, 'and every pair');
      await expect(page.locator('#selectionBar'), 'and there is nothing left to show').toHaveCount(0);

      // -- the same two clicks, on the published page -----------------------
      // The names the published dashboard calls these widgets by, read once the autosave landed.
      let ids: Record<string, string[]> = {};
      await expect
        .poll(async () => {
          ids = await getCanvasComponentIds(page, canvasId);
          return (ids.value ?? []).length === 1 && (ids.tabulator ?? []).length === 1
            && (ids.chart ?? []).length === 1;
        }, { message: 'the saved canvas names all three widgets', timeout: 30_000, intervals: [1_000] })
        .toBe(true);
      const pubKpi = ids.value[0];
      const pubTable = ids.tabulator[0];
      const pubChart = ids.chart[0];

      const published = await publishDashboard(page);
      reportId = published.reportId;
      await openPublished(page, reportId);
      // Looked up again on every click: each selection replaces the tiles with copies of themselves.
      const pubChartEl = () => page.locator(`[id="widgetChart-${pubChart}"]`);

      await pPublishedNumberIs(page, pubKpi, pOrders.length, 'the published KPI counts every order');
      await pWaitCells(page, pubTable, (cells) => cells.length === pPairs.length,
        'and the published query answers a row per channel and device');
      await expect(page.locator('#selectionBar'), 'nothing is clicked yet').toHaveCount(0);

      // + the published chart was told to filter by its own config file, and nothing else: one
      //   click gives the same numbers the canvas gave for the same click.
      await pClickBar(pubChartEl(), 'web');
      await pPublishedNumberIs(page, pubKpi, pCount(web), 'the published KPI counts the web orders');
      await pWaitCells(page, pubTable,
        (cells) => cells.length === pDevicesOf('web').length && cells.every((row) => row[0] === asWritten('web')),
        'and the published query keeps its web rows only');
      await expect(page.locator('#selectionBar'), 'the chips bar says what was clicked').toBeVisible();
      await expect(page.locator('[id="btnRemoveSelection-channel-web"]'), 'one chip here too')
        .toBeVisible();

      // + and clicking the same bar again restores the published dashboard, as it does the canvas.
      await pClickBar(pubChartEl(), 'web');
      await pPublishedNumberIs(page, pubKpi, pOrders.length, 'a second click brings every order back');
      await pWaitCells(page, pubTable, (cells) => cells.length === pPairs.length, 'and every pair');
      await expect(page.locator('#selectionBar'), 'and the chips bar goes with the click')
        .toHaveCount(0);
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

/**
 * What a signed-out visitor gets for a share link: 200 while it opens the dashboard, 404 once the
 * link has been revoked or the dashboard taken down - `DashboardController.viewDashboard` answers
 * the same page for both, which is the point: a link that was taken back says nothing about what
 * it held. A context of its own, because the author's own session would answer 200 either way.
 */
async function shareLinkStatus(page: Page, shareUrl: string): Promise<number> {
  const probe = await page.context().browser()!.newContext();
  try {
    return (await probe.request.get(shareUrl)).status();
  } finally {
    await probe.close();
  }
}

/** A canvas with one KPI on it: the least a dashboard can be published from. */
async function oneKpiCanvas(page: Page, name: string): Promise<string> {
  await createFreshCanvas(page, CANVAS_LIST_URL, name);
  await selectConnectionByCode(page, DASH_DEMO_CONNECTION);
  const canvasId = canvasIdOf(page);
  const kpi = await eNewVisualWidget(page, 'orders');
  await addAggregation(page, 0, 'COUNT', 'order_id');
  await waitForAnswer(page);
  await switchToWidget(page, 'value');
  await g4ScalarIs(page, kpi, pOrders.length, 'the KPI counts every order');
  return canvasId;
}

/** Make a plain share link for the dashboard the toolbar is showing, and hand back its URL. */
async function createPlainShareLink(page: Page): Promise<string> {
  await page.locator('#btnShareDashboard').click();
  await page.locator('#shareDialog').waitFor({ state: 'visible', timeout: 10_000 });
  await page.locator('#btnCreateShareLink').click();
  await page.locator('#shareNewUrl').waitFor({ state: 'visible', timeout: 15_000 });
  const url = await page.locator('#shareNewUrl').inputValue();
  await page.locator('#btnShareClose').click();
  return url;
}

test('(canvas mechanics) M59 Deleting a canvas says what goes with it, and Unpublish takes a dashboard back', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let keptReportId: string | undefined;

  try {
    // ── Keep the published dashboard ──────────────────────────────────────
    // A canvas, published, with one share link open on it.
    const keepCanvas = await oneKpiCanvas(page, 'E2E mech M59 Keep published');
    const kept = await publishDashboard(page);
    keptReportId = kept.reportId;
    const keptLink = await createPlainShareLink(page);
    expect(await shareLinkStatus(page, keptLink), 'the link opens the dashboard it was made for')
      .toBe(200);

    // The dialog says what goes with the canvas - it used to delete the dashboard in silence -
    // and the checkbox is what the sentence changes with.
    await page.goto(CANVAS_LIST_URL);
    await page.waitForLoadState('networkidle');
    await page.locator(`[id="canvasCard-${keepCanvas}"]`).hover();
    await page.locator(`[id="btnDeleteCanvas-${keepCanvas}"]`).click();
    const said = page.locator('#txtDeleteCanvasPublished');
    await expect(said, 'the dialog names the dashboard and the link').toContainText(
      `/dashboard/${keptReportId}`);
    await expect(said, 'and says they go too').toContainText('its 1 share link are deleted too');
    await page.locator('#chkKeepPublished').check();
    await expect(said, 'ticked, the same sentence says they stay')
      .toContainText('its 1 share link keep answering');
    await page.locator('#btnConfirmDeleteCanvas').click();
    await page.waitForTimeout(1_500);

    await expect(page.locator(`[id="canvasCard-${keepCanvas}"]`), 'the canvas is gone')
      .toHaveCount(0);
    expect(await shareLinkStatus(page, keptLink), 'and the link it published still answers')
      .toBe(200);

    // ── Unpublish, then delete with everything ────────────────────────────
    const canvas = await oneKpiCanvas(page, 'E2E mech M59 Unpublish');
    const first = await publishDashboard(page);
    const firstLink = await createPlainShareLink(page);
    expect(await shareLinkStatus(page, firstLink), 'that link answers too').toBe(200);

    // Unpublish names the same facts, and takes the dashboard and its links away.
    await page.locator('#btnUnpublishDashboard').click();
    await expect(page.locator('#txtUnpublishConsequences'), 'it says what stops answering')
      .toContainText(`/dashboard/${first.reportId}`);
    await expect(page.locator('#txtUnpublishConsequences'), 'the link among it')
      .toContainText('its 1 share link stop answering');
    await page.locator('#btnConfirmUnpublish').click();
    await expect(page.locator('#btnUnpublishDashboard'), 'there is nothing left to unpublish')
      .toHaveCount(0, { timeout: 15_000 });
    await expect(page.locator('#btnShareDashboard'), 'nor anything to share').toHaveCount(0);
    await expect(page.locator('#btnPublishDashboard'), 'and the canvas can be published again')
      .toBeEnabled();
    expect(await shareLinkStatus(page, firstLink), 'the link of the dashboard that went is gone')
      .toBe(404);

    // Published again, the canvas has a dashboard and a link of its own once more.
    const second = await publishDashboard(page);
    const secondLink = await createPlainShareLink(page);
    expect(await shareLinkStatus(page, secondLink), 'the new link answers').toBe(200);

    // Deleted with the checkbox left alone, everything goes: the plain way round.
    await deleteCanvasViaUI(page, canvas);
    await expect(page.locator(`[id="canvasCard-${canvas}"]`), 'the canvas is gone').toHaveCount(0);
    expect(await shareLinkStatus(page, secondLink), 'and so is the link of its dashboard')
      .toBe(404);
    expect(second.reportId, 'the same canvas name publishes under the same code')
      .toBe(first.reportId);
  } finally {
    // The dashboard the first canvas left behind on purpose is the test's to take back.
    if (keptReportId) await deleteReportAsAdmin(keptReportId);
  }
});

test('(canvas mechanics) M60 A query written by hand is never lost', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M60 SQL edits', async () => {
    // Orders per channel, by clicks.
    await addTableToCanvas(page, 'dash_demo.orders');
    const id = await getLastWidgetId(page);
    await addGroupBy(page, 'channel');
    await addAggregation(page, 0, 'COUNT', '*');
    await g4RowsWhere(page, id, (r) => r.length === D_ORDER_CHANNELS, 'a row per channel');

    // − only looked at: the SQL of the clicks is there, and Visual is as it was.
    expect(await glanceAtFinetune(page)).toContain('channel');
    await expect(page.locator('#visualNote'), 'nothing was written, so there is nothing to say').toHaveCount(0);

    // + half a query: leaving the editor tries it. Visual goes on showing the clicks, says that it does not work yet, and opens it again as it was left.
    const half = 'SELECT channel, SUM(total_am';
    await writeSqlQuery(page, half);
    await goToVisualTab(page);
    await expect(page.locator('#visualNote')).toContainText('Your SQL does not work yet. Below is the last question that worked.', { timeout: 15_000 });
    await expect(page.locator('[id="btnRemoveGroupBy-channel"]'), 'below it are the clicks that worked').toBeVisible();
    await g4RowsWhere(page, id, (r) => r.length === D_ORDER_CHANNELS && r.every((x) => 'count' in x), 'and the widget shows their answer');
    await page.locator('#btnOpenDraft').click();
    expect(await editorLines(page, 'sqlEditorInput'), 'the half is as it was left').toEqual([half]);

    // + a query that clicks cannot say, run: Visual says so, and the widget answers it.
    const ranked = 'SELECT channel, ROW_NUMBER() OVER (ORDER BY COUNT(*) DESC) AS place FROM dash_demo.orders GROUP BY channel';
    await runSqlQuery(page, ranked);
    await goToVisualTab(page);
    await expect(page.locator('#visualNote')).toContainText('more than clicks can say');
    await g4RowsWhere(page, id, (r) => r.length === D_ORDER_CHANNELS && r.every((x) => 'place' in x), 'the places of the channels');

    // + back to clicks: the clicks answer again, and Finetune keeps the query and brings it back in one click.
    await page.locator('#btnBackToClicks').click();
    await g4RowsWhere(page, id, (r) => !('place' in r[0]), 'the clicks answer');
    await expect(page.locator('#visualNote')).toHaveCount(0);
    await page.locator('#btnQueryTab-finetune').click();
    await page.locator('#btnBringBack').click();
    await expect.poll(async () => (await editorLines(page, 'sqlEditorInput')).join(' '), { message: 'the query is back', timeout: 15_000 })
      .toBe(ranked);
  });
});

test('(canvas mechanics) M61 What the author puts before and after a number, in the Canvas and published', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M61 Prefix and suffix', async () => {
    const orders = pOrders.length.toLocaleString('en-US');

    // Two KPIs counting the same orders, so only what is around the number differs: a currency
    // sign no format writes, and a unit after the number.
    const money = await eNewVisualWidget(page, 'orders');
    await addAggregation(page, 0, 'COUNT', 'order_id');
    await waitForAnswer(page);
    await switchToWidget(page, 'value');
    await g4ScalarIs(page, money, pOrders.length, 'the KPI counts every order');
    await setValueFormat(page, 'number');
    await openMoreOptions(page);
    await page.locator('#inputValuePrefix').fill('€ ');
    await expect(page.locator(`#widgetViz-${money}`), 'the Canvas puts the sign before the number')
      .toHaveText(`€ ${orders}`, { timeout: 15_000 });
    // + Compact (#27): the sign stays where it is, the number reads short.
    const short = pOrders.length.toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 1 });
    await setValueFormat(page, { compact: true });
    await expect(page.locator(`#widgetViz-${money}`), 'the Canvas writes it short')
      .toHaveText(`€ ${short}`, { timeout: 15_000 });

    const unit = await eNewVisualWidget(page, 'orders');
    await addAggregation(page, 0, 'COUNT', 'order_id');
    await waitForAnswer(page);
    await switchToWidget(page, 'value');
    await setValueFormat(page, 'number');
    await openMoreOptions(page);
    await page.locator('#inputValueSuffix').fill(' %');
    await expect(page.locator(`#widgetViz-${unit}`), 'and the unit after it')
      .toHaveText(`${orders} %`, { timeout: 15_000 });

    // − Taken out again, the number is on its own: the box is what puts them there, nothing else.
    await page.locator('#inputValueSuffix').fill('');
    await expect(page.locator(`#widgetViz-${unit}`), 'an empty box adds nothing')
      .toHaveText(orders, { timeout: 15_000 });
    await page.locator('#inputValueSuffix').fill(' %');
    await expect(page.locator(`#widgetViz-${unit}`)).toHaveText(`${orders} %`, { timeout: 15_000 });

    // + Published, the two tiles read the same as they do in the Canvas.
    const published = await publishDashboard(page);
    const dashboard = await openPublished(page, published.reportId);
    await expect
      .poll(async () => (await dashboard.locator('[id^="widgetValue-"]').allInnerTexts()).map((s) => s.trim()).sort(),
            { message: 'the published numbers carry the sign and the unit', timeout: 60_000, intervals: [1_000] })
      .toEqual([`€ ${short}`, `${orders} %`].sort());
  });
});

/** The first dataset's colours of a widget's chart, as Chart.js holds them. */
async function pChartColors(page: Page, widgetId: string): Promise<string[]> {
  return page.evaluate((id) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const chart = (document.getElementById(`widgetViz-${id}`) as any)?.getChartInstance?.();
    const bg = chart?.data?.datasets?.[0]?.backgroundColor;
    return Array.isArray(bg) ? bg.map(String) : [String(bg ?? '')];
  }, widgetId);
}

/** The same, for every chart on a published page (each one's box `widgetChart-<cid>`), with the type each one is drawn as. */
async function pPublishedChartColors(page: Page): Promise<Array<{ type: string; colors: string[] }>> {
  return page.locator('#publishedDashboard [id^="widgetChart-"]').evaluateAll((boxes) =>
    boxes.map((box) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const chart = ((box.getRootNode() as ShadowRoot).host as any)?.getChartInstance?.();
      const bg = chart?.data?.datasets?.[0]?.backgroundColor;
      return {
        type: String(chart?.config?.type ?? ''),
        colors: Array.isArray(bg) ? bg.map(String) : [String(bg ?? '')],
      };
    }));
}

test('(canvas mechanics) M62 The colours an author picks for a chart, in the Canvas and published', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M62 Chart palette', async () => {
    const warm = ['#d62728', '#ff7f0e', '#ffbb78', '#8c564b', '#e377c2', '#f7b6d2', '#bcbd22', '#dbdb8d'];

    // Orders per channel twice: as bars, where the colour is the series', and as a pie, where it is
    // each slice's. Both drawn in the set the author picks, which is neither the Canvas's house
    // colours nor the published page's.
    const bars = await eNewVisualWidget(page, 'orders');
    await addAggregation(page, 0, 'COUNT', 'order_id');
    await addGroupBy(page, 'channel');
    await waitForAnswer(page);
    await switchToWidget(page, 'chart');
    await setChartType(page, 'bar');
    const houseColours = await pChartColors(page, bars);
    expect(houseColours[0], 'the bars start in the house colours').not.toBe(warm[0]);

    await setChart(page, { palette: 'warm' });
    await expect
      .poll(async () => (await pChartColors(page, bars))[0],
            { message: 'the bars take the colour the author picked', timeout: 20_000, intervals: [500] })
      .toBe(warm[0]);

    const pie = await eNewVisualWidget(page, 'orders');
    await addAggregation(page, 0, 'COUNT', 'order_id');
    await addGroupBy(page, 'channel');
    await waitForAnswer(page);
    await switchToWidget(page, 'chart');
    await setChart(page, { type: 'pie', palette: 'warm' });
    const wantSlices = Array.from({ length: D_ORDER_CHANNELS }, (_, i) => warm[i % warm.length]);
    await expect
      .poll(async () => await pChartColors(page, pie),
            { message: 'a slice of the set at a time', timeout: 20_000, intervals: [500] })
      .toEqual(wantSlices);
    const canvasSlices = await pChartColors(page, pie);

    // + Published, the same two charts are drawn in the same colours.
    const published = await publishDashboard(page);
    await openPublished(page, published.reportId);
    await expect
      .poll(async () => {
        const charts = await pPublishedChartColors(page);
        if (charts.length < 2) return null;
        return {
          bar: charts.find((c) => c.type === 'bar')?.colors[0] ?? '',
          pie: charts.find((c) => c.type === 'pie')?.colors ?? [],
        };
      }, { message: 'the published charts keep the author\'s colours', timeout: 60_000, intervals: [1_000] })
      .toEqual({ bar: warm[0], pie: canvasSlices });
  });
});

test('(canvas mechanics) M63 A widget whose query fails says so, and a wait for its data stops on the error', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M63 Widget errors', async (canvasId) => {
    // A query that works while the reader gives it the number of a month, and fails on a word.
    const [month] = await addDashboardFilters(page, [{ label: 'Month', asks: 'text', startsWith: '3' }]);
    const reader = page.locator(`#formReportParameters #${month}`);
    const inMonth = (select: string, groupBy = '') =>
      `SELECT ${select}\nFROM dash_demo.orders\nWHERE month(order_ts) = CAST(\${${month}} AS INTEGER)${groupBy && `\nGROUP BY ${groupBy}`}`;
    const count = inMonth('COUNT(*) AS orders'), perChannel = inMonth('channel, COUNT(*) AS orders', 'channel');
    const questions = {
      value: count, gauge: count, progress: count, chart: perChannel, tabulator: perChannel, detail: perChannel,
      pivot: inMonth('channel, status, COUNT(*) AS orders', 'channel, status'), sankey: inMonth('channel, status, COUNT(*) AS orders', 'channel, status'),
      trend: inMonth('CAST(order_ts AS DATE) AS day, COUNT(*) AS orders', 'CAST(order_ts AS DATE)'),
      map: inMonth('country_code, COUNT(*) AS orders', 'country_code'),
    } as const;

    await addWidgetFromQuery(page);
    const id = await getLastWidgetId(page);
    const error = page.locator(`[id="widgetError-${id}"]`);
    // Every kind of widget: drawn first from its query, then the reader types a word where the query wants a number.
    for (const [type, sql] of Object.entries(questions) as Array<[keyof typeof questions, string]>) {
      await runSqlQuery(page, sql);
      await switchToWidget(page, type);
      await expect
        .poll(async () => (await dStoredWidgets(page, canvasId))[0]?.type, { message: `the widget is a ${type}`, timeout: 20_000 })
        .toBe(type);
      // A progress bar draws nothing until it is told how much is 100%.
      if (type === 'progress') await setProgressConfig(page, { goal: pOrders.length });
      await waitForWidgetData(page, id);
      await reader.fill('three');
      await reader.press('Enter');

      // The widget shows the database's own words, under its own id.
      await expect(error, `the ${type} says its query failed`).toContainText("'three'", { timeout: 30_000 });

      // + And a test waiting for its data stops at once, with that message, instead of timing out.
      const waited = await waitForWidgetData(page, id, 30_000).then(() => 'drawn', (e: Error) => e.message);
      expect(waited, `waiting on the ${type} stops on its error`).toContain("'three'");

      // − A value that works again takes the error away.
      await reader.fill('3');
      await reader.press('Enter');
      await expect(error, 'the error goes with the word').toHaveCount(0, { timeout: 30_000 });
    }
  });
});

/**
 * The series a chart draws, as Chart.js holds them: the first one's name, how each is drawn, the
 * axis each is on (`y` the left, `y1` the right), and where the right axis stands, if there is one.
 * `chart` is the chart's element or its box inside it (`widgetChart-<cid>`, in its shadow root).
 */
async function m64Series(chart: Locator): Promise<{ first: string; types: string[]; axes: string[]; right: string | null }> {
  return chart.evaluate((el) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const drawn = (((el.getRootNode() as ShadowRoot).host ?? el) as any).getChartInstance?.();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const datasets: any[] = drawn?.data?.datasets ?? [];
    return {
      first: String(datasets[0]?.label ?? ''),
      types: datasets.map((d) => String(d.type ?? '')),
      axes: datasets.map((d) => String(d.yAxisID ?? 'y')),
      right: (drawn?.options?.scales?.y1?.position as string | undefined) ?? null,
    };
  });
}

/** What is written along the right axis of a chart. */
async function m64RightTitle(chart: Locator): Promise<string> {
  return chart.evaluate((el) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const title = (((el.getRootNode() as ShadowRoot).host ?? el) as any).getChartInstance?.()?.options?.scales?.y1?.title;
    return title?.display ? String(title.text) : '';
  });
}

test('(canvas mechanics) M64 A combo chart names its series, draws each as bars or a line, and puts one on a right axis', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M64 Combo series', async (canvasId) => {
    // Sales and orders per channel: two measures of very different sizes, what a right axis is for.
    const combo = await eNewVisualWidget(page, 'orders');
    await addGroupBy(page, 'channel');
    await addAggregation(page, 0, 'SUM', 'total_amount');
    await addAggregation(page, 1, 'COUNT', 'order_id');
    await waitForAnswer(page);
    await switchToWidget(page, 'chart');
    const inCanvas = page.locator(`[id="widgetViz-${combo}"]`);

    // Nothing set yet, and it can be read: the money as bars, and the orders, a thousandth of it, as a line on an axis of their own.
    await openDisplayTab(page);
    await expect(page.locator('#btnChartType-combo')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#selectChartYAxis-0')).toHaveValue('total_amount_sum');
    await expect(page.locator('#selectChartYAxis-1')).toHaveValue('order_id_count');
    await expect(page.locator('#chkChartSeriesRightAxis-1')).toBeChecked();
    await expect
      .poll(async () => m64Series(inCanvas), { timeout: 20_000, intervals: [500] })
      .toEqual({ first: 'Total amount', types: ['bar', 'line'], axes: ['y', 'y1'], right: 'right' });

    // + The author names the first series and draws it as a line, and the second as bars: the chart draws exactly that, and the canvas
    //   keeps it.
    await setChart(page, { numbers: [{ field: 'total_amount_sum', name: 'Sales', drawnAs: 'line' }, { field: 'order_id_count', drawnAs: 'bar' }] });
    const set = { first: 'Sales', types: ['line', 'bar'], axes: ['y', 'y1'], right: 'right' };
    await expect
      .poll(async () => m64Series(inCanvas), { message: 'the Canvas draws the series as set', timeout: 20_000, intervals: [500] })
      .toEqual(set);
    const datasetsOf = (w: any[]): any[] => w[0]?.displayConfig?.dslConfig?.data?.datasets ?? [];
    let stored = await eStoredWidgets(page, canvasId, (w) => datasetsOf(w)[0]?.type === 'line' && datasetsOf(w)[1]?.type === 'bar');
    expect(datasetsOf(stored)).toEqual([{ field: 'total_amount_sum', label: 'Sales', type: 'line' }, { field: 'order_id_count', type: 'bar', yAxisID: 'y1' }]);

    // − On the left axis, the right one goes with its last series, from the chart and the canvas.
    const onRight = await reach(page, '#chkChartSeriesRightAxis-1');
    await onRight.uncheck();
    await expect
      .poll(async () => m64Series(inCanvas), { timeout: 20_000, intervals: [500] })
      .toMatchObject({ axes: ['y', 'y'], right: null });
    stored = await eStoredWidgets(page, canvasId, (w) => datasetsOf(w)[1]?.yAxisID === undefined);
    expect(datasetsOf(stored)[1].yAxisID).toBeUndefined();
    await onRight.check();
    await expect
      .poll(async () => m64Series(inCanvas), { timeout: 20_000, intervals: [500] })
      .toEqual(set);

    // + the axis on the right is named by hand; the one on the left has no name of its own.
    const rightTitle = await reach(page, '#inputChartRightTitle');
    await rightTitle.fill('Number of orders');
    await rightTitle.press('Enter');
    await expect
      .poll(async () => m64RightTitle(inCanvas), { message: 'the name stands along the right axis', timeout: 20_000, intervals: [500] })
      .toBe('Number of orders');

    // + Published, the chart draws the same series the same way.
    const published = await publishDashboard(page);
    const dashboard = await openPublished(page, published.reportId);
    await expect
      .poll(async () => m64Series(dashboard.locator('[id^="widgetChart-"]')),
            { message: 'the published chart draws the series as set', timeout: 60_000, intervals: [1_000] })
      .toEqual(set);
    expect(await m64RightTitle(dashboard.locator('[id^="widgetChart-"]')), 'and names its right axis').toBe('Number of orders');
  });
});

/** The parameters the server holds for a canvas, by id. */
async function m65Params(page: Page, canvasId: string): Promise<Record<string, any>> {
  const state = stateOf(await readCanvas(page, canvasId));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return Object.fromEntries(((state.parametersConfig?.parameters ?? []) as any[]).map((p) => [p.id, p]));
}

/** What the four filters of M65 hold once the author is done, as a shipped file would say them. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function m65Expect(params: Record<string, any>): void {
  expect(Object.keys(params).sort()).toEqual(['active_only', 'channel', 'shipCountry', 'top_n']);
  expect(params.shipCountry, 'the keys sit flat on the parameter, and nothing is said that nobody chose').toEqual({
    id: 'shipCountry',
    label: 'Shipping Country',
    type: 'string',
    control: 'select',
    choices: [{ value: 'DE', label: 'Germany' }, { value: 'FR', label: 'France' }],
    defaultValue: 'DE',
  });
  expect(params.channel).toMatchObject({ label: 'Channels', control: 'multiselect' });
  expect(params.channel.choices, 'the values of the column, asked for each time').toContain('SELECT DISTINCT "channel" FROM "dash_demo"."orders"');
  expect(params.channel.defaultValue, 'a multiselect with nothing picked starts with []').toEqual([]);
  expect(params.top_n).toMatchObject({
    type: 'integer',
    control: 'select',
    defaultValue: 10,
    choices: [{ value: 5, label: '5' }, { value: 10, label: '10' }, { value: 20, label: '20' }],
  });
  expect(params.active_only).toMatchObject({ type: 'boolean', defaultValue: false });
}

test('(canvas mechanics) M65 The filter form names a filter, and writes its values as the shipped files do', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M65 Filter form', async (canvasId) => {
    await eNewVisualWidget(page, 'orders');
    await addAggregation(page, 0, 'COUNT', 'order_id');
    await waitForAnswer(page);

    // A list of two countries of one's own, each with the words its reader sees (`DE=Germany`). The name in SQL comes from the label
    // until the author types one; from then on a new label leaves it be.
    await openFilters(page);
    const country = await addFilter(page, { label: 'Ship Country', asks: 'list', choices: 'DE=Germany, FR=France', startsWith: 'DE' });
    expect(country, 'the name follows the label').toBe('ship_country');
    await page.locator('#btnMoreFilterOptions').click();
    const name = page.locator('#inputParamId-ship_country');
    await name.fill('ship-Country!');
    await name.press('Enter');
    await expect(page.locator('#inputParamId-ship_country-problem'), 'a name SQL cannot read is not taken').toContainText('Letters, digits and _');
    await name.fill('shipCountry');
    await page.keyboard.press('Enter'); // where the cursor is: after a pause in the typing the box goes by its new name already
    await page.locator('#inputParamLabel-shipCountry').fill('Shipping Country');
    await expect(page.locator('#inputParamId-shipCountry'), 'a typed name stays when the label changes').toHaveValue('shipCountry');

    // Several of the channels there are: it starts with a list, and with none ticked that is `[]`.
    expect(await addFilter(page, { label: 'Channels', column: 'dash_demo.orders.channel', pick: 'several', startsWith: ['web'] })).toBe('channel');
    await expect.poll(async () => (await m65Params(page, canvasId)).channel?.defaultValue,
      { message: 'one of them is a list of one', timeout: 20_000, intervals: [500] }).toEqual(['web']);
    await page.locator('[id="inputParamDefault-channel-web"]').uncheck();

    // A list of numbers: what it starts with and its choices are numbers, not text.
    await addFilter(page, { label: 'Top N', asks: 'list', choices: '5, 10, 20', startsWith: '10' });

    // A yes or no: "no" is something to start with, not nothing.
    await addFilter(page, { label: 'Active only', asks: 'yesno', startsWith: false });
    await closeFilters(page);
    await expect.poll(async () => (await m65Params(page, canvasId)).active_only?.defaultValue,
      { timeout: 20_000, intervals: [500] }).toBe(false);
    m65Expect(await m65Params(page, canvasId));

    // The DSL view says the same, in the shipped files' words; saved back from it, nothing changes.
    await openFilters(page);
    await page.locator('#btnFilterDslToggle').click();
    const dsl = async () => (await editorLines(page, 'filterDslEditorInput')).join('\n');
    await expect.poll(dsl, { timeout: 15_000 }).toContain("parameter('shipCountry')");
    expect(await dsl()).toContain("choice 'DE', 'Germany'");
    expect(await dsl()).toContain("control 'multiselect'");
    await closeFilters(page);
    await page.waitForTimeout(2_000);
    m65Expect(await m65Params(page, canvasId));

    // + Published, the filter bar offers the countries by name with Germany picked, 10 in Top N,
    //   and Active only unticked.
    const published = await publishDashboard(page);
    const dashboard = await openPublished(page, published.reportId);
    const countries = dashboard.locator('[id="shipCountry"]');
    await expect(countries).toBeVisible({ timeout: 60_000 });
    await expect(countries.locator('option'), 'a filter nobody has to use offers all of them too').toHaveText(['All', 'Germany', 'France']);
    await expect(countries).toHaveValue('DE');
    await expect(dashboard.locator('[id="top_n"]')).toHaveValue('10');
    await expect(dashboard.locator('[id="active_only"]')).not.toBeChecked();
    await page.goBack();
    await page.locator('#btnCanvasName').waitFor({ state: 'visible', timeout: 30_000 });

    // A shipped file's multiselect with fixed choices is read into the form, and the form leaves it as written.
    await addFilterBarParam(page, `reportParameters {
  parameter('regions') {
    type 'string'
    label 'Regions'
    control 'multiselect'
    choices {
      choice 'North'
      choice 'South'
    }
  }
}
`);
    await openFilters(page);
    await expect(page.locator('#selectParamKind-regions'), 'it is a list of choices').toHaveValue('list', { timeout: 10_000 });
    await expect(page.locator('#btnParamPick-regions-multiselect'), 'of which a reader picks several').toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#inputParamOptions-regions')).toHaveValue('North, South');
    await closeFilters(page);
    await expect.poll(async () => {
      const regions = (await m65Params(page, canvasId)).regions;
      return { control: regions?.control, choices: regions?.choices };
    }, { message: 'opening the form leaves the file as written', timeout: 20_000, intervals: [500] }).toEqual({
      control: 'multiselect',
      choices: [{ value: 'North', label: 'North' }, { value: 'South', label: 'South' }],
    });
  });
});

test('(canvas mechanics) M66 A relative date filter counts from the data\'s today, as a filter default does', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M66 Data today', async (canvasId) => {
    // The demo data's today is the day it was seeded to, 2026-09-30 here (`dash_demo.as_of`), the
    // same day a `{dataToday}` filter default is read against. The machine's own day is later: counted
    // from it, "the last 7 days" of this data would hold no order at all.
    const day = (r: Record<string, string>): string => r.order_ts.slice(0, 10);
    const lastWeek = pCount((r) => day(r) >= '2026-09-24' && day(r) <= '2026-09-30');
    const september = pCount((r) => day(r) >= '2026-09-01' && day(r) <= '2026-09-30');
    expect(lastWeek, 'the seeded data has orders in its own last week').toBeGreaterThan(0);

    const kpi = await eNewVisualWidget(page, 'orders');
    await addVisualFilter(page, 0, 'order_ts', 'last_n_days', '7');
    await addAggregation(page, 0, 'COUNT', 'order_id');
    await waitForAnswer(page);
    await switchToWidget(page, 'value');
    await g4ScalarIs(page, kpi, lastWeek, 'the last 7 days end on the data\'s today');

    // + a period: this month is the data's month.
    await openDataTab(page);
    await page.locator('#selectFilterOp-0').selectOption('this_month');
    await waitForAnswer(page);
    await g4ScalarIs(page, kpi, september, 'this month is the data\'s month');

    // + published, the same day: the SQL written for the page counts from it too.
    let ids: Record<string, string[]> = {};
    await expect.poll(async () => {
      ids = await getCanvasComponentIds(page, canvasId);
      return (ids.value ?? []).length;
    }, { message: 'the saved canvas holds the number widget', timeout: 30_000, intervals: [1_000] }).toBe(1);
    const published = await publishDashboard(page);
    await openPublished(page, published.reportId);
    await pPublishedNumberIs(page, ids.value[0], september, 'published, this month is still the data\'s month');
  });
});

test('(canvas mechanics) M67 Several tables? A cube carries the joins and the business measures', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M67 Cube as the join layer', async () => {
    // The truths, from the frozen rows: a delivered order is late when it arrived after its promised
    // day, and a return rate is the returned orders over every order placed (the cube's own words).
    const orders = frozenRows('orders');
    const segmentOf = new Map(frozenRows('customers').map((c) => [c.customer_id, c.segment]));
    const carriers = [...new Set(orders.map((o) => o.carrier))];
    const segments = [...new Set(orders.map((o) => segmentOf.get(o.customer_id) ?? ''))];

    // − the orders are linked with other tables: the columns of those stand in every list, and nobody is sent to a cube for them.
    const id = await eNewVisualWidget(page, 'orders');
    await expect(page.locator('#btnAddLinkedColumn'), 'the way to the columns of linked tables').toContainText('Customer');
    await expect(page.locator('#hintUseCube')).toHaveCount(0);
    // + a table that is linked with none says where several tables come together, and the line opens the picker.
    await pickVisualTable(page, 'dash_demo.geo_cities');
    await expect(page.locator('#btnAddLinkedColumn')).toHaveCount(0);
    await expect(page.locator('#hintUseCube'), 'the Visual tab names the cube as the join layer').toContainText('Several tables?');
    await page.locator('#btnHintUseCube').click();
    await page.locator('[id="itemPickCube-dd-delivery"]').click();
    await expect(page.locator('#btnPickTableOrCube'), 'the widget now reads the cube').toContainText('Demo Delivery');
    // − on a cube the line is gone: the cube is already the answer.
    await expect(page.locator('#hintUseCube')).toHaveCount(0);

    // + On-Time % per carrier: a measure made of two others, answered as the frozen rows answer it.
    await askCube(page, { dimensions: ['Carrier'], measures: ['Delivered', 'Late', 'OnTimePct'] });
    // A dimension and measures make the widget a chart by itself; the rows are read off a table.
    await switchToWidget(page, 'tabulator');
    const byCarrier = await g4RowsWhere(page, id,
      (rows) => rows.length === carriers.length && rows.every((r) => 'OnTimePct' in r), 'one row per carrier');
    for (const carrier of carriers) {
      const mine = orders.filter((o) => o.carrier === carrier && o.delivered_ts !== '');
      const late = mine.filter((o) => o.delivered_ts.slice(0, 10) > o.promised_date).length;
      const row = byCarrier.find((r) => Object.values(r).includes(carrier));
      expect(row, `a row for ${carrier}`).toBeTruthy();
      expect(Number(row!.Delivered), `${carrier} delivered`).toBe(mine.length);
      expect(Number(row!.Late), `${carrier} late`).toBe(late);
      expect(Math.abs(Number(row!.OnTimePct) - (mine.length - late) / mine.length), `${carrier} on time`).toBeLessThan(1e-6);
    }

    // + Return Rate by the customer's segment: the cube joins the customers, the Visual tab never does.
    await askCube(page, { dimensions: ['Segment'], measures: ['ReturnRatePct'] });
    await switchToWidget(page, 'tabulator');
    const bySegment = await g4RowsWhere(page, id,
      (rows) => rows.length === segments.length && rows.every((r) => 'ReturnRatePct' in r), 'one row per segment');
    for (const segment of segments) {
      const mine = orders.filter((o) => segmentOf.get(o.customer_id) === segment);
      const returned = mine.filter((o) => o.status === 'returned').length;
      const row = bySegment.find((r) => Object.values(r).includes(segment));
      expect(row, `a row for ${segment}`).toBeTruthy();
      expect(Math.abs(Number(row!.ReturnRatePct) - returned / mine.length), `${segment} return rate`).toBeLessThan(1e-6);
    }
  });
});

test('(canvas mechanics) M68 Count where and Sum where sit beside the plain aggregate in one grouped query', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M68 Count where', async () => {
    const orders = frozenRows('orders');
    const channels = [...new Set(orders.map((o) => o.channel))];

    // + per channel: every order, the returned ones, and the money of the completed ones - three
    //   aggregates over different rows, which no WHERE can ask for at once.
    const id = await eNewVisualWidget(page, 'orders');
    await addAggregation(page, 0, 'COUNT', '*');
    await addAggregation(page, 1, 'COUNT', '*');
    await aggregateOnlyWhere(page, 1, 'status', 'equals', 'returned');
    await addAggregation(page, 2, 'SUM', 'total_amount');
    await aggregateOnlyWhere(page, 2, 'status', 'equals', 'completed');
    await addGroupBy(page, 'channel');
    await waitForAnswer(page);
    await switchToWidget(page, 'tabulator');

    const rows = await g4RowsWhere(page, id,
      (r) => r.length === channels.length && r.every((x) => 'count_where_status_returned' in x && 'total_amount_sum_where_status_completed' in x),
      'one row per channel, with the two conditional aggregates');
    for (const channel of channels) {
      const mine = orders.filter((o) => o.channel === channel);
      const row = rows.find((r) => r.channel === channel);
      expect(row, `a row for ${channel}`).toBeTruthy();
      expect(Number(row!.count), `${channel}: every order`).toBe(mine.length);
      expect(Number(row!.count_where_status_returned), `${channel}: the returned ones`)
        .toBe(mine.filter((o) => o.status === 'returned').length);
      const completed = mine.filter((o) => o.status === 'completed').reduce((sum, o) => sum + Number(o.total_amount), 0);
      expect(Math.abs(Number(row!.total_amount_sum_where_status_completed) - completed), `${channel}: the completed money`)
        .toBeLessThan(0.01);
    }

    // − the condition is the aggregate's own: without it the sum takes every order again.
    await openDataTab(page);
    await page.locator('#btnRemoveAggWhere-2').click();
    await waitForAnswer(page);
    await g4RowsWhere(page, id,
      (r) => r.length === channels.length && r.every((x) => 'total_amount_sum' in x && Math.abs(Number(x.total_amount_sum)
        - orders.filter((o) => o.channel === x.channel).reduce((sum, o) => sum + Number(o.total_amount), 0)) < 0.01),
      'without its condition the sum is the plain sum of every order');
  });
});

test('(canvas mechanics) M69 A formula column: a condition, days between two dates and joined texts, summed and grouped', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M69 Formula', async () => {
    const orders = frozenRows('orders');
    const channels = [...new Set(orders.map((o) => o.channel))];
    const day = (text: string) => Date.parse(String(text).slice(0, 10)) / 86400000;

    // − a formula that does not read says why, in words, and is not in the query.
    const id = await eNewVisualWidget(page, 'orders');
    await addFormula(page, 0, 'returned_money', 'IF(status = 1, total_amount, 0)');
    await expect(page.locator('#computedFormulaError-0'), 'a text compared with a number is refused')
      .toContainText('a text cannot be compared with a number');

    // + per channel: the money of the returned orders (a condition) and the most days an
    //   order arrived after its promised date (DAYS between a date and a timestamp).
    await page.locator('#inputComputedFormula-0').fill("IF(status = 'returned', total_amount, 0)");
    await expect(page.locator('#computedFormulaError-0'), 'the corrected formula reads').toHaveCount(0);
    await addFormula(page, 1, 'days_late', 'DAYS(promised_date, delivered_ts)');
    await expect(page.locator('#computedFormulaError-1')).toHaveCount(0);
    // The new column is the last one of a wide table, and the table goes to it.
    await expect(page.locator(`[id="btnColumnSettings-${id}-days_late"]`)).toBeInViewport({ timeout: 30_000 });
    await addAggregation(page, 0, 'SUM', 'returned_money');
    await addAggregation(page, 1, 'MAX', 'days_late');
    await addGroupBy(page, 'channel');
    await waitForAnswer(page);
    await switchToWidget(page, 'tabulator');

    const rows = await g4RowsWhere(page, id,
      (r) => r.length === channels.length && r.every((x) => 'returned_money_sum' in x && 'days_late_max' in x),
      'one row per channel, with the two formula aggregates');
    for (const channel of channels) {
      const mine = orders.filter((o) => o.channel === channel);
      const row = rows.find((r) => r.channel === channel);
      expect(row, `a row for ${channel}`).toBeTruthy();
      const returned = mine.filter((o) => o.status === 'returned').reduce((sum, o) => sum + Number(o.total_amount), 0);
      expect(Math.abs(Number(row!.returned_money_sum) - returned), `${channel}: the returned money`).toBeLessThan(0.01);
      const late = Math.max(...mine.filter((o) => o.delivered_ts).map((o) => day(o.delivered_ts) - day(o.promised_date)));
      expect(Number(row!.days_late_max), `${channel}: the most days late`).toBe(late);
    }

    // + a text formula is a column to group by: one row per channel and device, joined.
    const route = await eNewVisualWidget(page, 'orders');
    await addFormula(page, 0, 'route', "CONCAT(channel, ' / ', device)");
    await addAggregation(page, 0, 'COUNT', '*');
    await addGroupBy(page, 'route');
    await waitForAnswer(page);
    await switchToWidget(page, 'tabulator');
    const routes = new Map<string, number>();
    for (const o of orders) routes.set(`${o.channel} / ${o.device}`, (routes.get(`${o.channel} / ${o.device}`) ?? 0) + 1);
    const byRoute = await g4RowsWhere(page, route,
      (r) => r.length === routes.size && r.every((x) => 'route' in x),
      'one row per channel and device');
    for (const [name, count] of routes) {
      expect(Number(byRoute.find((r) => r.route === name)?.count), `${name}: its orders`).toBe(count);
    }
  });
});

test('(canvas mechanics) M70 A cube answer sorted and cut to its first rows by clicks', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M70 Cube order and limit', async () => {
    // The truths, from the frozen rows: the orders each carrier took.
    const perCarrier = new Map<string, number>();
    for (const o of frozenRows('orders')) perCarrier.set(o.carrier, (perCarrier.get(o.carrier) ?? 0) + 1);
    const counts = [...perCarrier.values()];
    const largestFirst = [...counts].sort((a, b) => b - a);
    const carriersZtoA = [...perCarrier.keys()].sort().reverse();
    const cube = page.locator('#cubeQueryBuilderRenderer');
    const ordersOf = (rows: Array<Record<string, unknown>>) => rows.map((r) => Number(r.Orders));

    const id = await eNewVisualWidget(page, 'orders');
    await pickVisualCube(page, 'dd-delivery');
    await askCube(page, { dimensions: ['Carrier'], measures: ['Orders'] });
    await switchToWidget(page, 'tabulator');
    await g4RowsWhere(page, id, (r) => r.length === perCarrier.size, 'one row per carrier');

    // + a click on the sort beside a ticked measure: largest first; the first 2 rows are the top 2.
    await cube.locator('#btnOrder-Orders').click();
    await cube.locator('#inputCubeLimit').fill('2');
    await cube.locator('#inputCubeLimit').press('Enter');
    const top2 = await g4RowsWhere(page, id, (r) => r.length === 2, 'the first 2 rows only');
    expect(ordersOf(top2), 'the 2 carriers with the most orders, largest first').toEqual(largestFirst.slice(0, 2));

    // + a second click: smallest first, still 2 rows.
    await cube.locator('#btnOrder-Orders').click();
    const bottom2 = await g4RowsWhere(page, id,
      (r) => r.length === 2 && Number(r[0].Orders) <= Number(r[1].Orders), 'the 2 smallest, smallest first');
    expect(ordersOf(bottom2)).toEqual([...counts].sort((a, b) => a - b).slice(0, 2));

    // − an empty box keeps every row again.
    await cube.locator('#inputCubeLimit').fill('');
    await cube.locator('#inputCubeLimit').press('Enter');
    const all = await g4RowsWhere(page, id, (r) => r.length === perCarrier.size, 'every carrier again');
    expect(ordersOf(all), 'still smallest first').toEqual([...counts].sort((a, b) => a - b));

    // + the sort beside a dimension sorts by it alone: carriers Z to A, the measure's sort gone.
    await cube.locator('#btnOrder-Carrier').click();
    // The whole order is waited for: the answer before it can start with the same carrier.
    const carrierOf = (r: Record<string, unknown>) => String(r.Carrier ?? Object.values(r)[0]);
    await g4RowsWhere(page, id,
      (r) => r.length === perCarrier.size && r.map(carrierOf).join('|') === carriersZtoA.join('|'),
      `carriers Z to A: ${carriersZtoA.join(', ')}`);
    await expect(cube.locator('#btnOrder-Orders'), 'one sort at a time').not.toHaveClass(/rb-order-on/);

    // + a second click on it: A to Z; − a third: no sort. Unticking the measure takes its button away.
    await cube.locator('#btnOrder-Carrier').click();
    const carriersAtoZ = [...carriersZtoA].reverse();
    await g4RowsWhere(page, id,
      (r) => r.length === perCarrier.size && r.map(carrierOf).join('|') === carriersAtoZ.join('|'),
      `carriers A to Z: ${carriersAtoZ.join(', ')}`);
    await cube.locator('#btnOrder-Carrier').click();
    await expect(cube.locator('#btnOrder-Carrier')).not.toHaveClass(/rb-order-on/);
    await cube.locator('#chk-meas-Orders').uncheck();
    await expect(cube.locator('#btnOrder-Orders')).toHaveCount(0);
  });
});

/** What a pivot draws, counted in its HTML: value cells with a heat colour, total cells, the grand total. */
async function m71Drawn(locator: Locator): Promise<{ heat: number; totals: number; grand: number }> {
  return locator.evaluate((el) => {
    // On the Canvas the locator is the pivot (its table is in its shadow root); published, it is the box around the table.
    const root: ParentNode = (el as HTMLElement).shadowRoot ?? el;
    const heat = Array.from(root.querySelectorAll('td.pvtVal')).filter((td) => (td as HTMLElement).style.backgroundColor !== '').length;
    return { heat, totals: root.querySelectorAll('td.pvtTotal').length, grand: root.querySelectorAll('td.pvtGrandTotal').length };
  });
}

/** Wait until the pivot draws `want` (heat: `true` = some cells coloured, `false` = none). */
async function m71WaitDrawn(locator: Locator, want: { heat: boolean; totals: number; grand: number }, message: string): Promise<void> {
  await expect.poll(async () => {
    const d = await m71Drawn(locator);
    return `heat=${d.heat > 0} totals=${d.totals} grand=${d.grand}`;
  }, { message, timeout: 30_000, intervals: [500] }).toBe(`heat=${want.heat} totals=${want.totals} grand=${want.grand}`);
}

test('(canvas mechanics) M71 A pivot drawn as a heatmap, its totals switched off and on, and the same published', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId = '';
  try {
    await withFreshCanvas(page, 'E2E mech M71 Pivot heatmap and totals', async (canvasId) => {
      const rowsN = g5Statuses.length;
      const colsN = g5Channels.length;
      await addWidgetFromQuery(page);
      await runSqlQuery(page, 'SELECT status, channel, total_amount FROM dash_demo.orders');
      await switchToWidget(page, 'pivot');
      const id = await getLastWidgetId(page);
      const pivot = cViz(page, id);
      await setPivot(page, { rows: ['status'], cols: ['channel'], values: [] });
      // − without a number in Values the orders are counted, and there is nothing to choose about that.
      await expect(page.locator('#selectPivotAggregation')).toHaveCount(0);
      await cWaitPivot(pivot, (x) => cSame(x.rowKeys, g5Statuses) && cSame(x.colKeys, g5Channels), 'orders per status and channel');

      // − nothing picked: a plain table with both totals, as `<rb-pivot-table>` draws it published.
      await expect(page.locator('#chkPivotHeatmap')).not.toBeChecked();
      await expect(page.locator('#chkPivotRowTotals')).toBeChecked();
      await expect(page.locator('#chkPivotColTotals')).toBeChecked();
      await m71WaitDrawn(pivot, { heat: false, totals: rowsN + colsN, grand: 1 }, 'a plain table with a totals column, a totals row and the grand total');

      // + Heat map colours the cells; the numbers do not change.
      await page.locator('#chkPivotHeatmap').check();
      const p = await cWaitPivot(pivot, (x) => x.state.type === 'heatmap', 'the pivot is a heatmap');
      g5ExpectCells(p, g5Counts(), 'a heatmap counts what the table counted');
      await m71WaitDrawn(pivot, { heat: true, totals: rowsN + colsN, grand: 1 }, 'the cells are coloured');

      // − each total switched off on its own, then the row totals back on.
      await page.locator('#chkPivotRowTotals').uncheck();
      await m71WaitDrawn(pivot, { heat: true, totals: colsN, grand: 0 }, 'no totals column: only the totals row, and no grand total');
      await page.locator('#chkPivotColTotals').uncheck();
      await m71WaitDrawn(pivot, { heat: true, totals: 0, grand: 0 }, 'no totals at all');
      await page.locator('#chkPivotRowTotals').check();
      await m71WaitDrawn(pivot, { heat: true, totals: rowsN, grand: 0 }, 'the totals column only');

      // + published, the reader sees what the author saw: a heatmap with the totals column only.
      const cid = (await getCanvasComponentIds(page, canvasId)).pivot[0];
      const published = await publishDashboard(page);
      reportId = published.reportId;
      await openPublished(page, published.reportId);
      const shown = page.locator(`[id="widgetPivot-${cid}"]`);
      await expect(shown, 'the published pivot is on the page').toBeVisible({ timeout: 60_000 });
      await cWaitPivot(shown, (x) => x.state.type === 'heatmap' && cSame(x.rowKeys, g5Statuses),
        'the published pivot is a heatmap of the same rows');
      await m71WaitDrawn(shown, { heat: true, totals: rowsN, grand: 0 }, 'published: coloured cells and the totals column only');
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

test('(canvas mechanics) M72 A filter compares two columns, and two filter rows make one OR group', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M72 Column filter and OR group', async () => {
    const orders = frozenRows('orders');
    // Late, as the dd-delivery cube says it: delivered on a later day than the one promised.
    const late = orders.filter((o) => o.delivered_ts !== '' && o.delivered_ts.slice(0, 10) > o.promised_date).length;
    const s1 = 'returned';
    const s2 = g5Statuses.find((s) => s !== s1 && s !== 'completed') ?? 'completed';

    // + delivered_ts after promised_date: the value of the filter is another column, compared as whole days.
    const id = await eNewVisualWidget(page, 'orders');
    await addVisualFilter(page, 0, 'delivered_ts', 'greater_than');
    await pickColumn(page, 'inputFilterValue-0-with', 'promised_date');
    await expect(page.locator('#inputFilterValue-0-against')).toHaveText('promised_date');
    await addAggregation(page, 0, 'COUNT', '*');
    await waitForAnswer(page);
    await g4ScalarIs(page, id, late, 'the orders delivered after their promised day');

    // − back to a value: the column goes and the value box is back.
    await page.locator('#inputFilterValue-0-free').click();
    await expect(page.locator('#inputFilterValue-0-against')).toHaveCount(0);
    await expect(page.locator('#inputFilterValue-0')).toBeVisible();
    await page.locator('#btnRemoveFilter-0').click();

    // − two statuses and a channel, all AND-ed: no order has two statuses.
    await addVisualFilter(page, 0, 'status', 'equals', s1);
    await addVisualFilter(page, 1, 'status', 'equals', s2);
    await addVisualFilter(page, 2, 'channel', 'equals', 'web');
    await expect(page.locator('#btnFilterJoin-1'), 'rows are joined by and until one is switched').toHaveText('and');
    await waitForAnswer(page);
    await g4ScalarIs(page, id, 0, 'one order cannot have two statuses');

    // + the second row joined by or: (s1 OR s2) AND web.
    await page.locator('#btnFilterJoin-1').click();
    await expect(page.locator('#btnFilterJoin-1')).toHaveText('or');
    await waitForAnswer(page);
    await g4ScalarIs(page, id,
      orders.filter((o) => (o.status === s1 || o.status === s2) && o.channel === 'web').length,
      `the ${s1} or ${s2} orders of the web channel`);

    // + every "and" clicked to "or": any one of the three is enough.
    await matchAnyFilter(page);
    await expect(page.locator('#btnFilterJoin-2')).toHaveText('or');
    await waitForAnswer(page);
    await g4ScalarIs(page, id,
      orders.filter((o) => o.status === s1 || o.status === s2 || o.channel === 'web').length,
      'any of the three');
  });
});

test('(canvas mechanics) M73 Quick calcs: the change from the month before, and a rank', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M73 Quick calcs', async () => {
    const orders = frozenRows('orders');
    const perMonth = new Map<string, number>();
    for (const o of orders) perMonth.set(o.order_ts.slice(0, 7), (perMonth.get(o.order_ts.slice(0, 7)) ?? 0) + Number(o.total_amount));
    const sums = [...perMonth.keys()].sort().map((m) => perMonth.get(m)!);

    // + money per month read as its change from the month before: the first month has none.
    const id = await eNewVisualWidget(page, 'orders');
    await addAggregation(page, 0, 'SUM', 'total_amount');
    await addGroupBy(page, 'order_ts');
    await setTimeBucket(page, 'order_ts', 'month');
    await showAggregationAs(page, 0, 'change');
    await waitForAnswer(page);
    await switchToWidget(page, 'tabulator');
    const rows = await g4RowsWhere(page, id,
      (r) => r.length === sums.length && r.every((x) => 'total_amount_sum_change' in x), 'one row per month, with its change');
    const changes = [...rows].sort((a, b) => String(a.order_ts).localeCompare(String(b.order_ts)))
      .map((r) => r.total_amount_sum_change);
    expect(changes[0] === null || changes[0] === undefined || changes[0] === '', 'the first month has no month before').toBe(true);
    for (let i = 1; i < sums.length; i++) {
      expect(Math.abs(Number(changes[i]) - (sums[i] - sums[i - 1])), `month ${i + 1}: its change`).toBeLessThan(0.01);
    }

    // + orders per channel read as a rank: the busiest channel is 1; no change offered without a time bucket.
    const perChannel = new Map<string, number>();
    for (const o of orders) perChannel.set(o.channel, (perChannel.get(o.channel) ?? 0) + 1);
    const rid = await eNewVisualWidget(page, 'orders');
    await addAggregation(page, 0, 'COUNT', '*');
    await addGroupBy(page, 'channel');
    await showAggregationAs(page, 0, 'rank');
    await expect(page.locator('#selectShowAs-0 option[value="change"]'), 'a change needs dates to go along').toHaveCount(0);
    await waitForAnswer(page);
    await switchToWidget(page, 'tabulator');
    const ranked = await g4RowsWhere(page, rid,
      (r) => r.length === perChannel.size && r.every((x) => 'count_rank' in x), 'one row per channel, with its rank');
    for (const [channel, count] of perChannel) {
      const expected = 1 + [...perChannel.values()].filter((n) => n > count).length;
      expect(Number(ranked.find((r) => r.channel === channel)?.count_rank), `${channel}: its rank`).toBe(expected);
    }
  });
});

test('(canvas mechanics) M74 A limit bound to a dashboard filter, a filter row switched by a checkbox', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M74 Bound limit and switched filter', async () => {
    const orders = frozenRows('orders');
    expect(orders.some((o) => o.status === 'returned'), 'the demo has returned orders').toBe(true);
    const topCounts = (rows: Record<string, string>[], n: number) => {
      const perChannel = new Map<string, number>();
      for (const o of rows) perChannel.set(o.channel, (perChannel.get(o.channel) ?? 0) + 1);
      return [...perChannel.values()].sort((a, b) => b - a).slice(0, n);
    };
    const shownCounts = (rows: Record<string, unknown>[]) => rows.map((r) => Number(r.count)).sort((a, b) => b - a);

    const [includeReturns, howMany] = await addDashboardFilters(page, [
      { label: 'Include returns', asks: 'yesno' },
      { label: 'How many', asks: 'list', choices: '2, 3', startsWith: '2', required: true },
    ]);

    // + returned orders left out unless the checkbox is ticked; as many channels as the filter asks for.
    const id = await eNewVisualWidget(page, 'orders');
    await addVisualFilter(page, 0, 'status', 'not_equals', 'returned');
    await page.locator('#selectFilterSwitch-0').selectOption(`off:${includeReturns}`);
    await addAggregation(page, 0, 'COUNT', '*');
    await addGroupBy(page, 'channel');
    await addVisualSort(page, 0, 'count', 'DESC');
    await setVisualLimit(page, `\${${howMany}}`);
    await expect(page.locator('#inputLimit-against'), 'as many as the filter says').toHaveText('How many');
    await expect(page.locator('#inputLimit'), 'no typed limit while bound').toHaveCount(0);
    await waitForAnswer(page);
    await switchToWidget(page, 'tabulator');
    const kept = orders.filter((o) => o.status !== 'returned');
    let rows = await g4RowsWhere(page, id, (r) => r.length === 2, 'two channels');
    expect(shownCounts(rows), 'the two busiest channels, returns left out').toEqual(topCounts(kept, 2));

    // + three channels once the filter says 3.
    await page.locator(`#formReportParameters #${howMany}`).selectOption('3');
    rows = await g4RowsWhere(page, id, (r) => r.length === 3, 'three channels');
    expect(shownCounts(rows), 'the three busiest channels, returns left out').toEqual(topCounts(kept, 3));

    // + ticking the checkbox switches the filter row off: returns are counted.
    await page.locator(`#formReportParameters #${includeReturns}`).check();
    rows = await g4RowsWhere(page, id,
      (r) => r.length === 3 && shownCounts(r).join() === topCounts(orders, 3).join(), 'returns counted');
    expect(shownCounts(rows), 'the three busiest channels, returns counted').toEqual(topCounts(orders, 3));

    // − taken back: a number of one's own is asked for again.
    await openDataTab(page);
    await page.locator('#inputLimit-free').click();
    await expect(page.locator('#inputLimit-against'), 'the filter is out of it').toHaveCount(0);
    await expect(page.locator('#inputLimit'), 'a typed limit again').toBeVisible();
  });
});

/** The bounds a chart's axis is drawn with (`chart.scales.<axis>`); on the Canvas the locator is the
 *  chart itself, published it is the chart's box inside the chart's shadow root. */
async function m75Bounds(chart: Locator, axis: 'x' | 'y'): Promise<{ min: number; max: number } | null> {
  if ((await chart.count()) === 0) return null;
  return chart.evaluate((el, a) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const instance = (((el.getRootNode() as ShadowRoot).host ?? el) as any).getChartInstance?.();
    const scale = instance?.scales?.[a];
    return scale ? { min: Number(scale.min), max: Number(scale.max) } : null;
  }, axis);
}

test('(canvas mechanics) M75 Chart axis min and max', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;
  try {
    await withFreshCanvas(page, 'E2E mech M75 Chart axis bounds', async (canvasId) => {
      const orders = frozenRows('orders');
      const perChannel = new Map<string, number>();
      for (const o of orders) perChannel.set(o.channel, (perChannel.get(o.channel) ?? 0) + 1);
      const most = Math.max(...perChannel.values());
      const min = 5;
      const max = most * 2;

      // + a bar chart's value axis drawn from the typed min and max; both stored on y.
      const id = await eNewVisualWidget(page, 'orders');
      await addAggregation(page, 0, 'COUNT', 'order_id');
      await addGroupBy(page, 'channel');
      await waitForAnswer(page);
      await switchToWidget(page, 'chart');
      await setChart(page, { type: 'bar', axisMin: min, axisMax: max });
      await expect.poll(async () => m75Bounds(cViz(page, id), 'y'), { timeout: 15_000 }).toEqual({ min, max });
      let stored = await eStoredWidgets(page, canvasId,
        (w) => w[0]?.displayConfig?.dslConfig?.options?.scales?.y?.max === max);
      expect(stored[0].displayConfig.dslConfig.options.scales.y, 'stored on y').toEqual({ min, max });

      // + a row chart measures along x: the bounds go with the values.
      await setChartType(page, 'row');
      await expect.poll(async () => m75Bounds(cViz(page, id), 'x'), { timeout: 15_000 }).toEqual({ min, max });
      stored = await eStoredWidgets(page, canvasId,
        (w) => w[0]?.displayConfig?.dslConfig?.options?.scales?.x?.max === max);
      expect(stored[0].displayConfig.dslConfig.options.scales.y, 'nothing left on y').toBeUndefined();

      // − a min above the max is pointed out; emptied boxes give the axis back to the chart.
      await openMoreOptions(page);
      await page.locator('#inputChartAxisMin').fill(String(max + 1));
      await expect(page.locator('#inputChartAxisMin-problem')).toContainText('Must be less than');
      await page.locator('#inputChartAxisMin').fill('');
      await page.locator('#inputChartAxisMax').fill('');
      await expect(page.locator('#inputChartAxisMin-problem')).toBeEmpty();
      stored = await eStoredWidgets(page, canvasId, (w) => w[0]?.displayConfig?.dslConfig?.options?.scales === undefined);
      expect(stored[0].displayConfig.dslConfig.options?.scales, 'no bounds stored').toBeUndefined();
      await expect.poll(async () => (await m75Bounds(cViz(page, id), 'x'))?.max, { timeout: 15_000 }).not.toBe(max);

      // − a pie has no value axis to bound.
      await setChartType(page, 'pie');
      await openMoreOptions(page);
      await expect(page.locator('#inputChartAxisMin')).toHaveCount(0);

      // + a bar chart again, bounded, draws the same once published.
      await setChart(page, { type: 'bar', axisMin: min, axisMax: max });
      await expect.poll(async () => m75Bounds(cViz(page, id), 'y'), { timeout: 15_000 }).toEqual({ min, max });
      await eStoredWidgets(page, canvasId, (w) => w[0]?.displayConfig?.dslConfig?.options?.scales?.y?.max === max);
      let ids: Record<string, string[]> = {};
      await expect
        .poll(async () => {
          ids = await getCanvasComponentIds(page, canvasId);
          return (ids.chart ?? []).length === 1;
        }, { message: 'the saved canvas names the chart', timeout: 30_000, intervals: [1_000] })
        .toBe(true);
      const published = await publishDashboard(page);
      reportId = published.reportId;
      await openPublished(page, reportId);
      await expect
        .poll(async () => m75Bounds(page.locator(`[id="widgetChart-${ids.chart[0]}"]`), 'y'),
          { message: 'the published chart has the same bounds', timeout: 60_000, intervals: [1_000] })
        .toEqual({ min, max });
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

test('(canvas mechanics) M76 A date range: one control, two dates, presets from the data\'s today', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;
  try {
    await withFreshCanvas(page, 'E2E mech M76 Date range', async (canvasId) => {
      // The demo data's today is 2026-09-30 (`dash_demo.as_of`): the presets count from it, as M66's
      // relative dates do. Both days of a range are included.
      const day = (r: Record<string, string>): string => r.order_ts.slice(0, 10);
      const between = (first: string, last: string) => pCount((r) => day(r) >= first && day(r) <= last);
      expect(between('2026-09-24', '2026-09-30'), 'the seeded data has orders in its own last week').toBeGreaterThan(0);

      // + a period asked for: its two days are drawn as one control with presets.
      const [from] = await addDashboardFilters(page, [{ label: 'Period', column: 'dash_demo.orders.order_ts', startsWith: ['2026-01-02', '2026-09-30'] }]);
      const to = from.replace('_from', '_to');
      const bar = page.locator('#formReportParameters');
      await expect(bar.locator(`#${from}_range`), 'one range control').toBeVisible();
      await expect(bar.locator(`#${from}_range #${to}`), 'the last day is inside the range').toBeVisible();
      await expect(bar.locator(`label[for="${to}"]`), 'and not drawn again on its own').toHaveCount(0);
      await expect(bar.locator(`#${from}_preset`), 'the defaults are days of the author\'s own').toHaveValue('');

      // + a count of orders in the period: a new widget on the orders follows both its days.
      const kpi = await eNewVisualWidget(page, 'orders');
      await expect(page.locator('#inputFilterValue-0-against')).toHaveText('Period');
      await expect(page.locator('#inputFilterValueTo-0-against'), 'and its last day').toHaveText('Period (to)');
      await addAggregation(page, 0, 'COUNT', 'order_id');
      await waitForAnswer(page);
      await switchToWidget(page, 'value');
      await g4ScalarIs(page, kpi, between('2026-01-02', '2026-09-30'), 'the defaults: 2 January to the data\'s today');

      // + a preset fills both days at once, from the data's today.
      await bar.locator(`#${from}_preset`).selectOption('last_7_days');
      await expect(bar.locator(`#${from}`)).toHaveValue('2026-09-24');
      await expect(bar.locator(`#${to}`)).toHaveValue('2026-09-30');
      await g4ScalarIs(page, kpi, between('2026-09-24', '2026-09-30'), 'the last 7 days end on the data\'s today');
      await bar.locator(`#${from}_preset`).selectOption('last_year');
      await expect(bar.locator(`#${from}`)).toHaveValue('2025-01-01');
      await expect(bar.locator(`#${to}`)).toHaveValue('2025-12-31');
      await g4ScalarIs(page, kpi, between('2025-01-01', '2025-12-31'), 'last year is the year before the data\'s');

      // − a day typed by hand is the reader's own: the preset says Custom, the count follows the days.
      await bar.locator(`#${from}_preset`).selectOption('year_to_date');
      await bar.locator(`#${from}`).fill('2026-09-02');
      await expect(bar.locator(`#${from}_preset`)).toHaveValue('');
      await g4ScalarIs(page, kpi, between('2026-09-02', '2026-09-30'), 'a typed first day');

      // + published: the page's own range, counted from the same today.
      let ids: Record<string, string[]> = {};
      await expect.poll(async () => {
        ids = await getCanvasComponentIds(page, canvasId);
        return (ids.value ?? []).length;
      }, { message: 'the saved canvas holds the number widget', timeout: 30_000, intervals: [1_000] }).toBe(1);
      const published = await publishDashboard(page);
      reportId = published.reportId;
      await openPublished(page, reportId);
      const pubBar = page.locator('#parameterBarContainer');
      await expect(pubBar.locator(`#${from}_range`), 'published, the same range control').toBeVisible({ timeout: 30_000 });
      await pPublishedNumberIs(page, ids.value[0], between('2026-01-02', '2026-09-30'), 'published, the defaults');
      await pubBar.locator(`#${from}_preset`).selectOption('quarter_to_date');
      await expect(pubBar.locator(`#${from}`)).toHaveValue('2026-07-01');
      await expect(pubBar.locator(`#${to}`)).toHaveValue('2026-09-30');
      await reloadDashboard(pubBar);
      await pPublishedNumberIs(page, ids.value[0], between('2026-07-01', '2026-09-30'),
        'published, the quarter to the data\'s today');
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

/** The values a select of the filter bar offers, sorted, its empty "no value" choice left out. */
async function m77Offered(bar: Locator, id: string): Promise<string[]> {
  const values = await bar.locator(`select#${id} option`).evaluateAll(
    (options) => options.map((o) => (o as HTMLOptionElement).value));
  return values.filter((v) => v !== '').sort();
}

test('(canvas mechanics) M77 Cascading filters: a city list that follows the country', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;
  try {
    await withFreshCanvas(page, 'E2E mech M77 Cascading filters', async (canvasId) => {
      const cities = frozenRows('geo_cities');
      const citiesOf = (code: string) => cities.filter((c) => c.country_code === code).map((c) => c.city).sort();
      expect(citiesOf('DE').length, 'the demo has German cities').toBeGreaterThan(1);
      expect(citiesOf('FR').length, 'and French ones').toBeGreaterThan(1);

      // + the city list's SELECT names ${country}: it offers the default country's cities.
      await addDashboardFilters(page, [
        { label: 'Country', column: 'dash_demo.geo_cities.country_code', startsWith: 'DE' },
        { label: 'City', asks: 'list', choices: 'SELECT city FROM dash_demo.geo_cities WHERE country_code = ${country} ORDER BY city', startsWith: 'Berlin' },
      ]);
      const bar = page.locator('#formReportParameters');
      await expect.poll(async () => m77Offered(bar, 'city'), { timeout: 20_000 }).toEqual(citiesOf('DE'));
      await expect(bar.locator('#city_dependsOn'), 'the form says what the list follows').toContainText('Country');

      // + the filter dialog names the filter the SELECT reads.
      await openFilters(page);
      await page.locator('#btnOpenFilter-city').click();
      await expect(page.locator('#paramOptionsUses-city')).toContainText('Asked again when Country changes');
      await closeFilters(page);

      // + a count of the cities the filters keep: one, Berlin. It follows the country by itself; the list of the cities is a SELECT of our own,
      //   made from no column, and is pointed to by hand.
      const kpi = await eNewVisualWidget(page, 'geo_cities');
      await expect(page.locator('#inputFilterValue-0-against')).toHaveText('Country');
      await addVisualFilter(page, 1, 'city', 'equals');
      await bindVisualFilterToParam(page, 1, 'city');
      await addAggregation(page, 0, 'COUNT', 'city_id');
      await waitForAnswer(page);
      await switchToWidget(page, 'value');
      await g4ScalarIs(page, kpi, 1, 'Berlin');

      // + another country: the list is France's, and Berlin, no longer offered, is no filter any more.
      await bar.locator('#country').selectOption('FR');
      await expect.poll(async () => m77Offered(bar, 'city'), { timeout: 20_000 }).toEqual(citiesOf('FR'));
      await g4ScalarIs(page, kpi, citiesOf('FR').length, 'no city picked: every city of France');
      await bar.locator('#city').selectOption('Lyon');
      await g4ScalarIs(page, kpi, 1, 'Lyon');

      // + published: the same list, asked again of the server when the country changes.
      let ids: Record<string, string[]> = {};
      await expect.poll(async () => {
        ids = await getCanvasComponentIds(page, canvasId);
        return (ids.value ?? []).length;
      }, { message: 'the saved canvas holds the number widget', timeout: 30_000, intervals: [1_000] }).toBe(1);
      const published = await publishDashboard(page);
      reportId = published.reportId;
      await openPublished(page, reportId);
      const pubBar = page.locator('#parameterBarContainer');
      await expect.poll(async () => m77Offered(pubBar, 'city'), { timeout: 30_000 }).toEqual(citiesOf('DE'));
      await pPublishedNumberIs(page, ids.value[0], 1, 'published, Berlin');
      await pubBar.locator('#country').selectOption('FR');
      await expect.poll(async () => m77Offered(pubBar, 'city'), { timeout: 30_000 }).toEqual(citiesOf('FR'));
      await pubBar.locator('#city').selectOption('Marseille');
      await reloadDashboard(pubBar);
      await pPublishedNumberIs(page, ids.value[0], 1, 'published, Marseille');
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

test('(canvas mechanics) M78 A long select can be searched; Apply and Reset on the published page', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;
  try {
    await withFreshCanvas(page, 'E2E mech M78 Search Apply Reset', async (canvasId) => {
      const cities = frozenRows('geo_cities').map((c) => c.city);
      expect(cities.length, 'a list long enough to search').toBeGreaterThan(10);
      const matching = (text: string) => cities.filter((c) => c.toLowerCase().includes(text)).sort();

      await addDashboardFilters(page, [{ label: 'City', column: 'dash_demo.geo_cities.city' }]);
      // + a long single select gets a search box; what is typed narrows the list.
      const bar = page.locator('#formReportParameters');
      await expect(bar.locator('#city_search')).toBeVisible();
      await bar.locator('#city_search').fill('ly');
      await expect.poll(async () => m77Offered(bar, 'city'), { timeout: 10_000 }).toEqual(matching('ly'));
      await bar.locator('#city').selectOption('Lyon');

      const kpi = await eNewVisualWidget(page, 'geo_cities');
      await addAggregation(page, 0, 'COUNT', 'city_id');
      await waitForAnswer(page);
      await switchToWidget(page, 'value');
      await g4ScalarIs(page, kpi, 1, 'Lyon');

      // − a search with no match leaves only the city the filter holds.
      await bar.locator('#city_search').fill('zzz');
      await expect.poll(async () => m77Offered(bar, 'city'), { timeout: 10_000 }).toEqual(['Lyon']);

      // + published: search, Apply at once, then Reset back to the defaults.
      let ids: Record<string, string[]> = {};
      await expect.poll(async () => {
        ids = await getCanvasComponentIds(page, canvasId);
        return (ids.value ?? []).length;
      }, { message: 'the saved canvas holds the number widget', timeout: 30_000, intervals: [1_000] }).toBe(1);
      const published = await publishDashboard(page);
      reportId = published.reportId;
      await openPublished(page, reportId);
      const pubBar = page.locator('#parameterBarContainer');
      await pPublishedNumberIs(page, ids.value[0], cities.length, 'published, no city: every city');
      await pubBar.locator('#city_search').fill('mar');
      await expect.poll(async () => m77Offered(pubBar, 'city'), { timeout: 10_000 }).toEqual(matching('mar'));
      await pubBar.locator('#city').selectOption('Marseille');
      await pubBar.locator('#btnReloadDashboard').click();
      await expect(pubBar.locator('#btnConfirmReload'), 'Apply asks nothing').toHaveCount(0);
      await pPublishedNumberIs(page, ids.value[0], 1, 'published, Marseille');
      await pubBar.locator('#btnResetDashboard').click();
      await pPublishedNumberIs(page, ids.value[0], cities.length, 'Reset: the default, every city');
      await expect(pubBar.locator('#city_search'), 'and the search is cleared').toHaveValue('');
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

/** What a download holds, as text. */
async function m79Text(download: Download): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of await download.createReadStream()) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString('utf8');
}

test('(canvas mechanics) M79 The menu on a published tile: CSV, PNG, maximise, refresh', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;
  try {
    await withFreshCanvas(page, 'E2E mech M79 Tile menu', async (canvasId) => {
      const orders = frozenRows('orders');
      const channels = [...new Set(orders.map((o) => o.channel))];

      // A chart and a table of orders per channel.
      await eNewVisualWidget(page, 'orders');
      await addAggregation(page, 0, 'COUNT', 'order_id');
      await addGroupBy(page, 'channel');
      await waitForAnswer(page);
      await switchToWidget(page, 'chart');
      await eNewVisualWidget(page, 'orders');
      await addAggregation(page, 0, 'COUNT', 'order_id');
      await addGroupBy(page, 'channel');
      await waitForAnswer(page);
      await switchToWidget(page, 'tabulator');
      // The published tiles carry the component ids the export gives the widgets.
      let ids: Record<string, string[]> = {};
      await expect.poll(async () => {
        ids = await getCanvasComponentIds(page, canvasId);
        return (ids.chart ?? []).length === 1 && (ids.tabulator ?? []).length === 1;
      }, { message: 'the saved canvas names the chart and the table', timeout: 30_000, intervals: [1_000] }).toBe(true);
      const chart = ids.chart[0];
      const table = ids.tabulator[0];
      const published = await publishDashboard(page);
      reportId = published.reportId;
      await openPublished(page, reportId);

      // + the table's CSV: a header and a line per channel, its numbers the frozen rows'.
      await page.locator(`[id="widgetMenu-${table}"]`).click();
      await expect(page.locator(`[id="widgetMenuPng-${table}"]`), 'a table is not a picture').toHaveCount(0);
      const [csv] = await Promise.all([
        page.waitForEvent('download'),
        page.locator(`[id="widgetMenuCsv-${table}"]`).click(),
      ]);
      expect(csv.suggestedFilename()).toMatch(/\.csv$/);
      const lines = (await m79Text(csv)).trim().split(/\r?\n/);
      expect(lines.length, 'a header and one line per channel').toBe(channels.length + 1);
      const total = lines.slice(1).reduce((sum, line) => sum + Number(line.split(',').pop()), 0);
      expect(total, 'the counts add up to every order').toBe(orders.length);

      // + the chart as a PNG.
      await page.locator(`[id="widgetMenu-${chart}"]`).click();
      const [png] = await Promise.all([
        page.waitForEvent('download'),
        page.locator(`[id="widgetMenuPng-${chart}"]`).click(),
      ]);
      expect(png.suggestedFilename()).toMatch(/\.png$/);
      const head = await m79Text(png);
      expect(head.length, 'an image was saved').toBeGreaterThan(100);

      // + maximise fills the page with the tile; Escape gives it its place back.
      const chartTile = page.locator('.grid-item', { has: page.locator(`[id="widgetMenu-${chart}"]`) });
      await page.locator(`[id="widgetMenu-${chart}"]`).click();
      await page.locator(`[id="widgetMenuMaximise-${chart}"]`).click();
      await expect(chartTile).toHaveClass(/rb-tile-maximised/);
      await page.keyboard.press('Escape');
      await expect(chartTile).not.toHaveClass(/rb-tile-maximised/);

      // + refresh draws the tile again from a new element: the old one is gone, the rows are back.
      await page.evaluate((cid) => {
        const el = document.querySelector(`[component-id="${cid}"]`) as (HTMLElement & { __m79?: boolean }) | null;
        if (el) el.__m79 = true;
      }, table);
      await page.locator(`[id="widgetMenu-${table}"]`).click();
      await page.locator(`[id="widgetMenuRefresh-${table}"]`).click();
      await expect.poll(async () => page.evaluate((cid) => {
        const el = document.querySelector(`[component-id="${cid}"]`) as (HTMLElement & { __m79?: boolean }) | null;
        return !!el && el.__m79 !== true;
      }, table), { message: 'a new element took the tile', timeout: 15_000 }).toBe(true);
      await pWaitCells(page, table, (cells) => cells.length === channels.length, 'the refreshed table has its rows');
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

/** Where each tile of the published grid sits, against the grid's own width. */
async function m80Tiles(page: Page): Promise<Array<{ share: number; left: number; top: number; bottom: number }>> {
  return page.evaluate(() => {
    const grid = document.querySelector('.dashboard-grid') as HTMLElement;
    const g = grid.getBoundingClientRect();
    return Array.from(grid.children).map((tile) => {
      const r = tile.getBoundingClientRect();
      return { share: r.width / g.width, left: r.left - g.left, top: r.top, bottom: r.bottom };
    });
  });
}

test('(canvas mechanics) M80 On a phone the published dashboard is one column', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;
  const wideViewport = page.viewportSize();
  try {
    await withFreshCanvas(page, 'E2E mech M80 Phone layout', async (canvasId) => {
      const channels = new Set(frozenRows('orders').map((o) => o.channel));

      // A chart and a table of orders per channel, side by side.
      const chart = await eNewVisualWidget(page, 'orders');
      await addAggregation(page, 0, 'COUNT', 'order_id');
      await addGroupBy(page, 'channel');
      await waitForAnswer(page);
      await switchToWidget(page, 'chart');
      await placeWidget(page, { x: 0, y: 0, w: 6, h: 4 }, chart);
      const orders = await eNewVisualWidget(page, 'orders');
      await addAggregation(page, 0, 'COUNT', 'order_id');
      await addGroupBy(page, 'channel');
      await waitForAnswer(page);
      await switchToWidget(page, 'tabulator');
      await placeWidget(page, { x: 6, y: 0, w: 6, h: 4 }, orders);
      const published = await publishDashboard(page);
      reportId = published.reportId;
      let tables: string[] = [];
      await expect.poll(async () => (tables = (await getCanvasComponentIds(page, canvasId)).tabulator ?? []).length,
        { message: 'the saved canvas names the table', timeout: 30_000, intervals: [1_000] }).toBe(1);
      const table = tables[0];
      await openPublished(page, reportId);
      await pWaitCells(page, table, (cells) => cells.length === channels.size, 'the table has its rows');

      // + on a wide screen the two tiles share the row.
      const wide = await m80Tiles(page);
      expect(wide.length).toBe(2);
      expect(wide[0].share, 'half the row').toBeLessThan(0.6);
      expect(wide[1].top, 'the same row').toBeCloseTo(wide[0].top, 0);

      // + on a phone each tile is the full width, one under the other, in the canvas's order.
      await page.setViewportSize({ width: 390, height: 844 });
      await expect.poll(async () => (await m80Tiles(page)).every((t) => t.share > 0.98 && Math.abs(t.left) < 1),
        { message: 'every tile takes the full width', timeout: 15_000, intervals: [500] }).toBe(true);
      const narrow = await m80Tiles(page);
      expect(narrow[1].top, 'the table under the chart').toBeGreaterThanOrEqual(narrow[0].bottom);
      expect(await page.evaluate(() => {
        const root = document.querySelector('.rb-dashboard-root') as HTMLElement;
        return root.scrollWidth <= root.clientWidth + 1;
      }), 'nothing runs off the side').toBe(true);
      await pWaitCells(page, table, (cells) => cells.length === channels.size, 'the table still shows its rows');
    });
  } finally {
    if (wideViewport) await page.setViewportSize(wideViewport);
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

/** Click the country cell of the row a table draws for `code` (`tabCell-<cid>-<row>-country_code`). */
async function m81ClickCountry(page: Page, componentId: string, code: string): Promise<void> {
  const cell = page.locator(`[id^="tabCell-${componentId}-"][id$="-country_code"]`, { hasText: code }).first();
  await expect(cell, `the table draws a row for ${code}`).toBeVisible({ timeout: 30_000 });
  await cell.click();
}

/** The rows the drill panel holds, read off its table's own data. */
async function m81Rows(page: Page): Promise<Array<Record<string, unknown>>> {
  const table = page.locator('#widgetDrillModal rb-tabulator');
  if ((await table.count()) === 0) return [];
  return table.first().evaluate((el) => ((el as unknown as { data?: Array<Record<string, unknown>> }).data ?? []));
}

test('(canvas mechanics) M81 A click on a bar or a table row opens the rows behind it', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;
  try {
    await withFreshCanvas(page, 'E2E mech M81 Rows behind a click', async (canvasId) => {
      const cities = frozenRows('geo_cities');
      const kept = (code: string) => cities.filter((c) => c.country_code === code && c.city !== 'Berlin');
      expect(kept('DE').length, 'German cities other than Berlin').toBeGreaterThan(1);
      expect(kept('FR').length, 'and French ones').toBeGreaterThan(1);
      const rowsAre = async (code: string, message: string) => {
        await expect.poll(async () => (await m81Rows(page)).length, { message, timeout: 30_000, intervals: [500] })
          .toBe(kept(code).length);
        const rows = await m81Rows(page);
        expect(rows.every((r) => r.country_code === code && r.city !== 'Berlin'),
          `${message}: the rows of ${code}, Berlin filtered out as the widget filters it`).toBe(true);
      };

      // A chart and a table of the cities per country, Berlin filtered out.
      const chartW = await eNewVisualWidget(page, 'geo_cities');
      await addVisualFilter(page, 0, 'city', 'not_equals', 'Berlin');
      await addAggregation(page, 0, 'COUNT', 'city_id');
      await addGroupBy(page, 'country_code');
      await waitForAnswer(page);
      await switchToWidget(page, 'chart');
      const tableW = await eNewVisualWidget(page, 'geo_cities');
      await addVisualFilter(page, 0, 'city', 'not_equals', 'Berlin');
      await addAggregation(page, 0, 'COUNT', 'city_id');
      await addGroupBy(page, 'country_code');
      await waitForAnswer(page);
      await switchToWidget(page, 'tabulator');

      // + Canvas: the bar DE opens the German rows, under the widget's own filter.
      await pClickBar(page.locator(`[id="widgetViz-${chartW}"]`), 'DE');
      await expect(page.locator('#widgetDrillModal'), 'the rows open').toBeVisible({ timeout: 30_000 });
      await expect(page.locator('#widgetDrillTitle'), 'and say which group').toHaveText('Rows: Country code DE');
      await rowsAre('DE', 'canvas, a bar');
      await page.locator('#btnWidgetDrillClose').click();
      await expect(page.locator('#widgetDrillModal')).toHaveCount(0);

      // + Canvas: the table's FR row opens the French rows; Escape puts them away.
      await m81ClickCountry(page, tableW, 'FR');
      await rowsAre('FR', 'canvas, a row');
      await page.keyboard.press('Escape');
      await expect(page.locator('#widgetDrillModal')).toHaveCount(0);

      // + published: the same clicks open the same rows, asked of the report.
      let ids: Record<string, string[]> = {};
      await expect.poll(async () => {
        ids = await getCanvasComponentIds(page, canvasId);
        return (ids.chart ?? []).length === 1 && (ids.tabulator ?? []).length === 1;
      }, { message: 'the saved canvas names the chart and the table', timeout: 30_000, intervals: [1_000] }).toBe(true);
      const published = await publishDashboard(page);
      reportId = published.reportId;
      await openPublished(page, reportId);
      await pClickBar(page.locator(`[id="widgetChart-${ids.chart[0]}"]`), 'DE');
      await expect(page.locator('#widgetDrillModal'), 'published, the rows open').toBeVisible({ timeout: 30_000 });
      await rowsAre('DE', 'published, a bar');
      await page.locator('#btnWidgetDrillClose').click();
      await expect(page.locator('#widgetDrillModal')).toHaveCount(0);
      await m81ClickCountry(page, ids.tabulator[0], 'FR');
      await rowsAre('FR', 'published, a row');
      await page.keyboard.press('Escape');
      await expect(page.locator('#widgetDrillModal')).toHaveCount(0);
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

test('(canvas mechanics) M82 Dashboard settings: refresh every N minutes; a page made for paper', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;
  try {
    await withFreshCanvas(page, 'E2E mech M82 Auto refresh and print', async (canvasId) => {
      const channels = new Set(frozenRows('orders').map((o) => o.channel));

      // A filter, and a table of the orders per channel it narrows.
      const [least] = await addDashboardFilters(page, [{ label: 'Minimum total', asks: 'number', startsWith: 0 }]);
      await eNewVisualWidget(page, 'orders');
      await addVisualFilter(page, 0, 'total_amount', 'greater_or_equal');
      await bindVisualFilterToParam(page, 0, least);
      await addAggregation(page, 0, 'COUNT', 'order_id');
      await addGroupBy(page, 'channel');
      await waitForAnswer(page);
      await switchToWidget(page, 'tabulator');

      // + the settings dialog: minutes, a whole number from 1 up, or nothing for never.
      await page.locator('#btnDashboardSettings').click();
      await expect(page.locator('#dashboardSettings')).toBeVisible();
      await page.locator('#inputAutoRefresh').fill('ten');
      await expect(page.locator('#inputAutoRefresh-problem')).toBeVisible();
      await page.locator('#inputAutoRefresh').fill('1');
      await expect(page.locator('#autoRefreshHint')).toContainText('every 1 minute');
      await page.locator('#btnCloseDashboardSettings').click();
      await expect(page.locator('#dashboardSettings')).toHaveCount(0);
      await expect.poll(async () => {
        const response = await page.request.get(`http://localhost:9090/api/canvases/${canvasId}`);
        const state = JSON.parse(((await response.json()) as { state: string }).state);
        return state.dashboardSettings?.autoRefreshMinutes;
      }, { message: 'the canvas keeps the setting', timeout: 30_000, intervals: [1_000] }).toBe(1);

      let tables: string[] = [];
      await expect.poll(async () => (tables = (await getCanvasComponentIds(page, canvasId)).tabulator ?? []).length,
        { message: 'the saved canvas names the table', timeout: 30_000, intervals: [1_000] }).toBe(1);
      const table = tables[0];
      const published = await publishDashboard(page);
      reportId = published.reportId;
      await openPublished(page, reportId);
      await pWaitCells(page, table, (cells) => cells.length === channels.size, 'the table has its rows');
      await expect(page.locator('.rb-dashboard-root')).toHaveAttribute('data-auto-refresh', '1');

      // + a minute later the tile asks again by itself: a new element in its place, the rows back.
      await page.evaluate((cid) => {
        const el = document.querySelector(`[component-id="${cid}"]`) as (HTMLElement & { __m82?: boolean }) | null;
        if (el) el.__m82 = true;
      }, table);
      await expect.poll(async () => page.evaluate((cid) => {
        const el = document.querySelector(`[component-id="${cid}"]`) as (HTMLElement & { __m82?: boolean }) | null;
        return !!el && el.__m82 !== true;
      }, table), { message: 'the dashboard refreshed itself', timeout: 100_000, intervals: [2_000] }).toBe(true);
      await pWaitCells(page, table, (cells) => cells.length === channels.size, 'the refreshed table has its rows');

      // + on paper: the filters keep their values and lose their buttons, the tile menu is gone, no
      //   tile is cut in two, the page is white.
      await page.emulateMedia({ media: 'print' });
      try {
        await expect(page.locator('#btnReloadDashboard')).toBeHidden();
        await expect(page.locator(`#${least}`)).toBeVisible();
        await expect(page.locator(`[id="widgetMenu-${table}"]`)).toBeHidden();
        const looks = await page.evaluate(() => {
          const root = document.querySelector('.rb-dashboard-root') as HTMLElement;
          const tile = document.querySelector('.rb-dashboard-root .grid-item') as HTMLElement;
          return { background: getComputedStyle(root).backgroundColor, breakInside: getComputedStyle(tile).breakInside };
        });
        expect(looks.background, 'a white page').toBe('rgb(255, 255, 255)');
        expect(looks.breakInside, 'no tile cut in two').toBe('avoid');
      } finally {
        await page.emulateMedia({ media: 'screen' });
      }
      await expect(page.locator('#btnReloadDashboard'), 'on screen the buttons are back').toBeVisible();
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

test('(canvas mechanics) M83 A click still filters after Apply and after a tile\'s Refresh', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;
  try {
    await withFreshCanvas(page, 'E2E mech M83 Clicks after Apply', async (canvasId) => {
      const web = (r: Record<string, string>) => r.channel === 'web';

      // A filter, a KPI of the orders it narrows, and a bar chart whose clicks filter the dashboard.
      const [least] = await addDashboardFilters(page, [{ label: 'Minimum total', asks: 'number', startsWith: 0 }]);
      await eNewVisualWidget(page, 'orders');
      await addVisualFilter(page, 0, 'total_amount', 'greater_or_equal');
      await bindVisualFilterToParam(page, 0, least);
      await addAggregation(page, 0, 'COUNT', 'order_id');
      await waitForAnswer(page);
      await switchToWidget(page, 'value');
      await eNewVisualWidget(page, 'orders');
      await addAggregation(page, 0, 'COUNT', 'order_id');
      await addGroupBy(page, 'channel');
      await waitForAnswer(page);
      await switchToWidget(page, 'chart');
      await setChartType(page, 'bar');
      await setClicksFilter(page, 'chart', true);

      let ids: Record<string, string[]> = {};
      await expect.poll(async () => {
        ids = await getCanvasComponentIds(page, canvasId);
        return (ids.value ?? []).length === 1 && (ids.chart ?? []).length === 1;
      }, { message: 'the saved canvas names the KPI and the chart', timeout: 30_000, intervals: [1_000] }).toBe(true);
      const kpi = ids.value[0];
      const chart = ids.chart[0];
      const published = await publishDashboard(page);
      reportId = published.reportId;
      await openPublished(page, reportId);
      const chartEl = () => page.locator(`[id="widgetChart-${chart}"]`);
      const bar = page.locator('#parameterBarContainer');
      await pPublishedNumberIs(page, kpi, pOrders.length, 'every order');

      // + a click selects the web orders.
      await pClickBar(chartEl(), 'web');
      await pPublishedNumberIs(page, kpi, pCount(web), 'a click: the web orders');

      // + Apply keeps the click's selection: the tiles come back still filtered by it.
      await reloadDashboard(bar);
      await pPublishedNumberIs(page, kpi, pCount(web), 'after Apply, still the web orders');
      await expect(page.locator('[id="btnRemoveSelection-channel-web"]'), 'and its chip').toBeVisible();

      // + the chart Apply put on the page still hears clicks: a second click takes the selection back.
      await pClickBar(chartEl(), 'web');
      await pPublishedNumberIs(page, kpi, pOrders.length, 'a click after Apply brings every order back');
      await expect(page.locator('#selectionBar')).toHaveCount(0);

      // + a tile's Refresh puts a new chart in its place, and its clicks filter too.
      await page.locator(`[id="widgetMenu-${chart}"]`).click();
      await page.locator(`[id="widgetMenuRefresh-${chart}"]`).click();
      await pClickBar(chartEl(), 'web');
      await pPublishedNumberIs(page, kpi, pCount(web), 'a click after Refresh: the web orders');
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

test('(canvas mechanics) M84 A title and a subtitle over a widget, in the Canvas and published', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;
  try {
    await withFreshCanvas(page, 'E2E mech M84 Widget titles', async (canvasId) => {
      // A KPI left as it is, and a bar chart of the orders per channel that gets a title.
      const kpi = await eNewVisualWidget(page, 'orders');
      await addAggregation(page, 0, 'COUNT', 'order_id');
      await waitForAnswer(page);
      await switchToWidget(page, 'value');
      const chart = await eNewVisualWidget(page, 'orders');
      await addAggregation(page, 0, 'COUNT', 'order_id');
      await addGroupBy(page, 'channel');
      await waitForAnswer(page);
      await switchToWidget(page, 'chart');
      await setChartType(page, 'bar');

      // + a chart says by itself what it shows. Where a heading over it says that already, its title is switched off, and on again.
      const chartTitle = page.locator(`[id="widgetTitle-${chart}"]`);
      await expect(chartTitle).toHaveText('Order count by channel');
      const named = await reach(page, '#chkWidgetTitle');
      await named.uncheck();
      await expect(chartTitle, 'the chart alone').toHaveCount(0);
      await named.check();
      await expect(chartTitle).toHaveText('Order count by channel');

      // + the title stands at the top of the Display tab, the subtitle under More options; what is typed is over the widget at once.
      await setWidgetTitle(page, 'Orders by channel');
      await setWidgetSubtitle(page, 'Every order, <b>as placed</b>');
      await expect(chartTitle).toHaveText('Orders by channel');
      await expect(page.locator(`[id="widgetSubtitle-${chart}"]`), 'shown as typed, never as markup')
        .toHaveText('Every order, <b>as placed</b>');
      await expect(page.locator(`[id="widgetTitle-${kpi}"]`), 'a KPI with no title is called after its column').toHaveText('Order count');
      // − a number without a name says nothing: its name can be another one, and it cannot be switched off.
      await selectWidget(page, kpi);
      await openDisplayTab(page);
      await reach(page, '#inputWidgetSubtitle');
      await expect(page.locator('#chkWidgetTitle')).toHaveCount(0);

      // + the published tiles say the same.
      let ids: Record<string, string[]> = {};
      await expect.poll(async () => {
        ids = await getCanvasComponentIds(page, canvasId);
        return (ids.value ?? []).length === 1 && (ids.chart ?? []).length === 1;
      }, { message: 'the saved canvas names the KPI and the chart', timeout: 30_000, intervals: [1_000] }).toBe(true);
      await expect.poll(async () => {
        const response = await page.request.get(`http://localhost:9090/api/canvases/${canvasId}`);
        const state = JSON.parse(((await response.json()) as { state: string }).state);
        return (state.widgets as { type: string; displayConfig?: { widgetSubtitle?: string } }[])
          .find((w) => w.type === 'chart')?.displayConfig?.widgetSubtitle;
      }, { message: 'the canvas keeps the subtitle', timeout: 30_000, intervals: [1_000] })
        .toBe('Every order, <b>as placed</b>');
      const published = await publishDashboard(page);
      reportId = published.reportId;
      await openPublished(page, reportId);
      await expect(page.locator(`[id="tileTitle-${ids.chart[0]}"]`)).toHaveText('Orders by channel');
      await expect(page.locator(`[id="tileSubtitle-${ids.chart[0]}"]`)).toHaveText('Every order, <b>as placed</b>');
      await expect(page.locator(`[id="tileTitle-${ids.value[0]}"]`)).toHaveText('Order count');
      await expect(page.locator(`[id="widgetChart-${ids.chart[0]}"]`), 'and the chart under them').toBeVisible();
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

/** The data labels a chart wrote on itself last (#24), read off its Chart.js instance. */
async function cValueLabels(chart: Locator): Promise<string[] | null> {
  if ((await chart.count()) === 0) return null;
  return chart.evaluate((el) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const instance = (((el.getRootNode() as ShadowRoot).host ?? el) as any).getChartInstance?.();
    return instance ? ((instance.$rbValueLabels as string[] | undefined) ?? []) : null;
  });
}

test('(canvas mechanics) M85 Data labels on the bars, in the Canvas and published', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;
  try {
    await withFreshCanvas(page, 'E2E mech M85 Data labels', async (canvasId) => {
      // Each channel's order count, as a label reads it.
      const expected = pChannels.map((c) => pCount((r) => r.channel === c).toLocaleString('en-US')).sort();
      const chart = await eNewVisualWidget(page, 'orders');
      await addAggregation(page, 0, 'COUNT', 'order_id');
      await addGroupBy(page, 'channel');
      await waitForAnswer(page);
      await switchToWidget(page, 'chart');
      await setChartType(page, 'bar');
      await cWaitChart(page, chart, (s) => cSame([...new Set(s.labels)], pChannels), 'a bar per channel');

      // - as it was: no labels on the bars.
      await expect.poll(async () => cValueLabels(cViz(page, chart)), { message: 'no labels yet', timeout: 30_000 })
        .toEqual([]);

      // + on: one label per bar, its count.
      await setChart(page, { written: 'number' });
      await expect.poll(async () => (await cValueLabels(cViz(page, chart)))?.slice().sort(),
        { message: 'the Canvas writes each count on its bar', timeout: 30_000, intervals: [1_000] }).toEqual(expected);

      // + the published chart writes the same labels.
      let charts: string[] = [];
      await expect.poll(async () => (charts = (await getCanvasComponentIds(page, canvasId)).chart ?? []).length,
        { message: 'the saved canvas names the chart', timeout: 30_000, intervals: [1_000] }).toBe(1);
      await eStoredWidgets(page, canvasId, (w) => w[0]?.displayConfig?.dslConfig?.valueLabels === true);
      const published = await publishDashboard(page);
      reportId = published.reportId;
      await openPublished(page, reportId);
      await expect.poll(async () => (await cValueLabels(page.locator(`[id="widgetChart-${charts[0]}"]`)))?.slice().sort(),
        { message: 'the published chart writes the same counts', timeout: 60_000, intervals: [1_000] }).toEqual(expected);
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

/** How a drawn chart stacks (#25): its value axis's stacked and max, and each stack's total. */
async function cStacks(chart: Locator): Promise<{ stacked: unknown; max: unknown; totals: number[] } | null> {
  if ((await chart.count()) === 0) return null;
  return chart.evaluate((el) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const instance = (((el.getRootNode() as ShadowRoot).host ?? el) as any).getChartInstance?.();
    if (!instance) return null;
    const y = instance.config.options?.scales?.y ?? {};
    const datasets: { data: unknown[] }[] = instance.data.datasets ?? [];
    const length = Math.max(0, ...datasets.map((ds) => ds.data.length));
    const totals = Array.from({ length }, (_, j) =>
      Math.round(datasets.reduce((sum, ds) => sum + (Number(ds.data[j]) || 0), 0) * 100) / 100);
    return { stacked: y.stacked, max: y.max, totals };
  });
}

test('(canvas mechanics) M86 Stacked areas, and bars stacked to 100%, in the Canvas and published', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;
  try {
    await withFreshCanvas(page, 'E2E mech M86 Stacking', async (canvasId) => {
      // The orders per quarter, split by channel.
      const quarters = new Set(frozenRows('orders').map((o) => `${o.order_ts.slice(0, 4)}-${Math.ceil(Number(o.order_ts.slice(5, 7)) / 3)}`)).size;
      const chart = await eNewVisualWidget(page, 'orders');
      await addAggregation(page, 0, 'COUNT', 'order_id');
      await addGroupBy(page, 'order_ts');
      await setTimeBucket(page, 'order_ts', 'quarter');
      await addGroupBy(page, 'channel');
      await waitForAnswer(page);
      await switchToWidget(page, 'chart');

      // + an area chart stacks by itself, and can be told not to.
      await setChartType(page, 'area');
      await expect.poll(async () => (await cStacks(cViz(page, chart)))?.stacked,
        { message: 'an area chart stacks by itself', timeout: 30_000, intervals: [1_000] }).toBe(true);
      await setChart(page, { stacked: 'off' });
      await expect.poll(async () => (await cStacks(cViz(page, chart)))?.stacked,
        { message: 'off: the areas overlap', timeout: 30_000, intervals: [1_000] }).toBe(false);
      await eStoredWidgets(page, canvasId, (w) => w[0]?.displayConfig?.dslConfig?.stacked === false);

      // + the bars stacked to 100%: every quarter's stack makes 100.
      await setChart(page, { type: 'bar', stacked: 'percent' });
      const every100 = (s: { stacked: unknown; max: unknown; totals: number[] } | null) =>
        !!s && s.stacked === true && s.max === 100 && s.totals.length === quarters && s.totals.every((t) => t === 100);
      await expect.poll(async () => every100(await cStacks(cViz(page, chart))),
        { message: 'each quarter is 100%', timeout: 30_000, intervals: [1_000] }).toBe(true);
      await eStoredWidgets(page, canvasId, (w) => w[0]?.displayConfig?.dslConfig?.stacked === 'percent');

      // + the published chart draws the same shares.
      let charts: string[] = [];
      await expect.poll(async () => (charts = (await getCanvasComponentIds(page, canvasId)).chart ?? []).length,
        { message: 'the saved canvas names the chart', timeout: 30_000, intervals: [1_000] }).toBe(1);
      const published = await publishDashboard(page);
      reportId = published.reportId;
      await openPublished(page, reportId);
      await expect.poll(async () => every100(await cStacks(page.locator(`[id="widgetChart-${charts[0]}"]`))),
        { message: 'published, each quarter is 100% too', timeout: 60_000, intervals: [1_000] }).toBe(true);
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

/** A drawn chart's value-axis tick labels, as Chart.js wrote them. */
async function cValueTicks(chart: Locator): Promise<string[] | null> {
  if ((await chart.count()) === 0) return null;
  return chart.evaluate((el) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const instance = (((el.getRootNode() as ShadowRoot).host ?? el) as any).getChartInstance?.();
    if (!instance?.scales?.y) return null;
    return (instance.scales.y.ticks as { label: unknown }[]).map((t) => String(t.label));
  });
}

test('(canvas mechanics) M87 A chart written in a number format, in the Canvas and published', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;
  try {
    await withFreshCanvas(page, 'E2E mech M87 Chart number format', async (canvasId) => {
      const compact = (n: number) => n.toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 1 });
      const expected = pChannels.map((c) => compact(pCount((r) => r.channel === c))).sort();
      // Every tick but zero is written short: 4K, 8K, 12K.
      const shortTicks = (ticks: string[] | null) =>
        !!ticks && ticks.length > 1 && ticks.every((t) => t === '0' || /^\d+(\.\d)?K$/.test(t));

      const chart = await eNewVisualWidget(page, 'orders');
      await addAggregation(page, 0, 'COUNT', 'order_id');
      await addGroupBy(page, 'channel');
      await waitForAnswer(page);
      await switchToWidget(page, 'chart');
      await setChartType(page, 'bar');
      await cWaitChart(page, chart, (s) => cSame([...new Set(s.labels)], pChannels), 'a bar per channel');

      // - as it was: Chart.js writes the ticks in full (12,000).
      await expect.poll(async () => shortTicks(await cValueTicks(cViz(page, chart))),
        { message: 'full numbers on the axis', timeout: 30_000 }).toBe(false);

      // + Short numbers: the axis and the labels read 13.2K, the way a table column and a KPI write it.
      await setChart(page, { written: 'number', compact: true });
      await expect.poll(async () => shortTicks(await cValueTicks(cViz(page, chart))),
        { message: 'the axis is written short', timeout: 30_000, intervals: [1_000] }).toBe(true);
      await expect.poll(async () => (await cValueLabels(cViz(page, chart)))?.slice().sort(),
        { message: 'and so are the labels', timeout: 30_000, intervals: [1_000] }).toEqual(expected);

      // + published, the same.
      let charts: string[] = [];
      await expect.poll(async () => (charts = (await getCanvasComponentIds(page, canvasId)).chart ?? []).length,
        { message: 'the saved canvas names the chart', timeout: 30_000, intervals: [1_000] }).toBe(1);
      await eStoredWidgets(page, canvasId, (w) => w[0]?.displayConfig?.dslConfig?.compact === true);
      const published = await publishDashboard(page);
      reportId = published.reportId;
      await openPublished(page, reportId);
      const pub = () => page.locator(`[id="widgetChart-${charts[0]}"]`);
      await expect.poll(async () => shortTicks(await cValueTicks(pub())),
        { message: 'the published axis is written short', timeout: 60_000, intervals: [1_000] }).toBe(true);
      await expect.poll(async () => (await cValueLabels(pub()))?.slice().sort(),
        { message: 'and its labels', timeout: 30_000, intervals: [1_000] }).toEqual(expected);
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

/** The text of a table's totals row in one column, digits only. */
async function tTotal(table: Locator, field: string): Promise<string> {
  const cell = table.locator(`.tabulator-calcs-bottom .tabulator-cell[tabulator-field="${field}"]`).first();
  if ((await cell.count()) === 0) return '';
  return (await cell.innerText()).replace(/[^0-9]/g, '');
}

/** How many of a table's drawn cells carry a highlight of this kind. */
async function tHighlighted(table: Locator, kind: string): Promise<number> {
  return table.locator(`.tabulator-row:not(.tabulator-calcs) [data-rb-highlight="${kind}"]`).count();
}

test('(canvas mechanics) M88 Tables: a line of totals, search, dragged columns, highlights; Canvas and published', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;
  try {
    await withFreshCanvas(page, 'E2E mech M88 Table extras', async (canvasId) => {
      const webOrders = pCount((r) => r.channel === 'web');
      const largest = Math.max(...pChannels.map((c) => pCount((r) => r.channel === c)));
      const table = await eNewVisualWidget(page, 'orders');
      await addAggregation(page, 0, 'COUNT', 'order_id');
      await addGroupBy(page, 'channel');
      await waitForAnswer(page);
      await switchToWidget(page, 'tabulator');
      await pWaitRows(page, table, (rows) => rows.length === pChannels.length, 'a row per channel');
      const canvasTable = page.locator(`[id="widgetViz-${table}"]`);

      // + the totals row sums the counts: every order.
      await setTabulatorOptions(page, { totals: true });
      await expect.poll(async () => tTotal(page.locator(`[id="widgetViz-${table}"]`), 'order_id_count'),
        { message: 'the Canvas totals row', timeout: 30_000, intervals: [1_000] }).toBe(String(pOrders.length));
      // + the line at the end averages the counts instead, or leaves this column out. The column is as wide as it is told to be.
      await openColumnSettings(page, table, 'order_id_count');
      const total = (kind: 'sum' | 'avg' | 'none') => page.locator(`#btnColumnTotal-${kind}`).click();
      const atTheEnd = async () => tTotal(canvasTable, 'order_id_count').catch(() => '');
      await total('avg');
      await expect.poll(atTheEnd, { message: 'the average of the counts', timeout: 15_000 }).toBe(String(pOrders.length / pChannels.length));
      await total('none');
      await expect.poll(atTheEnd, { message: 'nothing under this column', timeout: 15_000 }).toBe('');
      await total('sum');
      await expect.poll(atTheEnd, { message: 'their sum again', timeout: 15_000 }).toBe(String(pOrders.length));
      const width = await reach(page, '#inputColumnWidth');
      const drawnWide = async () => page.locator(`[id="tabHeading-${table}-order_id_count"]`).evaluate((col) => (col as HTMLElement).offsetWidth);
      await width.fill('300');
      await width.press('Enter');
      await expect.poll(drawnWide, { message: 'as wide as typed', timeout: 15_000 }).toBe(300);
      // − a column nobody could read is refused, and said so; an empty box gives the width back to the table.
      await width.fill('5');
      await width.press('Enter');
      await expect(page.locator('#inputColumnWidth-problem')).toContainText('40 is the least');
      expect(await drawnWide(), 'the last good width stays').toBe(300);
      await width.fill('');
      await width.press('Enter');
      await expect.poll(drawnWide, { message: 'the table decides again', timeout: 15_000 }).not.toBe(300);
      await closeColumnSettings(page);

      // + a search box over each column narrows the rows.
      await setTabulatorOptions(page, { search: true });
      const channelFilter = page.locator(`[id="tabHeadingFilter-${table}-channel"]`);
      await expect(channelFilter, 'a search box over the channels').toBeVisible({ timeout: 30_000 });
      // Tabulator searches as keys are let go: the box is typed into, not just filled.
      await channelFilter.fill('web');
      await channelFilter.press('End');
      await expect.poll(async () => canvasTable.locator('.tabulator-row:not(.tabulator-calcs)').count(),
        { message: 'only the web row is left', timeout: 30_000, intervals: [1_000] }).toBe(1);
      await channelFilter.fill('');
      await channelFilter.press('End');

      // + highlights: a bar in every count, then one colour above a line only the biggest channel crosses.
      await openColumnSettings(page, table, 'order_id_count');
      await page.locator('#selectColumnHighlight').selectOption('bars');
      await expect.poll(async () => tHighlighted(page.locator(`[id="widgetViz-${table}"]`), 'bars'),
        { message: 'a bar in every count', timeout: 30_000, intervals: [1_000] }).toBe(pChannels.length);
      await page.locator('#selectColumnHighlight').selectOption('above');
      await page.locator('#inputColumnHighlightValue').fill(String(largest - 1));
      await page.locator('#inputColumnHighlightValue').press('Enter');
      await expect.poll(async () => tHighlighted(page.locator(`[id="widgetViz-${table}"]`), 'above'),
        { message: 'one count above the line', timeout: 30_000, intervals: [1_000] }).toBe(1);
      await closeColumnSettings(page);

      // + a column dragged by its name: it is held a moment, then moved.
      const fieldsOf = (at: Locator) => at.locator('.tabulator-header .tabulator-col[tabulator-field]')
        .evaluateAll((cols) => cols.map((c) => c.getAttribute('tabulator-field')));
      expect((await fieldsOf(canvasTable))[0], 'the channels come first').toBe('channel');
      const from = await page.locator(`[id="tabHeading-${table}-order_id_count"] .tabulator-col-title`).boundingBox();
      const to = await page.locator(`[id="tabHeading-${table}-channel"] .tabulator-col-title`).boundingBox();
      await page.mouse.move(from!.x + 5, from!.y + from!.height / 2);
      await page.mouse.down();
      await page.waitForTimeout(400);
      await page.mouse.move(to!.x + 20, to!.y + to!.height / 2, { steps: 10 });
      await page.mouse.move(to!.x + 2, to!.y + to!.height / 2, { steps: 5 });
      await page.mouse.up();
      await expect.poll(async () => (await fieldsOf(canvasTable))[0],
        { message: 'the count, dragged first', timeout: 15_000, intervals: [500] }).toBe('order_id_count');

      // + the published table: the same totals, search, highlight and order of columns.
      let tables: string[] = [];
      await expect.poll(async () => (tables = (await getCanvasComponentIds(page, canvasId)).tabulator ?? []).length,
        { message: 'the saved canvas names the table', timeout: 30_000, intervals: [1_000] }).toBe(1);
      await eStoredWidgets(page, canvasId, (w) => {
        const config = w[0]?.displayConfig ?? {};
        return config.dslConfig?.totals === true && config.dslConfig?.options?.columnDefaults?.headerFilter === 'input'
          && config.dslConfig?.columnOrder?.[0] === 'order_id_count'
          && config.columnSettings?.order_id_count?.highlight?.value === largest - 1;
      });
      const published = await publishDashboard(page);
      reportId = published.reportId;
      await openPublished(page, reportId);
      const pub = page.locator(`[component-id="${tables[0]}"]`);
      await pWaitCells(page, tables[0], (cells) => cells.length === pChannels.length, 'the published rows');
      await expect.poll(async () => tTotal(pub, 'order_id_count'),
        { message: 'the published totals row', timeout: 30_000, intervals: [1_000] }).toBe(String(pOrders.length));
      await expect.poll(async () => tHighlighted(pub, 'above'),
        { message: 'the published highlight', timeout: 30_000, intervals: [1_000] }).toBe(1);
      const pubFilter = page.locator(`[id="tabHeadingFilter-${tables[0]}-channel"]`);
      await pubFilter.fill('web');
      await pubFilter.press('End');
      await expect.poll(async () => pub.locator('.tabulator-row:not(.tabulator-calcs)').count(),
        { message: 'the published search', timeout: 30_000, intervals: [1_000] }).toBe(1);
      expect((await pub.locator('.tabulator-row:not(.tabulator-calcs)').first().innerText()).replace(/[^0-9]/g, ''),
        'the row left is the web orders').toBe(String(webOrders));
      expect((await fieldsOf(pub))[0], 'the count comes first here too').toBe('order_id_count');
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

/** A drawn chart's categories and its first series' values, as Chart.js holds them. */
async function cBars(chart: Locator): Promise<{ labels: string[]; values: number[] } | null> {
  if ((await chart.count()) === 0) return null;
  return chart.evaluate((el) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const instance = (((el.getRootNode() as ShadowRoot).host ?? el) as any).getChartInstance?.();
    if (!instance) return null;
    return {
      labels: (instance.data.labels ?? []).map(String),
      values: (instance.data.datasets?.[0]?.data ?? []).map(Number),
    };
  });
}

test('(canvas mechanics) M89 The top N bars and one "Other", in the Canvas and published', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;
  try {
    await withFreshCanvas(page, 'E2E mech M89 Top N and Other', async (canvasId) => {
      // The two countries with the most orders stay, the largest first; the rest are one "Other", which says how many they are.
      const counts = new Map<string, number>();
      for (const o of pOrders) counts.set(o.country_code, (counts.get(o.country_code) ?? 0) + 1);
      const [first, second, ...others] = [...counts].sort(([, a], [, b]) => b - a);
      const want = { labels: [first[0], second[0], `Other (${others.length})`], values: [first[1], second[1], others.reduce((sum, [, n]) => sum + n, 0)] };

      const chart = await eNewVisualWidget(page, 'orders');
      await addAggregation(page, 0, 'COUNT', 'order_id');
      await addGroupBy(page, 'country_code');
      await waitForAnswer(page);
      await switchToWidget(page, 'chart');
      await setChartType(page, 'bar');
      await cWaitChart(page, chart, (s) => cSame([...new Set(s.labels)], [...counts.keys()]), 'a bar per country');

      // + two bars, and with the others together a third.
      await setChart(page, { top: 2 });
      await expect.poll(async () => cBars(cViz(page, chart)), { message: 'the two largest countries', timeout: 30_000, intervals: [1_000] })
        .toEqual({ labels: want.labels.slice(0, 2), values: want.values.slice(0, 2) });
      await setChart(page, { others: true });
      await expect.poll(async () => cBars(cViz(page, chart)), { message: 'two countries and Other', timeout: 30_000, intervals: [1_000] }).toEqual(want);

      // - "Other" is many countries at once: with clicks filtering the dashboard, a click on it selects nothing.
      await setClicksFilter(page, 'chart', true);
      await pClickBar(cViz(page, chart), want.labels[2]);
      await expect(page.locator('#selectionBar'), 'a click on Other selects nothing').toHaveCount(0);

      // + published, the same three bars.
      let charts: string[] = [];
      await expect.poll(async () => (charts = (await getCanvasComponentIds(page, canvasId)).chart ?? []).length,
        { message: 'the saved canvas names the chart', timeout: 30_000, intervals: [1_000] }).toBe(1);
      await eStoredWidgets(page, canvasId, (w) => w[0]?.displayConfig?.dslConfig?.topN === 2);
      const published = await publishDashboard(page);
      reportId = published.reportId;
      await openPublished(page, reportId);
      await expect.poll(async () => cBars(page.locator(`[id="widgetChart-${charts[0]}"]`)),
        { message: 'published: two countries and Other', timeout: 60_000, intervals: [1_000] }).toEqual(want);
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

test('(canvas mechanics) M90 The words a widget says when its query answers no rows, in the Canvas and published', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;
  try {
    await withFreshCanvas(page, 'E2E mech M90 No data message', async (canvasId) => {
      const words = 'No orders on this channel yet';
      // A KPI that has rows, and a table whose query answers none; both are given the same words.
      const kpi = await eNewVisualWidget(page, 'orders');
      await addAggregation(page, 0, 'COUNT', 'order_id');
      await waitForAnswer(page);
      await switchToWidget(page, 'value');
      await g4ScalarIs(page, kpi, pOrders.length, 'the KPI counts every order');
      await openDisplayTab(page);
      await (await reach(page, '#inputNoDataMessage')).fill(words);

      const empty = await fAddTabulator(page, "SELECT channel, COUNT(*) AS n FROM dash_demo.orders WHERE channel = 'nowhere' GROUP BY channel");
      await openDisplayTab(page);
      await (await reach(page, '#inputNoDataMessage')).fill(words);

      // + the table with no rows says the words; the KPI, which has rows, shows its number.
      await expect(page.locator(`[id="widgetNoData-${empty}"]`)).toHaveText(words, { timeout: 30_000 });
      await expect(page.locator(`[id="widgetNoData-${kpi}"]`), 'a widget with rows shows them').toHaveCount(0);

      // + published, the same.
      let ids: Record<string, string[]> = {};
      await expect.poll(async () => {
        ids = await getCanvasComponentIds(page, canvasId);
        return (ids.value ?? []).length === 1 && (ids.tabulator ?? []).length === 1;
      }, { message: 'the saved canvas names both widgets', timeout: 30_000, intervals: [1_000] }).toBe(true);
      await eStoredWidgets(page, canvasId, (w) => w.filter((x) => x.displayConfig?.noDataMessage === words).length === 2);
      const published = await publishDashboard(page);
      reportId = published.reportId;
      await openPublished(page, reportId);
      await pPublishedNumberIs(page, ids.value[0], pOrders.length, 'the published KPI counts every order');
      await expect(page.locator(`[id="tileNoData-${ids.tabulator[0]}"]`), 'the published table says the words')
        .toHaveText(words, { timeout: 60_000 });
      await expect(page.locator(`[id="tileNoData-${ids.value[0]}"]`)).toHaveCount(0);
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

test('(canvas mechanics) M91 One colour set for every chart of a dashboard, in the Canvas and published', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M91 Dashboard palette', async (canvasId) => {
    const warm = '#d62728';
    const pastel = '#a8dadc';

    // Orders per channel twice, as bars: one chart names no colours, the other picks its own.
    const plain = await eNewVisualWidget(page, 'orders');
    await addAggregation(page, 0, 'COUNT', 'order_id');
    await addGroupBy(page, 'channel');
    await waitForAnswer(page);
    await switchToWidget(page, 'chart');
    await setChartType(page, 'bar');
    const houseColour = (await pChartColors(page, plain))[0];
    expect(houseColour, 'the plain chart starts in the house colours').not.toBe(warm);

    const own = await eNewVisualWidget(page, 'orders');
    await addAggregation(page, 0, 'COUNT', 'order_id');
    await addGroupBy(page, 'channel');
    await waitForAnswer(page);
    await switchToWidget(page, 'chart');
    await setChartType(page, 'bar');
    await setChart(page, { palette: 'pastel' });
    await expect.poll(async () => (await pChartColors(page, own))[0],
      { message: 'the other chart takes its own colours', timeout: 20_000, intervals: [500] }).toBe(pastel);

    // + the settings dialog: warm for every chart. The plain chart turns warm, the other keeps its own.
    await setDashboardSettings(page, { palette: 'warm' });
    await expect.poll(async () => [(await pChartColors(page, plain))[0], (await pChartColors(page, own))[0]],
      { message: 'the plain chart turns warm, the other keeps pastel', timeout: 20_000, intervals: [500] })
      .toEqual([warm, pastel]);
    await expect.poll(async () => {
      const response = await page.request.get(`http://localhost:9090/api/canvases/${canvasId}`);
      const state = JSON.parse(((await response.json()) as { state: string }).state);
      return state.dashboardSettings?.palette;
    }, { message: 'the canvas keeps the setting', timeout: 30_000, intervals: [1_000] }).toBe('warm');

    // + Published: the page names the set, and the two charts are drawn as in the Canvas.
    const published = await publishDashboard(page);
    await openPublished(page, published.reportId);
    await expect(page.locator('.rb-dashboard-root')).toHaveAttribute('data-palette', 'warm');
    await expect.poll(async () => (await pPublishedChartColors(page)).map((c) => c.colors[0]).sort(),
      { message: 'published, the plain chart is warm and the other pastel', timeout: 60_000, intervals: [1_000] })
      .toEqual([warm, pastel].sort());
    await page.goBack();
    await page.locator('#btnCanvasName').waitFor({ state: 'visible', timeout: 30_000 });

    // + back to Default: the plain chart is in the house colours again.
    await setDashboardSettings(page, { palette: 'default' });
    await expect.poll(async () => (await pChartColors(page, plain))[0],
      { message: 'Default gives the house colours back', timeout: 20_000, intervals: [500] }).toBe(houseColour);
  });
});

test('(canvas mechanics) M92 A filter value picked or ticked from the column\'s own values, and a day from a calendar', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M92 Filter value pickers', async () => {
    const orders = frozenRows('orders');
    const channels = [...new Set(orders.map((o) => o.channel))].sort();
    expect(channels.length, 'enough channels to pick from').toBeGreaterThan(2);
    const ofChannels = (...picked: string[]) => orders.filter((o) => picked.includes(o.channel)).length;

    // A text column: its values are the list the filter is picked from, every one of them, in order.
    const id = await eNewVisualWidget(page, 'orders');
    await addVisualFilter(page, 0, 'channel', 'equals');
    const box = page.locator('#inputFilterValue-0');
    await expect.poll(async () => (await box.locator('option').evaluateAll((all) => all.map((o) => (o as HTMLOptionElement).value))).slice(1),
      { message: 'the channels are offered', timeout: 30_000, intervals: [500] }).toEqual(channels);
    await setConditionValue(page, 'inputFilterValue-0', channels[0]);
    await addAggregation(page, 0, 'COUNT', 'order_id');
    await waitForAnswer(page);
    await g4ScalarIs(page, id, ofChannels(channels[0]), 'the picked value filters');

    // + "is any of": the values are ticked, and the one that was picked is ticked already.
    await page.locator('#selectFilterOp-0').selectOption('in');
    await expect(page.locator(`#inputFilterValue-0-${channels[0]}`), 'the value stays').toBeChecked();
    await setConditionValue(page, 'inputFilterValue-0', channels[1]);
    await waitForAnswer(page);
    await g4ScalarIs(page, id, ofChannels(channels[0], channels[1]), 'two ticks, two channels');

    // + "contains" asks for some letters: they are typed.
    await page.locator('#selectFilterOp-0').selectOption('contains');
    await setConditionValue(page, 'inputFilterValue-0', channels[2].slice(0, 5));
    await waitForAnswer(page);
    await g4ScalarIs(page, id, ofChannels(...channels.filter((c) => c.includes(channels[2].slice(0, 5)))), 'the typed letters filter');

    // A date column: a calendar and no list of values. The days are far outside the data, which is moved to today when it is seeded.
    const promised = orders.filter((o) => /^\d{4}-\d{2}-\d{2}/.test(o.promised_date ?? '')).length;
    const day = await eNewVisualWidget(page, 'orders');
    await addVisualFilter(page, 0, 'promised_date', 'greater_or_equal');
    await expect(box, 'a day is picked from a calendar').toHaveAttribute('type', 'date');
    await setConditionValue(page, 'inputFilterValue-0', '2000-01-01');
    await addAggregation(page, 0, 'COUNT', 'order_id');
    await waitForAnswer(page);
    await g4ScalarIs(page, day, promised, 'every order is promised on or after 2000');
    await setConditionValue(page, 'inputFilterValue-0', '2100-01-01');
    await waitForAnswer(page);
    await g4ScalarIs(page, day, 0, 'none is promised on or after 2100');

    // + between: a calendar for each end.
    await page.locator('#selectFilterOp-0').selectOption('between');
    await setConditionValue(page, 'inputFilterValue-0', '2000-01-01');
    await expect(page.locator('#inputFilterValueTo-0'), 'the other end is a day too').toHaveAttribute('type', 'date');
    await setConditionValue(page, 'inputFilterValueTo-0', '2100-01-01');
    await waitForAnswer(page);
    await g4ScalarIs(page, day, promised, 'every order is promised between 2000 and 2100');
  });
});

test('(canvas mechanics) M93 The median, and a moving average next to the running total', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M93 Median and moving average', async () => {
    const orders = frozenRows('orders');
    const medianOf = (values: number[]) => {
      const sorted = [...values].sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    };

    // The median of the order totals per channel, as the frozen rows have it.
    const med = await eNewVisualWidget(page, 'orders');
    await addAggregation(page, 0, 'MEDIAN', 'total_amount');
    await addGroupBy(page, 'channel');
    await waitForAnswer(page);
    // Grouped, the widget draws itself as a chart; the rows are read off a table.
    await switchToWidget(page, 'tabulator');
    const channels = [...new Set(orders.map((o) => o.channel))];
    const medians = await g4RowsWhere(page, med, (r) => r.length === channels.length && 'total_amount_median' in r[0],
      'one median per channel');
    for (const channel of channels) {
      const row = medians.find((r) => r.channel === channel);
      const want = medianOf(orders.filter((o) => o.channel === channel).map((o) => Number(o.total_amount)));
      expect(Number(row?.total_amount_median), `the median of ${channel}`).toBeCloseTo(want, 2);
    }

    // The order totals per month, and beside them their moving average: each month's is the mean
    // of it and the two months before (the first months, of what there is). The months are read off
    // the answer itself, because the data is moved to today when it is seeded.
    const mov = await eNewVisualWidget(page, 'orders');
    await addAggregation(page, 0, 'SUM', 'total_amount');
    await addAggregation(page, 1, 'SUM', 'total_amount');
    await addGroupBy(page, 'order_ts');
    await setTimeBucket(page, 'order_ts', 'month');
    await showAggregationAs(page, 1, 'moving');
    await waitForAnswer(page);
    await switchToWidget(page, 'tabulator');
    const months = (await g4RowsWhere(page, mov, (r) => r.length > 3 && 'total_amount_sum_moving' in r[0],
      'a moving average per month'))
      .sort((a, b) => String(a.order_ts).localeCompare(String(b.order_ts)));
    months.forEach((row, i) => {
      const window = months.slice(Math.max(0, i - 2), i + 1).map((m) => Number(m.total_amount_sum));
      expect(Number(row.total_amount_sum_moving), `the moving average of ${String(row.order_ts)}`)
        .toBeCloseTo(window.reduce((a, b) => a + b, 0) / window.length, 2);
    });

    // + one reading at a time: the running total takes its place, and ends with the sum of every month.
    await showAggregationAs(page, 1, 'runningTotal');
    await waitForAnswer(page);
    const running = await g4RowsWhere(page, mov, (r) => r.length === months.length && 'total_amount_sum_running' in r[0], 'a running total per month');
    expect(running.some((r) => 'total_amount_sum_moving' in r), 'and no moving average any more').toBe(false);
    expect(Math.max(...running.map((r) => Number(r.total_amount_sum_running))), 'the last month holds them all')
      .toBeCloseTo(months.reduce((sum, m) => sum + Number(m.total_amount_sum), 0), 2);
  });

  // On a database with no median, the step does not offer one.
  await withFreshCanvas(page, 'E2E mech M93 No median on SQLite', async () => {
    await addTableToCanvas(page, 'Orders');
    await addAggregation(page, 0, 'COUNT', '*');
    const offered = await page.locator('#selectAggFunc-0 option').evaluateAll((options) =>
      options.map((o) => (o as HTMLOptionElement).value));
    expect(offered, 'the other aggregates are offered').toContain('AVG');
    expect(offered, 'no median on SQLite').not.toContain('MEDIAN');
  }, 'rbt-sample-northwind-sqlite-4f2');
});

test('(canvas mechanics) M94 More filter operators: does not contain, today, yesterday, the quarter and the year before', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M94 More operators', async () => {
    // A text column: the rows whose channel does not hold the letters, whatever their case.
    const kpi = await eNewVisualWidget(page, 'orders');
    await addVisualFilter(page, 0, 'channel', 'not_contains', 'WEB');
    await addAggregation(page, 0, 'COUNT', 'order_id');
    await waitForAnswer(page);
    const withoutWeb = pCount((r) => !r.channel.toLowerCase().includes('web'));
    expect(withoutWeb, 'some orders are not web ones').toBeGreaterThan(0);
    await g4ScalarIs(page, kpi, withoutWeb, 'does not contain, whatever the case');

    // A date column: the periods count from the data's today, 2026-09-30 here (M66), and take no value.
    await page.locator('#btnRemoveFilter-0').click();
    await addVisualFilter(page, 0, 'order_ts', 'today');
    await expect(page.locator('#inputFilterValue-0'), 'a period takes no value').toHaveCount(0);
    const day = (r: Record<string, string>): string => r.order_ts.slice(0, 10);
    const periods: Array<[string, (d: string) => boolean]> = [
      ['today', (d) => d === '2026-09-30'],
      ['yesterday', (d) => d === '2026-09-29'],
      ['previous_quarter', (d) => d >= '2026-04-01' && d < '2026-07-01'],
      ['previous_year', (d) => d >= '2025-01-01' && d < '2026-01-01'],
    ];
    for (const [operator, inPeriod] of periods) {
      await page.locator('#selectFilterOp-0').selectOption(operator);
      await waitForAnswer(page);
      await g4ScalarIs(page, kpi, pCount((r) => inPeriod(day(r))), `${operator} counts from the data's today`);
    }
    expect(pCount((r) => day(r) >= '2026-04-01' && day(r) < '2026-07-01'), 'the previous quarter has orders').toBeGreaterThan(0);
  });
});

test('(canvas mechanics) M95 Duplicate a widget; duplicate, rename and search canvases; a new canvas from a demo', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  const api = 'http://localhost:9090/api/canvases';
  const name = `E2E mech M95 Authoring ${Date.now()}`;
  const made: string[] = [];
  type Saved = { id: string; name: string; state: string; connectionId: string | null; exportedReportCode: string | null };
  const saved = async (id: string): Promise<Saved> => (await page.request.get(`${api}/${id}`)).json();
  try {
    await withFreshCanvas(page, name, async (canvasId) => {
      // A widget with settings of its own: its query and a title. Sorted, so the original and its copy
      // answer in one order (a GROUP BY alone leaves the order to the database).
      const id = await eNewVisualWidget(page, 'orders');
      await addAggregation(page, 0, 'COUNT', 'order_id');
      await addGroupBy(page, 'channel');
      await addVisualSort(page, 0, 'channel');
      await waitForAnswer(page);
      await switchToWidget(page, 'tabulator');
      await setWidgetTitle(page, 'Orders by channel');
      await expect(page.locator(`#widgetTitle-${id}`)).toHaveText('Orders by channel');
      const rows = await eWidgetRows(page, id);

      // + Duplicate, in the widget's "⋯" menu: a new id, the same settings, next to it.
      await page.locator(`#btnWidgetActions-${id}`).click();
      await page.locator(`#btnDuplicateWidget-${id}`).click();
      const copy = await getLastWidgetId(page);
      expect(copy, 'the copy has an id of its own').not.toBe(id);
      await expect(page.locator(`#widgetTitle-${copy}`), 'the copy keeps the title').toHaveText('Orders by channel');
      expect(await eWidgetRows(page, copy), 'the copy answers the same rows').toEqual(rows);
      await expect.poll(async () => {
        const widgets = (JSON.parse((await saved(canvasId)).state).widgets ?? []) as Array<{
          id: string; type: string; gridPosition: { x: number; y: number; w: number; h: number };
        }>;
        const a = widgets.find((w) => w.id === id)?.gridPosition;
        const b = widgets.find((w) => w.id === copy);
        if (!a || !b) return 'not saved yet';
        const beside = b.gridPosition.y === a.y && b.gridPosition.x === a.x + a.w;
        const under = b.gridPosition.x === a.x && b.gridPosition.y >= a.y + a.h;
        return `${b.type} placed ${beside || under ? 'next to it' : 'elsewhere'}`;
      }, { message: 'the canvas keeps the copy, next to the widget', timeout: 30_000, intervals: [1_000] })
        .toBe('tabulator placed next to it');

      // The canvas list: a search box over the names.
      await page.goto(CANVAS_LIST_URL);
      const search = page.locator('#inputSearchCanvases');
      await search.fill(name);
      await expect(page.locator('[id^="canvasCard-"]'), 'the search finds the canvas by its name').toHaveCount(1);
      await expect(page.locator(`#canvasCard-${canvasId}`)).toBeVisible();
      await search.fill(`${name} and no other`);
      await expect(page.locator('#txtNoCanvasMatch'), 'a name nothing has says so').toBeVisible();
      await search.fill(name.toUpperCase());
      await expect(page.locator('[id^="canvasCard-"]'), 'whatever the case').toHaveCount(1);

      // − A copy that DataPallas does not take is said, and none is listed.
      const LIST = /\/api\/dp\/canvases$/;
      await page.route(LIST, (route) => (route.request().method() === 'POST' ? route.abort('connectionrefused') : route.continue()));
      await page.locator(`#canvasCard-${canvasId}`).hover();
      await page.locator(`#btnDuplicateCanvas-${canvasId}`).click();
      await expect(page.locator('[data-sonner-toast][data-type="error"]')).toContainText(`“${name}” could not be copied. DataPallas did not answer.`);
      await expect(page.locator('[id^="canvasCard-"]'), 'no copy is listed').toHaveCount(1);
      await page.unroute(LIST);

      // + Duplicate: "<name> (copy)", the same widgets, published nowhere.
      // The buttons of a card come into sight with the mouse on it.
      await page.locator(`#canvasCard-${canvasId}`).hover();
      await page.locator(`#btnDuplicateCanvas-${canvasId}`).click();
      await expect(page.locator('[id^="canvasCard-"]'), 'the copy is listed beside it').toHaveCount(2);
      const all = (await (await page.request.get(api)).json()) as Saved[];
      const dup = all.find((c) => c.name === `${name} (copy)`);
      expect(dup, 'the copy is named after the canvas').toBeTruthy();
      made.push(dup!.id);
      expect((JSON.parse(dup!.state).widgets as Array<{ id: string }>).map((w) => w.id), 'the copy holds the same widgets')
        .toEqual((JSON.parse((await saved(canvasId)).state).widgets as Array<{ id: string }>).map((w) => w.id));
      expect(dup!.exportedReportCode, 'the copy is published nowhere').toBeFalsy();

      // + Rename the copy: Enter keeps the typed name.
      await page.locator(`#canvasCard-${dup!.id}`).hover();
      await page.locator(`#btnRenameCanvas-${dup!.id}`).click();
      await page.locator(`#inputRenameCanvas-${dup!.id}`).fill(`${name} renamed`);
      await page.locator(`#inputRenameCanvas-${dup!.id}`).press('Enter');
      await expect(page.locator(`#canvasName-${dup!.id}`)).toHaveText(`${name} renamed`);
      await expect.poll(async () => (await saved(dup!.id)).name,
        { message: 'the new name is saved', timeout: 20_000, intervals: [500] }).toBe(`${name} renamed`);

      // + New from a demo (under New Canvas's ▾): the shipped demo canvases, one version of each, and a copy of one, opened at
      //   once. A demo with a "(low-code)" twin is offered as the twin only (named without the suffix); each by its folder. A
      //   sample that is no demo of the Gallery is offered too when it ships its canvas (Country Sales, on a cube).
      const fs = await import('fs');
      const path = await import('path');
      const { E2E_ASSEMBLY_EXTERNAL_RESOURCES_FOLDER_PATH } = await import('../../utils/paths');
      const samples = path.join(E2E_ASSEMBLY_EXTERNAL_RESOURCES_FOLDER_PATH, 'db-template/config/samples');
      const demoCanvases = fs.readdirSync(samples)
        .filter((d) => fs.existsSync(path.join(samples, d, `${d}.canvas.json`)))
        .sort();
      expect(demoCanvases.filter((d) => d.startsWith('g-dd-') && !d.endsWith('-low-code')).length, 'the 25 demos ship').toBe(25);
      expect(demoCanvases, 'and the sample on a cube').toContain('g-cube-country-sales');
      const oneEach = demoCanvases.filter((d) => !demoCanvases.includes(`${d}-low-code`));
      await page.locator('#btnNewCanvasMore').click();
      await page.locator('#btnNewFromDemo').click();
      await expect(page.locator('#dlgNewFromDemo')).toBeVisible();
      await expect.poll(async () => (await page.locator('[id^="btnDemoCanvas-"]').evaluateAll(
        (els) => els.map((el) => el.id.slice('btnDemoCanvas-'.length)))).sort(),
        { message: 'one version of each shipped demo is offered', timeout: 10_000 }).toEqual(oneEach);
      await expect(page.locator('#dlgNewFromDemo'), 'no "(low-code)" in the names').not.toContainText('(low-code)');
      // + it is searched by name; nothing found says so. Both ways out leave everything as it was.
      await page.locator('#inputSearchDemos').fill('inventory');
      await expect(page.locator('[id^="btnDemoCanvas-"]')).toHaveCount(1);
      await expect(page.locator('#btnDemoCanvas-g-dd-inventory-low-code')).toBeVisible();
      await page.locator('#inputSearchDemos').fill('no such demo');
      await expect(page.locator('#dlgNewFromDemo')).toContainText('No demo matches.');
      await page.locator('#btnCloseNewFromDemo').click();
      await expect(page.locator('#dlgNewFromDemo'), 'Cancel closes it').toHaveCount(0);
      const openDemos = async () => {
        await page.locator('#btnNewCanvasMore').click();
        await page.locator('#btnNewFromDemo').click();
        await expect(page.locator('#dlgNewFromDemo')).toBeVisible();
      };
      await openDemos();
      await page.locator('#overlayNewFromDemo').click({ position: { x: 10, y: 400 } });
      await expect(page.locator('#dlgNewFromDemo'), 'and so does a click beside it').toHaveCount(0);
      await openDemos();
      await page.locator('#btnDemoCanvas-g-dd-fulfillment-low-code').click();
      await page.waitForURL(/\/explore-data\/canvas-/, { timeout: 30_000 });
      const fromDemo = page.url().split('/explore-data/')[1].split(/[?#]/)[0];
      made.push(fromDemo);
      const shipped = JSON.parse(fs.readFileSync(path.join(samples, 'g-dd-fulfillment-low-code/g-dd-fulfillment-low-code.canvas.json'), 'utf8'));
      await expect.poll(async () => (await saved(fromDemo)).name,
        { message: 'named as the demo, without "(low-code)"', timeout: 20_000, intervals: [500] }).toBe(shipped.name.replace(/ \(low-code\)$/, ''));
      const opened = await saved(fromDemo);
      expect(opened.connectionId, 'on the demo\'s connection').toBe(shipped.connection_id);
      expect(opened.exportedReportCode, 'published nowhere: the demo\'s dashboard stays the demo\'s').toBeFalsy();
      expect((JSON.parse(opened.state).widgets as Array<{ id: string }>).map((w) => w.id), 'the demo\'s widgets')
        .toEqual((shipped.state.widgets as Array<{ id: string }>).map((w) => w.id));
      await expect(page.locator('[id^="widget-w-"]').first(), 'the copy opens with its widgets').toBeVisible({ timeout: 60_000 });
    });
  } finally {
    for (const id of made) {
      await adminFetch(`${api}/${id}`, { method: 'DELETE' });
    }
  }
});

// #38: every SQL and script widget's answer is held to a row cap and a statement timeout on the
// server, set in one place (DataPallas.widgets.* in application.properties: 100,000 rows, 60 s).
// Going over is said on the widget, in words, instead of a browser drowning or a spinner forever.
test('(canvas mechanics) M96 A runaway widget says so instead of hanging', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M96 Row cap and timeout', async () => {
    // The reader of the dashboard says how many rows they want to see.
    const [rowsWanted] = await addDashboardFilters(page, [{ label: 'Rows', asks: 'number', startsWith: 5 }]);
    const reader = page.locator(`#formReportParameters #${rowsWanted}`);
    await addWidgetFromQuery(page);
    const id = await getLastWidgetId(page);
    await runSqlQuery(page, `SELECT * FROM range(CAST(\${${rowsWanted}} AS INTEGER))`);
    await switchToWidget(page, 'tabulator');
    await g4RowsWhere(page, id, (r) => r.length === 5, 'as many rows as the reader asked for');

    // + one row past the cap: the widget says how many rows a widget shows, instead of a browser that drowns in them.
    const error = page.locator(`#widgetError-${id}`);
    await reader.fill('100001');
    await reader.press('Enter');
    await expect(error, 'an answer over the cap is refused on the widget').toContainText('more than 100,000 rows', { timeout: 60_000 });

    // − an answer under the cap is drawn as before, and the error is gone.
    await reader.fill('6');
    await reader.press('Enter');
    await expect(error, 'a query under the cap leaves no widget error').toHaveCount(0, { timeout: 30_000 });
    await g4RowsWhere(page, id, (r) => r.length === 6, 'the rows are back');

    // The author hears the same while they write, under the code; the widget keeps the last answer that worked.
    const refused = page.locator('#queryErrorLine');
    await runSqlQuery(page, 'SELECT range AS n FROM range(100001)');
    await expect(refused, 'SQL over the cap').toContainText('more than 100,000 rows', { timeout: 60_000 });
    await runGroovyScript(page, 'return (1..100001).collect { [n: it] }');
    await expect(refused, 'a script over the cap is refused the same way').toContainText('more than 100,000 rows', { timeout: 60_000 });

    // + a statement still running at the timeout is stopped, and it is said.
    await runSqlQuery(page, 'SELECT count(*) AS n FROM range(1000000) a, range(1000000) b, range(1000000) c');
    await expect(refused, 'a statement past the timeout is stopped and named').toContainText('ran longer than 60 seconds', { timeout: 150_000 });
    expect((await eWidgetRows(page, id)).length, 'the widget still shows its last answer').toBe(6);

    // − and the next query answers at once.
    await runSqlQuery(page, 'SELECT order_id, channel FROM dash_demo.orders LIMIT 5');
    await expect(dRowCount(page)).toContainText('5 rows returned', { timeout: 30_000 });
    await expect(refused).toHaveCount(0);
  });
});

// #39: the Share dialog hands out the code a web page pastes to show the dashboard - the components'
// <script> and an <rb-report> carrying an embed token minted with the dialog's own locks.
test('(canvas mechanics) M97 The Share dialog gives the embed code, with an embed token', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;
  let portalContext: BrowserContext | undefined;
  let portalServer: http.Server | undefined;

  try {
    await withFreshCanvas(page, 'E2E mech M97 Embed code', async (canvasId) => {
      // A dashboard with one select filter and one number that answers to it.
      await addDashboardFilters(page, [B_CHANNEL_FILTER]);
      await bAddSqlNumber(page, B_CHANNEL_COUNT_SQL, 'orders');
      const published = await publishDashboard(page);
      reportId = published.reportId;
      const numberIds = (await getCanvasComponentIds(page, canvasId)).value;
      const truth = bOnlyNumber(await bData(page, reportId, numberIds[0], { channel: B_CHANNEL }));
      expect(truth, 'the locked channel has orders').toBeGreaterThan(0);

      // Share: lock the channel, then ask for the embed code.
      await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: AGORA_BASE_URL });
      await page.locator('#btnShareDashboard').click();
      await page.locator('#shareDialog').waitFor({ state: 'visible', timeout: 10_000 });
      await page.locator('#shareLockParam-channel').check();
      const lockValue = page.locator('#shareLockValue-channel');
      await lockValue.waitFor({ state: 'visible', timeout: 10_000 });
      await lockValue.locator('#channel').selectOption(B_CHANNEL);

      // − nothing is minted until it is asked for.
      await expect(page.locator('#shareEmbedCode'), 'no code before Get embed code').toHaveCount(0);
      await page.locator('#shareEmbedTtl').selectOption('86400');
      await page.locator('#btnCreateEmbedCode').click();
      const codeBox = page.locator('#shareEmbedCode');
      await codeBox.waitFor({ state: 'visible', timeout: 15_000 });
      const code = await codeBox.inputValue();
      expect(code, 'the code loads the components').toContain('/rb-webcomponents/rb-webcomponents.umd.js"></script>');
      expect(code, 'the code is the dashboard tag').toContain(`<rb-report\n  report-id="${reportId}"`);
      const token = /embed-token="([^"]+)"/.exec(code)?.[1];
      expect(token, 'the code carries an embed token').toBeTruthy();
      await page.locator('#btnCopyEmbedCode').click();
      expect(await eClipboardText(page), 'the clipboard holds the code').toBe(code);

      // − the embed code is no share link: none was created.
      await expect(page.locator('#tableShareLinks [id^="shareLink-"]')).toHaveCount(0);
      await page.locator('#btnShareClose').click();

      // + pasted into a page of another site, opened by nobody signed in, it shows the dashboard: the
      // locked channel fixed, and its number the truth.
      portalContext = await page.context().browser()!.newContext();
      const portal = await portalContext.newPage();
      // Served by a real server on loopback, not portal.route(): a page fulfilled by Playwright has no server
      // address, so Chromium 142+ (the VM's Edge) treats it as a public site reaching into the local network
      // and holds its components script for a permission nobody grants (M97 red in run-all D). Loopback to
      // loopback is never blocked; localhost:<any port> is still another site, and an origin the server allows.
      const portalHtml = `<!doctype html><html><head><meta charset="utf-8"><title>Portal</title></head><body>\n${code}\n</body></html>`;
      portalServer = http.createServer((req, res) => {
        if (req.url !== '/portal.html') {
          res.writeHead(404).end();
          return;
        }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(portalHtml);
      });
      await new Promise<void>((resolve) => portalServer!.listen(0, '127.0.0.1', resolve));
      const portalUrl = `http://localhost:${(portalServer.address() as AddressInfo).port}/portal.html`;
      await portal.goto(portalUrl, { waitUntil: 'networkidle', timeout: 60_000 });
      await expect
        .poll(async () => bDigits(await portal.locator(`[id="widgetValue-${numberIds[0]}"]`).innerText().catch(() => '')), {
          timeout: 60_000,
          intervals: [500],
        })
        .toBe(String(truth));
      await expect(portal.locator('#channel'), 'the locked control cannot be changed').toBeDisabled({ timeout: 30_000 });

      // − the token answers this dashboard's data and nothing without it: the same call with no token is refused.
      const dataUrl = `${SERVER_URL}/api/reports/${reportId}/data?componentId=${encodeURIComponent(numberIds[0])}`;
      const withToken = await portalContext.request.get(dataUrl, { headers: { 'X-Embed-Token': token! } });
      expect(withToken.status(), 'the embed token opens the data door').toBe(200);
      const without = await portalContext.request.get(dataUrl, { maxRedirects: 0 });
      expect(without.status(), `no token, no data (${without.status()})`).not.toBe(200);
    });
  } finally {
    if (portalContext) await portalContext.close();
    if (portalServer) {
      portalServer.closeAllConnections();
      await new Promise((resolve) => portalServer!.close(resolve));
    }
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

test('(canvas mechanics) M98 Text filters contains and ends with; the relative dates not yet tested', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M98 Contains and relative dates', async () => {
    // contains and ends with fold both sides to lower case and escape the LIKE wildcards
    // (`likeFilter` in sql-dialects.ts): LOWER(channel) LIKE LOWER('%app%') ESCAPE '!'.
    // The channels are marketplace 3723, mobile_app 4932, sales_rep 2176, web 13169 (24000 orders).
    const kpi = await eNewVisualWidget(page, 'orders');
    await addVisualFilter(page, 0, 'channel', 'contains', 'APP');
    await addAggregation(page, 0, 'COUNT', 'order_id');
    await waitForAnswer(page);
    // SELECT count(*) FROM dash_demo.orders WHERE lower(channel) LIKE '%app%'  -> 4932
    await g4ScalarIs(page, kpi, pCount((r) => r.channel.toLowerCase().includes('app')), 'contains, whatever the case');

    // + an underscore typed is an underscore, not LIKE's "any one character" (that would be all 24000).
    await setConditionValue(page, 'inputFilterValue-0', '_');
    await waitForAnswer(page);
    // ... WHERE lower(channel) LIKE '%!_%' ESCAPE '!'  -> 7108 (mobile_app + sales_rep)
    const withUnderscore = pCount((r) => r.channel.includes('_'));
    expect(withUnderscore, 'some channels hold an underscore, not all').toBeLessThan(pCount(() => true));
    await g4ScalarIs(page, kpi, withUnderscore, 'contains _ keeps only the channels that hold one');

    // − a percent sign typed is a percent sign: no channel holds one.
    await setConditionValue(page, 'inputFilterValue-0', '%');
    await waitForAnswer(page);
    // ... WHERE lower(channel) LIKE '%!%%' ESCAPE '!'  -> 0
    await g4ScalarIs(page, kpi, 0, 'contains % matches nothing');

    // + ends with, whatever the case.
    await page.locator('#selectFilterOp-0').selectOption('ends_with');
    await setConditionValue(page, 'inputFilterValue-0', 'EB');
    await waitForAnswer(page);
    // ... WHERE lower(channel) LIKE '%eb' ESCAPE '!'  -> 13169 (web)
    await g4ScalarIs(page, kpi, pCount((r) => r.channel.toLowerCase().endsWith('eb')), 'ends with, whatever the case');

    // − the start of a value is not its end: "mobile" begins mobile_app and ends nothing.
    await setConditionValue(page, 'inputFilterValue-0', 'mobile');
    await waitForAnswer(page);
    // ... WHERE lower(channel) LIKE '%mobile' ESCAPE '!'  -> 0
    expect(pCount((r) => r.channel.startsWith('mobile')), 'mobile begins some channel').toBeGreaterThan(0);
    await g4ScalarIs(page, kpi, pCount((r) => r.channel.toLowerCase().endsWith('mobile')), 'ends with mobile matches nothing');

    // − the filter taken away: every order again.
    await page.locator('#btnRemoveFilter-0').click();
    await waitForAnswer(page);
    // SELECT count(*) FROM dash_demo.orders  -> 24000
    await g4ScalarIs(page, kpi, pCount(() => true), 'no filter, every order');

    // The relative dates count from the data's today, 2026-09-30 here (M66), and take whole days
    // (`relativeDayRange` in relative-dates.ts): c >= DATE 'from' AND c < DATE 'the day after the last'.
    const day = (r: Record<string, string>): string => r.order_ts.slice(0, 10);
    const between = (from: string, to: string): number => pCount((r) => day(r) >= from && day(r) <= to);

    // + the last 2 weeks: the 14 days that end on the data's today.
    await addVisualFilter(page, 0, 'order_ts', 'last_n_weeks', '2');
    await waitForAnswer(page);
    // ... WHERE order_ts >= DATE '2026-09-17' AND order_ts < DATE '2026-10-01'  -> 451
    await g4ScalarIs(page, kpi, between('2026-09-17', '2026-09-30'), 'the last 2 weeks end on the data\'s today');

    // − a count that is not a whole number is no period: the box says so, and the number stays the one of the last 2 weeks.
    await setConditionValue(page, 'inputFilterValue-0', '1.5');
    const problem = page.locator('#widgetQuestion').getByText('A whole number, please.', { exact: true });
    await expect(problem).toBeVisible();
    await waitForAnswer(page);
    await g4ScalarIs(page, kpi, between('2026-09-17', '2026-09-30'), '1.5 weeks is not a period');

    // − without a count the condition asks nothing: every order is counted.
    await setConditionValue(page, 'inputFilterValue-0', '');
    await expect(problem).toHaveCount(0);
    await waitForAnswer(page);
    await g4ScalarIs(page, kpi, pCount(() => true), 'a condition without its number is none');

    // + the last 2 months: from the day after 2026-07-30 to the data's today.
    await page.locator('#selectFilterOp-0').selectOption('last_n_months');
    await setConditionValue(page, 'inputFilterValue-0', '2');
    await waitForAnswer(page);
    // ... WHERE order_ts >= DATE '2026-07-31' AND order_ts < DATE '2026-10-01'  -> 1516
    await g4ScalarIs(page, kpi, between('2026-07-31', '2026-09-30'), 'the last 2 months end on the data\'s today');

    // + the periods take no value and are the calendar's own.
    const periods: Array<[string, string, string]> = [
      // ... WHERE order_ts >= DATE '2026-07-01' AND order_ts < DATE '2026-10-01'  -> 2351
      ['this_quarter', '2026-07-01', '2026-09-30'],
      // ... WHERE order_ts >= DATE '2026-08-01' AND order_ts < DATE '2026-09-01'  -> 551
      ['previous_month', '2026-08-01', '2026-08-31'],
      // ... WHERE order_ts >= DATE '2026-01-01' AND order_ts < DATE '2026-10-01'  -> 7253
      ['year_to_date', '2026-01-01', '2026-09-30'],
    ];
    for (const [operator, from, to] of periods) {
      await page.locator('#selectFilterOp-0').selectOption(operator);
      await expect(page.locator('#inputFilterValue-0'), `${operator} takes no value`).toHaveCount(0);
      await waitForAnswer(page);
      await g4ScalarIs(page, kpi, between(from, to), `${operator} counts from the data's today`);
    }
  });
});

test('(canvas mechanics) M99 Time buckets: day, quarter, year, day of week, hour of day, quarter of year, raw', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M99 Time buckets', async () => {
    // Orders per bucket of `order_ts`, counted in the frozen rows the demo database is seeded from
    // (`order_ts` is 'yyyy-mm-dd hh:mm:ss' there, the same instants DuckDB holds). The DuckDB forms are
    // `duckdbBucket` in sql-dialects.ts: strftime for day / quarter / year, and the integers of
    // dayofweek (Sunday = 0), hour and quarter. The truths, all of them adding up to the 24000 orders:
    //   SELECT strftime(order_ts, '%Y'), count(*) FROM dash_demo.orders GROUP BY 1
    //     -> 2024 7146, 2025 9601, 2026 7253
    //   SELECT strftime(order_ts, '%Y') || '-Q' || CAST(quarter(order_ts) AS VARCHAR), count(*) ... GROUP BY 1
    //     -> 11 groups, 2024-Q1 1271 ... 2026-Q3 2351
    //   SELECT CAST(quarter(order_ts) AS INTEGER), count(*) ... GROUP BY 1  -> 1 5226, 2 6263, 3 5662, 4 6849
    //   SELECT CAST(dayofweek(order_ts) AS INTEGER), count(*) ... GROUP BY 1
    //     -> 0 3222, 1 3965, 2 3618, 3 3445, 4 3404, 5 3437, 6 2909
    //   SELECT CAST(hour(order_ts) AS INTEGER), count(*) ... GROUP BY 1  -> 17 groups, 7 446 ... 23 708
    //   SELECT strftime(order_ts, '%Y-%m-%d'), count(*) ... GROUP BY 1  -> 1004 groups, 2026-09-30 31
    //   SELECT order_ts, count(*) ... GROUP BY 1  -> 23998 groups
    const per = (key: (ts: string) => string): Record<string, number> => {
      const n: Record<string, number> = {};
      for (const r of pOrders) {
        const k = key(r.order_ts);
        n[k] = (n[k] ?? 0) + 1;
      }
      return n;
    };
    const quarterOf = (ts: string): number => Math.floor((Number(ts.slice(5, 7)) - 1) / 3) + 1;
    const buckets: Array<[Parameters<typeof setTimeBucket>[2], Record<string, number>]> = [
      ['year', per((ts) => ts.slice(0, 4))],
      ['quarter', per((ts) => `${ts.slice(0, 4)}-Q${quarterOf(ts)}`)],
      ['quarter-of-year', per((ts) => String(quarterOf(ts)))],
      ['day-of-week', per((ts) => String(new Date(`${ts.slice(0, 10)}T00:00:00Z`).getUTCDay()))],
      ['hour-of-day', per((ts) => String(Number(ts.slice(11, 13))))],
      ['day', per((ts) => ts.slice(0, 10))],
    ];

    const id = await eNewVisualWidget(page, 'orders');
    await addAggregation(page, 0, 'COUNT', 'order_id');
    await addGroupBy(page, 'order_ts');
    // + the part of the date is picked from the column's range, 2024-01-01 to 2026-09-30 (between two and
    //   ten years: a quarter, `guessTimeBucket`).
    await expect(page.locator('#selectTimeBucket-order_ts'), 'a quarter is picked for this range')
      .toHaveValue('quarter', { timeout: 20_000 });

    // − "as it is": a group per instant, so the question stops at the most groups it reads when nobody wrote a limit.
    const queryLimit = 10_000;
    await setTimeBucket(page, 'order_ts', '');
    await waitForAnswer(page);
    expect(new Set(pOrders.map((r) => r.order_ts)).size, 'the instants are more than the limit lets through')
      .toBeGreaterThan(queryLimit);
    await expect(page.locator('#selectTimeBucket-order_ts')).toHaveValue('');
    await g4RowsWhere(page, id, (r) => r.length === queryLimit, `the first ${queryLimit} instants`);

    // + every bucket: one row per group, each with its orders, adding up to every order.
    for (const [bucket, want] of buckets) {
      await setTimeBucket(page, 'order_ts', bucket);
      await waitForAnswer(page);
      // a handful of groups is drawn as a chart, and a chart keeps no rows to read: look at the table
      await switchToWidget(page, 'tabulator');
      const groups = Object.keys(want).length;
      const rows = await g4RowsWhere(page, id,
        (r) => r.length === groups && r.every((x) => want[String(x.order_ts)] !== undefined),
        `${bucket}: one row per group (${groups})`);
      const countKey = Object.keys(rows[0]).find((k) => k !== 'order_ts')!;
      const got: Record<string, number> = {};
      for (const r of rows) got[String(r.order_ts)] = Number(r[countKey]);
      expect(got, `${bucket}: the orders of each group`).toEqual(want);
      expect(Object.values(got).reduce((a, b) => a + b, 0), `${bucket}: the groups lose no order`).toBe(pOrders.length);
    }
  });
});

test('(canvas mechanics) M100 A date range chosen in the filter form, and its hint', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;
  try {
    await withFreshCanvas(page, 'E2E mech M100 Date range form', async (canvasId) => {
      // The demo data's today is 2026-09-30 (`dash_demo.as_of`): the presets count from it (M76).
      // Both days of a range are included.
      const day = (r: Record<string, string>): string => r.order_ts.slice(0, 10);
      const between = (from: string, to: string) => pCount((r) => day(r) >= from && day(r) <= to);
      const bar = page.locator('#formReportParameters');

      // − a range written in the code, on a filter whose name says no first day: the dialog says how a range is made, and the bar draws
      //   the one date it is. "Done" is pressed while the server, slow today, still reads the code: the dialog waits for it and closes.
      const reads = '**/dsl/reportparameters/parse';
      await page.route(reads, async (route) => { await new Promise((then) => setTimeout(then, 1_500)); await route.continue(); });
      await addFilterBarParam(page, "reportParameters {\n  parameter('period') {\n    label 'Period'\n    type 'date'\n    control 'dateRange'\n  }\n}",
        () => page.waitForTimeout(700));
      await expect(page.locator('#dlgFilterBarConfig'), 'one press of "Done" is enough').toBeHidden();
      await page.unroute(reads);
      await expect(bar.locator('#period'), 'drawn as one date').toHaveAttribute('type', 'date');
      await expect(bar.locator('#period_range'), 'and not as a range').toHaveCount(0);
      await openFilters(page);
      const code = page.locator('#filterDslEditorInput');
      if (await code.isVisible()) await page.locator('#btnFilterDslToggle').click();
      await expect(page.locator('#paramRangeHint-period'), 'the form says what a range needs').toContainText('pick “Dates, from – to”');
      await page.locator('#btnRemoveParam-period').click();
      await expect(page.locator('#paramRangeHint-period'), 'the hint goes with its filter').toHaveCount(0);

      // + a period asked for by clicks is two days from the start, under the name its label gives them, and there is nothing to hint.
      const from = await addFilter(page, { label: 'Order date', asks: 'period', startsWith: ['2026-01-02', '2026-09-30'] });
      expect(from).toBe('order_date_from');
      await expect(page.locator('[id^="paramRangeHint-"]'), 'nothing to hint').toHaveCount(0);
      await closeFilters(page);
      await expect.poll(async () => (await m65Params(page, canvasId)).order_date_to?.defaultValue,
        { message: 'the last day\'s default is saved', timeout: 20_000, intervals: [500] }).toBe('2026-09-30');
      const params = await m65Params(page, canvasId);
      expect(Object.keys(params).sort(), 'the two days, and the removed filter gone').toEqual(['order_date_from', 'order_date_to']);
      expect(params.order_date_from).toMatchObject({ type: 'date', defaultValue: '2026-01-02', control: 'dateRange' });
      expect(params.order_date_to).toMatchObject({ type: 'date' });

      // + the bar draws one range control: both days inside it, presets, the defaults as Custom days.
      await expect(bar.locator('#order_date_from_range'), 'one range control').toBeVisible();
      await expect(bar.locator('#order_date_from_range #order_date_to'), 'the last day is inside the range').toBeVisible();
      await expect(bar.locator('label[for="order_date_to"]'), 'and not drawn again on its own').toHaveCount(0);
      await expect(bar.locator('#order_date_from')).toHaveValue('2026-01-02');
      await expect(bar.locator('#order_date_to')).toHaveValue('2026-09-30');
      await expect(bar.locator('#order_date_from_preset'), 'the defaults are days of the author\'s own').toHaveValue('');

      // + a count of orders between the two days. The period is made from no column, so its condition is added by hand: one pick fills both ends.
      const kpi = await eNewVisualWidget(page, 'orders');
      await addVisualFilter(page, 0, 'order_ts', 'between');
      await bindVisualFilterToParam(page, 0, from);
      await expect(page.locator('#inputFilterValueTo-0-against'), 'its last day came along').toHaveText('Order date (to)');
      await addAggregation(page, 0, 'COUNT', 'order_id');
      await waitForAnswer(page);
      await switchToWidget(page, 'value');
      // SELECT count(*) FROM dash_demo.orders WHERE order_ts >= DATE '2026-01-02' AND order_ts < DATE '2026-10-01'  -> 7230
      await g4ScalarIs(page, kpi, between('2026-01-02', '2026-09-30'), 'the defaults: 2 January to the data\'s today');

      // + a preset fills both days at once, from the data's today, and the count follows.
      await bar.locator('#order_date_from_preset').selectOption('last_90_days');
      await expect(bar.locator('#order_date_from')).toHaveValue('2026-07-03');
      await expect(bar.locator('#order_date_to')).toHaveValue('2026-09-30');
      // ... WHERE order_ts >= DATE '2026-07-03' AND order_ts < DATE '2026-10-01'  -> 2297
      await g4ScalarIs(page, kpi, between('2026-07-03', '2026-09-30'), 'the last 90 days end on the data\'s today');

      // + published: the same range control, the defaults, and a preset from the same today.
      let ids: Record<string, string[]> = {};
      await expect.poll(async () => {
        ids = await getCanvasComponentIds(page, canvasId);
        return (ids.value ?? []).length;
      }, { message: 'the saved canvas holds the number widget', timeout: 30_000, intervals: [1_000] }).toBe(1);
      const published = await publishDashboard(page);
      reportId = published.reportId;
      await openPublished(page, reportId);
      const pubBar = page.locator('#parameterBarContainer');
      await expect(pubBar.locator('#order_date_from_range'), 'published, the same range control').toBeVisible({ timeout: 30_000 });
      await pPublishedNumberIs(page, ids.value[0], between('2026-01-02', '2026-09-30'), 'published, the defaults');
      await pubBar.locator('#order_date_from_preset').selectOption('this_month');
      await expect(pubBar.locator('#order_date_from')).toHaveValue('2026-09-01');
      await expect(pubBar.locator('#order_date_to')).toHaveValue('2026-09-30');
      await reloadDashboard(pubBar);
      // ... WHERE order_ts >= DATE '2026-09-01' AND order_ts < DATE '2026-10-01'  -> 938
      await pPublishedNumberIs(page, ids.value[0], between('2026-09-01', '2026-09-30'),
        'published, this month is the data\'s month');
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

test('(canvas mechanics) M101 A cube answer by clicks: dimensions and measures ticked, a granularity picked, a segment applied', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M101 Cube by clicks', async () => {
    // The truths, from the frozen rows, in the words of the dd-delivery cube: Orders is every order,
    // Returned the ones with status 'returned', the segment arrived_late is
    // CAST(delivered_ts AS DATE) > promised_date, and OrderedAt is order_ts cut to its month, quarter or year.
    // On the seeded dash_demo (today 2026-09-30) the same numbers come from
    //   SELECT channel, count(*), count(*) FILTER (WHERE status = 'returned') FROM dash_demo.orders GROUP BY 1
    //     marketplace 3723 / 389, mobile_app 4932 / 265, sales_rep 2176 / 61, web 13169 / 717 (24000 / 1432 in all)
    //   the same WHERE CAST(delivered_ts AS DATE) > promised_date
    //     marketplace 222 / 26, mobile_app 298 / 11, sales_rep 139 / 3, web 898 / 42
    //   SELECT CAST(DATE_TRUNC('quarter', order_ts) AS DATE), count(*), count(*) FILTER (WHERE status = 'returned') ... GROUP BY 1
    //     11 quarters, 2024-01-01 1271 / 80 ... 2026-07-01 2351 / 144
    //   the same with 'year': 2024-01-01 7146 / 424, 2025-01-01 9601 / 558, 2026-01-01 7253 / 450
    //   SELECT count(DISTINCT DATE_TRUNC('month', order_ts)) FROM dash_demo.orders: 33
    // No dd-* demo cube declares a drill path (hierarchy), so no chk-hier-<h>-<level> box exists to tick here.
    const orders = frozenRows('orders');
    type Truth = Map<string, { orders: number; returned: number }>;
    const tally = (rows: Array<Record<string, string>>, keyOf: (o: Record<string, string>) => string): Truth => {
      const out: Truth = new Map();
      for (const o of rows) {
        const t = out.get(keyOf(o)) ?? { orders: 0, returned: 0 };
        t.orders += 1;
        if (o.status === 'returned') t.returned += 1;
        out.set(keyOf(o), t);
      }
      return out;
    };
    const late = orders.filter((o) => o.delivered_ts !== '' && o.delivered_ts.slice(0, 10) > o.promised_date);
    const byChannel = tally(orders, (o) => o.channel);
    const lateByChannel = tally(late, (o) => o.channel);
    const byMonth = tally(orders, (o) => `${o.order_ts.slice(0, 7)}-01`);
    const byQuarter = tally(orders, (o) =>
      `${o.order_ts.slice(0, 4)}-${String(Math.floor((Number(o.order_ts.slice(5, 7)) - 1) / 3) * 3 + 1).padStart(2, '0')}-01`);
    const byYear = tally(orders, (o) => `${o.order_ts.slice(0, 4)}-01-01`);
    const returnedInAll = orders.filter((o) => o.status === 'returned').length;

    // How a row of the answer is named: by its channel, or by the first day of its period (a DATE,
    // read as its yyyy-mm-dd whether it arrives as text or as a number of milliseconds).
    const channelOf = (r: Record<string, unknown>): string => String(r.Channel);
    const periodOf = (r: Record<string, unknown>): string => {
      const day = r.OrderedAt;
      return (typeof day === 'number' ? new Date(day).toISOString() : String(day)).slice(0, 10);
    };
    const answers = (rows: Array<Record<string, unknown>>, keyOf: (r: Record<string, unknown>) => string, truth: Truth): boolean =>
      rows.length === truth.size && rows.every((r) => 'Returned' in r
        && truth.get(keyOf(r))?.orders === Number(r.Orders) && truth.get(keyOf(r))?.returned === Number(r.Returned));
    const expectAnswer = (
      rows: Array<Record<string, unknown>>,
      keyOf: (r: Record<string, unknown>) => string,
      truth: Truth,
      what: string,
    ): void => {
      expect(rows.map(keyOf).sort(), `${what}: one row each`).toEqual([...truth.keys()].sort());
      for (const [key, want] of truth) {
        const row = rows.find((r) => keyOf(r) === key);
        expect(Number(row!.Orders), `${what} ${key}: orders`).toBe(want.orders);
        expect(Number(row!.Returned), `${what} ${key}: returned`).toBe(want.returned);
      }
    };
    const totalsOnly = (r: Array<Record<string, unknown>>): boolean =>
      r.length === 1 && 'Returned' in r[0] && Number(r[0].Orders) === orders.length && Number(r[0].Returned) === returnedInAll;

    const id = await eNewVisualWidget(page, 'orders');
    await pickVisualCube(page, 'dd-delivery');
    const cube = page.locator('#cubeQueryBuilderRenderer');
    await expect(cube.locator('#chk-meas-Orders'), 'the cube tree is drawn, nothing ticked').not.toBeChecked({ timeout: 15_000 });

    // + a measure ticked alone is one number: every order placed.
    await cube.locator('#chk-meas-Orders').check();
    await g4RowsWhere(page, id, (r) => r.length === 1 && Number(r[0].Orders) === orders.length, `one row: the ${orders.length} orders`);

    // + a dimension ticked beside it splits that number, one row per channel. The answer of a
    //   dimension and a measure draws itself as a chart; the rows are read off a table, picked once
    //   the answer is in (so the pick is not undone by the chart the answer chooses).
    await cube.locator('#chk-dim-Channel').check();
    await g4RowsWhere(page, id, (r) => r.length === byChannel.size, 'one row per channel');
    await switchToWidget(page, 'tabulator');
    // + a second measure is a second column of the same rows.
    await cube.locator('#chk-meas-Returned').check();
    expectAnswer(await g4RowsWhere(page, id, (r) => answers(r, channelOf, byChannel), 'orders and returned orders per channel'),
      channelOf, byChannel, 'per channel');

    // + a segment narrows every number to the orders that arrived late (its folder opens with a click).
    await cube.locator('#grp-filters').click();
    await cube.locator('#chk-seg-arrived_late').check();
    expectAnswer(await g4RowsWhere(page, id, (r) => answers(r, channelOf, lateByChannel), 'only the late orders, per channel'),
      channelOf, lateByChannel, 'late, per channel');
    // − unticked, it narrows nothing: the totals come back.
    await cube.locator('#chk-seg-arrived_late').uncheck();
    await expect(cube.locator('#chk-seg-arrived_late')).not.toBeChecked();
    expectAnswer(await g4RowsWhere(page, id, (r) => answers(r, channelOf, byChannel), 'every order again, per channel'),
      channelOf, byChannel, 'per channel again');

    // − the dimension unticked: one row of totals again, and a date not ticked has no grain to pick.
    await cube.locator('#chk-dim-Channel').uncheck();
    await g4RowsWhere(page, id, totalsOnly, 'one row of totals');
    await expect(cube.locator('#gran-OrderedAt'), 'no grain before the date is ticked').toHaveCount(0);

    // + a time dimension ticked asks for its month first.
    await cube.locator('#chk-dim-OrderedAt').check();
    await expect(cube.locator('#gran-OrderedAt'), 'a ticked date is read by month').toHaveValue('month');
    expectAnswer(await g4RowsWhere(page, id, (r) => answers(r, periodOf, byMonth), `one row per month (${byMonth.size})`),
      periodOf, byMonth, 'per month');

    // + the grain picked as quarter: one row per quarter, each the sum of its months.
    await cube.locator('#gran-OrderedAt').selectOption('quarter');
    expectAnswer(await g4RowsWhere(page, id, (r) => answers(r, periodOf, byQuarter), `one row per quarter (${byQuarter.size})`),
      periodOf, byQuarter, 'per quarter');

    // + and as year.
    await cube.locator('#gran-OrderedAt').selectOption('year');
    await expect(cube.locator('#gran-OrderedAt')).toHaveValue('year');
    expectAnswer(await g4RowsWhere(page, id, (r) => answers(r, periodOf, byYear), `one row per year (${byYear.size})`),
      periodOf, byYear, 'per year');

    // − the date unticked: its grain goes with it, and the answer is the totals again.
    await cube.locator('#chk-dim-OrderedAt').uncheck();
    await expect(cube.locator('#gran-OrderedAt')).toHaveCount(0);
    await g4RowsWhere(page, id, totalsOnly, 'one row of totals again');
  });
});

/**
 * The points a scatter draws, as Chart.js placed them on its two number axes (its own parsed x and y), each
 * as `x|y` to the cent, sorted. A point Chart.js could not place (an x that is no number) is not drawn and
 * not listed. Canvas: the locator is the chart itself (`widgetViz-<id>`); published: the chart's own box
 * (`widgetChart-<cid>`), inside the chart's shadow root.
 */
async function cScatterPoints(chart: Locator): Promise<{ type: string; points: string[] } | null> {
  if ((await chart.count()) === 0) return null;
  return chart.evaluate((el) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const instance = (((el.getRootNode() as ShadowRoot).host ?? el) as any).getChartInstance?.();
    if (!instance) return null;
    const cents = (n: number) => Math.round(n * 100) / 100;
    const points: string[] = [];
    (instance.data.datasets ?? []).forEach((_: unknown, i: number) => {
      const parsed: Array<{ x: number; y: number }> = instance.getDatasetMeta(i)?._parsed ?? [];
      for (const p of parsed) {
        if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) points.push(`${cents(p.x)}|${cents(p.y)}`);
      }
    });
    return { type: String(instance.config.type), points: points.sort() };
  });
}

test('(canvas mechanics) M102 A scatter chart, in the Canvas and published', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;
  try {
    await withFreshCanvas(page, 'E2E mech M102 Scatter', async (canvasId) => {
      // One point per channel: its order total across, its shipping fees up. Summed in the seeded rows:
      //   SELECT channel, SUM(total_amount), SUM(shipping_fee) FROM dash_demo.orders GROUP BY channel;
      //   marketplace 10603243.77  770.61 | mobile_app 7039053.91  2480.79
      //   sales_rep   12058675.58  297.49 | web        36379909.08 3196.67
      const cents = (n: number) => Math.round(n * 100) / 100;
      const sumOf = (channel: string, field: string) =>
        pOrders.filter((r) => r.channel === channel).reduce((s, r) => s + Number(r[field]), 0);
      const pointsOf = (x: string, y: string) =>
        pChannels.map((c) => `${cents(sumOf(c, x))}|${cents(sumOf(c, y))}`).sort();
      const totalAcross = pointsOf('total_amount', 'shipping_fee');
      const shippingAcross = pointsOf('shipping_fee', 'total_amount');
      expect(totalAcross.length, 'a point per channel').toBe(4);
      const drawn = (want: string[]) => (s: { type: string; points: string[] } | null) =>
        !!s && s.type === 'scatter' && JSON.stringify(s.points) === JSON.stringify(want);
      // Both sums before the group, as M07 explains: the chart keeps the metrics of its first grouped answer.
      const chart = await eNewVisualWidget(page, 'orders');
      await addAggregation(page, 0, 'SUM', 'total_amount');
      await addAggregation(page, 1, 'SUM', 'shipping_fee');
      await addGroupBy(page, 'channel');
      await waitForAnswer(page);
      await switchToWidget(page, 'chart');

      // + X the order total, Y the shipping fees, picked in the chart's own pickers: one point per channel,
      //   at its two sums.
      await setChart(page, { type: 'scatter', x: 'total_amount_sum', numbers: [{ field: 'shipping_fee_sum' }] });
      await expect(page.locator('#btnChartType-scatter'), 'the chart is a scatter').toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('#selectChartXAxis-0')).toHaveValue('total_amount_sum');
      await expect(page.locator('#selectChartYAxis-0')).toHaveValue('shipping_fee_sum');
      await expect(page.locator('#selectChartYAxis-1'), 'one measure up').toHaveCount(0);
      await expect.poll(async () => drawn(totalAcross)(await cScatterPoints(cViz(page, chart))),
        { message: 'the Canvas draws each channel at (total, shipping)', timeout: 30_000, intervals: [1_000] }).toBe(true);

      // - The pickers, not the order of the query, decide the axes: swapped, every point moves to
      //   (shipping, total) and none is left where it was.
      await setChart(page, { x: 'shipping_fee_sum', numbers: [{ field: 'total_amount_sum' }] });
      await expect.poll(async () => drawn(shippingAcross)(await cScatterPoints(cViz(page, chart))),
        { message: 'swapped, each channel is drawn at (shipping, total)', timeout: 30_000, intervals: [1_000] }).toBe(true);
      const swapped = await cScatterPoints(cViz(page, chart));
      expect(swapped.points.filter((p) => totalAcross.includes(p)), 'no point is left at (total, shipping)').toEqual([]);

      // + Published, the scatter as it was saved: the same four points.
      let charts: string[] = [];
      await expect.poll(async () => (charts = (await getCanvasComponentIds(page, canvasId)).chart ?? []).length,
        { message: 'the saved canvas names the chart', timeout: 30_000, intervals: [1_000] }).toBe(1);
      const stored = await eStoredWidgets(page, canvasId, (w) => {
        const dsl = w[0]?.displayConfig?.dslConfig ?? {};
        return dsl.type === 'scatter' && dsl.data?.labelField === 'shipping_fee_sum'
          && JSON.stringify((dsl.data?.datasets ?? []).map((d: { field?: string }) => d.field)) === '["total_amount_sum"]';
      });
      expect(stored[0].displayConfig.dslConfig.type, 'the canvas keeps the scatter').toBe('scatter');
      const published = await publishDashboard(page);
      reportId = published.reportId;
      await openPublished(page, reportId);
      await expect.poll(async () => drawn(shippingAcross)(await cScatterPoints(page.locator(`[id="widgetChart-${charts[0]}"]`))),
        { message: 'the published scatter draws each channel at (shipping, total)', timeout: 60_000, intervals: [1_000] }).toBe(true);
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

/** One drawn cell of a highlighted column: the kind `rb-tabulator` marked it with ('' for none) and its colour. */
interface THighlightCell { kind: string; rgba: number[] }

/**
 * Every row a table draws (the totals row left out), keyed by its channel: the highlight its `field` cell
 * carries (`data-rb-highlight`, written by `shared/table-extras.ts`) and that cell's background as
 * [r, g, b, a], read off the page as a reader's browser paints it.
 */
async function tHighlightCells(table: Locator, field: string): Promise<Record<string, THighlightCell>> {
  const rows = await table.locator('.tabulator-row:not(.tabulator-calcs)').evaluateAll((els, f) => els.map((row) => {
    const cell = row.querySelector(`.tabulator-cell[tabulator-field="${f}"]`) as HTMLElement | null;
    const channel = (row.querySelector('.tabulator-cell[tabulator-field="channel"]') as HTMLElement | null)?.innerText.trim() ?? '';
    const colour = cell ? getComputedStyle(cell).backgroundColor : '';
    return { channel, kind: cell?.getAttribute('data-rb-highlight') ?? '', rgba: (colour.match(/[\d.]+/g) ?? []).map(Number) };
  }), field);
  const out: Record<string, THighlightCell> = {};
  // The table writes `mobile_app` as "Mobile app".
  for (const r of rows) out[pChannels.find((c) => asWritten(c) === r.channel) ?? r.channel] = { kind: r.kind, rgba: r.rgba };
  return out;
}

test('(canvas mechanics) M103 Table highlights: a colour scale, below a value in a chosen colour, and removed', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;
  try {
    await withFreshCanvas(page, 'E2E mech M103 Table highlights', async (canvasId) => {
      // The orders and their total per channel, counted in the seeded rows:
      //   SELECT channel, COUNT(order_id), SUM(total_amount) FROM dash_demo.orders GROUP BY channel;
      //   marketplace 3723 10603243.77 | mobile_app 4932 7039053.91 | sales_rep 2176 12058675.58 | web 13169 36379909.08
      const counts = pPerChannel();
      const totals: Record<string, number> = {};
      for (const r of pOrders) totals[r.channel] = (totals[r.channel] ?? 0) + Number(r.total_amount);
      // A colour scale (`highlightStyle` in shared/table-columns.ts): blue (80, 158, 227), from alpha 0.08 at
      // the smallest count (sales_rep) to 0.65 at the biggest (web), in proportion between.
      const low = Math.min(...pChannels.map((c) => counts[c]));
      const high = Math.max(...pChannels.map((c) => counts[c]));
      const alphaOf = (c: string) => 0.08 + 0.57 * (counts[c] - low) / (high - low);
      // "Below": a line just over the second smallest total (10603244), so two channels are under it.
      const line = Math.ceil(pChannels.map((c) => totals[c]).sort((a, b) => a - b)[1]);
      const under = pChannels.filter((c) => totals[c] < line);
      expect(under.sort(), 'marketplace and mobile_app are under the line').toEqual(['marketplace', 'mobile_app']);
      const rgbOf = (cell: THighlightCell | undefined) => (cell?.rgba ?? []).slice(0, 3).join(',');
      const alpha = (cell: THighlightCell | undefined) => (cell?.rgba.length === 4 ? cell.rgba[3] : 1);
      const scaled = (cells: Record<string, THighlightCell>) => pChannels.every((c) =>
        cells[c]?.kind === 'scale' && rgbOf(cells[c]) === '80,158,227' && Math.abs(alpha(cells[c]) - alphaOf(c)) <= 0.011);
      const belowIn = (rgb: string) => (cells: Record<string, THighlightCell>) => pChannels.every((c) => (under.includes(c)
        ? cells[c]?.kind === 'below' && rgbOf(cells[c]) === rgb && Math.abs(alpha(cells[c]) - 0.25) <= 0.011
        : cells[c]?.kind === ''));
      const unmarked = (cells: Record<string, THighlightCell>) =>
        pChannels.every((c) => cells[c] !== undefined && cells[c].kind === '');

      const table = await eNewVisualWidget(page, 'orders');
      await addAggregation(page, 0, 'COUNT', 'order_id');
      await addAggregation(page, 1, 'SUM', 'total_amount');
      await addGroupBy(page, 'channel');
      await waitForAnswer(page);
      await switchToWidget(page, 'tabulator');
      await pWaitRows(page, table, (rows) => rows.length === pChannels.length, 'a row per channel');
      const canvasTable = page.locator(`[id="widgetViz-${table}"]`);
      // - nothing is coloured before a highlight is picked.
      await expect.poll(async () => unmarked(await tHighlightCells(canvasTable, 'order_id_count')),
        { message: 'no highlight yet', timeout: 30_000, intervals: [1_000] }).toBe(true);

      // + a colour scale on the counts: every count coloured, the bigger the count the stronger the blue.
      await openColumnSettings(page, table, 'order_id_count');
      await page.locator('#selectColumnHighlight').selectOption('scale');
      await expect.poll(async () => scaled(await tHighlightCells(canvasTable, 'order_id_count')),
        { message: 'the Canvas colours each count by its size', timeout: 30_000, intervals: [1_000] }).toBe(true);
      await closeColumnSettings(page);

      // + "below" on the totals: only the two channels under the line, red until another colour is picked.
      await openColumnSettings(page, table, 'total_amount_sum');
      await page.locator('#selectColumnHighlight').selectOption('below');
      await page.locator('#inputColumnHighlightValue').fill(String(line));
      await page.locator('#inputColumnHighlightValue').press('Enter');
      await expect.poll(async () => belowIn('220,38,38')(await tHighlightCells(canvasTable, 'total_amount_sum')),
        { message: 'the totals under the line, in red', timeout: 30_000, intervals: [1_000] }).toBe(true);
      await page.locator('#btnColumnHighlightColor-green').click();
      await expect.poll(async () => belowIn('22,163,74')(await tHighlightCells(canvasTable, 'total_amount_sum')),
        { message: 'the same two totals, now in green', timeout: 30_000, intervals: [1_000] }).toBe(true);
      await closeColumnSettings(page);
      // - the scale on the counts is untouched by the second rule.
      expect(scaled(await tHighlightCells(canvasTable, 'order_id_count')), 'the counts keep their scale').toBe(true);

      // The two rules, as the canvas stores them: each with its column.
      const both = {
        order_id_count: { highlight: { kind: 'scale' } },
        total_amount_sum: { highlight: { kind: 'below', value: line, color: 'green' } },
      };
      const stored = await eStoredWidgets(page, canvasId,
        (w) => w[0]?.displayConfig?.columnSettings?.total_amount_sum?.highlight?.color === 'green');
      expect(stored[0].displayConfig.columnSettings, 'the stored rules').toEqual(both);

      // + Published: the same scale and the same two green totals.
      let tables: string[] = [];
      await expect.poll(async () => (tables = (await getCanvasComponentIds(page, canvasId)).tabulator ?? []).length,
        { message: 'the saved canvas names the table', timeout: 30_000, intervals: [1_000] }).toBe(1);
      const published = await publishDashboard(page);
      reportId = published.reportId;
      await openPublished(page, reportId);
      const pub = page.locator(`[component-id="${tables[0]}"]`);
      await pWaitCells(page, tables[0], (cells) => cells.length === pChannels.length, 'the published rows');
      await expect.poll(async () => scaled(await tHighlightCells(pub, 'order_id_count')),
        { message: 'the published counts carry the scale', timeout: 60_000, intervals: [1_000] }).toBe(true);
      await expect.poll(async () => belowIn('22,163,74')(await tHighlightCells(pub, 'total_amount_sum')),
        { message: 'the published totals under the line, in green', timeout: 60_000, intervals: [1_000] }).toBe(true);

      // - Removed: the scale goes from the Canvas and from the stored rules, the other rule stays.
      await fReopenCanvas(page, canvasId, table);
      await fSelectWidget(page, table);
      await openColumnSettings(page, table, 'order_id_count');
      await page.locator('#selectColumnHighlight').selectOption('');
      await closeColumnSettings(page);
      await expect.poll(async () => unmarked(await tHighlightCells(canvasTable, 'order_id_count')),
        { message: 'no count is coloured any more', timeout: 30_000, intervals: [1_000] }).toBe(true);
      await expect.poll(async () => belowIn('22,163,74')(await tHighlightCells(canvasTable, 'total_amount_sum')),
        { message: 'the green totals stay', timeout: 30_000, intervals: [1_000] }).toBe(true);
      let left = await eStoredWidgets(page, canvasId, (w) => w[0]?.displayConfig?.columnSettings?.order_id_count === undefined);
      expect(left[0].displayConfig.columnSettings, 'only the totals rule is stored').toEqual({ total_amount_sum: both.total_amount_sum });

      // - and the last one: nothing coloured, and no rules stored at all.
      await openColumnSettings(page, table, 'total_amount_sum');
      await page.locator('#selectColumnHighlight').selectOption('');
      await closeColumnSettings(page);
      await expect.poll(async () => unmarked(await tHighlightCells(canvasTable, 'total_amount_sum')),
        { message: 'no total is coloured any more', timeout: 30_000, intervals: [1_000] }).toBe(true);
      left = await eStoredWidgets(page, canvasId, (w) => w[0]?.displayConfig?.columnSettings?.total_amount_sum === undefined);
      expect(left[0].displayConfig.columnSettings ?? {}, 'the rules are gone from the canvas').toEqual({});

      // - Published again, the dashboard colours nothing either; its rows are all still there.
      const again = await publishDashboard(page);
      expect(again.reportId, 'publishing again keeps the report').toBe(reportId);
      await openPublished(page, reportId);
      await pWaitCells(page, tables[0], (cells) => cells.length === pChannels.length, 'the republished rows');
      await expect.poll(async () => {
        const counted = await tHighlightCells(pub, 'order_id_count');
        const summed = await tHighlightCells(pub, 'total_amount_sum');
        return unmarked(counted) && unmarked(summed);
      }, { message: 'the republished table colours nothing', timeout: 60_000, intervals: [1_000] }).toBe(true);
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

test('(canvas mechanics) M104 A number tile shows the value field the author picks', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;
  try {
    await withFreshCanvas(page, 'E2E mech M104 Number value field', async (canvasId) => {
      // One answer, two measures, counted in the seeded rows:
      //   SELECT COUNT(order_id) AS order_id_count, SUM(qty) AS qty_sum FROM dash_demo.order_lines;  -> 59996, 140435
      const lines = frozenRows('order_lines');
      const lineCount = lines.filter((r) => r.order_id !== '').length;
      const units = lines.reduce((s, r) => s + Number(r.qty || 0), 0);
      expect(units, 'the two measures differ, so the tile can only show one of them').not.toBe(lineCount);
      const shown = (n: number) => n.toLocaleString('en-US');

      const tile = await eNewVisualWidget(page, 'order_lines');
      await addAggregation(page, 0, 'COUNT', 'order_id');
      await addAggregation(page, 1, 'SUM', 'qty');
      await waitForAnswer(page);
      await switchToWidget(page, 'value');
      // A plain number, so what the tile writes is the value itself.
      await setValueFormat(page, 'number');
      // As it comes: the first measure of the answer.
      await expect(page.locator(`#widgetViz-${tile}`), 'before a pick the tile shows the first measure')
        .toHaveText(shown(lineCount), { timeout: 30_000 });

      // + the second measure picked as the value field: the tile shows the units, not the line count.
      await setValueField(page, 'qty_sum');
      await expect(page.locator(`#widgetViz-${tile}`), 'the Canvas shows the units')
        .toHaveText(shown(units), { timeout: 30_000 });

      // - picked back, the first measure shows again.
      await setValueField(page, 'order_id_count');
      await expect(page.locator(`#widgetViz-${tile}`), 'picked back, the line count again')
        .toHaveText(shown(lineCount), { timeout: 30_000 });

      // + the units once more, stored, and published.
      await setValueField(page, 'qty_sum');
      await expect(page.locator(`#widgetViz-${tile}`)).toHaveText(shown(units), { timeout: 30_000 });
      const stored = await eStoredWidgets(page, canvasId, (w) => w[0]?.displayConfig?.field === 'qty_sum');
      expect(stored[0].displayConfig.field, 'the canvas keeps the pick').toBe('qty_sum');
      let numbers: string[] = [];
      await expect.poll(async () => (numbers = (await getCanvasComponentIds(page, canvasId)).value ?? []).length,
        { message: 'the saved canvas names the tile', timeout: 30_000, intervals: [1_000] }).toBe(1);
      const published = await publishDashboard(page);
      reportId = published.reportId;
      await openPublished(page, reportId);
      await pPublishedNumberIs(page, numbers[0], units, 'the published tile shows the units, not the line count');
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

/**
 * The regions a map coloured with data, each with the number its tooltip gives (one without data says
 * "No data" there), keyed by the region's name in the GeoJSON.
 * Read off the Leaflet map `rb-map` hands out (`getMapInstance`). Canvas: the locator is the map itself
 * (`widgetViz-<id>`); published: the map's own box (`widgetMap-<cid>`), inside the `rb-map` element.
 */
async function mColouredRegions(map: Locator): Promise<Record<string, number> | null> {
  if ((await map.count()) === 0) return null;
  return map.evaluate((el) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const leaflet = ((el.closest('rb-map') ?? el) as any).getMapInstance?.();
    if (!leaflet) return null;
    const out: Record<string, number> = {};
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    leaflet.eachLayer((layer: any) => {
      if (!layer.feature) return;
      const said = String(layer.getTooltip?.()?.getContent?.()?.textContent ?? '');
      const value = said.match(/:\s*([\d.,]+)$/);
      if (value) out[String(layer.feature.properties?.name ?? '')] = Number(value[1].replace(/,/g, ''));
    });
    return out;
  });
}

/** The colours the regions with a number are drawn in, each once and whatever its strength. */
async function mFills(map: Locator): Promise<string[]> {
  return map.evaluate((el) => {
    const fills = new Set<string>();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ((el.closest('rb-map') ?? el) as any).getMapInstance?.()?.eachLayer((layer: any) => {
      const said = String(layer.getTooltip?.()?.getContent?.()?.textContent ?? '');
      if (layer.feature && /:\s*[\d.,]+$/.test(said)) fills.add(String(layer.options?.fillColor).replace(/, [\d.]+\)$/, ')'));
    });
    return [...fills];
  });
}

test('(canvas mechanics) M105 A map of US states', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;
  try {
    await withFreshCanvas(page, 'E2E mech M105 US states map', async (canvasId) => {
      // The states come from geo_cities.state_code: the two-letter state of dash_demo's 5 US cities (empty
      // for the others), where all its US orders are. The truths are counted in the frozen rows the seed
      // loads (`frozenRows`), never typed in. With the data seeded for 2026-09-30 they are:
      //   SELECT g.state_code, COUNT(*) FROM dash_demo.orders o JOIN dash_demo.geo_cities g ON g.city_id = o.city_id
      //   WHERE g.country_code = 'US' GROUP BY g.state_code ORDER BY g.state_code;
      //   -> CA 776 | GA 588 | IL 601 | NY 605 | TX 546
      const STATE_NAMES: Record<string, string> = { CA: 'California', GA: 'Georgia', IL: 'Illinois', NY: 'New York', TX: 'Texas' };
      const stateOfCity = new Map(frozenRows('geo_cities').filter((c) => c.state_code).map((c) => [c.city_id, c.state_code]));
      const STATES: Record<string, number> = {};
      for (const o of cOrders) {
        const code = stateOfCity.get(o.city_id);
        if (!code) continue;
        const name = STATE_NAMES[code] ?? `no name for state ${code}`;
        STATES[name] = (STATES[name] ?? 0) + 1;
      }
      const US_SHAPES = 52; // public/geojson/us-states.geojson: the 50 states, DC and Puerto Rico
      const SQL = 'SELECT g.state_code AS state, COUNT(*) AS orders\nFROM dash_demo.orders o\n'
        + 'JOIN dash_demo.geo_cities g ON g.city_id = o.city_id\n'
        + "WHERE g.country_code = 'US'\nGROUP BY g.state_code\nORDER BY g.state_code";
      // Compared as sorted [name, number] pairs, whatever order the GeoJSON lists its regions in.
      const canonical = (o: Record<string, number> | null) =>
        (o ? JSON.stringify(Object.keys(o).sort().map((name) => [name, o[name]])) : 'no map yet');
      const coloured = async (map: Locator) => canonical(await mColouredRegions(map));

      // The states stand in another table than the orders: the author writes the join.
      await addWidgetFromQuery(page);
      const mapId = await getLastWidgetId(page);
      await runSqlQuery(page, SQL);
      await expect(dRowCount(page), 'one row per state').toContainText(`${Object.keys(STATES).length} rows returned`, { timeout: 30_000 });
      await switchToWidget(page, 'map');

      // + Region "US states": the map is the 52 US shapes, and the states the orders went to are
      //   coloured, each with its count.
      await setMapConfig(page, { type: 'region', region: 'us_states', regionField: 'state', field: 'orders' });
      await expect.poll(() => eMapShapes(page, mapId), { message: 'the US map, state by state', timeout: 60_000, intervals: [1_000] })
        .toBe(US_SHAPES);
      await expect.poll(() => coloured(page.locator(`[id="widgetViz-${mapId}"]`)),
        { message: 'the states coloured with their orders', timeout: 60_000, intervals: [1_000] })
        .toBe(canonical(STATES));

      // - Region "World countries": the same answer draws the world, and no US state is among what it colours
      //   (CA, GA and IL read there as Canada, Gabon and Israel: what the wrong region gives, so not asserted).
      await setMapConfig(page, { region: 'world_countries' });
      await expect.poll(() => eMapShapes(page, mapId), { message: 'the world map', timeout: 60_000, intervals: [1_000] })
        .toBeGreaterThan(US_SHAPES);
      const asCountries = await mColouredRegions(page.locator(`[id="widgetViz-${mapId}"]`));
      expect(Object.keys(asCountries ?? {}).filter((name) => name in STATES), 'no US state on a world map').toEqual([]);
      await setMapConfig(page, { region: 'us_states' });
      await expect.poll(() => eMapShapes(page, mapId), { timeout: 60_000, intervals: [1_000] }).toBe(US_SHAPES);

      // + its colours, from another set, and what they stand for: the fewest and the most orders of a state, until that is switched off.
      const legend = page.locator(`[id="widgetMapLegend-${mapId}"]`);
      const counts = Object.values(STATES);
      for (const n of [Math.min(...counts), Math.max(...counts)]) await expect(legend).toContainText(String(n));
      await openDisplayTab(page);
      await page.locator('#btnMapPalette-warm').click();
      await expect.poll(() => mFills(page.locator(`[id="widgetViz-${mapId}"]`)), { message: 'every state in red', timeout: 30_000 })
        .toEqual(['rgba(214, 39, 40)']);
      await (await reach(page, '#chkMapLegend')).uncheck();
      await expect(legend).toHaveCount(0);

      // The region, the location and the metric, as the canvas stores them.
      const stored = await eStoredWidgets(page, canvasId,
        (w) => w[0]?.type === 'map' && w[0]?.displayConfig?.region === 'us_states' && w[0]?.displayConfig?.field === 'orders');
      expect(stored[0].displayConfig).toMatchObject({ mapType: 'region', region: 'us_states', regionField: 'state', field: 'orders' });

      // + Published: the same US map, the same states with the same numbers.
      let maps: string[] = [];
      await expect.poll(async () => (maps = (await getCanvasComponentIds(page, canvasId)).map ?? []).length,
        { message: 'the saved canvas names the map', timeout: 30_000, intervals: [1_000] }).toBe(1);
      const published = await publishDashboard(page);
      reportId = published.reportId;
      await openPublished(page, reportId);
      const pubMap = page.locator(`[id="widgetMap-${maps[0]}"]`);
      await expect.poll(() => eMapShapes(page, maps[0]), { message: 'published, the US map', timeout: 60_000, intervals: [1_000] })
        .toBe(US_SHAPES);
      await expect.poll(() => coloured(pubMap),
        { message: 'published, the states coloured with their orders', timeout: 60_000, intervals: [1_000] })
        .toBe(canonical(STATES));
      expect(await mFills(pubMap), 'in the same colour').toEqual(['rgba(214, 39, 40)']);
      await expect(page.locator(`[id="widgetMapLegend-${maps[0]}"]`), 'and without a legend').toHaveCount(0);

      // + its reader comes nearer with one button, and back with the other.
      const near = () => pubMap.evaluate((el) => (el.closest('rb-map') as unknown as { getMapInstance(): { getZoom(): number } }).getMapInstance().getZoom());
      const whole = await near();
      await page.locator(`[id="btnMapZoomIn-${maps[0]}"]`).click();
      await expect.poll(near, { message: 'one step nearer', timeout: 15_000 }).toBe(whole + 1);
      // The map moves for a quarter of a second, and takes no other step before it stands still.
      await expect(pubMap.locator('.leaflet-map-pane')).not.toHaveClass(/leaflet-zoom-anim/);
      await page.locator(`[id="btnMapZoomOut-${maps[0]}"]`).click();
      await expect.poll(near, { message: 'the whole map again', timeout: 15_000 }).toBe(whole);
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

test('(canvas mechanics) M106 A slicer picking one value at a time, with its label, order, counts and a cap on its values', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;

  // The truths, counted in the frozen rows the seed loads (`pOrders`), never typed in. With the data
  // seeded for 2026-09-30 they are:
  //   SELECT channel, COUNT(*) FROM dash_demo.orders GROUP BY channel ORDER BY 2 DESC
  //     -> web 13169, mobile_app 4932, marketplace 3723, sales_rep 2176   (24000 in all)
  const perChannel: Record<string, number> = Object.fromEntries(
    pChannels.map((c) => [c, pCount((r) => r.channel === c)]));
  // "A to Z" is the channels as text: marketplace, mobile_app, sales_rep, web.
  const alphabetical = [...pChannels].sort((a, b) => a.localeCompare(b));
  // "Most rows first": web, mobile_app, marketplace, sales_rep.
  const byCount = [...pChannels].sort((a, b) => perChannel[b] - perChannel[a]);
  // The values a slicer draws, in the order it draws them, read off their own ids (`slicerValue-<slicer>-<value>`).
  const drawn = async (slicer: string): Promise<string[]> =>
    page.locator(`[id^="slicerValue-${slicer}-"]`).evaluateAll(
      (els, prefix) => els.map((el) => el.id.slice(prefix.length)), `slicerValue-${slicer}-`);
  // The count a value carries next to it: the digits of its button (a channel's name has none).
  const countOf = async (slicer: string, value: string): Promise<string> => bDigits(await pValue(page, slicer, value).innerText());

  try {
    await withFreshCanvas(page, 'E2E mech M106 Single-pick slicer', async (canvasId) => {
      // A KPI of the orders, then a slicer on their channel: the slicer is the widget the panel shows.
      const kpi = await eNewVisualWidget(page, 'orders');
      await addAggregation(page, 0, 'COUNT', 'order_id');
      await waitForAnswer(page);
      await switchToWidget(page, 'value');
      await g4ScalarIs(page, kpi, pOrders.length, 'the KPI counts every order');
      const slicer = await addSlicer(page, 'dash_demo.orders', 'channel');
      const box = page.locator(`[id="slicer-${slicer}"]`);
      const footer = page.locator(`[id="slicerCount-${slicer}"]`);
      await expect(pValue(page, slicer, 'web'), 'the slicer lists the channels').toBeVisible({ timeout: 30_000 });

      // ── The label ─────────────────────────────────────────────────────────
      // − with no label typed the slicer is headed by its field.
      await expect(box, 'the name of its field').toContainText('Channel');
      // + the label typed is the slicer's heading.
      await page.locator('#inputSlicerLabel').fill('Sales channel');
      await expect(box, 'the slicer is headed by the label typed').toContainText('Sales channel', { timeout: 15_000 });

      // ── The cap on its values, and the footer that counts them ────────────
      await expect(footer, 'the footer counts every channel').toHaveText(`${pChannels.length} values`);
      await (await reach(page, '#selectSlicerSort')).selectOption('asc');
      await page.locator('#inputSlicerMaxValues').fill('2');
      // + a cap of 2 keeps the first two in the slicer's own order, and the footer says that there are more.
      await expect(footer, 'the footer says what the cap leaves').toHaveText('The first 2 values', { timeout: 15_000 });
      await expect.poll(async () => drawn(slicer), { message: 'the first two channels as text', timeout: 15_000 })
        .toEqual(alphabetical.slice(0, 2));
      // − what the cap cut is not on the list at all (not greyed: gone).
      for (const cut of alphabetical.slice(2)) {
        await expect(pValue(page, slicer, cut), `${cut} is past the cap`).toHaveCount(0);
      }

      // ── One value at a time ───────────────────────────────────────────────
      const [first, second] = alphabetical.slice(0, 2); // marketplace, mobile_app
      await page.locator('#chkSlicerMultiSelect').uncheck();
      await pClick(page, slicer, first);
      await g4ScalarIs(page, kpi, perChannel[first], `the KPI counts the ${first} orders`);
      // + a second pick REPLACES the first: the KPI is the second value's orders alone, not the two summed.
      await pClick(page, slicer, second);
      await g4ScalarIs(page, kpi, perChannel[second], `a second pick replaces the first: the ${second} orders alone`);
      await expect(page.locator(`[id="btnRemoveSelection-channel-${second}"]`), 'one chip, for the value on').toBeVisible();
      await expect(page.locator(`[id="btnRemoveSelection-channel-${first}"]`), 'the first pick is gone').toHaveCount(0);
      await expect(pValue(page, slicer, first), 'and is no longer shown as picked').not.toHaveAttribute('data-state', 'selected');
      // − picking the value that is on drops it, so the reader can always get back to no filter.
      await pClick(page, slicer, second);
      await g4ScalarIs(page, kpi, pOrders.length, 'the same value again: every order');
      await expect(page.locator('#selectionBar'), 'nothing is picked').toHaveCount(0);

      // ── Sorted by count, with the counts shown ────────────────────────────
      await page.locator('#inputSlicerMaxValues').fill('1000');
      await expect(footer, 'the cap lifted: every channel').toHaveText(`${pChannels.length} values`, { timeout: 15_000 });
      // − counts are off by default: a value is its name alone.
      expect(await countOf(slicer, 'web'), 'no count until it is asked for').toBe('');
      await page.locator('#selectSlicerSort').selectOption('count_desc');
      await page.locator('#chkSlicerShowCount').check();
      // + the most orders first: web, mobile_app, marketplace, sales_rep.
      await expect.poll(async () => drawn(slicer), { message: 'the channels with the most orders first', timeout: 15_000 })
        .toEqual(byCount);
      // + each value carries its own number of orders.
      for (const channel of pChannels) {
        await expect.poll(async () => countOf(slicer, channel), { message: `${channel} shows its orders`, timeout: 15_000 })
          .toBe(String(perChannel[channel]));
      }
      // + the cap now cuts by count: the three biggest channels stay.
      await page.locator('#inputSlicerMaxValues').fill('3');
      await expect(footer).toHaveText('The first 3 values', { timeout: 15_000 });
      await expect.poll(async () => drawn(slicer), { message: 'the three biggest channels', timeout: 15_000 })
        .toEqual(byCount.slice(0, 3));

      // The saved slicer says all of it, the way the published one will read it.
      await expect.poll(async () => {
        const saved = (await getCanvasComponentIds(page, canvasId))['slicer'] ?? [];
        return saved.join(',');
      }, { message: 'the saved canvas names the slicer after its field', timeout: 30_000, intervals: [1_000] })
        .toMatch(/^slicer_channel_[^,]+$/);
      const ids = await getCanvasComponentIds(page, canvasId);
      const pubKpi = ids.value[0];
      const pubSlicer = ids['slicer'][0];

      // ── The same slicer, published ────────────────────────────────────────
      const published = await publishDashboard(page);
      reportId = published.reportId;
      await openPublished(page, reportId);
      const pubBox = page.locator(`[id="slicer-${pubSlicer}"]`);
      await expect(pValue(page, pubSlicer, 'mobile_app'), 'the published slicer lists its values')
        .toBeVisible({ timeout: 60_000 });
      await pPublishedNumberIs(page, pubKpi, pOrders.length, 'the published KPI counts every order');

      // + its label and its cap.
      await expect(pubBox, 'the published slicer has the label').toContainText('Sales channel');
      await expect(page.locator(`[id="slicerCount-${pubSlicer}"]`), 'and the cap of 3').toHaveText('The first 3 values');

      // + one value at a time here too: the second pick replaces the first. (mobile_app and marketplace
      //   are among the three biggest channels, so both are on the list.)
      await pClick(page, pubSlicer, 'mobile_app');
      await pPublishedNumberIs(page, pubKpi, perChannel.mobile_app, 'the published KPI counts the mobile_app orders');
      await pClick(page, pubSlicer, 'marketplace');
      await pPublishedNumberIs(page, pubKpi, perChannel.marketplace, 'a second pick replaces the first');
      await expect(page.locator('[id="btnRemoveSelection-channel-marketplace"]'), 'one chip, for the value on').toBeVisible();
      await expect(page.locator('[id="btnRemoveSelection-channel-mobile_app"]'), 'the first pick is gone').toHaveCount(0);
      // − and the value that is on, picked again, drops it.
      await pClick(page, pubSlicer, 'marketplace');
      await pPublishedNumberIs(page, pubKpi, pOrders.length, 'every order again');
      await expect(page.locator('#selectionBar'), 'nothing is picked').toHaveCount(0);

      // + the order and the counts, as on the canvas.
      await expect.poll(async () => drawn(pubSlicer), { message: 'the published slicer: most orders first', timeout: 30_000 })
        .toEqual(byCount.slice(0, 3));
      for (const channel of byCount.slice(0, 3)) {
        await expect.poll(async () => countOf(pubSlicer, channel), { message: `published, ${channel} shows its orders`, timeout: 30_000 })
          .toBe(String(perChannel[channel]));
      }
      // − the channel the cap cut is not on the published list either.
      await expect(pValue(page, pubSlicer, byCount[3]), `${byCount[3]} is past the cap`).toHaveCount(0);
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

test('(canvas mechanics) M107 A slicer\'s search box and height, by itself and in its code view', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);

  // The truths, counted in the frozen rows the seed loads (`pOrders`), never typed in:
  //   SELECT COUNT(DISTINCT country_code) FROM dash_demo.orders                        -> 18
  //   SELECT DISTINCT country_code FROM dash_demo.orders WHERE lower(country_code) LIKE '%e%'
  //                                                                                   -> DE, ES, IE, SE
  //   SELECT COUNT(*) FROM dash_demo.orders WHERE device = 'tablet'                     -> 2392
  const countries = [...new Set(pOrders.map((r) => r.country_code))].filter((c) => c !== '').sort();
  const withE = countries.filter((c) => c.toLowerCase().includes('e'));
  const tablets = pCount((r) => r.device === 'tablet');
  expect(countries.length, 'more countries than the 10 a search box comes with by itself').toBeGreaterThan(10);
  expect(withE.length, 'some, not all, countries have an e').toBeGreaterThan(0);
  expect(withE.length).toBeLessThan(countries.length);

  /** The values a slicer draws, read off their own ids (`slicerValue-<slicer>-<value>`), sorted. */
  const drawn = async (slicer: string): Promise<string[]> =>
    (await page.locator(`[id^="slicerValue-${slicer}-"]`).evaluateAll(
      (els, prefix) => els.map((el) => el.id.slice(prefix.length)), `slicerValue-${slicer}-`)).sort();
  /** How tall the slicer's value list is drawn, and how tall its values would be uncut. */
  const listHeight = async (slicer: string): Promise<{ height: number; content: number }> =>
    page.locator(`[id="slicer-${slicer}"]`).evaluate((el) => {
      const list = el.querySelector('.slicer-list') as HTMLElement | null;
      return list
        ? { height: Math.round(list.getBoundingClientRect().height), content: list.scrollHeight }
        : { height: -1, content: -1 };
    });

  await withFreshCanvas(page, 'E2E mech M107 Slicer search height DSL', async (canvasId) => {
    const kpi = await eNewVisualWidget(page, 'orders');
    await addAggregation(page, 0, 'COUNT', 'order_id');
    await waitForAnswer(page);
    await switchToWidget(page, 'value');
    await g4ScalarIs(page, kpi, pOrders.length, 'the KPI counts every order');

    const slicer = await addSlicer(page, 'dash_demo.orders', 'country_code');
    const search = page.locator(`[id="slicerSearch-${slicer}"]`);
    await expect(pValue(page, slicer, 'DE'), 'the slicer lists the countries').toBeVisible({ timeout: 30_000 });
    await expect(page.locator(`[id="slicerCount-${slicer}"]`), 'every country, counted')
      .toHaveText(`${countries.length} values`);

    // ── The search box and the height ─────────────────────────────────────
    // + a long list has its search box by itself, and what is typed narrows it to the values that hold it.
    await expect(search, 'more than 10 values come with a search box').toBeVisible();
    await search.fill('e');
    await expect.poll(async () => drawn(slicer), { message: 'only the countries with an e', timeout: 15_000 })
      .toEqual(withE);
    await expect(pValue(page, slicer, 'US'), 'a country without one is not listed').toHaveCount(0);
    await expect(page.locator(`[id="slicerCount-${slicer}"]`), 'the search narrows the view, not the values')
      .toHaveText(`${countries.length} values`);
    // − an emptied box shows every value again.
    await search.fill('');
    await expect.poll(async () => drawn(slicer), { message: 'every country again', timeout: 15_000 })
      .toEqual(countries);
    // + the list grows with its values up to 300 px: 18 countries are taller, so it stops there.
    await expect.poll(async () => (await listHeight(slicer)).height, { message: 'the list stops at 300 px', timeout: 15_000 })
      .toBe(300);
    expect((await listHeight(slicer)).content, 'the values are taller than the list').toBeGreaterThan(300);

    // ── The code view ─────────────────────────────────────────────────────
    // + the slicer's settings, written as code: its field among them.
    await openDslEditor(page);
    await expect(page.locator('#dslEditorInput'), 'the code names the field')
      .toContainText("field 'country_code'", { timeout: 15_000 });
    // + what is rare is said there: no search box, and a height of one's own.
    await setWidgetDsl(page, "slicer {\n  field 'country_code'\n  showSearch false\n  height '240px'\n}\n");
    await expect(search, 'no search box, however long the list').toHaveCount(0, { timeout: 15_000 });
    await expect.poll(async () => (await listHeight(slicer)).height, { message: 'the height written: 240 px', timeout: 15_000 })
      .toBe(240);
    await expect.poll(async () => (await cStoredWidget(page, canvasId, slicer))?.displayConfig?.dslConfig?.height,
      { message: 'the canvas keeps the height', timeout: 30_000, intervals: [1_000] }).toBe('240px');
    // + the code is the setting: written by hand, it gives the slicer another field and a label.
    await setWidgetDsl(page, "slicer {\n  field 'device'\n  label 'Device'\n}\n");
    await expect(page.locator('#selectSlicerField'), 'the field picker follows the code').toHaveValue('device', { timeout: 15_000 });
    await expect(page.locator('#inputSlicerLabel'), 'and so does the label box').toHaveValue('Device');
    await expect(page.locator(`[id="slicer-${slicer}"]`), 'the slicer is headed by the new label')
      .toContainText('Device', { timeout: 15_000 });
    await expect.poll(async () => drawn(slicer), { message: 'the slicer lists the devices now', timeout: 30_000 })
      .toEqual(pDevices);
    await expect(pValue(page, slicer, 'DE'), 'and no country any more').toHaveCount(0);
    // − what the code no longer says is back to its default: three devices are too few for a search box.
    await expect(search, 'no search box for three values').toHaveCount(0);
    // + and the new field filters: a tablet pick counts the tablet orders.
    await pClick(page, slicer, 'tablet');
    await g4ScalarIs(page, kpi, tablets, 'the KPI counts the orders made on a tablet');
    await expect(page.locator('[id="btnRemoveSelection-device-tablet"]'), 'the chip names the new field').toBeVisible();
    await pClick(page, slicer, 'tablet');
    await g4ScalarIs(page, kpi, pOrders.length, 'dropped again: every order');
  });
});

/**
 * Click the region a country code names on a map (`widgetMap-<id>`: the widget id on the Canvas, the
 * component id published - the same box either way).
 *
 * `rb-map` draws its regions on one canvas (`preferCanvas`), so there is no element per country to
 * find by id. The map itself is asked where that country's shape is (its feature carries the code),
 * and the mouse is clicked in the middle of
 * it, the way pClickBar clicks a bar. Polled, because a published tile is replaced by a copy of itself
 * whenever the selections change, and the copy draws its map again from scratch.
 */
async function m108ClickRegion(page: Page, mapId: string, code: string): Promise<void> {
  const box = () => page.locator(`[id="widgetMap-${mapId}"]`);
  let at: { x: number; y: number } | null = null;
  await expect
    .poll(async () => {
      if ((await box().count()) === 0) return false;
      await box().scrollIntoViewIfNeeded().catch(() => {});
      at = await box().evaluate((el, wanted) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const map = ((el.closest('rb-map') ?? el) as any).getMapInstance?.();
        if (!map) return null;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        let region: any = null;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        map.eachLayer((layer: any) => {
          const feature = layer.feature;
          if (region || !feature || typeof layer.getBounds !== 'function') return;
          if (feature.properties?.['ISO3166-1-Alpha-2'] === wanted) region = layer;
        });
        if (!region) return null;
        const middle = region.getBounds().getCenter();
        const rect = map.getContainer().getBoundingClientRect();
        const outside = (p: { x: number; y: number }) => p.x < 0 || p.y < 0 || p.x > rect.width || p.y > rect.height;
        // A box too wide and short for every country with orders frames where most of them are
        // (Europe); a reader drags the map to the country, and so does the test.
        if (outside(map.latLngToContainerPoint(middle))) map.panTo(middle, { animate: false });
        const point = map.latLngToContainerPoint(middle);
        if (outside(point)) return null;
        return { x: rect.x + point.x, y: rect.y + point.y };
      }, code);
      return at !== null;
    }, { message: `the map draws ${code}`, timeout: 60_000, intervals: [1_000] })
    .toBe(true);
  await page.mouse.click(at!.x, at!.y);
  await page.waitForTimeout(500);
}

// Indented like its neighbours M56-M97 (at the describe's own level, column 0).

test('(canvas mechanics) M108 A table row and a map region filter the dashboard, and one chip is taken off', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;

  // The truths, counted in the frozen rows the seed loads (`pOrders`), never typed in:
  //   SELECT COUNT(*) FROM dash_demo.orders WHERE channel = 'web'                        -> 13169
  //   SELECT COUNT(*) FROM dash_demo.orders WHERE country_code = 'BR'                    -> 987
  //   SELECT COUNT(*) FROM dash_demo.orders WHERE channel = 'web' AND country_code = 'BR' -> 542
  //   SELECT channel, COUNT(*) FROM dash_demo.orders WHERE country_code = 'BR' GROUP BY 1
  //     -> marketplace 140, mobile_app 196, sales_rep 109, web 542
  // Brazil, because its shape is large and its middle is inside it, so a click there lands on it.
  const COUNTRY = 'BR';
  const web = (r: Record<string, string>) => r.channel === 'web';
  const inCountry = (r: Record<string, string>) => r.country_code === COUNTRY;
  const webCount = pCount(web);
  const countryCount = pCount(inCountry);
  const bothCount = pCount((r) => web(r) && inCountry(r));
  const countryPerChannel: Record<string, number> = {};
  for (const r of pOrders) if (inCountry(r)) countryPerChannel[r.channel] = (countryPerChannel[r.channel] ?? 0) + 1;
  expect(bothCount, 'web orders were shipped to the country').toBeGreaterThan(0);

  try {
    await withFreshCanvas(page, 'E2E mech M108 Table and map clicks', async (canvasId) => {
      // A KPI to be filtered; a table of the orders per channel and a map of them per country, both
      // built in the Visual tab on the same table, so a click on either reaches the other and the KPI.
      const kpi = await eNewVisualWidget(page, 'orders');
      await addAggregation(page, 0, 'COUNT', 'order_id');
      await waitForAnswer(page);
      await switchToWidget(page, 'value');
      await g4ScalarIs(page, kpi, pOrders.length, 'the KPI counts every order');

      const table = await eNewVisualWidget(page, 'orders');
      await addAggregation(page, 0, 'COUNT', 'order_id');
      await addGroupBy(page, 'channel');
      await waitForAnswer(page);
      await switchToWidget(page, 'tabulator');
      await pWaitRows(page, table, (rows) => rows.length === pChannels.length, 'a row per channel');
      await setClicksFilter(page, 'table', true);

      const map = await eNewVisualWidget(page, 'orders');
      await addAggregation(page, 0, 'COUNT', 'order_id');
      await addGroupBy(page, 'country_code');
      await waitForAnswer(page);
      await switchToWidget(page, 'map');
      await setMapConfig(page, {
        type: 'region', region: 'world_countries', regionField: 'country_code', field: 'order_id_count',
      });
      await expect.poll(() => eMapShapes(page, map), { message: 'the map draws its countries', timeout: 60_000, intervals: [1_000] })
        .toBeGreaterThan(0);

      // − a map whose clicks do not filter selects nothing when a country is clicked.
      await m108ClickRegion(page, map, COUNTRY);
      await expect(page.locator('#selectionBar'), 'this map selects nothing').toHaveCount(0);
      await g4ScalarIs(page, kpi, pOrders.length, 'and the KPI still counts every order');
      await setClicksFilter(page, 'map', true);

      // + a click on the table's web row selects web: the KPI counts the web orders.
      const canvasCell = page.locator(`[id^="tabCell-${table}-"][id$="-channel"]`, { hasText: /^\s*Web\s*$/ }).first();
      await expect(canvasCell, 'the table draws a web row').toBeVisible({ timeout: 30_000 });
      await canvasCell.click();
      await g4ScalarIs(page, kpi, webCount, 'a table row: the web orders');
      await expect(page.locator('[id="btnRemoveSelection-channel-web"]'), 'a chip for the row clicked').toBeVisible();
      // − the table is not filtered by its own clicks: every channel is still there to click.
      await pWaitRows(page, table, (rows) => rows.length === pChannels.length, 'the clicked table keeps every channel');

      // + a click on the country ANDs with the row: the web orders of that country.
      await m108ClickRegion(page, map, COUNTRY);
      await g4ScalarIs(page, kpi, bothCount, `a region too: the web orders of ${COUNTRY}`);
      await expect(page.locator(`[id="btnRemoveSelection-country_code-${COUNTRY}"]`), 'a chip for the country').toBeVisible();
      // + and the table answers for that country, channel by channel.
      await pWaitRows(page, table,
        (rows) => rows.length === Object.keys(countryPerChannel).length
          && rows.every((r) => Number(r.order_id_count) === countryPerChannel[String(r.channel)]),
        `the table counts the orders of ${COUNTRY} per channel`);

      // + one chip taken off drops that selection alone: the country's orders, every channel.
      await page.locator('[id="btnRemoveSelection-channel-web"]').click();
      await g4ScalarIs(page, kpi, countryCount, `the row's chip off: every order of ${COUNTRY}`);
      await expect(page.locator('[id="btnRemoveSelection-channel-web"]'), 'that chip is gone').toHaveCount(0);
      await expect(page.locator(`[id="btnRemoveSelection-country_code-${COUNTRY}"]`), 'the other one stays').toBeVisible();
      // − and the last chip off leaves nothing selected.
      await page.locator(`[id="btnRemoveSelection-country_code-${COUNTRY}"]`).click();
      await g4ScalarIs(page, kpi, pOrders.length, 'no chip: every order');
      await expect(page.locator('#selectionBar')).toHaveCount(0);

      // ── The same clicks, on the published page ─────────────────────────────
      let ids: Record<string, string[]> = {};
      await expect.poll(async () => {
        ids = await getCanvasComponentIds(page, canvasId);
        return (ids.value ?? []).length === 1 && (ids.tabulator ?? []).length === 1 && (ids.map ?? []).length === 1;
      }, { message: 'the saved canvas names the KPI, the table and the map', timeout: 30_000, intervals: [1_000] }).toBe(true);
      const pubKpi = ids.value[0];
      const pubTable = ids.tabulator[0];
      const pubMap = ids.map[0];
      const published = await publishDashboard(page);
      reportId = published.reportId;
      await openPublished(page, reportId);
      await pPublishedNumberIs(page, pubKpi, pOrders.length, 'the published KPI counts every order');
      await pWaitCells(page, pubTable, (cells) => cells.length === pChannels.length, 'the published table has a row per channel');

      // + the web row: the web orders.
      const pubCell = page.locator(`[id^="tabCell-${pubTable}-"][id$="-channel"]`, { hasText: /^\s*Web\s*$/ }).first();
      await expect(pubCell, 'the published table draws a web row').toBeVisible({ timeout: 30_000 });
      await pubCell.click();
      await pPublishedNumberIs(page, pubKpi, webCount, 'published, a table row: the web orders');
      await expect(page.locator('[id="btnRemoveSelection-channel-web"]'), 'its chip').toBeVisible();

      // + the country too: the web orders of that country, and the table per channel for it.
      await m108ClickRegion(page, pubMap, COUNTRY);
      await pPublishedNumberIs(page, pubKpi, bothCount, `published, a region too: the web orders of ${COUNTRY}`);
      await expect(page.locator(`[id="btnRemoveSelection-country_code-${COUNTRY}"]`), 'its chip').toBeVisible();
      await pWaitCells(page, pubTable,
        (cells) => cells.length === Object.keys(countryPerChannel).length
          && cells.every((row) => bDigits(row[1] ?? '') === String(countryPerChannel[Object.keys(countryPerChannel).find((channel) => asWritten(channel) === row[0]) ?? ''])),
        `the published table counts the orders of ${COUNTRY} per channel`);

      // + one chip off: the country's orders; the country's chip stays.
      await page.locator('[id="btnRemoveSelection-channel-web"]').click();
      await pPublishedNumberIs(page, pubKpi, countryCount, `published, the row's chip off: every order of ${COUNTRY}`);
      await expect(page.locator('[id="btnRemoveSelection-channel-web"]'), 'that chip is gone').toHaveCount(0);
      await expect(page.locator(`[id="btnRemoveSelection-country_code-${COUNTRY}"]`), 'the other one stays').toBeVisible();
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

test('(canvas mechanics) M109 A viewer sorts and pages a published table; Unpublish can be called off', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;

  // The truths, read off the frozen rows the seed loads (`frozenRows('products')`), never typed in.
  // unit_cost has 200 different values for 200 products, so every order of it is one order:
  //   SELECT MIN(unit_cost), MAX(unit_cost) FROM dash_demo.products                      -> 10.16, 1554.16
  //   SELECT product_id FROM dash_demo.products ORDER BY unit_cost DESC LIMIT 10 OFFSET 10
  //     -> 5095, 5076, 5091, 5079, 5086, 5118, 5115, 5109, 5101, 5105   (rows 11-20, the second page)
  const products = frozenRows('products');
  const byCostDesc = [...products].sort((a, b) => Number(b.unit_cost) - Number(a.unit_cost));
  expect(new Set(products.map((p) => p.unit_cost)).size, 'no two products cost the same').toBe(products.length);
  const cheapest = Number(byCostDesc[byCostDesc.length - 1].unit_cost);
  const dearest = Number(byCostDesc[0].unit_cost);
  const PAGE = 10;
  const firstPage = byCostDesc.slice(0, PAGE).map((p) => p.product_id);
  const secondPage = byCostDesc.slice(PAGE, 2 * PAGE).map((p) => p.product_id);

  try {
    await withFreshCanvas(page, 'E2E mech M109 Viewer sorts and pages', async (canvasId) => {
      // Every product, in a table of 10 rows a page.
      await addTableToCanvas(page, 'dash_demo.products');
      await switchToWidget(page, 'tabulator');
      await setTabulatorOptions(page, { pageSize: PAGE });

      let tables: string[] = [];
      await expect.poll(async () => (tables = (await getCanvasComponentIds(page, canvasId)).tabulator ?? []).length,
        { message: 'the saved canvas names the table', timeout: 30_000, intervals: [1_000] }).toBe(1);
      const table = tables[0];
      const published = await publishDashboard(page);
      reportId = published.reportId;
      const link = await createPlainShareLink(page);
      expect(await shareLinkStatus(page, link), 'the published dashboard answers').toBe(200);

      // ── Unpublish, called off ─────────────────────────────────────────────
      // + the dialog says what would go, and Cancel leaves everything as it was.
      await page.locator('#btnUnpublishDashboard').click();
      const dialog = page.locator('#dlgUnpublishDashboard');
      await expect(dialog, 'Unpublish asks first').toBeVisible({ timeout: 10_000 });
      await expect(page.locator('#txtUnpublishConsequences'), 'and names the dashboard')
        .toContainText(`/dashboard/${reportId}`);
      // − a click inside the dialog is not a click on its backdrop: it stays open.
      await page.locator('#txtUnpublishConsequences').click();
      await expect(dialog, 'a click on the question keeps it open').toBeVisible();
      await page.locator('#btnCancelUnpublish').click();
      await expect(dialog, 'Cancel closes it').toHaveCount(0);
      await expect(page.locator('#btnUnpublishDashboard'), 'the dashboard is still there to unpublish').toBeVisible();
      expect(await shareLinkStatus(page, link), 'after Cancel the dashboard still answers').toBe(200);
      // + a click on the backdrop closes it the same way, and takes nothing down either.
      await page.locator('#btnUnpublishDashboard').click();
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await page.locator('#overlayUnpublishDashboard').click({ position: { x: 5, y: 5 } });
      await expect(dialog, 'the backdrop closes it').toHaveCount(0);
      await expect(page.locator('#btnShareDashboard'), 'the dashboard can still be shared').toBeVisible();
      expect(await shareLinkStatus(page, link), 'after the backdrop the dashboard still answers').toBe(200);

      // ── A viewer sorts and pages the published table ──────────────────────
      await openPublished(page, reportId);
      await pWaitCells(page, table, (cells) => cells.length === PAGE, `the published table shows ${PAGE} rows a page`);
      const costHeader = page.locator(`[id="tabHeading-${table}-unit_cost"]`);
      /** The product ids of the rows the table draws now, top to bottom. */
      const drawnIds = async (): Promise<string[]> =>
        (await page.locator(`[id^="tabCell-${table}-"][id$="-product_id"]`).allInnerTexts()).map((t) => bDigits(t));

      // + a click on the header of a number sorts by it, the dearest first. A second click turns the order round, and a third one back.
      for (const [click, what, cost] of [['one click', 'dearest', dearest], ['a second click', 'cheapest', cheapest], ['a third click', 'dearest', dearest]] as const) {
        await costHeader.click();
        await expect.poll(async () => cFirstRowCell(page, table, 'unit_cost'),
          { message: `${click}: the ${what} product first`, timeout: 30_000, intervals: [1_000] }).toBeCloseTo(cost, 2);
      }
      // + the dearest first, then the next nine.
      await expect.poll(drawnIds, { message: 'page 1 is the ten dearest products', timeout: 30_000, intervals: [1_000] })
        .toEqual(firstPage);
      // − the 11th dearest is not on page 1.
      expect(await drawnIds(), 'the 11th product waits for page 2').not.toContain(secondPage[0]);

      // + page 2 holds rows 11-20 of that same order.
      await page.locator(`[id="${table}_btnTabulatorPage-2"]`).click();
      await expect.poll(drawnIds, { message: 'page 2 is the 11th to the 20th dearest', timeout: 30_000, intervals: [1_000] })
        .toEqual(secondPage);
      expect(await drawnIds(), 'and none of page 1').not.toContain(firstPage[0]);
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

test('(canvas mechanics) M110 A sales region draws a bar chart, not a US map', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M110 Region is a category', async (canvasId) => {
    // The sales regions, from the frozen rows the seed loads: APAC, EMEA, LATAM and NA. None is a US
    // state, so a US map would colour nothing; a region column is a category and gets a bar chart (D11).
    const regions = [...new Set(frozenRows('sales_targets').map((r) => r.region))];

    await addTableToCanvas(page, 'dash_demo.sales_targets');
    const id = await getLastWidgetId(page);
    await addGroupBy(page, 'region');
    await addAggregation(page, 0, 'SUM', 'revenue_target');
    await waitForAnswer(page);

    // + the widget the canvas picks on its own is a bar chart, one bar per region.
    const chart = await cWaitChart(page, id, (s) => cSame(s.labels, regions), 'a bar per sales region');
    expect(chart.type).toBe('bar');
    // - and no map.
    expect(await eMapShapes(page, id), 'no US map').toBe(0);
    const stored = await eStoredWidgets(page, canvasId, (w) => w[0]?.type === 'chart');
    expect(stored[0].type, 'saved as a chart').toBe('chart');
  });
});

test('(canvas mechanics) M111 An amount nobody named the currency of: no sign, one question, one answer for the whole dashboard', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;
  try {
    await withFreshCanvas(page, 'E2E mech M111 First currency', async (canvasId) => {
      const total = Math.round(pOrders.reduce((sum, o) => sum + Number(o.total_amount), 0)).toLocaleString('en-US');

      // Somebody's first dashboard: what the orders came to, and what each channel brought.
      const table = await eNewVisualWidget(page, 'orders');
      await addAggregation(page, 0, 'SUM', 'total_amount');
      await addGroupBy(page, 'channel');
      await waitForAnswer(page);
      await switchToWidget(page, 'tabulator');
      const sum = await eNewVisualWidget(page, 'orders');
      await addAggregation(page, 0, 'SUM', 'total_amount');
      await waitForAnswer(page);
      await switchToWidget(page, 'value');
      const amount = page.locator(`[id="widgetViz-${sum}"]`);

      // + "Total amount" is money, and nothing says whose: the amounts have no sign, and the widget asks, in front.
      await expect(amount).toHaveText(total, { timeout: 15_000 });
      expect(await fTabulatorText(page, `widgetViz-${table}`), 'nor have those of the table').not.toMatch(/[$€]/);
      await openDisplayTab(page);
      const currency = page.locator('#selectValueCurrency');
      await expect(currency.locator('option:checked')).toHaveText('Which one?');

      // + left open, it is published as it is: a clean number.
      let tiles: string[] = [];
      await expect.poll(async () => (tiles = (await getCanvasComponentIds(page, canvasId)).value ?? []).length,
        { message: 'the saved canvas names the tile', timeout: 30_000, intervals: [1_000] }).toBe(1);
      const published = await publishDashboard(page);
      reportId = published.reportId;
      await openPublished(page, reportId);
      await expect.poll(async () => pPublishedText(page, tiles[0]), { message: 'published without a sign', timeout: 60_000, intervals: [1_000] }).toBe(total);
      await page.goBack();
      await page.locator(`[id="widgetHeader-${sum}"]`).waitFor({ state: 'visible', timeout: 60_000 });

      // + the answer counts for all of them, and the question goes away.
      await fSelectWidget(page, sum);
      await openDisplayTab(page);
      await pickOption(currency, 'EUR');
      await expect(amount).toHaveText(`€${total}`, { timeout: 15_000 });
      await g2TableShows(page, table, /€[\d,]+\.\d\d/, 'the table has the sign too');
      await expect(currency, 'its place is under "More options" now').toBeHidden();

      // + it is one step: undone, no amount has a sign any more.
      await page.locator('#btnCanvasUndo').click();
      await expect(amount).toHaveText(total, { timeout: 15_000 });
      await g2TableLacks(page, table, /€/, 'the table lost it as well');
      await page.locator('#btnCanvasRedo').click();
      await expect(amount).toHaveText(`€${total}`, { timeout: 15_000 });

      // + the canvas keeps it once, for the dashboard, and the page says it once too.
      await expect.poll(async () => {
        const state = JSON.parse((await readCanvas(page, canvasId)).state);
        return [state.dashboardSettings?.currency, ...state.widgets.map((w: { displayConfig?: { currency?: string } }) => w.displayConfig?.currency ?? 'none')];
      }, { message: 'one currency, the dashboard\'s', timeout: 30_000, intervals: [1_000] }).toEqual(['EUR', 'none', 'none']);
      await publishDashboard(page);
      await openPublished(page, reportId);
      await expect(page.locator('.rb-dashboard-root')).toHaveAttribute('data-currency', 'EUR');
      await expect.poll(async () => pPublishedText(page, tiles[0]), { message: 'published in euros', timeout: 60_000, intervals: [1_000] }).toBe(`€${total}`);
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

test('(canvas mechanics) M112 What is said once for the dashboard, a widget with a value of its own, and the next dashboard', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;
  try {
    await withFreshCanvas(page, 'E2E mech M112 Dashboard settings', async (canvasId) => {
      const total = pOrders.reduce((sum, o) => sum + Number(o.total_amount), 0);
      const inEuros = (n: number, decimals: number) =>
        n.toLocaleString('de-DE', { style: 'currency', currency: 'EUR', minimumFractionDigits: decimals, maximumFractionDigits: decimals });

      // The same amount twice.
      const ids: string[] = [];
      for (let i = 0; i < 2; i++) {
        ids.push(await eNewVisualWidget(page, 'orders'));
        await addAggregation(page, 0, 'SUM', 'total_amount');
        await waitForAnswer(page);
        await switchToWidget(page, 'value');
      }
      const amounts = ids.map((id) => page.locator(`[id="widgetViz-${id}"]`));

      // + the gear: euros, with one decimal, written as in Germany. Both amounts are.
      await setDashboardSettings(page, { currency: 'EUR', decimals: 1, locale: 'de-DE' });
      for (const amount of amounts) await expect(amount).toHaveText(inEuros(total, 1), { timeout: 15_000 });

      // + the second one without decimals. It says so itself, and the first follows the dashboard as before.
      await openDisplayTab(page);
      await setNumberFormat(page, 'Value', { decimals: 0 });
      await expect(amounts[1]).toHaveText(inEuros(total, 0), { timeout: 15_000 });
      await expect(amounts[0]).toHaveText(inEuros(total, 1));
      // + another value for the dashboard leaves it alone.
      await setDashboardSettings(page, { decimals: 2 });
      await expect(amounts[0]).toHaveText(inEuros(total, 2), { timeout: 15_000 });
      await expect(amounts[1]).toHaveText(inEuros(total, 0));
      // + back to the dashboard's with one click.
      await openMoreOptions(page);
      await page.locator('#btnFromDashboard-decimals').click();
      await expect(amounts[1]).toHaveText(inEuros(total, 2), { timeout: 15_000 });
      await expect(page.locator('#btnFromDashboard-decimals')).toHaveCount(0);
      // + and the other way round: what one widget says is good for all of them.
      await setNumberFormat(page, 'Value', { decimals: 0 });
      await page.locator('#btnForDashboard-decimals').click();
      for (const amount of amounts) await expect(amount).toHaveText(inEuros(total, 0), { timeout: 15_000 });

      // + published, the page is written the same way for every reader.
      let tiles: string[] = [];
      await expect.poll(async () => (tiles = (await getCanvasComponentIds(page, canvasId)).value ?? []).length,
        { message: 'the saved canvas names both tiles', timeout: 30_000, intervals: [1_000] }).toBe(2);
      await expect.poll(async () => JSON.parse((await readCanvas(page, canvasId)).state).dashboardSettings,
        { message: 'the canvas keeps the settings', timeout: 30_000, intervals: [1_000] }).toEqual({ currency: 'EUR', decimals: 0, locale: 'de-DE' });
      const published = await publishDashboard(page);
      reportId = published.reportId;
      await openPublished(page, reportId);
      for (const tile of tiles) {
        await expect.poll(async () => pPublishedText(page, tile), { message: 'published as on the Canvas', timeout: 60_000, intervals: [1_000] }).toBe(inEuros(total, 0));
      }

      // + the next dashboard of the same person starts with them.
      await page.goto(CANVAS_LIST_URL);
      await page.locator('#btnNewCanvas').click();
      await page.locator('#selectConnection').waitFor({ state: 'visible', timeout: 30_000 });
      const nextId = canvasIdOf(page);
      try {
        await page.locator('#btnDashboardSettings').click();
        await expect(page.locator('#selectDashboardCurrency')).toHaveValue('EUR');
        await expect(page.locator('#inputDashboardDecimals')).toHaveValue('0');
        await expect(page.locator('#selectDashboardLocale')).toHaveValue('de-DE');
        await page.locator('#overlayDashboardSettings').click({ position: { x: 20, y: 600 } });
        await expect(page.locator('#dashboardSettings'), 'a click beside it closes it').toHaveCount(0);
      } finally {
        await deleteCanvasViaUI(page, nextId);
      }
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

// A filter names a column. A widget made after it asks for what the filter picks, wherever that column is in its table.
test('(canvas mechanics) M113 A new widget follows the filters that are there already', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;
  try {
    await withFreshCanvas(page, 'E2E mech M113 Filters first', async (canvasId) => {
      const inChannel = (channel: string) => pCount((o) => o.channel === channel);
      await addDashboardFilters(page, [{ ...B_CHANNEL_FILTER, startsWith: 'web' }, { label: 'Country', column: 'dash_demo.geo_cities.country_code' }]);

      // + the orders follow both without a word: the channel is their own, and a country code means the same in every table.
      const kpi = await eNewVisualWidget(page, 'orders');
      await expect(page.locator('#selectFilterCol-0')).toHaveAttribute('value', 'channel');
      await expect(page.locator('#inputFilterValue-0-against')).toHaveText('Channel');
      await expect(page.locator('#selectFilterCol-1')).toHaveAttribute('value', 'country_code');
      await expect(page.locator('#inputFilterValue-1-against')).toHaveText('Country');
      await addAggregation(page, 0, 'COUNT', 'order_id');
      await waitForAnswer(page);
      await switchToWidget(page, 'value');
      await g4ScalarIs(page, kpi, inChannel('web'), 'the web orders, of every country');

      // − what the author takes away stays away: the second number counts every channel.
      const all = await eNewVisualWidget(page, 'orders');
      await page.locator('#btnRemoveFilter-0').click();
      await expect(page.locator('#selectFilterCol-0')).toHaveAttribute('value', 'country_code');
      await addAggregation(page, 0, 'COUNT', 'order_id');
      await waitForAnswer(page);
      await switchToWidget(page, 'value');
      await g4ScalarIs(page, all, pOrders.length, 'the orders of every channel');

      // − a table with neither column has nothing to follow.
      const products = await eNewVisualWidget(page, 'products');
      await expect(page.locator('[id^="selectFilterCol-"]')).toHaveCount(0);
      // + one Undo takes the new widget away with all it came with, and Redo brings it back.
      await page.locator('#btnCanvasUndo').click();
      await expect(page.locator(`[id="widget-${products}"]`)).toHaveCount(0);
      await page.locator('#btnCanvasRedo').click();
      await expect(page.locator(`[id="widget-${products}"]`)).toHaveCount(1);

      // + published, the reader picks another channel, and only the number that listens to it changes.
      let ids: string[] = [];
      await expect.poll(async () => (ids = (await getCanvasComponentIds(page, canvasId)).value ?? []).length,
        { message: 'the saved canvas names both numbers', timeout: 30_000, intervals: [1_000] }).toBe(2);
      const published = await publishDashboard(page);
      reportId = published.reportId;
      const dashboard = await openPublished(page, reportId);
      await pPublishedNumberIs(page, ids[0], inChannel('web'), 'the page starts with the web');
      await dashboard.locator('#channel').selectOption('marketplace');
      await reloadDashboard(dashboard);
      await pPublishedNumberIs(page, ids[0], inChannel('marketplace'), 'the orders of the marketplace');
      await pPublishedNumberIs(page, ids[1], pOrders.length, 'every order, as before');
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

test('(canvas mechanics) M114 Numbers land beside each other, everything else below; what was moved by hand stays there', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M114 Where widgets land', async () => {
    const numbers: string[] = [];
    const places = async () => Promise.all(numbers.map(async (id) => placeOf(page, id)));
    for (const amount of ['total_amount', 'tax_amount', 'shipping_fee', 'subtotal', 'discount_amount']) {
      numbers.push(await eNewVisualWidget(page, 'orders'));
      await addAggregation(page, 0, 'SUM', amount);
      await waitForAnswer(page);
      await switchToWidget(page, 'value');
    }
    // + four numbers make a row, the fifth begins the next one.
    const row = [0, 3, 6, 9].map((x) => ({ x, y: 0, w: 3, h: 2 }));
    await expect.poll(places, { timeout: 15_000 }).toEqual([...row, { x: 0, y: 2, w: 3, h: 2 }]);

    // + drawn as a table it takes the whole width, below the numbers.
    await switchToWidget(page, 'tabulator');
    await expect.poll(places, { timeout: 15_000 }).toEqual([...row, { x: 0, y: 2, w: 12, h: 4 }]);
    await switchToWidget(page, 'value');
    await expect.poll(places, { timeout: 15_000 }).toEqual([...row, { x: 0, y: 2, w: 3, h: 2 }]);

    // − put under the second number by hand, it stays there whatever it is drawn as.
    await placeWidget(page, { x: 3, y: 2, w: 3, h: 2 });
    await switchToWidget(page, 'detail');
    await expect.poll(async () => { const { x, y } = await placeOf(page, numbers[4]); return { x, y }; }, { timeout: 15_000 }).toEqual({ x: 3, y: 2 });
  });
});

test('(canvas mechanics) M115 How many percent of the rows: returned, delivered late, and of none at all', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M115 Percentage of rows', async () => {
    const share = (ok: (o: Record<string, string>) => boolean, of: Array<Record<string, string>> = pOrders) => (100 * of.filter(ok).length) / of.length;
    const isReturned = (o: Record<string, string>) => o.status === 'returned';
    const isLate = (o: Record<string, string>) => o.delivered_ts !== '' && o.delivered_ts.slice(0, 10) > o.promised_date.slice(0, 10);

    // + of all the orders, how many percent came back. The tile says so itself.
    const id = await eNewVisualWidget(page, 'orders');
    await addPercentageOfRows(page, 0, 'status', 'equals', 'returned');
    await waitForAnswer(page);
    await switchToWidget(page, 'value');
    const returned = `${share(isReturned).toFixed(2)}%`;
    await expect(cViz(page, id)).toHaveText(returned, { timeout: 30_000 });
    await expect(page.locator(`[id="widgetTitle-${id}"]`)).toHaveText('% returned');

    // − of no orders at all there is no percentage, and nobody reads 0% there.
    await openDataTab(page);
    await addVisualFilter(page, 0, 'carrier', 'contains', 'no such carrier');
    await expect(cViz(page, id)).toHaveText('—', { timeout: 30_000 });
    await page.locator('#btnRemoveFilter-0').click();
    await expect(cViz(page, id)).toHaveText(returned, { timeout: 30_000 });

    // + a second one compares two columns: delivered after the day that was promised. Both per channel, in a table.
    await addPercentageOfRows(page, 1, 'delivered_ts', 'greater_than', { column: 'promised_date' });
    await addGroupBy(page, 'channel');
    await waitForAnswer(page);
    await switchToWidget(page, 'tabulator');
    const rows = await pWaitRows(page, id, (r) => r.length === pChannels.length && 'pct_of_rows_delivered_ts_after_promised_date' in r[0], 'a row per channel');
    for (const row of rows) {
      const ofChannel = pOrders.filter((o) => o.channel === row.channel);
      expect(Number(row.pct_of_rows_returned), `${row.channel}, returned`).toBeCloseTo(share(isReturned, ofChannel), 2);
      expect(Number(row.pct_of_rows_delivered_ts_after_promised_date), `${row.channel}, late`).toBeCloseTo(share(isLate, ofChannel), 2);
    }

    // + a look at its SQL, and the clicks are what they were.
    expect(await glanceAtFinetune(page)).toContain('THEN 100 ELSE 0 END');
    await expect(page.locator('#selectAggFunc-0')).toHaveValue('PERCENT');
    await expect(page.locator('#inputAggWhereValue-1-against')).toHaveText('promised_date');
  });
});

test('(canvas mechanics) M116 A goal and the end of a scale that come with the data, units, and a rise that is bad news', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;
  try {
    await withFreshCanvas(page, 'E2E mech M116 Goal from the data', async (canvasId) => {
      const written = (n: number) => n.toLocaleString('en-US');
      const [all, completed] = [pOrders.length, pCount((o) => o.status === 'completed')];

      // The completed orders and all of them, in one answer.
      const progress = await eNewVisualWidget(page, 'orders');
      await addAggregation(page, 0, 'COUNT', 'order_id');
      await aggregateOnlyWhere(page, 0, 'status', 'equals', 'completed');
      await addAggregation(page, 1, 'COUNT', 'order_id');
      await waitForAnswer(page);
      await switchToWidget(page, 'progress');
      await setWidgetTitle(page, 'Completed orders');
      // − nobody guesses what 100% is: the widget asks.
      await expect(page.locator(`[id="widgetNeeds-${progress}"]`)).toContainText('How much is 100%?');
      // + the other number of the answer is the goal, and there is no goal to type any more. The unit is on both.
      await page.locator('#selectProgressGoalField').selectOption('order_id_count');
      await expect(page.locator('#inputProgressGoal')).toHaveCount(0);
      await (await reach(page, '#inputProgressSuffix')).fill(' orders');
      await page.locator('#inputProgressPrefix').fill('~');
      const reached = [`~${written(completed)} orders`, `of ~${written(all)} orders`, `${Math.round((100 * completed) / all)}%`];
      for (const words of reached) await expect(cViz(page, progress)).toContainText(words, { timeout: 15_000 });

      // + the same as a gauge: its scale ends at a round number, until the other column says where. The units came along.
      const gauge = await duplicateWidget(page, 'Completed orders');
      await switchToWidget(page, 'gauge');
      await openDisplayTab(page);
      await expect(cViz(page, gauge)).toContainText('50K', { timeout: 15_000 });
      await page.locator('#selectGaugeMaxField').selectOption('order_id_count');
      await expect(page.locator('#inputGaugeMax')).toHaveCount(0);
      await expect(cViz(page, gauge)).toContainText(`${all / 1000}K`, { timeout: 15_000 });
      await expect(await reach(page, '#inputGaugePrefix')).toHaveValue('~');
      await page.locator('#inputGaugePrefix').fill('');
      await page.locator('#inputGaugeSuffix').fill(' done');
      await expect(cViz(page, gauge)).toContainText(`${written(completed)} done`, { timeout: 15_000 });
      await expect(cViz(page, gauge)).not.toContainText('~');

      // + the tickets of a month against the month before: fewer of them is bad news, until the author says that more is worse.
      const trend = await eNewVisualWidget(page, 'support_tickets');
      await addAggregation(page, 0, 'COUNT', 'ticket_id');
      await addGroupBy(page, 'opened_ts');
      await setTimeBucket(page, 'opened_ts', 'month');
      await waitForAnswer(page);
      await switchToWidget(page, 'trend');
      const perMonth: Record<string, number> = {};
      for (const { opened_ts } of frozenRows('support_tickets')) perMonth[opened_ts.slice(0, 7)] = (perMonth[opened_ts.slice(0, 7)] ?? 0) + 1;
      const [before, last] = Object.keys(perMonth).sort().slice(-2).map((month) => perMonth[month]);
      const [isGood, isBad] = last < before ? ['rgb(220, 38, 38)', 'rgb(22, 163, 74)'] : ['rgb(22, 163, 74)', 'rgb(220, 38, 38)'];
      const news = cViz(page, trend).getByText(/^[▲▼] /);
      await expect(news).toHaveAttribute('style', new RegExp(isGood.replace(/[()]/g, '\\$&')), { timeout: 15_000 });
      await setTrendConfig(page, { higherIsWorse: true });
      await expect(news, 'the same change, the other colour').toHaveAttribute('style', new RegExp(isBad.replace(/[()]/g, '\\$&')), { timeout: 15_000 });
      await page.locator('#inputTrendPrefix').fill('+');
      await page.locator('#inputTrendSuffix').fill(' tickets');
      await expect(cViz(page, trend)).toContainText(`+${written(last)} tickets`, { timeout: 15_000 });

      // + published, all three read the same.
      let ids: Record<string, string[]> = {};
      await expect.poll(async () => {
        ids = await getCanvasComponentIds(page, canvasId);
        return ['progress', 'gauge', 'trend'].every((type) => (ids[type] ?? []).length === 1);
      }, { message: 'the saved canvas names the three', timeout: 30_000, intervals: [1_000] }).toBe(true);
      const published = await publishDashboard(page);
      reportId = published.reportId;
      await openPublished(page, reportId);
      for (const words of reached) await expect(page.locator(`[id="widgetProgress-${ids.progress[0]}"]`)).toContainText(words, { timeout: 60_000 });
      await expect(page.locator(`[id="widgetGauge-${ids.gauge[0]}"]`)).toContainText(`${written(completed)} done`, { timeout: 60_000 });
      await expect(page.locator(`[id="widgetTrend-${ids.trend[0]}"]`)).toContainText(`+${written(last)} tickets`, { timeout: 60_000 });
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

/** The columns a table shows, from left to right. */
const m117Heads = async (page: Page, id: string): Promise<string[]> =>
  page.locator(`[id="widgetViz-${id}"] .tabulator-header .tabulator-col[tabulator-field]`).evaluateAll((cols) =>
    cols.filter((col) => (col as HTMLElement).offsetWidth > 0).map((col) => col.getAttribute('tabulator-field') ?? ''));

test('(canvas mechanics) M117 A wide table: hide all, find a few, put them in order; all columns again', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M117 Wide table', async () => {
    // Every order with its customer: a query that brings more columns than anybody reads.
    await addWidgetFromQuery(page);
    const wide = await getLastWidgetId(page);
    await runSqlQuery(page, 'SELECT o.*, c.name, c.segment, c.signup_date, c.credit_limit\nFROM dash_demo.orders o\n'
      + 'JOIN dash_demo.customers c ON c.customer_id = o.customer_id\nORDER BY o.order_id LIMIT 40');
    await openDisplayTab(page);
    await expect.poll(async () => m117Heads(page, wide), { timeout: 30_000 }).toContain('credit_limit');
    const every = await m117Heads(page, wide);

    // + Hide all leaves one, the find box brings the wanted ones in sight, and their eyes put them back.
    await page.locator('#btnHideAllColumns').click();
    await expect.poll(async () => m117Heads(page, wide), { message: 'a table is never without a column', timeout: 15_000 }).toEqual(['order_id']);
    const find = page.locator('#inputFindColumn');
    await find.fill('amount');
    await expect(page.locator('#columnList [id^="btnToggleColumn-"]')).toHaveCount(every.filter((c) => c.includes('amount')).length);
    await page.locator('#btnToggleColumn-total_amount').click();
    await find.fill('segment');
    await page.locator('#btnToggleColumn-segment').click();
    await find.fill('');
    await expect.poll(async () => m117Heads(page, wide), { timeout: 15_000 }).toEqual(['order_id', 'total_amount', 'segment']);
    // − Show all is one click too.
    await page.locator('#btnShowAllColumns').click();
    await expect.poll(async () => m117Heads(page, wide), { timeout: 15_000 }).toEqual(every);

    // + a table asked for three columns: the last is taken by its grip and put first.
    const few = await eNewVisualWidget(page, 'orders');
    await showColumns(page, ['order_id', 'channel', 'total_amount']);
    await waitForAnswer(page);
    await openDisplayTab(page);
    await expect.poll(async () => m117Heads(page, few), { timeout: 15_000 }).toEqual(['order_id', 'channel', 'total_amount']);
    const from = (await page.locator('#dragColumn-total_amount').boundingBox())!;
    const to = (await page.locator('#dragColumn-order_id').boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + 2, { steps: 15 });
    await page.mouse.up();
    await expect.poll(async () => m117Heads(page, few), { timeout: 15_000 }).toEqual(['total_amount', 'order_id', 'channel']);

    // + and "All" on the Data tab asks for the whole table again.
    await openDataTab(page);
    await page.locator('#btnAllColumns').click();
    await waitForAnswer(page);
    const all = Object.keys(pOrders[0]);
    await expect.poll(async () => (await m117Heads(page, few)).length, { timeout: 30_000 }).toBe(all.length);

    // + once the orders are counted the columns are one quiet line, and a click on it shows their names to look one up.
    await addAggregation(page, 0, 'COUNT', 'order_id');
    const line = page.locator('#btnShowColumns');
    await expect(line).toHaveText(`${all.length} columns`);
    await line.click();
    await expect(page.locator('#columnNames')).toContainText('total_amount');
    await line.click();
    await expect(page.locator('#columnNames')).toHaveCount(0);
  });
});

test('(canvas mechanics) M118 A column that is not in the database any more: the tile says which, and goes on without it', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M118 Column gone', async (canvasId) => {
    const id = await eNewVisualWidget(page, 'orders');
    await addAggregation(page, 0, 'COUNT', 'order_id');
    await addGroupBy(page, 'channel');
    await addGroupBy(page, 'carrier');
    await waitForAnswer(page);
    await switchToWidget(page, 'tabulator');
    await pWaitRows(page, id, (r) => r.length > pChannels.length && 'carrier' in r[0], 'a row per channel and carrier');
    await eStoredWidgets(page, canvasId, (w) => w[0]?.type === 'tabulator' && JSON.stringify(w[0].dataSource).includes('carrier'));

    // From here on the database is one whose orders have no carrier: neither its tables nor its queries know the column.
    const SCHEMA = /\/connections\/[^/]+\/schema$/;
    const ASK = /\/queries\/run-sql$/;
    const [answer] = await Promise.all([page.waitForResponse(SCHEMA), page.reload()]);
    const schema = await answer.json();
    const orders = schema.tables.find((t: { tableName: string; schemaName?: string }) => t.tableName === 'orders' && t.schemaName === 'dash_demo');
    orders.columns = orders.columns.filter((c: { columnName: string }) => c.columnName !== 'carrier');
    await page.route(SCHEMA, (route) => route.fulfill({ json: schema }));
    await page.route(ASK, (route) => (/carrier/.test(route.request().postData() ?? '')
      ? route.fulfill({ status: 400, json: { error: 'QUERY_FAILED', message: 'Binder Error: Referenced column "carrier" not found in FROM clause!' } })
      : route.fallback()));
    try {
      await page.reload();
      const says = page.locator(`[id="widgetError-${id}"]`);
      const perChannel = async (message: string) => pWaitRows(page, id, (r) => r.length === pChannels.length && !('carrier' in r[0]), message);

      // + the tile names the column. From there to its question, which says it again and takes it out.
      await expect(says).toContainText('has no column “carrier” any more', { timeout: 60_000 });
      await page.locator(`[id="btnOpenQuestion-${id}"]`).click();
      await expect(page.locator('#columnsAreGone')).toContainText('carrier');
      await page.locator('#btnTakeOut').click();
      await perChannel('a row per channel');
      await expect(says).toHaveCount(0);
      await expect(page.locator('#btnRemoveGroupBy-carrier')).toHaveCount(0);

      // − it was the author's question: Undo brings it back, and with it what is wrong. + The tile takes it out by itself, too.
      await page.locator('#btnCanvasUndo').click();
      await expect(says).toContainText('carrier', { timeout: 30_000 });
      await page.locator(`[id="btnTakeOut-${id}"]`).click();
      await perChannel('a row per channel, again');
      await expect(says).toHaveCount(0);
    } finally {
      await page.unroute(SCHEMA);
      await page.unroute(ASK);
    }
  });
});

test('(canvas mechanics) M119 A server and a database that do not answer: said in words, and tried again with one click', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M119 Try again', async (canvasId) => {
    const kpi = await eNewVisualWidget(page, 'orders');
    await addAggregation(page, 0, 'COUNT', 'order_id');
    await waitForAnswer(page);
    await switchToWidget(page, 'value');
    await g4ScalarIs(page, kpi, pOrders.length, 'every order');
    await eStoredWidgets(page, canvasId, (w) => w[0]?.type === 'value');

    const CANVAS = new RegExp(`/canvases/${canvasId}$`);
    const ASK = /\/queries\/run-sql$/;
    const LIST = /\/api\/dp\/canvases$/;
    const isDown = (route: Route) => route.fulfill({ status: 503, json: { error: 'UNAVAILABLE', message: 'Connection refused' } });
    await page.route(CANVAS, isDown);
    await page.route(ASK, isDown);
    try {
      // − the canvas cannot be read: nobody is shown an empty one, where the first change would write over it.
      await page.reload();
      await expect(page.locator('#canvasUnread')).toContainText('did not answer', { timeout: 60_000 });
      await expect(page.locator('#canvasGridArea')).toHaveCount(0);

      // + one click and it is there. The database is still down, and the tile says so.
      await page.unroute(CANVAS);
      await page.locator('#btnOpenAgain').click();
      await expect(page.locator(`[id="widgetError-${kpi}"]`)).toContainText('The database did not answer', { timeout: 60_000 });

      // + and once it is back, one click on the tile is enough.
      await page.unroute(ASK);
      await page.locator(`[id="btnTryAgain-${kpi}"]`).click();
      await g4ScalarIs(page, kpi, pOrders.length, 'every order again');
      await expect(page.locator(`[id="widgetError-${kpi}"]`)).toHaveCount(0);

      // − the list cannot be read: nobody is told that there are no canvases. + One click and it is there.
      const card = page.locator(`[id="canvasCard-${canvasId}"]`);
      await page.route(LIST, isDown);
      await page.goto(`${AGORA_BASE_URL}/explore-data`);
      await expect(page.locator('#canvasesUnread')).toContainText('did not answer', { timeout: 60_000 });
      await page.unroute(LIST);
      await page.locator('#btnListAgain').click();
      await expect(card).toBeVisible({ timeout: 30_000 });

      // + A request the network lost is asked again by itself.
      let lost = 0;
      await page.route(LIST, (route) => (lost++ === 0 ? route.abort('connectionreset') : route.continue()));
      await page.reload();
      await expect(card).toBeVisible({ timeout: 30_000 });
      expect(lost, 'the list was asked for twice').toBe(2);

      // − A new name and a delete that DataPallas did not take: both are said, and the card is as it was.
      const told = page.locator('[data-sonner-toast][data-type="error"]');
      const name = page.locator(`[id="canvasName-${canvasId}"]`);
      const named = (await name.innerText()).trim();
      await page.route(CANVAS, isDown);
      await card.hover();
      await page.locator(`[id="btnRenameCanvas-${canvasId}"]`).click();
      await page.locator(`[id="inputRenameCanvas-${canvasId}"]`).fill('A name nobody kept');
      await page.keyboard.press('Enter');
      await expect(told.filter({ hasText: `“${named}” was not renamed. DataPallas did not answer.` })).toBeVisible();
      await expect(name).toHaveText(named);
      await card.hover();
      await page.locator(`[id="btnDeleteCanvas-${canvasId}"]`).click();
      await page.locator('#btnConfirmDeleteCanvas').click();
      await expect(told.filter({ hasText: `“${named}” was not deleted. DataPallas did not answer.` })).toBeVisible();
      await page.locator('#btnCancelDeleteCanvas').click();
      await expect(card).toBeVisible();
      await page.unroute(CANVAS);
      await page.reload();
      await expect(name).toHaveText(named, { timeout: 30_000 });
    } finally {
      await page.unroute(CANVAS);
      await page.unroute(ASK);
      await page.unroute(LIST);
    }
  });
});

test('(canvas mechanics) M120 A filter takes in the widget that was left out, moves to another column, starts with names typed by hand', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M120 One filter, many widgets', async (canvasId) => {
    const customers = frozenRows('customers');
    const add = async () => {
      const id = await eNewVisualWidget(page, 'customers');
      await addAggregation(page, 0, 'COUNT', 'customer_id');
      await waitForAnswer(page);
      await switchToWidget(page, 'value');
      return id;
    };
    const first = await add();
    const second = await add();
    const uses = page.locator('#filterUses-segment');

    // + a filter made from a column filters what is there already. One of the two is then let go by its author.
    await addDashboardFilters(page, [{ label: 'Customers', column: 'dash_demo.customers.segment', pick: 'several' }]);
    await selectWidget(page, first);
    await openDataTab(page);
    await page.locator('#btnRemoveFilter-0').click();
    await waitForAnswer(page);
    await openFilters(page);
    await expect(uses).toContainText('It filters 1 of 2 widgets.');
    // + the dialog offers to take it in again.
    await page.locator('#btnFilterMore-segment').click();
    await expect(uses).toContainText('It filters all 2 widgets.');

    // + the filter is about another column from now on, and so are the conditions of both widgets, not only the list of its choices.
    await page.locator('#btnParamColumn-segment').click();
    await page.locator('#findColumn input').fill('customers name');
    await page.locator('[id="itemColumn-dash_demo.customers.name"]').click();
    await expect(page.locator('#btnParamColumn-segment')).toHaveText('dash_demo.customers.name');
    // + too many names to tick: the first ones picked are typed, with a comma between them.
    const [one, another] = [...new Set(customers.map((c) => c.name))].filter((name) => name && !name.includes(','));
    const start = page.locator('#inputParamDefault-segment');
    await start.selectOption('some');
    // The box to type in is there once the names have been read.
    const typed = page.locator('input#inputParamDefault-segment-choices');
    await typed.fill(`${one}, ${another}`);
    await typed.press('Enter');
    // + and a number that is asked for can be held to whole ones.
    await addFilter(page, { label: 'Days to pay', asks: 'number', startsWith: 30 });
    await page.locator('#btnMoreFilterOptions').click();
    await page.locator('#chkParamWhole-days_to_pay').click();
    await closeFilters(page);

    const named = customers.filter((c) => c.name === one || c.name === another).length;
    await g4ScalarIs(page, first, named, 'the customers of these two names');
    await g4ScalarIs(page, second, named, 'in the other widget too');
    await selectWidget(page, second);
    await openDataTab(page);
    await expect(page.locator('#selectFilterCol-0')).toHaveAttribute('value', 'name');
    await expect.poll(async () => (await m65Params(page, canvasId)).days_to_pay?.type, { timeout: 30_000 }).toBe('integer');

    // + the number of a customer, found in the orders, is asked for by the name: that is in the table of the customers.
    const orders = await eNewVisualWidget(page, 'orders');
    await addAggregation(page, 0, 'COUNT', 'order_id');
    await waitForAnswer(page);
    await switchToWidget(page, 'value');
    await openFilters(page);
    const customer = await addFilter(page, { label: 'Customer', column: 'dash_demo.orders.customer_id' });
    await expect(page.locator(`#btnParamColumn-${customer}`)).toHaveText('dash_demo.customers.customer_id');
    await expect(page.locator(`#selectParamShown-${customer}`)).toHaveValue('name');
    await expect(page.locator(`#filterUses-${customer}`)).toContainText('It filters all 3 widgets.');
    // + about another column of the customers, the orders are those of the customers of that segment: each order names its customer.
    const about = async (column: string, uses: string) => {
      await page.locator(`#btnParamColumn-${customer}`).click();
      await page.locator('#findColumn input').fill(column.replace('.', ' '));
      await page.locator(`[id="itemColumn-dash_demo.${column}"]`).click();
      await expect(page.locator(`#filterUses-${customer}`)).toContainText(uses);
    };
    await about('customers.segment', 'It filters all 3 widgets.');
    const segment = customers.find((c) => c.name === one)!.segment;
    await page.locator(`#inputParamDefault-${customer}`).selectOption(segment);
    await closeFilters(page);
    const ofNames = customers.filter((c) => c.name === one || c.name === another), ofSegment = ofNames.filter((c) => c.segment === segment);
    const ordersOf = (them: typeof customers) => pOrders.filter((o) => them.some((c) => c.customer_id === o.customer_id)).length;
    await g4ScalarIs(page, first, ofSegment.length, 'the customers of these names and that segment');
    await g4ScalarIs(page, orders, ordersOf(ofSegment), 'and their orders');
    // − about a column that neither the customers nor the orders lead to, it lets go of all three.
    await openFilters(page);
    await page.locator(`#btnOpenFilter-${customer}`).click();
    await about('products.category', 'It filters no widget yet');
    await closeFilters(page);
    await g4ScalarIs(page, first, ofNames.length, 'the customers of these names, of whichever segment');
    await g4ScalarIs(page, orders, ordersOf(ofNames), 'and all their orders');
  });
});

test('(canvas mechanics) M121 A note written with its buttons, in the Canvas and published', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;
  try {
    await withFreshCanvas(page, 'E2E mech M121 A note', async () => {
      const kpi = await eNewVisualWidget(page, 'orders');
      await addAggregation(page, 0, 'COUNT', 'order_id');
      await waitForAnswer(page);
      await switchToWidget(page, 'value');
      await g4ScalarIs(page, kpi, pOrders.length, 'something to publish');

      // + nobody has to know the signs: a line is typed and made a heading, words are marked and made bold, two lines made a list.
      await addUIElement(page, 'text');
      const note = await getLastWidgetId(page);
      const box = page.locator('#txtWidgetTextContent');
      const button = (mark: string) => page.locator(`#btnText-${mark}`).click();
      await box.click();
      await page.keyboard.type('Sales this week');
      await button('heading');
      await page.keyboard.press('Control+End');
      await page.keyboard.press('Enter');
      await page.keyboard.press('Enter');
      await page.keyboard.type('Orders first');
      await page.keyboard.press('Shift+Home');
      await button('bold');
      await page.keyboard.press('Control+End');
      await page.keyboard.press('Enter');
      await page.keyboard.type('web');
      await page.keyboard.press('Enter');
      await page.keyboard.type('shops');
      await page.keyboard.press('Shift+ArrowUp');
      await page.keyboard.press('Shift+Home');
      await button('list');
      await expect(box).toHaveValue('# Sales this week\n\n**Orders first**\n- web\n- shops');
      // − the same button takes its sign away again.
      await button('list');
      await expect(box).toHaveValue('# Sales this week\n\n**Orders first**\nweb\nshops');
      await button('list');
      // + a link has its words, and waits for its address.
      await page.keyboard.press('Control+End');
      await page.keyboard.press('Enter');
      await page.keyboard.press('Enter');
      await button('link');
      await page.keyboard.type('https://example.com');
      await expect(box).toHaveValue(/\[.+\]\(https:\/\/example\.com\)$/);

      /** What a reader sees of the note: its heading, its bold words, its list and its link. */
      const reads = async (at: Locator) => {
        await expect.poll(async () => at.evaluate((el) => {
          const text = (tag: string) => Array.from(el.querySelectorAll(tag)).map((e) => e.textContent?.trim() ?? '');
          return { heading: text('h1'), bold: text('strong'), list: text('li'), link: el.querySelector('a')?.getAttribute('href') };
        }), { timeout: 60_000, intervals: [1_000] }).toEqual({ heading: ['Sales this week'], bold: ['Orders first'], list: ['web', 'shops'], link: 'https://example.com' });
      };
      const tile = page.locator(`[id="widget-${note}"]`);
      await reads(tile);
      // + its tile has grown with it: the last line stands inside, with nothing to scroll.
      await expect.poll(async () => tile.evaluate((el) => el.querySelector('a')!.getBoundingClientRect().bottom < el.getBoundingClientRect().bottom)).toBe(true);

      const published = await publishDashboard(page);
      reportId = published.reportId;
      await reads((await openPublished(page, reportId)).locator('[id^="widgetText-"]'));
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

test('(canvas mechanics) M122 A widget in the hand: a new one is in sight, the others go back, and the canvas stands still', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M122 In the hand', async () => {
    const tables: string[] = [];
    for (const table of ['orders', 'customers', 'products']) tables.push(await eNewVisualWidget(page, table));
    const [orders, , products] = tables;
    const places = async () => Promise.all(tables.map(async (id) => placeOf(page, id)));
    const area = page.locator('#canvasGridArea');
    const scrolled = () => area.evaluate((e) => Math.round(e.scrollTop));
    const scrollTo = async (end: 'top' | 'bottom') => {
      await area.evaluate((e, to) => { e.scrollTop = to === 'top' ? 0 : e.scrollHeight; }, end);
      await page.waitForTimeout(400);
    };

    // + the third table stands below what the window shows, and is scrolled to by itself.
    await expect.poll(scrolled, { timeout: 15_000 }).toBeGreaterThan(0);
    const [shown, tile] = [(await area.boundingBox())!, (await page.locator(`[id="widget-${products}"]`).boundingBox())!];
    expect(tile.y + tile.height, 'all of it is in sight').toBeLessThanOrEqual(shown.y + shown.height + 1);
    const stood = [0, 4, 8].map((y) => ({ x: 0, y, w: 12, h: 4 }));
    expect(await places()).toEqual(stood);

    // + the first one, carried over the second, pushes it up; − brought back before it is let go, everything stands where it stood.
    await scrollTo('top');
    const header = (await page.locator(`[id="widgetHeader-${orders}"]`).boundingBox())!;
    const hand = { x: header.x + 50, y: header.y + header.height / 2 };
    await page.mouse.move(hand.x, hand.y);
    await page.mouse.down();
    await page.mouse.move(hand.x, hand.y + 320, { steps: 15 });
    await expect.poll(async () => (await places())[1].y, { message: 'the second one makes room', timeout: 5_000 }).toBe(0);
    await page.mouse.move(hand.x, hand.y, { steps: 15 });
    await page.waitForTimeout(300);
    await page.mouse.up();
    await expect.poll(places, { timeout: 5_000 }).toEqual(stood);

    // + the last one made smaller: the canvas stays where it is under the hand, and is shorter once it is let go.
    await scrollTo('bottom');
    const before = await scrolled();
    const grip = (await page.locator(`[id="widgetResizeGrip-${products}"]`).boundingBox())!;
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(grip.x + grip.width / 2, grip.y - 180, { steps: 12 });
    await page.waitForTimeout(400);
    expect(await scrolled(), 'nothing slides away while it is held').toBe(before);
    await page.mouse.up();
    await expect.poll(async () => (await places())[2].h, { timeout: 5_000 }).toBeLessThan(4);

    // − held at the lower edge the canvas goes on to its last row and no further.
    await scrollTo('top');
    const end = () => area.evaluate((e) => e.scrollHeight);
    const long = await end();
    await page.mouse.move(hand.x, hand.y);
    await page.mouse.down();
    await page.mouse.move(hand.x, shown.y + shown.height - 15, { steps: 12 });
    await page.waitForTimeout(3_000);
    expect(await end(), 'it does not grow without end').toBeLessThan(long + shown.height);
    await page.mouse.up();
    await expect.poll(async () => (await places())[0].y, { message: 'the table is below the others', timeout: 5_000 }).toBeGreaterThan(0);
  });
});

// ── Linked tables: the columns of the tables a table is linked with ───────────

const lByKey = (rows: Array<Record<string, string>>, key: string) => new Map(rows.map((r) => [r[key], r]));
const lOrders = lByKey(pOrders, 'order_id');
const lCustomers = lByKey(frozenRows('customers'), 'customer_id');
const lProducts = lByKey(cProducts, 'product_id');
const lLines = frozenRows('order_lines');
const lTickets = frozenRows('support_tickets');
/** The segment of the customer of an order, or of a customer. */
const lSegment = (r: Record<string, string>): string => lCustomers.get(r.customer_id)!.segment;
const lAmount = (r: Record<string, string>): number => Number(r.total_amount);
const lCents = (n: number): number => Math.round(n * 100) / 100;

/** A number for each group, worked out by looking each key up in the frozen rows: nothing is joined here. '' is the group of those without one. */
function lTally(rows: Array<Record<string, string>>, group: (r: Record<string, string>) => string, number: (r: Record<string, string>) => number = () => 1): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) out[group(r)] = (out[group(r)] ?? 0) + number(r);
  return Object.fromEntries(Object.entries(out).map(([name, n]) => [name, lCents(n)]));
}

/** The rows a table shows, each by its columns, in the words and the numbers that stand there. */
async function kRows(page: Page, id: string): Promise<Array<Record<string, string>>> {
  return page.locator(`[id^="tabRow-${id}-"]`).evaluateAll((rows, start) => rows.map((row) => Object.fromEntries(
    Array.from(row.querySelectorAll('[id^="tabCell-"]')).map((cell) => [cell.id.slice(start).replace(/^\d+-/, ''), (cell as HTMLElement).innerText.trim()]),
  )), `tabCell-${id}-`.length);
}

/** Waits until a table shows exactly these groups, each with its number: all of them, or as many as it draws at once. */
async function lGroupsAre(page: Page, id: string, [by, number]: [string, string], expected: Record<string, number>, message: string): Promise<void> {
  const groups = Object.fromEntries(Object.entries(expected).map(([name, n]) => [asWritten(name), n]));
  await expect
    .poll(async () => {
      const shown = Object.fromEntries((await kRows(page, id)).map((r) => [r[by], Number(r[number]?.replace(/,/g, ''))]));
      const isPart = Object.keys(shown).length >= 20 && Object.entries(shown).every(([name, n]) => groups[name] === n);
      return isPart ? groups : shown;
    }, { message, timeout: 30_000, intervals: [500] })
    .toEqual(groups);
}

/** A widget as somebody finds it on a page: where it is drawn, and the name its parts go by there. */
interface KShown { id: string; at: Locator }

/** It holds afterwards, as in daily work: the canvas opened again shows the same, and so does the dashboard its readers open. Slicers are left out. */
async function kLater(page: Page, canvasId: string, holds: (where: string, ...widgets: KShown[]) => Promise<void>): Promise<void> {
  /** The names of the widgets on this page, in the order they were added. */
  const named = async (widgets: Locator, name: string) =>
    (await widgets.evaluateAll((all, of) => all.filter((el) => el.tagName !== 'RB-SLICER').map((el) => el.getAttribute(of)!), name)).map((id) => id.replace('widgetViz-', ''));
  const drawn = page.locator('[id^="widgetViz-"]');
  const ids = await named(drawn, 'id');
  await expect(page.locator('#saveStatus')).toContainText('Saved ·', { timeout: 20_000 });
  await page.goto(`${AGORA_BASE_URL}/explore-data/${canvasId}`);
  await expect.poll(() => named(drawn, 'id'), { message: 'every widget is there again', timeout: 60_000 }).toEqual(ids);
  await holds('opened again', ...ids.map((id) => ({ id, at: cViz(page, id) })));
  const { reportId } = await publishDashboard(page);
  try {
    await openPublished(page, reportId);
    const published = page.locator('#publishedDashboard [component-id]');
    await expect.poll(async () => (await named(published, 'component-id')).length, { message: 'every widget is published', timeout: 60_000 }).toBe(ids.length);
    await holds('published', ...(await named(published, 'component-id')).map((id) => ({ id, at: page.locator(`[component-id="${id}"]`) })));
  } finally {
    await deleteReportAsAdmin(reportId);
  }
}

/** A widget with one number of a table, as a value. */
async function lNumber(page: Page, table: string, func: string, field: string): Promise<string> {
  const id = await eNewVisualWidget(page, table);
  await addAggregation(page, 0, func, field);
  await waitForAnswer(page);
  await switchToWidget(page, 'value');
  return id;
}

test('(canvas mechanics) M123 A person groups, filters and calculates by a column of another table, over one link and over two, without a join', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M123 Linked tables', async (canvasId) => {
    // − the cities are linked with nothing: their own columns, under no heading, and the cubes are named for whoever misses one.
    await eNewVisualWidget(page, 'geo_cities');
    await expect(page.locator('#btnAddLinkedColumn')).toHaveCount(0);
    await expect(page.locator('#btnHintUseCube')).toBeVisible();
    expect(Object.keys(await offeredIn(page, 'btnMoreGroupBy')).filter(Boolean), 'no other table is in the list').toEqual([]);

    // + the orders are: the list goes on with their customer, their city and their warehouse.
    const orders = await eNewVisualWidget(page, 'orders');
    const offered = await offeredIn(page, 'btnMoreGroupBy');
    expect(Object.keys(offered)).toEqual(expect.arrayContaining(['Customer', 'City', 'Warehouse']));
    expect(offered.Customer).toContain('customer.segment');

    // + the total stays the total once it is told per segment: no order is lost, none is counted twice.
    await addAggregation(page, 0, 'SUM', 'total_amount');
    await waitForAnswer(page);
    const total = lCents(pOrders.reduce((sum, o) => sum + lAmount(o), 0));
    await expect(cViz(page, orders), 'the amount of all orders').toHaveText(Math.round(total).toLocaleString('en-US'), { timeout: 30_000 });
    const segment = await addGroupBy(page, 'customer.segment');
    await waitForAnswer(page);
    await switchToWidget(page, 'tabulator');
    const perSegment = lTally(pOrders, lSegment, lAmount);
    expect(lCents(Object.values(perSegment).reduce((a, b) => a + b, 0))).toBe(total);
    await lGroupsAre(page, orders, [segment, 'total_amount_sum'], perSegment, 'the amount per segment');

    // + only the customers in one country, by a column that is in the question nowhere else.
    await addVisualFilter(page, 0, 'customer.country_code', 'equals', 'DE');
    await waitForAnswer(page);
    const germans = pOrders.filter((o) => lCustomers.get(o.customer_id)!.country_code === 'DE');
    expect(germans.length, 'some orders are of customers in another country').toBeLessThan(pOrders.length);
    await lGroupsAre(page, orders, [segment, 'total_amount_sum'], lTally(germans, lSegment, lAmount), 'per segment, German customers only');

    // + what the sold goods have cost: a quantity of the line times a price of its product. A line has no customer; its order has one.
    const lines = await eNewVisualWidget(page, 'order_lines');
    await addComputedColumn(page, 0, 'cost', 'qty', '*', 'product.unit_cost');
    await addAggregation(page, 0, 'SUM', 'cost');
    const buyer = await addGroupBy(page, 'customer.segment');
    await waitForAnswer(page);
    await switchToWidget(page, 'tabulator');
    const costs = lTally(lLines, (l) => lSegment(lOrders.get(l.order_id)!), (l) => Number(l.qty) * Number(lProducts.get(l.product_id)!.unit_cost));
    await lGroupsAre(page, lines, [buyer, 'cost_sum'], costs, 'the cost per segment, over two links');

    // + the same as a formula: the price is picked into it where a person would have to know its name.
    await addFormula(page, 1, 'same_cost', 'qty *');
    await pickColumn(page, 'btnFormulaColumn-1', 'product.unit_cost');
    await expect(page.locator('#inputComputedFormula-1')).toHaveValue('qty * product_unit_cost');
    await addAggregation(page, 1, 'SUM', 'same_cost');
    await waitForAnswer(page);
    await lGroupsAre(page, lines, [buyer, 'same_cost_sum'], costs, 'both cost the same');

    await kLater(page, canvasId, async (where, _cities, amounts, cost) => {
      await lGroupsAre(page, amounts.id, [segment, 'total_amount_sum'], lTally(germans, lSegment, lAmount), `${where}, the amounts`);
      await lGroupsAre(page, cost.id, [buyer, 'same_cost_sum'], costs, `${where}, the costs`);
    });
  });
});

test('(canvas mechanics) M124 A person lists the orders of enterprises with the name of each customer, and counts tickets by the channel of their order, those without one too', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M124 Linked, without Group by', async (canvasId) => {
    const own = Object.keys(pOrders[0]);
    const customerOf = (o: Record<string, unknown>) => lCustomers.get(String(o.customer_id))!;
    const list = await eNewVisualWidget(page, 'orders');

    // + a filter alone: only the orders of these customers, with the columns of an order and no other.
    await addVisualFilter(page, 0, 'customer.segment', 'equals', 'Enterprise');
    await waitForAnswer(page);
    const headings = () => page.locator(`[id^="tabHeading-${list}-"]`).evaluateAll((all, start) => all.map((h) => h.id.slice(start)), `tabHeading-${list}-`.length);
    /** Each order that stands there is one of an enterprise, beside the name of its own customer where that is asked for: how many are not. */
    const ordersAre = (id: string, isNamed: boolean, message: string) => expect.poll(async () => {
      const rows = await kRows(page, id);
      return rows.length < 20 ? `${rows.length} rows` : rows.filter((o) => customerOf(o)?.segment !== 'Enterprise' || o.customer_name !== (isNamed ? customerOf(o).name : undefined)).length;
    }, { message, timeout: 30_000, intervals: [500] }).toBe(0);
    await ordersAre(list, false, 'the orders of enterprises');
    expect(await headings()).toEqual(own);

    // + one more column: each order has the name of its own customer beside it.
    await pickColumn(page, 'btnAddLinkedColumn', 'customer.name');
    await waitForAnswer(page);
    await ordersAre(list, true, 'the name of the customer beside each order');
    expect(await headings()).toEqual([...own, 'customer_name']);

    // − a click on its name takes it out again, and the filter stays.
    await page.locator('[id="btnColumn-customer_name"]').click();
    await waitForAnswer(page);
    await ordersAre(list, false, 'the columns of an order');

    // + a ticket about no order is still a ticket: it has a group of its own, and the groups are all tickets together.
    const tickets = await eNewVisualWidget(page, 'support_tickets');
    await addAggregation(page, 0, 'COUNT', '*');
    const channel = await addGroupBy(page, 'order.channel');
    await waitForAnswer(page);
    await switchToWidget(page, 'tabulator');
    const perChannel = lTally(lTickets, (t) => lOrders.get(t.order_id)?.channel ?? '');
    expect(perChannel[''], 'tickets without an order').toBeGreaterThan(0);
    await lGroupsAre(page, tickets, [channel, 'count'], perChannel, 'the tickets per channel of their order');

    await kLater(page, canvasId, async (where, orders, perOrder) => {
      await ordersAre(orders.id, false, `${where}, the orders of enterprises`);
      await lGroupsAre(page, perOrder.id, [channel, 'count'], perChannel, `${where}, the tickets`);
    });
  });
});

test('(canvas mechanics) M125 A person sees the name instead of an id, and tells the Canvas once how two tables belong together', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  const kept = `${SERVER_URL}/api/connections/${DASH_DEMO_CONNECTION}/metadata/linked-tables`;
  const { content: toldBefore = '' } = await (await adminFetch(kept)).json();
  try {
    await withFreshCanvas(page, 'E2E mech M125 Names and links', async (canvasId) => {
      // + the orders per number of a customer: one click, and each customer has a name. Two of the same name stay two.
      const orders = await eNewVisualWidget(page, 'orders');
      await addAggregation(page, 0, 'COUNT', '*');
      await addGroupBy(page, 'customer_id');
      await waitForAnswer(page);
      await page.locator('#btnShowName-customer_id').click();
      await expect(page.locator('#btnRemoveGroupBy-customer_name')).toBeVisible();
      await waitForAnswer(page);
      await switchToWidget(page, 'tabulator');
      const perCustomer = lTally(pOrders, (o) => o.customer_id), perName = lTally(pOrders, (o) => lCustomers.get(o.customer_id)!.name);
      expect(Object.keys(perCustomer).length, 'some customers of the demo have the same name').toBeGreaterThan(Object.keys(perName).length);
      const eachHasItsName = async (table: string, where: string) => {
        await lGroupsAre(page, table, ['customer_id', 'count'], perCustomer, `${where}, the orders per customer`);
        for (const row of await kRows(page, table)) expect(row.customer_name, `${where}, the name of customer ${row.customer_id}`).toBe(asWritten(lCustomers.get(row.customer_id.replace(/,/g, ''))!.name));
      };
      await eachHasItsName(orders, 'after the click');
      expect(await eWidgetRows(page, orders), 'nobody is missing on the pages after it').toHaveLength(Object.keys(perCustomer).length);

      // − by the name alone those of one name are one: the panel says so, and one click keeps them apart again.
      await page.locator('#btnRemoveGroupBy-customer_id').click();
      await lGroupsAre(page, orders, ['customer_name', 'count'], perName, 'the orders per name');
      await expect(page.locator('#sameName-customer_name')).toContainText('Several rows of customers have the same name, and are one here.');
      await page.locator('#btnKeepApart-customer_name').click();
      await expect(page.locator('#btnRemoveGroupBy-customer_id')).toBeVisible();
      await expect(page.locator('#btnKeepApart-customer_name')).toHaveCount(0);
      await eachHasItsName(orders, 'kept apart');

      // − that the account manager of a customer is an employee, no name says: the list has the city only.
      const customers = await eNewVisualWidget(page, 'customers');
      await addAggregation(page, 0, 'COUNT', '*');
      expect(Object.keys(await offeredIn(page, 'btnMoreGroupBy'))).not.toContain('Account manager');

      // + a person says it, once, and the list goes on at the employees.
      await page.locator('#btnMoreGroupBy').click();
      await page.locator('#itemTellLink').click();
      // − the wrong column: one step back, and the list is there again.
      await page.locator('[id="itemTell-company_name"]').click();
      await page.locator('#btnTellBack').click();
      await page.locator('[id="itemTell-account_manager_id"]').click();
      await page.locator('#tellLink input').fill('employees');
      await page.locator('[id="itemTell-dash_demo.employees.employee_id"]').click();
      await expect(page.locator('#pickColumn')).toContainText('is a link now, in every canvas on this connection');
      await page.locator('[id="itemColumn-account_manager.job_title"]').click();
      await waitForAnswer(page);
      await switchToWidget(page, 'tabulator');
      const employees = lByKey(frozenRows('employees'), 'employee_id');
      const perJob = lTally([...lCustomers.values()], (c) => employees.get(c.account_manager_id)?.job_title ?? '');
      const byJob: [string, string] = ['account_manager_job_title', 'count'];
      await lGroupsAre(page, customers, byJob, perJob, 'the customers per job of their account manager');

      // + the next question knows it already.
      await eNewVisualWidget(page, 'customers');
      await addAggregation(page, 0, 'COUNT', '*');
      expect((await offeredIn(page, 'btnMoreGroupBy'))['Account manager']).toContain('account_manager.job_title');

      // − taken back it is offered no more. The question that goes by it keeps its answer.
      await page.locator('#btnMoreGroupBy').click();
      await page.locator('#itemTellLink').click();
      await page.locator('#itemTakeBack-account_manager_id').click();
      await expect(page.locator('#itemTakeBack-account_manager_id')).toHaveCount(0);
      await page.keyboard.press('Escape');
      expect(Object.keys(await offeredIn(page, 'btnMoreGroupBy'))).not.toContain('Account manager');
      await selectWidget(page, customers);
      await lGroupsAre(page, customers, byJob, perJob, 'the same answer');

      await kLater(page, canvasId, async (where, names, jobs) => {
        await eachHasItsName(names.id, where);
        await lGroupsAre(page, jobs.id, byJob, perJob, `${where}, the customers per job`);
      });
    });
  } finally {
    await adminFetch(kept, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: toldBefore }) });
  }
});

test('(canvas mechanics) M126 A person sets one filter and picks in one slicer, and the numbers of three tables follow', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M126 Filters across tables', async (canvasId) => {
    const orders = await lNumber(page, 'orders', 'COUNT', 'order_id');
    const sold = await lNumber(page, 'order_lines', 'SUM', 'qty');
    const customers = await lNumber(page, 'customers', 'COUNT', 'customer_id');
    const cities = await lNumber(page, 'geo_cities', 'COUNT', 'city_id');
    const orderOf = (l: Record<string, string>) => lOrders.get(l.order_id)!;
    const allCities = frozenRows('geo_cities').length;
    /** What the four widgets say, for the orders that count: the customers are filtered by their segment alone. */
    const numbersAre = async (counts: (o: Record<string, string>) => boolean, segment: string | undefined, message: string,
      [ofOrders, ofPieces, ofCustomers, ofCities] = [orders, sold, customers, cities].map((id) => cViz(page, id))) => {
      const says = (at: Locator, n: number, of: string) => expect(at, `${message}: ${of}`).toHaveText(n.toLocaleString('en-US'), { timeout: 30_000 });
      await says(ofOrders, pCount(counts), 'orders');
      await says(ofPieces, lLines.filter((l) => counts(orderOf(l))).reduce((sum, l) => sum + Number(l.qty), 0), 'pieces sold');
      await says(ofCustomers, [...lCustomers.values()].filter((c) => !segment || c.segment === segment).length, 'customers');
      await says(ofCities, allCities, 'cities');
    };
    await numbersAre(() => true, undefined, 'nothing picked');

    // + a filter about a column of the customers: the orders have it by one link, their lines by two. − A city has no customer.
    await addDashboardFilters(page, [{ label: 'Segment', column: 'dash_demo.customers.segment', startsWith: 'Enterprise' }]);
    await openFilters(page);
    await expect(page.locator('#filterUses-segment')).toContainText('It filters 3 of 4 widgets.');
    await closeFilters(page);
    const isEnterprise = (o: Record<string, string>) => lSegment(o) === 'Enterprise';
    await numbersAre(isEnterprise, 'Enterprise', 'enterprises');
    await selectWidget(page, sold);
    await openDataTab(page);
    await expect(page.locator('#selectFilterCol-0'), 'the condition stands in the question, with the way to its column').toContainText('Order › Customer: segment');

    // + a slicer for the channel of an order: the orders and their lines follow. − The customers do not: one of them has many orders.
    const slicer = await addSlicer(page, 'dash_demo.orders', 'channel');
    await pClick(page, slicer, 'web');
    const onTheWeb = (o: Record<string, string>) => isEnterprise(o) && o.channel === 'web';
    await numbersAre(onTheWeb, 'Enterprise', 'enterprises, on the web');
    // + a person leaves one widget out of it, and takes it in again.
    await selectWidget(page, sold);
    await openDataTab(page);
    const narrows = page.locator('#selectPicked-channel');
    await narrows.selectOption({ label: 'does not narrow this' });
    await g4ScalarIs(page, sold, lLines.filter((l) => isEnterprise(orderOf(l))).reduce((sum, l) => sum + Number(l.qty), 0), 'left out: pieces sold through every channel');
    await g4ScalarIs(page, orders, pCount(onTheWeb), 'the orders stay on the web');
    await narrows.selectOption({ index: 0 });
    await numbersAre(onTheWeb, 'Enterprise', 'enterprises, on the web again');
    await pClick(page, slicer, 'web');
    await numbersAre(isEnterprise, 'Enterprise', 'enterprises again');

    await kLater(page, canvasId, (where, ...widgets) => numbersAre(isEnterprise, 'Enterprise', where, widgets.map(({ at }) => at)));
  });
});

test('(canvas mechanics) M127 A person reads the join their clicks make, and goes on by clicks from a join they wrote', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M127 Joins on both sides', async (canvasId) => {
    const by: [string, string] = ['customer_segment', 'total_amount_sum'];

    // + what the clicks write: one join on the keys, that keeps an order without a customer.
    const clicked = await eNewVisualWidget(page, 'orders');
    await addAggregation(page, 0, 'SUM', 'total_amount');
    await addGroupBy(page, 'customer.segment');
    await waitForAnswer(page);
    await switchToWidget(page, 'tabulator');
    const sql = await glanceAtFinetune(page);
    expect(sql).toContain('LEFT JOIN "dash_demo"."customers" "customer" ON "orders"."customer_id" = "customer"."customer_id"');
    expect(sql.match(/JOIN/g)).toHaveLength(1);
    // − a look changes nothing.
    await expect(page.locator('#btnRemoveGroupBy-customer_segment')).toBeVisible();
    await lGroupsAre(page, clicked, by, lTally(pOrders, lSegment, lAmount), 'the amount per segment');

    // + a join as people write it, with short names of their own and without the orders nobody bought.
    const typed = await fAddTabulator(page,
      "SELECT c.segment, SUM(o.total_amount) AS revenue\nFROM dash_demo.orders o\nJOIN dash_demo.customers c ON o.customer_id = c.customer_id\nWHERE o.status <> 'cancelled'\nGROUP BY c.segment");
    const kept = pOrders.filter((o) => o.status !== 'cancelled');
    const revenue: [string, string] = ['segment', 'revenue'];
    await lGroupsAre(page, typed, revenue, lTally(kept, lSegment, lAmount), 'as the SQL says it');
    await goToVisualTab(page);
    await expect(page.locator('#btnPickTableOrCube')).toContainText('orders');
    await expect(page.locator('#btnRemoveGroupBy-segment')).toBeVisible();
    await expect(page.locator('#selectAggField-0')).toHaveAttribute('value', 'total_amount');
    await expect(page.locator('#selectFilterCol-0')).toHaveAttribute('value', 'status');
    await expect(page.locator('#selectFilterCol-1'), 'only the orders that have a customer').toContainText('Customer: customer_id');
    await expect(page.locator('#selectFilterOp-1')).toHaveValue('is_not_null');

    // + from there it goes on by clicks: another filter on the customer, and the SQL still has one join.
    await addVisualFilter(page, 2, 'customer.country_code', 'equals', 'DE');
    await waitForAnswer(page);
    const german = lTally(kept.filter((o) => lCustomers.get(o.customer_id)!.country_code === 'DE'), lSegment, lAmount);
    await lGroupsAre(page, typed, revenue, german, 'German customers only');
    const after = await glanceAtFinetune(page);
    expect(after.match(/JOIN/g)).toHaveLength(1);
    expect(after).toContain("'DE'");

    await kLater(page, canvasId, async (where, first, second) => {
      await lGroupsAre(page, first.id, by, lTally(pOrders, lSegment, lAmount), `${where}, by clicks`);
      await lGroupsAre(page, second.id, revenue, german, `${where}, from a join written by hand`);
    });
  });
});

test('(canvas mechanics) M128 The readers of a dashboard see the orders per segment, pick a channel, and open the orders behind a bar', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;
  try {
    await withFreshCanvas(page, 'E2E mech M128 Linked, published', async (canvasId) => {
      const chart = await eNewVisualWidget(page, 'orders');
      await addAggregation(page, 0, 'COUNT', '*');
      await addGroupBy(page, 'customer.segment');
      await waitForAnswer(page);
      await switchToWidget(page, 'chart');
      const slicer = await addSlicer(page, 'dash_demo.orders', 'channel');
      await expect(pValue(page, slicer, 'sales_rep')).toBeVisible();

      const barsAre = async (drawn: Locator, orders: Array<Record<string, string>>, message: string) => {
        await expect.poll(async () => {
          const bars = await cBars(drawn);
          return bars && Object.fromEntries(bars.labels.map((label, i) => [label, bars.values[i]]));
        }, { message, timeout: 60_000, intervals: [1_000] }).toEqual(lTally(orders, lSegment));
      };
      /** A click on a bar opens its orders, as many as a list reads at once, and each of them belongs there. */
      const opensTheRows = async (drawn: Locator, segment: string, orders: Array<Record<string, string>>, message: string) => {
        const behind = orders.filter((o) => lSegment(o) === segment);
        await pClickBar(drawn, segment);
        await expect(page.locator('#widgetDrillTitle')).toHaveText(`Rows: Customer segment ${segment}`, { timeout: 30_000 });
        await expect.poll(async () => (await m81Rows(page)).length, { message, timeout: 30_000, intervals: [500] }).toBe(Math.min(behind.length, 500));
        const ids = new Set(behind.map((o) => o.order_id));
        expect((await m81Rows(page)).filter((r) => !ids.has(String(r.order_id))), `${message}: a row of another bar`).toEqual([]);
        await page.locator('#btnWidgetDrillClose').click();
        await expect(page.locator('#widgetDrillModal')).toHaveCount(0);
      };
      const bySalesRep = pOrders.filter((o) => o.channel === 'sales_rep');

      // + on the Canvas.
      await barsAre(cViz(page, chart), pOrders, 'the orders per segment');
      await opensTheRows(cViz(page, chart), 'Enterprise', pOrders, 'the orders of enterprises');

      let ids: Record<string, string[]> = {};
      await expect.poll(async () => {
        ids = await getCanvasComponentIds(page, canvasId);
        return (ids.chart ?? []).length === 1 && /^slicer_channel_/.test((ids.slicer ?? [])[0] ?? '');
      }, { message: 'the canvas is saved', timeout: 30_000, intervals: [1_000] }).toBe(true);
      const published = await publishDashboard(page);
      reportId = published.reportId;
      await openPublished(page, reportId);

      // + and published: the same bars, the same rows, and both follow the slicer.
      const drawn = page.locator(`[id="widgetChart-${ids.chart[0]}"]`);
      await barsAre(drawn, pOrders, 'published, the orders per segment');
      await pClick(page, ids.slicer[0], 'sales_rep');
      await barsAre(drawn, bySalesRep, 'published, those of the sales reps');
      await opensTheRows(drawn, 'Enterprise', bySalesRep, 'published, those of enterprises');
    });
  } finally {
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

test('(canvas mechanics) M129 A person groups and adds up by a click on the name of a column, and takes it out by a second one', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M129 Names that work', async (canvasId) => {
    const id = await eNewVisualWidget(page, 'orders');
    await addAggregation(page, 0, 'COUNT', '*');
    await addGroupBy(page, 'channel');
    await waitForAnswer(page);
    await switchToWidget(page, 'tabulator');
    await page.locator('#btnShowColumns').click();
    const name = (column: string) => page.locator(`[id="btnUseColumn-${column}"]`);
    const has = async (columns: string[], message: string) => {
      await expect.poll(async () => (await page.locator(`[id^="tabHeading-${id}-"]`).evaluateAll((all, start) => all.map((h) => h.id.slice(start)), `tabHeading-${id}-`.length)).sort(),
        { message, timeout: 30_000, intervals: [500] }).toEqual([...columns].sort());
    };
    // + what is in use is marked, and the tooltip says what a click does.
    await expect(name('channel')).toHaveAttribute('aria-pressed', 'true');
    await expect(name('status')).toHaveAttribute('aria-pressed', 'false');
    await expect(name('status')).toHaveAttribute('title', /^Group by status/);

    // + a name groups, an amount is added up, and an id is never added up.
    await name('status').click();
    await waitForAnswer(page);
    await has(['channel', 'status', 'count'], 'grouped by the status too');
    const both = lTally(pOrders, (o) => `${asWritten(o.channel)}, ${asWritten(o.status)}`);
    await expect.poll(async () => Object.fromEntries((await kRows(page, id)).map((r) => [`${r.channel}, ${r.status}`, Number(r.count.replace(/,/g, ''))])),
      { message: 'the orders of each channel and status', timeout: 30_000 }).toEqual(both);
    await name('subtotal').click();
    await waitForAnswer(page);
    await has(['channel', 'status', 'count', 'subtotal_sum'], 'and the subtotals added up');
    await name('warehouse_id').click();
    await waitForAnswer(page);
    await expect(page.locator('#btnRemoveGroupBy-warehouse_id')).toBeVisible();
    // − the second click takes each of them out again.
    for (const column of ['warehouse_id', 'status']) {
      await name(column).click();
      await waitForAnswer(page);
      await expect(name(column)).toHaveAttribute('aria-pressed', 'false');
    }
    await has(['channel', 'count', 'subtotal_sum'], 'per channel again');
    const numbersAre = async (at: string, message: string) => {
      await lGroupsAre(page, at, ['channel', 'count'], pPerChannel(), `${message}, the orders`);
      await lGroupsAre(page, at, ['channel', 'subtotal_sum'], lTally(pOrders, (o) => o.channel, (o) => Number(o.subtotal)), `${message}, their subtotals`);
    };
    await numbersAre(id, 'per channel again');

    // + the columns of linked tables are here as well, and once picked they stand among the names.
    await expect(page.locator('#btnAddLinkedColumn')).toContainText('of Customer, City and Warehouse');
    await pickColumn(page, 'btnAddLinkedColumn', 'customer.segment');
    await waitForAnswer(page);
    await has(['channel', 'customer_segment', 'count', 'subtotal_sum'], 'and per segment of the customer');
    await expect(name('customer_segment')).toHaveAttribute('aria-pressed', 'true');
    await name('customer_segment').click();
    await waitForAnswer(page);
    await has(['channel', 'count', 'subtotal_sum'], 'without the segment');

    await numbersAre(id, 'without the segment');
    await kLater(page, canvasId, (where, table) => numbersAre(table.id, where));
  });
});

test('(canvas mechanics) M130 A person who asks for more groups than a chart can draw is told so, and has them all in a pivot or a table one click later; a map is right by itself', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M130 Too many groups', async (canvasId) => {
    const id = await eNewVisualWidget(page, 'orders');
    await addAggregation(page, 0, 'COUNT', '*');
    for (const column of ['channel', 'customer.segment']) await addGroupBy(page, column);
    await waitForAnswer(page);
    await switchToWidget(page, 'chart');
    const needs = page.locator(`[id="widgetNeeds-${id}"]`);
    // − two groups have a place: one along the axis, one in colors.
    await expect(cViz(page, id)).toBeVisible({ timeout: 30_000 });
    await expect(needs).toHaveCount(0);

    // + the third has none: no bar is drawn from a part of its rows, and Publish says it too.
    await addGroupBy(page, 'status');
    await waitForAnswer(page);
    await expect(needs).toContainText('A bar chart has no place for "status": each bar would show only a part.');
    await expect(page.locator('#groupsNotDrawn')).toHaveText('status is not drawn here.');
    await page.locator('#btnPublishDashboard').click();
    await page.locator('#btnPublishConfirm').click();
    await expect(page.locator('#publishError')).toContainText('has no place for "status"', { timeout: 30_000 });
    await page.locator('#btnPublishShowWidget').click();

    // + one click makes it a pivot, which has a place for all three.
    await page.locator(`[id="btnShowAs-${id}"]`).click();
    const pivot = await cWaitPivot(cViz(page, id), (p) => cSumCells(p) === pOrders.length, 'every order is in one cell');
    expect([...pivot.state.rows, ...pivot.state.cols].sort()).toEqual(['channel', 'customer_segment', 'status']);
    // + or a table, with a row for each three that come together.
    await page.locator('#btnCanvasUndo').click();
    await page.locator(`[id="btnShowAlsoAs-${id}"]`).click();
    const three = lTally(pOrders, (o) => [o.channel, lSegment(o), o.status].map(asWritten).join());
    await expect.poll(async () => (await kRows(page, id)).filter((r) => three[[r.channel, r.customer_segment, r.status].join()] === Number(r.count?.replace(/,/g, ''))).length,
      { message: 'the first page of them, each with its orders', timeout: 30_000 }).toBe(20);
    expect(await eWidgetRows(page, id), 'and all the others on the next pages').toHaveLength(Object.keys(three).length);
    // + or the group goes, and the bars are there again.
    await page.locator('#btnCanvasUndo').click();
    await openDataTab(page);
    await page.locator('#btnRemoveGroupBy-status').click();
    await waitForAnswer(page);
    await expect(needs).toHaveCount(0);
    const barsAre = (at: Locator, message: string) => expect.poll(() => at.evaluate((el) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data = (el as any).getChartInstance?.()?.data ?? { labels: [], datasets: [] };
      return Object.fromEntries((data.datasets as Array<{ label: string; data: unknown[] }>).flatMap((of) => (data.labels as unknown[]).map((label, i) => [`${label} ${of.label}`, Number(of.data[i])]))
        .filter(([, n]) => n !== 0));
    }), { message, timeout: 30_000, intervals: [500] }).toEqual(lTally(pOrders, (o) => `${o.channel} ${lSegment(o)}`));
    await barsAre(cViz(page, id), 'the orders of each channel, a color for each segment');

    // + an order each would be more rows than are read at once: the map asks the database for the total of each country instead.
    const map = await eNewVisualWidget(page, 'orders');
    await addAggregation(page, 0, 'SUM', 'total_amount');
    for (const column of ['country_code', 'order_id']) await addGroupBy(page, column);
    await waitForAnswer(page);
    await switchToWidget(page, 'map');
    const amounts = Object.values(lTally(pOrders, (o) => o.country_code, lAmount)).map(Math.round).sort((a, b) => a - b);
    const mapSays = (at: Locator, message: string) => expect.poll(async () => Object.values((await mColouredRegions(at)) ?? {}).sort((a, b) => a - b),
      { message, timeout: 60_000, intervals: [1_000] }).toEqual(amounts);
    await mapSays(cViz(page, map), 'the whole amount of each country');
    await expect(page.locator('#groupsNotDrawn')).toHaveText('order_id is not drawn here.');

    await kLater(page, canvasId, async (where, chart, world) => {
      await barsAre(chart.at, `${where}, the bars`);
      await mapSays(world.at, `${where}, the map`);
    });
  });
});

test('(canvas mechanics) M131 A person who adds a number sees it drawn, or reads that it is not; and one click does not draw a pivot over and over', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M131 No silent number', async (canvasId) => {
    const id = await eNewVisualWidget(page, 'orders');
    await addAggregation(page, 0, 'COUNT', '*');
    await addAggregation(page, 1, 'SUM', 'total_amount');
    await addGroupBy(page, 'channel');
    await waitForAnswer(page);
    await switchToWidget(page, 'chart');
    /** The numbers a chart draws, each with its value per channel. */
    const drawn = async () => cViz(page, id).evaluate((el) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data = (el as any).getChartInstance?.()?.data ?? { labels: [], datasets: [] };
      return (data.datasets as Array<{ data: unknown[] }>).map((of) => Object.fromEntries((data.labels as unknown[]).map((label, i) => [String(label), Math.round(Number(of.data[i]) * 100) / 100])));
    });
    const per = (field: string) => lTally(pOrders, (o) => o.channel, (o) => Number(o[field]));
    const drawsAre = async (expected: Array<Record<string, number>>, message: string) => expect.poll(drawn, { message, timeout: 30_000, intervals: [500] }).toEqual(expected);
    const silent = page.locator('#numbersNotDrawn');
    await drawsAre([pPerChannel(), per('total_amount')], 'the orders per channel, and their amount');

    // + a person takes the amount out of the chart: from here on its numbers are theirs. The question still asks for it, and the panel says so.
    await setChart(page, { numbers: [{ field: 'count' }] });
    await drawsAre([pPerChannel()], 'the orders alone');
    await openDataTab(page);
    await expect(silent).toHaveText('total_amount is not drawn here.');

    // + bars have room for a second number: a click on its name, and it stands beside the first. − The one that was taken out stays out.
    await page.locator('#btnShowColumns').click();
    await page.locator('[id="btnUseColumn-subtotal"]').click();
    await waitForAnswer(page);
    await drawsAre([pPerChannel(), per('subtotal')], 'the subtotals beside the orders');
    await expect(silent).toHaveText('total_amount is not drawn here.');

    // − a pie has room for one number, and the others are named where they were asked for.
    await setChartType(page, 'pie');
    await openDataTab(page);
    await expect(silent).toHaveText('total_amount and subtotal are not drawn here.');
    await drawsAre([pPerChannel()], 'the slices are the orders');

    // + a pivot shows all three by itself. One click draws it for the question and once more for its answer, not once for each of its settings.
    await switchToWidget(page, 'pivot');
    await cWaitPivot(cViz(page, id), (p) => p.state.values.length === 3, 'all three numbers');
    await openDataTab(page);
    await expect(silent).toHaveCount(0);
    await cViz(page, id).evaluate((el) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const seen = window as any;
      seen.pivotDrawings = 0;
      const isTable = (node: Node) => node instanceof Element && (node.matches('table') || node.querySelector('table') !== null);
      new MutationObserver((changes) => {
        if (changes.some((change) => Array.from(change.addedNodes).some(isTable))) seen.pivotDrawings++;
      }).observe(el.shadowRoot ?? el, { childList: true, subtree: true });
    });
    await page.locator('#btnShowColumns').click();
    await page.locator('[id="btnUseColumn-status"]').click();
    await cWaitPivot(cViz(page, id), (p) => [...p.state.rows, ...p.state.cols].includes('status'), 'the status in the pivot');
    await waitForAnswer(page);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(await page.evaluate(() => (window as any).pivotDrawings)).toBeLessThanOrEqual(2);

    // The last row adds up each of the three.
    const sums = [pOrders.length, ...['total_amount', 'subtotal'].map((field) => pOrders.reduce((sum, o) => sum + Number(o[field]), 0))].map((n, i) => (i === 0 ? n.toLocaleString('en-US') : kAmount(n)));
    await kLater(page, canvasId, async (where, pivot) => {
      for (const sum of sums) await expect(pivot.at, `${where}, all three numbers`).toContainText(sum, { timeout: 30_000 });
    });
  });
});

// ── Your own HTML ─────────────────────────────────────────────────────────────

/** The orders per segment of their customer as a list, and whichever channel is picked, in HTML of one's own. */
const H_LIST = '<ul>\n  <#list rows as r>\n    <li>${r.customer_segment}: ${r.count?string["#,##0"]}</li>\n  </#list>\n</ul>\n<p>Channel: ${params.channel!"all"}</p>';
/** The same orders per channel, as bars a script draws. The longest is 300 wide. */
const H_BARS = [
  '<svg id="bars" width="300" height="100"></svg>',
  '<script>',
  '  const most = Math.max(...rows.map((r) => r.count));',
  '  document.getElementById("bars").innerHTML = rows',
  '    .map((r, i) => `<rect id="bar-${r.channel}" y="${i * 25}" height="20" width="${300 * r.count / most}"><title>${r.count}</title></rect>`)',
  '    .join("");',
  '</script>',
].join('\n');

/** The locked frame a widget with its own HTML draws in. While it is drawn anew two of them are there for a moment: the last one counts. */
const hFrame = (page: Page, id: string): FrameLocator => page.frameLocator(`[id="widgetHtml-${id}"] iframe`).last();
/** Waits until the frame says exactly these lines, in whichever order the rows came. */
async function hSays(page: Page, id: string, lines: string[], message: string): Promise<void> {
  await expect
    .poll(async () => {
      const text = await hFrame(page, id).locator('body').innerText({ timeout: 5_000 }).catch(() => '');
      return text.split('\n').map((line) => line.trim()).filter(Boolean).sort();
    }, { message, timeout: 60_000, intervals: [500] })
    .toEqual([...lines].sort());
}
/** What `H_LIST` says of these orders. */
const hListOf = (orders: Array<Record<string, string>>, channel = 'all'): string[] =>
  [...Object.entries(lTally(orders, lSegment)).map(([segment, n]) => `${segment}: ${n.toLocaleString('en-US')}`), `Channel: ${channel}`];
/** Waits until the frame has the bars of `H_BARS` for these orders: each says its number, and is as long as its share of the longest. */
async function hBarsAre(page: Page, id: string, orders: Array<Record<string, string>>, message: string): Promise<void> {
  const counts = lTally(orders, (o) => o.channel);
  const most = Math.max(...Object.values(counts));
  await expect
    .poll(async () => hFrame(page, id).locator('rect').evaluateAll((bars) => Object.fromEntries(
      bars.map((bar) => [bar.id.slice('bar-'.length), [Number(bar.textContent), Math.round(Number(bar.getAttribute('width')))]]),
    )).catch(() => ({})), { message, timeout: 60_000, intervals: [500] })
    .toEqual(Object.fromEntries(Object.entries(counts).map(([channel, n]) => [channel, [n, Math.round((300 * n) / most)]])));
}

/** A custom widget that counts the orders per group, drawn with HTML of one's own. */
async function hWidget(page: Page, by: string, html?: string): Promise<string> {
  // "Your own HTML" was offered under every widget; for now a custom one alone has it:
  // const id = await eNewVisualWidget(page, 'orders');
  await addCustomWidget(page, 'dash_demo.orders');
  const id = await getLastWidgetId(page);
  await addAggregation(page, 0, 'COUNT', '*');
  await addGroupBy(page, by);
  await waitForAnswer(page);
  await switchToWidget(page, 'html');
  if (html) await writeOwnHtml(page, html);
  return id;
}

test('(canvas mechanics) M132 A person writes a widget in HTML of their own, from a list of their rows on', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M132 Own HTML, a list', async (canvasId) => {
    // − a table picked on the left is shown as a table, a chart and so on: HTML is not offered. + A custom widget has it.
    await eNewVisualWidget(page, 'orders');
    await expect(page.locator('#btnVisualizeAs-chart')).toBeVisible();
    await expect(page.locator('#btnVisualizeAs-html')).toHaveCount(0);
    // await expect(page.locator('#btnVisualizeAs-html')).toBeVisible();
    const id = await hWidget(page, 'customer.segment');
    // + nobody starts on an empty page: the first text lists the rows, and is there to be changed.
    const list = hListOf(pOrders).filter((line) => !line.startsWith('Channel'));
    await hSays(page, id, list, 'the first text');
    await openDisplayTab(page);
    expect((await editorLines(page, 'htmlEditorInput')).join('\n')).toContain('<#list rows as');

    // + what a person writes is what stands there, in the words they chose. − Nothing of the first text is left.
    await writeOwnHtml(page, H_LIST);
    await hSays(page, id, hListOf(pOrders), 'the list as it was written');
    await expect(page.locator('#htmlProblems')).toHaveCount(0);

    // + for whoever has not written such HTML before, an example is one click away.
    await page.locator('#btnShowHtmlExample').click();
    await expect(page.locator('#dslExampleInput')).toContainText('<#list rows as');
    await page.locator('#btnCloseDslExample').click();
    await expect(page.locator('#dslExampleContainer')).toHaveCount(0);

    await kLater(page, canvasId, (where, _table, { id: its }) => hSays(page, its, hListOf(pOrders), where));
  });
});

test('(canvas mechanics) M133 A person draws their rows with a script of their own', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M133 Own HTML, a script', async (canvasId) => {
    const id = await hWidget(page, 'channel', H_BARS);
    await hBarsAre(page, id, pOrders, 'a bar for each channel');
    // + the script is run again for another answer.
    await openDataTab(page);
    await addVisualFilter(page, 0, 'customer.segment', 'equals', 'Enterprise');
    await waitForAnswer(page);
    const enterprises = pOrders.filter((o) => lSegment(o) === 'Enterprise');
    await hBarsAre(page, id, enterprises, 'those of enterprises');

    await kLater(page, canvasId, (where, { id: its }) => hBarsAre(page, its, enterprises, where));
  });
});

test('(canvas mechanics) M134 A person has their own HTML follow a filter of the dashboard, and say which one is picked', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M134 Own HTML, a filter', async (canvasId) => {
    await addDashboardFilters(page, [B_CHANNEL_FILTER]);
    const id = await hWidget(page, 'customer.segment', H_LIST);
    await hSays(page, id, hListOf(pOrders), 'all channels');
    const channel = page.locator('#formReportParameters #channel');
    await channel.selectOption(B_CHANNEL);
    await hSays(page, id, hListOf(pOrders.filter((o) => o.channel === B_CHANNEL), B_CHANNEL), 'one channel');
    // − and back: nothing of the filter is left.
    await channel.selectOption('');
    await hSays(page, id, hListOf(pOrders), 'all channels again');

    await kLater(page, canvasId, (where, { id: its }) => hSays(page, its, hListOf(pOrders), where));
  });
});

test('(canvas mechanics) M135 A person who makes a mistake in their HTML is told where, keeps the last drawing, and mends it', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M135 Own HTML, a mistake', async (canvasId) => {
    const id = await hWidget(page, 'customer.segment', H_LIST);
    const list = hListOf(pOrders);
    await hSays(page, id, list, 'the list');
    const says = page.locator('#htmlProblems');

    // + a name the rows do not have: the line, the name, and the ones there are.
    await writeOwnHtml(page, H_LIST.replace('r.customer_segment', 'r.custmer_segment'));
    await expect(says).toContainText('Line 3: The rows have no column "custmer_segment". They have: customer_segment, count.', { timeout: 30_000 });
    await expect(says).toContainText('The last drawing that worked stays until then.');
    await hSays(page, id, list, 'the last drawing');

    // + a list without its end: Publish says it as well, and leads back to the text.
    await writeOwnHtml(page, H_LIST.replace('</#list>', ''));
    await expect(says).toContainText('You have an unclosed', { timeout: 30_000 });
    await page.locator('#btnPublishDashboard').click();
    await page.locator('#btnPublishConfirm').click();
    await expect(page.locator('#publishError')).toContainText('You have an unclosed', { timeout: 30_000 });
    await page.locator('#btnPublishShowWidget').click();
    await expect(page.locator('#htmlEditorInput')).toBeVisible();

    // + a script that calls what is not there: its line in the text a person sees, not one in the frame.
    await writeOwnHtml(page, `${H_LIST}\n<script>\n  drawIt(rows);\n</script>`);
    await expect(says).toContainText('Line 8: drawIt is not defined', { timeout: 30_000 });

    // − mended, nothing is said any more.
    await writeOwnHtml(page, H_LIST);
    await hSays(page, id, list, 'the list again');
    await expect(says).toHaveCount(0);

    await kLater(page, canvasId, (where, { id: its }) => hSays(page, its, list, where));
  });
});

test('(canvas mechanics) M136 A person makes a table of their own HTML and goes back, and nothing they wrote is lost', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M136 Own HTML, a table and back', async (canvasId) => {
    const id = await hWidget(page, 'customer.segment', H_LIST);
    await hSays(page, id, hListOf(pOrders), 'the list');
    // + as a table it is a table like any other: its rows, and none of the HTML.
    await switchToWidget(page, 'tabulator');
    await lGroupsAre(page, id, ['customer_segment', 'count'], lTally(pOrders, lSegment), 'the rows');
    await expect(page.locator(`[id="widgetHtml-${id}"]`)).toHaveCount(0);
    // + back again the text is there as it was.
    await switchToWidget(page, 'html');
    await openDisplayTab(page);
    expect((await editorLines(page, 'htmlEditorInput')).join('\n')).toBe(H_LIST);
    await hSays(page, id, hListOf(pOrders), 'the list again');

    await kLater(page, canvasId, (where, { id: its }) => hSays(page, its, hListOf(pOrders), where));
  });
});

test('(canvas mechanics) M137 What a person pastes as HTML reads nothing of the page around it and leads nowhere else', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M137 Own HTML, locked in', async (canvasId) => {
    const id = await hWidget(page, 'channel', [
      '<p id="tried"></p>',
      '<script>',
      '  const tries = {',
      '    page: () => parent.document.title,',
      '    storage: () => localStorage.length,',
      '    session: () => document.cookie,',
      '    frame: () => window.frameElement.id,',
      '    address: () => { top.location.href = "about:blank"; return "gone"; },',
      '  };',
      '  const said = Object.entries(tries).map(([what, look]) => { try { return `${what} read ${look()}`; } catch { return `${what} locked`; } });',
      '  document.getElementById("tried").textContent = `${rows.length} rows, ${said.join(", ")}`;',
      '</script>',
    ].join('\n'));
    // + it has its rows. − and nothing else.
    const isLocked = async (its: string, where: string) => {
      await hSays(page, its, [`${pChannels.length} rows, page locked, storage locked, session locked, frame locked, address locked`], `${where}, what the script could read`);
      await expect(page.locator(`[id="widgetHtml-${its}"] iframe`).last(), 'scripts, and no right more').toHaveAttribute('sandbox', 'allow-scripts');
    };
    await isLocked(id, 'on the Canvas');
    expect(new URL(page.url()).pathname).toBe(`/explore-data/${canvasId}`);
    await expect(cViz(page, id)).toBeVisible();

    await kLater(page, canvasId, (where, { id: its }) => isLocked(its, where));
  });
});

test('(canvas mechanics) M138 The readers see a widget in HTML of its own, on the published page and by a share link, and it follows their filter', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  let reportId: string | undefined;
  let readerContext: BrowserContext | undefined;
  try {
    await withFreshCanvas(page, 'E2E mech M138 Own HTML, published', async (canvasId) => {
      await addDashboardFilters(page, [B_CHANNEL_FILTER]);
      const list = await hWidget(page, 'customer.segment', H_LIST);
      const bars = await hWidget(page, 'channel', H_BARS);
      await hSays(page, list, hListOf(pOrders), 'on the Canvas, the list');
      await hBarsAre(page, bars, pOrders, 'on the Canvas, the bars');
      let ids: string[] = [];
      await expect.poll(async () => (ids = (await getCanvasComponentIds(page, canvasId)).html ?? []).length, { message: 'the canvas is saved', timeout: 30_000, intervals: [1_000] }).toBe(2);
      await eStoredWidgets(page, canvasId, (widgets) => widgets.map((w) => w.displayConfig?.html).join() === [H_LIST, H_BARS].join());

      const published = await publishDashboard(page);
      reportId = published.reportId;
      const shareUrl = await createPlainShareLink(page);

      /** The same words and bars as on the Canvas, then those of one channel. */
      const readsIt = async (reader: Page, who: string) => {
        await hSays(reader, ids[0], hListOf(pOrders), `${who}: the list`);
        await hBarsAre(reader, ids[1], pOrders, `${who}: the bars`);
        const dashboard = reader.locator('#publishedDashboard');
        await dashboard.locator('#channel').selectOption(B_CHANNEL);
        await reloadDashboard(dashboard);
        const inChannel = pOrders.filter((o) => o.channel === B_CHANNEL);
        await hSays(reader, ids[0], hListOf(inChannel, B_CHANNEL), `${who}: the list, one channel`);
        await hBarsAre(reader, ids[1], inChannel, `${who}: the bar, one channel`);
      };
      // + on its own page.
      await openPublished(page, reportId);
      await readsIt(page, 'published');
      // + for somebody who is not signed in and has only the link.
      readerContext = await page.context().browser()!.newContext();
      const reader = await readerContext.newPage();
      await reader.goto(shareUrl);
      await readsIt(reader, 'by the link');
    });
  } finally {
    await readerContext?.close();
    if (reportId) await deleteReportAsAdmin(reportId);
  }
});

test('(canvas mechanics) M139 A person gets a prompt for an AI to write their widget, with its data, or with the tables where it has none yet', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  await withFreshCanvas(page, 'E2E mech M139 Own HTML, the AI', async () => {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: AGORA_BASE_URL });
    // + a widget with data: the prompt has the wish, the columns, the first rows, the filters, the text so far and what is wrong in it.
    await addDashboardFilters(page, [B_CHANNEL_FILTER]);
    const broken = H_LIST.replace('r.customer_segment', 'r.custmer_segment');
    await hWidget(page, 'customer.segment', broken);
    await expect(page.locator('#htmlProblems')).toContainText('custmer_segment', { timeout: 30_000 });
    await page.locator('#btnAiHelpHtml').click();
    // − it has its data: there are no tables to pick, and no SQL is asked for.
    await expect(page.locator('#btnAiHelpPickTables')).toHaveCount(0);
    const prompt = await eBuildAiPrompt(page, 'A card for each segment, the largest first');
    for (const part of ['A card for each segment, the largest first', 'customer_segment (', '"customer_segment": "Enterprise"', '"name": "channel"', broken, 'What does not work in it: Line 3: The rows have no column "custmer_segment"']) {
      expect(prompt).toContain(part);
    }
    expect(prompt).not.toContain('write the SQL that asks for it');
    expect(prompt, 'every part is filled in').not.toContain('[INSERT');
    await page.locator('#btnCopyToClipboard').click();
    expect(await eClipboardText(page)).toBe(prompt);
    await page.locator('#btnCloseAiHelp').click();
    // − asking changes nothing in the widget.
    expect((await editorLines(page, 'htmlEditorInput')).join('\n')).toBe(broken);

    // + a widget without data: the prompt asks for the SQL too, from the tables a person picks.
    await addWidgetFromQuery(page);
    await switchToWidget(page, 'html');
    await openDisplayTab(page);
    await page.locator('#btnAiHelpHtml').click();
    await page.locator('#btnAiHelpPickTables').click();
    await page.locator('[id="chkPickTable-dash_demo.orders"]').check();
    await page.locator('#btnPickTables').click();
    const both = await eBuildAiPrompt(page, 'A Gantt chart of the orders');
    for (const part of ['A Gantt chart of the orders', 'write the SQL that asks for it', '"name": "promised_date"', 'DuckDB', 'NO HTML YET']) expect(both).toContain(part);
    expect(both).toMatch(/"tableName":\s*"dash_demo\.orders"/);
    expect(both).not.toContain('[INSERT');
    await page.locator('#btnCloseAiHelp').click();
  });
});

// ── Somebody with a question about their data, on one widget ──────────────────

/** An amount as a table writes it. */
const kAmount = (n: number): string => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** A chart as it is drawn: each name with its number, in the order they stand, what is written on it, and where its legend is. */
async function kChart(chart: Locator): Promise<{ drawn: Array<[string, number]>; written: string[]; legend: string }> {
  return chart.evaluate((el) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const c = (el as any).getChartInstance();
    const { legend, chartArea: area } = c;
    const names: string[] = c.config.type === 'bar' ? c.scales.x.ticks.map((t: { label: string }) => t.label) : legend.legendItems.map((i: { text: string }) => i.text);
    return {
      drawn: names.map((name, i): [string, number] => [name, c.data.datasets[0].data[i]]),
      written: c.$rbValueLabels ?? [],
      legend: legend.height === 0 ? 'none' : legend.bottom <= area.top ? 'above' : legend.top >= area.bottom ? 'under' : 'beside',
    };
  });
}

/** A pivot as it is drawn: what stands in each cell that says something, by its row and its column, and which cells have the strongest color. */
async function kPivot(pivot: Locator): Promise<{ cells: Record<string, string>; strongest: string[] }> {
  return pivot.evaluate((el) => {
    const text = (e: Element | null) => (e as HTMLElement).innerText.trim();
    const table = el.shadowRoot ?? el;
    const across = Array.from(table.querySelectorAll('.pvtColLabel')).map(text);
    const cells: Record<string, string> = {}, strongest: string[] = [];
    for (const row of Array.from(table.querySelectorAll('tbody tr'))) {
      Array.from(row.querySelectorAll('.pvtVal')).forEach((td, i) => {
        const cell = `${text(row.querySelector('.pvtRowLabel'))} ${across[i]}`;
        if (text(td) !== '') cells[cell] = text(td);
        if ((td as HTMLElement).style.backgroundColor === 'rgb(80, 158, 227)') strongest.push(cell);
      });
    }
    return { cells, strongest: strongest.sort() };
  });
}

test('(canvas mechanics) M140 A person sees what customers write about the least and the most, and the share of each on a donut', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  const tickets = lTally(lTickets, (t) => t.category);
  const most = Object.entries(tickets).map(([category, n]): [string, number] => [asWritten(category), n]).sort((a, b) => b[1] - a[1]);
  await withFreshCanvas(page, 'E2E mech M140 What customers write about', async (canvasId) => {
    const id = await eNewVisualWidget(page, 'support_tickets');
    await addAggregation(page, 0, 'COUNT', '*');
    await addGroupBy(page, 'category');
    await waitForAnswer(page);
    await switchToWidget(page, 'chart');
    await setChartType(page, 'bar');
    const chart = cViz(page, id);

    // + what they write about the least stands first, then what they write about the most.
    await setChart(page, { order: 'smallest' });
    await expect.poll(async () => (await kChart(chart)).drawn, { message: 'the least first', timeout: 30_000 }).toEqual([...most].reverse());
    await setChart(page, { order: 'largest' });
    await expect.poll(async () => (await kChart(chart)).drawn, { message: 'the most first', timeout: 15_000 }).toEqual(most);

    // + as the slices of a whole: their names above the donut, then under it.
    await setChartType(page, 'doughnut');
    for (const [legend, stands] of [['top', 'above'], ['bottom', 'under']] as const) {
      await setChart(page, { legend });
      await expect.poll(async () => (await kChart(chart)).legend, { message: `the names at the ${legend}`, timeout: 15_000 }).toBe(stands);
    }

    // − nothing on the slices. + Then each says how many tickets it is, and its share of all.
    await setChart(page, { written: 'none' });
    await expect.poll(async () => (await kChart(chart)).written, { message: 'the slices say nothing', timeout: 15_000 }).toEqual([]);
    await setChart(page, { written: 'both' });
    const holds = async (where: string, at: Locator) => {
      await expect.poll(() => kChart(at), { message: where, timeout: 30_000 }).toEqual({
        drawn: most, legend: 'under', written: most.flatMap(([, n]) => [n.toLocaleString('en-US'), `${Math.round((100 * n) / lTickets.length)}%`]),
      });
    };
    await holds('the number and the share', chart);
    await kLater(page, canvasId, (where, { at }) => holds(where, at));
  });
});

test('(canvas mechanics) M141 A person sees how many different jobs a level has, its lowest salary, and where each kind of employment pays best', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  const staff: Record<string, Array<Record<string, string>>> = {};
  for (const e of frozenRows('employees')) (staff[`${e.level} ${asWritten(e.employment_type)}`] ??= []).push(e);
  const inEach = (say: (some: Array<Record<string, string>>) => string) => Object.fromEntries(Object.entries(staff).map(([cell, some]) => [cell, say(some)]));
  const lowest = (some: Array<Record<string, string>>) => Math.min(...some.map((e) => Number(e.base_salary_annual)));
  const best = (cells: string[]) => cells.reduce((a, b) => (lowest(staff[b]) > lowest(staff[a]) ? b : a));
  const ofKind = ['Full time', 'Part time'].map((kind) => best(Object.keys(staff).filter((cell) => cell.endsWith(kind)))).sort();
  await withFreshCanvas(page, 'E2E mech M141 Levels and salaries', async (canvasId) => {
    // Their query lists the people one by one: the pivot sums them up.
    await addWidgetFromQuery(page);
    const id = await getLastWidgetId(page);
    await runSqlQuery(page, 'SELECT level, employment_type, job_title, base_salary_annual FROM dash_demo.employees');
    await switchToWidget(page, 'pivot');
    const pivot = cViz(page, id);

    // + how many different jobs, not how many people have one.
    await setPivot(page, { rows: ['level'], cols: ['employment_type'], values: ['job_title'], aggregation: 'countUnique' });
    await expect.poll(async () => (await kPivot(pivot)).cells, { message: 'the different jobs', timeout: 30_000 })
      .toEqual(inEach((some) => String(new Set(some.map((e) => e.job_title)).size)));

    // + the lowest salary. − Nothing is colored yet.
    await setPivot(page, { rows: ['level'], cols: ['employment_type'], values: ['base_salary_annual'], aggregation: 'minimum' });
    const salaries = inEach((some) => kAmount(lowest(some)));
    await expect.poll(() => kPivot(pivot), { message: 'the lowest salaries', timeout: 30_000 }).toEqual({ cells: salaries, strongest: [] });

    // + in colors the one that is the highest of all stands out, and says little of the part-time jobs.
    await setPivot(page, { heat: 'heatmap' });
    await expect.poll(async () => (await kPivot(pivot)).strongest, { message: 'the highest of all', timeout: 15_000 }).toEqual([best(Object.keys(staff))]);
    // + compared with its own column, the best of each kind of employment does.
    await setPivot(page, { heat: 'columnHeatmap' });
    const holds = async (where: string, at: Locator) => {
      await expect.poll(() => kPivot(at), { message: where, timeout: 30_000 }).toEqual({ cells: salaries, strongest: ofKind });
    };
    await holds('the highest of each column', pivot);
    await kLater(page, canvasId, (where, { at }) => holds(where, at));
  });
});

test('(canvas mechanics) M142 A person opens the page of somebody in a list, writes to them, sees their photo, and finds the highest salaries by their color', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  // The five best paid, the first of them first.
  const five = frozenRows('employees').sort((a, b) => Number(b.base_salary_annual) - Number(a.base_salary_annual)).slice(0, 5);
  const [first] = five;
  // The pages and the photos of the staff are nowhere: this browser answers for them.
  const STAFF = 'https://example.com/staff/';
  await page.context().route(`${STAFF}**`, (route: Route) => (route.request().url().endsWith('.png')
    ? route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="12"/></svg>' })
    : route.fulfill({ contentType: 'text/html', body: '<p>Their page</p>' })));
  try {
    await withFreshCanvas(page, 'E2E mech M142 The staff list', async (canvasId) => {
      const id = await eNewVisualWidget(page, 'employees');
      await switchToWidget(page, 'tabulator');
      await addFormula(page, 0, 'page', `CONCAT('${STAFF}', [employee_id])`);
      await addFormula(page, 1, 'mail', "CONCAT('staff', [employee_id], '@example.com')");
      await addFormula(page, 2, 'photo', `CONCAT('${STAFF}', [employee_id], '.png')`);
      await showColumns(page, ['name', 'base_salary_annual']);
      await addVisualSort(page, 0, 'base_salary_annual', 'DESC');
      await setVisualLimit(page, five.length);
      await waitForAnswer(page);
      const cells = (field: string) => page.locator(`[id^="tabCell-"][id$="-${field}"]`);
      const links = (field: string) => page.locator(`[id^="tabLink-"][id$="-${field}"]`);
      /** How many photos can be seen: an address without a picture behind it is none. */
      const photos = () => cells('photo').evaluateAll((all) => all.filter((cell) => (cell.querySelector('img')?.naturalWidth ?? 0) > 0).length);
      await expect(cells('name')).toHaveText(five.map((e) => e.name), { timeout: 30_000 });

      // − as plain text there is only the address to read. + As a link, a mail address and a picture it can be used.
      for (const [field, format] of [['page', 'url'], ['mail', 'email'], ['photo', 'image']]) {
        const usable = () => (field === 'photo' ? photos() : links(field).count());
        await openColumnSettings(page, id, field);
        await pickOption(page.locator('#selectColumnFormat'), 'raw');
        await expect(cells(field).first(), `${field} as text`).toContainText(first.employee_id, { timeout: 15_000 });
        await expect.poll(usable, { message: `${field} as text`, timeout: 15_000 }).toBe(0);
        await pickOption(page.locator('#selectColumnFormat'), format);
        await expect.poll(usable, { message: `${field} as it is used`, timeout: 15_000 }).toBe(five.length);
        await closeColumnSettings(page);
      }

      // + the more somebody earns the stronger the color: amber, then blue.
      const colors = () => cells('base_salary_annual').evaluateAll((all) => all.map((cell) => (getComputedStyle(cell).backgroundColor.match(/[\d.]+/g) ?? []).map(Number)));
      const colored = async (rgb: string, where: string) => expect.poll(async () => {
        const strength = (await colors()).map(([, , , alpha]) => alpha);
        return (await colors()).every((color) => color.slice(0, 3).join() === rgb) && strength.every((s, i) => i === 0 || s < strength[i - 1]);
      }, { message: where, timeout: 15_000 }).toBe(true);
      await openColumnSettings(page, id, 'base_salary_annual');
      await page.locator('#selectColumnHighlight').selectOption('scale');
      await page.locator('#btnColumnHighlightColor-amber').click();
      await colored('217,119,6', 'amber');
      await page.locator('#btnColumnHighlightColor-blue').click();
      const holds = async (where: string) => {
        await expect(cells('name'), where).toHaveText(five.map((e) => e.name), { timeout: 30_000 });
        await expect(cells('base_salary_annual')).toHaveText(five.map((e) => kAmount(Number(e.base_salary_annual))));
        await colored('80,158,227', `${where}, blue`);
        // The page of the first one opens beside the list, a mail to them begins, and their photo is there.
        const [opened] = await Promise.all([page.waitForEvent('popup'), links('page').first().click()]);
        await expect(opened).toHaveURL(`${STAFF}${first.employee_id}`);
        await opened.close();
        await expect(links('mail').first()).toHaveAttribute('href', `mailto:staff${first.employee_id}@example.com`);
        await expect.poll(photos, { message: `${where}, the photos`, timeout: 15_000 }).toBe(five.length);
      };
      await closeColumnSettings(page);
      await holds('the list');
      await kLater(page, canvasId, holds);
    });
  } finally {
    await page.context().unroute(`${STAFF}**`);
  }
});

test('(canvas mechanics) M143 A person compares the countries by the orders that arrived, sees the smallest order of each, and leaves out the countries with few', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  const arrived = pOrders.filter((o) => o.delivered_ts !== '');
  const [all, came] = [lTally(pOrders, (o) => o.country_code), lTally(arrived, (o) => o.country_code)];
  const smallest = (country: string) => Math.min(...arrived.filter((o) => o.country_code === country).map(lAmount));
  // As many as one of the countries has: "at least" and "at most" keep that one, "less than" does not.
  const enough = Object.values(came).sort((a, b) => a - b)[Math.floor(Object.keys(came).length / 2)];
  await withFreshCanvas(page, 'E2E mech M143 Orders that arrived', async (canvasId) => {
    const id = await eNewVisualWidget(page, 'orders');
    await addAggregation(page, 0, 'COUNT', '*');
    await addGroupBy(page, 'country_code');
    await waitForAnswer(page);
    await switchToWidget(page, 'tabulator');
    const says = (rows: string[][], message: string, its = id) => expect.poll(async () => (await kRows(page, its)).map((row) => Object.values(row)).sort(),
      { message, timeout: 30_000, intervals: [500] }).toEqual(rows.sort());
    const n = (count: number) => count.toLocaleString('en-US');

    // − every order. + Then only the ones with a day of delivery: fewer in each country.
    await says(Object.entries(all).map(([country, count]) => [country, n(count)]), 'every order');
    await addVisualFilter(page, 0, 'delivered_ts', 'is_not_null');
    await waitForAnswer(page);
    await says(Object.entries(came).map(([country, count]) => [country, n(count)]), 'the orders that arrived');

    // + and the smallest of each.
    await addAggregation(page, 1, 'MIN', 'total_amount');
    await waitForAnswer(page);
    const countries = (keep: (count: number) => boolean) => Object.entries(came).filter(([, count]) => keep(count)).map(([country, count]) => [country, n(count), kAmount(smallest(country))]);
    await says(countries(() => true), 'with the smallest order');

    // + the ones with few orders, with one country more or less by the word picked, and then the ones with enough.
    await setAggregationCondition(page, 0, '<', String(enough));
    await says(countries((count) => count < enough), `less than ${enough}`);
    await setAggregationCondition(page, 0, '<=', String(enough));
    await says(countries((count) => count <= enough), `at most ${enough}`);
    await setAggregationCondition(page, 0, '>=', String(enough));
    await says(countries((count) => count >= enough), `at least ${enough}`);
    await kLater(page, canvasId, (where, { id: its }) => says(countries((count) => count >= enough), where, its));
  });
});

test('(canvas mechanics) M144 A person sees how many tickets came in last month, last quarter and since a certain hour, and picks the urgent ones', async () => {
  test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
  const cameIn = (from: string, to: string, more: (t: Record<string, string>) => boolean = () => true) =>
    lTickets.filter((t) => t.opened_ts.slice(0, 10) >= from && t.opened_ts.slice(0, 10) <= to && more(t)).length.toLocaleString('en-US');
  const isUrgent = (t: Record<string, string>) => t.priority === 'urgent';
  // The periods count from the data's today, 2026-09-30 (M66).
  const LAST_30 = ['2026-09-01', '2026-09-30'], LAST_MONTH = ['2026-08-01', '2026-08-31'], LAST_QUARTER = ['2026-04-01', '2026-06-30'];
  const IN_ORDER = ['Low', 'Normal', 'High', 'Urgent'];
  await withFreshCanvas(page, 'E2E mech M144 Tickets that came in', async (canvasId) => {
    const [since, from] = await addDashboardFilters(page, [
      { label: 'Since', asks: 'moment', column: 'dash_demo.support_tickets.opened_ts' },
      { label: 'Period', column: 'dash_demo.support_tickets.opened_ts', startsWith: 'last_30_days' },
    ]);
    const kpi = await lNumber(page, 'support_tickets', 'COUNT', '*');
    const number = cViz(page, kpi), bar = page.locator('#formReportParameters');

    // + a new number about the tickets follows both filters: the last 30 days to begin with. − No hour is picked, and none is asked for.
    await expect(number, 'the last 30 days').toHaveText(cameIn(LAST_30[0], LAST_30[1]), { timeout: 30_000 });
    for (const [period, days] of [['last_month', LAST_MONTH], ['last_quarter', LAST_QUARTER], ['last_30_days', LAST_30]] as const) {
      await bar.locator(`#${from}_preset`).selectOption(period);
      await expect(number, period).toHaveText(cameIn(days[0], days[1]), { timeout: 30_000 });
    }

    // + since yesterday at noon, and since today at half past twelve. The box emptied: the whole period again.
    for (const hour of ['2026-09-29T12:00', '2026-09-30T12:30', '']) {
      await bar.locator(`#${since}`).fill(hour);
      await bar.locator(`#${since}`).press('Enter');
      await expect(number, `since ${hour}`).toHaveText(cameIn(LAST_30[0], LAST_30[1], (t) => t.opened_ts >= hour.replace('T', ' ')), { timeout: 30_000 });
    }

    // The priorities to pick from, in the order they have for people: the query says it.
    await addUIElement(page, 'slicer');
    const slicer = await getLastWidgetId(page);
    await runSqlQuery(page, "SELECT priority FROM dash_demo.support_tickets GROUP BY priority ORDER BY MIN(CASE priority WHEN 'low' THEN 1 WHEN 'normal' THEN 2 WHEN 'high' THEN 3 ELSE 4 END)");
    await openDisplayTab(page);
    const priorities = page.locator('[id^="slicerValue-"]');
    // − by the alphabet High comes before Low. + As the data comes they stand from low to urgent.
    await expect(priorities, 'by the alphabet').toHaveText([...IN_ORDER].sort(), { timeout: 30_000 });
    await (await reach(page, '#selectSlicerSort')).selectOption('none');
    await expect(priorities, 'as the data comes').toHaveText(IN_ORDER, { timeout: 15_000 });
    await pClick(page, slicer, 'urgent');
    await expect(number, 'the urgent ones').toHaveText(cameIn(LAST_30[0], LAST_30[1], isUrgent), { timeout: 30_000 });

    // + another day it begins with the last 30 days again, and whoever asks for the urgent ones of the last quarter gets them.
    await kLater(page, canvasId, async (where, { at }) => {
      await expect(at, where).toHaveText(cameIn(LAST_30[0], LAST_30[1]), { timeout: 30_000 });
      await expect(priorities, where).toHaveText(IN_ORDER);
      const filters = where === 'published' ? page.locator('#parameterBarContainer') : bar;
      await filters.locator(`#${from}_preset`).selectOption('last_quarter');
      if (where === 'published') await reloadDashboard(filters);
      await expect(at, `${where}, the last quarter`).toHaveText(cameIn(LAST_QUARTER[0], LAST_QUARTER[1]), { timeout: 30_000 });
      await priorities.last().click();
      await expect(at, `${where}, the urgent ones`).toHaveText(cameIn(LAST_QUARTER[0], LAST_QUARTER[1], isUrgent), { timeout: 30_000 });
    });
  });
});

});
