import { liveRows } from '../../../../src/services/letta-code/live';
import { fail } from '../../../../src/services/letta-code/debugRoutes';

/** GET /api/agents-debug/live: what each agent (all six) is doing this moment: working, waiting, stuck or idle, asked every 2 s. */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try { return Response.json({ rows: await liveRows() }); } catch (e) { return fail(e); }
}
