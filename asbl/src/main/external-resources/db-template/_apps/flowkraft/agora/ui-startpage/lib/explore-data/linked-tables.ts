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
import { nameForReader } from "./column-titles";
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
  mustAsk: boolean;
}

/* ---- words ---- */

const ID_WORDS = new Set(["id", "key", "code", "no", "nr", "num", "number", "uuid", "guid", "sk"]);
/** Words that say nothing alone: the `code` of a product is not the `code` of a currency. */
const BARE = new Set([...ID_WORDS, "name", "title", "label", "type", "status", "value", "date", "day", "month", "quarter", "year", "time", "line", "position", "seq"]);
/** What a warehouse writes in front of a table's name. */
const TABLE_KINDS = new Set(["dim", "fact", "fct", "tbl", "vw", "stg", "t", "v"]);

/** "cities" is "city": what one row of a table is called. */
function singular(word: string): string {
  if (/[^aeiou]ies$/.test(word)) return `${word.slice(0, -3)}y`;
  if (/(ss|x|ch|sh|[^aeo]us)es$/.test(word)) return word.slice(0, -2);
  return /[^sui]s$/.test(word) ? word.slice(0, -1) : word;
}

const isSame = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((word, i) => word === b[i]);
const endsWith = (words: readonly string[], tail: readonly string[]) => words.length >= tail.length && isSame(words.slice(words.length - tail.length), tail);

const tableWords = (table: string): string[] => {
  const words = wordsOf(table);
  const own = words.length > 1 && TABLE_KINDS.has(words[0]) ? words.slice(1) : words;
  return [...own.slice(0, -1), singular(own[own.length - 1] ?? "")];
};

/** What a key stands for: `customer` for `customer_id`, also where the database wrote it in one word. Nothing for a column that is no key. */
function stemOf(words: readonly string[]): string[] | null {
  const last = words[words.length - 1];
  if (words.length > 1) return ID_WORDS.has(last) ? [...words.slice(0, -2), singular(words[words.length - 2])] : null;
  const [, stem] = /^(.{3,})(?:id|key|code)$/.exec(last ?? "") ?? [];
  return stem ? [singular(stem)] : null;
}

/** How well the name of a table fits what a key stands for: the words it has more, 0 for the very same. -1: it does not. */
const extraWords = (table: TableSchema, stem: readonly string[]): number => {
  const words = tableWords(table.tableName);
  return endsWith(words, stem) ? words.length - stem.length : -1;
};

/* ---- the rules ---- */

const kindOf = (column: ColumnSchema) => {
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

/** The foreign keys of a table, each with all of its columns. What the database told of only in part is left out. */
function declared(table: TableSchema, schema: SchemaInfo, { keysAreUnique }: LinkRules): FoundLink[] {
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
    const isItsKey = keysAreUnique && target.primaryKeyColumns.length === key.length && target.primaryKeyColumns.every((c) => key.includes(c));
    return [found(from as string[], target, key as string[], schema, !isItsKey)];
  });
}

const found = (from: string[], table: TableSchema, key: string[], schema: SchemaInfo, mustAsk: boolean): FoundLink => {
  const { schema: tableSchema, name } = refForTable(table, schema);
  return { link: { from, table: name, ...(tableSchema ? { tableSchema } : {}), key }, table, mustAsk };
};

/** The table a column leads to by its name, and by which key. */
function byName(column: ColumnSchema, table: TableSchema, schema: SchemaInfo, { keysAreUnique }: LinkRules): FoundLink | undefined {
  const words = wordsOf(column.columnName);
  const near = schema.tables.filter((t) => (t.schemaName ?? null) === (table.schemaName ?? null));
  const ownKeys = keysAreUnique ? table.primaryKeyColumns : [];
  // Its own key says who it is, and not whom it belongs to.
  if (ownKeys.length === 1 && ownKeys[0] === column.columnName) return undefined;
  for (let role = 0; role < words.length; role++) {
    const said = words.slice(role), stem = stemOf(said);
    if ((role > 0 && (!stem || said.length < 2)) || (said.length === 1 && BARE.has(said[0]))) break;
    const isKind = (c: ColumnSchema | undefined): c is ColumnSchema => !!c && c !== column && kindOf(c) === kindOf(column);
    const candidates = near.filter((t) => role > 0 || t !== table).flatMap((t) => {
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

/** The links of a table, in the order of its columns. */
export function linksOf(table: TableSchema, schema: SchemaInfo, rules: LinkRules): FoundLink[] {
  const own = tableKey(refForTable(table, schema));
  const told = (rules.told ?? []).filter((t) => tableKey(t.table, t.tableSchema) === own).flatMap(({ link }) => {
    const target = findTable(schema, { schema: link.tableSchema, name: link.table });
    const isThere = target && link.from.every((c) => columnNamed(table, c)) && link.key.every((c) => columnNamed(target, c));
    return isThere ? [{ link, table: target, mustAsk: false }] : [];
  });
  const known = [...declared(table, schema, rules)];
  for (const one of told) if (!known.some((k) => k.link.from.join() === one.link.from.join())) known.push(one);
  const taken = new Set(known.filter(({ link }) => link.from.length === 1).map(({ link }) => link.from[0]));
  const named = table.columns.filter((c) => !taken.has(c.columnName)).flatMap((c) => byName(c, table, schema, rules) ?? []);
  const place = ({ link }: FoundLink) => table.columns.findIndex((c) => c.columnName === link.from[0]);
  return [...known, ...named].sort((a, b) => place(a) - place(b));
}

/* ---- what a link is called ---- */

/** What a link is called: `customer` for `customer_id`, `owner_employee` for the owner of a deal, `shipper` for `ShipVia`. */
export function nameOfLink({ from, table }: Link): string {
  const whole = tableWords(table), one = whole[whole.length - 1];
  if (from.length > 1) return whole.join("_");
  const all = wordsOf(from[0]), said = all[0] === "fk" ? all.slice(1) : all;
  const isKey = said.length > 1 && (ID_WORDS.has(said[said.length - 1]) || said[said.length - 1] === "fk");
  const role = isKey ? said.slice(0, -1) : (said.length === 1 && stemOf(said)) || said;
  const isShort = role[0] !== undefined && role[0].length > 2 && one.startsWith(role[0]) && (role.length === 1 || (!isKey && role[0] !== one));
  return isShort || role.length === 0 || (role.length === 1 && BARE.has(role[0])) ? one : role.join("_");
}

/** The tables a table is linked with, near ones first, each with the way to it. No way passes the same table twice, or it would never end;
 *  only from a row to another of the same table it goes once, as from an employee to the manager. */
export function waysFrom(table: TableSchema, schema: SchemaInfo, rules: LinkRules, most = 3): Way[] {
  const known = new Map<TableSchema, FoundLink[]>();
  const linksFrom = (t: TableSchema) => { if (!known.has(t)) known.set(t, linksOf(t, schema, rules)); return known.get(t)!; };
  const ways: Way[] = [], taken = new Set<string>();
  let ends: { links: Link[]; passed: TableSchema[]; mustAsk: boolean }[] = [{ links: [], passed: [table], mustAsk: false }];
  for (let far = 0; far < most && ends.length > 0; far++) {
    ends = ends.flatMap(({ links, passed, mustAsk }) => {
      const last = passed[passed.length - 1], isBack = passed[passed.length - 2] === last;
      return linksFrom(last).filter((l) => (l.table === last ? !isBack : !passed.includes(l.table)))
        .map((l) => ({ links: [...links, l.link], passed: [...passed, l.table], mustAsk: mustAsk || l.mustAsk }));
    });
    for (const { links, passed, mustAsk } of ends) {
      const names = links.map(nameOfLink);
      let name = names[names.length - 1];
      for (let i = names.length - 2; taken.has(name) && i >= 0; i--) name = `${names[i]}_${name}`;
      for (let n = 2, plain = name; taken.has(name); n++) name = `${plain}_${n}`;
      taken.add(name);
      ways.push({ links, table: passed[passed.length - 1], name, title: names.map(nameForReader).join(" › "), mustAsk });
    }
  }
  return ways;
}
