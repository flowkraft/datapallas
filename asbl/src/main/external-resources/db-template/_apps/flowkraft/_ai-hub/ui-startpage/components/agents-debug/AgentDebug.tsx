"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { CHIP, ClearStuckRun, SOURCE, StatusDetail, useLive } from "./AgentsGlance";
import { CopyBlock, Modal, Sure, YesNoFooter, ago, getJson, postJson, short, when } from "./common";
import EventsTable from "./EventsTable";
import { ModelPicker, ThinkingEffort } from "@/components/agents-lc/AgentModelPickers";
import { searchToRun } from "@/lib/agents-debug/tableSearch";

/*
 * The Debug tab of an agent's page (/agents/<key>?tab=debug; Agents Events & Debug's agent names open it): its model (any connected
 * account's models) and thinking level; its context with the map of what the last request carried; the messages in its context
 * (remove one, clean the older ones); its sources (system prompt, memory files, skills, tools); its compactions; what it does right
 * now; its tool calls; Reset Memory to Its Initial State. The model card is the Details tab's side card too.
 */
type Chars = { system: number; user: number; assistant: number; toolResults: number; tools: number };
export type Debug = {
  key: string; name: string; dormant: boolean; created: boolean; agentId?: string; model?: string | null; thinking?: { set: string | null; levels: string[] };
  busy?: boolean; lastRun?: string | number | null; window?: number | null; threshold?: number | null; reserve?: number; compactSource?: string | null; modelWindow?: number | null;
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
      <div className="text-xs text-base-content/60 mt-1" data-testid="context-map-source">{d.lastRequest ? `From the last request the key-proxy saw (${when(d.lastRequest.time)}, ${d.lastRequest.messages} messages), characters ÷ 4.` : "No request of this agent seen by the key-proxy yet: the newborn estimate and the messages in context, characters ÷ 4."}</div>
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
  // d is new each time the debug data is read again (Refresh, a change): the list is read again with it.
  useEffect(() => { void load(); }, [load, d]);
  useEffect(() => { const next = searchToRun(typed, q); if (next === null) return; const t = setTimeout(() => { setQ(next); setPage(1); }, 300); return () => clearTimeout(t); }, [typed, q]);
  const remove = async (id: string) => {
    setRemoving(null);
    try { await postJson(`/api/agents-debug/${d.key}/messages`, { remove: id }); await load(); onChanged(); } catch (e) { setError((e as Error).message); }
  };
  return (
    <Section id="debug-messages" title={`Messages in context${data ? ` (${data.inContext})` : ""}`} right={<button type="button" className="btn btn-xs btn-outline btn-error" data-testid="history-clean" onClick={() => setClean(true)}>Clean older messages…</button>}>
      {!d.inContextKnown && <p className="text-xs text-base-content/60" data-testid="messages-in-context-unknown">Letta Code did not say which messages are in context: the newest ones are shown.</p>}
      <input type="search" className="input input-bordered input-sm w-full" placeholder="Search what the messages say" value={typed} onChange={(e) => setTyped(e.target.value)} data-testid="messages-search" />
      {error && <div className="text-error text-xs" data-testid="messages-error">{error}</div>}
      <div className="divide-y divide-base-300" data-testid="debug-messages-list">
        {data?.messages.map((m) => (
          <div key={m.id} className="py-2" data-testid="debug-message">
            <div className="text-xs text-base-content/60 flex gap-3 items-center"><span data-testid="debug-message-type">{m.type}</span><span>{when(m.time)}</span>
              {removing === m.id ? <Sure testId="message-remove-sure" text="Remove it for good?" onYes={() => remove(m.id)} onNo={() => setRemoving(null)} /> : <button type="button" className="btn btn-xs btn-ghost ml-auto" data-testid="message-remove" onClick={() => setRemoving(m.id)}>Remove</button>}
            </div>
            <pre className="text-xs whitespace-pre-wrap break-words max-h-48 overflow-auto" data-testid="debug-message-text">{m.text}</pre>
          </div>
        ))}
      </div>
      {data && data.total > 0 && <div className="flex items-center gap-2"><button type="button" className="btn btn-xs" data-testid="messages-prev" disabled={data.page <= 1} onClick={() => setPage(data.page - 1)}>Previous</button><span className="text-xs" data-testid="messages-page">Page {data.page} of {data.pages} · {data.total} message(s)</span><button type="button" className="btn btn-xs" data-testid="messages-next" disabled={data.page >= data.pages} onClick={() => setPage(data.page + 1)}>Next</button></div>}
      {d.messagesTruncated && <p className="text-xs text-base-content/60" data-testid="messages-truncated">Older messages are not shown.</p>}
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
      footer={done ? <button type="button" className="btn btn-sm btn-ghost" data-testid="history-clean-done-close" onClick={onClose}>Close</button> : <YesNoFooter testId="history-clean" busy={busy} yesDisabled={!count || !count.matching} onYes={go} onNo={onClose} />}>
      {done ? <div data-testid="history-clean-done">Done: {done.removed} stored message(s) removed{all ? `, ${done.summaries ?? 0} summary(ies) and ${done.toolOutputs ?? 0} saved tool output(s) too` : ""}.</div> : <>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2"><input type="checkbox" className="checkbox checkbox-sm" checked={all} onChange={(e) => setAll(e.target.checked)} data-testid="history-clean-all" />Everything, whatever its age</label>
          {!all && <>older than <input type="number" min={1} data-testid="history-clean-n" className="input input-bordered input-sm w-20" value={n} onChange={(e) => setN(Math.max(1, Number(e.target.value) || 1))} />
            <select className="select select-bordered select-sm" data-testid="history-clean-unit" value={unit} onChange={(e) => setUnit(e.target.value)}>{["hours", "days", "weeks", "months"].map((u) => <option key={u}>{u}</option>)}</select></>}
        </div>
        <p className="mt-3">Are you sure? The stored messages {all ? "of every conversation of this agent (and the summaries its compactions left, and its saved tool outputs)" : "older than that"} are <b>removed for good</b>: the agent forgets them. A backup copy of the history is kept in the hub&apos;s data folder.</p>
        <div className="text-xs mt-2" data-testid="history-clean-count">{count ? <><b>{count.matching}</b> of {count.total} stored message(s) would be removed{count.oldest ? `; the oldest is from ${when(count.oldest)}` : ""}.</> : "Counting …"}</div>
        {error && <div className="text-error text-xs" data-testid="history-clean-error">{error}</div>}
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
          footer={done ? <button type="button" className="btn btn-sm btn-ghost" data-testid="reset-memory-done-close" onClick={() => setOpen(false)}>Close</button> : <YesNoFooter testId="reset-memory" busy={busy} yesDisabled={!plan || nothing} onYes={go} onNo={() => setOpen(false)} />}>
          {done ? <div data-testid="reset-memory-done">Done: {done.rewrite.length} file(s) rewritten, {done.remove.length} removed{done.wiped ? "; the git history, the transcripts and the backups are wiped" : done.before ? `. To go back: commit ${done.before.slice(0, 10)}` : ""}.</div> : <>
            <p>Are you sure? The agent forgets everything it wrote into its own memory files. The memory is a git repository, so an administrator can go back to the commit before, unless you tick the box.</p>
            {plan ? <div className="text-xs mt-2" data-testid="reset-memory-plan">{plan.rewrite.length} file(s) rewritten{plan.rewrite.length ? `: ${plan.rewrite.join(", ")}` : ""}; {plan.remove.length} removed{plan.remove.length ? `: ${plan.remove.join(", ")}` : ""}; {plan.same} already initial.</div> : !error && <div className="text-xs" data-testid="reset-memory-counting">Counting …</div>}
            <label className="flex items-start gap-2 mt-3 font-bold cursor-pointer"><input type="checkbox" className="checkbox checkbox-sm mt-0.5" checked={wipe} onChange={(e) => setWipe(e.target.checked)} data-testid="reset-memory-wipe" /><span>Wipe the git history, the saved transcripts and the history backups too</span></label>
            {wipe && <div className="font-bold text-error mt-2" data-testid="reset-memory-wipe-warning">This deletes all memory history, all saved transcripts and all backup copies of this agent&apos;s histories for good. There is no way back.</div>}
            {error && <div className="text-error text-xs mt-2" data-testid="reset-memory-error">{error}</div>}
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
        <ul className="text-xs ml-4 list-disc" data-testid="sources-memory">{d.memory?.map((m) => <li key={m.name}>{m.name} <span className="text-base-content/60" data-testid="sources-memory-size">≈ {short(Math.round(m.size / 4))}{m.system ? " · system" : ""}</span></li>)}</ul></div>
      <div className="text-sm"><b>Skills</b> ({d.skills?.length ?? 0})
        <ul className="text-xs ml-4 list-disc" data-testid="sources-skills">{d.skills?.map((s) => <li key={s.name}>{s.name} <span className="text-base-content/60">{s.description}</span></li>)}</ul></div>
      <div className="text-sm"><b>Tools</b> ({tools.length}){d.tools ? <span className="text-xs text-base-content/60"> · as offered on {when(d.tools.at)}</span> : <span className="text-xs text-base-content/60"> · {d.usageLog === false ? "the key-proxy's usage log is not reachable" : "no request of this agent seen yet"}</span>} {tools.length > 0 && <button type="button" className="btn btn-xs btn-ghost" onClick={() => setOpen("tools")} data-testid="sources-tools">Show</button>}</div>
      {open === "system" && <Modal testId="sources-system-modal" title="System prompt" wide onClose={() => setOpen(null)}><CopyBlock label="Letta Code's system prompt" text={d.baseSystem ?? ""} /></Modal>}
      {open === "tools" && <Modal testId="sources-tools-modal" title="Tools" wide onClose={() => setOpen(null)}>{tools.map((t) => <div key={t.name} className="mb-2" data-testid="sources-tool" data-tool={t.name}><b>{t.name}</b> <span className="text-xs text-base-content/60">≈ {short(Math.round(t.chars / 4))} tokens</span><pre className="text-xs whitespace-pre-wrap bg-base-200 rounded p-2 max-h-40 overflow-auto">{t.description}</pre></div>)}</Modal>}
      {(d.reminders?.length ?? 0) > 0 && <div className="text-sm" data-testid="sources-reminders"><b>Harness reminders in the messages</b><ul className="text-xs ml-4 list-disc">{d.reminders!.map((r) => <li key={r.kind}>{r.kind} × {r.n}</li>)}</ul></div>}
    </Section>
  );
}

function RightNow({ d }: { d: Debug }) {
  const live = useLive();
  const l = live?.rows.get(d.key);
  return (
    <Section id="debug-right-now" title="Right now">
      <div className="flex items-center gap-2 text-sm" data-testid="right-now-state">{l ? <span className={`badge ${CHIP[l.state].cls}`}>{CHIP[l.state].text}</span> : <span className="loading loading-dots loading-xs" data-testid="right-now-loading" />}<span className="text-xs text-base-content/60">live, every 2 s</span></div>
      <StatusDetail l={l} now={live?.at ?? 0} />
      {l?.state === "stuck" && <ClearStuckRun agent={d.key} />}
      <div className="text-sm mt-2"><b>Model calls</b> <span className="text-xs text-base-content/60">(the key-proxy&apos;s usage log, newest first)</span></div>
      {d.calls?.length ? (
        <table className="table table-xs" data-testid="right-now-calls"><thead><tr><th>When</th><th>Model</th><th>Status</th><th>Prompt</th><th>Answer</th><th>Cached</th></tr></thead>
          <tbody>{d.calls.slice(0, 10).map((c) => <tr key={c.t} data-testid="right-now-call"><td>{ago(c.t)}</td><td>{c.model ?? "-"}</td><td>{c.status}</td><td>{c.prompt ?? "-"}</td><td>{c.completion ?? "-"}</td><td>{c.cached ?? "-"}</td></tr>)}</tbody></table>
      ) : <div className="text-xs text-base-content/60" data-testid="right-now-calls-none">{d.usageLog === false ? "The key-proxy's usage log is not reachable." : "No model call of this agent since the key-proxy started."}</div>}
    </Section>
  );
}

/** An agent's debug data (/api/agents-debug/<key>); `load` reads it again (after a change, or Refresh). */
export function useAgentDebug(agent: string) {
  const [d, setD] = useState<Debug | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => getJson<Debug>(`/api/agents-debug/${encodeURIComponent(agent)}`).then((j) => { setD(j); setError(""); }).catch((e) => setError(e.message)), [agent]);
  useEffect(() => { void load(); }, [load]);
  return { d, error, load };
}

/** The model (Change), its thinking level, and the context against the Auto Compact point: the Details tab's side card and the Debug tab's first. */
export function ModelContextCard({ d, onChanged }: { d: Debug; onChanged: () => void }) {
  const limit = d.threshold ?? d.window ?? null;
  return (
    <Section id="debug-model" title="Model and context window">
      <ModelPicker d={d} onChanged={onChanged} /><ThinkingEffort d={d} onChanged={onChanged} />
      <div className="text-xs text-base-content/60" data-testid="debug-last-run">Last run: {ago(d.lastRun ?? null)}</div>
      <div className="text-sm" data-testid="debug-context-size">
        {d.context ? <>Actual: <b>{short(d.context.used)}</b>{limit ? <> of {short(limit)} ({d.context.pct ?? 0} %)</> : null} <span className="text-xs text-base-content/60">· {d.context.fromCompaction ? "after its last compaction" : "its last model call"}, {ago(d.context.at)}</span></> : "No model call yet."}
        {d.newborn && <div className="text-xs mt-1" data-testid="debug-newborn">Newborn: {d.newborn.measured ? <>measured {short(d.newborn.measured.tokens)}</> : <>≈ {short(d.newborn.tokens)}</>} (system prompt {short(d.newborn.parts.system)} + memory {short(d.newborn.parts.memory)} + skills {short(d.newborn.parts.skills)} + tools {short(d.newborn.parts.tools)})</div>}
        <div className="text-xs" data-testid="debug-autocompact">Auto Compact: {d.threshold ? <>at {short(d.threshold)} ({SOURCE[d.compactSource ?? ""] ?? "window − Letta Code's reserve"}; window {short(d.window ?? 0)} − Letta Code&apos;s reserve {short((d.window ?? 0) - d.threshold)}{d.modelWindow ? <>, the model holds {short(d.modelWindow)}</> : null})</> : "the window is not known"}. Changed on Team &amp; AI Settings, AI Providers, Auto Compact (Context).</div>
      </div>
      {d.context && limit ? <progress className={`progress ${(d.context.pct ?? 0) >= 90 ? "progress-error" : "progress-primary"} w-full`} value={d.context.pct ?? 0} max={100} /> : null}
    </Section>
  );
}

/** The agent page's Debug tab (the data from useAgentDebug; `onChanged` reads it again). */
export default function AgentDebug({ d, onChanged }: { d: Debug; onChanged: () => void }) {
  if (!d.created) return <p className="text-sm text-base-content/60" id="agent-debug" data-testid="agent-debug-not-created">Not on Letta Code yet: the sync creates it.</p>;
  return (
    <div className="flex flex-col gap-6" id="agent-debug">
      <div className="flex justify-end -mb-3"><button type="button" className="btn btn-sm" onClick={onChanged} data-testid="debug-refresh">Refresh</button></div>
      <ModelContextCard d={d} onChanged={onChanged} />
      <Section id="debug-context" title="Context window map"><ContextMap d={d} /></Section>
      <Messages d={d} onChanged={onChanged} />
      <Sources d={d} />
      <Section id="debug-compactions" title="Compactions"><EventsTable mode="compactions" agent={d.key} testId="debug-compactions-table" /></Section>
      <RightNow d={d} />
      <Section id="debug-tool-calls" title="Tool calls"><EventsTable mode="tools" agent={d.key} testId="debug-tool-calls-table" /></Section>
      <ResetMemory agent={d.key} onDone={onChanged} />
    </div>
  );
}
