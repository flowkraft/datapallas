/* eslint-disable @typescript-eslint/no-explicit-any -- Letta Code's App Server messages and SDK records are untyped JSON */
import type { AgentDef } from "../../agents-lc/common";
import { listAgentDefs } from "../../agents-lc/registry";
import { getLettaCodeClient, listAppServerAgents } from "./client";
import { forgetLifelong } from "./lifelong";
import { deleteMemoryFile, listMemory, recompileLifelong, updateMemoryFiles } from "./memoryApi";
import { withAgentTurn } from "./queue";
import { agentSeedFiles, skillCatalog, type SeedFile } from "./seeds";
import { seedCommitMessage, seedStep } from "./seedPlan";
import { mainEffort, mainModelHandle } from "./aiProviders";
import { moveToOwnProvider, saveAgentEffort } from "./modelChoice";
import { applyAutoCompact } from "./autoCompact";

export type SyncResult = {
  key: string;
  agentId: string;
  action: "created" | "updated" | "unchanged";
  /** Memory files written now: missing ones, the repository's files it changed (seedPlan.ts), the placeholder root index of a new agent,
   *  MEMORY.md with the index lines of new files. */
  seeded: string[];
  /** Memory files that exist and were left alone: the repository's unchanged ones, and the agent's own (human.md, MEMORY.md) even if they differ. */
  kept: string[];
  /** Agent fields that were changed (description, tags, contextWindowLimit, model: the same model moved to its account's own provider). */
  updated: string[];
  /** Skill files taken away: a hub skill the agent no longer has (Manage Skills, or a definition that dropped it). */
  removed: string[];
};

export type SyncProgress = (event: { key: string; step: "start" | "done" | "error"; result?: SyncResult; error?: string }) => void;

const sameTags = (a: string[] = [], b: string[] = []) => a.length === b.length && [...a].sort().every((t, i) => t === [...b].sort()[i]);

/** The agent whose name is the registry key, or undefined. Names are unique because only this sync creates the agents. */
async function findByName(key: string) {
  const same = (await listAppServerAgents()).filter((a: any) => a.name === key);
  if (same.length > 1) throw new Error(`${same.length} agents are named "${key}" on the App Server; delete the extra ones first`);
  return same[0] as any | undefined;
}

/** Folder order for deleting: deeper files first, a folder's MEMORY.md index last (Letta refuses a folder left without its index). */
const removalOrder = (paths: string[]) => {
  const isIndex = (p: string) => (p.endsWith("/MEMORY.md") ? 1 : 0);
  return [...paths].sort((a, b) => isIndex(a) - isIndex(b) || b.split("/").length - a.split("/").length || a.localeCompare(b));
};

/**
 * Idempotent. Creates the agent if no agent has its name; writes the memory files that are missing, and again the files of the
 * repository that it changed (persona, role, the shared files, skills: seedPlan.ts), so a fix reaches the agents that exist;
 * appends to MEMORY.md the index lines of new files; takes away the files of a hub skill the agent no longer has; changes
 * description, tags and context window when they differ. Never overwrites what the agent learned (human.md, files it made
 * itself) and never touches the conversation history. The lifelong conversation is compiled again when a file changed.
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
  const result: SyncResult = { key: def.key, agentId, action: created ? "created" : "unchanged", seeded: [], kept: [], updated: [], removed: [] };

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

  // every file read, and those to write written in one commit, over one connection (a first start: all of them, one commit)
  const repo = new Map(files.map((f) => [f.path, f.content]));
  const { written, kept } = await updateMemoryFiles(agentId, files.map((f) => f.path), (path, current) => seedStep(path, current, repo.get(path)!), seedCommitMessage);
  result.seeded.push(...written);
  result.kept.push(...kept);

  if (!created) {
    // a hub skill (a folder of .skills) that is in the agent's memory but not in its list any more is taken away
    const hubSkills = new Set(skillCatalog().map((s) => s.name));
    const wanted = new Set(files.map((f) => f.path));
    const extra = (await listMemory(agentId))
      .map((e) => e.relative_path)
      .filter((p) => { const m = /^skills\/([^/]+)\//.exec(p); return !!m && hubSkills.has(m[1]) && !wanted.has(p); });
    for (const p of removalOrder(extra)) {
      await deleteMemoryFile(agentId, p, `take ${p} away: the agent no longer has this skill`);
      result.removed.push(p);
    }
  }

  if (result.seeded.length || result.removed.length) await recompileLifelong(agentId);
  if (!created && (result.updated.length || result.seeded.length || result.removed.length)) result.action = "updated";
  return result;
}

/** Every agent of the registry, dormant Pythia included, one after the other. An error on one agent does not stop the others. */
export async function syncAll(onProgress?: SyncProgress): Promise<{ results: SyncResult[]; errors: { key: string; error: string }[] }> {
  const results: SyncResult[] = [];
  const errors: { key: string; error: string }[] = [];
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
