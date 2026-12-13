import { agentDetail } from '../../../../src/services/letta-code/agentInfo';

/** GET /api/agents-lc/<agent>: the agent's page (its memory files and skills with their text, and the memory's history). */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: Promise<{ agentId: string }> }) {
  const { agentId } = await params;
  try {
    const detail = await agentDetail(agentId);
    return detail ? Response.json(detail) : Response.json({ error: `The agent '${agentId}' does not exist.` }, { status: 404 });
  } catch (e) {
    return Response.json({ error: `The agents' server is not reachable: ${(e as Error)?.message || e}` }, { status: 502 });
  }
}
