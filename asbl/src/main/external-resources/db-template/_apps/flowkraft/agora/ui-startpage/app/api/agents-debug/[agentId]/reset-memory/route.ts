import { agentOfUrl, bodyOf, fail } from '../../../../../src/services/letta-code/debugRoutes';
import { forgetTranscriptFacts } from '../../../../../src/services/letta-code/events';
import { resetMemory } from '../../../../../src/services/letta-code/memoryReset';

/**
 * POST /api/agents-debug/<agent>/reset-memory {apply, wipe?}: Reset Memory to Its Initial State for this agent. apply=false says
 * what would change; wipe also deletes its memory's git history, its transcripts and the history backups (no way back).
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request, { params }: { params: Promise<{ agentId: string }> }) {
  const k = await agentOfUrl((await params).agentId);
  if (k instanceof Response) return k;
  const b = await bodyOf(request);
  try {
    const plan = await resetMemory(k.def.key, b.apply === true, b.apply === true && b.wipe === true);
    if (plan.applied) forgetTranscriptFacts();
    return Response.json(plan);
  } catch (e) { return fail(e); }
}
