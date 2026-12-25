// The data of a widget, made for a rule test the way the canvas makes it: from the question and its rows.
import type { DataSource, VisualQuery, WidgetType } from "@/lib/stores/canvas-store";
import type { QueryResult, TableSchema } from "@/lib/explore-data/types";
import { factsOf, questionOf, readWidgetData, type WidgetFacts } from "@/lib/explore-data/widget-data";
import { CHART_KINDS, DATA_TYPES, whatChartLacks, whatItLacks, type ChartKind } from "@/lib/explore-data/smart-defaults";

type Row = Record<string, unknown>;

export const answer = (data: Row[], totalRows = data.length): QueryResult => ({ data, totalRows });

/** The data of a widget after its query ran; `result` null is before. */
export function factsAbout(source: DataSource, result: QueryResult | null, table: TableSchema | null): WidgetFacts {
  const data = readWidgetData(result, questionOf({ dataSource: source }), table);
  if (!data) throw new Error("nothing is known of this data");
  return factsOf({ ...data, dataSource: source }, result)!;
}

const visual = (table: TableSchema, query: Partial<VisualQuery>): DataSource => ({
  mode: "visual",
  visualQuery: { table: table.tableName, filters: [], summarize: [], groupBy: [], sort: [], limit: 1000, ...query },
});

/** A table a person has just put on the canvas: its rows, listed. */
export const opened = (table: TableSchema, rows: Row[] | null): WidgetFacts => factsAbout(visual(table, {}), rows && answer(rows), table);

/** A question asked in the Visual tab. */
export const asked = (table: TableSchema, query: Partial<VisualQuery>, result: QueryResult): WidgetFacts =>
  factsAbout(visual(table, query), result, table);

/** The answer of a query in SQL, of which only the rows are known. */
export const bySql = (result: QueryResult): WidgetFacts => factsAbout({ mode: "sql", generatedSql: "SELECT * FROM answers" }, result, null);

/** The types the panel leaves enabled for this data, in its own order. */
export const fitting = (f: WidgetFacts): WidgetType[] => DATA_TYPES.filter((type) => whatItLacks(type, f) === null);

/** The kinds of chart the panel leaves enabled for this data, in its own order. */
export const fittingCharts = (f: WidgetFacts): ChartKind[] => CHART_KINDS.filter((kind) => whatChartLacks(kind, f) === null);

const COUNTRIES = ["Germany", "USA", "Sweden", "France", "UK", "Mexico", "Austria", "Argentina", "Venezuela", "Italy"];

/** Rows for a table: as many different values per column as `different` says, else another one in every row. */
export function rowsFor(table: TableSchema, count: number, different: Record<string, number> = {}): Row[] {
  return Array.from({ length: count }, (_, row) => Object.fromEntries(table.columns.map(({ columnName, typeName }) => {
    // A column nobody filled.
    if (different[columnName] === 0) return [columnName, null];
    const n = row % (different[columnName] ?? count);
    if (/^(DATE|TIMESTAMP)/.test(typeName)) return [columnName, new Date(Date.UTC(2024, 0, 1 + n)).toISOString().slice(0, 10)];
    if (/^BOOLEAN/.test(typeName)) return [columnName, n % 2 === 0];
    if (/^(VARCHAR|CLOB)/.test(typeName)) return [columnName, /country/i.test(columnName) ? COUNTRIES[n % COUNTRIES.length] : `${columnName} ${n}`];
    return [columnName, n + 1];
  })));
}
