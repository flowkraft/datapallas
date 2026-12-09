import type { NextRequest } from 'next/server';
import { isLlmAccount, listAccountModels, mainModelHandle } from '../../../../src/services/letta-code/aiProviders';
import { listModels } from '../../../../src/services/letta-code/modelChoice';
import { vastAccount } from '../../../../src/services/gpu/vast';

/**
 * GET /api/llm-lc/models?account=<id>: the account's models (the Test: a list-models call with its stored key). For Vast.ai, which has no models,
 * the Test reads the account's credit through the key-proxy's `vast` service: { models: [], credit }.
 * GET /api/llm-lc/models?list=1&q=&page=: one page of the models the default model is chosen from (AI Providers' models window): every
 *   connected account's (Letta Code's own for an account with its own provider), searched, the default marked.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const account = q.get('account') || '';
  try {
    if (q.get('list') === '1') return Response.json(await listModels({ q: (q.get('q') ?? '').slice(0, 200), page: Number(q.get('page')) || 1, current: mainModelHandle(), forDefault: true }));
    if (account === 'vast' && !isLlmAccount(account)) return Response.json({ models: [], ...(await vastAccount()) });
    return Response.json({ models: await listAccountModels(account) });
  } catch (e) {
    return Response.json({ error: (e as Error)?.message || String(e) }, { status: 400 });
  }
}
