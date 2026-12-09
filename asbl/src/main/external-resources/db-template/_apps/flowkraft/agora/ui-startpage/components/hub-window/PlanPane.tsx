"use client";

import { Fragment, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MutableRefObject, type ReactNode } from "react";
import { toast } from "sonner";
import { KIND_COLOR, editText, parse, slidesOf, withEdit, type Part, type Slide } from "@/lib/hub-window/planSlides";
import { planRead, type PlanFile, type TodoCard } from "@/lib/hub-window/planView";
import { COLUMN_LOOK } from "@/lib/hub-window/boardSlides";
import type { KeyAction } from "@/lib/hub-window/windowKeys";
import { slideAfter } from "@/lib/hub-window/windowKeys";
import { planSlideSpoken } from "@/lib/voice/readText";
import { Stamp } from "./BoardDeck";
import { ReadAloudBar, useReadAloud } from "./ReadAloud";
import { Key } from "./Key";

/*
 * One plan on the Agora window's Plans tab (its file: /api/agent-plans/file). The Slides view at first: one part at a time (planSlides.ts:
 * the plan's top, Goal, Context, each TODO), its kind's stamp ("TODO 3 of 12") and colour, ‹ Previous / Next › around the strip of all the
 * parts (a click jumps), ← → and Shift+← Shift+→; S the whole plan instead, and back. W (or ✎) edits the part shown (in the whole plan: all
 * of it) in place: "● Not saved" while it differs, Ctrl+S saves, Esc, Alt+W or ✎ ends the edit and saves; a plan an agent changed meanwhile
 * is not overwritten (the save says so). The plan as it is now shows within a few seconds when an agent changes it (it ticks a TODO), except
 * while it is edited. A TODO's slide has the Kanban cards that link it (their plan tags). "Implement" asks the plan's agent, in its chat box,
 * to implement the open TODOs (decision 39), after "Sure?". R reads the slide shown aloud in the voice of the plan's agent (`agent`), its words
 * lit (ReadAloud.tsx). `onView` is told the slide shown, for the "looking at" block.
 */
const POLL_MS = 4000;
const INLINE = /(`[^`]+`|\*\*[^*]+\*\*|__[^_]+__|\[[^\]]+\]\([^)\s]+\))/g;

/** A line's inline marks: `code`, **bold**, [links](…) (a web link opens in a new tab; any other shows its target on hover). */
function inline(text: string): ReactNode[] {
  return text.split(INLINE).filter(Boolean).map((t, i) => {
    if (/^`[^`]+`$/.test(t)) return <code key={i} className="px-1 rounded bg-base-200 text-[0.9em]">{t.slice(1, -1)}</code>;
    if (/^(\*\*|__).+\1$/.test(t)) return <strong key={i}>{t.slice(2, -2)}</strong>;
    const a = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(t);
    if (a) return /^https?:\/\//.test(a[2]) ? <a key={i} href={a[2]} target="_blank" rel="noopener noreferrer" className="link" data-testid="plan-md-link">{a[1]}</a> : <span key={i} title={a[2]} className="underline decoration-dotted" data-testid="plan-md-ref">{a[1]}</span>;
    return <Fragment key={i}>{t.split("\n").map((x, j) => (j ? [<br key={`b${j}`} />, x] : x))}</Fragment>;
  });
}

/** A part's markdown shown to be read: headings, paragraphs, lists with their TODO boxes, quotes, tables and code as written. */
export function PlanMd({ text }: { text: string }) {
  return (
    <>
      {parse(text).map((l, i) => {
        if (l.t === "h") return <div key={i} className={l.level === 1 ? "text-2xl font-bold mb-2" : l.level === 2 ? "text-xl font-semibold mb-2" : "font-semibold mb-1"}>{inline(l.text)}</div>;
        if (l.t === "p") return <p key={i} className="mb-2">{inline(l.text)}</p>;
        if (l.t === "li") return (
          <div key={i} className="flex gap-2 mb-1" style={{ paddingLeft: `${l.depth * 1.5}em` }}>
            <span className="opacity-60 text-right shrink-0" style={{ minWidth: "1.3em" }}>{l.box ? (l.box === "done" ? "☑" : "☐") : l.mark}</span>
            <div className={l.box === "done" ? "opacity-60" : undefined}>{inline(l.text)}</div>
          </div>
        );
        if (l.t === "quote") return <div key={i} className="border-l-4 border-base-300 pl-2 mb-2 text-sm opacity-80">{inline(l.text)}</div>;
        return <pre key={i} className="text-sm bg-white border border-base-300 rounded p-2 mb-2 overflow-x-auto" style={{ whiteSpace: l.t === "code" ? "pre-wrap" : "pre" }}>{l.text}</pre>;
      })}
    </>
  );
}

function KindStamp({ slide }: { slide: Slide }) {
  return <Stamp testid="plan-slide-stamp" ink={KIND_COLOR[slide.kind].ink} text={`${slide.label}${slide.todo?.done ? " · done ✓" : ""}`} />;
}

type Edit = { part?: Part; draft: string; base: string };
export type PlanPaneKeys = MutableRefObject<((a: KeyAction) => boolean) | null>;

export function PlanPane({ path, todo, ask, agent, agentName, cards, keysRef, active, onView, onImplement, onGone }: {
  path: string; todo?: number; ask?: number; agent: string; agentName: string; cards: Map<number, TodoCard[]>; keysRef: PlanPaneKeys; active: boolean;
  onView: (slide?: { n: number; of: number; text: string }) => void; onImplement: (open: number) => void; onGone: () => void;
}) {
  const [file, setFile] = useState<PlanFile | null | undefined>(undefined); // undefined: loading; null: not there
  const [err, setErr] = useState("");
  const [view, setView] = useState<"slides" | "whole">("slides");
  const [slide, setSlide] = useState(0);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [seenAsk, setSeenAsk] = useState<number | undefined>(undefined);
  const box = useRef<HTMLDivElement>(null);
  // the plan as shown, for the reads below: they tell the user once when it changed, not inside setFile (React may call that twice)
  const fileNow = useRef(file);
  useEffect(() => { fileNow.current = file; }, [file]);

  // the plan, read now; then again every few seconds while shown and not edited: an agent's change shows
  const editing = !!edit;
  useEffect(() => {
    let live = true;
    const read = async (first: boolean) => {
      try {
        const r = await fetch(`/api/agent-plans/file?path=${encodeURIComponent(path)}`, { cache: "no-store" });
        const j = await r.json().catch(() => ({}));
        if (!live) return;
        if (!r.ok) { if (first || r.status === 404) { setFile(null); setErr(j.error || `the Agora answered ${r.status}`); if (r.status === 404 && !first) onGone(); } return; }
        setErr("");
        if (planRead(fileNow.current, j as PlanFile, first).changed) toast.info("The plan changed: shown as it is now");
        setFile((f) => planRead(f, j as PlanFile, first).file);
      } catch { if (live && first) { setFile(null); setErr("Could not reach the Agora."); } }
    };
    const t0 = setTimeout(() => void read(true), 0);
    const t = active && !editing ? setInterval(() => { if (document.visibilityState === "visible") void read(false); }, POLL_MS) : undefined;
    return () => { live = false; clearTimeout(t0); if (t) clearInterval(t); };
  }, [path, active, editing]); // eslint-disable-line react-hooks/exhaustive-deps -- onGone: the list's own, read again

  const slides = useMemo(() => (file ? slidesOf(file.text) : []), [file]);
  const at = Math.min(slide, Math.max(0, slides.length - 1));
  // a TODO asked for (a board card's tag): its slide, once the plan is there (adjusted while rendering, as React advises)
  if (file && ask !== undefined && ask !== seenAsk) {
    setSeenAsk(ask);
    const k = slides.findIndex((s) => s.todo?.n === todo);
    if (k >= 0) { setSlide(k); setView("slides"); }
  }
  const shown = view === "slides" ? slides[at] : undefined;
  const spoken = useMemo(() => (shown && !edit ? planSlideSpoken(shown.text) : ""), [shown, edit]);
  const nextSpoken = useMemo(() => (shown && slides[at + 1] ? planSlideSpoken(slides[at + 1].text) : undefined), [shown, slides, at]);
  const reader = useReadAloud(`plan:${path}#${at}:${view}`, agent, spoken, nextSpoken);
  useEffect(() => { onView(shown ? { n: at + 1, of: slides.length, text: shown.text } : undefined); }, [shown, at, slides.length, onView]);
  useEffect(() => { if (!editing) box.current?.scrollTo(0, 0); }, [at, view, editing]);

  const go = (i: number) => setSlide(Math.max(0, Math.min(slides.length - 1, i)));
  const startEdit = () => {
    if (!file) return;
    const s = view === "slides" ? slides[at] : undefined, part = s ? { from: s.from, to: s.to } : undefined, t = editText(file.text, part);
    setAsking(false); setErr(""); setEdit({ part, draft: t, base: t });
  };
  const save = async (): Promise<boolean> => {
    if (!file || !edit || busy) return false;
    if (edit.draft === edit.base) return true;
    const w = withEdit(file.text, edit.draft, edit.part);
    setBusy(true); setErr("");
    try {
      const r = await fetch("/api/agent-plans/file", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path, text: w.text, version: file.version }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(j.error || `the Agora answered ${r.status}`); return false; }
      setFile(j as PlanFile);
      setEdit((e) => (e ? { part: e.part ? { from: e.part.from, to: w.to } : undefined, draft: e.draft, base: e.draft } : e));
      toast.success("Saved");
      return true;
    } catch { setErr("Could not reach the Agora: not saved."); return false; } finally { setBusy(false); }
  };
  const stopEdit = async () => { if (await save()) setEdit(null); };
  const toggleView = () => { if (!editing) setView((v) => (v === "slides" ? "whole" : "slides")); };

  // closed (another plan, the window) while edited: the changes are saved all the same
  const pending = useRef<() => void>(() => {});
  useEffect(() => {
    pending.current = () => {
      if (!file || !edit || edit.draft === edit.base) return;
      void fetch("/api/agent-plans/file", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path, text: withEdit(file.text, edit.draft, edit.part).text, version: file.version }) })
        .then(async (r) => (r.ok ? toast.success("Saved") : toast.error(`The plan was not saved: ${(await r.json().catch(() => ({}))).error || r.status}`)))
        .catch(() => toast.error("The plan was not saved: could not reach the Agora."));
    };
  });
  useEffect(() => () => pending.current(), []);

  // the window's keys on the Plans tab (windowKeys.ts): ← → Shift+← Shift+→, S, W
  useEffect(() => {
    keysRef.current = (a) => {
      if (!file) return false;
      if (a === "plan-edit") { if (editing) void stopEdit(); else startEdit(); return true; }
      if (editing) return false;
      if (a === "plan-view") { toggleView(); return true; }
      if (a === "read") { if (view === "slides") reader.toggle(); return true; }
      if (view === "slides" && (a === "prev" || a === "next" || a === "first" || a === "last")) { go(slideAfter(a, at, slides.length)); return true; }
      return false;
    };
  });
  useEffect(() => () => { keysRef.current = null; }, [keysRef]);

  const onEditorKey = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    const ch = e.key.length === 1 ? e.key.toLowerCase() : "";
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && ch === "s") { e.preventDefault(); void save(); return; }
    if ((e.key === "Escape" && !e.ctrlKey && !e.metaKey && !e.altKey) || (e.altKey && !e.ctrlKey && !e.metaKey && e.code === "KeyW")) { e.preventDefault(); void stopEdit(); }
  };

  if (file === undefined) return <div className="m-auto" data-testid="plan-loading"><span className="loading loading-spinner" /></div>;
  if (file === null) return <div className="alert alert-error text-sm" role="alert" data-testid="plan-error">{err || "The plan is not there."}</div>;
  const open = file.total - file.done, dirty = !!edit && edit.draft !== edit.base;
  const editor = edit && (
    <textarea className="textarea textarea-bordered font-mono text-sm w-full flex-1 min-h-[160px]" data-testid="plan-text" data-plan-editor="true" autoFocus readOnly={busy}
      value={edit.draft} onChange={(e) => { const v = e.target.value; setEdit((x) => (x ? { ...x, draft: v } : x)); }} onKeyDown={onEditorKey}
      aria-label={edit.part ? "This part of the plan" : "The plan"} style={dirty ? { borderColor: "#fd7e14", boxShadow: "0 0 0 .2rem rgba(253,126,20,.25)" } : undefined} />
  );
  const linked = shown?.todo ? cards.get(shown.todo.n) ?? [] : [];
  const c = shown ? KIND_COLOR[shown.kind] : undefined, last = slides.length - 1;
  return (
    <div className="flex flex-col flex-1 min-h-0 min-w-0 gap-2" data-testid="plan" data-path={file.path}>
      <div className="flex items-center gap-2 flex-wrap">
        <input type="text" readOnly className="input input-bordered input-xs font-mono flex-1 min-w-[12rem]" value={file.path} data-testid="plan-path" aria-label="The plan's file" onFocus={(e) => e.currentTarget.select()} />
        <span className="text-xs opacity-70" data-testid="plan-todos">{agentName} · {file.done}/{file.total} TODOs done</span>
        {open > 0 && !editing && (
          <button type="button" className="btn btn-success btn-xs" data-testid="plan-implement" disabled={asking} onClick={() => setAsking(true)}
            title={`Implement: ${agentName} works through the ${open} open TODO${open === 1 ? "" : "s"} in its chat box, ticking each one in the plan`}>▶ Implement</button>
        )}
      </div>
      {asking && (
        <div className="flex items-center justify-end gap-2 text-sm" data-testid="plan-implement-sure">
          <span>Sure? Ask {agentName} to implement the {open} open TODO{open === 1 ? "" : "s"} of this plan?</span>
          <button type="button" className="btn btn-success btn-xs" data-testid="plan-implement-yes" onClick={() => { setAsking(false); onImplement(open); }}>Yes</button>
          <button type="button" className="btn btn-outline btn-xs" data-testid="plan-implement-no" onClick={() => setAsking(false)}>No</button>
        </div>
      )}
      <div className="flex items-center gap-2 flex-wrap">
        {view === "slides" && shown && <KindStamp slide={shown} />}
        {view === "slides" && <span className="text-xs opacity-60" data-testid="plan-slide-count">{at + 1} / {slides.length}</span>}
        <span className="flex-1 flex flex-wrap gap-1 justify-center" data-testid="plan-slide-cards">
          {linked.map((k) => (
            <span key={`${k.agent}:${k.title}`} className="badge badge-outline gap-1 h-auto py-1" data-testid="plan-todo-card" data-agent={k.agent} data-column={k.column}
              style={{ borderColor: COLUMN_LOOK[k.column].ink, color: COLUMN_LOOK[k.column].ink }} title={`:${k.tag}:\nThe card of ${k.agent}'s Kanban board that links this TODO (${COLUMN_LOOK[k.column].word})`}>
              {COLUMN_LOOK[k.column].icon} {k.title}
            </span>
          ))}
        </span>
        {editing && dirty && <span className="badge badge-warning" data-testid="plan-dirty" title="Changed, not saved yet: Ctrl+S saves; ending the edit saves too">● Not saved</span>}
        {editing && <span className="text-xs opacity-70" data-testid="plan-save-key"><Key k="Ctrl+S" /> save</span>}
        {!editing && (
          <button type="button" className="btn btn-outline btn-xs" data-testid="plan-view-toggle" aria-pressed={view === "slides"} aria-keyshortcuts="S" onClick={toggleView}
            title={view === "slides" ? "The whole plan (S)" : "One part at a time: the goal, the context, each TODO (S)"}>{view === "slides" ? "☰ Whole plan" : "▶ Slides"}<Key k="S" /></button>
        )}
        <button type="button" className={`btn btn-xs ${editing ? "btn-secondary" : "btn-outline"}`} data-testid="plan-edit" aria-pressed={editing} aria-keyshortcuts={editing ? "Escape" : "W"} disabled={busy}
          title={editing ? "End the edit: the changes are saved (Esc or Alt+W)" : view === "slides" ? "Change this part of the plan (W)" : "Change the plan (W)"}
          onClick={() => (editing ? void stopEdit() : startEdit())}>✎{editing ? " Editing" : ""}<Key k={editing ? "Esc" : "W"} /></button>
      </div>
      {view === "slides" && (
        <div className="flex items-center gap-2">
          <button type="button" className="btn btn-outline btn-xs" data-testid="plan-slide-prev" disabled={editing || at <= 0} onClick={() => go(at - 1)} title="The part before (←; Shift+← the first)" aria-keyshortcuts="ArrowLeft">‹ Previous</button>
          <div className="flex flex-1 gap-1 items-center" aria-label="The parts of the plan">
            {slides.map((x, j) => (
              <button key={j} type="button" data-testid="plan-slide-dot" data-kind={x.kind} aria-current={j === at} aria-label={x.label} title={x.label + (x.todo?.done ? " (done)" : "")} disabled={editing} onClick={() => go(j)}
                className="border-0 p-0 rounded-full" style={{ flex: 1, minWidth: 4, height: j === at ? 10 : 6, background: KIND_COLOR[x.kind].ink, opacity: j === at ? 1 : 0.3 }} />
            ))}
          </div>
          <button type="button" className="btn btn-outline btn-xs" data-testid="plan-slide-next" disabled={editing || at >= last} onClick={() => go(at + 1)} title="The next part (→; Shift+→ the last)" aria-keyshortcuts="ArrowRight">Next ›</button>
        </div>
      )}
      {view === "slides" && !editing && <ReadAloudBar r={reader} name={agentName} />}
      <div ref={box} data-testid={view === "slides" ? "plan-slide" : "plan-whole"} data-kind={shown?.kind} className="rounded-md overflow-auto flex-1 min-h-0 flex flex-col text-gray-900"
        style={view === "slides" && c ? { borderLeft: `6px solid ${c.ink}`, background: c.tint, padding: "16px 24px", lineHeight: 1.6 } : { border: "1px solid #dee2e6", background: "#fff", padding: "12px 16px", lineHeight: 1.6 }}>
        {editor ?? (view === "slides" ? (shown ? <div className="max-w-4xl"><PlanMd text={shown.text} /></div> : <p className="opacity-60">This plan has no parts to show.</p>)
          : <div className="max-w-4xl"><PlanMd text={file.text} /></div>)}
      </div>
      {err && <div className="text-sm text-error" data-testid="plan-error">{err}</div>}
      {!editing && view === "slides" && <div className="text-xs opacity-60" data-testid="plan-keys"><Key k="Shift+←" /><Key k="Shift+→" /> first / last</div>}
    </div>
  );
}
