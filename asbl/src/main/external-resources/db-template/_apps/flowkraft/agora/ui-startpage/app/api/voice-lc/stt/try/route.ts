import { endpointForWorker } from '../../../../../src/services/gpu/whisperGpu';
import { gpuFetch, multipart } from '../../../../../src/services/gpu/tls';
import { sttHints, type Lang } from '../../../../../src/services/voice/hints';
import { loadSttModels, SttError, tryModels, TRY_MAX_BYTES, type GpuTry } from '../../../../../src/services/voice/sttModels';

/**
 * POST /api/voice-lc/stt/try (multipart: file = the recorded clip, models = "a,b,c", lang, seconds, gpu = "1") -> { results }
 * "Try them" in the Speech to Text tab: the one clip to each model ticked at once (and to the own GPU Whisper while it is ready), with the hints
 * where a model takes them, as a call would send it. Real calls on the account: only when the person presses Try.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  let form: FormData;
  try { form = await req.formData(); } catch { return Response.json({ error: 'Send the recording as multipart form data.' }, { status: 400 }); }
  const file = form.get('file');
  if (!(file instanceof Blob) || file.size === 0) return Response.json({ error: 'Record a few seconds first.' }, { status: 400 });
  if (file.size > TRY_MAX_BYTES) return Response.json({ error: 'The recording is too long: a few seconds are enough.' }, { status: 413 });
  const l = String(form.get('lang') ?? ''), lang: Lang = l === 'ro' || l === 'fr' ? l : 'en';
  const models = String(form.get('models') ?? '').split(',').map((m) => m.trim()).filter(Boolean);
  const h = sttHints(lang);
  const type = file.type || 'audio/webm';
  const clip = { data: new Uint8Array(await file.arrayBuffer()), type, name: `clip.${/ogg/.test(type) ? 'ogg' : /wav/.test(type) ? 'wav' : /mp4|m4a|aac/.test(type) ? 'm4a' : 'webm'}`, seconds: Number(form.get('seconds')) || undefined };
  const perSecond: Record<string, number | undefined> = {};
  try { for (const m of (await loadSttModels()).models) perSecond[m.id] = m.perSecond; } catch { /* no prices: OpenRouter's own cost figure only */ }
  let gpu: GpuTry | undefined;
  if (form.get('gpu') === '1') {
    const ep = await endpointForWorker().catch(() => undefined);
    if (ep) gpu = { model: ep.model, send: (fields, c) => { const m = multipart(fields, c); return gpuFetch(`${ep.baseUrl}/audio/transcriptions`, { method: 'POST', body: m.body, headers: { authorization: `Bearer ${ep.apiKey}`, 'content-type': m.contentType }, timeoutMs: 60000 }, ep.ca); } };
  }
  try {
    const results = await tryModels(clip, models, { language: lang, prompt: h.enabled ? h.prompt : undefined, perSecond, gpu });
    return Response.json({ results });
  } catch (e) { return Response.json({ error: (e as Error)?.message || String(e) }, { status: e instanceof SttError ? e.status : 500 }); }
}
