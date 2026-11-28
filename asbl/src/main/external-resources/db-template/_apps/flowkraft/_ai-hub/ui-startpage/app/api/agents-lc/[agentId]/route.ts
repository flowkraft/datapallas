import type { NextRequest } from 'next/server';
import { agentDetail, agentMemoryFile } from '../../../../src/services/letta-code/agentInfo';

/** GET /api/agents-lc/<agent>: the agent's page (its memory files); with ?file=<path>, that memory file's content. */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, { params }: { params: Promise<{ agentId: string }> }) {
  const { agentId } = await params;
  const file = request.nextUrl.searchParams.get('file');
  try {
    if (file !== null) {
      const content = await agentMemoryFile(agentId, file);
      return content === null ? Response.json({ error: 'No such memory file.' }, { status: 404 }) : Response.json({ path: file, content });
    }
    const detail = await agentDetail(agentId);
    return detail ? Response.json(detail) : Response.json({ error: `The agent '${agentId}' does not exist.` }, { status: 404 });
  } catch (e) {
    return Response.json({ error: `Letta Code is not reachable: ${(e as Error)?.message || e}` }, { status: 502 });
  }
}
