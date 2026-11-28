"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { restartLettaCode } from "@/lib/agents-debug/restartLettaCode";
import { openTeamSettings, useTeamSettingsOpen } from "@/lib/team/teamSettings";
import { useLlmGpu } from "@/lib/gpu/llmGpuStore";
import { LlmGpuCard } from "@/components/gpu/LlmGpuCard";
import { useWhisperGpu } from "@/lib/gpu/whisperGpuStore";
import { WhisperGpuCard, whisperGpuLine } from "@/components/gpu/WhisperGpuCard";

/*
 * AI Providers, in the Team & AI Settings window:
 *   Accounts          a key entered once, kept by the key-proxy, never shown again (the model accounts, and Vast.ai where the own GPUs are rented):
 *                     the connected ones one line each (Test, Forget), the others in one Connect an account dropdown with one key form
 *   The agents' model the main model, chosen from the connected model accounts' models
 *   Own GPUs          the machines rented on Vast.ai: the agents' model GPU (and the Whisper GPU, in Speech to Text)
 *   What runs where   at the bottom: the agents' model (and its own GPU when one is rented), Speech to Text, Voices: one line each, with
 *                     where to change it
 */

type Account = { id: string; label: string; baseUrl: string; keyUrl?: string; editableBaseUrl?: boolean; kind?: "llm" | "gpu"; connected: boolean; savedAt: number | null };
type Runs = { stt: { model: string; account: string }; tts: { engine: string; model?: string } };
type View = { accounts: Account[]; main: { account: string; model: string } | null; mainHandle: string | null; runs?: Runs };
const isLlm = (a: Account) => (a.kind ?? "llm") === "llm";

const post = async (body: unknown) => {
  const r = await fetch("/api/llm-lc/providers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`);
  return j;
};

function AccountRow({ a, onSaved }: { a: Account; onSaved: (v: View) => void }) {
  const [key, setKey] = useState("");
  const [baseUrl, setBaseUrl] = useState(a.baseUrl);
  const [busy, setBusy] = useState(false);
  const [tested, setTested] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    try { onSaved(await post({ action: "save", id: a.id, key: key || undefined, baseUrl: a.editableBaseUrl ? baseUrl : undefined })); setKey(""); toast.success(`${a.label} saved.`); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };
  const test = async () => {
    setBusy(true);
    try {
      const r = await fetch(`/api/llm-lc/models?account=${encodeURIComponent(a.id)}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`);
      if (isLlm(a)) {
        const models: string[] = j.models;
        setTested(`${models.length} models, e.g. ${models.slice(0, 5).join(", ")}`);
        toast.success(`${a.label} works: ${models.length} models.`);
      } else {
        const credit = typeof j.credit === "number" ? `$${j.credit.toFixed(2)} credit` : "credit not known";
        setTested(`The key works: ${credit}.`);
        toast.success(`${a.label} works: ${credit}.`);
      }
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };
  const forget = async () => {
    setBusy(true);
    try { onSaved(await post({ action: "forget", id: a.id })); setTested(null); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };

  if (a.connected) return (
    <div id={`ai-account-${a.id}`} className="flex flex-wrap items-center gap-3 py-2 border-b border-base-300 last:border-b-0">
      <span className="font-semibold">{a.label}</span>
      {!isLlm(a) && <span className="text-xs text-base-content/60">own GPUs</span>}
      {a.editableBaseUrl && <span className="text-xs text-base-content/60 truncate">{a.baseUrl}</span>}
      <span id={`ai-account-status-${a.id}`} data-connected="true" className="text-xs text-success">connected</span>
      <span className="flex-1" />
      <button id={`ai-account-test-${a.id}`} type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={test}>Test</button>
      <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={forget}>Forget</button>
      {tested && <div id={`ai-account-tested-${a.id}`} className="basis-full text-xs text-base-content/60">{tested}</div>}
    </div>
  );
  return (
    <div id={`ai-account-${a.id}`} className="flex flex-col gap-2 max-w-2xl">
      {a.editableBaseUrl && (
        <input className="input input-bordered input-sm w-full" placeholder="https://provider.example.com/v1 (its OpenAI-compatible address)"
          value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} />
      )}
      <div className="flex gap-2">
        <input id={`ai-account-key-${a.id}`} type="password" autoComplete="off" className="input input-bordered input-sm flex-1"
          placeholder={`${a.label} API key`} value={key} onChange={(e) => setKey(e.target.value)} />
        <button id={`ai-account-save-${a.id}`} type="button" className="btn btn-sm btn-primary" disabled={busy || !key || (!!a.editableBaseUrl && !baseUrl.trim())} onClick={save}>Save</button>
      </div>
      {a.keyUrl && <a className="link text-xs text-base-content/60 self-start" href={a.keyUrl} target="_blank" rel="noreferrer">Where to get a key</a>}
    </div>
  );
}

const ENGINE: Record<string, string> = { espeak: "eSpeak, on this server", piper: "Piper, on this server" };
const GPU_PHASE: Record<string, string> = { off: "off", renting: "renting", loading: "loading", starting: "starting", ready: "ready", stopping: "stopping", stopped: "stopped", error: "a problem" };

/** One line of What runs where: what, where it runs now, and where to change it. */
function RunsRow({ id, what, children, go, goLabel }: { id: string; what: string; children: React.ReactNode; go?: () => void; goLabel?: string }) {
  return (
    <div id={id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-1.5 border-b border-base-300 last:border-b-0">
      <div className="w-36 shrink-0 font-semibold text-sm">{what}</div>
      <div className="flex-1 min-w-48 text-sm text-base-content/80">{children}</div>
      {go && <button type="button" className="btn btn-link btn-xs px-0" onClick={go}>{goLabel}</button>}
    </div>
  );
}

/** The agents' own GPU in one line (polled with the card: one poll for both). */
function OwnGpuLine() {
  const { st } = useLlmGpu();
  if (!st || (st.phase === "off" && !st.route.onCloud)) return <span id="ai-runs-gpu" className="text-xs text-base-content/60">Own GPU: off.</span>;
  return (
    <span id="ai-runs-gpu" data-phase={st.phase} className={`text-xs ${st.route.onCloud ? "text-warning" : "text-base-content/60"}`}>
      Own GPU: {GPU_PHASE[st.phase] ?? st.phase}{st.gpu ? ` (${st.gpu})` : ""}. The agents&apos; requests go to {st.route.answering}{st.route.onCloud && st.route.reason ? `: ${st.route.reason}` : ""}.
    </span>
  );
}

/** The own GPU Whisper in one line (polled with its card: one poll for both). */
function WhisperGpuLine() {
  const { st } = useWhisperGpu();
  return <span id="ai-runs-stt-gpu" data-phase={st?.phase ?? "off"} className={`text-xs ${st?.onFallback ? "text-warning" : "text-base-content/60"}`}>{whisperGpuLine(st) || "Own GPU Whisper: off."}{st?.onFallback && st.fallbackWhy ? ` Calls use OpenRouter: ${st.fallbackWhy}.` : ""}</span>;
}

export function AIProviders() {
  const [view, setView] = useState<View | null>(null);
  const [account, setAccount] = useState("");
  const [model, setModel] = useState("");
  const [modelsOf, setModelsOf] = useState<{ account: string; list: string[] }>({ account: "", list: [] });
  const [applying, setApplying] = useState(false);
  const [pick, setPick] = useState("");
  const focus = useTeamSettingsOpen()?.focus;

  const load = useCallback(async () => {
    const r = await fetch("/api/llm-lc/providers", { cache: "no-store" });
    const j = await r.json();
    if (!r.ok) { toast.error(j?.error || `HTTP ${r.status}`); return; }
    setView(j);
    setAccount((x) => x || j.main?.account || j.accounts.find((a: Account) => a.connected && isLlm(a))?.id || "");
    setModel((x) => x || j.main?.model || "");
  }, []);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);
  // Opened at one part (the GPU bar: Own GPUs): scrolled to it once the tab is there.
  const loaded = !!view;
  useEffect(() => { if (loaded && focus) document.getElementById(focus)?.scrollIntoView({ block: "start", behavior: "smooth" }); }, [loaded, focus]);

  const accountConnected = !!view?.accounts.find((a) => a.id === account && isLlm(a))?.connected;
  useEffect(() => {
    if (!account || !accountConnected) return;
    fetch(`/api/llm-lc/models?account=${encodeURIComponent(account)}`).then((r) => r.json())
      .then((j) => setModelsOf({ account, list: Array.isArray(j.models) ? j.models : [] }))
      .catch(() => setModelsOf({ account, list: [] }));
  }, [account, accountConnected]);
  const models = modelsOf.account === account && accountConnected ? modelsOf.list : [];

  const apply = async () => {
    setApplying(true);
    try {
      const j = await post({ action: "main", account, model });
      setView(j);
      const r = j.applied;
      if (r.reconnected.ok) toast.success(`The agents use ${model} now${r.updated.length ? ` (${r.updated.join(", ")})` : ""}.`);
      else {
        toast.warning(`Letta Code could not be connected again (${r.reconnected.error}). Restarting it...`);
        toast[(await restartLettaCode()) ? "success" : "error"](
          "Letta Code restarts with the new model; the agents are set up again when it is ready.",
        );
      }
    } catch (e) { toast.error((e as Error).message); }
    finally { setApplying(false); }
  };

  if (!view) return <div className="py-6 text-center"><span className="loading loading-spinner" /></div>;
  const connected = view.accounts.filter((a) => a.connected && isLlm(a));
  const vast = view.accounts.find((a) => !isLlm(a));
  const linked = view.accounts.filter((a) => a.connected), unlinked = view.accounts.filter((a) => !a.connected);
  const picked = unlinked.find((a) => a.id === pick) ?? unlinked[0];
  const runs = view.runs;
  return (
    <div id="ai-providers" className="flex flex-col gap-5">
      <section className="flex flex-col gap-3">
        <h3 className="font-semibold">Accounts</h3>
        <p className="text-xs text-base-content/60">A key is kept by the AI Hub&apos;s key-proxy, out of the agents&apos; reach, and never shown again.</p>
        {linked.length > 0 && <div className="rounded-lg border border-base-300 px-3">{linked.map((a) => <AccountRow key={`${a.id}:${a.baseUrl}`} a={a} onSaved={setView} />)}</div>}
        {picked && <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="ai-account-pick" className="text-sm font-semibold">Connect an account</label>
            <select id="ai-account-pick" className="select select-bordered select-sm" value={picked.id} onChange={(e) => setPick(e.target.value)}>
              {unlinked.map((a) => <option key={a.id} value={a.id}>{a.label}{isLlm(a) ? "" : " (GPU rental)"}</option>)}
            </select>
          </div>
          <AccountRow key={`${picked.id}:${picked.baseUrl}`} a={picked} onSaved={setView} />
        </div>}
      </section>
      <section id="ai-main-model" className="flex flex-col gap-2">
        <h3 className="font-semibold">The agents&apos; model</h3>
        <div className="flex gap-2 flex-wrap">
          <select id="ai-main-model-account" className="select select-bordered select-sm" value={account} onChange={(e) => { setAccount(e.target.value); setModel(""); }} disabled={!connected.length}>
            <option value="">Account</option>
            {connected.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
          </select>
          <input id="ai-main-model-input" list="ai-provider-models" className="input input-bordered input-sm flex-1 min-w-56" placeholder="The agents' main model" value={model} onChange={(e) => setModel(e.target.value)} disabled={!account} />
          <datalist id="ai-provider-models">{models.map((m) => <option key={m} value={m} />)}</datalist>
          <button type="button" id="ai-main-model-apply" className="btn btn-sm btn-primary" disabled={applying || !account || !model.trim()} onClick={apply}>
            {applying ? <span className="loading loading-spinner loading-xs" /> : "Use for the agents"}
          </button>
        </div>
      </section>
      <section id="own-gpus" className="flex flex-col gap-2 scroll-mt-4">
        <h3 className="font-semibold">Own GPUs <span className="text-xs font-normal text-base-content/60">rented on Vast.ai</span></h3>
        {vast && !vast.connected
          ? <p id="own-gpus-unconnected" className="text-sm text-base-content/70">Connect the Vast.ai account above (its API key) to rent a GPU of your own for the agents&apos; model, or for Speech to Text.</p>
          : <div className="grid gap-3 xl:grid-cols-2"><LlmGpuCard /><WhisperGpuCard /></div>}
      </section>
      <section id="ai-runs" className="flex flex-col gap-2">
        <h3 className="font-semibold">What runs where</h3>
        <div className="rounded-lg border border-base-300 px-3">
          <RunsRow id="ai-runs-agents" what="The agents' model">
            <p id="ai-main-model-current">
              {view.main ? <>The agents use <b>{view.main.model}</b> on {view.accounts.find((a) => a.id === view.main!.account)?.label}.</> : "No main model chosen yet: connect a model account above, then choose its model."}
            </p>
            <OwnGpuLine />
          </RunsRow>
          <RunsRow id="ai-runs-stt" what="Speech to Text" go={() => openTeamSettings("stt")} goLabel="Speech to Text">
            <p>{runs ? <>Calls use <b>{runs.stt.model || "not known"}</b> on {runs.stt.account}.</> : "not known"}</p>
            <WhisperGpuLine />
          </RunsRow>
          <RunsRow id="ai-runs-voices" what="Voices" go={() => openTeamSettings("voices")} goLabel="Voices">
            {runs ? (ENGINE[runs.tts.engine] ? ENGINE[runs.tts.engine] : <><b>{runs.tts.model || "a cloud voice model"}</b> on OpenRouter</>) : "not known"}
          </RunsRow>
        </div>
      </section>
    </div>
  );
}
