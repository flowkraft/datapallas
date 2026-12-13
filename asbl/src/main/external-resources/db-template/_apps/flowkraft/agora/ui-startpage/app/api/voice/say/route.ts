import { getAgentDef } from '../../../../src/agents-lc/registry';
import { liveKitKeys, sayUrl, workerKey } from '../../../../src/services/voice/livekit';
import { READ_ALOUD_BEING_PREPARED } from '../../../../lib/chat/errors';

/**
 * POST /api/voice/say { agent, text } -> 200 audio/wav
 * "Read it aloud" (R in the Agora window: a Plans slide, an agent tab's board card): the text in the agent's voice, made by the voice worker
 * (helpers/voice-worker, src/tts/sayServer.ts) with the same engine and voice as a call. No call, no agent turn, no tokens.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const SAY_MAX_CHARS = 4000;

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const agent = String(b?.agent ?? ''), text = String(b?.text ?? '').trim();
  if (!getAgentDef(agent)) return Response.json({ error: `There is no agent "${agent.slice(0, 40)}".` }, { status: 400 });
  if (!text) return Response.json({ error: 'Nothing to read.' }, { status: 400 });
  if (text.length > SAY_MAX_CHARS) return Response.json({ error: `At most ${SAY_MAX_CHARS} characters at once.` }, { status: 413 });
  const keys = liveKitKeys();
  // voice is set up last, after the Agora: until its keys are made and its worker answers, the sentence
  if (!keys) return Response.json({ error: READ_ALOUD_BEING_PREPARED }, { status: 503 });
  try {
    const r = await fetch(sayUrl(), { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': workerKey(keys.secret) }, body: JSON.stringify({ agent, text }), signal: AbortSignal.timeout(60000) });
    if (!r.ok) { const j = await r.json().catch(() => ({})); return Response.json({ error: `The voice worker: ${j.error || `answered ${r.status}`}` }, { status: r.status === 429 ? 429 : 502 }); }
    const audio = await r.arrayBuffer();
    return new Response(audio, { headers: { 'Content-Type': 'audio/wav', 'Content-Length': String(audio.byteLength), 'Cache-Control': 'no-store' } });
  } catch (e) {
    // no answer at all: the worker is not up yet; a timeout is a slow reading, as before
    if ((e as Error)?.name === 'TimeoutError') return Response.json({ error: `The voice worker is not reachable: ${(e as Error)?.message || e}` }, { status: 502 });
    return Response.json({ error: READ_ALOUD_BEING_PREPARED }, { status: 503 });
  }
}
