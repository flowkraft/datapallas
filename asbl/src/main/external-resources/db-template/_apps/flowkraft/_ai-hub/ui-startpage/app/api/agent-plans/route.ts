import { lastWorked, listPlans } from '../../../src/services/agent-plans/planFiles';

/**
 * GET /api/agent-plans -> { rows: [{ path, shown, group, agent?, writer, title, done, total, modified }], last? }
 * The plans (src/services/agent-plans/planFiles.ts): the shared lobby's first, then each agent's office in the team's order; `last` the plan
 * the user worked on last (the AI Hub window's Plans tab opens on it). The Plans tab and the Plans view of /agents search and page them.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const rows = await listPlans();
    const last = lastWorked();
    return Response.json({ rows, ...(last && rows.some((r) => r.path === last) ? { last } : {}) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return Response.json({ error: `The plans could not be read: ${(e as Error)?.message || e}` }, { status: 503 });
  }
}
