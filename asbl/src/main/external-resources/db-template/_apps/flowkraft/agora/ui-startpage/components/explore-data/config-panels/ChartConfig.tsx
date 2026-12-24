"use client";

import type { WidgetDisplayConfig } from "@/lib/stores/canvas-store";

// ── Heroicon wrapper components used in CHART_TYPES array ────────────────────
const _BarChart3 = ({ className }: { className?: string }) => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className={className}><path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 0 1 3 19.875v-6.75ZM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V8.625ZM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V4.125Z" /></svg>
);
const _TrendingUp = ({ className }: { className?: string }) => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className={className}><path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18 9 11.25l4.306 4.306a11.95 11.95 0 0 1 5.814-5.518l2.74-1.22m0 0-5.94-2.281m5.94 2.28-2.28 5.941" /></svg>
);
const _PieChart = ({ className }: { className?: string }) => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className={className}><path strokeLinecap="round" strokeLinejoin="round" d="M10.5 6a7.5 7.5 0 1 0 7.5 7.5h-7.5V6Z" /><path strokeLinecap="round" strokeLinejoin="round" d="M13.5 10.5H21A7.5 7.5 0 0 0 13.5 3v7.5Z" /></svg>
);
const _Circle = ({ className }: { className?: string }) => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className={className}><circle cx="12" cy="12" r="9" /></svg>
);
const _Filter = ({ className }: { className?: string }) => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className={className}><path strokeLinecap="round" strokeLinejoin="round" d="M12 3c2.755 0 5.455.232 8.083.678.533.09.917.556.917 1.096v1.044a2.25 2.25 0 0 1-.659 1.591l-5.432 5.432a2.25 2.25 0 0 0-.659 1.591v2.927a2.25 2.25 0 0 1-1.244 2.013L9.75 21v-6.568a2.25 2.25 0 0 0-.659-1.591L3.659 7.409A2.25 2.25 0 0 1 3 5.818V4.774c0-.54.384-1.006.917-1.096A48.32 48.32 0 0 1 12 3Z" /></svg>
);
const _AlignStartHorizontal = ({ className }: { className?: string }) => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className={className}><path strokeLinecap="round" strokeLinejoin="round" d="M3 9.75h18M3 9.75v4.5M3 9.75V5.25m0 4.5h4.5m13.5 0h-9" /></svg>
);
const _AreaChart = ({ className }: { className?: string }) => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className={className}><path strokeLinecap="round" strokeLinejoin="round" d="M3 3v18h18" /><path strokeLinecap="round" strokeLinejoin="round" d="M3 18 9 12l3 3 6-6 3 3" /></svg>
);
const _Combine = ({ className }: { className?: string }) => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className={className}><path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 0 1 3 19.875v-6.75ZM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V8.625Z" /></svg>
);
const _Disc3 = ({ className }: { className?: string }) => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className={className}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="2" /></svg>
);
const _BoxSelect = ({ className }: { className?: string }) => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className={className}><rect x="3" y="6" width="18" height="12" rx="1" /><line x1="12" y1="6" x2="12" y2="18" /><line x1="3" y1="12" x2="21" y2="12" /></svg>
);
const _BarChart2 = ({ className }: { className?: string }) => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className={className}><path strokeLinecap="round" strokeLinejoin="round" d="M3 4.125C3 3.504 3.504 3 4.125 3h2.25c.621 0 1.125.504 1.125 1.125v17.25c0 .621-.504 1.125-1.125 1.125h-2.25A1.125 1.125 0 0 1 3 21.375V4.125ZM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v12.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V8.625ZM16.5 13.125c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v8.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125v-8.25Z" /></svg>
);
import type { WidgetFacts } from "@/lib/explore-data/widget-data";
import { isSensibleChartSubtype, rankChartSubtypes } from "@/lib/explore-data/smart-defaults";
import {
  ButtonsSetting, ChoiceGrid, ColumnSetting, ListSetting, MoreOptions, NumberSetting, SwatchesSetting, SwitchSetting, TextSetting,
} from "./parts";
import type { ChartDslOptions, ChartDataBlock } from "@/lib/explore-data/dsl-sync/chart-mapping";

/**
 * ============================================================================
 * 📖 LLM / AI ASSISTANTS — READ FIRST
 *
 *   bkend/server/src/main/java/com/flowkraft/reporting/dsl/common/
 *     DSLPrinciplesReadme.java
 *
 * Especially Principle 4: every UI gesture in this Display tab panel mutates
 * the canonical DSL Map at displayConfig.dslConfig — never the old structured
 * fields (chartType, xFields, yFields, chartTitle, etc., now removed).
 * ============================================================================
 */

export const PALETTES = [
  { id: "default", label: "Default", colors: ["#4e79a7","#f28e2b","#e15759","#76b7b2","#59a14f"] },
  { id: "warm",    label: "Warm",    colors: ["#d62728","#ff7f0e","#ffbb78","#8c564b","#e377c2"] },
  { id: "cool",    label: "Cool",    colors: ["#1f77b4","#aec7e8","#2ca02c","#9467bd","#17becf"] },
  { id: "pastel",  label: "Pastel",  colors: ["#a8dadc","#f4a261","#e9c46a","#2a9d8f","#e76f51"] },
  { id: "mono",    label: "Mono",    colors: ["#1a1a1a","#555","#888","#aaa","#ccc"] },
] as const;

export const CHART_TYPES = [
  { type: "bar",       icon: _BarChart3,            label: "Bar" },
  { type: "row",       icon: _AlignStartHorizontal, label: "Row" },
  { type: "line",      icon: _TrendingUp,           label: "Line" },
  { type: "area",      icon: _AreaChart,            label: "Area" },
  { type: "combo",     icon: _Combine,              label: "Combo" },
  { type: "scatter",   icon: _Circle,               label: "Scatter" },
  { type: "bubble",    icon: _Disc3,                label: "Bubble" },
  { type: "pie",       icon: _PieChart,             label: "Pie" },
  { type: "doughnut",  icon: _Circle,               label: "Donut" },
  { type: "boxplot",   icon: _BoxSelect,            label: "Box" },
  { type: "waterfall", icon: _BarChart2,            label: "Waterfall" },
  { type: "funnel",    icon: _Filter,               label: "Funnel" },
];

interface ChartConfigProps {
  config: WidgetDisplayConfig;
  facts: WidgetFacts;
  onChange: (config: WidgetDisplayConfig) => void;
}

function readDslMap(config: WidgetDisplayConfig): ChartDslOptions {
  return (config.dslConfig as ChartDslOptions) ?? {};
}

function setDslMap(
  config: WidgetDisplayConfig,
  next: ChartDslOptions,
  onChange: (c: WidgetDisplayConfig) => void,
): void {
  onChange({ ...config, dslConfig: next });
}

/** Read y-axis fields from the canonical Map: datasets[].field. */
function readYFields(map: ChartDslOptions): string[] {
  const data = (map.data as ChartDataBlock | undefined) ?? {};
  return (data.datasets ?? []).map((d) => d.field).filter((f): f is string => Boolean(f));
}

/** Replace the data block's labelField + seriesField from the new xFields[]. */
function writeXFields(map: ChartDslOptions, xFields: string[]): ChartDslOptions {
  const data: ChartDataBlock = { ...((map.data as ChartDataBlock | undefined) ?? {}) };
  if (xFields[0]) data.labelField = xFields[0]; else delete data.labelField;
  if (xFields[1]) data.seriesField = xFields[1]; else delete data.seriesField;
  const next: ChartDslOptions = { ...map };
  if (data.labelField || data.seriesField || (data.datasets && data.datasets.length > 0)) next.data = data;
  else delete next.data;
  return next;
}

/** Replace the data block's datasets from the new yFields[]. A measure that stays keeps its
 *  entry whole (its name, its type, its axis), as the widget's own auto-pick does. */
function writeYFields(map: ChartDslOptions, yFields: string[]): ChartDslOptions {
  const data: ChartDataBlock = { ...((map.data as ChartDataBlock | undefined) ?? {}) };
  const kept = data.datasets ?? [];
  if (yFields.length > 0) data.datasets = yFields.map((f) => kept.find((d) => d.field === f) ?? { field: f, label: f });
  else delete data.datasets;
  const next: ChartDslOptions = { ...map };
  if (data.labelField || data.seriesField || (data.datasets && data.datasets.length > 0)) next.data = data;
  else delete next.data;
  return next;
}

/** Read the chart title (`options.plugins.title.text`). */
function readTitle(map: ChartDslOptions): string {
  const opts = map.options as Record<string, unknown> | undefined;
  const plugins = opts?.plugins as Record<string, unknown> | undefined;
  const title = plugins?.title as Record<string, unknown> | undefined;
  return typeof title?.text === "string" ? title.text : "";
}

/** Read legend setting: "show" | "hide" | "auto" (auto = key absent). */
function readLegend(map: ChartDslOptions): "auto" | "show" | "hide" {
  const opts = map.options as Record<string, unknown> | undefined;
  const plugins = opts?.plugins as Record<string, unknown> | undefined;
  const legend = plugins?.legend as Record<string, unknown> | undefined;
  if (legend === undefined) return "auto";
  if (typeof legend.display === "boolean") return legend.display ? "show" : "hide";
  return "auto";
}

/** Read whether the chart writes its values on itself (`options.plugins.rbValueLabels.display`, #24). */
export function readValueLabels(map: ChartDslOptions): boolean {
  const opts = map.options as Record<string, unknown> | undefined;
  const plugins = opts?.plugins as Record<string, unknown> | undefined;
  return (plugins?.rbValueLabels as Record<string, unknown> | undefined)?.display === true;
}

/** The number formats a chart can be written in (#26), the ones a table column and a KPI know. */
export const CHART_NUMBER_FORMATS = [
  { value: "", label: "Auto" },
  { value: "number", label: "Number (1,234)" },
  { value: "currency", label: "Currency ($1,234.00)" },
  { value: "percent", label: "Percent (0.34 is 34%)" },
  { value: "compact", label: "Compact (1.2K)" },
] as const;

/** Read the chart's number format (`options.rbNumberFormat`); "" when Chart.js writes the numbers. */
export function readNumberFormat(map: ChartDslOptions): string {
  const fmt = (map.options as Record<string, unknown> | undefined)?.rbNumberFormat;
  return typeof fmt === "string" && CHART_NUMBER_FORMATS.some((f) => f.value === fmt) ? fmt : "";
}

/** Set or clear the chart's number format, pruning what it empties. */
export function setNumberFormat(map: ChartDslOptions, fmt: string): ChartDslOptions {
  const opts = { ...((map.options as Record<string, unknown> | undefined) ?? {}) };
  if (fmt) opts.rbNumberFormat = fmt;
  else delete opts.rbNumberFormat;
  const next: ChartDslOptions = { ...map };
  if (Object.keys(opts).length > 0) next.options = opts;
  else delete next.options;
  return next;
}

/** Read the chart's top N (`options.rbTopN`, #29); undefined when every row is drawn. */
export function readTopN(map: ChartDslOptions): number | undefined {
  const n = (map.options as Record<string, unknown> | undefined)?.rbTopN;
  return typeof n === "number" && Number.isInteger(n) && n >= 1 ? n : undefined;
}

/** Set or clear the chart's top N, pruning what it empties. */
export function setTopN(map: ChartDslOptions, n: number | undefined): ChartDslOptions {
  const opts = { ...((map.options as Record<string, unknown> | undefined) ?? {}) };
  if (n !== undefined) opts.rbTopN = n;
  else delete opts.rbTopN;
  const next: ChartDslOptions = { ...map };
  if (Object.keys(opts).length > 0) next.options = opts;
  else delete next.options;
  return next;
}

/** The chart types a top N folds (one value per category): bars, rows, pies and donuts. */
export const TOP_N_TYPES = new Set(["bar", "row", "pie", "doughnut"]);

/** How a chart stacks (#25): not at all, stacked, or each stack as 100%. An area chart stacks
 *  unless it says `stacked false`; a bar chart only when it says `stacked true`. */
export type StackMode = "off" | "on" | "percent";
export function readStackMode(map: ChartDslOptions, chartType: string): StackMode {
  const opts = map.options as Record<string, unknown> | undefined;
  if (opts?.rbStack100 === true) return "percent";
  const y = (opts?.scales as Record<string, unknown> | undefined)?.y as Record<string, unknown> | undefined;
  if (chartType === "area") return y?.stacked === false ? "off" : "on";
  return y?.stacked === true ? "on" : "off";
}

/** Write a stack mode into the Map, pruning what it empties, so "as it was" reads as it did. */
export function setStackMode(map: ChartDslOptions, mode: StackMode, chartType: string): ChartDslOptions {
  // An area stacks by itself: on is the keys gone, off is said out loud.
  let next = setStackedOption(map, chartType === "area" ? false : mode !== "off");
  const opts = { ...((next.options as Record<string, unknown> | undefined) ?? {}) };
  if (mode === "percent") opts.rbStack100 = true;
  else delete opts.rbStack100;
  if (chartType === "area" && mode === "off") {
    const scales = { ...((opts.scales as Record<string, unknown> | undefined) ?? {}) };
    scales.y = { ...((scales.y as Record<string, unknown> | undefined) ?? {}), stacked: false };
    opts.scales = scales;
  }
  next = { ...next };
  if (Object.keys(opts).length > 0) next.options = opts;
  else delete next.options;
  return next;
}

/** Read whether the bars stack (`options.scales.y.stacked`; absent means they do not). */
export function readStacked(map: ChartDslOptions): boolean {
  const opts = map.options as Record<string, unknown> | undefined;
  const scales = opts?.scales as Record<string, unknown> | undefined;
  const y = scales?.y as Record<string, unknown> | undefined;
  return y?.stacked === true;
}

/** Update options.scales.{x,y}.stacked immutably, pruning what it empties. */
export function setStackedOption(map: ChartDslOptions, stacked: boolean): ChartDslOptions {
  const opts = { ...((map.options as Record<string, unknown> | undefined) ?? {}) };
  const scales = { ...((opts.scales as Record<string, unknown> | undefined) ?? {}) };
  for (const axis of ["x", "y"] as const) {
    const one = { ...((scales[axis] as Record<string, unknown> | undefined) ?? {}) };
    if (stacked) one.stacked = true;
    else delete one.stacked;
    if (Object.keys(one).length > 0) scales[axis] = one;
    else delete scales[axis];
  }
  if (Object.keys(scales).length > 0) opts.scales = scales;
  else delete opts.scales;
  const next: ChartDslOptions = { ...map };
  if (Object.keys(opts).length > 0) next.options = opts;
  else delete next.options;
  return next;
}

/** The axis a chart's values are measured along: a row chart lays its bars along x. A pie, a
 *  donut and a funnel have no value axis to bound. */
export function valueAxisOf(chartType: string): "x" | "y" | null {
  if (chartType === "pie" || chartType === "doughnut" || chartType === "funnel") return null;
  return chartType === "row" ? "x" : "y";
}

/** One end of the value axis (`options.scales.<axis>.min|max`); undefined when Chart.js picks it. */
export function readAxisBound(map: ChartDslOptions, axis: "x" | "y", bound: "min" | "max"): number | undefined {
  const opts = map.options as Record<string, unknown> | undefined;
  const scales = opts?.scales as Record<string, unknown> | undefined;
  const value = (scales?.[axis] as Record<string, unknown> | undefined)?.[bound];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/** Set or clear one end of an axis immutably, pruning what it empties. */
export function setAxisBound(
  map: ChartDslOptions,
  axis: "x" | "y",
  bound: "min" | "max",
  value: number | undefined,
): ChartDslOptions {
  const opts = { ...((map.options as Record<string, unknown> | undefined) ?? {}) };
  const scales = { ...((opts.scales as Record<string, unknown> | undefined) ?? {}) };
  const one = { ...((scales[axis] as Record<string, unknown> | undefined) ?? {}) };
  if (value === undefined) delete one[bound];
  else one[bound] = value;
  if (Object.keys(one).length > 0) scales[axis] = one;
  else delete scales[axis];
  if (Object.keys(scales).length > 0) opts.scales = scales;
  else delete opts.scales;
  const next: ChartDslOptions = { ...map };
  if (Object.keys(opts).length > 0) next.options = opts;
  else delete next.options;
  return next;
}

/** A new chart type can measure its values along the other axis (bar to row): the bounds go with them,
 *  and go away for a type that has no value axis. */
export function moveAxisBounds(map: ChartDslOptions, from: "x" | "y" | null, to: "x" | "y" | null): ChartDslOptions {
  if (from === null || from === to) return map;
  let next = map;
  for (const bound of ["min", "max"] as const) {
    const value = readAxisBound(map, from, bound);
    if (value === undefined) continue;
    next = setAxisBound(next, from, bound, undefined);
    if (to !== null) next = setAxisBound(next, to, bound, value);
  }
  return next;
}

/** Update options.plugins.* immutably. */
function setPluginOption(map: ChartDslOptions, key: "title" | "legend" | "rbValueLabels", value: unknown): ChartDslOptions {
  const opts = { ...((map.options as Record<string, unknown> | undefined) ?? {}) };
  const plugins = { ...((opts.plugins as Record<string, unknown> | undefined) ?? {}) };
  if (value === undefined) delete plugins[key];
  else plugins[key] = value;
  if (Object.keys(plugins).length > 0) opts.plugins = plugins;
  else delete opts.plugins;
  const next: ChartDslOptions = { ...map };
  if (Object.keys(opts).length > 0) next.options = opts;
  else delete next.options;
  return next;
}

/** The right-hand axis a combo chart's series can be put on (Chart.js scale id). */
export const RIGHT_AXIS = "y1";

/** The draw type a combo series has when none is set: the first bars, the rest lines (`RbChart`). */
export function comboSeriesType(datasets: ChartDataBlock["datasets"], idx: number): string {
  return datasets?.[idx]?.type ?? (idx === 0 ? "bar" : "line");
}

/** One key of one series (`data.datasets[idx]`), set or, with `undefined` or "", taken away. */
export function setSeriesKey(
  map: ChartDslOptions,
  idx: number,
  key: "label" | "type" | "yAxisID",
  value: string | undefined,
): ChartDslOptions {
  const data: ChartDataBlock = { ...((map.data as ChartDataBlock | undefined) ?? {}) };
  const datasets = (data.datasets ?? []).map((d) => ({ ...d }));
  if (!datasets[idx]) return map;
  if (value === undefined || value === "") delete datasets[idx][key];
  else datasets[idx][key] = value;
  data.datasets = datasets;
  return { ...map, data };
}

/**
 * A series on the right axis or back on the left. The right axis is `options.scales.y1`: drawn
 * on the right, with no grid lines of its own across the chart. It stays as long as a series uses
 * it - an author's own settings on it (a title) kept - and goes with the last one.
 */
export function setSeriesOnRightAxis(map: ChartDslOptions, idx: number, on: boolean): ChartDslOptions {
  const next = setSeriesKey(map, idx, "yAxisID", on ? RIGHT_AXIS : undefined);
  const used = ((next.data as ChartDataBlock | undefined)?.datasets ?? []).some((d) => d.yAxisID === RIGHT_AXIS);
  const opts = { ...((next.options as Record<string, unknown> | undefined) ?? {}) };
  const scales = { ...((opts.scales as Record<string, unknown> | undefined) ?? {}) };
  if (used) {
    const right = { ...((scales[RIGHT_AXIS] as Record<string, unknown> | undefined) ?? {}) };
    right.position = "right";
    if (right.grid === undefined) right.grid = { drawOnChartArea: false };
    scales[RIGHT_AXIS] = right;
  } else {
    delete scales[RIGHT_AXIS];
  }
  if (Object.keys(scales).length > 0) opts.scales = scales;
  else delete opts.scales;
  const out: ChartDslOptions = { ...next };
  if (Object.keys(opts).length > 0) out.options = opts;
  else delete out.options;
  return out;
}

/** One number of the chart: its column, and with several of them the name each has in the legend. */
function SeriesSetting({ map, at, facts, taken, isCombo, onChange }: {
  map: ChartDslOptions; at: number; facts: WidgetFacts;
  /** The columns that stand somewhere else in the chart. */
  taken: string[];
  isCombo: boolean; onChange: (map: ChartDslOptions) => void;
}) {
  const fields = readYFields(map);
  const field = fields[at];
  const datasets = (map.data as ChartDataBlock | undefined)?.datasets ?? [];
  const isOneOfMany = fields.length > 1;
  return (
    <div className="space-y-1">
      <ColumnSetting
        id={`selectChartYAxis-${at}`} label={at === 0 ? "Y axis" : "and"} value={field}
        columns={facts.numbers.filter((c) => c.columnName === field || !taken.includes(c.columnName))}
        onChange={(v) => { if (v) onChange(writeYFields(map, fields.map((f, i) => (i === at ? v : f)))); }}
      >
        {isOneOfMany && <SmallButton id={`btnRemoveChartYAxis-${at}`} label={`Take ${field} out`} path="M6 18 18 6M6 6l12 12"
          onClick={() => onChange(writeYFields(map, fields.filter((_, i) => i !== at)))} />}
      </ColumnSetting>
      {isOneOfMany && (
        <TextSetting id={`inputChartSeriesLabel-${at}`} label="Name" value={datasets[at]?.label === field ? "" : datasets[at]?.label ?? ""} placeholder={field}
          onChange={(v) => onChange(setSeriesKey(map, at, "label", v || field))} />
      )}
      {isCombo && isOneOfMany && (
        <>
          <ButtonsSetting id={`btnChartSeriesType-${at}`} label="Drawn as" value={comboSeriesType(datasets, at)}
            options={[{ value: "bar", label: "Bars" }, { value: "line", label: "Line" }]} onChange={(v) => onChange(setSeriesKey(map, at, "type", v))} />
          <SwitchSetting id={`chkChartSeriesRightAxis-${at}`} label="On its own axis, right" value={datasets[at]?.yAxisID === RIGHT_AXIS}
            onChange={(on) => onChange(setSeriesOnRightAxis(map, at, on))} />
        </>
      )}
    </div>
  );
}

function SmallButton({ id, label, path, onClick }: { id: string; label: string; path: string; onClick: () => void }) {
  return (
    <button id={id} type="button" aria-label={label} title={label} onClick={onClick}
      className="shrink-0 rounded p-1 text-base-content/60 hover:bg-base-200 hover:text-base-content focus-visible:outline-2 focus-visible:outline-primary/60">
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="h-3 w-3"><path strokeLinecap="round" strokeLinejoin="round" d={path} /></svg>
    </button>
  );
}

const LEGEND_OPTIONS = [{ value: "auto", label: "Auto" }, { value: "show", label: "Show" }, { value: "hide", label: "Hide" }] as const;
const STACK_OPTIONS = [{ value: "off", label: "Off" }, { value: "on", label: "On" }, { value: "percent", label: "100 %" }] as const;

export function ChartConfig({ config, facts, onChange }: ChartConfigProps) {
  const map = readDslMap(config);
  const write = (next: ChartDslOptions) => setDslMap(config, next, onChange);

  const chartType = (map.type as string | undefined) ?? "bar";
  const [x, splitBy] = [(map.data as ChartDataBlock | undefined)?.labelField, (map.data as ChartDataBlock | undefined)?.seriesField];
  const yFields = readYFields(map);
  const bubbleSize = (map.bubbleSizeField ?? (map.options as { bubbleSizeField?: string } | undefined)?.bubbleSizeField) as string | undefined;
  const isPoints = chartType === "scatter" || chartType === "bubble";

  const setX = (column: string | undefined) => write(writeXFields(map, column === splitBy ? [column!, x!] : [column ?? "", splitBy ?? ""]));
  const setSplit = (column: string | undefined) => write(writeXFields(map, column !== undefined && column === x ? [splitBy!, column] : [x ?? "", column ?? ""]));

  // Rows named by two columns need both, one along the axis and one as colors. Where the first one names every row by itself
  // (a product's number and its name), colors are a choice.
  const canSplit = !isPoints && facts.dims.length > 1 && yFields.length <= 1;
  const isSplitFree = facts.rowCount !== undefined && x !== undefined && facts.cardinality[x] === facts.rowCount;
  const freeNumber = facts.numbers.map((c) => c.columnName).find((n) => n !== x && !yFields.includes(n));
  const canAddNumber = freeNumber !== undefined && !isPoints && !splitBy && yFields.length > 0;

  const valueAxis = valueAxisOf(chartType);
  const axisMin = valueAxis ? readAxisBound(map, valueAxis, "min") : undefined;
  const axisMax = valueAxis ? readAxisBound(map, valueAxis, "max") : undefined;
  // The axis bounds are Chart.js's own `scales.<axis>.min|max`, in the same Map the published page reads.
  const setAxis = (bound: "min" | "max", value: number | undefined) => { if (valueAxis) write(setAxisBound(map, valueAxis, bound, value)); };
  // Stacking is offered where there is something to stack: an area chart, and bars or rows split by
  // a second column or carrying several measures.
  const canStack = chartType === "area" || ((chartType === "bar" || chartType === "row") && (!!splitBy || yFields.length >= 2));
  // The setting is gone when it is off, so a dashboard that never used it reads exactly as it did.
  const setClicksFilter = (on: boolean) => {
    const { clicksFilter: _was, ...rest } = map as Record<string, unknown>;
    write((on ? { ...rest, clicksFilter: true } : rest) as ChartDslOptions);
  };
  const setPalette = (id: string) => {
    const { palette: _was, ...rest } = map as Record<string, unknown>;
    write((id !== "default" ? { ...rest, palette: id } : rest) as ChartDslOptions);
  };

  const best = rankChartSubtypes(facts.dims, facts.numbers, facts)[0];
  const choices = CHART_TYPES.map(({ type, icon, label }) => {
    const { sensible, reason } = isSensibleChartSubtype(type, facts.dims, facts.numbers, facts.rowCount);
    return { value: type, label, Icon: icon, needs: sensible ? undefined : reason, best: type === best };
  });

  return (
    <div id="configPanel-chart" className="space-y-1.5">
      {/* A bar chart turned into a row chart keeps its axis bounds, now on x (`moveAxisBounds`). */}
      <ChoiceGrid id="btnChartType" label="Chart type" value={chartType} choices={choices} columns={4}
        onPick={(type) => write(moveAxisBounds({ ...map, type }, valueAxisOf(chartType), valueAxisOf(type)))} />

      {chartType === "boxplot" && (
        <p className="text-[11px] text-base-content/60">
          A box is worked out from many rows: leave Summarize empty in the Data tab.
        </p>
      )}

      <ColumnSetting id="selectChartXAxis-0" label="X axis" value={x} onChange={setX}
        columns={isPoints ? facts.numbers.filter((c) => c.columnName === x || !yFields.includes(c.columnName)) : facts.dims}
        others={isPoints ? [] : facts.numbers.filter((c) => c.columnName === x || !yFields.includes(c.columnName))} />
      {canSplit && (
        <ColumnSetting id="selectChartXAxis-1" label="Colors by" value={splitBy} columns={facts.dims}
          none={isSplitFree ? "Nothing" : undefined} onChange={setSplit} />
      )}
      {yFields.map((field, i) => (
        <SeriesSetting key={`${i}-${field}`} map={map} at={i} facts={facts} taken={[x ?? "", ...yFields]} isCombo={chartType === "combo"} onChange={write} />
      ))}
      {canAddNumber && (
        <button id="btnAddChartYAxis" type="button" onClick={() => write(writeYFields(map, [...yFields, freeNumber]))}
          className="ml-[7.5rem] block text-[11px] text-base-content/60 hover:text-base-content">
          + Another number
        </button>
      )}
      {chartType === "bubble" && (
        <ColumnSetting id="selectChartBubbleSize" label="Bubble size" value={bubbleSize} columns={facts.numbers}
          onChange={(v) => { if (v) write({ ...map, bubbleSizeField: v }); }} />
      )}

      <TextSetting id="inputChartTitle" label="Chart title" value={readTitle(map)}
        onChange={(v) => write(setPluginOption(map, "title", v ? { display: true, text: v } : undefined))} />
      {/* The number format is read by rb-chart for the value axis, the tooltips and the labels (#26). */}
      <ListSetting id="selectChartNumberFormat" label="Number format" value={readNumberFormat(map)} options={CHART_NUMBER_FORMATS} onChange={(v) => write(setNumberFormat(map, v))} />
      <SwatchesSetting id="btnChartPalette" label="Colors" value={(map.palette as string | undefined) ?? "default"} sets={PALETTES} onChange={setPalette} />
      <ButtonsSetting id="btnChartLegend" label="Legend" value={readLegend(map)} options={LEGEND_OPTIONS}
        onChange={(v) => write(setPluginOption(map, "legend", v === "auto" ? undefined : { display: v === "show" }))} />
      {/* The data labels are the rb-chart plugin's own option, in the same Map the published page reads;
          off takes the key away, so a chart that never had them reads exactly as it did. */}
      <SwitchSetting id="chkChartLabels" label="Write the numbers on the chart" value={readValueLabels(map)}
        onChange={(on) => write(setPluginOption(map, "rbValueLabels", on ? { display: true } : undefined))} />
      {canStack && <ButtonsSetting id="btnChartStacked" label="Stacked" value={readStackMode(map, chartType)} options={STACK_OPTIONS} onChange={(v) => write(setStackMode(map, v, chartType))} />}
      {TOP_N_TYPES.has(chartType) && (
        <NumberSetting id="inputChartTopN" label="Show the top" value={readTopN(map)} placeholder="all" unit="then Other"
          rules={{ whole: true, atLeast: 1 }} onChange={(v) => write(setTopN(map, v))} />
      )}
      {/* A widget's one interaction setting: its clicks make a selection, exactly as a slicer's do
          (`slicer-filters.ts`). Off until it is ticked, so no dashboard changes by itself. */}
      <SwitchSetting id="chkChartClicksFilter" label="Clicks filter the dashboard" value={(map.clicksFilter as boolean | undefined) === true} onChange={setClicksFilter} />

      {valueAxis && (
        <MoreOptions changed={[axisMin, axisMax].filter((v) => v !== undefined).length}>
          <NumberSetting id="inputChartAxisMin" label="Axis minimum" value={axisMin} onChange={(v) => setAxis("min", v)}
            rules={{ below: { value: axisMax, name: "the maximum" } }} />
          <NumberSetting id="inputChartAxisMax" label="Axis maximum" value={axisMax} onChange={(v) => setAxis("max", v)}
            rules={{ above: { value: axisMin, name: "the minimum" } }} />
        </MoreOptions>
      )}
    </div>
  );
}
