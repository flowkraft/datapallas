import { destroyAll, GpuError, resume, saveSettings, saveVllm, startWith, status, stop } from '../../../../src/services/gpu/llmGpu';

/**
 * The agents' model GPU (Own GPUs in AI Providers; src/services/gpu/llmGpu.ts).
 *   GET  -> its state, its settings, the models it can serve, where the agents' requests go now
 *   POST { action: "start", offer } | { action: "resume" } | { action: "stop" } | { action: "destroy" } | { action: "settings", settings }
 *        | { action: "vllm", model, text } | { action: "vllm", model, reset: true }    -> the state after it
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const failed = (e: unknown) => Response.json({ error: (e as Error)?.message || String(e) }, { status: e instanceof GpuError ? e.status : 500 });

export async function GET() {
  try { return Response.json(await status()); } catch (e) { return failed(e); }
}

export async function POST(request: Request) {
  let b: Record<string, unknown> | null;
  try { b = await request.json(); } catch { return Response.json({ error: 'The request body is not JSON.' }, { status: 400 }); }
  try {
    switch (b?.action) {
      case 'start': await startWith(b.offer as Parameters<typeof startWith>[0]); break;
      case 'resume': await resume(); break;
      case 'stop': await stop(); break;
      case 'destroy': await destroyAll(); break;
      case 'settings': await saveSettings((b.settings ?? {}) as Parameters<typeof saveSettings>[0]); break;
      case 'vllm': await saveVllm(String(b.model ?? ''), b.reset === true ? null : String(b.text ?? '')); break;
      default: return Response.json({ error: 'Unknown action.' }, { status: 400 });
    }
    return Response.json(await status());
  } catch (e) { return failed(e); }
}
