"use client";

import { useEffect, useState } from "react";
import { asDerivedWrite, tableOf, useCanvasStore } from "@/lib/stores/canvas-store";
import type { QueryResult } from "@/lib/explore-data/types";
import { executeQuery, getConnectionType } from "@/lib/rb-api";
import { dialectFor } from "@/lib/explore-data/sql-dialects";
import { buildDistinctValuesSql } from "@/lib/explore-data/sql-builder";
import {
  selectableFieldsForTable,
  selectedValuesOf,
  slicerGreys,
  slicerNarrowingLines,
  slicerParamValues,
  slicerTableKeyOf,
} from "@/lib/explore-data/slicer-filters";
import { asTableRef } from "@/lib/explore-data/table-ref";
import { autoSlicerField, probeCardinality, classifyColumn } from "@/lib/explore-data/smart-defaults";
import { useConnectionSchema } from "@/lib/explore-data/use-connection-schema";
import { SLICER_MAX_VALUES, type SlicerDslOptions } from "@/lib/explore-data/dsl-sync/slicer-mapping";
import { useRbElementReady } from "./useRbElementReady";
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
  const toggleExploreSelection = useCanvasStore((s) => s.toggleExploreSelection);
  const widgets = useCanvasStore((s) => s.widgets);
  const updateWidgetDisplayConfig = useCanvasStore((s) => s.updateWidgetDisplayConfig);
  useConnectionSchema();

  const map = (widget?.displayConfig.dslConfig as SlicerDslOptions | undefined) ?? NO_SETTINGS;

  // The slicer element in state, not in a ref alone: a ref being filled does not re-run an effect,
  // and this element appears late - the widget renders a hint, then a spinner, and only then the
  // slicer. An effect that read the ref on the first render found nothing and was never asked again,
  // which is how a slicer ended up listening to nothing (its clicks reached no canvas selection).
  const [slicerEl, setSlicerEl] = useState<HTMLElement | null>(null);
  const ready = useRbElementReady("rb-slicer");
  const [answer, setAnswer] = useState<{ result: QueryResult | null; loading: boolean; error: string | null }>(
    { result: null, loading: false, error: null });
  const rows = answer.result?.data ?? NO_ROWS;
  // The greys, with the picks they were read for (`pickParamsKey` below): greys read for other picks
  // are not shown.
  const [greysRead, setGreysRead] = useState<{
    picks: string;
    greys: { associated: string[]; excluded: string[] };
  } | null>(null);

  const field = map.field ?? "";
  const maxValues = map.maxValues ?? SLICER_MAX_VALUES;
  const table = widget?.dataSource?.visualQuery?.table ?? "";
  const tableSchema = widget?.dataSource?.visualQuery?.tableSchema;
  // The OTHER fields this table can be selected on - the other slicers' and the ones a
  // cross-filtering widget's clicks select - for the published value query below. Kept as one
  // string, not the array, so the effect runs again when a field is added or changes, and not on
  // every render, which a fresh array would do.
  const otherSlicerFieldsKey = widget
    ? selectableFieldsForTable(widgets, slicerTableKeyOf(widget))
        .filter((f) => f !== field)
        .join(",")
    : "";

  const pickField = async () => {
    if (!widget || !connectionId) return;
    const described = tableOf(useCanvasStore.getState(), widget.dataSource);
    if (!described) throw new Error("The columns of the table are not read yet. Try again in a moment.");
    const names = described.columns.filter((c) => classifyColumn(c, described) === "category-low").map((c) => c.columnName);
    const cardinality = names.length > 0 ? await probeCardinality(connectionId, asTableRef(table, tableSchema), names) : {};
    const picked = autoSlicerField(described, cardinality);
    if (!picked) throw new Error("No column of this table has few enough values to pick from. Choose one in the panel on the right.");
    const now = useCanvasStore.getState().widgets.find((w) => w.id === widgetId);
    if (now) updateWidgetDisplayConfig(widgetId, { ...now.displayConfig, dslConfig: { ...(now.displayConfig.dslConfig as SlicerDslOptions), field: picked } });
  };

  useEffect(() => {
    if (!connectionId || !field || !table) { setAnswer({ result: null, loading: false, error: null }); return; }
    setAnswer((a) => ({ ...a, loading: true, error: null }));
    // The query is `buildDistinctValuesSql`, a pure function of the table, the field, the cap and the vendor: ANSI SQL, with
    // the names quoted and the row cap written by the vendor layer.
    const dialect = dialectFor(getConnectionType(connectionId));
    const tableRef = asTableRef(table, tableSchema);
    const sql = buildDistinctValuesSql(tableRef, field, maxValues, dialect);
    // The same query, kept on the widget, is the one the published dashboard fetches this slicer's
    // value list with (`ScriptAssembler` writes a block for it). Without it the published slicer asked
    // its report for the widget's own rows and counted the values of whatever came back, which is the
    // first 500 rows of the table and not its values.
    //
    // The published one carries the other slicers' conditions as well, and the list here does not:
    // this one is every value, and the greys come from the published query run with the picks
    // (the effect below), the same way a published slicer reads them (`slicerNarrowingLines`).
    const published = buildDistinctValuesSql(
      tableRef,
      field,
      maxValues,
      dialect,
      slicerNarrowingLines(otherSlicerFieldsKey ? otherSlicerFieldsKey.split(",") : [], dialect),
    );
    const { widgets: now, updateWidgetDataSource } = useCanvasStore.getState();
    const ds = now.find((w) => w.id === widgetId)?.dataSource;
    if (ds && ds.slicerValuesSql !== published)
      asDerivedWrite(() => updateWidgetDataSource(widgetId, { ...ds, slicerValuesSql: published }));
    let isAsked = true;
    executeQuery(connectionId, sql)
      .then((result) => { if (isAsked) setAnswer({ result, loading: false, error: null }); })
      .catch((e) => { if (isAsked) setAnswer({ result: null, loading: false, error: e instanceof Error ? e.message : String(e) }); });
    return () => { isAsked = false; };
  }, [widgetId, connectionId, field, maxValues, table, tableSchema, otherSlicerFieldsKey]);

  // The greys: the value query narrowed by the other fields' picks, against the whole list. The
  // picks travel as the slicer parameters, and a field nothing is picked in is a line the server
  // does not apply (`SqlParameterLines.linesThatApply`). They are kept as one string, so the effect
  // runs again when a pick changes and not each time the canvas's widgets do.
  const pickParamsKey = JSON.stringify(slicerParamValues(widgets, exploreSelections));
  const pickedElsewhere = (otherSlicerFieldsKey ? otherSlicerFieldsKey.split(",") : [])
    .some((f) => selectedValuesOf(exploreSelections, f).length > 0);
  const greys = pickedElsewhere && greysRead?.picks === pickParamsKey ? greysRead.greys : null;
  useEffect(() => {
    if (!connectionId || !field || !table || !pickedElsewhere) return;
    const otherFields = otherSlicerFieldsKey.split(",");
    const dialect = dialectFor(getConnectionType(connectionId));
    const narrowed = buildDistinctValuesSql(
      asTableRef(table, tableSchema),
      field,
      maxValues,
      dialect,
      slicerNarrowingLines(otherFields, dialect),
    );
    const pickParams: Record<string, string> = JSON.parse(pickParamsKey);
    let current = true;
    executeQuery(connectionId, narrowed, pickParams)
      .then((res) => {
        if (current) {
          setGreysRead({
            picks: pickParamsKey,
            greys: slicerGreys(rows.map((r) => r[field]), res.data.map((r) => r[field])),
          });
        }
      })
      .catch((err) => console.warn("The slicer's narrowed values failed:", err));
    return () => { current = false; };
  }, [connectionId, field, maxValues, table, tableSchema, otherSlicerFieldsKey, pickedElsewhere, pickParamsKey, rows]);

  useEffect(() => {
    if (!slicerEl || !field) return;
    // `componentId`: which slicer this is, so its own ids tell it apart from a second slicer on the same canvas
    // (`slicerValue-<widget>-<value>`), the way a published dashboard gives the slicer its component id.
    Object.assign(slicerEl, {
      componentId: widgetId,
      field,
      label: map.label || field,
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
      if (detail?.field && detail?.value !== undefined) {
        toggleExploreSelection(detail.field, detail.value, detail.multiSelect !== false);
      }
    };
    slicerEl.addEventListener("slicerSelect", handler);
    return () => slicerEl.removeEventListener("slicerSelect", handler);
  }, [slicerEl, toggleExploreSelection]);

  if (!field && table) {
    return (
      <WidgetSuggestion title="What should people pick from?" button="Choose a column for me" buttonId={`btnAutoSlicerField-${widgetId}`} onAccept={pickField}>
        A slicer lists the values of one column of {table}. Choose it in the panel on the right.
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
