import type { DslColumn, TabulatorDslOptions } from "@/lib/explore-data/dsl-sync/tabulator-mapping";

/**
 * ============================================================================
 * 📖 LLM / AI ASSISTANTS — READ FIRST
 *
 *   bkend/server/src/main/java/com/flowkraft/reporting/dsl/common/
 *     DSLPrinciplesReadme.java
 *
 * Especially Principle 4: this is THE function that turns the DSL Map into
 * the config the <rb-tabulator> web component consumes. Both canvas (directly)
 * and the published page (after DSL→parse round-trip) call this with the
 * SAME Map shape — so they cannot diverge.
 * ============================================================================
 */

/** What gets pushed to <rb-tabulator>. */
export interface TabulatorRenderConfig {
  data: Record<string, unknown>[];
  options: Record<string, unknown>;
  /** Only set when the Map has explicit `columns` array (user wrote DSL with
   *  a complete column list). For visibility-only configs, autoColumns +
   *  autoColumnsDefinitions live in `options` and Tabulator auto-detects. */
  columns?: Record<string, unknown>[];
}

/**
 * Translate the canonical DSL Map into <rb-tabulator>'s consumed shape.
 *
 * The Map's `options` are Tabulator 6.4's own settings and pass through verbatim —
 * `layout`, `pagination`, `paginationSize`, `theme`, `autoColumns`,
 * `autoColumnsDefinitions`, and anything else the author wrote there. The Map's
 * `height` is Tabulator's `height`; its columns' `label` is Tabulator's `title`.
 *
 * Per Principle 4 (DSLPrinciplesReadme), this function is called by:
 *   • The canvas widget — on the settings in force (widget-settings.ts)
 *   • The publisher — on the Map produced by parsing the published DSL text
 * Same Map → same config. Drift impossible.
 */
export function mapToTabulatorRenderConfig(
  map: TabulatorDslOptions | undefined,
  data: Record<string, unknown>[],
): TabulatorRenderConfig {
  const safe = map ?? {};

  const options: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(safe.options ?? {})) {
    if (value === undefined) continue;
    options[key] = value;
  }
  if (safe.height !== undefined) options.height = safe.height;

  // Sensible defaults (overridden by anything in the Map):
  if (options.layout === undefined) options.layout = "fitColumns";

  // If the user (or `uiToTabulatorDsl` post-fix) has set autoColumns:true with
  // optional autoColumnsDefinitions, that's enough — Tabulator auto-generates
  // columns from data and applies per-field overrides. No explicit `columns`
  // array needed.
  //
  // If the user wrote DSL with an explicit `columns: [...]` array, pass it
  // through in Tabulator's words. Tabulator will show only those columns.
  const result: TabulatorRenderConfig = { data, options };
  if (Array.isArray(safe.columns) && safe.columns.length > 0) {
    result.columns = safe.columns.map(tabulatorColumn);
  }
  return result;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A DSL column as Tabulator takes it: its `label` is Tabulator's `title`, in a group's columns too. */
export function tabulatorColumn(column: DslColumn | Record<string, unknown>): Record<string, unknown> {
  const { label, columns, ...rest } = column;
  const out: Record<string, unknown> = { ...rest };
  if (label !== undefined) out.title = label;
  if (Array.isArray(columns)) out.columns = columns.map((inner: unknown) => (isRecord(inner) ? tabulatorColumn(inner) : inner));
  return out;
}
