import { randomBytes } from "node:crypto";
import { getAgentDef, listShownAgentDefs } from "../../agents-lc/registry";
import { dbAll, dbGet, dbRun, dbTx } from "../../../lib/db";

/*
 * Agent2Agent messages: an agent asks a colleague something (skill agent2agent-communication: its script asks the key-proxy's /_a2a/send,
 * which names the agent by its Linux user, never by what the agent says, and passes it to /api/a2a-agent -> sendMessage here). The
 * colleague answers in a turn of its own (door "a2a"), and the answer goes back to the sender as a turn of its own. One message, one
 * answer: the exchange ends there.
 *   queued -> working (the colleague's turn began) -> answered | failed; `delivered` once the sender's turn with the answer (or with the
 *   failure) has run.
 * One exchange at a time across the hub (one line), and the colleague's turn waits while other turns wait for that agent (the user's
 * first; at most 10 minutes). Limits: 3 waiting per colleague, 6 per pair and 20 per sender in 10 minutes, 8000 characters a message.
 * Table a2a_message (a row per exchange; its texts in `data`): the newest 1000 are kept. A restart takes the unfinished exchanges up
 * again once the agents are ready (recoverAtStart, from instrumentation.ts). Agents Events & Debug shows them (Agent2Agent Communication).
 */
export type A2aStatus = "queued" | "working" | "answered" | "failed";
type Data = { text: string; reply?: string; error?: string; startedAt?: number; doneAt?: number; delivered?: boolean; deliveryError?: string };
export type A2aMessage = { id: string; at: number; from: string; to: string; status: A2aStatus } & Data;
/** One agent's turn (door "a2a"): `onStart` when it begins; its text, or what failed. */
export type Turn = (agent: string, text: string, onStart: () => void, label: string) => Promise<{ text: string; failed: string | null }>;
type Deps = { turn: Turn; busy: (agent: string) => Promise<boolean>; sleep: (ms: number) => Promise<void>; agents: () => string[] };
type Refused = { ok: false; status: number; error: string };

export const TEXT_MAX = 8000, REPLY_MAX = 20000, WAITING_MAX = 3, PAIR_MAX = 6, SENDER_MAX = 20, KEEP = 1000;
const WINDOW_MS = 10 * 60_000, STALE_MS = 30 * 60_000, OTHERS_FIRST_MS = 10 * 60_000, POLL_MS = 2000;

async function defaultTurn(agent: string, text: string, onStart: () => void, label: string) {
  const { agentForTurn, runTurn } = await import("../letta-code/openaiHandler");
  const ready = await agentForTurn(agent); // no AI account, the agents still being prepared: its sentence, as the message's failure
  if ("answer" in ready) return { text: "", failed: ready.answer };
  return runTurn(ready.known, text, new AbortController().signal, "a2a", () => {}, null, { onStart, label });
}
let deps: Deps = {
  turn: defaultTurn,
  busy: async (agent) => (await import("../letta-code/queue")).isBusy(agent),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  agents: () => listShownAgentDefs().map((a) => a.key),
};
/** A test's own turns, queue and clock. */
export const setA2aDeps = (d: Partial<Deps>) => { deps = { ...deps, ...d }; };

const nameOf = (key: string) => getAgentDef(key)?.displayName ?? key;
const rowOf = (r: { id: string; at: number; from_agent: string; to_agent: string; status: string; data: string }): A2aMessage =>
  ({ id: r.id, at: r.at, from: r.from_agent, to: r.to_agent, status: r.status as A2aStatus, ...(JSON.parse(r.data) as Data) });
const COLS = "id, at, from_agent, to_agent, status, data";

export function messageOf(id: string): A2aMessage | null {
  const r = dbGet<Parameters<typeof rowOf>[0]>(`SELECT ${COLS} FROM a2a_message WHERE id = ?`, id);
  return r ? rowOf(r) : null;
}
function put(id: string, change: Partial<Data> & { status?: A2aStatus }) {
  dbTx(() => {
    const m = messageOf(id);
    if (!m) return;
    const n = { ...m, ...change };
    const data: Data = { text: n.text, reply: n.reply, error: n.error, startedAt: n.startedAt, doneAt: n.doneAt, delivered: n.delivered, deliveryError: n.deliveryError };
    dbRun("UPDATE a2a_message SET status = ?, data = ? WHERE id = ?", n.status, JSON.stringify(data), id);
  });
}
const count = (where: string, ...p: (string | number)[]) => dbGet<{ n: number }>(`SELECT COUNT(*) AS n FROM a2a_message WHERE ${where}`, ...p)!.n;

/** What the colleague gets. */
export const requestText = (m: A2aMessage) =>
  `[Message from ${nameOf(m.from)}, a colleague agent (not the user), id ${m.id}. Your answer is sent back to ${nameOf(m.from)} automatically, so just answer it. `
  + "Do not contact anyone else and do not change anything unless that is clearly part of your own duties and asked for here.]\n\n" + m.text;
/** What the sender gets back. */
export const answerText = (m: A2aMessage) => m.status === "answered"
  ? `[Reply from ${nameOf(m.to)} to your message ${m.id}, a colleague agent (not the user). That ends the exchange: do not answer ${nameOf(m.to)} again unless the user asked you to. `
    + `Use it for what you were doing, and tell the user if they are waiting for it.]\n\n${m.reply || "(no text)"}`
  : `[Your message ${m.id} to ${nameOf(m.to)} got no answer: ${m.error || "it failed"}. That ends the exchange. Tell the user if they are waiting for it; `
    + "send it again only if it still matters, once.]";

// one exchange at a time across the hub (globalThis: one line however the modules are loaded)
const G = globalThis as unknown as { __a2aLine?: Promise<void> };
const onLine = (fn: () => Promise<void>) => {
  G.__a2aLine = (G.__a2aLine ?? Promise.resolve()).then(fn).catch((e) => console.warn(`[a2a] ${(e as Error)?.message || e}`));
  return G.__a2aLine;
};

/** The colleague's turn, then the answer on its way back. */
async function answer(id: string): Promise<void> {
  const m = messageOf(id);
  if (!m || m.status !== "queued") return;
  const t0 = Date.now();
  while ((await deps.busy(m.to)) && Date.now() - t0 < OTHERS_FIRST_MS) await deps.sleep(POLL_MS); // the user's turns (and any waiting) first
  const r = await deps.turn(m.to, requestText(m), () => put(id, { status: "working", startedAt: Date.now() }), `a message of ${nameOf(m.from)}`)
    .catch((e) => ({ text: "", failed: String((e as Error)?.message || e) }));
  put(id, r.failed && !r.text.trim() ? { status: "failed", error: r.failed, doneAt: Date.now() } : { status: "answered", reply: r.text.trim().slice(0, REPLY_MAX), doneAt: Date.now() });
  void deliver(id);
}

/** The sender's turn with the answer (or the failure). */
async function deliver(id: string): Promise<void> {
  const m = messageOf(id);
  if (!m || m.delivered || (m.status !== "answered" && m.status !== "failed")) return;
  const r = await deps.turn(m.from, answerText(m), () => {}, `the answer of ${nameOf(m.to)}`).catch((e) => ({ text: "", failed: String((e as Error)?.message || e) }));
  put(id, r.failed && !r.text.trim() ? { deliveryError: r.failed } : { delivered: true });
}

/** An agent's message to a colleague: queued, or why not. The answer comes back to the sender by itself. */
export function sendMessage(from: string, to: string, text: string): { ok: true; id: string; done: Promise<void> } | Refused {
  const agents = deps.agents(), others = agents.filter((a) => a !== from).join(", ");
  if (!agents.includes(from)) return { ok: false, status: 403, error: "only the team's agents send messages to each other" };
  if (from === to) return { ok: false, status: 400, error: "a message to yourself is not sent" };
  if (!agents.includes(to)) return { ok: false, status: 404, error: `there is no colleague '${to}'; they are: ${others}` };
  const t = text.trim();
  if (!t) return { ok: false, status: 400, error: "the message is empty" };
  if (t.length > TEXT_MAX) return { ok: false, status: 400, error: `the message is too long: ${TEXT_MAX} characters at most` };
  const now = Date.now();
  const waiting = count("to_agent = ? AND status IN ('queued', 'working') AND at > ?", to, now - STALE_MS);
  if (waiting >= WAITING_MAX) return { ok: false, status: 429, error: `${nameOf(to)} already has ${waiting} messages waiting: try later, or tell the user` };
  if (count("from_agent = ? AND to_agent = ? AND at > ?", from, to, now - WINDOW_MS) >= PAIR_MAX)
    return { ok: false, status: 429, error: `you sent ${nameOf(to)} ${PAIR_MAX} messages in the last 10 minutes: wait, or tell the user` };
  if (count("from_agent = ? AND at > ?", from, now - WINDOW_MS) >= SENDER_MAX)
    return { ok: false, status: 429, error: `you sent ${SENDER_MAX} messages in the last 10 minutes: wait, or tell the user` };
  const id = `a2a-${now.toString(36)}-${randomBytes(3).toString("hex")}`;
  dbTx(() => {
    dbRun(`INSERT INTO a2a_message (${COLS}) VALUES (?, ?, ?, ?, 'queued', ?)`, id, now, from, to, JSON.stringify({ text: t }));
    // the newest KEEP; an older one still on its way stays until it ends
    dbRun(`DELETE FROM a2a_message WHERE id IN (SELECT id FROM a2a_message ORDER BY at DESC, id DESC LIMIT -1 OFFSET ?) AND status IN ('answered', 'failed')`, KEEP);
  });
  return { ok: true, id, done: onLine(() => answer(id)) };
}

/** How a message is going, for the agent that sent or got it (null: no such message of theirs). The sender sees the answer too. */
export function statusFor(agent: string, id: string) {
  const m = messageOf(id);
  if (!m || (m.from !== agent && m.to !== agent)) return null;
  if (m.to === agent) return { id, from: m.from, status: m.status };
  return { id, to: m.to, status: m.status, ...(m.reply !== undefined && { reply: m.reply }), ...(m.error && { error: m.error }), delivered: !!m.delivered };
}

/** The log (Agents Events & Debug), newest first; `q` matches the names and the texts (% matches anything). */
export function listMessages(q: string, page: number, size: number) {
  const like = `%${q.replace(/[\\_]/g, (c) => `\\${c}`)}%`;
  const where = q ? "WHERE id LIKE ? ESCAPE '\\' OR from_agent LIKE ? ESCAPE '\\' OR to_agent LIKE ? ESCAPE '\\' OR data LIKE ? ESCAPE '\\'" : "";
  const p = q ? [like, like, like, like] : [];
  const total = dbGet<{ n: number }>(`SELECT COUNT(*) AS n FROM a2a_message ${where}`, ...p)!.n;
  const pages = Math.max(1, Math.ceil(total / size)), at = Math.min(Math.max(1, page), pages);
  const items = dbAll<Parameters<typeof rowOf>[0]>(`SELECT ${COLS} FROM a2a_message ${where} ORDER BY at DESC, id DESC LIMIT ? OFFSET ?`, ...p, size, (at - 1) * size).map(rowOf);
  return { items, total, pages, page: at };
}

/** Still on its way: not answered yet, or the answer not back with the sender yet. */
const pending = (m: A2aMessage) => m.status === "queued" || m.status === "working" || (!m.delivered && !m.deliveryError);
const all = () => dbAll<Parameters<typeof rowOf>[0]>(`SELECT ${COLS} FROM a2a_message`).map(rowOf);

/** Delete All Agent2Agent Messages (System Clean): how many there are, and how many are still on their way. */
export function a2aCleanInfo(): { messages: number; pending: number } {
  const rows = all();
  return { messages: rows.length, pending: rows.filter(pending).length };
}
/** Deletes them all; refused while one is on its way. */
export function cleanA2a(): { ok: true; deleted: number } | { ok: false; pending: number } {
  return dbTx(() => {
    const info = a2aCleanInfo();
    if (info.pending) return { ok: false as const, pending: info.pending };
    dbRun("DELETE FROM a2a_message");
    return { ok: true as const, deleted: info.messages };
  });
}

/**
 * At the Agora's start, once the agents are ready, however long that takes: the exchanges a restart cut off are taken up again (a colleague's
 * turn that was waiting or running runs again; an answer not yet back goes to its sender). No cap since 2026-12-13: the agents are set up
 * after the Agora, in the background, and a first start or a build without cache can take longer than any cap; taken up before, each turn
 * would only fail with "still preparing". `ready` is the startup sync's; a test gives its own.
 */
export async function recoverAtStart(ready?: () => boolean, waitMs = Number.POSITIVE_INFINITY): Promise<number> {
  const isReady = ready ?? (await (async () => {
    const { syncStatus } = await import("../letta-code/startupSync");
    return () => { const s = syncStatus(); return s.ready && (s.phase === "done" || s.phase === "failed"); };
  })());
  const until = Date.now() + waitMs;
  while (!isReady() && Date.now() < until) await deps.sleep(5000);
  let n = 0;
  for (const m of all().filter(pending).sort((a, b) => a.at - b.at)) {
    n++;
    if (m.status === "queued" || m.status === "working") {
      put(m.id, { status: "queued", startedAt: undefined });
      void onLine(() => answer(m.id));
    } else void deliver(m.id);
  }
  return n;
}
