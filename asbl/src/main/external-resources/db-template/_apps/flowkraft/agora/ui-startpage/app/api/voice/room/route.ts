import { roomAction } from '../../../../src/services/voice/roomActions';

/**
 * POST /api/voice/room { room, action, ... } -> { ok: true, meeting? } (or { error })
 * The page's side of a call or meeting: "typed" { text, block? } (a line typed while it is on, in the same queue as the spoken ones),
 * "looking" { block }, "mode" { mode: "voice"|"text" }, "stop" (nobody talks any more), "end" (it is over; a meeting's minutes follow),
 * "lang" { lang: "en"|"fr"|"ro" } (I speak: the language the speech to text is told), "cancel" (a meeting over with nothing of it kept:
 * no minutes, no History; not a continued one),
 * "invite" { agent } (/invite: a call becomes a meeting), and in a meeting "pick" { agent } (a click on an avatar: the next line that names
 * nobody goes to it), "skip" { agent }, "edit" { id, text } and "drop" { id } (a line still waiting), "leave" { agent } (/leave),
 * "thinking" { agent, level } (the agent's thinking level in this meeting only).
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const r = await roomAction(b && typeof b === 'object' ? b : {});
  return Response.json(r.body, { status: r.status });
}
