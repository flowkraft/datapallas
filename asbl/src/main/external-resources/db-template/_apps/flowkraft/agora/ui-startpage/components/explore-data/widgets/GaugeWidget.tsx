"use client";

import { useEffect, useMemo, useRef } from "react";
import { useCanvasStore } from "@/lib/stores/canvas-store";
import { drawnWith } from "@/lib/explore-data/widget-settings";
import { useRbElementReady } from "./useRbElementReady";
import { useWidgetData } from "./useWidgetData";
import { WidgetBody } from "./WidgetBody";

/** One number on a gauge: `<rb-gauge>` with the settings of the widget. */
export function GaugeWidget({ widgetId }: { widgetId: string }) {
  const answer = useWidgetData(widgetId);
  const settings = useCanvasStore((s) => s.widgets.find((w) => w.id === widgetId)?.displayConfig);
  const ref = useRef<HTMLElement>(null);
  const ready = useRbElementReady("rb-gauge");
  const { result } = answer;

  const options = useMemo(() => {
    const drawn = drawnWith(settings);
    const bands = drawn.gaugeBands as { to: number; color: string }[] | undefined;
    return {
      ...drawn,
      // "Higher is worse" turns the colors around and leaves the limits where they are.
      bands: drawn.gaugeBandsReverse && bands
        ? bands.map((band, i) => ({ to: band.to, color: bands[bands.length - 1 - i].color }))
        : bands,
      format: drawn.gaugeFormat,
    };
  }, [settings]);

  useEffect(() => {
    const el = ref.current as (HTMLElement & { data?: unknown; options?: unknown }) | null;
    if (!el || !result) return;
    el.data = result.data;
    el.options = options;
  }, [ready, result, options]);

  return (
    <WidgetBody widgetId={widgetId} answer={answer} ready={ready}>
      {/* @ts-expect-error — custom element */}
      <rb-gauge ref={ref} id={`widgetViz-${widgetId}`} style={{ display: "block", width: "100%", height: "100%", minHeight: "140px" }} />
    </WidgetBody>
  );
}
