"use client";

import { useEffect, useMemo, useRef } from "react";
import dynamic from "next/dynamic";
import { Decoration, EditorView } from "@codemirror/view";
import type { CodeProblem } from "@/lib/rb-api";
import { saidOf } from "@/lib/explore-data/code-view";

// CodeMirror is heavy, and there is no page to draw it into on the server.
const CodeMirror = dynamic(() => import("@uiw/react-codemirror").then((m) => m.default), { ssr: false });

/** So many mistakes are read; the rest shows once these are gone. */
const SAID_AT_ONCE = 4;

interface CodeEditorProps {
  /** The ids of the input and of what is said under it. */
  id: string;
  problemsId: string;
  label: string;
  text: string;
  onChange: (text: string) => void;
  onLeave?: () => void;
  /** What is wrong with the text, as it was last read. */
  problems: CodeProblem[];
  /** What becomes of the wrong text until it is right. */
  meanwhile: string;
  isReadOnly?: boolean;
}

/** Settings as code: a line with a mistake is marked, and under the text stands what is wrong and what can stand there. */
export function CodeEditor({ id, problemsId, label, text, onChange, onLeave, problems, meanwhile, isReadOnly = false }: CodeEditorProps) {
  const wrongLines = Array.from(new Set(problems.map((p) => p.line))).filter((line) => line > 0).sort((a, b) => a - b).join();
  const extensions = useMemo(() => [
    // The panel is narrow: a long line goes on below, and nothing of it is out of sight.
    EditorView.lineWrapping,
    EditorView.contentAttributes.of({ id, "aria-label": label }),
    EditorView.decorations.compute(["doc"], (state) => Decoration.set(
      wrongLines.split(",").filter(Boolean).map(Number).filter((line) => line <= state.doc.lines)
        .map((line) => Decoration.line({ class: "bg-error/25!" }).range(state.doc.line(line).from)),
    )),
  ], [id, label, wrongLines]);

  // What is wrong is said under the text, which may be where the panel ends.
  const says = useRef<HTMLDivElement>(null);
  const isWrong = problems.length > 0;
  useEffect(() => { if (isWrong) says.current?.scrollIntoView({ block: "nearest" }); }, [isWrong]);

  return (
    <>
      <div className="overflow-hidden rounded-md border border-base-300">
        <CodeMirror value={text} extensions={extensions} minHeight="140px" maxHeight="320px" theme="dark" readOnly={isReadOnly}
          onChange={onChange} onBlur={onLeave} basicSetup={{ lineNumbers: true, foldGutter: false, highlightActiveLine: true, autocompletion: false }} />
      </div>
      {isWrong && (
        <div ref={says} id={problemsId} role="alert" className="space-y-1 rounded-md border border-error/20 bg-error/10 p-2 text-[11px] text-error">
          {problems.slice(0, SAID_AT_ONCE).map((problem, i) => <p key={i} className="wrap-break-word">{saidOf(problem)}</p>)}
          {problems.length > SAID_AT_ONCE && <p>And {problems.length - SAID_AT_ONCE} more.</p>}
          {meanwhile && <p className="text-base-content/60">{meanwhile}</p>}
        </div>
      )}
    </>
  );
}

/** Opens and closes the code; while it is closed, it says that something in it is wrong. */
export function CodeToggle({ id, isOpen, onToggle, isWrong, children }: { id: string; isOpen: boolean; onToggle: () => void; isWrong: boolean; children: string }) {
  return (
    <button id={id} type="button" onClick={onToggle} aria-expanded={isOpen} className="flex items-center gap-1.5 text-xs text-base-content/60 transition-colors hover:text-base-content">
      {/* Heroicon: chevron-right */}
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" aria-hidden="true" className={`h-3.5 w-3.5 transition-transform ${isOpen ? "rotate-90" : ""}`}><path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" /></svg>
      {children}
      {isWrong && !isOpen && <span className="text-[10px] text-error">not right yet</span>}
    </button>
  );
}
