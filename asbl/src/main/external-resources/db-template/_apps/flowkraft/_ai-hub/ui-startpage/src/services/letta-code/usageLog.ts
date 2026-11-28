/* eslint-disable @typescript-eslint/no-explicit-any -- the key-proxy's answers are untyped JSON */
import { getConfig, setConfig } from "../../../lib/db";
import { usageLogAccess } from "./aiProviders";
import { skillCatalog } from "./seeds";

/*
 * The key-proxy's usage log (helpers/key-proxy, "The usage log"): every model call of Letta Code with its time, model, agent
 * and usage, and the shapes of the last requests (sizes, tool names and descriptions, skills; never a message's text). The hub
 * reads it with its own token (aiProviders.ts usageLogAccess), only the calls it has not seen yet; a restarted proxy starts
 * counting again and the hub then starts over too. What must outlive a restart of the proxy or the hub (each agent's tools list,
 * Letta Code's own skills and tools sizes) is kept in the hub's database.
 */
export type UsageEntry = { seq: number; t: number; service: string; model: string | null; agent: string | null; status: number; prompt: number | null; completion: number | null; cached: number | null; cacheWrite: number | null };
export type RequestShape = {
  seq: number; time: string; service: string; status: number; model: string | null; agent: string | null; effort: string | null; messages: number;
  chars: { system: number; user: number; assistant: number; toolResults: number; tools: number };
  tools: { name: string; description: string; chars: number }[]; skills: { name: string; chars: number }[];
  usage: { prompt: number | null; completion: number | null; cached: number | null; cacheWrite: number | null } | null;
};
export type ToolDef = { name: string; description: string; chars: number };

const MAX = 5000;
const POLL_MS = 2000;
const G = globalThis as any;
type State = { seq: number; lastCall: number; entries: UsageEntry[]; at: number; pending: Promise<void> | null; reachable: boolean };
const S: State = (G.__lcUsageLog ??= { seq: 0, lastCall: 0, entries: [], at: 0, pending: null, reachable: false });

async function get(path: string): Promise<any> {
  const access = usageLogAccess();
  if (!access) throw new Error("the usage log is not set up yet: choose the agents' main model in AI Providers");
  const r = await fetch(`${access.url}${path}`, { headers: { authorization: `Bearer ${access.token}` }, signal: AbortSignal.timeout(4000), cache: "no-store" });
  if (!r.ok) throw new Error(`the key-proxy answered ${r.status}`);
  return r.json();
}

/** Reads the calls the hub has not seen yet (at most one read every 2 s, however many screens ask). */
export function refreshUsage(): Promise<void> {
  if (Date.now() - S.at < POLL_MS) return Promise.resolve();
  S.pending ??= (async () => {
    try {
      let u = await get(`/_usage?after=${S.seq}`);
      if (Number(u.seq) < S.seq) { S.seq = 0; S.entries = []; u = await get("/_usage?after=0"); } // the proxy restarted
      const fresh: UsageEntry[] = Array.isArray(u.entries) ? u.entries : [];
      S.entries.push(...fresh);
      if (S.entries.length > MAX) S.entries.splice(0, S.entries.length - MAX);
      S.seq = Number(u.seq) || S.seq;
      S.lastCall = Number(u.lastCall) || S.lastCall;
      S.reachable = true;
    } catch { S.reachable = false; }
    S.at = Date.now();
  })().finally(() => { S.pending = null; });
  return S.pending;
}

export const usageReachable = () => S.reachable;
export const usageEntries = (): UsageEntry[] => S.entries;

/** When this agent's last model call began (ms), or 0. */
export function lastModelCallOf(agentId: string): number {
  for (let i = S.entries.length - 1; i >= 0; i--) if (S.entries[i].agent === agentId) return S.entries[i].t;
  return 0;
}

/** The calls of one agent, newest first. */
export const callsOf = (agentId: string, limit = 50): UsageEntry[] => S.entries.filter((e) => e.agent === agentId).slice(-limit).reverse();

const LC_MEASURED = { skills: 5719, tools: 59550 }; // chars, Letta Code 0.34, measured on a real request
const OWN_KEY = "letta-code.debug.own-sizes";
const toolsKey = (agentId: string) => `letta-code.debug.tools.${agentId}`;
const readJson = (key: string): any => { try { const v = getConfig(key); return v ? JSON.parse(v) : null; } catch { return null; } };
const writeJson = (key: string, v: unknown) => { try { setConfig(key, JSON.stringify(v), "Agents Events & Debug: what the key-proxy's last request showed"); } catch { /* the database is not writable: shown from memory only */ } };

/** Letta Code's own skills list and its tool definitions (chars): from the newest request seen, else the measured ones. */
export function lettaCodeOwnSizes(): { skills: number; tools: number } {
  const o = readJson(OWN_KEY);
  return o && Number.isFinite(o.tools) ? { skills: Number(o.skills) || 0, tools: Number(o.tools) } : LC_MEASURED;
}

/** The tools the agent's last request offered the model (name, description, size), or null when none was seen yet. */
export const toolsOf = (agentId: string): { at: string; tools: ToolDef[] } | null => readJson(toolsKey(agentId));

/** The last request shapes; each agent's tools list and Letta Code's own sizes are kept from them. */
export async function recentShapes(): Promise<RequestShape[]> {
  const list: RequestShape[] = await get("/_debug/requests");
  if (!Array.isArray(list)) return [];
  const ours = new Set(skillCatalog().map((s) => s.name));
  const seen = new Set<string>();
  for (const s of [...list].reverse()) {
    if (!s.agent || seen.has(s.agent) || !s.tools?.length) continue;
    seen.add(s.agent);
    writeJson(toolsKey(s.agent), { at: s.time, tools: s.tools });
    if (seen.size === 1) writeJson(OWN_KEY, { skills: (s.skills ?? []).filter((k) => !ours.has(k.name)).reduce((n, k) => n + k.chars, 0), tools: s.chars.tools, at: s.time });
  }
  return list;
}
