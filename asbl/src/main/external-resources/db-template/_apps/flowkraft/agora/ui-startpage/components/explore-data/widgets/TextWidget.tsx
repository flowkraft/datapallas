"use client";

import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { rowsForText } from "@/lib/explore-data/tile-places";
import { asDerivedWrite, useCanvasStore } from "@/lib/stores/canvas-store";

/**
 * A text block. Its tile grows with what is written in it, as its row does on the published page; it is made smaller by hand only.
 * A text longer than its tile fades out at the lower edge as long as there is more of it below.
 */
export function TextWidget({ widgetId, text }: { widgetId: string; text: string }) {
  const words = useRef<HTMLDivElement>(null);
  const written = useRef(text);
  useEffect(() => {
    if (written.current === text) return;
    written.current = text;
    const { widgets, updateLayout } = useCanvasStore.getState();
    const place = widgets.find((w) => w.id === widgetId)?.gridPosition;
    const rows = rowsForText(words.current?.offsetHeight ?? 0);
    if (place && rows > place.h) asDerivedWrite(() => updateLayout([{ i: widgetId, ...place, h: rows }]));
  }, [widgetId, text]);

  const box = useRef<HTMLDivElement>(null);
  const [isCut, setIsCut] = useState(false);
  const lookBelow = () => { if (box.current) setIsCut(box.current.scrollHeight - box.current.scrollTop - box.current.clientHeight > 6); };
  useEffect(() => {
    if (!box.current || !words.current) return;
    const watch = new ResizeObserver(lookBelow);
    watch.observe(box.current);
    watch.observe(words.current);
    return () => watch.disconnect();
  }, [!text]);

  if (!text) return <p id={`txtTextEmptyHint-${widgetId}`} className="flex h-full items-center justify-center p-2 text-[11px] text-base-content/60">Write its text in the panel on the right</p>;
  return (
    <div ref={box} onScroll={lookBelow} className={`px-3 py-1 h-full overflow-auto ${isCut ? "[mask-image:linear-gradient(black_calc(100%-1.25rem),transparent)]" : ""}`}>
      {/* Its headings in the font of the published page, not in the one of the Agora's own headings. */}
      <div ref={words} className="prose prose-sm max-w-none [&_:is(h1,h2,h3)]:font-sans! [&_:is(h1,h2,h3)]:tracking-normal!">
        <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
      </div>
    </div>
  );
}
