// The aggregates the Summarize step offers, in one place.
//
// This file writes no SQL. It holds the list the Summarize dropdown shows: the
// word the generator reads, and the label the user sees. The SQL for every one
// of them is written by `sql-builder.ts` (`aggregateExpr`, ANSI) through the
// vendor layer `sql-dialects.ts`.
//
// It lives here, next to the generator, and not inside `SummarizeStep.tsx`, for
// the same reason as `filter-operators.ts`: a test has to be able to walk every
// aggregate the UI offers and check that the generator really writes SQL for it.
// An aggregate offered without a case in the generator falls through to its
// `default:` branch and becomes `WORD(column)` - SQL no database runs.

/** One entry of the Summarize dropdown: the aggregation stored in the widget,
 *  and the label the user reads. */
export interface AggregationDef {
  value: string;
  label: string;
}

/**
 * What Summarize offers.
 *
 * `COUNT DISTINCT` is the everyday question after COUNT and SUM ("how many
 * customers ordered"), and the generator has always written `COUNT(DISTINCT c)`
 * for it - only the dropdown was missing it. The labels are words rather than
 * SQL, because the user who needs them is the one who does not write SQL, and
 * they are the words the column is headed with: "Average total amount".
 */
export const AGGREGATIONS: AggregationDef[] = [
  { value: "COUNT",          label: "Count" },
  { value: "COUNT DISTINCT", label: "Count distinct" },
  // Of the rows themselves, as a count is: how many in a hundred meet the condition it stands with (`where`).
  { value: "PERCENT",        label: "Percentage of rows" },
  { value: "SUM",            label: "Sum" },
  { value: "AVG",            label: "Average" },
  { value: "MIN",            label: "Minimum" },
  { value: "MAX",            label: "Maximum" },
  // The middle value (#33), written by the vendor layer (`medianExpr`) and offered only on a
  // connection whose database has one (`hasMedian`).
  { value: "MEDIAN",         label: "Median" },
];

/** The aggregations the dropdown offers, as the widget stores them. */
export const AGGREGATION_VALUES = AGGREGATIONS.map((a) => a.value);

/*
 * The ways one aggregate can be read, one at a time; the names people read them by are in `question-steps.ts`, the SQL is written by
 * `sql-builder.ts`, and only where a reading means something:
 * - `share`: the part of the whole result a group holds, `<name>_pct`;
 * - `runningTotal`: added up over the time bucket, in a series over one (`runsAsRunningTotal`), `<name>_running`;
 * - `quickCalc` (`quickCalcOf`): `change` from the bucket before and `moving`, the average over the last buckets, both in a series over one
 *   time bucket, `<name>_change` and `<name>_moving`; `rank` among the groups, the largest 1 and ties sharing one, `<name>_rank`.
 */

/** Does this summary read the rows themselves, and no column of them? */
export const isPercentOfRows = (measure: { aggregation: string }): boolean => measure.aggregation.toUpperCase() === "PERCENT";

/** The aggregations a running total may be taken of: adding up the buckets of a
 *  SUM or of a COUNT answers the money or the deals so far, while the running
 *  total of an average or of a MIN is not a number anyone asked for. */
export const RUNNING_TOTAL_AGGREGATIONS = ["SUM", "COUNT", "COUNT DISTINCT"];

export type QuickCalc = "change" | "rank" | "moving";
/** How many buckets a moving average spans: this one and the two before it. */
export const MOVING_AVERAGE_BUCKETS = 3;

/** The aggregations a quick calculation is offered on: numbers that add or average. */
export const QUICK_CALC_AGGREGATIONS = ["SUM", "AVG", "COUNT", "COUNT DISTINCT"];

/** One entry of the condition dropdown beside an aggregate (F2). */
export interface HavingOpDef {
  value: string;
  label: string;
}

/**
 * The comparisons an aggregate can be kept by: "customers with more than 5
 * orders" is a condition on the COUNT, which no WHERE can express - a WHERE
 * reads a row, and the count exists only once the rows are grouped.
 *
 * Five comparisons and nothing else: an aggregate is a number, and the value is
 * read as a number too (`isCompleteCondition`), so a condition is one operator
 * out of this list and one decimal literal - there is no text of the user's in
 * the SQL. The SQL for it is written by `sql-builder.ts` (ANSI `HAVING`).
 */
export const HAVING_OPS: HavingOpDef[] = [
  { value: ">", label: "more than" },
  { value: ">=", label: "at least" },
  { value: "<", label: "less than" },
  { value: "<=", label: "at most" },
  { value: "=", label: "exactly" },
];

/** The comparisons the dropdown offers, as the widget stores them. */
export const HAVING_OP_VALUES = HAVING_OPS.map((o) => o.value);

/** A condition on one aggregate: the comparison, and the number to compare to.
 *  Absent on every aggregate saved before this existed. */
export interface AggregateCondition {
  operator: string;
  value: string;
}

/**
 * The rows one aggregate is taken over ("Count where", "Sum where", #9): the
 * returned orders counted beside all of them, the web revenue summed beside the
 * total. It is a filter row of the aggregate's own - the Filter step's columns,
 * operators and value rules, written by the same code (`sql-builder.ts`,
 * `conditionFor`) - and the aggregate reads `CASE WHEN <condition> THEN <value>
 * END`, so a row the condition does not keep counts as nothing. Unlike a filter
 * it leaves the other aggregates of the query alone. A percentage of rows is the
 * percentage of the rows that meet it.
 */
export interface AggregateWhere {
  column: string;
  operator: string;
  value: string;
  valueTo?: string;
  /** The column it is compared with, in the place of a value: delivered after promised. */
  valueColumn?: string;
}

/** True when a condition is finished enough to go into a query: a comparison
 *  this list offers, and a value that is a number. Anything else - a half-typed
 *  box, a word, an operator nobody offered - leaves the query as it was, the
 *  same rule an empty filter value box follows. */
export function isCompleteCondition(condition?: AggregateCondition | null): boolean {
  if (!condition || !HAVING_OP_VALUES.includes(condition.operator)) return false;
  const text = String(condition.value ?? "").trim();
  return text !== "" && Number.isFinite(Number(text));
}
