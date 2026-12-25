import type { WidgetType } from "@/lib/stores/canvas-store";

/** What each widget is called, over the widget, in its panel and where it is added. */
export const WIDGET_NAMES: Record<WidgetType, string> = {
  chart: "Chart", tabulator: "Data Table", pivot: "Pivot Table", value: "Value", map: "Map", sankey: "Sankey", gauge: "Gauge", trend: "Trend",
  progress: "Progress", detail: "Detail", slicer: "Slicer", text: "Text Block", divider: "Divider", iframe: "Web Page", html: "Your own HTML",
};
