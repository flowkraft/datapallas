import { voiceLogRooms } from "../../../lib/db";
import { REAL_ROOM, roomDoc, rowsOf, writeEvent, type MinutesDoc, type Row } from "./history";
import { Meeting } from "./meeting/meeting";
import { LIMITS, type AgentInfo } from "./meeting/types";
import { restoredFrom } from "./meetingRoom";
import { markClosing } from "./rooms";
import { hostedTodo } from "./todo";

/*
 * The meetings the hub lost in a restart. A live meeting is kept in the hub's memory; its log is in SQLite (history.ts). When the hub starts,
 * a meeting it lost less than LOST_MS ago is closed the usual way as soon as the agents are ready (Letta Code up, the agents synced):
 *   cut-off   its last part never ended (the hub stopped in the middle): its end goes in the log, its minutes are written (when that part said
 *             something), and each member is sent its last message (what it missed, the minutes).
 *   wrapping  it ended, but the hub stopped while its minutes were being written: they are written again and its members sent them.
 * Until it is closed, Continue and Write minutes wait (rooms.ts isClosing). An older lost meeting stays as it is: the History offers Write
 * minutes (nobody is sent anything) and Continue. The closing turns run on each agent's own model and level (the meeting's choices are gone).
 */
export const LOST_MS = 6 * 3600_000;
export const LOST_REASON = "the Agora restarted";
export type LostKind = "cut-off" | "wrapping";
type Restored = NonNullable<ReturnType<typeof restoredFrom>>;

/** Whether a meeting rebuilt from its log is one the hub lost, and how (null: a call, an older one, or one that was closed properly). */
export function lostKind(r: Restored | null, minutes: MinutesDoc | undefined, now = Date.now()): LostKind | null {
  if (!r || now - r.lastAt > LOST_MS) return null;
  if (!r.ended) return "cut-off";
  return minutes?.state === "writing" ? "wrapping" : null;
}

export type LostDeps = {
  /** The hub's agents (callDeps.ts hubAgents). */
  agents: () => AgentInfo[];
  /** One unspoken turn through the agent's queue (door "meeting", its own model and level). */
  turn: (agent: string, text: string) => Promise<{ text: string; failed: string | null }>;
  /** A row of the room's log (history.ts writeEvent). */
  write?: (room: string, e: { type: string; agent: string; [k: string]: unknown }) => void;
  /** A failed closing turn's pause before its one more try (ms). */
  pauseMs?: number;
};

/** Closes one lost meeting now, from its log (`rows`): what it was, or null when it was not one. */
export async function closeLost(room: string, rows: Row[], d: LostDeps, now = Date.now()): Promise<LostKind | null> {
  const r = restoredFrom(room, rows);
  const kind = lostKind(r, roomDoc(room).minutes, now);
  if (!r || !kind) return null;
  const write = (e: { type: string; agent: string; [k: string]: unknown }) => { try { (d.write ?? writeEvent)(room, e); } catch { /* the History is best effort */ } };
  const all = d.agents(), known = (keys: string[]) => keys.map((k) => all.find((a) => a.key === k)).filter((a): a is AgentInfo => !!a);
  const participants = known(r.participants), observers = known(r.observers).filter((o) => !participants.some((p) => p.key === o.key));
  if (!participants.length) { // its agents are gone: it only ends
    if (kind === "cut-off") write({ type: "meeting.end", agent: r.participants[0] ?? "user", participants: [...r.participants, ...r.observers], reason: LOST_REASON });
    return kind;
  }
  const box = hostedTodo(room, (_room, e) => write(e));
  const meeting: Meeting = new Meeting(participants, {
    runTurn: async (agent, text) => {
      const out = await d.turn(agent.key, text).catch((e) => ({ text: "", failed: String((e as Error)?.message ?? e) }));
      return { reply: out.text.trim(), ...(out.failed ? { failed: out.failed } : {}), speech: Promise.resolve() };
    },
    write, stopTurn: async () => {}, allAgents: all, room, limits: LIMITS, pauseMs: d.pauseMs,
    todo: { block: (a, x) => box.todo.block(a, x), watcher: () => undefined, forMinutes: () => box.todo.forMinutes() },
  }, { topic: r.topic, mode: r.mode, observers, facilitator: participants.find((p) => p.key === r.facilitator), restore: true, startedAt: r.startedAt, tz: r.tz });
  box.attach({ kind: "meeting", todoMembers: () => meeting.members, todoKeeper: () => meeting.writer, todoTitle: () => meeting.title, todoPrompt: () => Promise.resolve(undefined), stopAt: () => {}, tell: () => {} });
  box.todo.recover();
  meeting.recover(r.lines, r.cursors, r.before, r.lastAt);
  meeting.end(LOST_REASON, { logged: kind === "wrapping" });
  box.todo.close(); // as at a usual end (meetingRoom.ts): the list stays with the meeting, read only
  await meeting.closing;
  return kind;
}

/** The meetings lost less than LOST_MS ago, from the History. */
export function lostMeetings(now = Date.now()): string[] {
  let rooms: { room: string; last: number }[] = [];
  try { rooms = voiceLogRooms(); } catch { return []; }
  return rooms.filter((x) => REAL_ROOM.test(x.room) && now - Number(x.last) <= LOST_MS).map((x) => x.room)
    .filter((room) => lostKind(restoredFrom(room, rowsOf(room)), roomDoc(room).minutes, now) !== null);
}

/**
 * At the hub's start (instrumentation.ts): every lost meeting is closed once the agents are ready (`ready`), one after the other. They wait
 * as being wrapped up from now on; when the agents are not ready within `waitMs`, they stay as they are. No cap by default since 2026-12-13:
 * the agents are set up after the Agora, in the background, and a first start or a build without cache can take longer than any cap.
 */
export async function closeLostMeetings(o: { deps: LostDeps; ready: () => boolean; waitMs?: number; everyMs?: number }): Promise<{ room: string; kind: LostKind | null; error?: string }[]> {
  const rooms = lostMeetings();
  if (!rooms.length) return [];
  const done = new Map<string, () => void>();
  for (const room of rooms) markClosing(room, new Promise<void>((resolve) => done.set(room, resolve)));
  const until = Date.now() + (o.waitMs ?? Number.POSITIVE_INFINITY);
  while (!o.ready() && Date.now() < until) await new Promise((r) => setTimeout(r, o.everyMs ?? 5000));
  const out: { room: string; kind: LostKind | null; error?: string }[] = [];
  for (const room of rooms) {
    try {
      out.push({ room, kind: o.ready() ? await closeLost(room, rowsOf(room), o.deps) : null });
    } catch (e) { out.push({ room, kind: null, error: String((e as Error)?.message ?? e) }); }
    done.get(room)!();
  }
  return out;
}

/** The hub's start: its lost meetings closed with the real agents, once Letta Code is up and the agents are synced. */
export async function closeLostMeetingsAtStart(): Promise<void> {
  const [{ hubAgents, liveDeps }, { syncStatus }] = await Promise.all([import("./callDeps"), import("../letta-code/startupSync")]);
  const ready = () => { const s = syncStatus(); return s.ready && (s.phase === "done" || s.phase === "failed"); };
  const turn = (agent: string, text: string) => liveDeps.turn(agent, text, new AbortController().signal, () => {}, "meeting", null);
  const out = await closeLostMeetings({ deps: { agents: hubAgents, turn }, ready });
  for (const x of out) console.log(`[meetings] lost in a restart: ${x.room} ${x.kind ?? "left as it is"}${x.error ? ` (${x.error})` : ""}`);
}
