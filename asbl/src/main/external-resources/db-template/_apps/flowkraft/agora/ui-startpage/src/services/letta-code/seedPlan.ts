/*
 * The agents' memory is written ONCE, when an agent gets it for the first time; after that only the agent and the user change it.
 *
 * Why (the owner's decision, 2026-12-13): the setup used to write the definition's version of persona.md, role.md, the shared
 * files and the skills again at every start of Letta Code, and took away the files an agent had put in a hub skill's folder, so
 * every change an agent made to its own memory was lost at the next start. Now:
 * - the first write: every file of the agent's definition (its memory folder, the shared files it lists, its skills with the
 *   Manage Skills choices), in one commit, "seed N memory files from the agent definition"; Letta Code's placeholder root
 *   MEMORY.md (its own first commit, "chore: initialize local memory") is replaced by the definition's index;
 * - after it, the setup writes nothing in the agent's memory, and deletes only the folder of a skill DataPallas no longer ships
 *   (RETIRED_SKILLS, below). A newer definition (a fix, a new shared file, a skill's
 *   new text) reaches new agents only; the user brings it to an agent that exists, when they want, with the reset options the
 *   Agora already has: Reset Memory to Its Initial State (memoryReset.ts) and Manage Skills' refresh (skillsMap.ts);
 * - the safety net: an agent whose first write never happened (Letta Code stopped between creating the agent and writing its
 *   files) has none of its definition's files, so it gets them at the next start instead of staying empty for good.
 * Whether the first write happened is read from the files, not from the commit's name: the history is the agent's (thousands of
 * commits, or a single "initial state from the agent definition (history wiped)" after a Reset Memory with the history wiped),
 * while a reset, with or without the wipe, always leaves the definition's files in place, so such an agent is not written again.
 *
 * No Letta and no files here: the memory is reached through the io it is given, so seedPlan.test.ts proves the rule with a fake.
 */

export type DefinitionFile = { path: string; content: string };
export type MemoryWrite = { path: string; content: string; message: string };

/** What Letta Code puts in a new agent's root MEMORY.md: a file that still says this was never written by anyone. */
const PLACEHOLDER_ROOT_INDEX = /^\s*#\s*Memory\s*$/;

/**
 * True once the agent's memory holds its definition's files: any of them but the root MEMORY.md, or a root MEMORY.md that is not
 * Letta Code's placeholder. `current`: each definition file's text in the agent's memory, null where it has none.
 */
export function firstWriteHappened(current: Map<string, string | null>): boolean {
  for (const [path, text] of Array.from(current)) {
    if (text === null) continue;
    if (path !== "MEMORY.md" || !PLACEHOLDER_ROOT_INDEX.test(text)) return true;
  }
  return false;
}

/** What the setup writes into the agent's memory: every file of its `definition` while the first write has not happened, then nothing. */
export function memoryWritesAtSetup(current: Map<string, string | null>, definition: DefinitionFile[]): MemoryWrite[] {
  if (firstWriteHappened(current)) return [];
  return definition.map((f) => ({ path: f.path, content: f.content, message: `seed ${f.path} from the agent definition` }));
}

/** The one commit of the first write (memoryApi.ts updateMemoryFiles): what each file got, one line each. */
export function seedCommitMessage(writes: { path: string; message: string }[]): string {
  const n = writes.length;
  return `seed ${n} memory file${n === 1 ? "" : "s"} from the agent definition\n\n` + writes.map((s) => `- ${s.path}: ${s.message}`).join("\n");
}

/** What the setup needs from an agent's memory: memoryApi.ts updateMemoryFiles (reads the files, then writes in one commit) and recompileLifelong. */
export type SetupMemoryIo = {
  update(
    agentId: string,
    paths: string[],
    plan: (current: Map<string, string | null>) => MemoryWrite[],
    message: (writes: { path: string; message: string }[]) => string,
  ): Promise<{ written: string[]; kept: string[] }>;
  recompile(agentId: string): Promise<void>;
};

/**
 * The setup's only write to an agent's memory (agentSync.ts syncAgent): the first write when it has not happened, then the lifelong
 * conversation compiled again so the agent's prompt shows the files; nothing at all otherwise. It never deletes a file (only
 * removeRetiredSkills, below, does).
 */
export async function writeMemoryOnce(agentId: string, definition: DefinitionFile[], io: SetupMemoryIo): Promise<{ written: string[]; kept: string[] }> {
  const result = await io.update(agentId, definition.map((f) => f.path), (current) => memoryWritesAtSetup(current, definition), seedCommitMessage);
  if (result.written.length) await io.recompile(agentId);
  return result;
}

/*
 * Skills DataPallas no longer ships. An agent that was given one keeps its copy (its memory is written once), which would still
 * list the skill in its prompt with nothing behind it. db-query went in 16.7.5, with Chat2DB's /api/sql, by the owner's decision:
 * no agent reads a database's rows. Such a skill's folder is the one thing the setup deletes from the memory of an agent that
 * exists; the rest of its memory, the other skills' copies included, stays as the agent has it.
 */
export const RETIRED_SKILLS = ["db-query"];

/** Deeper files first: Letta Code refuses a commit that leaves a file whose folder is gone. */
export const deleteOrder = (paths: string[]) => [...paths].sort((a, b) => b.split("/").length - a.split("/").length || a.localeCompare(b));

/** The files of a retired skill among `paths` (everything the agent's memory holds), in the order they are deleted. */
export function retiredSkillFiles(paths: string[]): string[] {
  return deleteOrder(paths.filter((p) => RETIRED_SKILLS.some((name) => p.startsWith(`skills/${name}/`))));
}

/** What removeRetiredSkills needs from an agent's memory: memoryApi.ts listMemory, deleteMemoryFile and recompileLifelong. */
export type RetireMemoryIo = {
  list(agentId: string): Promise<{ relative_path: string }[]>;
  del(agentId: string, path: string, message: string): Promise<void>;
  recompile(agentId: string): Promise<void>;
};

/** Deletes the retired skills' files from the agent's memory, then compiles its lifelong conversation again; nothing when it holds none. */
export async function removeRetiredSkills(agentId: string, io: RetireMemoryIo): Promise<string[]> {
  const paths = retiredSkillFiles((await io.list(agentId)).map((e) => e.relative_path));
  for (const p of paths) await io.del(agentId, p, `skills: ${p.split("/")[1]} is no longer shipped`);
  if (paths.length) await io.recompile(agentId);
  return paths;
}
