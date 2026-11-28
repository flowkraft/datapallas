import { agentOfUrl, bodyOf, fail } from '../../../../../src/services/letta-code/debugRoutes';
import { cleanAgent } from '../../../../../src/services/letta-code/systemClean';
import { forgetTranscriptFacts } from '../../../../../src/services/letta-code/events';
import { cleanOlderThan, HistoryEditError, UNIT_MS, type Unit } from '../../../../../src/services/letta-code/historyEdit';
import { withAgentTurn } from '../../../../../src/services/letta-code/queue';

/**
 * POST /api/agents-debug/<agent>/history-clean {n, unit: hours | days | weeks | months, apply, all?}: the stored messages older
 * than n units (all: every conversation emptied, as Clean The Message History for this agent). apply=false only counts.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request, { params }: { params: Promise<{ agentId: string }> }) {
  const k = await agentOfUrl((await params).agentId);
  if (k instanceof Response) return k;
  const b = await bodyOf(request);
  const apply = b.apply === true;
  if (b.all === true) {
    const row = await cleanAgent('history', k.def.key, apply, false);
    return row.error ? Response.json({ error: row.error }, { status: 502 }) : Response.json({ all: true, total: row.total, summaries: row.summaries, conversations: row.conversations, oldest: row.oldest, matching: row.total, removed: row.removed, toolOutputs: row.toolOutputs });
  }
  const unit = String(b.unit || '') as Unit;
  if (!(unit in UNIT_MS)) return Response.json({ error: 'The unit must be hours, days, weeks or months.' }, { status: 400 });
  try {
    const run = () => cleanOlderThan(k.a.id, Number(b.n), unit, apply);
    const r = apply ? await withAgentTurn(k.def.key, 'system', run, { label: 'cleaning older messages' }) : await run();
    if (apply) forgetTranscriptFacts();
    return Response.json({ ...r, removed: r.removed.length });
  } catch (e) { return fail(e, e instanceof HistoryEditError ? 400 : 502); }
}
