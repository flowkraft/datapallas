// What a widget can be shown as: for every type, and for every kind of chart, what the data lacks for it, in the words of the
// person who looks at it ("a date and a number"), and which one shows the data best. The panel marks and disables by it, the
// widget says it, and what a widget starts as comes from it.
//
// Two rules hold it together. What fits draws a true result: a gauge never shows the first of many rows. And no name counts
// for more than another because a filter left few of them: a dashboard does not change its shape when somebody filters it.
//
// Pure: no React, no store, no request.

import type { WidgetDisplayConfig, WidgetType } from "@/lib/stores/canvas-store";
import type { ColumnSchema } from "../types";
import { actualNumbers, endsOfNumbers, isChange, isInOrder, isPie, onAnotherScale } from "../chart-settings";
import { addsUp, namesGoal, namesLimit } from "../number-format";
import type { WidgetFacts } from "../widget-data";
import { flowEnds, isCoordinate, isCountry, isIdColumn, isLatitude, isLongitude, isState } from "./classification";

/** The types that draw data, in the order the panel offers them. */
export const DATA_TYPES: WidgetType[] = [
  "tabulator", "chart", "value", "pivot", "trend", "gauge", "progress", "detail", "map", "sankey",
];

/** The kinds of chart, in the order the panel offers them. */
export const CHART_KINDS = [
  "bar", "row", "line", "area", "combo", "scatter", "bubble", "pie", "doughnut", "boxplot", "waterfall", "funnel",
] as const;
export type ChartKind = (typeof CHART_KINDS)[number];

const CHARTS_CALLED: Record<ChartKind, string> = {
  bar: "bar chart", row: "row chart", line: "line chart", area: "area chart", combo: "combo chart", scatter: "scatter chart",
  bubble: "bubble chart", pie: "pie chart", doughnut: "donut chart", boxplot: "box plot", waterfall: "waterfall chart", funnel: "funnel",
};

/** More colors than this nobody tells apart, and the legend is longer than the chart. */
export const MAX_COLORS = 50;

/** The parts of one whole add up to it, and so do the rows of one place: an average of averages would be no true number. */
const PARTS = "sums or counts, not averages";

/** A box of fewer numbers is made of single ones: its quarters say nothing. */
const LEAST_IN_A_BOX = 5;

// ── The data ────────────────────────────────────────────────────────────────

/** True while a widget lists the rows of a table and asks nothing of them yet. */
const isRaw = (f: WidgetFacts) => f.isAggregated === false;
const count = (f: WidgetFacts, column: string) => f.cardinality[column] ?? 0;
/** True when a column has the same value in several rows. */
const repeats = (f: WidgetFacts, column: string) => f.cardinality[column] !== undefined && f.cardinality[column] < (f.rowCount ?? 0);
export const isPlace = (c: ColumnSchema): boolean => isState(c) || isCountry(c);
const has = (f: WidgetFacts, is: (c: ColumnSchema) => boolean) => f.columns.some(is);
/** True when each row says where it is on the globe. */
export const isPinned = (f: WidgetFacts): boolean => has(f, isLatitude) && has(f, isLongitude);

/** The columns that are a time line: dates, not a day of the week. */
export function datesOf(f: WidgetFacts): string[] {
  return f.shape.dims.filter((d) => d.kind === "temporal" && !d.isExtraction).map((d) => d.name);
}

/** The columns a question about a table can group by: not a key, and a text only where its values come back. */
export function groupable(f: WidgetFacts): ColumnSchema[] {
  const kinds = new Map(f.shape.dims.map((d) => [d.name, d.kind]));
  return f.dims.filter((c) => {
    const kind = kinds.get(c.columnName);
    // Nobody filled it: it names nothing.
    if (f.cardinality[c.columnName] === 0) return false;
    if (kind === "text-free") return count(f, c.columnName) * 2 < (f.rowCount ?? 0);
    return kind !== "measure" && (kind !== "id" || isPlace(c));
  });
}

/** The columns that name what a chart draws: all that are not the numbers. */
function names(f: WidgetFacts): ColumnSchema[] {
  if (f.isTotal) return [];
  return isRaw(f) ? groupable(f) : f.columns.filter((c) => !f.numbers.includes(c) && !(isPinned(f) && isCoordinate(c)));
}

/** The two ends of a flow, or fewer when the data has not two. */
export function endsOf(f: WidgetFacts): ColumnSchema[] {
  const dates = new Set(datesOf(f));
  const all = (isRaw(f) ? groupable(f) : f.dims).filter((c) => !dates.has(c.columnName));
  const isName = (c: ColumnSchema) => isPlace(c) || !isIdColumn(c.columnName), named = all.filter(isName);
  // The few-valued column first: it reads best on the left. A text that is a key ("ALFKI") stands in where a query gives no other name.
  const byCount = (columns: ColumnSchema[]) => [...columns].sort((a, b) => count(f, a.columnName) - count(f, b.columnName));
  return flowEnds(named) ?? (named.length > 1 || isRaw(f) ? byCount(named) : [...named, ...byCount(all.filter((c) => !isName(c)))]);
}

/** The columns that can give a chart its colors: each value has its own. */
export function colorColumns(f: WidgetFacts): string[] {
  const dates = new Set(datesOf(f));
  return f.dims.map((c) => c.columnName).filter((n) => !dates.has(n) && count(f, n) <= MAX_COLORS);
}

// ── The best one ────────────────────────────────────────────────────────────

/** The type that shows the data best: what a widget is until a person picks another. */
export function bestType(f: WidgetFacts): WidgetType {
  if (isRaw(f)) return "tabulator";
  const orTable = (type: WidgetType): WidgetType => (whatItLacks(type, f) === null ? type : "tabulator");
  const isOneCell = f.columns.length === 1 && f.rowCount === 1;
  if (isPinned(f)) return "map";
  if (names(f).length === 0) {
    if (f.columns.length === 1) return orTable("value");
    // A number and its goal, or how much there can be of it, side by side.
    const beside = (names: (column: string) => boolean) =>
      f.rowCount === 1 && f.numbers.length === 2 && f.numbers.filter((c) => names(c.columnName)).length === 1;
    if (beside(namesGoal)) return "progress";
    if (beside(namesLimit)) return "gauge";
    return f.rowCount === 1 ? "tabulator" : orTable("chart");
  }
  if (isOneCell) return "value";
  if (f.numbers.length === 0) return "tabulator";
  // No flat drawing tells three names apart.
  if (f.dims.length > 2 || (f.dims.length === 2 && colorColumns(f).length === 0)) return "tabulator";
  // The colors of a chart are taken by the second name: it would leave out every number but one.
  if (f.dims.length === 2 && f.numbers.length > 1) return "pivot";
  if (datesOf(f).length > 0) return "chart";
  if (flowEnds(f.dims)) return orTable("sankey");
  if (f.dims.length === 1 && isPlace(f.dims[0]) && whatItLacks("map", f) === null) return "map";
  return orTable("chart");
}

/** The columns whose names have boxes: each of them many rows. */
export const namesOfBoxes = (f: WidgetFacts): string[] =>
  (isRaw(f) ? groupable(f) : f.dims).map((c) => c.columnName).filter((n) => count(f, n) > 0 && (f.rowCount ?? 0) >= count(f, n) * LEAST_IN_A_BOX);

/** Why a kind of chart cannot show the numbers of a column truly, or null when it can. The slices of a pie and the steps of a waterfall
 *  are the parts of one whole; a step of a funnel is what is left of the one before. */
export function whatNumberLacks(kind: ChartKind, f: WidgetFacts, column: string): string | null {
  const isWhole = isPie(kind);
  if (!isWhole && kind !== "waterfall" && kind !== "funnel") return null;
  // A name in several rows is one step with all of them.
  const isAdded = kind !== "funnel" || (f.dims.length > 0 && f.dims.every((c) => repeats(f, c.columnName)));
  if (isAdded && !addsUp(column) && !(kind === "waterfall" && isChange(column))) return PARTS;
  return kind !== "waterfall" && (endsOfNumbers(f, [column])?.min ?? 0) < 0 ? "numbers of zero and more" : null;
}
/** The numbers this kind of chart can show. */
export const numbersFor = (kind: ChartKind, f: WidgetFacts): string[] =>
  f.numbers.map((c) => c.columnName).filter((n) => whatNumberLacks(kind, f, n) === null);

/** The numbers a flow can be as wide as. */
export const flowNumbers = (f: WidgetFacts): ColumnSchema[] => f.numbers.filter((c) => addsUp(c.columnName));
/** The numbers a map can color these places by. */
export const placeNumbers = (f: WidgetFacts, place: string | undefined): ColumnSchema[] =>
  (!isRaw(f) && place !== undefined && repeats(f, place) ? f.numbers.filter((c) => addsUp(c.columnName)) : f.numbers);

/** So many bars are drawn, and so many letters have room side by side under a chart that is half as wide as the page. */
const BARS = 20;
const LETTERS_UNDER_BARS = 110;

/** True for the names of products or customers: under the bars they would lie aslant and be cut off, beside them there is room. Steps, ages
 *  and weekdays go from left to right. A second name that says no more than the first ("the warehouse of the product") is not drawn. */
function hasLongNames(f: WidgetFacts): boolean {
  const name = f.dims.length < 2 ? f.dims[0] : f.dims.find((d) => count(f, d.columnName) === f.rowCount);
  if (isRaw(f) || !name || isInOrder(f, name.columnName)) return false;
  const seen = new Set<string>();
  for (const row of f.rows) if (seen.size < BARS) seen.add(String(row[name.columnName] ?? ""));
  return Array.from(seen).join("").length > LETTERS_UNDER_BARS;
}

/** The kind of chart that shows the data best: a line over time, bars by name, lying where the names are long, with a line over them for
 *  a number on another scale, points where there are only numbers. */
export function bestChart(f: WidgetFacts): ChartKind {
  if (datesOf(f).length > 0) return "line";
  if (names(f).length === 0 && f.numbers.length > 1) return "scatter";
  if (!isRaw(f) && f.dims.length < 2 && onAnotherScale(f, actualNumbers(f)).length > 0) return "combo";
  return hasLongNames(f) ? "row" : "bar";
}

// ── What the others lack ────────────────────────────────────────────────────

/** What the data lacks for a kind of chart, or null when it can be drawn. */
export function whatChartLacks(kind: ChartKind, f: WidgetFacts): string | null {
  const numbers = f.numbers.length;
  const isOneRow = f.rowCount === 1;
  switch (kind) {
    case "scatter": return numbers > 1 && !isOneRow ? null : "two numbers, and many rows";
    case "bubble": return numbers > 2 && !isOneRow ? null : "three numbers, and many rows";
    case "boxplot":
      return numbers > 0 && (f.rowCount === undefined || namesOfBoxes(f).length > 0) ? null : `a name with ${LEAST_IN_A_BOX} rows or more, and a number`;
    default:
  }
  // The first question about the rows of a table counts them; a second number is the sum of one of its columns.
  if (isRaw(f) && !(kind === "combo" && numbers === 0)) return names(f).length > 0 ? null : "a name or a date to group by";
  // Without a name the first number can stand along the axis, unless a single row is all there is.
  const isNamed = names(f).length > 0 || (numbers > 1 && !isOneRow);
  if (kind === "combo") return isNamed && numbers > 1 ? null : "a name or a date, and two numbers";
  if (!isNamed || numbers === 0) return "a name or a date, and a number";
  return numbersFor(kind, f).length > 0 ? null : whatNumberLacks(kind, f, actualNumbers(f)[0]);
}

/** The setting of a person that names a column of the data. */
function own(f: WidgetFacts, name: unknown): string | undefined {
  return f.columns.some((c) => c.columnName === name) ? (name as string) : undefined;
}

const isRegionMap = (f: WidgetFacts, config: WidgetDisplayConfig) => {
  const { mapType } = config;
  return mapType === undefined || mapType === "auto" ? !isPinned(f) : mapType === "region";
};

/** What the data lacks for a type, said so that "It needs ..." can stand before it, or null when the type fits. */
export function whatItLacks(type: WidgetType, f: WidgetFacts, config: WidgetDisplayConfig = {}): string | null {
  const isAsked = !isRaw(f);
  const rows = f.rowCount ?? 0;
  const oneNumber = isAsked && rows > 1 ? `one number, not ${rows.toLocaleString("en-US")} rows` : null;
  switch (type) {
    case "value": return oneNumber;
    case "gauge":
    case "progress":
      return isAsked && f.numbers.length === 0 ? "a number" : oneNumber;
    case "trend": {
      const date = own(f, config.dateField) ?? datesOf(f)[0];
      if (!date || (isAsked && f.numbers.length === 0)) return isAsked ? "a date and a number" : "a date";
      return isAsked && repeats(f, date) ? "one row per date" : null;
    }
    case "chart":
      if (CHART_KINDS.some((kind) => whatChartLacks(kind, f) === null)) return null;
      return isAsked ? "a name or a date, and a number" : "a name or a date to group by";
    case "pivot":
      if ((isAsked ? f.dims : groupable(f)).length === 0) return "a name or a date to group by";
      // The names of a query in SQL can be counted. What a question grouped stands there once.
      return f.isAggregated === true && f.numbers.length === 0 ? "a number" : null;
    case "sankey": {
      // The rows of a query without a number are counted.
      if (endsOf(f).length < 2 || (f.isAggregated === true && f.numbers.length === 0)) return isAsked ? "two names, from and to, and a number" : "two names, from and to";
      const field = own(f, config.field);
      const fits = f.numbers.length === 0 || (field === undefined ? flowNumbers(f).length > 0 : addsUp(field));
      return isAsked && !fits ? PARTS : null;
    }
    case "map": {
      if (!isRegionMap(f, config)) return isPinned(f) ? null : "a latitude and a longitude";
      const place = f.columns.find((c) => c.columnName === own(f, config.regionField)) ?? f.columns.find(isState) ?? f.columns.find(isCountry);
      if (!place) return config.mapType === "region" ? "a country or a state" : "a country, a state, or a latitude and longitude";
      if (!isAsked) return null;
      if (f.numbers.length === 0) return repeats(f, place.columnName) ? null : "a number per place";
      const [field, fitting] = [own(f, config.field), placeNumbers(f, place.columnName)];
      return (field === undefined ? fitting.length > 0 : fitting.some((c) => c.columnName === field)) ? null : `${PARTS}, or one row per place`;
    }
    default: return null;
  }
}

/** The kind of chart a widget is set to. */
export function chartTypeOf(config: WidgetDisplayConfig): ChartKind | undefined {
  return (config.dslConfig as { type?: ChartKind } | undefined)?.type;
}

const chartOf = (f: WidgetFacts, config: WidgetDisplayConfig): ChartKind => chartTypeOf(config) ?? bestChart(f);

/** The kinds of chart that are drawn from the rows of a table themselves: a point for each, or a box of many. */
const FROM_ROWS = new Set<string | undefined>(["scatter", "bubble", "boxplot"]);
/** True for a widget that is made of all the rows of a table, not only of the first ones: points, boxes and pins. */
export const drawsRows = (type: WidgetType, config: WidgetDisplayConfig): boolean =>
  type === "map" || (type === "chart" && FROM_ROWS.has(chartTypeOf(config)));

/** True for a type that shows the answer to a question while the widget only lists the rows of a table: it offers to ask a
 *  first one (`firstQuestion`). */
export function needsQuestion(type: WidgetType, config: WidgetDisplayConfig, f: WidgetFacts): boolean {
  if (!isRaw(f)) return false;
  if (type === "chart") return !FROM_ROWS.has(chartOf(f, config));
  if (type === "map") return isRegionMap(f, config);
  return ["value", "gauge", "progress", "trend", "sankey", "pivot"].includes(type);
}

/** Why a widget cannot be drawn from its data, and what can be. */
export interface Misfit {
  /** What it lacks: "A trend needs a date and a number." */
  says: string;
  /** The type that does show this data, and what to call it: "line chart". None when the way out is a setting of the type. */
  instead?: { type: WidgetType; called: string };
}

const called = (type: WidgetType, chart: ChartKind) =>
  type === "tabulator" ? "table" : type === "chart" ? CHARTS_CALLED[chart] : type;

/** Colors nobody tells apart: another column gives them, or a table shows what no picture can. */
function tooManyColors(config: WidgetDisplayConfig, f: WidgetFacts): Misfit | null {
  const by = own(f, (config.dslConfig as { data?: { seriesField?: string } } | undefined)?.data?.seriesField);
  if (by === undefined || isRaw(f) || count(f, by) <= MAX_COLORS) return null;
  const says = `"${by}" has ${count(f, by).toLocaleString("en-US")} values, too many colors to tell apart.`;
  return colorColumns(f).length > 0 ? { says: `${says} Pick another column for the colors in the panel on the right.` }
    : { says, instead: { type: "tabulator", called: "table" } };
}

/** What the number a chart is set to lacks: another one of the data may fit. */
function whatItsNumberLacks(chart: ChartKind, config: WidgetDisplayConfig, f: WidgetFacts): string | null {
  const [first] = (config.dslConfig as { data?: { datasets?: { field?: string }[] } } | undefined)?.data?.datasets ?? [];
  const field = own(f, first?.field);
  return field === undefined || isRaw(f) ? null : whatNumberLacks(chart, f, field);
}

/** What to say on a widget whose data does not fit what it is shown as, or null when it does. */
export function misfitOf(type: WidgetType, config: WidgetDisplayConfig, f: WidgetFacts): Misfit | null {
  const chart = chartOf(f, config);
  const lacksAll = whatItLacks(type, f, config);
  const lacks = lacksAll ?? (type === "chart" && CHARTS_CALLED[chart] ? whatChartLacks(chart, f) ?? whatItsNumberLacks(chart, config, f) : null);
  if (lacks === null) return type === "chart" ? tooManyColors(config, f) : null;
  const what = lacksAll === null ? CHARTS_CALLED[chart] : called(type, chart);
  const best = lacksAll === null ? type : bestType(f);
  const says = `${/^[aeiou]/.test(what) ? "An" : "A"} ${what} needs ${lacks}.`;
  return best === type && type !== "chart" ? { says } : { says, instead: { type: best, called: called(best, bestChart(f)) } };
}
