/* eslint-disable @typescript-eslint/no-explicit-any -- Letta Code's model list and agent records are untyped JSON */
import { getAgentDef, listShownAgentDefs } from "../../agents-lc/registry";
import { ACCOUNTS, accountModel, LETTA_PROVIDER, listAccountModels, mainAccount, mainEffort, mainModelHandle, providersView, setMainModel } from "./aiProviders";
import { getLettaCodeClient, listAppServerAgents, withTimeout } from "./client";
import { isBusy } from "./queue";

/*
 * The model and thinking level of one agent (its debug page). The models are those of every connected model account (AI Providers):
 * Letta Code reaches them all through the key-proxy's `llm` service, so an agent can be given any of them: the main account's as
 * openai-compatible/<model>, another account's as openai-compatible/~<account>/<model> (aiProviders.ts). An agent given its own model
 * keeps it when the main model changes (aiProviders.ts setMainModel).
 * The thinking levels a model offers come from Letta Code's model list (one entry per level, the level in
 * updateArgs.reasoning_effort, matched by the model's name); a model without entries there offers no levels, and none is sent.
 * The level is saved on the agent (model_settings.reasoning_effort); Letta Code sends it with each request.
 */
const LEVEL_ORDER = ["none", "minimal", "low", "medium", "high", "xhigh", "max"];
const rank = (l: string) => { const i = LEVEL_ORDER.indexOf(l); return i < 0 ? LEVEL_ORDER.length : i; };
export type Thinking = { set: string | null; levels: string[] };
export type ModelPage = { rows: { handle: string; name: string; account: string; current: boolean; main: boolean }[]; total: number; page: number; pages: number; account: string | null; current: string | null; error?: string };
export const PAGE_SIZE = 10;

const LIST_MS = 10 * 60e3;
const G = globalThis as any;

/** Letta Code's model list (every entry, one per model and level), kept ten minutes: it changes only with a new Letta Code. */
async function catalog(): Promise<any[]> {
  const c = G.__lcModelCatalog as { at: number; entries: any[] } | undefined;
  if (c && Date.now() - c.at < LIST_MS) return c.entries;
  const l: any = await withTimeout((getLettaCodeClient() as any).models.list(), 8000, "models.list");
  const entries: any[] = Array.isArray(l?.entries) ? l.entries : Array.isArray(l) ? l : Object.values(l?.entries ?? {});
  if (entries.length) G.__lcModelCatalog = { at: Date.now(), entries };
  return entries;
}

const modelName = (handle: string) => handle.slice(handle.indexOf("/") + 1);

/** The levels the model offers (empty: none), least thinking first. */
export async function levelsOf(handle: string | null | undefined): Promise<string[]> {
  if (!handle) return [];
  const name = modelName(handle);
  const out: string[] = [];
  for (const e of await catalog().catch(() => [])) {
    const h = typeof e?.handle === "string" ? e.handle : "";
    const level = h === handle || modelName(h) === name ? e?.updateArgs?.reasoning_effort : undefined;
    if (typeof level === "string" && !out.includes(level)) out.push(level);
  }
  return out.sort((a, b) => rank(a) - rank(b));
}

export const effortOf = (a: any): string | null => {
  const ms = a?.model_settings ?? {};
  const v = a?.llm_config?.reasoning_effort ?? ms.reasoning?.reasoning_effort ?? ms.reasoning_effort ?? ms.effort;
  return typeof v === "string" && v ? v : null;
};
export const handleOf = (a: any): string | null => a?.model ?? a?.llm_config?.model ?? null;

export async function thinkingOf(a: any): Promise<Thinking> {
  return { set: effortOf(a), levels: await levelsOf(handleOf(a)) };
}

/** Every connected model account, the main one first, with the handle each of its models gets. */
function modelAccounts(main: string) {
  const connected = new Set(providersView().accounts.filter((a) => a.connected).map((a) => a.id));
  return ACCOUNTS.filter((a) => (a.kind ?? "llm") === "llm" && connected.has(a.id)).sort((a, b) => Number(b.id === main) - Number(a.id === main))
    .map((a) => ({ id: a.id, label: a.label, handle: (m: string) => `${LETTA_PROVIDER}/${a.id === main ? m : accountModel(a.id, m)}` }));
}

/** One page of the connected accounts' models (the main account's first), searched by name (every word typed must be in it or in its account). */
export async function listModels(opts: { q?: string; page?: number; current?: string | null }): Promise<ModelPage> {
  const account = mainAccount();
  const current = opts.current ?? null;
  const base = { account, current };
  if (!account) return { rows: [], total: 0, page: 1, pages: 1, ...base, error: "No main model is chosen yet (Team & AI Settings, AI Providers)." };
  const lists = await Promise.all(modelAccounts(account).map(async (a) => {
    try { return { a, ids: [...new Set(await listAccountModels(a.id))], error: "" }; } catch (e: any) { return { a, ids: [] as string[], error: `${a.label}: ${e?.message || e}` }; }
  }));
  const words = String(opts.q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const main = mainModelHandle();
  const hit = lists.flatMap(({ a, ids }) => ids.filter((id) => words.every((w) => `${id} ${a.label}`.toLowerCase().includes(w)))
    .sort((x, y) => x.localeCompare(y, undefined, { numeric: true, sensitivity: "base" })).map((id) => ({ handle: a.handle(id), name: id, account: a.label })));
  const failed = lists.filter((l) => l.error).map((l) => l.error);
  const pages = Math.max(1, Math.ceil(hit.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.floor(Number(opts.page) || 1)), pages);
  return {
    rows: hit.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((r) => ({ ...r, current: r.handle === current, main: r.handle === main })),
    total: hit.length, page, pages, ...base, ...(failed.length ? { error: `The models could not be read: ${failed.join("; ")}` } : {}),
  };
}

export class BusyAgent extends Error {}

/** Saves the agent's level. A level its model does not offer is refused. */
export async function saveAgentEffort(agentId: string, level: string): Promise<void> {
  const c: any = getLettaCodeClient();
  const a: any = await withTimeout(c.agents.retrieve(agentId), 8000, "agents.retrieve");
  const levels = await levelsOf(handleOf(a));
  if (!levels.includes(level)) throw new Error(levels.length ? `The model offers ${levels.join(", ")}, not "${level}".` : "This model offers no thinking levels.");
  if (effortOf(a) !== level) await withTimeout(c.agents.update(agentId, { modelSettings: { reasoning_effort: level } }), 8000, "agents.update");
}

/**
 * Gives the agent another model of a connected account. Refused while the agent runs a turn. Letta Code resets the model settings
 * to the new model's, so the definition's context window (when it sets one) is put back, and the thinking level is kept when the
 * new model offers it, else the least it offers (a model with no levels gets none).
 */
export async function saveAgentModel(agentId: string, key: string, handle: string): Promise<{ model: string; level: string | null; kept: boolean }> {
  if (isBusy(key)) throw new BusyAgent(`${key} is busy: change the model when it is free.`);
  const account = mainAccount();
  if (!account) throw new Error("No main model is chosen yet (Team & AI Settings, AI Providers).");
  const known = await Promise.all(modelAccounts(account).map(async (a) => (await listAccountModels(a.id).catch(() => [] as string[])).map(a.handle)));
  if (!known.flat().includes(handle)) throw new Error(`"${handle}" is not a model of a connected account.`);
  const c: any = getLettaCodeClient();
  const agent: any = await withTimeout(c.agents.retrieve(agentId), 8000, "agents.retrieve");
  const before = effortOf(agent);
  const window = getAgentDef(key)?.contextWindowLimit;
  if (handleOf(agent) !== handle) {
    await withTimeout(c.agents.update(agentId, { model: handle }), 15000, "agents.update");
    if (window) await withTimeout(c.agents.update(agentId, { contextWindowLimit: window }), 8000, "agents.update");
  }
  const levels = await levelsOf(handle);
  const level = !levels.length ? null : before && levels.includes(before) ? before : levels[0];
  if (level) await saveAgentEffort(agentId, level);
  return { model: handle, level, kept: !!level && level === before };
}

// ---------------------------------------------------------------- the default (AI Providers, The agents' model)

/** The registry's agents on Letta Code (not their helper agents). */
const registryAgents = async (): Promise<any[]> =>
  (await listAppServerAgents()).filter((a: any) => getAgentDef(a.name) && !(a.tags ?? []).includes("role:subagent"));

export type AssignResult = { key: string; ok: boolean; error?: string };

/**
 * The default model and thinking effort: saved (a new agent gets them), then given to the agents in `agents` (those ticked; none: the
 * default is only saved). The others keep their model and level. An effort the model does not offer is refused; a model with no levels
 * has none.
 */
export async function setDefaultModel(account: string, model: string, effort: string | null, agents: string[]) {
  const levels = await levelsOf(`${LETTA_PROVIDER}/${model.trim()}`);
  if (effort && levels.length && !levels.includes(effort)) throw new Error(`${model.trim()} offers ${levels.join(", ")}, not "${effort}".`);
  const level = levels.length ? effort : null;
  const keep = listShownAgentDefs().map((d) => d.key).filter((k) => !agents.includes(k));
  const r = await setMainModel(account, model, level, keep);
  const results: AssignResult[] = r.reconnected.ok && agents.length ? await assignDefault(agents) : [];
  return { ...r, level, results };
}

/** Each agent gets the default model and thinking effort. Per agent: done, or why not (busy, not set up yet). */
async function assignDefault(keys: string[]): Promise<AssignResult[]> {
  const handle = mainModelHandle(), level = mainEffort();
  if (!handle) throw new Error("No default model is chosen yet.");
  const agents = await registryAgents();
  const out: AssignResult[] = [];
  for (const key of keys) {
    const a = agents.find((x) => x.name === key);
    if (!a) { out.push({ key, ok: false, error: "not set up yet" }); continue; }
    try {
      await saveAgentModel(a.id, key, handle);
      if (level && (await levelsOf(handle)).includes(level)) await saveAgentEffort(a.id, level);
      out.push({ key, ok: true });
    } catch (e: any) { out.push({ key, ok: false, error: e?.message || String(e) }); }
  }
  return out;
}

export type AgentModelRow = { key: string; name: string; created: boolean; model: string | null; thinking: Thinking | null; busy: boolean; onDefault: boolean };

/** AI Providers' list of the agents: each shown agent's model and thinking effort (with the levels its model offers), whether it is on the
 * default, and whether it is busy (its model is not changed then). Letta Code not reachable: every agent not set up yet. */
export async function agentModels(): Promise<AgentModelRow[]> {
  const handle = mainModelHandle(), level = mainEffort();
  const agents = await registryAgents().catch(() => [] as any[]);
  return Promise.all(listShownAgentDefs().map(async (d) => {
    const a = agents.find((x) => x.name === d.key);
    const model = a ? handleOf(a) : null, thinking = a ? await thinkingOf(a).catch(() => null) : null;
    return { key: d.key, name: d.displayName, created: !!a, model, thinking, busy: isBusy(d.key), onDefault: !!a && model === handle && (!level || thinking?.set === level) };
  }));
}
