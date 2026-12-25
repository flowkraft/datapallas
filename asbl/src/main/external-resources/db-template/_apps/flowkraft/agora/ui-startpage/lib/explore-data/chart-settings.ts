// The settings of a chart as they stand in its DSL, read and written one at a time: for the panel, and for what is picked from
// the data (`widget-settings.ts`). What a chart needs and Chart.js has no word for has a word of its own beside `type` (`sort`,
// `topN`, `stacked`, `goal`); an axis title, the ends of an axis and the legend are Chart.js's own, under `options`.
//
// Pure: a function that writes hands back a new Map, without the empty blocks a setting leaves behind when it goes.
import type { TimeBucket } from "@/lib/stores/canvas-store";
import { inText } from "./column-settings";
import type { ChartDataBlock, ChartDslOptions } from "./dsl-sync/chart-mapping";
import { formatOfColumn, namesCount, namesGoal, numberIn, wordsOf } from "./number-format";
import type { ChartKind } from "./smart-defaults";
import type { WidgetFacts } from "./widget-data";

export type ChartMap = ChartDslOptions;
export type ChartSeries = NonNullable<ChartDataBlock["datasets"]>[number];
type Dict = Record<string, unknown>;

const isDict = (v: unknown): v is Dict => typeof v === "object" && v !== null && !Array.isArray(v);
const isNothing = (v: unknown) => v === undefined || v === "" || (isDict(v) && Object.keys(v).length === 0);

// ── One setting ─────────────────────────────────────────────────────────────

function at(map: unknown, path: string[]): unknown {
  return path.reduce<unknown>((block, key) => (isDict(block) ? block[key] : undefined), map);
}

function put(block: Dict, [key, ...rest]: string[], value: unknown): Dict {
  const { [key]: was, ...others } = block;
  const next = rest.length > 0 ? put(isDict(was) ? was : {}, rest, value) : value;
  if (isNothing(next)) return others;
  return key in block ? { ...block, [key]: next } : { ...others, [key]: next };
}

/** Writes one setting; nothing (undefined or an empty text) takes it away. */
export const withKey = <K extends keyof ChartMap & string>(map: ChartMap, key: K, value: ChartMap[K] | undefined): ChartMap =>
  put(map, [key], value) as ChartMap;

/** One of Chart.js's own options, by the way to it: `optionAt(map, "scales", "y", "min")`. */
export const optionAt = (map: ChartMap, ...path: string[]): unknown => at(map.options, path);
export const withOption = (map: ChartMap, path: string[], value: unknown): ChartMap => put(map, ["options", ...path], value) as ChartMap;

// ── The columns ─────────────────────────────────────────────────────────────

export const xOf = (map: ChartMap): string | undefined => map.data?.labelField;
export const splitOf = (map: ChartMap): string | undefined => map.data?.seriesField;
/** The numbers that are drawn. A series written in code without a column has its numbers in it, and is not among them. */
export const seriesOf = (map: ChartMap): ChartSeries[] => (map.data?.datasets ?? []).filter((d) => typeof d?.field === "string" && d.field !== "");
export const numbersOf = (map: ChartMap): string[] => seriesOf(map).map((d) => d.field);

export const withColumns = (map: ChartMap, x: string | undefined, split: string | undefined): ChartMap =>
  put(put(map, ["data", "labelField"], x), ["data", "seriesField"], split) as ChartMap;

/** The numbers that are drawn. The ones written in code without a column stay after them. */
export function withSeries(map: ChartMap, series: ChartSeries[]): ChartMap {
  const drawn = new Set(seriesOf(map));
  const all = [...series, ...(map.data?.datasets ?? []).filter((d) => !drawn.has(d))];
  return put(map, ["data", "datasets"], all.length > 0 ? all : undefined) as ChartMap;
}

/** The numbers to draw. One that stays keeps its name, its type and its axis, and so does one that takes the place of another. */
export function withNumbers(map: ChartMap, numbers: string[]): ChartMap {
  const now = seriesOf(map);
  return withSeries(map, numbers.map((field, i) => {
    const own = now.find((d) => d.field === field);
    if (own) return own;
    const { label: _another, ...rest } = numbers.length === now.length && !numbers.includes(now[i]?.field) ? now[i] : ({} as ChartSeries);
    return { ...rest, field };
  }));
}

/** Another column in the place of one of the numbers. One that is drawn already changes places with it, and takes its name along;
 *  how it is drawn and on which axis belongs to the place. */
export function withNumberAt(map: ChartMap, at: number, column: string): ChartMap {
  const numbers = numbersOf(map);
  if (column === xOf(map)) return withColumns(withNumbers(map, numbers.map((n, i) => (i === at ? column : n))), numbers[at], splitOf(map));
  const from = numbers.indexOf(column);
  if (from < 0) return withNumbers(map, numbers.map((n, i) => (i === at ? column : n)));
  const now = seriesOf(map);
  const named = (place: ChartSeries, { field, label }: ChartSeries) => put({ ...place, field }, ["label"], label) as ChartSeries;
  return withSeries(map, now.map((d, i) => (i === at ? named(d, now[from]) : i === from ? named(d, now[at]) : d)));
}

/** Another column along X. One that gives the colors, or is one of the numbers, changes places with the one that was there. */
export function withXColumn(map: ChartMap, column: string | undefined): ChartMap {
  const [x, split, numbers] = [xOf(map), splitOf(map), numbersOf(map)];
  const at = column === undefined ? -1 : numbers.indexOf(column);
  if (at >= 0 && x !== undefined) return withNumberAt(map, at, x);
  return withColumns(map, column, column === split ? x : split);
}

/** One setting of one of the numbers. */
export const withSeriesKey = (map: ChartMap, i: number, key: "label" | "type" | "yAxisID", value: string | undefined): ChartMap =>
  withSeries(map, seriesOf(map).map((d, at) => (at === i ? (put(d as Dict, [key], value) as ChartSeries) : d)));

// ── Its kind and its axes ───────────────────────────────────────────────────

const PIES = new Set<string | undefined>(["pie", "doughnut"]);
/** The kinds that show one number, cut into parts or into steps. */
const PARTS = new Set<string | undefined>(["pie", "doughnut", "waterfall", "funnel"]);
const POINTS = new Set<string | undefined>(["scatter", "bubble"]);
/** The kinds with a name along one axis and numbers along the other. */
const NAMED = new Set<string | undefined>(["bar", "row", "line", "area", "combo"]);
export const isPie = (type: string | undefined): boolean => PIES.has(type);
export const hasParts = (type: string | undefined): boolean => PARTS.has(type);
export const isPoints = (type: string | undefined): boolean => POINTS.has(type);
export const isNamed = (type: string | undefined): boolean => NAMED.has(type);

/** The second axis for numbers, on the right. A number says so with `yAxisID`, whichever way the chart lies. */
const RIGHT_AXIS = "y1";
/** The name of that axis among the scales: a row chart has it on top. */
export const secondAxisOf = (type: string | undefined): string => (type === "row" ? "x1" : RIGHT_AXIS);
export const rightOf = (map: ChartMap): string[] => seriesOf(map).filter((d) => d.yAxisID === RIGHT_AXIS).map((d) => d.field);

/** The numbers that go by the right axis. */
export const withRight = (map: ChartMap, right: string[]): ChartMap =>
  withSeries(map, seriesOf(map).map((d) => put(d as Dict, ["yAxisID"], right.includes(d.field) ? RIGHT_AXIS : undefined) as ChartSeries));

/** How a number of a combo chart is drawn when nobody said: the first as bars, the others as lines over them (`<rb-chart>`). */
export const drawnAs = (map: ChartMap, i: number): string => seriesOf(map)[i]?.type ?? (i === 0 ? "bar" : "line");

/** The axes of a chart in Chart.js's names. A row chart lies on its side: its names stand along y. A pie has none. */
export function axesOf(type: string | undefined): { names: "x" | "y"; values: "x" | "y" } | null {
  if (isPie(type) || type === "funnel") return null;
  return type === "row" ? { names: "y", values: "x" } : { names: "x", values: "y" };
}

/** The kinds that are read by their shares: of all the slices, or of the first step. */
export const hasShares = (type: string | undefined): boolean => isPie(type) || type === "funnel";

/** What is written on the drawing. `undefined` in the DSL: the shares on a pie, both on a funnel, the numbers on a waterfall, nothing
 *  on any other chart. */
export const WRITTEN = ["percent", "number", "both", "none"] as const;
export type Written = (typeof WRITTEN)[number];
const writtenAlone = (type: string | undefined): Written => (isPie(type) ? "percent" : type === "funnel" ? "both" : type === "waterfall" ? "number" : "none");
export function writtenOf(map: ChartMap): Written {
  const said = map.valueLabels;
  return said === undefined ? writtenAlone(map.type) : said === true ? "number" : said === false ? "none" : said;
}
export const withWritten = (map: ChartMap, written: Written): ChartMap =>
  withKey(map, "valueLabels", written === writtenAlone(map.type) ? undefined : written === "number" ? true : written === "none" ? false : written);

/** The kinds whose bars or areas can stand on each other. */
export const canStack = (type: string | undefined): boolean => type === "bar" || type === "row" || type === "area";

/** Another kind of chart. What was set for an axis goes with it when a bar chart is laid on its side, and goes away with the axes. */
export function withType(map: ChartMap, type: ChartKind): ChartMap {
  const [from, to] = [axesOf(map.type), axesOf(type)];
  let next = withKey(map, "type", type);
  const isChange = map.type !== undefined && map.type !== type;
  if (isChange && !canStack(type)) next = withKey(next, "stacked", undefined);
  // What only the last kind had: its total, its trend, the shares written on it, an order that this one is never in.
  if (isChange && type !== "waterfall") next = withKey(next, "total", undefined);
  if (isChange && !isPoints(type)) next = withKey(next, "trendLine", undefined);
  if (isChange && !hasShares(type) && next.valueLabels !== true) next = withKey(next, "valueLabels", undefined);
  if (isChange && hasShares(type) && next.sort === "smallest") next = withKey(next, "sort", undefined);
  const scales = optionAt(map, "scales");
  if (!isDict(scales) || from?.values === to?.values) return next;
  next = withOption(next, ["scales"], undefined);
  if (!from || !to) return next;
  const { [from.names]: names, [from.values]: values, [secondAxisOf(map.type)]: second, ...others } = scales;
  const moved = Object.entries({ [to.names]: names, [to.values]: values, [secondAxisOf(type)]: second }).filter(([, scale]) => scale !== undefined);
  return withOption(next, ["scales"], { ...others, ...Object.fromEntries(moved) });
}

/** What is written along an axis. */
export const axisTitleOf = (map: ChartMap, axis: string): string => {
  const text = optionAt(map, "scales", axis, "title", "text");
  return typeof text === "string" ? text : "";
};
export const withAxisTitle = (map: ChartMap, axis: string, text: string): ChartMap =>
  withOption(map, ["scales", axis, "title"], text ? { ...(optionAt(map, "scales", axis, "title") as Dict | undefined), display: true, text } : undefined);

/** Where the axis of the numbers starts or ends, when it does not find that out for itself. */
export function axisEndOf(map: ChartMap, end: "min" | "max"): number | undefined {
  const axes = axesOf(map.type);
  const value = axes && optionAt(map, "scales", axes.values, end);
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}
export function withAxisEnd(map: ChartMap, end: "min" | "max", value: number | undefined): ChartMap {
  const axes = axesOf(map.type);
  return axes ? withOption(map, ["scales", axes.values, end], value) : map;
}

/** What is said about the names of a chart (their order, how many) or about its first number (its goal), with the title and the
 *  ends of the axis it stands on: about other columns it says nothing. */
type About = "names" | "values";
const ABOUT = { names: ["sort", "topN", "others"], values: ["goal", "goalLabel", "others"] };
function placesOf(map: ChartMap, about: About): string[][] {
  const axis = axesOf(map.type)?.[about];
  return [...ABOUT[about].map((key) => [key]), ...(axis ? ["title", "min", "max"].map((key) => ["options", "scales", axis, key]) : [])];
}
export const saidAbout = (map: ChartMap, about: About): unknown[] => placesOf(map, about).map((path) => at(map, path));
export const withoutSaid = (map: ChartMap, about: About): ChartMap =>
  placesOf(map, about).reduce<Dict>((next, path) => put(next, path, undefined), map) as ChartMap;

// ── On top of each other ────────────────────────────────────────────────────

export type Stacking = "off" | "on" | "percent";
export type Stacked = ChartMap["stacked"];

/** How the bars or the areas stand: areas on top of each other unless something says no, bars only when something says so. */
export function stackingOf(map: ChartMap): Stacking {
  if (map.stacked === "percent") return "percent";
  const axes = axesOf(map.type);
  const said = map.stacked ?? (axes ? optionAt(map, "scales", axes.values, "stacked") : undefined);
  return (typeof said === "boolean" ? said : map.type === "area") ? "on" : "off";
}

/** Writes how they stand. An author may have said it in Chart.js's words, which would stand over this one: they go. */
export function withStacking(map: ChartMap, stacking: Stacking): ChartMap {
  let next = map;
  for (const axis of ["x", "y"]) next = withOption(next, ["scales", axis, "stacked"], undefined);
  return withKey(next, "stacked", stacking === "percent" ? "percent" : stacking === "on");
}

// ── Its legend ──────────────────────────────────────────────────────────────

/** Where the legend stands. "auto": on top where there are several colors to tell apart, beside a wide pie. */
export const LEGENDS = ["auto", "top", "right", "bottom", "none"] as const;
export type Legend = (typeof LEGENDS)[number];

export function legendOf(map: ChartMap): Legend {
  const legend = optionAt(map, "plugins", "legend") as { display?: boolean; position?: string } | undefined;
  if (legend?.display === false) return "none";
  const place = LEGENDS.find((l) => l === legend?.position);
  return place ?? (legend?.display === true ? "top" : "auto");
}
export function withLegend(map: ChartMap, legend: Legend): ChartMap {
  const { display: _d, position: _p, ...own } = (optionAt(map, "plugins", "legend") ?? {}) as Dict;
  const said = legend === "auto" ? {} : legend === "none" ? { display: false } : { display: true, position: legend };
  return withOption(map, ["plugins", "legend"], { ...own, ...said });
}

/** A title written into the drawing, in code. */
export const innerTitleOf = (map: ChartMap): string => {
  const title = optionAt(map, "plugins", "title") as { display?: boolean; text?: unknown } | undefined;
  return title?.display !== false && typeof title?.text === "string" ? title.text : "";
};

// ── What its numbers and its names are ──────────────────────────────────────

/** Is each number of a column a step from the one before, as `amount_sum_change` is? */
export const isChange = (column: string): boolean => wordsOf(column).includes("change");

/** The numbers beside a goal: `target` says how much `revenue` should be, and is no bar of its own. */
export function actualNumbers(facts: WidgetFacts): string[] {
  const all = facts.numbers.map((c) => c.columnName);
  const actual = all.filter((n) => !namesGoal(n));
  return actual.length > 0 ? actual : all;
}

const valuesOf = (facts: WidgetFacts, column: string): number[] => facts.rows.map((r) => numberIn(r[column])).filter((n): n is number => n !== null);
/** The largest and the smallest number of these columns, or undefined without rows. */
export function endsOfNumbers(facts: WidgetFacts, columns: string[]): { min: number; max: number } | undefined {
  let [min, max] = [Infinity, -Infinity];
  for (const column of columns) for (const n of valuesOf(facts, column)) { if (n < min) min = n; if (n > max) max = n; }
  return min <= max ? { min, max } : undefined;
}

/** A line this many times smaller than the first one lies flat on the floor. */
const FLAT = 20;
/** The numbers that cannot share an axis with the first one: they are of another kind (money, a share, a count), or of another
 *  size. A name that says no kind, as `actual` beside `revenue_target`, leaves it to the size. */
export function onAnotherScale(facts: WidgetFacts, columns: string[]): string[] {
  const about = (column: string) => {
    const ends = endsOfNumbers(facts, [column]);
    const { format } = formatOfColumn(column, facts.rows.map((r) => r[column]));
    const isKnown = format === "currency" || format === "percent" || format === "percent100" || namesCount(column);
    return { kind: !isKnown ? undefined : format === "percent100" ? "percent" : format, size: ends ? Math.max(Math.abs(ends.min), Math.abs(ends.max)) : 0 };
  };
  const [first, ...others] = columns.map(about);
  return columns.slice(1).filter((_, i) => {
    const { kind, size } = others[i];
    return (kind !== undefined && first.kind !== undefined && kind !== first.kind) || (size > 0 && first.size > 0 && Math.max(size / first.size, first.size / size) >= FLAT);
  });
}

const DAYS_AND_MONTHS = /^(mon|tue|wed|thu|fri|sat|sun|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*$/i;
/** Do the names of a column have an order of their own: dates, hours, days of the week, "0-30 days"? */
export function isInOrder(facts: WidgetFacts, column: string): boolean {
  const dim = facts.shape.dims.find((d) => d.name === column);
  if (!dim || dim.kind === "id") return false;
  if (dim.kind === "temporal" || dim.isExtraction || dim.kind === "measure") return true;
  const names = facts.rows.map((r) => r[column]).filter((v) => v !== null && v !== undefined && v !== "");
  return names.length > 0 && (names.every((v) => typeof v === "number" || /^[<>≤≥]?\s*\d/.test(String(v))) || names.every((v) => DAYS_AND_MONTHS.test(String(v))));
}

// ── What it is called ───────────────────────────────────────────────────────

const PER: Partial<Record<TimeBucket, string>> = {
  day: "per day", week: "per week", month: "per month", quarter: "per quarter", year: "per year",
  "day-of-week": "by day of the week", "hour-of-day": "by hour of the day", "month-of-year": "by month of the year", "quarter-of-year": "by quarter of the year",
};
/** Several names in one sentence: "a, b and c". */
const listed = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0]);

/** One row of a table called by a plural: "warehouse" of "Warehouses". Nothing for a name that is none, as "Inventory". */
const oneOf = (table: string | undefined): string | undefined =>
  table && /[^sui]s$/i.test(table) ? inText(table).replace(/ies$/, "y").replace(/(ss|[tp]us|x|ch|sh)es$/, "$1").replace(/([^su])s$/, "$1") : undefined;

/** What the numbers are by, in a title. The column "name" of the warehouses: "Capacity by warehouse" says more than "by name". */
export const inTitle = (name: string, facts: WidgetFacts): string => (name === "Name" && oneOf(facts.tableTitle)) || inText(name);

/** Numbers by names, as a person would say it: "Revenue per month", "Orders by channel and status", "Revenue, cost and 2 more". */
export function titleOfNumbers(numbers: string[], names: string[], facts: WidgetFacts, nameOf: (column: string) => string): string {
  if (numbers.length === 0) return "";
  const said = listed(numbers.length > 3 ? [...numbers.slice(0, 2), `${numbers.length - 2} more`] : numbers);
  const [x, ...others] = names;
  if (x === undefined) return said;
  const bucket = facts.buckets[x] ?? (Object.keys(PER).find((b) => b === x.toLowerCase()) as TimeBucket | undefined);
  const along = (bucket && PER[bucket]) ?? (facts.shape.dims.some((d) => d.name === x && d.kind === "temporal") ? "over time" : undefined);
  const rest = others.map((name) => inTitle(nameOf(name), facts));
  if (!along) return `${said} by ${listed([inTitle(nameOf(x), facts), ...rest])}`;
  return rest.length > 0 ? `${said} ${along} ${along.startsWith("by ") ? "and" : "by"} ${listed(rest)}` : `${said} ${along}`;
}

/** What a chart shows, as a person would say it: "Revenue per month", "Orders by channel and status", "Profit against discount". */
export function titleOfChart(map: ChartMap, facts: WidgetFacts, nameOf: (column: string) => string): string {
  const [x, split] = [xOf(map), splitOf(map)];
  const series = seriesOf(map);
  if (x === undefined || series.length === 0) return "";
  // A name somebody gave stays as they wrote it.
  const [first, ...others] = series.map((d, i) => d.label || (i === 0 ? nameOf(d.field) : inText(nameOf(d.field))));
  if (isPoints(map.type)) return `${first} against ${inText(nameOf(x))}`;
  return titleOfNumbers([first, ...others], split === undefined ? [x] : [x, split], facts, nameOf);
}

// ── Its order ───────────────────────────────────────────────────────────────

export type ChartSort = NonNullable<ChartMap["sort"]>;
/** The kinds that put their names in an order. Points stand where their numbers say. */
export const canSort = (type: string | undefined): boolean => !isPoints(type);
