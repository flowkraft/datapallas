/*
 * The steps of a question by clicks: which ones a type of widget needs, what a step starts with, and what changes with it. A click never
 * makes a question that no database can answer: a sum is offered over numbers only, an order over what is shown, and a row that starts
 * new starts with the choice most people make.
 *
 * Pure: no React, no store. The steps themselves are in `components/explore-data/query-builder/`.
 */
import type { TimeBucket, VisualQuery, WidgetType } from "@/lib/stores/canvas-store";
import {
  QUICK_CALC_AGGREGATIONS, RUNNING_TOTAL_AGGREGATIONS, type AggregationDef, AGGREGATIONS,
} from "./aggregations";
import {
  BOOLEAN_OPS, COLUMN_COMPARISON_OPS, DATE_OPS, NO_VALUE_OPS, NUMBER_OPS, PARAM_BINDABLE_OPS, RELATIVE_DATE_N_OPS, STRING_OPS, type OperatorDef,
} from "./filter-operators";
import { wordsOf } from "./number-format";
import { classifyColumn, isCoordinate, isDatePart, isIdColumn, isPlace, isTemporal, nicerBinWidth } from "./smart-defaults";
import { aggregateColumnName, columnClassOf, columnKindsOf, isParamRef, paramRefOf, sortableColumns } from "./sql-builder";
import { computedColumnSchemas, isFormulaColumn, isNumberOperand, sameAs, secondPartOf, type ComputedColumn } from "./computed-columns";
import { saidOfLinked } from "./link-names";
import { goneOnTheWay, type Gone } from "./linked-columns";
import { isWrongOf, repeatedIn } from "./repeated-numbers";
import type { ColumnSchema, SchemaInfo, TableSchema } from "./types";

export type Filter = VisualQuery["filters"][number];
export type Measure = VisualQuery["summarize"][number];
export type Sort = VisualQuery["sort"][number];
export type Step = "filter" | "summarize" | "group" | "sort" | "limit" | "compute";

/* ---- which steps ---- */

const LIST: Step[] = ["filter", "summarize", "group", "sort", "limit"];
/** What a type is asked with, and a column it calculates for that comes last. The other steps stand under More options. */
const NEEDS: Partial<Record<WidgetType, Step[]>> = {
  // One number: what to count or sum, and of which rows.
  value: ["filter", "summarize"], gauge: ["filter", "summarize"], progress: ["filter", "summarize"],
  // A number over time.
  trend: ["filter", "summarize", "group"],
  // One row, and which one.
  detail: ["filter", "sort"],
  // A number where groups meet. Which row comes first is said by Row order and Column order, under Display.
  pivot: ["filter", "summarize", "group"],
  map: ["filter", "summarize", "group"], sankey: ["filter", "summarize", "group"],
  // The values of one column.
  slicer: [],
};

/** `isFromData`: nobody picked the type, so it changes with the question while that is still being put together. A list becomes one number,
 *  then a chart or a map, and the steps stay where they were for the next click. */
export function stepsOf(type: WidgetType, isFromData = false): { first: Step[]; more: Step[] } {
  const first: Step[] = isFromData && type !== "slicer" ? LIST : NEEDS[type] ?? LIST;
  return type === "slicer" ? { first, more: [] } : { first: [...first, "compute"], more: LIST.filter((step) => !first.includes(step)) };
}

/** How many of these steps the question uses. */
export const stepsUsed = (steps: Step[], query: VisualQuery): number => steps.filter((step) => (
  step === "filter" ? query.filters.length > 0 : step === "summarize" ? query.summarize.length > 0 : step === "group" ? query.groupBy.length > 0
    : step === "sort" ? query.sort.length > 0 : step === "limit" ? Boolean(query.limit || query.limitParam) : (query.computed ?? []).some((c) => partOf(query, c) === null))).length;

/* ---- columns ---- */

export type Kind = "number" | "date" | "boolean" | "text";

export function kindOf(column: ColumnSchema | undefined): Kind {
  const what = columnClassOf(column);
  return what === "number" || what === "boolean" ? what : what === "string" ? "text" : "date";
}

/** The columns a step can use: the ones of the table, and the ones the question calculates. */
export function columnsFor({ computed }: Pick<VisualQuery, "computed">, table: ColumnSchema[]): ColumnSchema[] {
  if (!computed?.length) return table;
  const kinds = columnKindsOf(table), linked = new Set(table.filter((c) => c.linked).map((c) => c.columnName));
  return [...table, ...computedColumnSchemas(computed, kinds).map((c) => {
    const repeated = repeatedIn(computed.find((one) => one.name.trim() === c.columnName)!, linked, kinds);
    return repeated ? { ...c, repeated } : c;
  })];
}

const named = (columns: ColumnSchema[], name: string) => columns.find((c) => c.columnName === name);

/** True for a number that is a number, and not the number of an order or a customer: nobody adds those up. */
export const isMeasure = (column: ColumnSchema, table?: TableSchema): boolean =>
  kindOf(column) === "number" && !(column.linked ? isIdColumn(column.linked.column) : isIdColumn(column.columnName, table));

const PARTS = new Set(["sub", "discount", "tax", "taxes", "vat", "fee", "fees", "shipping", "freight"]);
/** The numbers of a table, the one people mean first: what a row comes to in all, `total_amount`, before the parts it is made of. */
function measuresOf(columns: ColumnSchema[], table?: TableSchema): ColumnSchema[] {
  const isTotal = ({ columnName }: ColumnSchema) => wordsOf(columnName).includes("total") && !wordsOf(columnName).some((word) => PARTS.has(word));
  const numbers = columns.filter((c) => isMeasure(c, table));
  return [...numbers.filter(isTotal), ...numbers.filter((c) => !isTotal(c))];
}

/** How many groups a type can do with; the others take as many as a person likes. */
const ENOUGH: Partial<Record<WidgetType, number>> = { trend: 1, map: 1, sankey: 2 };

/** So many are offered in one glance; the others are one click away. */
const OFFERED = 5;

/** True when a type is drawn from the groups there are. */
export const hasEnoughGroups = (type: WidgetType, chosen: number): boolean => chosen >= (ENOUGH[type] ?? Infinity);

/** The columns still free to group by: first the ones that suit the type (a date for a trend, a place for a map), then the others.
 *  Where nothing suits, a chart is offered what there is, but a trend without a date or a map without a country is not; nor is anything
 *  once there is a group. */
export function groupColumns(free: ColumnSchema[], table: TableSchema, type: WidgetType, chosen: number): { first: ColumnSchema[]; others: ColumnSchema[] } {
  if (hasEnoughGroups(type, chosen)) return { first: [], others: free };
  const isGroup = (c: ColumnSchema) => ["category-low", "boolean", ...(type === "sankey" ? [] : ["temporal"])].includes(classifyColumn(c, table));
  const suits = (c: ColumnSchema) => (type === "trend" ? kindOf(c) === "date" : isPlace(c) || (type !== "map" && isGroup(c)));
  const suited = free.filter(suits);
  const first = (suited.length > 0 || chosen > 0 || type === "trend" || type === "map" ? suited : free).slice(0, OFFERED);
  return { first, others: free.filter((c) => !first.includes(c)) };
}

/** The steps a number is grouped in at first. null: it takes so few whole values that each is a group. */
export const stepFor = ({ min, max }: { min: number; max: number }): number | null =>
  (max <= min || (Number.isInteger(min) && Number.isInteger(max) && max - min <= 20) ? null : nicerBinWidth(min, max));

/** The columns a list of rows shows, after this one was clicked: out, or back in at its place. The last one stays. `all`: the table's own; what
 *  a linked table lends stands behind them. */
export function withColumn(chosen: string[] | undefined, all: string[], clicked: string): string[] | undefined {
  const now = chosen ?? all, isOwn = (c: string) => all.includes(c);
  const isEvery = (columns: string[]) => columns.length === all.length && columns.every((c, i) => c === all[i]);
  if (now.includes(clicked)) {
    const left = now.filter((c) => c !== clicked);
    return left.length === 0 ? chosen : isEvery(left) ? undefined : left;
  }
  // In the order of the table, unless a person put them in another one.
  const own = now.filter(isOwn), isOrdered = own.length > 0 && now.slice(0, own.length).every((c, i) => isOwn(c) && (i === 0 || all.indexOf(c) > all.indexOf(now[i - 1])));
  const next = isOrdered && isOwn(clicked) ? [...all.filter((c) => c === clicked || now.includes(c)), ...now.slice(own.length)] : [...now, clicked];
  return isEvery(next) ? undefined : next;
}

/* ---- two parts of one date ---- */

/** The date a calculated column is the second part of, as the hour beside the day of the week; null for a column that is calculated. */
export function partOf(query: Pick<VisualQuery, "groupBy" | "groupByBuckets">, one: ComputedColumn): string | null {
  return query.groupBy.includes(one.name) && query.groupByBuckets?.[one.name] ? sameAs(one) : null;
}

/** Which other part goes with the one there is: the hours of a weekday, the months of a year. */
const GOES_WITH: Partial<Record<TimeBucket, TimeBucket>> = { "hour-of-day": "day-of-week", "day-of-week": "hour-of-day", year: "month-of-year" };

/** The dates the question groups by one part of, and could by a second one. */
export const datesToSplit = (query: VisualQuery, table: ColumnSchema[]): ColumnSchema[] => table.filter((c) => (
  query.groupBy.includes(c.columnName) && Boolean(query.groupByBuckets?.[c.columnName]) && !(query.computed ?? []).some((one) => partOf(query, one) === c.columnName)));

/** The same date once more, by another part of it. */
export function withSecondPart(query: VisualQuery, date: ColumnSchema, table: ColumnSchema[]): Partial<VisualQuery> {
  const name = date.columnName, first = query.groupByBuckets?.[name] ?? "month";
  const goesWith = GOES_WITH[first] ?? "year", hasHour = !/^date$/i.test(date.typeName);
  const bucket = goesWith === "hour-of-day" && !hasHour ? "month-of-year" : goesWith, computed = query.computed ?? [];
  const second = secondPartOf(name, bucket, [...table.map((c) => c.columnName), ...computed.map((c) => c.name)]);
  return { computed: [...computed, second], groupBy: [...query.groupBy, second.name], groupByBuckets: { ...query.groupByBuckets, [second.name]: bucket } };
}

/** Another part for the second one: its name says it. */
export function withPart(query: VisualQuery, name: string, bucket: TimeBucket, table: ColumnSchema[]): Partial<VisualQuery> {
  const computed = query.computed ?? [], one = computed.find((c) => c.name === name)!;
  const next = secondPartOf(sameAs(one)!, bucket, [...table.map((c) => c.columnName), ...computed.filter((c) => c !== one).map((c) => c.name)]);
  const { [name]: _, ...others } = query.groupByBuckets ?? {};
  return { computed: computed.map((c) => (c === one ? next : c)), groupByBuckets: { ...others, [next.name]: bucket } };
}

/* ---- into Group by and Summarize, and out again ---- */

type Grouping = Pick<VisualQuery, "groupByBuckets" | "groupByNumericBuckets">;
/** Without what they say of a column. */
export function withoutParts<G extends Partial<Grouping>>(grouping: G, name: string): G {
  return Object.fromEntries(Object.entries(grouping).map(([key, map]) => {
    const { [name]: _, ...rest } = (map ?? {}) as Record<string, unknown>;
    return [key, Object.keys(rest).length > 0 ? rest : undefined];
  })) as unknown as G;
}

/** Grouped by one more column: a date by month, until the data says how many years or days there are. */
export const withGroup = ({ groupBy, groupByBuckets }: VisualQuery, column: ColumnSchema, isRead = true): Partial<VisualQuery> =>
  ({ groupBy: [...groupBy, column.columnName], ...(isRead && isTemporal(column) ? { groupByBuckets: { ...groupByBuckets, [column.columnName]: "month" } } : {}) });

/** Grouped by one less. The second part of a date was made for that and goes with it. */
export function withoutGroup(query: VisualQuery, name: string): Partial<VisualQuery> {
  const { groupByBuckets, groupByNumericBuckets, computed = [] } = query, isPart = (c: ComputedColumn) => c.name === name && partOf(query, c) !== null;
  return { groupBy: query.groupBy.filter((g) => g !== name), ...withoutParts({ groupByBuckets, groupByNumericBuckets }, name), ...(computed.some(isPart) ? { computed: computed.filter((c) => !isPart(c)) } : {}) };
}

/** What a click on a name does while the rows are grouped or summed up. */
export interface NameClick { isIn: boolean; says: string; does: "group" | "sum" | "largest" | "out" }
/** A number is summed up; one of a linked table, which several rows share, is not: its largest is a true number. Everything else is grouped by, and so are
 *  an id, a year and a place on the map: nobody adds those up. A name that is there already, in either step, goes out of both. */
export function clickOnName(query: VisualQuery, column: ColumnSchema, table: TableSchema): NameClick {
  const { columnName: name } = column, said = column.linked ? saidOfLinked(column.linked) : name;
  const isGrouped = query.groupBy.some((g) => isGroupOf(query, g, name)), isSummed = query.summarize.some((m) => m.field === name);
  if (isGrouped || isSummed) return { isIn: true, does: "out", says: `Take ${said} out of ${[isGrouped && "Group by", isSummed && "Summarize"].filter(Boolean).join(" and ")}` };
  const isAmount = isMeasure(column, table) && !isDatePart(name, []) && !isCoordinate(column);
  if (!isAmount) return { isIn: false, does: "group", says: `Group by ${said}` };
  return column.linked ? { isIn: false, does: "largest", says: `Add the maximum of ${said}` } : { isIn: false, does: "sum", says: `Add the sum of ${said}` };
}
const isGroupOf = (query: VisualQuery, group: string, name: string) => group === name || (query.computed ?? []).some((c) => c.name === group && partOf(query, c) === name);

/** The question with this number summed up, and without a column in Group by and in Summarize. */
export const withSum = ({ summarize }: VisualQuery, name: string, aggregation = "SUM"): Partial<VisualQuery> => ({ summarize: [...summarize, { aggregation, field: name }] });
export function withoutName(query: VisualQuery, name: string): Partial<VisualQuery> {
  const left = query.groupBy.filter((g) => isGroupOf(query, g, name)).reduce<Partial<VisualQuery>>((patch, g) => ({ ...patch, ...withoutGroup({ ...query, ...patch }, g) }), {});
  return { ...left, summarize: query.summarize.filter((m) => m.field !== name) };
}

/* ---- conditions ---- */

const OPERATORS: Record<Kind, OperatorDef[]> = { number: NUMBER_OPS, date: DATE_OPS, boolean: BOOLEAN_OPS, text: STRING_OPS };
/** The one a new condition starts with. */
const USUAL: Record<Kind, string> = { number: "greater_than", date: "between", boolean: "equals", text: "equals" };

export const operatorsFor = (column: ColumnSchema | undefined): OperatorDef[] => OPERATORS[kindOf(column)];

/** A condition on this column, as it starts. A yes or no has its value at once; any other keeps every row until one is given. */
export function conditionOn(column: ColumnSchema | undefined): Pick<Filter, "column" | "operator" | "value"> {
  const kind = kindOf(column);
  return { column: column?.columnName ?? "", operator: USUAL[kind], value: kind === "boolean" ? "true" : "" };
}

/** The condition a number is taken over at first: a yes or no is one at once, then the first text that is no number of an order. */
export const rowsToTake = (columns: ColumnSchema[], table?: TableSchema): Pick<Filter, "column" | "operator" | "value"> =>
  conditionOn(columns.find((c) => kindOf(c) === "boolean") ?? columns.find((c) => kindOf(c) === "text" && !isIdColumn(c.columnName, table)) ?? columns[0]);

/** The condition a new filter row starts with: a column nobody filters by yet, one that names things before a date before a number. */
export function nextFilter(filters: Filter[], columns: ColumnSchema[], table?: TableSchema): Filter {
  const free = columns.filter((c) => !filters.some((f) => f.column === c.columnName));
  const rank: Record<string, number> = { "category-low": 0, boolean: 1, temporal: 2, measure: 3 };
  const usual = [...(free.length > 0 ? free : columns)].map((c) => ({ c, at: rank[classifyColumn(c, table)] ?? 4 }));
  return conditionOn(usual.sort((a, b) => a.at - b.at)[0]?.c);
}

type Condition = Pick<Filter, "column" | "operator" | "value" | "valueTo" | "valueColumn">;

/** What kind of value an operator reads: two that read the same kind can take the value over from each other. */
const reads = (operator: string) => (NO_VALUE_OPS.includes(operator) ? "none" : RELATIVE_DATE_N_OPS.includes(operator) ? "count" : operator === "in" || operator === "not_in" ? "list" : "value");

/** A condition after a person changed a part of it: what no longer fits the new column or operator goes. */
export function changed<C extends Condition>(condition: C, patch: Partial<C>, columns: ColumnSchema[]): C {
  const next = { ...condition, ...patch };
  if (next.column !== condition.column) {
    const now = named(columns, next.column), isSameKind = kindOf(now) === kindOf(named(columns, condition.column));
    const fresh = conditionOn(now);
    return { ...next, operator: isSameKind ? condition.operator : fresh.operator, value: fresh.value, valueTo: undefined, valueColumn: undefined };
  }
  if (next.operator === condition.operator) return next;
  if (reads(next.operator) !== reads(condition.operator)) {
    // One value is a list of one; the first of a list is no answer to "which one?".
    const isListOfIt = reads(condition.operator) === "value" && reads(next.operator) === "list" && !isParamRef(condition.value);
    next.value = isListOfIt ? condition.value : "";
  }
  if (!COLUMN_COMPARISON_OPS.has(next.operator)) next.valueColumn = undefined;
  if (next.operator !== "between") next.valueTo = undefined;
  if (!PARAM_BINDABLE_OPS.has(next.operator) && isParamRef(next.value)) next.value = "";
  return next;
}

/** What a value can be taken from instead of being typed: a filter of the dashboard, or what the server knows of whoever looks. `kinds`: what
 *  it can be compared with. `to`: it is the first day of a period, and its last day is that one. */
export interface Bindable { value: string; label: string; kinds: Kind[]; to?: string }

/** What a value of this type can be compared with. */
export const kindsOfType = (type: string | undefined): Kind[] =>
  [/date|time/i.test(type ?? "") ? "date" : /^(int|long|short|dec|num|float|double|big)/i.test(type ?? "") ? "number" : /^bool/i.test(type ?? "") ? "boolean" : "text"];

/** What the server knows of whoever looks is a name or a key, and it knows the day. */
export const kindsOfServerValue = (name: string): Kind[] => (/^dp_(today|now)$/.test(name) ? ["date"] : ["text", "number"]);

export const thatFit = <B extends { kinds: Kind[] }>(offers: readonly B[], kind: Kind): B[] => offers.filter((o) => o.kinds.includes(kind));

/** The condition with a filter of the dashboard in the place of a value. A period fills both ends, and "on" a period is between its days. */
export function takingFilter<C extends Condition>(condition: C, part: "value" | "valueTo", filter: Pick<Bindable, "value" | "to">, columns: ColumnSchema[]): C {
  const isPeriod = part === "value" && filter.to && ["between", "equals"].includes(condition.operator);
  const next = isPeriod && condition.operator !== "between" ? changed(condition, { operator: "between" } as Partial<C>, columns) : condition;
  return { ...next, [part]: paramRefOf(filter.value), ...(isPeriod ? { valueTo: paramRefOf(filter.to!) } : {}) };
}

/** The other columns this one can be compared with. */
export const comparableWith = (column: string, columns: ColumnSchema[]): ColumnSchema[] =>
  columns.filter((c) => c.columnName !== column && kindOf(c) === kindOf(named(columns, column)));

/* ---- sums ---- */

const OF_NUMBERS = ["SUM", "AVG", "MEDIAN"];

/** The columns this aggregation means something for, and is right for. "*", the rows themselves, is for a count and stands beside them. */
export function fieldsOf(aggregation: string, columns: ColumnSchema[]): ColumnSchema[] {
  const fn = aggregation.toUpperCase();
  if (OF_NUMBERS.includes(fn)) return columns.filter((c) => kindOf(c) === "number" && !isWrongOf(fn, c.repeated));
  return fn === "MIN" || fn === "MAX" ? columns.filter((c) => kindOf(c) !== "boolean") : columns;
}

/** The aggregations there is a column for. The rows themselves can always be counted. */
export const aggregationsFor = (columns: ColumnSchema[], hasMedian: boolean): AggregationDef[] =>
  AGGREGATIONS.filter((a) => (a.value !== "MEDIAN" || hasMedian) && (a.value === "COUNT" || a.value === "PERCENT" || fieldsOf(a.value, columns).length > 0));

/** The aggregation of a measure, taken over what it can be taken over. */
export function withAggregation(measure: Measure, aggregation: string, columns: ColumnSchema[], table?: TableSchema): Measure {
  if (aggregation === "PERCENT") return withReading({ ...measure, aggregation, field: "*", where: measure.where ?? rowsToTake(table?.columns ?? columns, table) }, "plain");
  const fields = fieldsOf(aggregation, columns);
  const isFit = measure.field === "*" ? aggregation === "COUNT" : fields.some((c) => c.columnName === measure.field);
  const field = isFit ? measure.field : (measuresOf(fields, table)[0] ?? fields[0])?.columnName ?? "*";
  const next = { ...measure, aggregation, field };
  return readingsOf(next, true, true).some((r) => r.value === readingOf(next)) ? next : withReading(next, "plain");
}

/** What a new measure starts with: how many rows, then the sum of a number that is not summed yet. */
export function nextMeasure(measures: Measure[], columns: ColumnSchema[], table?: TableSchema): Measure {
  const isThere = (aggregation: string, field: string) => measures.some((m) => m.aggregation.toUpperCase() === aggregation && m.field === field);
  if (!isThere("COUNT", "*")) return { aggregation: "COUNT", field: "*" };
  for (const aggregation of ["SUM", "AVG"]) {
    const free = measuresOf(fieldsOf(aggregation, columns), table).find((c) => !isThere(aggregation, c.columnName));
    if (free) return { aggregation, field: free.columnName };
  }
  const other = columns.find((c) => !isThere("COUNT DISTINCT", c.columnName));
  return { aggregation: "COUNT DISTINCT", field: (other ?? columns[0])?.columnName ?? "*" };
}

export type Reading = "plain" | "share" | "runningTotal" | "moving" | "change" | "rank";

/** A percentage of rows has a total of its own. */
const OF_COLUMNS = AGGREGATIONS.map((a) => a.value).filter((value) => value !== "PERCENT");

const READINGS: { value: Reading; label: string; needs?: "time" | "groups"; of: string[] | null }[] = [
  { value: "plain", label: "the number itself", of: null },
  { value: "share", label: "% of the total", needs: "groups", of: OF_COLUMNS },
  { value: "runningTotal", label: "running total", needs: "time", of: RUNNING_TOTAL_AGGREGATIONS },
  { value: "moving", label: "moving average", needs: "time", of: QUICK_CALC_AGGREGATIONS },
  { value: "change", label: "change from the one before", needs: "time", of: QUICK_CALC_AGGREGATIONS },
  { value: "rank", label: "rank, the largest first", needs: "groups", of: QUICK_CALC_AGGREGATIONS },
];

/** The ways a measure can be shown in this question. */
export const readingsOf = (measure: Measure, isGrouped: boolean, isOverTime: boolean): { value: Reading; label: string }[] =>
  READINGS.filter(({ needs, of }) => (!of || of.includes(measure.aggregation.toUpperCase())) && (needs === "time" ? isOverTime : needs === "groups" ? isGrouped : true));

export const readingOf = (measure: Measure): Reading => (measure.runningTotal ? "runningTotal" : measure.quickCalc ?? (measure.share ? "share" : "plain"));

export function withReading(measure: Measure, reading: Reading): Measure {
  const { share: _s, runningTotal: _r, quickCalc: _q, ...plain } = measure;
  return reading === "plain" ? plain : reading === "share" ? { ...plain, share: true }
    : reading === "runningTotal" ? { ...plain, runningTotal: true } : { ...plain, quickCalc: reading };
}

/** True while the question is one series over time: the only order in which a running total or a change means something. */
export const isOverTime = (query: Pick<VisualQuery, "groupBy" | "groupByBuckets">): boolean =>
  query.groupBy.length === 1 && Boolean(query.groupByBuckets?.[query.groupBy[0]]);

/* ---- order ---- */

const WORDS: Record<Kind, [up: string, down: string]> = {
  number: ["smallest first", "largest first"], date: ["oldest first", "newest first"], boolean: ["no first", "yes first"], text: ["A to Z", "Z to A"],
};

export function directionsOf(column: ColumnSchema | undefined): { value: Sort["direction"]; label: string }[] {
  const [up, down] = WORDS[kindOf(column)];
  return [{ value: "ASC", label: up }, { value: "DESC", label: down }];
}

/** True for a question that shows only the first of its groups: without an order nobody can say which ones those are, and they are
 *  others each time it is asked. */
export const needsOrder = ({ groupBy, limit, limitParam }: Pick<VisualQuery, "groupBy" | "limit" | "limitParam">): boolean =>
  groupBy.length > 0 && Boolean(limit || limitParam);

/** What a new order starts with: the largest number first, else the newest date, else the first column from A to Z. */
export function nextSort(query: VisualQuery, columns: ColumnSchema[], table?: TableSchema): Sort | null {
  const offered = sortableColumns(query, columns).filter((c) => !query.sort.some((s) => s.column === c.columnName));
  const sums = query.summarize.map((m) => aggregateColumnName(query, m));
  const best = offered.find((c) => sums.includes(c.columnName)) ?? offered.find((c) => kindOf(c) === "date") ?? offered.find((c) => isMeasure(c, table)) ?? offered[0];
  return best ? { column: best.columnName, direction: kindOf(best) === "text" ? "ASC" : "DESC" } : null;
}

/* ---- calculated columns ---- */

/** A name nobody has yet: "calculated", "calculated 2". */
export function freshName(taken: string[]): string {
  const isFree = (name: string) => !taken.some((t) => t.toLowerCase() === name.toLowerCase());
  let n = 1;
  while (!isFree(n === 1 ? "calculated" : `calculated ${n}`)) n++;
  return n === 1 ? "calculated" : `calculated ${n}`;
}

/** What a new calculated column starts with: the first two numbers of the table multiplied, or the only one times one. */
export function nextComputed(columns: ColumnSchema[], taken: string[], table?: TableSchema): ComputedColumn {
  const [left, right] = columns.filter((c) => isMeasure(c, table)).map((c) => c.columnName);
  return { name: freshName(taken), left: left ?? "1", operator: "*", right: right ?? "1" };
}

/** The question after its calculated columns changed: a new name is said everywhere it is used, and what used a column that went goes. */
function withComputed(query: VisualQuery, computed: ComputedColumn[]): VisualQuery {
  const before = query.computed ?? [], isSameList = before.length === computed.length;
  const names = new Map<string, string | null>();
  before.forEach((c, i) => {
    if (computed.some((now) => now.name === c.name)) return;
    names.set(c.name, isSameList ? computed[i].name : null);
  });
  return withNames({ ...query, computed }, names);
}

/** The question with these columns by their new names, and without what used one that has none any more (`null`). */
function withNames(query: VisualQuery, names: Map<string, string | null>): VisualQuery {
  if (names.size === 0) return query;
  const now = (column: string) => (names.has(column) ? names.get(column)! : column);
  const isLeft = (...columns: (string | undefined)[]) => columns.every((c) => !c || now(c) !== null);
  const byName = <V,>(map: Record<string, V> | undefined) => map && Object.fromEntries(Object.entries(map).filter(([c]) => isLeft(c)).map(([c, v]) => [now(c), v]));
  return {
    ...query,
    columns: query.columns?.filter((c) => isLeft(c)).map(now),
    filters: query.filters.filter((f) => isLeft(f.column, f.valueColumn)).map((f) => ({ ...f, column: now(f.column), ...(f.valueColumn ? { valueColumn: now(f.valueColumn) } : {}) })),
    groupBy: query.groupBy.filter((c) => isLeft(c)).map(now),
    groupByBuckets: byName(query.groupByBuckets),
    groupByNumericBuckets: byName(query.groupByNumericBuckets),
    summarize: query.summarize.filter((m) => isLeft(m.field, m.where?.column, m.where?.valueColumn)).map((m) => ({
      ...m, field: now(m.field),
      ...(m.where ? { where: { ...m.where, column: now(m.where.column), ...(m.where.valueColumn ? { valueColumn: now(m.where.valueColumn) } : {}) } } : {}),
    })),
    sort: query.sort.filter((s) => isLeft(s.column)).map((s) => ({ ...s, column: now(s.column) })),
  };
}

/* ---- a table that changed ---- */

/** The columns of the table a calculated column is worked out from; a formula is read by the database. */
const operandsOf = (query: VisualQuery, c: ComputedColumn): string[] => (isFormulaColumn(c) ? [partOf(query, c)].filter((name) => name !== null) : [c.left, c.right].filter((o) => o?.trim() && !isNumberOperand(o)));

/** Every column the question names, but for those that only stand in a formula. */
function namesIn(query: VisualQuery): string[] {
  const isList = query.groupBy.length === 0 && query.summarize.length === 0;
  const named = [
    ...(query.columns ?? []), ...query.filters.flatMap((f) => [f.column, f.valueColumn]), ...query.groupBy,
    ...query.summarize.flatMap((m) => [m.field, m.where?.column, m.where?.valueColumn]), ...(query.computed ?? []).flatMap((c) => operandsOf(query, c)),
    // A question that sums is sorted by its sums too.
    ...(isList ? query.sort.map((s) => s.column) : []),
  ];
  return [...new Set(named.filter((name): name is string => Boolean(name) && name !== "*"))];
}

/** The columns the question names and its table does not have: they were renamed or dropped since it was asked. */
export function goneFrom(query: VisualQuery, table: ColumnSchema[]): string[] {
  const there = new Set([...table.map((c) => c.columnName), ...(query.computed ?? []).map((c) => c.name)].map((name) => name.toLowerCase()));
  return namesIn(query).filter((name) => !there.has(name.toLowerCase()));
}
/** Those of its columns of linked tables that cannot be read any more, each with what is missing. */
export function goneBehind(query: VisualQuery, own: TableSchema, schema: SchemaInfo): Record<string, Gone> {
  const names = namesIn(query);
  return Object.fromEntries((query.linked ?? []).filter(({ name }) => names.includes(name)).flatMap((one) => { const gone = goneOnTheWay(one, own, schema); return gone ? [[one.name, gone]] : []; }));
}

/** The question with only those columns of linked tables that it still says somewhere. */
export function withLinkedInUse(query: VisualQuery): VisualQuery {
  const { linked, ...rest } = query, calculated = (query.computed ?? []).map((c) => c.name);
  if (!linked) return query;
  const names = namesIn(query), formulas = (query.computed ?? []).filter(isFormulaColumn).map((c) => c.formula!.toLowerCase());
  const used = linked.filter(({ name }) => !calculated.includes(name) && (names.includes(name) || formulas.some((text) => text.includes(name.toLowerCase()))));
  return used.length === linked.length ? query : used.length > 0 ? { ...rest, linked: used } : rest;
}

/** What is gone, in words. `linked`: behind which of these columns of linked tables what is missing. */
export function saysGone({ table, columns, linked = {} }: { table: string; columns: string[]; linked?: Record<string, Gone> }): string {
  const own = columns.filter((name) => !linked[name]), others = new Map<string, Set<string>>();
  for (const gone of columns.flatMap((name) => linked[name] ?? [])) others.set(gone.table, new Set([...(others.get(gone.table) ?? []), ...gone.columns]));
  return [
    ...(own.length > 0 || columns.length === 0 ? [saysOne(table, own)] : []), ...[...others].map(([name, gone]) => saysOne(name, [...gone])),
  ].join(" ");
}
function saysOne(table: string, columns: string[]): string {
  if (columns.length === 0) return `There is no table “${table}” any more.`;
  const names = columns.map((c) => `“${c}”`);
  return `The table “${table}” has no column${names.length > 1 ? "s" : ""} ${names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]} any more.`;
}

/** The question without these columns, and without everything that used one of them. */
export function withoutGone(query: VisualQuery, gone: string[]): VisualQuery {
  const isGone = (c: ComputedColumn) => operandsOf(query, c).some((o) => gone.includes(o));
  const computed = query.computed?.filter((c) => !isGone(c));
  const names = [...gone, ...(query.computed ?? []).filter(isGone).map((c) => c.name)];
  const { columns, ...next } = withNames({ ...query, computed }, new Map(names.map((name) => [name, null])));
  return { ...next, columns: columns?.length ? columns : undefined };
}

/* ---- the whole question ---- */

/**
 * The question after a change, without what the change leaves hanging: a running total without its dates is the plain number again, an
 * order by a sum that is an average now goes on by its new name, and one by a column that is not shown any more goes. The first ten groups
 * are the ten largest, or the ten newest, until another order is picked. So the steps show what is asked, and nothing else. `table`: the
 * columns of the table it asks.
 */
export function withChange(before: VisualQuery, patch: Partial<VisualQuery>, table: ColumnSchema[]): VisualQuery {
  const { computed, ...others } = patch;
  const asked = { ...(computed ? withComputed(before, computed) : before), ...others };
  const isGrouped = asked.groupBy.length > 0, overTime = isOverTime(asked);
  const next = {
    ...asked,
    summarize: asked.summarize.map((m) => (readingsOf(m, isGrouped, overTime).some((r) => r.value === readingOf(m)) ? m : withReading(m, "plain"))),
  };
  const namesOf = (query: VisualQuery) => query.summarize.map((m) => aggregateColumnName(query, m));
  const [was, is] = [namesOf(before), namesOf(next)];
  // The same row of the list, renamed by the change. After a row was taken away the names say which ones are left.
  const renamed = was.length === is.length ? new Map(was.map((name, i) => [name, is[i]])) : new Map<string, string>();
  const columns = columnsFor(next, table), offered = new Set(sortableColumns(next, columns).map((c) => c.columnName));
  const sort = next.sort.map((s) => (offered.has(s.column) ? s : { ...s, column: renamed.get(s.column) ?? s.column })).filter((s) => offered.has(s.column));
  if (sort.length > 0 || !needsOrder(next)) return { ...next, sort };
  const first: Sort | null = overTime ? { column: next.groupBy[0], direction: "DESC" } : nextSort({ ...next, sort }, columns);
  return { ...next, sort: first ? [first] : [] };
}
