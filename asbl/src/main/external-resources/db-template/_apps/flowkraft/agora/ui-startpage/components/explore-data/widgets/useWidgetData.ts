"use client";

import { useEffect } from "react";
import { asDerivedWrite, useCanvasStore } from "@/lib/stores/canvas-store";
import { useConnectionType } from "@/lib/explore-data/use-connection-type";
import { readTablesAgain, useConnectionSchema } from "@/lib/explore-data/use-connection-schema";
import { useDataToday } from "@/lib/explore-data/use-data-today";
import { readsDaysAsDeclared } from "@/lib/explore-data/cube-selection";
import { askOfCube, nameFieldsOf } from "@/lib/explore-data/question-clicks";
import { whatIsWrong } from "@/lib/explore-data/question-error";
import { extractParamTypes } from "@/lib/explore-data/sql-builder";
import { answers } from "@/lib/explore-data/widget-data";
import { LAST_EXEC, shouldReExecute } from "@/lib/explore-data/widget-exec-cache";
import { requestOf, withWritten, type WidgetRequest } from "@/lib/explore-data/widget-request";

/**
 * Runs one request of a widget and keeps its answer, unless the widget asked something else meanwhile (or is gone): then
 * the later answer is the one that counts. The request does not belong to the component that sent it, so a widget that is
 * drawn anew, as another type, still gets its rows.
 */
function run(widgetId: string, { exec, send }: WidgetRequest): void {
  LAST_EXEC.set(widgetId, exec);
  const { setWidgetQueryLoading, setWidgetQueryResult, setWidgetQueryError } = useCanvasStore.getState();
  const isLatest = () => LAST_EXEC.get(widgetId) === exec;
  setWidgetQueryLoading(widgetId);
  send()
    .then((res) => { if (isLatest()) setWidgetQueryResult(widgetId, res); })
    .catch((e) => {
      if (!isLatest()) return;
      const { parametersConfig, connectionId, widgets } = useCanvasStore.getState();
      setWidgetQueryError(widgetId, whatIsWrong(e instanceof Error ? e.message : String(e), { language: exec.mode, text: exec.sql }, parametersConfig?.parameters));
      // Clicks make no question that cannot be answered, so the table is not what it was: what is gone from it is said by its name.
      if (connectionId && widgets.find((w) => w.id === widgetId)?.dataSource?.mode === "visual") void readTablesAgain(connectionId);
    });
}

/** useWidgetData — the single fetcher for a widget's query result.
 *
 * Asks what `requestOf` says the widget asks and writes the answer into `canvas-store.queryResults[widgetId]`. All consumers (this hook's
 * own return value for the widget, the panel, the Data tab) read from that single store entry: one backend call per question, no matter
 * how many consumers are subscribed. It asks again when the text, a value the text names, or the count of "Run" changes.
 */
export function useWidgetData(widgetId: string) {
  const widget = useCanvasStore((s) => s.widgets.find((w) => w.id === widgetId));
  const connectionId = useCanvasStore((s) => s.connectionId);
  // What a request is made of. The whole widget list, because a slicer or a widget that filters may be any other widget.
  const widgets = useCanvasStore((s) => s.widgets);
  const filterValues = useCanvasStore((s) => s.filterValues);
  const parametersConfig = useCanvasStore((s) => s.parametersConfig);
  const exploreSelections = useCanvasStore((s) => s.exploreSelections);
  const links = useCanvasStore((s) => s.dashboardSettings.links);
  // Store reader — this is what the widget renders from.  QueryBuilder and
  // ConfigPanel read the same entry so they all see one execution.
  const cached = useCanvasStore((s) => s.queryResults[widgetId]);

  // SQL is written for the database behind the connection, so the list of connections has to be read first.
  const { isRead: connectionsReady } = useConnectionType(connectionId);

  // The same wait for the data's today: a relative date filter counts from it.
  const { today, ready: todayReady } = useDataToday(connectionId);

  const dataSource = widget?.dataSource;

  // The server writes a cube's SQL, and a filter of the dashboard that became a Date, or no longer is one, changes it.
  const { cubeSelection } = (dataSource?.mode === "visual" && dataSource.visualQuery) || {};
  const areDaysRight = !cubeSelection?.paramBindings || !dataSource?.generatedSql
    || readsDaysAsDeclared(dataSource.generatedSql, cubeSelection.paramBindings, extractParamTypes(parametersConfig?.parameters));
  useEffect(() => { if (!areDaysRight) void askOfCube(widgetId, (now) => now); }, [areDaysRight, widgetId]);

  const isNamed = !cubeSelection || widget?.displayConfig.columnSettings !== undefined;
  // A cube that cannot be read says so where its question is asked.
  useEffect(() => { if (!isNamed) nameFieldsOf(widgetId).catch(() => {}); }, [isNamed, widgetId]);

  // The table's columns say how a value is written in SQL and what the columns of the answer are, so a question about a table
  // waits until the tables are read (once per canvas).
  const schema = useConnectionSchema();
  const isSchemaRead = schema !== undefined || dataSource?.mode !== "visual";
  const isReady = connectionsReady && todayReady && isSchemaRead;

  useEffect(() => {
    if (!connectionId || !dataSource || !isReady) return;
    const canvas = useCanvasStore.getState();
    const now = canvas.widgets.find((w) => w.id === widgetId);
    const request = now && requestOf(canvas, now);
    if (!now?.dataSource || !request) {
      LAST_EXEC.delete(widgetId);
      canvas.clearWidgetQueryLoading(widgetId);
      return;
    }
    // What the published dashboard asks, kept beside the question. It follows from it: no edit to undo.
    const written = withWritten(now.dataSource, request.written);
    if (written !== now.dataSource) asDerivedWrite(() => canvas.updateWidgetDataSource(widgetId, written));
    if (shouldReExecute(LAST_EXEC.get(widgetId), request.exec)) run(widgetId, request);
  }, [connectionId, dataSource, filterValues, parametersConfig, widgetId, isReady, today, schema, widget, widgets, exploreSelections, links]);

  // After an undo the rows are still those of the question before: they are not shown as the answer to this one.
  const result = cached?.result ?? null;
  const isAnswer = !result || !widget || answers(result, widget);
  const isWaiting = !!connectionId && !!dataSource && !isReady;
  return {
    result: isAnswer ? result : null,
    loading: (cached?.loading ?? false) || !isAnswer || isWaiting,
    error: cached?.error ?? null,
  };
}
