import { boardPath, type BoardInfo, type Card, type ColumnKey } from "../agent-board/boardFormat";
import { isPlanTag } from "../agent-board/boardLinks";

/*
 * An agent's Kanban board as the slides of its tab in the AI Hub window: one card per slide, Doing first, then To Do, then Done; the stamp says
 * which and where ("DOING 1 of 1", "TO DO 3 of 15") in the column's colour; the card's lines (started, deadline, blocked by, depends on, class,
 * reference, closed), its other lines, and its plan tags (a click on one opens that TODO on the Plans tab). Read only: only the agent writes it.
 */
export const SLIDE_ORDER: ColumnKey[] = ["doing", "todo", "done"];
export const COLUMN_LOOK: Record<ColumnKey, { word: string; ink: string; tint: string; icon: string }> = {
  doing: { word: "Doing", ink: "#1d4ed8", tint: "#eff6ff", icon: "▶" },
  todo: { word: "To Do", ink: "#a16207", tint: "#fefce8", icon: "☐" },
  done: { word: "Done", ink: "#15803d", tint: "#f0fdf4", icon: "✓" },
};

export type SlideLine = { label: string; text: string; tone?: "late" | "blocked" | "plain" };
export type SlidePlan = { tag: string; path?: string; todo?: number; of?: number; title?: string; done?: boolean; problem?: string };
export type BoardSlide = {
  key: string; column: ColumnKey; n: number; of: number; stamp: string; dot: string; ink: string; tint: string;
  title: string; priority?: "high" | "low"; done: boolean; lines: SlideLine[]; notes: string[]; plans: SlidePlan[]; tags: string[]; spoken: string;
};

const linesOf = (c: Card): SlideLine[] => {
  const out: SlideLine[] = [];
  if (c.started) out.push({ label: "Started", text: c.started });
  if (c.due) out.push({ label: "Deadline", text: c.due, tone: "late" });
  if (c.blockedBy) out.push({ label: "Blocked by", text: c.blockedBy, tone: "blocked" });
  if (c.dependsOn) out.push({ label: "Depends on", text: c.dependsOn });
  if (c.cls) out.push({ label: "Class", text: c.cls === "expedite" ? "Expedite" : "Intangible" });
  if (c.reference) out.push({ label: "Reference", text: c.reference });
  if (c.closed) out.push({ label: "Closed", text: c.closed });
  return out;
};

/** The slides of a board, Doing then To Do then Done (none for no board). */
export function boardSlides(b: BoardInfo | undefined): BoardSlide[] {
  if (!b) return [];
  const out: BoardSlide[] = [];
  for (const column of SLIDE_ORDER) {
    const cards = b[column], look = COLUMN_LOOK[column];
    cards.forEach((c, i) => {
      const n = i + 1, of = cards.length, done = column === "done";
      const plans: SlidePlan[] = [
        ...(c.plans ?? []).map((l) => ({ tag: l.tag, path: l.path, todo: l.todo, of: l.of, title: l.title, done: l.done })),
        ...(c.badTags ?? []).map((t) => ({ tag: t.tag, problem: t.why })),
      ];
      const tags = (c.tags ?? []).filter((t) => !isPlanTag(t));
      const lines = linesOf(c);
      const spoken = [`${c.title}.`, ...lines.map((l) => `${l.label}: ${l.text}.`), ...c.description].join(" ");
      out.push({
        key: `${column}${n}`, column, n, of, stamp: `${look.word} ${n} of ${of}`, dot: `${look.word} ${n}`, ink: look.ink, tint: look.tint,
        title: c.title, ...(c.priority ? { priority: c.priority } : {}), done, lines, notes: c.description, plans, tags, spoken,
      });
    });
  }
  return out;
}

/** The slide as one text, for the "looking at" block: its stamp, title, lines and plan tags. */
export function slideText(s: BoardSlide): string {
  const pri = s.priority === "high" ? " [#A]" : s.priority === "low" ? " [#C]" : "";
  const plans = s.plans.map((p) => (p.path ? `:${p.tag}: (TODO ${p.todo} of ${p.of} of ${p.path}${p.done ? ", ticked" : ""})` : `:${p.tag}: (links no TODO)`));
  return [`${s.stamp.toUpperCase()}: ${s.title}${pri}`, ...s.lines.map((l) => `${l.label}: ${l.text}`), ...s.notes, ...(plans.length ? [`Plan tags: ${plans.join(", ")}`] : [])].join("\n");
}

/** The board file as the agents see it. */
export const boardFileOf = (agent: string) => boardPath("/agents-hq", agent);
