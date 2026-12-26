/*
 * What a widget asks the server now: the text it sends, what decides that it has to be sent again, and what is written down beside the
 * question for the published dashboard, which asks the very same. One place for the canvas (`useWidgetData`), for a text that is only
 * being tried (`question-run.ts`) and for Publish.
 */
import type { CanvasState, DataSource, Widget } from "@/lib/stores/canvas-store";
import { tableOf } from "@/lib/stores/canvas-store";
import { executeQuery, executeScript, getConnectionType, getDataToday } from "@/lib/rb-api";
import { drillFieldsOf, drillFiltersOf, rowsQueryOf } from "./drill-rows";
import { NEXT_DAY_SUFFIX } from "./date-parameters";
import { sqlOf, tablesOf } from "./question-sides";
import { sameText } from "./sql-text";
import { SLICER_MAX_VALUES, type SlicerDslOptions } from "./dsl-sync/slicer-mapping";
import {
  selectableFieldsForTables, slicerFieldOf, slicerFilterPlanFor, slicerNarrowingLines, slicerParamValues, tablesReadBy, wrapWithSlicerFilters, type SlicerFilterPlan,
} from "./slicer-filters";
import { wrongSumIn } from "./repeated-numbers";
import { drawsRows, groupsDrawn } from "./smart-defaults";
import { saidValueTwice } from "./smart-defaults/probes";
import { buildDistinctValuesSql, buildSql, columnKindsOf, extractParamTypes, sqlForDataSource, type BuildSqlOptions } from "./sql-builder";
import { dialectFor } from "./sql-dialects";
import type { ReadContext } from "./sql-reader";
import { findTable, refForQuery } from "./table-ref";
import { linkRulesOf } from "./told-links";
import { questionOf, visualQueryOf } from "./widget-data";
import type { QueryResult } from "./types";
import type { LastExec } from "./widget-exec-cache";

type Canvas = Pick<CanvasState, "connectionId" | "schema" | "widgets" | "filterValues" | "parametersConfig" | "exploreSelections" | "dashboardSettings">;

const NO_TABLES = { tables: [], notes: null };

/** How a question of this widget is written as SQL on this canvas. */
export function howToWrite(canvas: Canvas, widget: Widget, dataSource = widget.dataSource): BuildSqlOptions {
  return {
    connectionType: getConnectionType(canvas.connectionId),
    // A number is compared as a number and a date as the vendor's date literal: the strict vendors reject the quoted form.
    columnKinds: columnKindsOf(tableOf(canvas, dataSource)?.columns),
    // A filter bound to a Date parameter means the whole day it names.
    paramTypes: extractParamTypes(canvas.parametersConfig?.parameters),
    today: getDataToday(canvas.connectionId),
    drawsRows: drawsRows(widget.type, widget.displayConfig),
    groups: groupsDrawn(widget.type, widget.displayConfig, visualQueryOf(dataSource)),
  };
}

/** What SQL of this widget is read with (`readSql`). */
export function howToRead(canvas: Canvas, widget: Widget): Omit<ReadContext, "before" | "answered"> & { listsValues: boolean } {
  const { connectionType, paramTypes, today, drawsRows: isDrawnByRow } = howToWrite(canvas, widget);
  const schema = canvas.schema?.connectionId === canvas.connectionId ? canvas.schema.info : null;
  const standsOnce: ReadContext["standsOnce"] = (table, key) => {
    const isTwice = canvas.connectionId ? saidValueTwice(canvas.connectionId, table, key) : null;
    return isTwice === null ? null : !isTwice;
  };
  return { schema: schema ?? NO_TABLES, connectionType, paramTypes, today, drawsRows: isDrawnByRow, standsOnce, listsValues: widget.type === "slicer" };
}

/** What the slicers of this canvas do to this widget. */
export function slicerPlanOf(canvas: Pick<Canvas, "connectionId" | "schema" | "widgets" | "dashboardSettings">, widget: Widget): SlicerFilterPlan {
  const names = (columns: { columnName: string }[] | null | undefined) => columns?.map((c) => c.columnName);
  const schema = canvas.schema?.connectionId === canvas.connectionId ? canvas.schema.info : null, query = visualQueryOf(widget.dataSource);
  const table = schema && query?.table && !query.from ? findTable(schema, refForQuery(query)) : undefined;
  return slicerFilterPlanFor(widget, canvas.widgets, names(widget.columns), names(tableOf(canvas, widget.dataSource)?.columns),
    table && { table, schema: schema!, rules: linkRulesOf(canvas, getConnectionType(canvas.connectionId)) });
}

export interface WidgetRequest {
  /** What was sent, to know whether it has to be sent again. */
  exec: LastExec;
  /** What follows from the question and is kept beside it, for the published dashboard. */
  written: Pick<DataSource, (typeof KEYS)[number]>;
  send: () => Promise<QueryResult>;
}

/** The other fields of this canvas that can be picked and that these columns have: what is picked there shortens the list of a slicer. */
function otherFieldsOf(canvas: Pick<Canvas, "widgets">, slicer: Widget, columns: readonly { columnName: string }[] | null | undefined): string[] {
  const own = slicerFieldOf(slicer);
  return selectableFieldsForTables(canvas.widgets, tablesReadBy(slicer)).filter((f) => f !== own && columns?.some((c) => c.columnName === f));
}

/** The values a slicer lists by clicks: those of one column of its table. `others`: with a condition for what is picked in these fields. */
function listSqlOf(canvas: Canvas, widget: Widget, field: string, others: readonly string[] = []): string | null {
  const query = widget.dataSource?.visualQuery;
  if (!query?.table || !field) return null;
  const dialect = dialectFor(getConnectionType(canvas.connectionId));
  const { maxValues, sort } = (widget.displayConfig.dslConfig ?? {}) as SlicerDslOptions;
  return buildDistinctValuesSql(refForQuery(query), field, maxValues ?? SLICER_MAX_VALUES, dialect, slicerNarrowingLines(others, dialect), sort);
}

/** The column a slicer by clicks would list with these very words; null for any other SQL. */
export function columnListedBy(canvas: Canvas, widget: Widget, sql: string): string | null {
  const columns = tableOf(canvas, { mode: "visual", visualQuery: widget.dataSource?.visualQuery })?.columns ?? [];
  return columns.find(({ columnName }) => sameText(sql, listSqlOf(canvas, widget, columnName) ?? ""))?.columnName ?? null;
}

/** What the filters say that this text names, and as what: another value or another type of one of them asks again. A filter it does not
 *  name changes nothing for it. */
function saidTo(text: string, values: Record<string, string>, { parametersConfig }: Canvas): string {
  const isNamed = (name: string) => new RegExp(`\\b${name}(${NEXT_DAY_SUFFIX})?\\b`).test(text);
  const types = extractParamTypes(parametersConfig?.parameters);
  return JSON.stringify(Object.keys(values).filter(isNamed).sort().map((name) => [name, values[name], types[name]]));
}

/** The request of a widget, or null when it asks nothing. */
export function requestOf(canvas: Canvas, widget: Widget): WidgetRequest | null {
  const { connectionId, widgets, filterValues, parametersConfig } = canvas;
  const { dataSource } = widget;
  if (!connectionId || !dataSource) return null;
  const { mode } = dataSource;
  const executeVersion = dataSource.executeVersion ?? 0;
  const parameters = parametersConfig?.parameters;
  const connectionType = getConnectionType(connectionId);
  const tables = tablesOf(dataSource, canvas.schema?.info, connectionType);

  // Which values of the filter bar a script reads cannot be told from its text, so each change runs it, as the published dashboard does.
  if (mode === "script") {
    const script = dataSource.script;
    if (!script?.trim()) return null;
    const values = filterValues ?? {};
    return {
      exec: { mode, executeVersion, sql: script, filterSnapshot: JSON.stringify([values, extractParamTypes(parameters)]) },
      written: { generatedSql: dataSource.generatedSql, tables },
      send: () => executeScript(connectionId, script, values, parameters),
    };
  }

  // A slicer lists every value, whatever is picked elsewhere. The published dashboard asks for the same list with the conditions of the
  // others: what it then lacks is grey (`slicerGreys`).
  if (widget.type === "slicer") {
    const raw = mode === "visual" ? listSqlOf(canvas, widget, slicerFieldOf(widget)) : sqlOf(dataSource);
    if (!raw?.trim()) return null;
    const others = otherFieldsOf(canvas, widget, mode === "visual" ? tableOf(canvas, dataSource)?.columns : widget.columns);
    const values = filterValues ?? {};
    return {
      exec: { mode: "sql", executeVersion, sql: raw, filterSnapshot: saidTo(raw, values, canvas) },
      written: {
        generatedSql: mode === "visual" ? raw : dataSource.generatedSql,
        slicerValuesSql: mode === "visual" ? listSqlOf(canvas, widget, slicerFieldOf(widget), others)! : wrapWithSlicerFilters(raw, others, dialectFor(connectionType)),
        tables,
      },
      send: () => executeQuery(connectionId, raw, values, extractParamTypes(parameters)),
    };
  }

  // What is picked in the slicers, and by a click on a widget that filters. A field with nothing picked travels too, as an empty value:
  // that turns its condition into "every row", here and on the published dashboard (`slicer-filters.ts`).
  const plan = slicerPlanOf(canvas, widget);
  const values = { ...(filterValues ?? {}), ...slicerParamValues(widgets, canvas.exploreSelections) };
  const how = howToWrite(canvas, widget);
  // A question by clicks takes these conditions into its own WHERE, before it sums: the only place that is right for a single number. A
  // condition on a linked table brings its link along.
  const query = mode === "visual" ? dataSource.visualQuery : undefined;
  const isJoined = query !== undefined && plan.linked.length > (query.linked?.length ?? 0);
  const narrowed = isJoined ? { ...dataSource, visualQuery: { ...query, linked: plan.linked } } : dataSource;
  const howNarrowed = { ...(isJoined ? howToWrite(canvas, widget, narrowed) : how), slicerFilters: plan.filters };
  const raw = mode === "visual" ? sqlForDataSource(narrowed, howNarrowed) : sqlOf(dataSource);
  if (!raw?.trim()) return null;
  // The lists of the Data tab offer no such sum, but a canvas is also made by an agent, a script or by hand. No number is better than a wrong one.
  const wrong = mode === "visual" && dataSource.visualQuery?.kind !== "cube" ? wrongSumIn(dataSource.visualQuery!, how.columnKinds) : null;
  if (wrong) return { exec: { mode: "sql", executeVersion, sql: raw, filterSnapshot: "" }, written: { tables }, send: () => Promise.reject(new Error(wrong)) };
  // SQL of a person's own is theirs: it is read as it stands, and the conditions are asked of its answer.
  const asked = plan.wrapFields.length > 0 ? wrapWithSlicerFilters(raw, plan.wrapFields, dialectFor(connectionType)) : raw;

  // The rows behind one bar or one table row: the question without its sums, for the group that is clicked (`drill-rows.ts`).
  const rowsFields = query && (widget.type === "chart" || widget.type === "tabulator") ? drillFieldsOf(query, how.columnKinds) : [];
  const rowsSql = rowsFields.length > 0
    ? buildSql(rowsQueryOf(narrowed.visualQuery!), { ...howNarrowed, slicerFilters: [...plan.filters, ...drillFiltersOf(query!, rowsFields)] }) || undefined
    : undefined;

  return {
    exec: { mode: "sql", executeVersion, sql: asked, filterSnapshot: saidTo(asked, values, canvas) },
    written: {
      // The question by clicks without a pick: what the SQL side of the Data tab shows, and what a page nobody filters runs.
      generatedSql: !query || query.kind === "cube" ? dataSource.generatedSql
        : plan.filters.length === 0 ? raw : sqlForDataSource(dataSource, how) ?? undefined,
      slicerSql: plan.filters.length > 0 || plan.wrapFields.length > 0 ? asked : undefined,
      rowsSql,
      rowsFields: rowsSql ? rowsFields : undefined,
      tables,
    },
    send: () => executeQuery(connectionId, asked, values, how.paramTypes),
  };
}

/** What may leave a widget without a row: what is picked in the filters of the dashboard, or the conditions of its own question. */
export function narrowedBy(canvas: Canvas, widget: Widget): "picks" | "conditions" | null {
  const text = requestOf(canvas, widget)?.exec.sql;
  if (!text) return null;
  const picks = { ...(canvas.filterValues ?? {}), ...slicerParamValues(canvas.widgets, canvas.exploreSelections) };
  if (Object.entries(picks).some(([name, value]) => value?.trim() && new RegExp(`\\b${name}\\b`).test(text))) return "picks";
  const query = questionOf(widget);
  const isNarrowed = query?.kind === "cube" ? (query.cubeSelection?.filters?.length ?? 0) + (query.cubeSelection?.segments?.length ?? 0) > 0
    : query ? query.filters.length > 0 : /\b(?:where|having)\b/i.test(text);
  return isNarrowed ? "conditions" : null;
}

const KEYS = ["generatedSql", "slicerSql", "slicerValuesSql", "rowsSql", "rowsFields", "tables"] as const;

/** The data source with what follows from its question, and nothing that followed from the one before; the same object when it says so
 *  already. */
export function withWritten(dataSource: DataSource, written: WidgetRequest["written"]): DataSource {
  const said = (ds: Partial<DataSource>) => JSON.stringify(KEYS.map((key) => (ds[key]?.length ? ds[key] : null)));
  if (said(dataSource) === said(written)) return dataSource;
  return { ...dataSource, ...Object.fromEntries(KEYS.map((key) => [key, written[key]])) };
}

/** The widget as it is published: with the very SQL this canvas asks now. */
export function asPublished(canvas: Canvas, widget: Widget): Widget {
  const { dataSource } = widget;
  // Without the tables a value could be written as text where the database wants a number: what was written when they were there stays.
  if (!dataSource || (!canvas.schema?.info && dataSource.generatedSql)) return widget;
  const request = requestOf(canvas, widget);
  return request ? { ...widget, dataSource: withWritten(dataSource, request.written) } : widget;
}
