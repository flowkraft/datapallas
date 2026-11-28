import type { NextRequest } from 'next/server';
import { agentOfUrl, bodyOf, fail } from '../../../../../src/services/letta-code/debugRoutes';
import { contextMessagesPage } from '../../../../../src/services/letta-code/debugView';
import { forgetTranscriptFacts } from '../../../../../src/services/letta-code/events';
import { HistoryEditError, removeStoredMessage } from '../../../../../src/services/letta-code/historyEdit';
import { withAgentTurn } from '../../../../../src/services/letta-code/queue';

/**
 * GET /api/agents-debug/<agent>/messages?q=&page=&pageSize=: one page of the messages in the agent's context, newest first.
 * POST {remove: <message id>}: removes that stored message for good (its reasoning and reply, and the results of its tool calls),
 * in the agent's queue; a copy of the history is kept first.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type P = { params: Promise<{ agentId: string }> };

export async function GET(request: NextRequest, { params }: P) {
  const k = await agentOfUrl((await params).agentId);
  if (k instanceof Response) return k;
  const q = request.nextUrl.searchParams;
  try { return Response.json(await contextMessagesPage(k.a.id, { q: q.get('q') ?? '', page: Number(q.get('page')) || 1, pageSize: Number(q.get('pageSize')) || 5 })); }
  catch (e) { return fail(e); }
}

export async function POST(request: Request, { params }: P) {
  const k = await agentOfUrl((await params).agentId);
  if (k instanceof Response) return k;
  const id = String((await bodyOf(request)).remove || '').slice(0, 120);
  if (!id) return Response.json({ error: 'Which message?' }, { status: 400 });
  try {
    const removed = await withAgentTurn(k.def.key, 'system', () => removeStoredMessage(k.a.id, id), { label: 'removing a message' });
    forgetTranscriptFacts();
    return Response.json({ removed });
  } catch (e) { return fail(e, e instanceof HistoryEditError ? 400 : 502); }
}
