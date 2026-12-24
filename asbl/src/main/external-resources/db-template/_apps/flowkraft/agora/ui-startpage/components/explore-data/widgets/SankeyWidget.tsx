"use client";

import { useEffect, useMemo, useRef } from "react";
import { useCanvasStore } from "@/lib/stores/canvas-store";
import { drawnWith } from "@/lib/explore-data/widget-settings";
import { useRbElementReady } from "./useRbElementReady";
import { useWidgetData } from "./useWidgetData";
import { WidgetBody } from "./WidgetBody";

const SANKEY_COLORS: Record<string, string[]> = {
  default: ["#509ee3","#88bf4d","#a989c5","#ef8c8c","#f9d45c","#f2a86f","#98d9d9","#7172ad"],
  warm:    ["#d62728","#ff7f0e","#ffbb78","#8c564b","#e377c2","#f7b6d2","#bcbd22","#dbdb8d"],
  cool:    ["#1f77b4","#aec7e8","#2ca02c","#98df8a","#9467bd","#c5b0d5","#17becf","#9edae5"],
  pastel:  ["#a8dadc","#f4a261","#e9c46a","#2a9d8f","#e76f51","#457b9d","#1d3557","#264653"],
  mono:    ["#1a1a1a","#404040","#666666","#8c8c8c","#b3b3b3"],
};

/** How much goes from one column to another: `<rb-sankey>` with the settings of the widget. */
export function SankeyWidget({ widgetId }: { widgetId: string }) {
  const answer = useWidgetData(widgetId);
  const settings = useCanvasStore((s) => s.widgets.find((w) => w.id === widgetId)?.displayConfig);
  const ref = useRef<HTMLElement>(null);
  const ready = useRbElementReady("rb-sankey");
  const { result } = answer;

  const options = useMemo(() => {
    const drawn = drawnWith(settings);
    return { ...drawn, valueField: drawn.field, palette: SANKEY_COLORS[drawn.sankeyPalette as string] ?? SANKEY_COLORS.default };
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
      <rb-sankey ref={ref} id={`widgetViz-${widgetId}`} style={{ display: "block", width: "100%", height: "100%", minHeight: "240px" }} />
    </WidgetBody>
  );
}
