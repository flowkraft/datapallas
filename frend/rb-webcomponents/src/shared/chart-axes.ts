/**
 * What a chart's category and value axes say that the query cannot: its dates, its shares, the
 * values kept the database's way, and the room its bubbles need.
 *
 * Dates. A query that groups by `date_trunc('month', ...)` hands the chart a date (`2024-01-01`, or
 * `2024-01-01T00:00:00`) per month, and the axis wrote each one in full, rotated, 33 times a chart:
 * a query that buckets with `strftime('%Y-%m')` answers `2024-01`. A category axis whose labels are all
 * dates writes them the way a table does: `Jan 2024` for months, `Q1 2024` for quarters, the day for days
 * and weeks. Only what is written changes: the labels themselves stay the values a click filters by.
 *
 * Shares. A stacked chart of shares (`share_pct` per channel and month) adds up to 100 in every stack,
 * yet Chart.js rounds its value axis up to 120. A stacked chart whose every stack totals 100 (to the
 * rounding of its values) ends its axis at 100, as the 100% stacked mode does (stack-percent.ts).
 *
 * Large numbers. An axis that reaches a million writes its numbers short, €500K and €4M: €4,000,000 takes a third of a small
 * chart, and the exact number is in the tooltip. An axis of smaller ones writes them out.
 *
 * Colors. Those of the page: Chart.js's own are for a white one.
 *
 * Pure, so `npm test` asks it directly - see chart-axes.test.ts.
 */

import { readableName, writeDate, writeName } from './cell-format.ts';
import { seenThrough } from './chart-colors.ts';
import type { PageColors } from './color-under.ts';
import { numberIn, writeTick, type NumberFormat } from './number-format.ts';
import { stepOf } from './time-line.ts';

/** No axis of categories to write: a pie names its slices in its legend, a radar on its own scale. */
const NO_CATEGORY_AXIS = new Set(['pie', 'doughnut', 'polarArea', 'radar']);

/** A month, a quarter, a week, or a day with at most a midnight after it: what a question grouped by a date answers. */
const DATE_RX = /^\d{4}-(\d{2}|Q\d|W\d{2}|\d{2}-\d{2}([T ]00:00(:00(\.0+)?)?(Z|[+-]00:?00)?)?)$/;

/**
 * @returns how to write the labels when every one is a date, as fine as they are and as a table writes them ("Jan 2024",
 *          "Q1 2024"), or null when they are not all dates (they are written as they are)
 */
export function dateLabelWriter(labels: unknown[] | undefined): ((label: unknown) => string) | null {
  if (!Array.isArray(labels) || labels.length === 0 || !labels.every((label) => DATE_RX.test(String(label ?? '')))) return null;
  const step = stepOf(labels);
  return (label: unknown) => (DATE_RX.test(String(label ?? '')) ? writeDate(label, step) : String(label ?? ''));
}

/** From here on an axis is written short, unless its chart says whether it wants that. */
export const LONG_NUMBER = 1_000_000;

/** What Chart.js asks for each tick of an axis of numbers. Two ticks beside each other never read the same: 1,234,000 and 1,235,000 are written out. */
export function tickWriter(how: NumberFormat): (value: unknown, index?: number, ticks?: { value: number }[]) => string {
  const short = { ...how, compact: true };
  return (value, _index, ticks = []) => {
    const all = ticks.map((tick) => numberIn(tick?.value)).filter((n): n is number => n !== null);
    const isLong = how.compact === undefined && all.some((n) => Math.abs(n) >= LONG_NUMBER);
    return writeTick(value, isLong && new Set(all.map((n) => writeTick(n, short))).size === new Set(all).size ? short : how);
  };
}

/** An axis in the colors of its page. One that goes round names its corners too, and its numbers stand on the drawing, on a piece of the page. */
export function inPageColors(axis: Record<string, any>, { text, grid, page }: PageColors, line: unknown = grid): Record<string, any> {
  return {
    ...axis,
    ticks: { color: text, backdropColor: seenThrough(page, 0.75), ...axis.ticks },
    border: { color: grid, ...axis.border },
    grid: { color: line, ...axis.grid },
    angleLines: { color: grid, ...axis.angleLines },
    pointLabels: { color: text, ...axis.pointLabels },
    ...(axis.title ? { title: { color: text, ...axis.title } } : {}),
  };
}

/** The name of a series for a reader: a value of the column that splits the chart, else the title somebody gave it or the column it is of. */
export function seriesName(dataset: any, label: unknown = dataset?.label): string {
  if (dataset?.splitBy) return writeName(dataset.splitBy, label);
  const text = String(label ?? '');
  return text.includes('_') ? readableName(text) : text;
}

/**
 * Write a built chart's labels for a reader, in place: date buckets as their buckets, names kept
 * the database's way in words (`paid_social` reads `Paid social`): the category axis's ticks and the
 * tooltip's title. The names beside a tooltip's numbers are written with them (chart-number-format.ts).
 * A tick or title callback the configuration already has is left to it. The labels themselves are not
 * touched: a click filters by the value as the database has it.
 */
export function applyDateLabels(config: any): void {
  if (!config) return;
  if (!NO_CATEGORY_AXIS.has(config.type)) {
    writeCategoryAxis(config);
    shortenNames(config);
  }
}

/** About the width of one character of a tick label, in pixels (Chart.js's 12 px sans-serif): the
 *  guess when there is no canvas to measure a name on. */
const TICK_CHAR_PX = 7;

/** The share of a chart its names may take: of the width beside lying bars, of the height under standing ones. */
const NAMES_SHARE = 0.4;

/** The letters of an axis, and the smallest ones that are still read easily, in pixels. */
const NAME_FONT = 12, SMALL_NAME_FONT = 9;

/** The height a line of letters takes, for one pixel of its size (Chart.js's own). */
const LINE = 1.2;

/** What the numbers under a row chart take of its height, in pixels. */
const NUMBERS_UNDER = 30;

/** So many letters fit under any column. */
const SHORT_NAME = 12;

/** A label cut to `max` characters, its end written "…"; a label that fits, as it is. */
export function shortenLabel(text: string, max: number): string {
  if (max < 4 || text.length <= max) return text;
  return text.slice(0, max - 1).trimEnd() + '…';
}

/**
 * The names down a row chart's axis (horizontal bars), never wider than 40% of the chart. Chart.js
 * gives that axis only its share of the width and draws a longer name past the chart's left edge,
 * cut: "7 Pikaro Conference One 532" (DD19's slow movers at 390 px). The start of a name is what
 * tells the rows apart, so it is the end that goes; the tooltip still names the row in full.
 * Names under columns that do not fit side by side are turned, and long ones left no room for the columns:
 * there a name is as long as its column is wide, or 40% of the height.
 * A row without its name says nothing, and Chart.js leaves out every other name as soon as the rows stand
 * closer than a line and a bit: there the names stand line to line, and in smaller letters before any is left out.
 * A name is measured in the axis's own font: guessed at 7 px a letter, names that fitted lost their
 * last characters ("AUD-0157 Pikaro Conference One 5…", "Other departments (2…") in a Gallery card.
 */
function shortenNames(config: any): void {
  const isRow = config.options?.indexAxis === 'y', axis = isRow ? 'y' : 'x';
  if (!isRow && !config.data?.labels?.some?.((label: unknown) => typeof label === 'string' && label.length > SHORT_NAME)) return;
  const options = (config.options = { ...config.options });
  const scales = (options.scales = { ...(options.scales || {}) });
  const scale = (scales[axis] = { ...(scales[axis] || {}) });
  const ticks = (scale.ticks = { ...(scale.ticks || {}) });
  if (isRow) {
    ticks.autoSkipPadding ??= 0;
    ticks.font ??= ({ chart }: any) => ({ size: nameSize(chart) });
  }
  const inner = ticks.callback;
  ticks.callback = function (this: any, value: unknown, index: number, all: unknown[]) {
    const label = typeof inner === 'function' ? inner.call(this, value, index, all)
      : typeof this?.getLabelForValue === 'function' ? this.getLabelForValue(value) : config.data?.labels?.[index];
    const width = Number(this?.chart?.width) || 0, height = Number(this?.chart?.height) || 0;
    if (typeof label !== 'string' || width <= 0 || (!isRow && height <= 0)) return label;
    const room = isRow ? width * NAMES_SHARE : Math.max(width / (config.data?.labels?.length || 1), height * NAMES_SHARE);
    const measure = tickTextWidth(this, index);
    if (!measure) return shortenLabel(label, Math.floor(room / TICK_CHAR_PX));
    let max = label.length;
    while (max >= 4 && measure(shortenLabel(label, max)) > room) max--;
    return shortenLabel(label, max);
  };
}

/** The size of the names down a row chart: smaller where the rows stand close, as long as it can still be read. */
function nameSize(chart: any): number {
  const rows = chart?.data?.labels?.length || 1;
  const room = ((Number(chart?.height) || 0) - NUMBERS_UNDER - (chart?.legend?.height || 0)) / rows / LINE;
  return room >= NAME_FONT || room < SMALL_NAME_FONT ? NAME_FONT : Math.floor(room);
}

/** How wide a text is drawn in a scale's tick font, or null when there is no canvas to measure on. */
function tickTextWidth(scale: any, index: number): ((text: string) => number) | null {
  const ctx = scale?.ctx ?? scale?.chart?.ctx;
  if (!ctx || typeof ctx.measureText !== 'function') return null;
  let font: string | undefined;
  try { font = scale._resolveTickFontOptions?.(index)?.string; } catch { font = undefined; }
  return (text: string) => {
    ctx.save();
    if (font) ctx.font = font;
    const width = ctx.measureText(text).width;
    ctx.restore();
    return width;
  };
}

function writeCategoryAxis(config: any): void {
  // The bar for the total stands behind the months and is none of them.
  const names = (config.data?.labels as unknown[] | undefined)?.filter((_, i) => i !== config.data.rbTotalIndex);
  const dates = dateLabelWriter(names);
  const write = dates ?? ((label: unknown) => writeName(config.data?.rbLabelField, label));
  if (!dates && !names?.some((name) => write(name) !== name)) return;
  const options = (config.options = { ...(config.options || {}) });
  const axis = options.indexAxis === 'y' ? 'y' : 'x';
  const scales = (options.scales = { ...(options.scales || {}) });
  const scale = (scales[axis] = { ...(scales[axis] || {}) });
  const ticks = (scale.ticks = { ...(scale.ticks || {}) });
  // A weekly axis has 50 dates and rotated them all: one reading line, Chart.js skipping what does not fit.
  if (dates && ticks.maxRotation === undefined) ticks.maxRotation = 0;
  if (dates && ticks.autoSkip === undefined) ticks.autoSkip = true;
  // And a gap between the dates it keeps: with Chart.js's 3 px they ran together on a phone
  // ("2024-012024-06", DD04, DD21).
  if (dates && ticks.autoSkipPadding === undefined) ticks.autoSkipPadding = 12;
  if (ticks.callback === undefined) {
    ticks.callback = function (this: any, value: unknown, index: number) {
      const label = typeof this?.getLabelForValue === 'function' ? this.getLabelForValue(value) : config.data?.labels?.[index];
      return write(label);
    };
  }
  const plugins = (options.plugins = { ...(options.plugins || {}) });
  const tooltip = (plugins.tooltip = { ...(plugins.tooltip || {}) });
  const callbacks = (tooltip.callbacks = { ...(tooltip.callbacks || {}) });
  if (callbacks.title === undefined) callbacks.title = (items: any[]) => (items && items.length ? write(items[0].label) : '');
}

const numberOf = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** How far a stack of rounded shares may miss 100 and still be one. */
const SHARE_ROUNDING = 0.5;

/** Whether every stack of these datasets totals 100: a stacked chart of shares. */
export function stacksAreShares(datasets: { data?: unknown[] }[] | undefined): boolean {
  if (!Array.isArray(datasets) || datasets.length < 2) return false;
  const length = Math.max(0, ...datasets.map((ds) => ds.data?.length ?? 0));
  if (length === 0) return false;
  for (let j = 0; j < length; j++) {
    const total = datasets.reduce((sum, ds) => sum + numberOf(ds.data?.[j]), 0);
    if (Math.abs(total - 100) > SHARE_ROUNDING) return false;
  }
  return true;
}

/**
 * End the value axis of a stacked chart of shares at 100, in place. A range the configuration
 * names is left to it, and so is a chart drawn as 100% stacked, which sets its own.
 */
export function applyShareStackMax(config: any): void {
  if (!config || NO_CATEGORY_AXIS.has(config.type)) return;
  const options = config.options || {};
  if (options.rbStack100 === true) return;
  const valueAxis = options.indexAxis === 'y' ? 'x' : 'y';
  const scale = options.scales?.[valueAxis];
  if (!scale || scale.stacked !== true || scale.max !== undefined) return;
  if (!stacksAreShares(config.data?.datasets)) return;
  options.scales = { ...options.scales, [valueAxis]: { ...scale, min: scale.min ?? 0, max: 100 } };
  config.options = options;
}

/** The room a bubble chart leaves past its largest values, so its biggest bubbles stay whole. */
const BUBBLE_ROOM = 0.12;

/**
 * Leave room for a bubble's radius at both ends of both axes, in place. Chart.js ends its axes at
 * the data and clips what lies beyond, so the bubble at the top was drawn cut off and over the
 * chart's title (DD05's AeroDesk Pro). Where no number is below zero the axis is not either: there the
 * bubbles stand over its line. A `grace` or a range the configuration names is left to it.
 */
export function applyBubbleRoom(config: any): void {
  if (!config || config.type !== 'bubble') return;
  const options = (config.options = { ...(config.options || {}) });
  const scales = (options.scales = { ...(options.scales || {}) });
  for (const axis of ['x', 'y']) {
    const scale = scales[axis] || {};
    if (scale.grace !== undefined || scale.min !== undefined || scale.max !== undefined) continue;
    const values: number[] = (config.data?.datasets ?? []).flatMap((ds: any) => (ds.data ?? []).map((p: any) => numberOf(p?.[axis])));
    const [least, most] = values.reduce(([a, b], v) => [Math.min(a, v), Math.max(b, v)], [Infinity, -Infinity]);
    const isAtZero = least >= 0 && least < (most - least) * BUBBLE_ROOM;
    if (isAtZero) config.data.datasets.forEach((ds: any) => { ds.clip ??= false; });
    scales[axis] = { ...scale, grace: `${BUBBLE_ROOM * 100}%`, ...(isAtZero ? { min: 0 } : {}) };
  }
}
