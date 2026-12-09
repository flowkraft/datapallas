import { workerAuthorized } from '../../../../../src/services/voice/livekit';
import { loadDoc } from '../../../../../src/services/voice/voiceSettings';

/** GET /api/voice/worker/settings (the voice worker, its key) -> { doc }: the voice settings document (engine, each agent's voice). */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  if (!workerAuthorized(req)) return Response.json({ error: 'wrong key' }, { status: 401 });
  return Response.json({ doc: loadDoc() }, { headers: { 'Cache-Control': 'no-store' } });
}
