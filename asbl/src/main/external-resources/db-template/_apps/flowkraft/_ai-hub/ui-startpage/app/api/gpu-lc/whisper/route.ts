import { destroyAll, GpuError, resume, saveSettings, startWith, status, stop } from '../../../../src/services/gpu/whisperGpu';

/**
 * The own GPU Whisper (Own GPUs in AI Providers; src/services/gpu/whisperGpu.ts).
 *   GET  -> its state and its settings
 *   POST { action: "start", offer } | { action: "resume" } | { action: "stop" } | { action: "destroy" } | { action: "settings", settings }  -> the state after it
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
      default: return Response.json({ error: 'Unknown action.' }, { status: 400 });
    }
    return Response.json(await status());
  } catch (e) { return failed(e); }
}
