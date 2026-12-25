"use client";

import type { ColumnSchema, TableSchema } from "@/lib/explore-data/types";
import type { VisualQuery } from "@/lib/stores/canvas-store";
import { directionsOf, needsOrder, nextSort, type Sort } from "@/lib/explore-data/question-steps";
import { sortableColumns } from "@/lib/explore-data/sql-builder";
import { ColumnBox } from "./ColumnPicker";
import { List, Row, Step } from "./step-parts";

export function SortStep({ query, table, columns, onChange }: { query: VisualQuery; table: TableSchema; columns: ColumnSchema[]; onChange: (sort: Sort[]) => void }) {
  const { sort } = query;
  // Sorting a question that groups is sorting what it shows: its groups and its sums, not every column of the table.
  const offered = sortableColumns(query, columns);
  const next = nextSort(query, columns, table);
  // The first ten of its groups are the first ten in some order.
  const isKept = sort.length === 1 && needsOrder(query);
  const isOfRows = query.groupBy.length === 0 && query.summarize.length === 0;
  const isFree = (c: ColumnSchema, mine: Sort) => c.columnName === mine.column || !sort.some((o) => o.column === c.columnName);
  const update = (i: number, patch: Partial<Sort>) => onChange(sort.map((s, at) => (at === i ? { ...s, ...patch } : s)));
  return (
    <Step label="Sort" add="Put the rows in an order" addId="btnAddSort" onAdd={next ? () => onChange([...sort, next]) : undefined}>
      {sort.map((s, i) => (
        <Row key={i} removeId={`btnRemoveSort-${i}`} remove="Do not sort by this" onRemove={isKept ? undefined : () => onChange(sort.filter((_, at) => at !== i))}>
          <ColumnBox id={`selectSortCol-${i}`} label="Column" value={s.column} columns={offered} own={offered.filter((c) => isFree(c, s))}
            linked={isOfRows ? (c) => isFree(c, s) : null} onPick={(c) => update(i, { column: c.columnName })} />
          <List id={`selectSortDir-${i}`} label="Direction" value={s.direction} className="max-w-[45%]" options={directionsOf(offered.find((c) => c.columnName === s.column))}
            onChange={(direction) => update(i, { direction: direction as Sort["direction"] })} />
        </Row>
      ))}
    </Step>
  );
}
