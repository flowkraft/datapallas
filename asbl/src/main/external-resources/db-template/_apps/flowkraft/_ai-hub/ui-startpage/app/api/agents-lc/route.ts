import { teamOverview } from '../../../src/services/letta-code/agentInfo';
import { syncStatus } from '../../../src/services/letta-code/startupSync';
import { mainAccount, mainModelName } from '../../../src/services/letta-code/aiProviders';

/** GET /api/agents-lc: the team's cards (the shown agents, with what Letta Code knows of each), the state of the sync, and whether the
 * agents' main model is chosen (AI Providers): without it the agents cannot answer. */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return Response.json({ ...(await teamOverview()), sync: syncStatus(), hasMainModel: !!(mainAccount() && mainModelName()) });
}
