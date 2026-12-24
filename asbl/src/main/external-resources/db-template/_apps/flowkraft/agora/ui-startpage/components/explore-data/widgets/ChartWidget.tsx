"use client";

import { useEffect, useMemo } from "react";
import { useCanvasStore } from "@/lib/stores/canvas-store";
import { chartDrawnWith } from "@/lib/explore-data/dsl-sync/chart-mapping";
import { ROWS_READ } from "@/lib/explore-data/sql-builder";
import { questionOf } from "@/lib/explore-data/widget-data";
import { useCrossFilterClicks, useRbElement } from "./useCrossFilter";
import { DrillRowsPanel, useDrillRows } from "./useDrillRows";
import { useRbElementReady } from "./useRbElementReady";
import { useWidgetData } from "./useWidgetData";
import { WidgetBody } from "./WidgetBody";

/**
 * ============================================================================
 * 📖 LLM / AI ASSISTANTS — READ FIRST
 *
 *   bkend/server/src/main/java/com/flowkraft/reporting/dsl/common/
 *     DSLPrinciplesReadme.java
 *
 * Especially Principle 4: this widget renders FROM the DSL Map at
 * `displayConfig.dslConfig` (the canonical configuration). Same Map flows to
 * <rb-chart> here AND to the published page after DSL→parse round-trip, and
 * <rb-chart> does the rest in both: no chart is built or changed here.
 * What is in the Map is settled in `widget-settings.ts`.
 * ============================================================================
 */

/** The rows of the widget as a chart: `<rb-chart>` with the chart settings of the widget. */
export function ChartWidget({ widgetId }: { widgetId: string }) {
  const answer = useWidgetData(widgetId);
  const widget = useCanvasStore((s) => s.widgets.find((w) => w.id === widgetId));
  // The colour set the dashboard names for every chart that names none of its own (#31).
  const dashboardPalette = useCanvasStore((s) => s.dashboardSettings.palette);
  const { el: chartEl, attach: attachChart } = useRbElement();
  const ready = useRbElementReady("rb-chart");
  // This chart's own clicks, when its author ticked the box in the Display tab.
  useCrossFilterClicks(chartEl, widget);
  // A click on a bar opens the rows behind it (#21), unless the chart's clicks filter the canvas.
  const { drill, closeDrill } = useDrillRows(chartEl, widget);

  const rows = answer.result?.data;
  const displayConfig = widget?.displayConfig;
  const query = questionOf(widget);
  const chartConfig = useMemo(() => chartDrawnWith(displayConfig, query), [displayConfig, query]);
  // A question in SQL may answer more than any other widget reads.
  const isTooMuch = (rows?.length ?? 0) > ROWS_READ;

  useEffect(() => {
    if (!chartEl || !rows?.length || isTooMuch) return;
    Object.assign(chartEl, { data: { chartConfig, reportData: rows }, palette: chartConfig.palette ?? dashboardPalette ?? "", fillHeight: true });
  }, [chartEl, rows, isTooMuch, chartConfig, dashboardPalette]);

  const problem = isTooMuch
    ? `${rows!.length.toLocaleString("en-US")} rows are too many for a chart. Group them in the Data tab, or add a filter.`
    : undefined;
  return (
    <WidgetBody widgetId={widgetId} answer={answer} ready={ready} problem={problem}>
      <div className="h-full relative">
        {/* @ts-expect-error - Web component custom element */}
        <rb-chart ref={attachChart} id={`widgetViz-${widgetId}`} style={{ position: "absolute", inset: 0, display: "block" }} />
        <DrillRowsPanel drill={drill} onClose={closeDrill} />
      </div>
    </WidgetBody>
  );
}
