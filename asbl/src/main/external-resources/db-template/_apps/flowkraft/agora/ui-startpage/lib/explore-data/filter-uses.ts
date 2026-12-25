/*
 * What the questions of the widgets have to do with a filter of the dashboard: which of them read it, which could, and what becomes of
 * them when it goes or gets another name. A question names a filter as `${name}`; the checkbox and the number of rows of a question by
 * clicks and the conditions of a cube name it without the sign.
 *
 * Pure: no React, no store.
 */
import type { DataSource, ParamMeta, ParametersConfig, VisualQuery, Widget } from "@/lib/stores/canvas-store";
import { NEXT_DAY_SUFFIX, paramNameOf } from "./date-parameters";
import { choicesOf, entriesOf, type FilterEntry } from "./filter-kinds";
import { sqlOf } from "./question-sides";
import { paramRefOf } from "./sql-builder";
import { isIdColumn } from "./smart-defaults/classification";
import type { SqlDialect } from "./sql-dialects";
import { refForQuery, refForTable, tableKey } from "./table-ref";
import type { SchemaInfo } from "./types";

const reads = (name: string) => new RegExp(`\\$\\{${name}(${NEXT_DAY_SUFFIX})?\\}`, "g");

const cubeBindingsOf = (query: VisualQuery | undefined) => (query?.kind === "cube" ? query.cubeSelection?.paramBindings : undefined) ?? [];

function doesRead(ds: DataSource | null | undefined, name: string): boolean {
  if (!ds) return false;
  const query = ds.mode === "visual" ? ds.visualQuery : undefined;
  if (query && (query.limitParam === name || query.filters.some((f) => f.switchParam === name) || cubeBindingsOf(query).some((b) => b.param === name || b.paramTo === name))) return true;
  const text = ds.mode === "script" ? ds.script ?? "" : query ? JSON.stringify(query) : sqlOf(ds);
  // A script asks for it by its name.
  return reads(name).test(text) || (ds.mode === "script" && new RegExp(`\\b${name}\\b`).test(text));
}

/** The widgets whose question reads one of these filters. */
export const widgetsReading = (names: string[], widgets: readonly Widget[]): Widget[] => widgets.filter((w) => names.some((name) => doesRead(w.dataSource, name)));

/** The condition that makes a question on this column follow the filter. */
function conditionOn(column: string, { param, to }: FilterEntry): VisualQuery["filters"][number] {
  const value = paramRefOf(param.id);
  if (to) return { column, operator: "between", value, valueTo: paramRefOf(to.id) };
  return { column, operator: param.control === "multiselect" ? "in" : "equals", value };
}

/** The column a filter is about, and every table that has it. */
export interface FilterColumn { column: string; tables: string[] }

/** The questions by clicks that read such a table, and do not follow the filter: each with the condition that makes it. */
export function widgetsToFilter(entry: FilterEntry, { column, tables }: FilterColumn, widgets: readonly Widget[]): { widgetId: string; condition: VisualQuery["filters"][number] }[] {
  const names = [entry.param.id, ...(entry.to ? [entry.to.id] : [])];
  return widgets.filter(({ type, dataSource: ds }) => {
    const query = ds?.mode === "visual" ? ds.visualQuery : undefined;
    return type !== "slicer" && query && query.kind !== "cube" && !query.from && query.table && tables.includes(tableKey(refForQuery(query))) && !names.some((n) => doesRead(ds, n));
  }).map(({ id }) => ({ widgetId: id, condition: conditionOn(column, entry) }));
}

/** The conditions on this filter, once it is a list of several (looked up) or one value again (compared). */
const AS_MANY: Record<string, string> = { equals: "in", not_equals: "not_in" }, AS_ONE: Record<string, string> = { in: "equals", not_in: "not_equals" };
export const withCondition = (query: VisualQuery, name: string, isMany: boolean): Partial<VisualQuery> => ({
  filters: query.filters.map((f) => (paramNameOf(f.value) === name ? { ...f, operator: (isMany ? AS_MANY : AS_ONE)[f.operator] ?? f.operator } : f)),
});

/** The conditions on this filter once it is about another column: a question on a table that has the new one compares that. */
export const withColumn = (query: VisualQuery, name: string, before: FilterColumn, now: FilterColumn): Partial<VisualQuery> =>
  query.kind === "cube" || query.from || !query.table || !now.tables.includes(tableKey(refForQuery(query))) ? {}
    : { filters: query.filters.map((f) => (f.column === before.column && paramNameOf(f.value) === name ? { ...f, column: now.column } : f)) };

/** A column of this table, and the tables that say the same thing by the same name: an order's `customer_id` is a customer's. A plain `id`
 *  is each table's own, and so is any other column. */
export function columnIn(table: string, column: string, schema: SchemaInfo | null | undefined): FilterColumn {
  const others = !/^id$/i.test(column) && isIdColumn(column) ? (schema?.tables ?? []).filter((t) => t.columns.some((c) => c.columnName === column)).map((t) => tableKey(refForTable(t, schema!))) : [];
  return { column, tables: [table, ...others.filter((t) => t !== table)] };
}

type Columns = NonNullable<ParametersConfig["columns"]>;

/** The column its choices come from, else the one it was made from. */
function placeOf(param: ParamMeta, columns: Columns | undefined, schema: SchemaInfo | null | undefined, dialect: SqlDialect): Columns[string] | undefined {
  const choices = choicesOf(param.choices, schema, dialect);
  return choices.from === "column" ? { table: tableKey(choices.pick.table), column: choices.pick.column } : columns?.[param.id];
}

/** The column a filter is about, when there is one. */
export function columnOf({ param }: FilterEntry, columns: Columns | undefined, schema: SchemaInfo | null | undefined, dialect: SqlDialect): FilterColumn | null {
  const on = placeOf(param, columns, schema, dialect);
  return on ? columnIn(on.table, on.column, schema) : null;
}

/** What a new question on this table is asked: every filter about a column of it. */
export const conditionsFor = (table: string, { parameters, columns }: ParametersConfig, schema: SchemaInfo | null | undefined, dialect: SqlDialect): VisualQuery["filters"] =>
  entriesOf(parameters).flatMap((entry) => {
    const on = columnOf(entry, columns, schema, dialect);
    return on?.tables.includes(table) ? [conditionOn(on.column, entry)] : [];
  });

/** A number is not compared with a day, nor a text with a number. */
const SORT: Record<string, string> = { integer: "number", decimal: "number", date: "day", datetime: "day" };
const sortOf = (type: string) => SORT[type] ?? type;

/** Other filters, each still about its column for as long as it asks for something of the same sort. `names`: the new name of each that
 *  got one. */
export function filtersAfter({ parameters: before, columns }: ParametersConfig, parameters: ParamMeta[], names: Record<string, string>, schema: SchemaInfo | null | undefined, dialect: SqlDialect): ParametersConfig {
  const kept = entriesOf(parameters).flatMap(({ param }) => {
    const was = before.find((p) => (names[p.id] ?? p.id) === param.id);
    const on = placeOf(param, undefined, schema, dialect) ?? (was && sortOf(was.type) === sortOf(param.type) ? placeOf(was, columns, schema, dialect) : undefined);
    return on ? [[param.id, on] as const] : [];
  });
  return { parameters, ...(kept.length > 0 ? { columns: Object.fromEntries(kept) } : {}) };
}

/** The question by clicks once these filters are gone: what they decided is not asked any more. A condition a checkbox switched is what it
 *  was with the box empty. */
export function withoutFilter(query: VisualQuery, names: string[]): Partial<VisualQuery> {
  const isGone = (value: string | undefined) => { const name = paramNameOf(value); return name !== null && names.includes(name.endsWith(NEXT_DAY_SUFFIX) ? name.slice(0, -NEXT_DAY_SUFFIX.length) : name); };
  const isSwitch = (name: string | undefined) => name !== undefined && names.includes(name);
  const filters = query.filters
    .filter((f) => !isGone(f.value) && !isGone(f.valueTo) && !(isSwitch(f.switchParam) && f.switchOn !== "off"))
    .map((f) => { if (!isSwitch(f.switchParam)) return f; const { switchParam: _p, switchOn: _o, ...rest } = f; return rest; });
  const bindings = cubeBindingsOf(query).filter((b) => !names.includes(b.param) && !(b.paramTo && names.includes(b.paramTo)));
  return {
    filters,
    ...(query.limitParam && names.includes(query.limitParam) ? { limitParam: undefined } : {}),
    ...(query.cubeSelection?.paramBindings ? { cubeSelection: { ...query.cubeSelection, paramBindings: bindings.length > 0 ? bindings : undefined } } : {}),
  };
}

/** The same question with the filter under its new name. */
export function renamedIn<T>(value: T, names: Record<string, string>): T {
  if (typeof value === "string") return Object.entries(names).reduce((text, [from, to]) => text.replace(reads(from), (_, day = "") => `\${${to}${day}}`), value as string) as T;
  if (Array.isArray(value)) return value.map((v) => renamedIn(v, names)) as T;
  if (value === null || typeof value !== "object") return value;
  const NAMED = new Set(["limitParam", "switchParam", "param", "paramTo"]);
  return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, NAMED.has(key) && typeof v === "string" && names[v] ? names[v] : renamedIn(v, names)])) as T;
}

/** The other filters whose choices name this one follow its new name too. */
export const renamedChoices = (params: ParamMeta[], names: Record<string, string>): ParamMeta[] => params.map((p) => (typeof p.choices === "string" ? { ...p, choices: renamedIn(p.choices, names) } : p));
