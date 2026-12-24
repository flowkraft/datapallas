"use client";

import { useEffect, useState } from "react";
import { useDpSession } from "@/components/layout/DpSession";
import { openTeamSettings } from "@/lib/team/teamSettings";
import type { BarMachine } from "@/app/api/gpu-lc/bar/route";

/*
 * The one GPU bar at the top of every hub page: shown only while an own GPU bills (running, or stopped with its disk) or while its job runs on its
 * fallback (the agents' requests on the main account although the GPU is wanted). Each machine: what it is, its state and price, and why the
 * fallback; a click opens Own GPUs in AI Providers. Asks the Agora every 15 s (every 5 s while a fallback is shown).
 */
const rate = (n?: number) => (n && n > 0 ? `$${n.toFixed(2)}/h` : "");
const PHASE: Record<string, string> = { renting: "renting", loading: "loading", starting: "starting", ready: "running", stopping: "stopping", stopped: "stopped, disk kept", error: "problem" };

export function GpuBar() {
  const { resolved, needsSignIn, canUseAi, dashboardsOnly } = useDpSession();
  const on = resolved && !!canUseAi && !needsSignIn && !dashboardsOnly;
  const [machines, setMachines] = useState<BarMachine[]>([]);
  const fallback = machines.some((m) => m.onFallback);
  useEffect(() => {
    if (!on) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = async () => {
      try {
        const r = await fetch("/api/gpu-lc/bar", { cache: "no-store" });
        const j = r.ok ? await r.json() : { machines: [] };
        if (live) setMachines(Array.isArray(j.machines) ? j.machines : []);
      } catch { /* the Agora did not answer: keep the last */ }
      if (live) timer = setTimeout(ask, fallback ? 5000 : 15000);
    };
    void ask();
    return () => { live = false; if (timer) clearTimeout(timer); };
  }, [on, fallback]);
  if (!on || machines.length === 0) return null;
  return (
    <div className="sticky top-16 z-30 px-2 pt-1" data-testid="gpu-bar">
      <button type="button" className={`alert ${fallback ? "alert-warning" : "alert-info"} w-full py-1.5 text-left text-sm shadow-sm flex flex-wrap gap-x-4 gap-y-1`}
        title="Own GPUs in AI Providers" onClick={() => openTeamSettings("providers", "own-gpus")} data-testid="gpu-bar-open">
        {machines.map((m) => (
          <span key={m.job} data-testid={`gpu-bar-${m.job}`} data-phase={m.phase}>
            <strong>{m.label}</strong>: {PHASE[m.phase] ?? m.phase}{m.phase === "stopped" ? (m.storageDph ? ` (${rate(m.storageDph)})` : "") : m.bills && m.dph ? ` (${rate(m.dph)})` : ""}
            {m.onFallback && <> · <span data-testid={`gpu-bar-${m.job}-fallback`}>answering with {m.answering}{m.reason ? `: ${m.reason}` : ""}</span></>}
          </span>
        ))}
      </button>
    </div>
  );
}
