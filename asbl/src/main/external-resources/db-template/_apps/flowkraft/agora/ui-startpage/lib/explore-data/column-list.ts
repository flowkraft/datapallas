// What stands in the one list of columns that every step of a question opens, in which order, and what a search finds in it: the columns of the
// table first, then a group for each table it is linked with. A linked table shows its most useful columns, the others are one click further;
// a table two or three links away is a closed group with the way to it for a name.
//
// Pure: no React, no request. Which tables are linked is said by `linked-tables.ts`.
import { isSameWay, type LinkedColumn } from "./linked-columns";
import type { Way } from "./linked-tables";
import { classifyColumn, isCoordinate, isPlace, nameOfRow } from "./smart-defaults";
import type { ColumnSchema, TableSchema } from "./types";

export interface ListedColumn {
  /** Unique in the list and the same each time: `Country`, `customer.Country`. */
  id: string;
  /** As the steps know it. One of a linked table that the question does not use yet still has the name of its own table. */
  column: ColumnSchema;
  /** Whose it is. */
  table: TableSchema;
  way?: Way;
  /** Of a linked table, and the question does not use it yet: its name is not one the question knows. */
  isNew?: true;
}

export interface ColumnGroup {
  id: string;
  title: string;
  way?: Way;
  first: ListedColumn[];
  /** Behind "more". */
  more: ListedColumn[];
  /** Shut until a person opens it. */
  isShut: boolean;
}

/** So many columns of a linked table stand in sight. */
const IN_SIGHT = 5;

/** What people look for in a linked table: its name, its country, then what its rows can be told apart by, dates and numbers. The number of a
 *  row is the last thing. */
function rank(column: ColumnSchema, table: TableSchema): number {
  const kind = classifyColumn(column, table);
  if (nameOfRow(table)?.columnName === column.columnName) return 0;
  if (isPlace(column)) return 1;
  if (kind === "id") return OF_NO_USE;
  return kind === "category-low" || kind === "boolean" ? 2 : kind === "temporal" ? 3 : isCoordinate(column) ? 6 : kind === "measure" ? 4 : 5;
}
const OF_NO_USE = 7;

/** What a person reads: in the group of its table the column alone. */
export const nameInList = ({ column }: ListedColumn): string => column.linked?.column ?? column.columnName;

function groupOf(way: Way, linked: readonly LinkedColumn[], offers: (column: ColumnSchema) => boolean): ColumnGroup {
  const { table, title, name } = way;
  const all = table.columns.map((c): ListedColumn & { rank: number; isUsed: boolean } => {
    const used = linked.find((one) => one.column === c.columnName && isSameWay(one.way, way.links));
    const column: ColumnSchema = { ...c, columnName: used?.name ?? c.columnName, isNullable: true, linked: { title, column: c.columnName }, repeated: "all" };
    return { id: `${name}.${c.columnName}`, column, table, way, ...(used ? {} : { isNew: true }), rank: rank(c, table), isUsed: used !== undefined };
  }).filter(({ column }) => offers(column));
  const useful = all.filter((c) => c.rank < OF_NO_USE).sort((a, b) => a.rank - b.rank).slice(0, IN_SIGHT);
  // One more is no list of its own.
  const isInSight = (c: (typeof all)[number]) => useful.includes(c) || c.isUsed || all.length <= IN_SIGHT + 1;
  const row = ({ rank: _rank, isUsed: _isUsed, ...listed }: (typeof all)[number]): ListedColumn => listed;
  return {
    id: name, title, way, isShut: way.links.length > 1 && !all.some((c) => c.isUsed),
    first: all.filter(isInSight).sort((a, b) => a.rank - b.rank).map(row), more: all.filter((c) => !isInSight(c)).map(row),
  };
}

export interface Offered {
  table: TableSchema;
  /** The columns of the table and of the question this step can use; the usual ones first, where some are not. */
  own: readonly ColumnSchema[];
  others?: readonly ColumnSchema[];
  /** Is a button beside the list already: only a search says it once more. */
  beside?: readonly ColumnSchema[];
  ways?: readonly Way[];
  linked?: readonly LinkedColumn[];
  /** Whether the step can use this column of a linked table. */
  offers?: (column: ColumnSchema) => boolean;
}

/** The list as it opens. A group without a column for this step is not there. */
export function columnGroups({ table, own, others = [], ways = [], linked = [], offers = () => true }: Offered): ColumnGroup[] {
  const isInItsGroup = (c: ColumnSchema) => {
    const one = c.linked && linked.find((l) => l.name === c.columnName);
    return one !== undefined && ways.some((way) => isSameWay(way.links, one.way));
  };
  const plain = (id: string, title: string, columns: readonly ColumnSchema[]): ColumnGroup => ({
    id, title, more: [], isShut: false, first: columns.filter((c) => !isInItsGroup(c)).map((column) => ({ id: column.columnName, column, table })),
  });
  return [plain("own", table.tableName, own), plain("others", "Other columns", others), ...ways.map((way) => groupOf(way, linked, offers))]
    .filter((group) => group.first.length + group.more.length > 0);
}

/** What a search finds: every word stands in the name of the column, or in that of its table. Who types the name of a column means that one,
 *  before all the columns of a table that is called so. */
export function findColumns(offered: Offered, search: string): ColumnGroup[] {
  const words = search.toLowerCase().split(/[\s.,:›>]+/).filter(Boolean);
  if (words.length === 0) return columnGroups(offered);
  const nameOf = (row: ListedColumn) => nameInList(row).toLowerCase();
  const hits = (row: ListedColumn) => (nameOf(row) === words.join(" ") ? 2 : words.some((w) => nameOf(row).includes(w)) ? 1 : 0);
  return columnGroups({ ...offered, own: [...(offered.beside ?? []), ...offered.own] }).map((group) => {
    const whose = group.way ? `${group.title} ${group.way.table.tableName}`.toLowerCase() : "";
    const found = [...group.first, ...group.more].filter((row) => words.every((w) => nameOf(row).includes(w) || whose.includes(w)));
    return { ...group, first: found.sort((a, b) => hits(b) - hits(a)), more: [], isShut: false };
  }).filter((group) => group.first.length > 0).sort((a, b) => Math.min(1, hits(b.first[0])) - Math.min(1, hits(a.first[0])));
}
