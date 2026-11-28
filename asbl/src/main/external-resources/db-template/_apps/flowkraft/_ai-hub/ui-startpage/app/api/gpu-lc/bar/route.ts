import { status } from '../../../../src/services/gpu/llmGpu';

/**
 * GET /api/gpu-lc/bar: what the one GPU bar shows on the hub's pages (components/gpu/GpuBar.tsx): each own GPU that bills now (running, or stopped
 * with its disk) or whose job is on its fallback, with its state and cost per hour. Empty while nothing bills.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export type BarMachine = { job: 'llm' | 'whisper'; label: string; phase: string; dph?: number; storageDph?: number; bills: boolean; onFallback: boolean; reason?: string; answering?: string };

export async function GET() {
  try {
    const st = await status();
    const machines: BarMachine[] = [];
    if (st.bills || st.route.onCloud) {
      machines.push({ job: 'llm', label: "Agents' GPU", phase: st.phase, dph: st.dph, storageDph: st.storageDph, bills: st.bills, onFallback: st.route.onCloud, reason: st.route.reason, answering: st.route.answering });
    }
    return Response.json({ machines });
  } catch {
    return Response.json({ machines: [] });
  }
}
