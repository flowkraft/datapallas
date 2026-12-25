// "Show the name instead": customer_id = 17 says nothing to anybody, "Alfreds Futterkiste" does. For a column that says which row of a table is
// meant this finds the column with its name: in the table itself, or in the one it leads to. Which of its columns is the name follows the rules
// of `smart-defaults` (`nameOfRow`).
//
// Pure: no React, no request.
import { isSameWay, type LinkedColumn } from "./linked-columns";
import { isOwnKeyOf, type LinkRules, type Way } from "./linked-tables";
import { nameOfRow } from "./smart-defaults";
import type { ColumnSchema, TableSchema } from "./types";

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
