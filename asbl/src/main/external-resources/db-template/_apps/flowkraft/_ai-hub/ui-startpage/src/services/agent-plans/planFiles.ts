import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import { join } from "node:path";
import { getConfig, setConfig } from "../../../lib/db";
import { listAgentDefs } from "../../agents-lc/registry";
import { PLAN_MAX_BYTES, PLAN_SKIP, planInfo } from "../../../lib/agent-board/boardFormat";
import { planTodos } from "../../../lib/agent-board/boardLinks";
import { AGENTS_HQ, agentsHqDir } from "../agent-board/boardReader";
import { forgetPlanScan, planIndex, writerOf } from "./planIndex";
import type { PlanFile, PlanRow } from "../../../lib/hub-window/planView";

/*
 * The plans' files for the AI Hub window's Plans tab and the Plans view of /agents (GET /api/agent-plans, /api/agent-plans/file). Which files
 * are plans is planIndex.ts's rule: the shared lobby first, then each agent's office in the team's order, never _archived, _drafts, dot
 * folders or links. A plan is named by its path as the agents see it (/agents-hq/shared-lobby/plans/plan-….md). Read, and saved as the user
 * edited it: only a listed kind of file (a .md plan in the lobby or an office, still a plan after the edit), only over the version the user
 * opened (else 409: an agent changed it meanwhile), written in place so its owner and rights stay the agent's. No plan is made, moved or
 * deleted here. The plan the user worked on last (opened, picked, saved) is remembered: the Plans tab opens on it.
 */
export const LOBBY = "shared-lobby";
const LAST_KEY = "agentPlans.lastWorked";

export type { PlanFile, PlanRow };
type Fail = { ok: false; status: number; error: string };

export const versionOf = (text: string) => createHash("sha1").update(text).digest("hex");
const officeAgent = (top: string) => (top.startsWith("office-") ? top.slice(7) : undefined);

/** The path below agents-headquarter of a plan path the agents' way (/agents-hq/…), or null when it could name no plan: not below the lobby or
 * an office of the team, a "..", a dot or skipped folder, not a .md file. */
export function planRel(path: unknown): string | null {
  if (typeof path !== "string" || path.length > 1000 || !path.startsWith(`${AGENTS_HQ}/`)) return null;
  const rel = path.slice(AGENTS_HQ.length + 1), parts = rel.split("/");
  if (parts.length < 2 || !/\.md$/i.test(rel)) return null;
  if (parts.some((p) => !p || p.startsWith(".") || PLAN_SKIP.has(p) || /[\\\0]/.test(p))) return null;
  const top = parts[0];
  return top === LOBBY || listAgentDefs().some((a) => `office-${a.key}` === top) ? rel : null;
}

/** Every listed plan, the lobby's first, then each office's. */
export async function listPlans(hq = agentsHqDir()): Promise<PlanRow[]> {
  if (!hq) return [];
  const refs = await planIndex();
  const rows: PlanRow[] = [];
  for (const r of refs) {
    const rel = r.path.slice(AGENTS_HQ.length + 1), top = rel.split("/")[0];
    const st = await fs.stat(join(hq, rel)).catch(() => undefined);
    if (!st) continue;
    rows.push({ path: r.path, shown: rel, group: top, ...(officeAgent(top) ? { agent: officeAgent(top) } : {}), writer: r.writer ?? writerOf(rel), title: r.title,
      done: r.todos.filter((t) => t.done).length, total: r.todos.length, modified: st.mtimeMs });
  }
  return rows;
}

/** One plan's file: its text and version (what a save must name), or why not. */
export async function readPlan(path: unknown, hq = agentsHqDir()): Promise<({ ok: true } & PlanFile) | Fail> {
  const rel = planRel(path);
  if (!rel) return { ok: false, status: 400, error: "That is not a plan's path (a .md file in the shared lobby or an agent's office, /agents-hq/…)." };
  if (!hq) return { ok: false, status: 404, error: "The agents' headquarters is not there." };
  const file = join(hq, rel);
  try {
    const [real, base] = await Promise.all([fs.realpath(file), fs.realpath(hq)]);
    if (real !== join(base, rel)) return { ok: false, status: 400, error: "That plan is reached through a link: it is not listed." };
    const st = await fs.stat(real);
    if (!st.isFile()) return { ok: false, status: 404, error: "The plan is not there any more." };
    if (st.size > PLAN_MAX_BYTES) return { ok: false, status: 413, error: "The file is too big to be a plan." };
    const text = await fs.readFile(real, "utf8"), info = planInfo(text);
    if (!info) return { ok: false, status: 404, error: "This file is not a plan (a \"# \" title, \"## TODOs\" and at least one \"- [ ]\" line)." };
    const top = rel.split("/")[0], todos = planTodos(text);
    return {
      ok: true, path: `${AGENTS_HQ}/${rel}`, shown: rel, group: top, ...(officeAgent(top) ? { agent: officeAgent(top) } : {}), writer: writerOf(rel), title: info.title,
      done: todos.filter((t) => t.done).length, total: todos.length, modified: st.mtimeMs, text, version: versionOf(text),
    };
  } catch (e) {
    return (e as NodeJS.ErrnoException)?.code === "ENOENT" ? { ok: false, status: 404, error: "The plan is not there any more." } : { ok: false, status: 503, error: `The plan could not be read: ${(e as Error).message}` };
  }
}

/** Saves the user's text over the plan, when the plan is still the version the user opened; the text must still be a plan. */
export async function savePlan(path: unknown, text: unknown, version: unknown, hq = agentsHqDir()): Promise<({ ok: true } & PlanFile) | Fail> {
  if (typeof text !== "string" || !text.trim()) return { ok: false, status: 400, error: "The plan cannot be empty." };
  if (Buffer.byteLength(text, "utf8") > PLAN_MAX_BYTES) return { ok: false, status: 413, error: "The plan is too long." };
  if (typeof version !== "string" || !version) return { ok: false, status: 400, error: "version is missing" };
  if (!planInfo(text)) return { ok: false, status: 400, error: "Not saved: the text would not be a plan any more (a \"# \" title, \"## TODOs\" and at least one \"- [ ]\" line)." };
  const now = await readPlan(path, hq);
  if (!now.ok) return now;
  if (now.version !== version) return { ok: false, status: 409, error: "The plan changed since it was opened (an agent may have ticked a TODO): not saved. Copy your text, show the plan again and redo the change." };
  try {
    if (text !== now.text) await fs.writeFile(join(hq!, now.shown), text, "utf8"); // in place: the file stays the agent's
  } catch (e) {
    return { ok: false, status: 503, error: `The plan could not be saved: ${(e as Error).message}` };
  }
  forgetPlanScan();
  return readPlan(path, hq);
}

/** The plan the user worked on last, if it is still a plan's path. */
export function lastWorked(): string | undefined {
  try { const p = getConfig(LAST_KEY); return p && planRel(p) ? p : undefined; } catch { return undefined; }
}
/** The user worked on this plan (opened it, picked it, saved it): the Plans tab opens on it next time. */
export function rememberWorked(path: unknown): boolean {
  if (!planRel(path)) return false;
  try { setConfig(LAST_KEY, path as string, "The plan the user worked on last (the AI Hub window's Plans tab opens on it)"); return true; } catch { return false; }
}
