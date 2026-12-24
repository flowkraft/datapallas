"use client";

import { useEffect, useRef, useMemo, useState, type MouseEvent as ReactMouseEvent } from "react";
import { useWidgetData } from "./useWidgetData";
import { useCanvasStore } from "@/lib/stores/canvas-store";
import { useRbElementReady } from "./useRbElementReady";
import { isTemporalExtraction } from "@/lib/explore-data/smart-defaults";
import type { ColumnSchema } from "@/lib/explore-data/types";
import { pickColumnFormat, type FormatSpec } from "@/lib/explore-data/type-formatters";
import { pseudoColumnSchema } from "@/lib/explore-data/pseudo-column";
import type { ColumnSettingsMap } from "@/lib/explore-data/column-settings";
import { mergeColumnFormat } from "@/lib/explore-data/column-settings";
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
 * Type-aware cell formatting: per-column `FormatSpec` is computed from
 * pseudo-columns (name + sample value) and merged with the user's per-column
 * `ColumnSettings` overrides, then passed via `options.columnFormats`.
 * <rb-detail> applies currency/percentage/date/url/email formatters accordingly.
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
  const groupByBuckets = widget?.dataSource?.visualQuery?.groupByBuckets ?? {};
  const groupByCols = new Set(widget?.dataSource?.visualQuery?.groupBy ?? []);

  const columnMeta = useMemo(() => {
    if (!result || result.data.length === 0) return [] as { field: string; col: ColumnSchema; effective: FormatSpec; sample: unknown }[];
    const row0 = result.data[0];
    return Object.keys(row0).map((field) => {
      let sample: unknown = null;
      for (let i = 0; i < Math.min(5, result.data.length); i++) {
        if (result.data[i][field] !== null && result.data[i][field] !== undefined) {
          sample = result.data[i][field];
          break;
        }
      }
      const col = pseudoColumnSchema(field, sample);
      let base = pickColumnFormat(col);
      // groupByBuckets always carries TimeBucket values (a subset of DateUnit).
      const bucket = groupByBuckets[field];
      if (bucket && groupByCols.has(field)) {
        if (isTemporalExtraction(bucket) || base.kind === "date") {
          base = { ...base, kind: "date", dateUnit: bucket };
        }
      }
      const effective = mergeColumnFormat(base, columnSettings[field]);
      return { field, col, effective, sample };
    });
  }, [result, columnSettings, JSON.stringify(groupByBuckets)]);

  // Build the {field: spec} map + title overrides + hidden set — passed to <rb-detail>.
  const columnFormats = useMemo<Record<string, FormatSpec>>(() => {
    const out: Record<string, FormatSpec> = {};
    for (const { field, effective } of columnMeta) out[field] = effective;
    return out;
  }, [columnMeta]);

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

    // Hidden: the columns unticked in the panel (the numbers that only identify a row, until a person says otherwise) and
    // the ones hidden with their own gear.
    const unticked = (widget?.displayConfig.hiddenColumns as string[] | undefined) ?? [];
    const byGear = Object.entries(columnSettings).filter(([, s]) => s?.hidden).map(([f]) => f);
    const hiddenColumns = Array.from(new Set([...unticked, ...byGear]));

    el.options = {
      ...drawnWith(widget?.displayConfig),
      columnFormats,
      columnTitles,
      hiddenColumns,
      interactive: true, // enables the gear button in <rb-detail>
    };
  }, [ready, result, widget?.displayConfig, columnFormats, columnTitles, columnSettings]);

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

  const activeMeta = columnMeta.find((m) => m.field === activeField) ?? null;

  return (
    <WidgetBody widgetId={widgetId} answer={answer} ready={ready}>
    <div className="h-full" onClick={handleGearClick}>
      {/* @ts-expect-error — custom element */}
      <rb-detail ref={ref} id={`widgetViz-${widgetId}`} component-id={widgetId} style={{ display: "block", width: "100%", height: "100%" }} />
      <ColumnSettingsDialog
        open={activeField !== null && activeMeta !== null}
        onClose={() => setActiveField(null)}
        column={activeMeta?.col ?? null}
        settings={activeField ? columnSettings[activeField] : undefined}
        sampleValue={activeMeta?.sample}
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
