/**
 * A chart as Chart.js draws it, built from its settings (the chart's DSL) and the rows of its query. The Canvas and a published
 * page hand `<rb-chart>` the same two, so what stands here is what both show: the order and the number of bars, the colors, the
 * light grid, the legend, the goal.
 *
 * What the author wrote under `options` is Chart.js's own and stands over every choice made here.
 *
 * Pure, so `npm test` asks it directly - see chart-build.test.ts.
 */
import { boxPlotFromDrawn, boxTooltipLines } from './box-plot.ts';
import { applyBubbleRoom, applyDateLabels, applyShareStackMax, inPageColors } from './chart-axes.ts';
import { colorAt, seenThrough } from './chart-colors.ts';
import { applyGoal, isGoal } from './chart-goal.ts';
import { legendShown, readableLegend } from './chart-legend.ts';
import { applyNumberFormat } from './chart-number-format.ts';
import { isSlices } from './chart-parts.ts';
import { asPoints, isTrendLine } from './chart-points.ts';
import { chartRows, OTHER_COLOR, type DataSettings, type DrawnRows } from './chart-rows.ts';
import { asFunnel, asWaterfall } from './chart-steps.ts';
import type { PageColors } from './color-under.ts';
import { nameForReader } from './column-titles.ts';
import { numberFormatOf } from './number-settings.ts';
import { writeNumber, writtenLike, type DashboardNumbers, type NumberFormat } from './number-format.ts';
import { applyStackPercent, STACK_PERCENT_KEY } from './stack-percent.ts';
import { VALUE_LABELS_PLUGIN_ID, type LabelText } from './value-labels.ts';

type Dict = Record<string, any>;

export interface ChartSettings extends DataSettings, NumberFormat {
  /** Chart.js's own options. */
  options?: Dict;
  palette?: string;
  /** Bars or areas on top of each other, or each of them as a share of its whole. An area chart is stacked unless this is false. */
  stacked?: boolean | 'percent';
  /** Every number written on its bar or slice, and every name on its point. A pie has its shares there, a waterfall its numbers and
   *  a funnel both, unless this says something else. */
  valueLabels?: boolean | LabelText;
  goal?: number;
  goalLabel?: string;
  /** The bar at the end of a waterfall where all its steps end: its name, or false for none. */
  total?: boolean | string;
  /** The straight line through the points of a scatter or a bubble chart. */
  trendLine?: boolean;
}

/** What a chart takes from the page it is on. */
export interface ChartHost extends PageColors {
  colors: readonly string[];
  /** The box has a height of its own, and the chart takes it. */
  fills?: boolean;
  /** Much wider than high: there is room beside the chart. */
  isWide?: boolean;
  /** False while a person is changing the chart: it is there at once. */
  animates?: boolean;
  plugins?: any[];
  /** What the dashboard says for all its numbers. */
  dashboard?: DashboardNumbers;
  /** Chart.js's own way to make the items of a legend, for a type of chart. */
  legendItems?: (type: string) => ((chart: any) => any[]) | undefined;
}

/** The rows of a query, or data somebody has already drawn. */
export type ChartGiven = { rows: Record<string, unknown>[] } | { labels?: unknown[]; datasets?: any[] };

const POINTS = new Set(['scatter', 'bubble']);
/** A name along one axis and numbers along the other: the whole name answers when one points at it. */
const NAMED = new Set(['bar', 'row', 'line', 'area', 'combo']);
/** Drawn as a line with a paler color in it: one sees the others through it. */
const OUTLINES = new Set(['line', 'radar']);
/** The second axis for numbers, on the right (on top of a row chart). */
export const RIGHT_AXIS = 'y1';
/** With more moments than this the points run into each other: the line alone is easier to read. */
const POINTS_ON_A_LINE = 40;

const isObject = (value: unknown): value is Dict => typeof value === 'object' && value !== null && !Array.isArray(value);

/** `over` on `base`, key by key, neither of them changed. */
export function merged(base: Dict, over: Dict): Dict {
  const out: Dict = { ...base };
  for (const [key, value] of Object.entries(over)) {
    if (value === undefined) continue;
    out[key] = isObject(value) ? merged(isObject(out[key]) ? out[key] : {}, value) : value;
  }
  return out;
}

/** `problem`: why there is nothing to draw, said to whoever looks at the chart. */
export function buildChart(settings: ChartSettings, given: ChartGiven, host: ChartHost): { config: Dict; note?: string; problem?: string } {
  const rows = 'rows' in given ? given.rows : undefined;
  const drawn: DrawnRows = rows ? chartRows(settings, rows)
    : { labels: ((given as DrawnRows).labels ?? []) as string[], datasets: (given as DrawnRows).datasets ?? [] };
  const type = settings.type || drawn.datasets[0]?.type || 'line';
  const own = settings.options ?? {};
  const isRow = type === 'row' || type === 'funnel' || own.indexAxis === 'y';
  const datasets = drawn.datasets.map((ds) => (isRow && ds.yAxisID === RIGHT_AXIS ? { ...ds, yAxisID: undefined, xAxisID: 'x1' } : { ...ds }));

  const options = merged(defaultsOf(type, isRow, datasets, settings, host), own);
  // Slices have no axis, but for the one that goes round under a polar area.
  if (type === 'polarArea') options.scales = { r: options.scales?.r ?? {} };
  else if (isSlices(type)) delete options.scales;
  if (settings.stacked === 'percent') options[STACK_PERCENT_KEY] = true;
  const text = labelsOf(settings, type);
  if (text) options.plugins = { ...options.plugins, [VALUE_LABELS_PLUGIN_ID]: { display: true, text } };

  const data: Dict = { labels: drawn.labels, datasets, rbOtherIndex: drawn.otherIndex, rbLabelField: settings.labelField, ...(drawn.values ? { rbValues: drawn.values } : {}) };
  const config = asKind(type, { data, options }, settings, host, drawn);
  config.plugins = host.plugins ?? [];

  applyStackPercent(config);
  applyNumberFormat(config, numbersOf(settings), host.dashboard);
  if (NAMED.has(type) && settings.stacked !== 'percent') {
    applyGoal(config, { value: settings.goal, values: drawn.goals, label: settings.goalLabel || (settings.goalField && nameForReader(settings.goalField)) }, host.text);
  }
  applyDateLabels(config);
  applyShareStackMax(config);
  applyBubbleRoom(config);
  applyColors(config, type, host);
  applyLegend(config, host);
  return { config, note: drawn.note, problem: drawn.problem ?? (isSlices(type) ? noWhole(drawn, config) : undefined) };
}

/** What is written on the drawing when nobody said: a pie is read by its shares, a funnel has no axis to read a number from, and a
 *  step in the air stands on none. */
const WRITTEN: Record<string, LabelText> = { pie: 'percent', doughnut: 'percent', polarArea: 'percent', funnel: 'both', waterfall: 'number' };
const labelsOf = ({ valueLabels }: ChartSettings, type: string): LabelText | undefined =>
  (valueLabels === true ? 'number' : valueLabels || (valueLabels === false ? undefined : WRITTEN[type]));

/** A pie is a whole cut into its parts: no part is less than nothing, and nothing has no parts. */
function noWhole({ labels }: DrawnRows, config: Dict): string | undefined {
  const [first] = config.data.datasets;
  const values: unknown[] = first?.data ?? [];
  const at = values.findIndex((v) => typeof v === 'number' && v < 0);
  if (at >= 0) return `A pie cannot show a number below zero: ${labels[at]} is ${writeNumber(values[at], numberFormatOf(first))}. A bar chart can.`;
  return values.length > 0 && !values.some((v) => typeof v !== 'number' || v > 0) ? 'There is nothing to share out: every number is 0.' : undefined;
}

const numbersOf = ({ format, currency, decimals, compact }: ChartSettings): NumberFormat => ({ format, currency, decimals, compact });

// ── What a chart is when nobody said otherwise ──────────────────────────────

function defaultsOf(type: string, isRow: boolean, datasets: any[], settings: ChartSettings, host: ChartHost): Dict {
  const options: Dict = { responsive: true, locale: writtenLike(), plugins: {} };
  if (host.fills) options.maintainAspectRatio = false;
  if (host.animates === false) options.animation = false;
  // The slices stand apart by a small gap, on a light page and on a dark one.
  if (isSlices(type)) return { ...options, elements: { arc: { borderWidth: 0 } }, ...(type === 'polarArea' ? {} : { spacing: 2 }) };
  if (type === 'radar') return { ...options, scales: { r: {} } };

  const [names, values] = isRow ? ['y', 'x'] : ['x', 'y'];
  const stacked = settings.stacked ?? (type === 'area' ? true : undefined);
  const isStacked = stacked === undefined ? {} : { stacked: Boolean(stacked) };
  // Room for a number at the end of the longest bar.
  const room = labelsOf(settings, type) && !stacked ? { grace: '8%' } : {};
  options.scales = {
    [names]: { ...isStacked, grid: { display: POINTS.has(type) } },
    // Numbers are read lying flat, and a handful of them is enough. An area is as large as its number only from zero on, as a bar is.
    [values]: { ...isStacked, ...(type === 'area' ? { beginAtZero: true } : {}), ...room, ticks: { maxTicksLimit: 8, ...(isRow ? { maxRotation: 0, autoSkipPadding: 12 } : {}) } },
  };
  const second = isRow ? 'x1' : RIGHT_AXIS;
  const axisOf = (ds: any) => (isRow ? ds.xAxisID : ds.yAxisID) ?? values;
  if (datasets.some((ds) => axisOf(ds) === second)) {
    options.scales[second] = { position: isRow ? 'top' : 'right', grid: { drawOnChartArea: false }, ticks: options.scales[values].ticks };
    // Two axes, two meanings: each says whose numbers it has.
    for (const axis of [values, second]) {
      const on = datasets.map((ds, i) => ({ ds, i })).filter(({ ds }) => axisOf(ds) === axis);
      if (on.length === 0) continue;
      options.scales[axis].title = {
        display: true, text: on.map(({ ds }) => ds.label ?? '').join(', '),
        ...(on.length === 1 ? { color: on[0].ds.borderColor ?? colorAt(host.colors, on[0].i) } : {}),
      };
    }
  }
  if (NAMED.has(type)) options.interaction = { mode: 'index', intersect: false, axis: names };
  options.datasets = { bar: { maxBarThickness: 140 } };
  return options;
}

// ── The kinds Chart.js does not have under their own name ───────────────────

interface Built { data: Dict; options: Dict }

function asKind(type: string, { data, options }: Built, settings: ChartSettings, host: ChartHost, drawn: DrawnRows): Dict {
  const [color] = host.colors;
  switch (type) {
    case 'row': return { type: 'bar', data, options: { ...options, indexAxis: 'y' } };
    case 'area': return { type: 'line', data: { ...data, datasets: asAreas(data.datasets, options) }, options };
    case 'combo': return { type: 'bar', data: { ...data, datasets: asCombo(data.datasets) }, options };
    case 'scatter':
    case 'bubble': return asPoints(type, { data, options }, drawn.points, settings.trendLine === true, numbersOf(settings), host.dashboard);
    case 'boxplot': return asBoxPlot({ data, options });
    case 'waterfall': return asWaterfall({ data, options }, settings.total === false ? false : typeof settings.total === 'string' ? settings.total : 'Total', color);
    case 'funnel': return asFunnel({ data, options }, color);
    default: return { type, data, options };
  }
}

/** Each area from its own line down to the one under it, or to the floor when they are not stacked. */
function asAreas(datasets: any[], options: Dict): any[] {
  const isStacked = options.scales?.y?.stacked !== false;
  return datasets.map((ds, i) => ({ fill: isStacked && i > 0 ? '-1' : 'origin', ...ds }));
}

/** Lines over bars: each series as its author says, else the first one as bars and the others as lines. */
function asCombo(datasets: any[]): any[] {
  return datasets.map((ds, i) => {
    const drawn = ds.type ?? (i === 0 ? 'bar' : 'line');
    return { ...ds, type: drawn, order: drawn === 'bar' ? 2 : 1, fill: false };
  });
}

/** Every value of a name in one box. */
function asBoxPlot({ data, options }: Built): Dict {
  const boxes = boxPlotFromDrawn(data);
  // A box's tooltip, a line a figure (shared/box-plot), unless the configuration writes its own.
  const label = (item: any) => boxTooltipLines(String(item?.dataset?.label ?? ''), item?.parsed,
    item?.formattedValue?.hoveredOutlierIndex ?? -1, (n) => writeNumber(n, numberFormatOf(item?.dataset)));
  return {
    type: 'boxplot',
    data: { labels: boxes.labels, datasets: boxes.datasets.map((ds, i) => ({ ...ds, field: data.datasets?.[i]?.field, borderWidth: 1 })) },
    options: merged({ plugins: { tooltip: { callbacks: { label } } } }, options),
  };
}

// ── Colors ──────────────────────────────────────────────────────────────────

const isNegative = (point: any): boolean => (typeof point === 'number' ? point < 0 : typeof point?.y === 'number' && point.y < 0);

function applyColors(config: Dict, type: string, host: ChartHost): void {
  const { text, grid, colors } = host;
  const datasets: any[] = config.data.datasets;
  const labels: unknown[] = config.data.labels ?? [];
  datasets.forEach((ds, i) => {
    if (isGoal(ds)) return;
    if (isTrendLine(ds)) { ds.borderColor = seenThrough(text, 0.6); return; }
    if (type === 'boxplot') {
      const color = colorAt(colors, i);
      // The median takes the color of the page's text, so it is seen on a light page and on a dark one.
      Object.assign(ds, { backgroundColor: seenThrough(color, 0.4), borderColor: color, outlierBackgroundColor: color, outlierBorderColor: color, medianColor: text }, { ...ds });
      return;
    }
    if (isSlices(config.type)) {
      ds.backgroundColor ??= labels.map((_, at) => (at === config.data.rbOtherIndex ? OTHER_COLOR : colorAt(colors, at)));
      return;
    }
    const color = colorAt(colors, i);
    ds.borderColor ??= color;
    if (POINTS.has(type)) {
      // Points stand on each other where many of them are: one sees through them.
      ds.backgroundColor ??= seenThrough(ds.borderColor, 0.55);
      return;
    }
    if (OUTLINES.has(config.type)) {
      const isStacked = config.options.scales?.y?.stacked === true;
      ds.backgroundColor ??= seenThrough(ds.borderColor, ds.fill ? (isStacked ? 0.55 : 0.2) : 0.25);
    } else {
      ds.backgroundColor ??= color;
    }
    if ((ds.type ?? config.type) === 'line') {
      ds.borderWidth ??= 2;
      if (labels.length > POINTS_ON_A_LINE) ds.pointRadius ??= 0;
      ds.pointHoverRadius ??= 4;
    }
  });

  const options = config.options;
  options.color ??= text;
  options.plugins = { ...options.plugins, title: { color: text, ...options.plugins?.title } };
  const hasNegative = datasets.some((ds) => Array.isArray(ds.data) && ds.data.some(isNegative));
  // Bars go up and down from the zero: it stands out among the lines.
  const line = hasNegative ? (at: any) => (at?.tick?.value === 0 ? seenThrough(text, 0.45) : grid) : grid;
  for (const key of Object.keys(options.scales ?? {})) {
    options.scales = { ...options.scales, [key]: inPageColors(options.scales[key], host, line) };
  }
}

/** A line and a point are named by their own color, not by the paler one in them, and a dashed line by a full box. */
function asNamed(chart: any, item: any): any {
  const ds = chart?.data?.datasets?.[item.datasetIndex];
  const type = ds?.type ?? chart?.config?.type;
  if (!OUTLINES.has(type) && !POINTS.has(type)) return item;
  return { ...item, fillStyle: item.strokeStyle, lineDash: [] };
}
/** In the order of the settings: Chart.js lists what is drawn on top first. */
const inOrder = (a: any, b: any): number => (a.datasetIndex ?? a.index) - (b.datasetIndex ?? b.index);

function applyLegend(config: Dict, host: ChartHost): void {
  const own = config.options.plugins?.legend ?? {};
  const isPie = isSlices(config.type);
  const isShown = legendShown(config.type, config.data.datasets.filter((ds: any) => !isTrendLine(ds)).length, own.display);
  const make = host.legendItems?.(config.type);
  const isSeries = (chart: any) => (item: any) => !isTrendLine(chart?.data?.datasets?.[item.datasetIndex]);
  const items = make && { generateLabels: readableLegend((chart) => make(chart).filter(isSeries(chart)).map((item) => asNamed(chart, item))) };
  config.options.plugins = { ...config.options.plugins, legend: {
    ...(isPie && host.isWide ? { position: 'right' } : {}), ...own, display: isShown,
    labels: { color: host.text, boxWidth: 12, boxHeight: 12, sort: inOrder, ...items, ...own.labels },
  } };
}
