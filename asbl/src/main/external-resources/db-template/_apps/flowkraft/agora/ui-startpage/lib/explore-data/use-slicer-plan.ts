"use client";

import { useMemo } from "react";
import { useCanvasStore } from "@/lib/stores/canvas-store";
import type { SlicerFilterPlan } from "./slicer-filters";
import { slicerPlanOf } from "./widget-request";

/** What the slicers of the canvas do to a widget, and the clicks on the others: worked out again when one of the widgets, the tables or the links
 *  between them change. */
export function useSlicerPlan(widgetId: string): SlicerFilterPlan | null {
  const connectionId = useCanvasStore((s) => s.connectionId), schema = useCanvasStore((s) => s.schema);
  const widgets = useCanvasStore((s) => s.widgets), links = useCanvasStore((s) => s.dashboardSettings.links);
  return useMemo(() => {
    const widget = widgets.find((w) => w.id === widgetId);
    return widget ? slicerPlanOf({ connectionId, schema, widgets, dashboardSettings: { links } }, widget) : null;
  }, [widgetId, connectionId, schema, widgets, links]);
}
