import { listAgentDefs } from "../../agents-lc/registry";
import { syncAll, type SyncResult } from "./agentSync";
import { lettaCodeReady } from "./readiness";

/*
 * The hub creates and refreshes its agents by itself: no Provision button. Whenever Letta Code becomes ready (the hub's start,
 * and every start of Letta Code after it, a restart from AI Providers too) the sync runs once (agentSync.ts: missing agents
 * created, skills and persona refreshed, learned memory and history never touched). The Agents page shows its progress and
 * errors from syncStatus(); `npm run agents-lc:sync` stays for developers.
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
};

type Loop = { status: SyncStatus; timer: ReturnType<typeof setTimeout> | null; running: Promise<void> | null };
const G = globalThis as unknown as { __hubSyncLoop?: Loop };
const fresh = (): SyncStatus => ({ phase: "waiting", ready: false, startedAt: null, finishedAt: null, current: null, done: 0, total: 0, results: [], errors: [] });
const loop = (): Loop => (G.__hubSyncLoop ??= { status: fresh(), timer: null, running: null });

export const syncStatus = (): SyncStatus => structuredClone(loop().status);

/** One sync now, with its progress in syncStatus(). A second call while one runs waits for that one. */
export function runSync(deps: { sync?: typeof syncAll } = {}): Promise<void> {
  const l = loop();
  if (l.running) return l.running;
  const sync = deps.sync ?? syncAll;
  Object.assign(l.status, { phase: "syncing", startedAt: Date.now(), finishedAt: null, current: null, done: 0, total: listAgentDefs().length, results: [], errors: [] });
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
      l.running = null;
    }
  })();
  return l.running;
}

/**
 * Watches Letta Code's readiness every `everyMs` and runs the sync each time it turns ready (it was not ready at the last check, or
 * this is the first check). Started once from instrumentation.ts; a second call does nothing.
 */
export function startSyncLoop(opts: { everyMs?: number; ready?: () => Promise<boolean>; sync?: typeof syncAll } = {}): void {
  const l = loop();
  if (l.timer) return;
  const everyMs = opts.everyMs ?? 10_000;
  const ready = opts.ready ?? (() => lettaCodeReady());
  const tick = async () => {
    try {
      const now = await ready();
      const was = l.status.ready;
      l.status.ready = now;
      if (now && !was) await runSync({ sync: opts.sync });
    } catch { /* the next tick asks again */ }
    l.timer = setTimeout(tick, everyMs);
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
