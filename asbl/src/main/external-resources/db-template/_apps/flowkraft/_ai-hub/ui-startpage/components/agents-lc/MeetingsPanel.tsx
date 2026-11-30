"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CHAT_AGENTS } from "@/lib/chat/agents";
import { currentLooking } from "@/lib/hub-window/lookingAt";
import { cancelMeeting, clearCall, closeDidYouMean, continueRoom, currentCall, endCall, meetingAction, sendCommand, sendTyped, setCallMode, setMeetingEffort, setMuted, setSpeakLang, setTodoOpen, startCall, startMeeting, stopTalking, useCall, type CallState, type MeetingView, type Mode } from "@/lib/voice/callStore";
import { SPEAK_LANGS, type SpeakLang } from "@/lib/voice/speakLang";
import { openPrompts, usePromptsContext, withPrompt } from "@/lib/prompts/promptsOpener";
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
import { FeedbackBar, lookOf, useFeedback } from "@/components/feedback/Feedback";

/*
 * The Meetings tab of the Agents page: New call (who: one agent is a call, two to four a meeting; a topic if wanted; for a meeting a facilitator if
 * wanted; voice, or text from the start) and History. While a call or meeting is on, it shows instead; once it ends, the History.
 *  - A call with one agent, voice or typed, on its lifelong conversation (the same one as its chat box). A card's Talk (or /agents?talk=<agent>)
 *    opens this tab and starts it.
 *  - A meeting, in two columns: the transcript (Larger: in a big window) and the box; the controls (Mute, Voice/Text, Stop, End meeting,
 *    Cancel meeting: nothing kept), I speak, and a card per agent (its role, Prompts, model and thinking level in this meeting only, what it
 *    does now; a click on
 *    its face: the next line that names nobody goes to that agent), each agent's waiting lines (a line nobody has read yet can be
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

export function MeetingsPanel({ cards, talk, open, pad }: { cards: CardView[]; talk: { agent: string; n: number } | null; open: { room: string; n: number } | null; pad: boolean }) {
  const call = useCall();
  const [tab, setTab] = useState<"new" | "history">("new");
  const [historyN, setHistoryN] = useState(0);
  const [details, setDetails] = useState<string | null>(null);
  const [openSeen, setOpenSeen] = useState(open?.n);
  if (open && open.n !== openSeen) { setOpenSeen(open.n); if (open.room !== "on") { setDetails(open.room); setTab("history"); } }
  useEffect(() => { if (talk) void startCall(talk.agent, block()); }, [talk]);
  // a call or meeting that ended: the History, with it on top
  const status = call?.status;
  const [statusSeen, setStatusSeen] = useState(status);
  if (status !== statusSeen) { setStatusSeen(status); if (status === "ended") { setHistoryN((n) => n + 1); setTab("history"); } }

  return (
    <div className="flex flex-col gap-4" id="meetings-panel">
      {call?.kind === "meeting" && call.meeting ? <MeetingView call={call} m={call.meeting} pad={pad} />
        : call?.kind === "meeting" && call.status !== "ended" ? <div className="flex items-center gap-2 text-sm py-6"><span className="loading loading-spinner loading-sm" />The meeting is starting…</div>
        : call?.kind === "call" ? (
          <>
            {pad && call.status !== "ended" && <PadBar room={call.room} padAt={call.padAt ?? 0} />}
            <div className="flex flex-col" style={{ height: "min(70vh, 640px)" }}><ChatPanel key={call.agent} agent={call.agent} block={block} inline /></div>
          </>
        ) : (
          <>
            <div role="tablist" aria-label="New call or History" className="tabs tabs-bordered self-start">
              <button type="button" role="tab" id="meetings-tab-new" aria-selected={tab === "new"} className={`tab ${tab === "new" ? "tab-active" : ""}`} onClick={() => setTab("new")}>New call</button>
              <button type="button" role="tab" id="meetings-tab-history" aria-selected={tab === "history"} className={`tab ${tab === "history" ? "tab-active" : ""}`} onClick={() => setTab("history")}>History</button>
            </div>
            {tab === "new" ? <NewCall cards={cards} /> : <History n={historyN} onOpen={setDetails} />}
          </>
        )}
      {details && <Details room={details} onClose={() => setDetails(null)} onChanged={() => setHistoryN((n) => n + 1)} />}
    </div>
  );
}

// ---------------------------------------------------------------- New call: who (one agent a call, two to four a meeting), the topic, the facilitator, text from the start

function NewCall({ cards }: { cards: CardView[] }) {
  const [picked, setPicked] = useState<string[]>(["athena"]); // Athena picked to start with: Start the call works at once
  const [topic, setTopic] = useState("Today’s tasks and priorities"); // a default to change or clear
  const [facilitator, setFacilitator] = useState("");
  const [text, setText] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const toggle = (k: string) => setPicked((p) => (p.includes(k) ? p.filter((x) => x !== k) : p.length >= 4 ? p : [...p, k]));
  const meeting = picked.length > 1;
  const fac = picked.includes(facilitator) ? facilitator : "";
  const start = async () => {
    setBusy(true); setErr("");
    const mode: Mode = text ? "text" : "voice";
    const done = meeting
      ? await startMeeting({ agents: picked, topic: topic.trim() || undefined, facilitator: fac || undefined, mode }, block())
      : await startCall(picked[0], block(), mode, topic.trim() || undefined);
    setBusy(false);
    if (!done) setErr(currentCall()?.error || (meeting ? "The meeting did not start." : "The call did not start."));
  };
  return (
    <div className="flex flex-col gap-4" id="meetings-new-call">
      <div>
        <div className="font-medium">Who do you want to talk to? <span className="text-sm font-normal text-base-content/60">One agent is a call, two to four are a meeting.</span></div>
        <div className="flex flex-wrap gap-2 mt-2" role="group" aria-label="Agents">
          {cards.map((c) => {
            const on = picked.includes(c.key);
            return (
              <button key={c.key} type="button" id={`meetings-pick-${c.key}`} aria-pressed={on} disabled={!on && picked.length >= 4} title={c.description} onClick={() => toggle(c.key)}
                className={`btn rounded-full gap-2 pl-1 ${on ? "btn-primary" : "btn-outline border-base-300"}`}>
                <Face agent={c.key} size={32} />{c.name}{on && meeting ? ` · ${picked.indexOf(c.key) + 1}` : ""}
              </button>
            );
          })}
        </div>
      </div>
      {picked.length > 0 && (
        <div className="flex flex-col gap-4 max-w-2xl">
          <label className="form-control"><span className="label-text text-sm">Topic (optional)</span>
            <input className="input input-bordered w-full" id="meetings-topic" maxLength={200} value={topic} onChange={(e) => setTopic(e.target.value)} placeholder={meeting ? "What is the meeting about?" : "What is the call about?"} /></label>
          {meeting && <label className="form-control self-start"><span className="label-text text-sm">Facilitator (optional: chairs it for you)</span>
            <select className="select select-bordered select-sm" id="meetings-facilitator" value={fac} onChange={(e) => setFacilitator(e.target.value)}>
              <option value="">None: you chair it</option>{picked.map((k) => <option key={k} value={k}>{nameOf(k)}</option>)}
            </select></label>}
        </div>
      )}
      <label className="flex items-center gap-2 cursor-pointer text-sm">
        <input type="checkbox" className="checkbox checkbox-sm" id="meetings-text-start" checked={text} onChange={(e) => setText(e.target.checked)} />
        Start in text mode instead (a {meeting ? "meeting" : "call"} starts in voice mode; you can talk or type at any time, and switch with one click)
      </label>
      <div className="flex items-center gap-3">
        <button type="button" className="btn btn-primary" id="meetings-start" disabled={!picked.length || busy} onClick={() => void start()}>
          {busy && <span className="loading loading-spinner loading-xs" />}{meeting ? "Start the meeting" : "Start the call"}
        </button>
        <span className="text-sm" aria-live="polite">{err ? <span className="text-error">{err}</span> : <span className="text-base-content/60">Not in a call</span>}</span>
      </div>
    </div>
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

/** What each agent does: under its name on its meeting card. */
const ROLE: Record<string, string> = { athena: "DataPallas and data modelling", hephaestus: "Backend apps and jobs", hermes: "Grails UI apps", apollo: "Next.js UI apps", mnemosyne: "Data tutor" };
type ModelOf = { model: string | null; set: string | null; levels: string[] };
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);

/** The members' models and saved thinking levels (GET /api/agents-lc/thinking). */
function useModels(keys: string[]) {
  const [models, setModels] = useState<Record<string, ModelOf>>({});
  const list = keys.join(",");
  useEffect(() => {
    let on = true;
    fetch(`/api/agents-lc/thinking?agents=${encodeURIComponent(list)}`, { cache: "no-store" }).then((r) => r.json())
      .then((j) => { if (on && j?.agents) setModels(j.agents); }, () => {});
    return () => { on = false; };
  }, [list]);
  return models;
}

/** A member's card: face, name, role, (current), Prompts, its model and thinking level (this meeting only: outlined when it differs from
 * the saved one), and what it does now. A click on the face: the next line that names nobody goes to it. */
function MemberCard({ k, m, on, info, level, onPick, onLevel }: { k: string; m: MeetingView; on: boolean; info?: ModelOf; level?: string; onPick: () => void; onLevel: (level: string) => void }) {
  const lane = m.lanes[k], current = m.talkingTo === k, saying = m.saying?.agent === k;
  const doing = saying ? "speaking" : lane?.running ? "answering…" : lane?.queued.length ? `${lane.queued.length} waiting` : k in m.passed ? "🤷 nothing to add" : "idle";
  const model = info?.model ? info.model.slice(info.model.indexOf("/") + 1) : null;
  const now = level ?? info?.set ?? null, changed = !!info && now !== info.set;
  return (
    <div id={`meeting-tile-${k}`} data-current={current}
      className={`flex gap-3 items-start p-2 rounded-box border ${current ? "border-primary bg-primary/10" : "border-base-300"} ${m.picked === k ? "ring-2 ring-secondary" : ""} ${saying ? "shadow-lg" : ""}`}>
      <button type="button" className="shrink-0 rounded-full" disabled={!on} aria-label={`Speak with ${nameOf(k)}`}
        title={current ? "You speak with this agent: a line that names nobody goes to it" : "Click: your next line that names nobody goes to this agent"} onClick={onPick}>
        <Face agent={k} size={56} />
      </button>
      <div className="flex flex-col gap-0.5 min-w-0 flex-1 text-xs">
        <div className="text-sm">
          <span className="font-semibold">{nameOf(k)}</span>{m.facilitator === k ? " ★" : ""}
          {current && <span className="opacity-70"> (current)</span>}{m.observers.includes(k) && <span className="opacity-70"> observer</span>}
        </div>
        {ROLE[k] && <div className="opacity-70 truncate">{ROLE[k]}</div>}
        <div className="flex items-center gap-2 min-w-0">
          <button type="button" className="link link-primary shrink-0" data-testid={`meeting-prompts-${k}`} title={`${nameOf(k)}'s prompts (Insert puts one into the box)`} onClick={() => openPrompts(k)}>Prompts</button>
          {model && <span className="opacity-70 truncate" title={info?.model ?? ""}>{model}</span>}
        </div>
        {!!info?.levels.length && (
          <select className={`select select-bordered select-xs w-full max-w-[12rem] ${changed ? "select-warning" : ""}`} data-testid={`meeting-thinking-${k}`} value={now ?? ""} disabled={!on}
            aria-label={`${nameOf(k)}'s thinking effort in this meeting`}
            title={changed ? `${nameOf(k)} thinks at ${cap(now ?? "")} in this meeting only; after it, at the saved ${cap(info.set ?? "default")} again` : `${nameOf(k)}'s saved thinking effort: another one here is for this meeting only`}
            onChange={(e) => onLevel(e.target.value)}>
            {!now && <option value="">Thinking: default</option>}
            {info.levels.map((l) => <option key={l} value={l}>Thinking: {cap(l)}</option>)}
          </select>
        )}
        <div className="opacity-70" data-testid={`meeting-doing-${k}`}>{doing}</div>
      </div>
    </div>
  );
}

function MeetingView({ call, m, pad }: { call: CallState; m: MeetingView; pad: boolean }) {
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [editing, setEditing] = useState<{ id: number; text: string } | null>(null);
  const [asking, setAsking] = useState(false); // Cancel meeting pressed: "Sure? Yes No" in its place
  const [big, setBig] = useState(false); // the transcript in a big window
  const on = call.status !== "ended";
  const members = [...m.participants, ...m.observers];
  const models = useModels(members);
  const fb = useFeedback(on ? `room:${m.room}` : null); // the lines' reactions and WhisperJunk marks
  const commands = useMemo(() => commandsOf(true, !!m.firstWritesPlans), [m.firstWritesPlans]);
  const slash = useSlashBox(text, setText, commands);
  const box = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const last = m.lines[m.lines.length - 1];
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [m.lines.length, last?.text]);
  // the Prompts window (a card's Prompts, Alt+P) opens on the agent spoken with; Insert puts a prompt into the box
  usePromptsContext({ agent: on ? m.talkingTo : undefined, insert: on ? (t) => { setText((x) => withPrompt(x, t)); setTimeout(() => box.current?.focus(), 0); } : undefined });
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
    else if (c.command.name === "/todolist" || c.command.name === "/plan-write") void act(sendCommand(t, block()));
    else if (c.command.name === "/stop") stopTalking();
    else if (c.command.name === "/end") void endCall();
  };
  const lines = (
    <>
      {!m.lines.length && <div className="text-sm opacity-60 py-4 text-center">{on ? `Speak or type. A line that names nobody goes to ${nameOf(m.talkingTo)}; "everyone" asks all; a name asks that agent.` : "Nothing was said."}</div>}
      {m.lines.map((l) => (
        <div key={l.id} className={`py-1 text-sm ${l.tag ? "opacity-70 italic text-xs" : ""}`} data-testid="meeting-line" data-who={l.who}>
          {l.who !== "note" && <span className="font-semibold mr-1">{nameOf(l.who)}{l.via === "typed" ? " (typed)" : ""}:</span>}
          <span className={`whitespace-pre-wrap ${l.who === "you" && lookOf(fb, l.text).junk ? "opacity-55 line-through" : ""}`}>{l.text}</span>
          {l.status === "streaming" && !l.text && <span className="loading loading-dots loading-xs ml-1" />}
          {l.status === "error" && <span className="text-error text-xs ml-2">{l.error}</span>}
          {l.tag === "edited" && <span className="text-xs opacity-60 ml-1">(corrected)</span>}
          {on && (!l.tag || l.tag === "edited") && l.who !== "note" && !!l.text.trim() && (l.who === "you" || l.status === "done") && (
            <FeedbackBar scope={`room:${m.room}`} members={members} nameOf={nameOf} text={l.text} who={l.who === "you" ? "user" : l.who} whisper={l.via === "spoken"} testId="meeting-feedback"
              onEditLine={l.who === "you" ? (to) => meetingAction("edit-line", { from: l.text, to }) : undefined} />
          )}
          {m.saying && l.turn === m.saying.turn && l.who === m.saying.agent && <div className="text-xs mt-0.5">🔊 <ReadAlong words={m.saying.words} since={m.saying.since} /></div>}
        </div>
      ))}
    </>
  );
  return (
    <div className="flex flex-col gap-3 border border-base-300 rounded-box p-3" id="meeting-live" data-room={m.room}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="font-semibold text-lg truncate" id="meeting-title">{m.title}</div>
        <span className={`badge badge-sm ${on ? "badge-success" : "badge-ghost"}`}>{call.status === "connecting" ? "connecting" : on ? "on" : "over"}</span>
        {on && <span className="text-xs opacity-70" id="meeting-mode">{call.mode} mode</span>}
        <span className="flex-1" />
        {call.todo && <StickyNote list={call.todo} onOpen={() => setTodoOpen(true)} />}
        {call.todo && <TodoChip count={call.todo} testid="meeting-todo" onOpen={() => setTodoOpen(true)} />}
        {!on && <button type="button" className="btn btn-xs btn-outline" id="meeting-close" title="Back to New call and the History" onClick={clearCall}>Close</button>}
      </div>
      <div className="text-xs opacity-70 -mt-2" id="meeting-chair">{m.facilitator ? `${nameOf(m.facilitator)} chairs the meeting` : "You chair the meeting"}</div>
      {pad && on && <PadBar room={m.room} padAt={call.padAt ?? 0} />}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex flex-col gap-2 min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="font-semibold text-sm">Transcript</h3>
            <span className="flex-1" />
            <button type="button" className="btn btn-ghost btn-xs" id="meeting-transcript-big" title="The transcript in a big window" onClick={() => setBig(true)}>⤢ Larger</button>
          </div>
          <div className="overflow-auto border border-base-300 rounded-box px-3 py-2" style={{ height: "min(55vh, 520px)" }} id="meeting-transcript">
            {lines}
            <div ref={end} />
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
                <textarea ref={box} rows={2} className="textarea textarea-bordered textarea-sm w-full resize-none" id="meeting-input"
                  placeholder={call.mode === "voice" ? "Or type here (/ for commands)…" : "Type to the meeting (/ for commands)…"}
                  value={text} onChange={(e) => { setText(e.target.value); slash.changed(); }}
                  onKeyDown={(e) => { if (slash.keys(e)) return; if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
                {slash.ghost && <span className="pointer-events-none absolute left-3 top-2 text-sm opacity-40 whitespace-pre"><span className="invisible">{text}</span>{slash.ghost}</span>}
              </div>
              <button type="button" className="btn btn-sm btn-primary" id="meeting-send" disabled={!text.trim()} onClick={send}>Send</button>
            </div>
          )}
        </div>
        <div className="flex flex-col gap-3 min-w-0">
          {on && (
            <div className="flex flex-wrap items-center gap-2" id="meeting-controls">
              {call.mode === "voice" && (
                <button type="button" id="meeting-mute" aria-pressed={!!call.muted} className={`btn btn-sm ${call.muted ? "btn-warning" : "btn-outline"}`}
                  title={call.muted ? "The microphone is off: click to speak again" : "The microphone off: the agents hear nothing until it is on again"}
                  onClick={() => void setMuted(!call.muted)}>{call.muted ? "🔇 Unmute" : "🎙 Mute"}</button>
              )}
              <div className="join">{(["voice", "text"] as Mode[]).map((x) => <button key={x} type="button" id={`meeting-live-mode-${x}`} className={`btn btn-sm join-item ${call.mode === x ? "btn-active" : ""}`} onClick={() => void setCallMode(x)}>{x === "voice" ? "Voice" : "Text"}</button>)}</div>
              <button type="button" className="btn btn-sm btn-outline" id="meeting-stop" title="Nobody talks any more (the lines nobody has read yet are gone)" onClick={stopTalking}>■ Stop</button>
              <button type="button" className="btn btn-sm btn-error" id="meeting-end" title="Ends the meeting: its minutes are written" onClick={() => void endCall()}>End meeting</button>
              {!call.continued && (asking
                ? <Sure text="Cancel it? Nothing of it is kept." onYes={() => { setAsking(false); void act(cancelMeeting()); }} onNo={() => setAsking(false)} />
                : <button type="button" className="btn btn-sm btn-outline btn-error" id="meeting-cancel" title="Ends the meeting and keeps nothing of it: no minutes, no History" onClick={() => setAsking(true)}>Cancel meeting</button>)}
            </div>
          )}
          {on && call.mode === "voice" && (
            <label className="flex items-center gap-2 text-xs">
              <span className="opacity-70">I speak</span>
              <select id="meeting-speak-lang" className="select select-bordered select-xs" value={call.lang ?? "en"} title="The language you speak: the speech to text writes your words in it"
                onChange={(e) => void act(setSpeakLang(e.target.value as SpeakLang))}>
                {Object.entries(SPEAK_LANGS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
          )}
          <div className="flex flex-col gap-2" id="meeting-tiles">
            {members.map((k) => <MemberCard key={k} k={k} m={m} on={on} info={models[k]} level={call.efforts?.[k]} onPick={() => void act(meetingAction("pick", { agent: k }))} onLevel={(l) => void act(setMeetingEffort(k, l))} />)}
          </div>
        </div>
      </div>
      {big && (
        <Modal title={`Transcript: ${m.title}`} wide onClose={() => setBig(false)} testId="meeting-transcript-window">
          <div className="overflow-auto" style={{ maxHeight: "75vh" }}>{lines}</div>
        </Modal>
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
