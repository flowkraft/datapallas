"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { CHIP, ClearStuckRun, StatusDetail, useLive } from "./AgentsGlance";
import { AgentFace, CopyBlock, Modal, Sure, YesNoFooter, ago, getJson, postJson, short, when } from "./common";
import EventsTable from "./EventsTable";

/*
 * An agent's debug page (/agents/<key>/debug), opened from Agents Events & Debug only: its model (any connected account's models) and
 * thinking level; its context with the map of what the last request carried; the messages in its context (remove one, clean the
 * older ones); its sources (system prompt, memory files, skills, tools); its compactions; what it does right now; its tool calls;
 * Reset Memory to Its Initial State.
 */
type Chars = { system: number; user: number; assistant: number; toolResults: number; tools: number };
export type Debug = {
  key: string; name: string; dormant: boolean; created: boolean; agentId?: string; model?: string | null; thinking?: { set: string | null; levels: string[] };
  busy?: boolean; lastRun?: string | number | null; window?: number | null; threshold?: number | null; reserve?: number;
  context?: { used: number; at: number; model: string | null; fromCompaction: boolean; pct: number | null } | null;
  newborn?: { tokens: number; parts: { system: number; memory: number; skills: number; tools: number }; measured: { tokens: number; at: number } | null } | null;
  baseSystem?: string; memory?: { name: string; size: number; system: boolean; description: string | null }[]; skills?: { name: string; description: string; size: number }[];
  tools?: { at: string; tools: { name: string; description: string; chars: number }[] } | null; usageLog?: boolean;
  lastRequest?: { time: string; model: string | null; effort: string | null; messages: number; chars: Chars; usage: { prompt: number | null; completion: number | null } | null } | null;
  calls?: { t: number; model: string | null; status: number; prompt: number | null; completion: number | null; cached: number | null }[];
  messageCount?: number; messagesTruncated?: boolean; inContextKnown?: boolean; messageChars?: { user: number; assistant: number; tools: number };
  reminders?: { kind: string; n: number; example: string }[];
};

const Section = ({ id, title, children, right }: { id: string; title: string; children: ReactNode; right?: ReactNode }) => (
  <section id={id} className="border border-base-300 rounded-box p-4 flex flex-col gap-2">
    <div className="flex items-center gap-2"><h2 className="text-lg font-semibold">{title}</h2>{right && <div className="ml-auto">{right}</div>}</div>
    {children}
  </section>
);

/** The parts of the context, from the last request's shape (key-proxy) or, without one, from the newborn estimate and the messages. */
export function sectionsOf(d: Debug): { name: string; tokens: number; cls: string }[] {
  const t = (c: number) => Math.round(c / 4);
  if (d.lastRequest) {
    const c = d.lastRequest.chars;
    return [
      { name: "system prompt + memory + skills", tokens: t(c.system), cls: "bg-primary" }, { name: "tool definitions", tokens: t(c.tools), cls: "bg-secondary" },
      { name: "your messages", tokens: t(c.user), cls: "bg-info" }, { name: "its answers", tokens: t(c.assistant), cls: "bg-accent" }, { name: "tool results", tokens: t(c.toolResults), cls: "bg-warning" },
    ].filter((s) => s.tokens > 0);
  }
  const nb = d.newborn?.parts, m = d.messageChars;
  return [
    { name: "system prompt", tokens: nb?.system ?? 0, cls: "bg-primary" }, { name: "memory", tokens: nb?.memory ?? 0, cls: "bg-primary/70" }, { name: "skills", tokens: nb?.skills ?? 0, cls: "bg-primary/40" },
    { name: "tool definitions", tokens: nb?.tools ?? 0, cls: "bg-secondary" }, { name: "your messages", tokens: t(m?.user ?? 0), cls: "bg-info" }, { name: "its answers", tokens: t(m?.assistant ?? 0), cls: "bg-accent" }, { name: "tool calls and results", tokens: t(m?.tools ?? 0), cls: "bg-warning" },
  ].filter((s) => s.tokens > 0);
}

function ContextMap({ d }: { d: Debug }) {
  const parts = sectionsOf(d);
  const total = parts.reduce((n, p) => n + p.tokens, 0);
  const limit = d.threshold ?? d.window ?? null;
  const scale = Math.max(total, limit ?? 0) || 1;
  return (
    <div data-testid="context-map">
      <div className="flex w-full h-8 rounded overflow-hidden border border-base-300" title={limit ? `the Auto Compact point is at ${short(limit)}` : ""}>
        {parts.map((p) => <div key={p.name} className={`${p.cls} h-full`} style={{ width: `${(p.tokens / scale) * 100}%` }} title={`${p.name}: ≈ ${short(p.tokens)}`} />)}
      </div>
      <div className="flex flex-wrap gap-3 text-xs mt-2">{parts.map((p) => <span key={p.name} className="inline-flex items-center gap-1"><span className={`inline-block w-3 h-3 rounded ${p.cls}`} />{p.name} ≈ {short(p.tokens)} ({total ? Math.round((p.tokens / total) * 100) : 0} %)</span>)}</div>
      <div className="text-xs text-base-content/60 mt-1">{d.lastRequest ? `From the last request the key-proxy saw (${when(d.lastRequest.time)}, ${d.lastRequest.messages} messages), characters ÷ 4.` : "No request of this agent seen by the key-proxy yet: the newborn estimate and the messages in context, characters ÷ 4."}</div>
    </div>
  );
}

function ModelPicker({ d, onChanged }: { d: Debug; onChanged: () => void }) {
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

function ThinkingEffort({ d, onChanged }: { d: Debug; onChanged: () => void }) {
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

type Msg = { id: string; time: string; type: string; text: string };

function Messages({ d, onChanged }: { d: Debug; onChanged: () => void }) {
  const [data, setData] = useState<{ messages: Msg[]; total: number; page: number; pages: number; inContext: number } | null>(null);
  const [page, setPage] = useState(1);
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [clean, setClean] = useState(false);
  const load = useCallback(() => getJson<NonNullable<typeof data>>(`/api/agents-debug/${d.key}/messages?q=${encodeURIComponent(q)}&page=${page}&pageSize=5`).then((j) => { setData(j); setError(""); }).catch((e) => setError(e.message)), [d.key, q, page]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { const t = setTimeout(() => { setQ(typed.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [typed]);
  const remove = async (id: string) => {
    setRemoving(null);
    try { await postJson(`/api/agents-debug/${d.key}/messages`, { remove: id }); await load(); onChanged(); } catch (e) { setError((e as Error).message); }
  };
  return (
    <Section id="debug-messages" title={`Messages in context${data ? ` (${data.inContext})` : ""}`} right={<button type="button" className="btn btn-xs btn-outline btn-error" data-testid="history-clean" onClick={() => setClean(true)}>Clean older messages…</button>}>
      {!d.inContextKnown && <p className="text-xs text-base-content/60">Letta Code did not say which messages are in context: the newest ones are shown.</p>}
      <input type="search" className="input input-bordered input-sm w-full" placeholder="Search what the messages say" value={typed} onChange={(e) => setTyped(e.target.value)} data-testid="messages-search" />
      {error && <div className="text-error text-xs">{error}</div>}
      <div className="divide-y divide-base-300" data-testid="debug-messages-list">
        {data?.messages.map((m) => (
          <div key={m.id} className="py-2" data-testid="debug-message">
            <div className="text-xs text-base-content/60 flex gap-3 items-center"><span>{m.type}</span><span>{when(m.time)}</span>
              {removing === m.id ? <Sure testId="message-remove-sure" text="Remove it for good?" onYes={() => remove(m.id)} onNo={() => setRemoving(null)} /> : <button type="button" className="btn btn-xs btn-ghost ml-auto" data-testid="message-remove" onClick={() => setRemoving(m.id)}>Remove</button>}
            </div>
            <pre className="text-xs whitespace-pre-wrap break-words max-h-48 overflow-auto">{m.text}</pre>
          </div>
        ))}
      </div>
      {data && data.total > 0 && <div className="flex items-center gap-2"><button type="button" className="btn btn-xs" disabled={data.page <= 1} onClick={() => setPage(data.page - 1)}>Previous</button><span className="text-xs">Page {data.page} of {data.pages} · {data.total} message(s)</span><button type="button" className="btn btn-xs" disabled={data.page >= data.pages} onClick={() => setPage(data.page + 1)}>Next</button></div>}
      {d.messagesTruncated && <p className="text-xs text-base-content/60">Older messages are not shown.</p>}
      {clean && <CleanOlder agent={d.key} onClose={() => { setClean(false); void load(); onChanged(); }} />}
    </Section>
  );
}

type CleanCount = { total: number; oldest: string | null; matching: number; removed: number; summaries?: number; toolOutputs?: number };

/** Clean older messages: those older than n hours/days/weeks/months, or everything; counted first, then Yes. */
function CleanOlder({ agent, onClose }: { agent: string; onClose: () => void }) {
  const [n, setN] = useState(7);
  const [unit, setUnit] = useState("days");
  const [all, setAll] = useState(false);
  const [count, setCount] = useState<CleanCount | null>(null);
  const [done, setDone] = useState<CleanCount | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { const t = setTimeout(() => { setCount(null); postJson<CleanCount>(`/api/agents-debug/${agent}/history-clean`, { n, unit, all, apply: false }).then(setCount).catch((e) => setError(e.message)); }, 300); return () => clearTimeout(t); }, [agent, n, unit, all]);
  const go = async () => { setBusy(true); try { setDone(await postJson<CleanCount>(`/api/agents-debug/${agent}/history-clean`, { n, unit, all, apply: true })); } catch (e) { setError((e as Error).message); } setBusy(false); };
  return (
    <Modal testId="history-clean-modal" title="Clean older messages" busy={busy} onClose={onClose}
      footer={done ? <button type="button" className="btn btn-sm btn-ghost" onClick={onClose}>Close</button> : <YesNoFooter testId="history-clean" busy={busy} yesDisabled={!count || !count.matching} onYes={go} onNo={onClose} />}>
      {done ? <div data-testid="history-clean-done">Done: {done.removed} stored message(s) removed{all ? `, ${done.summaries ?? 0} summary(ies) and ${done.toolOutputs ?? 0} saved tool output(s) too` : ""}.</div> : <>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2"><input type="checkbox" className="checkbox checkbox-sm" checked={all} onChange={(e) => setAll(e.target.checked)} data-testid="history-clean-all" />Everything, whatever its age</label>
          {!all && <>older than <input type="number" min={1} className="input input-bordered input-sm w-20" value={n} onChange={(e) => setN(Math.max(1, Number(e.target.value) || 1))} />
            <select className="select select-bordered select-sm" value={unit} onChange={(e) => setUnit(e.target.value)}>{["hours", "days", "weeks", "months"].map((u) => <option key={u}>{u}</option>)}</select></>}
        </div>
        <p className="mt-3">Are you sure? The stored messages {all ? "of every conversation of this agent (and the summaries its compactions left, and its saved tool outputs)" : "older than that"} are <b>removed for good</b>: the agent forgets them. A backup copy of the history is kept in the hub&apos;s data folder.</p>
        <div className="text-xs mt-2" data-testid="history-clean-count">{count ? <><b>{count.matching}</b> of {count.total} stored message(s) would be removed{count.oldest ? `; the oldest is from ${when(count.oldest)}` : ""}.</> : "Counting …"}</div>
        {error && <div className="text-error text-xs">{error}</div>}
      </>}
    </Modal>
  );
}

type ResetPlan = { before: string | null; rewrite: string[]; remove: string[]; same: number; applied: boolean; wiped?: boolean };

function ResetMemory({ agent, onDone }: { agent: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [plan, setPlan] = useState<ResetPlan | null>(null);
  const [done, setDone] = useState<ResetPlan | null>(null);
  const [wipe, setWipe] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const start = () => { setOpen(true); setPlan(null); setDone(null); setError(""); postJson<ResetPlan>(`/api/agents-debug/${agent}/reset-memory`, { apply: false }).then(setPlan).catch((e) => setError(e.message)); };
  const go = async () => { setBusy(true); try { setDone(await postJson<ResetPlan>(`/api/agents-debug/${agent}/reset-memory`, { apply: true, wipe })); onDone(); } catch (e) { setError((e as Error).message); } setBusy(false); };
  const nothing = !!plan && !plan.rewrite.length && !plan.remove.length && !wipe;
  return (
    <Section id="debug-reset-memory" title="Reset Memory to Its Initial State" right={<button type="button" className="btn btn-sm btn-error btn-outline" data-testid="reset-memory" onClick={start}>Reset memory…</button>}>
      <p className="text-xs text-base-content/60">Its memory files go back to what its definition gives it (its own notes and its reflection&apos;s additions are forgotten). Its messages are not touched.</p>
      {open && (
        <Modal testId="reset-memory-modal" title="Reset Memory to Its Initial State" busy={busy} onClose={() => setOpen(false)}
          footer={done ? <button type="button" className="btn btn-sm btn-ghost" onClick={() => setOpen(false)}>Close</button> : <YesNoFooter testId="reset-memory" busy={busy} yesDisabled={!plan || nothing} onYes={go} onNo={() => setOpen(false)} />}>
          {done ? <div data-testid="reset-memory-done">Done: {done.rewrite.length} file(s) rewritten, {done.remove.length} removed{done.wiped ? "; the git history, the transcripts and the backups are wiped" : done.before ? `. To go back: commit ${done.before.slice(0, 10)}` : ""}.</div> : <>
            <p>Are you sure? The agent forgets everything it wrote into its own memory files. The memory is a git repository, so an administrator can go back to the commit before, unless you tick the box.</p>
            {plan ? <div className="text-xs mt-2" data-testid="reset-memory-plan">{plan.rewrite.length} file(s) rewritten{plan.rewrite.length ? `: ${plan.rewrite.join(", ")}` : ""}; {plan.remove.length} removed{plan.remove.length ? `: ${plan.remove.join(", ")}` : ""}; {plan.same} already initial.</div> : !error && <div className="text-xs">Counting …</div>}
            <label className="flex items-start gap-2 mt-3 font-bold cursor-pointer"><input type="checkbox" className="checkbox checkbox-sm mt-0.5" checked={wipe} onChange={(e) => setWipe(e.target.checked)} data-testid="reset-memory-wipe" /><span>Wipe the git history, the saved transcripts and the history backups too</span></label>
            {wipe && <div className="font-bold text-error mt-2" data-testid="reset-memory-wipe-warning">This deletes all memory history, all saved transcripts and all backup copies of this agent&apos;s histories for good. There is no way back.</div>}
            {error && <div className="text-error text-xs mt-2">{error}</div>}
          </>}
        </Modal>
      )}
    </Section>
  );
}

function Sources({ d }: { d: Debug }) {
  const [open, setOpen] = useState<null | "system" | "tools">(null);
  const tools = d.tools?.tools ?? [];
  return (
    <Section id="debug-sources" title="Sources">
      <div className="text-sm"><b>System prompt</b> (Letta Code&apos;s, ≈ {short(Math.round((d.baseSystem?.length ?? 0) / 4))} tokens) <button type="button" className="btn btn-xs btn-ghost" onClick={() => setOpen("system")} data-testid="sources-system">Show</button></div>
      <div className="text-sm"><b>Memory files</b> ({d.memory?.length ?? 0})
        <ul className="text-xs ml-4 list-disc" data-testid="sources-memory">{d.memory?.map((m) => <li key={m.name}>{m.name} <span className="text-base-content/60">≈ {short(Math.round(m.size / 4))}{m.system ? " · system" : ""}</span></li>)}</ul></div>
      <div className="text-sm"><b>Skills</b> ({d.skills?.length ?? 0})
        <ul className="text-xs ml-4 list-disc" data-testid="sources-skills">{d.skills?.map((s) => <li key={s.name}>{s.name} <span className="text-base-content/60">{s.description}</span></li>)}</ul></div>
      <div className="text-sm"><b>Tools</b> ({tools.length}){d.tools ? <span className="text-xs text-base-content/60"> · as offered on {when(d.tools.at)}</span> : <span className="text-xs text-base-content/60"> · {d.usageLog === false ? "the key-proxy's usage log is not reachable" : "no request of this agent seen yet"}</span>} {tools.length > 0 && <button type="button" className="btn btn-xs btn-ghost" onClick={() => setOpen("tools")} data-testid="sources-tools">Show</button>}</div>
      {open === "system" && <Modal title="System prompt" wide onClose={() => setOpen(null)}><CopyBlock label="Letta Code's system prompt" text={d.baseSystem ?? ""} /></Modal>}
      {open === "tools" && <Modal title="Tools" wide onClose={() => setOpen(null)}>{tools.map((t) => <div key={t.name} className="mb-2"><b>{t.name}</b> <span className="text-xs text-base-content/60">≈ {short(Math.round(t.chars / 4))} tokens</span><pre className="text-xs whitespace-pre-wrap bg-base-200 rounded p-2 max-h-40 overflow-auto">{t.description}</pre></div>)}</Modal>}
      {(d.reminders?.length ?? 0) > 0 && <div className="text-sm"><b>Harness reminders in the messages</b><ul className="text-xs ml-4 list-disc">{d.reminders!.map((r) => <li key={r.kind}>{r.kind} × {r.n}</li>)}</ul></div>}
    </Section>
  );
}

function RightNow({ d }: { d: Debug }) {
  const live = useLive();
  const l = live?.rows.get(d.key);
  return (
    <Section id="debug-right-now" title="Right now">
      <div className="flex items-center gap-2 text-sm" data-testid="right-now-state">{l ? <span className={`badge ${CHIP[l.state].cls}`}>{CHIP[l.state].text}</span> : <span className="loading loading-dots loading-xs" />}<span className="text-xs text-base-content/60">live, every 2 s</span></div>
      <StatusDetail l={l} now={live?.at ?? 0} />
      {l?.state === "stuck" && <ClearStuckRun agent={d.key} />}
      <div className="text-sm mt-2"><b>Model calls</b> <span className="text-xs text-base-content/60">(the key-proxy&apos;s usage log, newest first)</span></div>
      {d.calls?.length ? (
        <table className="table table-xs" data-testid="right-now-calls"><thead><tr><th>When</th><th>Model</th><th>Status</th><th>Prompt</th><th>Answer</th><th>Cached</th></tr></thead>
          <tbody>{d.calls.slice(0, 10).map((c) => <tr key={c.t}><td>{ago(c.t)}</td><td>{c.model ?? "-"}</td><td>{c.status}</td><td>{c.prompt ?? "-"}</td><td>{c.completion ?? "-"}</td><td>{c.cached ?? "-"}</td></tr>)}</tbody></table>
      ) : <div className="text-xs text-base-content/60">{d.usageLog === false ? "The key-proxy's usage log is not reachable." : "No model call of this agent since the key-proxy started."}</div>}
    </Section>
  );
}

export default function AgentDebug({ agent }: { agent: string }) {
  const [d, setD] = useState<Debug | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => getJson<Debug>(`/api/agents-debug/${encodeURIComponent(agent)}`).then((j) => { setD(j); setError(""); }).catch((e) => setError(e.message)), [agent]);
  useEffect(() => { void load(); }, [load]);
  const back = <Link href="/agents-debug" className="link text-sm text-base-content/60" data-testid="debug-back">← Agents Events &amp; Debug</Link>;
  if (error) return <div className="max-w-6xl mx-auto py-8 px-4">{back}<div className="text-error mt-4">{error}</div></div>;
  if (!d) return <div className="py-12 text-center"><span className="loading loading-spinner" /></div>;
  if (!d.created) return <div className="max-w-6xl mx-auto py-8 px-4">{back}<h1 className="text-3xl font-bold mt-2">{d.name}</h1><p className="mt-4">Not on Letta Code yet: the sync creates it.</p></div>;
  const limit = d.threshold ?? d.window ?? null;
  return (
    <div className="max-w-6xl mx-auto py-8 px-4 flex flex-col gap-6" id="agent-debug-page">
      <div className="flex items-end justify-between gap-4">
        <div>{back}<h1 id="agent-debug-heading" className="text-3xl font-bold mt-1 flex items-center gap-3"><AgentFace agent={d.key} size={40} withName={false} />{d.name}: Debug{d.dormant && <span className="badge badge-ghost">dormant</span>}</h1></div>
        <button type="button" className="btn btn-sm" onClick={load}>Refresh</button>
      </div>
      <Section id="debug-model" title="Model and thinking"><ModelPicker d={d} onChanged={load} /><ThinkingEffort d={d} onChanged={load} /><div className="text-xs text-base-content/60">Last run: {ago(d.lastRun ?? null)}</div></Section>
      <Section id="debug-context" title="Context">
        <div className="text-sm" data-testid="debug-context-size">
          {d.context ? <>Actual: <b>{short(d.context.used)}</b>{limit ? <> of {short(limit)} ({d.context.pct ?? 0} %)</> : null} <span className="text-xs text-base-content/60">· {d.context.fromCompaction ? "after its last compaction" : "its last model call"}, {ago(d.context.at)}</span></> : "No model call yet."}
          {d.newborn && <div className="text-xs mt-1">Newborn: {d.newborn.measured ? <>measured {short(d.newborn.measured.tokens)}</> : <>≈ {short(d.newborn.tokens)}</>} (system prompt {short(d.newborn.parts.system)} + memory {short(d.newborn.parts.memory)} + skills {short(d.newborn.parts.skills)} + tools {short(d.newborn.parts.tools)})</div>}
          <div className="text-xs">Auto Compact: {d.threshold ? <>at {short(d.threshold)} (window {short(d.window ?? 0)} − Letta Code&apos;s reserve {short(d.reserve ?? 0)})</> : "the window is not known"}</div>
        </div>
        {d.context && limit ? <progress className={`progress ${(d.context.pct ?? 0) >= 90 ? "progress-error" : "progress-primary"} w-full`} value={d.context.pct ?? 0} max={100} /> : null}
        <ContextMap d={d} />
      </Section>
      <Messages d={d} onChanged={load} />
      <Sources d={d} />
      <Section id="debug-compactions" title="Compactions"><EventsTable mode="compactions" agent={d.key} testId="debug-compactions-table" /></Section>
      <RightNow d={d} />
      <Section id="debug-tool-calls" title="Tool calls"><EventsTable mode="tools" agent={d.key} testId="debug-tool-calls-table" /></Section>
      <ResetMemory agent={d.key} onDone={load} />
    </div>
  );
}
