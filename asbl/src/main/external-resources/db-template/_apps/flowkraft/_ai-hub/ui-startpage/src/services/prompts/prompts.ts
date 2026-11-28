import { promises as fs, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createHash } from "node:crypto";
import { listShownAgentDefs } from "../../agents-lc/registry";
import { agentsHqDir, AGENTS_HQ } from "../agent-board/boardReader";
import { agentsLcDir } from "../letta-code/seeds";
import { jsonError } from "../../../lib/prompts/jsonPaint";

/*
 * The prompts live in JSON files in agents-headquarter: one per agent, one for everyone.
 *   office-<agent>/prompts/prompts-<agent>.json        the agent's own (it changes it when the user asks: skill my-prompts)
 *   shared-lobby/prompts/prompts-everyone.json         every agent's (the agents read it, only the user changes it, in the Prompts tab)
 * The shown agents only (dormant Pythia has none). A file that is missing is written from its starter (src/agents-lc/<agent>/prompts/,
 * src/agents-lc/_shared/prompts/) the first time it is read; one that is there is never written over, so an upgrade keeps the user's own.
 * The backend's /api/system/ai-prompts reads the same files for the AI Copilot (AiPromptController.java).
 *
 * {
 *   "prompts": {
 *     "explore-my-data": { "title": "Explore My Data", "area": "Exploring data", "description": "...", "tags": ["data"], "text": ["Athena, ...", "..."] }
 *   }
 * }
 * A prompt's text is a list of lines (a JSON string cannot hold a line break without writing \n), joined with line breaks when it is used.
 * Optional: `area` (one area of work; none = General), `description` (one line under the title), `tags` (words to filter by).
 */
export const EVERYONE = "everyone";
export type Prompt = { title: string; text: string[]; area?: string; description?: string; tags?: string[] };
export type OwnedPrompt = Prompt & { id: string; owner: string };
export type PromptFile = { owner: string; path: string; error?: string };

export const owners = () => [EVERYONE, ...listShownAgentDefs().map((a) => a.key)];
const inHq = (owner: string) => (owner === EVERYONE ? join("shared-lobby", "prompts", "prompts-everyone.json") : join(`office-${owner}`, "prompts", `prompts-${owner}.json`));
/** The file as the agents know it (their /agents-hq path). */
export const shownPath = (owner: string) => `${AGENTS_HQ}/${inHq(owner).split("\\").join("/")}`;
function fileOf(owner: string): string {
  const hq = agentsHqDir();
  if (!hq) throw new Error("the agents' offices (agents-headquarter) are not there");
  return join(hq, inHq(owner));
}
export const starterOf = (owner: string) => join(agentsLcDir(), owner === EVERYONE ? "_shared" : owner, "prompts", `prompts-${owner}.json`);
const versionOf = (text: string | null) => (text === null ? "" : createHash("sha1").update(text).digest("hex").slice(0, 16));
export const EMPTY_FILE = '{\n  "prompts": {}\n}\n';

/** The starter file written where the file is missing (never over one: "wx" fails when it is there). */
export function ensureStarter(owner: string): void {
  const file = fileOf(owner), starter = starterOf(owner);
  if (existsSync(file) || !existsSync(starter)) return;
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, readFileSync(starter, "utf8"), { encoding: "utf8", flag: "wx" });
  } catch (e) { if ((e as NodeJS.ErrnoException).code !== "EEXIST") console.warn(`[prompts] could not write ${shownPath(owner)}: ${(e as Error).message}`); }
}

async function read(owner: string): Promise<string | null> {
  ensureStarter(owner);
  try { return await fs.readFile(fileOf(owner), "utf8"); } catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return null; throw e; }
}

/** The prompts of one file, and what is wrong in it (a prompt with an error is left out, the others stay). */
export function check(text: string): { prompts: Record<string, Prompt>; errors: string[] } {
  let d: unknown;
  try { d = JSON.parse(text); } catch (e) {
    const bad = jsonError(text);
    return { prompts: {}, errors: [`Not valid JSON${bad?.line ? ` at line ${bad.line}` : ""}: ${bad?.message ?? String((e as Error).message)}`] };
  }
  const root = d as { prompts?: unknown } | null;
  if (!root || typeof root !== "object" || Array.isArray(root) || !root.prompts || typeof root.prompts !== "object" || Array.isArray(root.prompts)) return { prompts: {}, errors: ['The file must be { "prompts": { ... } }.'] };
  const prompts: Record<string, Prompt> = {}, errors: string[] = [];
  for (const [id, raw] of Object.entries(root.prompts as Record<string, unknown>)) {
    const bad: string[] = [];
    if (!/^[a-z0-9-]{1,40}$/.test(id)) bad.push(`The id "${id}" must be 1 to 40 characters: a-z, 0-9 and dashes.`);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) { errors.push(`"${id}" must be an object.`); continue; }
    const p = raw as Record<string, unknown>;
    if (typeof p.title !== "string" || !p.title.trim()) bad.push(`"${id}.title" must be text.`);
    if (!Array.isArray(p.text) || !p.text.every((l: unknown) => typeof l === "string")) bad.push(`"${id}.text" must be a list of lines (texts).`);
    else if (p.text.join("\n").length > 20000) bad.push(`"${id}.text" is too long (20000 characters at most).`);
    if (p.area !== undefined && (typeof p.area !== "string" || !p.area.trim() || p.area.length > 60)) bad.push(`"${id}.area" must be a short text (60 characters at most).`);
    if (p.description !== undefined && (typeof p.description !== "string" || p.description.length > 300)) bad.push(`"${id}.description" must be text (300 characters at most).`);
    if (p.tags !== undefined && (!Array.isArray(p.tags) || !p.tags.every((t: unknown) => typeof t === "string" && !!t.trim() && t.length <= 40))) bad.push(`"${id}.tags" must be a list of short words.`);
    if (bad.length) { errors.push(...bad); continue; }
    prompts[id] = {
      title: p.title as string, text: p.text as string[],
      ...(p.area !== undefined && { area: p.area as string }), ...(p.description !== undefined && { description: p.description as string }), ...(p.tags !== undefined && { tags: p.tags as string[] }),
    };
  }
  return { prompts, errors };
}

/** Every prompt of every file, and every file (with what is wrong in it). */
export async function loadAll(): Promise<{ prompts: OwnedPrompt[]; files: PromptFile[] }> {
  const prompts: OwnedPrompt[] = [], files: PromptFile[] = [];
  for (const owner of owners()) {
    const file: PromptFile = { owner, path: shownPath(owner) };
    files.push(file);
    const text = await read(owner).catch((e) => { file.error = `Cannot be read: ${(e as Error).message}`; return null; });
    if (text === null) continue;
    const c = check(text);
    if (c.errors.length) file.error = c.errors.join(" ");
    for (const [id, p] of Object.entries(c.prompts)) prompts.push({ ...p, id, owner });
  }
  return { prompts, files };
}

/** One file as text, for the editor (a missing one: an empty document). `version` says which text it was, for the save. */
export async function loadFile(owner: string): Promise<{ text: string; version: string }> {
  const text = await read(owner);
  return { text: text ?? EMPTY_FILE, version: versionOf(text) };
}

/**
 * Saves one file as it is typed, errors and all (they come back in `errors`; until they are fixed, the tab says the file has them and shows
 * its good prompts), but only when it is still the `version` the editor loaded: the agent may have changed it meanwhile, then `conflict` with
 * the file as it is now. Written beside it and renamed: a reader never sees half a file.
 */
export async function saveFile(owner: string, text: string, version: string):
  Promise<{ ok: true; version: string; errors: string[] } | { ok: false; conflict: true; text: string; version: string }> {
  const now = await read(owner);
  if (versionOf(now) !== version) return { ok: false, conflict: true, text: now ?? EMPTY_FILE, version: versionOf(now) };
  const body = text.endsWith("\n") ? text : `${text}\n`, file = fileOf(owner), tmp = `${file}.${process.pid}.tmp`;
  await fs.mkdir(dirname(file), { recursive: true });
  await fs.writeFile(tmp, body, "utf8");
  await fs.rename(tmp, file);
  return { ok: true, version: versionOf(body), errors: check(body).errors };
}

/** One prompt's text (its lines joined), or null when there is no such prompt. */
export async function promptText(owner: string, id: string): Promise<string | null> {
  const text = await read(owner);
  const p = text === null ? undefined : check(text).prompts[id];
  return p ? p.text.join("\n") : null;
}
