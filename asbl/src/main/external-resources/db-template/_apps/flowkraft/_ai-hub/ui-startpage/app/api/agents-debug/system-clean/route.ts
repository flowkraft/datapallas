import { bodyOf, fail } from '../../../../src/services/letta-code/debugRoutes';
import { CLEAN_ACTIONS, cleanAgent, type CleanAction } from '../../../../src/services/letta-code/systemClean';

/**
 * POST /api/agents-debug/system-clean {action: history | memory | helpers, agent, apply, wipe?}: one part of Clean The System for
 * one agent (the page goes agent after agent). apply=false only counts what would go.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const b = await bodyOf(request);
  const action = String(b.action || '') as CleanAction;
  if (!CLEAN_ACTIONS.includes(action)) return Response.json({ error: `The action must be ${CLEAN_ACTIONS.join(', ')}.` }, { status: 400 });
  try {
    const row = await cleanAgent(action, String(b.agent || ''), b.apply === true, b.wipe === true);
    return Response.json({ action, apply: b.apply === true, agents: [row] }, { status: row.error === 'there is no such agent' ? 404 : 200 });
  } catch (e) { return fail(e, 500); }
}
