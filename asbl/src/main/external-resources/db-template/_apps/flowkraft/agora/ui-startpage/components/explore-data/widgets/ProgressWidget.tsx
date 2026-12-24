"use client";

import { useEffect, useMemo, useRef } from "react";
import { useCanvasStore } from "@/lib/stores/canvas-store";
import { tileDrawnWith } from "@/lib/explore-data/widget-settings";
import { useRbElementReady } from "./useRbElementReady";
import { useWidgetData } from "./useWidgetData";
import { WidgetBody } from "./WidgetBody";

/** One number against its goal: `<rb-progress>` with the settings of the widget. */
export function ProgressWidget({ widgetId }: { widgetId: string }) {
  const answer = useWidgetData(widgetId);
  const settings = useCanvasStore((s) => s.widgets.find((w) => w.id === widgetId)?.displayConfig);
  const ref = useRef<HTMLElement>(null);
  const ready = useRbElementReady("rb-progress");
  const { result } = answer;

  const options = useMemo(() => tileDrawnWith(settings), [settings]);

  useEffect(() => {
    const el = ref.current as (HTMLElement & { data?: unknown; options?: unknown }) | null;
    if (!el || !result) return;
    el.data = result.data;
    el.options = options;
  }, [ready, result, options]);

  return (
    <WidgetBody widgetId={widgetId} answer={answer} ready={ready}>
      {/* @ts-expect-error — custom element */}
      <rb-progress ref={ref} id={`widgetViz-${widgetId}`} style={{ display: "block", width: "100%", height: "100%", minHeight: "60px" }} />
    </WidgetBody>
  );
}
