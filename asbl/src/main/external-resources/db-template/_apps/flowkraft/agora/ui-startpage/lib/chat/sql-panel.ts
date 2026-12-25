/**
 * The pure half of the chat pages' SQL panel (components/chat/SqlPanel.tsx): which statement Run takes
 * from the editor, the names the editor completes, how the rows are handed to <rb-tabulator>, and the
 * text "Ask <agent>" puts in the chat box, and the panes' widths as their handles are dragged. No React and no
 * fetch, so lib/chat/sql-panel.test.ts runs it
 * as it is.
 */
import type { SchemaInfo } from "../explore-data/types";
import { formatOfCells } from "../explore-data/cell-format";
import { refForTable } from "../explore-data/table-ref";

/** What Run sends: one statement, and where it stands among the editor's statements. */
export interface StatementToRun {
  /** The SQL, trimmed. The `;` that ended it is left out (the server would accept one anyway). */
  sql: string;
  /** 1-based, counting only the pieces that hold SQL (not empty ones or comments alone). */
  index: number;
  count: number;
}

/** The text between two `;` (or the start / the end): [start, end), end being the `;` itself. */
interface Piece {
  start: number;
  end: number;
}

/**
 * Index just past a comment that starts at i, or i when none does. `--` runs to the end of the line,
 * `/* … *\/` to its close; an unclosed one runs to the end of the text.
 */
function pastComment(text: string, i: number): number {
  if (text[i] === "-" && text[i + 1] === "-") {
    const nl = text.indexOf("\n", i + 2);
    return nl < 0 ? text.length : nl + 1;
  }
  if (text[i] === "/" && text[i + 1] === "*") {
    const close = text.indexOf("*/", i + 2);
    return close < 0 ? text.length : close + 2;
  }
  return i;
}

/**
 * The editor's text cut at every `;` that is outside quotes and comments. A quote ('…', "…" or `…`)
 * runs to the next of the same kind: a doubled quote inside one simply ends and starts it again, which
 * cuts nowhere. A backslash is not an escape (standard SQL), so a MySQL string like 'it\'s' with a `;`
 * after it can be cut wrong; the server then refuses the piece and says why.
 */
export function pieces(text: string): Piece[] {
  const out: Piece[] = [];
  let start = 0;
  let i = 0;
  while (i < text.length) {
    const past = pastComment(text, i);
    if (past !== i) {
      i = past;
      continue;
    }
    const c = text[i];
    if (c === "'" || c === '"' || c === "`") {
      const close = text.indexOf(c, i + 1);
      i = close < 0 ? text.length : close + 1;
      continue;
    }
    if (c === ";") {
      out.push({ start, end: i });
      start = i + 1;
    }
    i++;
  }
  out.push({ start, end: text.length });
  return out;
}

/** True when the text holds anything besides blanks, `;` and comments. */
export function holdsSql(text: string): boolean {
  let i = 0;
  while (i < text.length) {
    const past = pastComment(text, i);
    if (past !== i) {
      i = past;
      continue;
    }
    if (!/[\s;]/.test(text[i])) return true;
    i++;
  }
  return false;
}

/**
 * The statement Run (and Ctrl/Cmd+Enter) takes: the selection when one holds SQL, otherwise the
 * statement the cursor is in, so a paste of several queries runs one at a time, the way a SQL console
 * does. A cursor on the same line just past a `;` means the statement that `;` ended (where a click at
 * the end of a line lands); a cursor on an empty piece means the nearest statement before it, else the
 * one after. Null when the editor holds no SQL.
 */
export function statementToRun(text: string, from: number, to: number = from): StatementToRun | null {
  const all = pieces(text);
  const withSql = all.filter((p) => holdsSql(text.slice(p.start, p.end)));
  if (withSql.length === 0) return null;
  const lo = Math.min(from, to);
  const hi = Math.max(from, to);
  const numberOf = (p: Piece) => withSql.indexOf(p) + 1;

  const at = Math.max(0, all.findIndex((p) => lo >= p.start && lo <= p.end));
  const before = (k: number) => [...all.slice(0, k)].reverse().find((p) => withSql.includes(p));
  const after = (k: number) => all.slice(k + 1).find((p) => withSql.includes(p));
  const leadIn = text.slice(all[at].start, lo);
  const justPastSemicolon = at > 0 && !leadIn.includes("\n") && leadIn.trim() === "";
  let chosen: Piece | undefined;
  if (withSql.includes(all[at]) && !(justPastSemicolon && before(at))) chosen = all[at];
  else chosen = before(at) ?? after(at) ?? all[at];

  if (hi > lo && holdsSql(text.slice(lo, hi))) {
    return { sql: text.slice(lo, hi).trim(), index: numberOf(chosen) || 1, count: withSql.length };
  }
  return { sql: text.slice(chosen.start, chosen.end).trim(), index: numberOf(chosen), count: withSql.length };
}

/** The tables and columns the editor completes, in @codemirror/lang-sql's namespace shape. A table
 *  outside the connection's default schema sits under its schema's name, the way it is written. */
export function completionNames(schema: SchemaInfo | null): Record<string, string[] | Record<string, string[]>> {
  const names: Record<string, string[] | Record<string, string[]>> = {};
  for (const table of schema?.tables ?? []) {
    const ref = refForTable(table, schema!);
    const columns = table.columns.map((c) => c.columnName);
    if (!ref.schema) {
      names[ref.name] = columns;
      continue;
    }
    const inSchema = names[ref.schema];
    names[ref.schema] = { ...(inSchema && !Array.isArray(inSchema) ? inSchema : {}), [ref.name]: columns };
  }
  return names;
}

/**
 * What <rb-tabulator> is given for one result: a column per field, titled exactly as the database
 * named it (the component's automatic columns would reword the titles), and Tabulator told that a dot
 * in a name is part of the name: `COUNT(o.id)` is one column, not a path into an object. A name such as
 * `mobile_app` stays as the data has it: it goes back into the next query. Paging and the height are the
 * component's own defaults (50 rows a page).
 */
export function resultTable(rows: Record<string, unknown>[]): {
  columns: { title: string; field: string; format?: string }[];
  options: Record<string, unknown>;
} {
  const fields = rows.length > 0 ? Object.keys(rows[0]) : [];
  return {
    columns: fields.map((field) => ({ title: field, field, ...(formatOfCells(field, rows.map((row) => row[field])).format === "words" ? { format: "raw" } : {}) })),
    options: { layout: "fitDataStretch", nestedFieldSeparator: false },
  };
}

/**
 * The words a failed run is shown with. `executeQuery` throws a failed query's message as it is (run-sql
 * answers 400 with the error shape) and a refusal as "Not allowed: …"; an error page that still arrives
 * whole, JSON or text, is said plainly.
 */
export function failureText(message: string): string {
  const text = (message ?? "").trim();
  if (!text) return "The query ended in an error, and the server gave no reason.";
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    return text;
  }
  if (body && typeof body === "object") {
    const b = body as Record<string, unknown>;
    const said = (key: string) => (typeof b[key] === "string" && (b[key] as string).trim()) || "";
    // A server error page names the HTTP status in `error` ("Forbidden"); the reason, when one is
    // given (a connection the plan does not allow), is in `message`.
    if (b.status === 403 || b.status === 401) {
      return `Not allowed: ${said("message") || "running SQL needs the report author role, and a connection the plan allows."}`;
    }
    return said("message") || said("detail") || said("error") || text;
  }
  return text;
}

/**
 * What "Ask <agent>" puts in the chat box: the SQL, and the error when the run failed. Never a row:
 * nothing is sent until the person presses Send, and the agent gets only what is in the box.
 */
export function askAboutSql(sql: string, error?: string): string {
  const fenced = "```sql\n" + sql.trim() + "\n```";
  return error ? `${fenced}\nIt gave this error: ${error}` : fenced;
}

/** The panes' sizes in pixels: the tables' first width, and the least each pane keeps when a handle is dragged (the SQL
 * panel beside the chat, the tables beside the editor; the editor's and the rows' heights, one above the other). */
export const PANE = { sqlMin: 420, chatMin: 360, tablesFirst: 208, tablesMin: 140, editorMin: 240, editorMinHeight: 80, rowsMinHeight: 80 } as const;

/** A pane's width (or the editor's height) as its handle is dragged: where the pointer is, kept between `min` and `max`; `min` wins when there is
 * no room for both. */
export function paneWidth(want: number, min: number, max: number): number {
  return Math.round(Math.max(min, Math.min(max, want)));
}
