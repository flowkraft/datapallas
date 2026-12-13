import { promises as fs, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { listShownAgentDefs } from "../../agents-lc/registry";
import { agentsHqDir, AGENTS_HQ } from "../agent-board/boardReader";
import { agentsLcDir } from "../letta-code/seeds";
import { jsonError } from "../../../lib/prompts/jsonPaint";
import { dbAll, dbGet, dbRun, dbTx } from "../../../lib/db";

/*
 * The Actions button of the Agents page: one or more actions sent to several agents at once, each agent doing them in one turn of its own
 * (through its queue, door "actions"), all agents in parallel. The answers come back here, one short line per agent.
 *
 * The actions live in one JSON file in the shared lobby (only the user changes it, in the Actions window; the agents may read it):
 *   shared-lobby/actions/agent-actions.json    (its starter: src/agents-lc/_shared/actions/agent-actions.json, written where it is missing)
 * {
 *   "actions": {
 *     "status-line": { "title": "One-line status", "text": ["Tell me in one line ..."], "agents": ["athena"], "ticked": false, "own": { "athena": ["..."] } }
 *   }
 * }
 * `text` is a list of lines. Optional: `agents` (the agents it is for; none = every agent), `ticked: false` (not ticked when the window
 * opens), `own` (an agent's own wording, used for that agent instead of `text`).
 *
 * A send is a batch (table action_batch) with a row per agent (action_row): sending -> queued (busy: it waits its turn) -> received (its
 * turn began) -> replied | failed; skipped when none of the actions is for it. The newest 30 batches are kept. A restart of the Agora ends
 * the turns it was waiting on: their rows become failed (failUnfinishedAtStart, from instrumentation.ts).
 */
export type Action = { title: string; text: string[]; agents?: string[]; ticked?: boolean; own?: Record<string, string[]> };
export type RowStatus = "sending" | "queued" | "received" | "replied" | "failed" | "skipped";
export type Row = { agent: string; status: RowStatus; actions: string[]; reply?: string; error?: string; at: number; doneAt?: number };
export type Batch = { id: string; at: number; actions: { id: string; title: string }[]; rows: Row[] };
/** One agent's turn: `onStart` when its turn begins; the reply's text, or what failed. */
export type RunAction = (agent: string, text: string, onStart: () => void) => Promise<{ text: string; failed: string | null }>;

export const MAX_ACTIONS = 30, MAX_AGENTS = 20, KEEP_BATCHES = 30, REPLY_MAX = 2000;
const IN_HQ = join("shared-lobby", "actions", "agent-actions.json");
export const EMPTY_FILE = '{\n  "actions": {}\n}\n';
export const shownPath = () => `${AGENTS_HQ}/${IN_HQ.split("\\").join("/")}`;
const fileOf = () => {
  const hq = agentsHqDir();
  if (!hq) throw new Error("the agents' offices (agents-headquarter) are not there");
  return join(hq, IN_HQ);
};
const starterOf = () => join(agentsLcDir(), "_shared", "actions", "agent-actions.json");
const versionOf = (text: string | null) => (text === null ? "" : createHash("sha1").update(text).digest("hex").slice(0, 16));
const agentKeys = () => listShownAgentDefs().map((a) => a.key);
const isLines = (v: unknown): v is string[] => Array.isArray(v) && v.every((l) => typeof l === "string");

async function read(): Promise<string | null> {
  const file = fileOf(), starter = starterOf();
  if (!existsSync(file) && existsSync(starter)) {
    try { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, readFileSync(starter, "utf8"), { encoding: "utf8", flag: "wx" }); }
    catch (e) { if ((e as NodeJS.ErrnoException).code !== "EEXIST") console.warn(`[actions] could not write ${shownPath()}: ${(e as Error).message}`); }
  }
  try { return await fs.readFile(file, "utf8"); } catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return null; throw e; }
}

/** The actions of the file, and what is wrong in it (an action with an error is left out, the others stay). */
export function check(text: string, agents: string[] = agentKeys()): { actions: Record<string, Action>; errors: string[] } {
  let d: unknown;
  try { d = JSON.parse(text); } catch (e) {
    const bad = jsonError(text);
    return { actions: {}, errors: [`Not valid JSON${bad?.line ? ` at line ${bad.line}` : ""}: ${bad?.message ?? String((e as Error).message)}`] };
  }
  const root = d as { actions?: unknown } | null;
  if (!root || typeof root !== "object" || Array.isArray(root) || !root.actions || typeof root.actions !== "object" || Array.isArray(root.actions)) return { actions: {}, errors: ['The file must be { "actions": { ... } }.'] };
  const actions: Record<string, Action> = {}, errors: string[] = [];
  const known = (k: unknown) => typeof k === "string" && agents.includes(k);
  for (const [id, raw] of Object.entries(root.actions as Record<string, unknown>)) {
    const bad: string[] = [];
    if (!/^[a-z0-9-]{1,40}$/.test(id)) bad.push(`The id "${id}" must be 1 to 40 characters: a-z, 0-9 and dashes.`);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) { errors.push(`"${id}" must be an object.`); continue; }
    const a = raw as Record<string, unknown>;
    if (typeof a.title !== "string" || !a.title.trim() || a.title.length > 80) bad.push(`"${id}.title" must be text (80 characters at most).`);
    if (!isLines(a.text) || !a.text.join("").trim()) bad.push(`"${id}.text" must be a list of lines (texts).`);
    else if (a.text.join("\n").length > 8000) bad.push(`"${id}.text" is too long (8000 characters at most).`);
    if (a.agents !== undefined && (!Array.isArray(a.agents) || !a.agents.length || !a.agents.every(known))) bad.push(`"${id}.agents" must be a list of agents: ${agents.join(", ")}.`);
    if (a.ticked !== undefined && typeof a.ticked !== "boolean") bad.push(`"${id}.ticked" must be true or false.`);
    if (a.own !== undefined) {
      const own = a.own as Record<string, unknown> | null;
      if (!own || typeof own !== "object" || Array.isArray(own) || !Object.entries(own).every(([k, v]) => known(k) && isLines(v) && v.join("\n").length <= 8000))
        bad.push(`"${id}.own" must be { "<agent>": [lines] }, for the agents ${agents.join(", ")}.`);
    }
    if (bad.length) { errors.push(...bad); continue; }
    actions[id] = {
      title: a.title as string, text: a.text as string[],
      ...(a.agents !== undefined && { agents: a.agents as string[] }), ...(a.ticked !== undefined && { ticked: a.ticked as boolean }),
      ...(a.own !== undefined && { own: a.own as Record<string, string[]> }),
    };
  }
  return { actions, errors };
}

/** The actions, and what is wrong in the file (also when it cannot be read). */
export async function loadActions(): Promise<{ path: string; actions: Record<string, Action>; errors: string[] }> {
  const text = await read().catch((e) => { throw new Error(`${shownPath()} cannot be read: ${(e as Error).message}`); });
  return { path: shownPath(), ...(text === null ? { actions: {}, errors: [] } : check(text)) };
}

/** The file as text, for the editor; `version` says which text it was, for the save. */
export async function loadFile(): Promise<{ path: string; text: string; version: string }> {
  const text = await read();
  return { path: shownPath(), text: text ?? EMPTY_FILE, version: versionOf(text) };
}

/** Saves the file as it is typed, errors and all, but only over the `version` the editor loaded (else `conflict`, with the file as it is now). */
export async function saveFile(text: string, version: string):
  Promise<{ ok: true; version: string; errors: string[] } | { ok: false; conflict: true; text: string; version: string }> {
  const now = await read();
  if (versionOf(now) !== version) return { ok: false, conflict: true, text: now ?? EMPTY_FILE, version: versionOf(now) };
  const body = text.endsWith("\n") ? text : `${text}\n`, file = fileOf(), tmp = `${file}.${process.pid}.tmp`;
  await fs.mkdir(dirname(file), { recursive: true });
  await fs.writeFile(tmp, body, "utf8");
  await fs.rename(tmp, file);
  return { ok: true, version: versionOf(body), errors: check(body).errors };
}

/** What one agent gets: the header, then the actions for it (numbered when there are several), each in that agent's own wording if it has one. */
export function actionsText(batch: string, agent: string, list: { id: string; action: Action }[]): string {
  const body = (a: Action) => (a.own?.[agent] ?? a.text).join("\n").trim();
  const head = `[Message from the user, sent with the Actions button of the Agora (batch ${batch}). It holds ${list.length === 1 ? "one action" : `${list.length} actions`}. `
    + "Do it yourself, in your own role and within your usual rules. The user only wants to see that you received it, so answer in "
    + `${list.length === 1 ? "one short line" : "one short line per action"}: what you did, or what is stuck.]`;
  if (list.length === 1) return `${head}\n\n${list[0].action.title}\n${body(list[0].action)}`;
  return `${head}\n\n${list.map(({ action }, i) => `${i + 1}. ${action.title}\n${body(action)}`).join("\n\n")}`;
}

type RowData = Omit<Row, "agent">;
const putRow = (batch: string, agent: string, change: Partial<RowData>) => dbTx(() => {
  const cur = dbGet<{ data: string }>("SELECT data FROM action_row WHERE batch = ? AND agent = ?", batch, agent);
  if (!cur) return;
  const was = JSON.parse(cur.data) as RowData;
  if (was.status === "replied" || was.status === "failed") return; // ended (a restart may have ended it first)
  dbRun("UPDATE action_row SET data = ? WHERE batch = ? AND agent = ?", JSON.stringify({ ...was, ...change }), batch, agent);
});

async function defaultRun(agent: string, text: string, onStart: () => void) {
  const [{ findKnownAgentByKey }, { runTurn }] = await Promise.all([import("../letta-code/conversations"), import("../letta-code/openaiHandler")]);
  const known = await findKnownAgentByKey(agent).catch(() => undefined); // undefined: Letta Code did not answer
  if (!known) return { text: "", failed: known === null ? "the agent is not ready yet" : "the agents' server is not reachable" };
  return runTurn(known, text, new AbortController().signal, "actions", () => {}, null, { onStart, label: "an action sent from the Actions window" });
}
const busyNow = async (agent: string) => (await import("../letta-code/queue")).isBusy(agent);

/**
 * Sends the actions `ids` to the agents `agents` (each gets the ones that are for it, in one turn); returns at once with the batch, whose
 * rows move on as the turns do. `run` and `busy` are the real turn and queue (a test gives its own).
 */
export async function sendActions(ids: string[], agents: string[], run: RunAction = defaultRun, busy: (agent: string) => Promise<boolean> = busyNow):
  Promise<{ ok: true; batch: Batch } | { ok: false; status: number; error: string }> {
  const uIds = [...new Set(ids)], uAgents = [...new Set(agents)];
  if (!uIds.length || !uAgents.length) return { ok: false, status: 400, error: "Pick at least one action and one agent." };
  if (uIds.length > MAX_ACTIONS || uAgents.length > MAX_AGENTS) return { ok: false, status: 400, error: `At most ${MAX_ACTIONS} actions and ${MAX_AGENTS} agents at once.` };
  const shown = agentKeys(), unknown = uAgents.filter((a) => !shown.includes(a));
  if (unknown.length) return { ok: false, status: 404, error: `There is no agent ${unknown.join(", ")}.` };
  const { actions, errors } = await loadActions();
  const missing = uIds.filter((id) => !actions[id]);
  if (missing.length) return { ok: false, status: 404, error: `There is no action ${missing.join(", ")}${errors.length ? " (the file has errors)" : ""}.` };

  const id = `${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`, at = Date.now();
  const plan = uAgents.map((agent) => ({ agent, list: uIds.filter((a) => !actions[a].agents || actions[a].agents!.includes(agent)).map((a) => ({ id: a, action: actions[a] })) }));
  const rows: Row[] = [];
  for (const { agent, list } of plan) rows.push({ agent, actions: list.map((l) => l.id), at, status: !list.length ? "skipped" : (await busy(agent)) ? "queued" : "sending" });
  dbTx(() => {
    dbRun("INSERT INTO action_batch (id, at, data) VALUES (?, ?, ?)", id, at, JSON.stringify({ actions: uIds.map((a) => ({ id: a, title: actions[a].title })) }));
    for (const { agent, ...r } of rows) dbRun("INSERT INTO action_row (batch, agent, data) VALUES (?, ?, ?)", id, agent, JSON.stringify(r));
    const old = dbAll<{ id: string }>("SELECT id FROM action_batch ORDER BY at DESC, id DESC LIMIT -1 OFFSET ?", KEEP_BATCHES).map((b) => b.id);
    for (const b of old) { dbRun("DELETE FROM action_row WHERE batch = ?", b); dbRun("DELETE FROM action_batch WHERE id = ?", b); }
  });
  for (const { agent, list } of plan) {
    if (!list.length) continue;
    void run(agent, actionsText(id, agent, list), () => putRow(id, agent, { status: "received" }))
      .then((r) => putRow(id, agent, r.failed && !r.text.trim()
        ? { status: "failed", error: r.failed, doneAt: Date.now() }
        : { status: "replied", reply: (r.text.trim() || "(no text)").slice(0, REPLY_MAX), doneAt: Date.now() }))
      .catch((e) => putRow(id, agent, { status: "failed", error: String((e as Error).message || e), doneAt: Date.now() }));
  }
  return { ok: true, batch: batchOf(id)! };
}

/** A batch as it is now, or null. */
export function batchOf(id: string): Batch | null {
  const b = dbGet<{ id: string; at: number; data: string }>("SELECT id, at, data FROM action_batch WHERE id = ?", id);
  if (!b) return null;
  const rows = dbAll<{ agent: string; data: string }>("SELECT agent, data FROM action_row WHERE batch = ? ORDER BY rowid", id).map((r) => ({ agent: r.agent, ...(JSON.parse(r.data) as RowData) }));
  return { id: b.id, at: b.at, actions: (JSON.parse(b.data) as { actions: Batch["actions"] }).actions, rows };
}

/** The newest batches, newest first. */
export function recentBatches(n = 10): Batch[] {
  return dbAll<{ id: string }>("SELECT id FROM action_batch ORDER BY at DESC, id DESC LIMIT ?", n).map((b) => batchOf(b.id)).filter((b): b is Batch => !!b);
}

/** At the Agora's start: the turns a restart ended never answer, so their rows are failed. */
export function failUnfinishedAtStart(): number {
  return dbTx(() => {
    let n = 0;
    for (const r of dbAll<{ batch: string; agent: string; data: string }>("SELECT batch, agent, data FROM action_row")) {
      const d = JSON.parse(r.data) as RowData;
      if (d.status !== "sending" && d.status !== "queued" && d.status !== "received") continue;
      dbRun("UPDATE action_row SET data = ? WHERE batch = ? AND agent = ?", JSON.stringify({ ...d, status: "failed", error: "The Agora restarted before the answer came.", doneAt: Date.now() }), r.batch, r.agent);
      n++;
    }
    return n;
  });
}
