/* eslint-disable @typescript-eslint/no-explicit-any -- a log row's data is whatever its event carried */
import { appendVoiceLog, deleteVoiceRooms, getVoiceRoom, setVoiceRoom, voiceLogOf, voiceLogRooms } from "../../../lib/db";

/*
 * The History of calls and meetings, in the hub's SQLite (lib/db voice_log and voice_room): one log row per event of a call or meeting (who
 * said what, who joined, how far each agent of a meeting had read, its start and end), and per room what is kept beside it: the title the
 * user gave it, its Minutes of Meeting, its sensitive-data pad and private values. The Meetings tab's History reads it, Continue rebuilds a
 * meeting from it, "Delete All Meetings and Calls" empties it. The agents' own conversations are another thing: each one keeps what it heard.
 */
export type Row = { ts: number; type: string; agent: string; data: any };
export type MinutesDoc = { state: "writing" | "ok" | "failed"; at: number; text?: string; writer?: string; edited?: boolean; error?: string };
/** A meeting's plan (meeting/plan.ts, Write Plan): the file one of its agents writes from the minutes (`path`: the agents' path); `answers`:
 * what the writer said when the file was not written. */
export type PlanDoc = { state: "writing" | "ok" | "failed"; at: number; writer: string; path: string; error?: string; answers?: string[] };
export type RoomDoc = { title?: string; minutes?: MinutesDoc; plan?: PlanDoc; pad?: unknown; values?: Record<string, string>; todo?: { items?: { state?: string }[] };
  /** A call's own model and thinking level for its agent (roomActions.ts), for its Continue. */
  choice?: { agent: string; level: string | null; model: string | null } };
/** The rooms the hub itself opens (the token route: `voice-<ms>-<8 hex>`). */
export const REAL_ROOM = /^voice-\d{10,}-[0-9a-f]{8}$/;
export const TITLE_MAX = 200;
/** A "writing" older than this was lost (the hub restarted in the middle): the minutes count as not written. */
export const WRITING_MAX_MS = 15 * 60 * 1000;

/** One event of a call or meeting; never fails the call (the History is best effort). */
export function writeEvent(room: string, event: { type: string; agent: string; [k: string]: unknown }): void {
  const { type, agent, ...data } = event;
  try { appendVoiceLog(room, Date.now(), type, agent, JSON.stringify(data)); } catch { /* best effort */ }
}

export function rowsOf(room: string): Row[] {
  try {
    return voiceLogOf(room).map((r) => { let data: any = {}; try { data = JSON.parse(r.data || "{}"); } catch { /* none */ } return { ts: Number(r.ts), type: r.type, agent: r.agent, data }; });
  } catch { return []; }
}

export function roomDoc(room: string): RoomDoc {
  try { const raw = getVoiceRoom(room); const j = raw ? JSON.parse(raw) : {}; return j && typeof j === "object" ? j : {}; } catch { return {}; }
}
/** Changes what is kept beside a room's log (a key set to undefined goes). */
export function patchRoom(room: string, patch: Partial<RoomDoc>): RoomDoc {
  const next: Record<string, unknown> = { ...roomDoc(room) };
  for (const [k, v] of Object.entries(patch)) if (v === undefined) delete next[k]; else next[k] = v;
  setVoiceRoom(room, JSON.stringify(next));
  return next as RoomDoc;
}

/** The minutes as the History shows them: a "writing" that nobody finishes (a restart) shows as not written. */
export function shownMinutes(doc: MinutesDoc | undefined, now = Date.now()): MinutesDoc | null {
  if (!doc) return null;
  if (doc.state === "writing" && now - doc.at > WRITING_MAX_MS) return { state: "failed", at: doc.at, error: "The writing was interrupted." };
  return doc;
}

/** The words of a user line of the log after the corrections made later (`line.edited` rows after row `at`). */
export function editedText(rows: Row[], at: number, text: string): string {
  let t = text;
  for (let j = at + 1; j < rows.length; j++) { const e = rows[j]; if (e.type === "line.edited" && String(e.data?.from) === t) t = String(e.data.to); }
  return t;
}

/** The user lines of a meeting taken back before any agent read them (a `line.dropped` row after each): their row indexes. */
export function droppedAt(rows: Row[]): Set<number> {
  const out = new Set<number>();
  rows.forEach((e, i) => {
    if (e.type !== "line.dropped") return;
    for (let j = i - 1; j >= 0; j--) {
      const l = rows[j];
      if (l.type === "meeting.line" && l.data.speaker === "user" && !out.has(j) && editedText(rows.slice(0, i), j, String(l.data.text ?? "")) === String(e.data.text)) { out.add(j); break; }
    }
  });
  return out;
}

export type Line = { who: string; text: string; ts: number; edited?: true; tag?: "autocorrect" | "did-you-mean" | "continued" };
const said = (lines: Line[]) => lines.filter((l) => l.tag !== "continued").length;

/** The log of one room as transcript lines: a meeting by its `meeting.line` rows, a call by what was said, typed and answered. */
export function toLines(rows: Row[]): Line[] {
  const out: Line[] = [];
  const meeting = rows.some((e) => e.type === "meeting.start");
  const dropped = droppedAt(rows);
  rows.forEach((e, i) => {
    if (e.type === "meeting.continue" || e.type === "call.continue") { out.push({ who: "note", text: "Continued", ts: e.ts, tag: "continued" }); return; }
    if (e.type === "agent.autocorrected") { out.push({ who: e.agent, text: `Understood as: ${String(e.data.phrase)}`, ts: e.ts, tag: "autocorrect" }); return; }
    if (e.type === "agent.did-you-mean") { out.push({ who: e.agent, text: `Did you mean “${String(e.data.options?.[0])}” or “${String(e.data.options?.[1])}”? (heard: “${String(e.data.heard)}”)`, ts: e.ts, tag: "did-you-mean" }); return; }
    if (meeting) {
      if (e.type !== "meeting.line" || dropped.has(i)) return;
      const text = String(e.data.text ?? ""), now = e.data.speaker === "user" ? editedText(rows, i, text) : text;
      out.push({ who: e.data.speaker === "user" ? "you" : String(e.data.speaker), text: now, ts: e.ts, ...(now !== text ? { edited: true as const } : {}) });
      return;
    }
    if (e.type === "user.spoken" || e.type === "user.typed") {
      const text = String(e.data.text ?? ""), now = editedText(rows, i, text);
      out.push({ who: "you", text: now, ts: e.ts, ...(now !== text ? { edited: true as const } : {}) });
    } else if (e.type === "agent.reply" && String(e.data.text ?? "").trim()) out.push({ who: e.agent, text: String(e.data.text), ts: e.ts });
  });
  return out;
}

export type Described = {
  room: string; kind: "call" | "meeting"; agents: string[]; observers: string[]; facilitator?: string; topic?: string; renamed: boolean;
  mode: "voice" | "text"; startedAt: number; endedAt?: number; lines: Line[]; minutes: MinutesDoc | null;
  /** How far its todo list got (/todolist, todo.ts), when it had one: the History's "☑ 3/21". */
  todo?: { done: number; total: number };
};
/** The count of a kept todo list (todo.ts countOf, here without its import). */
const todoCount = (t: RoomDoc["todo"]) => (t && Array.isArray(t.items) ? { done: t.items.filter((i) => i?.state === "done").length, total: t.items.length } : undefined);

/** One call or meeting as the History shows it: kind, who was in it (a meeting: in the invitation order, then who joined), its lines and minutes. */
export function describe(room: string, rows = rowsOf(room)): Described | null {
  if (!rows.length) return null;
  const start = rows.find((e) => e.type === "meeting.start");
  const keys = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
  const joined = rows.filter((e) => e.type === "meeting.join").map((e) => String(e.agent));
  const first = start ? keys(start.data.participants) : [];
  const invited = [...first, ...joined.filter((j, i) => !first.includes(j) && joined.indexOf(j) === i)];
  const observers = start ? keys(start.data.observers).filter((o) => !invited.includes(o)) : [];
  const callAgents = rows.filter((e) => e.type === "call.start").map((e) => String(e.agent));
  const agents = start ? [...invited, ...observers] : callAgents.filter((a, i) => callAgents.indexOf(a) === i);
  const doc = roomDoc(room), own = doc.title?.trim(), todo = todoCount(doc.todo);
  const callStart = start ? undefined : rows.find((e) => e.type === "call.start"); // a call may have a topic too
  const said = (start ?? callStart)?.data.topic;
  const topic = own || (typeof said === "string" && said.trim() ? said.trim() : undefined);
  const lastIndex = (types: string[]) => rows.reduce((at, e, i) => (types.includes(e.type) ? i : at), -1);
  const endAt = lastIndex(["meeting.end", "call.end"]), openAt = lastIndex(["meeting.start", "meeting.continue", "call.start", "call.continue"]);
  const opened = start ?? rows.find((e) => e.type === "call.start");
  return {
    room, kind: start ? "meeting" : "call", agents, observers, ...(typeof start?.data.facilitator === "string" ? { facilitator: start.data.facilitator } : {}),
    ...(topic ? { topic } : {}), renamed: !!own, mode: opened?.data.mode === "text" ? "text" : "voice", startedAt: rows[0].ts,
    ...(endAt > openAt ? { endedAt: rows[endAt].ts } : {}), lines: toLines(rows), minutes: shownMinutes(doc.minutes), ...(todo ? { todo } : {}),
  };
}

const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
export const LIST_PAGE_SIZE = 5;

/** The History list, newest first, a page at a time: calls and meetings with something said in them; `q` searches the transcripts. */
export function listHistory(o: { page?: number; q?: string } = {}) {
  const q = fold((o.q ?? "").trim()).slice(0, 100);
  const all = [];
  for (const r of voiceLogRooms()) {
    if (!REAL_ROOM.test(r.room)) continue;
    const d = describe(r.room);
    if (!d || !said(d.lines)) continue;
    const hits = q ? d.lines.filter((l) => fold(l.text).includes(q)) : [];
    if (q && !hits.length && !fold(d.topic ?? "").includes(q)) continue;
    const { lines, ...rest } = d;
    all.push({ ...rest, lastAt: r.last, messages: said(lines), ...(hits[0] ? { snippet: hits[0].text.slice(0, 160) } : {}) });
  }
  const pages = Math.max(1, Math.ceil(all.length / LIST_PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(o.page)) || 1));
  return { page, pages, total: all.length, items: all.slice((page - 1) * LIST_PAGE_SIZE, page * LIST_PAGE_SIZE) };
}

/** A new name for a call or meeting ("" takes the name back: the topic, or who was in it). */
export function rename(room: string, title: string): { ok: true; title: string | null } | { ok: false; status: number; error: string } {
  if (!REAL_ROOM.test(room)) return { ok: false, status: 400, error: "invalid room" };
  if (!rowsOf(room).length) return { ok: false, status: 404, error: "There is no such call or meeting." };
  const t = title.replace(/\s+/g, " ").trim();
  if (t.length > TITLE_MAX) return { ok: false, status: 400, error: `The title is too long (${TITLE_MAX} characters at most).` };
  patchRoom(room, { title: t || undefined });
  return { ok: true, title: t || null };
}

/** Removes the rooms named, or every one: their log, title, minutes, pad and todo list. */
export const forgetRooms = (rooms?: string[]) => deleteVoiceRooms(rooms);
/** How many calls and meetings the History holds (Delete All Meetings and Calls asks first). */
export const historySize = () => { try { return voiceLogRooms().length; } catch { return 0; } };
