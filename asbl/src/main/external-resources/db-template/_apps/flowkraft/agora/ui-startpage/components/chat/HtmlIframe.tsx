"use client";

import { useEffect, useRef, useState } from "react";
import { lockedFrame, type LockedFrame } from "@/lib/locked-frame";
import { useDebouncedValue } from "@/lib/chat/useDebouncedValue";

/** Self-contained HTML of an answer (mockups, Mermaid, Chart.js, D3…) in the locked frame the Canvas draws a person's own HTML in,
 *  as high as its content. Runs entirely client-side. Streaming-safe: the content is debounced so a fence still being streamed
 *  is drawn at most ~2×/s, not once per token delta. */
export function HtmlIframe({
  content,
  label,
  onFullScreen,
  fullScreenButtonId,
  kind = "html",
}: {
  content: string;
  label: string;
  onFullScreen: () => void;
  fullScreenButtonId?: string;
  /** What it shows (html, svg), as `data-kind` for the specs. */
  kind?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<LockedFrame>(null);
  const [height, setHeight] = useState(0);
  const [stopped, setStopped] = useState("");
  const settled = useDebouncedValue(content, 450);

  useEffect(() => {
    if (!box.current) return;
    const drawn = lockedFrame(box.current, {
      title: label,
      tellHeight: setHeight,
      tell: ({ isStopped, mistake }) => setStopped(isStopped ? mistake!.says : ""),
    });
    frame.current = drawn;
    return () => drawn.end();
  }, [label]);
  useEffect(() => { frame.current?.show({ html: settled }); }, [settled, label]);

  return (
    <div className="overflow-hidden rounded-xl border" data-testid="md-html-frame" data-kind={kind}>
      <div className="flex justify-between items-center px-3 py-1.5 text-xs text-base-content/60 border-b bg-base-200/50">
        <span>{label}</span>
        <button
          id={fullScreenButtonId}
          data-testid="md-html-frame-fullscreen"
          onClick={onFullScreen}
          className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs transition-colors hover:bg-base-200"
        >
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="h-3 w-3"><path strokeLinecap="round" strokeLinejoin="round" d="M13.5 6H5.25A2.25 2.25 0 0 0 3 8.25v10.5A2.25 2.25 0 0 0 5.25 21h10.5A2.25 2.25 0 0 0 18 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" /></svg> View Full Screen
        </button>
      </div>
      {/* White, like the page it was written for: an answer knows nothing of the theme. */}
      <div ref={box} data-testid="md-html-frame-iframe" className="relative w-full bg-white" style={{ height: Math.max(200, height), colorScheme: "light" }} />
      {stopped && <p role="alert" className="border-t px-3 py-1.5 text-xs">{stopped}</p>}
    </div>
  );
}
