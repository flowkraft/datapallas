/*
 * SQL as text, taken apart: its words, its clauses, its expressions. Nothing here knows a table or a question; `sql-reader.ts` reads the
 * parts and says which question they ask. The builder's own SQL is read by the same code, so the two are compared part by part.
 *
 * It reads one SELECT the way people and the builder write them, on the nine databases. What it does not know it refuses (`SqlNotRead`),
 * and the SQL then stays what it is: a refusal here never means that the SQL is wrong.
 */
import { quoteIdent, quoteTableRef, type SqlDialect, type TableRef } from "./sql-dialects";

/** Why a text was not read, in words that can follow "Visual cannot show this SQL as clicks: ". */
export class SqlNotRead extends Error {}

type Token = { t: "word" | "name" | "text" | "number" | "param" | "op"; v: string; at: number; end: number };

const BACKSLASH: SqlDialect[] = ["mysql", "mariadb", "clickhouse"];
const BRACKET_NAMES: SqlDialect[] = ["sqlserver", "sqlite"];
const TWO = ["<=", ">=", "<>", "!=", "||", "::", "=="];

/** The words of an SQL text, without its spaces and comments. */
export function tokensOf(sql: string, dialect: SqlDialect): Token[] {
  const out: Token[] = [];
  let i = 0;
  const add = (t: Token["t"], v: string, end: number) => { out.push({ t, v, at: i, end }); i = end; };
  /** What stands in quotes from `from` on, and where it ends. */
  const quoted = (from: number, close: string, backslash: boolean): { v: string; end: number } => {
    let v = "";
    for (let j = from; j < sql.length; j++) {
      if (backslash && sql[j] === "\\" && j + 1 < sql.length) { v += sql[++j]; continue; }
      if (sql[j] === close) {
        if (sql[j + 1] !== close) return { v, end: j + 1 };
        j++;
      }
      v += sql[j];
    }
    throw new SqlNotRead(`a ${close === "'" ? "text" : "name"} is not closed with ${close}`);
  };
  const textOrParam = (from: number, close: string) => {
    const q = quoted(from, close, BACKSLASH.includes(dialect));
    const param = /^\$\{(\w+)\}$/.exec(q.v);
    add(param ? "param" : "text", param ? param[1] : q.v, q.end);
  };
  while (i < sql.length) {
    const c = sql[i], rest = sql.slice(i, i + 200);
    if (/\s/.test(c)) { i++; continue; }
    if (rest.startsWith("--") || (c === "#" && (dialect === "mysql" || dialect === "mariadb"))) {
      const nl = sql.indexOf("\n", i);
      i = nl < 0 ? sql.length : nl + 1;
      continue;
    }
    if (rest.startsWith("/*")) {
      const close = sql.indexOf("*/", i + 2);
      if (close < 0) throw new SqlNotRead("a comment is not closed with */");
      i = close + 2;
      continue;
    }
    const param = /^\$\{(\w+)\}/.exec(rest);
    if (param) { add("param", param[1], i + param[0].length); continue; }
    if (c === "'") { textOrParam(i + 1, "'"); continue; }
    if ((c === "N" || c === "n") && sql[i + 1] === "'") { textOrParam(i + 2, "'"); continue; }
    if (c === '"' && (dialect === "mysql" || dialect === "mariadb")) { textOrParam(i + 1, '"'); continue; }
    if (c === '"' || c === "`") {
      const q = quoted(i + 1, c, false);
      add("name", q.v, q.end);
      continue;
    }
    if (c === "[" && BRACKET_NAMES.includes(dialect)) {
      const q = quoted(i + 1, "]", false);
      add("name", q.v, q.end);
      continue;
    }
    const number = /^(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?/.exec(rest);
    if (number) { add("number", number[0], i + number[0].length); continue; }
    const word = /^[A-Za-z_@\u0080-\uffff][\w@$#\u0080-\uffff]*/.exec(sql.slice(i, i + 300));
    if (word) { add("word", word[0], i + word[0].length); continue; }
    if (TWO.includes(sql.slice(i, i + 2))) { add("op", sql.slice(i, i + 2), i + 2); continue; }
    if ("+-*/%(),.=<>;".includes(c)) { add("op", c, i + 1); continue; }
    throw new SqlNotRead(`it does not know what ${c} means there`);
  }
  return out;
}

/** The same words written the same way; only spaces and line ends may differ. */
export const sameText = (a: string, b: string): boolean => {
  const plain = (s: string) => s.replace(/\s+/g, " ").replace(/\s*;?\s*$/, "").trim();
  return plain(a) === plain(b);
};

type Place = { at: number; end: number };
export type OrderKey = { by: Expr; down: boolean; nulls?: "FIRST" | "LAST" };
export type Expr = Place & (
  | { k: "number"; v: number }
  | { k: "text"; v: string }
  /** `DATE '2026-01-31'`, `TIMESTAMP '...'`. */
  | { k: "moment"; v: string }
  | { k: "param"; name: string }
  /** NULL, TRUE, FALSE. */
  | { k: "word"; v: string }
  | { k: "column"; name: string; of?: string; quoted: boolean }
  | { k: "star"; of?: string }
  /** AND, OR, NOT, the comparisons, LIKE, ILIKE, IN, BETWEEN, IS NULL, NEG, + - * / % ||. */
  | { k: "op"; op: string; args: Expr[] }
  | { k: "call"; name: string; args: Expr[]; distinct?: boolean; more?: Expr[]; where?: Expr; within?: OrderKey[]; over?: { by: Expr[]; order: OrderKey[]; frame: string } }
  | { k: "case"; of?: Expr; whens: { when: Expr; then: Expr }[]; otherwise?: Expr }
  | { k: "cast"; arg: Expr; to: string }
);

export type SelectItem = Place & { expr: Expr; name?: string };
export type Source =
  | { k: "table"; parts: string[]; as?: string }
  | { k: "sub"; sql: string; as?: string };
/** Another table beside those before it. `LEFT` keeps the rows it has no partner for, and `INNER` leaves them out. */
export type Join = { how: "LEFT" | "INNER"; to: Source; on?: Expr; using?: string[] };
export type Select = {
  distinct: boolean; items: SelectItem[]; from: Source | null; joins: Join[];
  /** ClickHouse: a row without a partner has empty values (`join_use_nulls`), and not a 0 or a text without a letter. */
  emptyWithoutPartner?: boolean;
  where?: Expr; groupBy: Expr[]; groupByAll: boolean; having?: Expr; orderBy: OrderKey[];
  /** How many rows at most: a number, or the filter's name it waits for. */
  limit?: number | { param: string };
};

/** Words that end an expression or a name: they are never read as an alias. */
const RESERVED = ["FROM", "WHERE", "GROUP", "HAVING", "ORDER", "LIMIT", "OFFSET", "FETCH", "UNION", "EXCEPT", "INTERSECT", "MINUS", "QUALIFY",
  "WINDOW", "AS", "ON", "JOIN", "INNER", "LEFT", "RIGHT", "FULL", "CROSS", "NATURAL", "AND", "OR", "NOT", "WHEN", "THEN", "ELSE", "END", "ASC",
  "DESC", "NULLS", "BETWEEN", "IN", "LIKE", "ILIKE", "RLIKE", "REGEXP", "IS", "USING", "FOR", "ROWS", "RANGE", "SELECT", "WITH", "INTO", "ESCAPE",
  "COLLATE", "AT", "SETTINGS", "FORMAT", "PREWHERE", "ARRAY", "SAMPLE", "TABLESAMPLE", "PIVOT", "UNPIVOT", "LATERAL"];
/** What stands between two tables, or after the first. */
const JOINS = ["JOIN", "INNER", "LEFT", "RIGHT", "FULL", "CROSS", "NATURAL", "LATERAL", "ARRAY", "OUTER", "ASOF", "SEMI", "ANTI"];
/** The same, in words that are a name everywhere else. */
const JOIN_WAYS = ["ANY", "ALL", "GLOBAL", "PASTE", "POSITIONAL", "STRAIGHT_JOIN"];
const WHY_NOT: Record<string, string> = {
  RIGHT: "it keeps the rows of a second table that belong to nothing (RIGHT JOIN)", FULL: "it keeps the rows of both tables that belong to nothing (FULL JOIN)",
  CROSS: "it puts each row of a table beside every row of another (CROSS JOIN)", NATURAL: "it does not say which columns link two tables (NATURAL JOIN)",
};
const SETS = ["UNION", "EXCEPT", "INTERSECT", "MINUS"];
const COMPARE = ["=", "==", "<>", "!=", "<", "<=", ">", ">="];

class Parser {
  private p = 0;
  private readonly tokens: Token[];
  private readonly sql: string;
  private readonly dialect: SqlDialect;

  constructor(sql: string, dialect: SqlDialect) {
    this.sql = sql;
    this.dialect = dialect;
    this.tokens = tokensOf(sql, dialect);
    while (this.tokens.length && this.isOp(";", this.tokens.length - 1)) this.tokens.pop();
  }

  private peek(k = 0): Token | undefined { return this.tokens[this.p + k]; }
  private isOp(v: string, i = this.p): boolean { const t = this.tokens[i]; return t !== undefined && t.t === "op" && t.v === v; }
  isWord(v: string, k = 0): boolean { const t = this.peek(k); return t !== undefined && t.t === "word" && t.v.toUpperCase() === v; }
  private takeOp(v: string): boolean { if (!this.isOp(v)) return false; this.p++; return true; }
  private takeWord(v: string): boolean { if (!this.isWord(v)) return false; this.p++; return true; }
  private needOp(v: string) { if (!this.takeOp(v)) throw this.lost(`"${v}"`); }
  private needWord(v: string) { if (!this.takeWord(v)) throw this.lost(v); }
  private lost(wanted: string): SqlNotRead {
    const t = this.peek();
    return new SqlNotRead(t ? `it expected ${wanted} before "${this.sql.slice(t.at, t.at + 20).split("\n")[0]}"` : `it ends where ${wanted} should come`);
  }
  private get here(): number { const t = this.peek(); return t ? t.at : this.sql.length; }
  private get before(): number { return this.p > 0 ? this.tokens[this.p - 1].end : 0; }
  done(): boolean { return this.p >= this.tokens.length; }

  /* ---- a whole SELECT ---- */

  select(): Select {
    if (this.isWord("WITH")) throw new SqlNotRead("it starts with WITH");
    if (this.isOp("(")) throw new SqlNotRead("it is a query in brackets");
    this.needWord("SELECT");
    let limit: Select["limit"];
    const distinct = this.takeWord("DISTINCT");
    if (distinct && this.isWord("ON")) throw new SqlNotRead("it keeps the first row of each (DISTINCT ON)");
    this.takeWord("ALL");
    if (this.isWord("TOP")) { this.p++; const open = this.takeOp("("); limit = this.howMany(); if (open) this.needOp(")"); if (this.isWord("PERCENT") || this.isWord("WITH")) throw new SqlNotRead("it takes a part of the rows (TOP ... PERCENT)"); }
    const items: SelectItem[] = [];
    do { items.push(this.item()); } while (this.takeOp(","));
    const out: Select = { distinct, items, from: null, joins: [], groupBy: [], groupByAll: false, orderBy: [], limit };
    if (this.takeWord("FROM")) { out.from = this.source(); out.joins = this.joins(); }
    if (this.takeWord("WHERE")) out.where = this.expr();
    if (this.takeWord("GROUP")) {
      this.needWord("BY");
      if (this.takeWord("ALL")) out.groupByAll = true;
      else {
        if (this.isWord("ROLLUP") || this.isWord("CUBE") || this.isWord("GROUPING")) throw new SqlNotRead("it adds rows of totals (ROLLUP)");
        do { out.groupBy.push(this.expr()); } while (this.takeOp(","));
        if (this.isWord("WITH")) throw new SqlNotRead("it adds rows of totals (WITH ROLLUP)");
      }
    }
    if (this.takeWord("HAVING")) out.having = this.expr();
    if (this.isWord("QUALIFY")) throw new SqlNotRead("it filters by a rank (QUALIFY)");
    const t = this.peek();
    if (t && t.t === "word" && SETS.includes(t.v.toUpperCase())) throw new SqlNotRead(`it puts two queries together (${t.v.toUpperCase()})`);
    if (this.takeWord("ORDER")) { this.needWord("BY"); out.orderBy = this.order(); }
    if (this.isWord("OFFSET")) this.offset();
    if (this.takeWord("LIMIT")) {
      if (this.isWord("ALL")) this.p++;
      else out.limit = this.howMany();
      if (this.isOp(",")) throw new SqlNotRead("it leaves out the first rows (LIMIT with a start)");
      if (this.isWord("BY")) throw new SqlNotRead("it takes the first rows of each (LIMIT BY)");
      if (this.isWord("OFFSET")) this.offset();
    }
    if (this.takeWord("FETCH")) {
      if (!this.takeWord("FIRST")) this.needWord("NEXT");
      out.limit = this.isWord("ROW") || this.isWord("ROWS") ? 1 : this.howMany();
      if (this.isWord("PERCENT")) throw new SqlNotRead("it takes a part of the rows (PERCENT)");
      if (!this.takeWord("ROWS")) this.needWord("ROW");
      this.needWord("ONLY");
    }
    if (this.dialect === "clickhouse" && this.takeWord("SETTINGS")) {
      const [name, is, on] = [this.peek(), this.peek(1), this.peek(2)];
      if (name?.v !== "join_use_nulls" || is?.v !== "=" || on?.v !== "1") throw new SqlNotRead("it changes how the database works (SETTINGS)");
      this.p += 3;
      out.emptyWithoutPartner = true;
    }
    if (!this.done()) throw this.lost("the end");
    return out;
  }

  /** `OFFSET 0 ROWS` leaves nothing out; any other start does. */
  private offset() {
    this.p++;
    const t = this.peek();
    if (!t || t.t !== "number" || Number(t.v) !== 0) throw new SqlNotRead("it leaves out the first rows (OFFSET)");
    this.p++;
    if (!this.takeWord("ROWS")) this.takeWord("ROW");
  }

  private howMany(): number | { param: string } {
    const t = this.peek();
    if (t && t.t === "param") { this.p++; return { param: t.v }; }
    if (t && t.t === "number" && /^\d+$/.test(t.v)) { this.p++; return Number(t.v); }
    throw this.lost("how many rows");
  }

  private item(): SelectItem {
    const at = this.here;
    const expr = this.expr();
    let name: string | undefined;
    if (this.takeWord("AS")) {
      const t = this.peek();
      if (!t || (t.t !== "word" && t.t !== "name" && t.t !== "text")) throw this.lost("a name");
      this.p++;
      name = t.v;
    } else name = this.alias();
    return { expr, name, at, end: this.before };
  }

  /** A name written straight after, without AS. */
  private alias(but: readonly string[] = JOINS): string | undefined {
    const t = this.peek();
    if (!t || (t.t !== "name" && !(t.t === "word" && !RESERVED.includes(t.v.toUpperCase()) && !but.includes(t.v.toUpperCase())))) return undefined;
    this.p++;
    return t.v;
  }

  private joins(): Join[] {
    const out: Join[] = [];
    for (;;) {
      if (this.isOp(",")) throw new SqlNotRead("it names several tables with a comma, and not with JOIN ... ON");
      const t = this.peek(), word = t && t.t === "word" ? t.v.toUpperCase() : "";
      if (!JOINS.includes(word) && !JOIN_WAYS.includes(word)) return out;
      const how = word === "LEFT" ? "LEFT" : "INNER";
      if (word === "LEFT") { this.p++; this.takeWord("OUTER"); } else if (word === "INNER") this.p++;
      if (!this.takeWord("JOIN")) {
        const said = this.peek()?.v.toUpperCase() ?? "";
        throw WHY_NOT[said] ? new SqlNotRead(WHY_NOT[said]) : [...JOINS, ...JOIN_WAYS].includes(said) ? new SqlNotRead(`it joins tables in a special way (${said})`) : this.lost("JOIN");
      }
      const to = this.source();
      if (this.takeWord("ON")) { out.push({ how, to, on: this.expr() }); continue; }
      this.needWord("USING");
      this.needOp("(");
      const using: string[] = [];
      do {
        const name = this.peek();
        if (!name || (name.t !== "word" && name.t !== "name")) throw this.lost("a column");
        this.p++;
        using.push(name.v);
      } while (this.takeOp(","));
      this.needOp(")");
      out.push({ how, to, using });
    }
  }

  private source(): Source {
    let out: Source;
    if (this.isOp("(")) {
      const open = this.p;
      if (!this.isWord("SELECT", 1) && !this.isWord("WITH", 1)) throw new SqlNotRead("it reads several tables together");
      let depth = 0;
      do { if (this.isOp("(")) depth++; if (this.isOp(")")) depth--; this.p++; } while (depth > 0 && !this.done());
      if (depth > 0) throw new SqlNotRead("a bracket is not closed");
      out = { k: "sub", sql: this.sql.slice(this.tokens[open].end, this.tokens[this.p - 1].at) };
    } else {
      const parts: string[] = [];
      do {
        const t = this.peek();
        if (!t || (t.t !== "word" && t.t !== "name")) throw this.lost("a table");
        this.p++;
        parts.push(t.v);
      } while (this.takeOp("."));
      if (this.isOp("(")) throw new SqlNotRead(`it reads its rows from a function (${parts.join(".")})`);
      out = { k: "table", parts };
    }
    this.takeWord("AS");
    out.as = this.alias([...JOINS, ...JOIN_WAYS]);
    const t = this.peek();
    if (t && t.t === "word" && ["PIVOT", "UNPIVOT", "SAMPLE", "TABLESAMPLE", "FINAL"].includes(t.v.toUpperCase())) throw new SqlNotRead(`it uses ${t.v.toUpperCase()}`);
    return out;
  }

  private order(): OrderKey[] {
    const out: OrderKey[] = [];
    do {
      const by = this.expr();
      const down = this.takeWord("DESC");
      if (!down) this.takeWord("ASC");
      let nulls: OrderKey["nulls"];
      if (this.takeWord("NULLS")) nulls = this.takeWord("FIRST") ? "FIRST" : (this.needWord("LAST"), "LAST");
      out.push({ by, down, nulls });
    } while (this.takeOp(","));
    return out;
  }

  /* ---- an expression, loosest first ---- */

  expr(): Expr { return this.or(); }

  private op(op: string, args: Expr[], at: number): Expr { return { k: "op", op, args, at, end: this.before }; }

  private or(): Expr {
    const at = this.here, args = [this.and()];
    while (this.takeWord("OR")) args.push(this.and());
    return args.length > 1 ? this.op("OR", args, at) : args[0];
  }

  private and(): Expr {
    const at = this.here, args = [this.not()];
    while (this.takeWord("AND")) args.push(this.not());
    return args.length > 1 ? this.op("AND", args, at) : args[0];
  }

  private not(): Expr {
    const at = this.here;
    if (this.takeWord("NOT")) return this.op("NOT", [this.not()], at);
    return this.compare();
  }

  private compare(): Expr {
    const at = this.here;
    let left = this.join();
    for (;;) {
      const t = this.peek();
      if (t && t.t === "op" && COMPARE.includes(t.v)) {
        this.p++;
        if (this.isWord("ANY") || this.isWord("ALL") || this.isWord("SOME")) throw new SqlNotRead("it compares with the rows of another query");
        left = this.op(t.v === "!=" ? "<>" : t.v === "==" ? "=" : t.v, [left, this.join()], at);
        continue;
      }
      if (this.takeWord("IS")) {
        const no = this.takeWord("NOT");
        if (this.takeWord("NULL")) { left = this.op("IS NULL", [left], at); }
        else if (this.isWord("TRUE") || this.isWord("FALSE")) {
          const yes = this.isWord("TRUE"), w = this.peek()!;
          this.p++;
          left = this.op("=", [left, { k: "word", v: yes ? "TRUE" : "FALSE", at: w.at, end: w.end }], at);
        } else throw new SqlNotRead(`it compares with IS ${this.peek() ? this.peek()!.v : ""}`);
        if (no) left = this.op("NOT", [left], at);
        continue;
      }
      const no = this.isWord("NOT") && ["IN", "LIKE", "ILIKE", "BETWEEN"].some((w) => this.isWord(w, 1));
      if (no) this.p++;
      let read: Expr | null = null;
      if (this.takeWord("IN")) {
        this.needOp("(");
        if (this.isWord("SELECT") || this.isWord("WITH")) throw new SqlNotRead("it asks another query inside it");
        const args = [left];
        do { args.push(this.expr()); } while (this.takeOp(","));
        this.needOp(")");
        read = this.op("IN", args, at);
      } else if (this.takeWord("BETWEEN")) {
        const from = this.join();
        this.needWord("AND");
        read = this.op("BETWEEN", [left, from, this.join()], at);
      } else if (this.isWord("LIKE") || this.isWord("ILIKE")) {
        const name = this.peek()!.v.toUpperCase();
        this.p++;
        const args = [left, this.join()];
        if (this.takeWord("ESCAPE")) args.push(this.join());
        read = this.op(name, args, at);
      }
      if (!read) return left;
      left = no ? this.op("NOT", [read], at) : read;
    }
  }

  private join(): Expr {
    const at = this.here;
    let left = this.sum();
    while (this.takeOp("||")) left = this.op("||", [left, this.sum()], at);
    return left;
  }

  private sum(): Expr {
    const at = this.here;
    let left = this.product();
    while (this.isOp("+") || this.isOp("-")) {
      const op = this.peek()!.v;
      this.p++;
      left = this.op(op, [left, this.product()], at);
    }
    return left;
  }

  private product(): Expr {
    const at = this.here;
    let left = this.sign();
    while (this.isOp("*") || this.isOp("/") || this.isOp("%")) {
      const op = this.peek()!.v;
      this.p++;
      left = this.op(op, [left, this.sign()], at);
    }
    return left;
  }

  private sign(): Expr {
    const at = this.here;
    if (this.takeOp("+")) return this.sign();
    if (this.takeOp("-")) {
      const arg = this.sign();
      return arg.k === "number" ? { ...arg, v: -arg.v, at } : this.op("NEG", [arg], at);
    }
    let out = this.atom();
    while (this.takeOp("::")) out = { k: "cast", arg: out, to: this.type(), at, end: this.before };
    return out;
  }

  /** A type's name: `DOUBLE PRECISION`, `DECIMAL(31,4)`, `TIMESTAMP WITH TIME ZONE`. */
  private type(): string {
    const t = this.peek();
    if (!t || (t.t !== "word" && t.t !== "name")) throw this.lost("a type");
    this.p++;
    let out = t.v.toUpperCase();
    // ClickHouse says of a type that it takes an empty value.
    if (out === "NULLABLE" && this.takeOp("(")) { const inner = this.type(); this.needOp(")"); return inner; }
    for (const next of ["PRECISION", "VARYING", "UNSIGNED", "SIGNED"]) if (this.takeWord(next)) out += ` ${next}`;
    if (this.takeOp("(")) {
      const parts: string[] = [];
      while (!this.isOp(")") && !this.done()) { parts.push(this.peek()!.v); this.p++; }
      this.needOp(")");
      out += `(${parts.join("")})`;
    }
    if ((this.isWord("WITH") || this.isWord("WITHOUT")) && this.isWord("TIME", 1)) { out += this.isWord("WITH") ? " WITH TIME ZONE" : ""; this.p += 3; }
    return out;
  }

  private atom(): Expr {
    const t = this.peek();
    if (!t) throw this.lost("a value");
    const at = t.at;
    if (t.t === "number") { this.p++; return { k: "number", v: Number(t.v), at, end: t.end }; }
    if (t.t === "text") { this.p++; return { k: "text", v: t.v, at, end: t.end }; }
    if (t.t === "param") { this.p++; return { k: "param", name: t.v, at, end: t.end }; }
    if (t.t === "op") {
      if (t.v === "*") { this.p++; return { k: "star", at, end: t.end }; }
      if (t.v !== "(") throw this.lost("a value");
      if (this.isWord("SELECT", 1) || this.isWord("WITH", 1)) throw new SqlNotRead("it asks another query inside it");
      this.p++;
      const inner = this.expr();
      if (this.isOp(",")) throw new SqlNotRead("it compares several values at once");
      this.needOp(")");
      return { ...inner, at, end: this.before };
    }
    if (t.t === "word") {
      const word = t.v.toUpperCase(), next = this.peek(1);
      if (["NULL", "TRUE", "FALSE"].includes(word)) { this.p++; return { k: "word", v: word, at, end: t.end }; }
      if (word === "CASE") return this.caseOf(at);
      if (word === "EXISTS") throw new SqlNotRead("it asks another query inside it");
      if (["DATE", "TIMESTAMP", "DATETIME"].includes(word) && next && next.t === "text") { this.p += 2; return { k: "moment", v: next.v, at, end: next.end }; }
      if (word === "INTERVAL") return this.interval(at);
      if (next && next.t === "op" && next.v === "(") return this.call(at, word);
      if (RESERVED.includes(word)) throw this.lost("a value");
    }
    this.p++;
    if (this.takeOp(".")) {
      if (this.takeOp("*")) return { k: "star", of: t.v, at, end: this.before };
      let last = this.peek(), of = t.v;
      if (!last || (last.t !== "word" && last.t !== "name")) throw this.lost("a column");
      this.p++;
      while (this.takeOp(".")) {
        of = last.v;
        if (this.takeOp("*")) return { k: "star", of, at, end: this.before };
        last = this.peek();
        if (!last || (last.t !== "word" && last.t !== "name")) throw this.lost("a column");
        this.p++;
      }
      return { k: "column", name: last.v, of, quoted: last.t === "name", at, end: this.before };
    }
    return { k: "column", name: t.v, quoted: t.t === "name", at, end: t.end };
  }

  private interval(at: number): Expr {
    this.p++;
    const args = [this.atom()];
    const t = this.peek();
    if (t && t.t === "word" && !RESERVED.includes(t.v.toUpperCase())) { this.p++; args.push({ k: "word", v: t.v.toUpperCase(), at: t.at, end: t.end }); }
    return { k: "call", name: "INTERVAL", args, at, end: this.before };
  }

  private caseOf(at: number): Expr {
    this.p++;
    const of = this.isWord("WHEN") ? undefined : this.expr();
    const whens: { when: Expr; then: Expr }[] = [];
    while (this.takeWord("WHEN")) {
      const when = this.expr();
      this.needWord("THEN");
      whens.push({ when, then: this.expr() });
    }
    const otherwise = this.takeWord("ELSE") ? this.expr() : undefined;
    this.needWord("END");
    return { k: "case", of, whens, otherwise, at, end: this.before };
  }

  private call(at: number, word: string): Expr {
    this.p += 2;
    if (word === "CAST" || word === "TRY_CAST") {
      const arg = this.expr();
      this.needWord("AS");
      const to = this.type();
      this.needOp(")");
      return { k: "cast", arg, to, at, end: this.before };
    }
    const args: Expr[] = [];
    let distinct = false;
    if (word === "EXTRACT") {
      const part = this.peek();
      if (!part) throw this.lost("a part of a date");
      this.p++;
      args.push({ k: "text", v: part.v.toLowerCase(), at: part.at, end: part.end });
      this.needWord("FROM");
      args.push(this.expr());
    } else if (!this.isOp(")")) {
      distinct = this.takeWord("DISTINCT");
      do { args.push(this.expr()); } while (this.takeOp(","));
      if (this.isWord("ORDER") || this.isWord("SEPARATOR")) throw new SqlNotRead(`it puts the values of ${word} in an order`);
    }
    this.needOp(")");
    const out: Extract<Expr, { k: "call" }> = { k: "call", name: word, args, at, end: this.before };
    if (distinct) out.distinct = true;
    if (this.isOp("(")) {
      this.p++;
      out.more = [];
      do { out.more.push(this.expr()); } while (this.takeOp(","));
      this.needOp(")");
    }
    if (this.isWord("WITHIN") && this.isWord("GROUP", 1)) {
      this.p += 2;
      this.needOp("("); this.needWord("ORDER"); this.needWord("BY");
      out.within = this.order();
      this.needOp(")");
    }
    if (this.isWord("FILTER")) {
      this.p++;
      this.needOp("("); this.needWord("WHERE");
      out.where = this.expr();
      this.needOp(")");
    }
    if (this.takeWord("OVER")) {
      if (!this.takeOp("(")) throw new SqlNotRead("it names a window (WINDOW)");
      const by: Expr[] = [];
      let order: OrderKey[] = [], frame = "";
      if (this.takeWord("PARTITION")) { this.needWord("BY"); do { by.push(this.expr()); } while (this.takeOp(",")); }
      if (this.takeWord("ORDER")) { this.needWord("BY"); order = this.order(); }
      while (!this.isOp(")") && !this.done()) { frame += `${frame ? " " : ""}${this.peek()!.v.toUpperCase()}`; this.p++; }
      this.needOp(")");
      out.over = { by, order, frame };
    }
    out.end = this.before;
    return out;
  }
}

/** One SELECT, taken apart. Throws `SqlNotRead` with the reason. */
export const parseSelect = (sql: string, dialect: SqlDialect): Select => new Parser(sql, dialect).select();

/** One expression alone: a part the builder wrote, to compare with. */
export function parseExpr(sql: string, dialect: SqlDialect): Expr {
  const parser = new Parser(sql, dialect);
  const out = parser.expr();
  if (!parser.done()) throw new SqlNotRead("something is left over");
  return out;
}

/** The expression in one spelling, whatever its spaces, brackets and capitals: two with the same spelling ask the same. */
export function spelled(e: Expr, columnOf: (name: string) => string): string {
  const say = (x: Expr): string => spelled(x, columnOf);
  const order = (keys: OrderKey[]) => keys.map((o) => `${say(o.by)}${o.down ? " DESC" : ""}${o.nulls === "FIRST" ? " NULLS FIRST" : ""}`).join(",");
  switch (e.k) {
    case "number": return String(e.v);
    case "text": return `'${e.v}'`;
    case "moment": return `date'${e.v}'`;
    case "param": return `\${${e.name}}`;
    case "word": return e.v;
    case "column": return `"${columnOf(e.name)}"`;
    case "star": return "*";
    case "cast": return `cast(${say(e.arg)} as ${e.to})`;
    case "case": return `case ${e.of ? say(e.of) : ""} ${e.whens.map((w) => `when ${say(w.when)} then ${say(w.then)}`).join(" ")} else ${e.otherwise ? say(e.otherwise) : "NULL"} end`;
    case "op": {
      if (e.op !== "AND" && e.op !== "OR") return `(${e.args.map(say).join(` ${e.op} `)}${e.args.length === 1 ? ` ${e.op}` : ""})`;
      const flat = (x: Expr): Expr[] => (x.k === "op" && x.op === e.op ? x.args.reduce<Expr[]>((all, a) => [...all, ...flat(a)], []) : [x]);
      return `(${flat(e).map(say).join(` ${e.op} `)})`;
    }
    case "call": return `${e.name}(${e.distinct ? "distinct " : ""}${e.args.map(say).join(",")})`
      + (e.more ? `(${e.more.map(say).join(",")})` : "")
      + (e.within ? ` within(${order(e.within)})` : "")
      + (e.where ? ` where(${say(e.where)})` : "")
      + (e.over ? ` over(${e.over.by.map(say).join(",")};${order(e.over.order)};${e.over.frame})` : "");
  }
}

/** Every part of an expression, itself first. */
export function partsOf(e: Expr): Expr[] {
  const inner: Expr[] = [];
  if (e.k === "op") inner.push(...e.args);
  if (e.k === "cast") inner.push(e.arg);
  if (e.k === "case") { if (e.of) inner.push(e.of); e.whens.forEach((w) => inner.push(w.when, w.then)); if (e.otherwise) inner.push(e.otherwise); }
  if (e.k === "call") {
    inner.push(...e.args, ...(e.more || []), ...(e.within || []).map((o) => o.by));
    if (e.where) inner.push(e.where);
    if (e.over) inner.push(...e.over.by, ...e.over.order.map((o) => o.by));
  }
  return inner.reduce<Expr[]>((all, x) => [...all, ...partsOf(x)], [e]);
}

/* ---- a whole query as the rows another one reads ---- */

/** An SQL text as a place to read rows from: what stands in front (`WITH ...`), the query itself, and the order it asked for. Its last
 *  ORDER BY is taken out when nothing is cut by it: inside another query it says nothing, and SQL Server refuses it there. */
export function asRowsOf(sql: string, dialect: SqlDialect): { head: string; body: string; order: { column: string; down: boolean }[] } {
  const text = sql.replace(/[\s;]+$/, "");
  let tokens: Token[];
  try { tokens = tokensOf(text, dialect); } catch { return { head: "", body: text, order: [] }; }
  let depth = 0, select = -1, orderAt = -1, cut = false;
  tokens.forEach((t, i) => {
    if (t.t === "op" && t.v === "(") depth++;
    if (t.t === "op" && t.v === ")") depth--;
    if (depth !== 0 || t.t !== "word") return;
    const word = t.v.toUpperCase();
    if (select < 0 && word === "SELECT") select = i;
    if (word === "ORDER") orderAt = i;
    if (["LIMIT", "FETCH", "OFFSET", "TOP"].includes(word)) cut = true;
  });
  const starts = tokens.length > 0 && tokens[0].t === "word" && tokens[0].v.toUpperCase() === "WITH" && select > 0 ? tokens[select].at : 0;
  const head = text.slice(0, starts).trim();
  if (orderAt < 0 || cut) return { head, body: text.slice(starts), order: [] };
  const order: { column: string; down: boolean }[] = [];
  for (let i = orderAt + 2; i < tokens.length; i++) {
    const t = tokens[i], next = tokens[i + 1], word = next && next.t === "word" ? next.v.toUpperCase() : "";
    // Only a plain name can be asked for outside; any other key ends what can be kept.
    if (t.t !== "word" && t.t !== "name") break;
    if (next && word !== "ASC" && word !== "DESC" && !(next.t === "op" && next.v === ",")) break;
    order.push({ column: t.v, down: word === "DESC" });
    if (word) i++;
    if (!(tokens[i + 1] && tokens[i + 1].t === "op" && tokens[i + 1].v === ",")) break;
    i++;
  }
  return { head, body: text.slice(starts, tokens[orderAt].at).trim(), order };
}

/** The tables an SQL text reads, joined ones and those of its inner queries included; not the names it gives itself (`WITH x AS`). */
export function tablesRead(sql: string, dialect: SqlDialect): { schema?: string; name: string }[] {
  let tokens: Token[];
  try { tokens = tokensOf(sql, dialect); } catch { return []; }
  const word = (i: number) => (tokens[i] && tokens[i].t === "word" ? tokens[i].v.toUpperCase() : "");
  const isOp = (i: number, v: string) => tokens[i] !== undefined && tokens[i].t === "op" && tokens[i].v === v;
  const own: string[] = [];
  tokens.forEach((t, i) => { if ((t.t === "word" || t.t === "name") && word(i + 1) === "AS" && isOp(i + 2, "(") && ["SELECT", "WITH"].includes(word(i + 3))) own.push(t.v.toLowerCase()); });
  const out: { schema?: string; name: string }[] = [];
  const calls: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    if (isOp(i, "(")) { calls.push(word(i - 1)); continue; }
    if (isOp(i, ")")) { calls.pop(); continue; }
    if (word(i) !== "FROM" && word(i) !== "JOIN") continue;
    // EXTRACT(YEAR FROM x), TRIM(' ' FROM x): no table.
    if (word(i) === "FROM" && ["EXTRACT", "TRIM", "SUBSTRING", "OVERLAY"].includes(calls[calls.length - 1] || "")) continue;
    let j = i + 1;
    for (;;) {
      const parts: string[] = [];
      while (tokens[j] && (tokens[j].t === "word" || tokens[j].t === "name")) { parts.push(tokens[j].v); j++; if (!isOp(j, ".")) break; j++; }
      if (parts.length === 0 || isOp(j, "(")) break;
      const name = parts[parts.length - 1], schema = parts.length > 1 ? parts[parts.length - 2] : undefined;
      if ((schema || !own.includes(name.toLowerCase())) && !out.some((r) => r.name === name && r.schema === schema)) out.push(schema ? { schema, name } : { name });
      if (word(j) === "AS") j++;
      if (tokens[j] && (tokens[j].t === "name" || (tokens[j].t === "word" && !RESERVED.includes(word(j)) && !JOINS.includes(word(j))))) j++;
      if (!isOp(j, ",")) break;
      j++;
    }
  }
  return out;
}

/** Where a SELECT reads its rows, as its FROM writes it: a table, or a person's own SQL in brackets. `head` is the WITH of that SQL, which
 *  stands in front of the whole statement. */
export function rowsFrom(ref: TableRef | string, dialect: SqlDialect): { head: string; from: string } {
  if (typeof ref === "string" || !ref.sql) return { head: "", from: quoteTableRef(ref, dialect) };
  const { head, body } = asRowsOf(ref.sql, dialect);
  return { head: head && `${head}\n`, from: `(\n${body}\n) ${quoteIdent(ref.name, dialect)}` };
}
