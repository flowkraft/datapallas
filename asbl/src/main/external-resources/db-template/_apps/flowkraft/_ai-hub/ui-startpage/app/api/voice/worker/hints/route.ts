import { ensureVoiceServices } from '../../../../../src/services/letta-code/aiProviders';
import { workerAuthorized } from '../../../../../src/services/voice/livekit';
import { sttHints, type Lang } from '../../../../../src/services/voice/hints';
import { endpointForWorker, loadSettings, touch } from '../../../../../src/services/gpu/whisperGpu';

/**
 * GET /api/voice/worker/hints?lang=en|ro|fr (the voice worker, its key, at each call's start and before every utterance)
 *   -> { prompt, model, enabled, takesPrompt, verbose, gpu?, stats, ... }
 * The speech to text model, what it is told and what it takes; `gpu` = the own GPU Whisper to try first while it is ready (its address, key,
 * certificate and the Opus bitrate), and asking for it restarts its idle clock; `stats` = the worker reports every utterance's timing
 * (/api/voice/worker/stt-stats). The key-proxy's stt and tts services are made sure of first (an account connected before this AI Hub version,
 * or the token file lost).
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  if (!workerAuthorized(req)) return Response.json({ error: 'wrong key' }, { status: 401 });
  ensureVoiceServices();
  const l = new URL(req.url).searchParams.get('lang');
  const lang: Lang = l === 'ro' || l === 'fr' ? l : 'en';
  let gpu: Awaited<ReturnType<typeof endpointForWorker>>, stats = false;
  try {
    gpu = await endpointForWorker();
    if (gpu) await touch();
    stats = (await loadSettings()).gatherStats;
  } catch { /* the GPU's state cannot be read: the account alone */ }
  return Response.json({ ...sttHints(lang), gpu, stats }, { headers: { 'Cache-Control': 'no-store' } });
}
