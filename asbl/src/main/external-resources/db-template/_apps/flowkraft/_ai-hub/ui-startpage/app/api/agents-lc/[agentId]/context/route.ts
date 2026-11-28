import { agentContext } from '../../../../../src/services/letta-code/agentInfo';

/** GET /api/agents-lc/<agent>/context: the messages in the agent's context and the context's size (its debug page). */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: Promise<{ agentId: string }> }) {
  const { agentId } = await params;
  try {
    const ctx = await agentContext(agentId);
    return ctx ? Response.json(ctx) : Response.json({ error: `The agent '${agentId}' is not created yet.` }, { status: 404 });
  } catch (e) {
    return Response.json({ error: `Letta Code is not reachable: ${(e as Error)?.message || e}` }, { status: 502 });
  }
}
