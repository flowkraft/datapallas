"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useCanvasStore, type Widget } from "@/lib/stores/canvas-store";
import { fetchDslExample } from "@/lib/explore-data/ai-prompt-builder";
import { bringCodeBack, codeText, leaveCode, readCode, readSoon, settingsInCode, typeCode, writeCode } from "@/lib/explore-data/code-view";
import { LINK } from "../query-builder/step-parts";
import { WIDGET_NAMES } from "../widget-names";
import { CodeEditor, CodeToggle } from "./CodeEditor";
import { DslHelpDialog } from "./DslHelpDialog";
import { DslExampleDialog } from "./DslExampleDialog";

/** The code views open now: React may take one away and put it back at once. */
const OPEN = new Set<string>();

/**
 * ============================================================================
 * 📖 LLM / AI ASSISTANTS — READ FIRST
 *
 *   bkend/server/src/main/java/com/flowkraft/reporting/dsl/common/
 *     DSLPrinciplesReadme.java
 *
 * Per Principle 4, the code is one of three views into a widget's canonical DSL Map
 * at displayConfig.dslConfig. The other two: the panel above it, and the widget itself.
 * ============================================================================
 *
 * The settings of a chart, a table, a pivot or a slicer as code. What is typed becomes the settings as soon as it is right (`code-view.ts`).
 */
export function DslCustomizer({ widget, sampleData }: { widget: Widget; sampleData: Record<string, unknown>[] }) {
  const { id, type, code } = widget;
  const read = useCanvasStore((s) => s.codeReads[id]);
  const isOpen = useCanvasStore((s) => s.openCodes[id] ?? false);
  const { openCode } = useCanvasStore.getState();
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [isExampleOpen, setIsExampleOpen] = useState(false);
  const [example, setExample] = useState<string | null>(null);
  const [isLoadingExample, setIsLoadingExample] = useState(false);

  const draft = code?.draft;
  const text = codeText(widget);
  // While the text of other settings is on its way, the one before stays.
  const lastText = useRef("");
  useEffect(() => { if (text !== null) lastText.current = text; }, [text]);
  const settings = JSON.stringify(settingsInCode(widget));
  useEffect(() => { if (isOpen) void writeCode(id); }, [isOpen, id, text === null, settings]);

  // A canvas opened again holds a text nobody has read; whoever goes away has theirs read at once.
  useEffect(() => { void readCode(id); }, [id]);
  useEffect(() => { if (draft !== undefined) readSoon(id); }, [id, draft]);
  useEffect(() => {
    if (!isOpen) return;
    OPEN.add(id);
    return () => { OPEN.delete(id); setTimeout(() => { if (!OPEN.has(id)) void leaveCode(id); }); };
  }, [isOpen, id]);

  const editor = useRef<HTMLDivElement>(null);
  useEffect(() => { if (isOpen) editor.current?.scrollIntoView({ block: "nearest" }); }, [isOpen]);

  const showExample = useCallback(async () => {
    if (example === null) {
      setIsLoadingExample(true);
      try {
        setExample(await fetchDslExample(type) || "// No example available for this DSL type");
      } catch (err) {
        setExample(`// Failed to load example: ${err instanceof Error ? err.message : String(err)}`);
      }
      setIsLoadingExample(false);
    }
    setIsExampleOpen(true);
  }, [type, example]);

  const name = WIDGET_NAMES[type];
  const problems = (draft?.trim() || draft === undefined) && read ? read.problems : [];
  return (
    <div ref={editor} className="space-y-2">
      <div className="flex items-center justify-between">
        <CodeToggle id="btnDslToggle" isOpen={isOpen} onToggle={() => openCode(id, !isOpen)} isWrong={!!draft?.trim() && problems.length > 0}>{`Customize with DSL (${name})`}</CodeToggle>
        {isOpen && (
          <button id="btnShowDslExample" type="button" onClick={showExample} disabled={isLoadingExample} className="text-[10px] text-primary hover:underline disabled:opacity-50">
            {isLoadingExample ? "Loading…" : "Show Example"}
          </button>
        )}
      </div>

      {isOpen && (
        <div id="dslEditorContainer" className="space-y-2">
          <CodeEditor id="dslEditorInput" problemsId="dslSyncError" label={`${name} DSL`} text={text ?? lastText.current} isReadOnly={text === null}
            onChange={(typed) => typeCode(id, typed)} onLeave={() => void leaveCode(id)} problems={problems}
            meanwhile={draft === undefined ? "Put it right here, or in the settings above." : `Until this is right, the ${name.toLowerCase()} stays as it was.`} />
          {code?.kept !== undefined && (
            <button id="btnBringBackCode" type="button" className={LINK} onClick={() => bringCodeBack(id)}>Bring back the code you wrote</button>
          )}
          <button id="btnAiHelpDsl" type="button" onClick={() => setIsHelpOpen(true)}
            className="flex w-full items-center justify-center gap-1.5 rounded-md border border-base-300 bg-base-100 px-2 py-1.5 text-xs font-medium text-base-content transition-colors hover:bg-base-200">
            {/* Heroicon: sparkles */}
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" aria-hidden="true" className="w-3.5 h-3.5 text-violet-500"><path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09ZM18.259 8.715 18 9.75l-.259-1.035a3.375 3.375 0 0 0-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 0 1 2.455 2.456ZM16.5 20.25l-.259 1.035a3.375 3.375 0 0 1-2.455 2.456L12.75 24l1.036-.259a3.375 3.375 0 0 0 2.455-2.456l.259-1.035Z" /></svg>
            Hey AI, Help Me…
          </button>
        </div>
      )}

      <DslHelpDialog open={isHelpOpen} onClose={() => setIsHelpOpen(false)} componentType={type} currentDsl={text ?? ""} columns={widget.columns ?? []} sampleData={sampleData} />
      <DslExampleDialog open={isExampleOpen} onClose={() => setIsExampleOpen(false)} componentType={type} example={example ?? ""} />
    </div>
  );
}
