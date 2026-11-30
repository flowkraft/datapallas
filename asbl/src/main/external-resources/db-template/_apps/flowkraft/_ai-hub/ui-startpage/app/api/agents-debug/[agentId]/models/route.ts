import type { NextRequest } from 'next/server';
import { agentOfUrl, bodyOf, fail } from '../../../../../src/services/letta-code/debugRoutes';
import { BusyAgent, listModels, saveAgentModel } from '../../../../../src/services/letta-code/modelChoice';
import { forgetNewborn } from '../../../../../src/services/letta-code/context';

/**
 * GET /api/agents-debug/<agent>/models?q=&page=[&current=<model>]: one page of the connected accounts' models (searched by name), the
 * agent's own marked (`current`: the one it runs on in a call or meeting, RoomModelPick.tsx).
 * POST {model}: gives the agent that model (refused while it works); its thinking level is kept when the new model offers it.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type P = { params: Promise<{ agentId: string }> };

export async function GET(request: NextRequest, { params }: P) {
  const k = await agentOfUrl((await params).agentId);
  if (k instanceof Response) return k;
  const q = request.nextUrl.searchParams;
  try { return Response.json(await listModels({ q: q.get('q') ?? '', page: Number(q.get('page')) || 1, current: q.get('current')?.slice(0, 200) || (k.a.model ?? null) })); }
  catch (e) { return fail(e); }
}

export async function POST(request: Request, { params }: P) {
  const k = await agentOfUrl((await params).agentId);
  if (k instanceof Response) return k;
  const model = String((await bodyOf(request)).model || '').slice(0, 200);
  if (!model) return Response.json({ error: 'Which model?' }, { status: 400 });
  try {
    const r = await saveAgentModel(k.a.id, k.def.key, model);
    forgetNewborn(k.def.key);
    return Response.json(r);
  } catch (e) { return fail(e, e instanceof BusyAgent ? 409 : 400); }
}
