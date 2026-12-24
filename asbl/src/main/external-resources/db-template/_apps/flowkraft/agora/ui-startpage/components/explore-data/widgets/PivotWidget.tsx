"use client";

import { useEffect, useMemo, useRef } from "react";
import { useCanvasStore } from "@/lib/stores/canvas-store";
import { MAX_PIVOT_CELLS } from "@/lib/explore-data/smart-defaults";
import { isPickedFromData, pickedAgain } from "@/lib/explore-data/widget-settings";
import type { PivotDslOptions } from "@/lib/explore-data/dsl-sync/pivot-mapping";
import { IconBarChart3 as BarChart3 } from "@/components/shared/Icons";
import { useRbElementReady } from "./useRbElementReady";
import { useWidgetData } from "./useWidgetData";
import { WidgetBody } from "./WidgetBody";
import { WidgetSuggestion } from "./WidgetSuggestion";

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

const NO_SETTINGS: PivotDslOptions = {};
const listOf = (value: unknown) => (Array.isArray(value) ? (value as string[]) : []);

/** The rows of the widget as a cross table: `<rb-pivot-table>` with the pivot settings of the widget. */
export function PivotWidget({ widgetId }: { widgetId: string }) {
  const answer = useWidgetData(widgetId);
  const widget = useCanvasStore((s) => s.widgets.find((w) => w.id === widgetId));
  const pickWidgetType = useCanvasStore((s) => s.pickWidgetType);
  const updateWidgetDisplayConfig = useCanvasStore((s) => s.updateWidgetDisplayConfig);
  const ref = useRef<HTMLElement>(null);
  const ready = useRbElementReady("rb-pivot-table");
  const { result } = answer;

  const map = (widget?.displayConfig.dslConfig as PivotDslOptions | undefined) ?? NO_SETTINGS;
  const { rows, cols, values } = useMemo(
    () => ({ rows: listOf(map.rows), cols: listOf(map.cols), values: listOf(map.values) }), [map]);
  const isEmpty = rows.length + cols.length + values.length === 0;
  const isLaidOut = !!widget && isPickedFromData(widget.displayConfig, "pivotLayout");

  const data = useMemo(() => {
    const all = result?.data ?? [];
    const named = [...rows, ...cols];
    return named.length === 0 ? all : all.filter((row) => named.every((c) => row[c] !== null && row[c] !== undefined && row[c] !== ""));
  }, [result, rows, cols]);

  // One row per combination of the row columns that is in the data, and one column per combination of the column ones: a
  // product's sku and its name are one line together, not sku times name.
  const problem = useMemo(() => {
    if (isEmpty) return "This data has nothing to group by. Pick other columns in the Data tab.";
    const count = (fields: string[]) => Math.max(1, new Set(data.map((r) => JSON.stringify(fields.map((c) => r[c])))).size);
    const [down, across] = [count(rows), count(cols)];
    return down * across > MAX_PIVOT_CELLS
      ? `${down.toLocaleString("en-US")} rows by ${across.toLocaleString("en-US")} columns is too much to read. Put columns with fewer different values in the pivot, or add a filter.`
      : undefined;
  }, [data, rows, cols, isEmpty]);

  useEffect(() => {
    const el = ref.current as (HTMLElement & Record<string, unknown>) | null;
    if (!el || data.length === 0) return;
    Object.assign(el, {
      data, rows, cols, values,
      aggregation: map.aggregation,
      type: map.type ?? "table",
      rowOrder: map.rowOrder ?? "value_z_to_a",
      ...(map.colOrder ? { colOrder: map.colOrder } : {}),
      // Unset, both totals show, as `<rb-pivot-table>` and so the published dashboard draw them (#5).
      rowTotals: map.rowTotals ?? true,
      colTotals: map.colTotals ?? true,
    });
  }, [ready, problem, data, rows, cols, values, map]);

  // Emptied by hand: it says what it needs, and offers what it started with.
  if (widget && result && result.data.length > 0 && isEmpty && !isLaidOut) {
    return (
      <WidgetSuggestion
        title="Rows, columns, values" button="Lay it out for me" buttonId={`btnAutoPivotLayout-${widgetId}`}
        onAccept={() => updateWidgetDisplayConfig(widgetId, pickedAgain(widget.displayConfig, "pivotLayout"))}
      >
        A pivot needs something to group by and a number. Drag columns into place in the Display tab, or start from a suggestion.
      </WidgetSuggestion>
    );
  }

  return (
    <WidgetBody widgetId={widgetId} answer={answer} ready={ready} problem={problem}>
      <div className="h-full flex flex-col">
        {rows.length + cols.length === 1 && values.length === 1 && (
          <div className="shrink-0 mx-2 mt-2 mb-1 px-2.5 py-1.5 rounded-md bg-amber-500/10 border border-amber-500/20 text-[11px] text-base-content flex items-center gap-2">
            <span className="truncate flex-1">One group and one number read better as a chart.</span>
            <button
              id={`btnConvertPivotToChart-${widgetId}`} type="button" onClick={() => pickWidgetType(widgetId, "chart")}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-base-100 border border-base-300 hover:bg-base-200 transition-colors font-medium"
            >
              <BarChart3 className="w-3 h-3" />
              Make it a chart
            </button>
          </div>
        )}
        {/* @ts-expect-error - Web component custom element */}
        <rb-pivot-table id={`widgetViz-${widgetId}`} ref={ref} style={{ display: "block", width: "100%", flex: 1, overflow: "auto" }} />
      </div>
    </WidgetBody>
  );
}
