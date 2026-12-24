// What a person, or the cube, says of one column: its title and how its cells are written (`cell-format.ts`). Kept on the
// widget as `displayConfig.columnSettings`, by the name of the column. What nobody said is not in here.
import type { VisualQuery } from "@/lib/stores/canvas-store";
import type { CellFormat, DateUnit } from "./cell-format";
import { nameForReader } from "./column-titles";

export interface ColumnSettings extends CellFormat {
  /** Its header, instead of its name. */
  columnTitle?: string;
}

export type ColumnSettingsMap = Record<string, ColumnSettings>;

/** What a column is called in front of a reader: what is said of it, else its name the way a reader writes it. */
export function titleOfColumn(field: string, settings: ColumnSettingsMap | undefined): string {
  return settings?.[field]?.columnTitle || nameForReader(field);
}

/**
 * How the columns of a table or a record are to be written, as `<rb-tabulator>` and `<rb-detail>` take it: what is said of
 * each, over how fine the question groups its dates. The published page gets the same (`DashboardFileGenerator.java`).
 */
export function saidFormats(settings: ColumnSettingsMap | undefined, query: VisualQuery | undefined): Record<string, CellFormat> {
  const out: Record<string, CellFormat> = {};
  for (const [field, unit] of Object.entries(query?.groupByBuckets ?? {})) {
    if (unit && query?.groupBy.includes(field)) out[field] = { dateUnit: unit as DateUnit };
  }
  for (const [field, { columnTitle: _title, ...said }] of Object.entries(settings ?? {})) out[field] = { ...out[field], ...said };
  return out;
}
