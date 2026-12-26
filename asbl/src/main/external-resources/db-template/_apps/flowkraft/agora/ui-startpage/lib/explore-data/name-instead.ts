// "Show the name instead": customer_id = 17 says nothing to anybody, "Alfreds Futterkiste" does. For a column that says which row of a table is
// meant this finds the column with its name: in the table itself, or in the one it leads to. Which of its columns is the name follows the rules
// of `smart-defaults` (`nameOfRow`).
//
// And the way back: two customers can have the same name, and only their ids tell them apart.
//
// Pure: no React, no request.
import { isSameWay, type LinkedColumn } from "./linked-columns";
import { isLedTo, isOwnKeyOf, type LinkRules, type Way } from "./linked-tables";
import { nameOfRow } from "./smart-defaults";
import type { ColumnSchema, TableSchema } from "./types";
import type { VisualQuery } from "@/lib/stores/canvas-store";

export interface NameInstead {
  /** What its own table calls it. */
  column: string;
  /** The table that has it; none: the table of the question. */
  way?: Way;
}

/** The name to show in place of an id. Nothing where there is none, or where it is no id. `ways`: from the table to the linked ones. */
export function nameInstead(id: ColumnSchema, table: TableSchema, { ways, linked, rules }: { ways: readonly Way[]; linked: readonly LinkedColumn[]; rules: LinkRules }): NameInstead | undefined {
  const own = table.columns.find((c) => c.columnName === id.columnName && !c.linked), lent = own ? undefined : linked.find((l) => l.name === id.columnName);
  if (!own && !lent) return undefined;
  const before = lent?.way ?? [], column = lent?.column ?? id.columnName;
  const leads = ways.find(({ links }) => {
    const last = links[links.length - 1];
    return links.length === before.length + 1 && isSameWay(links.slice(0, -1), before) && last.from.length === 1 && last.from[0] === column;
  });
  const there = leads && nameOfRow(leads.table);
  if (leads && there) return { column: there.columnName, way: leads };
  // The number of the row itself: its name stands beside it.
  const way = lent && ways.find(({ links }) => isSameWay(links, before)), itself = lent ? way?.table : table;
  const name = itself && isOwnKeyOf(itself, column, rules) ? nameOfRow(itself) : undefined;
  return name && { column: name.columnName, ...(way ? { way } : {}) };
}

/** The id behind the name of a linked table: `customer_id` for "Customer: name". Nothing where the column is not what its rows are called. */
export function idBehind({ column, way }: LinkedColumn, ways: readonly Way[]): NameInstead | undefined {
  const last = way[way.length - 1], there = ways.find(({ links }) => isSameWay(links, way));
  if (!there || last.key.length !== 1 || nameOfRow(there.table)?.columnName !== column) return undefined;
  return way.length === 1 ? { column: last.from[0] } : { column: last.key[0], way: there };
}

/** True for a group that only says which of those with this name is meant: `customer_id` beside "Customer: name", and beside the name in the
 *  table of the customers. Each of them has its own row, and the id is nothing to draw. */
export function isIdOfName({ table, linked = [] }: Pick<VisualQuery, "table" | "linked">, id: string, name: string): boolean {
  const lent = linked.find((l) => l.name === name), lentId = linked.find((l) => l.name === id), last = lent?.way[lent.way.length - 1];
  const key = last ? last.key[0] : id, called = lent ? lent.column : name;
  const itself: TableSchema = { tableName: last ? last.table : table, tableType: "TABLE", columns: [key, called].map((columnName) => ({ columnName, typeName: "", isNullable: true })), primaryKeyColumns: [key] };
  if (nameOfRow(itself)?.columnName !== called) return false;
  if (!lent) return !lentId && isLedTo(itself, itself.columns[0]);
  if (last!.key.length !== 1) return false;
  return lentId ? lentId.column === key && isSameWay(lentId.way, lent.way) : lent.way.length === 1 && last!.from[0] === id;
}
