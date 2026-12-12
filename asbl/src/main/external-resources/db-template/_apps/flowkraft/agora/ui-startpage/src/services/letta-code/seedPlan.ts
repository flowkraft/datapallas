/*
 * What the sync does with one memory file the repository seeds, given the agent's copy of it. Pure (no Letta, no files), so
 * seedPlan.test.ts proves the rule.
 *
 * Everything the repository seeds is the repository's, except the two files the agent fills itself:
 * - human.md, what it learns about the people it works with: written once, never overwritten;
 * - MEMORY.md, its index: written once, then only the index lines of new files are added.
 * The rest (persona, role, the shared files such as team.md, the skills) is written again whenever the repository changed it,
 * so a fix reaches the agents that already exist. Files the agent made itself, and its office, the sync never touches.
 * "Reset Memory to Its Initial State" (memoryReset.ts) is the way back to everything as the repository has it, human.md included.
 */

/** The memory files the agent fills itself. */
export const LEARNED = new Set(["human.md", "MEMORY.md"]);

// What Letta Code puts in a new agent's root MEMORY.md; a file that still says this was never edited by anyone.
const DEFAULT_ROOT_INDEX = /^\s*#\s*Memory\s*$/;

/** The index lines (- [name](file.md): ...) of the repository's MEMORY.md whose file the stored index does not list; else "". */
export function indexLinesToAdd(stored: string, repo: string): string {
  const lines = repo.split("\n").filter((l) => /^- \[[^\]]+\]\(([^)]+)\)/.test(l) && !stored.includes("](" + l.match(/\]\(([^)]+)\)/)![1] + ")"));
  return lines.length ? lines.join("\n") + "\n" : "";
}

/** The one commit of a sync's writes (memoryApi.ts updateMemoryFiles): what each file got, one line each. */
export function seedCommitMessage(steps: { path: string; message: string }[]): string {
  const n = steps.length;
  return `seed ${n} memory file${n === 1 ? "" : "s"} from the agent definition\n\n` + steps.map((s) => `- ${s.path}: ${s.message}`).join("\n");
}

/** What to write over the agent's copy (`current`, null when it has none) of the repository's file `repo`; null: keep it. */
export function seedStep(path: string, current: string | null, repo: string): { content: string; message: string } | null {
  const isPlaceholderIndex = path === "MEMORY.md" && current !== null && DEFAULT_ROOT_INDEX.test(current);
  if (current === null || isPlaceholderIndex) return { content: repo, message: `seed ${path} from the agent definition` };
  if (path === "MEMORY.md") {
    const addition = indexLinesToAdd(current, repo);
    return addition ? { content: current.replace(/\n*$/, "\n") + addition, message: "add the index lines of new memory files" } : null;
  }
  if (LEARNED.has(path) || current === repo) return null;
  return { content: repo, message: `seed ${path} from the agent definition` };
}
