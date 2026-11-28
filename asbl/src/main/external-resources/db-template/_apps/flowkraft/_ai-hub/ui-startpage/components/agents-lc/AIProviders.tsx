"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { restartLettaCode } from "@/lib/agents-debug/restartLettaCode";
import { openTeamSettings, useTeamSettingsOpen } from "@/lib/team/teamSettings";
import { useLlmGpu } from "@/lib/gpu/llmGpuStore";
import { LlmGpuCard } from "@/components/gpu/LlmGpuCard";
import { useWhisperGpu } from "@/lib/gpu/whisperGpuStore";
import { WhisperGpuCard, whisperGpuLine } from "@/components/gpu/WhisperGpuCard";
import { ModelPicker, ThinkingEffort } from "./AgentModelPickers";
import { CHAT_AGENTS } from "@/lib/chat/agents";

/*
 * AI Providers, in the Team & AI Settings window:
 *   Accounts          a key entered once, kept by the key-proxy, never shown again (the model accounts, and Vast.ai where the own GPUs are rented):
 *                     the connected ones one line each (Test, Forget), the others in one Connect an account dropdown with one key form
 *   The agents' model the default model, chosen from the connected model accounts' models, and its thinking effort; Assign to agents (a
 *                     dropdown: every agent ticked at first) gives them to the ticked ones; each agent's own model and thinking in it too
 *   Own GPUs          the machines rented on Vast.ai: the agents' model GPU (and the Whisper GPU, in Speech to Text)
 *   What runs where   at the bottom: the agents' model (and its own GPU when one is rented), Speech to Text, Voices: one line each, with
 *                     where to change it
 */

type Account = { id: string; label: string; baseUrl: string; keyUrl?: string; editableBaseUrl?: boolean; kind?: "llm" | "gpu"; connected: boolean; savedAt: number | null };
type Runs = { stt: { model: string; account: string }; tts: { engine: string; model?: string } };
type View = { accounts: Account[]; main: { account: string; model: string; effort?: string | null } | null; mainHandle: string | null; runs?: Runs };
type AgentRow = { key: string; name: string; created: boolean; model: string | null; thinking: { set: string | null; levels: string[] } | null; busy: boolean; onDefault: boolean };
/** A model handle as people read it: the main account's model by its name, another account's with the account ("~openrouter/x": "x (openrouter)"). */
const modelLabel = (handle: string | null) => {
  if (!handle) return null;
  const m = handle.slice(handle.indexOf("/") + 1);
  return m.startsWith("~") && m.includes("/") ? `${m.slice(m.indexOf("/") + 1)} (${m.slice(1, m.indexOf("/"))})` : m;
};
const capital = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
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
  const [effort, setEffort] = useState("");
  const [levels, setLevels] = useState<{ model: string; list: string[] } | null>(null);
  const [agents, setAgents] = useState<AgentRow[] | null>(null);
  const [unticked, setUnticked] = useState<string[]>([]); // all ticked at first
  const [assignOpen, setAssignOpen] = useState(false); // the Assign to agents dropdown
  const [own, setOwn] = useState<string | null>(null); // the agent whose own model and thinking are shown in it
  const [pick, setPick] = useState("");
  const focus = useTeamSettingsOpen()?.focus;

  const load = useCallback(async () => {
    const r = await fetch("/api/llm-lc/providers", { cache: "no-store" });
    const j = await r.json();
    if (!r.ok) { toast.error(j?.error || `HTTP ${r.status}`); return; }
    setView(j);
    setAccount((x) => x || j.main?.account || j.accounts.find((a: Account) => a.connected && isLlm(a))?.id || "");
    setModel((x) => x || j.main?.model || "");
    setEffort((x) => x || j.main?.effort || "");
  }, []);
  const loadAgents = useCallback(async () => {
    const r = await fetch("/api/llm-lc/agents", { cache: "no-store" }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setAgents(r?.ok && Array.isArray(j.agents) ? j.agents : []);
  }, []);
  useEffect(() => { const t = setTimeout(loadAgents, 0); return () => clearTimeout(t); }, [loadAgents]);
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
  // the thinking levels of the model typed or picked (a moment after the typing stops); the effort kept when it offers it, else Low or its least
  const typed = model.trim();
  useEffect(() => {
    if (!typed) return;
    let on = true;
    const t = setTimeout(() => {
      fetch(`/api/llm-lc/agents?levels=${encodeURIComponent(typed)}`).then((r) => r.json()).then((j) => {
        if (!on) return;
        const list: string[] = Array.isArray(j.levels) ? j.levels : [];
        setLevels({ model: typed, list });
        setEffort((x) => (list.includes(x) ? x : list.includes("low") ? "low" : list[0] ?? ""));
      }, () => { if (on) setLevels({ model: typed, list: [] }); });
    }, 400);
    return () => { on = false; clearTimeout(t); };
  }, [typed]);
  const levelList = levels?.model === typed ? levels.list : [];
  const ready = (agents ?? []).filter((a) => a.created);
  const ticked = ready.filter((a) => !unticked.includes(a.key)).map((a) => a.key);
  const applyLabel = ticked.length && ticked.length === ready.length ? "Apply to all agents" : ticked.length ? `Apply to ${ticked.length} agent${ticked.length === 1 ? "" : "s"}` : "Save as the default";

  const apply = async () => {
    setApplying(true);
    try {
      const j = await post({ action: "main", account, model, effort: levelList.length ? effort : null, agents: ticked });
      setView(j);
      const r = j.applied;
      const what = `${model}${r.level ? `, thinking ${capital(r.level)}` : ""}`;
      const name = (k: string) => agents?.find((a) => a.key === k)?.name ?? k;
      const done = (r.results as { key: string; ok: boolean; error?: string }[]).filter((x) => x.ok), failed = (r.results as { key: string; ok: boolean; error?: string }[]).filter((x) => !x.ok);
      if (r.reconnected.ok) {
        toast.success(done.length ? `${what}: given to ${done.map((x) => name(x.key)).join(", ")}.` : `${what} is the default now (for new agents).`);
        if (failed.length) toast.error(`Not given to ${failed.map((x) => `${name(x.key)} (${x.error})`).join(", ")}.`);
        void loadAgents();
        setAssignOpen(false);
      } else {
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
        <div className="flex gap-2 flex-wrap items-center">
          <select id="ai-main-model-account" className="select select-bordered select-sm" value={account} onChange={(e) => { setAccount(e.target.value); setModel(""); }} disabled={!connected.length}>
            <option value="">Account</option>
            {connected.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
          </select>
          <input id="ai-main-model-input" list="ai-provider-models" className="input input-bordered input-sm flex-1 min-w-56" placeholder="The agents' main model" value={model} onChange={(e) => setModel(e.target.value)} disabled={!account} />
          <datalist id="ai-provider-models">{models.map((m) => <option key={m} value={m} />)}</datalist>
          {levelList.length > 0 && <>
            <label htmlFor="ai-main-effort" className="text-sm">Thinking effort</label>
            <select id="ai-main-effort" className="select select-bordered select-sm" value={effort} onChange={(e) => setEffort(e.target.value)}>
              {levelList.map((l) => <option key={l} value={l}>{capital(l)}</option>)}
            </select>
          </>}
          {typed && levels?.model === typed && !levelList.length && <span className="text-sm text-base-content/60" id="ai-main-effort-none">no thinking levels</span>}
        </div>
        <div className="relative self-start" id="ai-assign">
          <button type="button" id="ai-assign-button" className="btn btn-sm btn-primary" aria-expanded={assignOpen} disabled={!account || !typed}
            title="Choose the agents that get this model and thinking effort (all of them, or some)"
            onClick={() => { if (!assignOpen) void loadAgents(); setAssignOpen(!assignOpen); }}>Assign to agents ▾</button>
          {assignOpen && <>
            <div className="fixed inset-0 z-30" onClick={() => setAssignOpen(false)} />
            <div id="ai-assign-menu" className="absolute left-0 top-full mt-1 z-40 w-[36rem] max-w-[85vw] max-h-[60vh] overflow-auto bg-base-100 border border-base-300 rounded-box shadow-lg p-3 flex flex-col gap-2">
              <div className="text-xs text-base-content/70">
                Gives <b>{typed}</b>{levelList.length && effort ? <>, thinking <b>{capital(effort)}</b>,</> : null} to the agents you tick, and keeps it as the default for new agents.
              </div>
              <div className="flex gap-3 text-xs">
                <button type="button" className="link link-primary" id="ai-assign-all" onClick={() => setUnticked([])}>Select all</button>
                <button type="button" className="link link-primary" id="ai-assign-none" onClick={() => setUnticked(ready.map((x) => x.key))}>Deselect all</button>
              </div>
              {agents === null ? <div className="py-3 text-center"><span className="loading loading-spinner loading-sm" /></div> : agents.map((a) => {
                const A = CHAT_AGENTS[a.key]?.Avatar;
                return (
                  <div key={a.key} className="flex flex-col gap-1" data-testid={`ai-agent-${a.key}`}>
                    <div className="flex items-center gap-2 min-w-0">
                      <label className="flex items-center gap-2 cursor-pointer shrink-0">
                        <input type="checkbox" className="checkbox checkbox-sm" disabled={!a.created} checked={a.created && !unticked.includes(a.key)}
                          onChange={(e) => setUnticked((x) => (e.target.checked ? x.filter((k) => k !== a.key) : [...x, a.key]))} />
                        {A && <A size={28} />}<span className="font-semibold text-sm">{a.name}</span>
                      </label>
                      <span className="text-xs text-base-content/60 truncate">
                        {a.created ? `${modelLabel(a.model) ?? "-"}${a.thinking?.set ? ` · thinking ${capital(a.thinking.set)}` : ""}` : "not set up yet"}
                      </span>
                      {a.onDefault && <span className="badge badge-ghost badge-sm shrink-0">the default</span>}
                      {a.created && <button type="button" className="link link-primary text-xs ml-auto shrink-0" data-testid={`ai-agent-own-${a.key}`}
                        title={`Give ${a.name} a model or thinking effort of its own`} onClick={() => setOwn(own === a.key ? null : a.key)}>{own === a.key ? "Close" : "Its own…"}</button>}
                    </div>
                    {own === a.key && a.created && (
                      <div className="ml-9 flex flex-col gap-1 border-l-2 border-base-300 pl-3">
                        <ModelPicker d={{ key: a.key, model: modelLabel(a.model), busy: a.busy }} onChanged={() => void loadAgents()} />
                        <ThinkingEffort d={{ key: a.key, thinking: a.thinking ?? undefined }} onChanged={() => void loadAgents()} />
                      </div>
                    )}
                  </div>
                );
              })}
              <div className="flex gap-2 items-center mt-1">
                <button type="button" id="ai-main-model-apply" className="btn btn-sm btn-primary" disabled={applying || agents === null} onClick={apply}>
                  {applying ? <span className="loading loading-spinner loading-xs" /> : applyLabel}
                </button>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAssignOpen(false)}>Cancel</button>
                {!ready.length && agents !== null && <span className="text-xs text-base-content/60">The agents are not set up yet: they get the default when they are.</span>}
              </div>
            </div>
          </>}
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
              {view.main ? <>The default is <b>{view.main.model}</b> on {view.accounts.find((a) => a.id === view.main!.account)?.label}{view.main.effort ? <>, thinking <b>{capital(view.main.effort)}</b></> : null}{agents && agents.some((a) => a.created && !a.onDefault) ? `; ${agents.filter((a) => a.created && !a.onDefault).map((a) => a.name).join(", ")} ${agents.filter((a) => a.created && !a.onDefault).length === 1 ? "has its" : "have their"} own` : ""}.</> : "No main model chosen yet: connect a model account above, then choose its model."}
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
