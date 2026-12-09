"use client";

import { useState } from "react";

/**
 * The line between two panes, dragged to make one bigger and the other smaller: side by side, the SQL panel and the
 * chat, the tables and the editor (ChatAgentPage, SqlPanel); one above the other (`orientation="horizontal"`), the
 * SQL editor and its rows. It looks like Workspaces' handles (app/workspaces/page.tsx), with a grip in the middle so it
 * is seen, and a grab zone a little wider than the line. `onDrag` gets the pointer's x as it moves (its y for a
 * horizontal line); the pointer stays caught while the button is down, over the editor or the rows too.
 */
export function ResizeHandle({ id, title, onDrag, orientation = "vertical" }: {
  id: string;
  title: string;
  onDrag: (clientPos: number) => void;
  orientation?: "vertical" | "horizontal";
}) {
  const [dragging, setDragging] = useState(false);
  const sideBySide = orientation === "vertical";
  const stop = () => {
    setDragging(false);
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
  };
  return (
    <div
      id={id}
      role="separator"
      aria-orientation={orientation}
      title={title}
      className={`group relative z-10 shrink-0 touch-none transition-colors ${sideBySide ? "w-1 cursor-col-resize" : "h-1 cursor-row-resize"} ${dragging ? "bg-primary" : "bg-base-300 hover:bg-primary"}`}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        setDragging(true);
        document.body.style.cursor = sideBySide ? "col-resize" : "row-resize";
        document.body.style.userSelect = "none";
      }}
      onPointerMove={(e) => { if (dragging) onDrag(sideBySide ? e.clientX : e.clientY); }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
    >
      <span className={`absolute ${sideBySide ? "inset-y-0 -left-1.5 -right-1.5" : "inset-x-0 -top-1.5 -bottom-1.5"}`} />
      <span className={`pointer-events-none absolute left-1/2 top-1/2 ${sideBySide ? "h-10 w-1.5" : "h-1.5 w-10"} -translate-x-1/2 -translate-y-1/2 rounded-full transition-colors ${dragging ? "bg-primary" : "bg-base-content/40 group-hover:bg-primary"}`} />
    </div>
  );
}
