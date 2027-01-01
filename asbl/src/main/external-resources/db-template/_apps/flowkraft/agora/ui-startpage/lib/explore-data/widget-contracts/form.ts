// What the right panel of the Canvas owes the person using it, one contract per state.
//
// A state is a widget type plus the kind of data behind it: "bar chart: one category, one number". Its contract says which
// settings are there and why, which wait under "More options", which were left out on purpose, and the one or two that must
// not be there. No more, no less.
//
// The contracts are written by hand, from what a person needs. The panel never reads them: a panel built from its contract
// could not be caught being wrong. Two things read them, and both get everything from this folder:
//  - the page that shows every state (`/explore-data/feels-just-right`, development only), to look at and to try;
//  - `canvas-human-interactions-feel-just-right-nomore-noless.spec.ts`, which goes to each state by clicks.
import type { DashboardSettings, DataSource, ParametersConfig, ParamMeta, TimeBucket, VisualQuery, Widget, WidgetType } from "@/lib/stores/canvas-store";
import type { LinkedColumn } from "@/lib/explore-data/linked-columns";

/** The data of a state, asked the way a person asks for it: a table and what is done with it, or SQL. */
export type Question =
  | {
      /** `schema.table` of the sample connection, as the schema browser names it. */
      table: string;
      summarize?: { aggregation: string; field: string }[];
      groupBy?: string[];
      groupByBuckets?: Record<string, TimeBucket>;
      /** Of the columns above, those of tables this one is linked with. */
      linked?: LinkedColumn[];
      /** Its conditions: what a filter of the dashboard narrows. */
      filters?: VisualQuery["filters"];
    }
  | { sql: string }
  | { cube: string; dimensions: string[]; measures: string[]; granularities?: Record<string, TimeBucket> };

/** One setting a person finds in the panel. */
export interface ContractControl {
  /** The control's id. A row of buttons shares a beginning: `btnChartType-*` is all of them. */
  id: string;
  /** The words beside it, as a person reads them. */
  label: string;
  /** Why a person needs it in this state. */
  why: string;
  /** Not built yet. The page shows it as missing, and so does the check. */
  missingToday?: true;
}

/** Something somebody could look for here, and why it is not in the panel. */
export interface LeftOut {
  what: string;
  why: string;
  /** The word that still does it, where there is one: in the code view of a chart, a table, a pivot and a slicer; for the other types only in the file of a published dashboard, or in the saved canvas. */
  code?: string;
}

/** A mistake this state invites, and how it would show. One or two per state, the obvious ones. */
export interface Trap {
  what: string;
  why: string;
  /** This control must not be in the panel. */
  control?: string;
  /** The widget must not say this. */
  widgetNeverSays?: string;
}

/** What one part of the panel shows: the settings under Display, or the question under Data (`data-tab.ts`). */
export interface PanelContract {
  /** What a person sees at once, in this order, the most often changed first. */
  visible: ContractControl[];
  /** What waits under "More options", in this order. Short too. */
  moreOptions: ContractControl[];
  traps: Trap[];
}

/** What the bar draws a filter as. */
export type FilterControl = "select" | "multiselect" | "radio" | "date" | "dateRange" | "datetime" | "number" | "text" | "checkbox";

/** The filters of a dashboard in their other forms: what the contract of the dialog cannot say. A value is the text a query is sent; a day is
 *  written as a formula, for the sample data moves on with the days. */
export interface FilterCase {
  parameters: ParamMeta[];
  /** The column each one filters by. */
  columns?: ParametersConfig["columns"];
  /** The one whose settings the contract is about. None: the dialog as it opens. */
  open?: string;
  /** Words that are in the dialog. */
  dialogSays?: string[];
  /** Each filter the bar has, and as what. */
  draws: Record<string, FilterControl>;
  /** What is sent as the dashboard opens; one that is not named is sent as nothing. */
  opensWith?: Record<string, string>;
  /** What a reader picks, the value of each filter they touch. */
  picks: Record<string, string>;
  /** The words of a pick, where the reader sees others than the value. */
  picksSay?: Record<string, string>;
  /** Words that are on the widget then, and words that are gone. */
  thenSays?: string[];
  thenNeverSays?: string[];
}

/** A sample dashboard, as far as its filters go: read from the files it ships (`e2e/explore-data/sample-filters.ts`). */
export interface SampleDashboard {
  /** Its folder in `config/samples`. */
  id: string;
  name: string;
  connectionId: string;
  /** The filters as its canvas has them. None: it has no canvas, and the filters are read from the code. */
  parametersConfig?: ParametersConfig;
  /** The filters as code: the file `<id>-report-parameters-spec.groovy`. */
  code: string;
  dashboardSettings?: DashboardSettings;
  /** For each filter a widget that asks with it. `h`: how high it stands on the dashboard. */
  widgets: (Pick<Widget, "type" | "displayConfig"> & { dataSource: DataSource; h: number })[];
}

export interface WidgetState extends PanelContract {
  /** Stable, for an address: `bar-one-category-one-number`. */
  id: string;
  /** The state's one plain name: the same on the page, in the spec's step and in a report. */
  name: string;
  widget: WidgetType;
  /** The same for every type: shown once, on one of them. */
  isShared?: true;
  /** What the settings of the whole dashboard say, its currency for one. None: nothing yet. */
  dashboard?: DashboardSettings;
  /** The data. None: the widget was just added. */
  question?: Question;
  /** The widget's settings, what the Canvas picked for the data and what a person set: the page prepares them, the spec compares
   *  them with what it reached by clicks. */
  settings: Record<string, unknown>;
  /** The column of a table or a record whose settings are open. None: the settings of the widget. */
  column?: string;
  /** What the widget shows, in a sentence. */
  shows: string;
  /** Words that are on the widget. */
  widgetSays?: string[];
  /** The answer the sample cannot give; the page and the spec make it up. */
  answer?: "slow" | "failed" | "empty";
  /** Nothing comes from outside: a map has no streets. Made up too. */
  noInternet?: true;
  /** A state of the Dashboard Filter: the widget only shows what it does, and the contract is about the filter's settings. */
  filters?: FilterCase;
  /** The filters of a sample dashboard, with widgets of its own. */
  sample?: SampleDashboard;
  leftOut: LeftOut[];
}

/** The connection every state asks: the DuckDB sample that ships with DataPallas. */
export const SAMPLE_CONNECTION = "rbt-sample-northwind-duckdb-4f2";

/** The question as the Canvas stores it on a widget. */
export function dataSourceOf(question: Question | undefined): DataSource | null {
  if (!question) return null;
  if ("sql" in question) return { mode: "sql", sql: question.sql, executeVersion: 1 };
  if ("cube" in question) {
    const { cube, dimensions, measures, granularities = {} } = question;
    const asks = dimensions.length + measures.length > 0;
    return {
      mode: "visual",
      visualQuery: {
        kind: "cube", cubeId: cube, table: "", filters: [], summarize: [], groupBy: [], sort: [],
        ...(asks ? { cubeSelection: { dimensions, measures, segments: [], filters: [], granularities, order: [], limit: null } } : {}),
      },
    };
  }
  const [schema, table] = question.table.split(".");
  const visualQuery: VisualQuery = {
    kind: "table", table, tableSchema: schema, filters: question.filters ?? [],
    summarize: question.summarize ?? [], groupBy: question.groupBy ?? [], sort: [],
    ...(question.groupByBuckets ? { groupByBuckets: question.groupByBuckets } : {}),
    ...(question.linked ? { linked: question.linked } : {}),
  };
  return { mode: "visual", visualQuery };
}
