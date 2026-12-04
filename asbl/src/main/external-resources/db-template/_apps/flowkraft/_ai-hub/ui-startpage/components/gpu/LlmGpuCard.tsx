"use client";

import { useEffect, useRef, useState } from "react";
import { Sure } from "@/components/shared/Sure";
import { getLlmGpuSnap, llmGpuAct, loadLlmGpu, showLlmGpu, useLlmGpu } from "@/lib/gpu/llmGpuStore";
import type { LlmGpuSettings, LlmGpuStatus } from "@/src/services/gpu/llmGpu";
import { clock, MinutesField, mins, money, OffersChooser, rate, span, Spin, useNow, type ChooserSource } from "./gpuParts";

/*
 * The agents' model on a GPU of their own (Own GPUs in AI Providers): a machine rented on Vast.ai that runs an open model with vLLM for this Agora alone.
 * While it is ready the agents' requests go to it; while it starts, after it stops and whenever it does not answer, they go to the main account by themselves
 * (the key-proxy switches between two requests, never in the middle of an answer), and the GPU bar at the top says so.
 */
const tps = (n: number) => (n < 10 ? n.toFixed(1) : String(Math.round(n)));
const SHORT: Record<string, string> = { "qwen3.8-27b": "Qwen3.8 27B", "deepseek-v4.1-flash": "DeepSeek V4.1 Flash" };
/** What the Fit badges of the chooser mean for each model (server: vast.ts fitLlm). Estimates from the cards' memory speed and FP8 support, not measurements. */
const FIT_TIPS: Record<string, Record<string, string>> = {
  "qwen3.8-27b": {
    fast: "H100 SXM, H200, B200: the fastest memory (3.3 TB/s or more) and native FP8, about 100 tokens/s for one agent (an estimate, not measured).",
    good: "RTX PRO 6000, H100 PCIe / NVL: native FP8, about 1.8 to 2 TB/s, about 60 tokens/s for one agent (an estimate, not measured).",
    ok: "A100 80 GB, RTX PRO 6000 Max-Q, RTX 6000D: works, slower (no native FP8 on the A100, a power-limited or cut-down card on the others) (an estimate, not measured).",
    poor: "A card not known for this model: may be slow or fail (an estimate, not measured).",
  },
  "deepseek-v4.1-flash": {
    fast: "8x B200 / H200: what the vLLM recipe is made for (an estimate, not measured).",
    good: "8x H100 SXM: Hopper with FP8, less memory headroom (an estimate, not measured).",
    ok: "8x RTX PRO 6000 / H100 PCIe: Blackwell or Hopper, but the recipe's fast kernels target B200: may need other flags (an estimate, not measured).",
    poor: "No FP8 (A100) or unknown: likely fails (an estimate, not measured).",
  },
  "qwen3.8-27b:bf16": {
    fast: "H200, B200: 4.8 TB/s or more, the cards that read 56 GB per token quickly (an estimate, not measured).",
    good: "H100 SXM (3.3 TB/s): about 60 tokens/s for one agent (an estimate, not measured).",
    ok: "RTX PRO 6000, H100 PCIe, A100 80 GB: works, about half the speed of 8-bit, little room for the context (an estimate, not measured).",
    poor: "A card not known for this model: may be slow or fail (an estimate, not measured).",
  },
  "qwen3.8-27b:nvfp4": {
    fast: "B200, B300: the fastest Blackwell memory (an estimate, not measured).",
    good: "RTX PRO 6000, RTX 5090: 1.8 TB/s and native FP4; the 5090's 32 GB leave room for a short context only (an estimate, not measured).",
    ok: "The other Blackwell cards (RTX PRO 4000 to 5000, Max-Q, 6000D): slower memory or limited power (an estimate, not measured).",
    poor: "A card not known for this model (an estimate, not measured).",
  },
  "qwen3.8-27b:int4": {
    fast: "H100 SXM, H200, B200: the fastest memory (an estimate, not measured).",
    good: "RTX PRO 6000, H100 PCIe, RTX 5090: about 1.8 to 2 TB/s; the 5090's 32 GB leave room for a short context only (an estimate, not measured).",
    ok: "A100, L40S, A6000, RTX 6000 Ada and other 48 GB cards: slower memory (an estimate, not measured).",
    poor: "Older or unknown cards: may be slow or fail (an estimate, not measured).",
  },
};
const statsText = (l?: { model: string; wps: number; n: number; ttftMs?: number }[]) =>
  (l ?? []).map((s) => `${tps(s.wps)} tokens/s on ${SHORT[s.model] ?? s.model}, first token after ${((s.ttftMs ?? 0) / 1000).toFixed(1)} s (${s.n} request${s.n === 1 ? "" : "s"})`).join(" · ");

type Shown = { tone: "neutral" | "success" | "warning" | "error" | "info"; head: string; detail: string; spin: boolean };
function describe(st: LlmGpuStatus, now: number): Shown {
  const cloud = st.cloud.model ? `${st.cloud.label} on ${st.cloud.account}` : "the main account";
  const cards = st.numGpus && st.numGpus > 1 ? `${st.numGpus}x ` : "";
  const where = [st.gpu ? `${cards}${st.gpu}${st.gpuRamGb ? ` ${st.gpuRamGb} GB` : ""}` : "", st.offer ? st.offer.geolocation || st.offer.country : ""].filter(Boolean).join(" · ");
  const price = st.dph ? rate(st.dph) : "";
  const running = st.since && st.dph ? now - st.since : 0;
  const cost = st.since && st.dph ? (st.dph * running) / 3600000 : 0;
  const served = `${st.modelLabel}${st.precisionLabel ? ` ${st.precisionLabel}` : ""}${st.contextK ? `, ${st.contextK}K context` : ""}`;
  switch (st.phase) {
    case "off": return { tone: "neutral", head: "GPU off", detail: `The agents use ${cloud}.`, spin: false };
    case "renting": return { tone: "info", head: "Renting the machine ...", detail: [where, price].filter(Boolean).join(" · "), spin: true };
    case "loading": if (st.waitGpu) return { tone: "warning", head: "Waiting for the GPU: someone else is using it", spin: true,
      detail: `${where ? where + ": t" : "T"}he GPU of this machine is rented by someone else right now (${st.waitGpu.msg}). `
        + `The disk with vLLM and ${st.modelLabel} stays on it. The Agora asks Vast.ai again every minute (since ${clock(st.waitGpu.since)}, ${st.waitGpu.tries} ${st.waitGpu.tries === 1 ? "try" : "tries"}), and it starts by itself the moment the GPU is free. `
        + `Meanwhile the agents use ${cloud}. Nothing is billed while waiting except the disk${st.storageMonth ? ` (${money(st.storageMonth / 30)} a day)` : ""}. Not waiting: Stop waiting, then Choose another.` };
      return { tone: "info", head: st.stuck ? "Waiting for the machine ..." : "Machine loading ...", spin: true,
        detail: st.stuck ? "Vast.ai has not given the machine back yet (its GPU may be taken). Not billed while waiting; you can stop waiting and choose another one."
          : st.resumed ? `The GPU is not billed yet. Starting the same machine again: vLLM and ${st.modelLabel} are already on its disk, so nothing is downloaded; loading the model into the card takes a few minutes.`
          : `The GPU is not billed yet. The machine is downloading the vLLM image; then vLLM downloads ${served}: ${st.downloadSec ? `about ${span(st.downloadSec)} in total (size divided by the ${st.down} Mbps Vast.ai advertises; a real machine can be slower).` : "its network speed is not known, so there is no estimate."}${st.message && !/^success/i.test(st.message) ? " " + st.message.split("\n").filter(Boolean).slice(-1)[0] : ""}` };
    case "starting": return { tone: "info", head: `${st.modelLabel} starting on the GPU ...`, detail: ["Billed since " + (st.since ? new Date(st.since).toLocaleTimeString() : "now"), cost ? `${money(cost)} so far` : "", where, price, st.message ?? ""].filter(Boolean).join(" · "), spin: true };
    case "ready": return {
      tone: st.plugged ? "success" : "warning", head: st.plugged ? `GPU ready: the agents use ${st.modelLabel}` : "GPU ready, not used",
      detail: [st.since ? `Started ${new Date(st.since).toLocaleTimeString()} (${mins(running)})` : "", `${money(cost)} so far`, price, where, served, st.why ?? "", st.message ?? ""].filter(Boolean).join(" · "), spin: false,
    };
    case "stopping": return { tone: "info", head: "Stopping ...", detail: st.lastCost !== undefined ? `This run cost about ${money(st.lastCost)}.` : "", spin: true };
    case "stopped": return { tone: "neutral", head: "GPU stopped", detail: [st.lastCost !== undefined ? `Last run cost about ${money(st.lastCost)}.` : "", st.message ?? "", `The agents use ${cloud}.`, st.storageMonth ? `The reserved disk (${st.diskGb} GB, with ${st.modelLabel} on it) keeps billing about ${money(st.storageMonth)} a month (${money(st.storageMonth / 30)} a day) until you press Destroy${st.destroyInMin !== undefined ? ` or it is destroyed by itself in about ${span(st.destroyInMin * 60)}` : ""}.` : "The reserved disk is kept and keeps billing a small amount every day until you press Destroy."].filter(Boolean).join(" "), spin: false };
    default: return { tone: "error", head: "GPU problem", detail: (st.message || "Something went wrong.") + (st.offer ? " The machine can still be running (and billing) at Vast.ai until it is destroyed." : "") + ` The agents use ${cloud} meanwhile.`, spin: false };
  }
}

function Control({ st, busy }: { st: LlmGpuStatus; busy: string }) {
  const [choose, setChoose] = useState(false);
  const [ask, setAsk] = useState<"" | "stop" | "destroy" | "resume">("");
  const m = st.models.find((x) => x.id === st.settings.model);
  const p = m?.precisions.find((x) => x.id === st.settings.precision);
  const what = `${m?.label ?? "the agents"} ${p?.label ?? ""}`.trim();
  const source: ChooserSource = {
    profile: m?.profile ?? `llm-${st.settings.model}`, precision: st.settings.precision, numGpus: m?.gpus ?? 1, unit: "tokens/s",
    fitTips: FIT_TIPS[`${st.settings.model}:${st.settings.precision}`] ?? FIT_TIPS[st.settings.model] ?? {},
    rent: (offer) => llmGpuAct({ action: "start", offer }, "start"),
    dlTip: `Download size divided by the download speed Vast.ai advertises for the machine, nothing else: the vLLM image + ${what} (${m?.weightsGb ?? "?"} GB). A machine rented before also shows how long that rental really took.`,
    title: `Choose a GPU for ${what}`,
    subtitle: `Only machines that fit it (${m?.cards ?? "one card of 80 GB or more"}). Cheapest first, billed per second while running. Europe (bold) is nearest. Fit = an estimate for ${what}.`,
  };
  const modal = choose && <OffersChooser source={source} onClose={() => setChoose(false)} />;
  const cloud = st.cloud.model ? st.cloud.account : "the main account";
  if (busy) return <span className="text-sm text-base-content/60" data-testid="llm-gpu-busy"><Spin /> {busy === "stop" ? "Stopping ..." : busy === "start" ? "Renting ..." : busy === "resume" ? "Starting ..." : "Working ..."}</span>;
  if (ask === "stop") return <Sure text={`Stop the GPU? The agents go back to ${cloud}.`} onYes={() => { setAsk(""); void llmGpuAct({ action: "stop" }, "stop"); }} onNo={() => setAsk("")} />;
  if (ask === "resume") return <Sure text="Start the GPU?" onYes={() => { setAsk(""); void llmGpuAct({ action: "resume" }, "resume"); }} onNo={() => setAsk("")} />;
  if (ask === "destroy") return <Sure text="Destroy the machine?" onYes={() => { setAsk(""); void llmGpuAct({ action: "destroy" }, "destroy"); }} onNo={() => setAsk("")} />;
  switch (st.phase) {
    case "off": case "error":
      return <>
        <button type="button" className="btn btn-sm btn-primary" data-testid="llm-gpu-start" disabled={!st.configured} onClick={() => setChoose(true)}>Start GPU</button>
        {st.phase === "error" && <button type="button" className="btn btn-sm btn-outline" data-testid="llm-gpu-clear" onClick={() => setAsk("destroy")}>Clear</button>}
        {modal}
      </>;
    case "stopped":
      return <>
        <button type="button" className="btn btn-sm btn-primary" data-testid="llm-gpu-start" onClick={() => setAsk("resume")} title="Start the same machine again (it may wait if its GPU was taken)">Start GPU</button>
        <button type="button" className="btn btn-sm btn-outline" data-testid="llm-gpu-other" onClick={() => setChoose(true)} title="Remove the old machine and choose another one">Choose another</button>
        <button type="button" className="btn btn-sm btn-outline btn-error" data-testid="llm-gpu-destroy" onClick={() => setAsk("destroy")}>Destroy</button>
        {modal}
      </>;
    case "stopping": case "renting":
      return <span className="text-sm text-base-content/60"><Spin /> {st.phase === "stopping" ? "Stopping ..." : "Renting ..."}</span>;
    default:
      if (st.waitGpu) return <button type="button" className="btn btn-sm btn-outline" data-testid="llm-gpu-stop" onClick={() => void llmGpuAct({ action: "stop" }, "stop")} title="Stop asking Vast.ai for this machine; it stays stopped with its disk">Stop waiting</button>;
      return <button type="button" className="btn btn-sm btn-error" data-testid="llm-gpu-stop" onClick={() => setAsk("stop")}>Stop GPU</button>;
  }
}

const TONE: Record<Shown["tone"], string> = { neutral: "badge-neutral", success: "badge-success", warning: "badge-warning", error: "badge-error", info: "badge-info" };
function Line({ st, busy, err, skew }: { st: LlmGpuStatus; busy: string; err: string; skew: number }) {
  const now = useNow(!!st.since && ["starting", "ready"].includes(st.phase), skew);
  const d = describe(st, now);
  const detail = st.replaced ? `${st.replaced} ${d.detail}` : d.detail; // a machine Vast.ai could not start was replaced by itself
  return (
    <div className="flex items-center flex-wrap gap-2">
      <Control st={st} busy={busy} />
      <span className={`badge ${TONE[d.tone]} gap-1`} data-testid="llm-gpu-phase" data-phase={st.phase}>{d.spin && <Spin />}{d.head}</span>
      <span className="text-xs text-base-content/70" data-testid="llm-gpu-detail">{detail}</span>
      {st.stats?.length ? <span className="text-xs text-base-content/70" data-testid="llm-gpu-measured">Measured in the agents&apos; requests on this machine: {statsText(st.stats)}.{st.cloudStats?.length ? ` On ${st.cloud.account || "the main account"}: ${statsText(st.cloudStats)}.` : ""}</span> : null}
      {err && <span role="alert" className="text-xs text-error" data-testid="llm-gpu-error">{err}</span>}
    </div>
  );
}

/** The agents' model GPU card: its state and buttons, the model it serves and how, when it stops and is destroyed by itself. */
export function LlmGpuCard() {
  const { st, err, busy, skew } = useLlmGpu();
  const [saved, setSaved] = useState("");
  if (!st) return <div className="text-sm text-base-content/60" data-testid="llm-gpu-card">{err ? <span className="text-error">Agents&apos; GPU: {err}</span> : <><Spin /> Agents&apos; GPU ...</>}</div>;
  const s = st.settings;
  const save = async (patch: Partial<LlmGpuSettings>) => {
    showLlmGpu({ ...st, settings: { ...st.settings, ...patch } }); // the box answers at once; a refusal puts the Agora's own back
    if (!(await llmGpuAct({ action: "settings", settings: patch }))) { setSaved("Saved."); setTimeout(() => setSaved(""), 2000); } else void loadLlmGpu();
  };
  const chosen = st.models.find((m) => m.id === s.model);
  const prec = chosen?.precisions.find((p) => p.id === s.precision);
  const onGpu = st.route.target === "gpu" && !st.route.onCloud;
  return (
    <div className={`rounded-box border p-4 ${onGpu ? "border-success" : "border-base-300"}`} data-testid="llm-gpu-card">
      <h4 className="font-semibold mb-1">The agents&apos; model <span className="text-xs font-normal text-base-content/60">vLLM on a rented GPU</span> {onGpu && <span className="badge badge-success badge-sm ml-1" data-testid="llm-gpu-active">Answering now</span>}</h4>
      <p className="text-xs text-base-content/60 mb-3">
        A rented machine that runs an open model for this Agora alone: every agent, meetings and the Agora&apos;s own calls. While it is ready the agents use it; while it
        starts, after it stops, and whenever it does not answer, they use {st.cloud.model ? `${st.cloud.label} on ${st.cloud.account}` : "the main account"} by themselves (between two
        requests: an answer already running is never cut), and a bar at the top says so. Paid per hour while it runs, and a little per day for its disk until it is destroyed.
      </p>
      {!st.configured
        ? <div className="alert alert-warning py-2 text-sm" data-testid="llm-gpu-unconfigured">Connect the Vast.ai account in Accounts above first (its API key).</div>
        : <>
          <Line st={st} busy={busy} err={err} skew={skew} />
          {st.route.onCloud && <div className="text-xs text-warning mt-2" data-testid="llm-gpu-oncloud">Right now the agents answer with {st.route.answering}{st.route.since ? ` (since ${clock(st.route.since)})` : ""}: {st.route.reason ?? "the GPU is not ready"}.</div>}
          <div className="grid gap-4 md:grid-cols-2 mt-3">
            <div>
              <label className="label text-sm" htmlFor="llm-gpu-model">Model on the GPU</label>
              <select id="llm-gpu-model" className="select select-bordered select-sm w-full" data-testid="llm-gpu-model" value={s.model} onChange={(e) => void save({ model: e.target.value as LlmGpuSettings["model"] })}>
                {st.models.map((m) => <option key={m.id} value={m.id}>{m.label}{m.gpus > 1 ? ` (${m.gpus} GPUs, for testing)` : " (1 GPU, recommended)"}</option>)}
              </select>
              {chosen && <div className="text-xs text-base-content/60 mt-1" data-testid="llm-gpu-model-note">{chosen.note}</div>}
              {chosen?.warn && <div className="text-xs text-warning mt-1" data-testid="llm-gpu-model-warn">{chosen.warn}</div>}
              {chosen && <>
                <div className="text-sm mt-3 mb-1" id="llm-gpu-prec-label">Precision of the model <span className="text-xs text-base-content/60">(which download; hover a choice for its pros and cons)</span></div>
                <div role="radiogroup" aria-labelledby="llm-gpu-prec-label" data-testid="llm-gpu-precision">
                  {chosen.precisions.map((p) => <Choice key={p.id} name="llm-gpu-prec" id={p.id} label={p.label} bold={p.id === chosen.defaultPrecision} checked={s.precision === p.id} onPick={() => void save({ precision: p.id })}
                    hoverTitle={p.hoverTitle} hover={p.hover} extra={`${p.weightsGb} GB${p.id === chosen.defaultPrecision && chosen.precisions.length > 1 ? " · default, recommended" : ""}${p.blackwell ? " · Blackwell cards only" : ""}`} />)}
                </div>
                {prec && <div className="text-xs text-base-content/60" data-testid="llm-gpu-precision-note">{prec.note} <code>{prec.repo}</code></div>}
              </>}
              <label className="label text-sm mt-2" htmlFor="llm-gpu-context">Context size served</label>
              <select id="llm-gpu-context" className="select select-bordered select-sm w-full" data-testid="llm-gpu-context" value={s.contextK} onChange={(e) => void save({ contextK: Number(e.target.value) })}>
                {(chosen?.contexts ?? []).map((k) => <option key={k} value={k}>{k >= 1024 ? `${k / 1024}M` : `${k}K`} tokens</option>)}
              </select>
              <div className="text-xs text-base-content/60">The longest request the GPU accepts (prompt and answer). A longer one goes to the main account, and the bar says why. Bigger leaves less memory for answering several agents at once.</div>
              <div className="text-sm mt-3 mb-1" id="llm-gpu-kv-label">Precision of the context memory <span className="text-xs text-base-content/60">(KV cache)</span></div>
              <div role="radiogroup" aria-labelledby="llm-gpu-kv-label" data-testid="llm-gpu-kv">
                {st.kvCaches.map((k) => <Choice key={k.id} name="llm-gpu-kv" id={k.id} label={k.label} bold={k.id === "fp8"} checked={s.kvCache === k.id} onPick={() => void save({ kvCache: k.id })}
                  hoverTitle={k.hoverTitle} hover={k.hover} extra={k.id === "fp8" ? "default, recommended" : ""} />)}
              </div>
              {st.machineDiffers && <div className="text-xs text-warning mt-1" data-testid="llm-gpu-next-rental">The machine serves {st.modelLabel}{st.precisionLabel ? ` ${st.precisionLabel}` : ""}{st.contextK ? `, ${st.contextK}K` : ""}: the model, the precisions, the context size and the vLLM settings are fixed when a machine is rented, so the new choice applies to the next new machine (Choose another).</div>}
            </div>
            <div>
              <label className="label cursor-pointer justify-start gap-2"><input type="checkbox" className="checkbox checkbox-sm" data-testid="llm-gpu-auto" checked={s.autoUse} onChange={(e) => void save({ autoUse: e.target.checked })} /><span className="text-sm">Use the GPU automatically while it is ready</span></label>
              <label className="label cursor-pointer justify-start gap-2 mt-1"><input type="checkbox" className="checkbox checkbox-sm" data-testid="llm-gpu-stats" checked={s.gatherStats} onChange={(e) => void save({ gatherStats: e.target.checked })} /><span className="text-sm">Gather tokens/second stats</span></label>
              <div className="text-xs text-base-content/60" data-testid="llm-gpu-stats-note">Off by default. While on, every agent request is timed by the key-proxy (tokens per second of the answer and the wait for its first token, per machine and model, also on the main account to compare; no text) and kept in the Agora&apos;s data; the list of GPUs then shows what was measured on each machine.</div>
              <label className="label text-sm mt-2" htmlFor="llm-gpu-idle">Stop by itself after (minutes without an agent request)</label>
              <MinutesField key={`idle-${s.idleMin}`} id="llm-gpu-idle" value={s.idleMin} max={720} onSave={(v) => void save({ idleMin: v })} />
              <div className="text-xs text-base-content/60">0 = never. {st.idleLeftMin !== undefined && st.phase === "ready" ? `About ${st.idleLeftMin} min left if no agent works.` : ""}</div>
              <label className="label text-sm mt-2" htmlFor="llm-gpu-destroy-min">Destroy by itself after (minutes stopped)</label>
              <MinutesField key={`destroy-${s.destroyMin}`} id="llm-gpu-destroy-min" value={s.destroyMin} max={43200} onSave={(v) => void save({ destroyMin: v })} />
              <div className="text-xs text-base-content/60">0 = never. A stopped machine keeps billing its disk until it is destroyed; destroying it means the next start downloads everything again. {st.destroyInMin !== undefined ? `This one: about ${span(st.destroyInMin * 60)} left.` : ""}</div>
            </div>
          </div>
          {chosen && <VllmBox key={chosen.id} st={st} m={chosen} />}
          {saved && <div className="text-xs text-success mt-1" data-testid="llm-gpu-saved">{saved}</div>}
        </>}
    </div>
  );
}

/** One choice of a precision: a radio button whose label tells, on hover, why to pick it or not (the default one in bold: why it is the default). */
function Choice({ name, id, label, bold, extra, checked, onPick, hoverTitle, hover }: { name: string; id: string; label: string; bold: boolean; extra: string; checked: boolean; onPick: () => void; hoverTitle: string; hover: string[] }) {
  return (
    <label className="flex items-start gap-2 py-0.5 cursor-pointer" title={[hoverTitle, ...hover.map((h) => `- ${h}`)].join("\n")} data-testid={`${name}-${id}-label`}>
      <input type="radio" name={name} className="radio radio-xs mt-1" checked={checked} onChange={onPick} data-testid={`${name}-${id}`} />
      <span className="text-sm">{bold ? <strong>{label}</strong> : label}{extra && <span className="text-xs text-base-content/60"> · {extra}</span>}</span>
    </label>
  );
}

/**
 * The options people tune most, with vLLM's own default (v0.31.0), what they do and when to touch them. Not written in the box: vLLM's default applies until one is
 * added, so a better default of a newer vLLM reaches the hub. Context size and the two precisions have their own choices above.
 */
const OFTEN: [string, string, string, string][] = [
  ["gpu-memory-utilization", "0.9", "The share of the card's memory vLLM takes: the weights, then the context memory with the rest.", "0.92 to 0.95 for more context room when nothing else uses the card; lower if vLLM runs out of memory while starting."],
  ["max-num-seqs", "set by vLLM from the card", "The most requests answered at once.", "Lower (say 8 or 16) to leave each agent more context room; the agents rarely run more than a handful at once."],
  ["max-num-batched-tokens", "16384", "How many tokens one step works on; a long prompt is read in pieces of this size.", "Lower for steadier answers while a long prompt is read; higher to read long prompts faster."],
  ["enable-prefix-caching", "on", "Reuses the shared beginning of prompts (the agents' long system prompts) instead of reading it again.", "Leave on; \"no-enable-prefix-caching\": true turns it off."],
  ["speculative-config", "in the box: MTP, 3", "The model's MTP layer guesses this many tokens ahead; right guesses come for free.", "1 or 2 if the tokens/s stats drop with it; 4 or 5 if most guesses are right."],
  ["enforce-eager", "off", "Skips CUDA graphs: faster start, slower answers.", "Only to find out why vLLM does not start."],
  ["env: VLLM_LOGGING_LEVEL", "INFO", "How much vLLM writes in its log (/var/log/vllm.log on the machine).", "\"DEBUG\" while looking for a problem."],
];
function OftenTuned() {
  const [open, setOpen] = useState(false);
  return (
    <div className="mb-2" data-testid="llm-gpu-vllm-often">
      <button type="button" className="btn btn-link btn-xs px-0 no-underline" aria-expanded={open} data-testid="llm-gpu-vllm-often-toggle" onClick={() => setOpen(!open)}>{open ? "▾" : "▸"} Often tuned (not in the box: vLLM&apos;s own default applies until you add one)</button>
      {open && (
        <div className="overflow-x-auto">
          <table className="table table-xs mt-1">
            <thead><tr><th>Option</th><th>vLLM default</th><th>What it does</th><th>When to change it</th></tr></thead>
            <tbody>{OFTEN.map(([k, d, what, when]) => <tr key={k}><td><code>{k}</code></td><td className="whitespace-nowrap">{d}</td><td>{what}</td><td>{when}</td></tr>)}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/**
 * "Advanced vLLM settings (JSON)" of the chosen model: the options of `vllm serve` (and the image and environment) the next new machine starts with. The Agora
 * (src/services/gpu/vllm.ts) checks them on Save and says every problem; below the box, the exact command they make. Saved elsewhere, the box follows
 * unless it is being edited here.
 */
function VllmBox({ st, m }: { st: LlmGpuStatus; m: LlmGpuStatus["models"][number] }) {
  const saved = JSON.stringify(m.vllm, null, 2);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(saved);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [base, setBase] = useState(saved);
  if (base !== saved) { setBase(saved); if (text === base) setText(saved); }
  const live = useRef(true);
  useEffect(() => () => { live.current = false; }, []);
  const dirty = text !== saved;
  let jsonErr = ""; try { JSON.parse(text); } catch (e) { jsonErr = (e as Error).message; }
  const send = async (body: object, done: string) => {
    setBusy(true); setMsg(null);
    const err = await llmGpuAct({ action: "vllm", model: m.id, ...body }, "", true);
    if (!live.current) return;
    setBusy(false);
    if (err) { setMsg({ ok: false, text: err }); return; }
    const now = getLlmGpuSnap().st?.models.find((x) => x.id === m.id)?.vllm; // the Agora's reading of it ("--opt" -> "opt")
    if (now) setText(JSON.stringify(now, null, 2));
    setMsg({ ok: true, text: done });
  };
  const machineOther = !!st.machineCommand && st.model === m.id && st.machineVllmDiffers;
  return (
    <div className="border-t border-base-300 mt-4 pt-2" data-testid="llm-gpu-vllm">
      <button type="button" className="btn btn-link btn-sm px-0 no-underline" aria-expanded={open} data-testid="llm-gpu-vllm-toggle" onClick={() => setOpen(!open)}>{open ? "▾" : "▸"} Advanced vLLM settings (JSON) for {m.label}</button>
      {" "}<span className={`badge badge-sm ${m.vllmOwn ? "badge-warning" : "badge-ghost"}`} data-testid="llm-gpu-vllm-badge">{m.vllmOwn ? "your own" : "default"}</span>
      {open && <>
        <div className="text-xs text-base-content/60 my-1">
          The options of <code>vllm serve</code> for {m.label}, without the two dashes: <code>true</code> = the flag alone, <code>false</code> = left out, a number or a word = its value, an object = a JSON value.
          {" "}<code>&quot;image&quot;</code> = the docker image, <code>&quot;env&quot;</code> = the machine&apos;s environment (<code>VLLM_*</code>, <code>HF_*</code>, <code>NCCL_*</code>, <code>PYTORCH_*</code>, ...).
          {" "}The Agora sets the rest itself: the model and its download (the precision above), its name for the agents, address, port, key, certificate, the context size and the context memory precision.
          {" "}Save checks the names and the values; a value that is wrong for this model (another tool-call parser, say) passes the check but breaks the agents&apos; tool calls.
          {" "}Applies to the next new machine. All options: <a className="link" data-testid="llm-gpu-vllm-docs" href="https://docs.vllm.ai/en/latest/configuration/engine_args.html" target="_blank" rel="noreferrer">vLLM engine arguments</a> · <a className="link" data-testid="llm-gpu-vllm-recipes" href={m.recipe} target="_blank" rel="noreferrer">vLLM recipes</a>.
        </div>
        <OftenTuned />
        <textarea className="textarea textarea-bordered w-full font-mono text-xs" rows={Math.min(24, text.split("\n").length + 1)} spellCheck={false} value={text} aria-label={`Advanced vLLM settings for ${m.label}`}
          data-testid="llm-gpu-vllm-text" onChange={(e) => { setText(e.target.value); setMsg(null); }} />
        {jsonErr && <div className="text-xs text-error" data-testid="llm-gpu-vllm-json">Not valid JSON yet: {jsonErr}</div>}
        <div className="flex flex-wrap gap-2 mt-2 items-center">
          <button type="button" className="btn btn-sm btn-primary" data-testid="llm-gpu-vllm-save" disabled={!dirty || !!jsonErr || busy} onClick={() => void send({ text }, "Saved: the next new machine starts with these settings.")}>Save</button>
          <button type="button" className="btn btn-sm btn-outline" data-testid="llm-gpu-vllm-undo" disabled={!dirty || busy} onClick={() => { setText(saved); setMsg(null); }}>Undo my edits</button>
          {ask
            ? <Sure text={`Put back the default vLLM settings for ${m.label}?`} onYes={() => { setAsk(false); void send({ reset: true }, "Back to the default settings."); }} onNo={() => setAsk(false)} />
            : <button type="button" className="btn btn-sm btn-outline btn-error" data-testid="llm-gpu-vllm-reset" disabled={busy || (!m.vllmOwn && !dirty)} onClick={() => setAsk(true)}>Reset to default</button>}
          {busy && <Spin />}
        </div>
        {msg && <div className={`text-xs mt-1 whitespace-pre-line ${msg.ok ? "text-success" : "text-error"}`} data-testid="llm-gpu-vllm-msg">{msg.text}</div>}
        <div className="text-xs text-base-content/60 mt-2">The next new machine runs{dirty ? " (the saved settings; save to see your edits here)" : ""}:</div>
        <pre className="text-xs bg-base-200 border border-base-300 rounded p-2 whitespace-pre-wrap break-all" data-testid="llm-gpu-vllm-command">{m.command}</pre>
        {machineOther && <>
          <div className="text-xs text-warning mt-2" data-testid="llm-gpu-vllm-machine">The machine of this rental was started with other settings (they stay until you choose another machine):</div>
          <pre className="text-xs bg-base-200 border border-base-300 rounded p-2 whitespace-pre-wrap break-all">{st.machineCommand}</pre>
        </>}
      </>}
    </div>
  );
}
