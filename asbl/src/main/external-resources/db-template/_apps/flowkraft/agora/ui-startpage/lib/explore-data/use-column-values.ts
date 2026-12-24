"use client";

import { useEffect, useReducer } from "react";
import { executeQuery, getConnectionType } from "@/lib/rb-api";
import { buildDistinctValuesSql } from "./sql-builder";
import { dialectFor, type TableRef } from "./sql-dialects";
import { tableKey } from "./table-ref";

/** So many values a person looks through; of a column with more, the value is typed. */
const FEW = 200;
const FRESH_MS = 5 * 60 * 1000;

/** The values of a column, null when there are too many of them to list (or they could not be read). */
type Known = string[] | null;
const KNOWN = new Map<string, { at: number; values: Known }>();
const ASKED = new Map<string, Promise<void>>();

const keyOf = (connectionId: string, table: TableRef, column: string) => [connectionId, table.sql ?? tableKey(table), column].join("\u0000");

function ask(connectionId: string, table: TableRef, column: string): Promise<void> {
  const key = keyOf(connectionId, table, column);
  const asked = ASKED.get(key);
  if (asked) return asked;
  const sql = buildDistinctValuesSql(table, column, FEW + 1, dialectFor(getConnectionType(connectionId)));
  const answer = executeQuery(connectionId, sql)
    .then((r) => r.data.map((row) => String(Object.values(row)[0] ?? "")).filter((v) => v !== ""))
    .then((values): Known => (values.length > 0 && values.length <= FEW ? values : null), (): Known => null)
    .then((values) => { KNOWN.set(key, { at: Date.now(), values }); ASKED.delete(key); });
  ASKED.set(key, answer);
  return answer;
}

/** The values of these columns, to pick from. Of a column that is still being read there is nothing yet. */
export function useColumnValues(connectionId: string | null, table: TableRef, columns: string[]): Record<string, Known | undefined> {
  const [, seen] = useReducer((n: number) => n + 1, 0);
  const isFresh = (column: string) => { const known = connectionId && KNOWN.get(keyOf(connectionId, table, column)); return known && Date.now() - known.at < FRESH_MS; };
  const missing = connectionId && table.name ? [...new Set(columns)].filter((c) => !isFresh(c)) : [];
  const key = missing.length > 0 ? [table.sql ?? tableKey(table), ...missing].join("\u0000") : "";
  useEffect(() => {
    if (!key || !connectionId) return;
    let isHere = true;
    for (const column of missing) void ask(connectionId, table, column).then(() => { if (isHere) seen(); });
    return () => { isHere = false; };
    // `key` says which columns of which table.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectionId, key]);
  return Object.fromEntries(columns.map((c) => [c, connectionId ? KNOWN.get(keyOf(connectionId, table, c))?.values : undefined]));
}
