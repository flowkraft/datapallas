import type { NextRequest } from 'next/server';
import { handleChatCompletions } from '../../../../../../../src/services/letta-code/openaiHandler';

/**
 * POST /api/openai-lc/<agent>/v1/chat/completions: the agent's OpenAI-compatible chat endpoint on Letta Code
 * (src/services/letta-code/openaiHandler.ts). The known URL /api/openai/<agent>/v1/... points here when the hub switches over.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest, { params }: { params: Promise<{ agentId: string }> }) {
  const { agentId } = await params;
  try {
    return await handleChatCompletions(request, agentId);
  } catch (e) {
    console.error('[openai] unexpected error:', (e as Error)?.message || e);
    return Response.json({ error: { message: 'Internal error.', type: 'server_error', param: null, code: null } }, { status: 500 });
  }
}
