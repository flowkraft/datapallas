import { useSyncExternalStore } from "react";
import { addCallLine, patchCallLine } from "../hub-window/chatSessions";
import { partJoiner } from "./parts";

/*
 * The page's side of a call (one at a time): the LiveKit room (livekit-client, loaded when a call starts), the microphone, the agent's voice
 * played, and the call's messages (topic "voice-ui": from the hub's call brain and from the voice worker) turned into the lines of the
 * agent's chat box (chatSessions.ts), so the box shows the call as it goes: what the user said, what they typed, the answers. A line typed
 * in the box while the call is on goes to the call (sendTyped), in the same queue as the spoken ones. The pose (listening, thinking,
 * speaking) is the avatar's.
 */
export type Mode = "voice" | "text";
export type Pose = "connecting" | "listening" | "hearing" | "thinking" | "speaking";
export type CallState = { agent: string; room: string; status: "connecting" | "on" | "ended"; mode: Mode; pose: Pose; note: string; error?: string };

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
const subs = new Set<() => void>();
const set = (p: Partial<CallState> | null) => { state = p === null ? null : state ? { ...state, ...p } : null; subs.forEach((f) => f()); };
const poseNow = (): Pose => (state?.status === "connecting" ? "connecting" : agentSpeaking ? "speaking" : thinking > 0 ? "thinking" : hearing ? "hearing" : "listening");
const repose = () => { if (state && state.pose !== poseNow()) set({ pose: poseNow() }); };

export const currentCall = () => state;
export const subscribeCall = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const useCall = () => useSyncExternalStore(subscribeCall, currentCall, () => null);
export const callOn = (agent?: string) => !!state && state.status !== "ended" && (!agent || state.agent === agent);

const post = (body: Record<string, unknown>) =>
  fetch("/api/voice/room", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    .then(async (r) => (r.ok ? null : ((await r.json().catch(() => ({}))).error as string) || `the AI Hub answered ${r.status}`))
    .catch(() => "Could not reach the AI Hub.");

/** One message of the call, as the box shows it. Exported for the tests. */
export function onCallMessage(agent: string, m: Record<string, unknown>) {
  switch (m.t) {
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
        patchCallLine(agent, l.id, m.failed ? { status: "error", error: String(m.failed), text: l.text } : l.text.trim() ? { status: "done", text: l.text } : { status: "error", error: "The agent gave an empty answer.", text: l.text });
      }
      break;
    }
    case "stt": hearing = m.on === true; break;
    case "mode": if (m.mode === "voice" || m.mode === "text") set({ mode: m.mode }); break;
    case "notice": set({ note: String(m.text ?? "") }); break;
    case "ended": void endCall(false, String(m.reason ?? "")); return;
  }
  repose();
}

/** Starts a call with `agent` (the one before ends). `block`: what the user is looking at, in front of each of the call's messages. */
export async function startCall(agent: string, block: string, mode: Mode = "voice"): Promise<boolean> {
  if (state) await endCall();
  state = { agent, room: "", status: "connecting", mode, pose: "connecting", note: "" }; set({});
  agentSpeaking = false; thinking = 0; hearing = false; turnLine.clear();
  try {
    const r = await fetch("/api/voice/token", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ agent, block, mode }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `the AI Hub answered ${r.status}`);
    const lk = await import("livekit-client");
    const rm = new lk.Room({ adaptiveStream: false, dynacast: false }) as unknown as LkRoom;
    const join = partJoiner();
    rm.on(lk.RoomEvent.TrackSubscribed, ((track: { kind: string; attach: () => HTMLMediaElement }) => {
      if (track.kind !== "audio") return;
      const el = track.attach(); el.dataset.voiceCall = "agent"; document.body.appendChild(el); audios.push(el);
    }) as never);
    rm.on(lk.RoomEvent.TrackUnsubscribed, ((track: { detach: () => HTMLMediaElement[] }) => { for (const el of track.detach()) { el.remove(); audios = audios.filter((a) => a !== el); } }) as never);
    rm.on(lk.RoomEvent.ActiveSpeakersChanged, ((speakers: { isLocal: boolean }[]) => { agentSpeaking = speakers.some((p) => !p.isLocal); repose(); }) as never);
    rm.on(lk.RoomEvent.DataReceived, ((payload: Uint8Array, _p: unknown, _k: unknown, topic?: string) => {
      if (topic !== "voice-ui") return;
      let m: Record<string, unknown> | null;
      try { m = join(JSON.parse(new TextDecoder().decode(payload))); } catch { return; }
      if (m && state?.room === j.room) onCallMessage(agent, m);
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
  addCallLine(state.agent, { role: "user", text, call: "typed" });
  return post({ room: state.room, action: "typed", text, block });
}
/** What the user looks at changed (another slide, another tab). */
export const lookingChanged = (block: string) => { if (state?.status === "on") void post({ room: state.room, action: "looking", block }); };
/** Voice (the microphone on, the answers said) or text (typed only, the answers shown). */
export async function setCallMode(mode: Mode) {
  if (!state || state.status === "ended") return;
  set({ mode });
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
  await rm?.disconnect().catch(() => {});
  for (const el of audios) el.remove();
  audios = []; agentSpeaking = false; thinking = 0; hearing = false; turnLine.clear();
  if (s) set({ status: "ended", pose: "listening", note: reason || s.note });
}
/** Forgets an ended call (the box back to typed chat). */
export const clearCall = () => { if (state?.status === "ended") set(null); };
