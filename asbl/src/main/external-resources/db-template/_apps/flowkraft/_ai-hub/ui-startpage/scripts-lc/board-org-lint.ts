/**
 * Checks the agents' Kanban boards (skill kanban-board), with the same parser as the AI Hub's screens (lib/agent-board/boardFormat.ts). Read only.
 * The agents run it in their container with node as it is (no build, no tsx; --no-warnings hides node's note that it guessed the module type):
 *   node --no-warnings /datapallas/_apps/flowkraft/_ai-hub/ui-startpage/scripts-lc/board-org-lint.ts     every board
 *   node .../board-org-lint.ts <agent>          only that agent's board (athena, hephaestus, hermes or apollo): an agent checks its own this way
 *   node .../board-org-lint.ts --quiet          only the boards that have findings
 *   node .../board-org-lint.ts --json           { ok, problems, boards: [{ agent, path, found, problems: [text] }] }
 *   node .../board-org-lint.ts --tags <plan.md> the tag of each TODO of that plan, to put on the heading of a card about it (nothing is checked)
 * The boards are /agents-hq/office-<agent>/org-mode/kanban/board-<agent>.org ($AGENTS_HQ_DIR in place of /agents-hq). Exit code 1 when there
 * is a finding. Besides the format, the plan links: each `plan_..._todo_...` tag on a card's heading must name one TODO of one listed plan
 * (a .md plan in the shared lobby or an office, not in _archived / _drafts), as the hub resolves it (lib/agent-board/boardLinks.ts).
 */
import fs from "node:fs";
import path from "node:path";
// node runs this file directly, so the imports name their .ts files; the hub never imports this file
// @ts-expect-error -- an import with its .ts extension (node runs it as it is)
import { BOARD_AGENTS, PLAN_MAX_BYTES, PLAN_SKIP, boardPath, parseBoard, planInfo } from "../lib/agent-board/boardFormat.ts";
// @ts-expect-error -- an import with its .ts extension (node runs it as it is)
import { isPlanTag, planTodos, planWords, resolveTag, todoTag, type PlanRef } from "../lib/agent-board/boardLinks.ts";

type Result = { agent: string; path: string; found: boolean; problems: string[] };

const args = process.argv.slice(2);
const AGENTS_HQ = "/agents-hq";
const HQ = process.env.AGENTS_HQ_DIR || AGENTS_HQ;
const shownPath = (file: string) => (file.startsWith(`${HQ}/`) ? `${AGENTS_HQ}/${file.slice(HQ.length + 1)}` : file);

/** The plans the hub lists for the links (src/services/agent-plans/planIndex.ts): the shared lobby, then every office; by the agents' path. */
function listedPlans(): PlanRef[] {
  const out: PlanRef[] = [];
  const walk = (dir: string, depth: number) => {
    if (depth > 20) return;
    let ents: fs.Dirent[] = [];
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents.sort((a, b) => a.name.localeCompare(b.name))) {
      if (e.name.startsWith(".") || PLAN_SKIP.has(e.name)) continue;
      const f = path.join(dir, e.name);
      if (e.isDirectory()) { walk(f, depth + 1); continue; }
      if (!e.isFile() || !e.name.toLowerCase().endsWith(".md") || fs.statSync(f).size > PLAN_MAX_BYTES) continue;
      const text = fs.readFileSync(f, "utf8");
      const info = planInfo(text);
      if (!info) continue;
      const p = shownPath(f);
      out.push({ path: p, title: info.title, words: planWords(p), todos: planTodos(text) });
    }
  };
  let tops: string[] = [];
  try { tops = fs.readdirSync(HQ).filter((n) => n.startsWith("office-")).sort(); } catch { /* no headquarter: no plans */ }
  for (const top of ["shared-lobby", ...tops]) walk(path.join(HQ, top), 0);
  return out;
}

/** --tags <plan.md>: each TODO of the plan with its tag. */
function printTags(want: string) {
  const plans = listedPlans();
  const plan = plans.find((p) => p.path === want || p.path === shownPath(path.resolve(want)));
  if (!plan) { console.error(`board-org-lint: ${want} is not a listed plan (a plan in _archived or _drafts, or a file without "## TODOs", links no card)`); process.exit(2); }
  console.log(`${plan.path}  (${plan.title})`);
  for (const t of plan.todos) console.log(`  TODO ${t.n} ${t.done ? "[x]" : "[ ]"} :${todoTag(plans, plan, t.n) ?? "(no words: it cannot be linked)"}:   ${t.text.slice(0, 70)}`);
  console.log("A card about a TODO gets its tag at the end of its heading: ** <title> [#A] :<tag>: (several tags: :<tag1>:<tag2>:).");
  process.exit(0);
}

const tagsAt = args.indexOf("--tags");
if (tagsAt >= 0) printTags(args[tagsAt + 1] ?? "");
const only = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--tags");
if (only && !BOARD_AGENTS.includes(only)) { console.error(`board-org-lint: "${only}" keeps no board (the boards are: ${BOARD_AGENTS.join(", ")})`); process.exit(2); }
let plans: PlanRef[] | undefined;
/** A card's plan tags that name no TODO of a listed plan, or several. */
function badTags(b: ReturnType<typeof parseBoard>): string[] {
  const out: string[] = [];
  for (const c of [...b.todo, ...b.doing, ...b.done]) {
    for (const tag of (c.tags ?? []).filter(isPlanTag)) {
      const r = resolveTag((plans ??= listedPlans()), tag);
      if ("problem" in r) out.push(`Card "${c.title}": the tag :${tag}: links no TODO: ${r.problem}. board-org-lint.ts --tags <plan.md> prints the tag of each TODO`);
    }
  }
  return out;
}
const boards: Result[] = BOARD_AGENTS.filter((a: string) => !only || a === only).map((agent: string) => {
  const file = boardPath(HQ, agent);
  const shown = shownPath(file);
  if (!fs.existsSync(file)) return { agent, path: shown, found: false, problems: ["The file is not there: the board has not been made yet"] };
  try { const b = parseBoard(fs.readFileSync(file, "utf8")); return { agent, path: shown, found: true, problems: [...b.problems, ...badTags(b)] }; }
  catch (e) { return { agent, path: shown, found: true, problems: [`The file cannot be read: ${e instanceof Error ? e.message : e}`] }; }
});
const total = boards.reduce((n, b) => n + b.problems.length, 0);
if (args.includes("--json")) console.log(JSON.stringify({ ok: total === 0, problems: total, boards }, null, 2));
else {
  const quiet = args.includes("--quiet");
  for (const b of boards) {
    if (quiet && !b.problems.length) continue;
    console.log(b.path + (b.problems.length ? "" : "  OK"));
    for (const p of b.problems) console.log(`  - ${p}`);
  }
  const bad = boards.filter((b) => b.problems.length).length;
  const what = boards.length === 1 ? "the board" : `${boards.length} boards`;
  console.log(total ? `${total} finding${total === 1 ? "" : "s"} in ${bad} of ${boards.length} board${boards.length === 1 ? "" : "s"}.` : `OK: ${what}, no findings.`);
}
process.exit(total ? 1 : 0);
