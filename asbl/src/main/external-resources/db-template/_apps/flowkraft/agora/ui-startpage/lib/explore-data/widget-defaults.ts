// Pure helpers for widget-type and display-config defaults.
//
// These compose smart-defaults/* primitives (pickWidget, rankChartSubtypes,
// autoPickMeasure, pickGaugeField, …) into the shape that both the
// canvas-store's one-shot auto-switch (setWidgetQueryResult) and the
// ConfigPanel palette onClick need.  Kept outside `smart-defaults/` because
// they touch DataSource / WidgetDisplayConfig / WidgetType — types owned by
// the canvas-store — and because they write shapes (config patches, type
// choices) that are consumed imperatively by store mutators, not just
// classifier-side.

import type { DataSource, TimeBucket, VisualQuery, WidgetDisplayConfig, WidgetType } from "@/lib/stores/canvas-store";
import type { ColumnSchema, QueryResult, TableSchema } from "./types";
import {
  autoSlicerField, autoPickMeasure, autoPivotLayout,
  pickGaugeField, pickProgressField, pickTrendFields,
  pickSankeyFields, pickDetailDefaults, pickMapDefaults, splitDimsAndMeasures,
  rankChartSubtypes, shapeFromResult, pickDefaultAxes, type CardinalityMap,
} from "./smart-defaults";
import { pickWidget, type PickShape } from "./smart-defaults/widget-picker";
import { pickColumnFormat } from "./type-formatters";
import { aggregateColumnName } from "./sql-builder";

/** Return only the raw ColumnSchema entries whose column names appear in
 *  `widget.shape.dims`.  Used by config panels (MapConfig, TrendConfig,
 *  SankeyConfig, …) to populate their "dimension" `<select>` dropdowns
 *  without re-running classification.  The shape is the single authority;
 *  this helper is pure lookup.  Falls back to the cols argument when shape
 *  is null (pre-query / pre-schema-fetch state). */
export function dimensionsOf(
  columns: ColumnSchema[] | null,
  shape: PickShape | null,
): ColumnSchema[] {
  const cols = columns ?? [];
  if (!shape) return cols;
  const names = new Set(shape.dims.map((d) => d.name));
  return cols.filter((c) => names.has(c.columnName));
}

/** Same as `dimensionsOf` but for the measures bucket. */
export function measuresOf(
  columns: ColumnSchema[] | null,
  shape: PickShape | null,
): ColumnSchema[] {
  const cols = columns ?? [];
  if (!shape) return cols;
  const names = new Set(shape.measures.map((m) => m.name));
  return cols.filter((c) => names.has(c.columnName));
}

/** Dims whose classified kind is "temporal" — the time-axis candidates
 *  for TrendConfig and any other panel that needs a date dropdown.  The
 *  `kind` flag is populated by `shapeFromResult` / `shapeFromColumns`
 *  using the same rules as `classifyColumn` + the computed-alias name
 *  fallback (order_month → temporal).  Consumers used to call
 *  `columns.filter(isTemporalLike)` locally, which ran the name tokenizer
 *  again per render — now they read the pre-classified flag. */
export function temporalDimensionsOf(
  columns: ColumnSchema[] | null,
  shape: PickShape | null,
): ColumnSchema[] {
  const cols = columns ?? [];
  if (!shape) return cols;
  const names = new Set(
    shape.dims.filter((d) => d.kind === "temporal").map((d) => d.name),
  );
  return cols.filter((c) => names.has(c.columnName));
}

/** Names of columns classified as temporal — the form `buildSql` consumes
 *  via `BuildSqlOptions.temporalColumns` to wrap LHS of SQLite filter
 *  comparisons with `date(sqliteDateNormalize(c))`. Returns an empty set
 *  when no shape exists yet (pre-query): the resulting no-op preserves
 *  pre-fix filter behavior on the cold path. */
export function temporalColumnNamesOf(
  shape: PickShape | null | undefined,
): ReadonlySet<string> {
  if (!shape) return new Set<string>();
  return new Set(
    shape.dims.filter((d) => d.kind === "temporal").map((d) => d.name),
  );
}

/** Synthesize the post-aggregation column list from a raw table schema +
 *  a visual query's summarize/groupBy.  For raw-table drops (no summarize,
 *  no groupBy) returns `baseCols` unchanged — the table's schema IS the
 *  result shape.  For aggregated queries, walks groupBy (keeping schema
 *  types — TIMESTAMP / BOOLEAN / etc.) + adds one synthetic DOUBLE column
 *  per summarize entry.
 *
 *  Used by ConfigPanel during visual-mode pre-query setup so the
 *  `widget.columns` / `widget.shape` written to the store always reflects
 *  WHAT WILL APPEAR IN THE RESULT, not the raw table.  Eliminates the need
 *  for every palette / config consumer to re-synthesize locally. */
export function synthesizePostAggColumns(
  baseCols: ColumnSchema[],
  visualQuery: VisualQuery | undefined,
): ColumnSchema[] {
  if (!visualQuery) return baseCols;
  const hasSummarize = (visualQuery.summarize?.length ?? 0) > 0;
  const hasGroupBy = (visualQuery.groupBy?.length ?? 0) > 0;
  if (!hasSummarize && !hasGroupBy) return baseCols;

  const result: ColumnSchema[] = [];
  for (const col of (visualQuery.groupBy ?? [])) {
    const schemaCol = baseCols.find((c) => c.columnName === col);
    if (schemaCol) result.push(schemaCol);
  }
  for (const s of (visualQuery.summarize ?? [])) {
    result.push({
      // The name the SQL builder writes it under: `count` for COUNT(*), `_pct` for a share,
      // `_running` for a running total - the result's own column, before the result is there.
      columnName: aggregateColumnName(visualQuery, s),
      typeName: "DOUBLE",
      isNullable: true,
    });
  }
  return result.length > 0 ? result : baseCols;
}

/** Infer column metadata from a single result row.
 *
 *  Used in non-visual modes (SQL/AI-SQL/Script) where we don't have source
 *  table schema.  Type inference is purely from the JS primitive (number →
 *  DOUBLE, boolean → BOOLEAN, else VARCHAR).  We do NOT try to detect
 *  date-shaped strings as TIMESTAMP — that would force narrow `isTemporal`
 *  (used by date formatters) to treat a string like "2024-01" as a real
 *  date, which it isn't.  Name-based temporal detection lives in
 *  `classifyColumn` / `isTemporalLike`; shape.dims[].kind already reports
 *  "temporal" for such columns without lying about the JDBC type. */
export function inferColumnsFromRow(row: Record<string, unknown>): ColumnSchema[] {
  return Object.entries(row).map(([name, value]) => ({
    columnName: name,
    typeName: typeof value === "number" ? "DOUBLE"
            : typeof value === "boolean" ? "BOOLEAN"
            : "VARCHAR",
    isNullable: true,
  }));
}

/** Compute the auto-pick displayConfig patch for a target widget type.
 *
 *  Shared by (a) the canvas-store's one-shot auto-switch on first query
 *  result and (b) ConfigPanel's palette onClick when a user picks a widget
 *  type explicitly.  Without this, switching to Number / Gauge / Progress /
 *  Trend / Sankey would leave the ConfigPanel's `<select>` empty even though
 *  the Widget has perfectly good render-time auto-pick logic — because the
 *  select reads `config.<field>` directly and render-time picks never write
 *  back to displayConfig.
 *
 *  Returns `null` when nothing needs to change (user already set the fields,
 *  or no suitable columns exist).  Each seeded field carries an
 *  `_auto_<field>` flag so future UX can show a "picked for you" badge and
 *  distinguish auto-picked vs. user-picked values. */
/** Which DSL a widget's stored `dslConfig` Map is, told by keys only that DSL has: since ec18bdf3 a
 *  chart, a table and a pivot all have `options`, and a pivot has a `type` too. A pivot has its rows,
 *  cols or values lists; a chart has a type or data and is no pivot; a table has columns, or options
 *  with no type and no data. */
function isPivotMap(m: Record<string, unknown>): boolean {
  return Array.isArray(m.rows) || Array.isArray(m.cols) || Array.isArray(m.values);
}
function isChartMap(m: Record<string, unknown>): boolean {
  return !isPivotMap(m) && !Array.isArray(m.columns) && (m.type !== undefined || m.data !== undefined);
}
function isTabulatorMap(m: Record<string, unknown>): boolean {
  if (isPivotMap(m)) return false;
  if (Array.isArray(m.columns)) return true;
  return typeof m.options === "object" && m.options !== null && m.type === undefined && m.data === undefined;
}

export function seedDisplayConfigForType(
  type: WidgetType,
  currentConfig: WidgetDisplayConfig,
  columns: ColumnSchema[],
  hints: { cardinality: CardinalityMap; extractions: Set<string> },
  shape?: PickShape | null,
): WidgetDisplayConfig | null {
  const next: WidgetDisplayConfig = { ...currentConfig };
  let changed = false;

  const seed = (key: string, value: unknown) => {
    if (value === undefined || value === null || value === "") return;
    if (currentConfig[key]) return;   // respect any value the user already set
    next[key] = value;
    next[`_auto_${key}`] = true;
    changed = true;
  };

  switch (type) {
    case "chart": {
      // Seed into the canonical DSL Map at displayConfig.dslConfig (Principle 4).
      const { dims, measures } = shape
        ? {
            dims: columns.filter((c) => shape.dims.some((d) => d.name === c.columnName)),
            measures: columns.filter((c) => shape.measures.some((m) => m.name === c.columnName)),
          }
        : splitDimsAndMeasures(columns);
      const existing = (currentConfig.dslConfig ?? {}) as Record<string, unknown>;
      // A table's or a pivot's Map (the widget was one before) is left behind, options and all.
      const chartMap: Record<string, unknown> = isChartMap(existing) ? existing : {};
      const existingData = (chartMap.data ?? {}) as { labelField?: string; seriesField?: string; datasets?: { field: string; label?: string }[] };
      // Carry forward only chart-canonical keys (type / data / options) from
      // any existing dslConfig. A blanket `{ ...existing }` would leak fields
      // from a prior widget-type era — e.g. tabulator's `layout`/`autoColumns`
      // or pivot's `rows`/`cols`/`values` — into the chart DSL output. Aligns
      // chart with how pivot/tabulator/slicer cases below already behave
      // (wholesale-replace) per DSLPrinciplesReadme Principle 4.
      const dslPatch: Record<string, unknown> = {};
      if (chartMap.type !== undefined) dslPatch.type = chartMap.type;
      if (chartMap.data !== undefined) dslPatch.data = chartMap.data;
      if (chartMap.options !== undefined) dslPatch.options = chartMap.options;
      let dslChanged = false;
      if (!chartMap.type) {
        const subtype = rankChartSubtypes(dims, measures, {
          cardinality: hints.cardinality,
          extractions: hints.extractions,
        })[0];
        if (subtype) {
          dslPatch.type = subtype;
          dslChanged = true;
        }
      }
      const hasLabelField = typeof existingData.labelField === "string" && existingData.labelField;
      const hasDatasets = Array.isArray(existingData.datasets) && existingData.datasets.length > 0;
      if (!hasLabelField && !hasDatasets) {
        const chartType = (dslPatch.type ?? chartMap.type ?? "bar") as string;
        const axes = pickDefaultAxes(dims, measures, chartType);
        const newData: { labelField?: string; seriesField?: string; datasets?: { field: string; label?: string }[] } = { ...existingData };
        if (axes.xFields.length > 0) {
          newData.labelField = axes.xFields[0];
          if (axes.xFields.length > 1) newData.seriesField = axes.xFields[1];
          dslChanged = true;
        }
        if (axes.yFields.length > 0) {
          newData.datasets = axes.yFields.map((f) => ({ field: f, label: f }));
          dslChanged = true;
        }
        if (dslChanged) dslPatch.data = newData;
      }
      const leftBehind = chartMap !== existing && Object.keys(existing).length > 0;
      if (dslChanged || leftBehind) {
        next.dslConfig = dslPatch;
        changed = true;
      }
      break;
    }
    case "value": {
      const col = autoPickMeasure(columns);
      seed("field", col?.columnName);
      if (col) {
        const spec = pickColumnFormat(col);
        seed("format", spec.kind === "currency" ? "currency" : "number");
      }
      break;
    }
    case "gauge": {
      const { field } = pickGaugeField(columns);
      seed("field", field);
      break;
    }
    case "progress": {
      const { field } = pickProgressField(columns);
      seed("field", field);
      break;
    }
    case "trend": {
      const picks = pickTrendFields(columns);
      seed("dateField", picks.dateField);
      seed("field", picks.valueField);
      break;
    }
    case "sankey": {
      const picks = pickSankeyFields(columns, { cardinality: hints.cardinality });
      seed("sourceField", picks.sourceField);
      seed("targetField", picks.targetField);
      seed("field", picks.valueField);
      break;
    }
    case "detail": {
      if (!currentConfig.hiddenColumns) {
        const { hiddenColumns } = pickDetailDefaults(columns);
        if (hiddenColumns.length > 0) {
          next.hiddenColumns = hiddenColumns;
          next._auto_hiddenColumns = true;
          changed = true;
        }
      }
      break;
    }
    case "map": {
      // Geo seed — mirrors the reference defaultDisplay() for country/state +
      // measure: state → us_states region, country → world_countries region,
      // lat+lon pair → pin. Without this, palette-click → map left mapType
      // unset and MapConfig's `btnMapType-region` was never aria-pressed.
      const picks = pickMapDefaults(columns);
      seed("mapType",   picks.mapType);
      seed("region",    picks.region);
      seed("regionField",    picks.dimension);
      seed("latitudeField",  picks.latField);
      seed("longitudeField", picks.lonField);
      seed("field",          picks.metric);
      break;
    }
    case "pivot": {
      // Seed canonical pivot DSL Map at displayConfig.dslConfig (Principle 4
      // in DSLPrinciplesReadme). Required because the chart case writes
      // `dslConfig = { type, data: { labelField, datasets, seriesField } }`
      // before the user may switch the widget to a pivot via the Visualize-as
      // palette; without a pivot-shape seed here, that stale chart-shape
      // survives into publish and the strict pivot parser crashes with
      // MissingMethodException on `.type('bar')` inside `pivotTable(...)`.
      const existing = (currentConfig.dslConfig ?? {}) as Record<string, unknown>;
      const hasCanonicalPivot =
        Array.isArray(existing.rows) || Array.isArray(existing.cols) || Array.isArray(existing.values);
      if (!hasCanonicalPivot) {
        const stubTable: TableSchema = {
          tableName: "",
          tableType: "TABLE",
          columns,
          primaryKeyColumns: [],
        };
        const layout = autoPivotLayout(stubTable, hints.cardinality);
        // Wholesale replace — any prior chart-shape `dslConfig` (`type`,
        // `data`) is illegal in the pivot DSL surface and must not be
        // preserved across a type switch.
        next.dslConfig = {
          rows: layout.rows,
          cols: layout.cols,
          values: layout.values,
          aggregation: layout.aggregation,
          type: "table",
        };
        changed = true;
      }
      break;
    }
    case "tabulator": {
      // Seed canonical tabulator DSL Map at displayConfig.dslConfig (Principle 4
      // in DSLPrinciplesReadme). Same root cause as the pivot case above: the
      // chart case writes a chart-shape `dslConfig` that survives a switch to
      // tabulator via the Visualize-as palette; the publisher then emits
      // `tabulator('id') { type 'bar'; data { ... } }`
      // and the tabulator parser rejects the alien `type`/`data` keywords.
      // Mirrors the Java emitter's empty fallback in DashboardFileGenerator.java:
      // `options { layout 'fitColumns'; autoColumns true }`.
      const existing = (currentConfig.dslConfig ?? {}) as Record<string, unknown>;
      // A chart's Map has options too (ec18bdf3): only a table's own Map is kept.
      const hasCanonicalTabulator = isTabulatorMap(existing);
      if (!hasCanonicalTabulator) {
        next.dslConfig = {
          options: { layout: "fitColumns", autoColumns: true },
        };
        changed = true;
      }
      break;
    }
    case "slicer": {
      // Seed canonical slicer DSL Map at displayConfig.dslConfig (Principle 4).
      // Same drift class as pivot/tabulator. The strict slicer parser
      // (no methodMissing) would crash on `type 'bar'`; the publisher pre-empts
      // that by emitting `// slicer('id') — no field configured` whenever
      // dslConfig lacks a `field` — so the filter SILENTLY VANISHES from the
      // published dashboard. Seed a sensible field via the existing
      // autoSlicerField helper.
      const existing = (currentConfig.dslConfig ?? {}) as Record<string, unknown>;
      const hasCanonicalField = typeof existing.field === "string" && (existing.field as string).length > 0;
      if (!hasCanonicalField) {
        const stubTable: TableSchema = {
          tableName: "",
          tableType: "TABLE",
          columns,
          primaryKeyColumns: [],
        };
        const field = autoSlicerField(stubTable, hints.cardinality);
        if (field) {
          // Wholesale replace — chart-shape `type`/`data` are illegal in the
          // slicer DSL surface and must not be preserved across a type
          // switch.
          next.dslConfig = {
            field,
            label: field,
            sort: "asc",
            maxValues: 500,
            showSearch: true,
            control: "multiselect",
          };
          changed = true;
        }
      }
      break;
    }
    // text / divider / iframe —
    // no deterministic "first column to pre-select" default worth writing.
  }
  return changed ? next : null;
}

/** Compute the classified shape + raw columns from a query result.
 *
 *  This is the ONE authoritative place that translates a raw QueryResult into
 *  the `{ columns, shape }` pair that every downstream consumer needs.
 *  Called by the store mutator `setWidgetQueryResult` to write both fields
 *  onto the widget record atomically.  After this refactor, no consumer
 *  (ConfigPanel, MapConfig, TrendConfig, widget-sensibility, palette, widget
 *  renderers) re-runs classification locally — they read `widget.columns`
 *  and `widget.shape` from the store.
 *
 *  Returns `null` for empty result sets so callers can distinguish "we ran
 *  the query and got no data" from "we have data but it's un-classifiable". */
export function computeWidgetShape(
  result: QueryResult,
  dataSource: DataSource | null,
): { columns: ColumnSchema[]; shape: PickShape } | null {
  if (!result.data || result.data.length === 0) return null;
  const columns = inferColumnsFromRow(result.data[0]);
  const { dims: dimCols, measures: measureCols } = splitDimsAndMeasures(columns);
  const allNames = columns.map((c) => c.columnName);
  const vq = dataSource?.mode === "visual" ? dataSource.visualQuery : undefined;
  // Visual query has the authoritative GROUP BY list — use it instead of type-inferred dims.
  // inferColumnsFromRow assigns typeName="DOUBLE" to all numeric JS values, so
  // splitDimsAndMeasures cannot distinguish a GROUP BY TINYINT from an aggregated DOUBLE.
  const dimNames = vq?.groupBy?.length ? vq.groupBy : dimCols.map((c) => c.columnName);
  const measureNames = measureCols.map((c) => c.columnName);
  // A cube's time dimension truncated to a granularity is a time axis, as a Visual query's time
  // bucket is, though its dates arrive as text like any other JSON date. Cube granularities are
  // the Visual tab's truncations (day, week, month, quarter, year: CubeSqlDialect.GRANULARITIES).
  const buckets = vq?.kind === "cube"
    ? vq.cubeSelection?.granularities as Record<string, TimeBucket> | undefined
    : vq?.groupByBuckets;
  // shapeFromResult honors temporal-extraction buckets (day-of-week etc.) and
  // cross-references the schema for semantic hints — see display.ts.
  const shape = shapeFromResult(
    allNames,
    dimNames,
    buckets,
    measureNames,
    null,
    undefined,
    columns,
  );
  return { columns, shape };
}

/** Derive the best-fit widget type + default displayConfig given a
 *  precomputed shape.  Mirrors the reference `defaultDisplay()`: returns both
 *  the type and the per-rule displayConfig (e.g. Rule 4 returns
 *  `{ mapType: "region", region: "world_countries" }` for country+measure).
 *
 *  Accepts a `PickShape` directly rather than rebuilding it — the store
 *  mutator calls `computeWidgetShape` once and shares the result with this
 *  function, so no double classification. */
export function resolveAutoWidget(
  shape: PickShape,
  rowCount: number | undefined,
  isAggregated: boolean | undefined,
): { type: WidgetType; displayConfig?: Record<string, unknown> } {
  const pick = pickWidget(shape, { rowCount, isAggregated });
  return { type: pick.best, displayConfig: pick.displayConfig };
}
