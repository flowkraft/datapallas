"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { postJson, short } from "@/components/agents-debug/common";
import { HubModal } from "@/components/shared/HubModal";
import { Sure } from "@/components/shared/Sure";

/*
 * Choosing a model: the models window (Change), on AI Providers (the default model; an agent's own, in Assign to agents) and on the
 * agent's page (its Details and Debug tabs). It lists the models of every connected account (AI Providers), searched by name and paged ten at a time by the
 * server, each with its account, the thinking levels Letta Code offers for it and its context window; Use asks "Sure?" first.
 * An agent's model and thinking level are saved at once (/api/agents-debug/<agent>/models and /thinking).
 */
export type ModelRow = { handle: string; name: string; label: string | null; account: string; accountId: string; levels: string[]; context: number | null; current: boolean; main: boolean; typed?: boolean; compactCap?: number | null };
type ModelPage = { rows: ModelRow[]; total: number; page: number; pages: number; size: number; error?: string };
type Picked = { key: string; name?: string; model?: string | null; busy?: boolean; thinking?: { set: string | null; levels: string[] } };

export const capital = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
const rowKey = (m: ModelRow) => `${m.accountId}|${m.handle}|${m.typed ? "typed" : ""}`;

/** The models window: `list` names the page to read, `onUse` gives the model chosen (the window closes when it is done). */
export function ModelsWindow({ title, list, note, question, onUse, onClose }: {
  title: ReactNode; list: (q: string, page: number) => string; note: ReactNode; question: (m: ModelRow) => string; onUse: (m: ModelRow) => Promise<void>; onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [again, setAgain] = useState(0); // Try again
  const [data, setData] = useState<ModelPage | null>(null);
  const [error, setError] = useState("");
  const [ask, setAsk] = useState<string | null>(null); // the row whose "Sure? Yes No" is open
  const [saving, setSaving] = useState(false);
  const seq = useRef(0);
  const url = list(q, page);
  useEffect(() => {
    const mine = ++seq.current;
    const ac = new AbortController();
    const limit = setTimeout(() => ac.abort(), 20000); // a request that never answers (the hub restarting) must not leave the window on Loading
    const t = setTimeout(() => {
      fetch(url, { cache: "no-store", signal: ac.signal }).then(async (r) => {
        const j = await r.json().catch(() => ({ error: `The server did not answer properly (HTTP ${r.status}).` }));
        if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
        if (mine === seq.current) { setData(j); setError(j.error || ""); } // some accounts' models could not be read: the others are listed
      }).catch((e) => { if (mine === seq.current) setError(e?.name === "AbortError" ? "The server did not answer in 20 seconds." : String(e?.message || e)); })
        .finally(() => clearTimeout(limit));
    }, q ? 250 : 0);
    return () => { clearTimeout(t); clearTimeout(limit); ac.abort(); };
  }, [url, q, again]);
  const use = async (m: ModelRow) => {
    setAsk(null); setSaving(true); setError("");
    try { await onUse(m); onClose(); } catch (e) { setError((e as Error).message); } finally { setSaving(false); }
  };
  const from = data && data.total ? (data.page - 1) * data.size + 1 : 0;
  return (
    <HubModal title={title} onClose={onClose} testId="model-picker" z={90}>
      <input type="search" id="ai-model-search" data-testid="model-search" autoFocus className="input input-bordered input-sm w-full mb-2"
        placeholder="Search by model name or account" aria-label="Search the models by name or account" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
      <div className="text-xs text-base-content/70 mb-2" data-testid="model-note">{note}</div>
      {error && (
        <div role="alert" data-testid="model-error" className="alert alert-warning py-1 mb-2 text-sm flex items-center justify-between gap-2">
          <span data-testid="model-error-text">{error}</span>
          <button type="button" className="btn btn-xs btn-outline" data-testid="model-retry" onClick={() => { setError(""); setAgain((n) => n + 1); }}>Try again</button>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="table table-sm">
          <thead><tr><th>Model</th><th>Account</th><th>Thinking levels</th><th className="text-right">Context</th><th /></tr></thead>
          <tbody data-testid="model-rows">
            {!data && !error && <tr data-testid="model-loading"><td colSpan={5} className="text-base-content/60">Loading…</td></tr>}
            {data && !data.rows.length && <tr data-testid="model-none" data-search={q ? "true" : "false"}><td colSpan={5} className="text-base-content/60">{q ? <>No model matches “{q}”.</> : "No models: connect a model account first (Accounts)."}</td></tr>}
            {data?.rows.map((m) => {
              const k = rowKey(m);
              return (
                <tr key={k} data-testid="model-row" data-account={m.accountId} data-model={m.name} data-current={m.current} className={m.current ? "bg-base-200" : ""}>
                  <td>
                    <div className="font-semibold" data-testid="model-name">{m.label ?? m.name}</div>
                    <div className="text-xs text-base-content/60 break-all" data-testid="model-handle">{m.handle}</div>
                    {m.typed && <div className="text-xs text-warning" data-testid="model-typed">Not in the list {m.account} gives: the name as typed.</div>}
                    {m.compactCap ? <div className="text-xs text-warning" data-testid="model-compact-note">Auto Compact at {short(m.compactCap)} for this model by default: it costs more for long requests (an agent&apos;s own value on AI Providers, Auto Compact (Context), wins).</div> : null}
                  </td>
                  <td className="text-sm whitespace-nowrap" data-testid="model-account">{m.account}{m.main && !m.current && <span className="badge badge-ghost badge-sm ml-1" data-testid="model-default">the default</span>}</td>
                  <td data-testid="model-levels">{m.levels.length ? m.levels.map((l) => <span key={l} className="badge badge-outline badge-sm mr-1" data-testid="model-level" data-level={l}>{capital(l)}</span>) : <span className="text-xs text-base-content/60">none to choose</span>}</td>
                  <td className="text-right whitespace-nowrap" data-testid="model-context">{m.context ? short(m.context) : "–"}</td>
                  <td className="text-right whitespace-nowrap">
                    {m.current ? <span className="badge badge-success badge-sm" data-testid="model-current">Current</span>
                      : ask === k ? <Sure text={question(m)} onYes={() => void use(m)} onNo={() => setAsk(null)} />
                      : <button type="button" className="btn btn-xs btn-outline btn-primary" data-testid="model-use" disabled={saving} onClick={() => setAsk(k)}>Use</button>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 mt-2 pt-2 border-t border-base-300">
        <span className="text-xs text-base-content/60" data-testid="model-count">{saving ? "Saving…" : data ? (data.total ? `${from}–${from + data.rows.length - 1} of ${data.total}` : "0 models") : ""}</span>
        <span className="inline-flex items-center gap-2">
          <button type="button" className="btn btn-xs btn-outline" data-testid="model-prev" disabled={!data || data.page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
          <span className="text-xs" data-testid="model-page">Page {data?.page ?? 1} of {data?.pages ?? 1}</span>
          <button type="button" className="btn btn-xs btn-outline" data-testid="model-next" disabled={!data || data.page >= data.pages} onClick={() => setPage((p) => p + 1)}>Next</button>
        </span>
      </div>
    </HubModal>
  );
}

/** An agent's model and Change: the models window; the model is refused while the agent works. */
export function ModelPicker({ d, onChanged }: { d: Picked; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const who = d.name ?? d.key;
  return (
    <div data-testid="model-line">
      <div className="text-sm">Model: <b data-testid="debug-model">{d.model ?? "-"}</b> <button type="button" className="btn btn-xs btn-outline ml-2" data-testid="model-change" disabled={d.busy} title={d.busy ? "It is busy: change the model when it is free" : ""} onClick={() => setOpen(true)}>Change</button> <span className="text-xs text-base-content/60" data-testid="model-change-note">{msg}</span></div>
      {open && (
        <ModelsWindow title={`Model for ${who}`} onClose={() => setOpen(false)}
          list={(q, page) => `/api/agents-debug/${encodeURIComponent(d.key)}/models?q=${encodeURIComponent(q)}&page=${page}`}
          note={<>The models of the connected accounts (AI Providers). Each model has its own thinking levels: after the change {who} keeps its thinking level when the new model offers it, else it gets the model&apos;s least.</>}
          question={(m) => `Give ${who} ${m.label ?? m.name}?`}
          onUse={async (m) => {
            const r = await postJson<{ level: string | null; kept: boolean }>(`/api/agents-debug/${encodeURIComponent(d.key)}/models`, { model: m.handle });
            setMsg(`Changed.${r.level ? ` Thinking: ${capital(r.level)}${r.kept ? " (kept)" : ""}.` : ""}`);
            onChanged();
          }} />
      )}
    </div>
  );
}

/** An agent's thinking level: one its model offers. */
export function ThinkingEffort({ d, onChanged }: { d: Picked; onChanged: () => void }) {
  const [msg, setMsg] = useState("");
  const levels = d.thinking?.levels ?? [];
  if (!levels.length) return <div className="text-sm" data-testid="thinking">Thinking: <span className="text-base-content/60" data-testid="thinking-none">no level to choose for this model.</span></div>;
  const save = async (level: string) => {
    setMsg("Saving …");
    try { await postJson(`/api/agents-debug/${d.key}/thinking`, { level }); setMsg("Saved."); onChanged(); } catch (e) { setMsg((e as Error).message); }
  };
  return (
    <div className="text-sm flex items-center gap-2" data-testid="thinking">Thinking:
      <select className="select select-bordered select-xs" value={d.thinking?.set ?? ""} onChange={(e) => save(e.target.value)} data-testid="thinking-select">
        {!d.thinking?.set && <option value="">the model&apos;s default</option>}
        {levels.map((l) => <option key={l} value={l}>{capital(l)}</option>)}
      </select>
      <span className="text-xs text-base-content/60" data-testid="thinking-note">{msg}</span>
    </div>
  );
}
