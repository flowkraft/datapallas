"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

/*
 * AI Providers: the accounts (a key entered once, kept by the key-proxy, never shown again) and the agents' main model.
 * Shown in the Agents page's Settings dialog for now; the Team & AI Settings window takes it over.
 */

type Account = { id: string; label: string; baseUrl: string; keyUrl?: string; editableBaseUrl?: boolean; connected: boolean; savedAt: number | null };
type View = { accounts: Account[]; main: { account: string; model: string } | null; mainHandle: string | null };

const post = async (body: unknown) => {
  const r = await fetch("/api/llm-lc/providers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`);
  return j;
};

/** Restarts Letta Code through the DataPallas backend, when connecting it again from here did not work. */
async function restartLettaCode(): Promise<boolean> {
  try {
    const r = await fetch("/api/dp/system/services/execute", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ command: "system service app restart letta-code" }),
    });
    return r.ok;
  } catch { return false; }
}

function AccountRow({ a, onSaved }: { a: Account; onSaved: (v: View) => void }) {
  const [key, setKey] = useState("");
  const [baseUrl, setBaseUrl] = useState(a.baseUrl);
  const [busy, setBusy] = useState(false);
  const [models, setModels] = useState<string[] | null>(null);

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
      setModels(j.models);
      toast.success(`${a.label} works: ${j.models.length} models.`);
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };
  const forget = async () => {
    setBusy(true);
    try { onSaved(await post({ action: "forget", id: a.id })); setModels(null); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };

  return (
    <div id={`ai-account-${a.id}`} className="border border-base-300 rounded-lg p-3 flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <div className="font-semibold">{a.label}</div>
        <span id={`ai-account-status-${a.id}`} data-connected={a.connected ? "true" : "false"} className={`badge badge-sm ${a.connected ? "badge-success" : "badge-ghost"}`}>{a.connected ? "connected" : "not connected"}</span>
      </div>
      {a.editableBaseUrl && (
        <input className="input input-bordered input-sm w-full" placeholder="https://provider.example.com/v1 (its OpenAI-compatible address)"
          value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} />
      )}
      <div className="flex gap-2">
        <input id={`ai-account-key-${a.id}`} type="password" autoComplete="off" className="input input-bordered input-sm flex-1"
          placeholder={a.connected ? "Key saved. Type a new one to replace it." : "API key"} value={key} onChange={(e) => setKey(e.target.value)} />
        <button id={`ai-account-save-${a.id}`} type="button" className="btn btn-sm btn-primary" disabled={busy || (!key && !(a.editableBaseUrl && a.connected))} onClick={save}>Save</button>
        <button type="button" className="btn btn-sm" disabled={busy || !a.connected} onClick={test}>Test</button>
        {a.connected && <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={forget}>Forget</button>}
      </div>
      {a.keyUrl && !a.connected && <a className="link text-xs text-base-content/60" href={a.keyUrl} target="_blank" rel="noreferrer">Where to get a key</a>}
      {models && <div className="text-xs text-base-content/60">{models.length} models, e.g. {models.slice(0, 5).join(", ")}</div>}
    </div>
  );
}

export function AIProviders() {
  const [view, setView] = useState<View | null>(null);
  const [account, setAccount] = useState("");
  const [model, setModel] = useState("");
  const [modelsOf, setModelsOf] = useState<{ account: string; list: string[] }>({ account: "", list: [] });
  const [applying, setApplying] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch("/api/llm-lc/providers", { cache: "no-store" });
    const j = await r.json();
    if (!r.ok) { toast.error(j?.error || `HTTP ${r.status}`); return; }
    setView(j);
    setAccount((x) => x || j.main?.account || j.accounts.find((a: Account) => a.connected)?.id || "");
    setModel((x) => x || j.main?.model || "");
  }, []);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);

  const accountConnected = !!view?.accounts.find((a) => a.id === account)?.connected;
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
  const connected = view.accounts.filter((a) => a.connected);
  return (
    <div id="ai-providers" className="flex flex-col gap-4">
      <section className="flex flex-col gap-2">
        <h3 className="font-semibold">The agents&apos; main model</h3>
        <p id="ai-main-model-current" className="text-sm text-base-content/70">
          {view.main ? <>The agents use <b>{view.main.model}</b> on {view.accounts.find((a) => a.id === view.main!.account)?.label}.</> : "No main model chosen yet: connect an account below, then choose its model."}
        </p>
        <div className="flex gap-2 flex-wrap">
          <select id="ai-main-model-account" className="select select-bordered select-sm" value={account} onChange={(e) => { setAccount(e.target.value); setModel(""); }} disabled={!connected.length}>
            <option value="">Account</option>
            {connected.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
          </select>
          <input id="ai-main-model-input" list="ai-provider-models" className="input input-bordered input-sm flex-1 min-w-56" placeholder="Model" value={model} onChange={(e) => setModel(e.target.value)} disabled={!account} />
          <datalist id="ai-provider-models">{models.map((m) => <option key={m} value={m} />)}</datalist>
          <button type="button" id="ai-main-model-apply" className="btn btn-sm btn-primary" disabled={applying || !account || !model.trim()} onClick={apply}>
            {applying ? <span className="loading loading-spinner loading-xs" /> : "Use for the agents"}
          </button>
        </div>
      </section>
      <section className="flex flex-col gap-2">
        <h3 className="font-semibold">Accounts</h3>
        <p className="text-xs text-base-content/60">A key is kept by the AI Hub&apos;s key-proxy, out of the agents&apos; reach, and never shown again.</p>
        {view.accounts.map((a) => <AccountRow key={`${a.id}:${a.baseUrl}`} a={a} onSaved={setView} />)}
      </section>
    </div>
  );
}
