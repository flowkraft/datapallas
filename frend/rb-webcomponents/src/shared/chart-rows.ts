/**
 * What a chart draws, read off the rows of its query: the name of each bar, slice or moment, a line of numbers for each
 * column (or for each value of the column that splits it), in the order its settings say and no more of them than they say.
 *
 * Pure, so `npm test` asks it directly - see chart-rows.test.ts.
 */
import { boxPlotFromRows, medianOf } from './box-plot.ts';
import { cellFormatOf, writeCellText, type CellFormat } from './cell-format.ts';
import { pointsOf, type PointColumns } from './chart-points.ts';
import { nameForReader } from './column-titles.ts';
import { isCut, onlyAPart, severalRows } from './first-rows.ts';
import { addsUp, numberIn, wordsOf } from './number-format.ts';

type Row = Record<string, unknown>;

/** `largest` and `smallest` go by the size of the bars (of a box: by its median), `name` by what stands under them. */
export type ChartSort = 'largest' | 'smallest' | 'name';

/** The settings that decide what is drawn (the chart's DSL). */
export interface DataSettings {
  type?: string;
  labelField?: string;
  seriesField?: string;
  datasets?: { field?: string; label?: string; [key: string]: unknown }[];
  /** Without one the rows keep their order. */
  sort?: ChartSort;
  /** Only the first ones of this order. */
  topN?: number;
  /** What `topN` leaves out, added up as one more bar. A whole has it unless this is false. */
  others?: boolean;
  /** The column with a goal for each bar or moment. */
  goalField?: string;
  /** The column with the size of each bubble. */
  bubbleSizeField?: string;
  /** How the values of a column that names bars or series are written: `{ order_ts: { dateUnit: 'day-of-week' } }` is Monday for a 1. */
  columnFormats?: Record<string, CellFormat>;
  /** The most rows its question reads, when it does not read all of them. */
  rowLimit?: number;
}

export interface DrawnRows {
  labels: string[];
  /** What the data has for each label, where `columnFormats` writes them another way. */
  values?: string[];
  datasets: any[];
  /** One per label, when `goalField` is set. */
  goals?: (number | null)[];
  /** Where the bar of all the others stands. */
  otherIndex?: number;
  /** What a reader has to know of what is not drawn. */
  note?: string;
  /** Why nothing is drawn: its numbers would be wrong ones. */
  problem?: string;
  /** In a chart of points: which column each part of a point comes from. */
  points?: PointColumns;
}

/** A question reads no more rows than this for a chart (the Canvas: `sql-builder.ts`), and nobody sees more points. */
const MOST_ROWS = 10_000;

const textOf = (value: unknown) => (value === null || value === undefined ? '' : String(value));
const count = (n: number) => n.toLocaleString('en-US');

/** The name of a series that is one value of the column that splits a chart: the value itself. */
export const splitSeriesName = (value: string): string => (value === '' ? '(none)' : value);

/** How a column's values are written, when its settings say so. */
function writerOf(settings: DataSettings, column: string, values: string[]): ((value: string) => string) | undefined {
  const said = settings.columnFormats?.[column];
  if (!said) return undefined;
  const how = cellFormatOf(column, values, said);
  return (value) => writeCellText(value, how, column);
}

/** The column with the names, when nobody said which: the first with a text in it. */
function namesColumn(row: Row): string {
  const columns = Object.keys(row);
  return columns.find((key) => typeof row[key] === 'string') ?? columns[0];
}

/** The columns with the numbers, when nobody said which: every one with a number in its first row. */
const numberColumns = (rows: Row[], names: string): string[] =>
  Object.keys(rows[0]).filter((key) => key !== names && numberIn(rows[0][key]) !== null);

// ── The order ───────────────────────────────────────────────────────────────

/** The names that have an order of their own. */
const CALENDARS = [
  ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'],
  ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'],
];
const inOrder = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/** Where each name stands in the week or in the year, when all of them are days or months. */
export function calendarPlaces(labels: string[]): number[] | undefined {
  for (const names of CALENDARS) {
    const places = labels.map((label) => names.findIndex((name) => name === label.toLowerCase() || name.slice(0, 3) === label.toLowerCase()));
    if (places.every((place) => place >= 0)) return places;
  }
  return undefined;
}

/** `2026-03`, `2026-03-01`, `2026-Q1` or `2026-W10`: a text that sorts as its date does. */
const DATE_RX = /^\d{4}-(\d{2}(-\d{2}([T ].*)?)?|Q\d|W\d{2})$/;
/** The charts that go from left to right through time. */
const TIME_TYPES = new Set(['line', 'area', 'waterfall']);
/** The points of these stand where their two numbers say: they have no order. */
const POINTS = new Set(['scatter', 'bubble']);
/** A whole and its parts. The parts that are too many are drawn as one: a whole without them is none. */
const WHOLES = new Set(['pie', 'doughnut', 'polarArea', 'waterfall']);
/** The charts with one part or one step for each name, however many rows it has, and what that is called. */
const ONE_PER_NAME: Record<string, string> = { pie: 'slice', doughnut: 'slice', polarArea: 'slice', waterfall: 'step', funnel: 'step' };

function orderOf(settings: DataSettings, labels: string[], sizes: () => (number | null)[]): number[] {
  const places = labels.map((_, i) => i);
  const type = settings.type ?? '';
  if (settings.sort === 'largest' || settings.sort === 'smallest') {
    const size = sizes();
    const turn = settings.sort === 'largest' ? -1 : 1;
    // Nothing is neither large nor small: it comes last. Two of the same size go by name, so they stand still when a database
    // answers them in another order the next time.
    return places.sort((a, b) => (size[a] === null ? 1 : 0) - (size[b] === null ? 1 : 0) || turn * ((size[a] ?? 0) - (size[b] ?? 0))
      || inOrder.compare(labels[a], labels[b]) || a - b);
  }
  if (settings.sort === 'name') {
    return places.sort(byName(labels));
  }
  // A line that goes back and forth in time says nothing.
  if (TIME_TYPES.has(type) && labels.every((label) => DATE_RX.test(label))) return places.sort((a, b) => (labels[a] < labels[b] ? -1 : labels[a] > labels[b] ? 1 : a - b));
  return places;
}

// ── The rows ────────────────────────────────────────────────────────────────

/** The names in the order they have in the week, in the year or in a list. */
function byName(labels: string[]): (a: number, b: number) => number {
  const own = calendarPlaces(labels);
  return (a, b) => (own ? own[a] - own[b] : inOrder.compare(labels[a], labels[b])) || a - b;
}

/** The lines in the one order the rows have them in under every name, as `ORDER BY month, rank` gives it (`next`: which line
 *  comes right after which). Rows that say no such order come in another one under each name, and at each refresh: then there is none. */
function orderGiven(called: string[], next: Map<string, Set<string>>): number[] | undefined {
  const before = new Map(called.map((line) => [line, 0]));
  for (const lines of next.values()) for (const line of lines) before.set(line, before.get(line)! + 1);
  const left = called.map((_, i) => i).sort(byName(called));
  const order: number[] = [];
  while (left.length > 0) {
    const at = left.findIndex((i) => before.get(called[i]) === 0);
    if (at < 0) return undefined;
    const [i] = left.splice(at, 1);
    order.push(i);
    for (const line of next.get(called[i]) ?? []) before.set(line, before.get(line)! - 1);
  }
  return order;
}

/** One line of numbers for each value of the column that splits the chart, all of them over the same names. A chart that puts its
 *  bars in order has its lines by name, and so has one whose rows say no order of the lines: each keeps its color. Of several rows for one
 *  place on one line only the last would be seen: then nothing is. */
function split(rows: Row[], names: string, by: string, series: { field?: string; label?: string }, settings: DataSettings): DrawnRows {
  const field = series.field!;
  const labels = new Map<string, number>();
  const lines = new Map<string, Map<string, number | null>>();
  const next = new Map<string, Set<string>>();
  const last = new Map<string, string>();
  for (const row of rows) {
    const [label, line] = [textOf(row[names]), textOf(row[by])];
    if (!labels.has(label)) labels.set(label, labels.size);
    if (!lines.has(line)) lines.set(line, new Map());
    if (lines.get(line)!.has(label)) return nothing(`${severalRows([names, by])}, and this chart can show only one of them.`);
    lines.get(line)!.set(label, numberIn(row[field]));
    const previous = last.get(label);
    if (previous !== undefined && previous !== line) next.set(previous, (next.get(previous) ?? new Set()).add(line));
    last.set(label, line);
  }
  const all = [...labels.keys()];
  const called = [...lines.keys()];
  const write = writerOf(settings, by, called) ?? String;
  const order = (settings.sort !== undefined ? undefined : orderGiven(called, next)) ?? called.map((_, i) => i).sort(byName(called));
  return {
    labels: all,
    datasets: order.map((i) => [called[i], lines.get(called[i])!] as const).map(([line, values]) => ({ label: splitSeriesName(write(line)), field, splitBy: by, data: all.map((label) => values.get(label) ?? null) })),
  };
}

const sumOf = (values: (number | null)[]) => values.reduce<number>((sum, v) => sum + (v ?? 0), 0);

const nothing = (problem: string): DrawnRows => ({ labels: [], datasets: [], problem });

/** The steps of a waterfall are changes, and all of them together are the change from its start to its end. */
const addsUpIn = (type: string, field: string | undefined) => field === undefined || addsUp(field) || (type === 'waterfall' && wordsOf(field).includes('change'));

/** Every name once, with the numbers of all its rows added up: of all of them, or it is not their sum. */
function addedUp({ labels, datasets }: DrawnRows, names: string, { type = '', rowLimit = 0 }: DataSettings): DrawnRows {
  const places = new Map<string, number>();
  for (const label of labels) if (!places.has(label)) places.set(label, places.size);
  if (places.size === labels.length) return { labels, datasets };
  const [{ field }] = datasets;
  if (isCut(labels.length, rowLimit)) return nothing(onlyAPart(labels.length, ONE_PER_NAME[type]));
  if (!addsUpIn(type, field)) return nothing(`${severalRows([names])}, and their ${nameForReader(field)} does not add up.`);
  return { labels: [...places.keys()], datasets: datasets.map((ds) => {
    if (!Array.isArray(ds.data)) return ds;
    const data = new Array(places.size).fill(null);
    ds.data.forEach((value: number | null, i: number) => {
      const at = places.get(labels[i]);
      if (at !== undefined && value !== null) data[at] = (data[at] ?? 0) + value;
    });
    return { ...ds, data };
  }) };
}

/** A color for each bar goes with its bar. */
const LISTS = ['backgroundColor', 'borderColor'];
export const OTHER_COLOR = '#9ca3af';

export function chartRows(settings: DataSettings, rows: Row[]): DrawnRows {
  if (!Array.isArray(rows) || rows.length === 0) return { labels: [], datasets: [] };
  const drawn = named(settings, rows, rowsAsDrawn(settings, rows));
  return rows.length < MOST_ROWS || drawn.note || drawn.problem ? drawn : { ...drawn, note: `The first ${count(rows.length)} rows` };
}

/** With its names as they are written. They were put in order as the data has them, and a click still says those. */
function named(settings: DataSettings, rows: Row[], drawn: DrawnRows): DrawnRows {
  const { labels, otherIndex } = drawn;
  const write = drawn.points ? undefined : writerOf(settings, settings.labelField || namesColumn(rows[0]), labels.filter((_, i) => i !== otherIndex));
  return write ? { ...drawn, labels: labels.map((label, i) => (i === otherIndex ? label : write(label))), values: labels } : drawn;
}

function rowsAsDrawn(settings: DataSettings, rows: Row[]): DrawnRows {
  const type = settings.type ?? '';
  if (POINTS.has(type)) return { labels: [], ...pointsOf(settings, rows, (lines) => lines.map((_, i) => i).sort(byName(lines))) };
  const names = settings.labelField || namesColumn(rows[0]);
  const said = settings.datasets?.length ? settings.datasets : numberColumns(rows, names).map((field): { field?: string; label?: string } => ({ field }));
  const [isBox, hasParts] = [type === 'boxplot', type in ONE_PER_NAME && said[0]?.field !== undefined];
  // The parts are those of one number, and no color tells them apart but their own.
  const series = hasParts ? said.slice(0, 1) : said;
  const isSplit = !isBox && !hasParts && Boolean(settings.seriesField && series[0]?.field);
  const each: DrawnRows = isBox ? boxPlotFromRows(rows, names, series) : isSplit ? split(rows, names, settings.seriesField!, series[0], settings) : {
    labels: rows.map((row) => textOf(row[names])),
    // A line written in code without a column has its numbers in it.
    datasets: series.map((one) => (one.field
      ? { ...one, label: one.label && one.label !== one.field ? one.label : nameForReader(one.field), data: rows.map((row) => numberIn(row[one.field!])) }
      : one)),
  };
  const read = hasParts ? addedUp(each, names, settings) : each;
  if (read.problem) return read;
  let goals: (number | null)[] | undefined;
  if (settings.goalField) {
    const goalOf = new Map<string, number>();
    for (const row of rows) {
      const goal = numberIn(row[settings.goalField]);
      if (goal !== null && !goalOf.has(textOf(row[names]))) goalOf.set(textOf(row[names]), goal);
    }
    goals = read.labels.map((label) => goalOf.get(label) ?? null);
  }

  const all = read.labels.length;
  // The numbers of a split chart are parts of one bar. Several columns are several bars, and the first one leads.
  const sizes = () => read.labels.map((_, i) => {
    if (isBox) return medianOf(read.datasets[0]?.data[i] ?? []);
    const values = (isSplit ? read.datasets : read.datasets.slice(0, 1)).map((ds) => (typeof ds.data?.[i] === 'number' ? ds.data[i] : null));
    return values.every((v) => v === null) ? null : sumOf(values);
  });
  const order = orderOf(settings, read.labels, sizes);
  const n = settings.topN;
  // Twenty average prices added up are nobody's price: what is left out is only said.
  const isOther = (settings.others ?? WHOLES.has(type)) && read.datasets.every((ds) => addsUpIn(type, ds.field));
  // One bar less is no gain when "Other" takes its place.
  const isCut = n !== undefined && n >= 1 && all > (isOther ? n + 1 : n);
  if (!isCut && order.every((place, i) => place === i)) return { ...read, goals };

  const kept = isCut ? order.slice(0, n) : order;
  const rest = order.slice(kept.length);
  const hasOther = isCut && isOther && !isBox;
  const pick = (values: any[] | undefined, other: () => unknown) => [...kept.map((i) => values?.[i]), ...(hasOther ? [other()] : [])];
  const added = (values: any[] | undefined) => sumOf(rest.map((i) => (typeof values?.[i] === 'number' ? values[i] : null)));
  const which = settings.sort === 'largest' || settings.sort === 'smallest' ? `The ${count(kept.length)} ${settings.sort}` : `The first ${count(kept.length)}`;
  return {
    labels: pick(read.labels, () => `Other (${count(rest.length)})`) as string[],
    datasets: read.datasets.map((ds) => {
      const own: Record<string, unknown> = {};
      for (const key of LISTS) if (Array.isArray(ds[key])) own[key] = pick(ds[key], () => OTHER_COLOR);
      return { ...ds, ...own, data: pick(ds.data, () => added(ds.data)) };
    }),
    goals: goals && (pick(goals, () => added(goals)) as (number | null)[]),
    ...(hasOther ? { otherIndex: kept.length } : isCut ? { note: `${which} of ${count(all)}` } : {}),
  };
}
