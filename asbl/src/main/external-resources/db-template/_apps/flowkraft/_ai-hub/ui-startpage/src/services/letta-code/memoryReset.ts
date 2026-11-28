import { getAgentDef } from "../../agents-lc/registry";
import { findKnownAgentByKey } from "./conversations";
import { deleteMemoryFile, listMemory, memoryHistory, readMemoryFile, recompileLifelong, writeMemoryFile } from "./memoryApi";
import { withAgentTurn } from "./queue";
import { agentSeedFiles } from "./seeds";
import { forgetNewborn } from "./context";
import { wipeHistory } from "./memoryGit";

/*
 * "Reset the memory to its initial state": what the sync seeds from the agent's definition (its memory folder, the shared
 * files it lists, its skills with the Manage Skills choices). Files that differ are written back, files added on top are
 * removed, then the lifelong conversation is compiled again. The conversation history is not touched. Nothing is lost for
 * good: the memory is a git repository and every change is a commit; `before` names the commit to go back to. Unless `wipe`
 * (Agents Events & Debug): then the repository becomes one commit and the transcripts and history backups go (memoryGit.ts).
 */
export type ResetPlan = { key: string; before: string | null; rewrite: string[]; remove: string[]; same: number; applied: boolean; wiped?: boolean };

const removalOrder = (paths: string[]) => {
  const isIndex = (p: string) => (p.endsWith("/MEMORY.md") ? 1 : 0);
  return [...paths].sort((a, b) => isIndex(a) - isIndex(b) || b.split("/").length - a.split("/").length || a.localeCompare(b));
};

/** `apply` false: only says what would change. The reset waits in the agent's queue, so it never runs beside a turn. */
export async function resetMemory(key: string, apply: boolean, wipe = false): Promise<ResetPlan> {
  const def = getAgentDef(key);
  if (!def) throw new Error(`There is no agent "${key}".`);
  const known = await findKnownAgentByKey(key);
  if (!known) throw new Error(`"${key}" is not on the Letta Code App Server yet: the sync creates it.`);
  const agentId = known.id;
  const work = async (): Promise<ResetPlan> => {
    const seed = agentSeedFiles(def);
    const wanted = new Set(seed.map((f) => f.path));
    const rewrite: string[] = [];
    let same = 0;
    for (const f of seed) {
      if ((await readMemoryFile(agentId, f.path)) === f.content) same++; else rewrite.push(f.path);
    }
    // what is there on top of the definition (never the root index, never a system file)
    const remove = (await listMemory(agentId)).filter((e) => !e.is_system && e.relative_path !== "MEMORY.md" && !wanted.has(e.relative_path)).map((e) => e.relative_path).sort();
    const before = (await memoryHistory(agentId, undefined, 1).catch(() => []))[0]?.sha ?? null;
    const plan: ResetPlan = { key, before, rewrite, remove, same, applied: false };
    if (!apply) return plan;
    const msg = "reset to the initial state from the agent definition";
    for (const f of seed) if (rewrite.includes(f.path)) await writeMemoryFile(agentId, f.path, f.content, msg);
    for (const p of removalOrder(remove)) await deleteMemoryFile(agentId, p, msg);
    if (wipe) wipeHistory(agentId, key);
    if (rewrite.length || remove.length || wipe) await recompileLifelong(agentId);
    forgetNewborn(key);
    return { ...plan, applied: true, ...(wipe ? { wiped: true } : {}) };
  };
  return apply ? withAgentTurn(key, "system", work, { label: "memory reset" }) : work();
}
