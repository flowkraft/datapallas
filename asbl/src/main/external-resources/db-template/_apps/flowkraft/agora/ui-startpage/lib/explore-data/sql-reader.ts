/*
 * SQL read as a question asked by clicks: the way back from the Finetune tab to the Visual tab. The way there is `buildSql`.
 *
 * What a part of the SQL means is found by asking the builder: which bucket, which condition, which sum writes this very expression? So
 * whatever the builder can write, on whichever of the nine databases, is read back without a second list of SQL forms here. Beside that,
 * the everyday forms people write themselves are known (`DATE_TRUNC`, `GROUP BY 1`, `FILTER (WHERE ...)`).
 *
 * A reading is only given when it asks for the same rows. A small difference in what comes back (whole days, months written as 2026-01)
 * is told in `notes`. SQL that has no such reading is not wrong: it is refused with the reason, and stays the widget's question as it is.
 */
import type { TimeBucket, VisualQuery } from "@/lib/stores/canvas-store";
import { computedColumnsOf, isFormulaColumn, secondPartOf, type ComputedColumn } from "./computed-columns";
import { isDayParam, nextDayRef, NEXT_DAY_SUFFIX } from "./date-parameters";
import { asList } from "./filter-operators";
import { FORMULA_FUNCTIONS, parseFormula } from "./formula";
import { isRelativeDateOp } from "./relative-dates";
import { aggregateColumnName, buildSql, columnKindsOf, nextDay, rowLimitOf, type BuildSqlOptions } from "./sql-builder";
import { bucketExpr, dateExpr, dialectFor, medianExpr, type SqlLiteralKind } from "./sql-dialects";
import { withLinkedColumns } from "./linked-columns";
import { wrongSumIn } from "./repeated-numbers";
import { KeyNotKnown, tableNamed, withoutJoins, type JoinContext, type KeyToAsk, type WithoutJoins } from "./sql-joins";
import { asRowsOf, parseExpr, parseSelect, partsOf, sameText, spelled, SqlNotRead, type Expr, type OrderKey, type Select } from "./sql-text";
import { refForTable } from "./table-ref";
import type { SchemaInfo, TableSchema } from "./types";

type Filter = VisualQuery["filters"][number];
type Aggregate = VisualQuery["summarize"][number];

export interface ReadContext {
  schema: SchemaInfo;
  connectionType?: string | null;
  paramTypes?: Record<string, string>;
  today?: string;
  drawsRows?: boolean;
  /** What Visual asked before: a part the SQL still writes the same stays what it was there ("this month", a name, a switch). */
  before?: VisualQuery | null;
  /** The names the answer's columns came back with, where the SQL has run: a sum without a name of its own gets its name from the database. */
  answered?: string[];
  /** What the database has said of a key that a join goes to (`saidValueTwice`). */
  standsOnce?: JoinContext["standsOnce"];
}

export type SqlReading =
  | {
    reads: true; query: VisualQuery;
    /** The builder writes the same text for it: nothing of the person's own is in the SQL. */
    sameText: boolean;
    /** What comes back a little different once the question is asked by clicks. */
    notes: string[];
  }
  /** Why it cannot be shown as clicks, to follow "This SQL cannot be shown as clicks: ". `ask`: it could, if each of these is there once. */
  | { reads: false; why: string; ask?: KeyToAsk[] };

const BUCKETS: TimeBucket[] = ["day", "week", "month", "quarter", "year", "day-of-week", "hour-of-day", "month-of-year", "quarter-of-year"];
const AGGREGATES = ["COUNT", "SUM", "AVG", "MIN", "MAX", "MEDIAN"];
const FLIPPED: Record<string, string> = { "=": "=", "<>": "<>", "<": ">", "<=": ">=", ">": "<", ">=": "<=" };
const OPERATOR: Record<string, string> = {
  "=": "equals", "<>": "not_equals", ">": "greater_than", ">=": "greater_or_equal", "<": "less_than", "<=": "less_or_equal",
};
const OPPOSITE: Record<string, string> = {
  equals: "not_equals", not_equals: "equals", greater_than: "less_or_equal", less_or_equal: "greater_than", less_than: "greater_or_equal",
  greater_or_equal: "less_than", contains: "not_contains", in: "not_in", is_null: "is_not_null",
};
/** The databases whose LIKE takes capitals and small letters as the same. */
const LIKE_IGNORES_CASE = ["mysql", "mariadb", "sqlserver", "sqlite"];
/** The databases where a whole number divided by a whole number gives a whole number. */
const WHOLE_DIVISION = ["postgres", "sqlserver", "sqlite", "db2"];

const WHOLE_DAYS = "dates count by whole days, the last day included";
const isNumericType = (to: string) => /^(DECIMAL|NUMERIC|NUMBER|DOUBLE|DOUBLE PRECISION|FLOAT\d*|REAL|INT\w*|INTEGER|BIGINT|SIGNED|UNSIGNED)(\(|$)/.test(to);
const isTextType = (to: string) => /^(N?VARCHAR2?|N?CHAR|TEXT|STRING|CHARACTER VARYING)(\(|$)/.test(to);
const isMomentType = (to: string) => /^(DATE|DATETIME2?|TIMESTAMP(TZ)?|TIMESTAMP WITH TIME ZONE)(\(|$)/.test(to);

const flat = (e: Expr, op: "AND" | "OR"): Expr[] =>
  (e.k === "op" && e.op === op ? e.args.reduce<Expr[]>((all, a) => [...all, ...flat(a, op)], []) : [e]);
const NOT_ROUNDED = "nothing is rounded: how many decimals are shown is set under Display";
const isNull = (e: Expr | undefined) => e !== undefined && e.k === "word" && e.v === "NULL";
const isNumber = (e: Expr | undefined, v: number) => e !== undefined && e.k === "number" && e.v === v;

/** The day a moment names when it names no time of day: `2026-01-31`, `2026-01-31 00:00:00`. */
const dayIn = (v: string): string | null => {
  const m = /^(\d{4}-\d{2}-\d{2})([ T]00:00(:00(\.0+)?)?)?$/.exec(v.trim());
  return m && nextDay(m[1]) ? m[1] : null;
};
const dayBefore = (day: string): string => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

/** The unit a format writes: a format that names the month and the year is the month. */
const FORMATS: Record<string, TimeBucket> = {
  "%Y-%m-%d": "day", "%F": "day", "YYYY-MM-DD": "day", "yyyy-MM-dd": "day",
  "%G-W%V": "week", "%Y-W%W": "week", "%x-W%v": "week", "%Y-W%V": "week", "IYYY-IW": "week", 'IYYY-"W"IW': "week",
  "%Y-%m": "month", "YYYY-MM": "month", "yyyy-MM": "month", "%Y%m": "month", "YYYYMM": "month", "%b %Y": "month", "%B %Y": "month",
  "Mon YYYY": "month", "MMM yyyy": "month", "%Y-%m-01": "month", "YYYY-MM-01": "month",
  "%Y": "year", "YYYY": "year", "yyyy": "year",
  "%m": "month-of-year", "MM": "month-of-year", "%B": "month-of-year", "%b": "month-of-year", "Month": "month-of-year", "Mon": "month-of-year",
  "%H": "hour-of-day", "HH24": "hour-of-day", "HH": "hour-of-day",
  "%w": "day-of-week", "%A": "day-of-week", "%a": "day-of-week", "D": "day-of-week", "Day": "day-of-week", "Dy": "day-of-week", "dddd": "day-of-week",
  "Q": "quarter-of-year",
};
const CUT_TO: Record<string, TimeBucket> = {
  day: "day", dd: "day", ddd: "day", week: "week", isoweek: "week", iso_week: "week", iw: "week", month: "month", mm: "month", mon: "month",
  quarter: "quarter", q: "quarter", qq: "quarter", year: "year", yyyy: "year", yy: "year",
};
const PART_OF: Record<string, TimeBucket> = {
  year: "year", yyyy: "year", yy: "year", month: "month-of-year", mm: "month-of-year", quarter: "quarter-of-year", qq: "quarter-of-year",
  hour: "hour-of-day", hh: "hour-of-day", dow: "day-of-week", isodow: "day-of-week", dayofweek: "day-of-week", weekday: "day-of-week", dw: "day-of-week",
};
const DATE_CALLS: Record<string, TimeBucket> = {
  YEAR: "year", TOYEAR: "year", MONTH: "month-of-year", TOMONTH: "month-of-year", MONTHNAME: "month-of-year", QUARTER: "quarter-of-year",
  TOQUARTER: "quarter-of-year", HOUR: "hour-of-day", TOHOUR: "hour-of-day", DAYOFWEEK: "day-of-week", WEEKDAY: "day-of-week",
  TODAYOFWEEK: "day-of-week", DAYNAME: "day-of-week", TOSTARTOFDAY: "day", TOSTARTOFWEEK: "week", TOMONDAY: "week", TOSTARTOFMONTH: "month",
  LAST_DAY: "month", TOYYYYMM: "month", TOSTARTOFQUARTER: "quarter", TOSTARTOFYEAR: "year",
};
const HOW_A_BUCKET_LOOKS: Record<TimeBucket, string> = {
  day: "days come back as 2026-01-31", week: "weeks come back as 2026-W05", month: "months come back as 2026-01", quarter: "quarters come back as 2026-Q1",
  year: "years come back as 2026", "day-of-week": "the days of the week come back as 0 (Sunday) to 6", "hour-of-day": "hours come back as 0 to 23",
  "month-of-year": "months come back as 1 to 12", "quarter-of-year": "quarters come back as 1 to 4",
};

/** The question an SQL text asks, as Visual would hold it, or why there is none. */
export function readSql(sql: string, ctx: ReadContext): SqlReading {
  try {
    const first = read(sql, ctx, ctx.before);
    // "This month" is written as two days, and in SQL of one's own they stay these two days: only the builder's own text keeps the words.
    if (first.sameText || !countsFromToday(first.query)) return first;
    return read(sql, ctx, withoutToday(ctx.before!));
  } catch (e) {
    if (e instanceof SqlNotRead) return { reads: false, why: e.message, ...(e instanceof KeyNotKnown ? { ask: e.ask } : {}) };
    throw e;
  }
}

const usesToday = (one: ComputedColumn) => isFormulaColumn(one) && /\bTODAY\s*\(/i.test(one.formula || "");
/** Something in the question counts from today: "this month", TODAY(). In SQL these are the days of today. */
export const countsFromToday = (q: VisualQuery): boolean => q.filters.some((f) => isRelativeDateOp(f.operator))
  || q.summarize.some((a) => a.where !== undefined && isRelativeDateOp(a.where.operator)) || (q.computed || []).some(usesToday);
const withoutToday = (q: VisualQuery): VisualQuery => ({
  ...q, filters: q.filters.filter((f) => !isRelativeDateOp(f.operator)), computed: (q.computed || []).filter((one) => !usesToday(one)),
});

function read(sql: string, ctx: ReadContext, before: VisualQuery | null | undefined): Extract<SqlReading, { reads: true }> {
  const dialect = dialectFor(ctx.connectionType);
  const notes: string[] = [];
  const note = (n: string) => { if (!notes.includes(n)) notes.push(n); };
  const answerBefore = before && before.from ? asRowsOf(before.from.sql, dialect) : null;

  /* ---- the rows it reads ---- */

  let text = sql.replace(/^\s+/, "");
  if (answerBefore && answerBefore.head && text.startsWith(answerBefore.head)) text = text.slice(answerBefore.head.length);
  const shown = (e: { at: number; end: number }) => {
    const words = text.slice(e.at, e.end).replace(/\s+/g, " ");
    return words.length > 60 ? `${words.slice(0, 57)}...` : words;
  };
  let s: Select = parseSelect(text, dialect);
  const isAnswerBefore = (inner: string) => answerBefore !== null && sameText(inner, answerBefore.body);
  // The builder sorts a question by its month from outside: SELECT * FROM (the question) ORDER BY. It is one question.
  let sortedOutside = false;
  if (s.from && s.from.k === "sub" && s.joins.length === 0 && !isAnswerBefore(s.from.sql) && s.items.length === 1 && s.items[0].expr.k === "star" && !s.distinct && !s.where && !s.having && s.groupBy.length === 0) {
    const outer = s;
    text = s.from.sql;
    s = parseSelect(text, dialect);
    if (s.limit !== undefined || (s.orderBy.length > 0 && outer.orderBy.length > 0)) throw new SqlNotRead("it reads from a query inside it");
    sortedOutside = outer.orderBy.length > 0;
    s = { ...s, orderBy: sortedOutside ? outer.orderBy : s.orderBy, limit: outer.limit, emptyWithoutPartner: outer.emptyWithoutPartner };
  }
  if (!s.from) throw new SqlNotRead("it reads no table");
  const answered = ctx.answered && ctx.answered.length === s.items.length && !s.items.some((i) => i.expr.k === "star") ? ctx.answered : [];
  let own: TableSchema, tableSchema: string | undefined, from: VisualQuery["from"], joins: WithoutJoins | null = null;
  if (s.joins.length > 0) {
    joins = withoutJoins(s, { schema: ctx.schema, dialect, before, standsOnce: ctx.standsOnce, answered });
    s = joins.select;
    own = joins.table;
    tableSchema = refForTable(own, ctx.schema).schema;
    if (joins.hasZeros) note("a row without a partner comes back empty, and not with a 0");
  } else if (s.from.k === "sub") {
    if (!isAnswerBefore(s.from.sql)) throw new SqlNotRead("it reads from a query inside it");
    from = before!.from!;
    own = { tableName: before!.table, tableType: "VIEW", columns: from.columns, primaryKeyColumns: [] };
  } else {
    own = tableNamed(s.from, ctx.schema);
    tableSchema = refForTable(own, ctx.schema).schema;
  }
  const isSameTable = Boolean(before && before.table === own.tableName && (before.tableSchema || undefined) === tableSchema);
  // From here on the columns of linked tables stand beside its own.
  const table = joins ? withLinkedColumns(own, joins.linked(), ctx.schema) : own;

  const kinds = columnKindsOf(table.columns) as Map<string, SqlLiteralKind>;
  const columnNamed = (name: string): string | undefined =>
    (kinds.has(name) ? name : table.columns.map((c) => c.columnName).find((c) => c.toLowerCase() === name.toLowerCase()));
  const same = (e: Expr) => spelled(e, (name) => columnNamed(name) || name.toLowerCase());
  const isTime = (column: string) => kinds.get(column) === "date" || kinds.get(column) === "timestamp";
  const ref = { name: table.tableName, schema: tableSchema };

  /* ---- asking the builder ---- */

  const options: BuildSqlOptions = { connectionType: ctx.connectionType, columnKinds: kinds, paramTypes: ctx.paramTypes, today: ctx.today };
  const computed: ComputedColumn[] = [];
  const plain = { table: table.tableName, tableSchema, filters: [], summarize: [], groupBy: [], sort: [], limit: 0 };
  /** What the builder writes for a part of a question, taken apart; null where it writes something this file does not read. */
  const built = (part: Partial<VisualQuery>): Select | null => {
    try { return parseSelect(buildSql({ ...plain, computed, ...part }, options), dialect); } catch (e) { if (e instanceof SqlNotRead || e instanceof RangeError) return null; throw e; }
  };
  const exprOf = (part: string): string => same(parseExpr(part, dialect));

  /* ---- columns ---- */

  /** The column a part is, a date read as its day included. */
  const columnOf = (e: Expr): { column: string; asDay: boolean } | null => {
    if (e.k === "column") { const column = columnNamed(e.name); return column ? { column, asDay: false } : null; }
    const inner = e.k === "cast" && isMomentType(e.to) ? e.arg
      : e.k === "call" && ["DATE", "TODATE", "TRUNC", "TODATE32"].includes(e.name) && e.args.length === 1 ? e.args[0] : null;
    const cast = inner ? columnOf(inner) : null;
    if (cast && isTime(cast.column)) return { column: cast.column, asDay: e.k !== "cast" || /^DATE(\(|$)/.test(e.to) || cast.asDay };
    if (dialect !== "sqlite" || e.k !== "call" || e.name !== "DATE") return null;
    const named = partsOf(e).find((x) => x.k === "column");
    const column = named && named.k === "column" ? columnNamed(named.name) : undefined;
    return column && isTime(column) && same(e) === exprOf(dateExpr(column, dialect)) ? { column, asDay: false } : null;
  };

  const FUNCTION_NAMES = FORMULA_FUNCTIONS.map((f) => f.name);
  /** The part without what only turns it into a number: `CAST(x AS DECIMAL(31,4))`, `NULLIF(x, 0)`. */
  const bare = (e: Expr): Expr => {
    if (e.k === "cast" && isNumericType(e.to)) return bare(e.arg);
    if (e.k === "call" && e.name === "NULLIF" && isNumber(e.args[1], 0)) return bare(e.args[0]);
    if (e.k === "call" && ["TOFLOAT64", "TODECIMAL64"].includes(e.name)) return bare(e.args[0]);
    return e;
  };

  /** An expression in the words of the Compute step's formula, or null when a formula has none for it. */
  const formulaOf = (e: Expr, top = true): string | null => {
    const all = (list: Expr[]): string[] | null => {
      const out = list.map((x) => formulaOf(x, false));
      return out.some((x) => x === null) ? null : (out as string[]);
    };
    const inside = (words: string | null) => (words === null || top ? words : `(${words})`);
    const called = (fn: string, list: Expr[]) => { const a = all(list); return a && `${fn}(${a.map((x) => x.replace(/^\((.*)\)$/, (w, i: string) => (balanced(i) ? i : w))).join(", ")})`; };
    const column = columnOf(e);
    if (column) {
      if (/^[A-Za-z_]\w*$/.test(column.column) && !FUNCTION_NAMES.concat("AND", "OR", "NOT").includes(column.column.toUpperCase())) return column.column;
      return column.column.includes("]") ? null : `[${column.column}]`;
    }
    switch (e.k) {
      case "number": return e.v < 0 ? inside(String(e.v)) : String(e.v);
      case "text": return `'${e.v.replace(/'/g, "''")}'`;
      case "moment": { const day = dayIn(e.v); return day && `'${day}'`; }
      case "cast":
        if (isNumericType(e.to)) return formulaOf(e.arg, top);
        return e.arg.k === "text" && isMomentType(e.to) && dayIn(e.arg.v) ? `'${dayIn(e.arg.v)}'` : null;
      case "op": {
        const [l, r] = e.args;
        if (e.op === "NEG") { const a = all(e.args); return a && inside(`-${a[0]}`); }
        if (e.op === "NOT") { const a = all(e.args); return a && inside(`NOT ${a[0]}`); }
        // The bands of a number: FLOOR(x / 10) * 10.
        if (e.op === "*" && l.k === "call" && l.name === "FLOOR" && l.args[0].k === "op" && l.args[0].op === "/" && r.k === "number" && isNumber(l.args[0].args[1], r.v)) {
          const x = formulaOf(bare(l.args[0].args[0]));
          return x && `BIN(${x}, ${r.v})`;
        }
        if (e.op === "/") {
          if (WHOLE_DIVISION.includes(dialect) && l.k !== "cast" && !(l.k === "op" && partsOf(l).some((x) => x.k === "number" && x.v % 1 !== 0)) && r.k !== "cast") note("a division keeps its decimals");
          const a = all([bare(l), bare(r)]);
          return a && inside(`${a[0]} / ${a[1]}`);
        }
        if (e.op === "||") return joined(flatJoin(e));
        if (e.op === "IN") {
          const a = all(e.args);
          return a && inside(a.slice(1).map((v) => `${a[0]} = ${v}`).join(" OR "));
        }
        if (e.op === "BETWEEN") { const a = all(e.args); return a && inside(`${a[0]} >= ${a[1]} AND ${a[0]} <= ${a[2]}`); }
        if (e.op === "=" && r.k === "word" && r.v !== "NULL") { const a = formulaOf(l, false); return a && (r.v === "TRUE" ? a : inside(`NOT ${a}`)); }
        if (!["AND", "OR", "+", "-", "*", "=", "<>", "<", "<=", ">", ">="].includes(e.op)) return null;
        const a = all(e.args);
        return a && inside(a.join(` ${e.op} `));
      }
      case "case": {
        const whens = e.of ? e.whens.map((w) => ({ when: { k: "op", op: "=", args: [e.of, w.when], at: w.when.at, end: w.when.end } as Expr, then: w.then })) : e.whens;
        const values = whens.reduce<Expr[]>((list, w) => [...list, w.when, w.then], []);
        if (e.otherwise && !isNull(e.otherwise)) values.push(e.otherwise);
        return called(values.length === 3 ? "IF" : "CASE", values);
      }
      case "call": {
        if (e.distinct || e.over || e.where || e.within || e.more) return null;
        if (e.name === "ROUND" || e.name === "ABS") return called(e.name, e.args.map(bare));
        if (["COALESCE", "IFNULL", "NVL", "ISNULL"].includes(e.name)) return called("COALESCE", e.args);
        if (["IF", "IIF"].includes(e.name) && e.args.length === 3) return called("IF", e.args);
        if (e.name === "CONCAT") return joined(e.args);
        if (["DATE_DIFF", "DATEDIFF", "DATEADD"].includes(e.name)) {
          const unit = e.args[0], days = (unit.k === "text" ? unit.v : unit.k === "column" ? unit.name : "").toLowerCase() === "day";
          if (e.name !== "DATEADD" && e.args.length === 3 && days) return called("DAYS", e.args.slice(1));
          return e.name === "DATEDIFF" && e.args.length === 2 ? called("DAYS", [e.args[1], e.args[0]]) : null;
        }
        return null;
      }
      default: return null;
    }
  };
  const flatJoin = (e: Expr): Expr[] => (e.k === "op" && e.op === "||" ? e.args.reduce<Expr[]>((all, a) => [...all, ...flatJoin(a)], []) : [e]);
  /** Texts put together. The builder writes each as COALESCE(text, '') and a number as its text. */
  const joined = (parts: Expr[]): string | null => {
    const words = parts.map((p) => {
      let x = p;
      if (x.k === "call" && x.name === "COALESCE" && x.args.length === 2 && x.args[1].k === "text" && x.args[1].v === "") x = x.args[0];
      if (x.k === "cast" && isTextType(x.to)) x = x.arg;
      if (x.k === "call" && ["TOSTRING", "TO_CHAR"].includes(x.name) && x.args.length === 1) x = x.args[0];
      return formulaOf(x);
    });
    return words.some((w) => w === null) ? null : `CONCAT(${words.join(", ")})`;
  };

  const writes = (one: ComputedColumn): string | null => {
    const q = built({ computed: [one], summarize: [{ aggregation: "MIN", field: one.name }] });
    const min = q && q.items[0].expr;
    return min && min.k === "call" ? same(min.args[0]) : null;
  };
  const madeBefore = isSameTable ? computedColumnsOf(before!.computed, kinds) : [];
  /** The column an expression works out: one that is there already, or a new one under `name`. */
  const worksOut = (e: Expr, name?: string): string | null => {
    const spelling = same(e);
    for (const one of [...computed, ...madeBefore]) {
      if ((name && one.name !== name) || writes(one) !== spelling) continue;
      if (!computed.includes(one)) computed.push(one);
      return one.name;
    }
    const taken = (n: string) => columnNamed(n) !== undefined || computed.some((one) => one.name === n);
    if (name && taken(name)) return null;
    const formula = formulaOf(e);
    if (formula === null || !parseFormula(formula, kinds).ok) return null;
    // Without a name of its own it is called what it says: "qty / 2".
    const said = formula.replace(/[[\]]/g, "").slice(0, 40).trim();
    let called = name || said;
    for (let n = 2; taken(called); n++) called = `${said} ${n}`;
    const operand = (x: Expr): string | null => {
      const v = bare(x), column = columnOf(v);
      return column && kinds.get(column.column) === "number" ? column.column : v.k === "number" ? String(v.v) : null;
    };
    if (e.k === "op" && ["+", "-", "*", "/"].includes(e.op)) {
      const left = operand(e.args[0]), right = operand(e.args[1]);
      if (left !== null && right !== null && (columnOf(bare(e.args[0])) || columnOf(bare(e.args[1])))) {
        computed.push({ name: called, left, operator: e.op, right });
        return called;
      }
    }
    computed.push({ name: called, left: "", operator: "", right: "", formula });
    return called;
  };

  /* ---- conditions ---- */

  /** Outside a sum a new worked-out column would stand in the list of rows too. */
  let mayWorkOut = true;
  const fieldOf = (e: Expr): string | null => {
    const column = columnOf(e);
    if (column) return column.column;
    const spelling = same(e), there = computed.find((one) => writes(one) === spelling);
    return there ? there.name : mayWorkOut && e.k !== "text" && e.k !== "number" ? worksOut(e) : null;
  };
  const valueOf = (e: Expr): string | null => {
    if (e.k === "number") return String(e.v);
    if (e.k === "text" || e.k === "moment") return e.v;
    if (e.k === "param") return `\${${e.name}}`;
    if (e.k === "word" && e.v !== "NULL") return e.v.toLowerCase();
    if (e.k === "cast" && isMomentType(e.to)) return valueOf(e.arg);
    if (e.k !== "call") return null;
    if (["TODATE", "TODATETIME", "DATE", "TIMESTAMP"].includes(e.name) && e.args.length === 1) return valueOf(e.args[0]);
    const format = e.args[1];
    if (e.name === "TO_DATE" && e.args.length === 2 && format.k === "text" && format.v.toUpperCase() === "YYYY-MM-DD") return valueOf(e.args[0]);
    return null;
  };
  const isParam = (v: string) => /^\$\{\w+\}$/.test(v);
  const filterOf = (column: string, operator: string, value = "", more: Partial<Filter> = {}): Filter => ({ column, operator, value, ...more });

  type Compared = { column: string; asDay: boolean; op: string; value: string };
  /** `column op value`, the column first. */
  const compared = (e: Expr): Compared | null => {
    if (e.k !== "op" || !OPERATOR[e.op]) return null;
    const [l, r] = e.args, left = columnOf(l), right = columnOf(r);
    if (left && !right) { const value = valueOf(r); return value === null ? null : { ...left, op: e.op, value }; }
    if (right && !left) { const value = valueOf(l); return value === null ? null : { ...right, op: FLIPPED[e.op], value }; }
    return null;
  };

  /** Two conditions that are one span of days: `c >= a AND c < b`. */
  const spanOf = (a: Expr, b: Expr): Filter | null => {
    let low = compared(a), high = compared(b);
    if (low && low.op.startsWith("<")) [low, high] = [high, low];
    if (!low || !high || low.column !== high.column || !isTime(low.column) || !low.op.startsWith(">") || !high.op.startsWith("<")) return null;
    const isDate = kinds.get(low.column) === "date" || low.asDay;
    let from: string | null, to: string | null;
    if (isParam(low.value)) from = low.op === ">=" && isDayParam(low.value, ctx.paramTypes) ? low.value : null;
    else { from = dayIn(low.value); if (from && low.op === ">") { if (isDate) from = nextDay(from); else note(WHOLE_DAYS); } }
    if (isParam(high.value)) {
      const named = high.value.slice(2, -1), base = named.slice(0, -NEXT_DAY_SUFFIX.length);
      to = high.op === "<" && named.endsWith(NEXT_DAY_SUFFIX) && isDayParam(`\${${base}}`, ctx.paramTypes) ? `\${${base}}` : null;
    } else { to = dayIn(high.value); if (to && high.op === "<") to = dayBefore(to); else if (to && !isDate) note(WHOLE_DAYS); }
    if (!from || !to) return null;
    return from === to ? filterOf(low.column, "equals", from) : filterOf(low.column, "between", from, { valueTo: to });
  };

  const comparison = (e: Extract<Expr, { k: "op" }>): Filter | null => {
    const [l, r] = e.args;
    const one = compared(e);
    if (one && isTime(one.column)) {
      const isDate = kinds.get(one.column) === "date" || one.asDay, day = dayIn(one.value);
      if (isParam(one.value)) {
        const named = one.value.slice(2, -1), base = `\${${named.slice(0, -NEXT_DAY_SUFFIX.length)}}`;
        if (named.endsWith(NEXT_DAY_SUFFIX) && isDayParam(base, ctx.paramTypes) && (one.op === ">=" || one.op === "<")) {
          return filterOf(one.column, one.op === ">=" ? "greater_than" : "less_or_equal", base);
        }
        if ((one.op === ">" || one.op === "<=") && !isDate && isDayParam(one.value, ctx.paramTypes)) note(WHOLE_DAYS);
      } else if (day && !isDate && one.op !== ">=" && one.op !== "<") {
        note(WHOLE_DAYS);
        // After midnight of a day is that day too.
        if (one.op === ">") return filterOf(one.column, "greater_or_equal", day);
      }
      return filterOf(one.column, OPERATOR[one.op], day || one.value);
    }
    if (one) {
      if (one.value.trim() === "") throw new SqlNotRead("it looks for an empty text");
      return filterOf(one.column, OPERATOR[one.op], one.value);
    }
    const left = columnOf(l), right = columnOf(r);
    if (left && right) {
      if (isTime(left.column) !== isTime(right.column)) return null;
      if (isTime(left.column)) note(WHOLE_DAYS);
      return filterOf(left.column, OPERATOR[e.op], "", { valueColumn: right.column });
    }
    // The builder counts the days from one date to the other: DATEDIFF(...) > 0.
    if (isNumber(r, 0)) {
      const times = partsOf(l).reduce<string[]>((all, x) => { const c = x.k === "column" ? columnNamed(x.name) : undefined; return c && isTime(c) && !all.includes(c) ? [...all, c] : all; }, []);
      if (times.length === 2) {
        for (const [a, b] of [times, [times[1], times[0]]]) {
          const f = filterOf(a, OPERATOR[e.op], "", { valueColumn: b }), q = built({ filters: [f] });
          if (q && q.where && same(q.where) === same(e)) return f;
        }
      }
    }
    // The years of a date: YEAR(c) = 2026.
    const part = bucketOf(l);
    if (part && part.bucket === "year") {
      const year = valueOf(r);
      if (year && /^\d{4}$/.test(year)) {
        const first = `${year}-01-01`, last = `${year}-12-31`;
        if (e.op === "=") return filterOf(part.column, "between", first, { valueTo: last });
        if (e.op === ">=" || e.op === "<") return filterOf(part.column, OPERATOR[e.op], first);
        if (e.op === ">" || e.op === "<=") return filterOf(part.column, OPERATOR[e.op], last);
      }
      return null;
    }
    // A worked-out number beside a value.
    const field = part ? null : fieldOf(l), value = valueOf(r);
    return field && value !== null && value.trim() !== "" ? filterOf(field, OPERATOR[e.op], value) : null;
  };

  const LOWER = ["LOWER", "UPPER", "LOWERUTF8", "UPPERUTF8", "LCASE", "UCASE"];
  const like = (e: Extract<Expr, { k: "op" }>): Filter | null => {
    const inner = (x: Expr) => (x.k === "call" && LOWER.includes(x.name) && x.args.length === 1 ? x.args[0] : x);
    const [l, r, esc] = e.args, column = columnOf(inner(l)), pattern = inner(r);
    if (!column || pattern.k !== "text" || pattern.v.includes("${")) return null;
    const ignoresCase = e.op === "ILIKE" || inner(l) !== l || LIKE_IGNORES_CASE.includes(dialect);
    const escape = esc && esc.k === "text" ? esc.v : ["mysql", "mariadb", "postgres", "clickhouse"].includes(dialect) ? "\\" : "";
    let value = "", starts = false, ends = false;
    for (let i = 0; i < pattern.v.length; i++) {
      const c = pattern.v[i];
      if (escape && c === escape && i + 1 < pattern.v.length) { value += pattern.v[++i]; continue; }
      if (c === "_") return null;
      if (c !== "%") { value += c; continue; }
      if (i === 0) starts = true;
      else if (i === pattern.v.length - 1) ends = true;
      else return null;
    }
    if (value.trim() === "") return null;
    if (!ignoresCase) note("a search for a text takes capitals and small letters as the same");
    return starts || ends ? filterOf(column.column, starts && ends ? "contains" : ends ? "starts_with" : "ends_with", value) : filterOf(column.column, "equals", value);
  };

  /** One row of the Filter step, or null when a condition is not one. */
  const filterIn = (e: Expr): Filter | null => {
    const column = columnOf(e);
    if (column) return kinds.get(column.column) === "boolean" ? filterOf(column.column, "equals", "true") : null;
    if (e.k !== "op") return null;
    if (e.op === "AND") { const two = flat(e, "AND"); return two.length === 2 ? spanOf(two[0], two[1]) : null; }
    if (e.op === "OR") {
      const parts = flat(e, "OR");
      // A row a checkbox of the filter bar switches: (${p} IS NULL OR ${p} = FALSE OR condition), or (${p} = TRUE OR condition).
      const box = (x: Expr, wanted: string): string | null => {
        if (x.k !== "op") return null;
        const [p, v] = x.args;
        if (p.k !== "param") return null;
        if (wanted === "null") return x.op === "IS NULL" ? p.name : null;
        return x.op === "=" && valueOf(v) !== null && ["true", "1"].includes(valueOf(v)!) === (wanted === "true") ? p.name : null;
      };
      if (parts.length === 3 && box(parts[0], "null") && box(parts[0], "null") === box(parts[1], "false")) {
        const inner = filterIn(parts[2]);
        return inner && { ...inner, switchParam: box(parts[0], "null")!, switchOn: "on" };
      }
      if (parts.length === 2 && box(parts[0], "true")) {
        const inner = filterIn(parts[1]);
        return inner && { ...inner, switchParam: box(parts[0], "true")!, switchOn: "off" };
      }
      // Not on a day: before it, or after it.
      const [a, b] = parts.length === 2 ? parts.map(compared) : [null, null];
      if (a && b && a.column === b.column && isTime(a.column) && a.op === "<" && b.op === ">=" && dayIn(a.value) && dayIn(b.value) === nextDay(dayIn(a.value)!)) {
        return filterOf(a.column, "not_equals", dayIn(a.value)!);
      }
      if (a && b && a.column === b.column && a.op === "<" && b.op === ">=" && isDayParam(a.value, ctx.paramTypes) && b.value === nextDayRef(a.value)) {
        return filterOf(a.column, "not_equals", a.value);
      }
      return null;
    }
    if (e.op === "NOT") {
      const inner = filterIn(e.args[0]);
      if (!inner || !OPPOSITE[inner.operator]) return null;
      return inner.operator === "equals" && inner.value === "true" ? { ...inner, value: "false" } : { ...inner, operator: OPPOSITE[inner.operator] };
    }
    if (e.op === "IS NULL") { const c = columnOf(e.args[0]); return c && filterOf(c.column, "is_null"); }
    if (e.op === "IN") {
      const field = columnOf(e.args[0]), values = e.args.slice(1).map(valueOf);
      if (!field || values.some((v) => v === null || v.trim() === "")) return null;
      return filterOf(field.column, "in", asList(values as string[]));
    }
    if (e.op === "BETWEEN") {
      const c = columnOf(e.args[0]), from = valueOf(e.args[1]), to = valueOf(e.args[2]);
      if (!c || from === null || to === null) return null;
      if (isTime(c.column) && kinds.get(c.column) === "timestamp" && !c.asDay && (dayIn(to) || isDayParam(to, ctx.paramTypes))) note(WHOLE_DAYS);
      return filterOf(c.column, "between", isTime(c.column) ? dayIn(from) || from : from, { valueTo: isTime(c.column) ? dayIn(to) || to : to });
    }
    if (e.op === "LIKE" || e.op === "ILIKE") return like(e);
    return OPERATOR[e.op] ? comparison(e) : null;
  };

  /** The rows of the filter step before, each group with what it writes. */
  const rowsBefore = (): { rows: Filter[]; terms: string[] }[] => {
    if (!isSameTable) return [];
    const groups: Filter[][] = [];
    before!.filters.forEach((f, i) => { if (i === 0 || f.join !== "or") groups.push([f]); else groups[groups.length - 1].push(f); });
    return groups.map((rows) => {
      const q = built({ filters: rows, computed: madeBefore });
      return { rows, terms: q && q.where ? flat(q.where, "AND").map(same) : [] };
    }).filter((g) => g.terms.length > 0);
  };

  const conditions = (e: Expr): Filter[] => {
    const refused = (x: Expr) => new SqlNotRead(`it filters by "${shown(x)}"`);
    const terms = flat(e, "AND"), known = rowsBefore(), filters: Filter[] = [];
    for (let i = 0; i < terms.length;) {
      const there = known.find((g) => g.terms.every((t, k) => terms[i + k] && same(terms[i + k]) === t));
      if (there) {
        filters.push(...there.rows);
        there.rows.forEach((f) => { const one = madeBefore.find((c) => c.name === f.column); if (one && !computed.includes(one)) computed.push(one); });
        i += there.terms.length;
        continue;
      }
      const term = terms[i];
      // WHERE 1 = 1 AND ..., WHERE TRUE AND ...: what people write so that each condition can start with AND.
      if ((term.k === "word" && term.v === "TRUE") || (term.k === "op" && term.op === "=" && isNumber(term.args[0], 1) && isNumber(term.args[1], 1))) { i++; continue; }
      const span = terms[i + 1] ? spanOf(term, terms[i + 1]) : null;
      if (span) { filters.push(span); i += 2; continue; }
      const one = filterIn(term);
      if (one) { filters.push(one); i++; continue; }
      if (term.k !== "op" || term.op !== "OR") throw refused(term);
      flat(term, "OR").forEach((x, k) => {
        const f = filterIn(x);
        if (!f) throw refused(x);
        filters.push(k > 0 ? { ...f, join: "or" } : f);
      });
      i++;
    }
    return filters;
  };

  /* ---- groups ---- */

  type Group = { column: string; bucket?: TimeBucket; bin?: NonNullable<VisualQuery["groupByNumericBuckets"]>[string] };

  /** The month, the weekday, ... of a date. */
  const bucketOf = (e: Expr): Group | null => {
    const times = partsOf(e).reduce<string[]>((all, x) => { const c = x.k === "column" ? columnNamed(x.name) : undefined; return c && !all.includes(c) ? [...all, c] : all; }, []);
    if (times.length !== 1 || e.k === "column") return null;
    const column = times[0], spelling = same(e);
    const exact = BUCKETS.find((b) => exprOf(bucketExpr(column, b, dialect, ref)) === spelling);
    if (exact) return { column, bucket: exact };
    const unit = unitOf(e);
    return unit && { column, bucket: unit };
  };
  /** The unit an everyday form cuts a date to. */
  const unitOf = (e: Expr): TimeBucket | null => {
    if (e.k === "cast") return columnOf(e.arg) ? (/^DATE(\(|$)/.test(e.to) ? "day" : null) : unitOf(e.arg);
    // YEAR(d) || '-Q' || QUARTER(d): the year, and a part of it beside it.
    const joined = e.k === "op" && e.op === "||" ? flatJoin(e) : e.k === "call" && e.name === "CONCAT" ? e.args : [];
    if (joined.length > 1) {
      const units = joined.filter((a) => a.k !== "text").map((a) => unitOf(a.k === "call" && a.name === "LPAD" ? a.args[0] : a));
      if (units.length !== 2 || !units.includes("year")) return null;
      return units.includes("quarter-of-year") ? "quarter" : units.includes("month-of-year") ? "month" : null;
    }
    if (e.k !== "call" || e.over || e.where || e.distinct) return null;
    const words = e.args.filter((a) => a.k === "text" || (a.k === "column" && !columnNamed(a.name))).map((a) => (a.k === "text" ? a.v : a.k === "column" ? a.name : ""));
    const date = e.args.find((a) => columnOf(a));
    if (!date) return e.args.length === 1 && ["DATE", "TODATE", "TO_NUMBER"].includes(e.name) ? unitOf(e.args[0]) : null;
    if (["DATE_TRUNC", "DATETRUNC", "TRUNC"].includes(e.name) && words.length === 1) return CUT_TO[words[0].toLowerCase()] || null;
    if (["EXTRACT", "DATE_PART", "DATEPART"].includes(e.name) && words.length === 1) return PART_OF[words[0].toLowerCase()] || null;
    if (["STRFTIME", "TO_CHAR", "DATE_FORMAT", "FORMAT", "FORMATDATETIME"].includes(e.name) && words.length === 1) return FORMATS[words[0].trim()] || null;
    if (["DATE", "TODATE", "TRUNC"].includes(e.name) && e.args.length === 1) return "day";
    return words.length === 0 ? DATE_CALLS[e.name] || null : null;
  };

  const groupOf = (e: Expr, name?: string): Group | null => {
    const column = columnOf(e);
    if (column && (!column.asDay || kinds.get(column.column) === "date")) return { column: column.column };
    const bucket = bucketOf(e);
    if (bucket) {
      if (bucket.bucket && same(e) !== exprOf(bucketExpr(bucket.column, bucket.bucket, dialect, ref))) note(HOW_A_BUCKET_LOOKS[bucket.bucket]);
      return bucket;
    }
    // The bands of a number: FLOOR(x / 10) * 10.
    if (e.k === "op" && e.op === "*" && e.args[0].k === "call" && e.args[0].name === "FLOOR" && e.args[1].k === "number") {
      const by = e.args[0].args[0], width = e.args[1].v;
      const inner = by && by.k === "op" && by.op === "/" && isNumber(by.args[1], width) ? columnOf(bare(by.args[0])) : null;
      if (inner && kinds.get(inner.column) === "number" && width > 0) {
        const was = isSameTable ? before!.groupByNumericBuckets?.[inner.column] : undefined;
        const q = was && built({ filters: before!.filters, computed: madeBefore, groupBy: [inner.column], groupByNumericBuckets: { [inner.column]: was } });
        return { column: inner.column, bin: was && q && same(q.items[0].expr) === same(e) ? was : { width } };
      }
    }
    const made = e.k === "number" || e.k === "text" ? null : worksOut(e, name && !columnNamed(name) ? name : undefined);
    return made ? { column: made } : null;
  };

  /* ---- sums ---- */

  const isAggregate = (e: Expr): boolean => e.k === "call"
    && (AGGREGATES.includes(e.name) || ["MEAN", "AVGORNULL", "PERCENTILE_CONT", "QUANTILE", "QUANTILEEXACTINCLUSIVE", "QUANTILE_CONT", "RANK", "DENSE_RANK", "ROW_NUMBER"].includes(e.name) || e.over !== undefined);
  const hasAggregate = (e: Expr) => partsOf(e).some(isAggregate);

  /** `AVG(CASE WHEN ... THEN 100 ELSE 0 END)`: the percentage of the rows that meet the condition; `all`: what such a row counts. */
  const percentIn = (e: Expr, all: number): Aggregate | null => {
    if (e.k !== "call" || !["AVG", "MEAN", "AVGORNULL"].includes(e.name) || e.over || e.where || e.distinct || !e.args[0]) return null;
    const of = bare(e.args[0]);
    if (of.k !== "case" || of.of || of.whens.length !== 1 || !isNumber(of.whens[0].then, all) || !isNumber(of.otherwise, 0)) return null;
    const where = whereOf(of.whens[0].when);
    return where ? { aggregation: "PERCENT", field: "*", where } : null;
  };
  /** The same worked out by hand: `100.0 * COUNT(CASE WHEN ... THEN 1 END) / COUNT(*)`, `100 * AVG(CASE WHEN ... THEN 1 ELSE 0 END)`. */
  const percentByHand = (e: Expr, name?: string): Aggregate | null => {
    let counted: Aggregate | null = null;
    const spell = (x: Expr): string => {
      const b = bare(x);
      if (b.k === "call" && b.name === "ROUND") return spell(b.args[0]);
      if (b.k === "op" && (b.op === "*" || b.op === "/")) return `(${spell(b.args[0])}${b.op}${spell(b.args[1])})`;
      if (b.k === "number") return String(b.v);
      if (!isAggregate(b)) return "?";
      const share = percentIn(b, 1), sum = share ?? sumOf(b, name);
      if (!sum || (sum.aggregation !== "COUNT" && !share) || sum.field !== "*") return "?";
      if (!sum.where) return "N";
      if (counted) return "?";
      counted = { aggregation: "PERCENT", field: "*", where: sum.where };
      return share ? "A" : "C";
    };
    const isPercent = ["((100*C)/N)", "((C*100)/N)", "((C/N)*100)", "(100*(C/N))", "(100*A)", "(A*100)"].includes(spell(e));
    if (isPercent && partsOf(e).some((x) => x.k === "call" && x.name === "ROUND")) note(NOT_ROUNDED);
    return isPercent ? counted : null;
  };

  /** `COUNT(*)`, `SUM(x)`, `SUM(CASE WHEN ... THEN x END)`, `AVG(a * b)`: one line of the Summarize step. */
  const sumOf = (e: Expr, name?: string): Aggregate | null => {
    if (e.k === "cast" && isNumericType(e.to) && hasAggregate(e.arg)) return sumOf(e.arg, name);
    if (e.k === "call" && e.name === "ROUND" && hasAggregate(e.args[0])) { note(NOT_ROUNDED); return sumOf(e.args[0], name); }
    if (e.k === "op") return percentByHand(e, name);
    if (e.k !== "call" || e.over) return null;
    let fn = e.name === "MEAN" || e.name === "AVGORNULL" ? "AVG" : e.name, arg = e.args[0];
    if (["PERCENTILE_CONT", "QUANTILE", "QUANTILE_CONT", "QUANTILEEXACTINCLUSIVE"].includes(fn)) {
      const half = [...e.args, ...(e.more || [])];
      if (!half.some((x) => isNumber(x, 0.5))) return null;
      arg = e.within ? e.within[0].by : half.filter((x) => !isNumber(x, 0.5))[0];
      fn = "MEDIAN";
      if (!medianExpr("x", dialect)) return null;
    }
    if (!AGGREGATES.includes(fn) || !arg || (e.args.length > 1 && fn !== "MEDIAN")) return null;
    if (e.distinct) { if (fn !== "COUNT") return null; fn = "COUNT DISTINCT"; }
    const where = e.where;
    if (fn === "AVG" || fn === "MEDIAN" || fn === "SUM") arg = bare(arg);
    if (fn === "MEDIAN" && arg.k === "cast") arg = arg.arg;
    const spelling = same(arg), known = [...computed, ...madeBefore].find((one) => writes(one) === spelling);
    if (known && !where) return { aggregation: fn, field: worksOut(arg, known.name)! };
    const percent = percentIn(e, 100);
    if (percent) return percent;
    if (fn === "AVG" && !where && isNumber(arg, 100)) return { aggregation: "PERCENT", field: "*" };
    if (arg.k === "case" && !arg.of && arg.whens.length === 1 && !where) {
      const none = !arg.otherwise || isNull(arg.otherwise) || (fn === "SUM" && isNumber(arg.otherwise, 0));
      const then = arg.whens[0].then, condition = none ? whereOf(arg.whens[0].when) : null;
      if (condition) {
        if (fn === "SUM" && isNumber(then, 1)) return { aggregation: "COUNT", field: "*", where: condition };
        if (fn === "COUNT" && (then.k === "number" || then.k === "text" || then.k === "star")) return { aggregation: "COUNT", field: "*", where: condition };
        const field = fieldFor(then, fn, name);
        return field === null ? null : { aggregation: fn, field, where: condition };
      }
    }
    let condition: Aggregate["where"];
    if (where) { const read = whereOf(where); if (!read) return null; condition = read; }
    const more = condition ? { where: condition } : {};
    if (fn === "COUNT" && (arg.k === "star" || arg.k === "number")) return { aggregation: "COUNT", field: "*", ...more };
    const field = fieldFor(arg, fn, name);
    return field === null ? null : { aggregation: fn, field, ...more };
  };
  const fieldFor = (e: Expr, fn: string, name?: string): string | null => {
    const column = columnOf(e);
    if (column) return column.asDay && kinds.get(column.column) === "timestamp" ? null : column.column;
    // "revenue_sum" is the sum of a column called revenue: the name the builder gave says what the column was called.
    const ending = `_${fn.toLowerCase()}`;
    const own = name && name.endsWith(ending) ? name.slice(0, -ending.length) : undefined;
    return worksOut(e, own && !columnNamed(own) ? own : undefined) || worksOut(e);
  };
  const whereOf = (e: Expr): Aggregate["where"] | null => {
    const f = filterIn(e);
    if (!f || f.switchParam) return null;
    return { column: f.column, operator: f.operator, value: f.value, ...(f.valueTo !== undefined ? { valueTo: f.valueTo } : {}), ...(f.valueColumn ? { valueColumn: f.valueColumn } : {}) };
  };

  /** One line of the Summarize step, a share, a running total and a rank included. */
  const aggregateIn = (e: Expr, groups: Partial<VisualQuery>, name?: string): Aggregate | null => {
    const one = sumOf(e, name);
    if (one) return one;
    const inner = partsOf(e).find((x) => isAggregate(x) && x.k === "call" && !x.over && !["RANK", "DENSE_RANK", "ROW_NUMBER"].includes(x.name));
    const base = inner && sumOf(inner, name);
    if (!base) return null;
    const ways: Partial<Aggregate>[] = [{ share: true }, { runningTotal: true }, { quickCalc: "change" }, { quickCalc: "moving" }, { quickCalc: "rank" }];
    for (const way of ways) {
      const q = built({ ...groups, summarize: [{ ...base, ...way }] });
      if (q && same(q.items[q.items.length - 1].expr) === same(e)) return { ...base, ...way };
    }
    // The same by hand: 100 * SUM(x) / SUM(SUM(x)) OVER (), SUM(SUM(x)) OVER (ORDER BY month), RANK() OVER (ORDER BY SUM(x) DESC).
    const spelling = same(inner!), over = partsOf(e).find((x) => x.k === "call" && x.over !== undefined) as Extract<Expr, { k: "call" }> | undefined;
    if (!over || !over.over || over.over.by.length > 0) return null;
    const isTotal = over.name === "SUM" && same(bare(over.args[0])) === spelling;
    if (isTotal && over.over.order.length === 0) {
      const share = (x: Expr): string => {
        const b = bare(x);
        if (b.k === "call" && b.name === "ROUND") { note(NOT_ROUNDED); return share(b.args[0]); }
        if (b === over) return "T";
        if (b.k === "op" && (b.op === "*" || b.op === "/")) return `(${share(b.args[0])}${b.op}${share(b.args[1])})`;
        return b.k === "number" ? String(b.v) : same(b) === spelling ? "S" : "?";
      };
      return ["((100*S)/T)", "((S*100)/T)", "((S/T)*100)", "(100*(S/T))"].includes(share(e)) ? { ...base, share: true } : null;
    }
    if (over !== bare(e) || over.over.order.length !== 1) return null;
    const key = over.over.order[0];
    if (isTotal && !key.down && ["", "ROWS UNBOUNDED PRECEDING", "ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW"].includes(over.over.frame)
      && groups.groupBy!.length === 1 && groups.groupByBuckets![groups.groupBy![0]]) return { ...base, runningTotal: true };
    return over.name === "RANK" && key.down && same(bare(key.by)) === spelling ? { ...base, quickCalc: "rank" } : null;
  };

  /* ---- the question ---- */

  const query: VisualQuery = { kind: "table", table: table.tableName, tableSchema, filters: [], summarize: [], groupBy: [], sort: [] };
  if (from) query.from = from;
  const names: Record<string, string> = {};
  const nameAt = (i: number): string | undefined => s.items[i].name || answered[i];
  /** The name each shown part has in the Sort step. */
  const sorts: string[] = [];
  const isGrouped = s.distinct || s.groupByAll || s.groupBy.length > 0 || s.items.some((i) => hasAggregate(i.expr));

  if (isGrouped) {
    const keyOf = (e: Expr): Expr => {
      if (e.k === "number" && s.items[e.v - 1]) return s.items[e.v - 1].expr;
      if (e.k === "column" && !columnNamed(e.name)) { const item = s.items.find((i) => (i.name || "").toLowerCase() === e.name.toLowerCase()); if (item) return item.expr; }
      return e;
    };
    const keys = s.groupBy.map((e) => same(keyOf(e)));
    const isSum = s.items.map((i) => hasAggregate(i.expr));
    if (s.distinct && (keys.length > 0 || isSum.some(Boolean))) throw new SqlNotRead("it takes out doubles after it has summed (DISTINCT)");
    s.items.forEach((item, i) => {
      if (isSum[i]) return;
      if (item.expr.k === "star") throw new SqlNotRead(s.distinct ? "it takes out double rows (DISTINCT *)" : "it groups all columns (*)");
      if (!s.distinct && !s.groupByAll && !keys.includes(same(item.expr))) throw new SqlNotRead(`it shows "${shown(item.expr)}" without grouping by it`);
      const group = groupOf(item.expr, nameAt(i));
      if (!group) throw new SqlNotRead(`it groups by "${shown(item.expr)}"`);
      const name = nameAt(i), first = query.groupByBuckets?.[group.column];
      if (query.groupBy.includes(group.column)) {
        if (!first || !group.bucket || group.bucket === first || group.column.includes("]")) throw new SqlNotRead(`it groups ${group.column} in two ways`);
        // Two parts of one date: the second one is the date under another name.
        const taken = [...table.columns.map((c) => c.columnName), ...computed.map((c) => c.name)];
        const second = secondPartOf(group.column, group.bucket, taken);
        computed.push(name && !taken.includes(name) ? { ...second, name } : second);
        group.column = computed[computed.length - 1].name;
      }
      query.groupBy.push(group.column);
      if (group.bucket) query.groupByBuckets = { ...query.groupByBuckets, [group.column]: group.bucket };
      if (group.bin) query.groupByNumericBuckets = { ...query.groupByNumericBuckets, [group.column]: group.bin };
      if (name && name !== group.column) names[group.column] = name;
      sorts[i] = group.column;
    });
    s.groupBy.forEach((e, k) => { if (!s.items.some((i) => same(i.expr) === keys[k])) throw new SqlNotRead(`it groups by "${shown(e)}" without showing it`); });
    const groups = { groupBy: query.groupBy, groupByBuckets: query.groupByBuckets || {}, groupByNumericBuckets: query.groupByNumericBuckets };
    s.items.forEach((item, i) => {
      if (!isSum[i]) return;
      const one = aggregateIn(item.expr, groups, nameAt(i));
      if (!one) throw new SqlNotRead(`it works out "${shown(item.expr)}"`);
      const name = nameAt(i);
      if (name && name !== aggregateColumnName(query, one)) one.name = name;
      sorts[i] = aggregateColumnName(query, one);
      if (query.summarize.some((a) => aggregateColumnName(query, a) === sorts[i])) throw new SqlNotRead(`it shows ${sorts[i]} twice`);
      query.summarize.push(one);
    });
    if (isSum.some((sum, i) => !sum && isSum.slice(0, i).some(Boolean))) note("the groups come first, then the sums");
  } else {
    const listed: string[] = [];
    const hasAll = s.items[0].expr.k === "star";
    s.items.forEach((item, i) => {
      if (item.expr.k === "star") { if (i > 0) throw new SqlNotRead("it lists all columns after others"); return; }
      const column = item.expr.k === "column" ? columnNamed(item.expr.name) : undefined, name = nameAt(i);
      if (column) {
        if (hasAll || listed.includes(column)) throw new SqlNotRead(`it lists ${column} twice`);
        listed.push(column);
        if (name && name !== column) names[column] = name;
        sorts[i] = column;
        return;
      }
      const made = name ? worksOut(item.expr, name) : null;
      if (!made) throw new SqlNotRead(name || item.expr.k === "column" ? `it lists "${shown(item.expr)}"` : `it lists "${shown(item.expr)}" without a name`);
      sorts[i] = made;
    });
    if (!hasAll && listed.length === 0) throw new SqlNotRead("it lists no column of the table");
    if (!hasAll && s.items.some((item, i) => item.expr.k === "column" && i > 0 && s.items[i - 1].expr.k !== "column")) note("columns that are worked out come last");
    const isWhole = hasAll || (Object.keys(names).length === 0 && listed.length === own.columns.length && own.columns.every((c, i) => c.columnName === listed[i]));
    if (!isWhole) query.columns = listed;
    mayWorkOut = false;
  }
  if (Object.keys(names).length > 0) query.names = names;
  if (s.where) query.filters = conditions(s.where);
  if (joins) {
    query.filters = [...query.filters, ...joins.leavingOut(query.filters)];
    if (joins.linked().length > 0) query.linked = joins.linked();
  }
  if (computed.length > 0) query.computed = computed;

  /** The number of the question that this sum is, however it is shown (rounded, as a share). */
  const shownAs = (e: Expr): number => {
    const sum = hasAggregate(e) ? sumOf(e) : null;
    const said = (a: Aggregate) => JSON.stringify([a.aggregation.toUpperCase(), a.field, a.where ?? null]);
    return sum ? query.summarize.findIndex((a) => said(a) === said(sum) && !a.share && !a.runningTotal && !a.quickCalc) : -1;
  };

  if (s.having) {
    if (query.summarize.length === 0) throw new SqlNotRead("it filters groups without a sum (HAVING)");
    for (const term of flat(s.having, "AND")) {
      const refused = new SqlNotRead(`it keeps groups by "${shown(term)}"`);
      if (term.k !== "op" || !OPERATOR[term.op] || term.op === "<>") throw refused;
      const isFlipped = term.args[0].k === "number", [sum, value] = isFlipped ? [term.args[1], term.args[0]] : term.args;
      if (value.k !== "number") throw refused;
      const spelling = same(sum);
      const i = s.items.findIndex((item) => (sum.k === "column" && (item.name || "").toLowerCase() === sum.name.toLowerCase()) || same(item.expr) === spelling
        || (hasAggregate(item.expr) && same(bare(item.expr)) === same(bare(sum))));
      const written = query.summarize.findIndex((a, k) => a.having === undefined && (i >= 0 ? sorts[i] === aggregateColumnName(query, a) : (() => {
        const q = built({ ...query, sort: [], summarize: [{ ...query.summarize[k], having: { operator: ">", value: "0" } }] });
        return Boolean(q && q.having && q.having.k === "op" && same(q.having.args[0]) === spelling);
      })()));
      const at = written >= 0 ? written : shownAs(sum);
      if (at < 0 || query.summarize[at].having) throw refused;
      query.summarize[at] = { ...query.summarize[at], having: { operator: isFlipped ? FLIPPED[term.op] : term.op, value: String(value.v) } };
    }
  }

  /* ---- order and limit ---- */

  /** What the builder itself sorts by for each thing it can sort by. */
  const builtKeys = (): { column: string; key: string }[] => {
    const all = isGrouped ? [...query.groupBy, ...query.summarize.map((a) => aggregateColumnName(query, a))] : computed.map((one) => one.name);
    return all.map((column) => {
      const q = built({ ...query, from: undefined, filters: [], limit: 0, sort: [{ column, direction: "ASC" }] });
      return { column, key: q && q.orderBy.length > 0 && !(q.from && q.from.k === "sub") ? same(q.orderBy[q.orderBy.length - 1].by) : "" };
    });
  };
  const sortOf = (key: OrderKey): string | null => {
    const e = key.by;
    if (e.k === "number") return sorts[e.v - 1] || null;
    if (e.k === "column") {
      const i = e.of === undefined ? s.items.findIndex((_, k) => (nameAt(k) || "").toLowerCase() === e.name.toLowerCase()) : -1;
      if (i >= 0) return sorts[i] || null;
      const column = columnNamed(e.name) || computed.map((one) => one.name).find((n) => n === e.name);
      if (column && (!isGrouped || query.groupBy.includes(column))) return column;
      // Sorted from outside by a name the builder gave.
      if (sortedOutside && sorts.includes(e.name)) return e.name;
    }
    const spelling = same(e), i = s.items.findIndex((item) => same(item.expr) === spelling);
    if (i >= 0 && sorts[i]) return sorts[i];
    const there = builtKeys().find((k) => k.key === spelling);
    if (there) return there.column;
    const sum = isGrouped && hasAggregate(e) ? s.items.findIndex((item) => hasAggregate(item.expr) && same(bare(item.expr)) === same(bare(e))) : -1;
    const at = sum < 0 && isGrouped ? shownAs(e) : -1;
    return sum >= 0 ? sorts[sum] : at >= 0 ? aggregateColumnName(query, query.summarize[at]) : null;
  };
  s.orderBy.forEach((key, i) => {
    // The builder puts empty values last with a key of its own: CASE WHEN x IS NULL THEN 1 ELSE 0 END.
    const e = key.by, next = s.orderBy[i + 1];
    if (next && e.k === "case" && e.whens.length === 1 && isNumber(e.whens[0].then, 1) && isNumber(e.otherwise, 0)) {
      const when = e.whens[0].when;
      if (when.k === "op" && when.op === "IS NULL" && same(when.args[0]) === same(next.by)) return;
    }
    const column = sortOf(key);
    if (!column) throw new SqlNotRead(`it sorts by "${shown(key.by)}"${isGrouped ? ", which it does not show" : ""}`);
    if (key.nulls === "FIRST") note("empty values come last");
    if (!query.sort.some((o) => o.column === column)) query.sort.push({ column, direction: key.down ? "DESC" : "ASC" });
  });

  if (typeof s.limit === "object") query.limitParam = s.limit.param;
  else {
    const usual = rowLimitOf(query, ctx.drawsRows);
    if (s.limit === undefined) { if (usual !== 0) query.limit = 0; }
    else if (!(before && before.limit === undefined && !before.limitParam && usual === s.limit)) query.limit = s.limit;
  }
  const isWrong = wrongSumIn(query, kinds);
  if (isWrong) throw new SqlNotRead(isWrong[0].toLowerCase() + isWrong.slice(1).replace(/\.$/, ""));
  return { reads: true, query, notes, sameText: sameText(buildSql(query, { ...options, drawsRows: ctx.drawsRows }), sql) };
}

/** The brackets of a text close in order. */
function balanced(text: string): boolean {
  let depth = 0, inText = false;
  for (const c of text) {
    if (c === "'") inText = !inText;
    if (inText) continue;
    if (c === "(") depth++;
    if (c === ")" && --depth < 0) return false;
  }
  return depth === 0;
}
