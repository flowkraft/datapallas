"use client";

import { useEffect, useState } from "react";
import { useCanvasStore } from "@/lib/stores/canvas-store";
import { executeQuery, fetchSchema, getConnectionType } from "@/lib/explore-data/rb-api";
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
import { asTableRef, findTable } from "@/lib/explore-data/table-ref";
import { autoSlicerField, probeCardinality, classifyColumn } from "@/lib/explore-data/smart-defaults";
import { useRbElementReady } from "./useRbElementReady";
import { useDslConfig } from "@/lib/hooks/use-dsl-config";
import type { SlicerDslOptions } from "@/lib/explore-data/dsl-sync/slicer-mapping";
import { IconSparkles as Sparkles } from "@/components/shared/Icons";

/**
 * ============================================================================
 * 📖 LLM / AI ASSISTANTS — READ FIRST
 *
 *   bkend/server/src/main/java/com/flowkraft/reporting/dsl/common/
 *     DSLPrinciplesReadme.java
 *
 * Especially Principle 4: this widget renders FROM the DSL Map produced by
 * useDslConfig (the canonical configuration). Same Map flows to <rb-slicer>
 * here AND to the published page after DSL→parse round-trip.
 * ============================================================================
 */

/** How many distinct values the slicer lists. A slicer is a picker, not a report:
 *  past a thousand values the user types instead of scrolling. */
const DISTINCT_VALUES_LIMIT = 1000;

interface SlicerWidgetProps {
  widgetId: string;
}

export function SlicerWidget({ widgetId }: SlicerWidgetProps) {
  const widget = useCanvasStore((s) => s.widgets.find((w) => w.id === widgetId));
  const connectionId = useCanvasStore((s) => s.connectionId);
  const exploreSelections = useCanvasStore((s) => s.exploreSelections);
  const toggleExploreSelection = useCanvasStore((s) => s.toggleExploreSelection);
  const widgets = useCanvasStore((s) => s.widgets);
  const updateWidgetDataSource = useCanvasStore((s) => s.updateWidgetDataSource);

  const { config: dslMap, updateConfig } = useDslConfig(widgetId, "slicer");

  // The slicer element in state, not in a ref alone: a ref being filled does not re-run an effect,
  // and this element appears late - the widget renders a hint, then a spinner, and only then the
  // slicer. An effect that read the ref on the first render found nothing and was never asked again,
  // which is how a slicer ended up listening to nothing (its clicks reached no canvas selection).
  const [slicerEl, setSlicerEl] = useState<HTMLElement | null>(null);
  const ready = useRbElementReady("rb-slicer");
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  // The greys, with the picks they were read for (`pickParamsKey` below): greys read for other picks
  // are not shown.
  const [greysRead, setGreysRead] = useState<{
    picks: string;
    greys: { associated: string[]; excluded: string[] };
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [autoBusy, setAutoBusy] = useState(false);
  const [autoErr, setAutoErr] = useState<string | null>(null);

  const field = (dslMap.field as string | undefined) ?? "";
  const table = (widget?.dataSource?.visualQuery?.table as string) || "";
  const tableSchema = widget?.dataSource?.visualQuery?.tableSchema;
  const tableRef = asTableRef(table, tableSchema);
  // The OTHER fields this table can be selected on - the other slicers' and the ones a
  // cross-filtering widget's clicks select - for the published value query below. Kept as one
  // string, not the array, so the effect runs again when a field is added or changes, and not on
  // every render, which a fresh array would do.
  const otherSlicerFieldsKey = widget
    ? selectableFieldsForTable(widgets, slicerTableKeyOf(widget))
        .filter((f) => f !== field)
        .join(",")
    : "";

  const handleAutoPickField = async () => {
    if (!widget || !connectionId || !table) return;
    setAutoBusy(true);
    setAutoErr(null);
    try {
      const schema = await fetchSchema(connectionId);
      const tbl = findTable(schema, tableRef);
      if (!tbl) {
        setAutoErr(`Table ${table} not found.`);
        return;
      }
      const stringCols = tbl.columns
        .filter((c) => classifyColumn(c, tbl) === "category-low")
        .map((c) => c.columnName);
      const cardinality = stringCols.length > 0 ? await probeCardinality(connectionId, tableRef, stringCols) : {};
      const picked = autoSlicerField(tbl, cardinality);
      if (!picked) {
        setAutoErr("No suitable filter field found in this table.");
        return;
      }
      updateConfig({ ...dslMap, field: picked } as SlicerDslOptions);
    } catch (e) {
      setAutoErr(e instanceof Error ? e.message : "Auto-pick failed");
    } finally {
      setAutoBusy(false);
    }
  };

  useEffect(() => {
    if (!connectionId || !field || !table) { setRows([]); return; }
    setLoading(true);
    // The query is `buildDistinctValuesSql`, a pure function of the table, the
    // field, the cap and the vendor: ANSI SQL, with the names quoted and the row
    // cap written by the vendor layer. The cap used to be a literal `LIMIT
    // 1000`, which SQL Server, Oracle and Db2 reject outright — the slicer's value
    // list came back empty on all three.
    const dialect = dialectFor(getConnectionType(connectionId));
    const sql = buildDistinctValuesSql(tableRef, field, DISTINCT_VALUES_LIMIT, dialect);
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
      DISTINCT_VALUES_LIMIT,
      dialect,
      slicerNarrowingLines(otherSlicerFieldsKey ? otherSlicerFieldsKey.split(",") : [], dialect),
    );
    const ds = widget?.dataSource;
    if (ds && ds.slicerValuesSql !== published)
      updateWidgetDataSource(widgetId, { ...ds, slicerValuesSql: published });
    executeQuery(connectionId, sql)
      .then((res) => setRows(res.data))
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectionId, field, table, tableSchema, otherSlicerFieldsKey]);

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
      DISTINCT_VALUES_LIMIT,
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
  }, [connectionId, field, table, tableSchema, otherSlicerFieldsKey, pickedElsewhere, pickParamsKey, rows]);

  useEffect(() => {
    if (!slicerEl || !field) return;

    const selectedSet = exploreSelections.filter((s) => s.field === field).map((s) => s.value);

    // Sort pick: explicit dslMap.sort wins; else infer from value type.
    const configSort = dslMap.sort as string | undefined;
    let pickedSort: "asc" | "count_desc" | "desc" | "none" = "asc";
    if (configSort === "asc" || configSort === "desc" || configSort === "count_desc" || configSort === "none") {
      pickedSort = configSort;
    } else {
      const sample = rows.find((r) => r[field] !== null && r[field] !== undefined && r[field] !== "")?.[field];
      const looksNumeric =
        typeof sample === "number" ||
        (typeof sample === "string" && sample !== "" && !isNaN(Number(sample)));
      pickedSort = looksNumeric ? "count_desc" : "asc";
    }

    const el = slicerEl as HTMLElement & {
      data?: unknown;
      componentId?: string;
      field?: string;
      label?: string;
      sort?: string;
      maxValues?: number;
      showSearch?: boolean | "auto";
      showCount?: boolean;
      control?: "multiselect" | "select";
      height?: string;
      selectedValues?: string[];
      associatedValues?: string[] | null;
      excludedValues?: string[] | null;
    };

    const cfgLabel       = (dslMap.label as string | undefined) ?? "";
    const cfgControl     = ((dslMap.control as string | undefined) === "select"
                            ? "select" : "multiselect") as "multiselect" | "select";
    const cfgShowSearchRaw = dslMap.showSearch;  // boolean | undefined
    const cfgShowCount   = (dslMap.showCount as boolean | undefined) ?? false;
    const cfgMaxValues   = (dslMap.maxValues as number | undefined) ?? 1000;
    const cfgHeight      = (dslMap.height as string | undefined) ?? "auto";

    const searchProp: boolean | "auto" =
      cfgShowSearchRaw === true ? true
      : cfgShowSearchRaw === false ? false
      : "auto";

    // Which slicer this is, so its own ids tell it apart from a second slicer on the same canvas
    // (`slicerValue-<widget>-<value>`): the widget's id, the way a published dashboard gives the slicer
    // its component id.
    el.componentId = widgetId;
    el.field = field;
    el.label = cfgLabel || field;
    el.sort = pickedSort;
    el.maxValues = cfgMaxValues;
    el.showSearch = searchProp;
    el.showCount = cfgShowCount;
    el.control = cfgControl;
    el.height = cfgHeight;
    el.data = rows;
    el.selectedValues = selectedSet;
    el.associatedValues = greys ? greys.associated : null;
    el.excludedValues = greys ? greys.excluded : null;
  }, [slicerEl, rows, field, exploreSelections, greys, dslMap]);

  useEffect(() => {
    if (!slicerEl) return;
    const el = slicerEl;

    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail as { field: string; value: string; multiSelect?: boolean };
      if (detail?.field && detail?.value !== undefined) {
        toggleExploreSelection(detail.field, detail.value, detail.multiSelect !== false);
      }
    };

    el.addEventListener("slicerSelect", handler);
    return () => el.removeEventListener("slicerSelect", handler);
  }, [slicerEl, toggleExploreSelection]);

  if (!field) {
    if (!table) {
      return (
        <div className="flex items-center justify-center h-full text-xs text-base-content/60 p-2 text-center">
          Pick a table in the Data tab, then choose a field to filter by.
        </div>
      );
    }
    return (
      <div className="h-full flex items-center justify-center p-3">
        <div className="text-center max-w-xs">
          <div className="w-9 h-9 mx-auto mb-2 rounded-full bg-primary/10 flex items-center justify-center">
            <Sparkles className="w-4 h-4 text-primary" />
          </div>
          <p className="text-xs font-medium text-base-content mb-1">Pick a field to filter by</p>
          <p className="text-[11px] text-base-content/60 mb-2">
            We&apos;ll auto-pick a low-cardinality column from {table}.
          </p>
          <button
            type="button"
            onClick={handleAutoPickField}
            disabled={autoBusy}
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-primary text-primary-content text-[11px] font-medium hover:bg-primary/90 disabled:opacity-60"
          >
            {autoBusy
              ? <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-3 h-3 animate-spin"><path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99" /></svg>
              : <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-3 h-3"><path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09ZM18.259 8.715 18 9.75l-.259-1.035a3.375 3.375 0 0 0-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 0 1 2.455 2.456ZM16.5 20.25l-.259 1.035a3.375 3.375 0 0 1-2.455 2.456L12.75 24l1.036-.259a3.375 3.375 0 0 0 2.455-2.456l.259-1.035Z" /></svg>
            }
            {autoBusy ? "Analyzing…" : "Auto-pick field"}
          </button>
          {autoErr && <p className="mt-1.5 text-[10px] text-error">{autoErr}</p>}
        </div>
      </div>
    );
  }
  if (loading) return <div id={`widgetLoading-${widgetId}`} className="flex items-center justify-center h-full"><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-4 h-4 animate-spin text-base-content/60"><path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99" /></svg></div>;
  if (!ready) return <div className="flex items-center justify-center h-full text-xs text-base-content/60">Loading components...</div>;

  return (
    // @ts-expect-error - Web component custom element
    <rb-slicer ref={setSlicerEl} id={`widgetViz-${widgetId}`} style={{ display: "block", width: "100%", height: "100%" }} />
  );
}
