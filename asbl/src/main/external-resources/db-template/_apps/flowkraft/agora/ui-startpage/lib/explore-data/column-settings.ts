// What a person, or the cube, says of one column of a table, a record or a pivot: its title, how its cells are written (`cell-format.ts`)
// and, in a table, its highlight, its total and its width. Kept on the widget as `displayConfig.columnSettings`, by the name of
// the column. What nobody said is not in here: `<rb-tabulator>` and `<rb-detail>` read it off the column.
import type { VisualQuery, WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import type { CellFormat, DateUnit } from "./cell-format";
import { nameForReader } from "./column-titles";
import { inShownNames } from "./sql-builder";
import { drawnWith } from "./widget-settings";

/** A color scale, a bar in each cell, or a color for the numbers above or below `value`, their average when it is not said. */
export type HighlightKind = "scale" | "bars" | "above" | "below";
export interface Highlight { kind: HighlightKind; value?: number; color?: string }

export interface ColumnSettings extends CellFormat {
  /** Its header, instead of its name. */
  columnTitle?: string;
  highlight?: Highlight;
  /** What stands under it while the table has totals; its sum, where it adds up, without a word. */
  total?: "sum" | "avg" | "none";
  /** In pixels; a column without one is as wide as what it holds. */
  width?: number;
}

export type ColumnSettingsMap = Record<string, ColumnSettings>;

/** What a column is called in front of a reader: what is said of it, else its name the way a reader writes it. */
export function titleOfColumn(field: string, settings: ColumnSettingsMap | undefined): string {
  return settings?.[field]?.columnTitle || nameForReader(field);
}

/** In the middle of a sentence: "Total amount" is "total amount", "Order Status" is "order status", and "ShipCountry" or "SKU" stays. */
export const inText = (name: string) => name.replace(/(^|\s)([A-Z])(?=[a-z]+(\s|$))/g, (_, gap: string, letter: string) => gap + letter.toLowerCase());

/** How fine a question groups each of its dates: a column of these is written so, whatever else is said of it. */
export function askedFormats(query: VisualQuery | undefined): Record<string, CellFormat> {
  const [units, groups] = query?.kind === "cube"
    ? [query.cubeSelection?.granularities, query.cubeSelection?.dimensions.map((d) => d.split(".")[0])]
    : query ? [inShownNames(query).groupByBuckets, inShownNames(query).groupBy] : [];
  return Object.fromEntries(Object.entries(units ?? {})
    .filter(([field, unit]) => unit && groups?.includes(field))
    .map(([field, unit]) => [field, { dateUnit: unit as DateUnit }]));
}

/** What is said of the columns of a table or a record, over how fine the question groups its dates. The published page gets the
 *  same (`saidOfColumns` in `DashboardFileGenerator.java`). */
export function saidOfColumns(settings: ColumnSettingsMap | undefined, query: VisualQuery | undefined): ColumnSettingsMap {
  const out: ColumnSettingsMap = askedFormats(query);
  for (const [field, said] of Object.entries(settings ?? {})) out[field] = { ...out[field], ...said };
  return out;
}

/** The settings of a widget with these ones of one column; a column of which nothing is said has none. */
export function withColumnSettings(config: WidgetDisplayConfig, field: string, change: ColumnSettings | undefined): WidgetDisplayConfig {
  const { [field]: own, ...others } = (config.columnSettings as ColumnSettingsMap | undefined) ?? {};
  const next = Object.fromEntries(Object.entries({ ...own, ...change }).filter(([, v]) => v !== undefined && v !== "" && v !== false));
  const isSaid = change !== undefined && Object.keys(next).length > 0;
  return { ...config, columnSettings: isSaid ? { ...others, [field]: next } : others };
}

/** What is said of the columns in the two words a record and a pivot take it in: the title of each apart from how its values are
 *  written. The published page gets the same (`putTitlesAndFormats` in `DashboardFileGenerator.java`). */
export function titlesAndFormats(
  config: WidgetDisplayConfig | undefined, query: VisualQuery | undefined,
): { columnTitles: Record<string, string>; columnFormats: Record<string, CellFormat> } {
  const [columnTitles, columnFormats]: [Record<string, string>, Record<string, CellFormat>] = [{}, {}];
  for (const [field, { columnTitle, highlight: _h, total: _t, width: _w, ...how }] of Object.entries(saidOfColumns(config?.columnSettings as ColumnSettingsMap | undefined, query))) {
    if (columnTitle) columnTitles[field] = columnTitle;
    if (Object.keys(how).length > 0) columnFormats[field] = how;
  }
  return { columnTitles, columnFormats };
}

/** A record as `<rb-detail>` draws it, here and on the published page. */
export function recordDrawnWith(config: WidgetDisplayConfig | undefined, query: VisualQuery | undefined): Record<string, unknown> {
  return { ...drawnWith(config), ...titlesAndFormats(config, query) };
}
