"use client";

import { useEffect, useRef, useState } from "react";
import { restartFromDebug, workingText } from "@/lib/agents-debug/restartLettaCode";
import { Sure } from "./common";

/**
 * Restart Letta Code: the fix for an agent whose run stays stuck after Clear stuck run. Click → "Sure? Yes No" → the hub checks
 * that no other agent works (if some do, their names and "Restart anyway?") → the DataPallas backend restarts the service → a
 * spinner until Letta Code answers again. `busyNames`: open straight on the "Restart anyway?" question.
 */
export default function RestartLettaCode({ busyNames }: { busyNames?: string[] } = {}) {
  const [step, setStep] = useState<"idle" | "sure" | "busy" | "working" | "done">(busyNames ? "busy" : "idle");
  const [busy, setBusy] = useState(busyNames ? workingText(busyNames) : "");
  const [err, setErr] = useState("");
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  const run = async (force: boolean) => {
    setStep("working"); setErr("");
    const o = await restartFromDebug(force, () => alive.current);
    if (!alive.current) return;
    if ("busy" in o) { setBusy(workingText(o.busy)); setStep("busy"); return; }
    if ("error" in o) { setErr(o.error); setStep("idle"); return; }
    setStep("done"); setTimeout(() => { if (alive.current) setStep("idle"); }, 4000);
  };

  return (
    <span className="inline-flex flex-wrap items-center gap-2" data-testid="letta-restart-box">
      {err && <span className="text-error text-xs" data-testid="letta-restart-error">{err}</span>}
      {step === "idle" && <button type="button" className="btn btn-sm btn-outline" data-testid="letta-restart" onClick={() => setStep("sure")} title="Restart the agents' server through the DataPallas backend: the fix when an agent's run stays stuck.">↻ Restart the agents&apos; server</button>}
      {(step === "sure" || step === "busy") && <Sure testId={step === "busy" ? "letta-restart-busy" : "letta-restart-sure"} text={step === "busy" ? <span className="text-error">{busy} Restart anyway?</span> : "Sure?"} onYes={() => void run(step === "busy")} onNo={() => setStep("idle")} />}
      {step === "working" && <span className="text-xs inline-flex items-center gap-2" data-testid="letta-restarting"><span className="loading loading-spinner loading-xs" /> Restarting the agents&apos; server …</span>}
      {step === "done" && <span className="text-xs text-success" data-testid="letta-restart-done">The agents&apos; server restarted.</span>}
    </span>
  );
}
