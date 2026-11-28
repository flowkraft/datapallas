"use client";

/** The sync's state, above the Agents page's tabs: the hub creates and refreshes its agents by itself whenever Letta Code is ready.
 * Shown while it waits or runs; a failed one is not shown. */
export type SyncStatusView = {
  phase: "waiting" | "syncing" | "done" | "failed";
  ready: boolean;
  finishedAt: number | null;
  current: string | null;
  done: number;
  total: number;
  errors: { key: string; error: string }[];
};

export function SyncStatus({ sync }: { sync: SyncStatusView | null }) {
  if (!sync) return null;
  if (sync.phase === "done" && sync.ready) return null; // all good: nothing to say
  const box = "rounded-lg border px-4 py-3 text-sm";
  if (sync.phase === "waiting" || (!sync.ready && sync.phase !== "syncing"))
    return (
      <div id="agents-sync-status" className={`${box} border-base-300 bg-base-200/50 text-base-content/70`}>
        <span className="loading loading-spinner loading-xs mr-2" />
        Waiting for Letta Code to start. The agents are created or refreshed as soon as it is ready.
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
  return null; // a failed setup: nothing the user can do about it (the reasons stay in /api/agents-lc, sync.errors)
}
