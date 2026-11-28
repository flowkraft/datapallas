import { dropRoom, roomOf } from '../../../../../src/services/voice/rooms';
import { workerAuthorized } from '../../../../../src/services/voice/livekit';

/**
 * POST /api/voice/worker/room { room, action, ... } (the voice worker, its key) -> { ok }
 * What the worker hears and plays, for the call's or meeting's brain (src/services/voice/call.ts, meetingRoom.ts): hello, speaking { on }, speech-end { id },
 * utterances { lines: [{ text, ticket }] }, unheard { tickets }, played { id, interrupted, dropped }, barge { upTo }, left.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!workerAuthorized(req)) return Response.json({ error: 'wrong key' }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const call = roomOf(String(b?.room ?? ''));
  if (!call || call.ended) return Response.json({ ok: false, error: 'no such call' }, { status: 404 });
  const nums = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is number => typeof x === 'number') : []);
  switch (b?.action) {
    case 'hello': call.hello(b?.device === 'phone' ? 'phone' : b?.device === 'laptop' ? 'laptop' : undefined); break;
    case 'speaking': call.speakingNow(b?.on === true); break;
    case 'speech-end': if (typeof b?.id === 'number') call.speechEnd(b.id); break;
    case 'utterances':
      call.heard((Array.isArray(b?.lines) ? b.lines : []).filter((l: unknown): l is { text: string; ticket: number } =>
        !!l && typeof (l as { text?: unknown }).text === 'string' && typeof (l as { ticket?: unknown }).ticket === 'number'));
      break;
    case 'unheard': call.unheard(nums(b?.tickets)); break;
    case 'played': if (typeof b?.id === 'number') call.played(b.id, b?.interrupted === true, b?.dropped === true); break;
    case 'barge': if (typeof b?.upTo === 'number') call.barge(b.upTo); break;
    case 'left': await call.end('the voice left the call'); dropRoom(call.room); break;
    default: return Response.json({ ok: false, error: 'unknown action' }, { status: 400 });
  }
  return Response.json({ ok: true });
}
