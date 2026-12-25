"use client";

/**
 * SqlPanel — the chat pages' SQL panel: the person's own SQL, typed or pasted, run with no agent
 * involved on the database chosen in the page's connection bar. ChatAgentPage keeps it closed until it
 * is asked for, beside the chat, on every agent's page (Athena, Mnemosyne, …).
 *
 * Nothing here reaches the agent. "Ask <agent>" only puts the SQL (and the error, if the run failed)
 * in the chat box; the person decides whether to send it, and rows never go.
 *
 * The SQL goes where Explore Data's does (`executeQuery` → /api/queries/run-sql), so DataPallas's own
 * rules apply: the report author role, the connections the plan allows, the row cap, the audit log. On most
 * databases that is one plain SELECT/WITH (AdHocSqlGuard) in a read-only transaction that is always rolled back.
 * On a DataZeus dataset the SQL runs on the installation's working copy of it (DatazeusSessions): views, tables and
 * changed rows stay there, a temporary table lasts from one Run to the next for the same person, and the shipped
 * file is never written.
 * Run (or Ctrl/Cmd+Enter in the editor) takes the selection, or else the statement the cursor is in, so a paste of
 * several queries runs one at a time (lib/chat/sql-panel.ts). <rb-tabulator> shows the rows, and only
 * the rows. The line between the tables and the editor is dragged to make the tables wider (ResizeHandle), the line
 * under the editor to make it taller. The arrow at the end of the Run row hides the rows, so the editor takes the
 * whole height for a long query, and shows them again; Run shows them too.
 */

import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { EditorView } from "@codemirror/view";
import type { Extension } from "@codemirror/state";
import { executeQuery, fetchSchema } from "@/lib/rb-api";
import type { SchemaInfo } from "@/lib/explore-data/types";
import { refForTable, tableKey } from "@/lib/explore-data/table-ref";
import { dialectFor, quoteIdent, quoteTableRef } from "@/lib/explore-data/sql-dialects";
import { useRbElementReady } from "@/components/explore-data/widgets/useRbElementReady";
import { loadSqlLanguage, type SqlLanguage } from "@/lib/explore-data/sql-language";
import { PANE, askAboutSql, failureText, paneWidth, resultTable, statementToRun } from "@/lib/chat/sql-panel";
import { ResizeHandle } from "@/components/chat/ResizeHandle";

// CodeMirror is heavy and client-only, as in Explore Data's FinetuneEditor.
const CodeMirror = dynamic(() => import("@uiw/react-codemirror").then((m) => m.default), { ssr: false });

type Run =
  | { state: "running"; id: number; sql: string; label: string }
  | { state: "done"; id: number; sql: string; label: string; rows: Record<string, unknown>[]; rowCount: number; ms: number }
  | { state: "failed"; id: number; sql: string; label: string; error: string };

export interface SqlPanelProps {
  /** The agent whose page this is, for the "Ask <agent>" button. */
  agentName: string;
  /** The database the panel runs on: the one chosen in the page's connection bar, above the panel. */
  connectionCode: string;
  /** That database's type ("sqlite", "postgres", …), for quoting the names put in the editor. */
  dbType?: string;
  /** Put this text in the chat box; nothing is sent. */
  onAskAgent: (text: string) => void;
  onCollapse: () => void;
}

export function SqlPanel({ agentName, connectionCode, dbType, onAskAgent, onCollapse }: SqlPanelProps) {
  const [sql, setSql] = useState("");
  const [sqlLanguage, setSqlLanguage] = useState<SqlLanguage | null>(null);
  // The tables last loaded, with the database they belong to: a switch of database shows nothing
  // stale while the next ones load.
  const [loaded, setLoaded] = useState<{ code: string; schema: SchemaInfo | null; error: string } | null>(null);
  const [search, setSearch] = useState("");
  // Opened tables, as "<database>|<table key>", so another database starts with all of them closed.
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [run, setRun] = useState<Run | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const lastRunId = useRef(0);
  const tableRef = useRef<HTMLElement | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const [tablesWidth, setTablesWidth] = useState<number>(PANE.tablesFirst);
  // The editor's height once its line is dragged (null: the first 32vh), and the rows hidden for a long query.
  const [editorHeight, setEditorHeight] = useState<number | null>(null);
  const [rowsHidden, setRowsHidden] = useState(false);
  const editorColumnRef = useRef<HTMLDivElement | null>(null);
  const runRowRef = useRef<HTMLDivElement | null>(null);
  const ready = useRbElementReady("rb-tabulator");

  const dialect = dialectFor(dbType);

  useEffect(() => {
    let cancelled = false;
    loadSqlLanguage().then((loaded) => { if (!cancelled) setSqlLanguage(() => loaded); });
    return () => { cancelled = true; };
  }, []);

  // The tables of the chosen database, for the list and for the editor's completion.
  useEffect(() => {
    if (!connectionCode) return;
    let cancelled = false;
    fetchSchema(connectionCode)
      .then((s) => { if (!cancelled) setLoaded({ code: connectionCode, schema: s, error: "" }); })
      .catch((e) => {
        if (!cancelled) setLoaded({ code: connectionCode, schema: null, error: failureText((e as Error)?.message ?? String(e)) });
      });
    return () => { cancelled = true; };
  }, [connectionCode]);
  const schema = loaded?.code === connectionCode ? loaded.schema : null;
  const schemaError = loaded?.code === connectionCode ? loaded.error : "";

  const extensions = useMemo<Extension[]>(() => {
    const id = EditorView.contentAttributes.of({ id: "sql-panel-editor-input" });
    return sqlLanguage ? [sqlLanguage(schema), id] : [id];
  }, [sqlLanguage, schema]);

  /** The statement Run would take right now: the selection, or the one the cursor is in. */
  const picked = useCallback(() => {
    const view = viewRef.current;
    const text = view ? view.state.doc.toString() : sql;
    const sel = view?.state.selection.main;
    return statementToRun(text, sel?.from ?? text.length, sel?.to ?? text.length);
  }, [sql]);

  const handleRun = useCallback(async () => {
    const statement = picked();
    if (!statement || !connectionCode) return;
    const id = ++lastRunId.current;
    const label = statement.count > 1 ? `statement ${statement.index} of ${statement.count}` : "";
    setRowsHidden(false);
    setRun({ state: "running", id, sql: statement.sql, label });
    const started = performance.now();
    try {
      const result = await executeQuery(connectionCode, statement.sql);
      if (lastRunId.current !== id) return; // a newer run took over
      setRun({ state: "done", id, sql: statement.sql, label, rows: result.data, rowCount: result.totalRows, ms: performance.now() - started });
    } catch (e) {
      if (lastRunId.current !== id) return;
      setRun({ state: "failed", id, sql: statement.sql, label, error: failureText((e as Error)?.message ?? String(e)) });
    }
  }, [picked, connectionCode]);

  /** Ctrl/Cmd+Enter runs, caught on the way down to the editor, before its own Mod-Enter (a new line). */
  const runOnModEnter = (e: React.KeyboardEvent) => {
    if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    e.stopPropagation();
    void handleRun();
  };

  const handleAsk = () => {
    const statement = picked();
    if (!statement) return;
    const failed = run?.state === "failed" && run.sql === statement.sql ? run.error : undefined;
    onAskAgent(askAboutSql(statement.sql, failed));
  };

  /** A table or column name, quoted the way this database wants, put where the cursor is. */
  const insert = (text: string) => {
    const view = viewRef.current;
    if (!view) { setSql((s) => s + text); return; }
    const { from, to } = view.state.selection.main;
    view.dispatch({ changes: { from, to, insert: text }, selection: { anchor: from + text.length } });
    view.focus();
  };

  // Each run gets a fresh <rb-tabulator> (keyed by the run), handed its rows and columns here.
  useEffect(() => {
    if (!ready || run?.state !== "done" || run.rows.length === 0 || !tableRef.current) return;
    const { columns, options } = resultTable(run.rows);
    const el = tableRef.current as HTMLElement & { columns?: unknown; data?: unknown; options?: unknown };
    el.columns = columns;
    el.data = run.rows;
    el.options = options;
  }, [ready, run]);

  const term = search.trim().toLowerCase();
  const tables = (schema?.tables ?? []).filter((t) => !term || t.tableName.toLowerCase().includes(term));

  return (
    <aside ref={panelRef} id="sql-panel" className="flex h-full w-full flex-col bg-base-100">
      <div className="flex min-h-0 flex-1">
        {/* Tables: a click puts the name in the editor, the arrow shows the columns */}
        <div id="sql-panel-tables" className="flex shrink-0 flex-col" style={{ width: tablesWidth }}>
          <div className="flex items-center gap-1 p-2">
            <input
              id="sql-panel-table-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ..."
              className="h-7 min-w-0 flex-1 rounded-md border bg-base-100 px-2 text-xs outline-none focus:ring-1 focus:ring-primary"
            />
            <button
              id="btn-sql-panel-collapse"
              type="button"
              onClick={onCollapse}
              title="Hide the SQL panel"
              className="flex flex-col items-center rounded-md px-1 text-base-content transition-colors hover:bg-base-200"
            >
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor" className="h-4 w-4"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" /></svg>
              {/* the word under the arrow: an arrow alone is easy to miss */}
              <span className="text-[10px] font-bold leading-none">hide</span>
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2 text-xs">
            {!connectionCode && <div id="sql-panel-no-database" className="text-base-content/60">Pick a database in the bar above to see its tables.</div>}
            {connectionCode && !schema && !schemaError && <div id="sql-panel-tables-loading" className="text-base-content/60">Loading tables…</div>}
            {schemaError && <div id="sql-panel-tables-error" className="text-error">{schemaError}</div>}
            {schema && (
              <>
                <div id="sql-panel-tables-count" className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-base-content/60">
                  Tables ({tables.length}{term && tables.length !== schema.tables.length ? ` / ${schema.tables.length}` : ""})
                </div>
                {tables.map((table) => {
                  const ref = refForTable(table, schema);
                  const key = tableKey(ref);
                  const openKey = `${connectionCode}|${key}`;
                  const open = expanded.has(openKey);
                  return (
                    <div key={key} data-testid="sql-panel-table-row" data-table={key} data-open={open}>
                      <div className="group flex items-center gap-1 rounded px-1 py-0.5 hover:bg-base-200">
                        <button
                          data-testid="sql-panel-table-columns-toggle"
                          type="button"
                          onClick={() => setExpanded((s) => { const n = new Set(s); if (n.has(openKey)) n.delete(openKey); else n.add(openKey); return n; })}
                          title={open ? "Hide the columns" : "Show the columns"}
                          className="text-base-content/60"
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className={`h-3 w-3 transition-transform ${open ? "rotate-90" : ""}`}><path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" /></svg>
                        </button>
                        <button
                          id={`sql-panel-table-${key}`}
                          type="button"
                          onClick={() => insert(quoteTableRef(ref, dialect))}
                          title={`Put ${key} in the editor`}
                          className="min-w-0 flex-1 truncate text-left"
                        >
                          {key}
                        </button>
                        <span className="text-base-content/50">({table.columns.length})</span>
                      </div>
                      {open && (
                        <div className="ml-5 border-l pl-2">
                          {table.columns.map((col) => (
                            <button
                              key={col.columnName}
                              data-testid="sql-panel-column"
                              data-column={col.columnName}
                              type="button"
                              onClick={() => insert(quoteIdent(col.columnName, dialect))}
                              title={`Put ${col.columnName} in the editor`}
                              className="flex w-full items-center gap-1 rounded px-1 py-0.5 text-left hover:bg-base-200"
                            >
                              <span className="min-w-0 flex-1 truncate">{col.columnName}</span>
                              <span className="shrink-0 text-[10px] text-base-content/50">{col.typeName}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
                {schema.tables.length === 0 && <div id="sql-panel-tables-none" className="text-base-content/60">No tables found for this database.</div>}
              </>
            )}
          </div>
        </div>
        <ResizeHandle
          id="sql-panel-tables-resize"
          title="Drag to make the tables wider or narrower"
          onDrag={(x) => {
            const box = panelRef.current?.getBoundingClientRect();
            if (box) setTablesWidth(paneWidth(x - box.left, PANE.tablesMin, box.width - PANE.editorMin));
          }}
        />

        {/* Editor, Run, the rows */}
        <div ref={editorColumnRef} className="flex min-w-0 flex-1 flex-col">
          <div id="sql-panel-editor" className={rowsHidden ? "min-h-0 flex-1 border-b" : ""} onKeyDownCapture={runOnModEnter}>
            <CodeMirror
              value={sql}
              onChange={setSql}
              onCreateEditor={(view) => { viewRef.current = view; }}
              extensions={extensions}
              height={rowsHidden ? "100%" : editorHeight === null ? "32vh" : `${editorHeight}px`}
              className={rowsHidden ? "h-full" : undefined}
              theme="dark"
              placeholder="Paste or write SQL. Ctrl+Enter runs the statement the cursor is in."
              basicSetup={{ lineNumbers: true, foldGutter: false, highlightActiveLine: true, autocompletion: true }}
            />
          </div>
          {!rowsHidden && (
            <ResizeHandle
              id="sql-panel-editor-resize"
              orientation="horizontal"
              title="Drag to make the editor taller or shorter"
              onDrag={(y) => {
                const box = editorColumnRef.current?.getBoundingClientRect();
                const runRow = runRowRef.current?.offsetHeight ?? 0;
                if (box) setEditorHeight(paneWidth(y - box.top, PANE.editorMinHeight, box.height - runRow - PANE.rowsMinHeight));
              }}
            />
          )}

          <div ref={runRowRef} className="flex items-center gap-2 border-b px-3 py-1.5 text-xs">
            <button
              id="btn-sql-panel-run"
              type="button"
              onClick={() => { void handleRun(); }}
              disabled={!connectionCode || !sql.trim() || run?.state === "running"}
              title="Run the selection, or the statement the cursor is in (Ctrl+Enter)"
              className="flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 font-medium text-primary-content transition-colors hover:bg-primary/90 disabled:opacity-50"
            >
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="h-3.5 w-3.5"><path strokeLinecap="round" strokeLinejoin="round" d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.347a1.125 1.125 0 0 1 0 1.972l-11.54 6.347a1.125 1.125 0 0 1-1.667-.986V5.653Z" /></svg>
              {run?.state === "running" ? "Running…" : "Run"}
            </button>
            <button
              id="btn-sql-panel-ask"
              type="button"
              onClick={handleAsk}
              disabled={!sql.trim()}
              title={`Put this SQL in the chat box for ${agentName}. Nothing is sent until you press Send, and the rows never are.`}
              className="flex items-center gap-1.5 rounded-md border px-3 py-1.5 transition-colors hover:bg-base-200 disabled:opacity-50"
            >
              Ask {agentName}
            </button>
            <span id="sql-panel-status" data-state={run?.state ?? "idle"} className="ml-auto truncate text-base-content/60">
              {!connectionCode && "Pick a database in the bar above"}
              {run?.state === "running" && [run.label, "running…"].filter(Boolean).join(" · ")}
              {run?.state === "done" &&
                [run.label, `${run.rowCount} row${run.rowCount === 1 ? "" : "s"}`, `${run.ms.toFixed(0)} ms`].filter(Boolean).join(" · ")}
              {run?.state === "failed" && [run.label, "error"].filter(Boolean).join(" · ")}
            </span>
            <button
              id="btn-sql-panel-rows"
              type="button"
              onClick={() => setRowsHidden((hidden) => !hidden)}
              title={rowsHidden ? "Show the results again" : "Hide the results: the editor takes the whole height, for a long query"}
              className="flex shrink-0 flex-col items-center rounded-md px-1 text-base-content transition-colors hover:bg-base-200"
            >
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor" className="h-4 w-4"><path strokeLinecap="round" strokeLinejoin="round" d={rowsHidden ? "m4.5 15.75 7.5-7.5 7.5 7.5" : "m19.5 8.25-7.5 7.5-7.5-7.5"} /></svg>
              <span className="text-[10px] font-bold leading-none">{rowsHidden ? "show" : "hide"}</span>
            </button>
          </div>

          {/* Hidden, not removed: the table keeps its rows for "show" */}
          <div className={rowsHidden ? "hidden" : "min-h-0 flex-1 overflow-auto p-2"}>
            {run?.state === "failed" && (
              <div id="sql-panel-error" className="whitespace-pre-wrap break-words rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
                {run.error}
              </div>
            )}
            {run?.state === "done" && run.rows.length === 0 && <div id="sql-panel-no-rows" className="text-sm text-base-content/60">No rows.</div>}
            {run?.state === "done" && run.rows.length > 0 && !ready && <div className="text-xs text-base-content/60">Loading components...</div>}
            {run?.state === "done" && run.rows.length > 0 && ready && (
              <>
                {/* @ts-expect-error - Web component custom element */}
                <rb-tabulator key={run.id} ref={tableRef} id="sql-panel-results" style={{ display: "block", width: "100%" }} />
              </>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
