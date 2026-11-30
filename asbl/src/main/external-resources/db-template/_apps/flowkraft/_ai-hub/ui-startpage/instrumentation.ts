/**
 * Runs once when the AI Hub server starts (the Next.js instrumentation hook).
 *
 * The agents on Letta Code are set up from here: the sync runs each time Letta Code becomes ready
 * (src/services/letta-code/startupSync.ts), so there is no Provision button. The own GPUs' loop starts here too (src/services/gpu), and the
 * meetings a restart cut off are closed the usual way once the agents are ready (src/services/voice/lost.ts).
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { startSyncLoop } = await import('./src/services/letta-code/startupSync');
  startSyncLoop();
  // the key-proxy's services of every connected account (an installation from before they came), and the own GPUs' loop
  const { ensureAccountServices } = await import('./src/services/letta-code/aiProviders');
  ensureAccountServices();
  const { ensureLoop } = await import('./src/services/gpu/llmGpu');
  ensureLoop();
  const whisper = await import('./src/services/gpu/whisperGpu');
  whisper.ensureLoop();
  const { closeLostMeetingsAtStart } = await import('./src/services/voice/lost');
  void closeLostMeetingsAtStart().catch(() => {});
  // the Actions window's turns a restart ended: failed (src/services/agent-actions/actions.ts)
  try { (await import('./src/services/agent-actions/actions')).failUnfinishedAtStart(); } catch (e) { console.warn(`[actions] ${(e as Error).message}`); }
}
