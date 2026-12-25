// Which other tables a table is linked with, so that their columns can stand beside its own: an order has one customer, and the customer one city.
//
// Only towards "one". From an order to its customer, never from a customer to all their orders: then a link adds columns to a row and never
// rows to the table, and no number is counted twice. A link comes from what the database declares, else from the names, by these rules, and
// the first that answers decides:
//   1. a foreign key, also when the names differ (`ShipVia` to `Shippers`), or a link that a person told;
//   2. a column called as the key of exactly one other table (`customer_id`);
//   3. several tables have that key: the one of the same family (`shop_orders` to `shop_customers`, not to `erp_customers`);
//   4. no key to go by (a view, a database that promises nothing by its keys): the table whose name fits the column. The database has to say
//      first that no value is there twice (`mustAsk`);
//   5. a column that ends with such a key and says a role before it (`owner_employee_id`);
//   6. else nothing. A link that is not there can be told by a person; a wrong one is worse than none.
//
// Pure: no React, no store, no request. How a linked column is written in SQL is in `linked-columns.ts`.
import type { ColumnSchema, SchemaInfo, TableSchema } from "./types";
import { BARE, endsWith, ID_WORDS, isSame, shortNames, singular, stemOf, TABLE_KINDS, tableWords, titleOfWay } from "./link-names";
import type { Link } from "./linked-columns";
import { wordsOf } from "./number-format";
import { normalizeType } from "./smart-defaults/classification";
import { columnClassOf } from "./sql-builder";
import { findTable, refForTable, tableKey } from "./table-ref";

export interface FoundLink {
  link: Link;
  table: TableSchema;
  /** Nobody promises that the key is there only once: ask the database before it is used. */
  mustAsk: boolean;
}

/** A link that a person told, from which table. */
export interface ToldLink { table: string; tableSchema?: string; link: Link }

export interface LinkRules {
  /** What the database calls a primary key has no value twice (`keysAreUnique` in `sql-dialects.ts`). */
  keysAreUnique: boolean;
  told?: readonly ToldLink[];
}

/** A table, and the links that lead to it. */
export interface Way {
  links: Link[];
  table: TableSchema;
  /** The shortest name no nearer table has: `customer`, `city`, `customer_city`. */
  name: string;
  /** The whole way in words: "Customer › City". */
  title: string;
  /** The links on it whose key nobody promises to be there only once: ask the database before the way is used. */
  toAsk: Link[];
}

/** Those of the links a question goes by whose key nobody promises to be there only once. */
export const unpromised = (links: readonly Link[], schema: SchemaInfo, rules: LinkRules): Link[] => links.filter((link) => {
  const table = findTable(schema, { schema: link.tableSchema, name: link.table });
  return table !== undefined && !isItsKey(table, link.key, rules);
});

/** How well the name of a table fits what a key stands for: the words it has more, 0 for the very same. -1: it does not. */
const extraWords = (table: TableSchema, stem: readonly string[]): number => {
  const words = tableWords(table.tableName);
  return endsWith(words, stem) ? words.length - stem.length : -1;
};

/* ---- the rules ---- */

/** Number, text, date, time or yes and no: only two of the same kind can be the same value. */
export const kindOf = (column: ColumnSchema) => {
  const kind = columnClassOf({ ...column, typeName: normalizeType(column.typeName) });
  return kind === "timestamp" ? "date" : kind;
};
const columnNamed = (table: TableSchema, name: string | undefined) =>
  (name === undefined ? undefined : table.columns.find((c) => c.columnName === name) ?? table.columns.find((c) => c.columnName.toLowerCase() === name.toLowerCase()));

/** Of several tables that have the key, the one that is meant: of the same family, then the one that is called like it. */
function meant<T extends { table: TableSchema }>(found: T[], from: TableSchema, stem: readonly string[] | null): T | undefined {
  if (found.length < 2) return found[0];
  const familyOf = (t: TableSchema) => { const words = wordsOf(t.tableName); return words.length > 1 && !TABLE_KINDS.has(words[0]) ? words[0] : null; };
  const family = familyOf(from), own = family ? found.filter((f) => familyOf(f.table) === family) : [];
  if (own.length === 1) return own[0];
  const among = own.length > 0 ? own : found;
  const fits = stem ? among.map((f) => ({ f, extra: extraWords(f.table, stem) })).filter(({ extra }) => extra >= 0).sort((a, b) => a.extra - b.extra) : [];
  return fits.length > 0 && fits[0].extra !== fits[1]?.extra ? fits[0].f : undefined;
}

/** Whether the database promises that each value of these columns is there once. */
export const isItsKey = ({ primaryKeyColumns }: TableSchema, key: readonly string[], { keysAreUnique }: LinkRules): boolean =>
  keysAreUnique && primaryKeyColumns.length > 0 && primaryKeyColumns.every((c) => key.includes(c));

/** The foreign keys of a table, each with all of its columns. What the database told of only in part is left out. */
function declared(table: TableSchema, schema: SchemaInfo, rules: LinkRules): FoundLink[] {
  const keys = new Map<string, NonNullable<TableSchema["foreignKeys"]>>();
  for (const fk of table.foreignKeys ?? []) {
    const name = fk.fkName || `${fk.pkTableSchema ?? ""}.${fk.pkTableName}`;
    // Two keys without a name to the same table, of one column each: two links.
    const id = !fk.fkName && (fk.keySeq ?? 1) === 1 ? `${name}/${fk.fkColumnName}` : name;
    keys.set(id, [...(keys.get(id) ?? []), fk]);
  }
  return [...keys.values()].flatMap((columns) => {
    const rows = [...columns].sort((a, b) => (a.keySeq ?? 1) - (b.keySeq ?? 1));
    const target = rows[0].pkTableName && findTable(schema, { schema: rows[0].pkTableSchema ?? table.schemaName ?? undefined, name: rows[0].pkTableName });
    const isWhole = rows.every((fk, i) => (fk.keySeq ?? 1) === i + 1);
    const from = rows.map((fk) => columnNamed(table, fk.fkColumnName)?.columnName), key = target ? rows.map((fk) => columnNamed(target, fk.pkColumnName)?.columnName) : [];
    if (!target || !isWhole || from.includes(undefined) || key.includes(undefined)) return [];
    return [found(from as string[], target, key as string[], schema, !isItsKey(target, key as string[], rules))];
  });
}

const found = (from: string[], table: TableSchema, key: string[], schema: SchemaInfo, mustAsk: boolean): FoundLink => {
  const { schema: tableSchema, name } = refForTable(table, schema);
  return { link: { from, table: name, ...(tableSchema ? { tableSchema } : {}), key }, table, mustAsk };
};

/** The tables of a schema by the words of their key, and by the last word of their name: a database can have thousands, and each column of
 *  each table on the way asks for its own. */
interface Index { byKey: Map<string, TableSchema[]>; byName: Map<string, TableSchema[]> }
const INDEXES = new WeakMap<SchemaInfo, Index>();
function indexOf(schema: SchemaInfo): Index {
  const before = INDEXES.get(schema);
  if (before) return before;
  const index: Index = { byKey: new Map(), byName: new Map() };
  const put = (map: Map<string, TableSchema[]>, word: string, table: TableSchema) => { const there = map.get(word); if (there) there.push(table); else map.set(word, [table]); };
  for (const table of schema.tables) {
    if (table.primaryKeyColumns.length === 1) put(index.byKey, wordsOf(table.primaryKeyColumns[0]).join(" "), table);
    put(index.byName, tableWords(table.tableName).at(-1) ?? "", table);
  }
  INDEXES.set(schema, index);
  return index;
}

/** The table a column leads to by its name, and by which key. */
function byName(column: ColumnSchema, table: TableSchema, schema: SchemaInfo, { keysAreUnique }: LinkRules): FoundLink | undefined {
  const words = wordsOf(column.columnName);
  const { byKey, byName: byTableName } = indexOf(schema);
  const ownKeys = keysAreUnique ? table.primaryKeyColumns : [];
  // Its own key says who it is, and not whom it belongs to.
  if (ownKeys.length === 1 && ownKeys[0] === column.columnName) return undefined;
  for (let role = 0; role < words.length; role++) {
    const said = words.slice(role), stem = stemOf(said);
    if ((role > 0 && (!stem || said.length < 2)) || (said.length === 1 && BARE.has(said[0]))) break;
    const isKind = (c: ColumnSchema | undefined): c is ColumnSchema => !!c && c !== column && kindOf(c) === kindOf(column);
    const named = new Set([...(byKey.get(said.join(" ")) ?? []), ...(stem ? byTableName.get(stem[stem.length - 1]) ?? [] : [])]);
    const near = [...named].filter((t) => (t.schemaName ?? null) === (table.schemaName ?? null) && (role > 0 || t !== table));
    const candidates = near.flatMap((t) => {
      const key = keysAreUnique && t.primaryKeyColumns.length === 1 ? columnNamed(t, t.primaryKeyColumns[0]) : undefined;
      if (isKind(key) && isSame(wordsOf(key.columnName), said)) return [{ table: t, key, mustAsk: false }];
      const fits = !!stem && extraWords(t, stem) >= 0;
      // `customer_id` for the `id` of the customers: the way many databases are written.
      if (fits && isKind(key) && isSame(wordsOf(key.columnName), said.slice(-1))) return [{ table: t, key, mustAsk: false }];
      if (!fits || (keysAreUnique && t.primaryKeyColumns.length > 0)) return [];
      const same = t.columns.find((c) => isSame(wordsOf(c.columnName), said)), bare = t.columns.find((c) => said.length > 1 && isSame(wordsOf(c.columnName), said.slice(-1)));
      // Both there: nobody can tell which of the two is meant.
      return same && bare ? [] : isKind(same ?? bare) ? [{ table: t, key: (same ?? bare)!, mustAsk: true }] : [];
    });
    if (role === 0 && !ownKeys.length && stem && isOwnKey(table, column, stem)) return undefined;
    if (candidates.length === 0) continue;
    const keyed = candidates.filter((c) => !c.mustAsk);
    const one = meant(keyed.length > 0 ? keyed : candidates, table, stem);
    return one && found([column.columnName], one.table, [one.key.columnName], schema, one.mustAsk);
  }
  return undefined;
}

/** Where no key is declared, a table's own is the column that is called like it: `customer_id` in `shop_customers`. Not `TerritoryID` in
 *  `EmployeeTerritories`, which has the `EmployeeID` beside it: that table only ties the two together. */
function isOwnKey(table: TableSchema, column: ColumnSchema, stem: readonly string[]): boolean {
  const extra = extraWords(table, stem), before = tableWords(table.tableName).slice(0, extra);
  return extra === 0 || (extra > 0 && !table.columns.some((c) => c !== column && isSame(stemOf(wordsOf(c.columnName)) ?? [], [...before.slice(0, -1), singular(before[before.length - 1])])));
}

/** Whether a column looks like the one that says which row of this table is meant: its name says so. */
export const isLedTo = (table: TableSchema, column: ColumnSchema): boolean => {
  const words = wordsOf(column.columnName), stem = stemOf(words);
  return stem ? isOwnKey(table, column, stem) : words.length === 1 && ID_WORDS.has(words[0]);
};

/** Whether this column says which row of its own table is meant. */
export const isOwnKeyOf = (table: TableSchema, column: string, { keysAreUnique }: LinkRules): boolean => {
  const { primaryKeyColumns: key } = table, one = columnNamed(table, column);
  return keysAreUnique && key.length > 0 ? key.length === 1 && key[0] === column : one !== undefined && isLedTo(table, one);
};

/** The links of a table, in the order of its columns. */
export function linksOf(table: TableSchema, schema: SchemaInfo, rules: LinkRules): FoundLink[] {
  const own = tableKey(refForTable(table, schema));
  const told = (rules.told ?? []).filter((t) => tableKey(t.table, t.tableSchema) === own).flatMap(({ link }) => {
    const target = findTable(schema, { schema: link.tableSchema, name: link.table });
    const isThere = target && link.from.every((c) => columnNamed(table, c)) && link.key.every((c) => columnNamed(target, c));
    // The database said it when the link was told. It can have the value twice by now.
    return isThere ? [{ link, table: target, mustAsk: !isItsKey(target, link.key, rules) }] : [];
  });
  const known = [...declared(table, schema, rules)];
  for (const one of told) if (!known.some((k) => k.link.from.join() === one.link.from.join())) known.push(one);
  const taken = new Set(known.filter(({ link }) => link.from.length === 1).map(({ link }) => link.from[0]));
  const named = table.columns.filter((c) => !taken.has(c.columnName)).flatMap((c) => byName(c, table, schema, rules) ?? []);
  const place = ({ link }: FoundLink) => table.columns.findIndex((c) => c.columnName === link.from[0]);
  return [...known, ...named].sort((a, b) => place(a) - place(b));
}

/** The tables a table is linked with, near ones first, each with the way to it. No way passes the same table twice, or it would never end;
 *  only from a row to another of the same table it goes once, as from an employee to the manager. */
export function waysFrom(table: TableSchema, schema: SchemaInfo, rules: LinkRules, most = 3): Way[] {
  const known = new Map<TableSchema, FoundLink[]>();
  const linksFrom = (t: TableSchema) => { if (!known.has(t)) known.set(t, linksOf(t, schema, rules)); return known.get(t)!; };
  const ways: Omit<Way, "name">[] = [];
  let ends: { links: Link[]; passed: TableSchema[]; toAsk: Link[] }[] = [{ links: [], passed: [table], toAsk: [] }];
  for (let far = 0; far < most && ends.length > 0; far++) {
    ends = ends.flatMap(({ links, passed, toAsk }) => {
      const last = passed[passed.length - 1], isBack = passed[passed.length - 2] === last;
      return linksFrom(last).filter((l) => (l.table === last ? !isBack : !passed.includes(l.table)))
        .map((l) => ({ links: [...links, l.link], passed: [...passed, l.table], toAsk: l.mustAsk ? [...toAsk, l.link] : toAsk }));
    });
    ways.push(...ends.map(({ links, passed, toAsk }) => ({ links, table: passed[passed.length - 1], title: titleOfWay(links), toAsk })));
  }
  const names = shortNames(ways.map((w) => w.links));
  return ways.map((w, i) => ({ ...w, name: names[i] }));
}
