import { NextRequest } from 'next/server';
import { connectInChat2db, refuseUnlessDatabase } from '@/lib/chat2db-access';
import { errorAnswer, messageOf } from '@/lib/error-answer';

/**
 * POST /api/chat2db/connect — Connect to a database on /chat2db.
 * Body: { connectionId: string }. Anything else in it is ignored. Chat2DB is sent only the id, once DataPallas let this caller use
 * the connection and said it is a database (lib/chat2db-access.ts): what the connection is, and its tables, Chat2DB asks DataPallas
 * itself, and DataPallas runs its queries. Answers {connected, connectionId}; a refusal answers {error, message}.
 *
 * The Chat2DB service is set up after the Agora, with the agents, so on a first start it may not answer yet: Connect succeeds all
 * the same, with DataPallas's answer, and Chat2DB connects the database itself on the first question about it (chat2db.py).
 */
export async function POST(request: NextRequest) {
  let connectionId = '';
  try {
    const body = await request.json();
    // Required, and required to be real: the check below is about a named connection.
    connectionId = typeof body?.connectionId === 'string' ? body.connectionId.trim() : '';
  } catch (e) {
    return errorAnswer(400, `The request could not be read: ${messageOf(e)}`);
  }
  if (!connectionId) {
    return errorAnswer(400, 'Name the connection: connectionId is missing.');
  }

  const refusal = await refuseUnlessDatabase(request, connectionId);
  if (refusal) return refusal;

  const connected = await connectInChat2db(connectionId);
  if (connected === 'connected' || connected === 'unreachable') return Response.json({ connected: true, connectionId });
  return connected;
}
