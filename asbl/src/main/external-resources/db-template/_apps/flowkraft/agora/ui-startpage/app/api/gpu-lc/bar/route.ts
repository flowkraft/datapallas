import { status } from '../../../../src/services/gpu/llmGpu';
import { status as whisperStatus } from '../../../../src/services/gpu/whisperGpu';
import { sttModel } from '../../../../src/services/voice/hints';

/**
 * GET /api/gpu-lc/bar: what the one GPU bar shows on the hub's pages (components/gpu/GpuBar.tsx): each own GPU that bills now (running, or stopped
 * with its disk) or whose job is on its fallback, with its state and cost per hour. Empty while nothing bills.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export type BarMachine = { job: 'llm' | 'whisper'; label: string; phase: string; dph?: number; storageDph?: number; bills: boolean; onFallback: boolean; reason?: string; answering?: string };

export async function GET() {
  const machines: BarMachine[] = [];
  try {
    const st = await status();
    if (st.bills || st.route.onCloud) {
      machines.push({ job: 'llm', label: "Agents' GPU", phase: st.phase, dph: st.dph, storageDph: st.storageDph, bills: st.bills, onFallback: st.route.onCloud, reason: st.route.reason, answering: st.route.answering });
    }
  } catch { /* not readable now: not shown */ }
  try {
    const w = await whisperStatus();
    if (w.bills || w.onFallback) {
      machines.push({ job: 'whisper', label: 'Whisper GPU', phase: w.phase, dph: w.dph, storageDph: w.storageDph, bills: w.bills, onFallback: w.onFallback, reason: w.fallbackWhy, answering: `${sttModel()} on OpenRouter` });
    }
  } catch { /* not readable now: not shown */ }
  return Response.json({ machines });
}
