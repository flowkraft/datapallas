/**
 * ============================================================================
 * 📖 LLM / AI ASSISTANTS — READ FIRST
 *
 *   bkend/server/src/main/java/com/flowkraft/reporting/dsl/common/
 *     DSLPrinciplesReadme.java
 *
 * Especially Principle 4: a pivot is its canonical DSL Map, stored at
 * displayConfig.dslConfig: the panel, the code view and the canvas read and
 * write this one Map. `pivotDrawnWith` hands it to <rb-pivot-table> with what
 * is said of its fields beside it, exactly as the published file has it.
 * ============================================================================
 */
import type { VisualQuery, WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import type { CellFormat } from "../cell-format";
import { titlesAndFormats } from "../column-settings";

/** The order of the rows, or of the columns, of a pivot. */
export type PivotOrder = "key_a_to_z" | "key_z_to_a" | "value_a_to_z" | "value_z_to_a" | "as_in_data";

export type PivotDslOptions = {
  rows?: string[];
  cols?: string[];
  values?: string[];
  /** How the values are summed up, as a word: 'sum', 'count', 'average', 'minimum', ... Without one each value is summed up as
   *  its name asks: amounts add up, prices and rates are averaged. */
  aggregation?: string;
  /** How the pivot is drawn, as a word: 'table', 'heatmap', 'rowHeatmap', 'columnHeatmap', or a chart. */
  type?: string;
  rowOrder?: PivotOrder;
  colOrder?: PivotOrder;
  rowTotals?: boolean;
  colTotals?: boolean;
  /** What each group of rows comes to. */
  subtotals?: boolean;
  /** The fields stand around the pivot, for a reader to rearrange. A pivot of a canvas has none until somebody wants them. */
  fieldList?: boolean;
  /** What a field is called, and how it is written, by its name. */
  columnTitles?: Record<string, string>;
  columnFormats?: Record<string, CellFormat>;
  /** The currency of its money that names none. */
  currency?: string;
  /** Per field, the values left out. */
  exclude?: Record<string, string[]>;
  /** The table the server aggregates. */
  table?: string;
  /** The pivot library's own tuning (hiddenAttributes, menuLimit, sorters, ...). */
  options?: Record<string, unknown>;
  [k: string]: unknown;
};

export const pivotOf = (config: WidgetDisplayConfig | undefined): PivotDslOptions => (config?.dslConfig as PivotDslOptions | undefined) ?? {};

/** Where the fields of a pivot stand. */
export interface PivotLists { rows: string[]; cols: string[]; values: string[] }
const listOf = (value: unknown): string[] => (Array.isArray(value) ? (value as string[]) : []);
export const listsOf = ({ rows, cols, values }: PivotDslOptions): PivotLists => ({ rows: listOf(rows), cols: listOf(cols), values: listOf(values) });

/** A pivot with another value of one of its words; the word goes with the value that says nothing. */
export function withPivotKey<K extends keyof PivotDslOptions>(pivot: PivotDslOptions, key: K, value: PivotDslOptions[K]): PivotDslOptions {
  const { [key]: _was, ...rest } = pivot;
  return value === undefined ? rest : { ...rest, [key]: value };
}

/** What `<rb-pivot-table>` starts with: said each time, so that a setting taken away is gone from the drawn pivot too. */
const AS_IT_COMES: PivotDslOptions = {
  rows: [], cols: [], values: [], aggregation: "", type: "table", rowTotals: true, colTotals: true, subtotals: false,
  rowOrder: "key_a_to_z", colOrder: "key_a_to_z", exclude: {}, currency: "", options: {},
};

/** A pivot as `<rb-pivot-table>` draws it, here and on the published page: `pivotAsDrawn` in `DashboardFileGenerator.java` writes
 *  the same. */
export function pivotDrawnWith(config: WidgetDisplayConfig | undefined, query?: VisualQuery): PivotDslOptions {
  const pivot = pivotOf(config);
  const said = titlesAndFormats(config, query);
  return {
    ...AS_IT_COMES, fieldList: false, ...pivot,
    columnTitles: { ...pivot.columnTitles, ...said.columnTitles }, columnFormats: { ...pivot.columnFormats, ...said.columnFormats },
  };
}
