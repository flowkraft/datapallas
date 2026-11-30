import { listMessages, messageOf } from '../../../src/services/a2a/a2a';

/**
 * The agents' messages to each other, for Agents Events & Debug (Agent2Agent Communication; src/services/a2a/a2a.ts).
 *   GET ?q=&page=&size=  -> { items: [message], total, pages, page }   (newest first; q matches names and texts, % matches anything)
 *   GET ?id=<id>         -> message { id, at, from, to, status, text, reply?, error?, delivered?, deliveryError? }
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store' };

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const id = q.get('id');
  if (id) { const m = messageOf(id); return m ? Response.json(m, { headers }) : Response.json({ error: 'no such message' }, { status: 404, headers }); }
  const size = Math.min(Math.max(Number(q.get('size')) || 10, 1), 100);
  return Response.json(listMessages((q.get('q') ?? '').trim().slice(0, 200), Number(q.get('page')) || 1, size), { headers });
}
