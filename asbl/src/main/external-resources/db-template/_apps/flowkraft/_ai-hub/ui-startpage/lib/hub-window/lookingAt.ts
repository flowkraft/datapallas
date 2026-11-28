/*
 * The text block in front of each message the user types in the AI Hub window: what the user is looking at, so the agent knows what "this"
 * means. The tab and its slide (on an agent tab the board's card shown, on Plans the plan file and its slide), the Code Server when its inner
 * tab is in front, and the page behind the window (a page can say more about itself: setPageContext, e.g. the canvas on /explore-data), with
 * the errors the browser saw on it (pageProblems.ts: the console's and the network's, counted, a few).
 * Nothing else: no instruction, no memory, no history (the lifelong conversation holds that).
 */
import { pageProblems } from "./pageProblems";

export type Looking = {
  /** The window's tab ("Backend Apps/Jobs"); none: the window is closed (the chat box is on the page alone). */
  tab?: string;
  /** On an agent tab: whose board, its file as the agents see it, and the slide shown (n of `of`, its text); `boards` false: the screens of the
   * boards are switched off, nothing about a board is said. */
  board?: { agent: string; name: string; file: string; slide?: { n: number; of: number; text: string }; missing?: boolean; boards?: boolean };
  /** On the Plans tab: the plan file and the slide shown. */
  plan?: { path: string; slide?: { n: number; of: number; text: string } };
  /** The Code Server inner tab in front: the folder it shows. */
  codeServer?: string;
  /** The page behind the window: its address, what the page says about itself, the errors the browser saw on it (the block's lines). */
  page?: { path: string; about?: string; problems?: string[] };
};

const MAX_SLIDE = 6000;
const cut = (s: string) => (s.length > MAX_SLIDE ? `${s.slice(0, MAX_SLIDE)} …` : s);

/** The block, one fact per line. */
export function lookingAt(l: Looking): string {
  const out = l.tab ? [`Looking at: the AI Hub window, tab "${l.tab}"`] : [];
  const b = l.board;
  if (b && b.boards !== false) {
    if (b.missing) out.push(`Topic: ${b.name}'s Kanban board ${b.file} (not made yet)`);
    else {
      out.push(`Topic: ${b.name}'s Kanban board ${b.file}`);
      if (b.slide) out.push(`Slide ${b.slide.n} of ${b.slide.of}`, `Slide content: '${cut(b.slide.text)}'`);
      else out.push("The board has no card.");
    }
  }
  if (l.plan) {
    out.push(`Topic: Plan ${l.plan.path}`);
    if (l.plan.slide) out.push(`Slide ${l.plan.slide.n} of ${l.plan.slide.of}`, `Slide content: '${cut(l.plan.slide.text)}'`);
  }
  if (l.codeServer) out.push(`In front: the Code Server on ${l.codeServer}`);
  if (l.page) out.push(`${l.tab ? "The page behind the window:" : "Looking at: the page"} ${l.page.path}${l.page.about ? `\n${l.page.about}` : ""}`);
  if (l.page?.problems?.length) out.push(...l.page.problems);
  return out.join("\n");
}

/** The message as the agent gets it: the block, then the user's words. */
export const withLookingAt = (block: string, text: string) => (block ? `${block}\nUser query: ${text}` : text);

// What the page behind the window says about itself (a canvas, a connection, ...); "" says nothing more than its address.
let pageAbout = "";
const subs = new Set<() => void>();
/** A page tells the window what it shows (call it again when that changes, with "" when it leaves). */
export function setPageContext(about: string) { if (about !== pageAbout) { pageAbout = about; subs.forEach((f) => f()); } }
export const pageContext = () => pageAbout;
export const subscribePageContext = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

// What the window shows now (its tab, its slide, the Code Server), said by the window while it is open; closed, only the page is said.
let windowLooking: (() => Omit<Looking, "page">) | null = null;
export const setWindowLooking = (f: (() => Omit<Looking, "page">) | null) => { windowLooking = f; };
/** The block for a line typed now: what the window shows (when it is open) and the page behind it. */
export function currentLooking(pagePath: string): string {
  const about = pageContext(), problems = pageProblems(pagePath);
  return lookingAt({ ...(windowLooking?.() ?? {}), page: { path: pagePath, ...(about ? { about } : {}), ...(problems.length ? { problems } : {}) } });
}
