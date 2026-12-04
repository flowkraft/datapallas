/**
 * ============================================================================
 * 📖 LLM / AI ASSISTANTS — READ FIRST
 *
 *   bkend/server/src/main/java/com/flowkraft/reporting/dsl/common/
 *     DSLPrinciplesReadme.java
 *
 * Especially Principle 4: this file holds ONLY the canonical DSL Map type for
 * Pivot widgets. The Map is stored at displayConfig.dslConfig and is the
 * single source of truth — read by the Display tab UI panel, the DSL editor,
 * and the canvas widget render.
 * ============================================================================
 */

export type PivotDslOptions = {
  rows?: string[];
  cols?: string[];
  values?: string[];
  /** How the values are summed up, as a word: 'sum', 'count', 'average', 'minimum', ... */
  aggregation?: string;
  /** How the pivot is drawn, as a word: 'table', 'heatmap', 'rowHeatmap', 'columnHeatmap', or a chart. */
  type?: string;
  rowOrder?: string;
  colOrder?: string;
  rowTotals?: boolean;
  colTotals?: boolean;
  /** Per field, the values left out. */
  exclude?: Record<string, string[]>;
  /** The table the server aggregates. */
  table?: string;
  /** The pivot library's own tuning (hiddenAttributes, menuLimit, sorters, ...). */
  options?: Record<string, unknown>;
  [k: string]: unknown;
};
