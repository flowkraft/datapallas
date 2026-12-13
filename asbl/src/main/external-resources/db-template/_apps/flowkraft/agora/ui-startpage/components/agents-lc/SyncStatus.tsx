"use client";

/** The sync's state, above the Agents page's tabs: the hub creates and refreshes its agents by itself whenever Letta Code is ready.
 * Shown while it waits or runs, and when it failed: why, and when it tries again by itself (startupSync.ts). */
export type SyncStatusView = {
  phase: "waiting" | "syncing" | "done" | "failed";
  ready: boolean;
  finishedAt: number | null;
  current: string | null;
  done: number;
  total: number;
  errors: { key: string; error: string }[];
  /** How long until a failed sync is tried again by itself (ms, when the hub answered), else null. */
  retryInMs?: number | null;
};

/** "in 40 seconds", "in about 2 minutes", or "now". */
function after(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s <= 0) return "now";
  return s < 90 ? `in ${s} seconds` : `in about ${Math.round(s / 60)} minutes`;
}

export function SyncStatus({ sync }: { sync: SyncStatusView | null }) {
  if (!sync) return null;
  if (sync.phase === "done" && sync.ready) return null; // all good: nothing to say
  const box = "rounded-lg border px-4 py-3 text-sm";
  if (sync.phase === "waiting" || (!sync.ready && sync.phase !== "syncing"))
    return (
      <div id="agents-sync-status" className={`${box} border-base-300 bg-base-200/50 text-base-content/70`}>
        <span className="loading loading-spinner loading-xs mr-2" />
        Getting the agents ready…
      </div>
    );
  if (sync.phase === "syncing")
    return (
      <div id="agents-sync-status" className={`${box} border-info/40 bg-info/10`}>
        <div className="flex items-center gap-2 mb-2">
          <span className="loading loading-spinner loading-xs" />
          Setting up the agents{sync.current ? `: ${sync.current}` : ""} ({sync.done} of {sync.total})
        </div>
        <progress className="progress progress-info w-full" value={sync.done} max={Math.max(sync.total, 1)} />
      </div>
    );
  if (sync.phase === "failed")
    return (
      <div id="agents-sync-status" data-kind="failed" className={`${box} border-warning/40 bg-warning/10`}>
        <div>Setting up the agents did not work. Trying again {typeof sync.retryInMs === "number" ? after(sync.retryInMs) : "soon"}.</div>
        <ul className="mt-1 text-xs text-base-content/70" id="agents-sync-errors">
          {sync.errors.map((e) => <li key={e.key}>{e.key === "all" ? e.error : `${e.key}: ${e.error}`}</li>)}
        </ul>
      </div>
    );
  return null;
}
