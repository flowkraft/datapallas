"use client";

/** The sync's state, above the Agents page's tabs: the hub creates and refreshes its agents by itself whenever Letta Code is ready. */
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
  return (
    <div id="agents-sync-status" className={`${box} border-error/40 bg-error/10`}>
      <div className="font-semibold mb-1">Setting up the agents failed for {sync.errors.map((e) => e.key).join(", ")}.</div>
      <ul className="list-disc ml-5 space-y-1">
        {sync.errors.map((e) => (
          <li key={e.key} className="font-mono text-xs break-all">{e.key}: {e.error}</li>
        ))}
      </ul>
      <div className="mt-2 text-base-content/70">It runs again at the next start of Letta Code.</div>
    </div>
  );
}
