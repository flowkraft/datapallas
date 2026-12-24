/**
 * ============================================================================
 * 📖 LLM / AI ASSISTANTS — READ FIRST
 *
 *   bkend/server/src/main/java/com/flowkraft/reporting/dsl/common/
 *     DSLPrinciplesReadme.java
 *
 * Especially Principle 4: this file holds ONLY the canonical DSL Map type for
 * Slicer widgets. The Map is stored at displayConfig.dslConfig and is the
 * single source of truth — read by the Display tab UI panel, the DSL editor,
 * and the canvas widget render.
 * ============================================================================
 */

/** How many values a slicer lists when it says nothing else: what `<rb-slicer>` and the slicer DSL take. */
export const SLICER_MAX_VALUES = 500;

export type SlicerDslOptions = {
  field?: string;
  label?: string;
  sort?: string;
  maxValues?: number;
  showSearch?: boolean;
  showCount?: boolean;
  /** 'multiselect' (the default) or 'select' - a parameter's `control` word. */
  control?: "multiselect" | "select";
  /** Of the list: 200 (pixels) or as CSS writes it. */
  height?: string | number;
  /** Pre-picked values on load - a parameter's word for the same idea. */
  defaultValue?: string[];
  [k: string]: unknown;
};
