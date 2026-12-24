"use client";

import { useEffect, useMemo } from "react";
import { useWidgetData } from "./useWidgetData";
import { useCanvasStore } from "@/lib/stores/canvas-store";
import { useRbElementReady } from "./useRbElementReady";
import { useRbElement } from "./useCrossFilter";
import { useColumnEvents } from "./useColumnEvents";
import { rowLimitOf } from "@/lib/explore-data/sql-builder";
import { visualQueryOf } from "@/lib/explore-data/widget-data";
import { recordDrawnWith } from "@/lib/explore-data/column-settings";
import { WidgetBody } from "./WidgetBody";

interface DetailWidgetProps {
  widgetId: string;
}

/** One row of the data as its names and values, drawn by <rb-detail>, here and on the published page. */
export function DetailWidget({ widgetId }: DetailWidgetProps) {
  const answer = useWidgetData(widgetId);
  const { result } = answer;
  const widget = useCanvasStore((s) => s.widgets.find((w) => w.id === widgetId));
  const editMode = useCanvasStore((s) => s.editMode);
  const { el, attach } = useRbElement();
  const ready = useRbElementReady("rb-detail");
  useColumnEvents(el, widgetId);

  const displayConfig = widget?.displayConfig;
  const query = visualQueryOf(widget?.dataSource);
  const options = useMemo(() => recordDrawnWith(displayConfig, query), [displayConfig, query]);
  const rowLimit = query && query.kind !== "cube" ? rowLimitOf(query) : 0;
  const data = result?.data;
  useEffect(() => {
    if (el && data) Object.assign(el, { options, data, rowLimit, interactive: editMode });
  }, [el, options, data, rowLimit, editMode]);

  return (
    <WidgetBody widgetId={widgetId} answer={answer} ready={ready}>
      {/* @ts-expect-error — custom element */}
      <rb-detail ref={attach} id={`widgetViz-${widgetId}`} component-id={widgetId} style={{ display: "block", width: "100%", height: "100%" }} />
    </WidgetBody>
  );
}
