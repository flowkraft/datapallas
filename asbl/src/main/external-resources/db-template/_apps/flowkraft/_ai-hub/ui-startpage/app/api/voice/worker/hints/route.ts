import { ensureVoiceServices } from '../../../../../src/services/letta-code/aiProviders';
import { workerAuthorized } from '../../../../../src/services/voice/livekit';
import { sttHints, type Lang } from '../../../../../src/services/voice/hints';

/**
 * GET /api/voice/worker/hints?lang=en|ro|fr (the voice worker, its key, at each call's start) -> { prompt, model, enabled, ... }
 * The speech to text model and what it is told. The key-proxy's stt and tts services are made sure of first (the account that serves them
 * connected before this AI Hub version, or the token file lost).
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  if (!workerAuthorized(req)) return Response.json({ error: 'wrong key' }, { status: 401 });
  ensureVoiceServices();
  const l = new URL(req.url).searchParams.get('lang');
  const lang: Lang = l === 'ro' || l === 'fr' ? l : 'en';
  return Response.json(sttHints(lang), { headers: { 'Cache-Control': 'no-store' } });
}
