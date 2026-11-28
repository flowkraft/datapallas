import type { NextRequest } from 'next/server';
import { isLlmAccount, listAccountModels } from '../../../../src/services/letta-code/aiProviders';
import { vastAccount } from '../../../../src/services/gpu/vast';

/**
 * GET /api/llm-lc/models?account=<id>: the account's models (the Test: a list-models call with its stored key). For Vast.ai, which has no models,
 * the Test reads the account's credit through the key-proxy's `vast` service: { models: [], credit }.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const account = request.nextUrl.searchParams.get('account') || '';
  try {
    if (account === 'vast' && !isLlmAccount(account)) return Response.json({ models: [], ...(await vastAccount()) });
    return Response.json({ models: await listAccountModels(account) });
  } catch (e) {
    return Response.json({ error: (e as Error)?.message || String(e) }, { status: 400 });
  }
}
