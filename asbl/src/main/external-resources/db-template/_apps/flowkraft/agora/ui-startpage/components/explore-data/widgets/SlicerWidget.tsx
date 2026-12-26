"use client";

import { useEffect, useRef, useState } from "react";
import { asDerivedWrite, tableOf, useCanvasStore } from "@/lib/stores/canvas-store";
import { executeQuery } from "@/lib/rb-api";
import {
  listing, selectableFieldsForTables, selectedValuesOf, slicerFieldOf, slicerGreys, slicerParamValues, startValuesOf, tablesReadBy,
} from "@/lib/explore-data/slicer-filters";
import { refForQuery } from "@/lib/explore-data/table-ref";
import { autoSlicerField, probeCardinality, classifyColumn } from "@/lib/explore-data/smart-defaults";
import { SLICER_MAX_VALUES, type SlicerDslOptions } from "@/lib/explore-data/dsl-sync/slicer-mapping";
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
 * <rb-slicer> here AND to the published page after DSL→parse round-trip.
 * ============================================================================
 */

const NO_SETTINGS: SlicerDslOptions = {};
const NO_ROWS: Record<string, unknown>[] = [];

/** The values of one column to pick from: `<rb-slicer>` with the slicer settings of the widget. */
export function SlicerWidget({ widgetId }: { widgetId: string }) {
  const widget = useCanvasStore((s) => s.widgets.find((w) => w.id === widgetId));
  const connectionId = useCanvasStore((s) => s.connectionId);
  const exploreSelections = useCanvasStore((s) => s.exploreSelections);
  const widgets = useCanvasStore((s) => s.widgets);
  const answer = useWidgetData(widgetId);

  // The element in state, not in a ref: it appears late, after a hint and a spinner, and the effects below have to run again then.
  const [slicerEl, setSlicerEl] = useState<HTMLElement | null>(null);
  const ready = useRbElementReady("rb-slicer");

  const map = (widget?.displayConfig.dslConfig as SlicerDslOptions | undefined) ?? NO_SETTINGS;
  const field = widget ? slicerFieldOf(widget) : "";
  const rows = answer.result?.data ?? NO_ROWS;
  const maxValues = map.maxValues ?? SLICER_MAX_VALUES;
  const isByCount = map.sort === "count_desc";
  const query = widget?.dataSource?.mode === "visual" ? widget.dataSource.visualQuery : undefined;

  const pickField = async () => {
    if (!query || !connectionId) return;
    const described = tableOf(useCanvasStore.getState(), widget!.dataSource);
    if (!described) throw new Error("The columns of the table are not read yet. Try again in a moment.");
    const names = described.columns.filter((c) => classifyColumn(c, described) === "category-low").map((c) => c.columnName);
    const cardinality = names.length > 0 ? await probeCardinality(connectionId, refForQuery(query), names) : {};
    const picked = autoSlicerField(described, cardinality);
    if (!picked) throw new Error("No column of this table has few enough values to pick from. Choose one in the panel on the right.");
    const { widgets: now, updateWidgetDisplayConfig } = useCanvasStore.getState();
    const mine = now.find((w) => w.id === widgetId);
    if (mine) updateWidgetDisplayConfig(widgetId, listing(mine.displayConfig, picked));
  };

  // The author picks other values to start with, or takes that back: the canvas shows what a reader will see first.
  const start = JSON.stringify([field, widget ? startValuesOf(widget) : []]);
  const started = useRef(start);
  useEffect(() => {
    if (started.current === start) return;
    started.current = start;
    const [of, values] = JSON.parse(start) as [string, string[]];
    if (of) useCanvasStore.getState().setPicks(of, values);
  }, [start]);

  // A value that is not in the data any more is not picked: nobody could see it in the list, or take it out. A list that was cut may
  // still have it further on.
  useEffect(() => {
    if (!field || rows.length === 0 || rows.length >= maxValues) return;
    const { exploreSelections: now, setPicks } = useCanvasStore.getState();
    const picked = selectedValuesOf(now, field);
    const there = new Set(rows.map((r) => String(r[field])));
    if (picked.some((v) => !there.has(v))) asDerivedWrite(() => setPicks(field, picked.filter((v) => there.has(v))));
  }, [field, rows, maxValues]);

  // The greys: the list the published dashboard asks for, with the picks of the other fields, against the whole one. They are shown for
  // the picks they were read for.
  const narrowedSql = widget?.dataSource?.slicerValuesSql ?? "";
  const picks = JSON.stringify(slicerParamValues(widgets, exploreSelections));
  const isPickedElsewhere = widget !== undefined
    && selectableFieldsForTables(widgets, tablesReadBy(widget)).some((f) => f !== field && selectedValuesOf(exploreSelections, f).length > 0);
  const [greysRead, setGreysRead] = useState<{ picks: string; greys: ReturnType<typeof slicerGreys> } | null>(null);
  const greys = isPickedElsewhere && greysRead?.picks === picks ? greysRead.greys : null;
  useEffect(() => {
    if (!connectionId || !field || !narrowedSql || !isPickedElsewhere) return;
    let isAsked = true;
    executeQuery(connectionId, narrowedSql, { ...useCanvasStore.getState().filterValues, ...JSON.parse(picks) })
      .then((res) => { if (isAsked) setGreysRead({ picks, greys: slicerGreys(rows.map((r) => r[field]), res.data.map((r) => r[field]), isByCount && res.data.length >= maxValues) }); })
      .catch((err) => console.warn("The slicer's narrowed values failed:", err));
    return () => { isAsked = false; };
  }, [connectionId, field, narrowedSql, isPickedElsewhere, picks, rows, isByCount, maxValues]);

  useEffect(() => {
    if (!slicerEl || !field) return;
    // `componentId`: which slicer this is, so its own ids tell it apart from a second slicer on the same canvas
    // (`slicerValue-<widget>-<value>`), the way a published dashboard gives the slicer its component id.
    Object.assign(slicerEl, {
      componentId: widgetId,
      field,
      label: map.label ?? "",
      sort: map.sort ?? "asc",
      maxValues,
      showSearch: map.showSearch ?? "auto",
      showCount: map.showCount ?? false,
      control: map.control ?? "multiselect",
      height: map.height ?? "auto",
      data: rows,
      selectedValues: selectedValuesOf(exploreSelections, field),
      associatedValues: greys ? greys.associated : null,
      excludedValues: greys ? greys.excluded : null,
    });
  }, [slicerEl, widgetId, rows, field, maxValues, exploreSelections, greys, map]);

  useEffect(() => {
    if (!slicerEl) return;
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail as { field: string; value: string; multiSelect?: boolean };
      if (detail?.field && detail.value !== undefined) useCanvasStore.getState().toggleExploreSelection(detail.field, detail.value, detail.multiSelect !== false);
    };
    slicerEl.addEventListener("slicerSelect", handler);
    return () => slicerEl.removeEventListener("slicerSelect", handler);
  }, [slicerEl]);

  if (!field && query?.table) {
    return (
      <WidgetSuggestion title="What should people pick from?" button="Choose a column for me" buttonId={`btnAutoSlicerField-${widgetId}`} onAccept={pickField}>
        {`A slicer lists the values of one column of ${query.table}. Choose it in the panel on the right.`}
      </WidgetSuggestion>
    );
  }
  return (
    <WidgetBody widgetId={widgetId} answer={answer} ready={ready}>
      {/* @ts-expect-error - Web component custom element */}
      <rb-slicer ref={setSlicerEl} id={`widgetViz-${widgetId}`} style={{ display: "block", width: "100%", height: "100%" }} />
    </WidgetBody>
  );
}
