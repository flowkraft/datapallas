import { kanbanBoardsOn, readBoards } from '../../../src/services/agent-board/boardReader';
import { planIndex } from '../../../src/services/agent-plans/planIndex';
import { linkCards, todoTag } from '../../../lib/agent-board/boardLinks';

/**
 * GET /api/agent-boards -> { boards: { <agent>: { todo: [Card], doing, done, updatedAt, problems } }, missing: [agent] }
 * Each card has `plans`: the plans' TODOs its plan tags name, and `badTags`: those that name none (lib/agent-board/boardLinks.ts); a plan that
 * cannot be read just is not there. `?plan=<path>` adds `todoTags`: the tag a card writes for each TODO of that plan, TODO 1 first (null for a
 * TODO without words), or null when the plan is not listed. 404 while the switch AGENTS_KANBAN_BOARDS is off.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  if (!kanbanBoardsOn()) return Response.json({ error: 'The Kanban boards are switched off (AGENTS_KANBAN_BOARDS).' }, { status: 404 });
  const out = readBoards();
  const plans = await planIndex().catch(() => []);
  linkCards(out.boards, plans);
  const want = new URL(req.url).searchParams.get('plan');
  const headers = { 'Cache-Control': 'no-store' };
  if (want === null) return Response.json(out, { headers });
  const plan = plans.find((p) => p.path === want);
  return Response.json({ ...out, todoTags: plan ? plan.todos.map((t) => todoTag(plans, plan, t.n) ?? null) : null }, { headers });
}
