"use client";

// One more column to group by, wherever it is clicked: in the Group by step or among the names of the table.
import { useState } from "react";
import type { VisualQuery } from "@/lib/stores/canvas-store";
import type { Change } from "@/lib/explore-data/question-clicks";
import { isMeasure, stepFor, withGroup } from "@/lib/explore-data/question-steps";
import { guessTimeBucket, isTemporal, probeDateRange, probeNumericRange } from "@/lib/explore-data/smart-defaults";
import type { ColumnSchema, TableSchema } from "@/lib/explore-data/types";
import type { Place } from "@/lib/explore-data/linked-columns";

/** `placeOf`: where the values of a column are read. `ask` changes the question; `guess` too, and is undone with that change. */
export function useGroupClick({ connectionId, placeOf, ask, guess }: { connectionId: string | null; placeOf: (name: string) => Place; ask: (change: Change) => void; guess: (change: Change) => void }) {
  const [asked, setAsked] = useState<string>();
  const group = (column: ColumnSchema, table: TableSchema) => {
    const name = column.columnName, isRead = column.linked !== undefined || table.columns.some((c) => c.columnName === name), { table: from, column: read } = placeOf(name);
    ask((now) => withGroup(now, column, isRead));
    if (!connectionId || !isRead) return;
    const guessed = (change: (now: VisualQuery) => Partial<VisualQuery> | null) => guess((now) => (now.groupBy.includes(name) ? change(now) : null));
    if (isTemporal(column)) {
      // By month until the data says how many years or days there are.
      setAsked(name);
      void probeDateRange(connectionId, from, read).catch(() => null).then((range) => {
        setAsked((now) => (now === name ? undefined : now));
        const bucket = range && guessTimeBucket(range.min, range.max);
        if (bucket && bucket !== "month") guessed((now) => (now.groupByBuckets?.[name] === "month" ? { groupByBuckets: { ...now.groupByBuckets, [name]: bucket } } : null));
      });
    } else if (isMeasure(column, table)) {
      // Each price for itself is no group: a number with many values goes by steps.
      void probeNumericRange(connectionId, from, read).catch(() => null).then((range) => {
        const width = range && stepFor(range);
        if (width) guessed((now) => (now.groupByNumericBuckets?.[name] ? null : { groupByNumericBuckets: { ...now.groupByNumericBuckets, [name]: { width } } }));
      });
    }
  };
  return { group, asked };
}
