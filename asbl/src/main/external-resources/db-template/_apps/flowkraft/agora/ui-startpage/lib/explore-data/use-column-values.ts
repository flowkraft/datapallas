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

/** The values of these columns, to pick from, by the names they are given here: a column of a linked table is read in that one. Of a column that
 *  is still being read there is nothing yet. */
export function useColumnValues(connectionId: string | null, columns: Record<string, { table: TableRef; column: string }>): Record<string, Known | undefined> {
  const [, seen] = useReducer((n: number) => n + 1, 0);
  const known = ({ table, column }: { table: TableRef; column: string }) => (connectionId ? KNOWN.get(keyOf(connectionId, table, column)) : undefined);
  const missing = Object.values(columns).filter((one) => { const now = known(one); return connectionId && one.table.name && !(now && Date.now() - now.at < FRESH_MS); });
  const key = missing.map(({ table, column }) => keyOf("", table, column)).join("\u0001");
  useEffect(() => {
    if (!key || !connectionId) return;
    let isHere = true;
    for (const { table, column } of missing) void ask(connectionId, table, column).then(() => { if (isHere) seen(); });
    return () => { isHere = false; };
    // `key` says which columns of which tables.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectionId, key]);
  return Object.fromEntries(Object.entries(columns).map(([name, one]) => [name, known(one)?.values]));
}
