import type { NextRequest } from 'next/server';
import { pageEvents, type EventType } from '../../../../src/services/letta-code/events';
import { debugAgentKeys } from '../../../../src/services/letta-code/lettaData';
import { fail } from '../../../../src/services/letta-code/debugRoutes';

/** GET /api/agents-debug/events?agent=&types=Compaction,Tool%20call&q=&page=&size=: Other Events, newest first (q: %like% text). */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TYPES: EventType[] = ['Compaction', 'Tool call'];

export async function GET(request: NextRequest) {
  const p = request.nextUrl.searchParams;
  const agent = p.get('agent') || undefined;
  if (agent && !debugAgentKeys().includes(agent)) return Response.json({ error: `There is no agent "${agent.slice(0, 40)}".` }, { status: 404 });
  const types = (p.get('types') ?? TYPES.join(',')).split(',').filter((t): t is EventType => (TYPES as string[]).includes(t));
  try {
    return Response.json(await pageEvents({ agent, types, q: (p.get('q') ?? '').slice(0, 200), page: Number(p.get('page')) || 1, size: Math.min(100, Math.max(1, Number(p.get('size')) || 10)) }));
  } catch (e) { return fail(e); }
}
