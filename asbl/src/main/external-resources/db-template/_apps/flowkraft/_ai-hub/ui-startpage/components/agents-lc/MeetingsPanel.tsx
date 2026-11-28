"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CHAT_AGENTS } from "@/lib/chat/agents";
import { currentLooking } from "@/lib/hub-window/lookingAt";
import { closeDidYouMean, continueRoom, currentCall, endCall, meetingAction, sendCommand, sendTyped, setCallMode, setTodoOpen, startCall, startMeeting, stopTalking, useCall, type CallState, type MeetingView, type Mode } from "@/lib/voice/callStore";
import { altDigit } from "@/lib/hub-window/keys";
import { ChatPanel } from "@/components/hub-window/ChatPanel";
import { Modal } from "@/components/agents-debug/common";
import { Sure } from "@/components/shared/Sure";
import { HistoryTitle } from "@/components/meetings/HistoryTitle";
import { MinutesTab } from "@/components/meetings/MinutesTab";
import { ReadAlong } from "@/components/meetings/Karaoke";
import { SlashMenu } from "@/components/meetings/SlashMenu";
import { useSlashBox } from "@/components/meetings/useSlashBox";
import { commandsOf, parseCommand } from "@/components/meetings/slashCommands";
import { fetchPad, PadChip, SensitivePadModal, type PadView } from "@/components/meetings/SensitivePadModal";
import { fetchTodo, StickyNote, TodoChip, TodoListModal } from "@/components/meetings/TodoListModal";
import type { TodoView } from "@/src/services/voice/todo";
import type { CardView } from "./AgentCards";

/*
 * The Meetings tab of The Team.
 *  - A call with one agent, voice or typed, on its lifelong conversation (the same one as its chat box). A card's Talk (or /agents?talk=<agent>)
 *    opens this tab and starts it; the agents' row picks whose chat box shows, its 📞 Call starts one.
 *  - A meeting: two to four agents picked here (New meeting), a topic, a facilitator if wanted, voice or text. One transcript, a tile per
 *    agent (a click on it: the next line that names nobody goes to that agent), each agent's waiting lines (a line nobody has read yet can be
 *    corrected or removed), the sentence being said lit word by word, the "Did you mean?" window, the slash commands (/invite, /leave, /skip,
 *    /todolist, /stop, /end). A call becomes a meeting when the user brings a colleague in.
 *  - The todo list of a call or meeting (/todolist): "☑ 3/21" in its bar and on its History row, Alt+3 anywhere (TodoListModal.tsx).
 *  - The History of both: rename (press and hold the name), the transcript, the Minutes of Meeting (corrected by hand, or written when they
 *    were not), Continue (the same room again), Delete.
 *  - The sensitive-data pad (when AGENTS_SENSITIVE_PAD is on): "🔒 <title>" and Alt+4, for the rows of a private query of the call or meeting.
 */
const block = () => currentLooking("/agents");
const nameOf = (k: string) => (k === "you" ? "You" : CHAT_AGENTS[k]?.name ?? k.charAt(0).toUpperCase() + k.slice(1));
const Face = ({ agent, size = 22 }: { agent: string; size?: number }) => { const A = CHAT_AGENTS[agent]?.Avatar; return A ? <A size={size} /> : <span className="badge badge-ghost">{agent.slice(0, 2)}</span>; };

export function MeetingsPanel({ cards, shown, talk, open, pad }: { cards: CardView[]; shown: CardView[]; talk: { agent: string; n: number } | null; open: { room: string; n: number } | null; pad: boolean }) {
  const call = useCall();
  const [picked, setPicked] = useState<string | null>(null);
  const [newMeeting, setNewMeeting] = useState(false);
  const [historyN, setHistoryN] = useState(0);
  const [details, setDetails] = useState<string | null>(null);
  // another Talk: its agent shown (adjusted while rendering, as React advises)
  const [seen, setSeen] = useState(talk?.n);
  if (talk && talk.n !== seen) { setSeen(talk.n); setPicked(null); }
  const [openSeen, setOpenSeen] = useState(open?.n);
  if (open && open.n !== openSeen) { setOpenSeen(open.n); if (open.room !== "on") setDetails(open.room); }
  const inMeeting = call?.kind === "meeting" && !!call.meeting;
  const agent = picked ?? talk?.agent ?? (call && call.status !== "ended" && call.kind === "call" ? call.agent : null) ?? shown[0]?.key ?? null;
  useEffect(() => { if (talk) void startCall(talk.agent, block()); }, [talk]);
  // a call or meeting that ended: the History shows it
  const status = call?.status;
  const [statusSeen, setStatusSeen] = useState(status);
  if (status !== statusSeen) { setStatusSeen(status); if (status === "ended") setHistoryN((n) => n + 1); }

  return (
    <div className="flex flex-col gap-4" id="meetings-panel">
      {inMeeting && call.meeting ? <MeetingView call={call} m={call.meeting} pad={pad} /> : (
        <>
          <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="With whom">
            {shown.map((c) => {
              const on = c.key === agent, live = !!call && call.kind === "call" && call.agent === c.key && call.status !== "ended";
              return (
                <button key={c.key} type="button" role="radio" aria-checked={on} id={`meetings-agent-${c.key}`} className={`btn btn-sm gap-2 ${on ? "btn-primary" : "btn-outline"}`} onClick={() => setPicked(c.key)}>
                  <Face agent={c.key} />{c.name}{live && <span title="In a call">📞</span>}
                </button>
              );
            })}
            <button type="button" id="meetings-new" className="btn btn-sm btn-secondary ml-auto" onClick={() => setNewMeeting(true)}>👥 New meeting</button>
          </div>
          {pad && call && call.kind === "call" && call.status !== "ended" && <PadBar room={call.room} padAt={call.padAt ?? 0} />}
          {agent ? <div className="flex flex-col" style={{ height: "min(70vh, 640px)" }}><ChatPanel key={agent} agent={agent} block={block} inline /></div>
            : <div className="text-sm text-base-content/60 py-8 text-center">No agent selected.</div>}
        </>
      )}
      <History n={historyN} onOpen={setDetails} />
      {newMeeting && <NewMeeting cards={cards} onClose={() => setNewMeeting(false)} />}
      {details && <Details room={details} onClose={() => setDetails(null)} onChanged={() => setHistoryN((n) => n + 1)} />}
    </div>
  );
}

// ---------------------------------------------------------------- a new meeting: who, the topic, the facilitator, voice or text

function NewMeeting({ cards, onClose }: { cards: CardView[]; onClose: () => void }) {
  const [crew, setCrew] = useState<string[]>([]);
  const [observers, setObservers] = useState<string[]>([]);
  const [topic, setTopic] = useState("");
  const [facilitator, setFacilitator] = useState("");
  const [mode, setMode] = useState<Mode>("voice");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const toggle = (k: string) => { setObservers((o) => o.filter((x) => x !== k)); setCrew((c) => (c.includes(k) ? c.filter((x) => x !== k) : c.length >= 4 ? c : [...c, k])); };
  const watch = (k: string) => { setCrew((c) => c.filter((x) => x !== k)); setObservers((o) => (o.includes(k) ? o.filter((x) => x !== k) : [...o, k])); };
  const fac = crew.includes(facilitator) ? facilitator : "";
  const ok = crew.length >= 2 || (crew.length === 1 && observers.length > 0);
  const go = async () => {
    setBusy(true); setErr("");
    const done = await startMeeting({ agents: crew, observers, topic: topic.trim() || undefined, facilitator: fac || undefined, mode }, block());
    setBusy(false);
    if (done) onClose(); else setErr(currentCall()?.error || "The meeting did not start.");
  };
  return (
    <Modal testId="meeting-new" title="New meeting" busy={busy} onClose={onClose}
      footer={<><button type="button" className="btn btn-sm btn-ghost" onClick={onClose}>Cancel</button><button type="button" className="btn btn-sm btn-primary" id="meeting-start" disabled={!ok || busy} onClick={() => void go()}>{busy && <span className="loading loading-spinner loading-xs" />}Start the meeting</button></>}>
      <p className="mb-2">Who is in it (two to four agents). An observer listens and speaks only when named.</p>
      <div className="flex flex-col gap-1 mb-3" id="meeting-crew">
        {cards.map((c) => (
          <div key={c.key} className="flex items-center gap-3">
            <label className="flex items-center gap-2 cursor-pointer min-w-48"><input type="checkbox" className="checkbox checkbox-sm" id={`meeting-crew-${c.key}`} checked={crew.includes(c.key)} disabled={!crew.includes(c.key) && crew.length >= 4} onChange={() => toggle(c.key)} /><Face agent={c.key} />{c.name}</label>
            <label className="flex items-center gap-1 text-xs cursor-pointer opacity-80"><input type="checkbox" className="checkbox checkbox-xs" id={`meeting-observer-${c.key}`} checked={observers.includes(c.key)} onChange={() => watch(c.key)} />observer</label>
          </div>
        ))}
      </div>
      <label className="form-control mb-2"><span className="label-text text-xs">Topic (optional; it is also the meeting&apos;s name)</span>
        <input className="input input-bordered input-sm" id="meeting-topic" maxLength={200} value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="What the meeting is about" /></label>
      <div className="flex flex-wrap gap-4 items-end">
        <label className="form-control"><span className="label-text text-xs">Facilitator (optional: chairs it for you)</span>
          <select className="select select-bordered select-sm" id="meeting-facilitator" value={fac} onChange={(e) => setFacilitator(e.target.value)}>
            <option value="">None: you chair it</option>{crew.map((k) => <option key={k} value={k}>{nameOf(k)}</option>)}
          </select></label>
        <div className="join" role="radiogroup" aria-label="Voice or text">
          {(["voice", "text"] as Mode[]).map((m) => <button key={m} type="button" role="radio" aria-checked={mode === m} id={`meeting-mode-${m}`} className={`btn btn-sm join-item ${mode === m ? "btn-active" : ""}`} onClick={() => setMode(m)}>{m === "voice" ? "🎙 Voice" : "⌨ Text"}</button>)}
        </div>
      </div>
      {err && <div className="text-error text-xs mt-2">{err}</div>}
    </Modal>
  );
}

// ---------------------------------------------------------------- the sensitive-data pad of the live call or meeting

function PadBar({ room, padAt }: { room: string; padAt: number }) {
  const [view, setView] = useState<PadView | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => { let on = true; void fetchPad(room).then((v) => { if (on) setView(v); }); return () => { on = false; }; }, [room, padAt]);
  const [padSeen, setPadSeen] = useState(0);
  if (padAt !== padSeen) { setPadSeen(padAt); if (padAt) setOpen(true); }
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (altDigit(e) === 4) { e.preventDefault(); setOpen((o) => !o); } };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  return (
    <div className="flex items-center gap-2 text-xs" id="meeting-pad-bar">
      {view?.pad ? <PadChip pad={view.pad} nameOf={nameOf} onOpen={() => setOpen(true)} />
        : <button type="button" className="btn btn-ghost btn-xs" data-testid="sensitive-pad-open" aria-keyshortcuts="Alt+4" onClick={() => setOpen(true)}>🔒 Sensitive-data pad <kbd className="kbd kbd-xs">Alt+4</kbd></button>}
      {open && view && <SensitivePadModal room={room} view={view} nameOf={nameOf} onClose={() => setOpen(false)} onPicked={setView} />}
    </div>
  );
}

// ---------------------------------------------------------------- the live meeting

function MeetingView({ call, m, pad }: { call: CallState; m: MeetingView; pad: boolean }) {
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [editing, setEditing] = useState<{ id: number; text: string } | null>(null);
  const on = call.status !== "ended";
  const members = [...m.participants, ...m.observers];
  const commands = useMemo(() => commandsOf(true), []);
  const slash = useSlashBox(text, setText, commands);
  const end = useRef<HTMLDivElement>(null);
  const last = m.lines[m.lines.length - 1];
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [m.lines.length, last?.text]);
  const act = useCallback(async (p: Promise<string | null>) => { const e = await p; setNote(e ?? ""); }, []);
  const send = () => {
    const t = text.trim();
    if (!t || !on) return;
    setText(""); slash.changed();
    const c = parseCommand(t, commands);
    if (!c) { void act(sendTyped(t, block())); return; }
    const who = c.rest.split(/\s+/)[0]?.toLowerCase() ?? "";
    if (c.command.arg === "agent" && !who) { setNote(`${c.command.name} takes an agent's name.`); return; }
    if (c.command.name === "/invite") void act(meetingAction("invite", { agent: who }));
    else if (c.command.name === "/leave") void act(meetingAction("leave", { agent: who }));
    else if (c.command.name === "/skip") void act(meetingAction("skip", { agent: who }));
    else if (c.command.name === "/todolist") void act(sendCommand(t, block()));
    else if (c.command.name === "/stop") stopTalking();
    else if (c.command.name === "/end") void endCall();
  };
  const speaking = (k: string) => m.saying?.agent === k;
  return (
    <div className="flex flex-col gap-3 border border-base-300 rounded-box p-3" id="meeting-live" data-room={m.room}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="font-semibold text-lg truncate" id="meeting-title">{m.title}</div>
        <span className={`badge badge-sm ${on ? "badge-success" : "badge-ghost"}`}>{call.status === "connecting" ? "connecting" : on ? "on" : "over"}</span>
        <span className="flex-1" />
        {call.todo && <StickyNote list={call.todo} onOpen={() => setTodoOpen(true)} />}
        {call.todo && <TodoChip count={call.todo} testid="meeting-todo" onOpen={() => setTodoOpen(true)} />}
        {on && <div className="join">{(["voice", "text"] as Mode[]).map((x) => <button key={x} type="button" id={`meeting-live-mode-${x}`} className={`btn btn-xs join-item ${call.mode === x ? "btn-active" : ""}`} onClick={() => void setCallMode(x)}>{x === "voice" ? "🎙 Voice" : "⌨ Text"}</button>)}</div>}
        {on && <button type="button" className="btn btn-xs btn-outline" id="meeting-stop" title="Nobody talks any more (the lines nobody has read yet are gone)" onClick={stopTalking}>■ Stop</button>}
        {on && <button type="button" className="btn btn-xs btn-error" id="meeting-end" title="Ends the meeting: its minutes are written" onClick={() => void endCall()}>End meeting</button>}
      </div>
      {pad && on && <PadBar room={m.room} padAt={call.padAt ?? 0} />}
      <div className="flex flex-wrap gap-2" id="meeting-tiles">
        {members.map((k) => {
          const lane = m.lanes[k], observer = m.observers.includes(k), shrug = k in m.passed;
          return (
            <button key={k} type="button" id={`meeting-tile-${k}`} disabled={!on}
              className={`flex flex-col items-center gap-1 p-2 rounded-box border w-28 ${m.talkingTo === k ? "border-primary bg-primary/10" : "border-base-300"} ${m.picked === k ? "ring-2 ring-secondary" : ""} ${speaking(k) ? "shadow-lg" : ""}`}
              title={m.talkingTo === k ? "You speak with this agent: a line that names nobody goes to it" : "Click: your next line that names nobody goes to this agent"}
              onClick={() => void act(meetingAction("pick", { agent: k }))}>
              <Face agent={k} size={36} />
              <span className="text-xs font-semibold">{nameOf(k)}{m.facilitator === k ? " ★" : ""}</span>
              <span className="text-[10px] opacity-70 h-3">{observer ? "observer" : ""}{lane?.running ? " answering…" : lane?.queued.length ? ` ${lane.queued.length} waiting` : shrug ? " 🤷 nothing to add" : ""}</span>
            </button>
          );
        })}
      </div>
      {members.some((k) => m.lanes[k]?.queued.length) && (
        <div className="text-xs flex flex-col gap-1" id="meeting-lanes">
          {members.flatMap((k) => (m.lanes[k]?.queued ?? []).map((q) => (
            <div key={`${k}-${q.id}`} className="flex items-center gap-2" data-testid="meeting-queued">
              <span className="opacity-70">Waiting for {nameOf(k)}:</span>
              {editing?.id === q.id
                ? <><input className="input input-bordered input-xs flex-1" value={editing.text} onChange={(e) => setEditing({ id: q.id, text: e.target.value })} />
                  <button type="button" className="btn btn-xs btn-primary" onClick={() => { void act(meetingAction("edit", { id: q.id, text: editing.text })); setEditing(null); }}>Save</button>
                  <button type="button" className="btn btn-xs btn-ghost" onClick={() => setEditing(null)}>Cancel</button></>
                : <><span className="truncate flex-1">{q.text}</span>
                  {q.editable && <button type="button" className="btn btn-xs btn-ghost" title="Correct it before the agent reads it" onClick={() => setEditing({ id: q.id, text: q.text })}>✎</button>}
                  {q.editable && <button type="button" className="btn btn-xs btn-ghost" title="Remove it: as never said" onClick={() => void act(meetingAction("drop", { id: q.id }))}>✕</button>}</>}
            </div>
          )))}
        </div>
      )}
      <div className="overflow-auto border-t border-base-300 pt-2" style={{ maxHeight: "min(55vh, 520px)" }} id="meeting-transcript">
        {!m.lines.length && <div className="text-sm opacity-60 py-4 text-center">{on ? `Speak or type. A line that names nobody goes to ${nameOf(m.talkingTo)}; "everyone" asks all; a name asks that agent.` : "Nothing was said."}</div>}
        {m.lines.map((l) => (
          <div key={l.id} className={`py-1 text-sm ${l.tag ? "opacity-70 italic text-xs" : ""}`} data-testid="meeting-line" data-who={l.who}>
            {l.who !== "note" && <span className="font-semibold mr-1">{nameOf(l.who)}{l.via === "typed" ? " (typed)" : ""}:</span>}
            <span className="whitespace-pre-wrap">{l.text}</span>
            {l.status === "streaming" && !l.text && <span className="loading loading-dots loading-xs ml-1" />}
            {l.status === "error" && <span className="text-error text-xs ml-2">{l.error}</span>}
            {l.tag === "edited" && <span className="text-xs opacity-60 ml-1">(corrected)</span>}
            {m.saying && l.turn === m.saying.turn && l.who === m.saying.agent && <div className="text-xs mt-0.5">🔊 <ReadAlong words={m.saying.words} since={m.saying.since} /></div>}
          </div>
        ))}
        <div ref={end} />
      </div>
      {m.dym && on && (
        <div className="alert alert-info py-2 text-sm" role="dialog" aria-label="Did you mean?" data-testid="meeting-dym">
          <span>{nameOf(m.dym.agent)} heard “{m.dym.heard}”. Did you mean:</span>
          {m.dym.options.map((o) => <button key={o} type="button" className="btn btn-xs" onClick={() => { closeDidYouMean(); void act(sendTyped(`I meant: ${o}`, block())); }}>{o}</button>)}
          <button type="button" className="btn btn-xs btn-ghost" onClick={closeDidYouMean}>Close</button>
        </div>
      )}
      {!on && m.minutes?.state === "writing" && <div className="text-xs opacity-70" id="meeting-minutes-writing"><span className="loading loading-spinner loading-xs mr-1" />{nameOf(m.minutes.writer)} is writing the minutes (the History has them when ready).</div>}
      {(note || call.note || call.error) && <div className="text-xs text-warning" id="meeting-note">{note || call.error || call.note}</div>}
      {on && (
        <div className="relative flex items-end gap-2">
          {slash.sug.length > 0 && <SlashMenu items={slash.sug} at={slash.at} onPick={slash.pick} onHover={slash.setSel} />}
          <div className="relative flex-1">
            <textarea rows={2} className="textarea textarea-bordered textarea-sm w-full resize-none" id="meeting-input" placeholder={`Type to the meeting (/ for commands)…`}
              value={text} onChange={(e) => { setText(e.target.value); slash.changed(); }}
              onKeyDown={(e) => { if (slash.keys(e)) return; if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
            {slash.ghost && <span className="pointer-events-none absolute left-3 top-2 text-sm opacity-40 whitespace-pre"><span className="invisible">{text}</span>{slash.ghost}</span>}
          </div>
          <button type="button" className="btn btn-sm btn-primary" id="meeting-send" disabled={!text.trim()} onClick={send}>Send</button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- the History

type Item = { room: string; kind: "call" | "meeting"; agents: string[]; topic?: string; renamed: boolean; mode: Mode; startedAt: number; endedAt?: number; lastAt: number; messages: number; snippet?: string; minutes: { state: string } | null; todo?: { done: number; total: number } };
const titleOf = (i: { kind: "call" | "meeting"; agents: string[]; topic?: string }) => i.topic || (i.kind === "meeting" ? `Meeting with ${i.agents.map(nameOf).join(", ")}` : `Call with ${nameOf(i.agents[0] ?? "")}`);
const when = (ms: number) => new Date(ms).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

function History({ n, onOpen }: { n: number; onOpen: (room: string) => void }) {
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [data, setData] = useState<{ page: number; pages: number; total: number; items: Item[] } | null>(null);
  const [err, setErr] = useState("");
  const [k, setK] = useState(0);
  const [todo, setTodo] = useState<TodoView | null>(null);
  const openTodo = (room: string) => { void fetchTodo(room).then((l) => { if (l) setTodo(l); else setErr("That todo list is gone."); }); };
  useEffect(() => {
    let on = true;
    const t = setTimeout(() => {
      fetch(`/api/voice-lc/history?page=${page}&q=${encodeURIComponent(q)}`, { cache: "no-store" }).then((r) => r.json().then((j) => ({ ok: r.ok, j })))
        .then(({ ok, j }) => { if (!on) return; if (ok) { setData(j); setErr(""); } else setErr(j.error || "The History could not be read."); }, () => { if (on) setErr("Could not reach the AI Hub."); });
    }, q ? 250 : 0);
    return () => { on = false; clearTimeout(t); };
  }, [page, q, n, k]);
  return (
    <div className="flex flex-col gap-2" id="meetings-history">
      <div className="flex items-center gap-2">
        <h3 className="font-semibold">History</h3>
        <span className="text-xs opacity-60">{data ? `${data.total} call(s) and meeting(s)` : ""}</span>
        <input className="input input-bordered input-xs ml-auto w-48" id="meetings-history-search" placeholder="Search the transcripts" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
      </div>
      {err && <div className="text-xs text-error">{err}</div>}
      {data && !data.items.length && <div className="text-sm opacity-60">{q ? "Nothing found." : "No calls or meetings yet."}</div>}
      {data?.items.map((i) => (
        <div key={i.room} role="button" tabIndex={0} className="flex items-center gap-3 p-2 rounded-box border border-base-300 hover:bg-base-200 cursor-pointer" data-testid="history-row" data-room={i.room}
          onClick={() => onOpen(i.room)} onKeyDown={(e) => { if (e.key === "Enter") onOpen(i.room); }}>
          <span>{i.kind === "meeting" ? "👥" : "📞"}</span>
          <div className="flex -space-x-1">{i.agents.slice(0, 4).map((a) => <Face key={a} agent={a} size={20} />)}</div>
          <div className="flex-1 min-w-0">
            <div className="text-sm font-semibold truncate"><HistoryTitle room={i.room} title={titleOf(i)} onSaved={() => setK((x) => x + 1)} onError={setErr} /></div>
            <div className="text-xs opacity-60 truncate">{when(i.startedAt)} · {i.messages} line(s){i.endedAt ? "" : " · on, or not ended"}{i.minutes?.state === "ok" ? " · minutes" : ""}{i.snippet ? ` · “${i.snippet}”` : ""}</div>
          </div>
          {i.todo && <TodoChip count={i.todo} testid="history-todo" onOpen={(e) => { e.stopPropagation(); openTodo(i.room); }} />}
        </div>
      ))}
      {todo && <TodoListModal list={todo} nameOf={nameOf} onClose={() => setTodo(null)} />}
      {data && data.pages > 1 && (
        <div className="join self-center">
          <button type="button" className="btn btn-xs join-item" disabled={page <= 1} onClick={() => setPage(page - 1)}>‹</button>
          <span className="btn btn-xs join-item btn-disabled">{data.page} / {data.pages}</span>
          <button type="button" className="btn btn-xs join-item" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>›</button>
        </div>
      )}
    </div>
  );
}

type Described = { room: string; kind: "call" | "meeting"; agents: string[]; observers: string[]; facilitator?: string; topic?: string; mode: Mode; startedAt: number; endedAt?: number; lines: { who: string; text: string; ts: number; edited?: boolean; tag?: string }[]; minutes: { state: string } | null; live?: boolean };

/** One call or meeting of the History: its transcript, its minutes, Continue and Delete. */
function Details({ room, onClose, onChanged }: { room: string; onClose: () => void; onChanged: () => void }) {
  const [d, setD] = useState<Described | null>(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<"transcript" | "minutes">("transcript");
  const [ask, setAsk] = useState<"continue" | "delete" | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let on = true;
    fetch(`/api/voice-lc/history?room=${encodeURIComponent(room)}`, { cache: "no-store" }).then((r) => r.json().then((j) => ({ ok: r.ok, j })))
      .then(({ ok, j }) => { if (on) { if (ok) setD(j.item); else setErr(j.error || "Not found."); } }, () => { if (on) setErr("Could not reach the AI Hub."); });
    return () => { on = false; };
  }, [room]);
  const goOn = async () => {
    if (!d) return;
    setBusy(true);
    const ok = await continueRoom(d.room, d.kind, d.agents[0] ?? "", block());
    setBusy(false);
    if (ok) { onChanged(); onClose(); } else setErr(currentCall()?.error || "It could not go on.");
  };
  const remove = async () => {
    setBusy(true);
    const r = await fetch(`/api/voice-lc/history?room=${encodeURIComponent(room)}`, { method: "DELETE" }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (r?.ok) { onChanged(); onClose(); } else setErr(j.error || "Not deleted.");
  };
  const said = d?.lines.filter((l) => l.tag !== "continued").length ?? 0;
  return (
    <Modal testId="history-details" wide busy={busy} onClose={onClose} title={d ? <span className="truncate">{d.kind === "meeting" ? "👥" : "📞"} {titleOf(d)}</span> : "History"}
      footer={d && <>
        {ask === "continue" ? <Sure text={d.kind === "meeting" ? "Continue this meeting now?" : "Continue this call now?"} onYes={() => { setAsk(null); void goOn(); }} onNo={() => setAsk(null)} />
          : ask === "delete" ? <Sure text="Delete it for good (its transcript, minutes, pad and todo list)?" onYes={() => { setAsk(null); void remove(); }} onNo={() => setAsk(null)} />
          : <>
            <button type="button" className="btn btn-sm btn-ghost text-error" id="history-delete" disabled={busy || d.live} onClick={() => setAsk("delete")}>Delete</button>
            <button type="button" className="btn btn-sm btn-primary" id="history-continue" disabled={busy || d.live} title={d.live ? "It is on now" : "The same call or meeting again; the agents get a recap"} onClick={() => setAsk("continue")}>Continue</button>
          </>}
      </>}>
      {err && <div className="text-error text-xs mb-2">{err}</div>}
      {!d ? (!err && <span className="loading loading-spinner loading-sm" />) : (
        <>
          <div className="text-xs opacity-70 mb-2">{when(d.startedAt)}{d.endedAt ? ` – ${when(d.endedAt)}` : ""} · {d.mode === "text" ? "text" : "voice"} · {d.agents.map((a) => nameOf(a) + (a === d.facilitator ? " (facilitator)" : "") + (d.observers.includes(a) ? " (observer)" : "")).join(", ")}</div>
          {d.kind === "meeting" && (
            <div className="join mb-2">
              <button type="button" className={`btn btn-xs join-item ${tab === "transcript" ? "btn-active" : ""}`} id="history-tab-transcript" onClick={() => setTab("transcript")}>Transcript</button>
              <button type="button" className={`btn btn-xs join-item ${tab === "minutes" ? "btn-active" : ""}`} id="history-tab-minutes" onClick={() => setTab("minutes")}>Minutes of Meeting</button>
            </div>
          )}
          {tab === "minutes" && d.kind === "meeting" ? <MinutesTab key={d.room} room={d.room} empty={!said} nameOf={nameOf} /> : (
            <div className="flex flex-col gap-1" id="history-transcript">
              {d.lines.map((l, i) => (
                <div key={i} className={`text-sm ${l.tag ? "text-xs italic opacity-70" : ""}`}>
                  {l.tag === "continued" ? <div className="divider text-xs my-1">Continued {when(l.ts)}</div> : <><span className="font-semibold mr-1">{nameOf(l.who)}:</span><span className="whitespace-pre-wrap">{l.text}</span>{l.edited && <span className="text-xs opacity-60 ml-1">(corrected)</span>}</>}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
