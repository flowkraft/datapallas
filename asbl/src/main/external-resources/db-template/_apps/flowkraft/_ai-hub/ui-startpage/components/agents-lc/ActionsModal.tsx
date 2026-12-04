"use client";

import { useEffect, useRef, useState } from "react";
import { HubModal } from "@/components/shared/HubModal";
import { Sure } from "@/components/shared/Sure";
import { JsonEditor } from "@/components/prompts/JsonEditor";

/*
 * ⚡ Actions (the Agents page): actions sent to several agents at once, each agent doing the ones for it in one turn of its own, all agents
 * in parallel (src/services/agent-actions/actions.ts). Pick the actions and the agents, Send, "Sure? Yes No" (Y / Esc); then each agent's
 * line moves on: sending, busy (waits its turn), received, its short answer. Edit opens the actions file (it saves as you type). Earlier
 * sends: the newest ten, with their answers.
 */
type Action = { title: string; text: string[]; agents?: string[]; ticked?: boolean; own?: Record<string, string[]> };
type Row = { agent: string; status: "sending" | "queued" | "received" | "replied" | "failed" | "skipped"; actions: string[]; reply?: string; error?: string };
type Batch = { id: string; at: number; actions: { id: string; title: string }[]; rows: Row[] };
type Data = { path: string; actions: Record<string, Action>; errors: string[]; agents: { key: string; name: string }[]; recent: Batch[] };
type Editing = { text: string; version: string; path: string; theirs?: { text: string; version: string } };
type Msg = { kind: "ok" | "warn" | "bad" | "wait"; text: string[] };

const ENDED = new Set(["replied", "failed", "skipped"]);
const GIVE_UP_MS = 10 * 60_000;
const timeOf = (at: number) => new Date(at).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
/** The actions, the agents and the newest sends; or what went wrong. */
async function fetchActions(): Promise<Data | string> {
  const r = await fetch("/api/agent-actions", { cache: "no-store" }).catch(() => null);
  const j = r ? await r.json().catch(() => ({})) : {};
  return r?.ok ? (j as Data) : String(j.error || `Could not load the actions (${r?.status ?? "no answer"}).`);
}

/** The ⚡ Actions button, and its window. */
export function ActionsButton() {
  const [open, setOpen] = useState(false);
  return (<>
    <button type="button" className="btn btn-sm btn-outline mb-2" data-testid="agents-actions" title="Send actions to several agents at once" onClick={() => setOpen(true)}>⚡ Actions</button>
    {open && <ActionsModal onClose={() => setOpen(false)} />}
  </>);
}

function ActionsModal({ onClose }: { onClose: () => void }) {
  const [view, setView] = useState<"pick" | "edit" | "sent">("pick");
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [acts, setActs] = useState<Set<string>>(new Set());
  const [agents, setAgents] = useState<Set<string>>(new Set());
  const [sure, setSure] = useState(false);
  const [batch, setBatch] = useState<Batch | null>(null);
  const [gaveUp, setGaveUp] = useState(false); // 10 minutes and not every agent answered: the window stops asking

  const apply = (got: Data | string, fresh: boolean) => {
    if (typeof got === "string") { setErr(got); return; }
    setData(got); setErr("");
    if (fresh) {
      setActs(new Set(Object.entries(got.actions).filter(([, a]) => a.ticked !== false).map(([id]) => id)));
      setAgents(new Set(got.agents.map((a) => a.key)));
    } else setActs((s) => new Set([...s].filter((id) => got.actions[id])));
  };
  const load = async (fresh: boolean) => apply(await fetchActions(), fresh);
  useEffect(() => {
    let off = false;
    void fetchActions().then((got) => { if (!off) apply(got, true); });
    return () => { off = true; };
  }, []);
  const nameOf = (k: string) => data?.agents.find((a) => a.key === k)?.name ?? k;

  const send = async () => {
    setSure(false);
    const r = await fetch("/api/agent-actions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ actions: [...acts], agents: [...agents] }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (!r?.ok) { setErr(`Not sent: ${String(j.error || `answered ${r?.status ?? "nothing"}`)}`); return; }
    setErr(""); setBatch(j as Batch); setView("sent");
  };

  // the send's lines, read again until every agent has answered (1 s, then every 1.5 s; not after 10 minutes)
  const sentId = view === "sent" ? batch?.id : undefined;
  useEffect(() => {
    if (!sentId) return;
    let stop = false, t: ReturnType<typeof setTimeout> | undefined, n = 0;
    const tick = async () => {
      const r = await fetch(`/api/agent-actions?batch=${encodeURIComponent(sentId)}`, { cache: "no-store" }).catch(() => null);
      const b = r?.ok ? ((await r.json().catch(() => null)) as Batch | null) : null;
      if (stop) return;
      const answered = !!b && b.rows.every((x) => ENDED.has(x.status)), late = !!b && !answered && Date.now() - b.at > GIVE_UP_MS;
      if (b) setBatch(b);
      setGaveUp(late);
      if (!answered && !late) t = setTimeout(() => void tick(), n++ ? 1500 : 1000);
    };
    void tick();
    return () => { stop = true; if (t) clearTimeout(t); };
  }, [sentId]);

  const ids = Object.keys(data?.actions ?? {});
  const all = <T,>(set: (s: Set<T>) => void, keys: T[], testId: string) => (
    <span className="text-xs font-normal">
      <button type="button" className="link link-hover" data-testid={`${testId}-all`} onClick={() => set(new Set(keys))}>all</button> · <button type="button" className="link link-hover" data-testid={`${testId}-none`} onClick={() => set(new Set())}>none</button>
    </span>
  );
  const flip = <T,>(set: (f: (s: Set<T>) => Set<T>) => void, k: T) => set((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  return (
    <HubModal title="⚡ Actions" onClose={onClose} testId="actions-modal" z={85}>
      {err && <div className="alert alert-error text-sm mb-3" role="alert" data-testid="actions-error">{err}</div>}
      {view === "edit" ? <ActionsEditor onDone={() => { setView("pick"); void load(false); }} /> : view === "sent" && batch ? (
        <div className="flex flex-col gap-3" data-testid="actions-sent">
          <div className="text-sm opacity-70" data-testid="actions-sent-what">Sent {timeOf(batch.at)}: {batch.actions.map((a) => a.title).join(" · ")}</div>
          <BatchRows batch={batch} nameOf={nameOf} lost={gaveUp} />
          <div className="flex flex-wrap justify-end gap-2 mt-2">
            <button type="button" className="btn btn-sm btn-outline" data-testid="actions-again" onClick={() => { setView("pick"); setBatch(null); void load(false); }}>Send other actions</button>
            <button type="button" className="btn btn-sm btn-primary" data-testid="actions-close" onClick={onClose}>Close</button>
          </div>
        </div>
      ) : !data ? (
        err ? null : <div className="py-6 text-center" data-testid="actions-loading"><span className="loading loading-spinner" /></div>
      ) : (
        <div className="flex flex-col gap-4" data-testid="actions-pick">
          <p className="text-sm opacity-70 -mt-1">Each agent does the actions for it in one turn of its own, all agents at once, and answers in one short line.</p>
          {data.errors.length > 0 && <div className="alert alert-warning text-sm flex-col items-start" data-testid="actions-file-errors">
            <div>The actions file has errors (Edit actions); the list leaves out what they break:</div>
            {data.errors.map((e, i) => <div key={i} className="text-xs">{e}</div>)}
          </div>}
          <div className="grid gap-6 md:grid-cols-[2fr_1fr]">
            <div>
              <h3 className="font-semibold mb-2 flex items-baseline gap-3">Actions {ids.length > 0 && all(setActs, ids, "actions-actions")}</h3>
              {!ids.length && <div className="text-sm opacity-70" data-testid="actions-none">No actions yet: Edit actions adds them.</div>}
              <div className="flex flex-col gap-1">
                {ids.map((id) => { const a = data.actions[id]; return (
                  <label key={id} className="flex items-start gap-2 rounded px-2 py-1 hover:bg-base-200 cursor-pointer" data-testid={`actions-action-${id}`}>
                    <input type="checkbox" className="checkbox checkbox-sm mt-0.5" data-testid={`actions-action-${id}-box`} checked={acts.has(id)} onChange={() => flip(setActs, id)} />
                    <span className="min-w-0">
                      <span className="font-medium">{a.title}</span>
                      {a.agents && <span className="text-xs opacity-60"> · for {a.agents.map(nameOf).join(", ")}</span>}
                      <span className="block text-xs opacity-60 truncate" title={a.text.join("\n")}>{a.text.join(" ")}</span>
                    </span>
                  </label>
                ); })}
              </div>
            </div>
            <div>
              <h3 className="font-semibold mb-2 flex items-baseline gap-3">Agents {all(setAgents, data.agents.map((a) => a.key), "actions-agents")}</h3>
              <div className="flex flex-col gap-1">
                {data.agents.map((a) => (
                  <label key={a.key} className="flex items-center gap-2 rounded px-2 py-1 hover:bg-base-200 cursor-pointer" data-testid={`actions-agent-${a.key}`}>
                    <input type="checkbox" className="checkbox checkbox-sm" data-testid={`actions-agent-${a.key}-box`} checked={agents.has(a.key)} onChange={() => flip(setAgents, a.key)} />
                    {a.name}
                  </label>
                ))}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-base-300 pt-3">
            <button type="button" className="btn btn-sm btn-ghost mr-auto" data-testid="actions-edit" onClick={() => { setSure(false); setView("edit"); }}>Edit actions</button>
            {sure
              ? <Sure text={`Send ${plural(acts.size, "action")} to ${plural(agents.size, "agent")}. Sure?`} onYes={() => void send()} onNo={() => setSure(false)} />
              : <button type="button" className="btn btn-sm btn-primary" data-testid="actions-send" disabled={!acts.size || !agents.size} onClick={() => setSure(true)}>Send</button>}
          </div>
          {data.recent.length > 0 && <details data-testid="actions-recent">
            <summary className="cursor-pointer text-sm opacity-80" data-testid="actions-recent-toggle">Earlier sends ({data.recent.length})</summary>
            <div className="flex flex-col mt-2">
              {data.recent.map((b) => (
                <button key={b.id} type="button" className="text-left text-sm rounded px-2 py-1 hover:bg-base-200 flex gap-3" data-testid="actions-recent-item"
                  onClick={() => { setBatch(b); setView("sent"); }}>
                  <span className="opacity-60 shrink-0">{timeOf(b.at)}</span>
                  <span className="truncate flex-1">{b.actions.map((a) => a.title).join(" · ")}</span>
                  <span className="opacity-60 shrink-0">{b.rows.filter((r) => r.status === "replied").length}/{b.rows.filter((r) => r.status !== "skipped").length} answered</span>
                </button>
              ))}
            </div>
          </details>}
        </div>
      )}
    </HubModal>
  );
}

function BatchRows({ batch, nameOf, lost }: { batch: Batch; nameOf: (k: string) => string; lost: boolean }) {
  return (
    <div className="flex flex-col divide-y divide-base-300 border border-base-300 rounded" data-testid="actions-rows">
      {batch.rows.map((r) => (
        <div key={r.agent} className="flex gap-3 px-3 py-2 text-sm" data-testid={`actions-row-${r.agent}`} data-status={r.status}>
          <span className="font-semibold w-28 shrink-0">{nameOf(r.agent)}</span>
          <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">
            {r.status === "sending" && <span className="opacity-70">{lost ? "no answer came" : "sending…"}</span>}
            {r.status === "queued" && <span className="opacity-70">{lost ? "no answer came" : "busy, waits its turn (the message stays queued if this window is closed)"}</span>}
            {r.status === "received" && <span className="text-info">✓ received · {lost ? "no answer came" : "answering…"}</span>}
            {r.status === "replied" && <span data-testid={`actions-row-${r.agent}-reply`}>{r.reply}</span>}
            {r.status === "failed" && <span className="text-error">failed: {r.error}</span>}
            {r.status === "skipped" && <span className="opacity-60">skipped: none of the actions is for {nameOf(r.agent)}</span>}
          </span>
          {r.actions.length > 1 && <span className="text-xs opacity-50 shrink-0">{r.actions.length} actions</span>}
        </div>
      ))}
    </div>
  );
}

/** The actions file in the JSON editor: it saves as it is typed (0.6 s after the last key), over the version loaded only. */
function ActionsEditor({ onDone }: { onDone: () => void }) {
  const [ed, setEd] = useState<Editing | null>(null);
  const [msg, setMsg] = useState<Msg>({ kind: "wait", text: ["Loading…"] });
  const edRef = useRef<Editing | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pending = useRef<string | null>(null);
  const setEditing = (e: Editing | null) => { edRef.current = e; setEd(e); };

  useEffect(() => {
    void (async () => {
      const r = await fetch("/api/agent-actions?file=1", { cache: "no-store" }).catch(() => null);
      const j = r ? await r.json().catch(() => ({})) : {};
      if (!r?.ok) return setMsg({ kind: "bad", text: [String(j.error || `Could not load the file (${r?.status ?? "no answer"}).`)] });
      setEditing({ text: j.text, version: j.version, path: j.path }); setMsg({ kind: "ok", text: [] });
    })();
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, []);

  const save = async (text: string) => {
    const cur = edRef.current;
    if (!cur) return;
    setMsg({ kind: "wait", text: ["Saving…"] });
    const r = await fetch("/api/agent-actions", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, version: cur.version }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    if (r?.ok) {
      if (edRef.current) setEditing({ ...edRef.current, version: j.version });
      setMsg(j.errors?.length ? { kind: "warn", text: [`Saved ${time} · the file has errors (until they are fixed, the list leaves out what they break):`, ...j.errors] } : { kind: "ok", text: [`Saved ${time} · the JSON is valid ✓`] });
    } else if (r?.status === 409) {
      if (edRef.current) setEditing({ ...edRef.current, theirs: { text: j.text, version: j.version } });
      setMsg({ kind: "bad", text: ["The file changed meanwhile (outside this window): your change is not saved."] });
    } else setMsg({ kind: "bad", text: [`Not saved: ${j.error || `answered ${r?.status ?? "nothing"}`}`] });
  };
  const flush = async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = undefined;
    const text = pending.current;
    pending.current = null;
    if (text !== null) await save(text);
  };
  const edit = (text: string) => {
    pending.current = text;
    if (edRef.current) setEditing({ ...edRef.current, text });
    setMsg({ kind: "wait", text: ["Not saved yet…"] });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 600);
  };
  const resolve = (keepMine: boolean) => {
    const e = edRef.current;
    if (!e?.theirs) return;
    const n: Editing = { ...e, version: e.theirs.version, text: keepMine ? e.text : e.theirs.text, theirs: undefined };
    setEditing(n);
    if (keepMine) void save(n.text); else setMsg({ kind: "ok", text: ["This is the file as it is now."] });
  };

  return (
    <div className="flex flex-col gap-2 min-h-0" data-testid="actions-edit-view">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-semibold mr-auto">The actions file</h3>
        <button type="button" className="btn btn-sm btn-primary" data-testid="actions-edit-done" onClick={() => void flush().then(onDone)}>Done</button>
      </div>
      {ed && <div className="text-xs opacity-70">
        <code>{ed.path}</code>: the agents may read it; only you change it. It saves as you type; a JSON error marks its line red.
        {" "}Each action has an id (a-z, 0-9, dash), a <code>title</code> and its <code>text</code> as a list of lines. Optional: <code>agents</code> (the agents
        it is for, by key; none = every agent), <code>&quot;ticked&quot;: false</code> (not ticked when the window opens), <code>own</code> (an agent&apos;s own
        wording: <code>{"{ \"athena\": [lines] }"}</code>).
      </div>}
      <div className={`text-sm ${msg.kind === "bad" ? "text-error" : msg.kind === "ok" ? "text-success font-semibold" : msg.kind === "warn" ? "text-warning font-semibold" : "opacity-70"}`} data-testid="actions-doc-status" data-kind={msg.kind}>
        {msg.text.map((t, i) => <div key={i} className={i ? "font-normal" : ""}>{t}</div>)}
      </div>
      {ed && <JsonEditor value={ed.text} onChange={edit} height="55vh" testId="actions-doc" label="The actions file (JSON)" />}
      {ed?.theirs && <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-sm btn-outline btn-primary" data-testid="actions-theirs" onClick={() => resolve(false)}>Load the file as it is now</button>
        <button type="button" className="btn btn-sm btn-outline btn-error" data-testid="actions-mine" onClick={() => resolve(true)}>Save mine over it</button>
      </div>}
    </div>
  );
}
