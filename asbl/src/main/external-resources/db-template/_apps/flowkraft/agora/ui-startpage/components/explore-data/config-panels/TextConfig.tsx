"use client";

// A text block: its words, and buttons that write the markdown for whoever does not know it.
import { useEffect, useRef } from "react";
import { withMark, type Mark } from "@/lib/explore-data/text-format";
import { asOwnStep, type WidgetDisplayConfig } from "@/lib/stores/canvas-store";

const MARKS: { mark: Mark; label: string; face: React.ReactNode }[] = [
  { mark: "heading", label: "Heading", face: <span className="font-semibold">H</span> },
  { mark: "bold", label: "Bold", face: <b>B</b> },
  { mark: "italic", label: "Italic", face: <i className="font-serif">I</i> },
  // Heroicons: list-bullet, link
  { mark: "list", label: "List", face: <Icon d="M8.25 6.75h12M8.25 12h12m-12 5.25h12M3.75 6.75h.007v.008H3.75V6.75Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0ZM3.75 12h.007v.008H3.75V12Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm-.375 5.25h.007v.008H3.75v-.008Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Z" /> },
  { mark: "link", label: "Link", face: <Icon d="M13.19 8.688a4.5 4.5 0 0 1 1.242 7.244l-4.5 4.5a4.5 4.5 0 0 1-6.364-6.364l1.757-1.757m13.35-.622 1.757-1.757a4.5 4.5 0 0 0-6.364-6.364l-4.5 4.5a4.5 4.5 0 0 0 1.242 7.244" /> },
];

export function TextConfig({ config, onChange }: { config: WidgetDisplayConfig; onChange: (config: WidgetDisplayConfig) => void }) {
  const text = (config.textContent as string) ?? "";
  const box = useRef<HTMLTextAreaElement>(null);
  /** What to mark once the new text stands in the box. */
  const next = useRef<{ from: number; to: number } | null>(null);
  useEffect(() => {
    if (!next.current || !box.current) return;
    box.current.focus();
    box.current.setSelectionRange(next.current.from, next.current.to);
    next.current = null;
  }, [text]);

  const write = (mark: Mark) => {
    const area = box.current;
    if (!area) return;
    const after = withMark({ text, from: area.selectionStart, to: area.selectionEnd }, mark);
    next.current = after;
    asOwnStep(() => {
      area.focus();
      area.select();
      // As if it was typed, so Ctrl+Z in the box takes it back as well; a browser that does not do that gets the text itself.
      if (!document.execCommand("insertText", false, after.text)) onChange({ ...config, textContent: after.text });
    });
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        <label htmlFor="txtWidgetTextContent" className="flex-1 text-xs text-base-content/70">Text</label>
        <div role="group" aria-label="Format the marked words" className="flex rounded-md bg-base-200 p-0.5">
          {MARKS.map(({ mark, label, face }) => (
            // The words stay marked while a button is pressed.
            <button key={mark} id={`btnText-${mark}`} type="button" title={label} aria-label={label} onMouseDown={(e) => e.preventDefault()} onClick={() => write(mark)}
              className="flex h-6 w-7 items-center justify-center rounded text-xs text-base-content/70 transition-colors hover:bg-base-100 hover:text-base-content focus-visible:outline-2 focus-visible:outline-primary/60">
              {face}
            </button>
          ))}
        </div>
      </div>
      <textarea
        id="txtWidgetTextContent" ref={box} value={text} autoFocus={!text} rows={10} placeholder="A heading, a note, a caption"
        onChange={(e) => onChange({ ...config, textContent: e.target.value })}
        className="min-h-[120px] w-full resize-y rounded-md border border-base-300 bg-base-100 px-2 py-1.5 text-xs leading-relaxed text-base-content placeholder:text-base-content/40 focus-visible:outline-2 focus-visible:outline-primary/60"
      />
      <p className="text-[11px] text-base-content/60">It is written in markdown, so tables and pictures work too.</p>
    </div>
  );
}

function Icon({ d }: { d: string }) {
  return <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" aria-hidden="true" className="h-3.5 w-3.5"><path strokeLinecap="round" strokeLinejoin="round" d={d} /></svg>;
}
