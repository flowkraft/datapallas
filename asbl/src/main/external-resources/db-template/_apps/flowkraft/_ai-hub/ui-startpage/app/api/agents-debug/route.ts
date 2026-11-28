import { glanceRows } from '../../../src/services/letta-code/debugView';
import { fail } from '../../../src/services/letta-code/debugRoutes';

/** GET /api/agents-debug: Agents Events & Debug, one row per agent (all six): model, thinking, context, newborn context, compactions, tool calls, last run. */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try { return Response.json({ agents: await glanceRows() }); } catch (e) { return fail(e); }
}
