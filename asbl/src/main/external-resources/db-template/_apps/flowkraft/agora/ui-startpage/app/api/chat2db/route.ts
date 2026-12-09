import { NextRequest } from 'next/server';
import { chat2dbHeaders, refuseUnlessAllowed, usernameOf } from '@/lib/chat2db-access';
import { errorAnswer, messageOf } from '@/lib/error-answer';

const CHAT2DB_URL = process.env.CHAT2DB_URL || 'http://datapallas-agora-chat2db:8888';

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
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const connectionId = typeof body?.connectionId === 'string' ? body.connectionId.trim() : '';
    if (connectionId) {
      const refusal = await refuseUnlessAllowed(request, connectionId);
      if (refusal) return refusal;
    }

    const res = await fetch(`${CHAT2DB_URL}/api/ask/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-DataPallas-User': await usernameOf(request), ...chat2dbHeaders() },
      body: JSON.stringify({
        question: body?.question,
        sendSchema: body?.sendSchema,
        connectionId: connectionId || null,
        images: Array.isArray(body?.images) ? body.images.filter((x: unknown) => typeof x === 'string') : [],
      }),
      signal: request.signal,
    });

    if (!res.ok || !res.body) {
      const status = res.status || 502;
      const answer = await res.json().catch(() => null);
      return errorAnswer(status, typeof answer?.message === 'string' ? answer.message : `Chat2DB answered ${status}`);
    }

    // Pass the upstream SSE stream straight through to the browser.
    return new Response(res.body, {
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
    return errorAnswer(502, `Chat2DB could not be reached: ${messageOf(e)}`);
  }
}
