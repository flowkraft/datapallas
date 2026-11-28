import { createHash, timingSafeEqual } from "node:crypto";
import { patchRoom, roomDoc, REAL_ROOM } from "../voice/history";
import { liveKitKeys } from "../voice/livekit";
import { roomOf, roomWith } from "../voice/rooms";

/*
 * The sensitive-data pad: where the answer of a private query goes (the db-query skill's --private), so that the user sees the rows and the
 * agent, and so the AI vendor behind it, never does. One per call or meeting, kept beside it in the History (history.ts RoomDoc.pad); a new
 * answer replaces the one before. Off unless AGENTS_SENSITIVE_PAD=on (the compose; .env.example): off, there is no pad on the page, the
 * agents are not told about it, /api/sensitive/* answers 404 and the key-proxy's private query refuses.
 *
 * HOW THE ROWS ARE KEPT FROM THE AGENT:
 *  1. WRITE: only the key-proxy. A write carries the tools key (toolsAllowed): sha256("sensitive-writer:" + LiveKit's secret), made here from
 *     a secret no agent holds and written to the key-proxy's keys.json (no agent container mounts it). The key-proxy knows the agent by the
 *     Linux user of its connection (the kernel says it), never by what the agent says; the rows go to the call or meeting that agent is in
 *     now (roomOfAgent), and are refused when it is in none (409 "no call"). The agent gets back the row count and the columns only.
 *  2. READ: only the user's page (/api/sensitive/pad behind the hub's sign-in, like the rest of the AI). No route gives the pad back to a
 *     tool or an agent.
 *  3. NOTHING OF IT ON THE CALL'S CHANNEL: the page is told only that the pad changed ({ t: "sensitive" }) and fetches it itself. The
 *     agents' turns, the transcript and the minutes never hold it.
 *  4. PRIVATE VALUES ("$NAME"): when a query gives several candidates the pad shows them as a choice and the user picks one (pickRow); its
 *     columns are kept under names the agent can use later without seeing the values.
 */
export type Cell = string | null;
export type Pad = {
  title: string; agent: string; source: string; at: number; kind: "table" | "text";
  columns?: string[]; rows?: Cell[][]; more?: boolean; text?: string;
  /** A choice: private value name -> column; the user picks a row. */
  keep?: Record<string, number>;
  picked?: number;
  /** The query as it ran, for the user to run themselves (the SQL tab). */
  sql?: string;
};
export const VALUE_NAME = /^[A-Z][A-Z0-9_]{0,39}$/;
const AGENT = /^[a-z][a-z0-9-]{0,40}$/;
const PAD_MAX = 16 << 20;
const VALUE_MAX = 4000;
const VALUES_MAX = 40;
const ROWS_MAX = 5000;

/** AGENTS_SENSITIVE_PAD=on turns the pad on; anything else (not set) is off. */
export const sensitivePadOn = () => (process.env.AGENTS_SENSITIVE_PAD || "off").trim().toLowerCase() === "on";

/** The key the key-proxy writes with; "" while LiveKit has made no keys (then nothing can write). Never sent anywhere but the key-proxy's file. */
export const toolsKey = (keys = liveKitKeys()) => (keys ? createHash("sha256").update(`sensitive-writer:${keys.secret}`).digest("hex") : "");

/** Whether a request carries the tools key (x-sensitive-key), compared in constant time. */
export function toolsAllowed(req: Request, want = toolsKey()): boolean {
  const got = req.headers.get("x-sensitive-key") || "";
  if (!want || got.length !== want.length) return false;
  return timingSafeEqual(Uint8Array.from(Buffer.from(got)), Uint8Array.from(Buffer.from(want)));
}

/** The call or meeting `agent` is in now, or undefined: then there is no pad for its answers. */
export const roomOfAgent = (agent: string) => roomWith(agent)?.room;

/** What an agent in a call or meeting is told while the pad is on ("" off). */
export function padNote(): string {
  if (!sensitivePadOn()) return "";
  return 'The sensitive-data pad is on: when the user wants to see private data (names, contacts, amounts) without it reaching you, run the db-query skill with --private "<a short title>": the rows go to the user\'s pad and you get back only how many rows there are and their columns. Never ask the user to read the pad\'s values to you.';
}

const ping = (room: string) => { try { roomOf(room)?.tell({ t: "sensitive", at: Date.now() }); } catch { /* no page: it fetches when opened */ } };

export function readPad(room: string): Pad | null { const p = roomDoc(room).pad; return p && typeof p === "object" ? (p as Pad) : null; }
export function writePad(room: string, pad: Pad) {
  if (Buffer.byteLength(JSON.stringify(pad)) > PAD_MAX) throw new Error(`the answer is larger than ${PAD_MAX >> 20} MB: narrow it`);
  patchRoom(room, { pad });
  ping(room);
}
export function getValues(room: string): Record<string, string> { return { ...(roomDoc(room).values ?? {}) }; }
export function setValues(room: string, values: Record<string, string>) {
  const names = Object.keys(values);
  if (!names.length) return;
  for (const n of names) {
    if (!VALUE_NAME.test(n)) throw new Error(`${n.slice(0, 40)}: a private value's name is upper case letters, digits and _, starting with a letter`);
    if (typeof values[n] !== "string" || values[n].length > VALUE_MAX) throw new Error(`${n}: a private value is text of at most ${VALUE_MAX} characters`);
  }
  const have = getValues(room);
  if (new Set([...Object.keys(have), ...names]).size > VALUES_MAX) throw new Error(`at most ${VALUES_MAX} private values per call or meeting`);
  patchRoom(room, { values: { ...have, ...values } });
}

/** The user picked row `row` of a choice: its columns become the private values the query asked for (pad.keep). */
export function pickRow(room: string, row: number): Pad {
  const pad = readPad(room);
  if (!pad?.keep || !pad.rows || !pad.columns) throw new Error("The pad holds no choice now.");
  const r = pad.rows[row];
  if (!r) throw new Error("No such row.");
  const values: Record<string, string> = {};
  for (const [name, col] of Object.entries(pad.keep)) {
    const v = r[col];
    if (v === null || v === undefined) throw new Error(`That row has no ${pad.columns[col] ?? "value"} (NULL): pick another one.`);
    values[name] = v;
  }
  setValues(room, values);
  const out = { ...pad, picked: row };
  patchRoom(room, { pad: out });
  ping(room);
  return out;
}

const str = (v: unknown, max: number) => (typeof v === "string" && v.length <= max ? v : undefined);

/** The answer the key-proxy sent, checked field by field (the shape the page shows), or why not. */
export function padOf(agent: string, p: Record<string, unknown>): Pad | string {
  const title = str(p.title, 200)?.trim(), source = str(p.source, 40);
  if (!title || !source) return "pad takes a title (at most 200 characters) and a source";
  const sql = p.sql === undefined ? undefined : str(p.sql, 1 << 20);
  if (p.sql !== undefined && sql === undefined) return "sql is the query, at most 1 MB";
  const from = sql !== undefined ? { sql } : {};
  if (p.kind === "text") {
    const text = str(p.text, 8 << 20);
    return text === undefined ? "a text pad takes text" : { title, agent, source, at: Date.now(), kind: "text", text, ...from };
  }
  if (p.kind !== "table") return "kind is table or text";
  const columns = p.columns, rows = p.rows;
  if (!Array.isArray(columns) || !columns.every((c) => typeof c === "string") || !Array.isArray(rows)) return "a table takes columns and rows";
  if (!rows.every((r) => Array.isArray(r) && r.length === columns.length && r.every((v) => v === null || typeof v === "string"))) return "each row has one text or null per column";
  let keep: Record<string, number> | undefined;
  if (p.keep !== undefined) {
    const k = p.keep as Record<string, unknown>;
    if (!k || typeof k !== "object" || !Object.entries(k).every(([n, c]) => VALUE_NAME.test(n) && Number.isInteger(c) && (c as number) >= 0 && (c as number) < columns.length)) return "keep maps value names to column numbers";
    keep = k as Record<string, number>;
  }
  const more = p.more === true || rows.length > ROWS_MAX;
  return { title, agent, source, at: Date.now(), kind: "table", columns: columns as string[], rows: (rows as Cell[][]).slice(0, ROWS_MAX), ...(more ? { more: true } : {}), ...(keep ? { keep } : {}), ...from };
}

export type Answer = { status: number; body: Record<string, unknown> };
const off: Answer = { status: 404, body: { error: "Not found" } };

/**
 * POST /api/sensitive/tools (the key-proxy, with the tools key):
 *   { op: "room",   agent }                     -> { room }: may this agent's query write now (asked before the query runs)
 *   { op: "write",  agent, pad }                -> { room, at }: replaces the pad of the agent's call or meeting
 *   { op: "values", agent, set?, get? }         -> { names, values? }: private values (the key-proxy fills them in a query)
 * Off: 404. No tools key: 401. The agent in no call or meeting: 409 "no call".
 */
export function toolsAnswer(allowed: boolean, b: Record<string, unknown>): Answer {
  if (!sensitivePadOn()) return off;
  if (!allowed) return { status: 401, body: { error: "not accepted" } };
  const agent = String(b.agent ?? "");
  if (!AGENT.test(agent)) return { status: 400, body: { error: "agent is the agent's name" } };
  const room = roomOfAgent(agent);
  if (!room) return { status: 409, body: { error: "no call", message: "not in a call or meeting with the user now: private rows go only to the sensitive-data pad of a call or meeting, so nothing was done" } };
  try {
    if (b.op === "room") return { status: 200, body: { room } };
    if (b.op === "write") {
      const pad = padOf(agent, (b.pad ?? {}) as Record<string, unknown>);
      if (typeof pad === "string") return { status: 400, body: { error: pad } };
      writePad(room, pad);
      return { status: 200, body: { room, at: pad.at } };
    }
    if (b.op === "values") {
      if (b.set !== undefined) setValues(room, b.set as Record<string, string>);
      const get = Array.isArray(b.get) ? (b.get as unknown[]).filter((n): n is string => typeof n === "string" && VALUE_NAME.test(n)) : undefined;
      const all = getValues(room);
      return { status: 200, body: { names: Object.keys(all).sort(), ...(get ? { values: Object.fromEntries(get.filter((n) => n in all).map((n) => [n, all[n]])) } : {}) } };
    }
    return { status: 400, body: { error: "op is room, write or values" } };
  } catch (e) { return { status: 400, body: { error: (e as Error).message } }; }
}

/**
 * /api/sensitive/pad (the user's page, SensitivePadModal):
 *   GET ?room=R           -> { pad, values }: the answer it holds (null: none yet) and the private values
 *   POST { room, pick }   -> { pad, values }: the user picked row `pick` of a choice
 * Off: 404.
 */
export function padAnswer(method: "GET" | "POST", room: string, body: Record<string, unknown> = {}): Answer {
  if (!sensitivePadOn()) return off;
  if (!REAL_ROOM.test(room)) return { status: 400, body: { error: "invalid room" } };
  try {
    if (method === "POST") {
      if (!Number.isInteger(body.pick) || (body.pick as number) < 0) return { status: 400, body: { error: "pick is a row number" } };
      return { status: 200, body: { pad: pickRow(room, body.pick as number), values: getValues(room) } };
    }
    return { status: 200, body: { pad: readPad(room), values: getValues(room) } };
  } catch (e) { return { status: method === "POST" ? 400 : 500, body: { error: (e as Error).message } }; }
}

/** The key-proxy's private query follows the switch: on (and LiveKit's keys made), where to ask and the tools key; off, nothing (it refuses). */
export async function syncPadToProxy(): Promise<void> {
  const key = sensitivePadOn() ? toolsKey() : "";
  const hub = (process.env.AI_HUB_INTERNAL_URL || "http://flowkraft-ai-hub-frend:3000").replace(/\/+$/, "");
  const chat2db = (process.env.CHAT2DB_URL || "http://flowkraft-ai-hub-chat2db:8888").replace(/\/+$/, "");
  try {
    const { writePrivateQuery } = await import("../letta-code/aiProviders");
    writePrivateQuery(key ? { hub: `${hub}/api/sensitive/tools`, chat2db, key } : null);
  } catch (e) { console.warn(`[sensitive] the key-proxy's private query was not written: ${(e as Error)?.message || e}`); }
}
