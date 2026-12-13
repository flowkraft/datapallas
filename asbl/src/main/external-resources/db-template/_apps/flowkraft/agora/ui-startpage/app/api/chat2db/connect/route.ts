import { NextRequest } from 'next/server';
import { refuseUnlessDatabase } from '@/lib/chat2db-access';
import { errorAnswer, messageOf } from '@/lib/error-answer';

/**
 * POST /api/chat2db/connect — Connect to a database on /chat2db.
 * Body: { connectionId: string }. Anything else in it is ignored. Only DataPallas is asked, as /chat2mnemo's Connect does: may this
 * caller use the connection, and is it a database (lib/chat2db-access.ts). The Chat2DB service is not needed: it is set up after the
 * Agora, with the agents, so on a first start it may not answer yet, and Connect works all the same. Chat2DB connects the database
 * when Athena is first asked about it (POST /api/chat2db). Answers {connected, connectionId}; a refusal answers {error, message}.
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
    return Response.json({ connected: true, connectionId });
  } catch (e) {
    return errorAnswer(400, `The request could not be read: ${messageOf(e)}`);
  }
}
