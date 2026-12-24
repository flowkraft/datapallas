/**
 * A table's config, as its tabulator DSL writes it and /config answers it, turned into the settings
 * Tabulator itself takes: the table's `options` as they are, its `height`, and its columns with each
 * `label` as Tabulator's `title` (a column group's own columns too).
 */

/** One column of a table's config: its `label`, and any Tabulator column setting under its own name. */
export interface ConfigColumn {
  label?: string;
  columns?: ConfigColumn[];
  [setting: string]: unknown;
}

/** A table's config: what is its own, and Tabulator's `options` as they are. */
export interface TabulatorConfig {
  height?: string | number;
  clicksFilter?: boolean;
  /** The currency of its money that names none. */
  currency?: string;
  /** A row under the others with the total of each column that adds up. */
  totals?: boolean;
  hiddenColumns?: string[];
  /** The columns that come first, in this order. */
  columnOrder?: string[];
  options?: Record<string, unknown>;
  columns?: ConfigColumn[];
}

function tabulatorColumn(column: ConfigColumn): Record<string, unknown> {
  const { label, columns, ...settings } = column;
  return {
    ...settings,
    ...(label === undefined ? {} : { title: label }),
    ...(columns === undefined ? {} : { columns: columns.map(tabulatorColumn) }),
  };
}

/** Tabulator's own settings for a table's config. */
export function tabulatorSettingsOf(config: TabulatorConfig): Record<string, unknown> {
  return {
    ...(config.options ?? {}),
    ...(config.height === undefined ? {} : { height: config.height }),
    ...(config.columns?.length ? { columns: config.columns.map(tabulatorColumn) } : {}),
  };
}
