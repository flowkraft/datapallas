"use client";

import { useEffect, useMemo } from "react";
import { useWidgetData } from "./useWidgetData";
import { useCanvasStore } from "@/lib/stores/canvas-store";
import { useRbElementReady } from "./useRbElementReady";
import { useCrossFilterClicks, useRbElement } from "./useCrossFilter";
import { DrillRowsPanel, useDrillRows } from "./useDrillRows";
import { useColumnEvents } from "./useColumnEvents";
import { rowLimitOf } from "@/lib/explore-data/sql-builder";
import { tableDrawnWith } from "@/lib/explore-data/dsl-sync/tabulator-mapping";
import { visualQueryOf } from "@/lib/explore-data/widget-data";
import { WidgetBody } from "./WidgetBody";

/**
 * ============================================================================
 * 📖 LLM / AI ASSISTANTS — READ FIRST
 *
 *   bkend/server/src/main/java/com/flowkraft/reporting/dsl/common/
 *     DSLPrinciplesReadme.java
 *
 * Especially Principle 4: this widget renders FROM the canonical DSL Map of the table, and the published page from the same one
 * (`tableDrawnWith`). <rb-tabulator> takes it as it is: what nobody said it reads off the data, here as on the page.
 * ============================================================================
 */

interface TabulatorWidgetProps {
  widgetId: string;
}

export function TabulatorWidget({ widgetId }: TabulatorWidgetProps) {
  const answer = useWidgetData(widgetId);
  const { result } = answer;
  const widget = useCanvasStore((s) => s.widgets.find((w) => w.id === widgetId));
  const editMode = useCanvasStore((s) => s.editMode);
  const { el: tableEl, attach: attachTable } = useRbElement();
  const ready = useRbElementReady("rb-tabulator");
  // This table's own clicks, when its author ticked the box in the Display tab.
  useCrossFilterClicks(tableEl, widget);
  // A click on a row opens the rows behind it (#21), unless the table's clicks filter the canvas.
  const { drill, closeDrill } = useDrillRows(tableEl, widget);
  useColumnEvents(tableEl, widgetId);

  const displayConfig = widget?.displayConfig;
  const query = visualQueryOf(widget?.dataSource);
  const config = useMemo(() => tableDrawnWith(displayConfig, query), [displayConfig, query]);
  const rowLimit = query && query.kind !== "cube" ? rowLimitOf(query) : 0;
  const data = result?.data;
  useEffect(() => {
    if (tableEl && data) Object.assign(tableEl, { config, data, rowLimit, interactive: editMode });
  }, [tableEl, config, data, rowLimit, editMode]);

  return (
    <WidgetBody widgetId={widgetId} answer={answer} ready={ready}>
      <div className="relative h-full">
        {/* @ts-expect-error - Web component custom element */}
        <rb-tabulator ref={attachTable} id={`widgetViz-${widgetId}`} component-id={widgetId} fill-height="true" style={{ display: "block", position: "relative", width: "100%", height: "100%" }} />
        <DrillRowsPanel drill={drill} onClose={closeDrill} />
      </div>
    </WidgetBody>
  );
}
