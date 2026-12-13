import type { NextRequest } from 'next/server';
import { agentRecordOf } from '../../../../src/services/letta-code/lettaData';
import { handleOf, modelInfo, thinkingOf } from '../../../../src/services/letta-code/modelChoice';
import { roomOf } from '../../../../src/services/voice/rooms';

/**
 * GET /api/agents-lc/thinking?agents=a,b[&room=<room>]: each agent's own model (its handle and name), its saved thinking level and the
 * levels its model offers; with a live call's or meeting's room, also what that call or meeting chose for it (`room`: its own model and
 * level for it only, roomChoices.ts; null: none). The call's bar and the meeting's cards (RoomModelPick.tsx).
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const keys = (q.get('agents') ?? '').split(',').filter((k) => /^[a-z0-9-]{1,40}$/.test(k)).slice(0, 8);
  const live = roomOf(String(q.get('room') ?? '').slice(0, 80));
  try {
    const rows = await Promise.all(keys.map(async (k) => {
      const a = await agentRecordOf(k);
      if (!a) return [k, null] as const;
      const model = handleOf(a);
      const [t, info] = await Promise.all([thinkingOf(a).catch(() => ({ set: null, levels: [] as string[] })), model ? modelInfo(model).catch(() => null) : null]);
      return [k, { model, label: info?.label ?? null, ...t, room: live && !live.ended ? live.choices.of(k) ?? null : null }] as const;
    }));
    return Response.json({ agents: Object.fromEntries(rows.filter(([, v]) => v)) });
  } catch (e) {
    return Response.json({ error: `The agents' server is not reachable: ${(e as Error)?.message || e}` }, { status: 502 });
  }
}
