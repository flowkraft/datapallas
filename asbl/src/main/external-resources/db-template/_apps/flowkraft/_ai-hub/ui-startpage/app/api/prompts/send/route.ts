import { owners, promptText } from '../../../../src/services/prompts/prompts';
import { sendPrompt } from '../../../../src/services/prompts/send';

/**
 * POST /api/prompts/send  { owner, promptId, agentId } -> { ok } | { error }
 * The Send button of the Prompts tab: the prompt `promptId` of the file `owner` (an agent's key or "everyone") goes to the agent `agentId` as
 * a turn through its queue, detached; the answer is in the agent's chat.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store' };

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const owner = String(body?.owner ?? ''), promptId = String(body?.promptId ?? ''), agentId = String(body?.agentId ?? '');
  if (!owners().includes(owner)) return Response.json({ error: `There is no prompts file '${owner}'.` }, { status: 404, headers });
  try {
    const text = await promptText(owner, promptId);
    if (text === null) return Response.json({ error: `The prompt '${promptId}' does not exist.` }, { status: 404, headers });
    const r = await sendPrompt(text, agentId);
    return r.ok ? Response.json({ ok: true }, { headers }) : Response.json({ error: r.error }, { status: r.status, headers });
  } catch (e) { return Response.json({ error: `Could not send: ${String((e as Error).message || e)}` }, { status: 503, headers }); }
}
