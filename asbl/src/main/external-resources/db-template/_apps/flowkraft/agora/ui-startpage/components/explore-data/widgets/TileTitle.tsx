import { tileTitle } from "@/lib/explore-data/widget-settings";
import type { WidgetDisplayConfig } from "@/lib/stores/canvas-store";

/** The name over one number: its title, else its column. The published card writes it the same (`.value-label` in
 *  DashboardFileGenerator.java). */
export function TileTitle({ widgetId, config }: { widgetId: string; config: WidgetDisplayConfig | undefined }) {
  return (
    <div id={`widgetTitle-${widgetId}`} className="mb-1.5 text-[11px] font-semibold uppercase leading-snug tracking-[0.6px] text-base-content/70">
      {tileTitle(config ?? {})}
    </div>
  );
}
