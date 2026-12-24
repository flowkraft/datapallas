/**
 * Box plot data: one box per category, drawn from every value the category has. `<rb-chart>` is
 * handed its data in two shapes - the rows of the query, or data a caller has already drawn with one
 * point per row - and both keep every value, so both give the same boxes.
 */

import { nameForReader, readerTitle } from './column-titles.ts';
import { writeNumber } from './number-format.ts';

export interface BoxPlotData {
  labels: string[];
  datasets: { field?: string; label: string; data: number[][] }[];
}

/** A value a box can hold: a finite number. An empty cell is no value, not a zero. */
function valueOf(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function addTo(groups: Map<string, number[]>, label: string, v: unknown): void {
  let values = groups.get(label);
  if (!values) { values = []; groups.set(label, values); }
  for (const one of Array.isArray(v) ? v : [v]) {
    const n = valueOf(one);
    if (n !== null) values.push(n);
  }
}

/** From the query's rows: the category column, and a box for each of the metric columns. A category without a value has no box. */
export function boxPlotFromRows(rows: any[], xField: string, metrics: { field?: string; label?: string }[]): BoxPlotData {
  const all = metrics.filter((one) => one.field).map((one) => {
    const groups = new Map<string, number[]>();
    for (const row of rows ?? []) addTo(groups, String(row?.[xField] ?? ''), row?.[one.field!]);
    return { one, groups };
  });
  const labels = [...new Set(all.flatMap(({ groups }) => [...groups.keys()]))].filter((k) => all.some(({ groups }) => groups.get(k)!.length > 0));
  return { labels, datasets: all.map(({ one, groups }) => ({ ...one, label: one.label || nameForReader(one.field!), data: labels.map((k) => groups.get(k)!) })) };
}

/** The number in the middle, or null of none. */
export function medianOf(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * From drawn data: point i of each dataset belongs to label i, and a label met again adds its
 * values to the same box. A point that already holds a list of values gives all of them.
 */
export function boxPlotFromDrawn(drawn: any): BoxPlotData {
  const pointLabels: unknown[] = drawn?.labels ?? [];
  const labels = [...new Set(pointLabels.map((l) => String(l ?? '')))];
  const datasets = (drawn?.datasets ?? []).map((ds: any, d: number) => {
    const groups = new Map<string, number[]>(labels.map((k) => [k, []]));
    (ds?.data ?? []).forEach((v: unknown, i: number) => {
      if (i < pointLabels.length) addTo(groups, String(pointLabels[i] ?? ''), v);
    });
    return { label: String(ds?.label ?? `Series ${d + 1}`), data: labels.map((k) => groups.get(k)!) };
  });
  return { labels, datasets };
}

/** The figures of a box, in the order a reader reads one: from the top. */
const BOX_FIGURES: [string, string][] = [
  ['max', 'Max'], ['q3', '75%'], ['median', 'Median'], ['mean', 'Mean'], ['q1', '25%'], ['min', 'Min'],
];

/**
 * A box's tooltip, a line a figure, under its series headed the way a reader writes it. The plugin
 * wrote it on one line - "delivery_days: (min: 1, 25% quantile: 3, median: 5, mean: 5.2, 75%
 * quantile: 7, max: 12)" - that ran off the tile (DD20, DD22). A hovered outlier says its value.
 */
export function boxTooltipLines(series: string, stats: any, outlierIndex = -1,
  write: (n: number) => string = (n) => writeNumber(n)): string[] {
  const name = readerTitle(series) ?? series;
  if (!stats || typeof stats !== 'object') return name ? [name] : [];
  const outlier = Array.isArray(stats.outliers) ? stats.outliers[outlierIndex] : undefined;
  if (outlierIndex >= 0 && typeof outlier === 'number') return [`${name ? name + ': ' : ''}outlier ${write(outlier)}`];
  const lines = BOX_FIGURES
    .filter(([key]) => typeof stats[key] === 'number' && Number.isFinite(stats[key]))
    .map(([key, title]) => `${title}: ${write(stats[key])}`);
  return name ? [name, ...lines] : lines;
}
