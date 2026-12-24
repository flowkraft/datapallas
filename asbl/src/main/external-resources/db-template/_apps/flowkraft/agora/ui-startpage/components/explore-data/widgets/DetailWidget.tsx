"use client";

import { useEffect, useRef, useMemo, useState, type MouseEvent as ReactMouseEvent } from "react";
import { useWidgetData } from "./useWidgetData";
import { useCanvasStore } from "@/lib/stores/canvas-store";
import { useRbElementReady } from "./useRbElementReady";
import { saidFormats, type ColumnSettingsMap } from "@/lib/explore-data/column-settings";
import { drawnWith } from "@/lib/explore-data/widget-settings";
import { WidgetBody } from "./WidgetBody";
import { ColumnSettingsDialog } from "../ColumnSettingsDialog";

interface DetailWidgetProps {
  widgetId: string;
}

// One object for "no settings yet". A new `{}` on every render made the effect below hand <rb-detail>
// fresh options each time, and <rb-detail> redraws its rows (and their gear buttons) on every set:
// a press on a gear re-rendered the widget, so the button it landed on was replaced before the click.
const NO_COLUMN_SETTINGS: ColumnSettingsMap = {};

/**
 * DetailWidget — thin React wrapper around the <rb-detail> web component.
 * Single-row record viewer; shows ALL columns of the first row as a key/value list.
 *
 * What a person or the cube says of a column goes to <rb-detail> as `options.columnFormats`;
 * all they leave out it reads off the column's name and value, here as on the published page.
 *
 * Per-column gear: each key label carries a data attribute that bubbles through
 * a delegated click handler to open the ColumnSettingsDialog.
 */
export function DetailWidget({ widgetId }: DetailWidgetProps) {
  const answer = useWidgetData(widgetId);
  const { result } = answer;
  const widget = useCanvasStore((s) => s.widgets.find((w) => w.id === widgetId));
  const updateWidgetDisplayConfig = useCanvasStore((s) => s.updateWidgetDisplayConfig);
  const ref = useRef<HTMLElement>(null);
  const ready = useRbElementReady("rb-detail");
  const [activeField, setActiveField] = useState<string | null>(null);

  const columnSettings = (widget?.displayConfig.columnSettings as ColumnSettingsMap | undefined) ?? NO_COLUMN_SETTINGS;
  const query = widget?.dataSource?.visualQuery;
  const columnFormats = useMemo(() => saidFormats(columnSettings, query), [columnSettings, query]);

  const columnTitles = useMemo<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    for (const field of Object.keys(columnSettings)) {
      const t = columnSettings[field]?.columnTitle;
      if (t) out[field] = t;
    }
    return out;
  }, [columnSettings]);

  useEffect(() => {
    if (!ready || !ref.current || !result) return;
    const el = ref.current as HTMLElement & { data?: unknown; options?: unknown };
    el.data = result.data;
    el.options = {
      ...drawnWith(widget?.displayConfig),
      columnFormats,
      columnTitles,
      interactive: true, // enables the gear button in <rb-detail>
    };
  }, [ready, result, widget?.displayConfig, columnFormats, columnTitles]);

  // The wrapper is only rendered once the data and <rb-detail> are ready, so the listener is a
  // React prop: one attached in a mount effect never found the wrapper and the gear did nothing.
  const handleGearClick = (e: ReactMouseEvent) => {
    const t = e.target as HTMLElement | null;
    const btn = t?.closest?.(".rb-col-settings") as HTMLElement | null;
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    const field = btn.dataset.field;
    if (field) setActiveField(field);
  };

  return (
    <WidgetBody widgetId={widgetId} answer={answer} ready={ready}>
    <div className="h-full" onClick={handleGearClick}>
      {/* @ts-expect-error — custom element */}
      <rb-detail ref={ref} id={`widgetViz-${widgetId}`} component-id={widgetId} style={{ display: "block", width: "100%", height: "100%" }} />
      <ColumnSettingsDialog
        field={activeField}
        rows={result?.data ?? []}
        settings={activeField ? columnSettings[activeField] : undefined}
        asked={activeField ? saidFormats(undefined, query)[activeField] : undefined}
        currency={widget?.displayConfig.currency as string | undefined}
        onClose={() => setActiveField(null)}
        onChange={(next) => {
          if (!widget || !activeField) return;
          const prev = (widget.displayConfig.columnSettings as ColumnSettingsMap | undefined) ?? {};
          const updated: ColumnSettingsMap = { ...prev };
          if (next === undefined) delete updated[activeField];
          else updated[activeField] = next;
          updateWidgetDisplayConfig(widget.id, {
            ...widget.displayConfig,
            columnSettings: updated,
          });
        }}
      />
    </div>
    </WidgetBody>
  );
}
