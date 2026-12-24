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
  /** One per measure: its field, the name the legend gives it, and in a combo chart how it is
   *  drawn (`type`) and on which axis (`yAxisID`, `y1` being the right one). */
  datasets?: { field: string; label?: string; type?: string; yAxisID?: string }[];
};

export type ChartDslOptions = {
  /** A click on a bar selects its label's value, like a slicer pick (`slicer-filters.ts`). */
  clicksFilter?: boolean;
  type?: string;
  data?: ChartDataBlock;
  options?: Record<string, unknown>;
  palette?: string;
  /** How its numbers are written (`number-format.ts`); without a `format`, each line as its column's name says. */
  format?: string;
  currency?: string;
  decimals?: number;
  compact?: boolean;
  bubbleSizeField?: string;
  [k: string]: unknown;
};
