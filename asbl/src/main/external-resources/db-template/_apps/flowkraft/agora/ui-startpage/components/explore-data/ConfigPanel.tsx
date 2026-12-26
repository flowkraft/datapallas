"use client";

import { useMemo } from "react";
import { useCanvasStore } from "@/lib/stores/canvas-store";
import type { Widget, WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import type { ColumnSchema } from "@/lib/explore-data/types";
import { factsOf, questionOf, visualQueryOf, type WidgetFacts } from "@/lib/explore-data/widget-data";
import { drawsData, hasSettings, isTile, problemOf, tileName } from "@/lib/explore-data/widget-settings";
import { sqlOf } from "@/lib/explore-data/question-sides";
import { runEditor } from "@/lib/explore-data/question-run";
import { hasCode } from "@/lib/explore-data/code-view";
import type { ComponentType } from "react";
import type { PanelTab, WidgetType } from "@/lib/stores/canvas-store";
import { QueryBuilder } from "./query-builder/QueryBuilder";
import { VisualizeAs } from "./config-panels/VisualizeAs";
import { ChartConfig } from "./config-panels/ChartConfig";
import { TabulatorConfig } from "./config-panels/TabulatorConfig";
import { PivotConfig } from "./config-panels/PivotConfig";
import { ValueConfig } from "./config-panels/ValueConfig";
import { MapConfig } from "./config-panels/MapConfig";
import { SankeyConfig } from "./config-panels/SankeyConfig";
import { GaugeConfig } from "./config-panels/GaugeConfig";
import { TrendConfig } from "./config-panels/TrendConfig";
import { ProgressConfig } from "./config-panels/ProgressConfig";
import { DetailConfig } from "./config-panels/DetailConfig";
import { HtmlConfig } from "./config-panels/HtmlConfig";
import { SlicerConfig } from "./config-panels/SlicerConfig";
import { DslCustomizer } from "./config-panels/DslCustomizer";
import { ColumnSettingsPanel } from "./config-panels/ColumnSettingsPanel";
import { MoreSettings, TitleSetting } from "./config-panels/WidgetHeadingConfig";
import { FrameConfig } from "./config-panels/FrameConfig";
import { TextConfig } from "./config-panels/TextConfig";
import { WIDGET_NAMES } from "./widget-names";

// Stable empty array for the `widget.columns ?? EMPTY_COLS` fallback so
// downstream useMemo/useEffect deps don't invalidate on every render of a
// widget with no columns yet.
const EMPTY_COLS: ColumnSchema[] = [];

/** The settings of each type that draws rows. */
const TYPE_CONFIG: Partial<Record<WidgetType, ComponentType<{
  config: WidgetDisplayConfig; facts: WidgetFacts; onChange: (config: WidgetDisplayConfig) => void;
}>>> = {
  chart: ChartConfig, tabulator: TabulatorConfig, pivot: PivotConfig, value: ValueConfig, map: MapConfig, sankey: SankeyConfig,
  gauge: GaugeConfig, trend: TrendConfig, progress: ProgressConfig, detail: DetailConfig,
};

/** On the edge of the panel, where the button stands that brings it back: a line of its own would take the room of a setting. */
function CollapseButton() {
  return (
    <button id="btnCollapseRightPanel" type="button" onClick={() => useCanvasStore.getState().closePanel()} title="Hide this panel" aria-label="Hide this panel"
      className="absolute left-0 top-1/2 z-10 -translate-y-1/2 rounded-r py-3 text-base-content/50 transition-colors hover:bg-base-200 hover:text-base-content focus-visible:outline-2 focus-visible:outline-primary/60">
      {/* Heroicon: chevron-right */}
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" aria-hidden="true" className="h-3.5 w-3.5"><path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" /></svg>
    </button>
  );
}

/** The names of the tables a slicer lists values of: it filters what is built on them. */
const tablesFiltered = ({ dataSource }: Widget): string[] => {
  const { table } = visualQueryOf(dataSource) ?? {};
  return table ? [table] : (dataSource?.tables ?? []).map((key) => key.split(".").pop()!);
};

export function ConfigPanel() {
  const selectedWidget = useCanvasStore((s) => s.widgets.find((w) => w.id === s.selectedWidgetId));
  const answer = useCanvasStore((s) => (s.selectedWidgetId ? s.queryResults[s.selectedWidgetId] : undefined));
  const trial = useCanvasStore((s) => (s.selectedWidgetId ? s.trials[s.selectedWidgetId] : undefined));
  const connectionId = useCanvasStore((s) => s.connectionId);
  const isSchemaRead = useCanvasStore((s) => s.schema?.connectionId === s.connectionId);
  const { updateWidgetDisplayConfig, pickWidgetType, openColumnSettings, openPanel } = useCanvasStore.getState();
  const asksForColumn = useCanvasStore((s) => s.openColumn);
  const activeTab = useCanvasStore((s) => s.panelTab);
  // Its lists show numbers and days as they will be written.
  useCanvasStore((s) => s.dashboardSettings.locale);
  // What the data of the widget is: read here, decided in the store. The panel never fetches and never picks anything.
  const columns: ColumnSchema[] = selectedWidget?.columns ?? EMPTY_COLS;
  const result = answer?.result ?? null;
  const facts = useMemo(() => (selectedWidget ? factsOf(selectedWidget, result) : null), [selectedWidget, result]);
  const sampleData = useMemo(() => result?.data?.slice(0, 5) ?? [], [result]);
  const type = selectedWidget?.type;
  const listsColumns = type === "tabulator" || type === "detail" || type === "pivot" ? type : null;
  const openColumn = listsColumns && facts?.columns.find((c) => c.columnName === asksForColumn?.field)?.columnName;

  const widgetQueryLoading = (answer?.loading ?? false) || (trial?.isRunning ?? false);
  const source = selectedWidget?.dataSource;
  const isWritten = source !== null && source !== undefined && source.mode !== "visual";
  const isAsking = widgetQueryLoading || (!!visualQueryOf(source)?.table && !isSchemaRead);
  const isCube = visualQueryOf(source)?.kind === "cube";
  /** A written query names its columns with its rows only. */
  const hasNoRows = !widgetQueryLoading && !!result && result.data.length === 0;
  const hasText = !!(source?.draft?.text ?? (source?.mode === "script" ? source.script : sqlOf(source)))?.trim();
  const isWrong = !widgetQueryLoading && !!(source?.draft ? trial?.error : answer?.error);
  /** Typed and never run: a script that does more than ask is not run by itself. */
  const canRun = isWritten && hasText && !hasNoRows && !isWrong && !isAsking;
  /** The question of the widget itself does not work: it draws nothing, so there is nothing to set about how. */
  const isBroken = !widgetQueryLoading && !!answer?.error;
  const noColumns = isAsking ? "How it looks can be set once its data is there."
    : !isWritten ? (isCube ? "Pick fields of the cube in the Data tab first." : "Pick a table in the Data tab first.")
      : !hasText ? "Write the query in the Data tab first."
        : hasNoRows ? "The query returned no rows, so its columns are not known."
          : isWrong ? "The query does not work yet. The Data tab says why."
            : "The columns are known once the query has run.";
  const runTheQuery = () => {
    if (selectedWidget && isWritten) runEditor(selectedWidget.id, source.draft?.language ?? (source.mode as "sql" | "script"));
  };

  // A type that still asks for something, as a progress bar for its goal, is answered under Display. HTML is written there.
  const pickType = (type: WidgetType) => {
    if (!selectedWidget) return;
    pickWidgetType(selectedWidget.id, type);
    const now = useCanvasStore.getState().widgets.find((w) => w.id === selectedWidget.id);
    const problem = now && problemOf(type, now.displayConfig, factsOf(now, result));
    if (type === "html" || (problem && !problem.asks && !problem.instead)) openPanel("display");
  };

  if (!selectedWidget) {
    return (
      <div className="relative w-80 shrink-0 border-l border-base-300 bg-base-200/30">
        <CollapseButton />
        <div className="flex h-full items-center justify-center">
          <div className="text-center p-6">
            {/* Heroicon: adjustments-horizontal */}
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-8 h-8 mx-auto mb-2 text-base-content/30"><path strokeLinecap="round" strokeLinejoin="round" d="M10.5 6h9.75M10.5 6a1.5 1.5 0 1 1-3 0m3 0a1.5 1.5 0 1 0-3 0M3.75 6H7.5m3 12h9.75m-9.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-3.75 0H7.5m9-6h3.75m-3.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-9.75 0h9.75" /></svg>
            <p className="text-sm text-base-content/60">Select a component to configure</p>
          </div>
        </div>
      </div>
    );
  }

  const isDataWidget = drawsData(selectedWidget.type);
  const TypeConfig = TYPE_CONFIG[selectedWidget.type];
  const isSlicer = selectedWidget.type === "slicer";
  // "Your own HTML" under every widget, switched off for now:
  // const offersOwnHtml = true;
  const offersOwnHtml = !!selectedWidget.isCustom || selectedWidget.type === "html";

  const handleDisplayChange = (config: WidgetDisplayConfig) => {
    updateWidgetDisplayConfig(selectedWidget.id, config);
  };
  const closeColumn = () => openColumnSettings(selectedWidget.id, null);
  const turnTo = (tab: PanelTab) => {
    openPanel(tab);
    if (asksForColumn) closeColumn();
  };

  return (
    <div id="configPanel" className="relative w-80 shrink-0 border-l border-base-300 bg-base-200/30 flex flex-col overflow-hidden">
      <CollapseButton />
      <div className="p-4 space-y-3 overflow-y-auto flex-1">
        {isDataWidget && (
          <VisualizeAs type={selectedWidget.type} facts={facts} offersOwnHtml={offersOwnHtml} onPick={pickType} />
        )}

        {/* Widget type label (for non-data widgets) */}
        {!isDataWidget && (
          <p className="text-[10px] font-semibold uppercase tracking-wider text-base-content/60">{WIDGET_NAMES[selectedWidget.type]}</p>
        )}

        {/* Tab switcher — only for data widgets */}
        {isDataWidget && (
          <div className="flex gap-0.5 p-0.5 bg-base-200/50 rounded-lg">
            <button
              id="btnDataTab"
              aria-pressed={activeTab === "data"}
              onClick={() => turnTo("data")}
              className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-1 text-[11px] font-medium rounded-md transition-colors ${
                activeTab === "data" ? "bg-base-100 text-base-content shadow-sm" : "text-base-content/60 hover:text-base-content"
              }`}
            >
              {/* Heroicon: circle-stack */}
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-3 h-3"><path strokeLinecap="round" strokeLinejoin="round" d="M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 0v3.75m-16.5-3.75v3.75m16.5 0v3.75C20.25 16.153 16.556 18 12 18s-8.25-1.847-8.25-4.125v-3.75m16.5 0c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125" /></svg>
              Data
            </button>
            <button
              id="btnDisplayTab"
              aria-pressed={activeTab === "display"}
              onClick={() => turnTo("display")}
              className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-1 text-[11px] font-medium rounded-md transition-colors ${
                activeTab === "display" ? "bg-base-100 text-base-content shadow-sm" : "text-base-content/60 hover:text-base-content"
              }`}
            >
              {/* Heroicon: swatch */}
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-3 h-3"><path strokeLinecap="round" strokeLinejoin="round" d="M4.098 19.902a3.75 3.75 0 0 0 5.304 0l6.401-6.402M6.75 21A3.75 3.75 0 0 1 3 17.25V4.125C3 3.504 3.504 3 4.125 3h5.25c.621 0 1.125.504 1.125 1.125v4.072M6.75 21a3.75 3.75 0 0 0 3.75-3.75V8.197M6.75 21h13.125c.621 0 1.125-.504 1.125-1.125v-5.25c0-.621-.504-1.125-1.125-1.125h-4.072M10.5 8.197l2.88-2.88c.438-.439 1.15-.439 1.59 0l3.712 3.713c.44.44.44 1.152 0 1.59l-2.879 2.88M6.75 17.25h.008v.008H6.75v-.008Z" /></svg>
              Display
            </button>
          </div>
        )}

        {/* Data tab */}
        {isDataWidget && activeTab === "data" && (
          <QueryBuilder widgetId={selectedWidget.id} />
        )}

        {/* Display tab */}
        {listsColumns && facts && openColumn && !isBroken && activeTab === "display" && (
          <div id="widgetSettings" key={`${selectedWidget.id}-${openColumn}`}>
            <ColumnSettingsPanel type={listsColumns} field={openColumn} config={selectedWidget.displayConfig} facts={facts}
              query={questionOf(selectedWidget)} onChange={handleDisplayChange} onBack={closeColumn} />
          </div>
        )}
        {isDataWidget && (isBroken || !openColumn) && activeTab === "display" && (
          <div className="space-y-3">
          <div id="widgetSettings" key={`${selectedWidget.id}-${selectedWidget.type}`} className="space-y-3">
            {/* The columns are there as soon as a table is picked or a query has run. */}
            {isBroken ? (
              <p id="questionIsBroken" role="status" className="rounded-md border border-dashed border-base-300 bg-base-200/30 p-3 text-xs text-base-content/60">
                How it looks can be set again once its question works. The widget says what is wrong.
              </p>
            ) : columns.length === 0 && (
              <div id="noColumnsYet" className="p-3 rounded-md border border-dashed border-base-300 bg-base-200/30 text-xs space-y-2">
                <p className="text-base-content/60">{noColumns}</p>
                {canRun && (
                  <button type="button" id="btnDetectColumns" onClick={runTheQuery} disabled={!connectionId}
                    className="inline-flex items-center gap-1.5 rounded border border-base-300 bg-base-100 px-2 py-1 text-xs hover:bg-base-200 disabled:cursor-not-allowed disabled:opacity-50">
                    {/* Heroicon: play */}
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" aria-hidden="true" className="h-3 w-3"><path strokeLinecap="round" strokeLinejoin="round" d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.347a1.125 1.125 0 0 1 0 1.972l-11.54 6.347a1.125 1.125 0 0 1-1.667-.986V5.653Z" /></svg>
                    {source?.mode === "script" || source?.draft?.language === "script" ? "Run the script" : "Run the query"}
                  </button>
                )}
              </div>
            )}

            {/* The settings of the type itself, once there is something to set. A chart has its kind to choose before that. */}
            {selectedWidget.type === "html" && !isBroken ? <HtmlConfig config={selectedWidget.displayConfig} onChange={handleDisplayChange} />
              : facts && TypeConfig && !isBroken && (selectedWidget.type === "chart" || hasSettings(selectedWidget.type, selectedWidget.displayConfig, facts))
              ? <TypeConfig config={selectedWidget.displayConfig} facts={facts} onChange={handleDisplayChange} />
              : (
                <div className="space-y-1.5">
                  <TitleSetting config={selectedWidget.displayConfig} onChange={handleDisplayChange} placeholder={(isTile(selectedWidget.type) && tileName(selectedWidget.displayConfig)) || "none"} />
                  {/* What an empty widget says is one of its settings. */}
                  {hasNoRows && <MoreSettings config={selectedWidget.displayConfig} onChange={handleDisplayChange} />}
                </div>
              )}
          </div>

            {/* The code view of the three types that have one, once there is something it can name. */}
            {!isBroken && columns.length > 0 && hasCode(selectedWidget.type) && (
              <div className="pt-1 border-t border-base-300/50">
                <DslCustomizer key={selectedWidget.id} widget={selectedWidget} sampleData={sampleData} />
              </div>
            )}
          </div>
        )}

        {selectedWidget.type === "text" && (
          <div id="widgetSettings" key={selectedWidget.id}><TextConfig config={selectedWidget.displayConfig} onChange={handleDisplayChange} /></div>
        )}
        {selectedWidget.type === "divider" && (
          <p id="widgetSettings" className="text-xs text-base-content/60">A line between two parts of the dashboard. There is nothing to set: drag it where it belongs, and pull at its corner to make it longer.</p>
        )}
        {selectedWidget.type === "iframe" && (
          <div id="widgetSettings" key={selectedWidget.id}><FrameConfig config={selectedWidget.displayConfig} onChange={handleDisplayChange} /></div>
        )}

        {/* A slicer has one thing to ask, which column to list, so its table and its settings stand together. */}
        {isSlicer && (
          <div className="space-y-4">
            <QueryBuilder widgetId={selectedWidget.id} />
            {facts && facts.columns.length > 0 && (
              <div key={selectedWidget.id} className="space-y-2 border-t border-base-300/50 pt-2">
                <div id="widgetSettings">
                  <SlicerConfig config={selectedWidget.displayConfig} facts={facts} tables={tablesFiltered(selectedWidget)} onChange={handleDisplayChange} />
                </div>
                <DslCustomizer widget={selectedWidget} sampleData={sampleData} />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
