import { lettaCodeReady } from '../../../../src/services/letta-code/readiness';

/** GET /api/agents-lc/ready: Letta Code's readiness, from its /readyz. */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return Response.json({ ready: await lettaCodeReady() });
}
