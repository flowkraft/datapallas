import type { Boards } from "../agent-board/boardFormat";
import { boardFileOf, slideText, type BoardSlide } from "./boardSlides";
import type { Looking } from "./lookingAt";

/*
 * What the AI Hub window's tab shows, decided apart from the screen (HubWindow.tsx draws it).
 */

/** /api/agent-boards' answer: the boards, or the switch off (404), or what went wrong. */
export function boardsFromResponse(status: number, body: unknown): { data: Boards | null; off: boolean; error: string } {
  if (status === 404) return { data: null, off: true, error: "" };
  if (status < 200 || status > 299) return { data: null, off: false, error: (body as { error?: string } | null)?.error || `the AI Hub answered ${status}` };
  return { data: body as Boards, off: false, error: "" };
}

export type TabBody = "plans" | "code" | "chat" | "error" | "loading" | "empty" | "slides";
/** The body of the tab: Plans; the Code Server in front; the boards switched off: the chat box in place of the slides; the board's slides, or
 * why there are none (it could not be read, it is being read, no board yet or no card). */
export function bodyOf(o: { tab: string; agent?: string; codeFront: boolean; boardsOff: boolean; loading: boolean; error: string; hasData: boolean; slides: number }): TabBody {
  if (o.tab === "plans" || !o.agent) return "plans";
  if (o.codeFront) return "code";
  if (o.boardsOff) return "chat";
  if (o.error && !o.hasData) return "error";
  if (o.loading || !o.hasData) return "loading";
  return o.slides ? "slides" : "empty";
}

/** What the window shows now, for the "looking at" block: the tab, the agent's board and its slide (nothing about a board with the boards
 * switched off), on Plans the plan shown and its slide, the Code Server's folder when it is in front. */
export function windowLooking(o: {
  tab: string; agent?: string; name?: string; boardsOff: boolean; missing: boolean; slides: BoardSlide[]; i: number;
  plan?: { path: string; slide?: { n: number; of: number; text: string } } | null; codeServer?: string;
}): Omit<Looking, "page"> {
  const cur = o.slides[o.i];
  return {
    tab: o.tab,
    ...(o.agent ? { board: {
      agent: o.agent, name: o.name ?? o.agent, file: boardFileOf(o.agent), boards: !o.boardsOff,
      ...(o.missing ? { missing: true } : {}), ...(cur ? { slide: { n: o.i + 1, of: o.slides.length, text: slideText(cur) } } : {}),
    } } : {}),
    ...(o.plan ? { plan: { path: o.plan.path, ...(o.plan.slide ? { slide: o.plan.slide } : {}) } } : {}),
    ...(o.codeServer ? { codeServer: o.codeServer } : {}),
  };
}
