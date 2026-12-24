"use client";

import { useEffect } from "react";
import { withColumnSettings } from "@/lib/explore-data/column-settings";
import { tableOf, withTableOption } from "@/lib/explore-data/dsl-sync/tabulator-mapping";
import { withColumnOrder } from "@/lib/explore-data/shown-columns";
import { visualQueryOf } from "@/lib/explore-data/widget-data";
import { ask } from "@/lib/explore-data/question-clicks";
import { columnShownBy } from "@/lib/explore-data/sql-builder";
import { useCanvasStore, type Widget } from "@/lib/stores/canvas-store";

type Told = { field: string; width: number; columnOrder: string[]; dir: "asc" | "desc" };

/** What a person does to a column on the table itself is the setting of the panel: its settings opened, its place, its width, its sort. */
const HEARD: Record<string, (widget: Widget, told: Told) => void> = {
  columnSettings: ({ id }, { field }) => useCanvasStore.getState().openColumnSettings(id, field),
  columnMoved: ({ id, type, displayConfig }, { columnOrder }) => {
    // The hidden ones are not on the table, and keep their place behind it.
    const hidden = (tableOf(displayConfig).columnOrder ?? []).filter((f) => !columnOrder.includes(f));
    useCanvasStore.getState().updateWidgetDisplayConfig(id, withColumnOrder(type, displayConfig, [...columnOrder, ...hidden]));
  },
  columnResized: ({ id, displayConfig }, { field, width }) =>
    useCanvasStore.getState().updateWidgetDisplayConfig(id, withColumnSettings(displayConfig, field, { width })),
  columnSorted: ({ id, displayConfig, dataSource }, { field, dir }) => {
    const query = visualQueryOf(dataSource);
    const isAsked = !!query && query.kind !== "cube";
    // The question is sorted, and with it which rows come first; the answer of SQL, a script or a cube is sorted as it stands.
    const table = withTableOption(tableOf(displayConfig), "initialSort", isAsked || !field ? undefined : [{ column: field, dir }]);
    if (!isAsked || tableOf(displayConfig).options?.initialSort) useCanvasStore.getState().updateWidgetDisplayConfig(id, { ...displayConfig, dslConfig: table });
    if (isAsked) ask(id, { sort: field ? [{ column: columnShownBy(query, field), direction: dir === "desc" ? "DESC" : "ASC" }] : [] });
  },
};

export function useColumnEvents(el: HTMLElement | null, widgetId: string) {
  useEffect(() => {
    if (!el) return;
    const hear = (e: Event) => {
      const widget = useCanvasStore.getState().widgets.find((w) => w.id === widgetId);
      if (widget) HEARD[e.type](widget, (e as CustomEvent<Told>).detail);
    };
    const names = Object.keys(HEARD);
    names.forEach((name) => el.addEventListener(name, hear));
    return () => names.forEach((name) => el.removeEventListener(name, hear));
  }, [el, widgetId]);
}
