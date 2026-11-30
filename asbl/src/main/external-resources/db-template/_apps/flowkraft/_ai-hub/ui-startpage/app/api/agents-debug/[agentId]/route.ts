import { agentDebug } from '../../../../src/services/letta-code/debugView';
import { fail } from '../../../../src/services/letta-code/debugRoutes';

/** GET /api/agents-debug/<agent>: the Debug tab of the agent's page (model, thinking, context and its map, sources, compactions, right now, tool calls). */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: Promise<{ agentId: string }> }) {
  const { agentId } = await params;
  try {
    const d = await agentDebug(agentId);
    return d ? Response.json(d) : Response.json({ error: `There is no agent "${agentId.slice(0, 40)}".` }, { status: 404 });
  } catch (e) { return fail(e); }
}
