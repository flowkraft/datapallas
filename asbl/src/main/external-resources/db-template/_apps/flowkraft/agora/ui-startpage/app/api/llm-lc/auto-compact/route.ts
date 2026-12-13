import { autoCompactView, setGlobal, setOwn } from '../../../../src/services/letta-code/autoCompact';

/**
 * AI Providers, Auto Compact (where the agents compact their conversation; /autocompact in a chat does the same):
 *   GET  -> { global, stored, default, min, agents }: the global value (null: off; `stored` false: the default), and each agent's point,
 *           where it comes from (own, its model's default, global, off) and its model's window
 *   POST { action: "global", value } (a size such as "160k", "off" or "default") | { action: "own", value, agents } (each of the
 *        agents ticked gets its own value) | { action: "remove", agents } (they follow the global value again) -> the view
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const agentsOf = (v: unknown): string[] => (Array.isArray(v) ? v.filter((k): k is string => typeof k === 'string' && /^[a-z0-9-]{1,40}$/.test(k)).slice(0, 10) : []);

export async function GET() {
  try { return Response.json(await autoCompactView()); }
  catch (e) { return Response.json({ error: `The agents' server is not reachable: ${(e as Error)?.message || e}` }, { status: 502 }); }
}

export async function POST(request: Request) {
  let body: Record<string, unknown> | null;
  try { body = await request.json(); } catch { return Response.json({ error: 'The request body is not JSON.' }, { status: 400 }); }
  const value = typeof body?.value === 'string' ? body.value.slice(0, 20) : '';
  try {
    if (body?.action === 'global') { if (!value) throw new Error('Which value?'); await setGlobal(value); }
    else if (body?.action === 'own') { if (!value) throw new Error('Which value?'); await setOwn(agentsOf(body.agents), value); }
    else if (body?.action === 'remove') await setOwn(agentsOf(body.agents), null);
    else return Response.json({ error: 'action is global, own or remove.' }, { status: 400 });
    return Response.json(await autoCompactView());
  } catch (e) {
    return Response.json({ error: (e as Error)?.message || String(e) }, { status: 400 });
  }
}
