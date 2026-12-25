"use client";

import { useEffect, useRef } from "react";
import { useCanvasStore } from "@/lib/stores/canvas-store";
import { rowLimitOf } from "@/lib/explore-data/sql-builder";
import { questionOf } from "@/lib/explore-data/widget-data";
import { drawnWithNumber } from "@/lib/explore-data/widget-settings";
import { useCrossFilterClicks, useRbElement } from "./useCrossFilter";
import { useRbElementReady } from "./useRbElementReady";
import { useWidgetData } from "./useWidgetData";
import { WidgetBody } from "./WidgetBody";

/** How much goes from one column to another: `<rb-sankey>` with the settings of the widget. */
export function SankeyWidget({ widgetId }: { widgetId: string }) {
  const answer = useWidgetData(widgetId);
  const widget = useCanvasStore((s) => s.widgets.find((w) => w.id === widgetId));
  const { ref, el: sankeyEl, attach: attachSankey } = useRbElement();
  const ready = useRbElementReady("rb-sankey");
  useCrossFilterClicks(sankeyEl, widget);
  const { result } = answer;
  const query = questionOf(widget);
  const rowLimit = query && query.kind !== "cube" ? rowLimitOf(query) : 0;
  // The flows are drawn anew only when something they are drawn with changed.
  const options = JSON.stringify(drawnWithNumber(widget?.displayConfig));
  const drawnOptions = useRef<{ el: HTMLElement; options: string } | null>(null);

  useEffect(() => {
    const el = ref.current as (HTMLElement & { data?: unknown; rowLimit?: number; options?: unknown }) | null;
    if (!el || !result) return;
    Object.assign(el, { data: result.data, rowLimit });
    if (drawnOptions.current?.el === el && drawnOptions.current.options === options) return;
    drawnOptions.current = { el, options };
    el.options = JSON.parse(options);
  }, [ready, result, rowLimit, options, sankeyEl, ref]);

  return (
    <WidgetBody widgetId={widgetId} answer={answer} ready={ready}>
      {/* @ts-expect-error — custom element */}
      <rb-sankey ref={attachSankey} id={`widgetViz-${widgetId}`} component-id={widgetId} style={{ display: "block", width: "100%", height: "100%", minHeight: "240px" }} />
    </WidgetBody>
  );
}
