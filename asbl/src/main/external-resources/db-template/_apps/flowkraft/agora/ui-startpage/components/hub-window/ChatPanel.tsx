"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ClipboardEvent, type DragEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import "@/lib/chat/prism-setup";
import { markdownComponents } from "@/components/chat/MarkdownCode";
import { CHAT_AGENTS, type ChatAgentConfig } from "@/lib/chat/agents";
import { FeedbackBar, lookOf, useFeedback } from "@/components/feedback/Feedback";
import { AGENTS_BEING_PREPARED, friendlyError, isAgentsBeingPrepared } from "@/lib/chat/errors";
import { sendLine, stopTurn, useChat, type WindowLine } from "@/lib/hub-window/chatSessions";
import { MAX_PICTURES, addPictures, picturesFrom } from "@/lib/hub-window/pictures";
import { canShootTab, pageShot, subscribePageShot, tabShot } from "@/lib/hub-window/tabShot";
import { autoCompactCommand, clearCall, endCall, sendCommand, sendTyped, setCallMode, setTodoOpen, startCall, stopTalking, useCall, type CallState, type Pose } from "@/lib/voice/callStore";
import { RoomModelPick, useRoomThinking } from "@/components/meetings/RoomModelPick";
import { isAutocompact, isTodolist, NO_TODOLIST_HERE } from "@/components/meetings/slashCommands";
import { StickyNote, TodoChip } from "@/components/meetings/TodoListModal";
import { Key } from "./Key";
import { openPrompts, usePromptsContext, withPrompt } from "@/lib/prompts/promptsOpener";
import { useSentHistory } from "@/lib/chat/useSentHistory";

/*
 * The Agora window's chat box with one agent: the lines of the agent's lifelong conversation said here, voice or typed (a call: the bar
 * under the head, lib/voice/callStore.ts; a line typed while the call is on goes to the call), its answers rendered as the chat pages render them (markdown, PlantUML, html), a line typed while the agent answers waits for its turn,
 * Stop ends the turn on its way. Pictures: pasted, dropped or picked with the gallery button, or, on a page that offers it (a canvas), the
 * camera's screenshot of the page as the user sees it (tabShot.ts); shrunk, at most 4, sent with the line (the hub saves them in the agent's office). `block()` is what the user is looking at, put in front of each line. Floating at the bottom right (Alt+2
 * shows or minimizes it; in a call, A too) or `inline` in the window's tab (the Kanban boards switched off). Up / Down bring back the lines
 * sent before (lib/chat/useSentHistory.ts, the same as the agent's chat page).
 */
/** The gallery button's icon (also the chat pages': components/chat/ChatAgentPage.tsx). */
export const GalleryIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="4" width="18" height="16" rx="2.5" /><circle cx="9" cy="10" r="1.8" /><path d="M21 16l-5-5-8 9" />
  </svg>
);
const CameraIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" /><circle cx="12" cy="13" r="3.5" />
  </svg>
);
const noSubscribe = () => () => {};

export const POSE: Record<Pose, { word: string; ink: string }> = {
  connecting: { word: "connecting…", ink: "#6b7280" }, listening: { word: "listening", ink: "#15803d" }, hearing: { word: "hearing you", ink: "#0d9488" },
  thinking: { word: "thinking", ink: "#d97706" }, speaking: { word: "speaking", ink: "#2563eb" },
};

/** The call's bar: the agent's pose, its model and thinking level (another of either for this call only: RoomModelPick.tsx), Voice or Text,
 * End call; once over, why, and Close. With a todo list: "☑ d/t" (Alt+3) and its sticky note. */
function CallBar({ call, name }: { call: CallState; name: string }) {
  const over = call.status === "ended", p = POSE[call.pose];
  const [t, reload] = useRoomThinking(call.room, [call.agent], call.status);
  return (
    <div className="flex items-center gap-2 px-3 py-1.5 border-b border-base-300 text-xs flex-wrap" data-testid="hub-call-bar" data-status={call.status} data-pose={call.pose} data-mode={call.mode}>
      <span className="font-semibold">📞 {over ? `The call with ${name} is over` : `In a call with ${name}`}</span>
      {!over && <span className="badge badge-sm text-white border-0" style={{ background: p.ink }} data-testid="hub-call-pose">{p.word}</span>}
      {!over && <RoomModelPick agent={call.agent} name={name} what="call" t={t[call.agent]} on={!over} onChanged={reload} testId="hub-call" />}
      {(call.error || call.note) && <span className={call.error ? "text-error" : "opacity-70"} data-testid="hub-call-note">{call.error || call.note}</span>}
      <span className="flex-1" />
      {call.todo && <StickyNote list={call.todo} onOpen={() => setTodoOpen(true)} />}
      {call.todo && <TodoChip count={call.todo} testid="hub-call-todo" onOpen={() => setTodoOpen(true)} />}
      {!over && (
        <div className="join" role="radiogroup" aria-label="Voice or text">
          {(["voice", "text"] as const).map((m) => (
            <button key={m} type="button" role="radio" aria-checked={call.mode === m} data-testid={`hub-call-${m}`} className={`btn btn-xs join-item ${call.mode === m ? "btn-primary" : "btn-outline"}`}
              title={m === "voice" ? "Talk: the microphone on, the answers said" : "Type only: the microphone off, the answers shown"} onClick={() => void setCallMode(m)}>{m === "voice" ? "🎙 Voice" : "⌨ Text"}</button>
          ))}
        </div>
      )}
      {over
        ? <button type="button" className="btn btn-outline btn-xs" data-testid="hub-call-clear" onClick={clearCall}>Close</button>
        : <button type="button" className="btn btn-error btn-xs" data-testid="hub-call-end" onClick={() => void endCall()}>End call</button>}
    </div>
  );
}

const fbName = (k: string) => CHAT_AGENTS[k]?.name ?? k;

function Line({ l, agent, name, Avatar, last }: { l: WindowLine; agent: string; name: string; Avatar?: ChatAgentConfig["Avatar"]; last: boolean }) {
  const lastMark = last ? { "data-last": "true" } : {}; // the newest line of its side (the docs' screenshots take the newest pair)
  // feedback on the line (reactions, WhisperJunk, corrections), on the agent's chat as its chat page's (components/feedback/Feedback.tsx)
  const scope = `chat:${agent}`, look = lookOf(useFeedback(scope), l.text);
  if (l.role === "user") {
    return (
      <div className="chat chat-end" data-testid="hub-chat-line" data-role="user" data-call={l.call} {...lastMark}>
        <div className={`chat-bubble chat-bubble-primary whitespace-pre-wrap break-words text-sm ${look.junk ? "opacity-55 line-through" : ""}`}>
          {l.call === "spoken" && <span aria-label="said" title="Said in the call" className="mr-1">🎙</span>}
          {look.shown}
          {!!l.pictures?.length && <div className="flex gap-1 mt-1 flex-wrap" data-testid="hub-chat-line-pictures">{l.pictures.map((u, i) => (
            // eslint-disable-next-line @next/next/no-img-element -- a data: URL in the browser, nothing to optimize
            <img key={i} src={u} alt="sent" className="h-14 rounded border border-base-300" />
          ))}</div>}
        </div>
        {!!l.text.trim() && <div className="chat-footer"><FeedbackBar scope={scope} members={[agent]} nameOf={fbName} text={l.text} who="user" whisper={l.call === "spoken"} testId="hub-chat-feedback" /></div>}
      </div>
    );
  }
  const waiting = l.status === "queued" || (l.status === "streaming" && !l.text);
  return (
    <div className="chat chat-start" data-testid="hub-chat-line" data-role="assistant" data-status={l.status} {...lastMark}>
      <div className="chat-header text-xs flex items-center gap-1.5" data-testid="hub-chat-line-who">{Avatar && <Avatar size={20} />}<span className="opacity-60">{name}</span></div>
      <div className="chat-bubble bg-base-200 text-base-content max-w-full">
        {waiting && <span className="text-xs opacity-70" data-testid="hub-chat-line-waiting">{l.status === "queued" ? "waits for its turn…" : "thinking…"} <span className="loading loading-dots loading-xs" /></span>}
        {!!l.text && <div className="prose prose-sm max-w-none" data-testid="hub-chat-line-text"><ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>{l.text}</ReactMarkdown></div>}
        {l.status === "stopped" && <div className="text-xs opacity-60 mt-1" data-testid="hub-chat-line-stopped">Stopped.</div>}
        {l.status === "error" && (
          // the agents still being prepared: a normal moment after a start, said as it is, never as an error
          isAgentsBeingPrepared(l.error)
            ? <div className="text-sm opacity-80" data-testid="hub-chat-error" data-kind="being-prepared">{AGENTS_BEING_PREPARED}</div>
            : <div className="text-sm text-error" data-testid="hub-chat-error" data-kind="error" title={l.error}>{friendlyError(l.error ?? "")}<details className="text-xs opacity-70" data-testid="hub-chat-error-details"><summary data-testid="hub-chat-error-details-toggle">technical details</summary>{l.error}</details></div>
        )}
      </div>
      {l.status === "done" && !!l.text.trim() && <div className="chat-footer"><FeedbackBar scope={scope} members={[agent]} nameOf={fbName} text={l.text} who={agent} testId="hub-chat-feedback" /></div>}
    </div>
  );
}

export function ChatPanel({ agent, block, inline = false, onHide, onClose }: { agent: string; block: () => string; inline?: boolean; onHide?: () => void; onClose?: () => void }) {
  const { lines, busy: typedBusy } = useChat(agent);
  const call = useCall(), ours = call?.kind === "call" && call.agent === agent ? call : null, inCall = !!ours && ours.status !== "ended";
  const inMeeting = call?.kind === "meeting" && call.status !== "ended" && !!call.meeting && [...call.meeting.participants, ...call.meeting.observers].includes(agent);
  const busy = typedBusy || (inCall && ours.pose === "thinking");
  const cfg = CHAT_AGENTS[agent], name = cfg?.name ?? agent, Avatar = cfg?.Avatar;
  const [text, setText] = useState("");
  const { keys: sentKeys, remember: rememberSent } = useSentHistory(`agent:${agent}`, setText);
  const [pictures, setPictures] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const gallery = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const shot = useSyncExternalStore(subscribePageShot, pageShot, () => null); // what the page offers to screenshot (a canvas), if anything
  const canShoot = useSyncExternalStore(noSubscribe, canShootTab, () => false);
  const [shooting, setShooting] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const lastText = lines[lines.length - 1]?.text;
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [lines.length, lastText]);
  useEffect(() => { input.current?.focus({ preventScroll: true }); }, [agent]);
  // the Prompts window (Alt+P) opens on this agent, and its Insert puts the prompt in this box
  usePromptsContext({ agent, insert: (t) => { setText((x) => withPrompt(x, t)); setTimeout(() => input.current?.focus({ preventScroll: true }), 0); } });

  const add = (got: string[]) => {
    if (!got.length) return;
    if (inCall) { setNote("Pictures go with typed lines, not in a call."); return; }
    setPictures((was) => { const r = addPictures(was, got); setNote(r.dropped ? `At most ${MAX_PICTURES} pictures with a line: ${r.dropped} left out.` : ""); return r.pictures; });
  };
  const fromFiles = async (files: Iterable<File>) => add(await picturesFrom(files));
  // the camera: the page as the user sees it, the chat box hidden for the picture (floating over the page)
  const shoot = async () => {
    const el = shot?.el();
    if (!el || shooting) return;
    if (inCall) { setNote("Pictures go with typed lines, not in a call."); return; }
    setShooting(true); setNote("");
    try {
      const box = root.current?.closest<HTMLElement>('[data-testid="hub-chat-box"]');
      add([await tabShot(el, box ? [box] : [])]);
    } catch (e) {
      const m = e as Error;
      setNote(m?.name === "NotAllowedError" ? "No screenshot: sharing this tab was not allowed (the browser asks once)." : `No screenshot: ${m?.message || m}`);
    } finally { setShooting(false); }
  };
  const onPaste = (e: ClipboardEvent) => { const f = Array.from(e.clipboardData?.files ?? []).filter((x) => x.type.startsWith("image/")); if (!f.length) return; e.preventDefault(); void fromFiles(f); };
  const onDrop = (e: DragEvent) => { const f = Array.from(e.dataTransfer?.files ?? []).filter((x) => x.type.startsWith("image/")); if (!f.length) return; e.preventDefault(); void fromFiles(f); };
  const send = () => {
    const t = text.trim();
    if (!t && !pictures.length) return;
    if (t) rememberSent(t);
    if (inCall && isAutocompact(t)) { void autoCompactCommand(t).then(setNote); setText(""); return; } // the Agora answers it, not the agent
    if (inCall) { if (!t) return; void (isTodolist(t) ? sendCommand(t, block()) : sendTyped(t, block())).then((e) => setNote(e ?? "")); setText(""); return; }
    if (isTodolist(t)) { setNote(NO_TODOLIST_HERE); setText(""); return; }
    void sendLine(agent, t || "(a picture)", pictures, block());
    setText(""); setPictures([]); setNote("");
  };
  const onKey = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => { if (sentKeys(e)) return; if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } };

  return (
    <div ref={root} className={`flex flex-col min-h-0 ${inline ? "flex-1 border border-base-300 rounded-box" : "h-full"}`} data-testid="hub-chat" data-agent={agent} data-inline={inline ? "true" : "false"}
      onDrop={onDrop} onDragOver={(e) => e.preventDefault()}>
      <div className="flex items-center gap-2 px-3 py-2 border-b border-base-300">
        {Avatar && <Avatar size={28} />}
        <div className="flex-1 min-w-0 text-sm font-semibold truncate" data-testid="hub-chat-name">{name}{busy && <span className="loading loading-dots loading-xs ml-2 align-middle" data-testid="hub-chat-busy" />}</div>
        <button type="button" className="btn btn-ghost btn-xs" data-testid="hub-chat-prompts" title={`${name}'s prompts: Insert puts one in this box (Alt+P)`} onClick={() => openPrompts(agent)}>Prompts</button>
        {!inCall && <button type="button" className="btn btn-ghost btn-xs" data-testid="hub-chat-call" title={`Start a call with ${name}: talk, or type, on the same conversation`} onClick={() => void startCall(agent, block())}>📞 Call</button>}
        {onHide && <button type="button" className="btn btn-ghost btn-xs" data-testid="hub-chat-hide" title="Minimize the chat box (Alt+2; in a call, A on the agent's tab too)" aria-label="Minimize the chat box" onClick={onHide}>▁<Key k="Alt+2" /></button>}
        {onClose && <button type="button" className="btn btn-ghost btn-xs" data-testid="hub-chat-close" title="Close the chat box (the conversation stays: Alt+2 opens it again)" aria-label="Close the chat box" onClick={onClose}>✕</button>}
      </div>
      {ours && <CallBar call={ours} name={name} />}
      {inMeeting && <div className="px-3 py-1 text-xs bg-info/10 border-b border-base-300" data-testid="hub-chat-in-meeting">{name} is in a meeting now: <Link className="link" href="/agents?meeting=on" data-testid="hub-chat-in-meeting-link">the Meetings tab of Agents</Link>.</div>}
      <div className="flex-1 min-h-0 overflow-auto px-3 py-2" data-testid="hub-chat-lines">
        {lines.map((l, i) => <Line key={l.id} l={l} agent={agent} name={name} Avatar={Avatar} last={!lines.slice(i + 1).some((x) => x.role === l.role)} />)}
        <div ref={end} />
      </div>
      {pictures.length > 0 && (
        <div className="flex gap-2 px-3 pt-2 flex-wrap" data-testid="hub-chat-pictures">
          {pictures.map((u, i) => (
            <div key={i} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element -- a data: URL in the browser, nothing to optimize */}
              <img src={u} alt="to send" className="h-14 rounded border border-base-300 block" />
              <button type="button" className="btn btn-circle btn-xs absolute -top-2 -right-2" aria-label="Remove the picture" data-testid="hub-chat-picture-remove" data-index={i} onClick={() => setPictures((p) => p.filter((_, j) => j !== i))}>✕</button>
            </div>
          ))}
        </div>
      )}
      {note && <div className="px-3 pt-1 text-xs text-warning whitespace-pre-line" data-testid="hub-chat-note">{note}</div>}
      <div className="flex items-end gap-2 p-2 border-t border-base-300" data-hub-chat-input>
        <input ref={gallery} type="file" accept="image/*" multiple hidden data-testid="hub-chat-gallery-input" onChange={(e) => { const f = e.target.files; e.target.value = ""; if (f) void fromFiles(Array.from(f)); }} />
        <button type="button" className="btn btn-ghost btn-sm btn-square" data-testid="hub-chat-gallery" disabled={inCall} title={inCall ? "Pictures go with typed lines, not in a call" : `Attach a picture (or paste or drop one; at most ${MAX_PICTURES})`} aria-label="Attach a picture" onClick={() => gallery.current?.click()}><GalleryIcon /></button>
        {shot && (
          <button type="button" className="btn btn-ghost btn-sm btn-square" data-testid="hub-chat-screenshot" disabled={inCall || shooting || !canShoot}
            title={inCall ? "Pictures go with typed lines, not in a call" : !canShoot ? "This browser cannot share the tab here (it needs https, or localhost)" : `Attach a screenshot of ${shot.what}, as you see it (the browser asks once to share this tab)`}
            aria-label={`Attach a screenshot of ${shot.what}`} onClick={() => void shoot()}>{shooting ? <span className="loading loading-spinner loading-xs" /> : <CameraIcon />}</button>
        )}
        <textarea ref={input} rows={2} className="textarea textarea-bordered textarea-sm flex-1 min-w-0 resize-none" data-testid="hub-chat-input" placeholder={inCall ? `Type to ${name} in the call…` : `Message ${name}…`}
          value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} onPaste={onPaste} />
        {busy
          ? <button type="button" className="btn btn-sm btn-outline" data-testid="hub-chat-stop" title="Stop the answer on its way (the lines waiting still go)" onClick={() => (inCall ? stopTalking() : stopTurn(agent))}>■ Stop</button>
          : null}
        <button type="button" className="btn btn-sm btn-primary" data-testid="hub-chat-send" disabled={!text.trim() && !pictures.length} onClick={send}>Send</button>
      </div>
    </div>
  );
}
