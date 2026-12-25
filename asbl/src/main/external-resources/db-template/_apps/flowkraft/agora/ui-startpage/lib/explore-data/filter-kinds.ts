/*
 * The filters of a dashboard as a person sets them up: what a reader is asked for, where the choices come from, what it starts with. What
 * is stored stays the parameters DSL's own words (`ParamMeta`): a kind is a `type` and a `control`, and the choices of a column are a
 * SELECT.
 *
 * Pure: no React, no store.
 */
import type { ParamChoice, ParamMeta } from "@/lib/stores/canvas-store";
import { nameForReader } from "./column-titles";
import { periodOf, dayInWords, USUAL_PERIODS } from "./filter-days";
import { isMeasure, kindOf } from "./question-steps";
import { isIdColumn } from "./smart-defaults/classification";
import { quoteIdent, quoteTableRef, type SqlDialect, type TableRef } from "./sql-dialects";
import { refForTable, tableKey } from "./table-ref";
import type { ColumnSchema, SchemaInfo, TableSchema } from "./types";

export type FilterKind = "list" | "period" | "day" | "moment" | "number" | "text" | "yesno";

export const FILTER_KINDS: readonly { value: FilterKind; label: string }[] = [
  { value: "list", label: "List of choices" },
  { value: "period", label: "Dates, from – to" },
  { value: "day", label: "One day" },
  { value: "moment", label: "Day and time" },
  { value: "number", label: "Number" },
  { value: "text", label: "Text" },
  { value: "yesno", label: "Yes / no" },
];

/* ---- names ---- */

/** The id a period's last day has: `dateFrom` → `dateTo`, `order_date_from` → `order_date_to`. The same rule as in rb-webcomponents'
 *  `date-range.ts`, which draws the two as one. */
export function rangeToIdOf(fromId: string): string | null {
  const m = /^(.+?)(From|_from)$/.exec(fromId ?? "");
  return m ? m[1] + (m[2] === "From" ? "To" : "_to") : null;
}

/** A label as the name queries know the filter by: "Order date" → `order_date`. It is a bind name and a key in the address, so letters,
 *  digits and `_` only. */
export function idOfLabel(label: string): string {
  const id = label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40).replace(/_$/, "");
  return /^[a-z]/.test(id) ? id : id ? `filter_${id}` : "filter";
}

/** What was typed as a name, without what a name cannot have. */
export const asId = (text: string): string => text.replace(/[^A-Za-z0-9_]/g, "").replace(/^[0-9_]+/, "");

/** The name, or the next one free: two filters of one name would be one. */
export function freeId(id: string, params: readonly ParamMeta[]): string {
  const taken = new Set(params.map((p) => p.id.toLowerCase()));
  const isFree = (one: string) => !taken.has(one.toLowerCase()) && !taken.has(`${one}_from`.toLowerCase());
  if (isFree(id)) return id;
  let n = 2;
  while (!isFree(`${id}_${n}`)) n++;
  return `${id}_${n}`;
}

/* ---- the filters, one by one ---- */

/** One filter as a person sees it. A period is one filter and two parameters. */
export interface FilterEntry { param: ParamMeta; to?: ParamMeta }

export function entriesOf(params: readonly ParamMeta[]): FilterEntry[] {
  const partnerOf = (p: ParamMeta) => (p.control === "dateRange" ? params.find((q) => q.id === rangeToIdOf(p.id)) : undefined);
  const drawnInside = new Set(params.map((p) => partnerOf(p)?.id));
  return params.filter((p) => !drawnInside.has(p.id)).map((param) => ({ param, to: partnerOf(param) }));
}

/** These parameters instead of the ones of this filter, in its place; none takes it away. */
export function replaced(params: readonly ParamMeta[], entry: FilterEntry, by: ParamMeta[]): ParamMeta[] {
  return params.flatMap((p) => (p === entry.param ? by : p === entry.to ? [] : [p]));
}

const LISTS = new Set(["select", "multiselect", "radio"]);

export function kindOfFilter({ param: { type, control }, to }: FilterEntry): FilterKind {
  if (to) return "period";
  if (LISTS.has(control ?? "")) return "list";
  if (type === "boolean" || control === "checkbox") return "yesno";
  if (type === "datetime" || control === "datetime") return "moment";
  if (type === "date" || control === "date" || control === "dateRange") return "day";
  return type === "integer" || type === "decimal" ? "number" : "text";
}

/** The same filter asking for something else. What it started with and offered said something about the kind before; its name and the
 *  words for its reader stay. */
export function asKind(entry: FilterEntry, kind: FilterKind): ParamMeta[] {
  const { id, label, description, required, type } = entry.param;
  const base = { ...(description ? { description } : {}), ...(required ? { required } : {}) };
  const single = entry.to ? id.replace(/(From|_from)$/, "") : id;
  const one = (own: Pick<ParamMeta, "type"> & Partial<ParamMeta>): ParamMeta[] => [{ id: single, label, ...base, ...own }];
  switch (kind) {
    case "list": return one({ type: type === "datetime" ? "string" : type, control: "select" });
    case "period": {
      const from = rangeToIdOf(id) ? id : `${id}_from`;
      return [{ id: from, label, ...base, type: "date", control: "dateRange" }, { id: rangeToIdOf(from)!, label: "To", ...base, type: "date" }];
    }
    case "day": return one({ type: "date" });
    case "moment": return one({ type: "datetime" });
    case "number": return one({ type: type === "integer" ? "integer" : "decimal" });
    case "text": return one({ type: "string" });
    case "yesno": return one({ type: "boolean", defaultValue: false });
  }
}

/* ---- where the choices of a list come from ---- */

export interface ColumnChoices { table: TableRef; column: string; /** The column whose words the reader sees instead. */ shown?: string }
export type Choices = { from: "column"; pick: ColumnChoices } | { from: "own"; list: ParamChoice[] } | { from: "sql"; sql: string } | { from: "nothing" };

export const isSelect = (choices: ParamMeta["choices"]): choices is string => typeof choices === "string" && /^\s*(SELECT|WITH)\b/i.test(choices);

/** The values of a column, each once. */
export function columnChoicesSql({ table, column, shown }: ColumnChoices, dialect: SqlDialect): string {
  const value = quoteIdent(column, dialect), label = shown && quoteIdent(shown, dialect);
  return `SELECT DISTINCT ${label ? `${value}, ${label}` : value} FROM ${quoteTableRef(table, dialect)} WHERE ${value} IS NOT NULL ORDER BY ${label || value}`;
}

const COLUMN_SQL = /^\s*SELECT\s+DISTINCT\s+(.+?)\s+FROM\s+(.+?)\s+WHERE\s+.+?\s+IS\s+NOT\s+NULL\s+ORDER\s+BY\s+.+$/i;

/** What a list offers. A SELECT that says no more than a column does is that column again. */
export function choicesOf(choices: ParamMeta["choices"], schema: SchemaInfo | null | undefined, dialect: SqlDialect): Choices {
  if (Array.isArray(choices)) return choices.length > 0 ? { from: "own", list: choices } : { from: "nothing" };
  const sql = choices?.trim() ?? "";
  if (!sql) return { from: "nothing" };
  const said = COLUMN_SQL.exec(sql);
  const table = said && schema?.tables.find((t) => [refForTable(t, schema), { schema: t.schemaName ?? undefined, name: t.tableName }].some((ref) => quoteTableRef(ref, dialect) === said[2]));
  if (said && table) {
    const named = (quoted: string) => table.columns.find((c) => quoteIdent(c.columnName, dialect) === quoted.trim())?.columnName;
    const [column, shown] = said[1].split(",").map(named);
    const pick = column && { table: refForTable(table, schema!), column, ...(shown ? { shown } : {}) };
    if (pick && columnChoicesSql(pick, dialect) === sql) return { from: "column", pick };
  }
  return { from: "sql", sql };
}

/** "5, 10=Ten" as a list: each value, or `value=the words for it`. */
export function readList(text: string): { type: "string" | "integer" | "decimal" | "boolean"; choices: ParamChoice[] } {
  const said = text.split(",").map((s) => s.trim()).filter(Boolean).map((item) => {
    const at = item.indexOf("=");
    return at > 0 ? { value: item.slice(0, at).trim(), label: item.slice(at + 1).trim() || item.slice(0, at).trim() } : { value: item, label: item };
  });
  const all = (rx: RegExp) => said.length > 0 && said.every(({ value }) => rx.test(value));
  // A number that starts with 0 is a code.
  if (all(/^(true|false)$/)) return { type: "boolean", choices: said.map(({ value, label }) => ({ value: value === "true", label })) };
  const type = all(/^(0|-?[1-9]\d{0,14})$/) ? "integer" : all(/^-?(0|[1-9]\d{0,14})(\.\d+)?$/) ? "decimal" : "string";
  return { type, choices: said.map(({ value, label }) => ({ value: type === "string" ? value : Number(value), label })) };
}

export const writeList = (choices: readonly ParamChoice[]): string =>
  choices.map(({ value, label }) => (String(value ?? "") === label ? label : `${String(value ?? "")}=${label}`)).join(", ");

/* ---- a filter on a column ---- */

const isName = (column: string) => /(^|_)(name|title)$/i.test(column) || /[a-z](Name|Title)$/.test(column);

/** "cities" → "city": what one row of a table is called. */
const oneOf = (table: string) => table.replace(/([a-z])([A-Z])/g, "$1_$2").split("_").pop()!.toLowerCase().replace(/ies$/, "y").replace(/s$/, "");

/** The column whose words stand for the values of this one: the country for its code, and for the key of the table itself the name of
 *  the row. A key of another table has none here: the name next to it is somebody else's. */
function wordsFor({ columnName }: ColumnSchema, table: TableSchema): string | undefined {
  if (isName(columnName) || !isIdColumn(columnName, table)) return undefined;
  const stem = columnName.replace(/_?(id|code|key)$/i, "").toLowerCase();
  const others = table.columns.map((c) => c.columnName).filter((c) => c !== columnName);
  const same = others.find((c) => c.toLowerCase() === stem) ?? others.find((c) => c.toLowerCase().replace(/_/g, "") === `${stem.replace(/_/g, "")}name`);
  const isItsKey = table.primaryKeyColumns?.includes(columnName) || !stem || oneOf(table.tableName).startsWith(stem);
  return same ?? (isItsKey ? others.find(isName) : undefined);
}

/** The table whose rows a key stands for: the customers for the `customer_id` of an order, so that readers pick a name and not a number.
 *  The table itself when there is none, or no telling which. */
function homeOf(column: ColumnSchema, table: TableSchema, schema: SchemaInfo): TableSchema {
  const { columnName } = column;
  if (/^id$/i.test(columnName) || !isIdColumn(columnName, table) || wordsFor(column, table)) return table;
  const homes = schema.tables.filter((t) => t !== table && t.columns.some((c) => c.columnName === columnName) && wordsFor(column, t));
  const near = homes.filter((t) => t.schemaName === table.schemaName), found = near.length > 0 ? near : homes;
  return found.length === 1 ? found[0] : table;
}

const typeOf = (column: ColumnSchema): string => {
  const kind = kindOf(column);
  return kind === "number" ? (/int|serial/i.test(column.typeName) ? "integer" : "decimal") : kind === "text" ? "string" : kind;
};

/** A column as what a list offers. */
export function choicesOfColumn(column: ColumnSchema, table: TableSchema, schema: SchemaInfo): { pick: ColumnChoices; type: string } {
  const home = homeOf(column, table, schema), shown = wordsFor(column, home);
  return { pick: { table: refForTable(home, schema), column: column.columnName, ...(shown ? { shown } : {}) }, type: typeOf(column) };
}

/** The filter a person means who picks this column, ready to use: what it asks for, its choices and its name follow from the column. */
export function filterOnColumn(column: ColumnSchema, table: TableSchema, schema: SchemaInfo, dialect: SqlDialect, params: readonly ParamMeta[]): ParamMeta[] {
  const kind = kindOf(column), { pick } = choicesOfColumn(column, table, schema);
  const label = nameForReader(column.columnName).replace(/ (ID|time|code)$/, (said, word) => (word === "time" ? " date" : word === "ID" || pick.shown ? "" : said));
  const param: ParamMeta = { id: freeId(idOfLabel(label), params), label, type: typeOf(column) };
  if (kind === "date") return asKind({ param }, "period");
  if (kind === "boolean") return asKind({ param }, "list").map((p) => ({ ...p, choices: [{ value: true, label: "Yes" }, { value: false, label: "No" }] }));
  if (kind === "number" && isMeasure(column, table)) return asKind({ param }, "number");
  return [{ ...asKind({ param }, "list")[0], choices: columnChoicesSql(pick, dialect) }];
}

/** A filter that is not about a column: only what it asks for is known. */
export function filterOfKind(kind: FilterKind, params: readonly ParamMeta[]): ParamMeta[] {
  const label = { list: "Choice", period: "Period", day: "Day", moment: "Moment", number: "Number", text: "Text", yesno: "Yes or no" }[kind];
  const id = freeId(idOfLabel(label), params);
  return asKind({ param: { id, label: id === idOfLabel(label) ? label : `${label} ${id.split("_").pop()}`, type: "string" } }, kind);
}

/** A choice as the filter keeps it: the database names every choice as text, and a number is compared as a number. */
export function choiceAs(type: string, value: unknown): unknown {
  return (type === "integer" || type === "decimal") && typeof value === "string" && String(Number(value)) === value ? Number(value) : value;
}

/* ---- in words ---- */

/** The values a filter starts with. None is all of them, and so is the `*` of code. */
export const startsWith = ({ defaultValue }: ParamMeta): string[] =>
  (Array.isArray(defaultValue) ? defaultValue : [defaultValue]).filter((v) => v !== undefined && v !== null && v !== "" && v !== "*").map(String);

/** A filter in one line, without its name: what it asks for, about what, and what it starts with. */
export function filterInWords(entry: FilterEntry, choices: Choices, drawn: readonly ParamChoice[] = []): string {
  const { param, to } = entry, kind = kindOfFilter(entry);
  const said = startsWith(param).map((v) => drawn.find((c) => String(c.value ?? "") === v)?.label ?? (/^\{dataToday/.test(v) ? dayInWords(v) : v));
  const about = choices.from === "column" ? `${tableKey(choices.pick.table)}.${choices.pick.column}` : "";
  const what = kind === "list" && about ? about : FILTER_KINDS.find((k) => k.value === kind)!.label;
  const period = kind === "period" ? periodOf(param.defaultValue, to?.defaultValue) : "";
  const starts = kind === "period"
    ? USUAL_PERIODS.find((p) => p.value === period)?.label.toLowerCase() ?? (period ? [param.defaultValue, to?.defaultValue].map(dayInWords).filter(Boolean).join(" – ") : "")
    : kind === "yesno" ? (param.defaultValue === true ? "yes" : "no") : kind === "day" ? dayInWords(param.defaultValue) : said.length > 3 ? `${said.length} picked` : said.join(", ");
  return starts ? `${what}, starts with ${starts}` : what;
}
