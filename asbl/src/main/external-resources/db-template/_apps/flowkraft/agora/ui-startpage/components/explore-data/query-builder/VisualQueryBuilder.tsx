"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { asDerivedWrite, tableOf, useCanvasStore, type DataSource, type Trial, type VisualQuery, type WidgetType } from "@/lib/stores/canvas-store";
import type { CubeInfo } from "@/lib/rb-api";
import { askAsBefore, askCube, askTable, goneOf, takeOut, type Change } from "@/lib/explore-data/question-clicks";
import { runWhatWasTyped } from "@/lib/explore-data/question-run";
import { ANSWER_TABLE, hasClicksBefore, runsByItself, tablesInUse, visualSideOf, type VisualSide } from "@/lib/explore-data/question-sides";
import { clickOnName, columnsFor, partOf, saysGone, stepsOf, stepsUsed, withoutName, withSum, type Step } from "@/lib/explore-data/question-steps";
import { drawsRows } from "@/lib/explore-data/smart-defaults";
import { hasValueTwice } from "@/lib/explore-data/smart-defaults/probes";
import { chosenColumns, withHidden } from "@/lib/explore-data/shown-columns";
import { rowLimitOf } from "@/lib/explore-data/sql-builder";
import { dialectFor, hasMedian } from "@/lib/explore-data/sql-dialects";
import { refForQuery, tableKey } from "@/lib/explore-data/table-ref";
import type { ColumnSchema, SchemaInfo, TableSchema } from "@/lib/explore-data/types";
import { useBindings, type DashboardBindings } from "@/lib/explore-data/use-bindings";
import { useConnectionType } from "@/lib/explore-data/use-connection-type";
import { useCubes } from "@/lib/explore-data/use-cubes";
import { useDataToday } from "@/lib/explore-data/use-data-today";
import { useLasting } from "@/lib/explore-data/use-lasting";
import { useSlicerPlan } from "@/lib/explore-data/use-slicer-plan";
import type { FarPick } from "@/lib/explore-data/slicer-filters";
import { howToRead } from "@/lib/explore-data/widget-request";
import { groupsNotDrawn, isPickedFromData, numbersNotDrawn } from "@/lib/explore-data/widget-settings";
import { MoreOptions } from "../config-panels/parts";
import { ComputeStep } from "./ComputeStep";
import { CubeQuestion } from "./CubeQuestion";
import { ColumnNames, DataStep, type Source } from "./DataStep";
import { FilterStep } from "./FilterStep";
import { PickedElsewhere } from "./PickedElsewhere";
import { GroupByStep } from "./GroupByStep";
import { LimitStep } from "./LimitStep";
import { LinkingContext, useLinking } from "./linking";
import { SortStep } from "./SortStep";
import { LINK } from "./step-parts";
import { SummarizeStep } from "./SummarizeStep";
import { useGroupClick } from "./use-group-click";

const OWN: Record<"sql" | "script", string> = { sql: "SQL query result", script: "Script result" };

/** The question of a widget by clicks, also when it was asked by SQL: then these are the clicks that say the same. */
export function VisualQueryBuilder({ widgetId, schema }: { widgetId: string; schema: SchemaInfo }) {
  const widget = useCanvasStore((s) => s.widgets.find((w) => w.id === widgetId));
  const trial = useCanvasStore((s) => s.trials[widgetId]);
  const connectionId = useCanvasStore((s) => s.connectionId);
  const parametersConfig = useCanvasStore((s) => s.parametersConfig);
  const { connectionType } = useConnectionType(connectionId);
  const { today } = useDataToday(connectionId);
  const bindings = useBindings();
  const cubes = useCubes(connectionId) ?? [];
  const [keysSaid, setKeysSaid] = useState(0);
  const side = useMemo<VisualSide>(
    () => (widget ? visualSideOf(widget.dataSource, widget.columns, howToRead(useCanvasStore.getState(), widget)) : { kind: "nothing" }),
    // What `howToRead` takes from the canvas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [widget, schema, connectionType, parametersConfig, today, keysSaid],
  );
  // SQL with a join is shown as clicks once the database has said that no row is there twice for it, where its keys do not tell.
  const toAsk = "ask" in side ? side.ask : undefined;
  useEffect(() => {
    if (!toAsk || !connectionId) return;
    let isOpen = true;
    void Promise.all(toAsk.map(({ table, key }) => hasValueTwice(connectionId, table, key)))
      .then((said) => { if (isOpen && said.some((isTwice) => isTwice !== null)) setKeysSaid((n) => n + 1); });
    return () => { isOpen = false; };
  }, [toAsk, connectionId]);
  // SQL that was typed and never ran is run by whoever looks what it says here.
  useEffect(() => { void runWhatWasTyped(widgetId); }, [widgetId]);
  const query = "query" in side ? side.query : null;
  const { linking, ask, guess } = useLinking(widgetId, { connectionId, connectionType, schema, query });
  const far = useSlicerPlan(widgetId)?.far ?? [];
  const { group, asked } = useGroupClick({ connectionId, ask, guess, placeOf: (column) => linking?.placeOf(column) ?? { table: refForQuery(query!), column } });
  if (!widget) return null;

  const { type, dataSource } = widget;
  const table = query && tableOf({ connectionId, schema: { connectionId: connectionId ?? "", info: schema } }, { mode: "visual", visualQuery: query });
  const source: Source = side.kind === "script" ? { kind: "own", label: OWN.script }
    : side.kind === "unread" || query?.table === ANSWER_TABLE ? { kind: "own", label: OWN.sql }
      : query?.kind === "cube" && query.cubeId ? { kind: "cube", key: query.cubeId }
        : query?.table ? { kind: "table", key: tableKey(refForQuery(query)) } : null;
  const isGone = source?.kind === "table" && !table;
  const gone = goneOf({ connectionId, schema: { connectionId: connectionId ?? "", info: schema } }, widget);
  // A list of rows shows the columns that are clicked. A question that groups or sums, and any other widget, shows what it asks;
  // one that was a list with some columns left out can have them back.
  const isList = query?.groupBy.length === 0 && query.summarize.length === 0 && (type === "tabulator" || type === "detail" || query.columns !== undefined);
  const all = table?.columns.filter((c) => !c.linked).map((c) => c.columnName) ?? [];
  const chosen = isList ? chosenColumns(type, widget.displayConfig, query.columns ?? all) : null;
  const choose = (columns: string[] | undefined) => {
    ask({ columns });
    // What was hidden is left out or asked for now: one word says which columns there are.
    if (chosen!.length < (query!.columns ?? all).length) {
      const { widgets, updateWidgetDisplayConfig } = useCanvasStore.getState();
      const now = widgets.find((w) => w.id === widgetId);
      if (now) asDerivedWrite(() => updateWidgetDisplayConfig(widgetId, withHidden(type, now.displayConfig, [])));
    }
  };

  /** Elsewhere a click on a name does what the steps below do: one more group, one more sum, or out again. */
  const clickName = (column: ColumnSchema) => {
    const { does } = clickOnName(query!, column, table!), name = column.columnName;
    if (does === "group") group(column, table!); else ask((now) => (does === "out" ? withoutName(now, name) : withSum(now, name, does === "largest" ? "MAX" : "SUM")));
  };

  return (
    <LinkingContext.Provider value={linking}>
    <div id="widgetQuestion" className="space-y-3">
      <Note widgetId={widgetId} side={side} dataSource={dataSource} trial={trial} cubes={cubes} />
      <DataStep schema={schema} cubes={cubes} source={source} onPickTable={(t) => askTable(widgetId, t, schema)}
        inUse={() => tablesInUse(useCanvasStore.getState().widgets.filter((w) => w.id !== widgetId), schema, connectionType)}
        onPickCube={type === "slicer" ? undefined : (cubeId) => askCube(widgetId, cubeId)}>
        {(joins) => (query && table && type !== "slicer" ? <ColumnNames key={source?.kind === "table" ? source.key : ""} table={linking?.table ?? table} chosen={chosen ?? undefined}
            linked={table.columns.filter((c) => c.linked && (chosen ? chosen.includes(c.columnName) : clickOnName(query, c, table).isIn))} onChoose={chosen ? choose : undefined} clickOf={(c) => clickOnName(query, c, table)} onUse={clickName} joins={joins} />
          : side.kind === "script" && widget.columns ? <ColumnNames table={asTable(widget.columns)} /> : null)}
      </DataStep>
      {isGone && <Line id="tableIsGone" isProblem>This table is not there any more. Pick another one.</Line>}
      {gone && gone.columns.length > 0 && (
        <Line id="columnsAreGone" isProblem action={gone.canGo && <button id="btnTakeOut" type="button" className={LINK} onClick={() => takeOut(widgetId, gone.columns)}>Take {gone.columns.length > 1 ? "them" : "it"} out</button>}>
          {saysGone(gone)}
        </Line>
      )}
      {query?.kind === "cube" && query.cubeId && <CubeQuestion key={query.cubeId} widgetId={widgetId} query={query} connectionId={connectionId} bindings={bindings} />}
      {query && table && (
        <Steps key={source?.kind === "table" ? source.key : ""} type={type} isFromData={isPickedFromData(widget.displayConfig, "type")} isRowByRow={drawsRows(type, widget.displayConfig)} notDrawn={{ groups: groupsNotDrawn(type, widget.displayConfig, query), numbers: numbersNotDrawn(type, widget.displayConfig, query, widget.columns) }} {...{ connectionId, table, query, far, bindings, ask, group, asked }}
          hasMedian={hasMedian(dialectFor(connectionType))} />
      )}
    </div>
    </LinkingContext.Provider>
  );
}

const asTable = (columns: ColumnSchema[]): TableSchema => ({ tableName: "", tableType: "VIEW", columns, primaryKeyColumns: [] });

function Steps({ notDrawn, type, isFromData, connectionId, table, query, far, isRowByRow, hasMedian: canMedian, bindings, ask, group, asked }: {
  group: (column: ColumnSchema, table: TableSchema) => void; asked?: string;
  notDrawn: { groups: readonly string[]; numbers: VisualQuery["summarize"] };
  /** What is picked on other tables and can narrow it. */
  far: readonly FarPick[];
  ask: (change: Change) => void; type: WidgetType; isFromData: boolean; connectionId: string | null; table: TableSchema; query: VisualQuery; isRowByRow: boolean; hasMedian: boolean; bindings: DashboardBindings;
}) {
  const { first, more } = stepsOf(type, isFromData);
  // The second part of a date stands under Group by, and is no column to filter or to sum.
  const parts = (query.computed ?? []).filter((c) => partOf(query, c) !== null).map((c) => c.name);
  const all = columnsFor(query, table.columns), columns = all.filter((c) => !parts.includes(c.columnName));
  const from = refForQuery(query);
  const automatic = rowLimitOf({ ...query, limit: undefined, limitParam: undefined }, isRowByRow);
  // One number has no list to sort or to cut.
  const isOffered = (step: Step) => automatic > 0 || (step !== "sort" && step !== "limit") || stepsUsed([step], query) > 0;

  const drawn = (step: Step) => {
    switch (step) {
      case "filter":
        return (
          <FilterStep key={step} {...{ connectionId, table, columns, bindings }} source={from} filters={query.filters} switches={bindings.switches} onChange={(filters) => ask({ filters })}>
            <PickedElsewhere far={far} slicedBy={query.slicedBy} onChange={(slicedBy) => ask({ slicedBy })} />
          </FilterStep>
        );
      case "summarize":
        return <SummarizeStep key={step} {...{ connectionId, table, columns, query }} source={from} hasMedian={canMedian} notDrawn={notDrawn.numbers} onChange={(summarize) => ask({ summarize })} />;
      case "group":
        return <GroupByStep key={step} {...{ connectionId, type, table, columns, query, asked }} notDrawn={notDrawn.groups} onChange={ask} onAdd={(column) => group(column, table)} />;
      case "sort":
        return <SortStep key={step} {...{ query, table }} columns={all} onChange={(sort) => ask({ sort })} />;
      case "limit":
        return <LimitStep key={step} query={query} automatic={automatic} counts={bindings.counts} onChange={ask} />;
      case "compute":
        return <ComputeStep key={step} table={table} computed={query.computed ?? []} parts={parts} onChange={(computed) => ask({ computed })} />;
    }
  };
  const isNarrowed = more.includes("filter") && query.filters.length === 0 && far.some(({ by }) => by);
  const [rest, used] = [more.filter(isOffered), stepsUsed(more, query) + (isNarrowed ? 1 : 0)];
  return (
    <>
      {first.filter(isOffered).map(drawn)}
      {rest.length > 0 && <MoreOptions key={type} changed={used} isOpen={used > 0}><div className="space-y-3">{rest.map(drawn)}</div></MoreOptions>}
    </>
  );
}

/** What a person has to know here of the SQL or the script they wrote, one thing at a time; nothing when it says what the clicks say. */
function Note({ widgetId, side, dataSource, trial, cubes }: { widgetId: string; side: VisualSide; dataSource: DataSource | null; trial: Trial | undefined; cubes: CubeInfo[] }) {
  const { openSide } = useCanvasStore.getState();
  const draft = dataSource?.draft?.text.trim() ? dataSource.draft : undefined;
  const isWrong = draft && trial?.error && trial.language === draft.language && trial.text === draft.text;
  const isRunning = Boolean(trial?.isRunning || (draft && !isWrong && runsByItself(draft.language, draft.text)));
  const lasts = useLasting(isRunning, 400);
  if (isRunning) return lasts && <Line>Running your {(trial ?? draft)?.language === "script" ? "script" : "SQL"}…</Line>;
  if (draft) {
    return (
      <Line isProblem={Boolean(isWrong)} action={<button id="btnOpenDraft" type="button" className={LINK} onClick={() => openSide(widgetId, draft.language)}>Open it</button>}>
        Your {draft.language === "sql" ? "SQL" : "script"} {isWrong ? "does not work yet." : "has not run yet."}{side.kind === "nothing" ? "" : " Below is the last question that worked."}
      </Line>
    );
  }
  const before = hasClicksBefore(dataSource) ? dataSource!.visualQuery! : null;
  const name = before && (before.kind === "cube" ? cubes.find((c) => c.id === before.cubeId)?.name ?? "the cube" : before.table === ANSWER_TABLE ? "the last clicks" : before.table);
  const back = name && <button id="btnBackToClicks" type="button" className={LINK} onClick={() => askAsBefore(widgetId)}>Back to {name}</button>;
  if (side.kind === "script") return <Line action={back}>Data comes from a custom script.</Line>;
  if (side.kind === "unread") return <Line action={back}>Your SQL does more than clicks can say: {side.why}.</Line>;
  if (side.kind === "answer") return <Line action={back}>Your SQL does more than clicks can say: {side.why}. The result can be filtered, grouped and sorted here.</Line>;
  if (side.kind === "question" && side.notes.length > 0) return <Line>This is what your SQL asks. A change here writes it anew: {side.notes.join("; ")}.</Line>;
  return null;
}

function Line({ id = "visualNote", isProblem, action, children }: { id?: string; isProblem?: boolean; action?: ReactNode; children: ReactNode }) {
  return (
    <p id={id} role="status" className={`rounded-md px-2 py-1.5 text-xs ${isProblem ? "bg-error/10 text-error" : "bg-base-200/60 text-base-content/70"}`}>
      {children}{action && <> {action}</>}
    </p>
  );
}
