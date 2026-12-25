// A column of a linked table in a question: "the country of the order's customer". The question keeps it once, with a name of its own and the way
// to it, as it keeps a calculated column, and says that name wherever it filters, groups, sums or sorts.
//
// The way is kept as it was found (`linked-tables.ts`), and not looked for again: a saved canvas asks tomorrow what it asked today, also when
// a table came to the database meanwhile and a guess would come out differently.
import { isSame, shortNames, titleOfWay } from "./link-names";
import { wordsOf } from "./number-format";
import { quoteIdent, quoteTableRef, type ColumnRef, type SqlDialect, type TableRef } from "./sql-dialects";
import { asTableRef, findTable, refForQuery } from "./table-ref";
import type { ColumnSchema, SchemaInfo, TableSchema } from "./types";

/** One step from a table to another: the columns `from` of the table before are the `key` of the other, pair by pair. */
export interface Link {
  from: string[];
  table: string;
  /** Only when it is not the default schema of the connection, as everywhere. */
  tableSchema?: string;
  key: string[];
}

export interface LinkedColumn {
  /** What the question and its answer call it: `customer_country`. */
  name: string;
  /** What its own table calls it: `country`. */
  column: string;
  /** From the table of the question to the one that has the column. */
  way: Link[];
}

/* ---- in the question ---- */

/** The words of a name written as the database writes its own: `customer_country`, `CustomerCountry`, `CUSTOMER_COUNTRY`, "Customer Country". */
function written(words: string[], like: string): string {
  const capital = (word: string) => word[0].toUpperCase() + word.slice(1);
  if (/\s/.test(like)) return words.map(capital).join(" ");
  if (like.length > 1 && like === like.toUpperCase() && /[A-Z]/.test(like)) return words.join("_").toUpperCase();
  if (/[A-Z]/.test(like)) return /^[a-z]/.test(like) ? words[0] + words.slice(1).map(capital).join("") : words.map(capital).join("");
  return words.join("_");
}

/** A column of a linked table as a question names it, by the short name of its way. It never changes afterwards: titles, settings and charts hang
 *  on it. `customer_name` of the customers stays `customer_name`, unless something else is called so. */
export function linkedColumn(way: Link[], short: string, column: string, taken: readonly string[]): LinkedColumn {
  const of = short.split("_"), own = wordsOf(column), used = new Set(taken.map((name) => name.toLowerCase()));
  const said = of.findIndex((_, i) => isSame(of.slice(i), own.slice(0, of.length - i)));
  const whole = written([...of, ...own], column);
  let name = said < 0 ? whole : written([...of.slice(0, said), ...own], column);
  if (used.has(name.toLowerCase())) name = whole;
  for (let n = 2, plain = name; used.has(name.toLowerCase()); n++) name = `${plain}_${n}`;
  return { name, column, way };
}

/** The same, or the one the question has of this way already. `taken`: what else has a name in the question. */
export const takenAs = (linked: readonly LinkedColumn[], way: Link[], short: string, column: string, taken: readonly string[]): LinkedColumn =>
  linked.find((one) => one.column === column && isSameWay(one.way, way)) ?? linkedColumn(way, short, column, [...taken, ...linked.map((one) => one.name)]);

/** A key of two columns is the same one in either order. */
const wayKey = (way: readonly Link[]): string => JSON.stringify(way.map((l) => [l.tableSchema ?? null, l.table, l.key.map((key, i) => [key, l.from[i]]).sort()]));
export const isSameWay = (a: readonly Link[], b: readonly Link[]): boolean => wayKey(a) === wayKey(b);

/** Where the values of a column are read. */
export interface Place { table: TableRef; column: string }

/** The table a column of a question comes from, and its name there: its own, or the last one on the way to it. */
export function placeOf(query: Parameters<typeof refForQuery>[0] & { linked?: readonly LinkedColumn[] }, name: string): Place {
  const one = query.linked?.find((l) => l.name === name), last = one?.way[one.way.length - 1];
  return one && last ? { table: asTableRef(last.table, last.tableSchema), column: one.column } : { table: refForQuery(query), column: name };
}

/** What the database does not have any more: a table, or columns of one. */
export interface Gone { table: string; columns: string[] }

/** Why a linked column cannot be read any more: one of the tables on the way to it is gone, a column that links them, or the column itself. */
export function goneOnTheWay({ column, way }: LinkedColumn, own: TableSchema, schema: SchemaInfo): Gone | null {
  const goneOf = (table: TableSchema, columns: string[]): Gone | null => {
    const gone = columns.filter((name) => !table.columns.some((c) => c.columnName.toLowerCase() === name.toLowerCase()));
    return gone.length > 0 ? { table: table.tableName, columns: gone } : null;
  };
  let at = own;
  for (const link of way) {
    const next = findTable(schema, asTableRef(link.table, link.tableSchema));
    const gone = goneOf(at, link.from) ?? (next ? goneOf(next, link.key) : { table: link.table, columns: [] });
    if (gone) return gone;
    at = next!;
  }
  return goneOf(at, [column]);
}

/** The columns a question takes from linked tables, described as its own are. One whose table or column is gone from the database is left out,
 *  as a column of its own that is gone. */
export const linkedColumnSchemas = (linked: readonly LinkedColumn[], schema: SchemaInfo): ColumnSchema[] => linked.flatMap(({ name, column, way }) => {
  const last = way[way.length - 1], table = last && findTable(schema, asTableRef(last.table, last.tableSchema));
  const found = table?.columns.find((c) => c.columnName === column);
  // Empty for a row without a partner, whatever its own table says.
  return found ? [{ ...found, columnName: name, isNullable: true, linked: { title: titleOfWay(way), column }, repeated: "all" }] : [];
});

const DESCRIBED = new WeakMap<readonly LinkedColumn[], { table: TableSchema; schema: SchemaInfo; is: TableSchema }>();

/** The table as a question sees it: its own columns, then the ones the question takes from linked tables. The same one each time: components
 *  compare it. */
export function withLinkedColumns(table: TableSchema, linked: readonly LinkedColumn[] | undefined, schema: SchemaInfo): TableSchema {
  if (!linked?.length) return table;
  const before = DESCRIBED.get(linked);
  if (before && before.table === table && before.schema === schema) return before.is;
  const is = { ...table, columns: [...table.columns, ...linkedColumnSchemas(linked, schema)] };
  DESCRIBED.set(linked, { table, schema, is });
  return is;
}

/* ---- in the SQL ---- */

/** The other tables a statement reads, and where each column of the question stands in it. */
export interface Joins {
  /** The lines under the FROM. */
  lines: (dialect: SqlDialect) => string;
  at: (column: string) => ColumnRef;
}

/** One table: nothing to join, and a column needs no table before it. */
export const NO_JOINS: Joins = { lines: () => "", at: (column) => column };

/**
 * The joins that these linked columns need, and no more: the same way is joined once, however many columns come from it.
 *
 * ANSI, one text on all nine: `LEFT JOIN <table> <short name> ON <column> = <column>`. A LEFT JOIN, so that an order without a customer
 * stays. No `AS` before the short name (Oracle), no USING, and no function or cast in the condition. A short name is never the one
 * of the question's own table, whose columns stand with that.
 */
export function joinsOf(own: string, linked: readonly LinkedColumn[]): Joins {
  const ways = new Map<string, Link[]>();
  for (const { way } of linked) for (let n = 1; n <= way.length; n++) if (!ways.has(wayKey(way.slice(0, n)))) ways.set(wayKey(way.slice(0, n)), way.slice(0, n));
  // Near ones first: each table stands after the one it is joined to, and `city` is the order's before it is the customer's. What lies
  // behind the first of them comes first: the reader finds the same order in the text (`sql-joins.ts`).
  const steps: Link[][] = [], behind = (way: Link[]) => [...ways.values()].filter((w) => w.length === way.length + 1 && isSameWay(w.slice(0, way.length), way));
  for (let next = behind([]); next.length > 0; next = next.flatMap(behind)) steps.push(...next);
  const names = shortNames(steps, [own]);
  const short = new Map(steps.map((way, i) => [wayKey(way), names[i]]));
  const nameOf = (way: Link[]) => (way.length === 0 ? own : short.get(wayKey(way))!);
  const columns = new Map(linked.map((one) => [one.name, { table: nameOf(one.way), column: one.column }]));
  return {
    lines: (dialect) => steps.map((way) => {
      const link = way[way.length - 1], [before, here] = [nameOf(way.slice(0, -1)), nameOf(way)].map((name) => quoteIdent(name, dialect));
      const on = link.from.map((from, i) => `${before}.${quoteIdent(from, dialect)} = ${here}.${quoteIdent(link.key[i], dialect)}`);
      return `\nLEFT JOIN ${quoteTableRef(asTableRef(link.table, link.tableSchema), dialect)} ${here} ON ${on.join(" AND ")}`;
    }).join(""),
    at: (column) => columns.get(column) ?? { table: own, column },
  };
}
