import { loadSttModels, SttError } from '../../../../../src/services/voice/sttModels';

/** GET /api/voice-lc/stt/models?fresh=1 -> { models, at, stale? }: the voice account's speech to text models, live (kept 10 minutes; src/services/voice/sttModels.ts). */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try { return Response.json(await loadSttModels(new URL(req.url).searchParams.get('fresh') === '1')); }
  catch (e) { return Response.json({ error: (e as Error)?.message || String(e) }, { status: e instanceof SttError ? e.status : 500 }); }
}
