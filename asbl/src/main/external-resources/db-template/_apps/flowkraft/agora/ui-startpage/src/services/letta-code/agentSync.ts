/* eslint-disable @typescript-eslint/no-explicit-any -- Letta Code's App Server messages and SDK records are untyped JSON */
import type { AgentDef } from "../../agents-lc/common";
import { listAgentDefs } from "../../agents-lc/registry";
import { getLettaCodeClient, listAppServerAgents } from "./client";
import { forgetLifelong } from "./lifelong";
import { deleteMemoryFile, listMemory, recompileLifelong, updateMemoryFiles } from "./memoryApi";
import { withAgentTurn } from "./queue";
import { agentSeedFiles, forgetRetiredSkillChoices, type SeedFile } from "./seeds";
import { removeRetiredSkills, writeMemoryOnce } from "./seedPlan";
import { mainEffort, mainModelHandle } from "./aiProviders";
import { moveToOwnProvider, saveAgentEffort } from "./modelChoice";
import { applyAutoCompact } from "./autoCompact";

export type SyncResult = {
  key: string;
  agentId: string;
  action: "created" | "updated" | "unchanged";
  /** Memory files written now: every file of the definition, for a new agent or one whose first write never happened (seedPlan.ts). */
  seeded: string[];
  /** The definition's memory files left as the agent has them: all of them once its first write happened. */
  kept: string[];
  /** Memory files deleted now: the copy of a skill DataPallas no longer ships (seedPlan.ts RETIRED_SKILLS). */
  removed: string[];
  /** Agent fields that were changed (description, tags, contextWindowLimit, model: the same model moved to its account's own provider). */
  updated: string[];
};

export type SyncProgress = (event: { key: string; step: "start" | "done" | "error"; result?: SyncResult; error?: string }) => void;

const sameTags = (a: string[] = [], b: string[] = []) => a.length === b.length && [...a].sort().every((t, i) => t === [...b].sort()[i]);

/** The agent whose name is the registry key, or undefined. Names are unique because only this sync creates the agents. */
async function findByName(key: string) {
  const same = (await listAppServerAgents()).filter((a: any) => a.name === key);
  if (same.length > 1) throw new Error(`${same.length} agents are named "${key}" on the App Server; delete the extra ones first`);
  return same[0] as any | undefined;
}

/**
 * Idempotent. Creates the agent if no agent has its name and writes its memory once, at its creation (seedPlan.ts: why, and the
 * safety net for an agent whose first write never happened). For an agent that exists it writes no memory file, and deletes only
 * the copy of a skill DataPallas no longer ships (seedPlan.ts RETIRED_SKILLS): its memory is its own and the user's, changed back
 * only by the reset options. Its description, tags and context window follow the
 * definition, and its model moves to its account's own provider. Never touches the conversation history.
 */
export async function syncAgent(def: AgentDef, files: SeedFile[] = agentSeedFiles(def)): Promise<SyncResult> {
  const client: any = getLettaCodeClient();
  let agent = await findByName(def.key);
  const created = !agent;
  if (!agent) {
    // baseTools []: no server-side web tools; the agents search and read the web with their better-web-search skill.
    // a new agent runs the main model chosen in AI Providers, else its definition's
    const id = await client.createAgent({ name: def.key, description: def.description, model: mainModelHandle() ?? def.model, tags: def.tags, memfs: true, baseTools: [] });
    forgetLifelong(id);
    // and the default thinking effort (AI Providers), when it has the main model and the model offers that level
    const level = mainEffort();
    if (level && mainModelHandle()) await saveAgentEffort(id, level).catch(() => {});
    agent = await client.agents.retrieve(id);
  }
  const agentId: string = agent.id;
  const result: SyncResult = { key: def.key, agentId, action: created ? "created" : "unchanged", seeded: [], kept: [], removed: [], updated: [] };

  // The model of an agent that exists is the user's (AI Providers, the agent's page): the definition's model only creates the agent. The
  // same model only moves from the openai-compatible provider to its account's own provider in Letta Code (modelChoice.ts moveToOwnProvider).
  if (!created) {
    const moved = await moveToOwnProvider(agent, def.key).catch((e: any) => { console.warn(`[agent-sync] ${def.key}: its model stays as it is: ${e?.message || e}`); return null; });
    if (moved) { result.updated.push("model"); agent = await client.agents.retrieve(agentId); }
  }
  const change: Record<string, unknown> = {};
  if (!created && (agent.description ?? "") !== def.description) { change.description = def.description; result.updated.push("description"); }
  if (def.tags && !sameTags(agent.tags, def.tags)) { change.tags = def.tags; result.updated.push("tags"); }
  if (Object.keys(change).length) await client.agents.update(agentId, change);
  // the window is Auto Compact's: the agent's point on its model, a definition's contextWindowLimit at most (autoCompact.ts)
  const currentWindow = agent.model_settings?.context_window_limit ?? agent.context_window_limit;
  const at = await applyAutoCompact(agentId, def.key);
  if (at?.window && at.window !== currentWindow) result.updated.push("contextWindowLimit");

  // the memory, once: a new agent (or one whose first write never happened) gets every file in one commit, any other nothing
  const { written, kept } = await writeMemoryOnce(agentId, files, { update: updateMemoryFiles, recompile: recompileLifelong });
  result.seeded.push(...written);
  result.kept.push(...kept);

  // a skill DataPallas no longer ships goes from an agent that has it (seedPlan.ts RETIRED_SKILLS); tried again at the next sync if it fails
  if (!created) {
    const removed = await removeRetiredSkills(agentId, { list: listMemory, del: deleteMemoryFile, recompile: recompileLifelong })
      .catch((e: any) => { console.warn(`[agent-sync] ${def.key}: a retired skill stays for now: ${e?.message || e}`); return [] as string[]; });
    result.removed.push(...removed);
  }

  if (!created && (result.updated.length || result.seeded.length || result.removed.length)) result.action = "updated";
  return result;
}

/** Every agent of the registry, dormant Pythia included, one after the other. An error on one agent does not stop the others. */
export async function syncAll(onProgress?: SyncProgress): Promise<{ results: SyncResult[]; errors: { key: string; error: string }[] }> {
  const results: SyncResult[] = [];
  const errors: { key: string; error: string }[] = [];
  try { forgetRetiredSkillChoices(); } catch (e: any) { console.warn(`[agent-sync] the Manage Skills choices keep a retired skill for now: ${e?.message || e}`); }
  for (const def of listAgentDefs()) {
    onProgress?.({ key: def.key, step: "start" });
    try {
      const r = await withAgentTurn(def.key, "sync", () => syncAgent(def), { label: "sync" }); // never beside a turn of the agent
      results.push(r);
      onProgress?.({ key: def.key, step: "done", result: r });
    } catch (e: any) {
      const error = String(e?.message || e);
      errors.push({ key: def.key, error });
      onProgress?.({ key: def.key, step: "error", error });
    }
  }
  return { results, errors };
}
