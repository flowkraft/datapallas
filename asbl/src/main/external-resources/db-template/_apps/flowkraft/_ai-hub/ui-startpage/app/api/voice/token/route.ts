import { randomBytes } from 'node:crypto';
import { getAgentDef } from '../../../../src/agents-lc/registry';
import { addCall, VoiceCall, type Mode } from '../../../../src/services/voice/call';
import { liveDeps } from '../../../../src/services/voice/callDeps';
import { callToken, deviceOf, liveKitKeys, publicUrl } from '../../../../src/services/voice/livekit';

/**
 * POST /api/voice/token { agent, block?, mode? } -> { url, token, room, agent }
 * A new call with an agent (the window's avatar, a Talk button): its room, the page's token for it (the room sends the voice worker in), and
 * the call's brain (src/services/voice/call.ts). `block` is what the user is looking at, in front of each of the call's messages; `mode`
 * "text" starts it with the microphone off. A call with the same agent that was still on ends.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const agent = String(body?.agent ?? '');
  const def = getAgentDef(agent);
  if (!def) return Response.json({ error: `There is no agent "${agent.slice(0, 40)}".` }, { status: 400 });
  const keys = liveKitKeys();
  if (!keys) return Response.json({ error: 'Calls are not ready: LiveKit has not started (or made its keys) yet.' }, { status: 503 });
  const room = `voice-${Date.now()}-${randomBytes(4).toString('hex')}`;
  const device = deviceOf(req);
  const mode: Mode = body?.mode === 'text' ? 'text' : 'voice';
  try {
    const token = await callToken(keys, { room, identity: `user-${randomBytes(4).toString('hex')}`, agent, device });
    addCall(new VoiceCall({ room, agent, voiceId: def.voice?.voiceId || agent, mode, device, block: typeof body?.block === 'string' ? body.block.slice(0, 20000) : '' }, liveDeps));
    return Response.json({ url: publicUrl(req), token, room, agent }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return Response.json({ error: `The call could not start: ${(e as Error)?.message || e}` }, { status: 500 });
  }
}
