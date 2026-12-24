/**
 * ============================================================================
 * 📖 LLM / AI ASSISTANTS — READ FIRST
 *
 *   bkend/server/src/main/java/com/flowkraft/reporting/dsl/common/
 *     DSLPrinciplesReadme.java
 *
 * Especially Principle 4: this file holds ONLY the canonical DSL Map type for
 * Chart widgets. The Map is stored at displayConfig.dslConfig and is the
 * single source of truth — read by the Display tab UI panel, the DSL editor,
 * and the canvas widget render.
 * ============================================================================
 */

/** Chart's `data` block — Chart.js-aligned wrapper for axis/series fields. */
export type ChartDataBlock = {
  labelField?: string;
  /** Series breakout column — chart runtime pivots reportData by this field. */
  seriesField?: string;
  /** One per measure: its field, the name the legend gives it, on which axis it is (`yAxisID`, `y1`
   *  being the right one) and in a combo chart how it is drawn (`type`). */
  datasets?: { field: string; label?: string; type?: string; yAxisID?: string }[];
};

export type ChartDslOptions = {
  /** A click on a bar selects its label's value, like a slicer pick (`slicer-filters.ts`). */
  clicksFilter?: boolean;
  type?: string;
  data?: ChartDataBlock;
  /** Chart.js's own options, over everything `<rb-chart>` chooses by itself. */
  options?: Record<string, unknown>;
  /** The order along the axis; without one it is the order of the rows. */
  sort?: "largest" | "smallest" | "name";
  /** How many of them are drawn, the first ones in that order; `others`: the rest added up as one more. */
  topN?: number;
  others?: boolean;
  /** On top of each other, or each as its share of the whole. */
  stacked?: boolean | "percent";
  /** The numbers written on the chart. */
  valueLabels?: boolean | "percent" | "both";
  total?: boolean | string;
  trendLine?: boolean;
  /** The number to reach, or the column with one for each name, drawn as a line; `goalLabel`: what it is called. */
  goal?: number;
  goalField?: string;
  goalLabel?: string;
  palette?: string;
  /** How its numbers are written (`number-format.ts`); without a `format`, each line as its column's name says. */
  format?: string;
  currency?: string;
  decimals?: number;
  compact?: boolean;
  /** The column that says how large a bubble is. */
  bubbleSizeField?: string;
  [k: string]: unknown;
};
