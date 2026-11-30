import { useSyncExternalStore } from "react";
import type { SpeakLang } from "./speakLang";
import { addCallLine, dropCallLine, patchCallLine } from "../hub-window/chatSessions";
import { guessMs, planWords, type TimedWord } from "./karaoke";
import { partJoiner } from "./parts";
import type { TodoView } from "../../src/services/voice/todo";

/*
 * The page's side of a call (one at a time): the LiveKit room (livekit-client, loaded when a call starts), the microphone, the agent's voice
 * played, and the call's messages (topic "voice-ui": from the hub's call brain and from the voice worker) turned into the lines of the
 * agent's chat box (chatSessions.ts), so the box shows the call as it goes: what the user said, what they typed, the answers. A line typed
 * in the box while the call is on goes to the call (sendTyped), in the same queue as the spoken ones. The pose (listening, thinking,
 * speaking) is the avatar's.
 *
 * A meeting (two to four agents, the Meetings tab) uses the same room and messages: its lines are not the chat box's but the meeting's own
 * (`meeting`: who is in it, their lanes, the transcript, the "Did you mean?", the minutes being written, the line being said word by word).
 * A call that becomes a meeting (InviteToMeeting, /invite) goes on in the same room as that meeting.
 * Its todo list (/todolist, src/services/voice/todo.ts), once the user made one: `todo`, sent again as it changes; `todoOpen`, its window.
 */
export type Mode = "voice" | "text";
export type Pose = "connecting" | "listening" | "hearing" | "thinking" | "speaking";
export type MeetingLine = {
  id: string; who: string; text: string; status?: "streaming" | "done" | "error"; error?: string; turn?: number; via?: "spoken" | "typed";
  tag?: "autocorrect" | "did-you-mean" | "notice" | "joined" | "left" | "edited";
};
export type Lane = { running: boolean; queued: { id: number; text: string; editable: boolean }[] };
/** The sentence an agent is saying now: its words timed (a guess from its length), from `since`. */
export type Saying = { agent: string; turn: number; sentence: string; words: TimedWord[]; since: number };
export type MeetingView = {
  room: string; participants: string[]; observers: string[]; facilitator?: string; topic?: string; title: string; mode: Mode;
  talkingTo: string; picked: string | null; startedAt: number;
  /** The first agent has the plan-writing skill: the box offers /plan-write. */
  firstWritesPlans?: boolean;
  lanes: Record<string, Lane>; queue: string[]; lines: MeetingLine[]; turns: Record<string, string>;
  passed: Record<string, number>; dym: { agent: string; heard: string; options: string[] } | null;
  minutes: { state: "writing" | "ok" | "failed"; writer: string } | null; saying: Saying | null;
};
export type CallState = { agent: string; room: string; status: "connecting" | "on" | "ended"; mode: Mode; pose: Pose; note: string; error?: string; kind: "call" | "meeting"; meeting?: MeetingView;
  /** When the sensitive-data pad last changed (0: not yet): the page fetches it again. */
  padAt?: number;
  /** The todo list of the call or meeting (none until the user types /todolist); `todoOpen`: its window is shown (☑ d/t, Alt+3). */
  todo?: TodoView; todoOpen?: boolean;
  /** The microphone off in voice mode (Mute); `lang`: the language the user speaks (I speak); `continued`: from the History (no Cancel). */
  muted?: boolean; lang?: SpeakLang; continued?: boolean };

type LkRoom = {
  connect: (url: string, token: string) => Promise<void>; disconnect: () => Promise<void>;
  on: (e: string, f: (...a: never[]) => void) => unknown;
  localParticipant: { setMicrophoneEnabled: (on: boolean) => Promise<unknown>; isSpeaking: boolean };
};

let state: CallState | null = null;
let room: LkRoom | null = null;
let audios: HTMLMediaElement[] = [];
let agentSpeaking = false, thinking = 0, hearing = false;
const turnLine = new Map<number, { id: string; text: string }>();
let mSeq = 0;
/** The sentences sent to the worker to say, in order (the page hears the hub's voice-ctl too): the first not played yet is being said. */
let toSay: { id: number; turn: number; agent: string; text: string }[] = [];
const subs = new Set<() => void>();
const set = (p: Partial<CallState> | null) => { state = p === null ? null : state ? { ...state, ...p } : null; subs.forEach((f) => f()); };
const poseNow = (): Pose => (state?.status === "connecting" ? "connecting" : agentSpeaking ? "speaking" : thinking > 0 ? "thinking" : hearing ? "hearing" : "listening");
const repose = () => { if (state && state.pose !== poseNow()) set({ pose: poseNow() }); };

export const currentCall = () => state;
export const subscribeCall = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const useCall = () => useSyncExternalStore(subscribeCall, currentCall, () => null);
export const callOn = (agent?: string) => !!state && state.status !== "ended" && state.kind === "call" && (!agent || state.agent === agent);
export const meetingOn = () => !!state && state.status !== "ended" && state.kind === "meeting";

const post = (body: Record<string, unknown>) =>
  fetch("/api/voice/room", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    .then(async (r) => (r.ok ? null : ((await r.json().catch(() => ({}))).error as string) || `the AI Hub answered ${r.status}`))
    .catch(() => "Could not reach the AI Hub.");

const nextId = () => `m${++mSeq}`;
const setMeeting = (p: Partial<MeetingView>) => { if (state?.meeting) set({ meeting: { ...state.meeting, ...p } }); };
const addLine = (l: Omit<MeetingLine, "id">) => { const id = nextId(); if (state?.meeting) setMeeting({ lines: [...state.meeting.lines, { id, ...l }] }); return id; };
const patchLine = (id: string, p: Partial<MeetingLine>) => { if (state?.meeting) setMeeting({ lines: state.meeting.lines.map((l) => (l.id === id ? { ...l, ...p } : l)) }); };
const strs = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);

/** The meeting's state from the hub ({ t: "meeting" }, the token route's `meeting`), the view kept. */
function meetingFrom(m: Record<string, unknown>, before?: MeetingView): MeetingView {
  return {
    lanes: {}, queue: [], lines: [], turns: {}, passed: {}, dym: null, minutes: null, saying: null, ...before,
    room: String(m.room ?? before?.room ?? ""), participants: strs(m.participants), observers: strs(m.observers),
    ...(typeof m.facilitator === "string" ? { facilitator: m.facilitator } : { facilitator: undefined }), ...(typeof m.topic === "string" ? { topic: m.topic } : { topic: undefined }),
    title: String(m.title ?? ""), mode: m.mode === "text" ? "text" : "voice", talkingTo: String(m.talkingTo ?? ""), picked: typeof m.picked === "string" ? m.picked : null,
    startedAt: Number(m.startedAt ?? Date.now()), firstWritesPlans: m.firstWritesPlans === true,
  };
}

/** What is being said now: the first sentence sent and not played, timed from when its agent's voice is heard. */
function sayingNow() {
  const head = toSay[0], cur = state?.meeting?.saying;
  if (!head || !agentSpeaking) { if (cur && !head) setMeeting({ saying: null }); return; }
  if (cur && cur.turn === head.turn && cur.sentence === head.text) return;
  setMeeting({ saying: { agent: head.agent, turn: head.turn, sentence: head.text, words: planWords(head.text, guessMs(head.text)), since: Date.now() } });
}

/** The todo list as the room sends it ({ t: "todo", list, open? }: `open`, /todolist without words, shows it). */
function todoFrom(m: Record<string, unknown>) {
  const list = m.list as TodoView | undefined;
  if (list && Array.isArray(list.items)) set({ todo: list, ...(m.open ? { todoOpen: true } : {}) });
}

/** One message of a meeting. Exported for the tests. */
export function onMeetingMessage(m: Record<string, unknown>) {
  const v = state?.meeting;
  if (!v) return;
  const agent = String(m.agent ?? "");
  switch (m.t) {
    case "meeting": set({ meeting: meetingFrom(m, v), mode: m.mode === "text" ? "text" : "voice" }); break;
    case "user": addLine({ who: "you", text: String(m.text ?? ""), via: "spoken" }); break;
    case "thinking": thinking++; setMeeting({ turns: { ...v.turns, [String(m.turn)]: addLine({ who: agent, text: "", status: "streaming", turn: Number(m.turn) }) } }); break;
    case "reply": {
      const id = v.turns[String(m.turn)], l = v.lines.find((x) => x.id === id);
      if (l) patchLine(l.id, { text: l.text + String(m.delta ?? "") });
      break;
    }
    case "reply-end": {
      thinking = Math.max(0, thinking - 1);
      const id = v.turns[String(m.turn)], l = v.lines.find((x) => x.id === id);
      const turns = { ...v.turns }; delete turns[String(m.turn)];
      setMeeting({ turns });
      if (!l) break;
      if (m.silent) setMeeting({ lines: state!.meeting!.lines.filter((x) => x.id !== l.id) });
      else patchLine(l.id, m.failed ? { status: "error", error: String(m.failed) } : { status: "done" });
      break;
    }
    case "lanes": setMeeting({ lanes: (m.lanes ?? {}) as Record<string, Lane> }); break;
    case "queue": setMeeting({ queue: strs(m.order) }); break;
    case "passed": {
      // the tile shrugs for 4 s: the agent let the line pass
      const at = Date.now();
      setMeeting({ passed: { ...v.passed, [agent]: at } });
      setTimeout(() => {
        const p = state?.meeting?.passed;
        if (p?.[agent] === at) { const rest = { ...p }; delete rest[agent]; setMeeting({ passed: rest }); }
      }, 4000);
      break;
    }
    case "switch": setMeeting({ talkingTo: agent }); break;
    case "next-pick": setMeeting({ picked: typeof m.agent === "string" ? m.agent : null }); break;
    case "joined": addLine({ who: agent, text: "joined the meeting", tag: "joined" }); break;
    case "left": addLine({ who: agent, text: "left the meeting", tag: "left" }); break;
    case "join-full": addLine({ who: "note", text: "A meeting can have at most four agents.", tag: "notice" }); break;
    case "line-edited": setMeeting({ lines: v.lines.map((l) => (l.who === "you" && l.text === String(m.from) ? { ...l, text: String(m.to), tag: "edited" } : l)) }); break;
    case "line-gone": { const at = [...v.lines].reverse().find((l) => l.who === "you" && l.text === String(m.text)); if (at) setMeeting({ lines: v.lines.filter((l) => l !== at) }); break; }
    case "autocorrect": addLine({ who: agent, text: `Understood as: ${String(m.phrase ?? "")}`, tag: "autocorrect" }); break;
    case "did-you-mean": setMeeting({ dym: { agent, heard: String(m.heard ?? ""), options: strs(m.options).slice(0, 2) } }); addLine({ who: agent, text: `Did you mean “${strs(m.options)[0]}” or “${strs(m.options)[1]}”? (heard: “${String(m.heard ?? "")}”)`, tag: "did-you-mean" }); break;
    case "minutes": setMeeting({ minutes: { state: m.state === "ok" ? "ok" : m.state === "failed" ? "failed" : "writing", writer: String(m.writer ?? "") } }); break;
    case "sensitive": set({ padAt: Number(m.at ?? Date.now()) }); break;
    case "todo": todoFrom(m); break;
    case "played": toSay = toSay.filter((x) => x.id !== Number(m.id)); sayingNow(); break;
    case "cut": toSay = toSay.filter((x) => x.turn > Number(m.upTo)); sayingNow(); break;
    case "notice": addLine({ who: "note", text: String(m.text ?? ""), tag: "notice" }); break;
    case "stt": hearing = m.on === true; break;
    case "mode": if (m.mode === "voice" || m.mode === "text") { set({ mode: m.mode }); setMeeting({ mode: m.mode }); } break;
    case "ended": void endCall(false, String(m.reason ?? "")); return;
  }
  repose();
}

/** The hub's words to the worker that the page reads too: the sentences to say (the read-along). */
function onControl(m: Record<string, unknown>) {
  if (m.t === "speak" && typeof m.id === "number") { toSay.push({ id: m.id, turn: Number(m.turn), agent: agentOfVoice(String(m.voiceId ?? "")), text: String(m.text ?? "") }); sayingNow(); }
  else if (m.t === "stop") { toSay = []; sayingNow(); }
}
let voices: Record<string, string> = {};
const agentOfVoice = (voiceId: string) => voices[voiceId] ?? voiceId;

/** One message of the call, as the box shows it. Exported for the tests. */
export function onCallMessage(agent: string, m: Record<string, unknown>) {
  if (state?.kind === "meeting") return onMeetingMessage(m);
  switch (m.t) {
    case "meeting": {
      // the call became a meeting in the same room: it goes on there (the Meetings tab)
      set({ kind: "meeting", meeting: meetingFrom(m), note: "This call is now a meeting: it goes on on the Meetings tab of Agents." });
      for (const l of turnLine.values()) patchCallLine(agent, l.id, { status: "done", text: l.text });
      turnLine.clear();
      repose();
      return;
    }
    case "user": addCallLine(agent, { role: "user", text: String(m.text ?? ""), call: "spoken" }); break;
    case "thinking": {
      thinking++;
      turnLine.set(Number(m.turn), { id: addCallLine(agent, { role: "assistant", text: "", status: "streaming", call: "answer" }), text: "" });
      break;
    }
    case "reply": {
      const l = turnLine.get(Number(m.turn));
      if (l) { l.text += String(m.delta ?? ""); patchCallLine(agent, l.id, { text: l.text }); }
      break;
    }
    case "reply-end": {
      const l = turnLine.get(Number(m.turn));
      thinking = Math.max(0, thinking - 1);
      if (l) {
        turnLine.delete(Number(m.turn));
        if (m.silent) dropCallLine(agent, l.id);
        else patchCallLine(agent, l.id, m.failed ? { status: "error", error: String(m.failed), text: l.text } : l.text.trim() ? { status: "done", text: l.text } : { status: "error", error: "The agent gave an empty answer.", text: l.text });
      }
      break;
    }
    case "stt": hearing = m.on === true; break;
    case "mode": if (m.mode === "voice" || m.mode === "text") set({ mode: m.mode }); break;
    case "notice": set({ note: String(m.text ?? "") }); break;
    case "autocorrect": set({ note: `Understood as: ${String(m.phrase ?? "")}` }); break;
    case "sensitive": set({ padAt: Number(m.at ?? Date.now()) }); break;
    case "todo": todoFrom(m); break;
    case "did-you-mean": set({ note: `Did you mean “${strs(m.options)[0]}” or “${strs(m.options)[1]}”? (heard: “${String(m.heard ?? "")}”)` }); break;
    case "ended": void endCall(false, String(m.reason ?? "")); return;
  }
  repose();
}

/** Starts a call with `agent` (the one before ends). `block`: what the user is looking at, in front of each of the call's messages;
 * `topic`: what the call is about (optional). */
export const startCall = (agent: string, block: string, mode: Mode = "voice", topic?: string) => connect({ agent, block, mode, ...(topic ? { topic } : {}) }, agent, mode, "call");

/** Starts a meeting (two to four agents; observers listen; a facilitator chairs it). The call or meeting before ends. */
export const startMeeting = (o: { agents: string[]; observers?: string[]; topic?: string; facilitator?: string; mode: Mode }, block: string) =>
  connect({ ...o, block }, o.agents[0] ?? "", o.mode, "meeting");

/** Continue from the History: the same call or meeting again (a meeting rebuilt from its log). */
export const continueRoom = (room: string, kind: "call" | "meeting", agent: string, block: string, mode?: Mode) =>
  connect({ continue: room, block, ...(mode ? { mode } : {}) }, agent, mode ?? "voice", kind, true);

/** The agents' voices (key by voice id), for the read-along. */
export const knowVoices = (map: Record<string, string>) => { voices = map; };

async function connect(body: Record<string, unknown>, agent: string, mode: Mode, kind: "call" | "meeting", continued = false): Promise<boolean> {
  if (state) await endCall();
  state = { agent, room: "", status: "connecting", mode, pose: "connecting", note: "", kind, continued }; set({});
  agentSpeaking = false; thinking = 0; hearing = false; turnLine.clear(); toSay = [];
  try {
    const tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return undefined; } })(); // the times in a meeting's minutes
    const r = await fetch("/api/voice/token", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, ...(tz ? { tz } : {}) }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `the AI Hub answered ${r.status}`);
    if (j.kind === "meeting" && j.meeting) set({ kind: "meeting", agent: String(j.agent ?? agent), meeting: meetingFrom(j.meeting) });
    const lk = await import("livekit-client");
    const rm = new lk.Room({ adaptiveStream: false, dynacast: false }) as unknown as LkRoom;
    const join = partJoiner();
    rm.on(lk.RoomEvent.TrackSubscribed, ((track: { kind: string; attach: () => HTMLMediaElement }) => {
      if (track.kind !== "audio") return;
      const el = track.attach(); el.dataset.voiceCall = "agent"; document.body.appendChild(el); audios.push(el);
    }) as never);
    rm.on(lk.RoomEvent.TrackUnsubscribed, ((track: { detach: () => HTMLMediaElement[] }) => { for (const el of track.detach()) { el.remove(); audios = audios.filter((a) => a !== el); } }) as never);
    rm.on(lk.RoomEvent.ActiveSpeakersChanged, ((speakers: { isLocal: boolean }[]) => { agentSpeaking = speakers.some((p) => !p.isLocal); if (state?.kind === "meeting") sayingNow(); repose(); }) as never);
    rm.on(lk.RoomEvent.DataReceived, ((payload: Uint8Array, _p: unknown, _k: unknown, topic?: string) => {
      if (topic !== "voice-ui" && topic !== "voice-ctl") return;
      let m: Record<string, unknown> | null;
      try { m = JSON.parse(new TextDecoder().decode(payload)); } catch { return; }
      const now = state;
      if (topic === "voice-ctl") { if (m && now && now.room === j.room && now.kind === "meeting") onControl(m); return; }
      m = join(m as Record<string, unknown>);
      if (m && now && now.room === j.room) onCallMessage(now.agent, m);
    }) as never);
    rm.on(lk.RoomEvent.Disconnected, (() => { if (room === rm) void endCall(false); }) as never);
    room = rm;
    set({ room: j.room });
    await rm.connect(j.url, j.token);
    if (room !== rm) return false; // ended while connecting
    if (mode === "voice") await rm.localParticipant.setMicrophoneEnabled(true).catch(() => set({ note: "The microphone is not allowed: type in the box (Text)." }));
    set({ status: "on" }); repose();
    return true;
  } catch (e) {
    room = null;
    set({ status: "ended", error: (e as Error)?.message || String(e) });
    return false;
  }
}

/** A line typed in the box while the call is on: shown, and sent to the call (its brain puts it in the same queue as the spoken ones). */
export async function sendTyped(text: string, block: string): Promise<string | null> {
  if (!state || state.status === "ended") return "The call is over.";
  if (state.kind === "meeting") addLine({ who: "you", text, via: "typed" });
  else addCallLine(state.agent, { role: "user", text, call: "typed" });
  return post({ room: state.room, action: "typed", text, block });
}
/** A meeting's own actions: pick, skip, edit, drop, invite, leave (/api/voice/room). The error, or null. */
export function meetingAction(action: "pick" | "skip" | "edit" | "edit-line" | "drop" | "invite" | "leave", o: { agent?: string; id?: number; text?: string; from?: string; to?: string } = {}): Promise<string | null> {
  if (!state || state.status === "ended") return Promise.resolve("The meeting is over.");
  if (action === "edit" || action === "drop") setMeeting({ lanes: { ...state.meeting?.lanes } });
  return post({ room: state.room, action, ...o });
}
/** A command of the room typed in its box (/todolist …): sent as typed, not shown as a line (the room answers with a notice). */
/** /autocompact typed in a call or meeting: the AI Hub answers it, no agent gets it (Auto Compact). The answer, or why it failed. */
export async function autoCompactCommand(text: string): Promise<string> {
  if (!state || state.status === "ended") return "The call is over.";
  try {
    const r = await fetch("/api/voice/room", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ room: state.room, action: "autocompact", text }) });
    const j = await r.json().catch(() => ({}));
    return r.ok ? String(j.said ?? "") : String(j.error || `the AI Hub answered ${r.status}`);
  } catch { return "Could not reach the AI Hub."; }
}
export function sendCommand(text: string, block: string): Promise<string | null> {
  if (!state || state.status === "ended") return Promise.resolve("The call is over.");
  return post({ room: state.room, action: "typed", text, block });
}
/** The todo list's window shown or closed (☑ d/t, Alt+3): only when the call or meeting has a list. */
export const setTodoOpen = (open: boolean) => { if (state?.todo || !open) set({ todoOpen: open }); };
/** The "Did you mean?" window was answered or closed. */
export const closeDidYouMean = () => setMeeting({ dym: null });
/** What the user looks at changed (another slide, another tab). */
export const lookingChanged = (block: string) => { if (state?.status === "on") void post({ room: state.room, action: "looking", block }); };
/** Voice (the microphone on, the answers said) or text (typed only, the answers shown). */
export async function setCallMode(mode: Mode) {
  if (!state || state.status === "ended") return;
  set({ mode, muted: false });
  await room?.localParticipant.setMicrophoneEnabled(mode === "voice").catch(() => {});
  await post({ room: state.room, action: "mode", mode });
}
/** The agent stops talking (what it was saying, and what the speech to text still has, is dropped). */
export const stopTalking = () => { if (state?.status === "on") void post({ room: state.room, action: "stop" }); };
/** Ends the call (`tell`: the hub is told; not when the hub ended it). */
export async function endCall(tell = true, reason = "") {
  const s = state, rm = room;
  room = null;
  if (s && tell && s.room) await post({ room: s.room, action: "end" });
  await hangUp(rm);
  if (s) set({ status: "ended", pose: "listening", note: reason || s.note, ...(s.meeting ? { meeting: { ...s.meeting, saying: null, queue: [], lanes: {} } } : {}) });
}
/** Leaves the room: its audio gone, nothing more heard. */
async function hangUp(rm: LkRoom | null) {
  await rm?.disconnect().catch(() => {});
  for (const el of audios) el.remove();
  audios = []; agentSpeaking = false; thinking = 0; hearing = false; turnLine.clear(); toSay = [];
}
/** Mute: the microphone off (voice mode) until unmuted; the agents hear nothing meanwhile. */
export async function setMuted(muted: boolean) {
  if (state?.status !== "on" || state.mode !== "voice") return;
  set({ muted });
  await room?.localParticipant.setMicrophoneEnabled(!muted).catch(() => {});
}
/** I speak: the speech to text is told this language. The error, or null. */
export async function setSpeakLang(lang: SpeakLang): Promise<string | null> {
  if (state?.status !== "on") return "The call is over.";
  set({ lang });
  return post({ room: state.room, action: "lang", lang });
}
/** An agent's thinking level (`level`) or model (`model`) in this call or meeting only (its own again: the choice is dropped). The error, or null. */
export async function chooseInRoom(agent: string, what: { level: string } | { model: string }): Promise<string | null> {
  if (state?.status !== "on") return state?.kind === "meeting" ? "The meeting is over." : "The call is over.";
  return post({ room: state.room, action: "level" in what ? "thinking" : "model", agent, ...what });
}
/** Cancel meeting: it is over and nothing of it is kept (no minutes, no History row): back to New call. The error, or null. */
export async function cancelMeeting(): Promise<string | null> {
  const s = state, rm = room;
  if (!s || s.status === "ended" || s.kind !== "meeting") return "The meeting is over.";
  room = null; // the room closing is not an end (no History)
  const e = await post({ room: s.room, action: "cancel" });
  if (e) { room = rm; return e; }
  await hangUp(rm);
  set(null);
  return null;
}
/** Forgets an ended call (the box back to typed chat). */
export const clearCall = () => { if (state?.status === "ended") set(null); };
