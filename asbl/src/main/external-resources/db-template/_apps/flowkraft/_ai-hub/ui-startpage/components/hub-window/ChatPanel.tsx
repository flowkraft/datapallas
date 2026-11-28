"use client";

import { useEffect, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import "@/lib/chat/prism-setup";
import { markdownComponents } from "@/components/chat/MarkdownCode";
import { CHAT_AGENTS } from "@/lib/chat/agents";
import { friendlyError, isNoAgentsError } from "@/lib/chat/errors";
import { sendLine, stopTurn, useChat, type WindowLine } from "@/lib/hub-window/chatSessions";
import { MAX_PICTURES, addPictures, picturesFrom } from "@/lib/hub-window/pictures";
import { Key } from "./Key";

/*
 * The AI Hub window's chat box with one agent (typed until calls come): the lines of the agent's lifelong conversation said
 * here, its answers rendered as the chat pages render them (markdown, PlantUML, html), a line typed while the agent answers waits for its turn,
 * Stop ends the turn on its way. Pictures: pasted, dropped or picked with the gallery button, shrunk, at most 4, sent with the line (the hub
 * saves them in the agent's office). `block()` is what the user is looking at, put in front of each line. Floating at the bottom right (A or
 * Alt+2 shows or minimizes it) or `inline` in the window's tab (the Kanban boards switched off).
 */
const GalleryIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="4" width="18" height="16" rx="2.5" /><circle cx="9" cy="10" r="1.8" /><path d="M21 16l-5-5-8 9" />
  </svg>
);

function Line({ l, name, last }: { l: WindowLine; name: string; last: boolean }) {
  const lastMark = last ? { "data-last": "true" } : {}; // the newest line of its side (the docs' screenshots take the newest pair)
  if (l.role === "user") {
    return (
      <div className="chat chat-end" data-testid="hub-chat-line" data-role="user" {...lastMark}>
        <div className="chat-bubble chat-bubble-primary whitespace-pre-wrap break-words text-sm">
          {l.text}
          {!!l.pictures?.length && <div className="flex gap-1 mt-1 flex-wrap">{l.pictures.map((u, i) => (
            // eslint-disable-next-line @next/next/no-img-element -- a data: URL in the browser, nothing to optimize
            <img key={i} src={u} alt="sent" className="h-14 rounded border border-base-300" />
          ))}</div>}
        </div>
      </div>
    );
  }
  const waiting = l.status === "queued" || (l.status === "streaming" && !l.text);
  return (
    <div className="chat chat-start" data-testid="hub-chat-line" data-role="assistant" data-status={l.status} {...lastMark}>
      <div className="chat-header text-xs opacity-60">{name}</div>
      <div className="chat-bubble bg-base-200 text-base-content max-w-full">
        {waiting && <span className="text-xs opacity-70">{l.status === "queued" ? "waits for its turn…" : "thinking…"} <span className="loading loading-dots loading-xs" /></span>}
        {!!l.text && <div className="prose prose-sm max-w-none"><ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>{l.text}</ReactMarkdown></div>}
        {l.status === "stopped" && <div className="text-xs opacity-60 mt-1">Stopped.</div>}
        {l.status === "error" && (
          isNoAgentsError(l.error)
            ? <div className="text-sm text-warning" data-testid="hub-chat-error">{name} is not set up yet: the <Link href="/agents" className="link">Agents page</Link> shows the setup.</div>
            : <div className="text-sm text-error" data-testid="hub-chat-error" title={l.error}>{friendlyError(l.error ?? "")}<details className="text-xs opacity-70"><summary>technical details</summary>{l.error}</details></div>
        )}
      </div>
    </div>
  );
}

export function ChatPanel({ agent, block, inline = false, onHide, onClose }: { agent: string; block: () => string; inline?: boolean; onHide?: () => void; onClose?: () => void }) {
  const { lines, busy } = useChat(agent);
  const cfg = CHAT_AGENTS[agent], name = cfg?.name ?? agent, Avatar = cfg?.Avatar;
  const [text, setText] = useState("");
  const [pictures, setPictures] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const gallery = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const lastText = lines[lines.length - 1]?.text;
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [lines.length, lastText]);
  useEffect(() => { input.current?.focus({ preventScroll: true }); }, [agent]);

  const add = (got: string[]) => {
    if (!got.length) return;
    setPictures((was) => { const r = addPictures(was, got); setNote(r.dropped ? `At most ${MAX_PICTURES} pictures with a line: ${r.dropped} left out.` : ""); return r.pictures; });
  };
  const fromFiles = async (files: Iterable<File>) => add(await picturesFrom(files));
  const onPaste = (e: ClipboardEvent) => { const f = Array.from(e.clipboardData?.files ?? []).filter((x) => x.type.startsWith("image/")); if (!f.length) return; e.preventDefault(); void fromFiles(f); };
  const onDrop = (e: DragEvent) => { const f = Array.from(e.dataTransfer?.files ?? []).filter((x) => x.type.startsWith("image/")); if (!f.length) return; e.preventDefault(); void fromFiles(f); };
  const send = () => {
    const t = text.trim();
    if (!t && !pictures.length) return;
    void sendLine(agent, t || "(a picture)", pictures, block());
    setText(""); setPictures([]); setNote("");
  };
  const onKey = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } };

  return (
    <div className={`flex flex-col min-h-0 ${inline ? "flex-1 border border-base-300 rounded-box" : "h-full"}`} data-testid="hub-chat" data-agent={agent} data-inline={inline ? "true" : "false"}
      onDrop={onDrop} onDragOver={(e) => e.preventDefault()}>
      <div className="flex items-center gap-2 px-3 py-2 border-b border-base-300">
        {Avatar && <Avatar size={28} />}
        <div className="flex-1 min-w-0 text-sm font-semibold truncate">{name}{busy && <span className="loading loading-dots loading-xs ml-2 align-middle" />}</div>
        {onHide && <button type="button" className="btn btn-ghost btn-xs" data-testid="hub-chat-hide" title="Minimize the chat box (Alt+2; A on the agent's tab)" aria-label="Minimize the chat box" onClick={onHide}>▁<Key k="Alt+2" /></button>}
        {onClose && <button type="button" className="btn btn-ghost btn-xs" data-testid="hub-chat-close" title="Close the chat box (the conversation stays: A opens it again)" aria-label="Close the chat box" onClick={onClose}>✕</button>}
      </div>
      <div className="flex-1 min-h-0 overflow-auto px-3 py-2" data-testid="hub-chat-lines">
        {!lines.length && <div className="text-sm opacity-60 py-4 text-center" data-testid="hub-chat-empty">Write to {name}. With each line {name} gets what you are looking at here.</div>}
        {lines.map((l, i) => <Line key={l.id} l={l} name={name} last={!lines.slice(i + 1).some((x) => x.role === l.role)} />)}
        <div ref={end} />
      </div>
      {pictures.length > 0 && (
        <div className="flex gap-2 px-3 pt-2 flex-wrap" data-testid="hub-chat-pictures">
          {pictures.map((u, i) => (
            <div key={i} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element -- a data: URL in the browser, nothing to optimize */}
              <img src={u} alt="to send" className="h-14 rounded border border-base-300 block" />
              <button type="button" className="btn btn-circle btn-xs absolute -top-2 -right-2" aria-label="Remove the picture" onClick={() => setPictures((p) => p.filter((_, j) => j !== i))}>✕</button>
            </div>
          ))}
        </div>
      )}
      {note && <div className="px-3 pt-1 text-xs text-warning" data-testid="hub-chat-note">{note}</div>}
      <div className="flex items-end gap-2 p-2 border-t border-base-300" data-hub-chat-input>
        <input ref={gallery} type="file" accept="image/*" multiple hidden data-testid="hub-chat-gallery-input" onChange={(e) => { const f = e.target.files; e.target.value = ""; if (f) void fromFiles(Array.from(f)); }} />
        <button type="button" className="btn btn-ghost btn-sm btn-square" data-testid="hub-chat-gallery" title={`Attach a picture (or paste or drop one; at most ${MAX_PICTURES})`} aria-label="Attach a picture" onClick={() => gallery.current?.click()}><GalleryIcon /></button>
        <textarea ref={input} rows={2} className="textarea textarea-bordered textarea-sm flex-1 min-w-0 resize-none" data-testid="hub-chat-input" placeholder={`Message ${name}…`}
          value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} onPaste={onPaste} />
        {busy
          ? <button type="button" className="btn btn-sm btn-outline" data-testid="hub-chat-stop" title="Stop the answer on its way (the lines waiting still go)" onClick={() => stopTurn(agent)}>■ Stop</button>
          : null}
        <button type="button" className="btn btn-sm btn-primary" data-testid="hub-chat-send" disabled={!text.trim() && !pictures.length} onClick={send}>Send</button>
      </div>
    </div>
  );
}
