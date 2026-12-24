"use client";

import { useEffect, useState } from "react";
import { asDerivedWrite, tableOf, useCanvasStore } from "@/lib/stores/canvas-store";
import { executeQuery, executeScript, getConnectionType, hasConnectionsCached, ensureConnectionsLoaded } from "@/lib/rb-api";
import type { QueryResult } from "@/lib/explore-data/types";
import { buildSql, columnKindsOf, extractParamTypes, sqlForDataSource } from "@/lib/explore-data/sql-builder";
import { drillFieldsOf, drillFiltersOf, rowsQueryOf } from "@/lib/explore-data/drill-rows";
import { useConnectionSchema } from "@/lib/explore-data/use-connection-schema";
import { useDataToday } from "@/lib/explore-data/use-data-today";
import { answers } from "@/lib/explore-data/widget-data";
import { dialectFor } from "@/lib/explore-data/sql-dialects";
import { slicerFilterPlanFor, slicerParamValues, wrapWithSlicerFilters } from "@/lib/explore-data/slicer-filters";
import { LAST_EXEC, shouldReExecute, type LastExec } from "@/lib/explore-data/widget-exec-cache";

/**
 * Runs one request of a widget and keeps its answer, unless the widget asked something else meanwhile (or is gone): then
 * the later answer is the one that counts. The request does not belong to the component that sent it, so a widget that is
 * drawn anew, as another type, still gets its rows.
 */
function run(widgetId: string, exec: LastExec, request: () => Promise<QueryResult>, failed: string): void {
  LAST_EXEC.set(widgetId, exec);
  const { setWidgetQueryLoading, setWidgetQueryResult, setWidgetQueryError } = useCanvasStore.getState();
  const isLatest = () => LAST_EXEC.get(widgetId) === exec;
  setWidgetQueryLoading(widgetId);
  request()
    .then((res) => { if (isLatest()) setWidgetQueryResult(widgetId, res); })
    .catch((e) => { if (isLatest()) setWidgetQueryError(widgetId, e instanceof Error ? e.message : failed); });
}

/** useWidgetData — the single fetcher for a widget's query result.
 *
 * Executes the widget's query (visual SQL / raw SQL / Groovy script) and
 * writes the result into `canvas-store.queryResults[widgetId]`. All consumers
 * (this hook's own return value for widget render, plus ConfigPanel's column
 * inference + palette ranker, plus QueryBuilder's "X rows returned" status)
 * read from that single store entry. One backend call per Run — no matter how
 * many consumers are subscribed.
 *
 * Re-execution triggers:
 *   - visual mode: any change to connectionId/dataSource/filterVersion
 *   - sql / ai-sql: executeVersion increments (bumped by QueryBuilder.handleRun),
 *     or a filter value changes and the SQL carries a placeholder
 *   - script: scriptExecuteVersion increments (bumped by handleRunScript), or
 *     any filter value changes
 *   - every mode but script: a value is picked or dropped in a slicer of this canvas
 *     (`exploreSelections` / `exploreVersion`), because a slicer applies by itself over the widgets built
 *     on its table (`slicer-filters.ts`)
 */
export function useWidgetData(widgetId: string) {
  const widget = useCanvasStore((s) => s.widgets.find((w) => w.id === widgetId));
  const connectionId = useCanvasStore((s) => s.connectionId);
  const filterValues = useCanvasStore((s) => s.filterValues);
  // The slicers of this canvas and what is picked in them: a slicer, so this widget is
  // filtered by them without its author having written anything (`slicer-filters.ts`). The whole
  // widget list is read because the slicers are other widgets.
  const widgets = useCanvasStore((s) => s.widgets);
  const exploreSelections = useCanvasStore((s) => s.exploreSelections);
  const exploreVersion = useCanvasStore((s) => s.exploreVersion);
  // The declared type of each dashboard parameter, from the canonical Map the
  // parameter bar is built from: it travels with the values so the backend binds
  // a date as a date, exactly as the published dashboard does.
  const parametersConfig = useCanvasStore((s) => s.parametersConfig);
  const filterVersion = useCanvasStore((s) => s.filterVersion);
  // Store reader — this is what the widget renders from.  QueryBuilder and
  // ConfigPanel read the same entry so they all see one execution.
  const cached = useCanvasStore((s) => s.queryResults[widgetId]);

  // Connection-list cache must be populated before we build SQL — otherwise
  // getConnectionType() returns null and dialectFor() falls back to the SQLite
  // default. SQLite-specific syntax (typeof(), strftime()) sent to a Postgres/
  // TimescaleDB engine errors out (`function typeof(timestamp with time zone)
  // does not exist`). Gate firing on this flag.
  const [connectionsReady, setConnectionsReady] = useState<boolean>(hasConnectionsCached);
  useEffect(() => {
    if (connectionsReady) return;
    let cancelled = false;
    ensureConnectionsLoaded().finally(() => {
      if (!cancelled) setConnectionsReady(hasConnectionsCached());
    });
    return () => { cancelled = true; };
  }, [connectionsReady]);

  // The same wait for the data's today: a relative date filter counts from it.
  const { today, ready: todayReady } = useDataToday(connectionId);

  const dataSource = widget?.dataSource;
  // The table's columns say how a value is written in SQL and what the columns of the answer are, so a question about a table
  // waits until the tables are read (once per canvas).
  const schema = useConnectionSchema();
  const table = useCanvasStore((s) => tableOf(s, dataSource));
  const isSchemaRead = schema !== undefined || dataSource?.mode !== "visual";

  // Fetch + store. Writes result/error/loading into canvas-store.queryResults
  // so every subscriber gets the same data from one call. This runs on every change of the canvas, because a slicer or a
  // widget that filters may be any other widget; it asks the server only when this widget's own question changed.
  useEffect(() => {
    if (!connectionId || !dataSource) return;
    // Wait for the connection list before building SQL — see connectionsReady
    // declaration above for why.
    if (!connectionsReady || !todayReady || !isSchemaRead) return;
    const nothingToAsk = () => {
      LAST_EXEC.delete(widgetId);
      useCanvasStore.getState().clearWidgetQueryLoading(widgetId);
    };

    const mode = dataSource.mode;
    const prev = LAST_EXEC.get(widgetId);

    // What the selections of this canvas do to THIS widget, and the values their fields are picked
    // at. A selection is a slicer's pick or a click on a widget that filters, and both come down
    // the same road: a field with nothing picked still travels (as an empty value), which is what
    // turns its condition into "every row" where the SQL is run, in the canvas and on the
    // published dashboard alike (`slicer-filters.ts`).
    const slicerPlan = slicerFilterPlanFor(widget, widgets, widget?.columns?.map((c) => c.columnName));
    const slicerParams = slicerParamValues(widgets, exploreSelections);
    const askedValues = { ...(filterValues ?? {}), ...slicerParams };

    // Script mode — re-executed when Run is clicked, and on every dashboard
    // filter change. A script is handed the whole filter map
    // (`executeScript(..., filterValues)`), and which of those values a Groovy
    // script reads cannot be told from its text, so every change re-runs it —
    // which is also what the published dashboard does on every reload. Without
    // this the author reads stale numbers in the editor until they click Run.
    if (mode === "script") {
      const currentVersion = dataSource.scriptExecuteVersion ?? 0;
      const next: LastExec = {
        mode: "script",
        scriptVersion: currentVersion,
        filterSnapshot: JSON.stringify(filterValues ?? {}),
      };
      const script = dataSource.script;
      if (!script) { nothingToAsk(); return; }
      if (!shouldReExecute(prev, next)) return;
      run(widgetId, next, () => executeScript(connectionId, script, filterValues ?? {}, parametersConfig?.parameters), "Script failed");
      return;
    }

    // Build raw SQL. Filter values are sent to the backend separately as named
    // params — the backend converts ${param} → :param and uses JDBI bindMap for
    // injection-safe binding.  No client-side string substitution.
    // The column kinds come from the table's schema, so the SQL that executes writes a number as a number and a date as the
    // vendor's date literal — the strict vendors reject the quoted form.
    const columnKinds = columnKindsOf(table?.columns);
    const raw = sqlForDataSource(
      dataSource,
      getConnectionType(connectionId),
      columnKinds,
      // The declared parameter types say which bound filter is bound to a Date,
      // and a Date parameter means the whole day it names (F8).
      extractParamTypes(parametersConfig?.parameters),
      // A Visual-tab widget takes the selections' conditions into its own WHERE, before the
      // aggregation: that is the only place they can be right for a KPI, whose result has no
      // column of the field left to filter on.
      slicerPlan.filters,
      today,
    );
    if (!raw) { nothingToAsk(); return; }

    // A widget whose data is pasted SQL cannot have a condition put inside it - the author's text
    // is theirs - so its query is read as a derived table and the slicers ask their fields of its
    // result, for the fields that result really has a column for.
    const asked = slicerPlan.wrapFields.length > 0
      ? wrapWithSlicerFilters(raw, slicerPlan.wrapFields, dialectFor(getConnectionType(connectionId)))
      : raw;

    // The very text the published dashboard has to run, kept beside the widget's own data source
    // so the dashboard filters exactly as the canvas does (`ScriptAssembler.resolveSql` prefers
    // it). It is written only while a selection can reach this widget - a slicer, or another
    // widget whose clicks filter - and taken away again when the last one goes, so a canvas with
    // neither keeps the data source it has always had.
    const slicerSql = slicerPlan.filters.length > 0 || slicerPlan.wrapFields.length > 0 ? asked : undefined;
    // The rows behind one bar or one table row (#21): the same question without its aggregation,
    // under the same filters and selections, plus the group values clicked (`drill-rows.ts`). Kept
    // the same way, for the same reason: the published dashboard opens exactly these rows. Only a
    // chart or a table offers the click, and only a query grouped by plain text columns has an
    // answer to it; every other widget keeps the data source it has always had.
    const drillFields = mode === "visual" && (widget?.type === "chart" || widget?.type === "tabulator")
      ? drillFieldsOf(dataSource.visualQuery, columnKinds)
      : [];
    const rowsSql = drillFields.length > 0
      ? buildSql(rowsQueryOf(dataSource.visualQuery!), {
          connectionType: getConnectionType(connectionId),
          columnKinds,
          paramTypes: extractParamTypes(parametersConfig?.parameters),
          slicerFilters: [...slicerPlan.filters, ...drillFiltersOf(drillFields)],
          today,
        }) || undefined
      : undefined;
    const rowsFields = rowsSql ? drillFields : undefined;
    // The question itself as SQL, without a selection: what a published widget nobody filters runs, and what the SQL editor
    // starts from. The answer of a cube is written by the server.
    const isTable = mode === "visual" && dataSource.visualQuery?.kind !== "cube";
    const generatedSql = !isTable ? dataSource.generatedSql
      : slicerPlan.filters.length === 0 ? raw
        : sqlForDataSource(dataSource, getConnectionType(connectionId), columnKinds, extractParamTypes(parametersConfig?.parameters), undefined, today) ?? undefined;
    if (dataSource.generatedSql !== generatedSql
        || (dataSource.slicerSql ?? undefined) !== slicerSql
        || (dataSource.rowsSql ?? undefined) !== rowsSql
        || (dataSource.rowsFields ?? []).join("\u0000") !== (rowsFields ?? []).join("\u0000"))
      // It follows from the question; it is not an edit to undo.
      asDerivedWrite(() => useCanvasStore.getState().updateWidgetDataSource(widgetId, { ...dataSource, generatedSql, slicerSql, rowsSql, rowsFields }));

    // SQL / AI-SQL — re-execute when Run is clicked OR when dashboard filter
    // values change AND the SQL contains a ${param} placeholder. Without the
    // filter-aware branch, View SQL widgets bound to dashboard params (e.g. Win
    // Rate, Sharpe Ratio with `WHERE strategy_run_id IN (${strategy_runs})`)
    // would not refresh until the user clicks Run Query, breaking the dashboard.
    const isWritten = mode === "sql" || mode === "ai-sql";
    const usesParams = asked.includes("${") || asked.includes("#{");
    // A slicer's own parameter is in this snapshot like any other value: the SQL text does not
    // change when a value is picked in a slicer, only what is bound to it does, so without the
    // slicer values here a click in a slicer would change nothing at all.
    const filterSnapshot = !isWritten || usesParams ? JSON.stringify(askedValues) : "";
    const next: LastExec = isWritten
      ? { mode, executeVersion: dataSource.executeVersion ?? 0, filterSnapshot }
      : { mode, sql: asked, filterSnapshot };
    if (!shouldReExecute(prev, next)) return;
    run(widgetId, next, () => executeQuery(connectionId, asked, askedValues, extractParamTypes(parametersConfig?.parameters)), "Query failed");
    // `exploreVersion` is to a selection what `filterVersion` is to the filter bar: the one number
    // that says a selection changed - picked in a slicer or clicked on a widget - so every widget
    // asks again.
  }, [connectionId, dataSource, filterValues, filterVersion, parametersConfig, widgetId, connectionsReady, todayReady, today, isSchemaRead, table, widget, widgets, exploreSelections, exploreVersion]);

  // After an undo the rows are still those of the question before: they are not shown as the answer to this one.
  const result = cached?.result ?? null;
  const isAnswer = !result || !widget || answers(result, widget.columns);
  const isWaiting = !!connectionId && !!dataSource && !(connectionsReady && todayReady && isSchemaRead);
  return {
    result: isAnswer ? result : null,
    loading: (cached?.loading ?? false) || !isAnswer || isWaiting,
    error: cached?.error ?? null,
  };
}
