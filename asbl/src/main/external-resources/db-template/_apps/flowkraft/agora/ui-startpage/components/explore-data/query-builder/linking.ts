"use client";

// What the steps of a question know of the tables its own is linked with: which there are, and a column of one of them once somebody picked it.
import { createContext, useMemo, useRef } from "react";
import { useCanvasStore, type VisualQuery } from "@/lib/stores/canvas-store";
import { ask, guess, type Change } from "@/lib/explore-data/question-clicks";
import { isSameWay, linkedColumn, linkedColumnSchemas, type Link, type LinkedColumn } from "@/lib/explore-data/linked-columns";
import { isProven } from "@/lib/explore-data/link-proof";
import { saidOfTables } from "@/lib/explore-data/link-names";
import { linksOf, waysFrom, type LinkRules, type ToldLink, type Way } from "@/lib/explore-data/linked-tables";
import { nameInstead, type NameInstead } from "@/lib/explore-data/name-instead";
import type { TableRef } from "@/lib/explore-data/sql-dialects";
import { asTableRef, findTable, refForQuery } from "@/lib/explore-data/table-ref";
import { linkRulesOf } from "@/lib/explore-data/told-links";
import type { ColumnSchema, SchemaInfo, TableSchema } from "@/lib/explore-data/types";

/** Where the values of a column are read. */
export interface Place { table: TableRef; column: string }

export interface Linking {
  connectionId: string | null;
  /** The table of the question, with its own columns only. */
  table: TableSchema;
  schema: SchemaInfo;
  rules: LinkRules;
  /** What people told, on this connection and in this canvas. */
  told: readonly ToldLink[];
  /** The links of the table itself. */
  links: () => Link[];
  /** The tables one link away. One that turned out to have a value twice is not among them. */
  near: Way[];
  /** These and the farther ones: worked out when a list opens. */
  ways: () => readonly Way[];
  /** What the question takes from them already. */
  linked: readonly LinkedColumn[];
  /** A column of a linked table as the question calls it. The next change of the question brings it along. */
  take: (way: Way, column: string) => ColumnSchema;
  placeOf: (name: string) => Place;
  /** The name to show in place of an id. */
  nameFor: (id: ColumnSchema) => NameInstead | undefined;
}

export const LinkingContext = createContext<Linking | null>(null);

/** The linked tables in a line of text, as far as it is known that they can be used. */
export const namesOfLinked = (linking: Linking | null): string =>
  saidOfTables((linking?.near ?? []).filter((way) => isProven(linking!.connectionId, way) === true).map((way) => way.title));

const NONE: readonly LinkedColumn[] = [];

/** `ask` and `guess` are those of `question-clicks.ts`, with what was picked from a linked table since. */
export function useLinking(widgetId: string, { connectionId, connectionType, schema, query }: {
  connectionId: string | null; connectionType: string | null; schema: SchemaInfo; query: VisualQuery | null;
}): { linking: Linking | null; ask: (change: Change) => void; guess: (change: Change) => void } {
  const picked = useRef<LinkedColumn[]>([]);
  const table = query && query.kind !== "cube" && !query.from && query.table ? findTable(schema, refForQuery(query)) : null;
  const told = useCanvasStore((s) => s.schema?.links), toldHere = useCanvasStore((s) => s.dashboardSettings.links);
  // What the rules read of the canvas.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rules = useMemo(() => linkRulesOf(useCanvasStore.getState(), connectionType), [connectionType, told, toldHere]);
  const { near, ways } = useMemo(() => {
    if (!table) return { near: [], ways: () => [] };
    let all: Way[] | undefined;
    return { near: waysFrom(table, schema, rules, 1), ways: () => (all ??= waysFrom(table, schema, rules)) };
  }, [table, schema, rules]);

  const linked = query?.linked ?? NONE;
  const linking: Linking | null = !table || !query ? null : {
    connectionId, table, schema, rules, linked, told: rules.told ?? [], near: near.filter((way) => isProven(connectionId, way) !== false),
    links: () => linksOf(table, schema, rules).map(({ link }) => link),
    ways: () => ways().filter((way) => isProven(connectionId, way) !== false),
    // Only an id of a linked table leads farther than the tables one link away.
    nameFor: (id) => nameInstead(id, table, { linked, rules, ways: (id.linked ? ways() : near).filter((way) => isProven(connectionId, way) !== false) }),
    take: (way: Way, column: string) => {
      const taken = [...table.columns.map((c) => c.columnName), ...(query.computed ?? []).map((c) => c.name), ...linked.map((one) => one.name)];
      const one = linked.find((l) => l.column === column && isSameWay(l.way, way.links)) ?? linkedColumn(way.links, way.name, column, taken);
      picked.current = [one];
      return linkedColumnSchemas([one], schema)[0];
    },
    placeOf: (name: string): Place => {
      const one = [...picked.current, ...linked].find((l) => l.name === name), last = one?.way[one.way.length - 1];
      return one && last ? { table: asTableRef(last.table, last.tableSchema), column: one.column } : { table: refForQuery(query), column: name };
    },
  };
  const withPicked = (change: Change): Change => {
    const [one] = picked.current;
    picked.current = [];
    return !one ? change : (now) => {
      const patch = typeof change === "function" ? change(now) : change, before = now.linked ?? [];
      return patch && { ...patch, linked: before.some((l) => l.name === one.name) ? before : [...before, one] };
    };
  };
  return { linking, ask: (change) => ask(widgetId, withPicked(change)), guess: (change) => guess(widgetId, change) };
}
