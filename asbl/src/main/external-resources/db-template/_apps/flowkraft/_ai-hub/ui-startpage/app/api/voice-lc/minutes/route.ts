import { REAL_ROOM } from '../../../../src/services/voice/history';
import { correctMinutes, getMinutes, writeStandalone, type Ask } from '../../../../src/services/voice/meeting/minutes';
import { hubAgents, liveDeps } from '../../../../src/services/voice/callDeps';
import { WRAPPING, isClosing, roomOf } from '../../../../src/services/voice/rooms';

/**
 * The Minutes of Meeting of one meeting (src/services/voice/meeting/minutes.ts):
 *   GET ?room=R           -> { minutes }: null while none
 *   PUT { room, text }    -> { ok }: the user's correction, kept as it is (the agents are not sent it)
 *   POST { room }         -> { ok }: Write minutes for a finished meeting that has none (the writer asked through its queue; nobody is sent anything)
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const nameOf = (k: string) => hubAgents().find((a) => a.key === k)?.displayName ?? k;
const ask: Ask = async (agent, text) => {
  const r = await liveDeps.turn(agent, text, new AbortController().signal, () => {}, 'meeting');
  return { reply: r.text, failed: r.failed };
};

export async function GET(req: Request) {
  const room = new URL(req.url).searchParams.get('room') ?? '';
  if (!REAL_ROOM.test(room)) return Response.json({ error: 'invalid room' }, { status: 400 });
  return Response.json({ minutes: getMinutes(room) }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function PUT(req: Request) {
  const b = await req.json().catch(() => ({}));
  const room = String(b?.room ?? '');
  if (!REAL_ROOM.test(room)) return Response.json({ error: 'invalid room' }, { status: 400 });
  const r = correctMinutes(room, typeof b?.text === 'string' ? b.text : '');
  return r.ok ? Response.json({ ok: true }) : Response.json({ error: r.error }, { status: r.status });
}

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const room = String(b?.room ?? '');
  if (!REAL_ROOM.test(room)) return Response.json({ error: 'invalid room' }, { status: 400 });
  const live = roomOf(room);
  const r = writeStandalone(room, nameOf, ask, !!live && !live.ended, isClosing(room) ? WRAPPING : undefined);
  return r.ok ? Response.json({ ok: true }) : Response.json({ error: r.error }, { status: r.status });
}
