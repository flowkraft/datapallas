"use client";

import { useEffect, useRef } from "react";
import { useCanvasStore } from "@/lib/stores/canvas-store";
import { isAggregated } from "@/lib/explore-data/widget-data";
import { useRbElementReady } from "./useRbElementReady";
import { useWidgetData } from "./useWidgetData";
import { WidgetBody } from "./WidgetBody";
import { WidgetSuggestion } from "./WidgetSuggestion";

/** One big number: `<rb-value>` with the settings of the widget. */
export function ValueWidget({ widgetId }: { widgetId: string }) {
  const answer = useWidgetData(widgetId);
  const widget = useCanvasStore((s) => s.widgets.find((w) => w.id === widgetId));
  const updateWidgetDataSource = useCanvasStore((s) => s.updateWidgetDataSource);
  const ref = useRef<HTMLElement>(null);
  const ready = useRbElementReady("rb-value");
  const { result } = answer;
  const { field, format, prefix, suffix, label } = (widget?.displayConfig ?? {}) as Record<string, string | undefined>;

  useEffect(() => {
    const el = ref.current as (HTMLElement & Record<string, unknown>) | null;
    if (!el || !result) return;
    Object.assign(el, { field, format, prefix: prefix ?? "", suffix: suffix ?? "", data: result.data });
  }, [ready, result, field, format, prefix, suffix]);

  const query = widget?.dataSource?.visualQuery;
  if (widget && query?.table && isAggregated(widget.dataSource) === false) {
    return (
      <WidgetSuggestion
        title={`What should ${query.table} say?`} button="Count its rows" buttonId="btnAutoSummarize"
        onAccept={() => updateWidgetDataSource(widgetId, {
          ...widget.dataSource!, generatedSql: undefined,
          visualQuery: { ...query, summarize: [{ aggregation: "count", field: "*" }], groupBy: [], sort: [] },
        })}
      >
        A value is one number. Count the rows, or pick a sum, an average or another number in the Data tab.
      </WidgetSuggestion>
    );
  }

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
