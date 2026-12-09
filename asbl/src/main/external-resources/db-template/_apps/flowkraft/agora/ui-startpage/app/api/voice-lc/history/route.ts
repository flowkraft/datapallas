import { describe, forgetRooms, listHistory, REAL_ROOM, rename } from '../../../../src/services/voice/history';
import { roomOf } from '../../../../src/services/voice/rooms';

/**
 * The History of calls and meetings (src/services/voice/history.ts), for the Meetings tab of /agents:
 *   GET ?page=&q=        -> { page, pages, total, items }: five a page, newest first; q searches the transcripts
 *   GET ?room=R          -> { item }: one call or meeting (its lines, minutes; live: it is on now)
 *   PATCH { room, title } -> { title }: renamed ("" takes the original name back)
 *   DELETE ?room=R       -> { ok }: its log, title, minutes, pad and todo list deleted (not while it is on)
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const live = (room: string) => { const r = roomOf(room); return !!r && !r.ended; };

export async function GET(req: Request) {
  const u = new URL(req.url), room = u.searchParams.get('room');
  if (room !== null) {
    if (!REAL_ROOM.test(room)) return Response.json({ error: 'invalid room' }, { status: 400 });
    const item = describe(room);
    if (!item) return Response.json({ error: 'There is no such call or meeting.' }, { status: 404 });
    return Response.json({ item: { ...item, live: live(room) } }, { headers: { 'Cache-Control': 'no-store' } });
  }
  return Response.json(listHistory({ page: Number(u.searchParams.get('page') || 1), q: u.searchParams.get('q') ?? '' }), { headers: { 'Cache-Control': 'no-store' } });
}

export async function PATCH(req: Request) {
  const b = await req.json().catch(() => ({}));
  const r = rename(String(b?.room ?? ''), typeof b?.title === 'string' ? b.title : '');
  return r.ok ? Response.json({ title: r.title }) : Response.json({ error: r.error }, { status: r.status });
}

export async function DELETE(req: Request) {
  const room = new URL(req.url).searchParams.get('room') ?? '';
  if (!REAL_ROOM.test(room)) return Response.json({ error: 'invalid room' }, { status: 400 });
  if (live(room)) return Response.json({ error: 'It is on now: end it first.' }, { status: 409 });
  forgetRooms([room]);
  return Response.json({ ok: true });
}
