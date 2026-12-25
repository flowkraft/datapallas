"use client";

import { useEffect, useRef, useState } from "react";
import { useCanvasStore, type Widget } from "@/lib/stores/canvas-store";
import { bringCodeBack, codeText, leaveCode, readCode, readSoon, settingsInCode, typeCode, writeCode } from "@/lib/explore-data/code-view";
import { LINK } from "../query-builder/step-parts";
import { WIDGET_NAMES } from "../widget-names";
import { CodeEditor, CodeToggle } from "./CodeEditor";
import { DslHelpDialog } from "./DslHelpDialog";
import { HeyAiButton, ShowExample } from "./HeyAi";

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

  const name = WIDGET_NAMES[type];
  const problems = (draft?.trim() || draft === undefined) && read ? read.problems : [];
  return (
    <div ref={editor} className="space-y-2">
      <div className="flex items-center justify-between">
        <CodeToggle id="btnDslToggle" isOpen={isOpen} onToggle={() => openCode(id, !isOpen)} isWrong={!!draft?.trim() && problems.length > 0}>{`Customize with DSL (${name})`}</CodeToggle>
        {isOpen && <ShowExample id="btnShowDslExample" componentType={type} />}
      </div>

      {isOpen && (
        <div id="dslEditorContainer" className="space-y-2">
          <CodeEditor id="dslEditorInput" problemsId="dslSyncError" label={`${name} DSL`} text={text ?? lastText.current} isReadOnly={text === null}
            onChange={(typed) => typeCode(id, typed)} onLeave={() => void leaveCode(id)} problems={problems}
            meanwhile={draft === undefined ? "Put it right here, or in the settings above." : `Until this is right, the ${name.toLowerCase()} stays as it was.`} />
          {code?.kept !== undefined && (
            <button id="btnBringBackCode" type="button" className={LINK} onClick={() => bringCodeBack(id)}>Bring back the code you wrote</button>
          )}
          <HeyAiButton id="btnAiHelpDsl" onClick={() => setIsHelpOpen(true)} />
        </div>
      )}

      <DslHelpDialog open={isHelpOpen} onClose={() => setIsHelpOpen(false)} componentType={type} currentDsl={text ?? ""} columns={widget.columns ?? []} sampleData={sampleData} />
    </div>
  );
}
