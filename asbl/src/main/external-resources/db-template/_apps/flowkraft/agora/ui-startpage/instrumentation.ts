/**
 * Runs once when the Agora server starts (the Next.js instrumentation hook).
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
  // the agents' messages to each other: the key-proxy's /_a2a set up, and the exchanges a restart cut off taken up again (src/services/a2a/a2a.ts)
  try {
    const hub = (process.env.AGORA_INTERNAL_URL || 'http://datapallas-agora-fe:3000').replace(/\/+$/, '');
    (await import('./src/services/letta-code/aiProviders')).writeA2aProxy(`${hub}/api/a2a-agent`);
  } catch (e) { console.warn(`[a2a] the key-proxy's /_a2a was not written: ${(e as Error).message}`); }
  // the private query went in 16.7.5: its entries go from the key-proxy's files (aiProviders.ts forgetPrivateQuery)
  try { (await import('./src/services/letta-code/aiProviders')).forgetPrivateQuery(); } catch (e) { console.warn(`[key-proxy] privateQuery stays in its files for now: ${(e as Error).message}`); }
  void import('./src/services/a2a/a2a').then((a) => a.recoverAtStart()).then((n) => { if (n) console.log(`[a2a] ${n} exchange(s) cut off by a restart taken up again`); }, (e) => console.warn(`[a2a] ${(e as Error).message}`));
}
