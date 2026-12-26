// Builds ANSI SQL from visual query steps.
//
// THE RULE: everything written here is ANSI SQL, the same text on every one of
// the nine vendors. Where ANSI has no form for something — quoting a name,
// limiting rows, writing a literal, a case-insensitive contains, reading a date
// out of a column — this file calls the vendor layer (`sql-dialects.ts`), which
// is the only place a vendor-specific SQL form may live. There is no vendor
// check in this file, and there must never be one: if a vendor needs a
// different form, it gets a named function in the layer.
//
// What that buys: the SQL is correct regardless of how tables and columns were
// named at creation time (upper, lower, mixed, spaces) and regardless of the
// vendor, and one reader can see what the generator emits without holding nine
// dialects in their head.
//
// The table reference carries its schema only when that schema is not the
// connection's default one, so a table in `main`, `public` or `dbo` produces
// byte-for-byte the SQL it always did.
//
// A relative date filter ("this month", "in the last 30 days") is two computed
// days, not a `CURRENT_DATE` expression: the arithmetic is done in TypeScript
// (`relative-dates.ts`) from today's date, and what this file writes is the same
// half-open range a `between` on a date column writes. `CURRENT_DATE` with an
// interval has no one form on nine vendors, and a computed range is a range a
// test can pin.
//
// A computed column is one arithmetic step over two operands (`computed`), and
// it is a name the rest of the query uses exactly like a column: one resolver
// (`refFor`) turns a name into SQL everywhere a column becomes SQL, so a filter,
// an aggregate, a sort key or a GROUP BY on a computed name writes the
// arithmetic. The operands are a column or a number and nothing else, so no text
// the user typed can reach the SQL as SQL (`computed-columns.ts`).
//
// Two expressions replace a grouped column: a time bucket (`groupByBuckets`),
// which has no ANSI form and therefore comes from the layer, and a numeric bin
// (`groupByNumericBuckets`), which is ANSI and lives here. Both are aliased to
// the original column name so downstream code sees the same identifier.

import type { DataSource, VisualQuery } from "@/lib/stores/canvas-store";
import {
  aliasSafeColumnRef,
  asDecimal,
  averageOf,
  bucketExpr,
  dateExpr,
  daysBetweenExpr,
  decimalDivision,
  dialectFor,
  likeFilter,
  limitClause,
  leftJoinEnd,
  medianExpr,
  quoteColumn,
  quoteIdent,
  sqlLiteral,
  type ColumnRef,
  type SqlDialect,
  type SqlLiteralKind,
  type TableRef,
} from "./sql-dialects";
import { comparesColumns, listedValues, valueBoxIsEmpty } from "./filter-operators";
import { isDayParam, nextDayRef } from "./date-parameters";
import { isRelativeDateOp, relativeDayRange, todayIso } from "./relative-dates";
import { joinsOf, NO_JOINS, type Joins } from "./linked-columns";
import { rowsFrom } from "./sql-text";
import { refForQuery } from "./table-ref";
import { computedColumnsOf, isFormulaColumn, isNumberOperand, isTextComputedColumn, sameDateAs, type ComputedColumn } from "./computed-columns";
import { formulaSql, parseFormula } from "./formula";
import { percentOfRowsName } from "./percent-of-rows";
import { isCompleteCondition, isPercentOfRows, MOVING_AVERAGE_BUCKETS, QUICK_CALC_AGGREGATIONS, type AggregateCondition, type AggregateWhere, type QuickCalc } from "./aggregations";
import type { ColumnSchema } from "./types";

/** Returns true if the value is a canvas parameter reference: `${paramName}`. */
export function isParamRef(value: string): boolean {
  return /^\$\{\w+\}$/.test((value ?? "").trim());
}

/**
 * Extracts parameter IDs from the canonical `parametersConfig.parameters`
 * Map. Used to populate the "bind to parameter" toggle in VisualQueryBuilder's
 * FilterStep — direct read, no parse round-trip needed.
 */
export function extractParamIds(parameters: { id?: string }[] | null | undefined): string[] {
  if (!parameters) return [];
  return parameters.map((p) => p.id).filter((id): id is string => typeof id === "string" && id.length > 0);
}

/** What binding a name writes into a filter's value: the reference itself. */
export function paramRefOf(name: string): string {
  return "${" + name + "}";
}

/** One name the bind chip offers. */
export interface BindableParam {
  /** The name, as it is written into the value: `country`, `dp_user_email`. */
  id: string;
  /** True for a `dp_` variable: the server sets it, the person looking is not asked. */
  fromServer: boolean;
}

/**
 * The names a filter can be bound to: the dashboard's own parameters first, and after them the
 * builtin `dp_` variables the server said it sets for this caller (R9).
 *
 * The builtins are never a list written here. They are the names
 * `/api/user-variables` answered with (`fetchBuiltinParamNames`), which is the same
 * `UserVariables` the server binds them from - one place, so a variable added there is offered
 * here without anybody remembering to add it twice. A name the dashboard declares wins: nothing
 * may be offered twice, and a dashboard may not declare a `dp_` name anyway (the server refuses
 * it on save).
 */
export function bindableParams(
  declared: string[] | null | undefined,
  fromServer: string[] | null | undefined,
): BindableParam[] {
  const offered: BindableParam[] = [];
  const seen = new Set<string>();
  for (const id of declared ?? []) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    offered.push({ id, fromServer: false });
  }
  for (const id of fromServer ?? []) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    offered.push({ id, fromServer: true });
  }
  return offered;
}

/**
 * The declared type of each parameter, from the same canonical
 * `parametersConfig.parameters` Map the ids come from. It travels with the values
 * to the backend, which binds each one as that type instead of as the text an HTML
 * control wrote - a date as a date, a number as a number.
 */
export function extractParamTypes(
  parameters: { id?: string; type?: string }[] | null | undefined,
): Record<string, string> {
  const types: Record<string, string> = {};
  if (!parameters) return types;
  for (const p of parameters) {
    if (typeof p.id === "string" && p.id.length > 0 && typeof p.type === "string" && p.type.length > 0) {
      types[p.id] = p.type;
    }
  }
  return types;
}

// ── What a column holds ────────────────────────────────────────────────────
// One classification of a database type name, used twice: the SQL builder picks
// the literal form from it, and the filter step picks the operator list and the
// input control from it. It was two lists that agreed by accident; a type in one
// and not the other meant the UI offered a date picker whose value then went
// into the SQL as a string.

/** Column type names that hold a number. */
const NUMBER_TYPE_NAMES = new Set([
  "INT", "INTEGER", "INT2", "INT4", "INT8", "SMALLINT", "BIGINT", "TINYINT",
  "DECIMAL", "NUMERIC", "NUMBER", "FLOAT", "FLOAT4", "FLOAT8", "REAL", "DOUBLE",
  "DOUBLE PRECISION", "MONEY", "SMALLMONEY", "SERIAL", "BIGSERIAL",
  "HUGEINT", "UINTEGER", "UBIGINT", "USMALLINT", "UTINYINT",
]);

/** Column type names that hold a date with no time part. */
const DATE_TYPE_NAMES = new Set(["DATE"]);

/** Column type names that hold a date and a time. */
const TIMESTAMP_TYPE_NAMES = new Set([
  "DATETIME", "DATETIME2", "SMALLDATETIME", "TIMESTAMP", "TIMESTAMPTZ",
  "TIMESTAMP_TZ", "TIMESTAMP WITH TIME ZONE", "TIMESTAMP WITHOUT TIME ZONE",
]);

/** Column type names that hold a time of day or a span, but no date. */
const TIME_TYPE_NAMES = new Set([
  "TIME", "TIMETZ", "TIME WITH TIME ZONE", "TIME WITHOUT TIME ZONE", "INTERVAL",
]);

/** Column type names that hold a boolean. */
const BOOLEAN_TYPE_NAMES = new Set(["BOOLEAN", "BOOL", "BIT"]);

/** What a column holds, as far as SQL and the filter UI are concerned. */
export type ColumnClass = "number" | "date" | "timestamp" | "time" | "boolean" | "string";

/**
 * Classify a column by the type the database reported — never by the text the
 * user typed. Anything unrecognised is a string, which is what every column was
 * before this existed, so an unknown type keeps exactly the SQL it had.
 */
export function columnClassOf(column: ColumnSchema | null | undefined): ColumnClass {
  const type = (column?.typeName || "").toUpperCase().split("(")[0].trim();
  if (NUMBER_TYPE_NAMES.has(type)) return "number";
  if (DATE_TYPE_NAMES.has(type)) return "date";
  if (TIMESTAMP_TYPE_NAMES.has(type)) return "timestamp";
  if (TIME_TYPE_NAMES.has(type)) return "time";
  if (BOOLEAN_TYPE_NAMES.has(type)) return "boolean";
  return "string";
}

/**
 * The literal kind a filter value on this column must be written as.
 * `sqlLiteral` then writes the value in the form that kind takes on the
 * connection's vendor.
 *
 * A TIME or INTERVAL column takes a string literal: there is no portable ANSI
 * time literal, and `DATE '09:30:00'` is simply wrong.
 */
export function sqlLiteralKindOf(column: ColumnSchema | null | undefined): SqlLiteralKind {
  const kind = columnClassOf(column);
  return kind === "time" ? "string" : kind;
}

/** The SQL of the six comparisons a filter row may make between two columns (#10). */
const COLUMN_COMPARISON_SQL: Record<string, string> = {
  equals: "=", not_equals: "<>", greater_than: ">", greater_or_equal: ">=", less_than: "<", less_or_equal: "<=",
};

/**
 * The WHERE conditions of filters that must all hold, with the OR groups (#10) made: a row
 * joined to the one above it by "or" (`join: "or"`) is one condition with it, in brackets,
 * and the groups are AND-ed - `(status = 'returned' OR status = 'cancelled') AND channel = 'web'`.
 * A row not applied (a half-typed value) is left out of its group: the `1=1` that stands for it
 * among AND-ed conditions would make an OR group answer every row. A lone row writes exactly
 * what it always wrote.
 */
function orGroupedConditions<F extends { join?: string }>(
  filters: F[],
  conditionFor: (f: F) => string | null,
  notApplied: string,
): string[] {
  const groups: (string | null)[][] = [];
  filters.forEach((f, i) => {
    if (i === 0 || f.join !== "or") groups.push([]);
    groups[groups.length - 1].push(conditionFor(f));
  });
  const out: string[] = [];
  for (const group of groups) {
    if (group.length === 1) {
      if (group[0] !== null) out.push(group[0]);
      continue;
    }
    const applied = group.filter((c): c is string => c !== null && c !== notApplied);
    if (applied.length === 1) out.push(applied[0]);
    else if (applied.length > 1) out.push(`(${applied.join(" OR ")})`);
  }
  return out;
}

/**
 * A filter row switched by a dashboard checkbox (#12) - a Boolean filter's `${name}`:
 * - `on`: the row applies while the box is ticked; unticked or not set, every row passes
 *   ("Below reorder level only");
 * - `off`: the row applies while the box is not ticked; ticked, every row passes
 *   ("Include returns" switches `status <> 'returned'` off).
 * ANSI around the vendor's Boolean literal (`sqlLiteral`): four of the nine have no Boolean
 * type, and compare the bound value with 1 and 0.
 */
export function switchedCondition(condition: string, param: string, when: "on" | "off", dialect: SqlDialect): string {
  const p = paramRefOf(param);
  return when === "on"
    ? `(${p} IS NULL OR ${p} = ${sqlLiteral(false, "boolean", dialect)} OR ${condition})`
    : `(${p} = ${sqlLiteral(true, "boolean", dialect)} OR ${condition})`;
}

/** The kinds of a table's columns, in the form `BuildSqlOptions` takes. */
export function columnKindsOf(
  columns: ColumnSchema[] | null | undefined,
): ReadonlyMap<string, SqlLiteralKind> {
  const out = new Map<string, SqlLiteralKind>();
  for (const c of columns ?? []) {
    if (c?.columnName) out.set(c.columnName, sqlLiteralKindOf(c));
  }
  return out;
}

/**
 * The next calendar day, for the half-open end of a date range. Returns null
 * for anything that is not a plain `yyyy-mm-dd`, which keeps a value the user
 * has half-typed out of the SQL.
 */
export function nextDay(isoDate: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate ?? "").trim());
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (Number.isNaN(d.getTime())) return null;
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/**
 * A decimal literal for a generated expression — a bin width, not a user value.
 *
 * Bin widths are computed (`nicerBinWidth`), so they arrive as binary floats:
 * `0.1 + 0.2` prints as `0.30000000000000004`, and a small width prints as
 * `1e-7`, which no database reads as a number. Twelve significant digits is
 * more than any width needs and removes the noise; the exponent form is then
 * expanded by hand, because `toFixed` is the only way to be sure there is none.
 */
export function decimalLiteral(value: number): string {
  if (!Number.isFinite(value) || value === 0) return "0";
  const rounded = Number(value.toPrecision(12));
  if (Number.isInteger(rounded)) return String(rounded);
  const magnitude = Math.floor(Math.log10(Math.abs(rounded)));
  const digits = Math.min(20, Math.max(1, 11 - magnitude));
  const text = rounded.toFixed(digits).replace(/0+$/, "").replace(/\.$/, "");
  return text === "" || text === "-" ? "0" : text;
}

/**
 * Numeric binning: `FLOOR(CAST(c AS DECIMAL(31,4)) / w) * w`, aliased back to
 * the column name by the caller.
 *
 * ANSI, and one form for every vendor. The CAST is what makes it so: without
 * it, an integer column divided by an integer width is integer division on
 * Postgres, SQL Server and Db2 and floating division elsewhere, so the same
 * bin expression put rows in different bins per vendor. 31 is Db2's maximum
 * precision, so `DECIMAL(31,4)` is accepted everywhere. Negative values bin
 * correctly because FLOOR rounds towards minus infinity.
 */
export function numericBinExpr(
  column: ColumnRef,
  width: number,
  dialect: SqlDialect,
  table?: TableRef | string,
): string {
  const c = aliasSafeColumnRef(column, table, dialect);
  const w = decimalLiteral(Number.isFinite(width) && width > 0 ? width : 1);
  return `FLOOR(${asDecimal(c, dialect)} / ${w}) * ${w}`;
}

/** So many rows of a table are enough to look through. */
const ROWS_LISTED = 500;
/** What a widget reads at most. */
export const ROWS_READ = 10_000;

/** Where a question stops: where its author says (0: nowhere), else a list of rows after the first ones. A question that groups
 *  them, that is drawn from the rows themselves (`drawsRows`), or that reads what SQL answered, reads all it can: the largest of 500
 *  names is no largest one. */
export function rowLimitOf(query: VisualQuery, drawsRows = false): number {
  if (query.limit !== undefined) return query.limit;
  if (query.groupBy.length > 0) return ROWS_READ;
  return query.summarize.length > 0 ? 0 : drawsRows || query.from ? ROWS_READ : ROWS_LISTED;
}

/** The question with only these of its groups; the same one when it has no other. */
export function withGroups(query: VisualQuery, groups: readonly string[] | null | undefined): VisualQuery {
  return !groups || query.groupBy.every((group) => groups.includes(group)) ? query : { ...query, groupBy: query.groupBy.filter((group) => groups.includes(group)) };
}

export interface BuildSqlOptions {
  /** The only groups of the question that are drawn (`smart-defaults/what-fits.ts`): the database adds up the others. */
  groups?: readonly string[] | null;
  /** The widget draws each row of a table (`smart-defaults/what-fits.ts`). */
  drawsRows?: boolean;
  /** Optional connection type (from `dbserver.type`) to drive dialect choice.
   *  If omitted, defaults to SQLite — matches the bundled Northwind sample. */
  connectionType?: string | null;
  /** What a literal compared against each column looks like — `columnKindsOf`
   *  of the table's columns. A date or timestamp column is compared through
   *  `dateExpr`, so it is right even where it is stored as BIGINT epoch ms
   *  (sqlite-jdbc's default for LocalDateTime). A column that is not in the map
   *  is compared against a string literal. */
  columnKinds?: ReadonlyMap<string, SqlLiteralKind>;
  /** The declared type of each dashboard parameter (`extractParamTypes` of
   *  `parametersConfig.parameters`). It decides one thing here: whether a
   *  filter bound to a parameter is bound to a *Date*, and therefore means a
   *  whole day (`date-parameters.ts`). Omit it and a bound filter keeps the
   *  form it had, which is the instant the parameter names. */
  paramTypes?: Record<string, string>;
  /** The day a relative date filter counts back from, as `yyyy-mm-dd`: the
   *  data's today of the connection (`getDataToday`). The browser's own date
   *  when omitted; the tests and the committed case SQL pin it, so their ranges
   *  stay true tomorrow. */
  today?: string;
  /** The conditions the canvas's slicers add to this widget: one `in` filter per slicer field
   *  of the widget's table, each bound to that field's own parameter (`slicer-filters.ts`). They are
   *  written after the query's own filters and always with AND, because a slicer narrows what the
   *  query already asks - including a query that matches ANY of its own filters, where appending
   *  to the OR group would widen it instead. Omitted (every canvas with no slicer) writes exactly
   *  the SQL this builder has always written. */
  slicerFilters?: readonly { column: string; operator: string; value: string }[];
}

export function buildSql(asked: VisualQuery, options: BuildSqlOptions = {}): string {
  const query = withGroups(asked, options.groups);
  // Cube-bound widgets do not generate SQL here — the cube renderer
  // (rb-cube-renderer) drives its own SQL via /api/cubes/{id}/sql.
  if (query.kind === "cube") return "";
  if (!query.table) return "";
  const linked = query.linked ?? [];
  if (linked.length === 0) return writeSql(query, options, NO_JOINS);
  // Joined is what the text really says: not a linked column whose condition is still half typed, or that nothing uses any more.
  const said = new Set<string>();
  writeSql(query, options, { ...NO_JOINS, at: (column) => { said.add(column); return column; } });
  const used = linked.filter((one) => said.has(one.name));
  return writeSql(query, options, used.length > 0 ? joinsOf(query.table, used) : NO_JOINS);
}

function writeSql(query: VisualQuery, options: BuildSqlOptions, joins: Joins): string {
  const { at } = joins;
  const dialect: SqlDialect = dialectFor(options.connectionType);
  const hasAgg = query.summarize.length > 0;
  const timeBuckets = query.groupByBuckets ?? {};
  const numericBuckets = query.groupByNumericBuckets ?? {};
  const columnKinds = options.columnKinds;
  const today = options.today ?? todayIso();
  const paramTypes = options.paramTypes;
  const selectParts: string[] = [];

  const quote = (name: string) => quoteIdent(name, dialect);
  const tableRef: TableRef = refForQuery(query);
  const rows = rowsFrom(tableRef, dialect);
  /** A column of the answer under the name the question gives it. */
  const named = (expr: string, column: string): string => {
    const name = columnShownAs(query, column);
    return expr === quote(name) ? expr : `${expr} AS ${quote(name)}`;
  };

  // The computed columns this query really has - the finished ones. An
  // unfinished one (no name yet, an empty operand box) is left out entirely,
  // the way a filter with an empty value box is.
  const computedColumns = computedColumnsOf(query.computed, columnKinds);
  const computed = new Map(computedColumns.map((one) => [one.name, one]));
  /** The column of the table behind a date's second name; any other name stands for itself. */
  const behind = (column: string): string => sameDateAs(computed.get(column), columnKinds) ?? column;

  /** How a column name becomes SQL. The name of a computed column stands for its
   *  arithmetic, so Filter, Summarize, Sort and GROUP BY write the expression;
   *  every other name is the quoted column it has always been, with its table
   *  before it when there are several. */
  const refFor = (column: string): string => {
    const one = computed.get(column);
    return one ? computedExpr(one, dialect, columnKinds, today, at) : quoteColumn(at(column), dialect);
  };

  /** The kind of literal a value compared against this column must take. A
   *  numeric column is only compared against a number when the value really is
   *  one: half-typed input must not throw, it must simply produce the string
   *  comparison it produced before. */
  const kindFor = (name: string, value: string): SqlLiteralKind => {
    const column = behind(name);
    // A computed column is arithmetic over numbers, so it is compared against a
    // number - nothing reported it, because no database has it as a column.
    // ... unless its formula gives a text (#8), which is compared against a text.
    const one = computed.get(column);
    const kind = one ? (isTextComputedColumn(one, columnKinds) ? "string" : "number") : columnKinds?.get(column);
    if (kind === "number") {
      const text = String(value ?? "").trim();
      return text !== "" && Number.isFinite(Number(text)) ? "number" : "string";
    }
    if (kind) return kind;
    return "string";
  };

  const lit = (column: string, value: string): string =>
    sqlLiteral(value, kindFor(column, value), dialect);

  /** True when a comparison on this column is a comparison of dates. */
  const isTemporal = (name: string): boolean => {
    const column = behind(name);
    if (computed.has(column)) return false;
    const kind = columnKinds?.get(column);
    return kind === "date" || kind === "timestamp";
  };

  // Filter LHS for a temporal column: read through `dateExpr`, so the
  // comparison against a date literal (e.g. a user-picked '2024-01-01') is
  // correct even where the column is stored as BIGINT epoch ms — the typical
  // SQLite-JDBC mapping for java.time.LocalDateTime. Non-temporal columns are
  // never wrapped: decoding an integer id as an epoch would be nonsense.
  const filterLhs = (column: string): string =>
    isTemporal(column) ? dateExpr(at(behind(column)), dialect) : refFor(column);

  const bucketedSelectExpr = (col: string): string | null => {
    const t = timeBuckets[col];
    if (t) return bucketExpr(at(behind(col)), t, dialect, tableRef);
    const n = numericBuckets[col];
    if (n) return numericBinExpr(at(col), n.width, dialect, tableRef);
    return null;
  };

  const bucketSelect = (col: string): string => {
    // A computed column is an expression too, and it is aliased back to its own
    // name for the same reason a bucket is: everything downstream reads the name.
    return named(bucketedSelectExpr(col) ?? refFor(col), col);
  };

  const bucketGroupBy = (col: string): string => {
    const expr = bucketedSelectExpr(col);
    return expr ?? refFor(col);
  };

  // Grouping with nothing to summarize is a question in its own right: "which
  // combinations are there?" - the distinct stages, the countries a customer
  // list holds. The grouped columns are the whole answer, and the rows are made
  // distinct by SELECT DISTINCT rather than by a GROUP BY with no aggregate:
  // the two answer the same rows, and DISTINCT is what the question says.
  const distinctOnly = !hasAgg && query.groupBy.length > 0;

  // The conditions a filter row writes, built before the SELECT because an aggregate's own
  // `where` (#9) is written by the same code. The WHERE clause itself follows the FROM, below.
  //
  // A filter that is not applied - a half-typed value box, an empty IN list - keeps every row. `1=1` is the harmless filler among
  // conditions joined with AND; in a group joined with OR it would keep every row whatever the others say, and is left out
  // (`orGroupedConditions`).
  const notApplied = "1=1";
  /** The SQL one filter row asks for, or null when the row is not applied at all.
   *
   *  Shared by the query's own filters and by the slicers' conditions (`options.slicerFilters`),
   *  so a slicer's `in` list is quoted, typed, bound and vendor-written exactly as a filter row's is.
   */
  const plainConditionFor = (f: (typeof query.filters)[number]): string | null => {
    // A column compared with another column (#10). Two dates are compared as whole days, as a
    // typed date is: through the days from one to the other (`daysBetweenExpr`, the vendor
    // layer), so `delivered_ts after promised_date` means a later day on all nine.
    if (comparesColumns(f)) {
      const other = String(f.valueColumn).trim();
      const op = COLUMN_COMPARISON_SQL[f.operator];
      if (isTemporal(f.column) && isTemporal(other)) {
        return `${daysBetweenExpr(filterLhs(other), filterLhs(f.column), dialect)} ${op} 0`;
      }
      return `${refFor(f.column)} ${op} ${refFor(other)}`;
    }
    // An empty value box means the filter is not applied (the owner,
    // 2026-09-27; the rule itself is `valueBoxIsEmpty`, next to the operator
    // lists). The filter is left out of the WHERE, so the query answers with
    // every row while the user is still typing. `in` / `not in` keep the
    // `1=1` they have always written: the same outcome, and their SQL text
    // does not change.
    if (valueBoxIsEmpty(f)) {
      return f.operator === "in" || f.operator === "not_in" ? notApplied : null;
    }
    // Comparison operators use the type-aware LHS (read as a date for a
    // temporal column); IS NULL / IS NOT NULL ask the column itself, because
    // NULL semantics are independent of value encoding.
    const cmp = filterLhs(f.column);
    const raw = refFor(f.column);
    const param = isParamRef(f.value);
    // A date filter on a temporal column means the whole day, not the instant
    // at midnight: `created_at = '2026-01-31'` used to answer nothing at all
    // for a row stamped 2026-01-31 14:05, and `<= '2026-01-31'` left that row
    // out as well. The six comparisons become half-open ranges over the day
    // (`wholeDayCondition`, below). A value that is not a plain `yyyy-mm-dd`
    // keeps the form it had. A value bound to a dashboard parameter is not a
    // date when the SQL is built, so `nextDay` refuses it; a parameter the
    // dashboard declared as a *Date* is nevertheless a whole day, and
    // `dayParamCondition` writes that day's range through a derived
    // parameter. A parameter of any other declared type goes on meaning the
    // instant it names.
    // A relative date filter names a span of whole days that today's date
    // decides - "this month", "in the last 3 months" - so it is asked as that
    // span and nothing else: a null here (a "last N" whose value box holds no
    // usable count) leaves the filter out, the way a half-typed value does,
    // instead of falling through to the comparisons below and asking whether
    // the column equals the count.
    if (isRelativeDateOp(f.operator)) {
      return relativeDateCondition(cmp, f.operator, f.value, today, dialect);
    }
    if (isTemporal(f.column)) {
      // A dashboard's Date parameter names a whole day as well, and the day
      // after it is a date: not an expression this file may write (nine
      // vendors, nine texts for `+ 1 day`) and not a value the browser has
      // (the filter bar fills the parameter in later, long after this SQL
      // was built). So the bound is a second parameter, `${to__next_day}`,
      // whose value the backend derives where it binds the first one - one
      // conversion for the canvas and the published dashboard alike
      // (`date-parameters.ts` names it).
      const bound = dayParamCondition(cmp, f.operator, f.value, paramTypes);
      if (bound) return bound;
      const wholeDay = wholeDayCondition(cmp, f.operator, f.value, dialect);
      if (wholeDay) return wholeDay;
    }
    switch (f.operator) {
      case "equals":          return param ? `${cmp} = ${f.value}`   : `${cmp} = ${lit(f.column, f.value)}`;
      // `<>` is the ANSI not-equal. `!=` is accepted by every vendor this
      // product supports, but it is not standard SQL, and the UI's label
      // (which still reads `!=`) is not the SQL.
      case "not_equals":      return param ? `${cmp} <> ${f.value}`  : `${cmp} <> ${lit(f.column, f.value)}`;
      case "greater_than":    return param ? `${cmp} > ${f.value}`   : `${cmp} > ${lit(f.column, f.value)}`;
      case "greater_or_equal":return param ? `${cmp} >= ${f.value}`  : `${cmp} >= ${lit(f.column, f.value)}`;
      case "less_than":       return param ? `${cmp} < ${f.value}`   : `${cmp} < ${lit(f.column, f.value)}`;
      case "less_or_equal":   return param ? `${cmp} <= ${f.value}`  : `${cmp} <= ${lit(f.column, f.value)}`;
      // LIKE patterns are always string comparisons: the pattern is text
      // even when the column is not, so the value goes in as a string.
      case "contains":        return likeFilter(cmp, f.value ?? "", "contains", dialect);
      // The same predicate turned round (#34). A NULL contains nothing and is not kept either,
      // as `!=` does not keep one: NOT of an unknown is unknown.
      case "not_contains":    return `NOT (${likeFilter(cmp, f.value ?? "", "contains", dialect)})`;
      // All three go through the same vendor-layer predicate: the wildcards in
      // the value are escaped and both sides are folded to lower case, so the
      // three filters differ only in where the `%` sits.
      case "starts_with":     return likeFilter(cmp, f.value ?? "", "starts", dialect);
      case "ends_with":       return likeFilter(cmp, f.value ?? "", "ends", dialect);
      case "between":         return betweenCondition(cmp, f, dialect, isTemporal(f.column), lit, paramTypes);
      case "in":
      case "not_in": {
        const op = f.operator === "in" ? "IN" : "NOT IN";
        const rawList = String(f.value ?? "").trim();
        if (!rawList) return notApplied; // empty list — the filter is simply not applied
        if (isParamRef(rawList)) {
          // Param-bound IN: emit bare ${name} inside parens. Backend
          // convertToJdbiParameters detects this and rewrites to <name>;
          // QueriesService splits the CSV value into a List for bindList.
          return `${cmp} ${op} (${rawList})`;
        }
        const values = listedValues(rawList);
        if (values.length === 0) return notApplied;
        const escaped = values.map((v) => lit(f.column, v)).join(", ");
        return `${cmp} ${op} (${escaped})`;
      }
      case "is_null":         return `${raw} IS NULL`;
      case "is_not_null":     return `${raw} IS NOT NULL`;
      default:                return param ? `${cmp} = ${f.value}`   : `${cmp} = ${lit(f.column, f.value)}`;
    }
  };

  /** One filter row's SQL, switched by a dashboard checkbox where the row says so (#12):
   *  `switchedCondition`. A row not applied stays not applied. */
  const conditionFor = (f: (typeof query.filters)[number]): string | null => {
    const condition = plainConditionFor(f);
    const param = String(f.switchParam ?? "").trim();
    if (condition === null || condition === notApplied || !/^\w+$/.test(param)) return condition;
    return switchedCondition(condition, param, f.switchOn === "off" ? "off" : "on", dialect);
  };

  /** The aggregate one Summarize entry writes, its own `where` applied (#9): the SELECT, the
   *  HAVING and the ORDER BY all ask here, so the three always write the same expression. A
   *  condition the filter rules leave out (an empty value box) leaves the plain aggregate. */
  const aggregateOf = (agg: SummarizeEntry): string =>
    aggregateExprOf(agg, refFor, agg.where ? conditionFor(agg.where) : null, dialect);

  /** The name one aggregate is written under in this query. */
  const aliasOf = (agg: SummarizeEntry): string => aggregateColumnName(query, agg);

  if (hasAgg || distinctOnly) {
    for (const col of query.groupBy) {
      selectParts.push(bucketSelect(col));
    }
  }
  /** The order a running total accumulates in, as the window's ORDER BY reads
   *  it: the grouped time bucket, NULLs last - written as `MIN(<column>)` and
   *  not as the bucket expression itself.
   *
   *  A window's ORDER BY is read under the same rule as the query's own: MySQL
   *  refuses an expression that WRAPS the grouped expression rather than being
   *  it, and the NULLs-last CASE is exactly such a wrapper ("Expression #1 of
   *  PARTITION BY or ORDER BY clause of window '<unnamed window>' is not in
   *  GROUP BY clause", measured at G2a). An AGGREGATE is allowed there on all
   *  nine, and the earliest date in a bucket orders the buckets the same way
   *  the bucket does: a running total only exists over a day, week, month or
   *  year bucket (`runsAsRunningTotal`), and truncating a date never reorders
   *  two dates. A bucket of NULL dates has MIN NULL, so it still lands last -
   *  a series with no date belongs at the end of it (T6). */
  const runningOrder = (): string => {
    const earliest = `MIN(${refFor(query.groupBy[0])})`;
    return `CASE WHEN ${earliest} IS NULL THEN 1 ELSE 0 END, ${earliest}`;
  };

  /** What the SELECT writes for one aggregate: the number itself, the share it
   *  holds of the whole result, or the total accumulated up to this bucket. */
  const aggregateSelect = (agg: SummarizeEntry): string => {
    const expr = aggregateOf(agg);
    if (runsAsRunningTotal(query, agg)) return runningTotalExpr(expr, runningOrder());
    const calc = quickCalcOf(query, agg);
    if (calc === "change") return changeExpr(expr, runningOrder(), dialect);
    if (calc === "moving") return movingAverageExpr(expr, runningOrder(), dialect);
    if (calc === "rank") return rankExpr(expr);
    return agg.share ? percentOfTotalExpr(expr, dialect) : expr;
  };

  if (hasAgg) {
    for (const agg of query.summarize) {
      selectParts.push(`${aggregateSelect(agg)} AS ${quote(aliasOf(agg))}`);
    }
  }

  // Without Summarize the query answers with rows, so a computed column is one
  // more select item beside the table's own columns. `t.*` and not `*`: Oracle
  // rejects an unqualified `*` standing next to another select item. The star is
  // qualified by the table's name alone, not by `schema.table`: DuckDB cannot parse
  // `"schema"."table".*`, and the bare name finds the FROM's table on all nine.
  // Some of the columns only, or some under a name of their own: they are written out one by one.
  // Next to a linked table they always are, each with its name: "orders".* would bring the same ones, but ClickHouse calls them
  // "orders.status" where the other table has a status too.
  const rowsAsked = !hasAgg && !distinctOnly;
  const ownColumns = joins === NO_JOINS || !columnKinds ? undefined : [...columnKinds.keys()].filter((c) => !query.linked!.some((one) => one.name === c));
  const listed = (rowsAsked && (query.columns ?? ownColumns)) || [];
  for (const col of listed) selectParts.push(named(quoteColumn(at(col), dialect), col));
  if (!hasAgg && !distinctOnly && computedColumns.length > 0) {
    if (listed.length === 0) selectParts.push(`${quoteIdent(tableRef.name, dialect)}.*`);
    for (const one of computedColumns) {
      selectParts.push(`${refFor(one.name)} AS ${quote(one.name)}`);
    }
  }

  /** The aggregate a sort key names, by the alias it is written under in the
   *  SELECT, or null when the sort key is not an aggregate. */
  const aggregateSortedOn = (column: string): SummarizeEntry | null =>
    (hasAgg ? query.summarize.find((agg) => aliasOf(agg) === column) : undefined) ?? null;

  /** The expression a sort key stands for: the aggregate, the column's bucket or
   *  bin expression, or the column itself - what the SELECT writes, never the
   *  alias, so the expression can also go inside the null-ordering CASE. */
  const sortExpr = (column: string): string => {
    const agg = aggregateSortedOn(column);
    // A share sorts by the aggregate underneath it: the total is one number for
    // the whole result, so the two orders are the same one, and no window
    // function has to go into the ORDER BY (nor into the HAVING, where no
    // vendor allows one). A running total sorts by the same aggregate for the
    // second reason alone - a cumulative series is read in the order it
    // accumulates in, which is its time bucket, and that is the sort key a
    // cumulative line carries.
    // A rank sorts by its aggregate turned round - rank 1 is the largest - which keeps the
    // window out of the ORDER BY too.
    if (agg && quickCalcOf(query, agg) === "rank") return `(0 - ${aggregateOf(agg)})`;
    return agg ? aggregateOf(agg) : bucketGroupBy(column);
  };

  /** True when the sort key is a COUNT, which is never NULL. */
  const sortsOnACount = (column: string): boolean => {
    const agg = aggregateSortedOn(column);
    return agg !== null && agg.aggregation.toUpperCase().startsWith("COUNT");
  };

  /** True when this sort key is one an aggregated query may carry at all.
   *
   *  A grouped query can only sort by what it selects: one of the grouped
   *  columns (by its own name, whatever expression stands behind it) or one of
   *  the aggregates (by its alias). A key naming any other column is SQL the
   *  strict databases refuse outright - MySQL and MariaDB under
   *  `ONLY_FULL_GROUP_BY`, and PostgreSQL, Oracle and Db2 always - so the whole
   *  query answered with an error instead of rows. Dropping just that key lets
   *  the rest of it run. The Sort step no longer offers such a column
   *  (`sortableColumns`), so what this catches is a canvas saved before it
   *  stopped offering them, or one whose Summarize step was added afterwards.
   */
  const sortKeyIsWritable = (column: string): boolean =>
    (!hasAgg && !distinctOnly) || aggregateSortedOn(column) !== null
    || query.groupBy.includes(column);

  const select = selectParts.length > 0 ? selectParts.join(", ") : "*";
  // DISTINCT stands right after SELECT, which is also where SQL Server's TOP
  // goes - `limitClause` writes it after the DISTINCT, never before it.
  // Joined to others, a table with its schema is called by its name once more, as they are: in `FROM "sales"."orders"` Db2 does not find
  // "orders"."status" (SQLCODE -206).
  const from = joins !== NO_JOINS && tableRef.schema ? `${rows.from} ${quote(tableRef.name)}` : rows.from;
  let sql = `SELECT ${distinctOnly ? "DISTINCT " : ""}${select}`
    + `\nFROM ${from}${joins.lines(dialect)}`;

  // WHERE, the query's own filters.
  let hasWhere = false;
  if (query.filters.length > 0) {
    const conditions = orGroupedConditions(query.filters, conditionFor, notApplied);
    // Every filter left out (all of them half-typed) means no WHERE at all.
    if (conditions.length > 0) {
      sql += `\nWHERE ${conditions.join("\n  AND ")}`;
      hasWhere = true;
    }
  }

  // The slicers' own conditions: one line each, AND-ed after whatever the query asks for
  // itself, and before the aggregation - which is the only place they can be right for a KPI,
  // whose result has no column of the slicer's field to filter afterwards. Each is bound to the
  // field's own parameter, so an empty one (nothing picked in that slicer) is a line the server
  // does not apply and the widget answers every row (`slicer-filters.ts`).
  const slicerConditions = (options.slicerFilters ?? [])
    .map(conditionFor)
    .filter((condition): condition is string => condition !== null);
  if (slicerConditions.length > 0) {
    sql += hasWhere
      ? `\n  AND ${slicerConditions.join("\n  AND ")}`
      : `\nWHERE ${slicerConditions.join("\n  AND ")}`;
  }

  // GROUP BY (using the bucket / bin expressions when applicable)
  if (hasAgg && query.groupBy.length > 0) {
    sql += `\nGROUP BY ${query.groupBy.map(bucketGroupBy).join(", ")}`;
  }

  // HAVING - a condition on an aggregate.
  //
  // A WHERE reads one row, so it cannot say "the stages of more than 150 deals":
  // the count exists only once the rows are grouped, and the clause that keeps a
  // group by what it aggregates is HAVING. It holds the aggregate EXPRESSION and
  // never its output alias - PostgreSQL, SQL Server, Oracle and Db2 reject an
  // alias there - which is the same expression the SELECT writes, so the two
  // always agree, computed columns included.
  //
  // The value is a number and the comparison is one of five (`aggregations.ts`),
  // so a condition is a decimal literal beside an operator: nothing the user
  // typed reaches the SQL as SQL. An unfinished one is left out, the way an
  // empty filter value box is, and a query with none writes no HAVING at all.
  if (hasAgg) {
    const kept = query.summarize
      .filter((agg) => isCompleteCondition(agg.having))
      .map((agg) => `${aggregateOf(agg)} ${agg.having!.operator}`
        + ` ${decimalLiteral(Number(agg.having!.value))}`);
    if (kept.length > 0) {
      sql += `\nHAVING ${kept.join("\n  AND ")}`;
    }
  }

  // ORDER BY - NULLs last, ascending and descending alike.
  //
  // Where a NULL sorts is left to the vendor by the standard, and the nine
  // disagree: MySQL, MariaDB, SQL Server and SQLite put NULLs first ascending,
  // PostgreSQL, Oracle, Db2, DuckDB and ClickHouse put them last, and each
  // flips the other way descending. So the same "top 3 closing deals" showed
  // three rows with no close date on half the connections. ANSI's `NULLS LAST`
  // is not an option: MySQL, MariaDB, SQL Server and SQLite reject it. The
  // portable form is one extra sort key, standard SQL on all nine: 1 for a
  // NULL, 0 for a value, so the values come first whichever way the real key
  // runs.
  //
  // The CASE holds the EXPRESSION the SELECT uses for that column - the column,
  // its bucket or bin expression, or the aggregate - and never the output alias:
  // PostgreSQL accepts a bare alias as a sort key but rejects one inside an
  // ORDER BY expression, so `CASE WHEN "amount_max" IS NULL …` would not run.
  // A COUNT gets no CASE: it is never NULL.
  const sortKeys = query.sort.filter((s) => sortKeyIsWritable(s.column));

  // A distinct query that sorts sorts OUTSIDE itself, as a derived table.
  //
  // The CASE above is an expression the SELECT list does not hold, and for a
  // SELECT DISTINCT that is an error and not a preference: PostgreSQL, Oracle,
  // Db2 and SQL Server all refuse an ORDER BY expression a distinct query does
  // not select ("ORDER BY expressions must appear in select list"). Making the
  // distinct rows a derived table and sorting the result is standard SQL on all
  // nine, so the one text stays one text and NULLs stay where every other query
  // in the product puts them - last. Outside, a grouped column is its own name:
  // the bucket expression already ran inside. The alias carries no `AS`: Oracle
  // rejects `AS` before a table alias.
  //
  // A GROUPED query that sorts on a bucket sorts outside itself for the same
  // kind of reason, found the same way - by asking all nine (G2a, 2026-09-27).
  // The SELECT writes the bucket expression under the COLUMN'S OWN name, so the
  // ORDER BY has no spelling that works everywhere: the expression is refused
  // by MySQL, which reads an expression wrapping the grouped one as a
  // nonaggregated column ("Expression #1 of ORDER BY clause ... is not in GROUP
  // BY clause", `ONLY_FULL_GROUP_BY`) and by Oracle and Db2, which resolve the
  // column name inside it to the STRING the SELECT aliased (ORA-01722 invalid
  // number, SQLCODE -180); and the output alias is refused inside an ORDER BY
  // expression by PostgreSQL, DuckDB and SQL Server. Outside, there is no
  // expression and no alias - only a column of the derived table, which every
  // one of the nine sorts, NULLs-last CASE and row limit included.
  const sortsOnABucket = (column: string): boolean =>
    (hasAgg || distinctOnly) && aggregateSortedOn(column) === null
    && (bucketedSelectExpr(column) !== null || computed.has(column));
  const sortsOutside = sortKeys.length > 0
    && (distinctOnly || sortKeys.some((s) => sortsOnABucket(s.column)));
  if (sortsOutside) {
    const inner = sql.split("\n").map((line) => `  ${line}`).join("\n");
    sql = `SELECT *\nFROM (\n${inner}\n) ${distinctOnly ? "distinct_rows" : "grouped_rows"}`;
  }

  if (sortKeys.length > 0) {
    const parts = sortKeys.map((s) => {
      const expr = sortsOutside ? quote(aggregateSortedOn(s.column) ? s.column : columnShownAs(query, s.column)) : sortExpr(s.column);
      const nullsLast = sortsOnACount(s.column) ? "" : `CASE WHEN ${expr} IS NULL THEN 1 ELSE 0 END, `;
      return `${nullsLast}${expr} ${s.direction}`;
    });
    sql += `\nORDER BY ${parts.join(", ")}`;
  }

  // Row limit — the clause has no one ANSI spelling, so the layer writes it. Bound to a dashboard
  // filter (#12), it is that filter's `${name}`.
  const limitParam = String(query.limitParam ?? "").trim();
  if (/^\w+$/.test(limitParam)) {
    sql = limitClause(sql, paramRefOf(limitParam), dialect);
  } else {
    sql = limitClause(sql, rowLimitOf(query, options.drawsRows), dialect);
  }
  if (joins !== NO_JOINS) sql += leftJoinEnd(dialect);

  // [SQL-TRACE] diagnostic — leave commented; uncomment to debug what
  // SQL the visual-query builder emits (table / groupBy / summarize / hasAgg).
  // console.log(
  //   '[SQL-TRACE buildSql] table=' + (query.table ?? '?') +
  //   ' groupBy=' + JSON.stringify(query.groupBy ?? []) +
  //   ' summarize=' + JSON.stringify((query.summarize ?? []).map(a => a.aggregation + '(' + a.field + ')')) +
  //   ' kind=' + (query.kind ?? '?') +
  //   ' hasAgg=' + hasAgg +
  //   ' SQL=<<<' + sql.replace(/\n/g, ' ') + '>>>',
  // );
  return rows.head + sql;
}

/** The name one of the question's own columns comes back under: what the answer calls it. */
export function columnShownAs(query: Pick<VisualQuery, "names">, column: string): string {
  return query.names?.[column] || column;
}

/** The question's own column behind a name of its answer. */
export function columnShownBy(query: Pick<VisualQuery, "names"> | undefined, name: string): string {
  return Object.entries(query?.names ?? {}).find(([, shown]) => shown === name)?.[0] ?? name;
}

/** What a question groups and sorts by, in the names its answer has. */
export function inShownNames(query: VisualQuery): Pick<VisualQuery, "groupBy" | "groupByBuckets" | "sort"> {
  const { groupBy, groupByBuckets, sort, names } = query;
  if (!names) return { groupBy, groupByBuckets, sort };
  const shown = (column: string) => columnShownAs(query, column);
  return {
    groupBy: groupBy.map(shown),
    groupByBuckets: Object.fromEntries(Object.entries(groupByBuckets ?? {}).map(([column, bucket]) => [shown(column), bucket])),
    sort: sort.map((s) => ({ ...s, column: shown(s.column) })),
  };
}

/** One entry of the Summarize step: what to compute, over which column. */
type SummarizeEntry = {
  aggregation: string; field: string; having?: AggregateCondition; share?: boolean;
  runningTotal?: boolean; where?: AggregateWhere; quickCalc?: QuickCalc; name?: string;
};

/**
 * One aggregate read as the share it holds of the whole result (F9).
 *
 * `100.0 * SUM(x) / NULLIF(SUM(SUM(x)) OVER (), 0)`: the inner aggregate is the
 * group's own number, and `SUM(<aggregate>) OVER ()` is the total of that same
 * number over every group the query answers - a window, because no single
 * grouped row holds the total. The shares of a result therefore add up to 100.
 *
 * ANSI on all nine, and the same text on all nine: `OVER ()` is standard SQL
 * (MySQL 8.0, MariaDB 10.2 and SQLite 3.25 and later, which is what Agora
 * supports). `100.0` carries its decimal point so the division is fractional
 * even where both sides would otherwise be integers, and `NULLIF` answers NULL
 * instead of an error when the total is zero - an empty result, or a SUM of
 * nothing but zeroes.
 *
 * The numerator is cast to `DECIMAL(20,4)` before the factor is applied. A SUM
 * already carries a `DECIMAL(31,4)` cast - 31 is Db2's maximum precision - and
 * multiplying THAT by `100.0` asks for more digits than a decimal may hold, for
 * which Db2 pays in scale: it answered 43.0 for a share every other database
 * answered as 43.0172783 (G2a, 2026-09-27). Narrowing the numerator leaves
 * eleven digits of headroom for the factor, and eleven is more than `100.0`
 * needs. Narrowing the numerator ALONE is enough - the total under the NULLIF
 * keeps its own precision - and the narrowed cast is one text on all nine,
 * SQLite included, where it answered the same 43.0172783 as everywhere else
 * (measured on all nine, G2a). It is the same DECIMAL the aggregates
 * themselves are cast to, so no vendor form is added anywhere.
 */
export function percentOfTotalExpr(aggregate: string, dialect?: SqlDialect): string {
  return `(100.0 * ${asDecimal(aggregate, dialect, 20)}`
    + ` / NULLIF(SUM(${aggregate}) OVER (), 0))`;
}

/**
 * One aggregate accumulated from the first bucket up to this one (F10).
 *
 * `SUM(<aggregate>) OVER (ORDER BY <bucket> ROWS UNBOUNDED PRECEDING)`: the
 * frame starts at the first row the query answers and ends at this one, so a
 * monthly SUM becomes the money of the year so far and a monthly COUNT becomes
 * the deals so far. It is a SUM whatever the aggregate underneath is, because
 * accumulating means adding the buckets up.
 *
 * The window's own ORDER BY is what "so far" means, so it is the order time
 * runs, with the NULLs-last CASE every sort in this file carries: a row with no
 * date belongs at the end of a series, not at the start of it (T6). It is
 * written as `MIN(<column>)` and not as the bucket expression, because a
 * window's ORDER BY is read under the same rule as the query's own and MySQL
 * refuses an expression that wraps the grouped one there; the earliest date in
 * a bucket orders the buckets the same way the bucket does (`runningOrder`).
 * `ROWS UNBOUNDED PRECEDING` is written out rather than left to the default
 * frame (`RANGE`), which would add every row sharing the bucket's value in one
 * step - the same rows here, but only because the buckets are already distinct.
 *
 * ANSI on all nine, and the same text on all nine, under the same minimum
 * versions as the share: MySQL 8.0, MariaDB 10.2 and SQLite 3.25.
 */
export function runningTotalExpr(aggregate: string, bucketOrder: string): string {
  return `SUM(${aggregate}) OVER (ORDER BY ${bucketOrder} ROWS UNBOUNDED PRECEDING)`;
}

/**
 * Whether one Summarize entry is written as a running total, for one query.
 *
 * Accumulating asks for an order to accumulate in, and the order a cumulative
 * line is read in is time: the option only stands when the query groups by ONE
 * time-bucketed column - a day, week, month or year. Grouped by two columns, or
 * by a plain text column, there is no one series to add up, and a window
 * ordered by an arbitrary column would answer a different number every time the
 * database chose a different row order. Only a SUM or a COUNT accumulates: the
 * running total of an average or of a MIN is not a number anyone asked for.
 *
 * One rule, read in both places that care - the SELECT, which writes the
 * expression and its `_running` alias, and the Sort step, which offers that
 * alias - so a canvas that carries the flag without a time bucket (built before
 * the step stopped offering it, or regrouped afterwards) simply answers the
 * plain aggregate, under the plain name.
 */
export function runsAsRunningTotal(query: VisualQuery, agg: SummarizeEntry): boolean {
  if (agg.runningTotal !== true) return false;
  const fn = agg.aggregation.toUpperCase();
  if (fn !== "SUM" && !fn.startsWith("COUNT")) return false;
  if (query.groupBy.length !== 1) return false;
  return Boolean((query.groupByBuckets ?? {})[query.groupBy[0]]);
}

/**
 * The name one aggregate of this query comes back under: the column the SQL writes it as, a share
 * and a running total included. Whatever names a result column before the result is there asks here.
 */
export function aggregateColumnName(query: VisualQuery, agg: SummarizeEntry): string {
  if (isPercentOfRows(agg) && !agg.name) {
    // Of two that would be called the same, "returned" by the status and by the payment, the second one says its column too.
    const isSame = (m: SummarizeEntry) => m === agg || (isPercentOfRows(m) && JSON.stringify(m.where) === JSON.stringify(agg.where));
    const at = query.summarize.findIndex(isSame), before = at < 0 ? query.summarize : query.summarize.slice(0, at);
    const name = percentOfRowsName(agg.where);
    return before.some((m) => isPercentOfRows(m) && percentOfRowsName(m.where) === name) ? percentOfRowsName(agg.where, true) : name;
  }
  return aggregateAlias(agg, runsAsRunningTotal(query, agg), quickCalcOf(query, agg));
}

/**
 * The quick calculation one Summarize entry is written as (#11), for one query, or null for the
 * aggregate itself. A change needs a series to have a "before": the query grouped by ONE
 * time-bucketed column, as a running total does; a rank needs groups to rank. Only an aggregate
 * that is a number that adds or averages takes either, and a running total wins over both. One
 * rule, read by the SELECT and the alias alike, so a canvas regrouped afterwards simply answers
 * the plain aggregate under the plain name.
 */
export function quickCalcOf(query: VisualQuery, agg: SummarizeEntry): QuickCalc | null {
  if (!agg.quickCalc || runsAsRunningTotal(query, agg)) return null;
  if (!QUICK_CALC_AGGREGATIONS.includes(agg.aggregation.toUpperCase())) return null;
  // A moving average (#33) is read over the same series a change is.
  if (agg.quickCalc === "change" || agg.quickCalc === "moving") {
    return query.groupBy.length === 1 && Boolean((query.groupByBuckets ?? {})[query.groupBy[0]]) ? agg.quickCalc : null;
  }
  if (agg.quickCalc === "rank") return query.groupBy.length > 0 ? "rank" : null;
  return null;
}

/**
 * One aggregate read as its moving average (#33): the average of it over this bucket and the
 * `MOVING_AVERAGE_BUCKETS - 1` before it, a frame of rows ordered as a running total is
 * (`runningOrder`); the first buckets average what there is. ANSI on all nine, cast as AVG is.
 */
export function movingAverageExpr(aggregate: string, bucketOrder: string, dialect?: SqlDialect): string {
  return asDecimal(`${averageOf(asDecimal(aggregate, dialect), dialect)} OVER (ORDER BY ${bucketOrder} `
    + `ROWS BETWEEN ${MOVING_AVERAGE_BUCKETS - 1} PRECEDING AND CURRENT ROW)`, dialect);
}

/**
 * One aggregate read as its change from the bucket before (#11): the aggregate minus the
 * aggregate of the row before, which is a SUM over a frame of exactly that one row. ANSI on all
 * nine (no `LAG`, which ClickHouse does not have), ordered as a running total is (`runningOrder`).
 * The first bucket has no row before it, and its change is NULL. ClickHouse sums an empty frame
 * to 0, not NULL, so its first change would be the aggregate itself (24.3, the vendor loop's a47):
 * there the sum is `sumOrNull`, which answers NULL over no rows and the same number otherwise.
 */
export function changeExpr(aggregate: string, bucketOrder: string, dialect?: SqlDialect): string {
  const sum = dialect === "clickhouse" ? "sumOrNull" : "SUM";
  return `(${aggregate} - ${sum}(${aggregate}) OVER (ORDER BY ${bucketOrder} ROWS BETWEEN 1 PRECEDING AND 1 PRECEDING))`;
}

/**
 * One aggregate read as its rank among the groups (#11): 1 for the largest, ties sharing a rank,
 * the groups with no value last on every vendor (the same CASE every sort carries). ANSI on all nine.
 */
export function rankExpr(aggregate: string): string {
  return `RANK() OVER (ORDER BY CASE WHEN ${aggregate} IS NULL THEN 1 ELSE 0 END, ${aggregate} DESC)`;
}

/**
 * The alias an aggregate is written under in the SELECT - `count` for a
 * COUNT(*), `<field>_<fn>` for every other one - which is also the name a sort
 * key uses to ask for it.
 */
function aggregateAlias(agg: SummarizeEntry, running = false, calc: QuickCalc | null = null): string {
  if (agg.name) return agg.name;
  const fn = agg.aggregation.toUpperCase();
  const bare = fn === "COUNT" && agg.field === "*"
    ? "count" : `${agg.field}_${agg.aggregation.toLowerCase()}`;
  const plain = agg.where ? `${bare}_${whereSuffix(agg.where)}` : bare;
  // A share and a running total are each a different number under a different
  // name, so the chart legend, the column header and a sort key all say which
  // of them they mean. A running total is the money so far and not a share of
  // anything, so it never carries both endings.
  if (running) return `${plain}_running`;
  if (calc) return `${plain}_${calc}`;
  return agg.share ? `${plain}_pct` : plain;
}

/**
 * The words a `where` adds to its aggregate's name (#9): `count_where_status_returned`,
 * `total_amount_sum_where_channel_web`, `count_where_total_amount_greater_than_100`. The column and
 * the value say which rows; the operator is said too unless it is plain equality, so two
 * conditions on one column never share a name. Letters, digits and `_` only, as every alias.
 */
function whereSuffix(where: AggregateWhere): string {
  const words = [where.column, ...(where.operator === "equals" ? [] : [where.operator]), where.value ?? "", where.valueTo ?? "", where.valueColumn ?? ""];
  const slug = words.join("_").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  return `where_${slug}`.slice(0, 60).replace(/_+$/, "");
}

/**
 * What the Sort step may offer, for one query.
 *
 * Without Summarize, every column of the table, as it always was. With
 * Summarize, only what the SELECT writes: the grouped columns, then the
 * aggregates under the aliases they are written with (`count`, `amount_sum`,
 * ...), which are the names a sort key uses to ask for them. Sorting a grouped
 * query by any other column is SQL no strict database runs, so offering it only
 * let the user build a query that could not answer (`sortKeyIsWritable`, which
 * drops such a key from SQL built out of an older canvas).
 *
 * An aggregate is described as numeric because that is what it is; a COUNT is
 * never NULL, which the null-ordering CASE also knows.
 */
export function sortableColumns(query: VisualQuery, columns: ColumnSchema[]): ColumnSchema[] {
  // A query that only groups (SELECT DISTINCT) can sort by the grouped columns
  // and by nothing else: a sort key the SELECT does not write is an error on
  // PostgreSQL, Oracle and Db2, which is the same rule an aggregated query
  // follows - there are simply no aggregates to add to the list.
  if (query.summarize.length === 0 && query.groupBy.length === 0) return columns;
  const byName = new Map(columns.map((c) => [c.columnName, c]));
  const grouped = query.groupBy.map(
    (col) => byName.get(col) ?? { columnName: col, typeName: "text", isNullable: true },
  );
  // A change or a moving average is not offered as a sort key: its order is the window's, which
  // stays out of the ORDER BY (a rank sorts by its aggregate turned round, `sortExpr`).
  const aggregates = query.summarize.filter((agg) => {
    const calc = quickCalcOf(query, agg);
    return calc !== "change" && calc !== "moving";
  }).map((agg) => ({
    columnName: aggregateColumnName(query, agg),
    typeName: "numeric",
    isNullable: agg.aggregation.toUpperCase().startsWith("COUNT") ? false : true,
  }));
  return [...grouped, ...aggregates];
}

/** The SQL expression of one aggregate, from the entry the user built.
 *
 *  The field becomes SQL through the caller's resolver, so an aggregate over a
 *  computed column sums the arithmetic - `refFor` is the one place that knows
 *  the difference between a column name and a computed one. */
function aggregateExprOf(
  agg: SummarizeEntry,
  refFor: (column: string) => string,
  where: string | null,
  dialect: SqlDialect,
): string {
  const fn = agg.aggregation.toUpperCase();
  const isCountStar = fn === "COUNT" && agg.field === "*";
  // The percentage of rows: the average of a hundred for each row that meets the condition and nothing for the others. Of no rows it
  // is NULL and not 0 %, and while nothing is asked of the rows it is all of them.
  if (isPercentOfRows(agg)) return aggregateExpr("AVG", where ? `CASE WHEN ${where} THEN 100 ELSE 0 END` : "100", false, dialect);
  // "Count where" / "Sum where" (#9): the value is NULL on a row the condition does not keep,
  // and every aggregate skips a NULL - so COUNT counts the kept rows, SUM adds them up, and AVG,
  // MIN and MAX read them alone. ANSI on all nine; a count of rows counts a 1 per kept row.
  if (where) {
    const value = isCountStar ? "1" : refFor(agg.field);
    return aggregateExpr(fn, `CASE WHEN ${where} THEN ${value} END`, false, dialect);
  }
  return aggregateExpr(fn, isCountStar ? "*" : refFor(agg.field), isCountStar, dialect);
}

/**
 * One aggregate, in the ANSI form that gives the same answer on every vendor.
 *
 * SUM and AVG are cast to `DECIMAL(31,4)`: `AVG` of an integer column is
 * integer division on SQL Server and Db2 (10 instead of 10.7254), and a
 * `ROUND(…, 4)` of a Postgres `double precision` is rejected outright, so the
 * cast is both the fix and the rounding. The inner cast on AVG is what makes
 * the average itself exact rather than rounding a truncated result. 31 is Db2's
 * maximum precision, so the form is portable.
 *
 * MIN, MAX and COUNT are never wrapped: a cast would break MIN/MAX of a date
 * or of text, and a COUNT is already an exact integer. That is why `ROUND(…, 4)`
 * around everything had to go: it rounded a date.
 */
function aggregateExpr(fn: string, ref: string, isCountStar: boolean, dialect: SqlDialect): string {
  if (isCountStar) return "COUNT(*)";
  const c = ref;
  switch (fn) {
    case "COUNT DISTINCT":
    case "COUNT_DISTINCT":
      return `COUNT(DISTINCT ${c})`;
    case "SUM":
      return asDecimal(`SUM(${c})`, dialect);
    case "AVG":
      return asDecimal(averageOf(asDecimal(c, dialect), dialect), dialect);
    case "MEDIAN": {
      // The vendor's own (#33), cast as AVG is; a vendor with none is never offered it.
      const median = medianExpr(c, dialect);
      return median ? asDecimal(median, dialect) : `MEDIAN(${c})`;
    }
    default:
      return `${fn}(${c})`;
  }
}

/**
 * One computed column, in the ANSI form that gives the same answer on every
 * vendor.
 *
 *   a + b, a - b, a * b   ->  (a + b)
 *   a / b                 ->  (CAST(a AS DECIMAL(31,4)) / NULLIF(b, 0))
 *
 * The parentheses are what make the expression safe to drop into a WHERE, a
 * SUM or an ORDER BY without knowing what surrounds it. Division carries two
 * more things: the DECIMAL cast, because `/` on two integer columns is integer
 * division on PostgreSQL, SQL Server, SQLite and Db2 and floating division on
 * the rest - the same split `numericBinExpr` casts away, and `DECIMAL(31,4)` is
 * the vendor layer's existing precision, 31 being Db2's maximum; and `NULLIF`,
 * because dividing by zero is an error that fails the whole query on PostgreSQL,
 * Oracle, SQL Server and Db2, while NULL is the answer the other vendors give
 * and the one a report can show.
 *
 * An operand is a number or a column name and nothing else: a number is written
 * as a decimal literal, anything else is quoted as an identifier. So there is no
 * expression to parse and nothing the user types can arrive as SQL.
 */
function computedExpr(
  one: ComputedColumn,
  dialect: SqlDialect,
  columnKinds: ReadonlyMap<string, SqlLiteralKind> | undefined,
  today: string,
  at: (column: string) => ColumnRef,
): string {
  // A date under a second name is that column as it is.
  const date = sameDateAs(one, columnKinds);
  if (date !== null) return quoteColumn(at(date), dialect);
  // A formula (#8) is read again here and written out by `formula.ts`; `computedColumnsOf`
  // has already left out every formula that does not read, so this one does.
  if (isFormulaColumn(one)) {
    const read = parseFormula(one.formula!, columnKinds);
    if (read.ok) return formulaSql(read.node, { dialect, today, at });
  }
  const operand = (text: string): string =>
    isNumberOperand(text) ? decimalLiteral(Number(text)) : quoteColumn(at(text), dialect);
  const l = operand(one.left);
  const r = operand(one.right);
  if (one.operator === "/") return decimalDivision(l, r, dialect);
  return `(${l} ${one.operator} ${r})`;
}

/**
 * The six comparisons on a temporal column, read as the whole day the user
 * picked: `d` is the day, `d1` the day after (`nextDay`).
 *
 *   =            c >= d AND c < d1
 *   <>           (c < d OR c >= d1)
 *   after        c >= d1
 *   on or after  c >= d
 *   before       c < d
 *   on or before c < d1
 *
 * ANSI, and one text on every vendor: only the literals come from the layer.
 * This is the same half-open range `between` already writes, for the same
 * reason - a timestamp column holds a time of day, so an equality against a
 * date is an equality against midnight and a row stamped 14:05 answers no
 * question the user asked.
 *
 * Returns null - and the caller keeps the plain comparison - for an operator
 * that is not one of the six, and for a value that is not a plain `yyyy-mm-dd`
 * (a half-typed date, or a date with a time of day the user typed on purpose).
 */
function wholeDayCondition(
  cmp: string,
  operator: string,
  value: string,
  dialect: SqlDialect,
): string | null {
  const day = String(value ?? "").trim();
  const after = nextDay(day);
  if (!after) return null;
  const d = sqlLiteral(day, "date", dialect);
  const d1 = sqlLiteral(after, "date", dialect);
  switch (operator) {
    case "equals":           return `${cmp} >= ${d} AND ${cmp} < ${d1}`;
    case "not_equals":       return `(${cmp} < ${d} OR ${cmp} >= ${d1})`;
    case "greater_than":     return `${cmp} >= ${d1}`;
    case "greater_or_equal": return `${cmp} >= ${d}`;
    case "less_than":        return `${cmp} < ${d}`;
    case "less_or_equal":    return `${cmp} < ${d1}`;
    default:                 return null;
  }
}

/**
 * A relative date filter, as the half-open range of whole days it names.
 *
 * `relativeDayRange` does the calendar arithmetic (and decides what "the last 3
 * months" means); this writes the two days it answers with the vendor's own date
 * literals, in the one form every vendor reads:
 *
 *   c >= DATE 'from' AND c < DATE 'to'
 *
 * the same text `between` and the whole-day rule already write, for the same
 * reason - a timestamp column holds a time of day, so the last day of a span has
 * to be included by its whole day and not by its midnight.
 *
 * Returns null for an operator that is not a relative one, and for a "last N"
 * operator whose value box holds no positive whole number.
 */
function relativeDateCondition(
  cmp: string,
  operator: string,
  value: string,
  today: string,
  dialect: SqlDialect,
): string | null {
  const span = relativeDayRange(operator, value, today);
  if (!span) return null;
  const from = sqlLiteral(span.from, "date", dialect);
  const to = sqlLiteral(span.to, "date", dialect);
  return `${cmp} >= ${from} AND ${cmp} < ${to}`;
}

/**
 * A range filter.
 *
 * For a date range this is the half-open ANSI range `>= from AND < to+1 day`,
 * not `BETWEEN from AND to`: a timestamp column holds a time part, so
 * `BETWEEN '2026-01-01' AND '2026-01-31'` silently drops every row on the last
 * day except the one at midnight. For anything else `BETWEEN` is exactly
 * right, and both bounds go through the column's own literal kind.
 */
function betweenCondition(
  cmp: string,
  filter: { column: string; value: string; valueTo?: string },
  dialect: SqlDialect,
  temporal: boolean,
  lit: (column: string, value: string) => string,
  paramTypes?: Record<string, string>,
): string {
  const from = filter.value;
  const to = filter.valueTo || "";
  if (temporal) {
    // Either bound may be a day the user typed or a Date parameter the
    // dashboard fills in; the range is the same half-open one either way. A
    // typed day is written as a literal here, a parameter is left verbatim,
    // and the end of the range is the day after `to` - a literal this file
    // computes when `to` is typed, the derived parameter when `to` is bound.
    const lower = isDayParam(from, paramTypes) ? from : dayLiteral(from, dialect);
    const upper = isDayParam(to, paramTypes) ? nextDayRef(to) : dayLiteral(nextDay(to), dialect);
    if (lower && upper) return `${cmp} >= ${lower} AND ${cmp} < ${upper}`;
  }
  // Anything else is a plain `BETWEEN`, which is exactly right for a number or
  // a text range - and the honest form for a bound parameter whose declared
  // type is not a date, since nothing here knows which day it names.
  const bound = (value: string) => (isParamRef(value) ? value : lit(filter.column, value));
  return `${cmp} BETWEEN ${bound(from)} AND ${bound(to)}`;
}

/** A day as the vendor's own date literal, or null when the text is not a day. */
function dayLiteral(day: string | null, dialect: SqlDialect): string | null {
  const text = String(day ?? "").trim();
  // A text `nextDay` can add a day to is a plain `yyyy-mm-dd` and nothing else.
  if (!text || !nextDay(text)) return null;
  return sqlLiteral(text, "date", dialect);
}

/**
 * A comparison against a Date parameter, as the range of whole days it names -
 * or null when the filter is not one of those.
 *
 * `on or before ${to}` is every row up to the end of that day, so it is
 * `< ${to__next_day}`; `after ${from}` is every row from the day after, so it
 * is `>= ${from__next_day}`. `on` that day is both bounds of it. `on or after`
 * and `before` need no day after and already write the right boundary.
 */
function dayParamCondition(
  cmp: string,
  operator: string,
  value: string,
  paramTypes?: Record<string, string>,
): string | null {
  if (!isDayParam(value, paramTypes)) return null;
  switch (operator) {
    case "equals":        return `${cmp} >= ${value} AND ${cmp} < ${nextDayRef(value)}`;
    case "not_equals":    return `(${cmp} < ${value} OR ${cmp} >= ${nextDayRef(value)})`;
    case "greater_than":  return `${cmp} >= ${nextDayRef(value)}`;
    case "less_or_equal": return `${cmp} < ${nextDayRef(value)}`;
    default:              return null;
  }
}

/** The column a slicer's value query counts each value's rows in, beside the value. */
export const SLICER_COUNT_COLUMN = "slicer_count";

/**
 * The distinct values of one column, for the slicer's value list, each with its number of rows
 * (`SLICER_COUNT_COLUMN`), which the slicer shows and sorts by when the author asks for counts.
 *
 * A pure function of the table, the field, the row cap and the vendor, so the
 * slicer runs exactly the SQL the tests read: ANSI everywhere, with the row cap
 * written by `limitClause` (a `LIMIT` here was rejected by SQL Server, Oracle
 * and Db2 — the slicer's list came back empty on all three).
 *
 * `narrowingLines` are whole condition lines the caller wrote (`AND "x" IN (${p})`),
 * which go in beside the IS NOT NULL: the other slicers' lines (`slicerNarrowingLines`), so the list
 * holds the values that still answer rows. The slicer's whole list passes none.
 *
 * `sort` is the slicer's own order: the row cap keeps the first values of it, the biggest ones of "Most rows first".
 */
export function buildDistinctValuesSql(
  table: TableRef | string,
  field: string,
  rowLimit: number,
  dialect: SqlDialect,
  narrowingLines: readonly string[] = [],
  sort?: string,
): string {
  const col = quoteIdent(field, dialect);
  const where = [`WHERE ${col} IS NOT NULL`, ...narrowingLines].join("\n");
  const count = quoteIdent(SLICER_COUNT_COLUMN, dialect);
  const { head, from } = rowsFrom(table, dialect);
  const sql = `SELECT ${col}, COUNT(*) AS ${count} FROM ${from}`
    + `\n${where}\nGROUP BY ${col}\nORDER BY ${sort === "count_desc" ? `COUNT(*) DESC, ${col}` : sort === "desc" ? `${col} DESC` : col}`;
  return head + limitClause(sql, rowLimit, dialect);
}

/** The SQL of a data source: a question by clicks as the builder writes it (a cube's as the server wrote it), or the person's own.
 *  `${paramName}` stands in it as it is: the server binds the value.
 *
 *  The one way from a data source to its SQL: the canvas runs it and Publish writes it down. */
export function sqlForDataSource(ds: DataSource, options: BuildSqlOptions): string | null {
  if (ds.mode === "sql") return ds.sql || null;
  // The builder writes nothing for a cube: the server wrote its SQL.
  return (ds.mode === "visual" && ds.visualQuery && buildSql(ds.visualQuery, options)) || ds.generatedSql || null;
}
