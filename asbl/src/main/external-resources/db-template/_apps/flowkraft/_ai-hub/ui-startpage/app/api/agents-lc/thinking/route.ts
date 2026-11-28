import type { NextRequest } from 'next/server';
import { agentRecordOf } from '../../../../src/services/letta-code/lettaData';
import { handleOf, thinkingOf } from '../../../../src/services/letta-code/modelChoice';

/** GET /api/agents-lc/thinking?agents=a,b: each agent's model, its thinking level and the levels its model offers (a meeting's cards). */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const keys = (request.nextUrl.searchParams.get('agents') ?? '').split(',').filter((k) => /^[a-z0-9-]{1,40}$/.test(k)).slice(0, 8);
  try {
    const rows = await Promise.all(keys.map(async (k) => {
      const a = await agentRecordOf(k);
      return [k, a ? { model: handleOf(a), ...(await thinkingOf(a).catch(() => ({ set: null, levels: [] as string[] }))) } : null] as const;
    }));
    return Response.json({ agents: Object.fromEntries(rows.filter(([, v]) => v)) });
  } catch (e) {
    return Response.json({ error: `Letta Code is not reachable: ${(e as Error)?.message || e}` }, { status: 502 });
  }
}
