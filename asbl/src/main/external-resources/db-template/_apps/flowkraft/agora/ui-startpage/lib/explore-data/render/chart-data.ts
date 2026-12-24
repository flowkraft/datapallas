// The data a chart draws, from its rows and its settings (the chart's DSL Map), as <rb-chart> takes it.
//
// LOGIC-MIRROR of `transformChartConfigToChartJS` in `frend/rb-webcomponents/src/wc/RbChart.wc.svelte`, which does the same
// with the published chart's configuration. A point of a scatter or a bubble stands at its label, which is a number there.
import { clipTopN, colorForDataset, sortBarsDesc, TOP_N_DEFAULT } from "../smart-defaults";
import type { ChartDataBlock, ChartDslOptions } from "../dsl-sync/chart-mapping";
import { applyDatasetDslKeys } from "../dsl-sync/canvas-chart-options";

type Row = Record<string, unknown>;
type Dataset = Record<string, unknown> & { label: string };
export interface DrawnChart { labels: string[]; datasets: Dataset[] }

/** The color sets a chart can name. None named: a color per meaning (`colorForDataset`). */
const PALETTE_COLORS: Record<string, string[]> = {
  warm:   ["#d62728", "#ff7f0e", "#ffbb78", "#8c564b", "#e377c2", "#f7b6d2", "#bcbd22", "#dbdb8d"],
  cool:   ["#1f77b4", "#aec7e8", "#2ca02c", "#98df8a", "#9467bd", "#c5b0d5", "#17becf", "#9edae5"],
  pastel: ["#a8dadc", "#f4a261", "#e9c46a", "#2a9d8f", "#e76f51", "#457b9d", "#1d3557", "#264653"],
  mono:   ["#1a1a1a", "#404040", "#666666", "#8c8c8c", "#b3b3b3"],
};

/** More lines than this cannot be told apart: the ones with the most rows are drawn. */
const MAX_SERIES = 100;

const textOf = (value: unknown) => (value == null ? "" : String(value));
function numberOf(value: unknown): number | null {
  if (value == null) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

const blockOf = (map: ChartDslOptions) => (map.data as ChartDataBlock | undefined) ?? {};

/** The numbers a chart draws, in order. A line written in code with its numbers in it is not one of them. */
export function numbersOf(map: ChartDslOptions): string[] {
  return (blockOf(map).datasets ?? []).map((d) => d.field).filter((f): f is string => Boolean(f));
}

/** The rows of a bar chart nobody sorted, the largest first and no more of them than can be read; `hidden`: how many were left out. */
export function rowsOfBars(rows: Row[], map: ChartDslOptions, all: boolean): { rows: Row[]; hidden: number } {
  const first = numbersOf(map)[0];
  if (!first) return { rows, hidden: 0 };
  if (all || rows.length <= TOP_N_DEFAULT) return { rows: sortBarsDesc(rows, first), hidden: 0 };
  const top = clipTopN(rows, first, TOP_N_DEFAULT);
  return { rows: top.rows, hidden: top.hiddenCount };
}

export function chartDataFor(rows: Row[], map: ChartDslOptions, paletteName: string): DrawnChart {
  const type = (map.type as string | undefined) ?? "bar";
  const { labelField, seriesField, datasets: lines = [] } = blockOf(map);
  const palette = PALETTE_COLORS[paletteName] ?? [];
  const colorOf = (name: string, i: number) => (palette.length > 0 ? palette[i % palette.length] : colorForDataset(name, i));
  const labelOf = (row: Row) => (labelField ? textOf(row[labelField]) : "");
  // Many points in a line read better a little smoothed.
  const tensionFor = (points: number) => (type === "line" && points > 24 ? { tension: 0.3 } : {});

  const split = seriesField ? numbersOf(map)[0] : undefined;
  if (seriesField && split) {
    const labels = Array.from(new Set(rows.map(labelOf)));
    const count = new Map<string, number>();
    const values = new Map<string, number | null>();
    for (const row of rows) {
      const name = textOf(row[seriesField]);
      count.set(name, (count.get(name) ?? 0) + 1);
      values.set(`${name}\u0000${labelOf(row)}`, numberOf(row[split]));
    }
    let names = Array.from(count.keys());
    if (names.length > MAX_SERIES) names = names.sort((a, b) => count.get(b)! - count.get(a)!).slice(0, MAX_SERIES);
    return {
      labels,
      datasets: names.map((name, i) => ({
        label: name,
        // The column its numbers are from: its name says how they are written (`<rb-chart>`).
        field: split, splitBy: seriesField,
        data: labels.map((label) => values.get(`${name}\u0000${label}`) ?? null),
        backgroundColor: colorOf(name, i), borderColor: colorOf(name, i),
        ...tensionFor(labels.length),
      })),
    };
  }

  const labels = rows.map(labelOf);
  const isPie = type === "pie" || type === "doughnut";
  const radius = type === "bubble" ? radiusField(map) : undefined;
  const datasets = lines.map((line, i): Dataset => {
    const field = line.field;
    if (!field) return line as unknown as Dataset;
    const numbers = rows.map((row) => numberOf(row[field]));
    const data = radius
      ? numbers.map((y, at) => { const r = numberOf(rows[at][radius]); return r === null ? y : { y, r }; })
      : numbers;
    // Each slice of a pie is a category and has its own color; a line or a set of bars has one.
    if (isPie) return { label: field, field, data, backgroundColor: labels.map((_, at) => colorOf("", at)) };
    return { label: field, field, data, backgroundColor: colorOf(field, i), borderColor: colorOf(field, i), ...tensionFor(labels.length) };
  });
  return { labels, datasets: applyDatasetDslKeys(datasets, map, false) };
}

function radiusField(map: ChartDslOptions): string | undefined {
  return (map.bubbleSizeField ?? (map.options as { bubbleSizeField?: string } | undefined)?.bubbleSizeField) as string | undefined;
}
