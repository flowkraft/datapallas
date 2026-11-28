"use client";

import { useState } from "react";
import { Sure } from "@/components/shared/Sure";
import { loadWhisperGpu, showWhisperGpu, useWhisperGpu, whisperGpuAct } from "@/lib/gpu/whisperGpuStore";
import type { WhisperGpuSettings, WhisperGpuStatus } from "@/src/services/gpu/whisperGpu";
import { clock, MinutesField, mins, money, OffersChooser, rate, span, Spin, useNow, type ChooserSource } from "./gpuParts";

/*
 * The own GPU Whisper (Own GPUs in AI Providers, off until started): a machine rented on Vast.ai that writes down what is said in calls and
 * meetings with faster-whisper. While it is ready the voice worker tries it first; the Speech to Text model on OpenRouter answers every
 * utterance it does not, and whenever it is stopped. The GPU bar at the top says so.
 */
const CLOUD = "the Speech to Text model on OpenRouter";
/** What the Fit badges mean for Whisper (server: vast.ts fitOf): estimates from the card's generation and memory, not measurements. */
const FIT_TIPS: Record<string, string> = {
  fast: "Much quicker than an RTX 3060: a short sentence in well under half a second (an estimate, not measured).",
  good: "About 10 times faster than real time: a short sentence in about a second (an estimate, not measured).",
  ok: "Works, but slower or tight on memory (an estimate, not measured).",
  poor: "Old card without fast half-precision, or too little memory: may be slow or fail (an estimate, not measured).",
};
/** The Opus bitrates offered for the audio sent to the GPU: how much smaller than the uncompressed WAV, and the share of words that came back different on 11 test clips (131 words, large-v3 turbo). */
const OPUS_CHOICES: { kbps: number; label: string }[] = [
  { kbps: 0, label: "None: the uncompressed audio (exact, slowest)" },
  { kbps: 96, label: "96 kbit/s: 3x smaller, 1.5% of words differ" },
  { kbps: 64, label: "64 kbit/s: 4x smaller, 4% differ (recommended)" },
  { kbps: 48, label: "48 kbit/s: 5x smaller, 7% differ" },
  { kbps: 32, label: "32 kbit/s: 8x smaller, 8% differ" },
  { kbps: 24, label: "24 kbit/s: 11x smaller, 8% differ" },
  { kbps: 16, label: "16 kbit/s: 16x smaller, 11% differ" },
];
const wps = (n: number) => (n < 10 ? n.toFixed(1) : String(Math.round(n)));
const statsText = (l?: { model: string; wps: number; n: number; ttftMs?: number }[]) =>
  (l ?? []).map((s) => `${wps(s.wps)} words/s on ${s.model}, ${((s.ttftMs ?? 0) / 1000).toFixed(1)} s a call (${s.n} call${s.n === 1 ? "" : "s"})`).join(" · ");

type Shown = { tone: "neutral" | "success" | "warning" | "error" | "info"; head: string; detail: string; spin: boolean };
function describe(st: WhisperGpuStatus, now: number): Shown {
  const where = [st.gpu ? `${st.gpu}${st.gpuRamGb ? ` ${st.gpuRamGb} GB` : ""}` : "", st.offer ? st.offer.geolocation || st.offer.country : ""].filter(Boolean).join(" · ");
  const price = st.dph ? rate(st.dph) : "";
  const running = st.since && st.dph ? now - st.since : 0;
  const cost = st.since && st.dph ? (st.dph * running) / 3600000 : 0;
  switch (st.phase) {
    case "off": return { tone: "neutral", head: "GPU off", detail: `Calls use ${CLOUD}.`, spin: false };
    case "renting": return { tone: "info", head: "Renting the machine ...", detail: [where, price].filter(Boolean).join(" · "), spin: true };
    case "loading": if (st.waitGpu) return { tone: "warning", head: "Waiting for the GPU: someone else is using it", spin: true,
      detail: `The GPU of this machine is rented by someone else right now (${st.waitGpu.msg}). The AI Hub asks Vast.ai again every minute (since ${clock(st.waitGpu.since)}, ${st.waitGpu.tries} ${st.waitGpu.tries === 1 ? "try" : "tries"}) and it starts by itself the moment the GPU is free. Meanwhile calls use ${CLOUD}. Not waiting: Stop waiting, then Choose another.` };
      return { tone: "info", head: st.stuck ? "Waiting for the machine ..." : "Machine loading ...", spin: true,
        detail: st.stuck ? "Vast.ai has not given the machine back yet (its GPU may be taken). Not billed while waiting."
          : st.resumed ? "The GPU is not billed yet. Starting the same machine again: Whisper is already on its disk, so nothing is downloaded."
          : `The GPU is not billed yet. The machine is downloading the Whisper server and then ${st.modelLabel}: ${st.downloadSec ? `about ${span(st.downloadSec)} (size divided by the ${st.down} Mbps Vast.ai advertises; a real machine can be slower).` : "its network speed is not known, so there is no estimate."}${st.message && !/^success/i.test(st.message) ? " " + st.message.split("\n").filter(Boolean).slice(-1)[0] : ""}` };
    case "starting": return { tone: "info", head: `${st.modelLabel} starting on the GPU ...`, detail: ["Billed since " + (st.since ? new Date(st.since).toLocaleTimeString() : "now"), cost ? `${money(cost)} so far` : "", where, price, st.message ?? ""].filter(Boolean).join(" · "), spin: true };
    case "ready": return {
      tone: st.plugged ? "success" : "warning", head: st.plugged ? `GPU ready: calls use ${st.modelLabel}` : "GPU ready, not used",
      detail: [st.since ? `Started ${new Date(st.since).toLocaleTimeString()} (${mins(running)})` : "", `${money(cost)} so far`, price, where, st.why ?? "", st.message ?? ""].filter(Boolean).join(" · "), spin: false,
    };
    case "stopping": return { tone: "info", head: "Stopping ...", detail: st.lastCost !== undefined ? `This run cost about ${money(st.lastCost)}.` : "", spin: true };
    case "stopped": return { tone: "neutral", head: "GPU stopped", detail: [st.lastCost !== undefined ? `Last run cost about ${money(st.lastCost)}.` : "", st.message ?? "", `Calls use ${CLOUD}.`, st.storageMonth ? `The reserved disk (${st.diskGb} GB) keeps billing about ${money(st.storageMonth)} a month (${money(st.storageMonth / 30)} a day) until you press Destroy${st.destroyInMin !== undefined ? ` or it is destroyed by itself in about ${span(st.destroyInMin * 60)}` : ""}.` : "The reserved disk is kept and keeps billing a small amount every day until you press Destroy."].filter(Boolean).join(" "), spin: false };
    default: return { tone: "error", head: "GPU problem", detail: (st.message || "Something went wrong.") + (st.offer ? " The machine can still be running (and billing) at Vast.ai until it is destroyed." : "") + ` Calls use ${CLOUD} meanwhile.`, spin: false };
  }
}

function Control({ st, busy }: { st: WhisperGpuStatus; busy: string }) {
  const [choose, setChoose] = useState(false);
  const [ask, setAsk] = useState<"" | "stop" | "destroy" | "resume">("");
  const model = st.models.find((m) => m.id === st.settings.model);
  const source: ChooserSource = {
    profile: "whisper", model: st.settings.model, numGpus: 1, unit: "words/s", fitTips: FIT_TIPS,
    rent: (offer) => whisperGpuAct({ action: "start", offer }, "start"),
    dlTip: `Download size divided by the download speed Vast.ai advertises for the machine, nothing else: the Whisper server (2.9 GB) + ${model?.label ?? "the model"} (${model?.size ?? "?"}). A machine rented before also shows how long that rental really took.`,
    title: "Choose a GPU for Whisper",
    subtitle: "One card of 6 GB or more, at most 50 cents an hour. Cheapest first, billed per second while running. Europe (bold) is nearest. Fit = an estimate for Whisper.",
  };
  const modal = choose && <OffersChooser source={source} onClose={() => setChoose(false)} />;
  if (busy) return <span className="text-sm text-base-content/60" data-testid="whisper-gpu-busy"><Spin /> {busy === "stop" ? "Stopping ..." : busy === "start" ? "Renting ..." : busy === "resume" ? "Starting ..." : "Working ..."}</span>;
  if (ask === "stop") return <Sure text="Stop the GPU? Calls go back to OpenRouter." onYes={() => { setAsk(""); void whisperGpuAct({ action: "stop" }, "stop"); }} onNo={() => setAsk("")} />;
  if (ask === "resume") return <Sure text="Start the GPU?" onYes={() => { setAsk(""); void whisperGpuAct({ action: "resume" }, "resume"); }} onNo={() => setAsk("")} />;
  if (ask === "destroy") return <Sure text="Destroy the machine?" onYes={() => { setAsk(""); void whisperGpuAct({ action: "destroy" }, "destroy"); }} onNo={() => setAsk("")} />;
  switch (st.phase) {
    case "off": case "error":
      return <>
        <button type="button" className="btn btn-sm btn-primary" data-testid="whisper-gpu-start" disabled={!st.configured} onClick={() => setChoose(true)}>Start GPU</button>
        {st.phase === "error" && <button type="button" className="btn btn-sm btn-outline" data-testid="whisper-gpu-clear" onClick={() => setAsk("destroy")}>Clear</button>}
        {modal}
      </>;
    case "stopped":
      return <>
        <button type="button" className="btn btn-sm btn-primary" data-testid="whisper-gpu-start" onClick={() => setAsk("resume")} title="Start the same machine again (it may wait if its GPU was taken)">Start GPU</button>
        <button type="button" className="btn btn-sm btn-outline" data-testid="whisper-gpu-other" onClick={() => setChoose(true)} title="Remove the old machine and choose another one">Choose another</button>
        <button type="button" className="btn btn-sm btn-outline btn-error" data-testid="whisper-gpu-destroy" onClick={() => setAsk("destroy")}>Destroy</button>
        {modal}
      </>;
    case "stopping": case "renting":
      return <span className="text-sm text-base-content/60"><Spin /> {st.phase === "stopping" ? "Stopping ..." : "Renting ..."}</span>;
    default:
      if (st.waitGpu) return <button type="button" className="btn btn-sm btn-outline" data-testid="whisper-gpu-stop" onClick={() => void whisperGpuAct({ action: "stop" }, "stop")} title="Stop asking Vast.ai for this machine; it stays stopped with its disk">Stop waiting</button>;
      return <button type="button" className="btn btn-sm btn-error" data-testid="whisper-gpu-stop" onClick={() => setAsk("stop")}>Stop GPU</button>;
  }
}

const TONE: Record<Shown["tone"], string> = { neutral: "badge-neutral", success: "badge-success", warning: "badge-warning", error: "badge-error", info: "badge-info" };
function Line({ st, busy, err, skew }: { st: WhisperGpuStatus; busy: string; err: string; skew: number }) {
  const now = useNow(!!st.since && ["starting", "ready"].includes(st.phase), skew);
  const d = describe(st, now);
  return (
    <div className="flex items-center flex-wrap gap-2">
      <Control st={st} busy={busy} />
      <span className={`badge ${TONE[d.tone]} gap-1`} data-testid="whisper-gpu-phase" data-phase={st.phase}>{d.spin && <Spin />}{d.head}</span>
      <span className="text-xs text-base-content/70" data-testid="whisper-gpu-detail">{st.replaced ? `${st.replaced} ${d.detail}` : d.detail}</span>
      {st.stats?.length ? <span className="text-xs text-base-content/70" data-testid="whisper-gpu-measured">Measured in calls on this machine: {statsText(st.stats)}.{st.cloudStats?.length ? ` On OpenRouter: ${statsText(st.cloudStats)}.` : ""}</span> : null}
      {err && <span role="alert" className="text-xs text-error" data-testid="whisper-gpu-error">{err}</span>}
    </div>
  );
}

/** The Whisper GPU card: its state and buttons, the model and the audio compression, when it stops and is destroyed by itself. */
export function WhisperGpuCard() {
  const { st, err, busy, skew } = useWhisperGpu();
  const [saved, setSaved] = useState("");
  if (!st) return <div className="text-sm text-base-content/60" data-testid="whisper-gpu-card">{err ? <span className="text-error">Whisper GPU: {err}</span> : <><Spin /> Whisper GPU ...</>}</div>;
  const s = st.settings;
  const save = async (patch: Partial<WhisperGpuSettings>) => {
    showWhisperGpu({ ...st, settings: { ...st.settings, ...patch } }); // the box answers at once; a refusal puts the AI Hub's own back
    if (!(await whisperGpuAct({ action: "settings", settings: patch }))) { setSaved("Saved."); setTimeout(() => setSaved(""), 2000); } else void loadWhisperGpu();
  };
  const onGpu = st.plugged;
  return (
    <div className={`rounded-box border p-4 ${onGpu ? "border-success" : "border-base-300"}`} data-testid="whisper-gpu-card">
      <h4 className="font-semibold mb-1">Whisper <span className="text-xs font-normal text-base-content/60">speech to text on a rented GPU</span> {onGpu && <span className="badge badge-success badge-sm ml-1" data-testid="whisper-gpu-active">Listening now</span>}</h4>
      <p className="text-xs text-base-content/60 mb-3">
        Off unless you start it. A rented machine that writes down what is said in calls and meetings for this AI Hub alone. While it is ready calls use it first;
        while it starts, after it stops, and for any utterance it does not answer, they use {CLOUD} by themselves, and a bar at the top says so. Paid per
        hour while it runs, and a little per day for its disk until it is destroyed.
      </p>
      {!st.configured
        ? <div className="alert alert-warning py-2 text-sm" data-testid="whisper-gpu-unconfigured">Connect the Vast.ai account in Accounts above first (its API key).</div>
        : <>
          <Line st={st} busy={busy} err={err} skew={skew} />
          {st.onFallback && st.phase !== "error" && <div className="text-xs text-warning mt-2" data-testid="whisper-gpu-fallback">Right now calls use {CLOUD}: {st.fallbackWhy}.</div>}
          <div className="grid gap-4 md:grid-cols-2 mt-3">
            <div>
              <label className="label text-sm" htmlFor="whisper-gpu-model">Model on the GPU</label>
              <select id="whisper-gpu-model" className="select select-bordered select-sm w-full" data-testid="whisper-gpu-model" value={s.model} onChange={(e) => void save({ model: e.target.value as WhisperGpuSettings["model"] })}>
                <option value="turbo">large-v3 turbo (fast, almost as exact)</option>
                <option value="large-v3">large-v3 (the most exact, slower)</option>
              </select>
              <div className="text-xs text-base-content/60">Changed while the machine runs, the new model is installed on it and calls keep the old one until it works.</div>
              <label className="label text-sm mt-2" htmlFor="whisper-gpu-opus">Audio compression to the GPU (Opus)</label>
              <select id="whisper-gpu-opus" className="select select-bordered select-sm w-full" data-testid="whisper-gpu-opus" value={s.opusKbps} onChange={(e) => void save({ opusKbps: Number(e.target.value) })}>
                {OPUS_CHOICES.map((c) => <option key={c.kbps} value={c.kbps}>{c.label}</option>)}
              </select>
              <div className="text-xs text-base-content/60" data-testid="whisper-gpu-opus-note">The upload to a far machine is the slowest part, so the speech goes compressed. Higher = bigger and slower to send, fewer words come back different. Used from the next utterance on, also in a running call.</div>
            </div>
            <div>
              <label className="label cursor-pointer justify-start gap-2"><input type="checkbox" className="checkbox checkbox-sm" data-testid="whisper-gpu-auto" checked={s.autoUse} onChange={(e) => void save({ autoUse: e.target.checked })} /><span className="text-sm">Use the GPU automatically while it is ready</span></label>
              <label className="label cursor-pointer justify-start gap-2 mt-1"><input type="checkbox" className="checkbox checkbox-sm" data-testid="whisper-gpu-stats" checked={s.gatherStats} onChange={(e) => void save({ gatherStats: e.target.checked })} /><span className="text-sm">Gather words/second stats</span></label>
              <div className="text-xs text-base-content/60" data-testid="whisper-gpu-stats-note">Off by default. While on, every utterance written down in calls is timed (words per second, per machine and model, also on OpenRouter to compare; no text) and kept in the AI Hub&apos;s data; the list of GPUs then shows what was measured on each machine.</div>
              <label className="label text-sm mt-2" htmlFor="whisper-gpu-idle">Stop by itself after (minutes without a call)</label>
              <MinutesField key={`idle-${s.idleMin}`} id="whisper-gpu-idle" value={s.idleMin} max={720} onSave={(v) => void save({ idleMin: v })} />
              <div className="text-xs text-base-content/60">0 = never. {st.idleLeftMin !== undefined && st.phase === "ready" ? `About ${st.idleLeftMin} min left if nobody talks.` : ""}</div>
              <label className="label text-sm mt-2" htmlFor="whisper-gpu-destroy-min">Destroy by itself after (minutes stopped)</label>
              <MinutesField key={`destroy-${s.destroyMin}`} id="whisper-gpu-destroy-min" value={s.destroyMin} max={43200} onSave={(v) => void save({ destroyMin: v })} />
              <div className="text-xs text-base-content/60">0 = never. A stopped machine keeps billing its disk until it is destroyed. {st.destroyInMin !== undefined ? `This one: about ${span(st.destroyInMin * 60)} left.` : ""}</div>
            </div>
          </div>
          {saved && <div className="text-xs text-success mt-1" data-testid="whisper-gpu-saved">{saved}</div>}
        </>}
    </div>
  );
}

/** One line for the Speech to Text tab and What runs where: the Whisper GPU's state (the card itself is in Own GPUs). */
export function whisperGpuLine(st: WhisperGpuStatus | null): string {
  if (!st) return "";
  if (st.phase === "off") return "Own GPU Whisper: off.";
  if (st.phase === "ready") return st.plugged ? `Own GPU Whisper: ready, calls use ${st.modelLabel} on it first (${rate(st.dph)}).` : "Own GPU Whisper: ready, not used (automatic use is off).";
  if (st.phase === "stopped") return `Own GPU Whisper: stopped${st.storageDph ? `, its disk bills ${rate(st.storageDph)}` : ""}.`;
  if (st.phase === "error") return "Own GPU Whisper: a problem (see Own GPUs).";
  return `Own GPU Whisper: ${st.phase} ...`;
}
