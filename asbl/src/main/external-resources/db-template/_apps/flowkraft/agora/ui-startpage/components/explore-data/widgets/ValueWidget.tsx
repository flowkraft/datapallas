"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { useCanvasStore } from "@/lib/stores/canvas-store";
import { TileTitle } from "./TileTitle";
import { useRbElementReady } from "./useRbElementReady";
import { useWidgetData } from "./useWidgetData";
import { WidgetBody } from "./WidgetBody";

/** The figure fills its tile and never leaves it: larger in a wide one, smaller for a long number, whose length `<rb-value>`
 *  says. A smaller one takes the same room, so the titles of tiles beside each other stand in one line. The published card is
 *  written the same (`.value-figure` in DashboardFileGenerator.java). */
const FIGURE: CSSProperties = {
  display: "grid", alignContent: "center", minHeight: "calc(1.25 * clamp(28px, 10cqw, 48px))", fontSize: "clamp(16px, min(max(28px, 10cqw), 155cqw / var(--rb-value-length, 1)), 48px)", overflowWrap: "anywhere",
};

/** One big number and its name: `<rb-value>` with the settings of the widget. */
export function ValueWidget({ widgetId }: { widgetId: string }) {
  const answer = useWidgetData(widgetId);
  const widget = useCanvasStore((s) => s.widgets.find((w) => w.id === widgetId));
  const ref = useRef<HTMLElement>(null);
  const ready = useRbElementReady("rb-value");
  const { result } = answer;
  const settings = widget?.displayConfig;
  const field = settings?.field;

  useEffect(() => {
    const el = ref.current as (HTMLElement & Record<string, unknown>) | null;
    if (!el || !result) return;
    const { format, currency, decimals, compact, prefix, suffix } = settings ?? {};
    Object.assign(el, { field, format, currency, decimals, compact, prefix, suffix, data: result.data });
  }, [ready, result, field, settings]);

  return (
    <WidgetBody widgetId={widgetId} answer={answer} ready={ready}>
      <div className="flex h-full flex-col justify-center px-2" style={{ containerType: "inline-size" }}>
        <TileTitle widgetId={widgetId} config={settings} />
        <div className="font-extrabold leading-tight text-primary">
          {/* @ts-expect-error - Web component custom element */}
          <rb-value ref={ref} id={`widgetViz-${widgetId}`} style={FIGURE} />
        </div>
      </div>
    </WidgetBody>
  );
}
