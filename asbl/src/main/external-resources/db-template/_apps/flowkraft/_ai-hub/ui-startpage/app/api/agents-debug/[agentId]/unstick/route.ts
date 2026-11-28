import { agentOfUrl, fail } from '../../../../../src/services/letta-code/debugRoutes';
import { releaseStuckRun } from '../../../../../src/services/letta-code/conversations';
import { forgetTruth, truthNow, workingAgents } from '../../../../../src/services/letta-code/live';

/**
 * POST /api/agents-debug/<agent>/unstick: Clear stuck run. The run Letta Code still counts as active for this agent is aborted
 * (other agents are never touched); 3 s later the agent's state is asked again. Still stuck: { stuck: true } with the agents that
 * work, so the page can offer Restart Letta Code.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(_request: Request, { params }: { params: Promise<{ agentId: string }> }) {
  const k = await agentOfUrl((await params).agentId);
  if (k instanceof Response) return k;
  try {
    await releaseStuckRun({ id: k.a.id, def: k.def });
    await new Promise((r) => setTimeout(r, 3000));
    forgetTruth();
    const t = (await truthNow(0))[k.def.key];
    const stuck = t?.state === 'stuck';
    return Response.json({ stuck, state: t?.state ?? 'unknown', why: t?.why ?? null, working: stuck ? await workingAgents(k.def.key) : [] });
  } catch (e) { return fail(e); }
}
