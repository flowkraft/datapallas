/*
 * Restarting Letta Code from the browser, through the DataPallas backend's services API (the hub reaches it with /api/dp, the
 * caller's own session): the same call AI Providers makes after a model change, and Agents Events & Debug's Restart Letta Code
 * (refused first by the hub while another agent works, unless forced: POST /api/agents-debug/restart).
 */

/** Asks the DataPallas backend to restart the letta-code service; true when it accepted. */
export async function restartLettaCode(): Promise<boolean> {
  try {
    const r = await fetch("/api/dp/system/services/execute", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ command: "system service app restart letta-code" }),
    });
    return r.ok;
  } catch { return false; }
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Waits until Letta Code answers again (its readiness), at most `maxMs`. */
export async function waitForLettaCode(alive: () => boolean = () => true, maxMs = 180_000): Promise<boolean> {
  const t0 = Date.now();
  await pause(3000); // the old one still answers for a moment
  while (alive() && Date.now() - t0 < maxMs) {
    try { if ((await (await fetch("/api/agents-lc/ready", { cache: "no-store" })).json()).ready === true) return true; } catch { /* restarting */ }
    await pause(2000);
  }
  return false;
}

/** The names of the agents that work, as the question says them. */
export const workingText = (names: string[]) =>
  `${names.map((n) => n.charAt(0).toUpperCase() + n.slice(1)).join(", ")} ${names.length === 1 ? "is" : "are"} working: a restart cuts ${names.length === 1 ? "its" : "their"} run.`;

/** The whole Restart Letta Code: the hub's check (busy agents), the restart, and the wait. */
export async function restartFromDebug(force: boolean, alive: () => boolean = () => true): Promise<{ ok: true } | { busy: string[] } | { error: string }> {
  try {
    const r = await fetch("/api/agents-debug/restart", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ force }) });
    const j = await r.json().catch(() => ({}));
    if (r.status === 409 && Array.isArray(j.busy)) return { busy: j.busy };
    if (!r.ok) return { error: j.error || `HTTP ${r.status}` };
  } catch (e) { return { error: (e as Error).message }; }
  if (!(await restartLettaCode())) return { error: "The DataPallas backend did not restart Letta Code (is it running, and are you signed in as an administrator?)." };
  return (await waitForLettaCode(alive)) ? { ok: true } : { error: "Letta Code did not come back within 3 minutes." };
}
