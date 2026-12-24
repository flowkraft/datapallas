"use client";

/**
 * ============================================================================
 * 📖 LLM / AI ASSISTANTS — READ FIRST
 *
 *   bkend/server/src/main/java/com/flowkraft/reporting/dsl/common/
 *     DSLPrinciplesReadme.java
 *
 * Especially Principle 4: this widget renders FROM the DSL Map at
 * `displayConfig.dslConfig` (the canonical configuration). Same Map flows to
 * <rb-pivot-table> here AND to the published page after DSL→parse round-trip.
 * What is in the Map is settled in `widget-settings.ts`, never here.
 * ============================================================================
 */
import { useEffect, useMemo } from "react";
import { useCanvasStore } from "@/lib/stores/canvas-store";
import { visualQueryOf } from "@/lib/explore-data/widget-data";
import { rowLimitOf } from "@/lib/explore-data/sql-builder";
import { pivotDrawnWith, pivotOf, type PivotDslOptions } from "@/lib/explore-data/dsl-sync/pivot-mapping";
import { useRbElement } from "./useCrossFilter";
import { useRbElementReady } from "./useRbElementReady";
import { useWidgetData } from "./useWidgetData";
import { WidgetBody } from "./WidgetBody";

/** The rows of the widget as a cross table: `<rb-pivot-table>` with the pivot settings of the widget. */
export function PivotWidget({ widgetId }: { widgetId: string }) {
  const answer = useWidgetData(widgetId);
  const widget = useCanvasStore((s) => s.widgets.find((w) => w.id === widgetId));
  const editMode = useCanvasStore((s) => s.editMode);
  const { el, attach } = useRbElement();
  const ready = useRbElementReady("rb-pivot-table");
  const data = answer.result?.data;
  const { displayConfig, dataSource } = widget ?? {};
  const query = visualQueryOf(dataSource);
  const rowLimit = query && query.kind !== "cube" ? rowLimitOf(query) : 0;
  const settings = useMemo(() => pivotDrawnWith(displayConfig, query), [displayConfig, query]);

  useEffect(() => {
    if (el && data) Object.assign(el, { engine: "browser", data, rowLimit, interactive: editMode, ...settings });
  }, [el, data, rowLimit, editMode, settings]);

  // Who arranges the pivot with the fields around it, as its reader can, arranges the widget.
  useEffect(() => {
    const take = (event: Event) => {
      const { displayConfig: config } = useCanvasStore.getState().widgets.find((w) => w.id === widgetId) ?? {};
      if (!config) return;
      const { aggregation, ...change } = (event as CustomEvent<PivotDslOptions>).detail;
      useCanvasStore.getState().updateWidgetDisplayConfig(widgetId, { ...config, dslConfig: { ...pivotOf(config), ...change, aggregation: aggregation || undefined } });
    };
    el?.addEventListener("change", take);
    return () => el?.removeEventListener("change", take);
  }, [el, widgetId]);

  return (
    <WidgetBody widgetId={widgetId} answer={answer} ready={ready}>
      {/* @ts-expect-error - Web component custom element */}
      <rb-pivot-table id={`widgetViz-${widgetId}`} ref={attach} style={{ display: "block", width: "100%", height: "100%", overflow: "auto" }} />
    </WidgetBody>
  );
}
