/**
 * Runs once when the AI Hub server starts (the Next.js instrumentation hook).
 *
 * The agents on Letta Code are set up from here: the sync runs each time Letta Code becomes ready
 * (src/services/letta-code/startupSync.ts), so there is no Provision button.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { startSyncLoop } = await import('./src/services/letta-code/startupSync');
  startSyncLoop();
}
