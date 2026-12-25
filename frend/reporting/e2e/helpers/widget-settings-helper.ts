// ═══════════════════════════════════════════════════════════════════════════════
// widget-settings-helper.ts
// The settings of a widget on the Display tab of the panel, set as a person sets them: look at what is there, and change only what is not
// right yet. Nobody goes back to the Data tab for it: whoever needs that tab next opens it.
//
// THE PANEL ASKS ONLY WHERE THERE IS SOMETHING TO DECIDE. With one date in the data there is no list of dates. Then the Canvas has
// chosen by itself, and what it chose is looked up in the canvas it saves: another column than the wanted one is a failure, not a list
// that is missing.
// ═══════════════════════════════════════════════════════════════════════════════

import type { Locator, Page } from '@playwright/test';

import { enterTextIntoEditor, openDisplayTab, reach, savedWidget, type WidgetType } from './explore-data-test-helper';

// ── One control ───────────────────────────────────────────────────────────────

/** Chooses in a list of the panel. A value that is not there is a failure that says what the list does offer. */
export async function pickOption(select: Locator, value: string): Promise<void> {
  await select.waitFor({ state: 'visible', timeout: 10_000 });
  if ((await select.inputValue()) === value) return;
  try {
    await select.selectOption(value, { timeout: 10_000 });
  } catch (e) {
    const offered = await select.locator('option').evaluateAll((options) => options.map((o) => (o as HTMLOptionElement).value)).catch(() => [] as string[]);
    throw new Error(`cannot pick '${value}' in ${select}: it offers [${offered.join(', ')}]\n${(e as Error).message}`);
  }
}

/** Types into a box of the panel, over what is there. Enter ends it, as leaving the box does. */
async function type(box: Locator, text: string): Promise<void> {
  if ((await box.inputValue()) === text) return;
  await box.fill(text);
  await box.press('Enter');
}

/** Presses one of the buttons of a choice, unless it is the one that is pressed. */
async function press(button: Locator): Promise<void> {
  if ((await button.getAttribute('aria-pressed')) !== 'true') await button.click();
}

/** Where a setting is kept in a saved widget: `dslConfig.data.labelField`. */
const at = (config: unknown, path: string): unknown => path.split('.').reduce<any>((block, key) => block?.[key], config);

/**
 * A column in one of the lists of the panel. Where the data leaves no choice there is no list, and the one the Canvas took by itself has to be
 * this one: it is read where the saved widget keeps it.
 */
async function pickColumn(page: Page, list: string, column: string, keptAt: string): Promise<void> {
  const select = page.locator(list);
  let taken: unknown;
  for (const end = Date.now() + 15_000; Date.now() < end; await page.waitForTimeout(400)) {
    if (await select.isVisible()) return pickOption(select, column);
    taken = at((await savedWidget(page))?.displayConfig, keptAt);
    if (taken === column) return;
  }
  throw new Error(`the panel has no list ${list} to pick '${column}' in, and the Canvas took '${String(taken)}' by itself`);
}

// ── How numbers are written ───────────────────────────────────────────────────

/** How a widget or a column writes its numbers, as `displayConfig`, `dslConfig` and `columnSettings` all keep it. */
export interface NumberFormat { format?: string; currency?: string; decimals?: number; compact?: boolean }

/**
 * A currency, decimals or short numbers named here are this widget's own. What all of them share is said once, with `setDashboardSettings`.
 * `name` is the one in the ids of the controls: `Value`, `Gauge`, `Progress`, `Trend`, `Chart`, `Map`, `Sankey`, `Column`. What is not named stays as it is.
 */
export async function setNumberFormat(page: Page, name: string, { format, currency, decimals, compact }: NumberFormat): Promise<void> {
  if (format !== undefined) await pickOption(await reach(page, `#select${name}Format`), format);
  if (currency !== undefined) await pickOption(await reach(page, `#select${name}Currency`), currency);
  if (decimals !== undefined) await type(await reach(page, `#input${name}Decimals`), String(decimals));
  if (compact !== undefined) await (await reach(page, `#chk${name}Compact`)).setChecked(compact);
}

/** What the whole dashboard has, in the words of `DashboardSettings`: every widget follows it that has no value of its own. */
export interface DashboardValues {
  currency?: string;
  decimals?: number;
  compact?: boolean;
  /** How numbers and dates are written: `de-DE`; '' is as each reader's browser writes them. */
  locale?: string;
  palette?: string;
  autoRefreshMinutes?: number;
}

/** Says something once for the whole dashboard, in the settings behind the gear of the toolbar. */
export async function setDashboardSettings(page: Page, values: DashboardValues, captureBeforeClose?: () => Promise<void>): Promise<void> {
  await page.locator('#btnDashboardSettings').click();
  await page.locator('#dashboardSettings').waitFor({ state: 'visible', timeout: 10_000 });
  if (values.currency !== undefined) await pickOption(page.locator('#selectDashboardCurrency'), values.currency);
  if (values.decimals !== undefined) await type(page.locator('#inputDashboardDecimals'), String(values.decimals));
  if (values.compact !== undefined) await page.locator('#chkDashboardCompact').setChecked(values.compact);
  if (values.locale !== undefined) await pickOption(page.locator('#selectDashboardLocale'), values.locale);
  if (values.palette !== undefined) await press(page.locator(`#btnDashboardPalette-${values.palette}`));
  if (values.autoRefreshMinutes !== undefined) await type(page.locator('#inputAutoRefresh'), String(values.autoRefreshMinutes));
  await captureBeforeClose?.();
  await page.locator('#btnCloseDashboardSettings').click();
  await page.locator('#dashboardSettings').waitFor({ state: 'hidden', timeout: 5_000 });
}

/** A number on the scale of the widget: a percentage is typed as it is read, 80 for 0.8. An empty box shows in gray what is in force already. */
async function typeAmount(page: Page, box: string, amount: number, widget: 'Gauge' | 'Progress' | 'Chart'): Promise<void> {
  const input = await reach(page, box);
  const isPercent = (await page.locator(`#select${widget}Format`).inputValue().catch(() => '')) === 'percent';
  const text = String(isPercent ? Number((amount * 100).toPrecision(12)) : amount);
  const inForce = (await input.inputValue()) || ((await input.getAttribute('placeholder')) ?? '').replace(/,/g, '');
  if (inForce !== text) await type(input, text);
}

// ── What stands over a widget ─────────────────────────────────────────────────

/** The title over a widget. One that says the same already, because the data gave it, is left alone. */
export async function setWidgetTitle(page: Page, title: string): Promise<void> {
  await openDisplayTab(page);
  const box = page.locator('#inputWidgetTitle');
  await box.waitFor({ state: 'visible', timeout: 10_000 });
  if (((await box.inputValue()) || (await box.getAttribute('placeholder'))) !== title) await box.fill(title);
}

export async function setWidgetSubtitle(page: Page, subtitle: string): Promise<void> {
  await openDisplayTab(page);
  await type(await reach(page, '#inputWidgetSubtitle'), subtitle);
}

// ── A tile with one number ────────────────────────────────────────────────────

export interface ValueSettings extends NumberFormat { field?: string }

export async function setValueField(page: Page, field: string): Promise<void> {
  await openPanelOf(page, 'value');
  await pickColumn(page, '#selectValueField', field, 'field');
}

/** How the number of a value tile is written. */
export async function setValueFormat(page: Page, format: string | NumberFormat): Promise<void> {
  await openPanelOf(page, 'value');
  await setNumberFormat(page, 'Value', typeof format === 'string' ? { format } : format);
}

export interface TrendSettings extends NumberFormat {
  value?: string;
  date?: string;
  /** More of it is worse: a rise is red. */
  higherIsWorse?: boolean;
}

export async function setTrendConfig(page: Page, trend: TrendSettings): Promise<void> {
  await openPanelOf(page, 'trend');
  if (trend.value !== undefined) await pickColumn(page, '#selectTrendValue', trend.value, 'field');
  if (trend.date !== undefined) await pickColumn(page, '#selectTrendDate', trend.date, 'dateField');
  await setNumberFormat(page, 'Trend', trend);
  if (trend.higherIsWorse !== undefined) await page.locator('#chkTrendHigherIsWorse').setChecked(trend.higherIsWorse);
}

export interface ProgressSettings extends NumberFormat { field?: string; goal?: number }

export async function setProgressConfig(page: Page, progress: ProgressSettings): Promise<void> {
  await openPanelOf(page, 'progress');
  if (progress.field !== undefined) await pickColumn(page, '#selectProgressField', progress.field, 'field');
  await setNumberFormat(page, 'Progress', progress);
  if (progress.goal !== undefined) await typeAmount(page, '#inputProgressGoal', progress.goal, 'Progress');
}

export async function setProgressGoal(page: Page, goal: number): Promise<void> {
  await setProgressConfig(page, { goal });
}

export async function setGaugeField(page: Page, field: string): Promise<void> {
  await openPanelOf(page, 'gauge');
  await pickColumn(page, '#selectGaugeField', field, 'field');
}

export interface GaugeSettings extends NumberFormat {
  field?: string;
  min?: number;
  max?: number;
  /** More of it is worse: the colors of the ranges go the other way round, red for a high value. */
  higherIsWorse?: boolean;
  /** Where the colored ranges end, all but the last one, which goes to the end of the scale: one number for two ranges, two for three. */
  bands?: number[];
}

export async function setGaugeConfig(page: Page, gauge: GaugeSettings): Promise<void> {
  if (gauge.field !== undefined) await setGaugeField(page, gauge.field);
  await openPanelOf(page, 'gauge');
  await setNumberFormat(page, 'Gauge', gauge);
  if (gauge.min !== undefined) await typeAmount(page, '#inputGaugeMin', gauge.min, 'Gauge');
  if (gauge.max !== undefined) await typeAmount(page, '#inputGaugeMax', gauge.max, 'Gauge');
  if (gauge.bands !== undefined) {
    await press(page.locator(`#btnGaugeBands-${gauge.bands.length + 1}`));
    for (const [i, end] of gauge.bands.entries()) await typeAmount(page, `#inputGaugeBand-${i}`, end, 'Gauge');
  }
  if (gauge.higherIsWorse !== undefined) await page.locator('#chkGaugeHigherIsWorse').setChecked(gauge.higherIsWorse);
}

// ── A chart ───────────────────────────────────────────────────────────────────

/** One of the numbers a chart draws. */
export interface ChartNumber {
  field: string;
  /** Its name, where it is not called as its column. */
  name?: string;
  drawnAs?: 'bar' | 'line';
  /** It goes by the axis on the right. */
  onRight?: boolean;
}

/** A chart as its reader sees it. What is not named stays as the Canvas picks it from the data. */
export interface ChartSettings extends NumberFormat {
  type?: string;
  /** What stands along the axis, in the slices or in the steps. */
  x?: string;
  /** The column that gives the colors; null for none. */
  colors?: string | null;
  numbers?: ChartNumber[];
  bubbleSize?: string;
  /** '' as in the data. */
  order?: 'largest' | 'smallest' | 'name' | '';
  top?: number;
  /** The rest of a chart cut at the top, together as one more. */
  others?: boolean;
  stacked?: 'off' | 'on' | 'percent';
  /** What is written on the drawing. */
  written?: 'percent' | 'number' | 'both' | 'none';
  palette?: string;
  /** What stands under and beside the drawing. */
  xTitle?: string;
  yTitle?: string;
  axisMin?: number;
  axisMax?: number;
  goal?: number;
  goalFrom?: string;
  /** A bar for the total at the end of a waterfall. */
  total?: boolean;
  trendLine?: boolean;
  legend?: 'auto' | 'top' | 'right' | 'bottom' | 'none';
  clicksFilter?: boolean;
}

export async function setChartType(page: Page, kind: string): Promise<void> {
  await openPanelOf(page, 'chart');
  const button = page.locator(`#btnChartType-${kind}`);
  await button.waitFor({ state: 'visible', timeout: 10_000 });
  await press(button);
}

/** What a chart is drawn from: the column along the axis, and one number without colors. */
export async function setChartAxes(page: Page, { x, y }: { x?: string; y?: string }): Promise<void> {
  await setChart(page, { x, colors: x === undefined ? undefined : null, numbers: y === undefined ? undefined : [{ field: y }] });
}

export async function setChart(page: Page, chart: ChartSettings): Promise<void> {
  if (chart.type !== undefined) await setChartType(page, chart.type);
  await openPanelOf(page, 'chart');
  if (chart.colors === null) {
    const colors = page.locator('#selectChartXAxis-1');
    if (await colors.isVisible() && (await colors.inputValue()) !== '') await pickOption(colors, '');
  }
  if (chart.x !== undefined) await pickColumn(page, '#selectChartXAxis-0', chart.x, 'dslConfig.data.labelField');
  if (chart.colors) await pickColumn(page, '#selectChartXAxis-1', chart.colors, 'dslConfig.data.seriesField');
  if (chart.numbers) await setChartNumbers(page, chart.numbers);
  if (chart.bubbleSize !== undefined) await pickColumn(page, '#selectChartBubbleSize', chart.bubbleSize, 'dslConfig.bubbleSizeField');

  if (chart.order !== undefined) await pickOption(page.locator('#selectChartOrder'), chart.order);
  if (chart.top !== undefined) {
    const box = page.locator('#inputChartTopN');
    // The box shows in gray the top the Canvas has cut the chart at by itself.
    if ((await box.getAttribute('placeholder')) !== String(chart.top)) await type(box, String(chart.top));
  }
  if (chart.others !== undefined) await (await reach(page, '#chkChartOthers')).setChecked(chart.others);
  if (chart.stacked !== undefined) await press(await reach(page, `#btnChartStacked-${chart.stacked}`));
  await setNumberFormat(page, 'Chart', chart);
  if (chart.palette !== undefined) await press(await reach(page, `#btnChartPalette-${chart.palette}`));
  if (chart.written !== undefined) {
    const buttons = page.locator(`#btnChartLabels-${chart.written}`);
    if (await buttons.isVisible()) await press(buttons);
    else await page.locator('#chkChartLabels').setChecked(chart.written !== 'none');
  }
  for (const [i, { name }] of (chart.numbers ?? []).entries()) if (name !== undefined) await type(await reach(page, `#inputChartSeriesLabel-${i}`), name);
  if (chart.xTitle !== undefined) await type(await reach(page, '#inputChartXTitle'), chart.xTitle);
  if (chart.yTitle !== undefined) await type(await reach(page, '#inputChartYTitle'), chart.yTitle);
  if (chart.axisMin !== undefined) await type(await reach(page, '#inputChartAxisMin'), String(chart.axisMin));
  if (chart.axisMax !== undefined) await type(await reach(page, '#inputChartAxisMax'), String(chart.axisMax));
  if (chart.goalFrom !== undefined) await pickOption(await reach(page, '#selectChartGoalField'), chart.goalFrom);
  if (chart.goal !== undefined) await typeAmount(page, '#inputChartGoal', chart.goal, 'Chart');
  if (chart.total !== undefined) await (await reach(page, '#chkChartTotal')).setChecked(chart.total);
  if (chart.trendLine !== undefined) await (await reach(page, '#chkChartTrend')).setChecked(chart.trendLine);
  if (chart.legend !== undefined) await pickOption(await reach(page, '#selectChartLegend'), chart.legend);
  if (chart.clicksFilter !== undefined) await (await reach(page, '#chkChartClicksFilter')).setChecked(chart.clicksFilter);
}

/** The numbers of a chart, in this order: the ones that are too many are taken out, the ones that are missing added. */
async function setChartNumbers(page: Page, numbers: ChartNumber[]): Promise<void> {
  const taken = page.locator('[id^="btnRemoveChartYAxis-"]');
  // One that is drawn and not wanted goes, as long as there are more than the wanted ones.
  while ((await taken.count()) > numbers.length) {
    const drawn = await page.locator('select[id^="selectChartYAxis-"]').evaluateAll((lists) => lists.map((l) => (l as HTMLSelectElement).value));
    const unwanted = drawn.findIndex((field) => !numbers.some((n) => n.field === field));
    await page.locator(`#btnRemoveChartYAxis-${unwanted < 0 ? drawn.length - 1 : unwanted}`).click();
  }
  for (const [i, number] of numbers.entries()) {
    // The first number is always there, and the others stand under it.
    if (i > 0 && !(await page.locator(`#selectChartYAxis-${i}`).isVisible())) await page.locator('#btnAddChartYAxis').click();
    await pickColumn(page, `#selectChartYAxis-${i}`, number.field, `dslConfig.data.datasets.${i}.field`);
  }
  for (const [i, { drawnAs, onRight }] of numbers.entries()) {
    if (drawnAs !== undefined) await press(page.locator(`#btnChartSeriesType-${i}-${drawnAs}`));
    if (i > 0 && onRight !== undefined) {
      const right = page.locator(`#chkChartSeriesRightAxis-${i}`);
      // Numbers that stand on each other have one axis, and are not asked for another.
      if (onRight || (await right.isVisible())) await right.setChecked(onRight);
    }
  }
}

/** Clicks on a chart, a table or a map select what they point at, the way a slicer does. It waits under "More options". */
export async function setClicksFilter(page: Page, widget: 'chart' | 'table' | 'map', on: boolean): Promise<void> {
  await openDisplayTab(page);
  await (await reach(page, { chart: '#chkChartClicksFilter', table: '#chkTableClicksFilter', map: '#chkMapClicksFilter' }[widget])).setChecked(on);
}

// ── A map and a flow ──────────────────────────────────────────────────────────

export interface MapSettings extends NumberFormat {
  type?: 'region' | 'pin' | 'grid';
  /** Which map, where the values are names of countries and of states both: CA, DE and IN are. */
  region?: string;
  regionField?: string;
  field?: string;
  latitudeField?: string;
  longitudeField?: string;
}

export async function setMapConfig(page: Page, map: MapSettings): Promise<void> {
  await openPanelOf(page, 'map');
  if (map.type !== undefined) {
    const kind = page.locator(`#btnMapType-${map.type}`);
    // Data with one kind of place has one kind of map.
    if (await kind.isVisible()) await press(kind);
    else await pickColumn(page, '#btnMapType', map.type, 'mapType');
  }
  if (map.regionField !== undefined) await pickColumn(page, '#selectMapDimension', map.regionField, 'regionField');
  if (map.latitudeField !== undefined) await pickColumn(page, '#selectMapLatField', map.latitudeField, 'latitudeField');
  if (map.longitudeField !== undefined) await pickColumn(page, '#selectMapLonField', map.longitudeField, 'longitudeField');
  if (map.field !== undefined) await pickColumn(page, '#selectMapMetric', map.field, 'field');
  await setNumberFormat(page, 'Map', map);
  if (map.region !== undefined) await pickRegion(page, map.region);
}

/** The list of maps is under "More options", and only there where the places leave it open. */
async function pickRegion(page: Page, region: string): Promise<void> {
  if ((at((await savedWidget(page))?.displayConfig, 'region')) === region) return;
  await openMoreOptionsIfThere(page);
  await pickColumn(page, '#selectMapRegion', region, 'region');
}

async function openMoreOptionsIfThere(page: Page): Promise<void> {
  const more = page.locator('#btnMoreOptions');
  if ((await more.isVisible()) && !(await page.locator('#moreOptions').evaluate((e) => (e as HTMLDetailsElement).open))) await more.click();
}

/** A flow: where it comes from, where it goes and how much it is. */
export interface SankeySettings extends NumberFormat { source?: string; target?: string; value?: string }

export async function setSankeyConfig(page: Page, flow: SankeySettings): Promise<void> {
  await openPanelOf(page, 'sankey');
  if (flow.source !== undefined) await pickColumn(page, '#selectSankeySource', flow.source, 'sourceField');
  if (flow.target !== undefined) await pickColumn(page, '#selectSankeyTarget', flow.target, 'targetField');
  if (flow.value !== undefined) await pickColumn(page, '#selectSankeyValue', flow.value, 'field');
  await setNumberFormat(page, 'Sankey', flow);
}

// ── A table, a record and their columns ───────────────────────────────────────

export interface TableSettings {
  currency?: string;
  /** `'all'`: every row, without pages. */
  pageSize?: number | 'all';
  /** '' follows the dashboard; `light`, `midnight`, `simple`, `modern`. */
  theme?: string;
  totals?: boolean;
  search?: boolean;
}

export async function setTabulatorOptions(page: Page, table: TableSettings): Promise<void> {
  await openPanelOf(page, 'tabulator');
  if (table.currency !== undefined) await pickOption(await reach(page, '#selectTableCurrency'), table.currency);
  if (table.totals !== undefined) await page.locator('#chkTableTotals').setChecked(table.totals);
  if (table.pageSize !== undefined) await type(await reach(page, '#inputTabulatorPageSize'), table.pageSize === 'all' ? '' : String(table.pageSize));
  if (table.search !== undefined) await (await reach(page, '#chkTableSearch')).setChecked(table.search);
  if (table.theme !== undefined) await pickOption(await reach(page, '#selectTabulatorTheme'), table.theme);
}

/** Hides columns of what a widget's own SQL or script answers, with the eye beside each. (A list of rows chooses its columns on the Data tab.) */
export async function hideColumns(page: Page, columns: string[]): Promise<void> {
  await openDisplayTab(page);
  for (const column of columns) {
    const eye = page.locator(`[id="btnToggleColumn-${column}"]`);
    await eye.waitFor({ state: 'visible', timeout: 15_000 });
    if ((await eye.getAttribute('aria-pressed')) === 'true') await eye.click();
  }
}

/**
 * Opens the settings of one column with the button on its name: a table's header and a record's key have the same one. They take the place
 * of the widget's own in the panel, until `closeColumnSettings`.
 */
export async function openColumnSettings(page: Page, widgetId: string, field: string): Promise<void> {
  const button = page.locator(`[id="btnColumnSettings-${widgetId}-${field}"]`);
  await button.waitFor({ state: 'visible', timeout: 15_000 });
  await button.click();
  await page.locator('#panelColumnSettings').waitFor({ state: 'visible', timeout: 5_000 });
}

/** Back from a column's settings to the widget's own. What was set stands already: there is nothing to confirm. */
export async function closeColumnSettings(page: Page): Promise<void> {
  await page.locator('#btnCloseColumnSettings').click();
  await page.locator('#panelColumnSettings').waitFor({ state: 'hidden', timeout: 5_000 });
}

/** The title of a column and how its values are written, from the list of columns on the Display tab. */
export async function setColumn(page: Page, field: string, { title, ...how }: { title?: string } & NumberFormat): Promise<void> {
  await openDisplayTab(page);
  await page.locator(`[id="btnEditColumn-${field}"]`).click();
  await page.locator('#panelColumnSettings').waitFor({ state: 'visible', timeout: 5_000 });
  const box = page.locator('#txtColumnTitle');
  if (title !== undefined && ((await box.inputValue()) || (await box.getAttribute('placeholder'))) !== title) await box.fill(title);
  await setNumberFormat(page, 'Column', how);
  await closeColumnSettings(page);
}

// ── A pivot ───────────────────────────────────────────────────────────────────

export type PivotZone = 'rows' | 'cols' | 'vals';

export interface PivotSettings {
  /** Which fields stand in the rows, across the top and in the cells; all three, or none to leave them as the Canvas laid them out. */
  rows?: string[];
  cols?: string[];
  values?: string[];
  /** How its cells are summed up. */
  aggregation?: string;
  currency?: string;
  /** What a cell of the heat map is compared with; null for no colors. */
  heat?: 'heatmap' | 'rowHeatmap' | 'columnHeatmap' | null;
  rowTotals?: boolean;
  colTotals?: boolean;
  subtotals?: boolean;
  rowOrder?: string;
  colOrder?: string;
  fieldList?: boolean;
}

export async function setPivot(page: Page, pivot: PivotSettings): Promise<void> {
  await openPanelOf(page, 'pivot');
  const { rows, cols, values } = pivot;
  if (rows && cols && values) await layPivotOut(page, { rows, cols, vals: values });
  else if (rows || cols || values) throw new Error('A pivot is laid out by its rows, its columns and its values together.');
  if (pivot.currency !== undefined) await pickOption(await reach(page, '#selectPivotCurrency'), pivot.currency);
  if (pivot.aggregation !== undefined) await pickOption(page.locator('#selectPivotAggregation'), pivot.aggregation);
  if (pivot.heat !== undefined) await page.locator('#chkPivotHeatmap').setChecked(pivot.heat !== null);
  if (pivot.rowTotals !== undefined) await page.locator('#chkPivotRowTotals').setChecked(pivot.rowTotals);
  if (pivot.colTotals !== undefined) await page.locator('#chkPivotColTotals').setChecked(pivot.colTotals);
  if (pivot.subtotals !== undefined) await (await reach(page, '#chkPivotSubtotals')).setChecked(pivot.subtotals);
  if (pivot.rowOrder !== undefined) await pickOption(await reach(page, '#selectPivotRowOrder'), pivot.rowOrder);
  if (pivot.colOrder !== undefined) await pickOption(await reach(page, '#selectPivotColOrder'), pivot.colOrder);
  if (pivot.heat) await press(await reach(page, `#btnPivotHeat-${pivot.heat}`));
  if (pivot.fieldList !== undefined) await (await reach(page, '#chkPivotFieldList')).setChecked(pivot.fieldList);
}

/** The fields that stand in one list of the pivot. */
const fieldsIn = (page: Page, zone: PivotZone): Promise<string[]> =>
  page.locator(`[id="pivotZone-${zone}"] [id^="btnRemovePivotField-"]`).evaluateAll((buttons) => buttons.map((b) => b.id.slice('btnRemovePivotField-'.length)));

/**
 * From how the Canvas laid the pivot out to how it is wanted, in the fewest moves: rows and columns the wrong way round are swapped with one
 * click, a field in the wrong list is dragged to its own, one that is not wanted is taken out, one that is missing is added.
 */
async function layPivotOut(page: Page, wanted: Record<PivotZone, string[]>): Promise<void> {
  const same = (a: string[], b: string[]) => a.join('\n') === b.join('\n');
  const [rows, cols] = [await fieldsIn(page, 'rows'), await fieldsIn(page, 'cols')];
  if (rows.length + cols.length > 0 && same(rows, wanted.cols) && same(cols, wanted.rows) && !same(rows, cols)) await page.locator('#btnSwapPivotAxes').click();
  const all = [...wanted.rows, ...wanted.cols, ...wanted.vals];
  for (const zone of ['rows', 'cols', 'vals'] as const) {
    for (const field of await fieldsIn(page, zone)) if (!all.includes(field)) await page.locator(`[id="btnRemovePivotField-${field}"]`).click();
  }
  for (const zone of ['rows', 'cols', 'vals'] as const) {
    for (const field of wanted[zone]) {
      if ((await fieldsIn(page, zone)).includes(field)) continue;
      if (await page.locator(`[id="btnDragPivotField-${field}"]`).isVisible()) await dragPivotChip(page, field, zone);
      else await addPivotField(page, field, zone);
    }
    // A field comes last in the list it is dragged or added to: one that stands before its time goes to the end.
    for (const [i, field] of wanted[zone].entries()) if ((await fieldsIn(page, zone))[i] !== field) await toTheEnd(page, zone, wanted[zone].slice(i));
  }
}

async function toTheEnd(page: Page, zone: PivotZone, fields: string[]): Promise<void> {
  for (const field of fields) {
    await page.locator(`[id="btnRemovePivotField-${field}"]`).click();
    await addPivotField(page, field, zone);
  }
}

/** Puts a field that is not in the pivot into one of its lists, with "+ Add a field". */
export async function addPivotField(page: Page, field: string, zone: PivotZone): Promise<void> {
  await page.locator(`#btnAddPivotField-${zone}`).click();
  await page.locator(`[id="btnPickPivotField-${field}"]`).click();
  await page.locator(`[id="pivotZone-${zone}"] [id="btnDragPivotField-${field}"]`).waitFor({ state: 'visible', timeout: 10_000 });
}

/** Drags a field of the pivot into one of its lists with the mouse. It becomes the last one of the list it is let go in. */
export async function dragPivotChip(page: Page, field: string, zone: PivotZone): Promise<void> {
  const chip = page.locator(`[id="btnDragPivotField-${field}"]`);
  const target = page.locator(`[id="pivotZone-${zone}"]`);
  await chip.waitFor({ state: 'visible', timeout: 10_000 });
  await target.scrollIntoViewIfNeeded();
  await chip.scrollIntoViewIfNeeded();
  const from = await chip.boundingBox();
  if (!from) throw new Error(`cannot drag ${field} to ${zone}: the field has no box`);
  const height = page.viewportSize()?.height ?? Infinity;
  if (from.y < 0 || from.y + from.height > height) throw new Error(`cannot drag ${field} to ${zone}: the field is off screen (y ${from.y}, window ${height})`);
  // dnd-kit's pointer sensor needs a real press, a few moves and a release.
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 + 8, from.y + from.height / 2 + 8, { steps: 4 });
  // dnd-kit scrolls the panel while the pointer is near one of its edges, so the list may have moved under the pointer on the
  // way: the release follows the list to where it stands still.
  let stood: { x: number; y: number; width: number; height: number } | null = null;
  for (let i = 0; i < 6; i++) {
    const now = await target.boundingBox();
    if (!now || now.y < 0 || now.y + now.height > height) {
      await page.mouse.up();
      throw new Error(`cannot drag ${field} to ${zone}: the list is off screen (y ${now?.y}, window ${height})`);
    }
    if (stood && Math.abs(now.x - stood.x) < 1 && Math.abs(now.y - stood.y) < 1 && Math.abs(now.height - stood.height) < 1) break;
    stood = now;
    await page.mouse.move(stood.x + stood.width / 2, stood.y + stood.height - 5, { steps: i === 0 ? 12 : 3 });
    await page.waitForTimeout(100);
  }
  await page.mouse.up();
}

// ── The code of a widget ──────────────────────────────────────────────────────

/** Opens the code view of the selected widget, unless it is open, with the widget's own code in it. */
export async function openDslEditor(page: Page): Promise<void> {
  await openDisplayTab(page);
  const editor = page.locator('#dslEditorContainer');
  const toggle = page.locator('#btnDslToggle');
  await toggle.waitFor({ state: 'visible', timeout: 15_000 });
  if (!(await editor.isVisible())) await toggle.click();
  await editor.waitFor({ state: 'visible', timeout: 5_000 });
  // The code comes from the server a moment after the editor opens.
  await page.waitForFunction(() => (document.querySelector('#dslEditorContainer .cm-content')?.textContent ?? '').trim().length > 0, undefined, { timeout: 10_000 });
}

/** Writes a widget's code over what is there, for what the panel leaves to code. It is taken while it is typed; code that is wrong is a failure here. */
export async function setWidgetDsl(page: Page, dsl: string): Promise<void> {
  await openDslEditor(page);
  await page.locator('#dslEditorInput').click();
  await page.keyboard.press('Control+a');
  await enterTextIntoEditor(page, dsl);
  await page.waitForTimeout(1_500);
  const wrong = page.locator('#dslSyncError');
  if (await wrong.isVisible()) throw new Error(`the code is not taken: ${await wrong.textContent()}`);
}

/** The Display tab with the settings of this type, once the data is there. */
async function openPanelOf(page: Page, widget: WidgetType): Promise<void> {
  await openDisplayTab(page);
  await page.locator(`#configPanel-${widget}`).waitFor({ state: 'visible', timeout: 15_000 });
}
