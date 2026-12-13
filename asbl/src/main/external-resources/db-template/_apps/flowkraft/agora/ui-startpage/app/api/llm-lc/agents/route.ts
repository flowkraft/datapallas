import type { NextRequest } from 'next/server';
import { isLlmAccount, mainAccount, modelHandle } from '../../../../src/services/letta-code/aiProviders';
import { agentModels, modelInfo } from '../../../../src/services/letta-code/modelChoice';

/**
 * AI Providers, The agents' model:
 *   GET               -> { agents }: each shown agent's model and thinking effort (the levels its model offers), on the default or not, busy
 *   GET ?levels=<model>&account=<id> -> { levels, label, context }: the thinking levels Letta Code offers for that account's model (none:
 *                       no level to choose), its name as people read it and its context window (Letta Code's list; null when it has
 *                       none); without account, the main account's
 * An agent's own model and effort are saved through /api/agents-debug/<agent>/models and /thinking (the agent page's Details and Debug tabs).
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const model = request.nextUrl.searchParams.get('levels');
  try {
    if (model !== null) {
      const account = request.nextUrl.searchParams.get('account') || mainAccount();
      return Response.json(/^\S{1,200}$/.test(model) && account && isLlmAccount(account) ? await modelInfo(modelHandle(account, model, account)) : { levels: [], label: null, context: null });
    }
    return Response.json({ agents: await agentModels() });
  } catch (e) {
    return Response.json({ error: `The agents' server is not reachable: ${(e as Error)?.message || e}` }, { status: 502 });
  }
}
