import { listAgentDefs } from '../../../../../src/agents-lc/registry';
import { workerAuthorized } from '../../../../../src/services/voice/livekit';

/** GET /api/voice/worker/agents (the voice worker, its key) -> { agents: [{ key, displayName, aliases, description, voiceId, vocabulary }] } */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  if (!workerAuthorized(req)) return Response.json({ error: 'wrong key' }, { status: 401 });
  const agents = listAgentDefs().map((d) => ({ key: d.key, displayName: d.displayName, aliases: d.aliases ?? [], description: d.description, voiceId: d.voice?.voiceId || d.key, vocabulary: d.voice?.vocabulary ?? [] }));
  return Response.json({ agents }, { headers: { 'Cache-Control': 'no-store' } });
}
