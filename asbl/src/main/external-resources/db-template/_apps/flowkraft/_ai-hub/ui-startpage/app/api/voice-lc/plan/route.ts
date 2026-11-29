import { REAL_ROOM } from '../../../../src/services/voice/history';
import type { Ask } from '../../../../src/services/voice/meeting/minutes';
import { planView, writePlan } from '../../../../src/services/voice/meeting/plan';
import { hubAgents, liveDeps } from '../../../../src/services/voice/callDeps';
import { WRAPPING, isClosing, roomOf } from '../../../../src/services/voice/rooms';

/**
 * The plan of one meeting (src/services/voice/meeting/plan.ts). The plan's file itself (read, save, Implement) is the Plans tab's
 * (/api/agent-plans/file).
 *   GET ?room=R                    -> { plan: { state, at, writer, path, error?, answers? } | null, writer: who would write one | null }
 *   POST { room, action: "write" }  -> 202: Write Plan, by the first participant with the plan-writing skill (asked through its queue)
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
  return Response.json(await planView(room), { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const room = String(b?.room ?? '');
  if (!REAL_ROOM.test(room)) return Response.json({ error: 'invalid room' }, { status: 400 });
  if (b?.action !== 'write') return Response.json({ error: 'action must be "write"' }, { status: 400 });
  const live = roomOf(room);
  const r = await writePlan(room, nameOf, ask, { live: !!live && !live.ended, wrapping: isClosing(room) ? WRAPPING : undefined });
  return r.ok ? Response.json({ ok: true }, { status: 202 }) : Response.json({ error: r.error }, { status: r.status });
}
