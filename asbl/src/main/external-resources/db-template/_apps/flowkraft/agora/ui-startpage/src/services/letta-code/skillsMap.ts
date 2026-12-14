import type { AgentDef } from "../../agents-lc/common";
import { listAgentDefs } from "../../agents-lc/registry";
import { forgetNewborn } from "./context";
import { agentRecordOf } from "./lettaData";
import { deleteMemoryFile, listMemory, readMemoryFiles, recompileLifelong, writeMemoryFile } from "./memoryApi";
import { withAgentTurn } from "./queue";
import { setSkillWanted, skillCatalog, skillFiles, skillNames } from "./seeds";

/*
 * Manage Skills (Agents Events & Debug): which agent has which skill, and what the user changes there (give a skill, take it
 * away, refresh it from the hub's .skills folder). A skill is a folder skills/<name>/ in the agent's memory repository (written
 * once, when the agent is created: seedPlan.ts); a choice is kept in the hub's data folder (seeds.ts setSkillWanted), so a sync or
 * a memory reset keeps it.
 */
export type CellState =
  | "ok"       // the agent has it and its copy is the hub's
  | "stale"    // it has it, but a file differs from the hub's (an older copy, or one the agent changed itself): only a refresh replaces it
  | "missing"  // it should have it, but it is not in its memory yet (a refresh brings it; the setup writes skills into new agents only)
  | "extra"    // it has it, though it should not (an old skill, or one it made for itself)
  | "none";
export type MapCell = { state: CellState; wanted: boolean; stored: boolean; differ: number; files: number };
export type SkillRow = { name: string; description: string };
export type SkillsMapData = { agents: { key: string; agentId: string | null; error?: string }[]; skills: SkillRow[]; cells: Record<string, Record<string, MapCell>> };
export type SkillOp = "add" | "remove" | "sync";
export type SkillChange = { skill: string; op: SkillOp };
export type SkillChangeResult = SkillChange & { written: number; removed: number; error?: string };

/** What the code needs from the agent's memory; the real one is the App Server's (memoryApi.ts). */
export type MemoryIo = {
  list(agentId: string): Promise<{ relative_path: string; content: string }[]>;
  readMany(agentId: string, paths: string[]): Promise<Record<string, string | null>>;
  write(agentId: string, path: string, content: string, message: string): Promise<unknown>;
  del(agentId: string, path: string, message: string): Promise<void>;
  recompile(agentId: string): Promise<void>;
};
export const realIo: MemoryIo = { list: listMemory, readMany: readMemoryFiles, write: writeMemoryFile, del: deleteMemoryFile, recompile: recompileLifelong };

const skillOf = (path: string) => /^skills\/([^/]+)\//.exec(path)?.[1] ?? null;

/** What one agent's memory holds of each skill: the listing says which are there; every file the hub has for them is read and compared as it is. */
async function storedState(agentId: string, io: MemoryIo, names: string[]) {
  const entries = await io.list(agentId);
  const present = new Set(entries.map((e) => skillOf(e.relative_path)).filter((n): n is string => !!n));
  const wantRead = names.flatMap((n) => skillFiles(n).map((f) => f.path));
  const read = wantRead.length ? await io.readMany(agentId, wantRead) : {};
  const text = new Map<string, string>();
  for (const [p, c] of Object.entries(read)) if (c !== null) { text.set(p, c); present.add(skillOf(p)!); }
  return { text, present };
}

/** The grid: every agent (Pythia too) against every skill of the hub, and any skill an agent holds that the hub does not have. */
export async function buildMap(io: MemoryIo = realIo): Promise<SkillsMapData> {
  const defs = listAgentDefs();
  const catalog = skillCatalog();
  const rows: SkillRow[] = catalog.map((c) => ({ name: c.name, description: c.description }));
  const agents: SkillsMapData["agents"] = [];
  const stored: Record<string, Awaited<ReturnType<typeof storedState>> | null> = {};
  for (const def of defs) {
    const agentId: string | undefined = (await agentRecordOf(def.key).catch(() => undefined))?.id;
    if (!agentId) { agents.push({ key: def.key, agentId: null, error: "not created yet: the sync creates it" }); stored[def.key] = null; continue; }
    try { stored[def.key] = await storedState(agentId, io, catalog.map((c) => c.name)); agents.push({ key: def.key, agentId }); }
    catch (e) { agents.push({ key: def.key, agentId, error: (e as Error)?.message || String(e) }); stored[def.key] = null; }
  }
  for (const def of defs) for (const n of Array.from(stored[def.key]?.present ?? [])) if (!rows.some((r) => r.name === n)) rows.push({ name: n, description: "" });
  const cells: SkillsMapData["cells"] = {};
  for (const def of defs) {
    const s = stored[def.key];
    const wantedNames = skillNames(def);
    cells[def.key] = {};
    for (const r of rows) {
      const files = skillFiles(r.name);
      const wanted = wantedNames.includes(r.name), has = !!s?.present.has(r.name);
      const differ = has ? files.filter((f) => s!.text.get(f.path) !== f.content).length : files.length;
      const state: CellState = wanted && has ? (differ ? "stale" : "ok") : wanted ? "missing" : has ? "extra" : "none";
      cells[def.key][r.name] = { state, wanted, stored: has, differ, files: files.length };
    }
  }
  return { agents, skills: rows, cells };
}

/** Deeper folders first (Letta Code refuses a commit that leaves a file whose folder is gone). */
const deleteOrder = (paths: string[]) => [...paths].sort((a, b) => b.split("/").length - a.split("/").length || a.localeCompare(b));

/**
 * Does (apply) or only describes the changes for ONE agent, inside its queue:
 *   add = the agent has the skill from now on; remove = it does not (a later sync does not bring it back); sync = written again from the hub.
 * The lifelong conversation is compiled again once at the end, so the prompt shows the change.
 */
export async function applySkillChanges(def: AgentDef, agentId: string, changes: SkillChange[], apply: boolean, io: MemoryIo = realIo): Promise<SkillChangeResult[]> {
  const work = async () => {
    const entries = await io.list(agentId);
    const results: SkillChangeResult[] = [];
    let touched = false;
    for (const ch of changes) {
      const res: SkillChangeResult = { ...ch, written: 0, removed: 0 };
      results.push(res);
      try {
        const repoFiles = skillFiles(ch.skill);
        const inMemory = entries.filter((e) => skillOf(e.relative_path) === ch.skill).map((e) => e.relative_path);
        if (ch.op !== "remove" && !repoFiles.length) throw new Error(`there is no skill "${ch.skill}" in the hub`);
        if (ch.op === "sync" && !skillNames(def).includes(ch.skill)) throw new Error("the agent does not have this skill: use add");
        if (ch.op === "remove") {
          const others = repoFiles.map((f) => f.path).filter((p) => !inMemory.includes(p));
          const found = others.length ? await io.readMany(agentId, others) : {};
          const paths = [...inMemory, ...others.filter((p) => found[p] !== null && found[p] !== undefined)];
          res.removed = paths.length;
          if (!apply) continue;
          try { setSkillWanted(def, ch.skill, false); } catch { /* a skill the hub does not have: only its files go */ }
          for (const p of deleteOrder(paths)) await io.del(agentId, p, `skills: take ${ch.skill} away`);
        } else {
          const current = await io.readMany(agentId, repoFiles.map((f) => f.path));
          const todo = repoFiles.filter((f) => current[f.path] !== f.content);
          res.written = todo.length;
          if (!apply) continue;
          if (ch.op === "add") setSkillWanted(def, ch.skill, true);
          for (const f of todo) await io.write(agentId, f.path, f.content, `skills: ${ch.op === "add" ? "give" : "refresh"} ${ch.skill}`);
        }
        if (res.written || res.removed) touched = true;
      } catch (e) { res.error = (e as Error)?.message || String(e); }
    }
    if (apply && touched) { await io.recompile(agentId); forgetNewborn(def.key); }
    return results;
  };
  return apply ? withAgentTurn(def.key, "system", work, { label: "skills change" }) : work();
}
