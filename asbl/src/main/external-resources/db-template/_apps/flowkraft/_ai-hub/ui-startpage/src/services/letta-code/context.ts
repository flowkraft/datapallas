/* eslint-disable @typescript-eslint/no-explicit-any -- Letta Code's App Server records are untyped JSON */
import { listMemory } from "./memoryApi";
import { lettaCodeOwnSizes } from "./usageLog";
import { compactPointOfWindow, RESERVE } from "./autoCompactRules";

/*
 * How full an agent's context is, for Agents Events & Debug:
 *  - the window: what the App Server says for the agent (the definition's contextWindowLimit when it sets one, else the model's);
 *  - the Auto Compact point: Letta Code compacts when a request would leave less than its reserve (16,384 tokens, 20 % of a small
 *    window) of the window, so the point is the window minus that reserve (autoCompactRules.ts);
 *  - the newborn context: what a request carries before any conversation (the floor under the Auto Compact point), rebuilt
 *    from its parts at 4 characters a token: Letta Code's system prompt, the memory files, the skills list (ours and Letta
 *    Code's own) and the tool definitions. Letta Code's own skills and tools show only in a real request: the key-proxy's usage
 *    log keeps their sizes (usageLog.ts), else the sizes measured on Letta Code 0.34 are used.
 */
export const LETTA_CODE_RESERVE = RESERVE;
const CHARS_PER_TOKEN = 4;
const tok = (chars: number) => Math.round(chars / CHARS_PER_TOKEN);

export const contextWindowOf = (a: any): number | null => {
  const w = Number(a?.model_settings?.context_window_limit ?? a?.llm_config?.context_window ?? a?.context_window_limit);
  return Number.isFinite(w) && w > 0 ? w : null;
};

/** Where Letta Code compacts the agent's conversation (tokens), or null when its window is not known (Auto Compact sets the window: autoCompact.ts). */
export const compactPointOf = (a: any): number | null => {
  const w = contextWindowOf(a);
  return w ? compactPointOfWindow(w) : null;
};

export type NewbornParts = { system: number; memory: number; skills: number; tools: number };
export type Newborn = { tokens: number; parts: NewbornParts; at: number };

/** Characters of the memory part and of our skills list, the way Letta Code compiles them into the prompt. */
export function memoryAndSkillsChars(files: { relative_path: string; description?: string | null; content?: string }[]): { memory: number; skills: number } {
  let memory = 0, skills = "<available_skills>\n</available_skills>".length;
  for (const f of files) {
    const p = f.relative_path;
    if (p.startsWith("skills/")) { if (/^skills\/[^/]+\/SKILL\.md$/.test(p)) skills += `- \`${p.split("/")[1]}\`: ${f.description ?? ""}\n`.length; continue; }
    if (p === "MEMORY.md") { memory += `<memory>\n${f.content ?? ""}\n</memory>\n\n`.length; continue; }
    const name = p.replace(/\.md$/, "");
    memory += `<${name}>\n<description>${f.description ?? ""}</description>\n${f.content ?? ""}\n</${name}>\n\n`.length;
  }
  return { memory, skills };
}

const TTL_MS = 5 * 60_000;
const G = globalThis as any;
const cache: Map<string, Newborn> = (G.__lcNewborn ??= new Map());
const building: Map<string, Promise<Newborn | null>> = (G.__lcNewbornBuilding ??= new Map());

/** The agent's newborn context (kept five minutes; forgetNewborn() drops it after a memory or skill change). */
export function newbornOf(key: string, agent: any): Promise<Newborn | null> {
  const c = cache.get(key);
  if (c && Date.now() - c.at < TTL_MS) return Promise.resolve(c);
  if (!agent?.id) return Promise.resolve(c ?? null);
  let p = building.get(key);
  if (!p) {
    p = (async () => {
      try {
        const { memory, skills } = memoryAndSkillsChars(await listMemory(agent.id));
        const own = lettaCodeOwnSizes();
        const chars = { system: String(agent.system ?? "").length, memory, skills: skills + own.skills, tools: own.tools };
        const nb: Newborn = { tokens: tok(chars.system + chars.memory + chars.skills + chars.tools), parts: { system: tok(chars.system), memory: tok(chars.memory), skills: tok(chars.skills), tools: tok(chars.tools) }, at: Date.now() };
        cache.set(key, nb);
        return nb;
      } catch { return c ?? null; }
    })().finally(() => building.delete(key));
    building.set(key, p);
  }
  return p;
}

export const forgetNewborn = (key: string) => { cache.delete(key); };
