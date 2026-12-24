"use client";

import { useState, useMemo } from "react";
import { useCanvasStore } from "@/lib/stores/canvas-store";
import type { DataSource, WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import type { ColumnSchema } from "@/lib/explore-data/types";
import { factsOf, visualQueryOf, type WidgetFacts } from "@/lib/explore-data/widget-data";
import { drawsData, hasSettings, isTile, problemOf, tileName } from "@/lib/explore-data/widget-settings";
import type { ComponentType } from "react";
import type { WidgetType } from "@/lib/stores/canvas-store";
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
import { SlicerConfig } from "./config-panels/SlicerConfig";
import { BidirectionalDslCustomizer } from "./config-panels/BidirectionalDslCustomizer";
import { ColumnSettingsPanel } from "./config-panels/ColumnSettingsPanel";
import { MoreSettings, TitleSetting, WidgetHeadingConfig } from "./config-panels/WidgetHeadingConfig";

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

/** The types whose own settings do not hold the title and the other words around them yet. */
const HAS_HEADING: WidgetType[] = ["map", "sankey"];

/** On the edge of the panel, where the button stands that brings it back: a line of its own would take the room of a setting. */
function CollapseButton({ onClick }: { onClick?: () => void }) {
  return (
    <button id="btnCollapseRightPanel" type="button" onClick={onClick} title="Hide this panel" aria-label="Hide this panel"
      className="absolute left-0 top-1/2 z-10 -translate-y-1/2 rounded-r py-3 text-base-content/50 transition-colors hover:bg-base-200 hover:text-base-content focus-visible:outline-2 focus-visible:outline-primary/60">
      {/* Heroicon: chevron-right */}
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" aria-hidden="true" className="h-3.5 w-3.5"><path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" /></svg>
    </button>
  );
}

export function ConfigPanel({ onCollapse }: { onCollapse?: () => void }) {
  const selectedWidget = useCanvasStore((s) => s.widgets.find((w) => w.id === s.selectedWidgetId));
  const answer = useCanvasStore((s) => (s.selectedWidgetId ? s.queryResults[s.selectedWidgetId] : undefined));
  const connectionId = useCanvasStore((s) => s.connectionId);
  const isSchemaRead = useCanvasStore((s) => s.schema?.connectionId === s.connectionId);
  const { updateWidgetDataSource, updateWidgetDisplayConfig, pickWidgetType, openColumnSettings } = useCanvasStore.getState();
  const asksForColumn = useCanvasStore((s) => s.openColumn);
  const [activeTab, setActiveTab] = useState<"data" | "display">(asksForColumn ? "display" : "data");
  // The settings of a column, asked for on the table or in the list of its columns, stand under Display.
  const [columnSeen, setColumnSeen] = useState(asksForColumn);
  if (columnSeen !== asksForColumn) {
    setColumnSeen(asksForColumn);
    if (asksForColumn) setActiveTab("display");
  }
  // What the data of the widget is: read here, decided in the store. The panel never fetches and never picks anything.
  const columns: ColumnSchema[] = selectedWidget?.columns ?? EMPTY_COLS;
  const result = answer?.result ?? null;
  const facts = useMemo(() => (selectedWidget ? factsOf(selectedWidget, result) : null), [selectedWidget, result]);
  const sampleData = useMemo(() => result?.data?.slice(0, 5) ?? [], [result]);
  const type = selectedWidget?.type;
  const listsColumns = type === "tabulator" || type === "detail" || type === "pivot" ? type : null;
  const openColumn = listsColumns && facts?.columns.find((c) => c.columnName === asksForColumn?.field)?.columnName;

  const widgetQueryLoading = answer?.loading ?? false;
  const mode = selectedWidget?.dataSource?.mode;
  const isWritten = (mode === "script" && !!selectedWidget?.dataSource?.script)
    || ((mode === "sql" || mode === "ai-sql") && !!selectedWidget?.dataSource?.sql);
  const isReading = !isWritten && !!selectedWidget?.dataSource?.visualQuery?.table && (!isSchemaRead || widgetQueryLoading);
  const isCube = visualQueryOf(selectedWidget?.dataSource)?.kind === "cube";
  /** A written query names its columns with its rows only. */
  const hasNoRows = !widgetQueryLoading && !!result && result.data.length === 0;
  const runTheQuery = () => {
    const ds = selectedWidget?.dataSource;
    if (!ds) return;
    updateWidgetDataSource(selectedWidget.id, ds.mode === "script"
      ? { ...ds, scriptExecuteVersion: (ds.scriptExecuteVersion ?? 0) + 1 }
      : { ...ds, executeVersion: (ds.executeVersion ?? 0) + 1 });
  };

  // A type that still asks for something, as a progress bar for its goal, is answered under Display.
  const pickType = (type: WidgetType) => {
    if (!selectedWidget) return;
    pickWidgetType(selectedWidget.id, type);
    const now = useCanvasStore.getState().widgets.find((w) => w.id === selectedWidget.id);
    const problem = now && problemOf(type, now.displayConfig, factsOf(now, result));
    if (problem && !problem.asks && !problem.instead) setActiveTab("display");
  };

  if (!selectedWidget) {
    return (
      <div className="relative w-80 shrink-0 border-l border-base-300 bg-base-200/30">
        <CollapseButton onClick={onCollapse} />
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
  const isText = selectedWidget.type === "text";
  const isDivider = selectedWidget.type === "divider";
  const isIframe = selectedWidget.type === "iframe";

  const handleDisplayChange = (config: WidgetDisplayConfig) => {
    updateWidgetDisplayConfig(selectedWidget.id, config);
  };
  const closeColumn = () => openColumnSettings(selectedWidget.id, null);
  const turnTo = (tab: "data" | "display") => {
    setActiveTab(tab);
    if (asksForColumn) closeColumn();
  };

  return (
    <div id="configPanel" className="relative w-80 shrink-0 border-l border-base-300 bg-base-200/30 flex flex-col overflow-hidden">
      <CollapseButton onClick={onCollapse} />
      {/* Room under the last setting: the round chat button stands over the corner of the panel. */}
      <div className="p-4 pb-20 space-y-3 overflow-y-auto flex-1">
        {isDataWidget && (
          <VisualizeAs type={selectedWidget.type} facts={facts} onPick={pickType} />
        )}

        {/* Widget type label (for non-data widgets) */}
        {!isDataWidget && (
          <h3 className="text-xs font-semibold text-base-content/60 uppercase tracking-wider">
            {selectedWidget.type}
          </h3>
        )}

        {/* Tab switcher — only for data widgets */}
        {isDataWidget && (
          <div className="flex gap-0.5 p-0.5 bg-base-200/50 rounded-lg">
            <button
              id="btnDataTab"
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
          <QueryBuilder
            widgetId={selectedWidget.id}
            dataSource={selectedWidget.dataSource}
            onChange={(ds: DataSource) => updateWidgetDataSource(selectedWidget.id, ds)}
            connectionId={connectionId}
          />
        )}

        {/* Display tab */}
        {listsColumns && facts && openColumn && activeTab === "display" && (
          <div id="widgetSettings" key={`${selectedWidget.id}-${openColumn}`}>
            <ColumnSettingsPanel type={listsColumns} field={openColumn} config={selectedWidget.displayConfig} facts={facts}
              query={visualQueryOf(selectedWidget.dataSource)} onChange={handleDisplayChange} onBack={closeColumn} />
          </div>
        )}
        {isDataWidget && !openColumn && activeTab === "display" && (
          <div className="space-y-3">
          <div id="widgetSettings" key={`${selectedWidget.id}-${selectedWidget.type}`} className="space-y-3">
            {/* The columns are there as soon as a table is picked or a query has run. */}
            {columns.length === 0 && (
              <div id="noColumnsYet" className="p-3 rounded-md border border-dashed border-base-300 bg-base-200/30 text-xs space-y-2">
                <p className="text-base-content/60">
                  {isReading ? "Reading the columns…"
                    : isWritten ? (hasNoRows ? "The query answered no rows, so its columns are not known." : "The columns are known once the query has run.")
                      : isCube ? "Pick fields of the cube in the Data tab first." : "Pick a table in the Data tab first."}
                </p>
                {isWritten && !hasNoRows && <button
                  type="button"
                  id="btnDetectColumns"
                  onClick={runTheQuery}
                  disabled={widgetQueryLoading || !connectionId}
                  className="inline-flex items-center gap-1.5 px-2 py-1 text-xs rounded border border-base-300 bg-base-100 hover:bg-base-200 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {widgetQueryLoading
  ? <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-3 h-3 animate-spin"><path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99" /></svg>
  : <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-3 h-3"><path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09ZM18.259 8.715 18 9.75l-.259-1.035a3.375 3.375 0 0 0-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 0 0 2.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 0 0 2.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 0 0-2.456 2.456ZM16.894 20.567 16.5 21.75l-.394-1.183a2.25 2.25 0 0 0-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 0 0 1.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 0 0 1.423 1.423l1.183.394-1.183.394a2.25 2.25 0 0 0-1.423 1.423Z" /></svg>
}
                  {widgetQueryLoading ? "Running…" : "Run the query"}
                </button>}
              </div>
            )}

            {HAS_HEADING.includes(selectedWidget.type) && <WidgetHeadingConfig config={selectedWidget.displayConfig} onChange={handleDisplayChange} />}

            {/* The settings of the type itself, once there is something to set. A chart has its kind to choose before that. */}
            {facts && TypeConfig && (selectedWidget.type === "chart" || hasSettings(selectedWidget.type, selectedWidget.displayConfig, facts))
              ? <TypeConfig config={selectedWidget.displayConfig} facts={facts} onChange={handleDisplayChange} />
              : !HAS_HEADING.includes(selectedWidget.type) && (
                <div className="space-y-1.5">
                  <TitleSetting config={selectedWidget.displayConfig} onChange={handleDisplayChange} placeholder={(isTile(selectedWidget.type) && tileName(selectedWidget.displayConfig)) || "none"} />
                  {/* What an empty widget says is one of its settings. */}
                  {hasNoRows && <MoreSettings config={selectedWidget.displayConfig} onChange={handleDisplayChange} />}
                </div>
              )}
          </div>

            {/* DSL Customizer — only the 3 widget types that have a DSL surface. */}
            {(selectedWidget.type === "chart" ||
              selectedWidget.type === "tabulator" ||
              selectedWidget.type === "pivot") && (
              <div className="pt-1 border-t border-base-300/50">
                <BidirectionalDslCustomizer
                  widgetId={selectedWidget.id}
                  widgetType={selectedWidget.type}
                  columns={columns}
                  sampleData={sampleData}
                />
              </div>
            )}
          </div>
        )}

        {/* Text widget — textarea; rendered as markdown in the widget */}
        {isText && (
          <div id="widgetSettings" className="space-y-2">
            <label className="text-xs font-medium text-base-content/60">Text</label>
            <textarea
              id="txtWidgetTextContent"
              value={(selectedWidget.displayConfig.textContent as string) || ""}
              onChange={(e) => handleDisplayChange({ ...selectedWidget.displayConfig, textContent: e.target.value })}
              placeholder={"# Heading\n**bold**, *italic*\n- bullet one\n- bullet two"}
              rows={10}
              className="w-full text-sm bg-base-100 border border-base-300 rounded-md px-2 py-1.5 text-base-content font-mono resize-y min-h-[120px]"
            />
            <p className="text-[11px] text-base-content/60">
              Supports simple markdown: <code># heading</code>, <code>**bold**</code>, <code>*italic*</code>, <code>- list</code>, <code>[link](url)</code>, tables.
            </p>
          </div>
        )}

        {/* Divider widget — purely visual, no config */}
        {isDivider && (
          <div className="text-xs text-base-content/60 p-3 rounded-md border border-dashed border-base-300 bg-base-200/30">
            A divider has no configuration — it's a visual separator. Drag the corners to resize, or delete it with the × button.
          </div>
        )}

        {/* iFrame widget — embed an external page. Sandboxed by default. */}
        {isIframe && (
          <div id="widgetSettings" className="space-y-2">
            <label className="text-xs font-medium text-base-content/60">URL</label>
            <input
              id="txtIframeUrl"
              type="url"
              value={(selectedWidget.displayConfig.iframeUrl as string) || ""}
              onChange={(e) => handleDisplayChange({ ...selectedWidget.displayConfig, iframeUrl: e.target.value })}
              placeholder="https://example.com/embed"
              className="w-full text-sm bg-base-100 border border-base-300 rounded-md px-2 py-1.5 text-base-content"
            />
            <label className="text-xs font-medium text-base-content/60 mt-2 block">Title (a11y)</label>
            <input
              id="txtIframeTitle"
              value={(selectedWidget.displayConfig.iframeTitle as string) || ""}
              onChange={(e) => handleDisplayChange({ ...selectedWidget.displayConfig, iframeTitle: e.target.value })}
              placeholder="Embedded content"
              className="w-full text-sm bg-base-100 border border-base-300 rounded-md px-2 py-1.5 text-base-content"
            />
            <label className="text-xs font-medium text-base-content/60 mt-2 block">
              Sandbox
              <span className="ml-1 text-[10px] font-normal text-base-content/60">(space-separated tokens)</span>
            </label>
            <input
              id="txtIframeSandbox"
              value={(selectedWidget.displayConfig.iframeSandbox as string) ?? "allow-scripts allow-same-origin allow-popups allow-forms"}
              onChange={(e) => handleDisplayChange({ ...selectedWidget.displayConfig, iframeSandbox: e.target.value })}
              placeholder="allow-scripts allow-same-origin"
              className="w-full text-sm bg-base-100 border border-base-300 rounded-md px-2 py-1.5 text-base-content font-mono"
            />
            <p className="text-[11px] text-base-content/60">
              Default sandbox blocks the embed from navigating the parent page. Clear to remove all restrictions, or use only the tokens you need (e.g. <code>allow-scripts</code>).
            </p>
          </div>
        )}

        {/* Slicer config — needs data source (for table) + display (for field) */}
        {isSlicer && (
          <div className="space-y-4">
            <QueryBuilder
              widgetId={selectedWidget.id}
              dataSource={selectedWidget.dataSource}
              onChange={(ds: DataSource) => updateWidgetDataSource(selectedWidget.id, ds)}
              connectionId={connectionId}
            />
            <div className="pt-2 border-t border-base-300/50">
              {columns.length === 0 && (
                <div className="mb-3 p-3 rounded-md border border-dashed border-base-300 bg-base-200/30 text-xs space-y-2">
                  {/* A slicer lists the values of one column of its table, and the columns come from the
                      table's schema as soon as one is picked: there is no query of its own to run for them. */}
                  <p className="text-base-content/60">
                    No columns yet. Pick a table in the Data tab: the slicer lists the values of one of its columns.
                  </p>
                </div>
              )}
              {facts && <div id="widgetSettings" key={selectedWidget.id}>
                <SlicerConfig config={selectedWidget.displayConfig} facts={facts} table={selectedWidget.dataSource?.visualQuery?.table} onChange={handleDisplayChange} />
              </div>}
              <div className="pt-2">
                <BidirectionalDslCustomizer
                  widgetId={selectedWidget.id}
                  widgetType="slicer"
                  columns={columns}
                  sampleData={sampleData}
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
