"use client";

import { useEffect, useMemo } from "react";
import { tableOf, useCanvasStore } from "@/lib/stores/canvas-store";
import { autoSummarize, TOP_N_DEFAULT } from "@/lib/explore-data/smart-defaults";
import { isAggregated } from "@/lib/explore-data/widget-data";
import type { ChartDslOptions } from "@/lib/explore-data/dsl-sync/chart-mapping";
import { buildCanvasChartOptions, canvasChartDefaults } from "@/lib/explore-data/dsl-sync/canvas-chart-options";
import { chartDataFor, rowsOfBars } from "@/lib/explore-data/render/chart-data";
import { useCrossFilterClicks, useRbElement } from "./useCrossFilter";
import { DrillRowsPanel, useDrillRows } from "./useDrillRows";
import { useRbElementReady } from "./useRbElementReady";
import { useWidgetData } from "./useWidgetData";
import { WidgetBody } from "./WidgetBody";
import { WidgetSuggestion } from "./WidgetSuggestion";

/**
 * ============================================================================
 * 📖 LLM / AI ASSISTANTS — READ FIRST
 *
 *   bkend/server/src/main/java/com/flowkraft/reporting/dsl/common/
 *     DSLPrinciplesReadme.java
 *
 * Especially Principle 4: this widget renders FROM the DSL Map at
 * `displayConfig.dslConfig` (the canonical configuration). Same Map flows to
 * <rb-chart> here AND to the published page after DSL→parse round-trip.
 * What is in the Map is settled in `widget-settings.ts`, never here.
 * ============================================================================
 */

/** Above this nobody reads a chart, and the browser gets slow. */
const MAX_CHART_ROWS = 10000;

const NO_SETTINGS: ChartDslOptions = {};

/** The rows of the widget as a chart: `<rb-chart>` with the chart settings of the widget. */
export function ChartWidget({ widgetId }: { widgetId: string }) {
  const answer = useWidgetData(widgetId);
  const widget = useCanvasStore((s) => s.widgets.find((w) => w.id === widgetId));
  const connectionId = useCanvasStore((s) => s.connectionId);
  const updateWidgetDataSource = useCanvasStore((s) => s.updateWidgetDataSource);
  const updateWidgetDisplayConfig = useCanvasStore((s) => s.updateWidgetDisplayConfig);
  const pickWidgetType = useCanvasStore((s) => s.pickWidgetType);
  // The colour set the dashboard names for every chart that names none of its own (#31).
  const dashboardPalette = useCanvasStore((s) => s.dashboardSettings.palette);
  const { el: chartEl, attach: attachChart } = useRbElement();
  const ready = useRbElementReady("rb-chart");
  // This chart's own clicks, when its author ticked the box in the Display tab.
  useCrossFilterClicks(chartEl, widget);
  // A click on a bar opens the rows behind it (#21), unless the chart's clicks filter the canvas.
  const { drill, closeDrill } = useDrillRows(chartEl, widget);

  const { result } = answer;
  const question = widget?.dataSource;
  const query = question?.visualQuery;
  const map = (widget?.displayConfig.dslConfig as ChartDslOptions | undefined) ?? NO_SETTINGS;
  const type = (map.type as string | undefined) ?? "bar";
  const isSorted = (query?.sort?.length ?? 0) > 0;
  const showAll = widget?.displayConfig.chartShowAll === true;
  const paletteName = (map.palette as string | undefined) ?? dashboardPalette ?? "default";

  const { rows, hidden } = useMemo(() => {
    const all = result?.data ?? [];
    return type === "bar" && !isSorted ? rowsOfBars(all, map, showAll) : { rows: all, hidden: 0 };
  }, [result, type, isSorted, map, showAll]);
  const isTooMuch = rows.length > MAX_CHART_ROWS;

  useEffect(() => {
    if (!chartEl || rows.length === 0 || isTooMuch) return;
    const title = (map.options as { plugins?: { title?: { text?: unknown } } } | undefined)?.plugins?.title?.text;
    const el = chartEl as HTMLElement & { data?: unknown; type?: string; options?: unknown };
    el.data = chartDataFor(rows, map, paletteName);
    el.type = type;
    // The Canvas' own defaults stand only where the Map is silent, so a `scales.y.stacked`, a second axis, a tick format or a
    // tooltip option written in the DSL draws here exactly as it draws once the dashboard is published.
    el.options = buildCanvasChartOptions(map, canvasChartDefaults({ chartTitle: typeof title === "string" ? title : "", isPieType: type === "doughnut" || type === "pie" }));
  }, [chartEl, rows, isTooMuch, map, type, paletteName]);

  if (widget && query?.table && isAggregated(question) === false) {
    const summarize = async () => {
      const table = tableOf(useCanvasStore.getState(), question);
      if (!connectionId || !table) throw new Error(`The columns of ${query.table} are not known.`);
      const visualQuery = await autoSummarize(connectionId, query, table);
      // The answer to a question that is no longer asked is not put over the new one.
      if (useCanvasStore.getState().widgets.find((w) => w.id === widgetId)?.dataSource !== question) return;
      updateWidgetDataSource(widgetId, { ...question!, visualQuery, generatedSql: undefined });
    };
    return (
      <WidgetSuggestion
        title={`${query.table} is not summarized yet`} button="Summarize it for me" buttonId={`btnAutoSummarize-${widgetId}`} onAccept={summarize}
        below={
          <button
            id={`btnShowAsValue-${widgetId}`} type="button" onClick={() => pickWidgetType(widgetId, "value")}
            className="block mx-auto mt-2 text-[11px] text-base-content/60 hover:text-base-content"
          >
            Show one number instead
          </button>
        }
      >
        A chart draws a number per group: orders per month, sales per country. Take a first one, or group the rows in the Data tab.
      </WidgetSuggestion>
    );
  }

  const setShowAll = (all: boolean) => widget && updateWidgetDisplayConfig(widgetId, { ...widget.displayConfig, chartShowAll: all });
  const problem = isTooMuch
    ? `${rows.length.toLocaleString("en-US")} rows are too many for a chart. Group them in the Data tab, or add a filter.`
    : undefined;
  return (
    <WidgetBody widgetId={widgetId} answer={answer} ready={ready} problem={problem}>
      <div className="h-full flex flex-col">
        <div className="flex-1 min-h-0 relative">
          {/* @ts-expect-error - Web component custom element */}
          <rb-chart ref={attachChart} id={`widgetViz-${widgetId}`} style={{ position: "absolute", inset: 0, display: "block" }} />
          <DrillRowsPanel drill={drill} onClose={closeDrill} />
        </div>
        {(hidden > 0 || showAll) && (
          <div className="shrink-0 px-2 py-0.5 text-[10px] text-base-content/60 bg-base-200/40 border-t border-base-300/50 flex items-center justify-between gap-2">
            <span className="truncate">
              {showAll ? "showing all bars" : `showing the top ${TOP_N_DEFAULT} of ${TOP_N_DEFAULT + hidden}`}
            </span>
            <button
              id={showAll ? `btnChartShowTopN-${widgetId}` : `btnChartShowAll-${widgetId}`}
              type="button" onClick={() => setShowAll(!showAll)}
              className="px-1.5 py-0.5 rounded hover:bg-base-200 text-base-content/80 font-medium shrink-0"
            >
              {showAll ? `Show the top ${TOP_N_DEFAULT}` : "Show all"}
            </button>
          </div>
        )}
      </div>
    </WidgetBody>
  );
}
