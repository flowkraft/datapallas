// Which columns a table or a record shows, and in which order.
//
// Which ones is chosen in one place, the Data tab: a list of rows asks for the columns whose names are clicked there (`query.columns`),
// a question that groups shows what it groups by and sums. SQL and scripts have no such names, so their columns are shown and hidden in
// the Display tab, with the word `hiddenColumns`. The order is `columnOrder`. Both words are a record's in its settings, a table's in its DSL.
import type { WidgetDisplayConfig, WidgetType } from "@/lib/stores/canvas-store";
import { listedColumns, tableOf, withTableKey, withTableOption, type AutoColumnDefinition } from "./dsl-sync/tabulator-mapping";

export interface ShownColumn { field: string; isHidden: boolean }

/** What Tabulator's own words say of a few columns, when they are listed. */
const definitionsOf = (config: WidgetDisplayConfig): AutoColumnDefinition[] => {
  const given = tableOf(config).options?.autoColumnsDefinitions;
  return Array.isArray(given) ? given : [];
};

/** The columns of the data (`fields`), in the order they stand in. A table whose author listed its columns has only those. */
export function shownColumns(type: WidgetType, config: WidgetDisplayConfig, fields: string[]): ShownColumn[] {
  const isTable = type === "tabulator";
  const said: { hiddenColumns?: unknown; columnOrder?: unknown } = isTable ? tableOf(config) : config;
  const hidden = new Set((said.hiddenColumns as string[] | undefined) ?? []);
  if (isTable) for (const d of definitionsOf(config)) if (d.visible === false) hidden.add(d.field);
  const order = (said.columnOrder as string[] | undefined) ?? [];
  const place = (field: string) => (order.includes(field) ? order.indexOf(field) : order.length);
  return ((isTable && listedColumns(tableOf(config))) || fields)
    .filter((field) => fields.includes(field))
    .sort((a, b) => place(a) - place(b))
    .map((field) => ({ field, isHidden: hidden.has(field) }));
}

/**
 * The columns a list of rows shows, of those its question asks for (`asked`): what is hidden besides, as the ids of a record, is not
 * among them. null for a table whose author listed its columns in code: there is nothing to choose by clicks.
 */
export function chosenColumns(type: WidgetType, config: WidgetDisplayConfig, asked: string[]): string[] | null {
  if (type === "tabulator" && listedColumns(tableOf(config))) return null;
  const hidden = shownColumns(type, config, asked).filter((c) => c.isHidden).map((c) => c.field);
  return asked.filter((field) => !hidden.includes(field));
}

/** The settings with these columns hidden and all others in sight. */
export function withHidden(type: WidgetType, config: WidgetDisplayConfig, hiddenColumns: string[]): WidgetDisplayConfig {
  if (type !== "tabulator") return { ...config, hiddenColumns };
  let table = withTableKey(tableOf(config), "hiddenColumns", hiddenColumns);
  if (definitionsOf(config).some((d) => d.visible === false)) {
    const definitions = definitionsOf(config).map(({ visible: _visible, ...d }) => d).filter((d) => Object.keys(d).length > 1);
    table = withTableOption(table, "autoColumnsDefinitions", definitions.length > 0 ? definitions : undefined);
  }
  return { ...config, dslConfig: table };
}

export function withColumnOrder(type: WidgetType, config: WidgetDisplayConfig, columnOrder: string[]): WidgetDisplayConfig {
  return type === "tabulator" ? { ...config, dslConfig: withTableKey(tableOf(config), "columnOrder", columnOrder) } : { ...config, columnOrder };
}
