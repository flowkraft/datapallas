// What the canvas knows about a widget's data: its columns, which of them name things and which are numbers, how many
// different values each has. Read once, when the table is known and when the rows arrive, for the panel, the widget and
// everything that is picked from the data (`widget-settings.ts`).
//
// Pure: no React, no store, no request. A question about ONE column ("is it a date?") is answered in
// `smart-defaults/classification.ts`, never here.
import type { DataSource, TimeBucket, VisualQuery, Widget } from "@/lib/stores/canvas-store";
import type { ColumnSchema, QueryResult, TableSchema } from "./types";
import { formatOfCells } from "./cell-format";
import { isPercentOfRows } from "./aggregations";
import { inText } from "./column-settings";
import { nameForReader } from "./column-titles";
import { isIdOfName } from "./name-instead";
import { kindOfName, namesCount } from "./number-format";
import { percentOfRowsName } from "./percent-of-rows";
import { columnsFor } from "./question-steps";
import { repeatedNumbersOf } from "./repeated-numbers";
import { aggregateColumnName, columnShownAs, columnShownBy, inShownNames, rowLimitOf, withGroups } from "./sql-builder";
import {
  classifyColumn, drawsRows, groupsDrawn, hasLatLonColumns, hintOf, isCoordinate, isDatePart, isIdColumn, isTemporalExtraction, splitDimsAndMeasures,
  type CardinalityMap, type ColumnKind,
} from "./smart-defaults";

type SummarizeEntry = VisualQuery["summarize"][number];

/** Which columns name things and which are numbers. */
export interface DataShape {
  /** `bucket`: how fine it cuts a date. `isExtraction`: a part of a date (the day of the week, the month of the year), and so a name and
   *  not a time line. */
  dims: { name: string; kind: ColumnKind; bucket?: TimeBucket; isExtraction?: boolean }[];
  measures: { name: string }[];
}

/** What is kept on the widget: its columns, and which of them name things and which are numbers. */
export interface WidgetData {
  columns: ColumnSchema[];
  shape: DataShape;
}

/** The question a widget asks in the Visual tab; none for SQL, a script or a widget without data. */
export function visualQueryOf(dataSource: DataSource | null | undefined): VisualQuery | undefined {
  return dataSource?.mode === "visual" ? dataSource.visualQuery : undefined;
}

/** What a widget asks, as far as clicks can say it, whichever way it is asked; undefined for SQL and scripts that do more. A map asks only
 *  for the groups it draws. */
export function questionOf(widget: Partial<Pick<Widget, "type" | "displayConfig" | "dataSource" | "asks">> | null | undefined): VisualQuery | undefined {
  const { type, displayConfig, dataSource, asks } = widget ?? {};
  const query = visualQueryOf(dataSource);
  return query ? withGroups(query, groupsDrawn(type, displayConfig, query)) : dataSource?.mode === "visual" || !dataSource ? undefined : asks;
}

/** The groups of a question that a widget does not ask all for, under the names they come back with; else none. */
function groupsToDraw(widget: Parameters<typeof questionOf>[0]): { name: string; isAsked: boolean }[] {
  const query = visualQueryOf(widget?.dataSource), asked = questionOf(widget);
  return query && asked && query !== asked ? query.groupBy.map((group) => ({ name: columnShownAs(query, group), isAsked: asked.groupBy.includes(group) })) : [];
}

/** True when the question groups or sums, false when it lists the rows of a table, undefined when nobody can tell (SQL and scripts that
 *  do more than clicks can say, and what SQL answered with only some of its rows). */
export function isAggregated(query: VisualQuery | undefined): boolean | undefined {
  if (!query) return undefined;
  return query.kind === "cube" || (query.summarize?.length ?? 0) > 0 || (query.groupBy?.length ?? 0) > 0 || (query.from ? undefined : false);
}

/** True when a question sums everything up: it answers one row, whatever a filter leaves, and nothing in it is a name to draw by. How many
 *  orders there are and when the last one came is no line over time. */
function isTotal(query: VisualQuery | undefined): boolean {
  if (query?.kind === "cube") return (query.cubeSelection?.measures?.length ?? 0) > 0 && (query.cubeSelection?.dimensions?.length ?? 0) === 0;
  return (query?.summarize?.length ?? 0) > 0 && (query?.groupBy?.length ?? 0) === 0;
}

/** How fine a question groups its dates, by column. A cube says it in the names it was asked for. */
function bucketsOf(query: VisualQuery | undefined): Record<string, TimeBucket | undefined> {
  const buckets = query?.kind === "cube" ? query.cubeSelection?.granularities : query && inShownNames(query).groupByBuckets;
  return (buckets as Record<string, TimeBucket> | undefined) ?? {};
}

/** True when the question says in which order its rows come. Without a word about it a database may answer them in another
 *  order each time. */
export function isSorted(query: VisualQuery | undefined, dataSource?: DataSource | null): boolean {
  if (query) return (query.kind === "cube" ? query.cubeSelection?.order ?? [] : query.sort ?? []).length > 0;
  if (dataSource?.mode === "script") return /\border\s+by\b|\.sort\b/i.test(dataSource.script ?? "");
  // The order inside a window or a subquery is none of the rows.
  let sql = dataSource?.sql ?? "";
  for (let outer = ""; outer !== sql; ) { outer = sql; sql = sql.replace(/\([^()]*\)/g, ""); }
  return /\border\s+by\b/i.test(sql);
}

/** What a question sorts its rows by, the first one first. */
export function sortOf(query: VisualQuery | undefined): { column: string; isDown: boolean }[] {
  const isDown = (word: string) => word.toLowerCase() === "desc";
  return query?.kind === "cube" ? (query.cubeSelection?.order ?? []).map(({ member, dir }) => ({ column: member, isDown: isDown(dir) }))
    : (query ? inShownNames(query).sort ?? [] : []).map(({ column, direction }) => ({ column, isDown: isDown(direction) }));
}

/** What a table is called in a title: without the `tbl_` or the `dim_` in front that only its database reads. */
function titleOfTable(query: VisualQuery | undefined): string | undefined {
  if (!query || query.kind === "cube" || query.from || !query.table) return undefined;
  return nameForReader(query.table.replace(/^(tbl|vw|dim|fact|fct|stg)_(?=.)/i, ""));
}

/** What counts the rows of a table is the number of them: "Number of orders". A name that is no plural ("inventory") does not say what
 *  one row is, and the count stays a count. A summary of only some of the rows says of which: "Amount (overdue)". */
function titlesOfSums(query: VisualQuery | undefined): Record<string, string> {
  if (!query || query.kind === "cube") return {};
  const table = titleOfTable(query), isPlural = !!table && /[^sui]s$/i.test(table);
  return Object.fromEntries((query.summarize ?? []).flatMap((sum) => {
    const isCount = isPlural && sum.aggregation.toUpperCase() === "COUNT" && sum.field === "*";
    if (sum.name || isPercentOfRows(sum) || !(isCount || sum.where)) return [];
    const name = nameForReader(aggregateColumnName(query, { ...sum, where: undefined }));
    const title = isCount ? name.replace(/^Count %$/, `% of ${inText(table)}`).replace(/^Count\b/, `Number of ${inText(table)}`) : name;
    const some = nameForReader(percentOfRowsName(sum.where)).slice("% ".length);
    return [[aggregateColumnName(query, sum), some === "of rows" ? title : `${title} (${some})`]];
  }));
}

/** A word, not a number, a day or a yes: what a title can say of the rows that are left. */
const isWord = (value: string) => /[a-z]/i.test(value) && !/^(true|false)$/i.test(value) && !value.includes("${") && value.length <= 24;

/** The rows a question keeps, where one word or a few say it: "overdue" for `status is overdue`. Two numbers of the same name are told apart
 *  by it. Undefined for everything else a condition can be, and for one that a filter of the dashboard decides. */
function rowsKept(query: VisualQuery | undefined): string | undefined {
  if (!query) return undefined;
  const conditions = query.kind === "cube"
    ? (query.cubeSelection?.filters ?? []).filter((f) => f.operator === "equals" || f.operator === "in").map((f) => f.values)
    : query.filters.some((f) => f.join === "or") ? []
      : query.filters.filter((f) => !f.switchParam && !f.valueColumn && (f.operator === "equals" || f.operator === "in"))
        .map((f) => (f.operator === "in" ? f.value.split(",").map((v) => v.trim()) : [f.value]));
  const words = conditions.filter((values) => values.length > 0 && values.every(isWord)).flat();
  if (words.length === 0 || words.length > 3) return undefined;
  return words.map((word) => (/^[a-z0-9]+(_[a-z0-9]+)+$/.test(word) ? word.replace(/_/g, " ") : word)).join(", ");
}

/** The columns a question can use: the table's own and the ones the question works out for itself. */
export function sourceColumnsOf(table: TableSchema | null | undefined, query: VisualQuery | undefined): ColumnSchema[] {
  if (!table || query?.kind === "cube") return [];
  return columnsFor(query ?? {}, table.columns);
}

function named(columns: ColumnSchema[], name: string): ColumnSchema | undefined {
  return columns.find((c) => c.columnName === name)
    ?? columns.find((c) => c.columnName.toLowerCase() === name.toLowerCase());
}

const A_DAY = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}.*)?$/;

/** What a column holds, told by its values: the first ones that are not empty. */
function typeOfValues(rows: Record<string, unknown>[], name: string): string | undefined {
  const values: unknown[] = [];
  for (const row of rows) {
    const v = row[name];
    if (v !== null && v !== undefined && v !== "") values.push(v);
    if (values.length === 20) break;
  }
  if (values.length === 0) return undefined;
  if (values.every((v) => typeof v === "number")) return "DOUBLE";
  if (values.every((v) => typeof v === "boolean")) return "BOOLEAN";
  if (values.every((v) => typeof v === "string" && A_DAY.test(v))) return "TIMESTAMP";
  return "VARCHAR";
}

/** The number a Summarize row gives, as a column. The smallest and the largest of a column are of that column's own type. */
function columnOfSum(name: string, sum: SummarizeEntry, source: ColumnSchema[]): ColumnSchema {
  const plain = !sum.share && !sum.runningTotal && !sum.quickCalc;
  const own = plain && ["min", "max"].includes(sum.aggregation.toLowerCase()) ? named(source, sum.field) : undefined;
  return { columnName: name, typeName: own?.typeName ?? "DOUBLE", isNullable: true };
}

/** The columns the answer will have, told by the question alone: before the rows are there, or when there are none. */
export function expectedColumns(table: TableSchema, query: VisualQuery | undefined): ColumnSchema[] {
  const source = sourceColumnsOf(table, query);
  if (!query) return source;
  const own = (names: string[]) => names.flatMap((name) => { const c = named(source, name); return c ? [{ ...c, columnName: columnShownAs(query, c.columnName) }] : []; });
  if (query.summarize.length === 0 && query.groupBy.length === 0) {
    const [columns, computed] = [source.slice(0, table.columns.length), source.slice(table.columns.length)];
    // One of a linked table that only a condition uses is in the question, not in its answer.
    return [...own(query.columns ?? columns.filter((c) => !c.linked).map((c) => c.columnName)), ...computed];
  }
  const groups = own(query.groupBy);
  const sums = query.summarize.map((sum) => columnOfSum(aggregateColumnName(query, sum), sum, source));
  return [...groups, ...sums];
}

/** The columns the answer has: typed by the table where it is the table's own column, else by the values. */
function answeredColumns(rows: Record<string, unknown>[], table: TableSchema | null, query: VisualQuery | undefined): ColumnSchema[] {
  const source = sourceColumnsOf(table, query);
  const sums = new Map((query?.kind === "cube" ? [] : query?.summarize ?? []).map((sum) => [aggregateColumnName(query!, sum), sum]));
  return Object.keys(rows[0]).map((name) => {
    const sum = sums.get(name);
    if (sum) return columnOfSum(name, sum, source);
    const column = columnShownBy(query, name), own = named(source, column);
    // A day of the week or a month of the year is no longer the date it was taken from.
    if (own && !isTemporalExtraction(query?.groupByBuckets?.[column])) return { ...own, columnName: name };
    return { columnName: name, typeName: typeOfValues(rows, name) ?? own?.typeName ?? "VARCHAR", isNullable: true };
  });
}

/** The numbers that name their rows, where nobody says what the rows are grouped by (SQL, a script): a year, a yes or no kept
 *  as 1 and 0, and one that stands before all the amounts and tells the rows apart: a rating, a floor, or beside a name that comes
 *  back the months since somebody signed up. An amount or a count does that only where the rows come in its order: the customers with
 *  one order, with two, with three. Out of order it is a number like the one after it. */
function numbersThatName(columns: string[], numbers: string[], rows: Record<string, unknown>[]): string[] {
  const first = columns.find((c) => numbers.includes(c));
  const names = columns.filter((c) => !numbers.includes(c));
  const count = (of: string[]) => new Set(rows.map((r) => JSON.stringify(of.map((c) => r[c])))).size;
  const tellsApart = (number: string) => count([...names, number]) === rows.length
    && (names.length === 0 || (count(names) < rows.length && count([number]) * 2 <= rows.length));
  const isInOrder = (values: unknown[]) => values.every((v, i) => i === 0 || Number(values[i - 1]) <= Number(v))
    || values.every((v, i) => i === 0 || Number(values[i - 1]) >= Number(v));
  const naming = numbers.filter((name) => {
    const values = rows.map((r) => r[name]).filter((v) => v !== null && v !== undefined && v !== "");
    if (values.length < 2 || !values.every(Number.isInteger)) return false;
    const isYesOrNo = values.every((v) => v === 0 || v === 1) && new Set(values).size === 2 && kindOfName(name) !== "share";
    return isDatePart(name, values as number[]) || isYesOrNo
      || (name === first && tellsApart(name) && (names.length > 0 || !(namesCount(name) || kindOfName(name) === "currency") || isInOrder(values)));
  });
  return naming.length < numbers.length ? naming : [];
}

/** The months, quarters or weeks a text says it is: `2026-05`, `2026-Q1`, `2026-W10`. */
function periodIn(rows: Record<string, unknown>[], name: string): TimeBucket | undefined {
  const values = rows.slice(0, 200).map((row) => row[name]);
  return values.every((v) => v === null || typeof v === "string") ? formatOfCells(name, values).dateUnit as TimeBucket | undefined : undefined;
}

/** Which columns name things and which are numbers. What the question groups by names things, whatever its type. */
function shapeOf(columns: ColumnSchema[], query: VisualQuery | undefined, table: TableSchema | null, rows: Record<string, unknown>[] = []): DataShape {
  const names = columns.map((c) => c.columnName);
  const split = splitDimsAndMeasures(columns);
  const asked = query?.kind === "cube" ? (query.cubeSelection?.dimensions ?? []).map((d) => d.split(".")[0]) : query ? inShownNames(query).groupBy ?? [] : [];
  const groups = names.filter((n) => asked.includes(n));
  // A latitude and a longitude say together where something is: alone they name nothing, and nobody adds them up. A lone
  // `long_term_debt` is not half of a place.
  const places = hasLatLonColumns(columns) ? columns.filter(isCoordinate).map((c) => c.columnName) : [];
  const naming = query ? [] : numbersThatName(names, split.measures.map((c) => c.columnName), rows);
  const dims = (groups.length > 0 ? groups : names.filter((n) => naming.includes(n) || split.dims.some((c) => c.columnName === n)))
    .filter((n) => !places.includes(n));
  const measures = split.measures.map((c) => c.columnName)
    .filter((n) => !dims.includes(n) && !places.includes(n) && !(groups.length === 0 && isIdColumn(n, table ?? undefined)));
  const buckets = bucketsOf(query);
  const kindOf = (name: string): DataShape["dims"][number] => {
    const bucket = buckets[name] ?? periodIn(rows, name);
    if (bucket) return isTemporalExtraction(bucket) ? { name, kind: "category-low", bucket, isExtraction: true } : { name, kind: "temporal", bucket };
    const kind = classifyColumn(named(columns, name)!);
    // Free text that a question groups by is a list of names like any other.
    return { name, kind: groups.length > 0 && kind === "text-free" ? "category-low" : kind };
  };
  return { dims: dims.map(kindOf), measures: measures.map((name) => ({ name })) };
}

/** What the values of the text columns say they are: a country, a link, an e-mail address. */
function withHints(columns: ColumnSchema[], rows: Record<string, unknown>[]): ColumnSchema[] {
  return columns.map((c) => {
    if (typeOfValues(rows, c.columnName) !== "VARCHAR") return c;
    const semanticHint = hintOf(c, rows.slice(0, 200).map((r) => r[c.columnName]));
    return semanticHint ? { ...c, semanticHint } : c;
  });
}

/**
 * The widget's data as it can be told now, or null when nothing is known yet (a query in SQL that has not run). `query`: what it asks,
 * where clicks can say it, and `table` the table of that question, once its schema is loaded.
 */
export function readWidgetData(result: QueryResult | null, query: VisualQuery | undefined, table: TableSchema | null): WidgetData | null {
  const rows = result?.data ?? [];
  if (rows.length > 0) {
    const columns = withHints(answeredColumns(rows, table, query), rows);
    return { columns, shape: shapeOf(columns, query, table, rows) };
  }
  if (!query || !table || query.kind === "cube") return null;
  const columns = expectedColumns(table, query);
  return columns.length > 0 ? { columns, shape: shapeOf(columns, query, table) } : null;
}

/** The columns of a table itself: what a slicer offers. */
export function readTable(table: TableSchema): WidgetData {
  return { columns: table.columns, shape: shapeOf(table.columns, undefined, table) };
}

/** What the settings are picked from. */
export interface WidgetFacts {
  columns: ColumnSchema[];
  /** The columns that name things, and those that are numbers, in the order of the data. */
  dims: ColumnSchema[];
  numbers: ColumnSchema[];
  shape: DataShape;
  /** The numbers of linked tables that several of its rows share, as the shipping fee of an order stands on each of its lines: nobody adds
   *  them up. Only a list of rows has some. */
  repeated: ReadonlySet<string>;
  /** How many different values each column that names something has, in the rows the widget has. No value is one of them, unless there
   *  is nothing else in the column: 0. */
  cardinality: CardinalityMap;
  /** The columns that are a part of a date (day of the week, month of the year): names, not a time line. */
  extractions: Set<string>;
  /** How fine the question groups its dates, by column. */
  buckets: Record<string, TimeBucket | undefined>;
  /** The rows of the answer, none before it is there. */
  rows: Record<string, unknown>[];
  /** How many rows the question has; undefined before it ran. */
  rowCount: number | undefined;
  /** True when there may be more rows than these: the question stops after so many. */
  isCut: boolean;
  /** All the groups of the question of a map that asks only for the ones it draws: any of them can be drawn instead. */
  groups: string[];
  /** True for a question that sums everything up into one row. */
  isTotal: boolean;
  /** True for a question that groups or sums, false for the rows of a table that nobody asked anything of yet. Undefined for what a person
   *  wrote and does neither, or more than clicks can say: its rows are what they want drawn. */
  isAggregated: boolean | undefined;
  /** True when a person wrote the question, in SQL or as a script. */
  isOwnQuery: boolean;
  /** True when a person said by name which columns they want. An id among them is meant, too. */
  isColumnsNamed: boolean;
  /** True when the question puts its rows in an order. */
  isSorted: boolean;
  /** Which one, where a person can tell: empty for SQL that does more than clicks can say. */
  sort: { column: string; isDown: boolean }[];
  /** What the one table the question asks is called: `dash_demo.orders` is "Orders". Undefined for a cube, and where nobody can tell. */
  tableTitle: string | undefined;
  /** What its counts, and the summaries of only some of its rows, are called in a title: "Number of orders" says more than "Count". */
  sumTitles: Record<string, string>;
  /** The rows the question keeps, where a word says it: `status is overdue` is "overdue". */
  rowsKept: string | undefined;
  /** True for a cube that stands on the dashboard itself: the question it opens with is only the first of many. */
  isCubeItself: boolean;
}

type Asking = Pick<Widget, "columns" | "dataSource"> & Partial<Pick<Widget, "type" | "displayConfig" | "asks">>;

/** False when these rows answer another question than the one the widget has its columns from. A slicer has the columns of its table to
 *  choose from, and asks for the values of one. */
export function answers(result: QueryResult, widget: Asking): boolean {
  const { type, columns, dataSource, displayConfig } = widget;
  const row = result.data?.[0];
  if (!row || !columns) return true;
  // By more groups than a map draws: before it was a map, or one of other places.
  if (groupsToDraw(widget).some(({ name, isAsked }) => !isAsked && name in row)) return false;
  if (type === "slicer" && dataSource?.mode === "visual") return String((displayConfig?.dslConfig as { field?: string } | undefined)?.field) in row;
  return columns.every((c) => c.columnName in row);
}

const COUNTED = new WeakMap<QueryResult, CardinalityMap>();

function countValues(result: QueryResult | null, names: string[]): CardinalityMap {
  if (!result?.data?.length) return {};
  let counted = COUNTED.get(result);
  if (!counted) COUNTED.set(result, (counted = {}));
  for (const name of names) {
    if (counted[name] !== undefined) continue;
    const values = new Set(result.data.map((r) => r[name] ?? null));
    counted[name] = values.size === 1 && values.has(null) ? 0 : values.size;
  }
  return Object.fromEntries(names.map((name) => [name, counted![name]]));
}

/** `SELECT *`, and `o.*` among others: whatever the table has. */
const EVERYTHING = /(\bselect\s+(distinct\s+)?|,\s*)("?\w+"?\.)?\*/i;

function namesColumns(query: VisualQuery | undefined, dataSource: DataSource | null): boolean {
  if (query) return query.kind === "cube" || query.columns !== undefined || isAggregated(query) === true;
  return dataSource?.mode === "sql" && Boolean(dataSource.generatedSql) && !EVERYTHING.test(dataSource.generatedSql!);
}

/** True when the question stops before its rows may have ended. How many a filter of the dashboard asks for, nobody knows here. */
function isCut({ type, displayConfig }: Asking, query: VisualQuery | undefined, result: QueryResult | null): boolean {
  const read = result?.data.length ?? 0;
  if (!query || query.kind === "cube" || read === 0) return false;
  const limit = rowLimitOf(query, type !== undefined && drawsRows(type, displayConfig ?? {}));
  return query.limitParam !== undefined || (limit > 0 && read >= limit);
}

/** The names to draw by: without the id that only keeps two customers of one name apart. */
function withoutIdOfName(dims: ColumnSchema[], query: VisualQuery | undefined): ColumnSchema[] {
  const groups = query?.kind === "cube" ? [] : query?.groupBy ?? [];
  const id = groups.length === 2 ? groups.find((group, i) => isIdOfName(query!, group, groups[1 - i])) : undefined;
  return id === undefined ? dims : dims.filter((c) => c.columnName !== columnShownAs(query!, id));
}

export function factsOf(
  widget: Asking & Pick<Widget, "shape">,
  result: QueryResult | null,
): WidgetFacts | null {
  const { columns, dataSource } = widget;
  if (!columns?.length || !widget.shape) return null;
  const query = questionOf(widget);
  const isSummedUp = isTotal(query);
  const shape = isSummedUp ? { ...widget.shape, dims: [] } : widget.shape;
  const isDim = new Set(shape.dims.map((d) => d.name));
  const isNumber = new Set(shape.measures.map((m) => m.name));
  // An answer that does not have these columns belongs to the question before.
  const rows = result?.data?.[0] && answers(result, widget) ? result : null;
  const isOwnQuery = dataSource !== null && dataSource.mode !== "visual";
  const aggregated = isAggregated(query) || (isOwnQuery ? undefined : isAggregated(query));
  // The rows of a table: a year or a rating is a number with few values, and names a column of a pivot well.
  const counted = columns.map((c) => c.columnName).filter((n) => (isDim.has(n) || (aggregated === false && isNumber.has(n))) && (!rows || n in rows.data[0]));
  return {
    columns,
    dims: withoutIdOfName(columns.filter((c) => isDim.has(c.columnName)), query),
    numbers: columns.filter((c) => isNumber.has(c.columnName)),
    shape,
    repeated: new Set(repeatedNumbersOf(query).map((name) => columnShownAs(query!, name)).filter((name) => isNumber.has(name))),
    cardinality: countValues(rows, counted),
    extractions: new Set(shape.dims.filter((d) => d.isExtraction).map((d) => d.name)),
    buckets: { ...Object.fromEntries(shape.dims.map((d) => [d.name, d.bucket])), ...bucketsOf(query) },
    rows: rows?.data ?? [],
    rowCount: result?.data?.length === 0 ? 0 : rows?.totalRows,
    isCut: isCut(widget, query, rows),
    groups: groupsToDraw(widget).map(({ name }) => name),
    isTotal: isSummedUp,
    isAggregated: aggregated,
    isOwnQuery,
    isColumnsNamed: namesColumns(query, dataSource),
    isSorted: isSorted(query, dataSource),
    sort: sortOf(query),
    tableTitle: titleOfTable(query),
    sumTitles: titlesOfSums(query),
    rowsKept: rowsKept(query),
    isCubeItself: query?.kind === "cube" && Boolean(query.showInDashboard),
  };
}
