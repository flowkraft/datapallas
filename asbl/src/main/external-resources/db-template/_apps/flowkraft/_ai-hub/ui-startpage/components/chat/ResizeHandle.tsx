"use client";

import { useState } from "react";

/**
 * The line between two panes side by side, dragged to make one wider and the other narrower: the SQL panel and the
 * chat, the tables and the editor (ChatAgentPage, SqlPanel). It looks like Workspaces' handles (app/workspaces/page.tsx),
 * with a grip in the middle so it is seen, and a grab zone a little wider than the line. `onDrag` gets the
 * pointer's x as it moves; the pointer stays caught while the button is down, over the editor or the rows too.
 */
export function ResizeHandle({ id, title, onDrag }: { id: string; title: string; onDrag: (clientX: number) => void }) {
  const [dragging, setDragging] = useState(false);
  const stop = () => {
    setDragging(false);
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
  };
  return (
    <div
      id={id}
      role="separator"
      aria-orientation="vertical"
      title={title}
      className={`group relative z-10 w-1 shrink-0 cursor-col-resize touch-none transition-colors ${dragging ? "bg-primary" : "bg-base-300 hover:bg-primary"}`}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        setDragging(true);
        document.body.style.cursor = "col-resize";
        document.body.style.userSelect = "none";
      }}
      onPointerMove={(e) => { if (dragging) onDrag(e.clientX); }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
    >
      <span className="absolute inset-y-0 -left-1.5 -right-1.5" />
      <span className={`pointer-events-none absolute left-1/2 top-1/2 h-10 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full transition-colors ${dragging ? "bg-primary" : "bg-base-content/40 group-hover:bg-primary"}`} />
    </div>
  );
}
