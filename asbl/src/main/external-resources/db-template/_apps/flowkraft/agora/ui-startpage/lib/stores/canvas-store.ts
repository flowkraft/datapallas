import { create } from "zustand";
import type { ColumnSchema, QueryResult, SchemaInfo, TableSchema } from "@/lib/explore-data/types";
import { findTable, refForQuery } from "@/lib/explore-data/table-ref";
import type { ComputedColumn } from "@/lib/explore-data/computed-columns";
import type { AggregateCondition, AggregateWhere } from "@/lib/explore-data/aggregations";
import type { FilterMatch } from "@/lib/explore-data/filter-operators";
import type { DataShape } from "@/lib/explore-data/widget-data";
import { visualQueryOf } from "@/lib/explore-data/widget-data";
import { asked, forgetFormer, pickedType, setByPerson, settled, WIDGET_SIZES, TYPE_FROM_DATA } from "@/lib/explore-data/widget-record";
import { currencyInUse } from "@/lib/explore-data/widget-settings";
import { clearWidgetExecCache, forgetWidgetExec } from "@/lib/explore-data/widget-exec-cache";
import { queryTookMs } from "@/lib/explore-data/canvas-door";

// --- Types ---

export type WidgetType =
  | "chart" | "tabulator" | "pivot" | "value" | "map"
  | "sankey" | "gauge" | "trend" | "progress" | "detail"
  | "text" | "divider" | "iframe" | "slicer";

export type DataSourceMode = "visual" | "ai-sql" | "sql" | "script";

/** Temporal group-by bucket.
 *
 *  Truncation family (keeps temporal ordering — timeline):
 *    day | week | month | quarter | year
 *
 *  Extraction family (produces discrete categories — e.g. 0-6 for day-of-week):
 *    day-of-week | hour-of-day | month-of-year | quarter-of-year
 *
 *  The two families render differently — extraction dims are categorical
 *  (bar), truncation dims are a timeline (line). The `isTemporalExtraction()`
 *  helper in smart-defaults tells them apart. */
export type TimeBucket =
  | "day" | "week" | "month" | "quarter" | "year"
  | "day-of-week" | "hour-of-day" | "month-of-year" | "quarter-of-year";

/** Numeric group-by bucket — binning width in column units.
 *  `numBins` captures the user's intent (Auto / 10 / 25 / 100); `width` is
 *  the pre-computed width at pick time (from `nicerBinWidth()` over the
 *  column's probed range). The SQL builder re-derives a tighter width from
 *  active filter bounds when `numBins` is set and a matching filter exists
 *  — bin boundaries follow the visible range, not the full column span. */
export interface NumericBucket {
  width: number;
  numBins?: number;
}

/** What a person ticked in a cube's field tree, in the structured query's own words.
 *
 *  It is what `<rb-cube-renderer>` reports through `selectionChanged` and what it takes back
 *  through `applySelection`, so reopening a widget restores the very ticks, grains and filter
 *  chips it was saved with. The same shape is sent to `/sql` for the frozen SQL, and,
 *  for a widget with `showInDashboard`, written into the published `-cube-widgets.json` as the
 *  selection the dashboard opens with. A dimension carries its grain in its own name
 *  (`OrderDate.month`); `granularities` says the same thing the way the backend's map form does.
 */
/** A dashboard parameter, bound to a member of the cube by the author (R1).
 *
 *  A cube declares no parameters: the dashboard declares them once, in its
 *  `{reportId}-report-parameters-spec.groovy`, and the name is the whole link. What the author
 *  says here is which member the dashboard's `country` narrows, and how - the cube counterpart of
 *  the Filter step's bind chip. It is kept beside the ticks rather than written into them, so the
 *  question the tree asks and the dashboard's own filter stay two separate things: the first is
 *  the author's, the second is the viewer's, and only the export puts them together.
 */
export interface CubeParamBinding {
  /** The dashboard parameter's id, as its spec declares it: `country`. */
  param: string;
  /** The parameter holding the upper end, when the operator is `between` (F8's two boxes). */
  paramTo?: string;
  /** The cube member it narrows: a dimension, or a measure - which is a HAVING. */
  member: string;
  /** How, as the Filter step's chip names it (`in`, `equals`, …). Absent means `in`. */
  operator?: string;
}

export interface CubeSelection {
  dimensions: string[];
  measures: string[];
  segments: string[];
  filters: { member: string; operator: string; values: string[] }[];
  granularities: Record<string, string>;
  order: { member: string; dir: string }[];
  limit: number | null;
  /** The dashboard parameters the author bound to members of this cube (R1). Absent on every
   *  canvas saved before this existed, which therefore generates the SQL it did. */
  paramBindings?: CubeParamBinding[];
}

export interface VisualQuery {
  // Discriminator: "table" (default, backward-compatible) drives the existing
  // SQL builder. "cube" routes the widget to <rb-cube-renderer> instead.
  kind?: "table" | "cube";
  // For kind === "cube" — the cube id from /api/cubes
  cubeId?: string;
  /** The cube inside that file, when it holds several. Absent means the unnamed one. */
  cubeName?: string;
  table: string;
  // The schema `table` lives in — set by the schema browser ONLY when that
  // schema differs from the connection's default one (`SchemaInfo.defaultSchema`).
  // A table in `main`, `public` or `dbo` leaves it unset, so its SQL, its probe
  // cache key and its `btnTable-…` element id are exactly what they were before
  // Agora could see schemas at all, and every canvas saved until now still
  // resolves and still generates the same SQL. See `table-ref.ts`.
  tableSchema?: string;
  // Named columns the query computes for itself - one arithmetic step over two
  // operands, each a numeric column or a number (`computed-columns.ts`). Their
  // names are usable in Filter, Summarize and Sort like a column's, because the
  // SQL builder resolves a name to its expression everywhere. Absent on every
  // canvas saved before this existed, which therefore generates the SQL it did.
  computed?: ComputedColumn[];
  // Whether a row has to pass every filter (`all`, the default and what every
  // canvas saved before this existed means) or any one of them (`any`, joined
  // with OR - `filter-operators.ts`).
  filterMatch?: FilterMatch;
  // A filter row may compare its column with another column (`valueColumn`, #10), and may be
  // joined to the row above it by OR (`join: "or"`, #10): such rows make one bracketed OR
  // group, and the groups are AND-ed. Both absent on every canvas saved before them.
  // A row may also be switched on or off by a dashboard checkbox (`switchParam`, a Boolean
  // filter's id, and `switchOn`: the row applies while it is "on", or while it is "off"; #12).
  filters: {
    column: string; operator: string; value: string; valueTo?: string; valueColumn?: string; join?: "and" | "or";
    switchParam?: string; switchOn?: "on" | "off";
  }[];
  // An aggregate may carry a condition (`having`): the rows it keeps are the
  // groups whose aggregate passes it ("customers with more than 5 orders"),
  // which is what a WHERE cannot say. Absent on every canvas saved before this
  // existed, which therefore generates the SQL it did.
  // `share` reads an aggregate as the % of the whole result (F9); absent means
  // the plain aggregate, which is what every canvas saved before means.
  // `where` counts or sums only the rows that pass one filter row of its own
  // ("Count where", "Sum where"): the aggregate's value is CASE WHEN <condition>,
  // so plain and conditional aggregates sit side by side in one grouped query.
  // Absent on every canvas saved before this existed.
  summarize: {
    aggregation: string; field: string; having?: AggregateCondition;
    share?: boolean; runningTotal?: boolean; where?: AggregateWhere;
    /** Read as its change from the bucket before, or as its rank (#11). */
    quickCalc?: "change" | "rank" | "moving";
  }[];
  groupBy: string[];
  // Optional per-column time bucket. When set and the column is in `groupBy`,
  // the SQL builder replaces the raw column with a date-truncated/extracted
  // expression in both SELECT and GROUP BY. Columns without an entry group by
  // raw value.
  groupByBuckets?: Record<string, TimeBucket>;
  // Optional per-column numeric bin width. Same wiring as groupByBuckets but
  // for numeric columns — the SQL builder emits FLOOR(col/width)*width.
  groupByNumericBuckets?: Record<string, NumericBucket>;
  sort: { column: string; direction: "ASC" | "DESC" }[];
  /** The limit bound to a dashboard filter (#12): its id, e.g. `topN` for a "How many" select.
   *  While set, the SQL limits to `${topN}` and `limit` waits for it to be unbound. */
  limitParam?: string;
  /** How many rows at most, when a person says so (0: all). Else the question says it (`rowLimitOf`). */
  limit?: number;
  // For kind === "cube" — the cube's own selection, kept beside the table query's steps because
  // a cube widget has no columns, filters or sort of its own: the field tree holds all of it.
  // Absent on every canvas saved before this existed, which therefore reopens with an empty tree
  // exactly as it did.
  cubeSelection?: CubeSelection;
  // Show In Dashboard: unchecked (or absent, which is every canvas saved until now) freezes the
  // cube's SQL into the published dashboard, as before; checked publishes the cube itself, so a
  // viewer picks fields and filters in the dashboard and sees whatever the cube says that day.
  showInDashboard?: boolean;
  // Which of the cube's stories a live tile offers beside its field tree. Absent (every canvas
  // saved until now) offers none; `true` offers every story the cube's hints file holds; a list of
  // hint ids offers exactly those, in that order - which is how one dashboard about one country
  // offers the five stories that mean something there rather than all of the cube's. It travels
  // into the published `-cube-widgets.json` under the same one key, `showHints`.
  showHints?: boolean | string[];
}

export interface DataSource {
  mode: DataSourceMode;
  visualQuery?: VisualQuery;
  sql?: string;
  script?: string;
  generatedSql?: string;
  /** The SQL this widget runs while a slicer of its canvas reaches it: its own query with one
   *  `IN (${__slicer_<field>})` condition per slicer field, written by the canvas and run by the canvas
   *  (`useWidgetData`) and by the published dashboard (`ScriptAssembler.resolveSql` prefers it), so
   *  both filter identically. Absent on every canvas with no slicer - which is every canvas saved
   *  before this existed - and taken away again when the last slicer goes. */
  slicerSql?: string;
  /** A slicer's own value list, as SQL: the vendor-safe distinct query the canvas runs for the
   *  slicer (`buildDistinctValuesSql`), kept so the published page fetches the slicer's values with the
   *  very same query. Only a slicer widget has it, and `slicerSql` above is the other thing - the
   *  SQL a FILTERED widget runs - so the two never share a field: one effect wrote the value list
   *  into `slicerSql` while another took it away again, and the two kept each other busy. */
  slicerValuesSql?: string;
  /** The rows behind one bar or one table row of a Visual-tab widget (#21): its query without the
   *  aggregation, with one `= ${__drill_<column>}` per group column (`drill-rows.ts`). Kept so the
   *  published dashboard opens the very rows the canvas does. Absent on a widget that cannot be
   *  drilled, which is every widget saved before this existed. */
  rowsSql?: string;
  /** The group columns `rowsSql` takes a clicked value of, in the order the query groups by them. */
  rowsFields?: string[];
  executeVersion?: number;
  scriptExecuteVersion?: number;
}

export interface WidgetDisplayConfig {
  [key: string]: unknown;
}

export interface Widget {
  id: string;
  type: WidgetType;
  gridPosition: { x: number; y: number; w: number; h: number };
  dataSource: DataSource | null;
  displayConfig: WidgetDisplayConfig;
  /** The columns of the widget's data, written with `shape` when its table is known and when its rows arrive
   *  (`widget-data.ts`). The one place everybody reads them from. null while nothing is known of the data. */
  columns: ColumnSchema[] | null;
  /** Which of the columns name things and which are numbers. null when columns is null. */
  shape: DataShape | null;
}

/** Runtime cache of the latest QueryResult for each widget. Populated by
 *  useWidgetData after it executes the widget's query; read by ConfigPanel
 *  (column inference, palette/widget-type ranking) and by QueryBuilder
 *  (row-count status). Keeps the backend hit to one call per Run instead
 *  of every consumer fetching independently. Not serialized — transient
 *  per-session state, cleared on canvas load/reset. */
export interface WidgetQueryResult {
  result: QueryResult | null;
  error: string | null;
  loading: boolean;
  /** When the query now loading was sent (Date.now()), and how long the last one took to answer, in ms: for Athena's "looking at"
   *  block (canvas-door.ts). Absent on an answer that was not timed (the query was not sent from here). */
  startedAt?: number;
  ms?: number;
}

/** A min or max that names another parameter (`max endDate`): that parameter's value is the bound. */
export interface ParamRef {
  name: string;
}

/** One of a select's, radio group's or multiselect's fixed choices. */
export interface ParamChoice {
  value: unknown;
  label: string;
}

/** Single parameter definition — the keys of the parameters DSL, flat, as the rb-parameters web
 *  component reads them. The canonical canvas-level Map is `{ parameters: ParamMeta[] }`
 *  stored at `CanvasState.parametersConfig`. The Groovy DSL text is derived
 *  on demand (DSL editor open → /serialize, publisher → /serialize). */
export interface ParamMeta {
  id: string;
  /** `string`, `integer`, `decimal`, `boolean`, `date` or `datetime`. */
  type: string;
  label?: string;
  description?: string;
  defaultValue?: unknown;
  required?: boolean;
  min?: string | number | ParamRef;
  max?: string | number | ParamRef;
  maxLength?: number;
  pattern?: string;
  /** `text`, `date`, `datetime`, `select`, `multiselect`, `radio`, `checkbox` or `dateRange`; none: the type picks. */
  control?: string;
  format?: string;
  /** One SQL text (answered against the connection before the filter bar draws it), or the choices. */
  choices?: string | ParamChoice[];
  searchable?: boolean;
  /** The other parameters the choices' SQL names: written by the server, and by the filter bar. */
  choicesDependOn?: string[];
}

export interface ParametersConfig {
  parameters: ParamMeta[];
}

/** The settings that are the whole dashboard's rather than one widget's, edited in the dashboard
 *  settings dialog (`DashboardSettingsDialog`) and stored beside `parametersConfig` in the canvas
 *  state. Absent on every canvas saved before it existed, which means every default. */
export interface DashboardSettings {
  /** Minutes between the published dashboard asking all its data again (#22). Absent: never. */
  autoRefreshMinutes?: number;
  /** The colour set every chart is drawn in unless it names its own (#31); absent: the house colours. */
  palette?: string;
}

/** What the canvas state JSON holds: `dashboardSettings` only when one is set, so a canvas with
 *  none is stored exactly as it always was. */
export function persistedStateOf(
  widgets: unknown,
  parametersConfig: ParametersConfig,
  dashboardSettings: DashboardSettings | undefined,
): string {
  const settings = dashboardSettings && Object.keys(dashboardSettings).length > 0 ? { dashboardSettings } : {};
  return JSON.stringify({ widgets, parametersConfig, ...settings });
}

export interface CanvasState {
  id: string;
  name: string;
  description: string;
  connectionId: string | null;
  widgets: Widget[];
  /** Per-widget query-result cache. See WidgetQueryResult. */
  queryResults: Record<string, WidgetQueryResult | undefined>;
  /** The tables of the canvas' connection, read once for everybody who shows or asks them (`use-connection-schema.ts`).
   *  null while they are not read; `info` null when the server could not say. Per session, like `queryResults`. */
  schema: { connectionId: string; info: SchemaInfo | null } | null;
  /** ============================================================================
   *  Canonical Map (Principle 4) for the dashboard-level Report-Parameters DSL.
   *  Replaces the prior `filterDsl: string`. The Map IS the storage; DSL text
   *  is a derived view (on demand: editor open → /serialize, publisher →
   *  /serialize). Form gestures in `FilterBarConfigPanel` mutate this Map
   *  directly. The DSL editor parses text → Map on save. Same Map flows to
   *  the canvas `<rb-parameters>` AND to the publisher (no drift possible).
   *  ============================================================================ */
  parametersConfig: ParametersConfig;
  /** The whole dashboard's settings (`DashboardSettings`). */
  dashboardSettings: DashboardSettings;
  filterValues: Record<string, string>;
  filterVersion: number;
  selectedWidgetId: string | null;
  /** The column of a table or a record whose settings stand in the panel. */
  openColumn: { widgetId: string; field: string } | null;
  editMode: boolean;
  /** The reportId of the last successful "Save to DataPallas" export.
   *  null = never exported. Lives in its own DB column (not serialized into
   *  the state JSON). Updated by the ExportDialog after a successful export. */
  exportedReportCode: string | null;
  // Associative exploration (activates when ≥1 slicer widget exists)
  exploreSelections: ExploreSelection[];
  exploreVersion: number; // bumped on selection change — widgets watch this
}

// --- Default state for a new canvas ---

const DEFAULT_STATE: CanvasState = {
  id: "",
  name: "Untitled Canvas",
  description: "",
  connectionId: null,
  widgets: [],
  queryResults: {},
  schema: null,
  parametersConfig: { parameters: [] },
  dashboardSettings: {},
  filterValues: {},
  filterVersion: 0,
  selectedWidgetId: null,
  openColumn: null,
  editMode: true,
  exportedReportCode: null,
  exploreSelections: [],
  exploreVersion: 0,
};

// --- Associative exploration types ---

export interface ExploreSelection {
  field: string;
  value: string;
}


// --- Store ---

interface CanvasActions {
  // Accepts a persisted canvas shape, without what is kept per session (queryResults, schema, openColumn): those start empty.
  loadCanvas: (canvas: Omit<CanvasState, "queryResults" | "schema" | "openColumn">) => void;
  resetCanvas: () => void;
  setName: (name: string) => void;
  setDescription: (description: string) => void;
  setConnectionId: (connectionId: string | null) => void;
  addWidget: (type: WidgetType) => string;
  // `tableSchema` is passed ONLY for a table outside the connection's default
  // schema; see VisualQuery.tableSchema and `table-ref.ts`.
  addWidgetFromTable: (tableName: string, tableSchema?: string) => string;
  addWidgetFromCube: (cubeId: string) => string;
  /** A person picks how the widget shows its data ("Visualize as"): it is that type from now on, whatever the data does. */
  pickWidgetType: (id: string, type: WidgetType) => void;
  removeWidget: (id: string) => void;
  /** A copy of a widget (#36): a new id, the same settings, placed next to it; returns the new id. */
  duplicateWidget: (id: string) => string;
  updateWidgetPosition: (id: string, position: { x: number; y: number; w: number; h: number }) => void;
  /** Another question. One that asks another table takes the column picks away with it. */
  updateWidgetDataSource: (id: string, dataSource: DataSource) => void;
  /** The settings as a person changed them: what changed is theirs from now on, the rest keeps following the data. */
  updateWidgetDisplayConfig: (id: string, config: WidgetDisplayConfig) => void;
  /** Mark a widget's query as in-flight. Called by useWidgetData right
   *  before it executes the query/script. Keeps any previously cached
   *  `result` visible so consumers don't flicker to empty during refetch. */
  setWidgetQueryLoading: (widgetId: string) => void;
  /** Store a successful QueryResult. Overwrites previous result/error and clears loading. Called by useWidgetData (the
   *  single fetcher). In the same write the widget gets the columns of the answer and the settings that go with them. */
  setWidgetQueryResult: (widgetId: string, result: QueryResult) => void;
  /** Store a fetch error. Clears previous result + loading. */
  setWidgetQueryError: (widgetId: string, error: string) => void;
  /** Flip loading → false without touching result/error. Called from
   *  useWidgetData's early-return paths (e.g. mode switched but the new
   *  mode has no SQL yet) so a stale `loading=true` from a previously
   *  in-flight query can't leave the Run button stuck in "Running…". */
  clearWidgetQueryLoading: (widgetId: string) => void;
  /** The tables of a connection, once they are read: the columns of a widget are known before any of its rows is. */
  setSchema: (connectionId: string, info: SchemaInfo | null) => void;
  selectWidget: (id: string | null) => void;
  /** Opens the settings of one column in the panel, or, with `null`, goes back to those of its widget. */
  openColumnSettings: (widgetId: string, field: string | null) => void;
  setEditMode: (editMode: boolean) => void;
  updateLayout: (layouts: { i: string; x: number; y: number; w: number; h: number }[]) => void;
  setParametersConfig: (next: ParametersConfig) => void;
  setDashboardSettings: (next: DashboardSettings) => void;
  setFilterValue: (paramName: string, value: string) => void;
  /** Update the exportedReportCode after a successful "Save to DataPallas". */
  setExportedReportCode: (code: string | null) => void;
  // Associative exploration
  /** A pick in a slicer; a single-select slicer (`multiSelect` false) replaces its field's pick,
   *  as the published page does (`slicer-selections.ts`). */
  toggleExploreSelection: (field: string, value: string, multiSelect?: boolean) => void;
  clearExploreSelections: () => void;
  isExploreActive: () => boolean; // true when ≥1 slicer widget exists
  getSerializableState: () => Pick<CanvasState, "id" | "name" | "description" | "connectionId" | "widgets" | "parametersConfig" | "dashboardSettings">;
}

/**
 * True while the store is written with what a query result (or a schema) says about a widget:
 * its columns, its shape and, until the user picks one, the chart type that fits. Those writes
 * follow from an edit that is already on the history; they are not one. The history reads this
 * to fold such a write into the snapshot it holds instead of recording a step, which would also
 * throw away everything that can still be redone.
 */
let derivedWrite = false;
export function isDerivedWrite(): boolean {
  return derivedWrite;
}

/** Runs a store write that is derived from what is already shown (an auto-pick, a default), not an edit by the user. */
export function asDerivedWrite(write: () => void): void {
  const before = derivedWrite;
  derivedWrite = true;
  try {
    write();
  } finally {
    derivedWrite = before;
  }
}

const resultOf = (state: CanvasState, id: string) => state.queryResults[id]?.result ?? null;

/** The table a widget asks, as the connection describes it; null for SQL, a script or a cube, and while the tables are not read. */
export function tableOf(state: Pick<CanvasState, "schema" | "connectionId">, dataSource: DataSource | null | undefined): TableSchema | null {
  const query = visualQueryOf(dataSource);
  const tables = state.schema?.connectionId === state.connectionId ? state.schema.info : null;
  return (tables && query?.table && query.kind !== "cube" && findTable(tables, refForQuery(query))) || null;
}
const withWidget = (state: CanvasState, id: string, change: (widget: Widget) => Widget) =>
  state.widgets.map((w) => (w.id === id ? change(w) : w));

export const useCanvasStore = create<CanvasState & CanvasActions>((set, get) => ({
  ...DEFAULT_STATE,

  loadCanvas: (canvas) => {
    // Clear the cross-mount widget execution dedup cache. Without this, SPA
    // navigations back to a previously-visited canvas reuse stale LAST_EXEC
    // entries (same widgetIds, same SQL, same filterSnapshot) → first effect
    // run after remount matches and SKIPs → no fetch fires → widgets render
    // blank until a hard refresh wipes module state.
    clearWidgetExecCache();
    forgetFormer();
    set({ ...canvas, queryResults: {}, schema: null, selectedWidgetId: null, openColumn: null, editMode: true });
  },

  resetCanvas: () => set({ ...DEFAULT_STATE }),

  setName: (name) => set({ name }),

  setDescription: (description) => set({ description }),

  setConnectionId: (connectionId) => set({ connectionId }),

  addWidget: (type) => {
    const id = `w-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const defaults = WIDGET_SIZES[type];
    const widgets = get().widgets;

    // Find the lowest available y position
    let maxY = 0;
    for (const w of widgets) {
      const bottom = w.gridPosition.y + w.gridPosition.h;
      if (bottom > maxY) maxY = bottom;
    }

    const widget: Widget = {
      id,
      type,
      gridPosition: { x: 0, y: maxY, ...defaults },
      dataSource: null,
      displayConfig: {},
      columns: null,
      shape: null,
    };

    set({ widgets: [...widgets, widget], selectedWidgetId: id });
    return id;
  },

  // Data-first: create a widget pre-wired to a table. Default render mode is
  // Data Table — start with raw rows; the user switches via "Visualize as".
  addWidgetFromTable: (tableName, tableSchema) => {
    const id = `w-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const defaults = WIDGET_SIZES.tabulator;
    const widgets = get().widgets;
    let maxY = 0;
    for (const w of widgets) {
      const bottom = w.gridPosition.y + w.gridPosition.h;
      if (bottom > maxY) maxY = bottom;
    }
    const widget: Widget = {
      id,
      type: "tabulator",
      gridPosition: { x: 0, y: maxY, ...defaults },
      dataSource: {
        mode: "visual",
        visualQuery: {
          kind: "table",
          table: tableName,
          // Spread so a default-schema table has no `tableSchema` key at all and
          // serializes byte-for-byte as it did before schemas were reported.
          ...(tableSchema ? { tableSchema } : {}),
          filters: [],
          summarize: [],
          groupBy: [],
          sort: [],
        },
      },
      // It starts as a table.
      displayConfig: TYPE_FROM_DATA,
      columns: null,
      shape: null,
    };
    set({ widgets: [...widgets, settled(widget, null, tableOf(get(), widget.dataSource))], selectedWidgetId: id });
    return id;
  },

  // Data-first: create a widget pre-wired to a cube. Default render mode is Pivot
  // (cubes are usually crosstab-shaped); user can change via "Visualize as".
  addWidgetFromCube: (cubeId) => {
    const id = `w-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const defaults = WIDGET_SIZES.pivot;
    const widgets = get().widgets;
    let maxY = 0;
    for (const w of widgets) {
      const bottom = w.gridPosition.y + w.gridPosition.h;
      if (bottom > maxY) maxY = bottom;
    }
    const widget: Widget = {
      id,
      type: "pivot",
      gridPosition: { x: 0, y: maxY, ...defaults },
      dataSource: {
        mode: "visual",
        visualQuery: {
          kind: "cube",
          cubeId,
          table: "",
          filters: [],
          summarize: [],
          groupBy: [],
          sort: [],
        },
      },
      // It starts as a pivot.
      displayConfig: TYPE_FROM_DATA,
      columns: null,
      shape: null,
    };
    set({ widgets: [...widgets, widget], selectedWidgetId: id });
    return id;
  },

  pickWidgetType: (id, type) => {
    set({ widgets: withWidget(get(), id, (w) => pickedType(w, type, resultOf(get(), id), tableOf(get(), w.dataSource), currencyInUse(get().widgets))) });
  },

  removeWidget: (id) => {
    const state = get();
    const nextQueryResults = { ...state.queryResults };
    delete nextQueryResults[id];
    // Undo brings it back without its rows: it has to ask for them again.
    forgetWidgetExec(id);
    set({
      widgets: state.widgets.filter((w) => w.id !== id),
      queryResults: nextQueryResults,
      selectedWidgetId: state.selectedWidgetId === id ? null : state.selectedWidgetId,
    });
  },

  duplicateWidget: (id) => {
    const widgets = get().widgets;
    const source = widgets.find((w) => w.id === id);
    if (!source) return "";
    const newId = `w-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    // Beside it while the row has room in the grid's 12 columns, else right under it; the grid moves
    // whatever was there out of the way.
    const { x, y, w, h } = source.gridPosition;
    const gridPosition = x + 2 * w <= 12 ? { x: x + w, y, w, h } : { x, y: y + h, w, h };
    const copy: Widget = { ...structuredClone(source), id: newId, gridPosition };
    set({ widgets: [...widgets, copy], selectedWidgetId: newId });
    return newId;
  },

  updateWidgetPosition: (id, position) => {
    set({
      widgets: get().widgets.map((w) => (w.id === id ? { ...w, gridPosition: position } : w)),
    });
  },

  updateWidgetDataSource: (id, dataSource) => {
    const before = get().widgets.find((w) => w.id === id);
    if (!before) return;
    const { widget, isAnother } = asked(before, dataSource, (ds) => tableOf(get(), ds));
    set({
      widgets: withWidget(get(), id, () => widget),
      ...(isAnother ? { queryResults: { ...get().queryResults, [id]: undefined } } : {}),
    });
  },

  updateWidgetDisplayConfig: (id, config) => {
    const state = get();
    const before = currencyInUse(state.widgets);
    const widgets = withWidget(state, id, (w) => setByPerson(w, config, resultOf(state, id), before));
    // Another currency is the one of all money on the canvas that names none.
    const currency = currencyInUse(widgets);
    set({
      widgets: currency === before ? widgets : widgets.map((w) => {
        const result = resultOf(state, w.id);
        return result ? settled(w, result, tableOf(state, w.dataSource), currency) : w;
      }),
    });
  },

  setWidgetQueryLoading: (widgetId) => {
    const state = get();
    const prev = state.queryResults[widgetId];
    // Preserve any existing result so consumers don't blank out mid-refetch.
    set({
      queryResults: {
        ...state.queryResults,
        [widgetId]: { result: prev?.result ?? null, error: null, loading: true, startedAt: Date.now() },
      },
    });
  },

  setWidgetQueryResult: (widgetId, result) => {
    const { queryResults } = get();
    // One write, so nobody ever sees the new rows with the old settings. It follows from the edit that asked for the rows and
    // is not an edit of its own (see isDerivedWrite).
    asDerivedWrite(() => set({
      widgets: withWidget(get(), widgetId, (w) => settled(w, result, tableOf(get(), w.dataSource), currencyInUse(get().widgets))),
      queryResults: {
        ...queryResults,
        [widgetId]: { result, error: null, loading: false, ms: queryTookMs(queryResults[widgetId]) },
      },
    }));
  },

  setSchema: (connectionId, info) => {
    const state = { ...get(), schema: { connectionId, info } };
    asDerivedWrite(() => set({
      schema: state.schema,
      widgets: state.widgets.map((w) => (
        w.type === "slicer" || !w.columns ? settled(w, resultOf(state, w.id), tableOf(state, w.dataSource)) : w
      )),
    }));
  },

  setWidgetQueryError: (widgetId, error) => {
    const queryResults = get().queryResults;
    set({
      queryResults: {
        ...queryResults,
        [widgetId]: { result: null, error, loading: false, ms: queryTookMs(queryResults[widgetId]) },
      },
    });
  },

  clearWidgetQueryLoading: (widgetId) => {
    const state = get();
    const prev = state.queryResults[widgetId];
    if (!prev || prev.loading === false) return;
    set({
      queryResults: {
        ...state.queryResults,
        [widgetId]: { ...prev, loading: false },
      },
    });
  },

  selectWidget: (id) => set({ selectedWidgetId: id, ...(get().openColumn?.widgetId === id ? {} : { openColumn: null }) }),

  openColumnSettings: (widgetId, field) => set({ selectedWidgetId: widgetId, openColumn: field === null ? null : { widgetId, field } }),

  setEditMode: (editMode) => set({ editMode }),

  updateLayout: (layouts) => {
    set({
      widgets: get().widgets.map((w) => {
        const layout = layouts.find((l) => l.i === w.id);
        if (layout) {
          return { ...w, gridPosition: { x: layout.x, y: layout.y, w: layout.w, h: layout.h } };
        }
        return w;
      }),
    });
  },

  setParametersConfig: (next) => {
    set({ parametersConfig: next });
  },

  setDashboardSettings: (next) => {
    set({ dashboardSettings: next });
  },

  setExportedReportCode: (code) => set({ exportedReportCode: code }),

  setFilterValue: (paramName, value) => {
    const state = get();
    // Idempotent: skip when the value is already what's in the store. Echo
    // events from <rb-parameters> can re-fire valueChange on init/re-render
    // with the same value — without this guard each echo would bump
    // filterVersion, cascade through every useWidgetData, cancel its
    // in-flight fetch, and strand widgets in a permanent loading state.
    if (state.filterValues[paramName] === value) return;
    set({
      filterValues: { ...state.filterValues, [paramName]: value },
      filterVersion: state.filterVersion + 1,
    });
  },

  toggleExploreSelection: (field, value, multiSelect = true) => {
    const state = get();
    const exists = state.exploreSelections.find((s) => s.field === field && s.value === value);
    const kept = multiSelect ? state.exploreSelections : state.exploreSelections.filter((s) => s.field !== field);
    const next = exists
      ? state.exploreSelections.filter((s) => !(s.field === field && s.value === value))
      : [...kept, { field, value }];
    set({ exploreSelections: next, exploreVersion: state.exploreVersion + 1 });
  },

  clearExploreSelections: () => {
    set({ exploreSelections: [], exploreVersion: get().exploreVersion + 1 });
  },

  isExploreActive: () => {
    return get().widgets.some((w) => w.type === "slicer");
  },

  getSerializableState: () => {
    const { id, name, description, connectionId, widgets, parametersConfig, dashboardSettings } = get();
    return { id, name, description, connectionId, widgets, parametersConfig, dashboardSettings };
  },
}));
