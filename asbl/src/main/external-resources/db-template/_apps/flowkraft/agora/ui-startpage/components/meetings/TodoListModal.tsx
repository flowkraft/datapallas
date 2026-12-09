"use client";

import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { shortcutLetter } from "@/lib/hub-window/keys";
import type { TodoView } from "@/src/services/voice/todo";

/*
 * The todo list of a call or meeting (/todolist, src/services/voice/todo.ts), read only. In the call or meeting "☑ 3/21" opens it (Alt+3
 * anywhere in the app), and it changes as the agents work on it; afterwards "☑ 3/21" on its History row. First the list as text (Copy copies
 * it, a Markdown task list); S shows it as slides, one item per slide (← → the item before / after, Shift+← Shift+→ the first / last); S again
 * the text. M full screen and back, Esc closes. The letters work alone while not typing and as Alt+the letter anywhere (keys.ts).
 * Its one setting, "Wait for my go" (/todolist --wait-for-go): ticked, nobody starts an item until the user says to do it; else the work starts
 * by itself, 90 seconds after an item. A change is saved, and on at once in the call or meeting that holds the list. Its sticky notes, if the
 * keeper pinned any (mostly one, "Next Action: …"), are the "> 🟨" lines above the items; the first one is also in the call's bar (StickyNote).
 */
type Item = TodoView["items"][number];
type NameOf = (k: string) => string;
const INK: Record<Item["state"], string> = { new: "#6b7280", open: "#2563eb", working: "#d97706", finished: "#7c3aed", done: "#15803d" };

/** How far an item is, in words: in the text and on its slide. */
export function stateOf(it: Item, l: TodoView, nameOf: NameOf): string {
  const who = it.to ? nameOf(it.to) : "";
  if (it.state === "new") return "new: you can still correct it (90 seconds)";
  if (it.state === "open" && l.wait && !it.go) return who ? `to do, ${who}, waits for your go` : "to do, waits for your go";
  if (it.state === "open") return who ? `to do, ${who}` : "to do, not handed out yet";
  if (it.state === "working") return `in progress, ${who}`;
  if (it.state === "finished") return `finished by ${who}, ${nameOf(l.keeper)} checks it`;
  return who ? `done, ${who}` : "done";
}

/** The list as text, a Markdown task list ("- [ ]", "- [x]" done): what the window shows and Copy copies. */
export function textOf(l: TodoView, nameOf: NameOf): string {
  const items = l.items.map((it) => `- [${it.state === "done" ? "x" : " "}] #${it.id} ${it.text} (${stateOf(it, l, nameOf)})${it.note ? `\n  - Note: ${it.note}` : ""}`);
  const pins = (l.sticky ?? []).map((t) => `> 🟨 ${t}`);
  return [`# ${l.title}`, "", `Kept by ${nameOf(l.keeper)} · ${l.done} of ${l.total} done${l.closed ? " · closed" : ""}`, "", ...(pins.length ? [...pins, ""] : []),
    ...(items.length ? items : ["(no items yet: what you ask for in the call or meeting is recorded here before anyone starts on it)"])].join("\n");
}

/** The list of one call or meeting, as the hub keeps it (null: it has none). */
export const fetchTodo = (room: string): Promise<TodoView | null> =>
  fetch(`/api/voice-lc/todo?room=${encodeURIComponent(room)}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => (j?.list as TodoView | undefined) ?? null, () => null);

/** "☑ 3/21": how far the list got; a click opens it. */
export const TodoChip = ({ count, onOpen, testid }: { count: { done: number; total: number }; onOpen: (e: MouseEvent) => void; testid: string }) => (
  <button type="button" className="btn btn-outline btn-success btn-xs font-semibold whitespace-nowrap" data-testid={testid} aria-keyshortcuts="Alt+3"
    title={`The todo list: ${count.done} of ${count.total} done (Alt+3)`} onClick={onOpen}>☑ {count.done}/{count.total}</button>
);

/** The list's first sticky note ("Next Action: Draft the CHANGELOG entry"), a yellow note: its label up to the colon in bold, two lines at
 * most; "+1": the others, in the list. A click opens the list. Nothing without one. */
export function StickyNote({ list, onOpen, style }: { list: TodoView; onOpen: () => void; style?: CSSProperties }) {
  const notes = list.sticky ?? [];
  if (!notes.length) return null;
  const m = /^([^:]{1,40}):\s*(\S[\s\S]*)$/.exec(notes[0]);
  return (
    <button type="button" data-testid="todo-sticky" onClick={onOpen} title={`${notes.map((t) => `🟨 ${t}`).join("\n")}\n(a click opens the todo list)`}
      className="flex items-start gap-1.5 min-w-0 max-w-xs text-left text-xs leading-snug rounded-sm px-2 py-1 shadow"
      style={{ background: "#fff68f", color: "#3d3500", border: "1px solid #ecd95a", ...style }}>
      <span aria-hidden="true">📌</span>
      <span data-testid="todo-sticky-text" className="min-w-0 overflow-hidden" style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflowWrap: "anywhere" }}>
        {m ? <><b>{m[1]}:</b> {m[2]}</> : notes[0]}</span>
      {notes.length > 1 && <span data-testid="todo-sticky-more" className="self-center rounded px-1" style={{ background: "#e6d34a" }}>+{notes.length - 1}</span>}
    </button>
  );
}

/** Whether the items of `room`'s list wait for the user's go: saved, and on at once in the call or meeting that holds it (`live`). */
async function saveWait(room: string, wait: boolean): Promise<{ list: TodoView; live: boolean }> {
  const r = await fetch("/api/voice-lc/todo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ room, wait }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.list) throw new Error(j.error || `the Agora answered ${r.status}`);
  return j;
}

export function TodoListModal({ list: given, nameOf, onClose }: { list: TodoView; nameOf: NameOf; onClose: () => void }) {
  const [slides, setSlides] = useState(false);
  const [max, setMax] = useState(false);
  const [at, setAt] = useState(0);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  // the checkbox: as the list says (the room sends it again as it changes), else as last saved here (a History list is not sent again)
  const [wait, setWait] = useState(!!given.wait);
  const [waitSeen, setWaitSeen] = useState(!!given.wait);
  if (!!given.wait !== waitSeen) { setWaitSeen(!!given.wait); setWait(!!given.wait); }
  const list: TodoView = wait === !!given.wait ? given : { ...given, wait: wait ? true : undefined };
  const n = list.items.length, i = Math.min(at, Math.max(0, n - 1)), cur = list.items[i];
  const switchWait = async (on: boolean) => {
    setSaving(true); setWait(on);
    try {
      const r = await saveWait(given.room, on);
      setWait(!!r.list.wait);
      setNote(`${r.live ? "Saved and on now" : "Saved, for when it goes on"}: ${on ? "the items wait for your go" : "the work starts by itself, 90 seconds after an item"}.`);
    } catch (e) { setWait(!on); setNote(`Not saved: ${(e as Error).message}`); }
    finally { setSaving(false); }
  };
  const copy = () => { void navigator.clipboard?.writeText(textOf(list, nameOf)).then(() => setNote("The list is copied."), () => setNote("Could not copy.")); };
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    keys.current = (e) => {
      if (e.defaultPrevented) return;
      if (e.key === "Escape" && !e.altKey && !e.ctrlKey && !e.metaKey) { e.preventDefault(); onClose(); return; }
      const letter = shortcutLetter(e);
      if (letter === "s") { e.preventDefault(); setSlides((v) => !v); }
      else if (letter === "m") { e.preventDefault(); setMax((v) => !v); }
      else if (slides && !e.altKey && !e.ctrlKey && !e.metaKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        e.preventDefault();
        setAt(e.key === "ArrowLeft" ? (e.shiftKey ? 0 : Math.max(0, i - 1)) : e.shiftKey ? Math.max(0, n - 1) : Math.min(n - 1, i + 1));
      }
    };
  });
  useEffect(() => {
    const f = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, []);
  return (
    <div className={`fixed inset-0 z-[80] flex items-center justify-center bg-black/45 ${max ? "" : "p-4"}`} role="dialog" aria-modal="true" aria-label="Todo list" data-testid="todo-list" onClick={onClose}>
      <div className={`bg-base-100 text-base-content shadow-xl w-full flex flex-col ${max ? "h-full" : "rounded-box max-w-3xl max-h-[92vh]"}`} data-testid="todo-list-box" onClick={(e) => e.stopPropagation()}>
        <div className="px-5 py-3 border-b border-base-300 flex flex-wrap items-center gap-2">
          <span className="font-semibold truncate" data-testid="todo-list-title">☑ {list.title}</span>
          <span className="text-xs opacity-60" data-testid="todo-list-summary" data-done={list.done} data-total={list.total}>· {list.done} of {list.total} done · {list.closed ? "closed" : "live"} · read-only</span>
          <span className="flex-1" />
          <label className="flex items-center gap-1.5 text-xs cursor-pointer select-none" data-testid="todo-list-wait"
            title={wait ? "Ticked: nobody starts an item until you say to do it. Untick: the work starts by itself, 90 seconds after an item" : "Tick: nobody starts an item until you say to do it. Now the work starts by itself, 90 seconds after an item"}>
            <input type="checkbox" className="checkbox checkbox-xs" data-testid="todo-list-wait-box" checked={wait} disabled={saving} onChange={(e) => { e.currentTarget.blur(); void switchWait(e.target.checked); }} />Wait for my go
          </label>
          <button type="button" className="btn btn-outline btn-xs" data-testid="todo-list-copy" onClick={copy}>Copy</button>
          <button type="button" className="btn btn-outline btn-xs" data-testid="todo-list-slides" aria-pressed={slides} aria-keyshortcuts="S" title={slides ? "Back to the text (S)" : "One item per slide (S)"} onClick={() => setSlides((v) => !v)}>
            {slides ? "☰ Text" : "▶ Slides"}<kbd className="kbd kbd-xs ml-1">S</kbd></button>
          <button type="button" className="btn btn-outline btn-xs" data-testid="todo-list-max" aria-pressed={max} aria-keyshortcuts="M" aria-label={max ? "Normal size" : "Full screen"} title={max ? "Normal size (M)" : "Full screen (M)"} onClick={() => setMax((v) => !v)}>
            {max ? "❐" : "⛶"}<kbd className="kbd kbd-xs ml-1">M</kbd></button>
          <button type="button" className="btn btn-sm btn-ghost btn-circle" aria-label="Close" data-testid="todo-list-close" onClick={onClose}>✕</button>
        </div>
        {slides ? (
          <div className="flex-1 min-h-0 flex flex-col p-6 gap-4" data-testid="todo-list-deck">
            {!cur ? <div className="m-auto opacity-60" data-testid="todo-slide-none">No items yet.</div> : (
              <>
                <div className="text-xs opacity-60" data-testid="todo-slide-stamp">☑ Todo #{cur.id} · {i + 1} of {n}</div>
                <div className={`text-2xl font-semibold ${cur.state === "done" ? "line-through opacity-70" : ""}`} data-testid="todo-slide-title">{cur.text}</div>
                <div><span className="badge text-white border-0" style={{ background: INK[cur.state] }} data-testid="todo-slide-state">{stateOf(cur, list, nameOf)}</span></div>
                {cur.note && <div className="text-sm opacity-80" data-testid="todo-slide-note">Note: {cur.note}</div>}
                <div className="mt-auto flex items-center gap-2">
                  <button type="button" className="btn btn-sm" data-testid="todo-slide-prev" disabled={i <= 0} aria-label="The item before" onClick={() => setAt(i - 1)}>←</button>
                  <div className="flex gap-1 flex-wrap">{list.items.map((it, j) => <button key={it.id} type="button" className={`btn btn-xs ${j === i ? "btn-primary" : "btn-ghost"}`} data-testid="todo-slide-dot" data-item={it.id} aria-current={j === i} onClick={() => setAt(j)}>#{it.id}</button>)}</div>
                  <button type="button" className="btn btn-sm ml-auto" data-testid="todo-slide-next" disabled={i >= n - 1} aria-label="The item after" onClick={() => setAt(i + 1)}>→</button>
                </div>
              </>
            )}
          </div>
        ) : <pre className="flex-1 min-h-0 overflow-auto px-5 py-4 text-sm whitespace-pre-wrap font-mono" data-testid="todo-list-text">{textOf(list, nameOf)}</pre>}
        {note && <div className="px-5 pb-3 text-xs" data-testid="todo-list-note">{note}</div>}
      </div>
    </div>
  );
}
