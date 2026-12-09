import { NextRequest } from 'next/server';
import { chat2dbHeaders, refuseUnlessDatabase } from '@/lib/chat2db-access';
import { errorAnswer, messageOf } from '@/lib/error-answer';

const CHAT2DB_URL = process.env.CHAT2DB_URL || 'http://datapallas-agora-chat2db:8888';

/**
 * POST /api/chat2db/connect — Connect to a database.
 * Body: { connectionId: string }. Anything else in it is ignored. Chat2DB is sent only the id, once DataPallas let
 * this caller use the connection (lib/chat2db-access.ts): what the connection is, and its tables, Chat2DB asks
 * DataPallas itself, and DataPallas runs its queries. A failure answers {error, message}.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    // Required, and required to be real: the check below is about a named connection.
    const connectionId = typeof body?.connectionId === 'string' ? body.connectionId.trim() : '';
    if (!connectionId) {
      return errorAnswer(400, 'Name the connection: connectionId is missing.');
    }

    const refusal = await refuseUnlessDatabase(request, connectionId);
    if (refusal) return refusal;

    const res = await fetch(`${CHAT2DB_URL}/api/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...chat2dbHeaders() },
      body: JSON.stringify({ connectionId }),
    });

    const answer = await res.json().catch(() => null);
    if (!res.ok) {
      return errorAnswer(res.status, typeof answer?.message === 'string' ? answer.message : `Chat2DB answered ${res.status}`);
    }
    return Response.json(answer);
  } catch (e) {
    return errorAnswer(502, `Chat2DB could not be reached: ${messageOf(e)}`);
  }
}
