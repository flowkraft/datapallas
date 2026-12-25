"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { EditorView, keymap } from "@codemirror/view";
import { Prec, type Extension } from "@codemirror/state";
import { useCanvasStore } from "@/lib/stores/canvas-store";
import { getDataToday } from "@/lib/rb-api";
import { bringBack, runEditor, runWhatWasTyped } from "@/lib/explore-data/question-run";
import { editorText, isOwnScript, toRun, typed, type Language } from "@/lib/explore-data/question-sides";
import { loadSqlLanguage, type SqlLanguage } from "@/lib/explore-data/sql-language";
import { countsFromToday } from "@/lib/explore-data/sql-reader";
import { LINK } from "./step-parts";

// CodeMirror is heavy, and there is no page to draw it into on the server.
const CodeMirror = dynamic(() => import("@uiw/react-codemirror").then((m) => m.default), { ssr: false });

const EDITORS: Record<Language, { container: string; ai: string; run: string; runLabel: string; hint: string; load: () => Promise<SqlLanguage> }> = {
  sql: {
    container: "sqlEditorContainer", ai: "btnAiHelpSql", run: "btnRunSqlQuery", runLabel: "Run Query", hint: "",
    load: loadSqlLanguage,
  },
  script: {
    container: "scriptEditorContainer", ai: "btnAiHelpScript", run: "btnRunScript", runLabel: "Run Script",
    hint: "Groovy, for what one query cannot do: several of them put together, or your own calculation. The last line is the result.",
    // Groovy reads like Java, and CodeMirror has no grammar of its own for it.
    load: () => import("@codemirror/lang-java").then((m) => () => m.java()),
  },
};

/** The editors open now: React may take one away and put it back at once. */
const OPEN = new Set<string>();

/** The question of a widget in SQL or as a script, whichever way it was asked. Run tries it; it becomes the widget's when it works. */
export function FinetuneEditor({ widgetId, language, onAiHelp }: { widgetId: string; language: Language; onAiHelp: () => void }) {
  const dataSource = useCanvasStore((s) => s.widgets.find((w) => w.id === widgetId)?.dataSource ?? null);
  const trial = useCanvasStore((s) => s.trials[widgetId]);
  const answer = useCanvasStore((s) => s.queryResults[widgetId]);
  const connectionId = useCanvasStore((s) => s.connectionId);
  const schema = useCanvasStore((s) => s.schema?.info ?? null);
  const filters = useCanvasStore((s) => s.parametersConfig?.parameters);
  const editor = EDITORS[language];
  const text = editorText(dataSource, language);
  const run = () => { if (text.trim()) runEditor(widgetId, language); };

  const [grammar, setGrammar] = useState<SqlLanguage | null>(null);
  useEffect(() => {
    let isHere = true;
    editor.load().then((loaded) => { if (isHere) setGrammar(() => loaded); });
    return () => { isHere = false; };
  }, [editor]);
  const latestRun = useRef(run);
  useEffect(() => { latestRun.current = run; });
  const extensions = useMemo(() => [
    ...(grammar ? [grammar(schema, filters)] : []),
    // The panel is narrow: a long line goes on below, and nothing of it is out of sight.
    EditorView.lineWrapping,
    EditorView.contentAttributes.of({ id: `${language}EditorInput`, "aria-label": language === "sql" ? "SQL" : "Script" }),
    Prec.highest(keymap.of([{ key: "Mod-Enter", run: () => { latestRun.current(); return true; } }])),
  ], [grammar, language, schema, filters]);

  // Whoever goes away from half-finished work finds it as they left it; what is finished runs, so the widget and the clicks follow.
  useEffect(() => {
    const me = `${widgetId}:${language}`;
    OPEN.add(me);
    return () => { OPEN.delete(me); setTimeout(() => { if (!OPEN.has(me)) void runWhatWasTyped(widgetId); }); };
  }, [widgetId, language]);

  const isNew = toRun(dataSource, language) !== null;
  const tried = trial?.language === language && trial.text === text ? trial : null;
  const isRunning = tried ? tried.isRunning : !isNew && (answer?.loading ?? false);
  const error = tried ? tried.error : isNew ? null : answer?.error;
  const kept = dataSource?.kept && dataSource.kept.text !== text ? dataSource.kept : null;
  const query = dataSource?.mode === "visual" ? dataSource.visualQuery : undefined;

  return (
    <div className="space-y-2">
      {editor.hint && <p className="text-[11px] text-base-content/60">{editor.hint}</p>}
      <div id={editor.container} className="overflow-hidden rounded-md border border-base-300">
        <CodeMirror value={text} autoFocus={!text} extensions={extensions} minHeight="140px" maxHeight="320px" theme="dark"
          onChange={(value) => { const { widgets, updateWidgetDataSource } = useCanvasStore.getState(); updateWidgetDataSource(widgetId, typed(widgets.find((w) => w.id === widgetId)?.dataSource ?? null, language, value)); }}
          basicSetup={{ lineNumbers: true, foldGutter: false, highlightActiveLine: true, autocompletion: language === "sql" }} />
      </div>

      <div className="flex items-center gap-2">
        <button id={editor.run} type="button" onClick={run} disabled={!text.trim() || isRunning} title="Ctrl or Cmd + Enter"
          className="flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-content transition-colors hover:bg-primary/90 disabled:opacity-50">
          {/* Heroicon: play */}
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" aria-hidden="true" className="h-3.5 w-3.5"><path strokeLinecap="round" strokeLinejoin="round" d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.347a1.125 1.125 0 0 1 0 1.972l-11.54 6.347a1.125 1.125 0 0 1-1.667-.986V5.653Z" /></svg>
          {editor.runLabel}
        </button>
        <button id={editor.ai} type="button" onClick={onAiHelp}
          className="flex items-center gap-1.5 rounded-md border border-base-300 bg-base-100 px-3 py-1.5 text-xs font-medium text-base-content transition-colors hover:bg-base-200">
          {/* Heroicon: sparkles */}
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" aria-hidden="true" className="h-3.5 w-3.5 text-violet-500"><path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09ZM18.259 8.715 18 9.75l-.259-1.035a3.375 3.375 0 0 0-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 0 1 2.455 2.456ZM16.5 20.25l-.259 1.035a3.375 3.375 0 0 1-2.455 2.456L12.75 24l1.036-.259a3.375 3.375 0 0 0 2.455-2.456l.259-1.035Z" /></svg>
          Hey AI, Help Me…
        </button>
      </div>

      {error ? (
        <pre id="queryErrorLine" role="alert" className="max-h-48 overflow-auto whitespace-pre-wrap rounded-md [overflow-wrap:anywhere] border border-error/20 bg-error/10 p-2 font-mono text-[11px] text-error">{error}</pre>
      ) : (
        <Says>
          {isRunning ? "Running…"
            : isNew ? (language === "sql" && isOwnScript(dataSource) && !dataSource?.draft ? "Your script is the question now. Run this to ask by SQL again."
              : dataSource?.sql || dataSource?.script || dataSource?.visualQuery ? "Not run yet: the widget still shows the question before." : "Not run yet.")
              : answer?.result ? <span id="queryRowCount">✓ {answer.result.totalRows.toLocaleString("en-US")} row{answer.result.totalRows === 1 ? "" : "s"} returned</span> : ""}
        </Says>
      )}
      {!isNew && query && countsFromToday(query) && (
        <Says>The days are counted from today ({getDataToday(connectionId)}). In SQL you change yourself they stay these days.</Says>
      )}
      {kept && (
        <button id="btnBringBack" type="button" className={LINK} onClick={() => bringBack(widgetId)}>Bring back the {kept.language === "sql" ? "SQL" : "script"} you wrote</button>
      )}
    </div>
  );
}

const Says = ({ children }: { children: ReactNode }) => <p role="status" className="min-h-4 text-[11px] text-base-content/60">{children}</p>;
