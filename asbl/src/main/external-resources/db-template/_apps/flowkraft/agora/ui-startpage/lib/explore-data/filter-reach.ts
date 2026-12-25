// How what is asked of one table reaches a question on another one: the country of the customers narrows the orders too, and their lines, because
// an order has one customer. A filter of the dashboard, a slicer and a click on a widget go by this one rule.
//
// The shortest way counts. Where two are equally short (the sender's country or the receiver's) nobody can tell which one is meant: then nothing is
// done by itself, and the person picks it in the widget. Whether the database promises a way does not decide which one is meant, so the answer is the
// same before and after it was asked (`Reach.toAsk`).
//
// Pure: no React, no store, no request.
import type { VisualQuery } from "@/lib/stores/canvas-store";
import { shortNames, titleOfWay } from "./link-names";
import { isSameWay, takenAs, type Link, type LinkedColumn } from "./linked-columns";
import { waysFrom, type LinkRules, type Way } from "./linked-tables";
import { refForTable, tableKey } from "./table-ref";
import type { SchemaInfo, TableSchema } from "./types";

/** A column that something is picked of: of the table a question asks, or, by `way`, of one that is linked with it. */
export interface Origin { table: string; way: Link[]; column: string }

/** By which column a question on another table is asked the same. No way at all: by a column of its own. */
export interface Reach {
  way: Link[];
  column: string;
  /** The short name of the way (`Way.name`), and the whole of it in words. */
  name: string;
  title: string;
  /** Nobody promises these: ask the database before it is used. */
  toAsk: Link[];
}

const WAYS = new WeakMap<TableSchema, { schema: SchemaInfo; by: string; ways: Way[] }>();
/** The ways of a table: every widget asks for them each time something on the canvas changes. */
function waysOf(table: TableSchema, schema: SchemaInfo, rules: LinkRules): Way[] {
  const by = JSON.stringify(rules), before = WAYS.get(table);
  if (before?.schema === schema && before.by === by) return before.ways;
  const ways = waysFrom(table, schema, rules);
  WAYS.set(table, { schema, by, ways });
  return ways;
}

export const isSameReach = (a: Reach, b: Reach): boolean => a.column === b.column && isSameWay(a.way, b.way);
/** Each once, the near ones first. */
export const distinct = (reaches: readonly Reach[]): Reach[] => reaches.filter((one, i) => reaches.findIndex((other) => isSameReach(one, other)) === i).sort((a, b) => a.way.length - b.way.length);
/** The shortest of them: more than one when nobody can tell which is meant. */
export const nearest = (reaches: readonly Reach[]): Reach[] => { const all = distinct(reaches); return all.filter((one) => one.way.length === all[0].way.length); };

/** Every way from this table to a column of one of these tables. */
export const reachesTo = (table: TableSchema, column: string, tables: readonly string[], schema: SchemaInfo, rules: LinkRules): Reach[] =>
  waysOf(table, schema, rules)
    .filter((way) => tables.includes(tableKey(refForTable(way.table, schema))) && way.table.columns.some((c) => c.columnName === column))
    .map(({ links, name, title, toAsk }) => ({ way: links, column, name, title, toAsk }));

/** How a question on this table can be asked what is picked of `origin`: what is meant, and all there is to choose from. */
export function reachesOf(table: TableSchema, origin: Origin, schema: SchemaInfo, rules: LinkRules): { meant: Reach[]; all: Reach[] } {
  const { way, column } = origin, passed = [origin.table, ...way.map((link) => tableKey(link.table, link.tableSchema))];
  const by = (links: Link[], toAsk: Link[]): Reach => {
    const known = waysOf(table, schema, rules).find((one) => isSameWay(one.links, links));
    return { way: links, column, name: known?.name ?? shortNames([links])[0], title: titleOfWay(links), toAsk };
  };
  const at = passed.indexOf(tableKey(refForTable(table, schema)));
  // Picked by way of a link, that very link is meant: the receiver's country, also where the customer's is nearer.
  const same = at >= 0 ? [by(way.slice(at), [])]
    : way.length === 0 ? []
    : waysOf(table, schema, rules).filter((one) => tableKey(refForTable(one.table, schema)) === origin.table).map((one) => by([...one.links, ...way], one.toAsk));
  const others = reachesTo(table, column, passed.slice(-1), schema, rules);
  return { meant: same.length > 0 ? nearest(same) : others, all: [...same, ...others] };
}

/** The question with this column among those it knows, and what it is called there. */
export function taking({ linked = [], computed = [] }: Pick<VisualQuery, "linked" | "computed">, table: TableSchema, { way, column, name }: Pick<Reach, "way" | "column" | "name">): { column: string; linked: LinkedColumn[] } {
  if (way.length === 0) return { column, linked };
  const one = takenAs(linked, way, name, column, [...table.columns.map((c) => c.columnName), ...computed.map((c) => c.name)]);
  return { column: one.name, linked: linked.includes(one) ? linked : [...linked, one] };
}
