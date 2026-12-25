/*
 * The two sides of a widget's question in the Data tab: Visual (clicks) and Finetune (SQL or a script).
 *
 * One of them is the source, `DataSource.mode` says which, and the widget runs that one. The other side is worked out from it here each
 * time somebody looks, so the two never say different things and a look changes nothing. What a person does on a side makes that side the
 * source: a click asks by clicks, SQL that ran is the question from then on.
 *
 * What is typed and has not run yet is a `draft`: the widget goes on showing the question before it until the draft works. What the
 * person wrote and no longer is the question is `kept`, one click away.
 */
import type { DataSource, VisualQuery } from "@/lib/stores/canvas-store";
import { scriptOf, sqlOfScript } from "./question-script";
import { dialectFor } from "./sql-dialects";
import type { KeyToAsk } from "./sql-joins";
import { readSql, type ReadContext } from "./sql-reader";
import { asRowsOf, sameText, tablesRead } from "./sql-text";
import { asTableRef, findTable, refForTable, tableKey } from "./table-ref";
import type { ColumnSchema, SchemaInfo } from "./types";

export type Language = "sql" | "script";
export type Side = "visual" | Language;

/** The name the answer of a person's own SQL goes by, where a question by clicks reads it like a table. */
export const ANSWER_TABLE = "your_sql";

/** What the Visual side shows. */
export type VisualSide =
  /** A question by clicks. `notes`: what comes back a little different once something is changed here, for SQL a person wrote. */
  | { kind: "question"; query: VisualQuery; notes: string[] }
  /** SQL that clicks cannot say, and why: its answer can be filtered, grouped and sorted like a table. `ask`: clicks could say it, if the
   *  database says that each of these keys is there only once. */
  | { kind: "answer"; query: VisualQuery; why: string; ask?: KeyToAsk[] }
  /** The same, while its columns are not known: it has not answered any row. */
  | { kind: "unread"; why: string; ask?: KeyToAsk[] }
  | { kind: "script" }
  | { kind: "nothing" };

/** `listsValues`: a slicer lists the values of one column, which no question of the other widgets says. */
type Context = Omit<ReadContext, "before" | "answered"> & { listsValues?: boolean };

/** The question as SQL, whichever side it is asked by; "" for none, and for a script that is more than a query. */
export function sqlOf(ds: DataSource | null | undefined): string {
  if (!ds) return "";
  return (ds.mode === "sql" ? ds.sql : ds.mode === "script" ? sqlOfScript(ds.script) : ds.generatedSql) ?? "";
}

/** True when the question is a script that clicks and SQL cannot say. */
export const isOwnScript = (ds: DataSource | null | undefined): boolean => ds?.mode === "script" && Boolean(ds.script?.trim()) && sqlOfScript(ds.script) === null;

/** What stands in the editor before anybody types: the question the widget asks, in this language. Beside a script that SQL cannot say
 *  it is the last question that was asked otherwise. */
export function writtenAs(ds: DataSource | null | undefined, language: Language): string {
  if (language === "sql") return isOwnScript(ds) ? ds!.generatedSql ?? "" : sqlOf(ds);
  return ds?.mode === "script" ? ds.script ?? "" : scriptOf(sqlOf(ds));
}

/** What stands in the editor now. */
export function editorText(ds: DataSource | null | undefined, language: Language): string {
  return ds?.draft?.language === language ? ds.draft.text : writtenAs(ds, language);
}

/** The person types: nothing of the question changes until it has run. */
export function typed(ds: DataSource | null, language: Language, text: string): DataSource {
  const { draft, ...rest } = ds ?? { mode: language };
  // Half a query in the other language is not thrown away by a word in this one.
  const kept = draft && draft.language !== language ? { kept: draft } : {};
  return text === writtenAs(ds, language) ? { ...rest, ...kept } : { ...rest, ...kept, draft: { language, text } };
}

/** The text Run has to try: what was typed, or the question of before beside a script. null: it is the question of the widget already. */
export function toRun(ds: DataSource | null | undefined, language: Language): string | null {
  const text = editorText(ds, language);
  const isNew = ds?.draft?.language === language || (language === "sql" && isOwnScript(ds));
  return isNew && text.trim() ? text : null;
}

/** True when leaving the editor runs it: SQL only reads, and so does a script that only runs a query. Another script may do anything:
 *  it runs when the person says so. */
export const runsByItself = (language: Language, text: string): boolean => language === "sql" || sqlOfScript(text) !== null;

/** The question once this text has worked. SQL in the very words the clicks write is a question by clicks; any other stays as it was
 *  written. The last question by clicks is remembered: it is the way back from SQL that clicks cannot say. */
export function withText(ds: DataSource | null, language: Language, text: string, ctx: Context, answered?: string[]): DataSource {
  const { draft: _, kept, ...others } = ds ?? {};
  const rest = kept && !sameText(kept.text, text) ? { ...others, kept } : others;
  // Word for word the last question by clicks: it is that question again, a cube too.
  const clicks = ds?.visualQuery && ds.generatedSql ? { visualQuery: ds.visualQuery, generatedSql: ds.generatedSql } : null;
  if (clicks && sameText(text, language === "sql" ? clicks.generatedSql : scriptOf(clicks.generatedSql))) return byClicks(rest, clicks);
  if (language === "script") return { ...rest, mode: "script", script: text, sql: undefined };
  const reading = ctx.listsValues ? null : readSql(text, { ...ctx, before: clicksBefore(ds), answered });
  if (reading?.reads && reading.sameText) return byClicks(rest, { visualQuery: reading.query, generatedSql: text });
  return { ...rest, mode: "sql", sql: text, script: undefined };
}

const byClicks = (rest: Partial<DataSource>, asked: Pick<DataSource, "visualQuery" | "generatedSql">): DataSource =>
  ({ ...rest, ...asked, mode: "visual", sql: undefined, script: undefined });

/** The last question by clicks, where it says something about SQL: a cube is asked in the names of its fields. */
const clicksBefore = (ds: DataSource | null | undefined): VisualQuery | null =>
  (ds?.visualQuery && ds.visualQuery.kind !== "cube" ? ds.visualQuery : null);

/** What a widget asks, in clicks, where clicks would get the very same answer: SQL that does is drawn like that question. One whose
 *  values come back another way (`notes`) is known by its rows: some databases count the days of the week from 1. `answered`: the names
 *  of the columns of its answer. */
export function askedInClicks(ds: DataSource | null | undefined, answered: string[] | undefined, ctx: Context): VisualQuery | undefined {
  if (!ds || ds.mode === "visual") return ds?.visualQuery;
  const sql = sqlOf(ds);
  if (!sql.trim() || ctx.listsValues) return undefined;
  const reading = readSql(sql, { ...ctx, before: clicksBefore(ds), answered });
  return reading.reads && reading.notes.length === 0 ? reading.query : undefined;
}

/** What the Visual side shows for the question the widget asks. `columns`: the ones its answer has. */
export function visualSideOf(ds: DataSource | null | undefined, columns: ColumnSchema[] | null | undefined, ctx: Context): VisualSide {
  if (!ds) return { kind: "nothing" };
  if (ds.mode === "visual") return ds.visualQuery ? { kind: "question", query: ds.visualQuery, notes: [] } : { kind: "nothing" };
  const sql = sqlOf(ds);
  if (!sql.trim()) return { kind: ds.mode === "script" && ds.script?.trim() ? "script" : "nothing" };
  if (ctx.listsValues) return { kind: "unread", why: "it lists the values in its own way" };
  const reading = readSql(sql, { ...ctx, before: clicksBefore(ds), answered: columns?.map((c) => c.columnName) });
  if (reading.reads === true) return { kind: "question", query: reading.query, notes: reading.notes };
  const { why, ask } = reading;
  return columns?.length ? { kind: "answer", query: answerOf(sql, columns, ctx.connectionType), why, ask } : { kind: "unread", why, ask };
}

/** The rows of this SQL, asked like the rows of a table, and in the order it puts them in. */
function answerOf(sql: string, columns: ColumnSchema[], connectionType?: string | null): VisualQuery {
  const named = (name: string) => columns.find((c) => c.columnName.toLowerCase() === name.toLowerCase())?.columnName;
  const sort: VisualQuery["sort"] = asRowsOf(sql, dialectFor(connectionType)).order
    .flatMap(({ column, down }) => { const own = named(column); return own ? [{ column: own, direction: down ? "DESC" : "ASC" }] : []; });
  return { table: ANSWER_TABLE, from: { sql, columns }, filters: [], summarize: [], groupBy: [], sort };
}

/** The question as a person changed it by clicks: it is asked by clicks from now on, and what they wrote before is kept. */
export function changedByClicks(ds: DataSource | null, visualQuery: VisualQuery, generatedSql: string): DataSource {
  const { draft, kept, ...rest } = ds ?? {};
  const own = draft ?? ownWords(ds) ?? kept;
  return byClicks({ ...rest, ...(own ? { kept: own } : {}) }, { visualQuery, generatedSql });
}

/** What the question says in a person's own words. */
const ownWords = (ds: DataSource | null): DataSource["kept"] | undefined => (
  ds?.mode === "sql" && ds.sql?.trim() ? { language: "sql", text: ds.sql }
    : ds?.mode === "script" && ds.script?.trim() ? { language: "script", text: ds.script } : undefined);

/** True when a question by clicks waits behind what the person wrote. */
export const hasClicksBefore = (ds: DataSource | null | undefined): boolean =>
  ds !== null && ds !== undefined && ds.mode !== "visual" && Boolean(ds.visualQuery && (ds.visualQuery.table || ds.visualQuery.cubeId));

/** The tables the question reads, by their key (`tableKey`): what a slicer on one of them has to do with this widget. */
export function tablesOf(ds: DataSource | null | undefined, schema: SchemaInfo | null | undefined, connectionType?: string | null): string[] {
  const query = ds?.mode === "visual" ? ds.visualQuery : undefined;
  if (query?.table && !query.from && query.kind !== "cube") return [tableKey(query.table, query.tableSchema)];
  const sql = query?.from ? query.from.sql : sqlOf(ds);
  if (!sql || !schema) return [];
  const named = (name: string) => schema.tables.find((t) => t.tableName.toLowerCase() === name.toLowerCase())?.tableName ?? name;
  const inSchema = (name?: string) => name && (schema.tables.find((t) => t.schemaName?.toLowerCase() === name.toLowerCase())?.schemaName ?? name);
  const keys = tablesRead(sql, dialectFor(connectionType))
    .map((ref) => findTable(schema, asTableRef(named(ref.name), inSchema(ref.schema))))
    .filter((t) => t !== undefined).map((t) => { const ref = refForTable(t, schema); return tableKey(ref.name, ref.schema); });
  return [...new Set(keys)];
}

/** The tables these widgets read, by their key: the one most of them read comes first. */
export function tablesInUse(widgets: { dataSource?: DataSource | null }[], schema: SchemaInfo | null | undefined, connectionType?: string | null): string[] {
  const reads = new Map<string, number>();
  widgets.flatMap((w) => tablesOf(w.dataSource, schema, connectionType)).forEach((table) => reads.set(table, (reads.get(table) ?? 0) + 1));
  return [...reads.keys()].sort((a, b) => reads.get(b)! - reads.get(a)!);
}
