// What a percentage of rows is called in the answer: its condition, in a few words.
//
// `pct_of_rows_returned` for the rows whose status is "returned", `pct_of_rows_not_web`, `pct_of_rows_total_amount_over_100`,
// `pct_of_rows_with_shipped_ts`. A reader sees "% returned" (`column-titles.ts`), and the name says for certain that the number is
// counted to a hundred (`countsToHundred` in `number-format.ts`): 0.4 of it is less than one percent and never forty.

import type { AggregateWhere } from "./aggregations";
import { comparesColumns, listedValues, valueBoxIsEmpty } from "./filter-operators";

export const PERCENT_OF_ROWS = "pct_of_rows";

/** As long as a name may get before a header is only that name. */
const LONGEST = 60;

const slug = (text: string): string =>
  text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/^-(?=\d)/, "minus ").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
/** `ShipCountry` is ship_country. */
const inWords = (column: string): string => slug(column.replace(/([a-z0-9])([A-Z])/g, "$1_$2")).toLowerCase();

/** The name of a filter of the dashboard that stands for a value. */
const filterIn = (value: string): string | undefined => /^\$\{(\w+)\}$/.exec(value.trim())?.[1];
const isWord = (value: string): boolean => /\p{L}/u.test(value);
const namesTime = (column: string): boolean => /(^|_)(ts|time|datetime|timestamp|date|day|at|on)$/.test(inWords(column));

const LINKS: Record<string, [number: string, date: string]> = {
  equals: ["same_as", "same_as"], not_equals: ["not", "not"], greater_than: ["over", "after"], greater_or_equal: ["at_least", "since"],
  less_than: ["under", "before"], less_or_equal: ["up_to", "until"], contains: ["with", "with"], not_contains: ["without", "without"],
  starts_with: ["starting_with", "starting_with"], ends_with: ["ending_with", "ending_with"],
};

/** The rows of this condition, in words; empty while it is not finished. `isLong`: with the name of its column in any case. */
function rowsOf(where: AggregateWhere, isLong: boolean): string {
  if (valueBoxIsEmpty(where)) return "";
  const { operator } = where, value = String(where.value ?? "").trim(), column = inWords(where.column);
  const link = LINKS[operator]?.[namesTime(where.column) || /^\d{4}-\d{2}-\d{2}/.test(value) ? 1 : 0];
  if (comparesColumns(where)) return `${column}_${link}_${inWords(where.valueColumn!)}`;
  const thing = column.replace(/_id$/, "");
  if (operator === "is_null") return `without_${thing}`;
  if (operator === "is_not_null") return `with_${thing}`;

  const said = (v: string): string => { const filter = filterIn(v); return filter ? inWords(filter) : slug(v); };
  if (operator === "between") return `${column}_${said(value)}_to_${said(String(where.valueTo ?? ""))}`;
  if (["equals", "not_equals", "in", "not_in"].includes(operator)) {
    const isNot = operator.startsWith("not_");
    if (/^(true|false)$/i.test(value)) {
      const isYes = isNot === /^false$/i.test(value);
      const [, has, what] = /^(?:(has)|is|was)_(.+)$/.exec(column) ?? [undefined, undefined, column];
      return has ? `${isYes ? "with" : "without"}_${what}` : `${isYes ? "" : "not_"}${what}`;
    }
    const not = isNot ? "not_" : "";
    if (filterIn(value)) return `${not}chosen_${column}`;
    const values = operator.endsWith("in") ? listedValues(value) : [value];
    if (values.length > 3) return `${column}_${not}one_of_${values.length}`;
    const named = values.map(slug).filter(Boolean).join("_or_");
    if (named === "") return `${not}${column}`;
    return values.every(isWord) && !isLong ? `${not}${named}` : `${column}_${not}${named}`;
  }
  // last_n_days is "last 30 days", this_month is itself.
  return `${column}_${link ? `${link}_${said(value)}` : operator.replace("_n_", `_${said(value)}_`)}`;
}

/** The name a percentage of rows has in the answer. */
export function percentOfRowsName(where: AggregateWhere | undefined, isLong = false): string {
  const rows = where ? rowsOf(where, isLong) : "";
  return (rows ? `${PERCENT_OF_ROWS}_${rows}` : PERCENT_OF_ROWS).slice(0, LONGEST).replace(/_+$/, "");
}
