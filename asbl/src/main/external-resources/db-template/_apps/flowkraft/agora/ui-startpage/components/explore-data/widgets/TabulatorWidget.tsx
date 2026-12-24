"use client";

import { useEffect, useMemo, useState } from "react";
import { useWidgetData } from "./useWidgetData";
import { useCanvasStore } from "@/lib/stores/canvas-store";
import { useRbElementReady } from "./useRbElementReady";
import { useCrossFilterClicks, useRbElement } from "./useCrossFilter";
import { DrillRowsPanel, useDrillRows } from "./useDrillRows";
import { ColumnSettingsDialog } from "../ColumnSettingsDialog";
import { saidFormats, type ColumnSettingsMap } from "@/lib/explore-data/column-settings";
import { rowLimitOf } from "@/lib/explore-data/sql-builder";
import { useDslConfig } from "@/lib/hooks/use-dsl-config";
import { WidgetBody } from "./WidgetBody";
import { mapToTabulatorRenderConfig } from "@/lib/explore-data/render/tabulator-render-config";
import { tabulatorSettings } from "@/lib/explore-data/dsl-sync/tabulator-mapping";

/**
 * ============================================================================
 * 📖 LLM / AI ASSISTANTS — READ FIRST
 *
 *   bkend/server/src/main/java/com/flowkraft/reporting/dsl/common/
 *     DSLPrinciplesReadme.java
 *
 * Especially Principle 4: this widget renders FROM the DSL Map produced by
 * useDslConfig (the canonical configuration). Same Map flows to <rb-tabulator>
 * here AND to the published page after DSL→parse round-trip. Drift impossible.
 * ============================================================================
 */

interface TabulatorWidgetProps {
  widgetId: string;
}

const NO_COLUMN_SETTINGS: ColumnSettingsMap = {};

function headerFormatterFor(widgetId: string, title: string, field: string, onSettings: (f: string) => void): () => HTMLElement {
  return () => {
    const wrap = document.createElement("div");
    wrap.className = "rb-th-wrap";
    wrap.style.cssText = "display:flex;align-items:center;gap:4px;width:100%;";

    const label = document.createElement("span");
    label.textContent = title;
    label.style.cssText = "flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;";
    wrap.appendChild(label);

    const btn = document.createElement("button");
    btn.type = "button";
    // The gear is drawn here, not by React, so it takes its id here: one per widget and column.
    btn.id = `btnColumnSettings-${widgetId}-${field}`;
    btn.setAttribute("aria-label", `Settings for ${field}`);
    btn.title = "Column settings";
    btn.style.cssText = "flex:0 0 auto;padding:2px;border:none;background:transparent;color:color-mix(in oklab, var(--color-base-content) 60%, transparent);cursor:pointer;border-radius:3px;line-height:0;opacity:0.5;";
    btn.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`;
    btn.onmouseenter = () => { btn.style.opacity = "1"; btn.style.background = "color-mix(in oklab, var(--color-base-content) 8%, transparent)"; };
    btn.onmouseleave = () => { btn.style.opacity = "0.5"; btn.style.background = "transparent"; };
    btn.addEventListener("click", (e) => { e.stopPropagation(); e.preventDefault(); onSettings(field); });
    wrap.appendChild(btn);

    return wrap;
  };
}

export function TabulatorWidget({ widgetId }: TabulatorWidgetProps) {
  const answer = useWidgetData(widgetId);
  const { result } = answer;
  const widget = useCanvasStore((s) => s.widgets.find((w) => w.id === widgetId));
  const updateWidgetDisplayConfig = useCanvasStore((s) => s.updateWidgetDisplayConfig);
  const { el: tableEl, attach: attachTable } = useRbElement();
  const ready = useRbElementReady("rb-tabulator");
  // This table's own clicks, when its author ticked the box in the Display tab.
  useCrossFilterClicks(tableEl, widget);
  // A click on a row opens the rows behind it (#21), unless the table's clicks filter the canvas.
  const { drill, closeDrill } = useDrillRows(tableEl, widget);
  const [activeField, setActiveField] = useState<string | null>(null);

  // ── Single source of truth: the canonical DSL Map. If displayConfig has
  //    no dslConfig yet (fresh widget), the hook returns an empty Map; the
  //    render-config helper applies sensible Tabulator defaults (autoColumns +
  //    fitColumns layout) so the widget renders all data columns by default.
  const { config: dslMap } = useDslConfig(widgetId, "tabulator");
  // The table's Tabulator settings: the DSL's `options { }` block.
  const settings = tabulatorSettings(dslMap);
  // What a person or the cube says of the columns. What nobody said <rb-tabulator> reads off the data, here as on the page.
  const columnSettings = (widget?.displayConfig.columnSettings as ColumnSettingsMap | undefined) ?? NO_COLUMN_SETTINGS;
  const query = widget?.dataSource?.visualQuery;
  const formats = useMemo(() => saidFormats(columnSettings, query), [columnSettings, query]);

  // ── Build the <rb-tabulator> config from the canonical Map.
  const renderConfig = useMemo(
    () => mapToTabulatorRenderConfig(dslMap, result?.data ?? []),
    [dslMap, result?.data],
  );

  useEffect(() => {
    if (!tableEl || !result || result.data.length === 0) return;

    // The columns the table shows are its definitions' to say (`visible`, in the settings above). The Canvas adds the gear.
    const definitions = (settings.autoColumnsDefinitions as Array<Record<string, unknown>> | undefined) ?? [];
    const columns = Object.keys(result.data[0]).flatMap((field) => {
      const { visible, title: named, ...definition } = definitions.find((d) => d?.field === field) ?? {};
      if (visible === false) return [];
      // The title typed in the gear wins, as it does in the Detail widget and on the published page.
      const title = columnSettings[field]?.columnTitle || (typeof named === "string" ? named : field);
      return [{ ...definition, field, title, ...formats[field], titleFormatter: headerFormatterFor(widgetId, title, field, setActiveField) }];
    });

    const el = tableEl as HTMLElement & {
      data?: unknown;
      columns?: unknown;
      options?: unknown;
      theme?: string;
      currency?: string;
    };
    el.currency = dslMap.currency ?? "";
    el.columns = columns;
    el.data = result.data;
    // Tabulator writes a Column object into each initialSort entry it is handed. Handing it
    // the entries of the stored DSL itself would make the canvas state circular, so it gets copies.
    const options = renderConfig.options as Record<string, unknown>;
    el.options = Array.isArray(options?.initialSort)
      ? { ...options, initialSort: (options.initialSort as Record<string, unknown>[]).map((s) => ({ ...s })) }
      : renderConfig.options;
    el.theme = settings.theme ?? "";
  }, [tableEl, columnSettings, formats, dslMap, renderConfig, result]);

  const limit = query ? rowLimitOf(query) : 0;
  const atLimit = limit > 0 && (result?.totalRows ?? 0) >= limit;
  const tabulatorTheme = settings.theme ?? "";
  const tabulatorLayout = settings.layout ?? "fitDataStretch";
  const tabulatorPagination = settings.pagination !== false;
  const tabulatorPageSize = settings.paginationSize ?? 50;
  // Totals, search, dragging columns and highlights (#28) are read when the table is built: a
  // change of them builds it anew.
  const tabulatorExtras = JSON.stringify([settings.rbTotals, settings.rbHighlights, settings.movableColumns, settings.columnDefaults]);

  return (
    <WidgetBody widgetId={widgetId} answer={answer} ready={ready}>
    <div className="h-full flex flex-col relative">
      {/* @ts-expect-error - Web component custom element */}
      <rb-tabulator key={`${tabulatorTheme}|${tabulatorLayout}|${tabulatorPagination}|${tabulatorPageSize}|${tabulatorExtras}`} ref={attachTable} id={`widgetViz-${widgetId}`} component-id={widgetId} theme={tabulatorTheme} style={{ display: "block", width: "100%", flex: 1 }} />
      {atLimit && (
        <div className="shrink-0 px-2 py-0.5 text-[10px] text-base-content/60 bg-base-200/40 border-t border-base-300/50 text-right">
          showing first {limit.toLocaleString("en-US")} rows — add a filter or raise the limit to see more
        </div>
      )}
      <DrillRowsPanel drill={drill} onClose={closeDrill} />
      <ColumnSettingsDialog
        field={activeField}
        rows={result?.data ?? []}
        settings={activeField ? columnSettings[activeField] : undefined}
        asked={activeField ? saidFormats(undefined, query)[activeField] : undefined}
        currency={dslMap.currency}
        onClose={() => setActiveField(null)}
        onChange={(next) => {
          // The same store write the Detail widget's gear dialog makes: the settings
          // live in `displayConfig.columnSettings`, keyed by field, and an empty one
          // is deleted rather than stored, so a column nobody has touched keeps no key.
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
