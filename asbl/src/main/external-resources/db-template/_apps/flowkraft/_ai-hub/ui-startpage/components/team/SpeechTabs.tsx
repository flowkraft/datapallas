"use client";

import { useEffect, useState } from "react";

/*
 * The Speech to Text and Voices tabs of the Team & AI Settings window: what runs now (the same line as What runs where in AI Providers).
 */
type Runs = { stt: { model: string; account: string }; tts: { engine: string; model?: string } };
const ENGINE: Record<string, string> = { espeak: "eSpeak, on this server", piper: "Piper, on this server" };

function useRuns(): { runs: Runs | null; err: string } {
  const [got, setGot] = useState<{ runs: Runs | null; err: string }>({ runs: null, err: "" });
  useEffect(() => {
    let live = true;
    fetch("/api/llm-lc/providers", { cache: "no-store" })
      .then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j?.error || `The AI Hub answered ${r.status}.`); return j; })
      .then((j) => { if (live) setGot({ runs: j.runs ?? null, err: "" }); })
      .catch((e) => { if (live) setGot({ runs: null, err: String((e as Error).message || e) }); });
    return () => { live = false; };
  }, []);
  return got;
}

export function SttTab() {
  const { runs, err } = useRuns();
  return (
    <div id="stt-settings" className="flex flex-col gap-3">
      <p id="stt-now" className="text-sm">
        {err ? <span className="text-error">{err}</span> : !runs ? <span className="loading loading-spinner loading-xs" /> : <>Speech to Text runs on <b>{runs.stt.model || "a model not known"}</b> on {runs.stt.account}.</>}
      </p>
      <p className="text-xs text-base-content/60">What the agents hear in calls and meetings: every utterance is written down by this model before an agent reads it.</p>
    </div>
  );
}

export function VoicesTab() {
  const { runs, err } = useRuns();
  return (
    <div id="voices-settings" className="flex flex-col gap-3">
      <p id="voices-now" className="text-sm">
        {err ? <span className="text-error">{err}</span> : !runs ? <span className="loading loading-spinner loading-xs" />
          : ENGINE[runs.tts.engine] ? <>The voices run on {ENGINE[runs.tts.engine]}.</> : <>The voices run on <b>{runs.tts.model || "a cloud voice model"}</b> on OpenRouter.</>}
      </p>
      <p className="text-xs text-base-content/60">How the agents speak in calls and in Read it aloud.</p>
    </div>
  );
}
