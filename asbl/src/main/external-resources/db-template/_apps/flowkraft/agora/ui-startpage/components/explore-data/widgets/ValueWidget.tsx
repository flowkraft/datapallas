"use client";

import { useEffect, useRef } from "react";
import { useCanvasStore } from "@/lib/stores/canvas-store";
import { useRbElementReady } from "./useRbElementReady";
import { useWidgetData } from "./useWidgetData";
import { WidgetBody } from "./WidgetBody";

/** One big number: `<rb-value>` with the settings of the widget. */
export function ValueWidget({ widgetId }: { widgetId: string }) {
  const answer = useWidgetData(widgetId);
  const widget = useCanvasStore((s) => s.widgets.find((w) => w.id === widgetId));
  const ref = useRef<HTMLElement>(null);
  const ready = useRbElementReady("rb-value");
  const { result } = answer;
  const settings = widget?.displayConfig;
  const { field, label } = (settings ?? {}) as Record<string, string | undefined>;

  useEffect(() => {
    const el = ref.current as (HTMLElement & Record<string, unknown>) | null;
    if (!el || !result) return;
    const { format, currency, decimals, compact, prefix, suffix } = settings ?? {};
    Object.assign(el, { field, format, currency, decimals, compact, prefix, suffix, data: result.data });
  }, [ready, result, field, settings]);

  return (
    <WidgetBody widgetId={widgetId} answer={answer} ready={ready}>
      <div className="flex flex-col items-center justify-center h-full">
        <div className="text-3xl font-bold text-base-content tabular-nums">
          {/* @ts-expect-error - Web component custom element */}
          <rb-value ref={ref} id={`widgetViz-${widgetId}`} />
        </div>
        <div className="text-xs text-base-content/60 mt-1">{label || field}</div>
      </div>
    </WidgetBody>
  );
}
