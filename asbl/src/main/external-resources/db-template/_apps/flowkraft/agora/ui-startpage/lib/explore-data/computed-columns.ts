// The computed columns the Compute step offers, in one place.
//
// This file writes no SQL. It holds what the Compute step can build - a named
// column that is one arithmetic step over two operands, each of them a numeric
// column of the table or a number the user typed - and the rules that say when
// such a column is finished enough to go into a query. The SQL for it is written
// by `sql-builder.ts` (`computedExpr`, ANSI); division is the one operator
// whose form is not the same text on every vendor, and it comes from the vendor
// layer (`decimalDivision` in `sql-dialects.ts`).
//
// It lives here, next to the generator, and not inside `ComputeStep.tsx`, for
// the same reason as `aggregations.ts` and `filter-operators.ts`: a test has to
// be able to walk every operator the UI offers and check that the generator
// really writes SQL for it. An operator offered without a case in the generator
// would fall through and become SQL no database runs.
//
// Deliberately narrow: there is no free-text expression and therefore no parser.
// An operand is a number or a column name, nothing else, so nothing the user
// types can reach the SQL as SQL - a name goes in quoted as an identifier, a
// number goes in as a number, and anything else makes the column incomplete and
// it is left out of the query entirely.
//
// A computed column may instead be written as a one-line formula (#8,
// `formula.ts`): chained arithmetic, IF and CASE, bins, the days between two
// dates, rounding, text joined together. That one does have a parser - its own,
// which reads the text into a tree and writes the tree out, so the rule above
// still holds: what the user typed never reaches the SQL as SQL.

import type { TimeBucket } from "@/lib/stores/canvas-store";
import type { ColumnSchema } from "./types";
import { parseFormula, type FormulaColumns } from "./formula";

/** One computed column, as a widget stores it: the name it is known by in
 *  Filter, Summarize and Sort, and the one arithmetic step behind it. Each
 *  operand is either a column name or a number, as text. */
export interface ComputedColumn {
  name: string;
  left: string;
  operator: string;
  right: string;
  /** The one-line formula (#8). Present means this column IS the formula, and the one
   *  step above is not read; absent on every column saved before formulas existed. */
  formula?: string;
}

/** True when this computed column is written as a formula rather than as one step. */
export function isFormulaColumn(computed: ComputedColumn | null | undefined): boolean {
  return typeof computed?.formula === "string";
}

/** One entry of the operator dropdown: the operator stored in the widget - which
 *  is the ANSI SQL operator itself - and the sign the user reads. */
export interface ArithmeticOpDef {
  value: string;
  label: string;
}

/**
 * The four arithmetic steps.
 *
 * The stored value IS the ANSI operator, so the generator has nothing to
 * translate; the label is the sign people expect to see, which for two of them
 * is not the ASCII character SQL uses (`×` and `÷` rather than `*` and `/`).
 */
export const ARITHMETIC_OPS: ArithmeticOpDef[] = [
  { value: "+", label: "+" },
  { value: "-", label: "−" },
  { value: "*", label: "×" },
  { value: "/", label: "÷" },
];

/** The operators the dropdown offers, as the widget stores them. */
export const ARITHMETIC_OP_VALUES = ARITHMETIC_OPS.map((o) => o.value);

/** The type name a computed column is described with, so everything that reads
 *  a column's type - the filter operator list, the input control, the
 *  measure/dimension split - treats it as the number it is. */
export const COMPUTED_COLUMN_TYPE_NAME = "DECIMAL";

/** True when this operand is a number the user typed rather than a column name.
 *  Only a plain finite number counts: `1e400`, `0x10` and an empty box are not
 *  numbers, and they are not column names either. */
export function isNumberOperand(operand: string): boolean {
  const text = String(operand ?? "").trim();
  if (text === "" || !/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(text)) return false;
  return Number.isFinite(Number(text));
}

/** True when a computed column is finished: it has a name, an operator the
 *  generator writes SQL for, and both operands filled in. An unfinished one is
 *  left out of the query, the way a filter with an empty value box is. */
export function isCompleteComputedColumn(
  computed: ComputedColumn | null | undefined,
  columns?: FormulaColumns,
): boolean {
  if (!computed) return false;
  const name = String(computed.name ?? "").trim();
  // A formula is finished when it reads: a name, and a formula the parser accepts.
  if (isFormulaColumn(computed)) return name !== "" && parseFormula(computed.formula!, columns).ok;
  const left = String(computed.left ?? "").trim();
  const right = String(computed.right ?? "").trim();
  return name !== "" && left !== "" && right !== "" && ARITHMETIC_OP_VALUES.includes(computed.operator);
}

/**
 * The computed columns of a query that are really part of it: the finished ones,
 * at most one per name (a second column of the same name would make the SELECT
 * ambiguous, and the name is how Filter, Summarize and Sort ask for it).
 */
export function computedColumnsOf(
  computed: ComputedColumn[] | null | undefined,
  columns?: FormulaColumns,
): ComputedColumn[] {
  const out: ComputedColumn[] = [];
  const seen = new Set<string>();
  for (const one of computed ?? []) {
    if (!isCompleteComputedColumn(one, columns)) continue;
    const name = one.name.trim();
    if (seen.has(name)) continue;
    seen.add(name);
    out.push(isFormulaColumn(one)
      ? { name, left: "", operator: "", right: "", formula: one.formula!.trim() }
      : { name, left: one.left.trim(), operator: one.operator, right: one.right.trim() });
  }
  return out;
}

/** The column this one is another name of: a formula that says one name. */
export function sameAs(one: ComputedColumn | undefined): string | null {
  const said = /^\s*(?:\[([^\]]+)\]|([A-Za-z_]\w*))\s*$/.exec(one?.formula ?? "");
  return said ? said[1] ?? said[2] : null;
}

/** A date of the table under a second name: how one question groups by two parts of one date, as the day of the week and the hour. */
export function sameDateAs(one: ComputedColumn | undefined, columns: FormulaColumns): string | null {
  const column = sameAs(one), kind = column === null ? undefined : columns?.get(column);
  return kind === "date" || kind === "timestamp" ? column : null;
}

const PART_NAMES: Record<string, string> = { "day-of-week": "weekday", "month-of-year": "month", "quarter-of-year": "quarter", "hour-of-day": "hour" };

/** A column as a formula names it: in brackets when its name is not one word. */
export const asFormulaName = (column: string): string => (/^[A-Za-z_]\w*$/.test(column) ? column : `[${column}]`);

/** A date once more, for a second part of it. Its name says which part: `order_ts` by hour is `order_hour`. */
export function secondPartOf(date: string, bucket: TimeBucket, taken: string[]): ComputedColumn {
  const part = PART_NAMES[bucket] ?? bucket;
  const stem = date.replace(/_(ts|date|time|at|on|day|month)$/, "").replace(/([a-z])(Date|Time|At|On|Day|Month)$/, "$1");
  const name = /[A-Z]/.test(date) ? `${stem}${part[0].toUpperCase()}${part.slice(1)}` : `${stem}_${part}`;
  let free = name;
  for (let n = 2; taken.some((t) => t.toLowerCase() === free.toLowerCase()); n++) free = `${name}_${n}`;
  return { name: free, left: "", operator: "", right: "", formula: asFormulaName(date) };
}

/** The type name a computed column whose formula gives a text is described with. */
export const COMPUTED_TEXT_TYPE_NAME = "VARCHAR";

/** True when a computed column gives a text: a formula whose value is text (CONCAT, an IF of two texts). */
export function isTextComputedColumn(one: ComputedColumn, columns?: FormulaColumns): boolean {
  if (!isFormulaColumn(one)) return false;
  const read = parseFormula(one.formula!, columns);
  return read.ok && read.type === "text";
}

/**
 * The computed columns described the way the table's own columns are, so the
 * steps that pick a column can offer them side by side with the real ones. A
 * computed column is a number, a text, or a date under a second name, and it is
 * nullable: dividing by zero gives NULL (`NULLIF`), and so does any operand
 * that is NULL.
 */
export function computedColumnSchemas(
  computed: ComputedColumn[] | null | undefined,
  columns?: FormulaColumns,
): ColumnSchema[] {
  return computedColumnsOf(computed, columns).map((one) => ({
    columnName: one.name,
    typeName: isTextComputedColumn(one, columns) ? COMPUTED_TEXT_TYPE_NAME
      : sameDateAs(one, columns) !== null ? columns!.get(sameAs(one)!)!.toUpperCase() : COMPUTED_COLUMN_TYPE_NAME,
    isNullable: true,
  }));
}
