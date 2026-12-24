/* eslint-disable @typescript-eslint/no-explicit-any -- Letta Code's model list and agent records are untyped JSON */
import { getAgentDef, listShownAgentDefs } from "../../agents-lc/registry";
import { ACCOUNTS, accountDef, isLlmAccount, LETTA_PROVIDER, listAccountModels, mainAccount, mainEffort, mainModelHandle, mainModelName, modelHandle, onStartModel, providersView, saveMainEffort, setMainModel } from "./aiProviders";
import { getLettaCodeClient, listAppServerAgents, withTimeout } from "./client";
import { isBusy, withAgentTurn } from "./queue";
import { applyAutoCompact } from "./autoCompact";
import { modelCapOf } from "./autoCompactRules";

/*
 * The model and thinking level of one agent (its page's Details and Debug tabs). The models are those of every connected model account (AI Providers),
 * so an agent can be given any of them (aiProviders.ts modelHandle): an account with Letta Code's own provider offers the models of
 * Letta Code's catalog for that provider ("<provider>/<model>"), Other the models its address lists (openai-compatible/<model>, or
 * openai-compatible/~<account>/<model> when it is not the main account). An agent given its own model keeps it when the main model
 * changes (aiProviders.ts setMainModel).
 * The thinking levels come from Letta Code's model list: one entry per level of a model, the level in updateArgs.reasoning_effort,
 * for that very model name (a model of the openai-compatible provider has none there, so no level is sent for it).
 * The level is saved on the agent (model_settings.reasoning_effort); Letta Code sends it with each request.
 */
const LEVEL_ORDER = ["none", "minimal", "low", "medium", "high", "xhigh", "max"];
const rank = (l: string) => { const i = LEVEL_ORDER.indexOf(l); return i < 0 ? LEVEL_ORDER.length : i; };
export type Thinking = { set: string | null; levels: string[] };
/**
 * A model of the models window (AgentModelPickers.tsx ModelsWindow): `name` as the account names it, `label` as Letta Code's list names
 * it ("DeepSeek V4.1 Flash"; none for a model of Other), its thinking levels and context window from that list, `typed` a name of Other
 * that its address does not list (the default only: Other may not list every model it runs).
 */
export type ModelRow = { handle: string; name: string; label: string | null; account: string; accountId: string; levels: string[]; context: number | null; current: boolean; main: boolean; typed?: boolean; compactCap?: number | null };
export type ModelPage = { rows: ModelRow[]; total: number; page: number; pages: number; size: number; account: string | null; current: string | null; error?: string };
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

/** The levels Letta Code offers for this very model name (empty: none to choose), least thinking first. */
export async function levelsOf(handle: string | null | undefined): Promise<string[]> {
  if (!handle) return [];
  const out: string[] = [];
  for (const e of await catalog().catch(() => [])) {
    const level = e?.handle === handle ? e?.updateArgs?.reasoning_effort : undefined;
    if (typeof level === "string" && !out.includes(level)) out.push(level);
  }
  return out.sort((a, b) => rank(a) - rank(b));
}

/** The models of Letta Code's catalog for one of its providers (the part after "<provider>/"). */
async function catalogModels(provider: string): Promise<string[]> {
  const pre = `${provider}/`;
  return [...new Set((await catalog()).map((e) => (typeof e?.handle === "string" ? e.handle : "")).filter((h) => h.startsWith(pre)).map((h) => h.slice(pre.length)))];
}

/** The models an account offers: Letta Code's own for an account with its own provider, else the ones its address lists (the Test's call). */
async function modelsOf(account: string): Promise<string[]> {
  const p = accountDef(account).letta;
  return p ? catalogModels(p) : listAccountModels(account);
}

type Info = { label: string | null; context: number | null; levels: string[] };
/** What Letta Code's list says of each model (by handle): its name as people read it, its context window, its levels (least first). */
async function catalogInfo(): Promise<Map<string, Info>> {
  const by = new Map<string, Info>();
  for (const e of await catalog().catch(() => [] as any[])) {
    const h = typeof e?.handle === "string" ? e.handle : "";
    if (!h) continue;
    const x: Info = by.get(h) ?? { label: typeof e.label === "string" && e.label ? e.label : null, context: null, levels: [] };
    const window = e.updateArgs?.context_window ?? e.context_window_limit;
    if (!x.context && typeof window === "number" && window > 0) x.context = window;
    const level = e.updateArgs?.reasoning_effort;
    if (typeof level === "string" && !x.levels.includes(level)) x.levels.push(level);
    by.set(h, x);
  }
  by.forEach((x) => x.levels.sort((a, b) => rank(a) - rank(b)));
  return by;
}

/** One model's name as people read it, its levels and context window (AI Providers, the default model's line). */
export async function modelInfo(handle: string): Promise<Info> {
  return (await catalogInfo()).get(handle) ?? { label: null, context: null, levels: await levelsOf(handle) };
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

/** Every connected model account, the main one first, with the handle each of its models gets (named against the main account; for the default, each against its own). */
function modelAccounts(main: string | null, forDefault = false) {
  const connected = new Set(providersView().accounts.filter((a) => a.connected).map((a) => a.id));
  return ACCOUNTS.filter((a) => (a.kind ?? "llm") === "llm" && connected.has(a.id)).sort((a, b) => Number(b.id === main) - Number(a.id === main))
    .map((a) => ({ id: a.id, label: a.label, own: !!accountDef(a.id).letta, handle: (m: string) => modelHandle(a.id, m, forDefault ? a.id : main) }));
}

/**
 * One page of the connected accounts' models (the main account's first, each by name), searched (every word typed must be in the model's
 * name, its label or its account). An agent's models are named against the main account; the default's (`forDefault`) each as it is
 * named once it is the default (its account the main one), and with no main model chosen yet too. For the default, a single word typed
 * that Other does not list is offered as typed, on each connected Other account (first). `compactCap`: the model's own Auto Compact
 * default (autoCompactRules.ts MODEL_CAPS), shown with it.
 */
export async function listModels(opts: { q?: string; page?: number; current?: string | null; forDefault?: boolean }): Promise<ModelPage> {
  const account = mainAccount();
  const current = opts.current ?? null;
  const base = { account, current, size: PAGE_SIZE };
  if (!account && !opts.forDefault) return { rows: [], total: 0, page: 1, pages: 1, ...base, error: "No main model is chosen yet (Team & AI Settings, AI Providers)." };
  const accounts = modelAccounts(account, !!opts.forDefault);
  const lists = await Promise.all(accounts.map(async (a) => {
    try { return { a, ids: [...new Set(await modelsOf(a.id))], error: "" }; } catch (e: any) { return { a, ids: [] as string[], error: `${a.label}: ${e?.message || e}` }; }
  }));
  const info = await catalogInfo();
  const q = String(opts.q ?? "").trim();
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const main = mainModelHandle();
  const byName = (x: string, y: string) => x.localeCompare(y, undefined, { numeric: true, sensitivity: "base" });
  const hit = lists.flatMap(({ a, ids }) => ids.map((id) => ({ id, i: info.get(a.handle(id)) }))
    .filter(({ id, i }) => words.every((w) => `${id} ${i?.label ?? ""} ${a.label}`.toLowerCase().includes(w)))
    .sort((x, y) => byName(x.id, y.id))
    .map(({ id, i }) => ({ handle: a.handle(id), name: id, label: i?.label ?? null, account: a.label, accountId: a.id, levels: i?.levels ?? [], context: i?.context ?? null, compactCap: modelCapOf(a.handle(id)) })));
  const typed = opts.forDefault && /^\S{1,200}$/.test(q)
    ? lists.filter(({ a, ids }) => !a.own && !ids.includes(q)).map(({ a }) => ({ handle: a.handle(q), name: q, label: null, account: a.label, accountId: a.id, levels: [] as string[], context: null, typed: true }))
    : [];
  const all = [...typed, ...hit];
  const failed = lists.filter((l) => l.error).map((l) => l.error);
  const pages = Math.max(1, Math.ceil(all.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.floor(Number(opts.page) || 1)), pages);
  return {
    rows: all.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((r) => ({ ...r, current: r.handle === current, main: r.handle === main })),
    total: all.length, page, pages, ...base, ...(failed.length ? { error: `The models could not be read: ${failed.join("; ")}` } : {}),
  };
}

export class BusyAgent extends Error {}

/** Saves the agent's level. A level its model does not offer is refused. */
export async function saveAgentEffort(agentId: string, level: string): Promise<void> {
  const c: any = getLettaCodeClient();
  const a: any = await withTimeout(c.agents.retrieve(agentId), 8000, "agents.retrieve");
  const levels = await levelsOf(handleOf(a));
  if (!levels.includes(level)) throw new Error(levels.length ? `The model offers ${levels.join(", ")}, not "${level}".` : "There is no thinking level to choose for this model.");
  if (effortOf(a) !== level) await withTimeout(c.agents.update(agentId, { modelSettings: { reasoning_effort: level } }), 8000, "agents.update");
}

/**
 * Gives the agent another model of a connected account. Refused while the agent runs a turn. Letta Code resets the model settings
 * to the new model's, so the agent's Auto Compact point is put on the new model's window (autoCompact.ts), and the thinking level is
 * kept when the new model offers it, else the least it offers (a model with no levels gets none).
 */
export async function saveAgentModel(agentId: string, key: string, handle: string): Promise<{ model: string; level: string | null; kept: boolean }> {
  if (isBusy(key)) throw new BusyAgent(`${key} is busy: change the model when it is free.`);
  if (!mainAccount()) throw new Error("No main model is chosen yet (Team & AI Settings, AI Providers).");
  if (!(await usableModel(handle))) throw new Error(`"${handle}" is not a model of a connected account.`);
  return giveModel(agentId, key, handle, keptOrLeast);
}

/** The level after a change of model: the one before when the new model offers it, else its least (none: it has no levels). */
export const keptOrLeast = (levels: string[], before: string | null): string | null => (before && levels.includes(before) ? before : levels[0] ?? null);

/** A model an agent can be given (one of a connected account's, named as an agent's model is), with what Letta Code's list says of it; null: none such. */
export async function usableModel(handle: string): Promise<Info | null> {
  const account = mainAccount();
  if (!account) return null;
  const known = await Promise.all(modelAccounts(account).map(async (a) => (await modelsOf(a.id).catch(() => [] as string[])).map(a.handle)));
  return known.flat().includes(handle) ? modelInfo(handle) : null;
}

/** The agent on `handle` (its Auto Compact point put on the new model's window), then its level: `pick` chooses among the model's levels (none: Letta Code's default). */
async function giveModel(agentId: string, key: string, handle: string, pick: (levels: string[], before: string | null) => string | null | undefined) {
  const c: any = getLettaCodeClient();
  const agent: any = await withTimeout(c.agents.retrieve(agentId), 8000, "agents.retrieve");
  const before = effortOf(agent);
  if (handleOf(agent) !== handle) {
    await withTimeout(c.agents.update(agentId, { model: handle }), 15000, "agents.update");
    await applyAutoCompact(agentId, key);
  }
  const levels = await levelsOf(handle);
  const level = levels.length ? pick(levels, before) ?? null : null;
  if (level) await saveAgentEffort(agentId, level);
  return { model: handle, level, kept: !!level && level === before };
}

/**
 * An agent still on an openai-compatible name of an account that has Letta Code's own provider ("openai-compatible/<model>" of the main
 * account, "openai-compatible/~<account>/<model>" of another) moves to that provider's name of the same model, when the account is
 * connected and Letta Code's catalog has the model: the same model, now with Letta Code's levels, window, pictures and caching. Its level:
 * the one it had when the model offers it, else the main one's (it ran the main model), else Letta Code's default. Returns the new name,
 * or null (nothing to move).
 */
export async function moveToOwnProvider(agent: any, key: string): Promise<string | null> {
  const h = handleOf(agent) ?? "";
  if (!h.startsWith(`${LETTA_PROVIDER}/`)) return null;
  const rest = h.slice(LETTA_PROVIDER.length + 1);
  const mark = /^~([a-z0-9-]+)\/(.+)$/.exec(rest);
  const account = mark ? mark[1] : mainAccount();
  const model = mark ? mark[2] : rest;
  if (!account || !isLlmAccount(account) || !accountDef(account).letta) return null;
  if (!providersView().accounts.some((a) => a.id === account && a.connected)) return null;
  const to = modelHandle(account, model, null);
  if (!(await catalog()).some((e) => e?.handle === to)) return null;
  const main = !mark ? mainEffort() : null;
  await giveModel(agent.id, key, to, (levels, before) => (before && levels.includes(before) ? before : main && levels.includes(main) ? main : null));
  return to;
}

// ---------------------------------------------------------------- the default (AI Providers, The agents' model)

/** The registry's agents on Letta Code (not their helper agents). */
const registryAgents = async (): Promise<any[]> =>
  (await listAppServerAgents()).filter((a: any) => getAgentDef(a.name) && !(a.tags ?? []).includes("role:subagent"));

/** `later`: the agent is busy with something long and gets the default as soon as it is free. */
export type AssignResult = { key: string; ok: boolean; later?: true; error?: string };

/**
 * The default model and thinking effort: saved (a new agent gets them), then given to the agents in `agents` (those ticked; none: the
 * default is only saved) and to those with no model of their own yet. The others keep their model and level. An effort the model does
 * not offer is refused; a model with no levels has none.
 */
export async function setDefaultModel(account: string, model: string, effort: string | null, agents: string[]) {
  const handle = modelHandle(account, model.trim(), account);
  // an account with Letta Code's own provider runs the models Letta Code knows for it
  const p = accountDef(account).letta;
  if (p && model.trim() && !(await catalogModels(p)).includes(model.trim())) throw new Error(`The agents' server does not know "${model.trim()}" for ${accountDef(account).label}: choose one of the list.`);
  const levels = await levelsOf(handle);
  if (effort && levels.length && !levels.includes(effort)) throw new Error(`${model.trim()} offers ${levels.join(", ")}, not "${effort}".`);
  const level = levels.length ? effort : null;
  const keep = listShownAgentDefs().map((d) => d.key).filter((k) => !agents.includes(k));
  const r = await setMainModel(account, model, level, keep);
  const given = [...new Set([...agents, ...r.updated])];
  const results: AssignResult[] = r.reconnected.ok && given.length ? await assignDefault(given) : [];
  return { ...r, level, results };
}

/** The default thinking effort alone (AI Providers' Thinking effort): one the default model offers; a model with no levels has none. */
export async function setDefaultEffort(effort: string | null): Promise<string | null> {
  const handle = mainModelHandle();
  if (!handle) throw new Error("No default model is chosen yet.");
  const levels = await levelsOf(handle);
  const level = levels.length ? effort : null;
  if (levels.length && (!level || !levels.includes(level))) throw new Error(`The default model offers ${levels.join(", ")}, not "${effort ?? ""}".`);
  saveMainEffort(level);
  return level;
}

/** Each agent gets the default model and thinking effort (Assign to agents, Apply): the default as it is saved, not changed. */
export async function assignDefaultTo(keys: string[]): Promise<{ level: string | null; results: AssignResult[] }> {
  return { level: mainEffort(), results: await assignDefault(keys) };
}

const isOn = (a: any, handle: string | null, level: string | null) => handleOf(a) === handle && (!level || effortOf(a) === level);

/** How long Apply waits for an agent that is busy: the setup of one takes seconds, an answer may take minutes. (Changed only by tests.) */
export const ASSIGN_WAIT = { ms: 15_000 };
/** The agents the default is being given to, each with the last request: an older one still waiting for the agent then does nothing. */
const asked: Map<string, object> = (G.__lcDefaultAsked ??= new Map());

/**
 * Gives the agent (its record `a`) the default model and thinking effort, in its own turn (queue.ts): never beside an answer of it or its
 * setup, so a busy agent gets them when it is free. One that has them already is left alone, busy or not.
 */
async function giveDefault(a: any, d: { account: string; model: string; level: string | null }): Promise<void> {
  const key: string = a.name, mine = {};
  asked.set(key, mine);
  try {
    if (isOn(a, modelHandle(d.account, d.model, mainAccount()), d.level)) return;
    await withAgentTurn(key, "system", async () => {
      if (asked.get(key) !== mine) return;
      // named now: the main account may have changed while it waited
      await giveModel(a.id, key, modelHandle(d.account, d.model, mainAccount()), (levels, before) => (d.level && levels.includes(d.level) ? d.level : keptOrLeast(levels, before)));
    }, { label: "changing its model" });
  } finally {
    if (asked.get(key) === mine) asked.delete(key);
  }
}

/** Each agent gets the default model and thinking effort. Per agent: done, `later` (busy for longer than ASSIGN_WAIT), or why not. */
async function assignDefault(keys: string[]): Promise<AssignResult[]> {
  const account = mainAccount(), model = mainModelName(), level = mainEffort();
  if (!account || !model) throw new Error("No default model is chosen yet.");
  const agents = await registryAgents();
  return Promise.all(keys.map(async (key): Promise<AssignResult> => {
    const a = agents.find((x) => x.name === key);
    if (!a) return { key, ok: false, error: "not set up yet" };
    const given = giveDefault(a, { account, model, level });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const waited = new Promise<"later">((r) => { timer = setTimeout(() => r("later"), ASSIGN_WAIT.ms); });
    try {
      if ((await Promise.race([given, waited])) !== "later") return { key, ok: true };
      given.catch((e: any) => console.warn(`[model] ${key}: the default could not be given (${e?.message || e})`));
      return { key, ok: true, later: true };
    } catch (e: any) { return { key, ok: false, error: e?.message || String(e) }; } finally { clearTimeout(timer); }
  }));
}

/**
 * In the setup of an agent (agentSync.ts, which holds its turn): a new agent, and one with no model of its own yet, gets the default as it is
 * now. The default may have been chosen while the agent was being made, when it was in no list to give the default to. True: given.
 */
export async function startOnDefault(a: any, key: string, created: boolean): Promise<boolean> {
  const handle = mainModelHandle(), level = mainEffort();
  if (!handle || !(created || onStartModel(handleOf(a))) || isOn(a, handle, level)) return false;
  await giveModel(a.id, key, handle, (levels) => (level && levels.includes(level) ? level : null));
  return true;
}

export type AgentModelRow = { key: string; name: string; created: boolean; model: string | null; thinking: Thinking | null; busy: boolean; onDefault: boolean; waiting: boolean };

/** AI Providers' list of the agents: each shown agent's model and thinking effort (with the levels its model offers), whether it is on the
 * default, whether it is busy (its own model is not changed then), and whether it waits to be free to get the default. Letta Code not
 * reachable: every agent not set up yet. */
export async function agentModels(): Promise<AgentModelRow[]> {
  const handle = mainModelHandle(), level = mainEffort();
  const agents = await registryAgents().catch(() => [] as any[]);
  return Promise.all(listShownAgentDefs().map(async (d) => {
    const a = agents.find((x) => x.name === d.key);
    const model = a ? handleOf(a) : null, thinking = a ? await thinkingOf(a).catch(() => null) : null;
    return { key: d.key, name: d.displayName, created: !!a, model, thinking, busy: isBusy(d.key), onDefault: !!a && isOn(a, handle, level), waiting: asked.has(d.key) };
  }));
}
