"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { restartLettaCode } from "@/lib/agents-debug/restartLettaCode";
import { openTeamSettings, useTeamSettingsOpen } from "@/lib/team/teamSettings";
import { useLlmGpu } from "@/lib/gpu/llmGpuStore";
import { LlmGpuCard } from "@/components/gpu/LlmGpuCard";
import { useWhisperGpu } from "@/lib/gpu/whisperGpuStore";
import { WhisperGpuCard, whisperGpuLine } from "@/components/gpu/WhisperGpuCard";
import { ModelPicker, ModelsWindow, ThinkingEffort, type ModelRow } from "./AgentModelPickers";
import { AutoCompact } from "./AutoCompact";
import { Unread } from "@/components/shared/Unread";
import { CHAT_AGENTS } from "@/lib/chat/agents";
import { TEAM } from "@/src/agents-lc/team";

/*
 * AI Providers, in the Team & AI Settings window:
 *   Accounts          a key entered once, kept by the key-proxy, never shown again (the model accounts, and Vast.ai where the own GPUs are rented):
 *                     the connected ones one line each (Test, Change key: the key form again, Save replaces the stored key, Remove), the
 *                     others in one Connect an account dropdown with one key form
 *   The agents' model the default model (Change: the models window, every connected model account's models) and its thinking effort (the
 *                     levels of that model), each saved at once; Assign to agents (a dropdown: every agent ticked at first) gives them to
 *                     the ticked ones; each agent's own model and thinking in it too
 *   Auto Compact      where the agents compact their conversation: the global value, each agent's point and why, own values (AutoCompact.tsx)
 *   Own GPUs          the machines rented on Vast.ai: the agents' model GPU (and the Whisper GPU, in Speech to Text)
 *   What runs where   at the bottom: the agents' model (and its own GPU when one is rented), Speech to Text, Voices: one line each, with
 *                     where to change it
 */

type Account = { id: string; label: string; baseUrl: string; keyUrl?: string; editableBaseUrl?: boolean; kind?: "llm" | "gpu"; connected: boolean; savedAt: number | null };
type Runs = { stt: { model: string; account: string }; tts: { engine: string; model?: string } };
type View = { accounts: Account[]; main: { account: string; model: string; effort?: string | null } | null; mainHandle: string | null; runs?: Runs };
type AgentRow = { key: string; name: string; created: boolean; model: string | null; thinking: { set: string | null; levels: string[] } | null; busy: boolean; onDefault: boolean; waiting: boolean };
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
  const [changing, setChanging] = useState(false);

  const save = async () => {
    setBusy(true);
    try { onSaved(await post({ action: "save", id: a.id, key: key || undefined, baseUrl: a.editableBaseUrl ? baseUrl : undefined })); setKey(""); setChanging(false); toast.success(`${a.label} saved.`); }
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

  // the key form: an account not connected yet, or a connected one getting a new key (Change key; the server replaces the stored one)
  const keyFields = (
    <>
      {a.editableBaseUrl && (
        <input id={`ai-account-base-url-${a.id}`} className="input input-bordered input-sm w-full" placeholder="https://provider.example.com/v1 (its OpenAI-compatible address)"
          value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} />
      )}
      <div className="flex gap-2">
        <input id={`ai-account-key-${a.id}`} type="password" autoComplete="off" className="input input-bordered input-sm flex-1"
          placeholder={a.connected ? `New ${a.label} API key` : `${a.label} API key`} value={key} onChange={(e) => setKey(e.target.value)} />
        <button id={`ai-account-save-${a.id}`} type="button" className="btn btn-sm btn-primary" disabled={busy || !key || (!!a.editableBaseUrl && !baseUrl.trim())} onClick={save}>Save</button>
      </div>
      {a.keyUrl && <a id={`ai-account-key-link-${a.id}`} className="link text-xs text-base-content/60 self-start" href={a.keyUrl} target="_blank" rel="noreferrer">Where to get a key</a>}
    </>
  );

  if (a.connected) return (
    <div id={`ai-account-${a.id}`} className="flex flex-wrap items-center gap-3 py-2 border-b border-base-300 last:border-b-0">
      <span id={`ai-account-label-${a.id}`} className="font-semibold">{a.label}</span>
      {!isLlm(a) && <span className="text-xs text-base-content/60">own GPUs</span>}
      {a.editableBaseUrl && <span id={`ai-account-base-url-shown-${a.id}`} className="text-xs text-base-content/60 truncate">{a.baseUrl}</span>}
      <span id={`ai-account-status-${a.id}`} data-connected="true" className="text-xs text-success">connected</span>
      <span className="flex-1" />
      <button id={`ai-account-test-${a.id}`} type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={test}>Test</button>
      <button id={`ai-account-change-key-${a.id}`} type="button" className="btn btn-sm btn-ghost" disabled={busy} aria-expanded={changing}
        onClick={() => { setChanging(!changing); setKey(""); }}>{changing ? "Cancel" : "Change key"}</button>
      <button id={`ai-account-remove-${a.id}`} type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={forget}>Remove</button>
      {tested && <div id={`ai-account-tested-${a.id}`} className="basis-full text-xs text-base-content/60">{tested}</div>}
      {changing && <div id={`ai-account-change-form-${a.id}`} className="basis-full flex flex-col gap-2 max-w-2xl pb-2">{keyFields}</div>}
    </div>
  );
  return <div id={`ai-account-${a.id}`} className="flex flex-col gap-2 max-w-2xl">{keyFields}</div>;
}

const ENGINE: Record<string, string> = { espeak: "eSpeak, on this server", piper: "Piper, on this server" };
const GPU_PHASE: Record<string, string> = { off: "off", renting: "renting", loading: "loading", starting: "starting", ready: "ready", stopping: "stopping", stopped: "stopped", error: "a problem" };

/** One line of What runs where: what, where it runs now, and where to change it. */
function RunsRow({ id, what, children, go, goLabel }: { id: string; what: string; children: React.ReactNode; go?: () => void; goLabel?: string }) {
  return (
    <div id={id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-1.5 border-b border-base-300 last:border-b-0">
      <div className="w-36 shrink-0 font-semibold text-sm">{what}</div>
      <div className="flex-1 min-w-48 text-sm text-base-content/80">{children}</div>
      {go && <button type="button" id={`${id}-go`} className="btn btn-link btn-xs px-0" onClick={go}>{goLabel}</button>}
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
  const [applying, setApplying] = useState(false);
  const [info, setInfo] = useState<{ of: string; levels: string[]; label: string | null } | null>(null); // the default model's levels and name
  const [changing, setChanging] = useState(false); // the models window of the default model
  const [savingEffort, setSavingEffort] = useState(false);
  const [agents, setAgents] = useState<AgentRow[] | null>(null);
  const [unticked, setUnticked] = useState<string[]>([]); // all ticked at first
  const [assignOpen, setAssignOpen] = useState(false); // the Assign to agents dropdown
  const [own, setOwn] = useState<string | null>(null); // the agent whose own model and thinking are shown in it
  const [pick, setPick] = useState("");
  const focus = useTeamSettingsOpen()?.focus;

  const [unread, setUnread] = useState(""); // why the accounts could not be read
  const load = useCallback(async () => {
    const r = await fetch("/api/llm-lc/providers", { cache: "no-store" }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (!r?.ok) { setUnread(j?.error || "The AI accounts could not be read."); return; }
    setUnread(""); setView(j);
  }, []);
  const loadAgents = useCallback(async () => {
    const r = await fetch("/api/llm-lc/agents", { cache: "no-store" }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setAgents(r?.ok && Array.isArray(j.agents) ? j.agents : []);
  }, []);
  useEffect(() => { const t = setTimeout(loadAgents, 0); return () => clearTimeout(t); }, [loadAgents]);
  // a busy agent gets the default when it is free: read again until it has it
  useEffect(() => {
    if (!agents?.some((a) => a.waiting)) return;
    const t = setTimeout(loadAgents, 3000);
    return () => clearTimeout(t);
  }, [agents, loadAgents]);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);
  // Opened at one part (the GPU bar: Own GPUs): scrolled to it once the tab is there.
  const loaded = !!view;
  useEffect(() => { if (loaded && focus) document.getElementById(focus)?.scrollIntoView({ block: "start", behavior: "smooth" }); }, [loaded, focus]);

  // the default model's thinking levels (its own: the Thinking effort lists them) and its name as Letta Code's list gives it
  const mainKey = view?.main ? `${view.main.account}|${view.main.model}` : "";
  useEffect(() => {
    if (!mainKey) return;
    const at = mainKey.indexOf("|"), account = mainKey.slice(0, at), model = mainKey.slice(at + 1);
    let on = true;
    fetch(`/api/llm-lc/agents?levels=${encodeURIComponent(model)}&account=${encodeURIComponent(account)}`, { cache: "no-store" }).then((r) => r.json()).then(
      (j) => { if (on) setInfo({ of: mainKey, levels: Array.isArray(j.levels) ? j.levels : [], label: typeof j.label === "string" ? j.label : null }); },
      () => { if (on) setInfo({ of: mainKey, levels: [], label: null }); });
    return () => { on = false; };
  }, [mainKey]);
  const main = view?.main ?? null;
  const mainInfo = info?.of === mainKey ? info : null;
  const levelList = mainInfo?.levels ?? [];
  const mainName = main ? mainInfo?.label ?? main.model : "";
  const ready = (agents ?? []).filter((a) => a.created);
  const ticked = ready.filter((a) => !unticked.includes(a.key)).map((a) => a.key);
  const ownModel = ready.filter((a) => !a.onDefault && !a.waiting);
  const applyLabel = ticked.length && ticked.length === ready.length ? "Apply to all agents" : ticked.length ? `Apply to ${ticked.length} agent${ticked.length === 1 ? "" : "s"}` : "Apply";

  /** Use in the models window: the default at once (a new agent gets it; the agents keep theirs until Assign to agents gives it to them). */
  const makeDefault = async (m: ModelRow) => {
    const was = main?.effort ?? null;
    const effort = !m.levels.length ? null : was && m.levels.includes(was) ? was : m.levels.includes("low") ? "low" : m.levels[0];
    const j = await post({ action: "main", account: m.accountId, model: m.name, effort, agents: [] });
    setView(j);
    const r = j.applied;
    void loadAgents();
    if (r.reconnected.ok) toast.success(`${m.label ?? m.name} is the default now${r.level ? `, thinking ${capital(r.level)}` : ""}. Assign to agents gives it to them.`);
    else {
      toast.warning(`The agents' server could not be connected again (${r.reconnected.error}). Restarting it...`);
      toast[(await restartLettaCode()) ? "success" : "error"]("The agents' server restarts with the new model; the agents are set up again when it is ready.");
    }
  };
  const saveEffort = async (level: string) => {
    setSavingEffort(true);
    try { setView(await post({ action: "effort", effort: level })); toast.success(`Thinking ${capital(level)} is the default now. Assign to agents gives it to them.`); }
    catch (e) { toast.error((e as Error).message); }
    finally { setSavingEffort(false); }
  };
  /** Assign to agents, Apply: the default as saved goes to the agents ticked. */
  const apply = async () => {
    setApplying(true);
    try {
      const j = await post({ action: "assign", agents: ticked });
      setView(j);
      const r = j.applied as { level: string | null; results: { key: string; ok: boolean; later?: boolean; error?: string }[] };
      const what = `${mainName}${r.level ? `, thinking ${capital(r.level)}` : ""}`;
      const name = (k: string) => agents?.find((a) => a.key === k)?.name ?? k;
      const done = r.results.filter((x) => x.ok && !x.later), later = r.results.filter((x) => x.later), failed = r.results.filter((x) => !x.ok);
      if (done.length) toast.success(`${what}: given to ${done.map((x) => name(x.key)).join(", ")}.`);
      if (later.length) toast.info(`${what}: ${later.map((x) => name(x.key)).join(", ")} ${later.length === 1 ? "is busy and gets" : "are busy and get"} it when free.`);
      if (failed.length) toast.error(`Not given to ${failed.map((x) => `${name(x.key)} (${x.error})`).join(", ")}.`);
      void loadAgents();
      setAssignOpen(false);
    } catch (e) { toast.error((e as Error).message); }
    finally { setApplying(false); }
  };

  if (!view && unread) return <div className="py-6"><Unread id="ai-providers-unread" againId="btn-ai-providers-again" onAgain={() => { setUnread(""); void load(); }}>{unread}</Unread></div>;
  if (!view) return <div id="ai-providers-loading" className="py-6 text-center"><span className="loading loading-spinner" /></div>;
  const connected = view.accounts.filter((a) => a.connected && isLlm(a));
  const vast = view.accounts.find((a) => !isLlm(a));
  const linked = view.accounts.filter((a) => a.connected), unlinked = view.accounts.filter((a) => !a.connected);
  const picked = unlinked.find((a) => a.id === pick) ?? unlinked[0];
  const runs = view.runs;
  const mainAccountLabel = main ? view.accounts.find((a) => a.id === main.account)?.label ?? main.account : "";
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
        <div className="rounded-lg border border-base-300 px-3 py-2 flex flex-col gap-2">
          <div id="ai-main-model-line" className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
            <span>Model:</span>
            {main ? <><b id="ai-main-model-name">{mainName}</b><span className="text-xs text-base-content/60 break-all">{view.mainHandle} · {mainAccountLabel}</span></>
              : <span id="ai-main-model-none" className="text-base-content/60">none chosen yet</span>}
            <button type="button" id="ai-main-model-change" className="btn btn-xs btn-outline" disabled={!connected.length}
              title={connected.length ? "Choose the default model among the connected accounts' models" : "Connect a model account first (Accounts)"} onClick={() => setChanging(true)}>Change</button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="ai-main-effort" className="text-sm">Thinking effort</label>
            {levelList.length > 0
              ? <select id="ai-main-effort" className="select select-bordered select-sm" value={main?.effort ?? ""} disabled={savingEffort} onChange={(e) => void saveEffort(e.target.value)}>
                  {!main?.effort && <option value="">the model&apos;s default</option>}
                  {levelList.map((l) => <option key={l} value={l}>{capital(l)}</option>)}
                </select>
              : <span id="ai-main-effort-none" className="text-sm text-base-content/60">{!main ? "choose a model first" : mainInfo ? "none to choose for this model" : "…"}</span>}
            <div className="relative" id="ai-assign">
              <button type="button" id="ai-assign-button" className="btn btn-sm btn-primary" aria-expanded={assignOpen} disabled={!main}
                title="Choose the agents that get the default model and thinking effort (all of them, or some)"
                onClick={() => { if (!assignOpen) void loadAgents(); setAssignOpen(!assignOpen); }}>Assign to agents ▾</button>
              {assignOpen && main && <>
                <div id="ai-assign-backdrop" className="fixed inset-0 z-30" onClick={() => setAssignOpen(false)} />
                <div id="ai-assign-menu" className="absolute left-0 top-full mt-1 z-40 w-[36rem] max-w-[85vw] max-h-[60vh] overflow-auto bg-base-100 border border-base-300 rounded-box shadow-lg p-3 flex flex-col gap-2">
                  <div className="text-xs text-base-content/70">
                    Gives <b>{mainName}</b>{levelList.length && main.effort ? <> with thinking <b>{capital(main.effort)}</b></> : null} to the agents you tick.
                  </div>
                  <div className="flex gap-3 text-xs">
                    <button type="button" className="link link-primary" id="ai-assign-all" onClick={() => setUnticked([])}>Select all</button>
                    <button type="button" className="link link-primary" id="ai-assign-none" onClick={() => setUnticked(ready.map((x) => x.key))}>Deselect all</button>
                  </div>
                  {agents === null ? <div id="ai-assign-loading" className="py-3 text-center"><span className="loading loading-spinner loading-sm" /></div> : agents.map((a) => {
                    const A = CHAT_AGENTS[a.key]?.Avatar;
                    const role = TEAM.find((m) => m.key === a.key)?.title;
                    return (
                      <div key={a.key} className="flex flex-col gap-1" data-testid={`ai-agent-${a.key}`}>
                        <div className="flex items-center gap-2 min-w-0">
                          <label className="flex items-center gap-2 cursor-pointer min-w-0">
                            <input type="checkbox" className="checkbox checkbox-sm" data-testid={`ai-agent-tick-${a.key}`} disabled={!a.created} checked={a.created && !unticked.includes(a.key)}
                              onChange={(e) => setUnticked((x) => (e.target.checked ? x.filter((k) => k !== a.key) : [...x, a.key]))} />
                            {A && <A size={28} />}
                            <span className="flex flex-col min-w-0 leading-tight">
                              <span className="font-semibold text-sm">{a.name}{role && <span className="font-normal text-xs text-base-content/60"> · {role}</span>}</span>
                              <span className="text-xs text-base-content/60 truncate" data-testid={`ai-agent-model-${a.key}`}>
                                {a.created ? `${modelLabel(a.model) ?? "-"}${a.thinking?.set ? ` · thinking ${capital(a.thinking.set)}` : ""}` : "not set up yet"}
                              </span>
                            </span>
                          </label>
                          {a.onDefault && <span className="badge badge-ghost badge-sm shrink-0" data-testid={`ai-agent-on-default-${a.key}`}>the default</span>}
                          {a.waiting && <span className="badge badge-ghost badge-sm shrink-0" data-testid={`ai-agent-waiting-${a.key}`}>gets the default when free</span>}
                          {a.created && <button type="button" className="link link-primary text-xs ml-auto shrink-0" data-testid={`ai-agent-own-${a.key}`}
                            title={`Give ${a.name} a model or thinking effort of its own`} onClick={() => setOwn(own === a.key ? null : a.key)}>{own === a.key ? "Close" : "Its own…"}</button>}
                        </div>
                        {own === a.key && a.created && (
                          <div className="ml-9 flex flex-col gap-1 border-l-2 border-base-300 pl-3">
                            <ModelPicker d={{ key: a.key, name: a.name, model: modelLabel(a.model), busy: a.busy }} onChanged={() => void loadAgents()} />
                            <ThinkingEffort d={{ key: a.key, thinking: a.thinking ?? undefined }} onChanged={() => void loadAgents()} />
                          </div>
                        )}
                      </div>
                    );
                  })}
                  <div className="flex gap-2 items-center mt-1">
                    <button type="button" id="ai-main-model-apply" className="btn btn-sm btn-primary" disabled={applying || agents === null || !ticked.length} onClick={apply}>
                      {applying ? <span className="loading loading-spinner loading-xs" /> : applyLabel}
                    </button>
                    <button type="button" id="ai-assign-cancel" className="btn btn-sm btn-ghost" onClick={() => setAssignOpen(false)}>Cancel</button>
                    {!ready.length && agents !== null && <span id="ai-assign-not-set-up" className="text-xs text-base-content/60">The agents are not set up yet: they get the default when they are.</span>}
                  </div>
                </div>
              </>}
            </div>
          </div>
          <p className="text-xs text-base-content/60">Saved as the default at once: a new agent gets it. The agents keep their own model and thinking effort until Assign to agents gives them the default.</p>
        </div>
        {changing && (
          <ModelsWindow title="The agents' default model" onClose={() => setChanging(false)}
            list={(q, page) => `/api/llm-lc/models?list=1&q=${encodeURIComponent(q)}&page=${page}`}
            note={<>The models of the connected accounts (Accounts above). The one chosen is the default at once: a new agent gets it, the agents keep theirs until Assign to agents gives it to them. Each model has its own thinking levels: the Thinking effort stays when the new model offers it, else it becomes Low (or the model&apos;s least).</>}
            question={(m) => `Make ${m.label ?? m.name} (${m.account}) the default?`}
            onUse={makeDefault} />
        )}
      </section>
      <AutoCompact />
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
              {view.main ? <>The default is <b>{view.main.model}</b> on {view.accounts.find((a) => a.id === view.main!.account)?.label}{view.main.effort ? <>, thinking <b>{capital(view.main.effort)}</b></> : null}{ownModel.length ? `; ${ownModel.map((a) => a.name).join(", ")} ${ownModel.length === 1 ? "has its" : "have their"} own` : ""}.</> : "No main model chosen yet: connect a model account above, then choose its model."}
            </p>
            <OwnGpuLine />
          </RunsRow>
          <RunsRow id="ai-runs-stt" what="Speech to Text" go={() => openTeamSettings("stt")} goLabel="Speech to Text">
            <p id="ai-runs-stt-model">{runs ? <>Calls use <b>{runs.stt.model || "not known"}</b> on {runs.stt.account}.</> : "not known"}</p>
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
