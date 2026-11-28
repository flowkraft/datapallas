import type { NextRequest } from 'next/server';
import { LETTA_PROVIDER } from '../../../../src/services/letta-code/aiProviders';
import { agentModels, levelsOf } from '../../../../src/services/letta-code/modelChoice';

/**
 * AI Providers, The agents' model:
 *   GET               -> { agents }: each shown agent's model and thinking effort (the levels its model offers), on the default or not, busy
 *   GET ?levels=<model> -> { levels }: the thinking levels a model of the main account offers (none: it has none)
 * An agent's own model and effort are saved through /api/agents-debug/<agent>/models and /thinking (the debug page's).
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const model = request.nextUrl.searchParams.get('levels');
  try {
    if (model !== null) return Response.json({ levels: /^\S{1,200}$/.test(model) ? await levelsOf(`${LETTA_PROVIDER}/${model}`) : [] });
    return Response.json({ agents: await agentModels() });
  } catch (e) {
    return Response.json({ error: `Letta Code is not reachable: ${(e as Error)?.message || e}` }, { status: 502 });
  }
}
