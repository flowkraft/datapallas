import { callOf, dropCall } from '../../../../src/services/voice/call';

/**
 * POST /api/voice/room { room, action, ... } -> { ok: true }
 * The page's side of a call: "typed" { text, block? } (a line typed in the chat box while the call is on, in the same queue as the spoken
 * ones), "looking" { block } (what the user looks at changed), "mode" { mode: "voice"|"text" }, "stop" (the agent stops talking),
 * "end" (the call is over).
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const call = callOf(String(b?.room ?? ''));
  if (!call || call.ended) return Response.json({ error: 'This call is over.' }, { status: 404 });
  const block = typeof b?.block === 'string' ? b.block.slice(0, 20000) : undefined;
  switch (b?.action) {
    case 'typed':
      if (!call.typed(String(b?.text ?? '').slice(0, 20000), block)) return Response.json({ error: 'Nothing to send.' }, { status: 400 });
      break;
    case 'looking': if (block !== undefined) call.looking(block); break;
    case 'mode': if (b?.mode !== 'voice' && b?.mode !== 'text') return Response.json({ error: 'mode is "voice" or "text".' }, { status: 400 }); call.setMode(b.mode); break;
    case 'stop': call.stop(); break;
    case 'end': await call.end(); dropCall(call.room); break;
    default: return Response.json({ error: 'action is typed, looking, mode, stop or end.' }, { status: 400 });
  }
  return Response.json({ ok: true });
}
