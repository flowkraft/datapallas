import { teamOverview } from '../../../src/services/letta-code/agentInfo';
import { syncStatus } from '../../../src/services/letta-code/startupSync';

/** GET /api/agents-lc: the team's cards (the shown agents, with what Letta Code knows of each) and the state of the sync. */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return Response.json({ ...(await teamOverview()), sync: syncStatus() });
}
