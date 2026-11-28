"use client";

import type { BoardSlide } from "@/lib/hub-window/boardSlides";
import { Key } from "./Key";

/*
 * An agent's Kanban board as slides (a slide deck in the AI Hub's look): the slide's stamp in its column's colour ("DOING 1 of 3"), the
 * strip of all the slides with ‹ Previous / Next › around it (a click on the strip jumps), and the card: its title (a blocked card's red line,
 * its priority), its lines, its own lines, its plan tags (a click opens that TODO on the Plans tab) and its other tags. Read only.
 */
const DONE_INK = "#15803d";

export function Stamp({ text, ink, testid = "board-slide-stamp", tilt = -1.5 }: { text: string; ink: string; testid?: string; tilt?: number }) {
  return (
    <span data-testid={testid} className="inline-block rounded-md px-2.5 py-px text-xs font-bold uppercase tracking-widest whitespace-nowrap bg-white"
      style={{ border: `2px solid ${ink}`, color: ink, transform: `rotate(${tilt}deg)` }}>{text}</span>
  );
}

export function BoardDeck({ slides, i, onGo, onPlan }: { slides: BoardSlide[]; i: number; onGo: (n: number) => void; onPlan: (path: string, todo?: number) => void }) {
  const cur = slides[i];
  if (!cur) return null;
  const last = slides.length - 1;
  const blocked = cur.lines.find((l) => l.tone === "blocked");
  return (
    <div className="flex flex-col min-h-0 flex-1 gap-2" data-testid="board-deck">
      <div className="flex items-center gap-2 flex-wrap">
        <Stamp ink={cur.ink} text={cur.stamp} />
        <span className="text-xs opacity-60" data-testid="board-slide-count">{i + 1} / {slides.length}</span>
      </div>
      <div className="flex items-center gap-2">
        <button type="button" className="btn btn-outline btn-xs" data-testid="board-slide-prev" disabled={i <= 0} onClick={() => onGo(i - 1)}
          title="The slide before (←; Shift+← the first)" aria-keyshortcuts="ArrowLeft">‹ Previous</button>
        <div className="flex flex-1 gap-1 items-center" aria-label="The slides">
          {slides.map((x, j) => (
            <button key={x.key} type="button" data-testid="board-slide-dot" data-column={x.column} aria-current={j === i} aria-label={x.dot} title={`${x.dot}: ${x.title}`} onClick={() => onGo(j)}
              className="border-0 p-0 rounded-full" style={{ flex: 1, minWidth: 4, height: j === i ? 10 : 6, background: x.ink, opacity: j === i ? 1 : x.done ? 0.2 : 0.35 }} />
          ))}
        </div>
        <button type="button" className="btn btn-outline btn-xs" data-testid="board-slide-next" disabled={i >= last} onClick={() => onGo(i + 1)}
          title="The next slide (→; Shift+→ the last)" aria-keyshortcuts="ArrowRight">Next ›</button>
      </div>
      <div data-testid="board-slide" data-column={cur.column} className="relative rounded-md overflow-auto flex-1 flex flex-col justify-center text-gray-900"
        style={{ minHeight: 160, borderLeft: `6px solid ${cur.ink}`, background: cur.tint, padding: "clamp(20px, 4vw, 48px)" }}>
        <span aria-hidden="true" className="absolute right-7 bottom-0 font-extrabold leading-none select-none pointer-events-none"
          style={{ fontSize: "clamp(5rem, 13vw, 9rem)", color: cur.ink, opacity: 0.07 }}>{cur.n}</span>
        {cur.done && <span className="absolute top-4 right-6"><Stamp testid="board-slide-done" ink={DONE_INK} tilt={4} text="Done ✓" /></span>}
        <div className="relative max-w-4xl">
          <div data-testid="board-slide-title" className="font-semibold leading-snug" style={{ fontSize: "clamp(1.4rem, 2.6vw, 2.2rem)", color: cur.done ? "#6b7280" : undefined, textDecoration: cur.done ? "line-through" : undefined }}>
            {cur.priority === "high" && <span className="text-red-700 mr-2" title="High priority">▲</span>}
            {cur.priority === "low" && <span className="text-gray-500 mr-2" title="Low priority">▽</span>}
            {cur.title}
          </div>
          {blocked && <div className="mt-2 rounded px-2 py-1 bg-red-100 text-red-800 text-sm" data-testid="board-slide-blocked">🚩 Blocked by: {blocked.text}</div>}
          {cur.lines.filter((l) => l.tone !== "blocked").length > 0 && (
            <dl className="mt-3 grid gap-x-3 gap-y-1 text-sm" style={{ gridTemplateColumns: "max-content 1fr" }} data-testid="board-slide-lines">
              {cur.lines.filter((l) => l.tone !== "blocked").map((l) => (
                <div key={l.label} className="contents"><dt className="font-semibold" style={{ color: cur.ink }}>{l.label}</dt><dd className="m-0 break-words">{l.text}</dd></div>
              ))}
            </dl>
          )}
          {cur.notes.length > 0 && <div className="mt-3 text-sm whitespace-pre-wrap" data-testid="board-slide-notes">{cur.notes.join("\n")}</div>}
          {(cur.plans.length > 0 || cur.tags.length > 0) && (
            <div className="mt-3 flex flex-wrap gap-2" data-testid="board-slide-tags">
              {cur.plans.map((p) => p.path ? (
                <button key={p.tag} type="button" className="badge badge-outline gap-1 h-auto py-1 text-left" data-testid="board-slide-plan" data-path={p.path} data-todo={p.todo}
                  style={{ borderColor: cur.ink, color: cur.ink }} title={`:${p.tag}:\n${p.title}: TODO ${p.todo} of ${p.of}${p.done ? " (ticked)" : ""}\nOpens it on the Plans tab`} onClick={() => onPlan(p.path!, p.todo)}>
                  🗂️ {p.title} · TODO {p.todo}{p.done ? " ✓" : ""}
                </button>
              ) : (
                <span key={p.tag} className="badge badge-warning h-auto py-1" data-testid="board-slide-plan-bad" title={p.problem}>:{p.tag}: links no TODO</span>
              ))}
              {cur.tags.map((t) => <span key={t} className="badge badge-ghost" data-testid="board-slide-tag">:{t}:</span>)}
            </div>
          )}
        </div>
      </div>
      <div className="text-xs opacity-60" data-testid="board-slide-keys"><Key k="Shift+←" /><Key k="Shift+→" /> first / last</div>
    </div>
  );
}
