import { readFileSync } from 'node:fs';
import { NextRequest } from 'next/server';
import { errorAnswer, messageOf } from '@/lib/error-answer';
import { CHAT2DB_BEING_PREPARED } from '@/lib/chat/errors';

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
 * Before a question goes to Athena on /chat2db: the Chat2DB service answers, and has the database the question names connected. Null
 * when it is so, else the answer to send.
 *
 * Chat2DB is set up after the Agora, with the agents (DataPallas's AgoraBackgroundSetup), so on a first start it can take minutes:
 * while it does not answer, the question gets CHAT2DB_BEING_PREPARED at once. Connect asks only DataPallas
 * (app/api/chat2db/connect/route.ts), as /chat2mnemo's does, so it works before Chat2DB is there; the database is connected in
 * Chat2DB here, at the first question that needs it, and again whenever Chat2DB has forgotten it (a restart, its idle sweep).
 */
export async function chat2dbReadyFor(connectionId: string): Promise<Response | null> {
  let connected: string[];
  try {
    const health = await fetch(`${chat2dbUrl()}/api/health`, { cache: 'no-store', signal: AbortSignal.timeout(3000) });
    if (!health.ok) return errorAnswer(503, CHAT2DB_BEING_PREPARED);
    const body: unknown = await health.json().catch(() => null);
    connected = isRecord(body) && Array.isArray(body.connectionIds) ? body.connectionIds.map((id) => String(id).toLowerCase()) : [];
  } catch {
    return errorAnswer(503, CHAT2DB_BEING_PREPARED);
  }
  if (!connectionId || connected.includes(connectionId.toLowerCase())) return null;
  try {
    const res = await fetch(`${chat2dbUrl()}/api/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...chat2dbHeaders() },
      body: JSON.stringify({ connectionId }),
    });
    if (res.ok) return null;
    const answer: unknown = await res.json().catch(() => null);
    const detail = isRecord(answer) ? answer.message ?? answer.detail : null;
    return errorAnswer(res.status, typeof detail === 'string' ? detail : `Chat2DB could not connect '${connectionId}' (${res.status})`);
  } catch {
    return errorAnswer(503, CHAT2DB_BEING_PREPARED);
  }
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
