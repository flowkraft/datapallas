import { timingSafeEqual } from 'node:crypto';
import { a2aKey } from '../../../src/services/letta-code/aiProviders';
import { sendMessage, statusFor } from '../../../src/services/a2a/a2a';

/**
 * The key-proxy's door for the agents' messages to each other (helpers/key-proxy: POST /_a2a/<op>; src/services/a2a/a2a.ts). Only the
 * key-proxy calls it, with its key (x-a2a-key, keys.json a2a.key); `agent` is the asking agent as the proxy found it from its Linux user.
 *   POST { agent, op: "send", to, text }  -> 202 { id, status: "queued", note } | 4xx { error }
 *   POST { agent, op: "status", id }      -> { id, status, to?, from?, reply?, error?, delivered? } | 404
 * Open without a sign-in (the middleware's ALWAYS_PUBLIC): the key is the check.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store' };
const fail = (status: number, error: string) => Response.json({ error }, { status, headers });

function keyOk(req: Request): boolean {
  const want = a2aKey(), got = req.headers.get('x-a2a-key') || '';
  if (!want || got.length !== want.length) return false;
  return timingSafeEqual(Uint8Array.from(Buffer.from(got)), Uint8Array.from(Buffer.from(want)));
}

export async function POST(req: Request) {
  if (!keyOk(req)) return fail(401, 'not accepted');
  const b = await req.json().catch(() => null);
  const agent = typeof b?.agent === 'string' ? b.agent : '';
  if (b?.op === 'send') {
    const r = sendMessage(agent, typeof b.to === 'string' ? b.to.trim().toLowerCase() : '', typeof b.text === 'string' ? b.text : '');
    if (!r.ok) return fail(r.status, r.error);
    return Response.json({ id: r.id, status: 'queued', note: 'The answer comes back to you by itself, as a message of its own: do not wait for it or ask for it.' }, { status: 202, headers });
  }
  if (b?.op === 'status') {
    const s = statusFor(agent, typeof b.id === 'string' ? b.id : '');
    return s ? Response.json(s, { headers }) : fail(404, 'no such message of yours');
  }
  return fail(400, 'op is send or status');
}
