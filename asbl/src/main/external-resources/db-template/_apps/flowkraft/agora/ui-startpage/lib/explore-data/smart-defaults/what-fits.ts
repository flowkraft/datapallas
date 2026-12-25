// What a widget can be shown as: for every type, and for every kind of chart, what the data lacks for it, in the words of the
// person who looks at it ("a date and a number"), and which one shows the data best. The panel marks and disables by it, the
// widget says it, and what a widget starts as comes from it.
//
// Two rules hold it together. What fits draws a true result: a gauge never shows the first of many rows. And no name counts
// for more than another because a filter left few of them: a dashboard does not change its shape when somebody filters it.
//
// Pure: no React, no store, no request.

import type { VisualQuery, WidgetDisplayConfig, WidgetType } from "@/lib/stores/canvas-store";
import type { ColumnSchema } from "../types";
import { actualNumbers, type ChartMap, endsOfNumbers, isChange, isInOrder, isPie, onAnotherScale, splitOf, xOf } from "../chart-settings";
import { addsUp, namesGoal, namesLimit } from "../number-format";
import { isCompleteCondition } from "../aggregations";
import { columnShownAs } from "../sql-builder";
import type { WidgetFacts } from "../widget-data";
import { flowEnds, isCoordinate, isCountry, isIdColumn, isLatitude, isLongitude, isState } from "./classification";

/** The types that draw data, in the order the panel offers them. HTML of somebody's own is not one of them: it fits everything, and only a
 *  person chooses it. */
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
/** The shipping fee of an order, on each of its lines: added up it counts once per line. */
const OWN = "a number that each row has for itself";

/** A box of fewer numbers is made of single ones: its quarters say nothing. */
const LEAST_IN_A_BOX = 5;

// ── The data ────────────────────────────────────────────────────────────────

/** True while a widget lists the rows of a table and asks nothing of them yet. */
const isRaw = (f: WidgetFacts) => f.isAggregated === false;
const count = (f: WidgetFacts, column: string) => f.cardinality[column] ?? 0;
const DIFFERENT = new WeakMap<object, Record<string, number>>();
/** How many different values these columns have together, as a drawing tells them apart. */
function different(f: WidgetFacts, columns: string[]): number {
  let counted = DIFFERENT.get(f.rows);
  if (!counted) DIFFERENT.set(f.rows, (counted = {}));
  return (counted[JSON.stringify(columns)] ??= new Set(f.rows.map((row) => columns.map((c) => String(row[c] ?? "").trim()).join("\u0000"))).size);
}
/** True when several rows have the same values in all of these columns. */
const isShared = (f: WidgetFacts, columns: string[]) => different(f, columns) < f.rows.length;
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

/** Do the numbers of a column add up in these rows? */
export const addsUpIn = (f: Pick<WidgetFacts, "repeated">, column: string): boolean => addsUp(column) && !f.repeated.has(column);
const whyNoPart = (f: WidgetFacts, column: string): string => (f.repeated.has(column) ? OWN : PARTS);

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
  // Rows that somebody's SQL lists, several of them for one bar of one color: a pivot adds them up.
  if (f.dims.length === 2 && isShared(f, f.dims.map((c) => c.columnName))) return addsUpIn(f, f.numbers[0].columnName) ? "pivot" : "tabulator";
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
  if (isAdded && !addsUpIn(f, column) && !(kind === "waterfall" && isChange(column) && !f.repeated.has(column))) return whyNoPart(f, column);
  return kind !== "waterfall" && (endsOfNumbers(f, [column])?.min ?? 0) < 0 ? "numbers of zero and more" : null;
}
/** The numbers this kind of chart can show. */
export const numbersFor = (kind: ChartKind, f: WidgetFacts): string[] =>
  f.numbers.map((c) => c.columnName).filter((n) => whatNumberLacks(kind, f, n) === null);

/** The numbers a flow can be as wide as. */
export const flowNumbers = (f: WidgetFacts): ColumnSchema[] => f.numbers.filter((c) => addsUpIn(f, c.columnName));
/** The numbers a map can color these places by. */
export const placeNumbers = (f: WidgetFacts, place: string | undefined): ColumnSchema[] =>
  (!isRaw(f) && place !== undefined && repeats(f, place) ? f.numbers.filter((c) => addsUpIn(f, c.columnName)) : f.numbers);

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
      const fits = f.numbers.length === 0 || (field === undefined ? flowNumbers(f).length > 0 : addsUpIn(f, field));
      return isAsked && !fits ? whyNoPart(f, field ?? f.numbers[0].columnName) : null;
    }
    case "map": {
      if (!isRegionMap(f, config)) return isPinned(f) ? null : "a latitude and a longitude";
      const place = f.columns.find((c) => c.columnName === own(f, config.regionField)) ?? f.columns.find(isState) ?? f.columns.find(isCountry);
      if (!place) return config.mapType === "region" ? "a country or a state" : "a country, a state, or a latitude and longitude";
      if (!isAsked) return null;
      if (f.numbers.length === 0) return repeats(f, place.columnName) ? null : "a number per place";
      const [field, fitting] = [own(f, config.field), placeNumbers(f, place.columnName)];
      return (field === undefined ? fitting.length > 0 : fitting.some((c) => c.columnName === field)) ? null : `${whyNoPart(f, field ?? f.numbers[0].columnName)}, or one row per place`;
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
/** True for a widget that is made of all the rows of a table, not only of the first ones: points, boxes and pins, and what somebody draws
 *  themselves. */
export const drawsRows = (type: WidgetType, config: WidgetDisplayConfig): boolean =>
  type === "map" || type === "html" || (type === "chart" && FROM_ROWS.has(chartTypeOf(config)));

/** What a map asks the groups of a question for: a place for each, or a square of a heat map. Points are the rows themselves. */
const placeOfMap = ({ mapType, regionField, latitudeField, longitudeField }: WidgetDisplayConfig): unknown[] =>
  (mapType === "region" ? [regionField] : mapType === "grid" ? [latitudeField, longitudeField] : []);

/** The groups a map asks the database for, when its question has more than it draws: the total of a country comes from the database, and so
 *  it is a true one, however many rows there are, and also for an average. Null: all of them. A question that keeps only some of its groups by
 *  their number ("customers with more than 5 orders") needs all, and so does a widget that is a map only until its data says otherwise. */
export function groupsDrawn(type: WidgetType | undefined, config: WidgetDisplayConfig = {}, query: VisualQuery | undefined): string[] | null {
  if (type !== "map" || !query || query.kind === "cube" || config._auto_type === true) return null;
  if (query.summarize.length === 0 || query.summarize.some((sum) => sum.having && isCompleteCondition(sum.having))) return null;
  const drawn = placeOfMap(config).map((shown) => query.groupBy.find((group) => columnShownAs(query, group) === shown));
  const isAll = drawn.length === 0 || drawn.includes(undefined) || query.groupBy.every((group) => drawn.includes(group));
  return isAll ? null : drawn as string[];
}

/** True for a type that shows the answer to a question while the widget only lists the rows of a table: it offers to ask a
 *  first one (`firstQuestion`). */
export function needsQuestion(type: WidgetType, config: WidgetDisplayConfig, f: WidgetFacts): boolean {
  if (!isRaw(f)) return false;
  if (type === "chart") return !FROM_ROWS.has(chartOf(f, config));
  // A heat map counts the rows itself while it has all of them.
  if (type === "map") return isRegionMap(f, config) || (config.mapType === "grid" && f.isCut);
  return ["value", "gauge", "progress", "trend", "sankey", "pivot"].includes(type);
}

/** Why a widget cannot be drawn from its data, and what can be. */
export interface Misfit {
  /** What it lacks: "A trend needs a date and a number." */
  says: string;
  /** The type that does show this data, and what to call it: "line chart". None when the way out is a setting of the type. */
  instead?: { type: WidgetType; called: string };
  /** A second one that does. */
  or?: { type: WidgetType; called: string };
  /** The names of the data that it has no place for. Its settings stay in reach: another kind, or another column, may be what is wanted. */
  leavesOut?: string[];
}

const withArticle = (what: string) => `${/^[aeiou]/.test(what) ? "An" : "A"} ${what}`;
const called = (type: WidgetType, chart: ChartKind) =>
  type === "tabulator" ? "table" : type === "chart" ? CHARTS_CALLED[chart] : type;

/** Colors nobody tells apart: another column gives them, or a table shows what no picture can. */
function tooManyColors(config: WidgetDisplayConfig, f: WidgetFacts): Misfit | null {
  const map = (config.dslConfig ?? {}) as ChartMap, [x, by] = [own(f, xOf(map)), own(f, splitOf(map))];
  if (by === undefined || isRaw(f) || count(f, by) <= MAX_COLORS) return null;
  const isWayOut = (column: string) => column !== x && !(x !== undefined && isShared(f, [x, column]));
  const says = `"${by}" has ${count(f, by).toLocaleString("en-US")} values, too many colors to tell apart.`;
  return colorColumns(f).some(isWayOut) ? { says: `${says} Pick another column for the colors in the panel on the right.` }
    : { says, instead: { type: "tabulator", called: "table" } };
}

const TABLE = { type: "tabulator", called: "table" } as const;
const PIVOT = { type: "pivot", called: "pivot" } as const;
const listed = (names: string[]) => names.map((n) => `"${n}"`).join(", ").replace(/, ([^,]*)$/, " and $1");
const namesBut = (f: WidgetFacts, drawn: string[]) => f.dims.map((c) => c.columnName).filter((n) => !drawn.includes(n));

/** What stands for one row in each kind of chart that adds nothing up. */
const MARKS: Partial<Record<ChartKind, string>> = { bar: "bar", row: "bar", combo: "bar", line: "point", area: "point" };
/** What several rows are added up to, where they are. */
const SUMS: Partial<Record<ChartKind | "map" | "sankey", string>> = { pie: "slice", doughnut: "slice", waterfall: "step", funnel: "step", sankey: "flow" };

/** Several rows for one bar, or for one point of a line: the last one would hide the others, or they would stand side by side and nobody could
 *  tell which is which. */
function moreThanItDraws(chart: ChartKind, config: WidgetDisplayConfig, f: WidgetFacts): Misfit | null {
  const map = (config.dslConfig ?? {}) as ChartMap, mark = MARKS[chart];
  const [x, split] = [own(f, xOf(map)), own(f, splitOf(map))];
  if (!mark || x === undefined) return null;
  // What a person's own SQL lists is drawn row by row, as long as no color says that some of it belongs together.
  if (split === undefined && f.isAggregated !== true) return null;
  const drawn = split === undefined ? [x] : [x, split], leavesOut = namesBut(f, drawn);
  if (!isShared(f, drawn)) return null;
  // Two customers of the same name are two bars: their ids say no more.
  if (split === undefined && leavesOut.every((n) => isIdColumn(n)) && different(f, drawn) * 2 > f.rows.length) return null;
  const why = leavesOut.length > 0 ? `has no place for ${listed(leavesOut)}` : "draws one row for each";
  const [says, one] = [CHARTS_CALLED[chart], leavesOut.length > 0 ? "" : `, and several rows have the same ${listed(drawn)}`];
  return { says: `${withArticle(says)} ${why}${one}: each ${mark} would show only a part.`, instead: PIVOT, or: TABLE, leavesOut };
}

/** Rows that would be added up although the answer stops after the first ones: no sum of them is a true one. */
function sumsOfSome(what: ChartKind | "map" | "sankey", drawn: (string | undefined)[], f: WidgetFacts, isAdded = false): Misfit | null {
  const by = drawn.filter((name): name is string => name !== undefined), leavesOut = namesBut(f, by);
  if (!f.isCut || by.length === 0 || !(isAdded || isShared(f, by))) return null;
  const way = f.isAggregated === true && leavesOut.length > 0 ? ` Take ${listed(leavesOut)} out of Group by to have all of them.` : "";
  return { says: `Only the first ${f.rows.length.toLocaleString("en-US")} rows are read, so each ${SUMS[what] ?? "place"} would show only a part.${way}`, instead: TABLE, leavesOut };
}

/** What the drawing would leave out without a word, so that its numbers would be too low. */
function onlyAPart(type: WidgetType, chart: ChartKind, config: WidgetDisplayConfig, f: WidgetFacts): Misfit | null {
  if (isRaw(f)) return null;
  if (type === "chart") return moreThanItDraws(chart, config, f) ?? (SUMS[chart] ? sumsOfSome(chart, [own(f, xOf((config.dslConfig ?? {}) as ChartMap))], f) : null);
  if (type === "sankey") return sumsOfSome("sankey", [own(f, config.sourceField), own(f, config.targetField)], f);
  // The squares of a heat map are larger than the places in them.
  return type === "map" ? sumsOfSome("map", placeOfMap(config).map((name) => own(f, name)), f, config.mapType === "grid") : null;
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
  if (lacks === null) return (type === "chart" ? tooManyColors(config, f) : null) ?? onlyAPart(type, chart, config, f);
  const what = lacksAll === null ? CHARTS_CALLED[chart] : called(type, chart);
  const best = lacksAll === null ? type : bestType(f);
  const says = `${withArticle(what)} needs ${lacks}.`;
  return best === type && type !== "chart" ? { says } : { says, instead: { type: best, called: called(best, bestChart(f)) } };
}
