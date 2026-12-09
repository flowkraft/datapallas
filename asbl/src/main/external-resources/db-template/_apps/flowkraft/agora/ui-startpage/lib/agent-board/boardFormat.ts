/**
 * The Kanban boards of the agents (skill kanban-board): each worker keeps `/agents-hq/office-<agent>/org-mode/kanban/board-<agent>.org`. One
 * format: three headings, the columns of a Kanban board, `* To Do`, `* Doing`, `* Done`. Each card is a `** <title> [#A] :tag:` heading (org tags
 * optional: a `plan_..._todo_...` tag links the card to a plan's TODO, boardLinks.ts) with optional lines under it: `DEADLINE: <date>`,
 * `STARTED: [stamp]` (Doing, Done), `CLOSED: [stamp]` (Done), `Blocked by: ...`, `Depends on: <title of another card>`,
 * `Class: Expedite|Intangible`, `Reference: ...`, and plain lines, kept word for word.
 * The screens show what the file says and nothing it does not say: no field is made up, no line is reworded or cut. Whatever does not follow the
 * format is not guessed at: it is listed in `problems` and shown, so the agent (and the user) can fix the file.
 * This file imports nothing: the screens use it, the hub's reader (src/services/agent-board/boardReader.ts) and the agents' lint
 * (scripts-lc/board-org-lint.ts, run by node as it is), so all three read a board the same way.
 */

/** The agents that keep a Kanban board: the four who work on the plans. Mnemosyne teaches and keeps none; Pythia is dormant. */
export const BOARD_AGENTS = ["athena", "hephaestus", "hermes", "apollo"];

/** The columns of a Kanban board, left to right: the classic three. `limit` is the task limit the skill sets (3 in Doing); none = unlimited. */
export const COLUMNS = [
  { key: "todo", name: "To Do", limit: undefined as number | undefined },
  { key: "doing", name: "Doing", limit: 3 as number | undefined },
  { key: "done", name: "Done", limit: undefined as number | undefined },
] as const;
export type ColumnKey = (typeof COLUMNS)[number]["key"];

/** A card (a Kanban board "task", the light kind). Everything but the title is optional in the file. */
export type Card = {
  title: string;
  priority?: "high" | "low";
  /** The due date, "2026-10-12". */
  due?: string;
  /** The outside id of the task, or the path of a notes file, for reading. */
  reference?: string;
  /** Who or what stops the card; present = the card is blocked (it stays in its column and keeps its place in the limit). */
  blockedBy?: string;
  /** The title of another card this one waits for ("Depends on:"); it does not start before that card is Done. */
  dependsOn?: string;
  /** Class of service: Expedite (bypasses the limit, one at a time) or Intangible (no deadline, no urgency). No class = Standard; a DEADLINE makes it a Fixed date. */
  cls?: "expedite" | "intangible";
  /** STARTED stamp: when the card entered Doing. */
  started?: string;
  /** The plain lines under the card: where it stands (in Done: the result). */
  description: string[];
  /** CLOSED stamp (Done). */
  closed?: string;
  /** The org tags on its heading (`:plan_invoice_reminders_todo_add_the_job:`), without the colons. */
  tags?: string[];
  /** The plans' TODOs its plan tags name (boardLinks.ts; added by /api/agent-boards, not in the file). */
  plans?: PlanLink[];
  /** Its plan tags that name no TODO, or several, and why (added by /api/agent-boards). */
  badTags?: { tag: string; why: string }[];
};
/** A plan's TODO that a card's tag names: the plan, which TODO (as the plan's slides count them), ticked or not, its line. */
export type PlanLink = { path: string; title: string; writer?: string; tag: string; todo: number; of: number; done: boolean; text: string };
export type BoardInfo = Record<ColumnKey, Card[]> & {
  agent: string;
  /** When the file was last changed (its modification time). */
  updatedAt: number;
  /** What in the file does not follow the format (an unknown heading, a missing column, a bad date, ...): shown, never guessed at. */
  problems: string[];
};
export type Boards = { boards: Record<string, BoardInfo>; missing: string[] };

/** The card a "Depends on:" line names, when it is a card of the same board (the title, as written): where it is, or none (a thing outside the board). */
export function dependency(b: Pick<BoardInfo, ColumnKey>, c: Card): { column: ColumnKey; card: Card } | null {
  if (!c.dependsOn) return null;
  const want = c.dependsOn.trim().toLowerCase();
  for (const col of ["todo", "doing", "done"] as const) { const hit = b[col].find((x) => x !== c && x.title.trim().toLowerCase() === want); if (hit) return { column: col, card: hit }; }
  return null;
}

const KEYWORDS = "TODO|NEXT|STARTED|WAITING|DONE|CANCELLED|CANCELED";
const COMMENT_HEADING = new RegExp(`^(?:(?:${KEYWORDS})\\s+)?COMMENT(?:\\s|$)`);
/** The text without its org comments (`# ` lines, #+BEGIN_COMMENT/EXAMPLE/SRC blocks, COMMENT headings with what is under them). */
export function stripComments(text: string): string {
  const out: string[] = []; let block = false, skip = 0;
  for (const line of text.split(/\r?\n/)) {
    if (block) { if (/^\s*#\+END_/i.test(line)) block = false; continue; }
    if (/^\s*#\+BEGIN_(?:COMMENT|EXAMPLE|SRC)\b/i.test(line)) { block = true; continue; }
    if (/^\s*#(?:\s|$|\+)/.test(line)) continue;
    const h = /^(\*+)\s+(.*)$/.exec(line);
    if (h) { if (skip && h[1].length <= skip) skip = 0; if (!skip && COMMENT_HEADING.test(h[2])) skip = h[1].length; }
    if (!skip) out.push(line);
  }
  return out.join("\n");
}

const COLUMN_OF = new Map<string, ColumnKey>(COLUMNS.map((c) => [c.name.toLowerCase(), c.key]));
const STATE_WORD = /^(TODO|STARTED|NEXT|WAITING|DONE|CANCELLED|CANCELED)\s/;

type Parsed = Pick<BoardInfo, ColumnKey | "problems">;

/** One card's heading: the title as written, without its org tags at the end and without the priority cookie ([#A] high, [#C] low, [#B] normal). */
function newCard(heading: string, problems: string[]): Card {
  let title = heading.trim();
  let priority: Card["priority"];
  const t = /\s+:((?:[\w@#%]+:)+)$/.exec(title);
  const tags = t ? t[1].split(":").filter(Boolean) : [];
  if (t) title = title.slice(0, t.index).trim();
  const bad = /\s(:[\w@#%:-]*-[\w@#%:-]*:)$/.exec(title);
  if (bad && /:plan[-_]/i.test(bad[1])) problems.push(`Card "${title}": ${bad[1]} is not an org tag (a tag has no "-"): plan_<plan words>_todo_<TODO words>, joined by "_"`);
  const p = /\s*\[#([A-C])\]\s*/.exec(title);
  if (p) { priority = p[1] === "A" ? "high" : p[1] === "C" ? "low" : undefined; title = (title.slice(0, p.index) + " " + title.slice(p.index + p[0].length)).trim(); }
  const kw = STATE_WORD.exec(title);
  if (kw) problems.push(`Card "${title}" starts with the word ${kw[1]}: a card has no state word, its column is the state`);
  return { title, ...(priority ? { priority } : {}), ...(tags.length ? { tags } : {}), description: [] };
}

/** One card's lines: the words the format has (DEADLINE, STARTED, CLOSED, Blocked by, Depends on, Class, Reference); every other line is kept as written. */
function readLines(card: Card, lines: string[], problems: string[]) {
  for (const raw of lines) {
    const l = raw.trim();
    if (!l) continue;
    if (/^(DEADLINE|STARTED|CLOSED):/.test(l)) {
      const due = /DEADLINE:\s*<(\d{4}-\d\d-\d\d)[^>]*>/.exec(l), started = /STARTED:\s*\[([^\]]+)\]/.exec(l), closed = /CLOSED:\s*\[([^\]]+)\]/.exec(l);
      if (due) card.due ??= due[1];
      if (started) card.started ??= started[1];
      if (closed) card.closed ??= closed[1];
      if (!due && !started && !closed) problems.push(`Card "${card.title}": "${l.slice(0, 60)}" is not a date: DEADLINE: <2026-10-12 Mon>, STARTED: [2026-10-12 Mon 09:00] or CLOSED: [2026-10-12 Mon 17:10]`);
      continue;
    }
    const cls = /^Class:\s*(.*)$/i.exec(l);
    if (cls) {
      const v = cls[1].trim().toLowerCase();
      if (v === "expedite" || v === "intangible") card.cls ??= v;
      else if (v !== "standard") problems.push(`Card "${card.title}": "Class: ${cls[1].trim().slice(0, 30)}" is not Expedite, Intangible or Standard (a card with a DEADLINE is a fixed date by itself)`);
      continue;
    }
    const fld = /^(Blocked by|Depends on|Reference):\s*(.*)$/i.exec(l);
    if (fld) {
      const key = ({ "blocked by": "blockedBy", "depends on": "dependsOn", reference: "reference" } as const)[fld[1].toLowerCase() as "blocked by" | "depends on" | "reference"];
      if (fld[2]) card[key] ??= fld[2];
      continue;
    }
    card.description.push(l);
  }
}

/** The rules of the skill that the file itself shows, checked over the whole board. */
function checkPolicies(b: Parsed) {
  for (const c of b.doing) {
    if (!c.started) b.problems.push(`Card "${c.title}" is in Doing without a STARTED: stamp`);
    const d = dependency(b, c);
    if (d && d.column !== "done") b.problems.push(`Card "${c.title}" is in Doing but waits for "${d.card.title}", which is not Done`);
  }
  for (const c of b.done) if (!c.closed) b.problems.push(`Card "${c.title}" is in Done without a CLOSED: stamp`);
  if (b.doing.filter((c) => c.cls === "expedite").length > 1) b.problems.push("More than one Expedite card in Doing: only one at a time");
}

/** A board file's text as its columns and cards, with every place it breaks the format in `problems`. */
export function parseBoard(raw: string): Parsed {
  const out: Parsed = { todo: [], doing: [], done: [], problems: [] };
  const seen = new Set<ColumnKey>();
  let column: ColumnKey | null = null; // the column cards go to now; null = outside any known column
  let anyHeading = false;
  let card: Card | null = null;
  let body: string[] = [];
  const close = () => { if (card && column) { readLines(card, body, out.problems); out[column].push(card); } card = null; body = []; };
  for (const line of stripComments(raw).replace(/\r\n?/g, "\n").split("\n")) {
    const h = /^(\*+)\s+(.*?)\s*$/.exec(line);
    if (h && h[1].length === 1) {
      close();
      anyHeading = true;
      column = COLUMN_OF.get(h[2].toLowerCase()) ?? null;
      if (!column) out.problems.push(`"* ${h[2]}" is not a column (the columns are ${COLUMNS.map((c) => c.name).join(", ")}): its cards are not shown`);
      else if (seen.has(column)) out.problems.push(`The column "${h[2]}" is there twice`);
      else seen.add(column);
      continue;
    }
    if (h && h[1].length === 2) {
      close();
      if (column) card = newCard(h[2], out.problems);
      else if (!anyHeading) out.problems.push(`Card "${h[2]}" is above the first column heading: it is not shown`);
      continue;
    }
    if (card) body.push(line);
  }
  close();
  for (const c of COLUMNS) if (!seen.has(c.key)) out.problems.push(`The column heading "* ${c.name}" is missing`);
  checkPolicies(out);
  return out;
}

/** The file of an agent's board, below the agents' headquarter folder (`/agents-hq` for the agents). */
export const boardPath = (hq: string, agent: string) => `${hq}/office-${agent}/org-mode/kanban/board-${agent}.org`;

/** A plan (the plan-writing skill's format: a "# " title, "## TODOs" and at least one "- [ ]" / "- [x]" line): its title and TODO counts; undefined for any other file. */
export function planInfo(text: string): { title: string; done: number; total: number } | undefined {
  if (!/^## TODOs\b/m.test(text)) return undefined;
  const title = /^# (\S.*)$/m.exec(text)?.[1].trim();
  const done = (text.match(/^[ \t]*- \[[xX]\]/gm) ?? []).length, open = (text.match(/^[ \t]*- \[ \]/gm) ?? []).length;
  if (!title || done + open === 0) return undefined;
  return { title: title.slice(0, 200), done, total: done + open };
}

/** The folders a plan is never looked for in: the user keeps plans out of the screens in _archived and _drafts. */
export const PLAN_SKIP = new Set(["node_modules", ".git", "_archived", "_drafts"]);
export const PLAN_MAX_BYTES = 1_000_000;
