/**
 * ============================================================================
 * 📖 LLM / AI ASSISTANTS — READ FIRST
 *
 *   bkend/server/src/main/java/com/flowkraft/reporting/dsl/common/
 *     DSLPrinciplesReadme.java
 *
 * Especially Principle 4: a table is its canonical DSL Map, stored at
 * displayConfig.dslConfig: the panel, the code view and the canvas read and
 * write this one Map. `tableDrawnWith` hands it to <rb-tabulator> with what is
 * said of its columns written into it, exactly as the published file has it.
 * ============================================================================
 */
import type { VisualQuery, WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import { saidOfColumns, type ColumnSettings, type ColumnSettingsMap } from "../column-settings";
import { inShownNames } from "../sql-builder";

/** One column of the table, as the DSL's `column { }` writes it: `label` is its heading. */
export type DslColumn = { field: string; label?: string; columns?: DslColumn[]; [k: string]: unknown };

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
  /** What is said of a few columns while there is one for each field of the data: listed, or by field. */
  autoColumnsDefinitions?: AutoColumnDefinition[] | Record<string, Record<string, unknown>>;
  initialSort?: TableSort;
  [k: string]: unknown;
};

/** Sorted by the last one first, as Tabulator takes it. */
export type TableSort = { column: string; dir: "asc" | "desc" }[];

export type TabulatorDslOptions = {
  height?: string | number;
  /** A click on a cell selects that column's value, like a slicer pick (`slicer-filters.ts`). */
  clicksFilter?: boolean;
  /** The currency of its money that names none. */
  currency?: string;
  /** A row under the others with the total of each column that adds up. */
  totals?: boolean;
  hiddenColumns?: string[];
  /** The columns that come first, in this order; the others follow as they are in the data. */
  columnOrder?: string[];
  options?: TabulatorSettings;
  columns?: DslColumn[];
};

export const tableOf = (config: WidgetDisplayConfig | undefined): TabulatorDslOptions => (config?.dslConfig as TabulatorDslOptions | undefined) ?? {};

/** A table with another value of one of its words; the word goes with the value that says nothing. */
export function withTableKey<K extends keyof TabulatorDslOptions>(table: TabulatorDslOptions, key: K, value: TabulatorDslOptions[K]): TabulatorDslOptions {
  const { [key]: _was, ...rest } = table;
  const isSaid = value !== undefined && !(Array.isArray(value) && value.length === 0);
  return isSaid ? { ...rest, [key]: value } : rest;
}

/** The same for one of its Tabulator settings. */
export function withTableOption(table: TabulatorDslOptions, key: string, value: unknown): TabulatorDslOptions {
  const { [key]: _was, ...rest } = table.options ?? {};
  return { ...table, options: value === undefined ? rest : { ...rest, [key]: value } };
}

/** The fields of the columns an author listed in code, or undefined for a table that has one for each field of the data. */
export function listedColumns(table: TabulatorDslOptions): string[] | undefined {
  const fieldsOf = (columns: DslColumn[]): string[] => columns.flatMap((c) => (c.columns ? fieldsOf(c.columns) : c.field ? [c.field] : []));
  return table.columns?.length ? fieldsOf(table.columns) : undefined;
}

/** The sort of a question, as the arrows of its table show it. Groups nobody sorted come in their own order, and not in another one each time.
 *  Rows in the order of a column that is left out come in it, and no arrow can say so. */
export function sortOfQuestion(query: VisualQuery | undefined): TableSort {
  if (!query || query.kind === "cube") return [];
  const listed = query.summarize.length === 0 && query.groupBy.length === 0 && query.columns;
  const isLeftOut = (column: string) => !!listed && !listed.includes(column) && !query.computed?.some((c) => c.name === column);
  if (query.sort.some((s) => isLeftOut(s.column))) return [];
  const { sort, groupBy } = inShownNames(query);
  const keys = sort.length > 0 ? sort : groupBy.map((column) => ({ column, direction: "ASC" }));
  return keys.map(({ column, direction }) => ({ column, dir: direction === "DESC" ? "desc" as const : "asc" as const })).reverse();
}

function withSaid(column: Record<string, unknown>, said: ColumnSettings | undefined, titleKey: "label" | "title"): Record<string, unknown> {
  if (!said) return column;
  const { columnTitle, ...rest } = said;
  return { ...column, ...rest, ...(columnTitle ? { [titleKey]: columnTitle } : {}) };
}

/** A table as `<rb-tabulator>` draws it, here and on the published page: `tableAsDrawn` in `DashboardFileGenerator.java` writes the same. */
export function tableDrawnWith(config: WidgetDisplayConfig | undefined, query?: VisualQuery): TabulatorDslOptions {
  const table = tableOf(config);
  const said = saidOfColumns(config?.columnSettings as ColumnSettingsMap | undefined, query);
  const sort = sortOfQuestion(query);
  const options: TabulatorSettings = { ...(sort.length > 0 ? { initialSort: sort } : {}), ...table.options };
  if (table.columns?.length) {
    return { ...table, options, columns: table.columns.map((c) => withSaid(c, said[c.field], "label") as DslColumn) };
  }
  const { autoColumnsDefinitions: given, ...rest } = options;
  const listed = Array.isArray(given) ? given : Object.entries(given ?? {}).map(([field, d]) => ({ ...d, field }));
  const unlisted = Object.keys(said).filter((field) => !listed.some((d) => d.field === field)).map((field) => ({ field }));
  const definitions = [...listed, ...unlisted].map((d) => withSaid(d, said[d.field], "title") as AutoColumnDefinition);
  return { ...table, options: definitions.length > 0 ? { ...rest, autoColumnsDefinitions: definitions } : rest };
}
