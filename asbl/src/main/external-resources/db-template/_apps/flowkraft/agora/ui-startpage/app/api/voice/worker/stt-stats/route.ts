import { workerAuthorized } from '../../../../../src/services/voice/livekit';
import { loadSettings, machineNow } from '../../../../../src/services/gpu/whisperGpu';
import { recordWhisper } from '../../../../../src/services/gpu/stats';

/**
 * POST /api/voice/worker/stt-stats { onGpu, model, words, ms, seconds } (the voice worker, its key, after every utterance it had written down,
 * while the hints say `stats`): one line of the Whisper GPU's words/second stats (src/services/gpu/stats.ts), on the GPU (its machine and card)
 * or on the account to compare. No text. Kept only while "Gather words/second stats" is on.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!workerAuthorized(req)) return Response.json({ error: 'wrong key' }, { status: 401 });
  const b = await req.json().catch(() => null) as Record<string, unknown> | null;
  const words = Math.round(Number(b?.words)), ms = Math.round(Number(b?.ms)), seconds = Number(b?.seconds), model = String(b?.model ?? '');
  if (!(words > 0 && words < 10000) || !(ms > 0 && ms < 600000) || !(seconds >= 0 && seconds < 3600) || !/^[\w.:/-]{1,120}$/.test(model)) return Response.json({ error: 'words, ms, seconds and model are needed' }, { status: 400 });
  try {
    if (!(await loadSettings()).gatherStats) return Response.json({ kept: false });
    const onGpu = b?.onGpu === true;
    const m = onGpu ? await machineNow() : {};
    recordWhisper({ t: Date.now(), target: onGpu ? 'gpu' : 'cloud', machine: m.machine, gpu: m.gpu, model, words, ms, seconds });
    return Response.json({ kept: true });
  } catch (e) { return Response.json({ error: (e as Error)?.message || String(e) }, { status: 500 }); }
}
