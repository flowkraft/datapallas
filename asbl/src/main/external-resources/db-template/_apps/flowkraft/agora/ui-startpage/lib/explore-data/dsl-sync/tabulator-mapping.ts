/**
 * ============================================================================
 * 📖 LLM / AI ASSISTANTS — READ FIRST
 *
 *   bkend/server/src/main/java/com/flowkraft/reporting/dsl/common/
 *     DSLPrinciplesReadme.java
 *
 * Especially Principle 4: this file holds ONLY the canonical DSL Map type for
 * Tabulator widgets. The Map is stored at displayConfig.dslConfig and is the
 * single source of truth — read by the Display tab UI panel, the DSL editor,
 * and the canvas widget render.
 * ============================================================================
 */

/** One column of the table, as the DSL's `column { }` writes it: `label` is its heading. */
export type DslColumn = { field: string; label?: string; [k: string]: unknown };

/** One entry of Tabulator's own `autoColumnsDefinitions`, in Tabulator's words (`title`, `visible`). */
export type AutoColumnDefinition = { field: string; title?: string; visible?: boolean; [k: string]: unknown };

/** The table's Tabulator settings, verbatim: what the DSL's `options { }` block holds. */
export type TabulatorSettings = {
  layout?: string;
  pagination?: boolean;
  paginationSize?: number;
  /** rb-tabulator's CSS theme (rb-tabulator reads it; Tabulator is not given it). */
  theme?: string;
  autoColumns?: boolean;
  // Tabulator accepts EITHER an array of column defs OR an object keyed by
  // field name. The Display tab emits the array form; the parser accepts either.
  autoColumnsDefinitions?: AutoColumnDefinition[] | Record<string, Record<string, unknown>>;
  [k: string]: unknown;
};

export type TabulatorDslOptions = {
  height?: string | number;
  /** A click on a cell selects that column's value, like a slicer pick (`slicer-filters.ts`). */
  clicksFilter?: boolean;
  /** The currency of its money that names none. */
  currency?: string;
  options?: TabulatorSettings;
  columns?: DslColumn[];
};

/** The table's Tabulator settings (none yet: an empty object). */
export function tabulatorSettings(map: TabulatorDslOptions): TabulatorSettings {
  return map.options ?? {};
}

/** The Map with its Tabulator settings replaced; with no setting left, `options` goes. */
export function withTabulatorSettings(map: TabulatorDslOptions, settings: TabulatorSettings): TabulatorDslOptions {
  const next: TabulatorDslOptions = { ...map };
  if (Object.keys(settings).length > 0) next.options = settings;
  else delete next.options;
  return next;
}
