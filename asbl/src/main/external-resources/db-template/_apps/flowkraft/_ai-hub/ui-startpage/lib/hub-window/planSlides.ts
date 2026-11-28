/**
 * A plan as slides (the Slides view of a plan on the AI Hub window's Plans tab): one part at a time, to read and review it. The text before the
 * first "## " heading (a run's status line, the "# " title) is the first slide; each "## " section is one; the TODOs section is cut into one
 * slide per TODO (a "- [ ]" or "- [x]" line with its indented lines, after the text above it from a "### " heading such as "### Phase B" on),
 * after the section's own text. "##" inside a code block is no heading. `parse` turns a slide's markdown into lines to show (PlanPane.tsx).
 * Each slide knows its own lines in the plan (`from`, `to`: line numbers from 0, `to` not included), so that one part can be edited alone; the
 * parts' lines follow each other. Client-safe: no file access.
 */
export type SlideKind = "plan" | "goal" | "context" | "todos" | "todo" | "section";
export type Slide = { kind: SlideKind; label: string; text: string; todo?: { n: number; of: number; done: boolean }; from: number; to: number };

/** The colour of each kind of part: the stamp, the slide's edge and a light tint behind it. */
export const KIND_COLOR: Record<SlideKind, { ink: string; tint: string }> = {
  plan: { ink: "#495057", tint: "#f8f9fa" },
  goal: { ink: "#198754", tint: "#f1f8f4" },
  context: { ink: "#0b5ed7", tint: "#f1f6fe" },
  todos: { ink: "#b35900", tint: "#fff7ee" },
  todo: { ink: "#b35900", tint: "#fff7ee" },
  section: { ink: "#6f42c1", tint: "#f6f3fb" },
};

const H2 = /^##\s+(.+?)[\s#]*$/;
const FENCE = /^[ \t]*```/;
const TODO = /^([ \t]*)- \[([ xX])\]/;
const H3 = /^[ \t]*#{3,6}\s/;
/** A line that starts with a short label ("Done when:", "Files:"): it starts a new line where the lines of a paragraph are joined. */
const LABEL = /^[A-Z][\w /-]{0,30}:(\s|$)/;
const indentOf = (l: string) => (/^[ \t]*/.exec(l)?.[0] ?? "").replace(/\t/g, "    ").length;
const body = (ls: string[]) => ls.join("\n").replace(/^\s*\n/, "").replace(/\s+$/, "").replace(/\n[ \t]*\n(?:[ \t]*\n)+/g, "\n\n"); // one blank line at most

const kindOf = (h: string): SlideKind =>
  /\bgoals?\b/i.test(h) ? "goal" : /\bto-?dos?\b/i.test(h) ? "todos" : /\bcontext\b|where things are|\bbackground\b|\bsituation\b/i.test(h) ? "context" : "section";

export function slidesOf(md: string): Slide[] {
  const secs: { head?: string; at: number; lines: string[] }[] = [{ at: 0, lines: [] }];
  let code = false;
  md.replace(/\r\n?/g, "\n").split("\n").forEach((l, i) => {
    const h = !code && H2.exec(l);
    if (FENCE.test(l)) code = !code;
    if (h) secs.push({ head: h[1], at: i, lines: [l] }); else secs[secs.length - 1].lines.push(l);
  });
  const out: Slide[] = [];
  const first = body(secs[0].lines);
  if (first) out.push({ kind: "plan", label: "Plan", text: first, from: 0, to: secs[0].lines.length });
  for (const s of secs.slice(1)) {
    const kind = kindOf(s.head!);
    if (kind !== "todos") { out.push({ kind, label: kind === "goal" ? "Goal" : kind === "context" ? "Context" : s.head!, text: body(s.lines), from: s.at, to: s.at + s.lines.length }); continue; }
    out.push(...todoSlides(s.lines, s.at));
  }
  return out;
}

/** The TODOs section (its lines start at line `at` of the plan): its own text (if any), then one slide per TODO at the outer level (a TODO inside
 * a TODO stays in it); a TODO's lines run from its "### " heading (or itself) to the next one's. */
function todoSlides(lines: string[], at: number): Slide[] {
  let code = false;
  const todoAt = lines.map((l) => { const was = code; if (FENCE.test(l)) code = !code; return !was && TODO.test(l); });
  const indents = lines.filter((_, i) => todoAt[i]).map(indentOf);
  if (!indents.length) return [{ kind: "todos", label: "TODOs", text: body(lines), from: at, to: at + lines.length }];
  const top = Math.min(...indents);
  const intro: string[] = [], items: { pre: string[]; lines: string[]; done: boolean; from: number }[] = [];
  let cur: string[] | undefined, pre: string[] = [], preAt = 0;
  code = false;
  lines.slice(1).forEach((l, k) => {
    const i = k + 1, was = code;
    if (FENCE.test(l)) code = !code;
    if (todoAt[i] && indentOf(l) <= top) { cur = [l]; items.push({ pre, lines: cur, done: TODO.exec(l)![2] !== " ", from: at + (pre.length ? preAt : i) }); pre = []; return; }
    if (cur && (was || code || !l.trim() || indentOf(l) > top)) { cur.push(l); return; }
    if (!items.length && !pre.length && !H3.test(l)) intro.push(l); else { cur = undefined; if (!pre.length) preAt = i; pre.push(l); } // a "### " heading belongs to the TODOs after it
  });
  if (pre.some((l) => l.trim())) items[items.length - 1].lines.push("", ...pre); // text after the last TODO stays with it
  const out: Slide[] = [];
  if (intro.some((l) => l.trim())) out.push({ kind: "todos", label: "TODOs", text: body([lines[0], "", ...intro]), from: at, to: items[0].from });
  items.forEach((it, n) => out.push({
    kind: "todo", label: `TODO ${n + 1} of ${items.length}`, todo: { n: n + 1, of: items.length, done: it.done },
    text: [body(it.pre), body(it.lines)].filter(Boolean).join("\n\n"), from: it.from, to: items[n + 1]?.from ?? at + lines.length,
  }));
  return out;
}

// ---- editing one part (the edit mode in the Slides view) or the whole plan
const lf = (s: string) => s.replace(/\r\n?/g, "\n");
/** How many of `lines` come before their trailing empty ones. */
const kept = (lines: string[]) => { let n = lines.length; while (n && !lines[n - 1].trim()) n--; return n; };
export type Part = { from: number; to: number };
/** The text to edit: the whole plan (line ends as \n), or the lines of `part` without their trailing empty ones. */
export function editText(md: string, part?: Part): string {
  if (!part) return lf(md);
  const seg = lf(md).split("\n").slice(part.from, part.to);
  return seg.slice(0, kept(seg)).join("\n");
}
/** The plan with the edited text in place: the whole text, or the lines of `part` (their trailing empty lines stay, so the parts stay apart);
 * the file's line ends kept. `to`: where the part ends now. */
export function withEdit(md: string, edited: string, part?: Part): { text: string; to: number } {
  const crlf = md.includes("\r\n"), ends = (x: string) => (crlf ? x.replace(/\n/g, "\r\n") : x);
  if (!part) return { text: ends(lf(edited)), to: 0 };
  const lines = lf(md).split("\n"), seg = lines.slice(part.from, part.to), mine = lf(edited).replace(/(?:\n[ \t]*)+$/, "");
  const now = [...(mine ? mine.split("\n") : []), ...seg.slice(kept(seg))];
  return { text: ends([...lines.slice(0, part.from), ...now, ...lines.slice(part.to)].join("\n")), to: part.from + now.length };
}

/** A slide's markdown as lines to show: headings, paragraphs (the lines of one joined), list items (bullets, numbers, TODO boxes) with their indent
 * and their indented lines, quotes, table lines and code blocks as written. */
export type MdLine =
  | { t: "h"; level: number; text: string }
  | { t: "p"; text: string }
  | { t: "li"; depth: number; mark: string; box?: "open" | "done"; text: string }
  | { t: "quote"; text: string }
  | { t: "table"; text: string }
  | { t: "code"; text: string };

export function parse(md: string): MdLine[] {
  const out: MdLine[] = [];
  let code: string[] | undefined, fence = 0, gap = true;
  const last = () => out[out.length - 1];
  const depths: number[] = []; // the indents of the open list levels
  for (const l of md.replace(/\r\n?/g, "\n").split("\n")) {
    if (code) { if (FENCE.test(l)) { out.push({ t: "code", text: code.join("\n") }); code = undefined; } else code.push(l.replace(new RegExp(`^ {0,${fence}}`), "")); continue; }
    if (FENCE.test(l)) { code = []; fence = indentOf(l); continue; } // its lines lose the fence's own indent only
    if (!l.trim()) { gap = true; continue; }
    const h = /^\s*(#{1,6})\s+(.*?)[\s#]*$/.exec(l);
    if (h) { out.push({ t: "h", level: h[1].length, text: h[2] }); gap = true; depths.length = 0; continue; }
    const q = /^\s*>\s?(.*)$/.exec(l);
    if (q) { const p = last(); if (p?.t === "quote" && !gap) p.text += "\n" + q[1]; else out.push({ t: "quote", text: q[1] }); gap = false; continue; }
    if (/^\s*\|/.test(l)) { const p = last(); if (p?.t === "table" && !gap) p.text += "\n" + l.trim(); else out.push({ t: "table", text: l.trim() }); gap = false; continue; }
    const li = /^(\s*)([-*+]|\d+[.)])\s+(?:\[([ xX])\]\s*)?(.*)$/.exec(l);
    const ind = indentOf(l);
    if (li) {
      while (depths.length && depths[depths.length - 1] > ind) depths.pop();
      if (!depths.length || depths[depths.length - 1] < ind) depths.push(ind);
      out.push({ t: "li", depth: depths.length - 1, mark: /\d/.test(li[2]) ? li[2] : "•", ...(li[3] !== undefined ? { box: li[3] === " " ? "open" as const : "done" as const } : {}), text: li[4] });
      gap = false; continue;
    }
    const p = last();
    if (p?.t === "li" && ind > 0) { p.text += (gap || LABEL.test(l.trim()) ? "\n" : " ") + l.trim(); gap = false; continue; } // a list item's own lines
    if (p?.t === "p" && !gap) { p.text += (LABEL.test(l.trim()) ? "\n" : " ") + l.trim(); continue; }
    out.push({ t: "p", text: l.trim() }); gap = false; depths.length = 0;
  }
  if (code) out.push({ t: "code", text: code.join("\n") });
  return out;
}
