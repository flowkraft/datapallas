import { a2aCleanInfo, cleanA2a } from '../../../../src/services/a2a/a2a';

/**
 * Delete All Agent2Agent Messages (Manage Skills & Clean The System): the log of the agents' messages to each other.
 *   GET  -> { messages, pending }: how many there are, and how many are still on their way
 *   POST -> { deleted }: all deleted; refused (409) while one is on its way. The agents' own conversations keep what they said.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return Response.json(a2aCleanInfo(), { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST() {
  try {
    const r = cleanA2a();
    return r.ok ? Response.json({ deleted: r.deleted }) : Response.json({ error: `${r.pending} message(s) are still on their way: try again when they are answered.`, pending: r.pending }, { status: 409 });
  } catch (e) { return Response.json({ error: (e as Error)?.message || String(e) }, { status: 500 }); }
}
