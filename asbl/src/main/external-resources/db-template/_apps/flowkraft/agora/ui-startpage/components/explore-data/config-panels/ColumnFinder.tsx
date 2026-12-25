"use client";

// A column of the connection, found by its name or by the name of its table. What the canvas reads already comes first; the others are
// there as soon as somebody types.
import { useState, type ReactNode } from "react";
import type { ColumnSchema, SchemaInfo, TableSchema } from "@/lib/explore-data/types";
import { refForTable, tableKey } from "@/lib/explore-data/table-ref";
import { classifyColumn, isPlace } from "@/lib/explore-data/smart-defaults";
import { getColumnIcon, getColumnIconLabel } from "@/lib/explore-data/column-icons";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";

/** So many are drawn at once: a database can have ten thousand columns, and nobody reads them. */
const DRAWN = 60;

/** What people pick from first: a date, then a name with a few values or a country, and the numbers of orders and customers last. */
function place(column: ColumnSchema, table: TableSchema): number {
  const kind = classifyColumn(column, table);
  return kind === "temporal" ? 0 : isPlace(column) || kind === "category-low" || kind === "boolean" ? 1 : kind === "id" ? 3 : 2;
}

export function ColumnFinder({ schema, inUse, ask, onPick, children, below }: {
  schema: SchemaInfo | null | undefined;
  /** The tables the canvas reads, by their key, the one most widgets read first. */
  inUse: string[];
  /** What is looked for, in words: it stands in the box to type in. */
  ask: string;
  onPick: (column: ColumnSchema, table: TableSchema) => void;
  /** The button that opens the list. */
  children: ReactNode;
  /** What can be picked instead of a column. */
  below?: (close: () => void) => ReactNode;
}) {
  const [isOpen, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const words = search.toLowerCase().split(/[\s.]+/).filter(Boolean);
  const isNamed = (c: ColumnSchema) => words.some((w) => c.columnName.toLowerCase().includes(w));
  const all = (schema?.tables ?? []).map((table) => ({ table, key: tableKey(refForTable(table, schema!)) }))
    .map(({ table, key }) => ({ table, key, columns: table.columns.filter((c) => words.every((w) => `${key}.${c.columnName}`.toLowerCase().includes(w))) }))
    .filter(({ columns }) => columns.length > 0)
    // "count" is looked for in "country" before all of "crm_accounts".
    .map((one) => ({ ...one, columns: [...one.columns].sort((a, b) => Number(isNamed(b)) - Number(isNamed(a)) || place(a, one.table) - place(b, one.table)) }))
    .map((one) => ({ ...one, isUsed: inUse.includes(one.key), first: place(one.columns[0], one.table) }))
    .sort((a, b) => Number(isNamed(b.columns[0])) - Number(isNamed(a.columns[0])) || Number(b.isUsed) - Number(a.isUsed) || (a.isUsed ? Number(a.first > 1) - Number(b.first > 1) || inUse.indexOf(a.key) - inUse.indexOf(b.key) : 0));
  const shown = all.reduce<typeof all>((list, one) => {
    const room = DRAWN - list.reduce((n, t) => n + t.columns.length, 0);
    return room > 0 ? [...list, { ...one, columns: one.columns.slice(0, room) }] : list;
  }, []);
  const count = (tables: typeof all) => tables.reduce((n, t) => n + t.columns.length, 0);
  const close = () => { setOpen(false); setSearch(""); };

  return (
    <Popover open={isOpen} onOpenChange={(is) => { setOpen(is); if (!is) setSearch(""); }}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent className="w-[min(24rem,calc(100vw-2rem))] p-0" align="start">
        <Command id="findColumn" shouldFilter={false}>
          <CommandInput placeholder={ask} value={search} onValueChange={setSearch} />
          <CommandList className="max-h-64">
            {shown.length === 0 && <p className="px-3 py-4 text-xs text-base-content/60">{schema === undefined ? "Reading the tables…" : words.length > 0 ? "No column of this name." : "There are no tables to pick from."}</p>}
            {shown.map(({ table, key, columns }) => (
              <CommandGroup key={key} heading={key}>
                {columns.map((column) => {
                  const Icon = getColumnIcon(column, table);
                  return (
                  <CommandItem key={column.columnName} value={`${key}.${column.columnName}`} onSelect={() => { close(); onPick(column, table); }} className="flex items-center gap-2">
                    <Icon className="h-3.5 w-3.5 shrink-0 text-base-content/50" aria-label={getColumnIconLabel(column, table)} />
                    <span id={`itemColumn-${key}.${column.columnName}`} className="min-w-0 flex-1 truncate">{column.columnName}</span>
                  </CommandItem>
                  );
                })}
              </CommandGroup>
            ))}
            {count(all) > count(shown) && <p className="px-3 py-2 text-[11px] text-base-content/60">{count(all) - count(shown)} more: type a part of the name.</p>}
          </CommandList>
          {below && <div className="border-t border-base-300/60 p-2">{below(close)}</div>}
        </Command>
      </PopoverContent>
    </Popover>
  );
}
