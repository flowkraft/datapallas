import { bodyOf } from '../../../../src/services/letta-code/debugRoutes';
import { clearRefused, forgetTruth, workingAgents } from '../../../../src/services/letta-code/live';

/**
 * POST /api/agents-debug/restart {force}: the hub's half of Restart Letta Code. Refused (409, with the names) while another
 * agent works, unless forced; otherwise the refusals the hub remembered are forgotten (they were about runs the restart ends)
 * and the browser asks the DataPallas backend to restart the service (lib/agents-debug/restartLettaCode.ts).
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const b = await bodyOf(request);
  const busy = await workingAgents().catch(() => [] as string[]);
  if (busy.length && b.force !== true) return Response.json({ busy }, { status: 409 });
  clearRefused();
  forgetTruth();
  return Response.json({ ok: true, cut: busy });
}
