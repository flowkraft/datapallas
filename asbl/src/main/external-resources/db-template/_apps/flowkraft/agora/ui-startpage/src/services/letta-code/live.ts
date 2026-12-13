/* eslint-disable @typescript-eslint/no-explicit-any -- Letta Code's App Server messages are untyped JSON */
import { createAppServerClient } from "@letta-ai/letta-code/app-server-client";
import { appServerToken, appServerUrls, withTimeout } from "./client";
import { transcriptFacts, type EventItem } from "./events";
import { agentRecordOf, debugAgentKeys } from "./lettaData";
import { lifelongConversationId } from "./lifelong";
import { queueNow } from "./queue";
import { roomWith } from "../voice/rooms";
import { lastModelCallOf, refreshUsage } from "./usageLog";

/*
 * What each agent is really doing, put together from three sources: the App Server's own report of the agent's lifelong
 * conversation (its `sync` answer: the loop status, the active runs, the tools being executed, the background processes, the
 * queue), how long nothing has moved (the newest of: the last write to its transcript, its last model call in the key-proxy's
 * usage log) and the hub's own queue. It tells a run that works from one that only exists:
 *   working : the loop is busy (calling the model, running a tool or a command) and something moves
 *   waiting : the run waits for an approval
 *   stuck   : a run is registered but the loop is idle, or the loop "works" for minutes with nothing happening (no tool, no
 *             process, no write, no model call), or a turn was refused with "already has an active run" and nothing has moved since
 *   idle    : nothing
 */
export type LiveState = "idle" | "working" | "waiting" | "stuck" | "unknown";
export type Truth = { agent: string; state: LiveState; loop: string; runIds: string[]; tools: number; background: number; queued: number; quietMs: number | null; why: string };

const G = globalThis as any;
const REFUSED: Map<string, { at: number; runId: string }> = (G.__lcActiveRunRefused ??= new Map());
/** A turn of the agent was refused because its conversation "already has an active run": a run exists that nobody works on. */
export function noteActiveRunRefused(agent: string, message: string) {
  const runId = /\(([\w-]+)\)\s*$/.exec(message)?.[1] ?? "";
  REFUSED.set(agent, { at: Date.now(), runId });
}
/** Letta Code was restarted: the remembered refusals are about runs that no longer exist. */
export function clearRefused() { REFUSED.clear(); }

const QUIET_REGISTERED_MS = 60_000;
const QUIET_WORKING_MS = 3 * 60_000;
const REFUSED_WINDOW_MS = 10 * 60_000;

const WORDS: Record<string, string> = {
  SENDING_API_REQUEST: "calling the model", PROCESSING_API_RESPONSE: "reading the model's answer", EXECUTING_CLIENT_SIDE_TOOL: "running a tool",
  EXECUTING_COMMAND: "running a command", RETRYING_API_REQUEST: "retrying a model call", WAITING_ON_APPROVAL: "waiting for an approval", WAITING_ON_INPUT: "idle",
};
export const loopWords = (loop: string) => WORDS[loop] ?? loop.toLowerCase().replace(/_/g, " ");

export type Raw = { loop: string; runIds: string[]; tools: number; background: number; queued: number };

/** One connection, one `sync` per agent: what the App Server says each lifelong conversation is doing right now. */
async function ask(keys: string[]): Promise<Map<string, Raw>> {
  const out = new Map<string, Raw>();
  const c = createAppServerClient({ url: appServerUrls().ws, authToken: appServerToken(), requestTimeoutMs: 6000 });
  await withTimeout(c.connect(), 6000, "connect");
  let now: Raw | null = null;
  c.onMessage((m: any) => {
    if (!now) return;
    if (m.type === "update_loop_status") { now.loop = String(m.loop_status?.status ?? "WAITING_ON_INPUT"); now.runIds = m.loop_status?.active_run_ids ?? []; now.tools = (m.loop_status?.executing_tool_call_ids ?? []).length; }
    else if (m.type === "update_queue") now.queued = Array.isArray(m.queue) ? m.queue.length : 0;
    else if (m.type === "update_device_status") now.background = (m.device_status?.background_processes ?? []).length;
  });
  try {
    for (const k of keys) {
      const a = await agentRecordOf(k);
      if (!a) continue;
      now = { loop: "WAITING_ON_INPUT", runIds: [], tools: 0, background: 0, queued: 0 };
      try {
        const conv = await lifelongConversationId(a.id);
        await c.request("sync", { type: "sync", runtime: { agent_id: a.id, conversation_id: conv }, force_device_status: true } as any);
        out.set(k, now);
      } catch { /* this agent stays unknown */ }
      now = null;
    }
  } finally { c.close(); }
  return out;
}

export function judge(agent: string, raw: Raw | undefined, quietMs: number | null, holder: boolean, now = Date.now()): Truth {
  if (!raw) return { agent, state: "unknown", loop: "", runIds: [], tools: 0, background: 0, queued: 0, quietMs, why: "the App Server did not answer for this agent" };
  const base = { agent, loop: raw.loop, runIds: raw.runIds, tools: raw.tools, background: raw.background, queued: raw.queued, quietMs };
  const working = raw.loop !== "WAITING_ON_INPUT" && raw.loop !== "WAITING_ON_APPROVAL";
  const refused = REFUSED.get(agent);
  const quiet = quietMs ?? 0;
  const min = Math.round(quiet / 60000);
  if (raw.runIds.length && !working && raw.loop !== "WAITING_ON_APPROVAL" && quiet > QUIET_REGISTERED_MS)
    return { ...base, state: "stuck", why: `run ${raw.runIds[0]} is active but the agent is idle and nothing has moved for ${min} min` };
  if (working && !raw.tools && !raw.background && quiet > QUIET_WORKING_MS)
    return { ...base, state: "stuck", why: `${loopWords(raw.loop)} for ${min} min with no tool, no process, nothing written and no model call` };
  if (!holder && !working && !raw.runIds.length && refused && now - refused.at < REFUSED_WINDOW_MS && quiet > 90_000)
    return { ...base, state: "stuck", why: `The agents' server refuses new turns ("already has an active run"${refused.runId ? ` ${refused.runId}` : ""}) but nothing has moved for ${min} min` };
  if (raw.loop === "WAITING_ON_APPROVAL") return { ...base, state: "waiting", why: "waiting for an approval" };
  if (working || raw.runIds.length) return { ...base, state: "working", why: loopWords(raw.loop) };
  return { ...base, state: "idle", why: "idle" };
}

/** Milliseconds since anything moved for the agent: its transcript was written or it called the model (null: never). */
export async function quietOf(key: string, now = Date.now()): Promise<number | null> {
  const a = await agentRecordOf(key).catch(() => undefined);
  const touched = (await transcriptFacts(key).catch(() => null))?.touched ?? 0;
  const called = a ? lastModelCallOf(a.id) : 0;
  const last = Math.max(touched, called);
  return last ? now - last : null;
}

let cache: { at: number; data: Record<string, Truth> } | null = null;
let pending: Promise<Record<string, Truth>> | null = null;

/** The truth of every agent (Pythia too), at most one probe every 2 seconds however many screens ask. */
export function truthNow(maxAgeMs = 1500): Promise<Record<string, Truth>> {
  if (cache && Date.now() - cache.at < maxAgeMs) return Promise.resolve(cache.data);
  if (pending) return pending;
  pending = (async () => {
    const keys = debugAgentKeys();
    const holders = new Set(queueNow().filter((q) => q.holder).map((q) => q.agent));
    await refreshUsage();
    let raws = new Map<string, Raw>();
    try { raws = await withTimeout(ask(keys), 10_000, "probe"); } catch { /* everything unknown */ }
    const data: Record<string, Truth> = {};
    for (const k of keys) data[k] = judge(k, raws.get(k), await quietOf(k), holders.has(k));
    cache = { at: Date.now(), data };
    return data;
  })().finally(() => { pending = null; });
  return pending;
}

export function forgetTruth() { cache = null; }

/** A step of the agent: a tool call (its tool, a short line of what it does, its status, when). */
export type Step = { tool: string; what: string; status: string; at: number };
export type LiveRow = {
  key: string; state: LiveState; doing: string | null; loop: string | null; since: number | null;
  now: Step | null; last: Step | null; queued: number; why: string | null;
  /** The call or meeting it is in now (its turns come through the queue's door "voice" or "meeting"). */
  room: { kind: "call" | "meeting"; title: string; room: string } | null;
};
const roomOfAgent = (key: string): LiveRow["room"] => {
  const r = roomWith(key);
  if (!r) return null;
  return r.kind === "meeting" ? { kind: "meeting", title: r.meeting.title, room: r.room } : { kind: "call", title: "a call with the user", room: r.room };
};

const DOOR: Record<string, string> = { chat: "a chat message", window: "a message in the Agora window", voice: "a call", meeting: "a meeting", api: "a message from an app", kilo: "a Kilo Code message", prompts: "a prompt sent from the Prompts tab", a2a: "a message of another agent", actions: "an action sent from the Actions window", sync: "the sync", system: "a system task" };
const whatOf = (e: EventItem) => {
  try { const a = JSON.parse(e.details); const v = a.command ?? a.file_path ?? a.path ?? a.pattern ?? a.query ?? a.skill ?? a.description ?? ""; return String(v).replace(/\s+/g, " ").slice(0, 120); }
  catch { return ""; }
};
const stepOf = (e: EventItem): Step => ({ tool: e.tool ?? "?", what: whatOf(e), status: e.status ?? "ok", at: e.at });

/** One row per agent for the live column (every 2 s): its state, what it does now (the hub's door and the tool call waiting for its result), its last action. */
export async function liveRows(): Promise<LiveRow[]> {
  const truth = await truthNow();
  const q = new Map(queueNow().map((x) => [x.agent, x]));
  return Promise.all(debugAgentKeys().map(async (key) => {
    const t = truth[key];
    const items = (await transcriptFacts(key).catch(() => null))?.items ?? [];
    const calls = items.filter((e) => e.type === "Tool call");
    const lastCall = calls[calls.length - 1];
    const holder = q.get(key)?.holder ?? null;
    const busy = t.state === "working" || t.state === "waiting";
    return {
      key, state: t.state, why: t.state === "stuck" || t.state === "unknown" ? t.why : null,
      doing: holder ? holder.label || DOOR[holder.door] || holder.door : null,
      loop: t.loop ? loopWords(t.loop) : null,
      since: holder ? Date.now() - holder.since : null,
      now: busy && lastCall?.status === "pending" ? stepOf(lastCall) : null,
      last: lastCall && lastCall.status !== "pending" ? stepOf(lastCall) : null,
      queued: (q.get(key)?.waiting ?? 0) + t.queued,
      room: roomOfAgent(key),
    };
  }));
}

/** The agents that work now (by key), for the restart's question. */
export async function workingAgents(except?: string): Promise<string[]> {
  const truth = await truthNow(0);
  const q = queueNow().filter((x) => x.holder).map((x) => x.agent);
  return debugAgentKeys().filter((k) => k !== except && (truth[k]?.state === "working" || truth[k]?.state === "waiting" || q.includes(k)));
}
