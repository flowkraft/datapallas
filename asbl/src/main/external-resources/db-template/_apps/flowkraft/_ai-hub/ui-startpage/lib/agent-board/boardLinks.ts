/**
 * Links from the cards of the agents' Kanban boards to the TODOs of the plans, one way only: the card carries an org tag on its heading,
 * `plan_<plan words>_todo_<TODO words>` (`** Add the reminder job [#A] :plan_invoice_reminders_todo_add_the_overdue:`); the plan carries
 * nothing. The plan words are the plan file's name without ".md" and without its leading "plan" (plan-invoice-reminders.md -> invoice
 * reminders), the TODO words the first words of the TODO's line without its number ("2. Add the overdue-invoice job ..." -> add the overdue);
 * lower case, apostrophes dropped, joined by "_" (an org tag has no "-"). Each part names its plan, its TODO, by those first words (whole
 * words): the one named exactly so, else the one that starts with them. todoTag gives the shortest that names one: 3 words at least (all
 * when fewer), more when needed. No TODO number: the TODOs can be reordered and the link holds; a TODO whose first words change loses it.
 * A card about several TODOs has several such tags; its other org tags are its own.
 * The plans are the listed ones (src/services/agent-plans/planIndex.ts: the shared lobby and the offices, not _archived / _drafts).
 * /api/agent-boards gives each card its `plans` and `badTags`; the boards show them; scripts-lc/board-org-lint.ts reports a tag that names no
 * TODO, or several. Only type imports here: node runs this file as it is for the lint.
 */
import type { BoardInfo, PlanLink } from "./boardFormat";

export const TAG_MIN_WORDS = 3;

/** A title's words as tags have them: lower case letters and digits, accents dropped, "Athena's" -> "athenas". */
export const slugWords = (title: string) => title.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/['’`]/g, "").split(/[^a-z0-9]+/).filter(Boolean);

/** A TODO of a plan, counted as the plan's slides count them (TODO 3 of 12). `line`: where its TODO line is in the plan (0 = the first line). */
export type PlanTodo = { n: number; of: number; done: boolean; text: string; words: string[]; line: number };
/** A listed plan, as the links need it. */
export type PlanRef = { path: string; title: string; writer?: string; words: string[]; todos: PlanTodo[] };

/** The words of a plan's file name: no folder, no ".md", no leading "plan". */
export function planWords(p: string): string[] {
  const w = slugWords((p.split("/").pop() ?? p).replace(/\.md$/i, ""));
  return w.length > 1 && w[0] === "plan" ? w.slice(1) : w;
}

const H2 = /^##\s+(.+?)[\s#]*$/;
const FENCE = /^[ \t]*```/;
const TODO_LINE = /^[ \t]*- \[([ xX])\]\s*(.*)$/;
const indentOf = (l: string) => (/^[ \t]*/.exec(l)?.[0] ?? "").replace(/\t/g, "    ").length;
/** A "## " section is the TODOs when its heading says so (and does not say Goal first), as the slides decide. */
const isTodosHeading = (h: string) => !/\bgoals?\b/i.test(h) && /\bto-?dos?\b/i.test(h);

/**
 * The TODOs of a plan: in each "## TODOs" section, the TODO lines at its outer level ("- [ ]" / "- [x]", outside code blocks; a TODO
 * indented under another stays part of it), numbered from 1 as the slides number them, each ticked or not, its words without its number.
 */
export function planTodos(md: string): PlanTodo[] {
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  const out: PlanTodo[] = [];
  let code = false;
  let section: number[] | null = null;
  const flush = () => {
    if (!section?.length) return;
    const top = Math.min(...section.map((i) => indentOf(lines[i])));
    const outer = section.filter((i) => indentOf(lines[i]) <= top);
    outer.forEach((i, k) => {
      const box = TODO_LINE.exec(lines[i])!;
      const text = box[2].replace(/^\d+[.)]\s*/, "");
      out.push({ n: k + 1, of: outer.length, done: box[1] !== " ", text: text.replace(/\*\*|__|`/g, "").replace(/\s+/g, " ").trim().slice(0, 160), words: slugWords(text), line: i });
    });
  };
  lines.forEach((l, i) => {
    const was = code;
    const h = !code && H2.exec(l);
    if (FENCE.test(l)) code = !code;
    if (h) { flush(); section = isTodosHeading(h[1]) ? [] : null; return; }
    if (section && !was && TODO_LINE.test(l)) section.push(i);
  });
  flush();
  return out;
}

/** Of `items`, the ones `want` names: the one whose words are exactly them, else every one whose words start with them. */
function named<T>(items: T[], wordsOf: (x: T) => string[], want: string[]): T[] {
  const starts = items.filter((x) => { const w = wordsOf(x); return want.length > 0 && want.length <= w.length && want.every((v, i) => w[i] === v); });
  const exact = starts.filter((x) => wordsOf(x).length === want.length);
  return exact.length ? exact : starts;
}
/** The fewest first words of `item` (TAG_MIN_WORDS at least, all when fewer) that name it alone among `items`. */
function shortest<T>(items: T[], wordsOf: (x: T) => string[], item: T): string[] {
  const w = wordsOf(item);
  for (let n = Math.min(TAG_MIN_WORDS, w.length); n <= w.length; n++) {
    const m = named(items, wordsOf, w.slice(0, n));
    if (m.length === 1 && m[0] === item) return w.slice(0, n);
  }
  return w; // another one has the very same words: no tag names this one alone
}

/** The tag a card writes for TODO `n` of `plan` (`plan_invoice_reminders_todo_add_the_overdue`). */
export function todoTag(plans: PlanRef[], plan: PlanRef, n: number): string | undefined {
  const t = plan.todos.find((x) => x.n === n);
  if (!t?.words.length || !plan.words.length) return undefined;
  return `plan_${shortest(plans, (p) => p.words, plan).join("_")}_todo_${shortest(plan.todos, (x) => x.words, t).join("_")}`;
}

/** A card's org tag that is meant as a link to a plan's TODO. */
export const isPlanTag = (tag: string) => /^plan_/i.test(tag);
const said = (w: string[]) => `"${w.join(" ")}"`;

/** What a card's plan tag names: one TODO of one listed plan, or why it names none (or several). */
export function resolveTag(plans: PlanRef[], tag: string): { plan: PlanRef; todo: PlanTodo } | { problem: string } {
  const parts = tag.toLowerCase().split("_").slice(1);
  const hits: { plan: PlanRef; todo: PlanTodo }[] = [];
  let why: string | undefined, rank = 0; // the reason from the split that got furthest
  const because = (r: number, text: string) => { if (r > rank) { rank = r; why = text; } };
  for (let k = 1; k < parts.length - 1; k++) { // every "_todo_" could be the one between the two parts (a plan's name may hold "todo")
    if (parts[k] !== "todo") continue;
    const pw = parts.slice(0, k), tw = parts.slice(k + 1);
    const ps = named(plans, (p) => p.words, pw);
    if (!ps.length) { because(1, `no listed plan is named ${said(pw)} (renamed, or moved to _archived or _drafts?)`); continue; }
    if (ps.length > 1) { because(2, `${said(pw)} names ${ps.length} plans (${ps.slice(0, 3).map((p) => p.path).join(", ")}): add words of the plan's name`); continue; }
    const ts = named(ps[0].todos, (t) => t.words, tw);
    if (!ts.length) because(3, `${ps[0].path} has no TODO that starts with ${said(tw)} (reworded or removed?)`);
    else if (ts.length > 1) because(3, `${said(tw)} names ${ts.length} TODOs of ${ps[0].path} (TODO ${ts.map((t) => t.n).join(", ")}): add words of the TODO`);
    else if (!hits.some((h) => h.plan === ps[0] && h.todo === ts[0])) hits.push({ plan: ps[0], todo: ts[0] });
  }
  if (hits.length === 1) return hits[0];
  if (hits.length > 1) return { problem: `it names ${hits.length} TODOs: ${hits.map((h) => `TODO ${h.todo.n} of ${h.plan.path}`).join("; ")}` };
  return { problem: why ?? "it is not plan_<plan words>_todo_<TODO words>" };
}

/** Each card's `plans` (the TODOs its plan tags name) and `badTags` (its plan tags that name none, or several, and why). */
export function linkCards(boards: Record<string, BoardInfo>, plans: PlanRef[]) {
  for (const b of Object.values(boards)) {
    for (const c of [...b.todo, ...b.doing, ...b.done]) {
      for (const tag of (c.tags ?? []).filter(isPlanTag)) {
        const r = resolveTag(plans, tag);
        if ("problem" in r) { (c.badTags ??= []).push({ tag, why: r.problem }); continue; }
        const l: PlanLink = { path: r.plan.path, title: r.plan.title, ...(r.plan.writer ? { writer: r.plan.writer } : {}), tag, todo: r.todo.n, of: r.todo.of, done: r.todo.done, text: r.todo.text };
        (c.plans ??= []).push(l);
      }
    }
  }
}
