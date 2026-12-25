/*
 * The joins of an SQL text, read as linked tables: which table the question is about, the way from it to each of the others, and what the
 * question calls their columns. After this the text is one about a single table, and `sql-reader.ts` reads it as any other.
 *
 * The question is about the table whose rows are never multiplied: the one from which every other is reached towards "one". It need not come
 * first: `FROM customers JOIN orders` is a question about orders. SQL without such a table counts some rows more than once, or keeps rows
 * that belong to nothing, and clicks do not say that.
 */
import type { VisualQuery } from "@/lib/stores/canvas-store";
import { shortNames } from "./link-names";
import { isSameWay, linkedColumn, type Link, type LinkedColumn } from "./linked-columns";
import { keysAreUnique, type SqlDialect, type TableRef } from "./sql-dialects";
import { partsOf, SqlNotRead, type Expr, type Select, type SelectItem, type Source } from "./sql-text";
import { findTable, refForTable } from "./table-ref";
import type { SchemaInfo, TableSchema } from "./types";

type ColumnExpr = Extract<Expr, { k: "column" }>;
type Filter = VisualQuery["filters"][number];

/** A table, and columns of it that together may stand on one row only. */
export interface KeyToAsk { table: TableRef; key: string[] }

/** The text would be clicks if each of these keys is there only once, and nobody has asked the database yet. */
export class KeyNotKnown extends SqlNotRead {
  constructor(readonly ask: KeyToAsk[]) {
    super(`nobody has said yet that each ${ask[0].key.join(" with ")} is there only once in ${ask[0].table.name}`);
  }
}

/** The table a FROM or a JOIN names, however it is capitalised. */
export function tableNamed({ parts }: Extract<Source, { k: "table" }>, schema: SchemaInfo): TableSchema {
  const name = parts[parts.length - 1], of = parts.length > 1 ? parts[parts.length - 2] : undefined;
  const isDefault = (t: TableSchema) => Number(t.schemaName === schema.defaultSchema);
  const found = findTable(schema, { name, schema: of })
    || schema.tables.filter((t) => lower(t.tableName) === lower(name) && (!of || lower(t.schemaName) === lower(of))).sort((a, b) => isDefault(b) - isDefault(a))[0];
  if (!found) throw new SqlNotRead(`${parts.join(".")} is not in the list of tables`);
  return found;
}

export interface JoinContext {
  schema: SchemaInfo;
  dialect: SqlDialect;
  /** What Visual asked before: a linked column keeps the name it has there. */
  before?: VisualQuery | null;
  /** Whether no value (or pair) is there twice in these columns. null: nobody has asked, or the database did not say. */
  standsOnce?: (table: TableRef, key: string[]) => boolean | null;
  /** The names the answer came back with, one for each thing the text shows; empty when they are not known. */
  answered: string[];
}

export interface WithoutJoins {
  /** The table the question is about. */
  table: TableSchema;
  /** The text without its joins, in the names of the question. */
  select: Select;
  /** The columns of the other tables it uses, in the order the builder joins them. */
  linked: () => LinkedColumn[];
  /** The rows an inner join leaves out, as filters: "is not empty" on the key of the linked table, where `filters` do not leave them out already. */
  leavingOut: (filters: Filter[]) => Filter[];
  /** ClickHouse: a row without a partner comes back with a 0 or an empty text, and not with an empty value. */
  hasZeros: boolean;
}

const lower = (text?: string | null) => (text ?? "").toLowerCase();
const columnIn = (table: TableSchema, name: string) =>
  (table.columns.find((c) => c.columnName === name) ?? table.columns.find((c) => lower(c.columnName) === lower(name)))?.columnName;
const terms = (e: Expr): Expr[] => (e.k === "op" && e.op === "AND" ? e.args.flatMap(terms) : [e]);
const SUMS = ["COUNT", "SUM", "AVG", "MIN", "MAX", "MEDIAN", "MEAN"];
/** `DATEDIFF(day, a, b)`, `DATETRUNC(month, a)`: with so many values the first word is a unit, also where a table has a column `day`. */
const WITH_A_UNIT: Record<string, number> = {
  DATEDIFF: 3, DATE_DIFF: 3, DATEADD: 3, TIMESTAMPDIFF: 3, TIMESTAMPADD: 3, DATEPART: 2, DATENAME: 2, DATETRUNC: 2, DATE_TRUNC: 2,
};

/** One of the tables, by its place in the text. */
interface Place { as: string; table: TableSchema }
interface Found { at: number; column: string }
/** What makes a table belong to one before it: pairs of equal columns. */
interface Edge { before: number; at: number; how: "LEFT" | "INNER"; pairs: { before: string; here: string }[] }
interface Step { from: number; to: number; how: Edge["how"]; link: Link }

export function withoutJoins(s: Select, ctx: JoinContext): WithoutJoins {
  const { schema, dialect, before } = ctx;
  const places: Place[] = [s.from!, ...s.joins.map((j) => j.to)].map((source) => {
    if (source.k === "sub") throw new SqlNotRead("it joins the rows of a query inside it");
    return { as: source.as ?? source.parts[source.parts.length - 1], table: tableNamed(source, schema) };
  });
  places.forEach(({ as }, i) => { if (places.findIndex((other) => lower(other.as) === lower(as)) !== i) throw new SqlNotRead(`it reads two tables called ${as}`); });

  /** The columns USING made one of: their plain name means either. */
  const merged = new Set<string>();
  let isRead = 1, about = 0;
  const having = (name: string): Found[] => places.slice(0, isRead).flatMap(({ table }, at) => { const column = columnIn(table, name); return column ? [{ at, column }] : []; });
  const isUnclear = (name: string) => having(name).length > 1 && !merged.has(lower(name));
  /** The column a name means, of the tables read so far; null when it is the name of none. */
  const find = ({ name, of }: ColumnExpr): Found | null => {
    if (of === undefined) {
      if (isUnclear(name)) throw new SqlNotRead(`several of its tables have a column ${name}, and it does not say which one it means`);
      const all = having(name);
      return all.find(({ at }) => at === about) ?? all[0] ?? null;
    }
    const at = places.slice(0, isRead).findIndex(({ as }) => lower(as) === lower(of));
    if (at < 0) throw new SqlNotRead(`it names ${of}, which is none of its tables`);
    const column = columnIn(places[at].table, name);
    if (!column) throw new SqlNotRead(`${places[at].table.tableName} has no column ${name}`);
    return { at, column };
  };

  /* ---- what makes the tables belong together ---- */

  const conditions: Expr[] = [];
  const edges = s.joins.map(({ how, on, using }, i): Edge => {
    const at = i + 1, { table } = places[at], pairs: (Edge["pairs"][number] & { of: number })[] = [];
    if (using) {
      for (const name of using) {
        const there = find({ k: "column", name, quoted: true, at: 0, end: 0 }), here = columnIn(table, name);
        if (!there || !here) throw new SqlNotRead(`${there ? table.tableName : places[0].table.tableName} has no column ${name}`);
        pairs.push({ of: there.at, before: there.column, here });
      }
      using.forEach((name) => merged.add(lower(name)));
    }
    isRead = at + 1;
    for (const term of on ? terms(on) : []) {
      const both = term.k === "op" && term.op === "=" && term.args.every((x) => x.k === "column") ? term.args.map((x) => find(x as ColumnExpr)) : [];
      const here = both.find((f) => f?.at === at), there = both.find((f) => f && f.at !== at);
      if (here && there) pairs.push({ of: there.at, before: there.column, here: here.column });
      // What an inner join asks beside its key is a filter like any other.
      else if (how === "INNER") conditions.push(term);
      else throw new SqlNotRead(`it joins ${table.tableName} on more than equal columns`);
    }
    if (pairs.length === 0) throw new SqlNotRead(`it joins ${table.tableName} on something else than equal columns`);
    if (pairs.some(({ of }) => of !== pairs[0].of)) throw new SqlNotRead(`it joins ${table.tableName} with two tables at once`);
    return { before: pairs[0].of, at, how, pairs };
  });

  /* ---- the table the question is about, and the ways from it ---- */

  const linksBefore = (before?.linked ?? []).flatMap(({ way }) => way);
  /** Whether each row of `from` has one row in `to` at most. null: nobody knows. */
  const isToOne = (from: TableSchema, { from: columns, table, tableSchema, key }: Link, to: TableSchema): boolean | null => {
    const isKeyOf = ({ primaryKeyColumns: primary }: TableSchema, of: string[]) => keysAreUnique(dialect) && primary.length > 0 && primary.every((c) => of.includes(c));
    if (isKeyOf(to, key)) return true;
    if (linksBefore.some((l) => l.table === table && l.tableSchema === tableSchema && l.key.length === key.length && l.key.every((c) => key.includes(c)))) return true;
    // The key of the other one: many rows here belong to one there.
    return isKeyOf(from, columns) ? false : ctx.standsOnce?.({ name: table, schema: tableSchema }, key) ?? null;
  };
  const stepsFrom = (start: number) => {
    const steps: Step[] = [], ask: KeyToAsk[] = [], reached = [start];
    let no: string | undefined;
    for (const from of reached) {
      for (const { before: a, at: b, how, pairs } of edges) {
        const to = a === from ? b : b === from ? a : -1;
        if (to < 0 || reached.includes(to)) continue;
        const { name, schema: tableSchema } = refForTable(places[to].table, schema), sides = pairs.map((p) => (to === b ? [p.before, p.here] : [p.here, p.before]));
        const link: Link = { from: sides.map(([x]) => x), table: name, ...(tableSchema ? { tableSchema } : {}), key: sides.map(([, y]) => y) };
        // A LEFT JOIN keeps each row before it: seen from the table that was joined, some rows belong to nothing.
        const isOne = how === "LEFT" && to === a ? false : isToOne(places[from].table, link, places[to].table);
        if (isOne === false) no ??= `one row of ${places[from].table.tableName} can have several in ${places[to].table.tableName}`;
        if (isOne === null) ask.push({ table: { name, schema: tableSchema }, key: link.key });
        reached.push(to);
        steps.push({ from, to, how, link });
      }
    }
    return { start, steps, ask, no };
  };
  const tried = places.map((_, i) => stepsFrom(i)), possible = tried.filter((t) => !t.no), found = possible.find((t) => t.ask.length === 0);
  if (!found) throw possible.length > 0 ? new KeyNotKnown(possible[0].ask) : new SqlNotRead(tried[0].no!);
  about = found.start;
  const { table } = places[about], { name: tableName, schema: tableSchema } = refForTable(table, schema);
  /** The tables one goes through to each, itself last, and the links between them. */
  const paths = new Map<number, number[]>([[about, []]]), ways = new Map<number, Link[]>([[about, []]]);
  for (const { from, to, link } of found.steps) { paths.set(to, [...paths.get(from)!, to]); ways.set(to, [...ways.get(from)!, link]); }

  /* ---- how each thing is shown ---- */

  const isGrouped = s.distinct || s.groupByAll || s.groupBy.length > 0;
  const allOf = (item: SelectItem, of?: string): SelectItem[] => places.flatMap(({ as, table: t }, at) => (of !== undefined && lower(of) !== lower(as) ? []
    : t.columns.filter((c) => of !== undefined || at === 0 || !merged.has(lower(c.columnName)))
      .map(({ columnName }) => ({ at: item.at, end: item.end, expr: { k: "column", name: columnName, of: as, quoted: true, at: item.at, end: item.end } }))));
  // `*` is written out: it brings the columns of all tables.
  const items = s.items.flatMap((item) => (item.expr.k === "star" && !isGrouped ? allOf(item, item.expr.of) : [{ ...item }]));
  const direct = items.map(({ expr }) => (expr.k === "column" ? find(expr) : null));
  const shownAs = items.map((item, i) => item.name ?? ctx.answered[i] ?? direct[i]?.column);
  const isShownOnce = (name: string) => shownAs.filter((other) => lower(other) === lower(name)).length === 1;

  /* ---- what the question calls the columns ---- */

  const isTableBefore = before && !before.from && before.table === tableName && (before.tableSchema || undefined) === tableSchema;
  const linkedBefore = (isTableBefore && before.linked) || [];
  const others = [...ways.keys()].filter((at) => at !== about), shorts = shortNames(others.map((at) => ways.get(at)!));
  const linked = new Map<LinkedColumn, number>();
  /** A linked column keeps the name it had, or takes the one it is shown by: what hangs on that name stays. */
  const nameOf = ({ at, column }: Found, shown?: string): string => {
    if (at === about) return column;
    const way = ways.get(at)!, isIt = (one: LinkedColumn) => one.column === column && isSameWay(one.way, way);
    let one = [...linked.keys()].find(isIt) ?? linkedBefore.find(isIt);
    if (!one) {
      const taken = [...table.columns.map((c) => c.columnName), ...[...linked.keys(), ...linkedBefore].map(({ name }) => name), ...(before?.computed ?? []).map(({ name }) => name)];
      const isFree = shown !== undefined && !taken.some((name) => lower(name) === lower(shown));
      one = isFree ? { name: shown, column, way } : linkedColumn(way, shorts[others.indexOf(at)], column, [...taken, ...shownAs.filter((name) => name !== undefined)]);
    }
    linked.set(one, at);
    return one.name;
  };
  // First the ones that are shown as they are.
  direct.forEach((is, i) => {
    const name = shownAs[i];
    if (!is || is.at === about || !name || !isShownOnce(name)) return;
    nameOf(is, name);
    items[i].name = name;
  });

  /* ---- the text in these names ---- */

  const isZero = new Set(found.steps.filter(({ how }) => how === "LEFT").map(({ to }) => to));
  let showsZeros = false, countsZeros = false;
  const isPlain = (e: Expr): e is ColumnExpr => e.k === "column" && e.of === undefined;
  /** `mayBeShown`: outside of a sum a plain name is first the name of something that is shown. */
  const rename = (e: Expr, { mayBeShown = false, isCondition = false } = {}) => {
    const parts = partsOf(e), units = new Set<Expr>(), summed = new Set<Expr>();
    for (const x of parts) {
      if (x.k !== "call") continue;
      if (WITH_A_UNIT[x.name] === x.args.length && isPlain(x.args[0]) && !x.args[0].quoted) units.add(x.args[0]);
      if (SUMS.includes(x.name) && !x.over) partsOf(x).forEach((inner) => summed.add(inner));
    }
    for (const x of parts) {
      if (x.k === "star" && x.of !== undefined) throw new SqlNotRead(`it counts the rows of ${x.of} alone`);
      if (x.k !== "column" || units.has(x) || (mayBeShown && isPlain(x) && !summed.has(x) && shownAs.some((name) => lower(name) === lower(x.name)))) continue;
      const is = find(x);
      if (!is) continue;
      x.name = nameOf(is);
      if (isZero.has(is.at)) { if (isCondition || summed.has(x)) countsZeros = true; else showsZeros = true; }
    }
  };
  items.forEach(({ expr }) => rename(expr));
  const where = [...(s.where ? [s.where] : []), ...conditions];
  where.forEach((e) => rename(e, { isCondition: true }));
  const groupBy = s.groupBy.map((e) => {
    // GROUP BY means a column first. A name that several tables have can only be the one of something shown.
    const shown = isPlain(e) && isUnclear(e.name) ? items[shownAs.findIndex((name) => lower(name) === lower(e.name))] : undefined;
    if (!shown) rename(e);
    return shown?.expr ?? e;
  });
  if (s.having) rename(s.having, { mayBeShown: true, isCondition: true });
  s.orderBy.forEach(({ by }) => rename(by, { mayBeShown: true }));
  // A 0 or an empty text meets a condition, and counts as a value, where an empty value does not.
  const hasZeros = dialect === "clickhouse" && !s.emptyWithoutPartner;
  if (hasZeros && countsZeros) throw new SqlNotRead("it takes a row without a partner for a 0 or an empty text (with SETTINGS join_use_nulls = 1 it is empty)");

  /* ---- the rows an inner join leaves out ---- */

  // A table behind another one says of both that they are there.
  const inner = found.steps.filter(({ how }) => how === "INNER").map(({ to }) => to).filter((at, _, all) => !all.some((other) => other !== at && paths.get(other)!.includes(at)));
  const leavingOut = (filters: Filter[]): Filter[] => {
    const groups: Filter[][] = [];
    filters.forEach((f, i) => { if (i > 0 && f.join === "or") groups[groups.length - 1].push(f); else groups.push([f]); });
    return inner.flatMap((at) => {
      const isOfIt = (name?: string) => [...linked].some(([one, of]) => one.name === name && paths.get(of)!.includes(at));
      // An empty value meets no condition but the one that asks for it. A filter of the dashboard can be left empty, and then it asks nothing.
      const isLeftOut = (f: Filter) => f.operator !== "is_null" && !f.switchParam && ![f.value, f.valueTo].some((v) => v?.includes("${")) && (isOfIt(f.column) || isOfIt(f.valueColumn));
      const { key } = ways.get(at)![ways.get(at)!.length - 1];
      return groups.some((group) => group.every(isLeftOut)) ? [] : [{ column: nameOf({ at, column: key[0] }), operator: "is_not_null", value: "" }];
    });
  };

  // As they were, then the new ones as the text joins them: the builder writes the joins in this order.
  const order = (one: LinkedColumn, at: number) => { const n = linkedBefore.indexOf(one); return n >= 0 ? [-1, n] : paths.get(at)!; };
  const inOrder = (a: [LinkedColumn, number], b: [LinkedColumn, number]) => {
    const [x, y] = [order(...a), order(...b)], n = x.findIndex((at, i) => at !== y[i]);
    return n < 0 ? x.length - y.length : n >= y.length ? 1 : x[n] - y[n];
  };
  return {
    table, hasZeros: hasZeros && showsZeros, leavingOut,
    select: { ...s, joins: [], items, groupBy, where: where.length < 2 ? where[0] : { k: "op", op: "AND", args: where, at: where[0].at, end: where[0].end } },
    linked: () => [...linked].sort(inOrder).map(([one]) => one),
  };
}
