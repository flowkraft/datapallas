import { NextRequest } from 'next/server';
import {
  chat2dbForgotTheDatabase, chat2dbHeaders, chat2dbUrl, connectInChat2db, firstFrameOf, refuseUnlessAllowed, usernameOf,
} from '@/lib/chat2db-access';
import { errorAnswer } from '@/lib/error-answer';
import { CHAT2DB_BEING_PREPARED } from '@/lib/chat/errors';

/**
 * POST /api/chat2db — Proxy ask requests to the Chat2DB FastAPI backend and
 * stream the reply back as Server-Sent Events.
 *
 * Athena's narrative arrives as {type:"delta"} frames as she types, then one
 * {type:"done", ...full structured result...} (sql / table / chart), or
 * {type:"error", message}. The client's abort signal is forwarded upstream so pressing
 * Stop best-effort halts Athena's turn.
 *
 * Body: { question: string, sendSchema?: boolean, connectionId?: string, images?: string[] }
 *
 * `images`: the pictures sent with the question (data: URLs); Chat2DB sends them to Athena after its prompt.
 *
 * `connectionId` is the database the question is about (empty: a product question). Chat2DB keeps
 * one per id for everybody, so the caller's right to it is checked here on every question, not only
 * at connect. The caller's username goes along so the sidecar keeps their last result ("now chart
 * that") apart from everybody else's. A failure answers {error, message}.
 *
 * While the Chat2DB service does not answer yet (it is set up after the Agora, with the agents), the question gets
 * CHAT2DB_BEING_PREPARED at once. When Chat2DB's stream begins with "not open in Chat2DB" (it was restarted, its idle
 * sweep forgot the database, or Connect was pressed before it answered), the database is connected in Chat2DB and the
 * question asked once more (lib/chat2db-access.ts, connectInChat2db). Otherwise only POST /api/ask/stream goes to Chat2DB.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const connectionId = typeof body?.connectionId === 'string' ? body.connectionId.trim() : '';
    if (connectionId) {
      const refusal = await refuseUnlessAllowed(request, connectionId);
      if (refusal) return refusal;
    }

    const user = await usernameOf(request);
    const ask = () => fetch(`${chat2dbUrl()}/api/ask/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-DataPallas-User': user, ...chat2dbHeaders() },
      body: JSON.stringify({
        question: body?.question,
        sendSchema: body?.sendSchema,
        connectionId: connectionId || null,
        images: Array.isArray(body?.images) ? body.images.filter((x: unknown) => typeof x === 'string') : [],
      }),
      signal: request.signal,
    });

    let res = await ask();
    if (!res.ok || !res.body) return await failed(res);
    let stream: ReadableStream<Uint8Array> = res.body;

    if (connectionId) {
      const { first, stream: whole } = await firstFrameOf(res.body);
      stream = whole;
      if (chat2dbForgotTheDatabase(first)) {
        await whole.cancel().catch(() => undefined);
        const connected = await connectInChat2db(connectionId);
        if (connected === 'unreachable') return errorAnswer(503, CHAT2DB_BEING_PREPARED);
        if (connected !== 'connected') return connected;
        res = await ask();
        if (!res.ok || !res.body) return await failed(res);
        stream = res.body;
      }
    }

    // Pass the upstream SSE stream straight through to the browser.
    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      },
    });
  } catch (e) {
    // Client pressed Stop / navigated away — the abort propagated here.
    if (e instanceof Error && e.name === 'AbortError') {
      return new Response(null, { status: 499 });
    }
    // Chat2DB does not answer: it is still being set up after the Agora, or it is restarting
    return errorAnswer(503, CHAT2DB_BEING_PREPARED);
  }
}

/** Chat2DB's failed answer, as {error, message}. */
async function failed(res: Response): Promise<Response> {
  const status = res.status || 502;
  const answer = await res.json().catch(() => null);
  return errorAnswer(status, typeof answer?.message === 'string' ? answer.message : `Chat2DB answered ${status}`);
}
