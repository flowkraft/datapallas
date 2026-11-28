import { toolsAllowed, toolsAnswer } from '../../../../src/services/sensitive/pad';

/**
 * POST /api/sensitive/tools: the key-proxy's door to the sensitive-data pad (src/services/sensitive/pad.ts toolsAnswer), with the tools key
 * (x-sensitive-key) that no agent holds. Open past the sign-in (middleware ALWAYS_PUBLIC): the key is the check. 404 while AGENTS_SENSITIVE_PAD is off.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const r = toolsAnswer(toolsAllowed(req), b && typeof b === 'object' ? b : {});
  return Response.json(r.body, { status: r.status, headers: { 'Cache-Control': 'no-store' } });
}
