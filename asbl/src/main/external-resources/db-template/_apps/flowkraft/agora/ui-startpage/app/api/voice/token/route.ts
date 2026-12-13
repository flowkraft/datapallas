import { randomBytes } from 'node:crypto';
import type { Mode } from '../../../../src/services/voice/call';
import { hubAgents, liveDeps } from '../../../../src/services/voice/callDeps';
import { callToken, deviceOf, liveKitKeys, publicUrl, voiceIsUp } from '../../../../src/services/voice/livekit';
import { VOICE_BEING_PREPARED } from '../../../../lib/chat/errors';
import { continueRoom, startCall, startMeeting } from '../../../../src/services/voice/start';
import { zoneOf } from '../../../../src/services/voice/meeting/minutes';
import { syncPadToProxy } from '../../../../src/services/sensitive/pad';

/**
 * POST /api/voice/token -> { url, token, room, agent, kind, meeting? }
 *   { agent, topic?, block?, mode? }                                    a call with one agent (New call, the window's avatar, a Talk button)
 *   { agents: [..], observers?, topic?, facilitator?, mode?, block? }   a meeting: two to four agents (not dormant Pythia), observers aside
 *   { continue: room, block?, mode? }                                   Continue from the History: the same room again
 * Its room, the page's token for it (the room sends the voice worker in), and the room's brain (src/services/voice/call.ts or
 * meetingRoom.ts). `block` is what the user is looking at; `mode` "text" starts it with the microphone off; `tz` is the time zone of the page
 * (the times in a meeting's minutes). An agent's call that was still on
 * ends; an agent in another meeting is refused. While voice is not up yet (it is set up last, after the Agora), VOICE_BEING_PREPARED (503).
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').map((x) => x.slice(0, 40)).slice(0, 10) : undefined);

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const keys = liveKitKeys();
  if (!keys || !(await voiceIsUp(keys))) return Response.json({ error: VOICE_BEING_PREPARED }, { status: 503 });
  void syncPadToProxy();
  const all = hubAgents();
  const device = deviceOf(req);
  const where = { device, block: typeof body?.block === 'string' ? body.block.slice(0, 20000) : '', tz: zoneOf(body?.tz) };
  const mode: Mode | undefined = body?.mode === 'text' ? 'text' : body?.mode === 'voice' ? 'voice' : undefined;
  let room: string;
  let started;
  if (typeof body?.continue === 'string') {
    room = body.continue;
    started = continueRoom(room, { ...where, ...(mode ? { mode } : {}) }, all, liveDeps);
  } else {
    room = `voice-${Date.now()}-${randomBytes(4).toString('hex')}`;
    const agents = list(body?.agents);
    if (agents) {
      started = startMeeting(room, { agents, observers: list(body?.observers), topic: typeof body?.topic === 'string' ? body.topic : undefined, facilitator: typeof body?.facilitator === 'string' && body.facilitator ? body.facilitator : undefined, mode: mode ?? 'voice' }, where, all, liveDeps);
    } else {
      const agent = all.find((a) => a.key === String(body?.agent ?? ''));
      if (!agent) return Response.json({ error: `There is no agent "${String(body?.agent ?? '').slice(0, 40)}".` }, { status: 400 });
      started = startCall(room, agent, mode ?? 'voice', where, liveDeps, typeof body?.topic === 'string' ? body.topic.slice(0, 200) : undefined);
    }
  }
  if (!started.ok) return Response.json({ error: started.error }, { status: started.status });
  const live = started.live;
  try {
    const token = await callToken(keys, { room, identity: `user-${randomBytes(4).toString('hex')}`, agent: live.agents[0], device });
    return Response.json({ url: publicUrl(req), token, room, agent: live.agents[0], kind: live.kind, ...(live.kind === 'meeting' ? { meeting: live.state() } : {}) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    void live.end('the call could not start');
    return Response.json({ error: `The call could not start: ${(e as Error)?.message || e}` }, { status: 500 });
  }
}
