// The links between tables that nothing in the database says and that a person told: ShipVia is a shipper. A told link is kept beside the
// connection, and then it is there for every canvas on it. Who may not change the connection has it in the canvas they work on.
//
// They are read together with the tables (`use-connection-schema.ts`), and are one of the rules by which links are found (`linked-tables.ts`).
import { fetchToldLinks, getConnectionType, keepToldLinks } from "@/lib/rb-api";
import { useCanvasStore, type CanvasState, type DashboardSettings } from "@/lib/stores/canvas-store";
import { withDashboard } from "./dashboard-settings";
import type { Link } from "./linked-columns";
import { isItsKey, isLedTo, isOwnKeyOf, kindOf, type LinkRules, type ToldLink } from "./linked-tables";
import { whyNot } from "./link-proof";
import { stemOf, tableWords } from "./link-names";
import { wordsOf } from "./number-format";
import { normalizeType } from "./smart-defaults/classification";
import { dialectFor, keysAreUnique, type TableRef } from "./sql-dialects";
import { refForTable, tableKey } from "./table-ref";
import type { ColumnSchema, SchemaInfo, TableSchema } from "./types";

/* ---- what is kept ---- */

const areNames = (of: unknown): of is string[] => Array.isArray(of) && of.length > 0 && of.every((name) => typeof name === "string" && name !== "");
const isTold = (one: unknown): one is ToldLink => {
  const { table, tableSchema, link } = (one ?? {}) as Partial<ToldLink>;
  const isRef = (name: unknown, schema: unknown) => typeof name === "string" && name !== "" && (schema === undefined || typeof schema === "string");
  return isRef(table, tableSchema) && !!link && isRef(link.table, link.tableSchema) && areNames(link.from) && areNames(link.key) && link.from.length === link.key.length;
};

/** The links in a text that was kept. What is no link in it is left out: the file stands on a disk, where people can write in it. */
export function linksIn(text: string): ToldLink[] {
  try {
    const all: unknown = JSON.parse(text);
    return Array.isArray(all) ? all.filter(isTold) : [];
  } catch {
    return [];
  }
}

/** Of one table each column leads to one other: told anew, the link before goes. */
const isOfTheSame = (a: ToldLink, b: ToldLink) => tableKey(a.table, a.tableSchema) === tableKey(b.table, b.tableSchema) && a.link.from.join() === b.link.from.join();
export const withTold = (links: readonly ToldLink[], told: ToldLink): ToldLink[] => [...withoutTold(links, told), told];
export const withoutTold = (links: readonly ToldLink[], told: ToldLink): ToldLink[] => links.filter((one) => !isOfTheSame(one, told));

/** By what the tables of this canvas are linked: what its database promises, and what people told. What this canvas says comes first. */
export const linkRulesOf = ({ schema, dashboardSettings }: Pick<CanvasState, "schema" | "dashboardSettings">, connectionType: string | null): LinkRules => ({
  keysAreUnique: keysAreUnique(dialectFor(connectionType)), told: [...(dashboardSettings.links ?? []), ...(schema?.links ?? [])],
});

/** The links that people told of this table. */
export const toldOf = (table: TableRef, links: readonly ToldLink[]): ToldLink[] => links.filter((one) => tableKey(one.table, one.tableSchema) === tableKey(table));

/* ---- telling one: which column of this table, then which of another one ---- */

/** The columns of a table that a person can say a link of, the likely ones first: called like a key, then whole numbers, then text. The number of the
 *  row itself comes late, and last what leads somewhere already (`to`): a link that was guessed wrong is put right by telling another. */
export function columnsToTell(table: TableSchema, links: readonly Link[], rules: LinkRules): { column: ColumnSchema; to?: string }[] {
  const rankOf = (c: ColumnSchema): number => {
    const kind = kindOf(c);
    if (isOwnKeyOf(table, c.columnName, rules) || !["number", "string"].includes(kind)) return 4;
    if (stemOf(wordsOf(c.columnName)) !== null) return 0;
    return kind === "string" ? 2 : isFraction(c) ? 3 : 1;
  };
  return table.columns.map((column) => {
    const to = links.find((link) => link.from.length === 1 && link.from[0] === column.columnName);
    return { column, ...(to ? { to: to.table } : {}), rank: to ? 5 : rankOf(column) };
  }).sort((a, b) => a.rank - b.rank).map(({ rank: _rank, ...one }) => one);
}
const isFraction = (c: ColumnSchema) => /^(DOUBLE|FLOAT|REAL|DECIMAL|NUMERIC|MONEY)/.test(normalizeType(c.typeName));

/** A column that a link can lead to. */
export interface Target { id: string; table: TableSchema; ref: TableRef; column: ColumnSchema }

/** Where a column can lead: of each table the one that says which row it is, the tables beside this one and the likely ones first. A search finds every column of them. */
export function targetsOf(column: ColumnSchema, table: TableSchema, schema: SchemaInfo, search = ""): Target[] {
  const words = search.toLowerCase().split(/[\s.,:›>]+/).filter(Boolean), kind = kindOf(column);
  const said = wordsOf(column.columnName).filter((word) => word.length > 2);
  const all = schema.tables.flatMap((t) => {
    const ref = refForTable(t, schema), others = t === table ? t.columns.filter((c) => c.columnName !== column.columnName) : t.columns;
    const called = others.filter((c) => c.columnName.toLowerCase() === column.columnName.toLowerCase() || isLedTo(t, c));
    const inSight = t.primaryKeyColumns.length === 1 && others.some((c) => c.columnName === t.primaryKeyColumns[0]) ? others.filter((c) => c.columnName === t.primaryKeyColumns[0]) : called.slice(0, 1);
    const columns = words.length > 0 ? others.filter((c) => words.every((w) => c.columnName.toLowerCase().includes(w) || t.tableName.toLowerCase().includes(w))) : inSight;
    const isNear = (t.schemaName ?? null) === (table.schemaName ?? null);
    const isLikely = tableWords(t.tableName).some((word) => said.some((one) => word.startsWith(one) || one.startsWith(word)));
    return columns.map((c) => ({ id: `${tableKey(ref)}.${c.columnName}`, table: t, ref, column: c, rank: (kindOf(c) === kind ? 0 : 8) + (isNear ? 0 : 4) + (isLikely ? 0 : 2) + (inSight.includes(c) ? 0 : 1) }));
  });
  return all.sort((a, b) => a.rank - b.rank).map(({ rank: _rank, ...target }) => target);
}

export const linkTo = (column: ColumnSchema, table: TableSchema, schema: SchemaInfo, { ref, column: key }: Target): ToldLink => {
  const own = refForTable(table, schema);
  return {
    table: own.name, ...(own.schema ? { tableSchema: own.schema } : {}),
    link: { from: [column.columnName], table: ref.name, ...(ref.schema ? { tableSchema: ref.schema } : {}), key: [key.columnName] },
  };
};

const KINDS: Record<string, string> = { number: "a number", string: "text", date: "a date", time: "a time of the day", boolean: "yes or no" };

/** Why this column cannot lead there; nothing when it can. The database is asked where no key promises that each value is there once. */
export async function whyNoLink(connectionId: string, column: ColumnSchema, from: TableSchema, target: Target, rules: LinkRules): Promise<string> {
  const { table, column: key } = target;
  if (kindOf(column) !== kindOf(key)) return `${column.columnName} is ${KINDS[kindOf(column)]}, but ${key.columnName} of ${table.tableName} is ${KINDS[kindOf(key)]}: no value is in both.`;
  const link: Link = { from: [column.columnName], table: target.ref.name, ...(target.ref.schema ? { tableSchema: target.ref.schema } : {}), key: [key.columnName] };
  return whyNot(connectionId, { toAsk: isItsKey(table, link.key, rules) ? [] : [link] }, from.tableName);
}

/* ---- the clicks ---- */

/** Changes what is kept beside a connection, as it is there by now: somebody else may have told a link meanwhile. False when it cannot be. */
async function keep(connectionId: string, change: (links: ToldLink[]) => ToldLink[]): Promise<boolean> {
  try {
    const links = change(linksIn(await fetchToldLinks(connectionId)));
    await keepToldLinks(connectionId, links.length > 0 ? JSON.stringify(links) : "");
    const { schema, setSchema } = useCanvasStore.getState();
    if (schema?.connectionId === connectionId) setSchema(connectionId, schema.info, links);
    return true;
  } catch {
    return false; // not theirs to change, or the server is away
  }
}

const sayHere = (change: (links: readonly ToldLink[]) => ToldLink[]) => {
  const { dashboardSettings, setDashboardSettings } = useCanvasStore.getState(), links = change(dashboardSettings.links ?? []);
  setDashboardSettings(withDashboard(dashboardSettings, { links: links.length > 0 ? links : undefined }));
};
const isHere = (told: ToldLink) => (useCanvasStore.getState().dashboardSettings.links ?? []).some((one) => isOfTheSame(one, told));

/** Keeps a link that a person told: beside the connection, or else in this canvas. Says where. */
export async function tellLink(connectionId: string, told: ToldLink): Promise<"connection" | "canvas"> {
  const isKept = await keep(connectionId, (links) => withTold(links, told));
  if (!isKept) sayHere((links) => withTold(links, told));
  else if (isHere(told)) sayHere((links) => withoutTold(links, told));
  return isKept ? "connection" : "canvas";
}

/** Takes a told link back. A question that uses it keeps its own way there. False when it is kept where this person changes nothing. */
export async function takeBack(connectionId: string, told: ToldLink): Promise<boolean> {
  if (!isHere(told)) return keep(connectionId, (links) => withoutTold(links, told));
  sayHere((links) => withoutTold(links, told));
  return true;
}
