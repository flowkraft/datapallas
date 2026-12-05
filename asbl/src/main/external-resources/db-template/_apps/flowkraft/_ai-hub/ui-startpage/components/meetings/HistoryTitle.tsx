"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Sure } from "@/components/shared/Sure";
import { titleKey, type TitleMode } from "@/lib/voice/historyTitle";

/*
 * The name of a call or meeting in the History list, renamed in place.
 *  - A short click is not ours: it goes on to the row (it opens the transcript).
 *  - Press and hold the name (HOLD_MS) to edit it: a thin bar fills under the name while you hold; letting go early, or moving away, is only a
 *    click or a scroll. The pencil next to the name does the same for a keyboard.
 *  - Editing: Enter asks "Save the new name? Yes No"; Yes saves (an empty name takes the original back), No goes back to the text, Esc leaves
 *    without saving. Nothing is saved before the Yes. The field's Enter and Esc stay in the field (titleKey): the row's Enter opens the transcript.
 */
export const HOLD_MS = 600;
const MOVE_PX = 8;
const MAX = 200;

export function HistoryTitle({ room, title, onSaved, onError }: { room: string; title: string; onSaved: () => void; onError: (m: string) => void }) {
  const [mode, setMode] = useState<TitleMode>("show");
  const [holding, setHolding] = useState(false);
  const [draft, setDraft] = useState(title);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const from = useRef<{ x: number; y: number } | null>(null);
  const field = useRef<HTMLInputElement | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  useEffect(() => { if (mode === "edit") field.current?.focus(); }, [mode]);

  const stop = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; from.current = null; setHolding(false); };
  const start = () => { setDraft(title); setMode("edit"); setTimeout(() => field.current?.select(), 0); };
  // the click that ends a long press must not open the transcript
  const swallowNextClick = () => {
    const eat = (e: MouseEvent) => { e.stopPropagation(); e.preventDefault(); };
    const off = () => { window.removeEventListener("click", eat, true); window.removeEventListener("pointerup", released, true); window.removeEventListener("pointercancel", released, true); };
    const released = () => setTimeout(off, 60);
    window.addEventListener("click", eat, true);
    window.addEventListener("pointerup", released, true);
    window.addEventListener("pointercancel", released, true);
  };
  const down = (e: PointerEvent) => {
    if (mode !== "show" || (e.pointerType === "mouse" && e.button !== 0)) return;
    from.current = { x: e.clientX, y: e.clientY };
    setHolding(true);
    timer.current = setTimeout(() => { stop(); swallowNextClick(); start(); }, HOLD_MS);
  };
  const move = (e: PointerEvent) => { const f = from.current; if (f && Math.hypot(e.clientX - f.x, e.clientY - f.y) > MOVE_PX) stop(); };

  const save = async () => {
    setMode("saving");
    try {
      const r = await fetch("/api/voice-lc/history", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ room, title: draft }) });
      if (!r.ok) { const j = await r.json().catch(() => ({})); onError(String(j.error || `The name could not be saved (${r.status}).`)); setMode("edit"); return; }
      setMode("show");
      onSaved();
    } catch { onError("The name could not be saved: the Agora did not answer."); setMode("edit"); }
  };
  const asked = () => { if (draft.replace(/\s+/g, " ").trim() === title.trim()) setMode("show"); else setMode("sure"); };

  if (mode === "show") {
    return (
      <span className="inline-flex items-baseline gap-1" data-testid="history-title">
        <span data-testid="history-title-text" className="relative select-none" title="Press and hold to rename"
          onPointerDown={down} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onPointerMove={move} onContextMenu={(e) => { if (holding) e.preventDefault(); }}>
          {title}
          {holding && <span aria-hidden="true" className="absolute left-0 -bottom-0.5 h-0.5 bg-primary rounded" style={{ animation: `ht-fill ${HOLD_MS}ms linear forwards` }} />}
        </span>
        <style>{"@keyframes ht-fill { from { width: 0 } to { width: 100% } }"}</style>
        <button type="button" className="btn btn-ghost btn-xs px-1 opacity-60" data-testid="history-title-edit" aria-label="Rename" title="Rename (or press and hold the name)" onClick={(e) => { e.stopPropagation(); start(); }}>✎</button>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-2 flex-wrap" data-testid="history-title-editor" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
      <input ref={field} className="input input-bordered input-xs" style={{ width: "min(34ch, 60vw)" }} data-testid="history-title-input" maxLength={MAX} value={draft} readOnly={mode !== "edit"}
        placeholder="Name (empty: the original name)" aria-label="New name" title="Enter to save, Esc to leave" onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          const k = titleKey(e.key, mode, e.nativeEvent.isComposing);
          if (!k.own) return;
          e.preventDefault(); e.stopPropagation();
          if (k.to === "ask") asked(); else setMode(k.to);
        }} />
      {mode === "edit" && <button type="button" className="btn btn-outline btn-xs" data-testid="history-title-cancel" onClick={() => setMode("show")}>Cancel</button>}
      {mode === "sure" && <Sure text={draft.trim() ? "Save the new name?" : "Go back to the original name?"} onYes={() => void save()} onNo={() => setMode("edit")} />}
      {mode === "saving" && <span className="loading loading-spinner loading-xs" role="status" aria-label="Saving" />}
    </span>
  );
}
