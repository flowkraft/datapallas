/**
 * A chart as Chart.js draws it, built from its settings (the chart's DSL) and the rows of its query. The Canvas and a published
 * page hand `<rb-chart>` the same two, so what stands here is what both show: the order and the number of bars, the colors, the
 * light grid, the legend, the goal.
 *
 * What the author wrote under `options` is Chart.js's own and stands over every choice made here.
 *
 * Pure, so `npm test` asks it directly - see chart-build.test.ts.
 */
import { boxPlotFromDrawn, boxPlotFromRows, boxTooltipLines } from './box-plot.ts';
import { applyBubbleRoom, applyDateLabels, applyShareStackMax } from './chart-axes.ts';
import { colorAt, seenThrough } from './chart-colors.ts';
import { applyGoal, isGoal } from './chart-goal.ts';
import { legendShown, readableLegend } from './chart-legend.ts';
import { applyNumberFormat } from './chart-number-format.ts';
import { chartRows, type DataSettings, type DrawnRows } from './chart-rows.ts';
import { nameForReader } from './column-titles.ts';
import { numberFormatOf } from './number-settings.ts';
import { writeNumber, type NumberFormat } from './number-format.ts';
import { applyStackPercent, STACK_PERCENT_KEY } from './stack-percent.ts';
import { VALUE_LABELS_PLUGIN_ID } from './value-labels.ts';

type Dict = Record<string, any>;

export interface ChartSettings extends DataSettings, NumberFormat {
  /** Chart.js's own options. */
  options?: Dict;
  palette?: string;
  /** Bars or areas on top of each other, or each of them as a share of its whole. An area chart is stacked unless this is false. */
  stacked?: boolean | 'percent';
  /** Every number written on its bar, point or slice. */
  valueLabels?: boolean;
  goal?: number;
  goalLabel?: string;
  bubbleSizeField?: string;
}

/** What a chart takes from the page it is on. */
export interface ChartHost {
  text: string;
  grid: string;
  colors: readonly string[];
  /** The box has a height of its own, and the chart takes it. */
  fills?: boolean;
  /** Much wider than high: there is room beside the chart. */
  isWide?: boolean;
  /** False while a person is changing the chart: it is there at once. */
  animates?: boolean;
  plugins?: any[];
  /** Chart.js's own way to make the items of a legend, for a type of chart. */
  legendItems?: (type: string) => ((chart: any) => any[]) | undefined;
}

/** The rows of a query, or data somebody has already drawn. */
export type ChartGiven = { rows: Record<string, unknown>[] } | { labels?: unknown[]; datasets?: any[] };

const PIES = new Set(['pie', 'doughnut', 'polarArea']);
const POINTS = new Set(['scatter', 'bubble']);
/** A name along one axis and numbers along the other: the whole name answers when one points at it. */
const NAMED = new Set(['bar', 'row', 'line', 'area', 'combo']);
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

export function buildChart(settings: ChartSettings, given: ChartGiven, host: ChartHost): { config: Dict; note?: string } {
  const rows = 'rows' in given ? given.rows : undefined;
  const drawn: DrawnRows = rows ? chartRows(settings, rows)
    : { labels: ((given as DrawnRows).labels ?? []) as string[], datasets: (given as DrawnRows).datasets ?? [] };
  const type = settings.type || drawn.datasets[0]?.type || 'line';
  const own = settings.options ?? {};
  const isRow = type === 'row' || type === 'funnel' || own.indexAxis === 'y';
  const datasets = drawn.datasets.map((ds) => (isRow && ds.yAxisID === RIGHT_AXIS ? { ...ds, yAxisID: undefined, xAxisID: 'x1' } : { ...ds }));

  const options = merged(defaultsOf(type, isRow, datasets, settings, host), own);
  if (PIES.has(type)) delete options.scales;
  if (settings.stacked === 'percent') options[STACK_PERCENT_KEY] = true;
  if (settings.valueLabels) options.plugins = { ...options.plugins, [VALUE_LABELS_PLUGIN_ID]: { display: true } };

  const data: Dict = { labels: drawn.labels, datasets, rbOtherIndex: drawn.otherIndex };
  const config = asKind(type, { data, options }, settings, rows);
  config.plugins = host.plugins ?? [];

  applyStackPercent(config);
  applyNumberFormat(config, numbersOf(settings));
  if (NAMED.has(type) && settings.stacked !== 'percent') {
    applyGoal(config, { value: settings.goal, values: drawn.goals, label: settings.goalLabel || (settings.goalField && nameForReader(settings.goalField)) }, host.text);
  }
  applyDateLabels(config);
  applyShareStackMax(config);
  applyBubbleRoom(config);
  applyColors(config, type, host);
  applyLegend(config, host);
  return { config, note: drawn.note };
}

const numbersOf = ({ format, currency, decimals, compact }: ChartSettings): NumberFormat => ({ format, currency, decimals, compact });

// ── What a chart is when nobody said otherwise ──────────────────────────────

function defaultsOf(type: string, isRow: boolean, datasets: any[], settings: ChartSettings, host: ChartHost): Dict {
  const options: Dict = { responsive: true, plugins: {} };
  if (host.fills) options.maintainAspectRatio = false;
  if (host.animates === false) options.animation = false;
  if (PIES.has(type)) return options;
  if (type === 'radar') return { ...options, scales: { r: {} } };

  const [names, values] = isRow ? ['y', 'x'] : ['x', 'y'];
  const stacked = settings.stacked ?? (type === 'area' ? true : undefined);
  const isStacked = stacked === undefined ? {} : { stacked: Boolean(stacked) };
  // Room for a number at the end of the longest bar.
  const room = settings.valueLabels && !stacked ? { grace: '8%' } : {};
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

function asKind(type: string, { data, options }: Built, settings: ChartSettings, rows?: Record<string, unknown>[]): Dict {
  switch (type) {
    case 'row': return { type: 'bar', data, options: { ...options, indexAxis: 'y' } };
    case 'area': return { type: 'line', data: { ...data, datasets: asAreas(data.datasets, options) }, options };
    case 'combo': return { type: 'bar', data: { ...data, datasets: asCombo(data.datasets) }, options };
    case 'bubble': return { type, data: { ...data, datasets: asBubbles(data, settings, rows) }, options };
    case 'boxplot': return asBoxPlot({ data, options }, settings, rows);
    case 'waterfall': return asWaterfall({ data, options });
    case 'funnel': return asFunnel({ data, options });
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

/** Each point with its size: the number of the size column in its row. */
function asBubbles(data: Dict, settings: ChartSettings, rows: Record<string, unknown>[] = []): any[] {
  const sizeField = settings.bubbleSizeField;
  const same = Number(settings.options?.bubbleSizeMin) || 6;
  return data.datasets.map((ds: any) => ({
    ...ds,
    data: (ds.data ?? []).map((v: any, i: number) => {
      const y = typeof v === 'number' ? v : (v?.y != null ? Number(v.y) : Number(v));
      const r = Number(v?.r ?? (sizeField ? rows[i]?.[sizeField] : undefined) ?? same);
      return { x: data.labels[i] ?? i, y, r: Math.max(2, Number.isFinite(r) ? r : same) };
    }),
  }));
}

/** Every value of a name in one box, from the rows when there are any, else from what is drawn already. */
function asBoxPlot({ data, options }: Built, settings: ChartSettings, rows?: Record<string, unknown>[]): Dict {
  const x = settings.labelField ?? '';
  const y = settings.datasets?.[0]?.field ?? '';
  const boxes = rows?.length && x && y ? boxPlotFromRows(rows, x, y) : boxPlotFromDrawn(data);
  // A box's tooltip, a line a figure (shared/box-plot), unless the configuration writes its own.
  const label = (item: any) => boxTooltipLines(String(item?.dataset?.label ?? ''), item?.parsed,
    item?.formattedValue?.hoveredOutlierIndex ?? -1, (n) => writeNumber(n, numberFormatOf(item?.dataset)));
  return {
    type: 'boxplot',
    data: { labels: boxes.labels, datasets: boxes.datasets.map((ds, i) => ({ ...ds, field: y || data.datasets?.[i]?.field, borderWidth: 1 })) },
    options: merged({ plugins: { tooltip: { callbacks: { label } } } }, options),
  };
}

const UP = '#88bf4d';
const DOWN = '#ef8c8c';

/** Steps up and down from where the last one ended: an unseen bar to stand on, and the step. */
function asWaterfall({ data, options }: Built): Dict {
  const first = data.datasets?.[0] ?? { data: [] };
  const [floors, steps, colors]: [number[], number[], string[]] = [[], [], []];
  let running = 0;
  for (const value of (first.data ?? []).map((v: unknown) => Number(v))) {
    const step = Number.isFinite(value) ? value : 0;
    floors.push(step >= 0 ? running : running + step);
    steps.push(Math.abs(step));
    colors.push(!Number.isFinite(value) ? '#cccccc' : step >= 0 ? UP : DOWN);
    running += step;
  }
  return {
    type: 'bar',
    data: {
      labels: data.labels,
      datasets: [
        { label: 'floor', data: floors, backgroundColor: 'rgba(0,0,0,0)', borderColor: 'rgba(0,0,0,0)', stack: 'wf' },
        { label: first.label || 'value', field: first.field, data: steps, backgroundColor: colors, borderColor: colors, stack: 'wf' },
      ],
    },
    options: merged(options, { plugins: { legend: { display: false } }, scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true } } }),
  };
}

const FUNNEL = ['#509ee3', '#5fa9e6', '#74b6ec', '#8cc4f1', '#a3d2f7', '#bcdffc'];

/** Rows from the largest to the smallest, paler on the way down. The first one is 100%. */
function asFunnel({ data, options }: Built): Dict {
  const first = data.datasets?.[0] ?? { data: [], label: '' };
  const values: (number | null)[] = (first.data ?? []).map((v: unknown) => (v == null ? null : Number(v)));
  const order = values.map((_, i) => i).sort((a, b) => (values[b] ?? -Infinity) - (values[a] ?? -Infinity));
  const sorted = order.map((i) => values[i]);
  const top = (sorted.find((v) => v != null && Number.isFinite(v)) as number | undefined) ?? 0;
  const colors = sorted.map((_, i) => FUNNEL[Math.min(i, FUNNEL.length - 1)]);
  const label = (item: any) => {
    const v = item.parsed?.x ?? item.raw;
    if (v == null || !Number.isFinite(v)) return String(v ?? '');
    return `${writeNumber(v, numberFormatOf(item.dataset))} (${writeNumber(top > 0 ? v / top : 0, { format: 'percent', decimals: 1 })} of top)`;
  };
  return {
    type: 'bar',
    data: {
      labels: order.map((i) => String(data.labels[i] ?? '')),
      datasets: [{ label: first.label || 'value', field: first.field, data: sorted, backgroundColor: colors, borderColor: colors, borderWidth: 0 }],
    },
    options: merged(options, { indexAxis: 'y', plugins: { legend: { display: false }, tooltip: { callbacks: { label } } }, scales: { x: { beginAtZero: true } } }),
  };
}

// ── Colors ──────────────────────────────────────────────────────────────────

const isNegative = (point: any): boolean => (typeof point === 'number' ? point < 0 : typeof point?.y === 'number' && point.y < 0);

function applyColors(config: Dict, type: string, { text, grid, colors }: ChartHost): void {
  const datasets: any[] = config.data.datasets;
  const labels: unknown[] = config.data.labels ?? [];
  datasets.forEach((ds, i) => {
    if (isGoal(ds)) return;
    if (type === 'boxplot') {
      const color = colorAt(colors, i);
      // The median takes the color of the page's text, so it is seen on a light page and on a dark one.
      Object.assign(ds, { backgroundColor: seenThrough(color, 0.4), borderColor: color, outlierBackgroundColor: color, outlierBorderColor: color, medianColor: text }, { ...ds });
      return;
    }
    if (PIES.has(config.type)) {
      ds.backgroundColor ??= labels.map((_, at) => colorAt(colors, at));
      return;
    }
    const color = colorAt(colors, i);
    ds.borderColor ??= color;
    if (config.type === 'line') {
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
  for (const key of Object.keys(options.scales ?? {})) {
    const scale = { ...options.scales[key] };
    scale.ticks = { color: text, ...scale.ticks };
    scale.border = { color: grid, ...scale.border };
    // Bars go up and down from the zero: it stands out among the lines.
    const line = hasNegative ? (at: any) => (at?.tick?.value === 0 ? seenThrough(text, 0.45) : grid) : grid;
    scale.grid = { color: line, ...scale.grid };
    if (scale.title) scale.title = { color: text, ...scale.title };
    options.scales = { ...options.scales, [key]: scale };
  }
}

/** A line is named by its own color, not by the paler one under it, and a goal by a full box, not by a dashed one. */
function asNamed(chart: any, item: any): any {
  const ds = chart?.data?.datasets?.[item.datasetIndex];
  if ((ds?.type ?? chart?.config?.type) !== 'line') return item;
  return { ...item, fillStyle: item.strokeStyle, ...(isGoal(ds) ? { lineDash: [] } : {}) };
}
/** In the order of the settings: Chart.js lists what is drawn on top first. */
const inOrder = (a: any, b: any): number => (a.datasetIndex ?? a.index) - (b.datasetIndex ?? b.index);

function applyLegend(config: Dict, host: ChartHost): void {
  const own = config.options.plugins?.legend ?? {};
  const isPie = PIES.has(config.type);
  const isShown = legendShown(config.type, config.data.datasets.length, own.display);
  const make = host.legendItems?.(config.type);
  const items = make && { generateLabels: readableLegend((chart) => make(chart).map((item) => asNamed(chart, item))) };
  config.options.plugins = { ...config.options.plugins, legend: {
    ...(isPie && host.isWide ? { position: 'right' } : {}), ...own, display: isShown,
    labels: { color: host.text, boxWidth: 12, boxHeight: 12, sort: inOrder, ...items, ...own.labels },
  } };
}
