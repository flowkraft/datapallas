/* eslint-disable @typescript-eslint/no-explicit-any -- Letta Code's model list and agent records are untyped JSON */
import { getAgentDef } from "../../agents-lc/registry";
import { LETTA_PROVIDER, listAccountModels, mainAccount, mainModelHandle } from "./aiProviders";
import { getLettaCodeClient, withTimeout } from "./client";
import { isBusy } from "./queue";

/*
 * The model and thinking level of one agent (its debug page). The models are the main account's (AI Providers): Letta Code
 * reaches them through the key-proxy's one `llm` service, so an agent can be given any model of that account, as
 * openai-compatible/<model>. An agent given its own model keeps it when the main model changes (aiProviders.ts setMainModel).
 * The thinking levels a model offers come from Letta Code's model list (one entry per level, the level in
 * updateArgs.reasoning_effort, matched by the model's name); a model without entries there offers no levels, and none is sent.
 * The level is saved on the agent (model_settings.reasoning_effort); Letta Code sends it with each request.
 */
const LEVEL_ORDER = ["none", "minimal", "low", "medium", "high", "xhigh", "max"];
const rank = (l: string) => { const i = LEVEL_ORDER.indexOf(l); return i < 0 ? LEVEL_ORDER.length : i; };
export type Thinking = { set: string | null; levels: string[] };
export type ModelPage = { rows: { handle: string; name: string; current: boolean; main: boolean }[]; total: number; page: number; pages: number; account: string | null; current: string | null; error?: string };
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

/** One page of the main account's models, searched by name (every word typed must be in it). */
export async function listModels(opts: { q?: string; page?: number; current?: string | null }): Promise<ModelPage> {
  const account = mainAccount();
  const current = opts.current ?? null;
  const base = { account, current };
  if (!account) return { rows: [], total: 0, page: 1, pages: 1, ...base, error: "No main model is chosen yet (Team & AI Settings, AI Providers)." };
  let ids: string[];
  try { ids = await listAccountModels(account); } catch (e: any) { return { rows: [], total: 0, page: 1, pages: 1, ...base, error: `The account's models could not be read: ${e?.message || e}` }; }
  const words = String(opts.q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const main = mainModelHandle();
  const hit = [...new Set(ids)].filter((id) => words.every((w) => id.toLowerCase().includes(w))).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
  const pages = Math.max(1, Math.ceil(hit.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.floor(Number(opts.page) || 1)), pages);
  return {
    rows: hit.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((id) => { const handle = `${LETTA_PROVIDER}/${id}`; return { handle, name: id, current: handle === current, main: handle === main }; }),
    total: hit.length, page, pages, ...base,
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
 * Gives the agent another model of the main account. Refused while the agent runs a turn. Letta Code resets the model settings
 * to the new model's, so the definition's context window (when it sets one) is put back, and the thinking level is kept when the
 * new model offers it, else the least it offers (a model with no levels gets none).
 */
export async function saveAgentModel(agentId: string, key: string, handle: string): Promise<{ model: string; level: string | null; kept: boolean }> {
  if (isBusy(key)) throw new BusyAgent(`${key} is busy: change the model when it is free.`);
  const account = mainAccount();
  if (!account) throw new Error("No main model is chosen yet (Team & AI Settings, AI Providers).");
  if (!handle.startsWith(`${LETTA_PROVIDER}/`) || !(await listAccountModels(account)).includes(modelName(handle))) throw new Error(`"${handle}" is not a model of the main account.`);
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
