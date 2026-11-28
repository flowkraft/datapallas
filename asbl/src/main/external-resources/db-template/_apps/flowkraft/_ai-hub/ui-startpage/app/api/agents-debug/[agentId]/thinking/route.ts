import { agentOfUrl, bodyOf, fail } from '../../../../../src/services/letta-code/debugRoutes';
import { saveAgentEffort } from '../../../../../src/services/letta-code/modelChoice';

/** POST /api/agents-debug/<agent>/thinking {level}: saves the agent's thinking level (one its model offers). */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request, { params }: { params: Promise<{ agentId: string }> }) {
  const k = await agentOfUrl((await params).agentId);
  if (k instanceof Response) return k;
  const level = String((await bodyOf(request)).level || '').slice(0, 20);
  if (!/^[a-z]+$/.test(level)) return Response.json({ error: 'Which level?' }, { status: 400 });
  try { await saveAgentEffort(k.a.id, level); return Response.json({ level }); } catch (e) { return fail(e, 400); }
}
