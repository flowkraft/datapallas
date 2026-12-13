import { listAgentDefs } from "../../agents-lc/registry";
import { syncAll, type SyncResult } from "./agentSync";
import { lettaCodeReady } from "./readiness";

/*
 * The hub creates and refreshes its agents by itself: no Provision button. Whenever Letta Code becomes ready (the hub's start,
 * and every start of Letta Code after it, a restart from AI Providers too) the sync runs once (agentSync.ts: missing agents
 * created and given their memory, once; the memory and history of an agent that exists never touched, but for a retired skill's copy: seedPlan.ts). The Agents
 * page shows its progress and errors from syncStatus(); `npm run agents-lc:sync` stays for developers.
 *
 * Steady on purpose (2026-12-13). The Agora opens before Letta Code, which DataPallas sets up after it in the background, so
 * the sync often first runs while the agents' services are still settling:
 * - a sync that failed is tried again by itself, after a growing pause (RETRY_PAUSES_MS), and the Agents page says so and why;
 *   before, it stayed failed, unseen, until the next start of Letta Code;
 * - Letta Code counts as down only after DOWN_AFTER failed readiness checks in a row, asked again soon after a failed one: one slow
 *   check (a long turn keeping it busy) no longer marks it down, which made every door answer "still preparing" and ran the sync
 *   again when it answered; a real restart is still seen within seconds, so the sync still runs after it.
 */

export type SyncPhase = "waiting" | "syncing" | "done" | "failed";
export type SyncStatus = {
  phase: SyncPhase;
  /** Letta Code answered /readyz at the last check. */
  ready: boolean;
  startedAt: number | null;
  finishedAt: number | null;
  /** The agent the sync is on now (syncing only). */
  current: string | null;
  done: number;
  total: number;
  results: Pick<SyncResult, "key" | "action">[];
  errors: { key: string; error: string }[];
  /** How many syncs in a row have failed (0 after one that worked). */
  failures: number;
  /** When a failed sync is tried again by itself (ms), else null. */
  retryAt: number | null;
};

/** The pauses before a failed sync is tried again: the first failure waits the first, and so on; the last one repeats. */
export const RETRY_PAUSES_MS = [30_000, 60_000, 120_000, 300_000, 600_000];
/** Failed readiness checks in a row before Letta Code counts as down. */
export const DOWN_AFTER = 3;

type Loop = { status: SyncStatus; timer: ReturnType<typeof setTimeout> | null; running: Promise<void> | null; failedChecks: number; pauses: number[] };
const G = globalThis as unknown as { __hubSyncLoop?: Loop };
const fresh = (): SyncStatus => ({ phase: "waiting", ready: false, startedAt: null, finishedAt: null, current: null, done: 0, total: 0, results: [], errors: [], failures: 0, retryAt: null });
const loop = (): Loop => (G.__hubSyncLoop ??= { status: fresh(), timer: null, running: null, failedChecks: 0, pauses: RETRY_PAUSES_MS });

/** The status as read, with how long until a failed sync is tried again, by the hub's clock (the browser's may differ). */
export type SyncStatusRead = SyncStatus & { retryInMs: number | null };
export const syncStatus = (): SyncStatusRead => {
  const s = structuredClone(loop().status);
  return { ...s, retryInMs: s.retryAt === null ? null : Math.max(0, s.retryAt - Date.now()) };
};

/** One sync now, with its progress in syncStatus(). A second call while one runs waits for that one. */
export function runSync(deps: { sync?: typeof syncAll } = {}): Promise<void> {
  const l = loop();
  if (l.running) return l.running;
  const sync = deps.sync ?? syncAll;
  Object.assign(l.status, { phase: "syncing", startedAt: Date.now(), finishedAt: null, current: null, done: 0, total: listAgentDefs().length, results: [], errors: [], retryAt: null });
  l.running = (async () => {
    try {
      const { results, errors } = await sync((e) => {
        if (e.step === "start") l.status.current = e.key;
        else { l.status.done += 1; if (e.step === "error") l.status.errors.push({ key: e.key, error: e.error ?? "failed" }); }
      });
      l.status.results = results.map((r) => ({ key: r.key, action: r.action }));
      l.status.errors = errors.map((e) => ({ key: e.key, error: e.error }));
      l.status.phase = errors.length ? "failed" : "done";
    } catch (e) {
      l.status.errors = [{ key: "all", error: (e as Error)?.message || String(e) }];
      l.status.phase = "failed";
    } finally {
      l.status.current = null;
      l.status.finishedAt = Date.now();
      // a failed sync is tried again by itself (the loop's tick), each time after a longer pause
      l.status.failures = l.status.phase === "failed" ? l.status.failures + 1 : 0;
      l.status.retryAt = l.status.phase === "failed" ? l.status.finishedAt + l.pauses[Math.min(l.status.failures, l.pauses.length) - 1] : null;
      l.running = null;
    }
  })();
  return l.running;
}

/**
 * Watches Letta Code's readiness every `everyMs` and runs the sync each time it turns ready (it was not ready at the last check, or
 * this is the first check), and again when a failed one is due (`retryAt`). A failed check is asked again after `recheckMs`, and only
 * DOWN_AFTER failed checks in a row make it not ready (see the top of this file). Started once from instrumentation.ts; a second call
 * does nothing. `retryPausesMs`: tests' own, shorter pauses.
 */
export function startSyncLoop(opts: { everyMs?: number; recheckMs?: number; ready?: () => Promise<boolean>; sync?: typeof syncAll; retryPausesMs?: number[] } = {}): void {
  const l = loop();
  if (l.timer) return;
  const everyMs = opts.everyMs ?? 10_000;
  const recheckMs = opts.recheckMs ?? 2_000;
  const ready = opts.ready ?? (() => lettaCodeReady());
  if (opts.retryPausesMs?.length) l.pauses = opts.retryPausesMs;
  const tick = async () => {
    let next = everyMs;
    try {
      const answered = await ready().catch(() => false);
      const was = l.status.ready;
      if (answered) {
        l.failedChecks = 0;
        l.status.ready = true;
        if (!was) await runSync({ sync: opts.sync }); // it turned ready: Letta Code (re)started
        else if (l.status.phase === "failed" && l.status.retryAt !== null && Date.now() >= l.status.retryAt) await runSync({ sync: opts.sync });
      } else {
        l.failedChecks += 1;
        if (l.failedChecks >= DOWN_AFTER) l.status.ready = false;
        else next = recheckMs; // one slow or failed check: asked again soon, before it counts as down
      }
    } catch { /* the next tick asks again */ }
    l.timer = setTimeout(tick, next);
    (l.timer as { unref?: () => void }).unref?.();
  };
  l.timer = setTimeout(tick, 0);
  (l.timer as { unref?: () => void }).unref?.();
}

/** Stops the loop (tests). */
export function stopSyncLoop(): void {
  const l = loop();
  if (l.timer) clearTimeout(l.timer);
  G.__hubSyncLoop = undefined;
}
