/*
 * What the questions of the widgets have to do with a filter of the dashboard: which of them read it, which could, and what becomes of
 * them when it goes or gets another name. A question names a filter as `${name}`; the checkbox and the number of rows of a question by
 * clicks and the conditions of a cube name it without the sign.
 *
 * Pure: no React, no store.
 */
import type { CubeParamBinding, DataSource, ParamMeta, ParametersConfig, VisualQuery, Widget } from "@/lib/stores/canvas-store";
import { filtersFor, fittingBinding, type CubeBindableMember } from "./cube-selection";
import { NEXT_DAY_SUFFIX, paramNameOf } from "./date-parameters";
import { choicesOf, entriesOf, type FilterEntry } from "./filter-kinds";
import { sqlOf } from "./question-sides";
import { kindsOfType } from "./question-steps";
import { nearest, reachesTo, taking, type Reach } from "./filter-reach";
import type { LinkRules } from "./linked-tables";
import { paramRefOf } from "./sql-builder";
import { isIdColumn } from "./smart-defaults/classification";
import type { SqlDialect, TableRef } from "./sql-dialects";
import { findTable, refForQuery, refForTable, tableKey } from "./table-ref";
import type { SchemaInfo, TableSchema } from "./types";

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

/** One value is compared, several are looked up. A day and a time is where something begins: hardly a row is of that very minute. */
const comparedBy = (param: ParamMeta) => (param.control === "multiselect" ? "in" : param.type === "datetime" ? "greater_or_equal" : "equals");

/** The condition that makes a question on this column follow the filter. */
function conditionOn(column: string, { param, to }: FilterEntry): VisualQuery["filters"][number] {
  const value = paramRefOf(param.id);
  if (to) return { column, operator: "between", value, valueTo: paramRefOf(to.id) };
  return { column, operator: comparedBy(param), value };
}

/** The column a filter is about, and every table that has it. */
export interface FilterColumn { column: string; tables: string[] }
export const isSameColumn = (a: FilterColumn, b: FilterColumn): boolean => a.column === b.column && b.tables.includes(a.tables[0]);

/** How the tables are linked: a filter on the customers' country narrows the orders by it. */
export interface Links {
  schema: SchemaInfo;
  rules: LinkRules;
  /** Whether a way may be used without asking the database. */
  isSure: (reach: Reach) => boolean;
}

/** The one shortest way from this table to the column of a filter; none where two are equally short. */
function reachOf(table: TableSchema | undefined, { column, tables }: FilterColumn, links: Links): Reach | undefined {
  const [one, other] = table ? nearest(reachesTo(table, column, tables, links.schema, links.rules)) : [];
  return other ? undefined : one;
}
const tableIn = ({ schema }: Links, ref: TableRef) => findTable(schema, ref) ?? undefined;

/** The question with one condition more; `reach`: on a column of a linked table. */
export function following(query: VisualQuery, condition: VisualQuery["filters"][number], reach?: Reach, table?: TableSchema): Pick<VisualQuery, "filters" | "linked"> {
  if (!reach || !table) return { filters: [...query.filters, condition] };
  const { column, linked } = taking(query, table, reach);
  return { filters: [...query.filters, { ...condition, column }], linked };
}

/** The fields of a cube that show a column. */
function fieldsOn({ column, tables }: FilterColumn, fields: readonly CubeBindableMember[], defaultSchema: string | null | undefined): CubeBindableMember[] {
  const plain = (name: string) => name.toLowerCase();
  const names = new Set(tables.flatMap((t) => (t.includes(".") || !defaultSchema ? [t] : [t, `${defaultSchema}.${t}`])).map(plain));
  return fields.filter((f) => f.column && names.has(plain(f.column.table)) && plain(f.column.column) === plain(column));
}

/** A cube follows the filter by the field that shows its column. null: it has none, or none that can be compared with it. */
function bindingOn(on: FilterColumn, { param, to }: FilterEntry, fields: readonly CubeBindableMember[], defaultSchema: string | null | undefined): CubeParamBinding | null {
  const [field] = fieldsOn(on, fields, defaultSchema);
  const filter = { value: param.id, label: param.label ?? param.id, kinds: kindsOfType(param.type), to: to?.id };
  return field && filtersFor(field, [filter]).length > 0 ? fittingBinding({ member: field.name, param: param.id, operator: to ? undefined : comparedBy(param) }, [...fields], [filter, ...(to ? [{ ...filter, value: to.id, to: undefined }] : [])]) : null;
}

/** What makes a question follow a filter: a condition, or for a cube a field bound to it. `reach`: the way to the linked table that has the column. */
export type Follows = { widgetId: string } & ({ condition: VisualQuery["filters"][number]; reach?: Reach } | { binding: CubeParamBinding });

/** The questions by clicks about such a column, or on a table that is linked with one that has it, that do not follow the filter: each with
 *  what makes it. `fieldsOf`: what is known of a cube. */
export function widgetsToFilter(entry: FilterEntry, on: FilterColumn, widgets: readonly Widget[], fieldsOf?: (query: VisualQuery) => readonly CubeBindableMember[], defaultSchema?: string | null, links?: Links): Follows[] {
  const names = [entry.param.id, ...(entry.to ? [entry.to.id] : [])];
  return widgets.flatMap(({ id, type, dataSource: ds }): Follows[] => {
    const query = ds?.mode === "visual" ? ds.visualQuery : undefined;
    if (type === "slicer" || !query || names.some((n) => doesRead(ds, n))) return [];
    if (query.kind === "cube") {
      // One that asks nothing yet follows with its first field.
      const binding = query.cubeSelection ? bindingOn(on, entry, fieldsOf?.(query) ?? [], defaultSchema) : null;
      return binding ? [{ widgetId: id, binding }] : [];
    }
    if (query.from || !query.table) return [];
    const condition = conditionOn(on.column, entry), ref = refForQuery(query);
    if (on.tables.includes(tableKey(ref))) return [{ widgetId: id, condition }];
    const reach = links && reachOf(tableIn(links, ref), on, links);
    return reach ? [{ widgetId: id, condition, reach }] : [];
  });
}

/** The conditions on this filter, once it is a list of several (looked up) or one value again (compared). */
const AS_MANY: Record<string, string> = { equals: "in", not_equals: "not_in" }, AS_ONE: Record<string, string> = { in: "equals", not_in: "not_equals" };
export function withCondition(query: VisualQuery, name: string, isMany: boolean): Partial<VisualQuery> {
  const as = (operator: string) => (isMany ? AS_MANY : AS_ONE)[operator] ?? operator;
  const filters = query.filters.map((f) => (paramNameOf(f.value) === name ? { ...f, operator: as(f.operator) } : f));
  // A field of a cube that says no operator is looked up in a list, of one or of many.
  const paramBindings = cubeBindingsOf(query).map((b) => (b.param === name && b.operator ? { ...b, operator: as(b.operator) } : b));
  return { filters, ...(paramBindings.length > 0 ? { cubeSelection: { ...query.cubeSelection!, paramBindings } } : {}) };
}

/** The conditions on this filter once it is about another column: a question that has the new one compares that, and any other goes on
 *  without: the name of a warehouse is not compared with its number. */
export function withColumn(query: VisualQuery, entry: FilterEntry, before: FilterColumn, now: FilterColumn, fields: readonly CubeBindableMember[] = [], defaultSchema?: string | null, links?: Links): Partial<VisualQuery> {
  const name = entry.param.id;
  if (query.kind === "cube") {
    const was = new Set(fieldsOn(before, fields, defaultSchema).map((f) => f.name)), bound = cubeBindingsOf(query);
    const kept = bound.filter((b) => b.param !== name || !was.has(b.member));
    if (kept.length === bound.length) return {};
    const next = bindingOn(now, entry, fields, defaultSchema);
    return { cubeSelection: { ...query.cubeSelection!, paramBindings: [...kept, ...(next ? [next] : [])] } };
  }
  const ref = refForQuery(query), table = links && !query.from && query.table ? tableIn(links, ref) : undefined, reach = table && reachOf(table, now, links!);
  const next = !query.from && query.table && now.tables.includes(tableKey(ref)) ? { column: now.column, linked: query.linked }
    : reach && links!.isSure(reach) ? taking(query, table!, reach) : null;
  const wasOn = (column: string) => {
    const one = query.linked?.find((l) => l.name === column), last = one?.way[one.way.length - 1];
    return last ? one!.column === before.column && before.tables.includes(tableKey(last.table, last.tableSchema)) : column === before.column;
  };
  const filters = query.filters.flatMap((f) => (!wasOn(f.column) || paramNameOf(f.value) !== name ? [f] : next ? [{ ...f, column: next.column }] : []));
  return { filters, ...(next?.linked ? { linked: next.linked } : {}) };
}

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

/** What a new question on this table is asked: every filter about a column of it, or of a table it surely leads to. */
export function conditionsFor(ref: TableRef, { parameters, columns }: ParametersConfig, schema: SchemaInfo | null | undefined, dialect: SqlDialect, links?: Links): Pick<VisualQuery, "filters" | "linked"> {
  const table = links && tableIn(links, ref);
  return entriesOf(parameters).reduce<Pick<VisualQuery, "filters" | "linked">>((asked, entry) => {
    const on = columnOf(entry, columns, schema, dialect), isOwn = on?.tables.includes(tableKey(ref)), reach = on && !isOwn && links ? reachOf(table, on, links) : undefined;
    return on && (isOwn || (reach && links!.isSure(reach))) ? { ...asked, ...following(asked as VisualQuery, conditionOn(on.column, entry), reach, table) } : asked;
  }, { filters: [] });
}

/** What a new question to this cube follows: every filter about a column one of its fields shows. */
export const bindingsFor = (fields: readonly CubeBindableMember[], { parameters, columns }: ParametersConfig, schema: SchemaInfo | null | undefined, dialect: SqlDialect): CubeParamBinding[] =>
  entriesOf(parameters).flatMap((entry) => {
    const on = columnOf(entry, columns, schema, dialect);
    return (on && bindingOn(on, entry, fields, schema?.defaultSchema)) ?? [];
  });

/** A number is not compared with a day, nor a text with a number. */
const SORT: Record<string, string> = { integer: "number", decimal: "number", date: "day", datetime: "day" };
const sortOf = (type: string) => SORT[type] ?? type;
/** Whether what was compared with the one can be compared with the other. */
export const isSameSort = (one: ParamMeta, other: ParamMeta): boolean => sortOf(one.type) === sortOf(other.type);

/** Other filters, each still about its column for as long as it asks for something of the same sort. `names`: the new name of each that
 *  got one. */
export function filtersAfter({ parameters: before, columns }: ParametersConfig, parameters: ParamMeta[], names: Record<string, string>, schema: SchemaInfo | null | undefined, dialect: SqlDialect): ParametersConfig {
  const kept = entriesOf(parameters).flatMap(({ param }) => {
    const was = before.find((p) => (names[p.id] ?? p.id) === param.id);
    const on = placeOf(param, undefined, schema, dialect) ?? (was && isSameSort(was, param) ? placeOf(was, columns, schema, dialect) : undefined);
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

/** The filters that only got another name while their code was typed: each still stands in its place and asks for the same. */
export function renamedBetween(before: readonly ParamMeta[], after: readonly ParamMeta[]): Record<string, string> {
  if (before.length !== after.length) return {};
  const was = new Set(before.map((p) => p.id)), is = new Set(after.map((p) => p.id));
  const asks = (p: ParamMeta) => JSON.stringify(Object.entries({ ...p, id: "", label: "" }).sort());
  return Object.fromEntries(before.flatMap((p, i) => (!is.has(p.id) && !was.has(after[i].id) && asks(p) === asks(after[i]) ? [[p.id, after[i].id]] : [])));
}

/** The other filters whose choices name this one follow its new name too. */
export const renamedChoices = (params: ParamMeta[], names: Record<string, string>): ParamMeta[] => params.map((p) => (typeof p.choices === "string" ? { ...p, choices: renamedIn(p.choices, names) } : p));
