"use client";

import { useEffect, useRef, useState } from "react";
import { Sure } from "@/components/shared/Sure";
import { openTeamSettings } from "@/lib/team/teamSettings";
import { useWhisperGpu } from "@/lib/gpu/whisperGpuStore";
import { whisperGpuLine } from "@/components/gpu/WhisperGpuCard";
import type { SttModelInfo, TryResult } from "@/src/services/voice/sttModels";

/*
 * The Speech to Text and Voices tabs of the Team & AI Settings window.
 * Speech to Text: the model on the voice account (OpenRouter), from its live list with the prices; the hints (the agents' names, the words, the
 * words added here, the greetings, the prompt exactly as sent) and which models take them; "Try them": one recording sent to the models ticked,
 * side by side; the own GPU Whisper's state in one line (its card is in Own GPUs). Every change applies from the next utterance on.
 * Voices: the voice settings document (engine and each agent's voice), saved by itself; the Excludes view; random voices; the catalogue.
 */
type Lang = "en" | "ro" | "fr";
type Hints = { names: string[]; words: string[]; learned: { word: string; at: number }[]; learnedInPrompt: number; greetings: string[]; enabled: boolean; prompt: string; model: string; takesPrompt: boolean; verbose: boolean };
type SttView = { hints: Hints; account: { connected: boolean; label: string }; defaultModel: string };
const json = async (r: Response) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j?.error || (Array.isArray(j?.errors) ? j.errors.join(" ") : "") || `The AI Hub answered ${r.status}.`); return j; };
const LANGS: Record<Lang, string> = { en: "English", ro: "Romanian", fr: "French" };

export function SttTab() {
  const [lang, setLang] = useState<Lang>("en");
  const [view, setView] = useState<SttView | null>(null);
  const [err, setErr] = useState("");
  const [models, setModels] = useState<{ list: SttModelInfo[]; stale?: string; err: string; loading: boolean }>({ list: [], err: "", loading: true });
  const [saved, setSaved] = useState("");
  const [word, setWord] = useState("");
  const { st: gpu } = useWhisperGpu();
  useEffect(() => {
    let live = true;
    fetch(`/api/voice-lc/stt?lang=${lang}`, { cache: "no-store" }).then(json).then((j) => { if (live) { setView(j); setErr(""); } }).catch((e) => { if (live) setErr(String((e as Error).message || e)); });
    return () => { live = false; };
  }, [lang]);
  const loadModels = (fresh: boolean) => fetch(`/api/voice-lc/stt/models${fresh ? "?fresh=1" : ""}`, { cache: "no-store" }).then(json)
    .then((j) => setModels({ list: j.models ?? [], stale: j.stale, err: "", loading: false })).catch((e) => setModels((m) => ({ ...m, err: String((e as Error).message || e), loading: false })));
  useEffect(() => {
    let live = true;
    fetch("/api/voice-lc/stt/models", { cache: "no-store" }).then(json).then((j) => { if (live) setModels({ list: j.models ?? [], stale: j.stale, err: "", loading: false }); })
      .catch((e) => { if (live) setModels((m) => ({ ...m, err: String((e as Error).message || e), loading: false })); });
    return () => { live = false; };
  }, []);
  const put = async (body: object, note = "Saved. Used from the next utterance on.") => {
    setErr(""); setSaved("");
    try { setView(await json(await fetch(`/api/voice-lc/stt?lang=${lang}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }))); setSaved(note); setTimeout(() => setSaved(""), 2500); }
    catch (e) { setErr(String((e as Error).message || e)); }
  };
  const h = view?.hints;
  const chosen = models.list.find((m) => m.id === h?.model);
  const list = (title: string, xs: string[], id: string) => (
    <div className="mb-2" data-testid={id}><div className="text-sm font-semibold">{title}</div>
      <div className="flex flex-wrap gap-1 mt-1">{xs.length ? xs.map((x) => <span key={x} className="badge badge-ghost badge-sm">{x}</span>) : <span className="text-xs text-base-content/60">none</span>}</div></div>
  );
  return (
    <div id="stt-settings" className="flex flex-col gap-4">
      <div>
        <p id="stt-now" className="text-sm">
          {err && !view ? <span className="text-error">{err}</span> : !h ? <span className="loading loading-spinner loading-xs" /> : <>Calls use <b>{chosen?.name ?? h.model}</b> on {view.account.label}.</>}
        </p>
        <p className="text-xs text-base-content/60" id="stt-gpu-line">
          {whisperGpuLine(gpu) || "Own GPU Whisper: off."}{gpu?.onFallback && gpu.fallbackWhy ? ` Calls use ${view?.account.label ?? "OpenRouter"} meanwhile: ${gpu.fallbackWhy}.` : ""}{" "}
          <button type="button" className="btn btn-link btn-xs px-0 align-baseline" data-testid="stt-gpu-open" onClick={() => openTeamSettings("providers", "own-gpus")}>Own GPUs</button>
        </p>
        <p className="text-xs text-base-content/60">What the agents hear in calls and meetings: every utterance is written down by this model once the voice detection hears its end, before an agent reads it. While the own GPU Whisper is ready it is tried first, and this model answers whatever it does not.</p>
      </div>
      {view && !view.account.connected && (
        <div className="alert alert-warning py-2 text-sm" data-testid="stt-no-account">
          <span>No OpenRouter account is connected, so calls cannot hear anything yet. Connect it in AI Providers (Accounts): its key serves Speech to Text and the cloud voices.</span>
          <button type="button" className="btn btn-sm" onClick={() => openTeamSettings("providers")}>AI Providers</button>
        </div>
      )}
      {h && <section className="flex flex-col gap-1" data-testid="stt-model-section">
        <label className="text-sm font-semibold" htmlFor="stt-model">Model</label>
        <div className="flex flex-wrap gap-2 items-center">
          <select id="stt-model" data-testid="stt-model" className="select select-bordered select-sm flex-1 min-w-64" value={h.model} disabled={models.loading && !models.list.length} onChange={(e) => void put({ model: e.target.value })}>
            {!models.list.some((m) => m.id === h.model) && <option value={h.model}>{h.model}</option>}
            {models.list.map((m) => <option key={m.id} value={m.id}>{m.name}{m.id === view?.defaultModel ? " (default)" : ""}: {m.price}</option>)}
          </select>
          <button type="button" className="btn btn-xs btn-outline" data-testid="stt-models-refresh" onClick={() => { setModels((m) => ({ ...m, loading: true })); void loadModels(true); }}>Refresh list</button>
          {models.loading && <span className="loading loading-spinner loading-xs" />}
        </div>
        {models.err && <div className="text-xs text-error" data-testid="stt-models-error">The list could not be loaded: {models.err}</div>}
        {models.stale && <div className="text-xs text-warning">{models.stale}</div>}
        <div className="text-xs text-base-content/60" data-testid="stt-model-note">
          {chosen ? <>{chosen.price}{chosen.perSecond ? ` ($${chosen.perSecond.toPrecision(2)} per second)` : ""}. </> : null}
          {h.takesPrompt ? "It takes the hints (as its prompt)." : "It does not take a prompt: the hints below go only to the own GPU Whisper (and to OpenAI and Qwen models)."}
          {h.verbose ? "" : " It gives the text only (no segments or word times): each utterance is sent on its own."}
        </div>
      </section>}
      {h && <section data-testid="stt-hints">
        <h4 className="font-semibold text-sm mb-1">Hints</h4>
        <label className="label cursor-pointer justify-start gap-2 py-0"><input type="checkbox" className="checkbox checkbox-sm" id="stt-send-hints" data-testid="stt-send-hints" checked={h.enabled} onChange={(e) => void put({ enabled: e.target.checked })} /><span className="text-sm">Send the hints to the models that take them</span></label>
        <div className="text-xs text-base-content/60 mb-2">The agents&apos; names and words help a model spell them right. Applies from the very next utterance, in every call and meeting.</div>
        {list("Agent names", h.names, "stt-hints-names")}
        {list("Words", h.words, "stt-hints-words")}
        <div className="mb-2" data-testid="stt-hints-learned">
          <div className="text-sm font-semibold">Added words <span className="font-normal text-xs text-base-content/60">(names and terms the model gets wrong; the newest 25 are sent)</span></div>
          <div className="flex flex-wrap gap-1 mt-1">
            {h.learned.length === 0 && <span className="text-xs text-base-content/60">None yet.</span>}
            {h.learned.map((l) => <span key={l.word} className="badge badge-warning badge-sm gap-1">{l.word}<button type="button" className="text-xs" aria-label={`Remove ${l.word}`} onClick={() => void put({ remove: l.word }, "Removed.")}>×</button></span>)}
          </div>
          <form className="flex gap-2 mt-1" onSubmit={(e) => { e.preventDefault(); const w = word.trim(); if (!w) return; setWord(""); void put({ add: w }, "Added."); }}>
            <input className="input input-bordered input-sm flex-1" data-testid="stt-add-word" placeholder="Add a word or name" value={word} onChange={(e) => setWord(e.target.value)} />
            <button type="submit" className="btn btn-sm btn-outline">Add</button>
          </form>
        </div>
        {list("Usual greetings", h.greetings, "stt-hints-greetings")}
        <div className="flex items-center gap-2 text-sm font-semibold">Exactly as sent
          <select className="select select-bordered select-xs font-normal" aria-label="Language of the call" data-testid="stt-lang" value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
            {(Object.keys(LANGS) as Lang[]).map((l) => <option key={l} value={l}>{LANGS[l]}</option>)}
          </select>
        </div>
        <div className="text-xs border border-base-300 rounded p-2 mt-1" data-testid="stt-prompt">{h.enabled ? h.prompt : "Nothing: the hints are switched off, the model gets the audio only."}</div>
      </section>}
      {saved && <div className="text-xs text-success" data-testid="stt-saved">{saved}</div>}
      {err && view && <div role="alert" className="text-xs text-error" data-testid="stt-error">{err}</div>}
      {h && view.account.connected && <TryThem models={models.list} current={h.model} lang={lang} gpuReady={!!gpu?.plugged} gpuLabel={gpu?.modelLabel ?? ""} onUse={(m) => void put({ model: m }, `${m} is the model now. Used from the next utterance on.`)} />}
    </div>
  );
}

/**
 * "Try them": record a few seconds once, send them to the models ticked (and the own GPU while it is ready), and see each one's text, the
 * seconds it took, its cost and whether it gave word times, side by side. Real calls on the account, only when Try is pressed.
 */
const MAX_REC_MS = 15000;
function TryThem({ models, current, lang, gpuReady, gpuLabel, onUse }: { models: SttModelInfo[]; current: string; lang: Lang; gpuReady: boolean; gpuLabel: string; onUse: (m: string) => void }) {
  const [ticked, setTicked] = useState<string[]>(() => Array.from(new Set([current, "deepgram/nova-3"])));
  const [withGpu, setWithGpu] = useState(true);
  const [clip, setClip] = useState<{ blob: Blob; seconds: number; url: string } | null>(null);
  const [rec, setRec] = useState(false);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<TryResult[] | null>(null);
  const [err, setErr] = useState("");
  const recorder = useRef<{ r: MediaRecorder; started: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  useEffect(() => () => { const x = recorder.current; if (x) { clearTimeout(x.timer); if (x.r.state !== "inactive") x.r.stop(); } }, []);
  useEffect(() => () => { if (clip) URL.revokeObjectURL(clip.url); }, [clip]);
  const start = async () => {
    setErr(""); setResults(null);
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { setErr(`The microphone could not be opened: ${(e as Error).message}`); return; }
    const r = new MediaRecorder(stream), parts: Blob[] = [];
    r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    r.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      const x = recorder.current; recorder.current = null; setRec(false);
      const blob = new Blob(parts, { type: r.mimeType || "audio/webm" });
      if (blob.size) setClip({ blob, seconds: x ? Math.round((Date.now() - x.started) / 100) / 10 : 0, url: URL.createObjectURL(blob) });
    };
    r.start();
    recorder.current = { r, started: Date.now(), timer: setTimeout(() => { if (r.state !== "inactive") r.stop(); }, MAX_REC_MS) };
    setRec(true);
  };
  const stop = () => { const x = recorder.current; if (x) { clearTimeout(x.timer); if (x.r.state !== "inactive") x.r.stop(); } };
  const send = async () => {
    if (!clip) return;
    setBusy(true); setErr(""); setResults(null);
    const f = new FormData();
    f.set("file", clip.blob, "clip"); f.set("models", ticked.join(",")); f.set("lang", lang); f.set("seconds", String(clip.seconds));
    if (gpuReady && withGpu) f.set("gpu", "1");
    try { setResults((await json(await fetch("/api/voice-lc/stt/try", { method: "POST", body: f }))).results ?? []); } catch (e) { setErr(String((e as Error).message || e)); }
    setBusy(false);
  };
  const name = (id: string) => models.find((m) => m.id === id)?.name ?? id;
  const toggle = (id: string, on: boolean) => setTicked((t) => (on ? [...t, id].slice(-8) : t.filter((x) => x !== id)));
  return (
    <section className="rounded-box border border-base-300 p-3" data-testid="stt-try">
      <h4 className="font-semibold text-sm">Try them</h4>
      <p className="text-xs text-base-content/60 mb-2">Record a few seconds (at most 15) and send the same recording to the models ticked: each one&apos;s text, how long it took and what it cost, side by side. These are real calls on the account, made only when you press Try.</p>
      <div className="flex flex-wrap items-center gap-2 mb-2">
        {rec ? <button type="button" className="btn btn-sm btn-error" data-testid="stt-try-stop" onClick={stop}>Stop recording</button>
          : <button type="button" className="btn btn-sm btn-outline" data-testid="stt-try-record" onClick={() => void start()}>{clip ? "Record again" : "Record"}</button>}
        {clip && !rec && <audio controls src={clip.url} className="h-8" data-testid="stt-try-clip" />}
        {clip && !rec && <span className="text-xs text-base-content/60">{clip.seconds} s</span>}
        <button type="button" className="btn btn-sm btn-primary" data-testid="stt-try-send" disabled={!clip || rec || busy || (!ticked.length && !(gpuReady && withGpu))} onClick={() => void send()}>{busy ? <span className="loading loading-spinner loading-xs" /> : "Try"}</button>
      </div>
      <div className="max-h-40 overflow-auto grid sm:grid-cols-2 gap-x-3 text-xs mb-2" data-testid="stt-try-models">
        {gpuReady && <label className="flex items-center gap-1 font-semibold"><input type="checkbox" className="checkbox checkbox-xs" data-testid="stt-try-gpu" checked={withGpu} onChange={(e) => setWithGpu(e.target.checked)} />Own GPU Whisper ({gpuLabel})</label>}
        {models.map((m) => <label key={m.id} className="flex items-center gap-1" title={m.price}><input type="checkbox" className="checkbox checkbox-xs" checked={ticked.includes(m.id)} onChange={(e) => toggle(m.id, e.target.checked)} />{m.name}</label>)}
      </div>
      {err && <div role="alert" className="text-xs text-error" data-testid="stt-try-error">{err}</div>}
      {results && (
        <div className="overflow-x-auto">
          <table className="table table-xs" data-testid="stt-try-results">
            <thead><tr><th>Model</th><th>What it heard</th><th>Seconds</th><th>Cost</th><th title="Word times let a call send several utterances in one request">Word times</th><th /></tr></thead>
            <tbody>{results.map((r) => (
              <tr key={`${r.gpu ? "gpu:" : ""}${r.model}`} data-testid={`stt-try-row-${r.gpu ? "gpu" : r.model}`}>
                <td className="whitespace-nowrap">{r.gpu ? `Own GPU (${gpuLabel})` : name(r.model)}</td>
                <td>{r.error ? <span className="text-error">{r.error}</span> : r.text || <span className="text-base-content/50">(nothing)</span>}</td>
                <td>{(r.ms / 1000).toFixed(1)}</td>
                <td>{r.gpu ? "hourly" : r.cost !== undefined ? `$${r.cost < 0.001 ? r.cost.toPrecision(2) : r.cost.toFixed(4)}` : "?"}</td>
                <td>{r.error ? "" : r.times ? "yes" : "no"}</td>
                <td>{!r.gpu && !r.error && (r.model === current ? <span className="badge badge-success badge-xs">in use</span> : <button type="button" className="btn btn-xs btn-outline" onClick={() => onUse(r.model)}>Use this one</button>)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}

type Doc = { tts?: { engine?: string; piper?: { excludes?: unknown } }; [k: string]: unknown };
type Catalogue = { espeak: { f: string[]; m: string[] }; piper: { en: { f: string[]; m: string[] }; ro: { f: string[]; m: string[] } }; cloud: { f: string[]; m: string[] } };
const ENGINE_LABEL: Record<string, string> = { espeak: "espeak (robotic, on this server)", piper: "Piper (natural, on this server)", cloud: "Cloud (OpenRouter)" };
const ENGINE_NOW: Record<string, string> = { espeak: "eSpeak, on this server", piper: "Piper, on this server", cloud: "the cloud voices on OpenRouter" };
type Msg = { kind: "ok" | "bad" | "wait"; text: string[] };

/**
 * The Voices tab: one JSON document (the engine and each agent's voice) that saves by itself a moment after the typing stops, and the Excludes
 * view (what Piper and the cloud voices must not read as written), kept in the same document. Random voices ask first.
 */
export function VoicesTab() {
  const [doc, setDoc] = useState<string | null>(null);
  const [cat, setCat] = useState<Catalogue | null>(null);
  const [msg, setMsg] = useState<Msg>({ kind: "wait", text: ["Loading ..."] });
  const [vtab, setVtab] = useState<"doc" | "excludes">("doc");
  const [exText, setExText] = useState("");
  const [ask, setAsk] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/voice-lc/settings", { cache: "no-store" }).then(json).then((j) => { if (!live) return; setDoc(JSON.stringify(j.doc, null, 2)); setCat(j.catalogue); setMsg({ kind: "ok", text: ["Saved."] }); })
      .catch((e) => { if (live) setMsg({ kind: "bad", text: [String((e as Error).message || e)] }); });
    return () => { live = false; if (timer.current) clearTimeout(timer.current); };
  }, []);
  const parse = (text: string | null): Doc | null => { try { const d = JSON.parse(text ?? ""); return d && typeof d === "object" ? d : null; } catch { return null; } };
  const saveDoc = async (text: string) => {
    let parsed: unknown;
    try { parsed = JSON.parse(text); } catch (e) { setMsg({ kind: "bad", text: [`Not valid JSON yet (${(e as Error).message}). Nothing is saved until it is.`] }); return; }
    setMsg({ kind: "wait", text: ["Saving ..."] });
    const r = await fetch("/api/voice-lc/settings", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ doc: parsed }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (r?.ok) setMsg({ kind: "ok", text: ["Saved. Used from the next call (and the next Read it aloud)."] });
    else setMsg({ kind: "bad", text: [...(j.errors ?? [j.error || (r ? `The AI Hub answered ${r.status}.` : "The AI Hub did not answer.")]), "Not saved."] });
  };
  const editDoc = (text: string) => {
    setDoc(text); setMsg({ kind: "wait", text: ["..."] });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void saveDoc(text), 800);
  };
  const engineNow = (): string => { const e = parse(doc)?.tts?.engine; return e === "piper" || e === "cloud" ? e : "espeak"; };
  const setEngine = (engine: string) => { const d = parse(doc); if (!d) { setMsg({ kind: "bad", text: ["Fix the JSON first: the engine is kept in it."] }); return; } d.tts = { ...(d.tts ?? {}), engine }; editDoc(JSON.stringify(d, null, 2)); };
  const openExcludes = () => {
    const d = parse(doc);
    if (!d) { setMsg({ kind: "bad", text: ["Fix the JSON first: the excludes are kept in it."] }); return; }
    const e = d.tts?.piper?.excludes;
    setExText(Array.isArray(e) ? e.filter((x: unknown) => typeof x === "string").join("\n") : "");
    setVtab("excludes");
  };
  const editExcludes = (text: string) => {
    setExText(text);
    const d = parse(doc);
    if (!d) { setMsg({ kind: "bad", text: ["Fix the JSON first: the excludes are kept in it."] }); return; }
    d.tts = { ...(d.tts ?? {}), piper: { ...(d.tts?.piper ?? {}), excludes: text.split("\n").map((l) => l.trim()).filter(Boolean) } };
    editDoc(JSON.stringify(d, null, 2));
  };
  const randomVoices = async (engine: string) => {
    const d = parse(doc);
    if (!d) { setMsg({ kind: "bad", text: ["Fix the JSON first: random voices starts from what is written there."] }); return; }
    d.tts = { ...(d.tts ?? {}), engine };
    const r = await fetch("/api/voice-lc/settings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ doc: d, only: engine }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (!r?.ok) { setMsg({ kind: "bad", text: [...(j.errors ?? [j.error || "The AI Hub did not answer."])] }); return; }
    const text = JSON.stringify(j.doc, null, 2);
    setDoc(text);
    if (timer.current) clearTimeout(timer.current);
    void saveDoc(text);
  };
  const engine = engineNow();
  return (
    <div id="voices-settings" className="flex flex-col gap-3">
      <p id="voices-now" className="text-sm">{doc === null ? (msg.kind === "bad" ? <span className="text-error">{msg.text[0]}</span> : <span className="loading loading-spinner loading-xs" />) : <>The voices run on {ENGINE_NOW[engine]}.</>}</p>
      <p className="text-xs text-base-content/60">How the agents speak in calls and in Read it aloud.</p>
      <div className="flex flex-wrap items-center gap-2 p-2 rounded-box border border-base-300" data-testid="voices-engine-switch">
        <span className="font-semibold text-sm">Speech engine</span>
        <div className="join" role="group" aria-label="Speech engine">
          {["piper", "espeak", "cloud"].map((e) => <button key={e} type="button" disabled={doc === null} aria-pressed={engine === e} data-testid={`voices-engine-${e}`} className={`btn btn-sm join-item ${engine === e ? "btn-success" : "btn-outline"}`} onClick={() => { if (engine !== e) setEngine(e); }}>{engine === e ? "✓ " : ""}{ENGINE_LABEL[e]}</button>)}
        </div>
        <span className="text-xs text-base-content/60">Switching changes only the engine; each agent keeps its voice. From the next call.</span>
      </div>
      {engine === "cloud" && <div className="text-xs text-base-content/60" data-testid="voices-cloud-note">Cloud: the voices of the model in <code>tts.cloud.model</code> on the OpenRouter account (AI Providers), paid per use; each agent&apos;s voice is its <code>cloud</code> entry.</div>}
      <div role="tablist" className="tabs tabs-boxed tabs-sm w-fit" data-testid="voices-views">
        <button type="button" role="tab" aria-selected={vtab === "doc"} data-testid="voices-view-doc" className={`tab ${vtab === "doc" ? "tab-active" : ""}`} onClick={() => setVtab("doc")}>Voices</button>
        <button type="button" role="tab" aria-selected={vtab === "excludes"} data-testid="voices-view-excludes" className={`tab ${vtab === "excludes" ? "tab-active" : ""}`} disabled={doc === null} onClick={openExcludes}>Excludes</button>
      </div>
      {vtab === "excludes" && <>
        <div className="text-xs text-base-content/60">What Piper and the cloud voices must not read as written, one per line, capitals or not: <code>.md</code> takes it out (README.md is said &quot;README&quot;), <code>CI/CD =&gt; C I C D</code> says the right side instead. Only the spoken words change; the screen keeps the text. It saves by itself and the next call (and Read it aloud) uses it.</div>
        <textarea data-testid="voices-excludes" className="textarea textarea-bordered font-mono text-xs min-h-48" spellCheck={false} value={exText} onChange={(e) => editExcludes(e.target.value)} />
      </>}
      {vtab === "doc" && <>
        <div className="text-xs text-base-content/60">One JSON document: the speech engine (<code>espeak</code>, <code>piper</code> or <code>cloud</code>) and each agent&apos;s voice for each engine. It saves by itself a moment after you stop typing, and the next call uses it.</div>
        <textarea data-testid="voices-doc" className="textarea textarea-bordered font-mono text-xs min-h-80" spellCheck={false} value={doc ?? ""} disabled={doc === null} onChange={(e) => editDoc(e.target.value)} />
      </>}
      <div className={`text-xs ${msg.kind === "bad" ? "text-error" : msg.kind === "ok" ? "text-success" : "text-base-content/60"}`} data-testid="voices-doc-status">{msg.text.map((t, i) => <div key={i}>{t}</div>)}</div>
      {vtab === "doc" && (ask
        ? <Sure text={`Use ${ENGINE_LABEL[ask]} and choose random ${ask} voices for your agents?`} onYes={() => { const e = ask; setAsk(null); void randomVoices(e); }} onNo={() => setAsk(null)} />
        : <button type="button" className="btn btn-sm btn-outline w-fit" data-testid="voices-random" disabled={doc === null} onClick={() => setAsk(engine)}>Choose random voices</button>)}
      {vtab === "doc" && cat && <details className="text-xs" data-testid="voices-catalogue"><summary>Voices to choose from</summary>
        <div className="mt-2"><strong>espeak variants</strong> (<code>&quot;espeak&quot;</code>)<br />women: {cat.espeak.f.join(", ")}<br />men: {cat.espeak.m.join(", ")}</div>
        <div className="mt-2"><strong>Piper, English</strong> (<code>&quot;piper&quot;: {"{"} &quot;en&quot;: ... {"}"}</code>)<br />women: {cat.piper.en.f.join(", ")}<br />men: {cat.piper.en.m.join(", ")}</div>
        <div className="mt-2"><strong>Piper, Romanian</strong>: {cat.piper.ro.m.join(", ")} (the only one)</div>
        <div className="mt-2"><strong>Cloud</strong> (<code>&quot;cloud&quot;</code>, the voices of OpenAI&apos;s speech models on OpenRouter)<br />women: {cat.cloud.f.join(", ")}<br />men: {cat.cloud.m.join(", ")}</div>
        <div className="text-base-content/60 mt-2">Piper voices are downloaded the first time they are used (about 60 MB each), so the first sentence of a new voice can be slow. Any other Piper voice of medium or high quality from the rhasspy/piper-voices list can be typed in by name.</div>
      </details>}
    </div>
  );
}
