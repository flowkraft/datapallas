import { useSyncExternalStore } from "react";
import { withLookingAt } from "./lookingAt";

/*
 * The AI Hub window's chat with each agent: typed lines on the agent's lifelong conversation, through the agent's queue (the hub's
 * OpenAI-compatible endpoint, as the window's door). One turn at a time per agent here too: a line typed while the agent answers waits and goes
 * next; Stop ends the turn on its way, the waiting ones still go. Kept for the whole page life, apart from the screens: the window closed, its
 * chat box, inline or floating, shows the same lines; a turn on its way goes on. Each line is sent with what the user is looking at in front
 * (lookingAt.ts) and its pictures (saved in the agent's office by the hub).
 */
export type WindowLine = {
  id: string; role: "user" | "assistant"; text: string; pictures?: string[];
  status?: "queued" | "streaming" | "done" | "stopped" | "error"; error?: string;
  /** A line of a call (lib/voice/callStore.ts): said or typed in it; an answer in a call. */
  call?: "spoken" | "typed" | "answer";
};
type Waiting = { id: string; text: string; pictures: string[]; block: string };
type Session = { lines: WindowLine[]; busy: boolean; queue: Waiting[]; abort: AbortController | null };

const sessions = new Map<string, Session>();
const subs = new Set<() => void>();
let version = 0, ids = 0;
const changed = () => { version += 1; subs.forEach((f) => f()); };
const sessionOf = (agent: string) => { let s = sessions.get(agent); if (!s) { s = { lines: [], busy: false, queue: [], abort: null }; sessions.set(agent, s); } return s; };
const patchLine = (agent: string, id: string, p: Partial<WindowLine>) => { const s = sessionOf(agent); s.lines = s.lines.map((l) => (l.id === id ? { ...l, ...p } : l)); changed(); };

/** What the page behind the window does around a turn (the /explore-data canvas: saves its pending autosave before the turn, shows the
 * canvas again after a turn that changed it). `before` gives a mark that `after` gets back; a failing hook never stops the turn. */
export type TurnHooks = { before: (agent: string) => Promise<unknown>; after: (agent: string, mark: unknown) => Promise<void> };
let hooks: TurnHooks | null = null;
/** The page's hooks (null when it leaves). */
export const setTurnHooks = (h: TurnHooks | null) => { hooks = h; };

export const chatLines = (agent: string) => sessions.get(agent)?.lines ?? [];
export const chatBusy = (agent: string) => !!sessions.get(agent)?.busy;
export const subscribeChats = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
/** The lines of `agent`'s chat (re-rendered on every change). */
export function useChat(agent: string) {
  useSyncExternalStore(subscribeChats, () => version, () => 0);
  return { lines: chatLines(agent), busy: chatBusy(agent) };
}

/** The request body of one line: the text with the block in front, and its pictures as image parts. */
export function requestBody(text: string, pictures: string[], block: string) {
  const said = withLookingAt(block, text);
  const content = pictures.length ? [{ type: "text", text: said }, ...pictures.map((url) => ({ type: "image_url", image_url: { url } }))] : said;
  return { messages: [{ role: "user", content }], stream: true };
}

/** Reads the endpoint's stream into the line `id`. */
async function streamTurn(agent: string, w: Waiting, signal: AbortSignal, fetcher: typeof fetch) {
  let acc = "";
  try {
    const res = await fetcher(`/api/openai/${agent}/v1/chat/completions`, {
      method: "POST", headers: { "Content-Type": "application/json", "X-AI-Hub-Door": "window" }, body: JSON.stringify(requestBody(w.text, w.pictures, w.block)), signal,
    });
    if (!res.ok || !res.body) {
      let msg = `The AI Hub answered ${res.status}`;
      try { const j = await res.json(); msg = j?.error?.message || j?.error?.code || msg; } catch { /* keep it */ }
      patchLine(agent, w.id, { status: "error", error: msg });
      return;
    }
    const reader = res.body.getReader(), dec = new TextDecoder();
    let buf = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const raw of lines) {
        const t = raw.trim();
        if (!t.startsWith("data:")) continue;
        const data = t.slice(5).trim();
        if (!data || data === "[DONE]") continue;
        let ev: { error?: { message?: string; code?: string }; choices?: { delta?: { content?: string } }[] };
        try { ev = JSON.parse(data); } catch { continue; }
        if (ev.error) { patchLine(agent, w.id, { status: "error", error: ev.error.message || ev.error.code || "The turn failed.", text: acc }); return; }
        const d = ev.choices?.[0]?.delta?.content;
        if (d) { acc += d; patchLine(agent, w.id, { text: acc }); }
      }
    }
    patchLine(agent, w.id, acc.trim() ? { status: "done", text: acc } : { status: "error", error: "The agent gave an empty answer.", text: acc });
  } catch (e) {
    const err = e as Error;
    if (signal.aborted || err?.name === "AbortError") patchLine(agent, w.id, { status: "stopped", text: acc });
    else patchLine(agent, w.id, { status: "error", error: err?.message || "No connection to the AI Hub.", text: acc });
  }
}

async function pump(agent: string, fetcher: typeof fetch) {
  const s = sessionOf(agent);
  if (s.busy) return;
  s.busy = true; changed();
  try {
    while (s.queue.length) {
      const w = s.queue.shift()!;
      s.abort = new AbortController();
      patchLine(agent, w.id, { status: "streaming" });
      const h = hooks;
      let mark: unknown;
      if (h) { try { mark = await h.before(agent); } catch { /* the turn goes anyway */ } }
      await streamTurn(agent, w, s.abort.signal, fetcher);
      s.abort = null;
      if (h) { try { await h.after(agent, mark); } catch { /* nothing to show again */ } }
    }
  } finally { s.busy = false; changed(); }
}

/** Sends a line to `agent`: shown at once, its answer below it, after the lines waiting before it. */
export function sendLine(agent: string, text: string, pictures: string[], block: string, fetcher: typeof fetch = (...a) => fetch(...a)) {
  const s = sessionOf(agent), you = `w${++ids}`, answer = `w${++ids}`;
  s.lines = [...s.lines, { id: you, role: "user", text, ...(pictures.length ? { pictures } : {}) }, { id: answer, role: "assistant", text: "", status: "queued" }];
  s.queue.push({ id: answer, text, pictures, block });
  changed();
  return pump(agent, fetcher);
}
/** A call's line in the agent's chat (lib/voice/callStore.ts): the box shows what was said and typed in the call, and the answers. */
export function addCallLine(agent: string, l: Omit<WindowLine, "id">): string {
  const s = sessionOf(agent), id = `c${++ids}`;
  s.lines = [...s.lines, { id, ...l }];
  changed();
  return id;
}
export const patchCallLine = (agent: string, id: string, p: Partial<WindowLine>) => patchLine(agent, id, p);
/** A call's answer that said nothing (NoReply): its line goes. */
export function dropCallLine(agent: string, id: string) { const s = sessionOf(agent); s.lines = s.lines.filter((l) => l.id !== id); changed(); }
/** Stops the turn on its way (the lines waiting still go). */
export const stopTurn = (agent: string) => sessions.get(agent)?.abort?.abort();
/** For the tests. */
export const resetChats = () => { sessions.clear(); changed(); };
