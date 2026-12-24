"use client";

import { useEffect, useRef } from "react";
import { useCanvasStore } from "@/lib/stores/canvas-store";
import { drawnWithNumber } from "@/lib/explore-data/widget-settings";
import { useCrossFilterClicks, useRbElement } from "./useCrossFilter";
import { useRbElementReady } from "./useRbElementReady";
import { useWidgetData } from "./useWidgetData";
import { WidgetBody } from "./WidgetBody";

/** Places on a map: `<rb-map>` with the settings of the widget. */
export function MapWidget({ widgetId }: { widgetId: string }) {
  const answer = useWidgetData(widgetId);
  const widget = useCanvasStore((s) => s.widgets.find((w) => w.id === widgetId));
  const { ref, el: mapEl, attach: attachMap } = useRbElement();
  const ready = useRbElementReady("rb-map");
  // This map's own clicks, when its author ticked the box in the Display tab.
  useCrossFilterClicks(mapEl, widget);
  const { result } = answer;
  // A map is drawn anew only when something it draws with changed.
  const options = JSON.stringify(drawnWithNumber(widget?.displayConfig));
  const drawnOptions = useRef<{ el: HTMLElement; options: string } | null>(null);

  useEffect(() => {
    const el = ref.current as (HTMLElement & { data?: unknown; options?: unknown }) | null;
    if (!el || !result) return;
    el.data = result.data;
    if (drawnOptions.current?.el === el && drawnOptions.current.options === options) return;
    drawnOptions.current = { el, options };
    el.options = JSON.parse(options);
  }, [ready, result, options, mapEl, ref]);

  return (
    <WidgetBody widgetId={widgetId} answer={answer} ready={ready}>
      {/* @ts-expect-error — custom element */}
      <rb-map ref={attachMap} id={`widgetViz-${widgetId}`} component-id={widgetId} style={{ display: "block", width: "100%", height: "100%", minHeight: "240px" }} />
    </WidgetBody>
  );
}
