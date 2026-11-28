/* eslint-disable @typescript-eslint/no-explicit-any -- Letta Code's App Server messages and SDK records are untyped JSON */
import type { AgentDef } from "../../agents-lc/common";
import { listAgentDefs } from "../../agents-lc/registry";
import { getLettaCodeClient, listAppServerAgents } from "./client";
import { forgetLifelong } from "./lifelong";
import { deleteMemoryFile, listMemory, readMemoryFile, recompileLifelong, writeMemoryFile } from "./memoryApi";
import { withAgentTurn } from "./queue";
import { agentSeedFiles, skillCatalog, type SeedFile } from "./seeds";
import { mainEffort, mainModelHandle } from "./aiProviders";
import { saveAgentEffort } from "./modelChoice";

export type SyncResult = {
  key: string;
  agentId: string;
  action: "created" | "updated" | "unchanged";
  /** Memory files written now: missing ones, the persona and skills the repository changed, the placeholder root index of a new agent. */
  seeded: string[];
  /** Memory files that exist and were left alone, even if they differ: the agent's learned memory is its own. */
  kept: string[];
  /** Agent fields that were changed (description, tags, contextWindowLimit). */
  updated: string[];
  /** Skill files taken away: a hub skill the agent no longer has (Manage Skills, or a definition that dropped it). */
  removed: string[];
};

export type SyncProgress = (event: { key: string; step: "start" | "done" | "error"; result?: SyncResult; error?: string }) => void;

// What Letta Code puts in a new agent's root MEMORY.md; a file that still says this was never edited by anyone.
const DEFAULT_ROOT_INDEX = /^\s*#\s*Memory\s*$/;

/** The index lines (- [name](file.md): ...) of the repository's MEMORY.md whose file the stored index does not list; else "". */
function indexLinesToAdd(stored: string, repo: string): string {
  const lines = repo.split("\n").filter((l) => /^- \[[^\]]+\]\(([^)]+)\)/.test(l) && !stored.includes("](" + l.match(/\]\(([^)]+)\)/)![1] + ")"));
  return lines.length ? lines.join("\n") + "\n" : "";
}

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
 * Idempotent. Creates the agent if no agent has its name; writes the memory files that are missing; replaces the persona and
 * the skill files when the repository changed them (they are the repository's, not learned); appends to MEMORY.md the index
 * lines of new files; takes away the files of a hub skill the agent no longer has; changes description, tags and context
 * window when they differ. Never overwrites learned memory (role, human, team, office, anything the agent wrote) and never
 * touches the conversation history. The lifelong conversation is compiled again when a file changed.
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

  // The model of an agent that exists is the user's (AI Providers, the debug page): the definition's model only creates the agent.
  const change: Record<string, unknown> = {};
  if (!created && (agent.description ?? "") !== def.description) { change.description = def.description; result.updated.push("description"); }
  if (def.tags && !sameTags(agent.tags, def.tags)) { change.tags = def.tags; result.updated.push("tags"); }
  const currentWindow = agent.model_settings?.context_window_limit ?? agent.context_window_limit;
  if (def.contextWindowLimit && currentWindow !== def.contextWindowLimit) { change.contextWindowLimit = def.contextWindowLimit; result.updated.push("contextWindowLimit"); }
  if (Object.keys(change).length) await client.agents.update(agentId, change);

  for (const f of files) {
    const current = await readMemoryFile(agentId, f.path);
    const isPlaceholderIndex = f.path === "MEMORY.md" && current !== null && DEFAULT_ROOT_INDEX.test(current);
    const repositoryOwned = f.path.startsWith("skills/") || f.path === "persona.md";
    const addition = current !== null && f.path === "MEMORY.md" && !isPlaceholderIndex ? indexLinesToAdd(current, f.content) : "";
    if (addition) {
      await writeMemoryFile(agentId, f.path, current!.replace(/\n*$/, "\n") + addition, "add the index lines of new memory files");
      result.seeded.push(f.path);
    } else if (current === null || isPlaceholderIndex || (repositoryOwned && current !== f.content)) {
      await writeMemoryFile(agentId, f.path, f.content, `seed ${f.path} from the agent definition`);
      result.seeded.push(f.path);
    } else {
      result.kept.push(f.path);
    }
  }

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
