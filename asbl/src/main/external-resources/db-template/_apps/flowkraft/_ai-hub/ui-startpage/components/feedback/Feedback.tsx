"use client";

import { useCallback, useState, useSyncExternalStore } from "react";
import { REACTIONS, editOf, markOf, type Edit, type Mark } from "@/lib/feedback/feedbackRef";

/*
 * Feedback on a message (src/services/feedback/feedback.ts): under each finished message a ☺ opens the six reactions, and on the user's own
 * messages WhisperJunk (speech-to-text noise: the agents ignore it) and ✎ (correct its words). Nobody answers it: the agents concerned are
 * told at their next turn. The marks of a chat or meeting are read every 5 s while one of its messages is on screen (one read per scope).
 */
type Data = { marks: Mark[]; edits: Edit[] };
const EMPTY: Data = { marks: [], edits: [] };
const NAMES = ["up", "down", "smile", "love", "unsure", "angry"];
type Entry = { data: Data; subs: Set<() => void>; timer: ReturnType<typeof setInterval> | null };
const store = new Map<string, Entry>();
const entryOf = (scope: string) => { let e = store.get(scope); if (!e) { e = { data: EMPTY, subs: new Set(), timer: null }; store.set(scope, e); } return e; };
const put = (scope: string, data: Data) => { const e = entryOf(scope); e.data = { marks: Array.isArray(data.marks) ? data.marks : [], edits: Array.isArray(data.edits) ? data.edits : [] }; e.subs.forEach((f) => f()); };

async function load(scope: string) {
  try {
    const r = await fetch(`/api/feedback?scope=${encodeURIComponent(scope)}`, { cache: "no-store" });
    if (r.ok) put(scope, await r.json());
  } catch { /* the next read */ }
}
function subscribe(scope: string, f: () => void) {
  const e = entryOf(scope);
  e.subs.add(f);
  if (!e.timer) { void load(scope); e.timer = setInterval(() => { if (document.visibilityState === "visible") void load(scope); }, 5000); }
  return () => { e.subs.delete(f); if (!e.subs.size && e.timer) { clearInterval(e.timer); e.timer = null; } };
}

/** The marks and corrections of a chat (`chat:<agent>`) or meeting (`room:<room>`); null: none. The subscription is the same function
 *  while the scope is: a new one at each render would drop and take the subscription again, and each take reads at once (a read
 *  re-renders: a loop of reads). */
export function useFeedback(scope: string | null): Data {
  const sub = useCallback((f: () => void) => (scope ? subscribe(scope, f) : () => {}), [scope]);
  return useSyncExternalStore(sub, () => (scope ? entryOf(scope).data : EMPTY), () => EMPTY);
}

/** Sends one piece of feedback; the error, or null. */
export async function sendFeedback(scope: string, body: Record<string, unknown>): Promise<string | null> {
  try {
    const r = await fetch("/api/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scope, ...body }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return String(j.error || `the Agora answered ${r.status}`);
    put(scope, j);
    return null;
  } catch { return "Could not reach the Agora."; }
}

/** How a message looks with its feedback: its words now (a chat's correction), whether it is WhisperJunk, its correction. */
export function lookOf(d: Data, text: string): { shown: string; junk: boolean; edit?: Edit; mark?: Mark } {
  const edit = editOf(d.edits, text), mark = markOf(d.marks, text);
  return { shown: edit?.to ?? text, junk: !!mark?.junk, edit, mark };
}

type Props = {
  scope: string; members: string[]; nameOf: (key: string) => string;
  /** The message's words as sent (what names it), and who wrote it: "user" or an agent's key. */
  text: string; who: string;
  /** It was spoken (speech-to-text): a correction says so. */
  whisper?: boolean;
  /** A meeting's line is corrected through the meeting (its readers are told); without it a chat's correction is kept here. */
  onEditLine?: (to: string) => Promise<string | null>;
  testId?: string;
};

/** The ☺ bar and the marks of one message. */
export function FeedbackBar({ scope, members, nameOf, text, who, whisper, onEditLine, testId = "feedback" }: Props) {
  const d = useFeedback(scope);
  const { shown, junk, edit, mark } = lookOf(d, text);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const mine = who === "user";
  const name = (k: string) => (k === "user" ? "You" : nameOf(k));
  const go = async (body: Record<string, unknown>) => { setErr((await sendFeedback(scope, { members, text, ...body })) ?? ""); };
  const myReact = mark?.reacts.user;
  const groups = new Map<string, string[]>();
  for (const [by, e] of Object.entries(mark?.reacts ?? {})) groups.set(e, [...(groups.get(e) ?? []), by]);
  const save = async () => {
    const to = (editing ?? "").trim();
    if (!to) return;
    const e = onEditLine ? await onEditLine(to) : await sendFeedback(scope, { kind: "edit", members, text, to, whisper: !!whisper });
    setErr(e ?? "");
    if (!e) { setEditing(null); setOpen(false); }
  };
  return (
    <div className="flex flex-wrap items-center gap-1 mt-0.5 text-xs" data-testid={testId}>
      {junk && <span className="badge badge-ghost badge-sm" data-testid={`${testId}-junk-badge`} title="Speech-to-text noise: the agents ignore this message">🗑 WhisperJunk{mark?.junk?.by && mark.junk.by !== "user" ? ` · ${name(mark.junk.by)}` : ""}</span>}
      {edit && <span className="badge badge-ghost badge-sm" data-testid={`${testId}-edited`} title={`Was: ${edit.from}`}>✎ edited</span>}
      {[...groups].map(([e, by]) => (
        <span key={e} className="badge badge-outline badge-sm" data-testid={`${testId}-mark`} data-emoji={e} title={by.map(name).join(", ")}>{e} {by.length === 1 ? name(by[0]) : by.length}</span>
      ))}
      <button type="button" className="btn btn-ghost btn-xs px-1 min-h-0 h-5 opacity-60 hover:opacity-100" data-testid={`${testId}-open`} aria-expanded={open}
        title="React, or mark this message" onClick={() => { setOpen((o) => !o); setEditing(null); }}>☺</button>
      {open && (
        <span className="flex flex-wrap items-center gap-0.5" data-testid={`${testId}-row`}>
          {!mine && REACTIONS.map((e, i) => (
            <button key={e} type="button" className={`btn btn-xs px-1 min-h-0 h-6 ${myReact === e ? "btn-primary" : "btn-ghost"}`} data-testid={`${testId}-react-${NAMES[i]}`}
              title={myReact === e ? "Take the reaction back" : "React"} onClick={() => { void go({ kind: "react", who, emoji: myReact === e ? null : e }); setOpen(false); }}>{e}</button>
          ))}
          {mine && <button type="button" className="btn btn-ghost btn-xs min-h-0 h-6" data-testid={`${testId}-junk`}
            title={junk ? "It was real: the agents are told, and answer it if they skipped it" : "Speech-to-text made this up: the agents ignore it"}
            onClick={() => { void go({ kind: "junk", on: !junk }); setOpen(false); }}>{junk ? "Not junk" : "WhisperJunk"}</button>}
          {mine && <button type="button" className="btn btn-ghost btn-xs min-h-0 h-6" data-testid={`${testId}-edit`} title="Correct its words: the agents are told"
            onClick={() => setEditing(shown)}>✎</button>}
        </span>
      )}
      {editing !== null && (
        <span className="flex w-full items-center gap-1 mt-1" data-testid={`${testId}-edit-row`}>
          <input className="input input-bordered input-xs flex-1 min-w-0 text-base-content" data-testid={`${testId}-edit-text`} value={editing} autoFocus
            onChange={(e) => setEditing(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void save(); if (e.key === "Escape") setEditing(null); }} />
          <button type="button" className="btn btn-primary btn-xs" data-testid={`${testId}-edit-save`} onClick={() => void save()}>Save</button>
          <button type="button" className="btn btn-ghost btn-xs" data-testid={`${testId}-edit-cancel`} onClick={() => setEditing(null)}>Cancel</button>
        </span>
      )}
      {err && <span className="text-error" data-testid={`${testId}-error`}>{err}</span>}
    </div>
  );
}
