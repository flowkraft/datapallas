"use client";

import { useEffect, useState } from "react";
import { Sure, getJson, postJson } from "@/components/agents-debug/common";

/*
 * An agent's model and thinking level, saved at once (/api/agents-debug/<agent>/models and /thinking): on AI Providers' list of the agents
 * (each agent's own) and on the agent's debug page.
 */
type Picked = { key: string; model?: string | null; busy?: boolean; thinking?: { set: string | null; levels: string[] } };

/** An agent's model and Change: a model of a connected account (refused while the agent works). */
export function ModelPicker({ d, onChanged }: { d: Picked; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [list, setList] = useState<{ rows: { handle: string; name: string; account: string; current: boolean; main: boolean }[]; page: number; pages: number; total: number; error?: string } | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => getJson<typeof list>(`/api/agents-debug/${d.key}/models?q=${encodeURIComponent(q)}&page=${page}`).then(setList).catch((e) => setList({ rows: [], page: 1, pages: 1, total: 0, error: e.message })), 250);
    return () => clearTimeout(t);
  }, [open, q, page, d.key]);
  const save = async (model: string) => {
    setPick(null); setMsg("Changing …");
    try { const r = await postJson<{ level: string | null; kept: boolean }>(`/api/agents-debug/${d.key}/models`, { model }); setMsg(`Changed.${r.level ? ` Thinking: ${r.level}${r.kept ? " (kept)" : ""}.` : ""}`); setOpen(false); onChanged(); }
    catch (e) { setMsg((e as Error).message); }
  };
  return (
    <div data-testid="model-picker">
      <div className="text-sm">Model: <b data-testid="debug-model">{d.model ?? "-"}</b> <button type="button" className="btn btn-xs btn-outline ml-2" data-testid="model-change" disabled={d.busy} title={d.busy ? "It is busy: change the model when it is free" : ""} onClick={() => setOpen(!open)}>{open ? "Close" : "Change"}</button> <span className="text-xs text-base-content/60">{msg}</span></div>
      {open && (
        <div className="mt-2 border border-base-300 rounded p-2">
          <input type="search" className="input input-bordered input-sm w-full mb-2" placeholder="Search the connected accounts' models" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
          {list?.error && <div className="text-error text-xs">{list.error}</div>}
          <ul className="text-sm">{list?.rows.map((r) => (
            <li key={r.handle} className="flex items-center gap-2 py-1" data-testid="model-row">
              <span className={r.current ? "font-bold" : ""}>{r.name}</span><span className="badge badge-xs badge-outline">{r.account}</span>{r.main && <span className="badge badge-xs badge-ghost">main</span>}{r.current && <span className="badge badge-xs badge-primary">its model</span>}
              {!r.current && (pick === r.handle ? <Sure testId="model-sure" danger={false} onYes={() => save(r.handle)} onNo={() => setPick(null)} /> : <button type="button" className="btn btn-xs ml-auto" onClick={() => setPick(r.handle)}>Use</button>)}
            </li>))}</ul>
          {list && list.total > 0 && <div className="flex items-center gap-2 mt-1"><button type="button" className="btn btn-xs" disabled={list.page <= 1} onClick={() => setPage(list.page - 1)}>Previous</button><span className="text-xs">Page {list.page} of {list.pages} · {list.total} models</span><button type="button" className="btn btn-xs" disabled={list.page >= list.pages} onClick={() => setPage(list.page + 1)}>Next</button></div>}
        </div>
      )}
    </div>
  );
}

/** An agent's thinking level: one its model offers. */
export function ThinkingEffort({ d, onChanged }: { d: Picked; onChanged: () => void }) {
  const [msg, setMsg] = useState("");
  const levels = d.thinking?.levels ?? [];
  if (!levels.length) return <div className="text-sm" data-testid="thinking">Thinking: <span className="text-base-content/60">this model offers no levels.</span></div>;
  const save = async (level: string) => {
    setMsg("Saving …");
    try { await postJson(`/api/agents-debug/${d.key}/thinking`, { level }); setMsg("Saved."); onChanged(); } catch (e) { setMsg((e as Error).message); }
  };
  return (
    <div className="text-sm flex items-center gap-2" data-testid="thinking">Thinking:
      <select className="select select-bordered select-xs" value={d.thinking?.set ?? ""} onChange={(e) => save(e.target.value)} data-testid="thinking-select">
        {!d.thinking?.set && <option value="">the model&apos;s default</option>}
        {levels.map((l) => <option key={l} value={l}>{l}</option>)}
      </select>
      <span className="text-xs text-base-content/60">{msg}</span>
    </div>
  );
}
