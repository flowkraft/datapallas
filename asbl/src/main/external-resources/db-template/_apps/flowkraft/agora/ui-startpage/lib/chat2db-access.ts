import { readFileSync } from 'node:fs';
import { NextRequest } from 'next/server';
import { errorAnswer, messageOf } from '@/lib/error-answer';

/**
 * What the Chat2DB routes ask DataPallas before they forward anything to the Chat2DB sidecar:
 * may this caller use this connection, and who are they. Server-side only.
 */

/**
 * Where the DataPallas backend lives, as seen FROM THIS CONTAINER — the same value, read the same
 * way, as the backend proxy in `app/api/dp/[...path]/route.ts`. Server-side only, for the reason
 * given there: a `NEXT_PUBLIC_` value is inlined into the browser bundle.
 */
const DP_TARGET = process.env.DP_API_URL || 'http://localhost:9090/api';

/**
 * Ask DataPallas whether this caller may use this connection, and answer as DataPallas does.
 *
 * WHY THIS CHECK IS HERE
 *
 * The connection picker on this page is filled from `GET /api/connections?type=database`, which
 * already hides the database connections the signed-in author's groups do not allow. That makes the
 * dropdown right, and the dropdown alone is not a rule: this route is an ordinary HTTP endpoint, and
 * a request that names a connection the author was not offered used to be forwarded like any other.
 *
 * So the same question is asked again here, of the one component that owns the answer.
 * `GET /api/connections/{id}` already refuses a connection the caller's limits hide (403), so this
 * holds no copy of the rule and cannot drift from it — it forwards the caller's own session cookie
 * and relays the verdict. Cookies are scoped by host and not by port, so the cookie DataPallas set
 * on :9090 arrives here on :8440; the `/api/dp` proxy relies on the same thing and explains it at
 * length. On the desktop, where the backend authenticates the local caller and there is no cookie to
 * send, the check passes exactly as every other backend call does.
 *
 * It fails closed. A backend that cannot be reached, a redirect to a sign-in page, an unexpected
 * status — none of them are a yes, and none of them forward.
 *
 * WHERE IT IS ASKED
 *
 * On connect, and again on every question that names a connection (`POST /api/chat2db`). The
 * Chat2DB sidecar keeps one connection per connection code, shared by everybody who asks about that
 * database, and it does not know who is asking — so it is not itself a boundary. A question naming a
 * code somebody else connected must be refused here exactly as the connect would have been.
 */
export async function refuseUnlessAllowed(request: NextRequest, connectionId: string): Promise<Response | null> {
  const verdict = await askDataPallas(request, connectionId);
  return 'refusal' in verdict ? verdict.refusal : null;
}

/**
 * The same check as {@link refuseUnlessAllowed}, for a connect: DataPallas's yes must also describe a database (a
 * `databaseserver` block), or there is nothing for Chat2DB to ask about. Chat2DB is then sent only the id: what the
 * connection is, it asks DataPallas itself.
 */
export async function refuseUnlessDatabase(request: NextRequest, connectionId: string): Promise<Response | null> {
  const verdict = await askDataPallas(request, connectionId);
  if ('refusal' in verdict) return verdict.refusal;
  const body: unknown = await verdict.answer.json().catch(() => null);
  const connection = isRecord(body) && isRecord(body.connection) ? body.connection : null;
  return connection && isRecord(connection.databaseserver)
    ? null
    : errorAnswer(403, `'${connectionId}' is not a database connection DataPallas could describe.`);
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

async function askDataPallas(
  request: NextRequest,
  connectionId: string,
): Promise<{ refusal: Response } | { answer: Response }> {
  const headers = new Headers();
  const cookie = request.headers.get('cookie');
  if (cookie) headers.set('cookie', cookie);

  let verdict: Response;
  try {
    verdict = await fetch(`${DP_TARGET}/connections/${encodeURIComponent(connectionId)}`, {
      method: 'GET',
      headers,
      redirect: 'manual',
    });
  } catch (e) {
    return {
      refusal: errorAnswer(502, `DataPallas is not reachable at ${DP_TARGET}, so this connection could not be checked: ${messageOf(e)}`),
    };
  }

  if (verdict.ok) return { answer: verdict };

  // 401 and 403 are DataPallas's own answers and are passed through as they are. Anything else —
  // a redirect to the sign-in page, a 404, a 500 — is not a yes either, and is reported as the
  // refusal it amounts to rather than as somebody else's status code.
  const status = verdict.status === 401 || verdict.status === 403 ? verdict.status : 403;

  return {
    refusal: errorAnswer(
      status,
      status === 401
        ? 'Sign in to DataPallas before connecting a database here.'
        : `You are not allowed to use the connection '${connectionId}'.`,
    ),
  };
}

/** Where the Chat2DB service answers, from this container. */
export const chat2dbUrl = () => process.env.CHAT2DB_URL || 'http://datapallas-agora-ch2db:8888';

/**
 * Connects a database in Chat2DB: POST /api/connect with only its id, the request contracts/chat2db/routes.txt agrees (Chat2DB asks
 * DataPallas itself what the database is). 'connected'; 'unreachable' while the Chat2DB service does not answer yet (it is set up
 * after the Agora, with the agents, DataPallas's AgoraBackgroundSetup, so on a first start it can take minutes); else Chat2DB's
 * refusal, as the answer to send.
 *
 * Only the requests of the contract go to Chat2DB, and on a question only POST /api/ask/stream while all is well (the contract,
 * argus/api-contracts chat2db/agora-side.test.ts): no health check before. Connect connects the database here (and still succeeds
 * while Chat2DB is being prepared); a question whose database Chat2DB has forgotten (a restart, its idle sweep, or a Connect made
 * before it answered) is told so in Chat2DB's first frame (chat2dbForgotTheDatabase), and is connected here, then asked again.
 */
export async function connectInChat2db(connectionId: string): Promise<'connected' | 'unreachable' | Response> {
  let res: Response;
  try {
    res = await fetch(`${chat2dbUrl()}/api/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...chat2dbHeaders() },
      body: JSON.stringify({ connectionId }),
    });
  } catch {
    return 'unreachable';
  }
  if (res.ok) return 'connected';
  const answer: unknown = await res.json().catch(() => null);
  const detail = isRecord(answer) ? answer.message ?? answer.detail : null;
  return errorAnswer(res.status, typeof detail === 'string' ? detail : `Chat2DB could not connect '${connectionId}' (${res.status})`);
}

/**
 * What Chat2DB's stream says first when the question names a database it has not connected (chat2db.py, _database_asked_about:
 * "The connection '<id>' is not open in Chat2DB (it was restarted). Press Connect again."). Change both together.
 */
const CHAT2DB_FORGOT_THE_DATABASE = 'is not open in Chat2DB';

/** Whether one SSE frame of Chat2DB's stream is its "not open in Chat2DB" error. */
export function chat2dbForgotTheDatabase(frame: string): boolean {
  const data = frame.split('\n').find((line) => line.startsWith('data:'))?.slice(5).trim();
  if (!data || data === '[DONE]') return false;
  try {
    const event: unknown = JSON.parse(data);
    return isRecord(event) && event.type === 'error' && typeof event.message === 'string'
      && event.message.includes(CHAT2DB_FORGOT_THE_DATABASE);
  } catch {
    return false;
  }
}

/**
 * Reads an SSE stream up to the end of its first frame. first: that frame's text; stream: the whole stream again, the bytes already
 * read first, so it can be passed on as it is.
 */
export async function firstFrameOf(body: ReadableStream<Uint8Array>): Promise<{ first: string; stream: ReadableStream<Uint8Array> }> {
  const reader = body.getReader();
  const read: Uint8Array[] = [];
  const decoder = new TextDecoder();
  let text = '';
  while (!text.includes('\n\n')) {
    const { done, value } = await reader.read();
    if (done) break;
    read.push(value);
    text += decoder.decode(value, { stream: true });
  }
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of read) controller.enqueue(chunk);
    },
    async pull(controller) {
      const { done, value } = await reader.read();
      if (done) controller.close();
      else controller.enqueue(value);
    },
    cancel(reason) {
      return reader.cancel(reason);
    },
  });
  return { first: text.split('\n\n')[0], stream };
}

/** Where this install's Chat2DB key is: made by the datapallas-agora-ch2db service at its first start, in the datapallas-agora-ch2db-key volume. */
export const chat2dbKeyFile = () => process.env.CHAT2DB_KEY_FILE || '/chat2db-key/key';

/**
 * The header Chat2DB asks of the Agora on connect and on questions (X-Chat2DB-Key). Read on every call, so a key made
 * after the Agora started is picked up; while there is none, no header (and Chat2DB refuses).
 */
export function chat2dbHeaders(file = chat2dbKeyFile()): Record<string, string> {
  let key = '';
  try {
    key = readFileSync(file, 'utf8').trim();
  } catch {
    key = '';
  }
  return key ? { 'X-Chat2DB-Key': key } : {};
}

/**
 * The signed-in DataPallas username, or '' when it cannot be told.
 *
 * <p>Sent to the sidecar as X-DataPallas-User, which keeps each person's last query result apart
 * ("now chart that" draws your own rows, never somebody else's). It grants nothing: access is
 * {@link refuseUnlessAllowed}, and the middleware has already required a signed-in caller.
 */
export async function usernameOf(request: NextRequest): Promise<string> {
  try {
    const identity = await fetch(`${DP_TARGET}/auth/me`, {
      headers: { cookie: request.headers.get('cookie') ?? '' },
      cache: 'no-store',
    });
    if (!identity.ok) return '';
    const body = (await identity.json()) as { user?: { username?: string } | null };
    return body.user?.username ?? '';
  } catch {
    return '';
  }
}
