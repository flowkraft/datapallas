import type { NextRequest } from 'next/server';
import { listAccountModels } from '../../../../src/services/letta-code/aiProviders';

/** GET /api/llm-lc/models?account=<id>: the account's models (the Test: a list-models call with its stored key). */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    return Response.json({ models: await listAccountModels(request.nextUrl.searchParams.get('account') || '') });
  } catch (e) {
    return Response.json({ error: (e as Error)?.message || String(e) }, { status: 400 });
  }
}
