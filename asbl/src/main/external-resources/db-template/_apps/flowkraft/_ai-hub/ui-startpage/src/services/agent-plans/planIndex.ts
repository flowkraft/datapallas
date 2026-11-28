import { promises as fs } from "node:fs";
import { join } from "node:path";
import { listAgentDefs } from "../../agents-lc/registry";
import { PLAN_MAX_BYTES, PLAN_SKIP, planInfo } from "../../../lib/agent-board/boardFormat";
import { planTodos, planWords, type PlanRef, type PlanTodo } from "../../../lib/agent-board/boardLinks";
import { AGENTS_HQ, agentsHqDir } from "../agent-board/boardReader";

/*
 * The plans (the plan-writing skill's format: a "# " title, "## TODOs" and at least one "- [ ]" / "- [x]" line), found in agents-headquarter:
 * the shared lobby first, then each agent's office in the team's order (as the agents' lint, scripts-lc/board-org-lint.ts, finds them, so a
 * card's plan tag means the same to both). Never entered: _archived and _drafts (the user keeps plans out
 * of the screens there), dot folders, node_modules, .git; never followed: links; only .md files are read. A plan's path is the agents' own
 * (/agents-hq/shared-lobby/plans/plan-….md). The agent in charge: the office's agent; in the lobby the agent named in the file name
 * (plan-…-hephaestus.md), else Athena. The Kanban cards' plan tags are resolved against these (lib/agent-board/boardLinks.ts).
 */
const SCAN_TTL_MS = 15000;
type Parsed = { mtimeMs: number; size: number; plan: { title: string } | undefined; todos: PlanTodo[] };
const G = globalThis as unknown as { __hubPlanParsed?: Map<string, Parsed>; __hubPlanScan?: { at: number; rows: Promise<PlanRef[]> } };
const parsed = (G.__hubPlanParsed ??= new Map());

async function walk(dir: string, rel: string, out: string[], depth: number): Promise<void> {
  if (depth > 20) return;
  const ents = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const e of ents.sort((a, b) => a.name.localeCompare(b.name))) {
    if (e.name.startsWith(".") || PLAN_SKIP.has(e.name)) continue;
    const r = `${rel}/${e.name}`;
    if (e.isDirectory()) await walk(join(dir, e.name), r, out, depth + 1); // a link is neither a directory nor a file here: never followed
    else if (e.isFile() && e.name.toLowerCase().endsWith(".md")) out.push(r);
  }
}

/** The agent in charge of a plan found at `rel` (below agents-headquarter). */
export function writerOf(rel: string): string {
  const office = /^office-([a-z0-9-]+)\//.exec(rel)?.[1];
  if (office) return office;
  const base = (rel.split("/").pop() ?? "").toLowerCase();
  return listAgentDefs().map((a) => a.key).find((k) => new RegExp(`(^|[-_.])${k}(?=[-_.])`).test(base)) ?? "athena";
}

async function scanNow(): Promise<PlanRef[]> {
  const hq = agentsHqDir();
  if (!hq) return [];
  const files: string[] = [];
  for (const top of ["shared-lobby", ...listAgentDefs().map((a) => `office-${a.key}`)]) {
    const st = await fs.lstat(join(hq, top)).catch(() => undefined);
    if (st?.isDirectory()) await walk(join(hq, top), top, files, 0); // an office that is a link is not entered either
  }
  const rows: PlanRef[] = [];
  for (const rel of files) {
    const file = join(hq, rel);
    const st = await fs.stat(file).catch(() => undefined);
    if (!st || st.size > PLAN_MAX_BYTES) continue;
    let c = parsed.get(rel);
    if (!c || c.mtimeMs !== st.mtimeMs || c.size !== st.size) {
      const text = await fs.readFile(file, "utf8").catch(() => undefined);
      if (text === undefined) continue;
      const plan = planInfo(text);
      parsed.set(rel, (c = { mtimeMs: st.mtimeMs, size: st.size, plan, todos: plan ? planTodos(text) : [] }));
    }
    if (c.plan) { const path = `${AGENTS_HQ}/${rel}`; rows.push({ path, title: c.plan.title, writer: writerOf(rel), words: planWords(path), todos: c.todos }); }
  }
  return rows;
}

/** Forgets the last scan: the next planIndex() reads the folders again (after the hub saved a plan). */
export const forgetPlanScan = () => { G.__hubPlanScan = undefined; };

/** The listed plans with their TODOs (a scan is reused 15 s: a plan written meanwhile shows on the next one). */
export function planIndex(): Promise<PlanRef[]> {
  const s = G.__hubPlanScan;
  if (s && Date.now() - s.at < SCAN_TTL_MS) return s.rows;
  const rows = scanNow();
  G.__hubPlanScan = { at: Date.now(), rows };
  rows.catch(() => { G.__hubPlanScan = undefined; });
  return rows;
}
