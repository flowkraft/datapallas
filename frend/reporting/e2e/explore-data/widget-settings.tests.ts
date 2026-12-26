// The settings of a widget that are in force (`lib/explore-data/widget-settings.ts`), worked out from its data
// (`lib/explore-data/widget-data.ts`): what a person set stays, the rest follows the data, and nothing of another query,
// another type or another widget is left. The panel, the widget and the published dashboard all read what is decided here.

import type { DataSource, VisualQuery, WidgetDisplayConfig, WidgetType } from "@/lib/stores/canvas-store";
import type { ColumnSchema, QueryResult, TableSchema } from "@/lib/explore-data/types";
import { factsOf, questionOf, readWidgetData, type WidgetFacts } from "@/lib/explore-data/widget-data";
import {
  changesOwnSettings, isPickedFromData, limitOf, ownSettings, pickedAgain, problemOf, settingsForType, settle, tileDrawnWith, tileTitle, withNone, withoutColumns,
  withPersonsChanges,
} from "@/lib/explore-data/widget-settings";
import { withAxisEnd } from "@/lib/explore-data/chart-settings";
import { bestType } from "@/lib/explore-data/smart-defaults";

const column = (columnName: string, typeName: string): ColumnSchema => ({ columnName, typeName, isNullable: true });
const SALES: TableSchema = {
  tableName: "sales", tableType: "TABLE", primaryKeyColumns: ["order_id"],
  columns: [
    column("order_id", "INTEGER"), column("order_date", "DATE"), column("region", "VARCHAR"), column("category", "VARCHAR"),
    column("country", "VARCHAR"), column("quantity", "INTEGER"), column("amount", "DECIMAL(12,2)"), column("discount", "DECIMAL(12,2)"),
  ],
};
type Sum = VisualQuery["summarize"][number];
const sum = (field: string, aggregation = "sum"): Sum => ({ aggregation, field }) as Sum;
const ask = (query: Partial<VisualQuery>): DataSource =>
  ({ mode: "visual", connectionId: "c", visualQuery: { table: "sales", filters: [], summarize: [], groupBy: [], sort: [], limit: 1000, ...query } }) as unknown as DataSource;
const bySql: DataSource = { mode: "sql", connectionId: "c", generatedSql: "SELECT 1" } as unknown as DataSource;
const answer = (...data: Record<string, unknown>[]) => ({ data, totalRows: data.length }) as unknown as QueryResult;

/** The data of a widget after its query ran. */
function facts(source: DataSource, result: QueryResult | null, table: TableSchema | null = SALES): WidgetFacts {
  const data = readWidgetData(result, questionOf({ dataSource: source }), table);
  if (!data) throw new Error("nothing is known of this data");
  return factsOf({ ...data, dataSource: source }, result)!;
}
const names = (columns: ColumnSchema[]) => columns.map((c) => c.columnName);

const byRegion = facts(ask({ groupBy: ["region"], summarize: [sum("amount")] }),
  answer({ region: "North", amount_sum: 10 }, { region: "South", amount_sum: 20 }));
const byMonth = facts(ask({ groupBy: ["order_date"], groupByBuckets: { order_date: "month" }, summarize: [sum("amount"), sum("quantity")] } as Partial<VisualQuery>),
  answer({ order_date: "2026-01-01", amount_sum: 10, quantity_sum: 1 }, { order_date: "2026-02-01", amount_sum: 20, quantity_sum: 2 }));
const byRegionAndCategory = facts(ask({ groupBy: ["region", "category"], summarize: [sum("amount")] }),
  answer({ region: "North", category: "A", amount_sum: 10 }, { region: "North", category: "B", amount_sum: 5 },
    { region: "South", category: "A", amount_sum: 20 }, { region: "South", category: "B", amount_sum: 7 }));
const total = facts(ask({ summarize: [sum("amount")] }), answer({ amount_sum: 30 }));

interface ChartDsl { type?: string; bubbleSizeField?: string; options?: unknown; data?: { labelField?: string; seriesField?: string; datasets?: { field: string; label?: string; borderColor?: string }[] } }
const chart = (config: WidgetDisplayConfig) => (config.dslConfig ?? {}) as ChartDsl;
const lines = (config: WidgetDisplayConfig) => (chart(config).data?.datasets ?? []).map((d) => d.field);
interface PivotDsl { rows: string[]; cols: string[]; values: string[]; aggregation?: string; rowOrder?: string; colOrder?: string }
const pivot = (config: WidgetDisplayConfig) => config.dslConfig as unknown as PivotDsl;
/** A person changes settings in the panel, then the data is read again. */
function person(type: WidgetType, config: WidgetDisplayConfig, change: WidgetDisplayConfig, data: WidgetFacts): WidgetDisplayConfig {
  return settle(type, withPersonsChanges(config, { ...config, ...change }), data);
}

describe("WIDGET DATA — what is known of a widget's data", () => {
  it("the table's own columns keep their types, sums are numbers, groups name things", () => {
    expect(names(byRegion.dims)).toEqual(["region"]);
    expect(names(byRegion.numbers)).toEqual(["amount_sum"]);
    expect(byMonth.columns.map((c) => c.typeName)).toEqual(["DATE", "DOUBLE", "DOUBLE"]);
    expect(byMonth.shape.dims[0].kind).toBe("temporal");
  });
  it("a number the question groups by names things", () => {
    const f = facts(ask({ groupBy: ["quantity"], summarize: [sum("amount")] }), answer({ quantity: 1, amount_sum: 10 }, { quantity: 2, amount_sum: 5 }));
    expect(names(f.dims)).toEqual(["quantity"]);
    expect(names(f.numbers)).toEqual(["amount_sum"]);
  });
  it("the latest date of a column is a date, not a number", () => {
    const f = facts(ask({ groupBy: ["region"], summarize: [sum("order_date", "max"), sum("amount")] }),
      answer({ region: "North", order_date_max: "2026-03-01", amount_sum: 1 }));
    expect(names(f.numbers)).toEqual(["amount_sum"]);
  });
  it("a month of the year is a name, not a time line", () => {
    const f = facts(ask({ groupBy: ["order_date"], groupByBuckets: { order_date: "month-of-year" }, summarize: [sum("amount")] } as Partial<VisualQuery>),
      answer({ order_date: 1, amount_sum: 1 }, { order_date: 2, amount_sum: 2 }));
    expect(Array.from(f.extractions)).toEqual(["order_date"]);
  });
  it("without rows the question alone tells the columns, so a filter that finds nothing changes nothing", () => {
    const query = ask({ groupBy: ["region"], summarize: [sum("amount")] });
    const none = readWidgetData(answer(), query.visualQuery, SALES)!;
    expect(names(none.columns)).toEqual(["region", "amount_sum"]);
    const f = factsOf({ ...none, dataSource: query }, answer())!;
    expect(settle("chart", settle("chart", {}, byRegion), f)).toEqual(settle("chart", {}, byRegion));
  });
  it("SQL is told by its rows: numbers, dates and names, also when the first row has holes", () => {
    const f = facts(bySql, answer({ day: null, city: "Bern", people: null }, { day: "2026-01-01", city: "Basel", people: 5 }), null);
    expect(f.columns.map((c) => c.typeName)).toEqual(["TIMESTAMP", "VARCHAR", "DOUBLE"]);
    expect(names(f.numbers)).toEqual(["people"]);
  });
  it("SQL that has not run says nothing", () => {
    expect(readWidgetData(null, undefined, null)).toBeNull();
    expect(readWidgetData(answer(), undefined, null)).toBeNull();
  });
  it("an answer to the question before is not counted", () => {
    const query = ask({ groupBy: ["region"], summarize: [sum("amount")] });
    const data = readWidgetData(null, query.visualQuery, SALES)!;
    expect(factsOf({ ...data, dataSource: query }, answer({ category: "A", amount_sum: 1 }))!.cardinality).toEqual({});
  });
});

describe("WIDGET SETTINGS — the same data gives the same settings, whatever was there before", () => {
  const TYPES: WidgetType[] = ["value", "gauge", "progress", "trend", "sankey", "map", "detail", "tabulator", "chart", "pivot", "html"];
  const DATA = { byRegion, byMonth, byRegionAndCategory, total };

  it("A, then B, then A: for every type and every pair of questions", () => {
    for (const type of TYPES) {
      for (const [a, first] of Object.entries(DATA)) {
        const start = settle(type, {}, first);
        // The ends of a gauge stay while the number is between them: a filter moves the needle, not the scale.
        if (type === "gauge") continue;
        for (const [b, second] of Object.entries(DATA)) {
          const there = settle(type, start, second, first.columns);
          expect(there).withContext(`${type}: ${b} after ${a}`).toEqual(settle(type, {}, second));
          expect(settle(type, there, first, second.columns)).withContext(`${type}: ${a}, ${b}, ${a}`).toEqual(start);
        }
      }
    }
  });
  it("one type, then another, then the first again: for every pair of types", () => {
    for (const a of TYPES) {
      const start = settle(a, { widgetTitle: "Sales" }, byRegionAndCategory);
      for (const b of TYPES) {
        const other = settle(b, settingsForType(b, start), byRegionAndCategory);
        expect(other).withContext(`${b} after ${a}`).toEqual(settle(b, { widgetTitle: "Sales" }, byRegionAndCategory));
        expect(settle(a, settingsForType(a, other), byRegionAndCategory)).withContext(`${a}, ${b}, ${a}`).toEqual(start);
      }
    }
  });
  it("says nothing new the second time, so nothing is written and nothing is drawn again", () => {
    for (const type of TYPES) {
      const once = settle(type, {}, byRegionAndCategory);
      expect(settle(type, once, byRegionAndCategory)).withContext(type).toBe(once);
    }
  });
  it("leaves the settings alone while the data is not known", () => {
    const config = { field: "amount_sum" };
    expect(settle("value", config, null)).toBe(config);
  });
});

describe("WIDGET SETTINGS — a person's choice stays, the rest follows the data", () => {
  it("a sum added later is drawn too, until the person chose the lines", () => {
    const one = facts(ask({ groupBy: ["order_date"], groupByBuckets: { order_date: "month" }, summarize: [sum("amount")] } as Partial<VisualQuery>),
      answer({ order_date: "2026-01-01", amount_sum: 10 }, { order_date: "2026-02-01", amount_sum: 20 }));
    const start = settle("chart", {}, one);
    expect(lines(start)).toEqual(["amount_sum"]);
    expect(lines(settle("chart", start, byMonth, one.columns))).toEqual(["amount_sum", "quantity_sum"]);

    const chosen = person("chart", settle("chart", {}, byMonth), { dslConfig: { ...chart(settle("chart", {}, byMonth)), data: { labelField: "order_date", datasets: [{ field: "quantity_sum" }] } } as never }, byMonth);
    expect(isPickedFromData(chosen, "chartY")).toBeFalse();
    expect(lines(settle("chart", chosen, byMonth))).toEqual(["quantity_sum"]);
    expect(isPickedFromData(chosen, "chartX")).withContext("the X axis was not touched").toBeTrue();
  });
  it("a number that is added joins the ones the person chose, where there is room for it", () => {
    const by = (groupBy: string[], fields: string[], times: number[] = [1, 1, 1]) => facts(ask({ groupBy, summarize: fields.map((field) => sum(field)) }),
      answer(...["North", "South"].flatMap((region) => (groupBy.includes("category") ? ["A", "B"] : ["A"]).map((category, i) => ({
        region, ...(groupBy.includes("category") ? { category } : {}), ...Object.fromEntries(fields.map((field, at) => [`${field}_sum`, (10 + i) * times[at]])),
      })))));
    const set = (type: string, fields: string[], data: object = {}): WidgetDisplayConfig => ({ dslConfig: { type, data: { labelField: "region", ...data, datasets: fields.map((field) => ({ field, borderColor: "#f00" })) } } });
    const one = by(["region"], ["amount"]), two = by(["region"], ["amount", "discount"]), three = by(["region"], ["amount", "discount", "quantity"]);
    const start = settle("chart", set("bar", ["amount_sum"]), one, one.columns), after = settle("chart", start, two, one.columns);
    expect(chart(after).data!.datasets).toEqual([{ field: "amount_sum", borderColor: "#f00" }, { field: "discount_sum" }]);
    expect(isPickedFromData(after, "chartY")).withContext("they are the person's still").toBeFalse();
    expect(settle("chart", after, two, two.columns)).withContext("asked again").toBe(after);
    expect(lines(settle("chart", after, one, two.columns))).withContext("and out again").toEqual(["amount_sum"]);

    // One they took out of the chart stays out, whenever the question is asked again and whatever joins next.
    const without = settle("chart", set("bar", ["amount_sum"]), two, two.columns);
    expect(lines(without)).toEqual(["amount_sum"]);
    expect(lines(settle("chart", without, three, two.columns))).toEqual(["amount_sum", "quantity_sum"]);
    expect(lines(settle("chart", set("bar", ["amount_sum"]), two))).withContext("a canvas that is opened").toEqual(["amount_sum"]);

    // No room: the colors stand for another name, and a pie has one number.
    const colored = by(["region", "category"], ["amount"]), coloredTwo = by(["region", "category"], ["amount", "discount"]);
    for (const [type, data, before, now] of [["bar", { seriesField: "category" }, colored, coloredTwo], ["pie", {}, one, two]] as [string, object, WidgetFacts, WidgetFacts][]) {
      expect(lines(settle("chart", settle("chart", set(type, ["amount_sum"], data), before, before.columns), now, before.columns))).withContext(type).toEqual(["amount_sum"]);
    }

    // A number of quite another size has an axis of its own, as in a new chart, and the kind the data picks goes along.
    const far = by(["region"], ["amount", "discount"], [1000, 1]), picked = settle("chart", { ...set("bar", ["amount_sum"]), _auto_chartType: true }, by(["region"], ["amount"], [1000]), one.columns);
    const joined = settle("chart", picked, far, one.columns), anew = settle("chart", {}, far);
    expect([chart(joined).type, (chart(joined).data!.datasets as { yAxisID?: string }[]).map((d) => d.yAxisID)]).toEqual([chart(anew).type, (chart(anew).data!.datasets as { yAxisID?: string }[]).map((d) => d.yAxisID)]);
    expect(chart(joined).type).toBe("combo");
  });
  it("a name given to a line does not freeze the lines, and it is kept", () => {
    const start = settle("chart", {}, byRegion);
    const dsl = chart(start);
    const named = person("chart", start, { dslConfig: { ...dsl, data: { ...dsl.data, datasets: [{ field: "amount_sum", label: "Sales", borderColor: "#f00" }] } } as never }, byRegion);
    expect(isPickedFromData(named, "chartY")).toBeTrue();
    expect(chart(settle("chart", named, byMonth, byRegion.columns)).data!.datasets![0]).toEqual({ field: "amount_sum", label: "Sales", borderColor: "#f00" });
  });
  it("a sum that became an average keeps its place, and so does what the person set around it", () => {
    const average = facts(ask({ groupBy: ["region"], summarize: [sum("amount", "avg")] }), answer({ region: "North", amount_avg: 1 }, { region: "South", amount_avg: 2 }));
    const picked = person("gauge", settle("gauge", {}, byRegion), { field: "amount_sum", max: 100 }, byRegion);
    const own = { ...picked };
    delete own._auto_field;
    const after = settle("gauge", own, average, byRegion.columns);
    expect(after.field).toBe("amount_avg");
    expect(after.max).toBe(100);
  });
  it("a column that is gone, with several that could take its place, is asked for", () => {
    const own = { field: "discount_sum" };
    const after = settle("value", own, byMonth, [...byMonth.columns, column("discount_sum", "DOUBLE")]);
    expect(after.field).toBe("discount_sum");
    expect(problemOf("value", after, total)?.says).toBe('"discount_sum" is not in the data any more. Pick another column in the panel on the right.');
  });
  it("one of two chosen lines is gone: the other one stays", () => {
    const own = { dslConfig: { type: "line", data: { labelField: "order_date", datasets: [{ field: "amount_sum" }, { field: "gone_sum" }] } } } as unknown as WidgetDisplayConfig;
    expect(lines(settle("chart", own, byMonth, byMonth.columns))).toEqual(["amount_sum"]);
  });
  it("only what the person changed becomes theirs", () => {
    const start = settle("trend", {}, byMonth);
    const after = withPersonsChanges(start, { ...start, format: "currency" });
    expect(isPickedFromData(after, "format")).toBe(start.format === "currency");
    expect(isPickedFromData(after, "field")).toBeTrue();
    expect(isPickedFromData(after, "dateField")).toBeTrue();
  });
  it("a cube its viewers ask themselves gets no title from its first question, and keeps the one a person gave it", () => {
    const cube = (showInDashboard?: boolean) => facts(
      ask({ kind: "cube", cubeId: "sales", table: "", showInDashboard, cubeSelection: { dimensions: ["CategoryName"], measures: ["Revenue"], filters: [{ member: "ShipCountry", operator: "in", values: ["Germany"] }] } } as Partial<VisualQuery>),
      answer({ CategoryName: "Beverages", Revenue: 10 }, { CategoryName: "Produce", Revenue: 5 }), null);
    for (const type of ["tabulator", "chart", "pivot"] as const) {
      const frozen = settle(type, {}, cube());
      expect(frozen.widgetTitle).withContext(type).toBe("Revenue by category name (Germany)");
      const live = settle(type, frozen, cube(true));
      expect([live.widgetTitle, isPickedFromData(live, "widgetTitle")]).withContext(`${type}, the cube itself`).toEqual([undefined, false]);
      expect(settle(type, live, cube()).widgetTitle).withContext(`${type}, an answer again`).toBe("Revenue by category name (Germany)");
      expect(settle(type, { widgetTitle: "Ask away" }, cube(true)).widgetTitle).toBe("Ask away");
    }
  });
  it("a title is not a choice of how to draw, a column is", () => {
    const start = settle("value", {}, total);
    expect(changesOwnSettings("value", start, { ...start, widgetTitle: "Sales" })).toBeFalse();
    expect(changesOwnSettings("value", start, { ...start, prefix: "~" })).toBeTrue();
    const drawn = settle("chart", {}, byRegion);
    expect(changesOwnSettings("chart", drawn, { ...drawn, dslConfig: { ...chart(drawn), type: "pie" } as never })).toBeTrue();
  });
});

describe("WIDGET SETTINGS — another type", () => {
  it("keeps the person's column, format and title, and nothing of the type before", () => {
    const gauge = { widgetTitle: "Sales", field: "quantity_sum", max: 500, bands: [{ to: 5 }, {}], _auto_format: true } as unknown as WidgetDisplayConfig;
    expect(settle("value", settingsForType("value", gauge), byMonth)).toEqual(jasmine.objectContaining({ widgetTitle: "Sales", field: "quantity_sum" }));
    expect(Object.keys(settingsForType("value", gauge)).sort()).toEqual(["field", "widgetTitle"]);
  });
  it("keeps what the columns are called and how they are written, whatever draws them", () => {
    const columnSettings = { amount_sum: { columnTitle: "Revenue", format: "currency", currency: "EUR" } };
    const types = ["chart", "trend", "gauge", "sankey", "map", "progress", "detail", "pivot", "value", "html", "tabulator"] as const;
    let config = settle("tabulator", { columnSettings }, byMonth);
    for (const type of types) {
      config = settle(type, settingsForType(type, config, type === "chart" ? { dslConfig: undefined } : {}), byMonth);
      expect(config.columnSettings).withContext(type).toEqual(columnSettings);
    }
    expect(tileTitle(settle("trend", settingsForType("trend", config), byMonth))).toBe("Revenue");
  });
  it("gives back what the widget had as that type", () => {
    const gauge = settle("gauge", { field: "amount_sum", max: 500 }, byMonth);
    const back = settle("gauge", settingsForType("gauge", settle("chart", settingsForType("chart", gauge), byMonth), ownSettings("gauge", gauge)), byMonth);
    expect(back).toEqual(gauge);
  });
  it("a chart's map is not read as a table's or a pivot's", () => {
    const drawn = settle("chart", {}, byRegion);
    const table = settle("tabulator", { dslConfig: drawn.dslConfig }, byRegion);
    expect(table.dslConfig as unknown).toEqual({ options: { layout: "fitColumns", autoColumns: true } });
    expect(pivot(settle("pivot", { dslConfig: drawn.dslConfig }, byRegion)).rows).toEqual(["region"]);
    expect(chart(settle("chart", { dslConfig: table.dslConfig }, byRegion))).toEqual(chart(drawn));
  });
});

describe("WIDGET SETTINGS — chart", () => {
  it("rows named by two columns are drawn with both", () => {
    const two = settle("chart", {}, byRegionAndCategory);
    expect(chart(two).data!.labelField).toBe("region");
    expect(chart(two).data!.seriesField).toBe("category");
    expect(lines(two)).toEqual(["amount_sum"]);
  });
  it("the column that takes the place of one that is gone does not give the colors too", () => {
    const turned = person("chart", settle("chart", {}, byRegionAndCategory),
      { dslConfig: { type: "bar", data: { labelField: "category", seriesField: "region", datasets: [{ field: "amount_sum" }] } } as never }, byRegionAndCategory);
    expect([chart(turned).data!.labelField, chart(turned).data!.seriesField]).toEqual(["category", "region"]);
    const left = settle("chart", turned, byRegion);
    expect([chart(left).data!.labelField, chart(left).data!.seriesField]).toEqual(["region", undefined]);
  });
  it("time goes along X, whatever comes first", () => {
    const f = facts(ask({ groupBy: ["region", "order_date"], groupByBuckets: { order_date: "month" }, summarize: [sum("amount")] } as Partial<VisualQuery>),
      answer({ region: "North", order_date: "2026-01-01", amount_sum: 1 }, { region: "South", order_date: "2026-01-01", amount_sum: 2 }));
    expect(chart(settle("chart", {}, f)).data).toEqual(jasmine.objectContaining({ labelField: "order_date", seriesField: "region" }));
  });
  it("the months of the years stand beside each other, a line for each year", () => {
    const months = Array.from({ length: 24 }, (_, i) => ({ order_date: (i % 12) + 1, order_year: `${2025 + Math.floor(i / 12)}-01-01`, amount_sum: i }));
    const f = facts(ask({ groupBy: ["order_date", "order_year"], groupByBuckets: { order_date: "month-of-year", order_year: "year" }, summarize: [sum("amount")],
      computed: [{ name: "order_year", left: "", operator: "", right: "", formula: "order_date" }] } as unknown as Partial<VisualQuery>), answer(...months));
    const drawn = settle("chart", {}, f);
    expect(chart(drawn)).toEqual(jasmine.objectContaining({ type: "line", data: jasmine.objectContaining({ labelField: "order_date", seriesField: "order_year" }) }));
    expect(drawn.widgetTitle).toBe("Amount by month of the year and order year");
  });
  it("points stand at two numbers, a bubble has a third for its size", () => {
    const f = facts(ask({ groupBy: ["region"], summarize: [sum("amount"), sum("quantity"), sum("discount")] }),
      answer({ region: "North", amount_sum: 1, quantity_sum: 2, discount_sum: 3 }));
    const bubble = settle("chart", { dslConfig: { type: "bubble" } as never }, f);
    expect(chart(bubble).data!.labelField).toBe("amount_sum");
    expect(lines(bubble)).toEqual(["quantity_sum"]);
    expect(chart(bubble).bubbleSizeField).toBe("discount_sum");
    const bar = person("chart", bubble, { dslConfig: { ...chart(bubble), type: "bar" } as never }, f);
    expect(chart(bar).data!.labelField).toBe("region");
    expect(chart(bar).bubbleSizeField).toBeUndefined();
  });
  it("points do not stand twice at the same number, whichever one the person takes", () => {
    const f = facts(ask({ groupBy: ["region"], summarize: [sum("amount"), sum("quantity")] }),
      answer({ region: "North", amount_sum: 1, quantity_sum: 2 }, { region: "South", amount_sum: 3, quantity_sum: 4 }));
    const scatter = person("chart", settle("chart", { dslConfig: { type: "scatter" } as never }, f),
      { dslConfig: { type: "scatter", data: { labelField: "amount_sum", datasets: [{ field: "amount_sum" }] } } as never }, f);
    expect([chart(scatter).data!.labelField, ...lines(scatter)]).toEqual(["quantity_sum", "amount_sum"]);
  });
  it("two columns that name the same thing are not a split: every number is drawn", () => {
    const f = facts(bySql, answer({ sku: "A1", product: "Apple", sold: 5 }, { sku: "B2", product: "Pear", sold: 7 }, { sku: "C3", product: "Plum", sold: 9 }), null);
    expect(chart(settle("chart", {}, f)).data!.seriesField).toBeUndefined();
    expect(lines(settle("chart", {}, f))).toEqual(["sold"]);
  });
  it("without a number there is no line to draw, and it says so", () => {
    const f = facts(bySql, answer({ city: "Bern", land: "CH" }, { city: "Rome", land: "IT" }), null);
    const config = settle("chart", {}, f);
    expect(lines(config)).toEqual([]);
    expect(problemOf("chart", config, f)).toEqual({ says: "A bar chart needs a name or a date, and a number.", instead: { type: "tabulator", called: "table" } });
  });
  it("an axis that starts above every number of today fits them again with one click", () => {
    const f = facts(ask({ groupBy: ["region"], summarize: [sum("amount")] }), answer({ region: "North", amount_sum: 10 }, { region: "South", amount_sum: 30 }));
    const start = settle("chart", {}, f);
    const problem = problemOf("chart", { ...start, dslConfig: withAxisEnd(chart(start) as never, "min", 5000) as never }, f);
    expect(problem?.says).toBe("The axis starts at 5,000, and no number here is above it.");
    expect([problemOf("chart", problem!.fix!.settings, f), chart(problem!.fix!.settings)]).toEqual([null, chart(start)]);
  });
});

describe("WIDGET SETTINGS — pivot", () => {
  it("emptied by hand it stays empty", () => {
    const start = settle("pivot", {}, byRegion);
    const emptied = person("pivot", start, { dslConfig: { ...pivot(start), rows: [], cols: [], values: [] } as never }, byRegion);
    expect([pivot(emptied).rows, pivot(emptied).cols, pivot(emptied).values]).toEqual([[], [], []]);
    expect(settle("pivot", emptied, byRegion)).toBe(emptied);
  });
  it("a laid out pivot keeps its place for a renamed sum, and drops a column that is gone", () => {
    const own = { dslConfig: { type: "table", rows: ["region"], cols: ["category"], values: ["amount_sum"], aggregation: "sum" } } as unknown as WidgetDisplayConfig;
    const average = facts(ask({ groupBy: ["region", "category"], summarize: [sum("amount", "avg")] }), answer({ region: "N", category: "A", amount_avg: 1 }));
    expect(pivot(settle("pivot", own, average, byRegionAndCategory.columns)).values).toEqual(["amount_avg"]);
    expect(pivot(settle("pivot", own, byRegion, byRegionAndCategory.columns)).cols).toEqual([]);
  });
  it("how its cells are summed up is only said where a person says it", () => {
    const start = settle("pivot", {}, byRegionAndCategory);
    expect(pivot(start).aggregation).toBeUndefined();
    const own = person("pivot", start, { dslConfig: { ...pivot(start), aggregation: "maximum" } as never }, byRegionAndCategory);
    expect(pivot(settle("pivot", own, byRegion, byRegionAndCategory.columns)).aggregation).toBe("maximum");
  });
  it("its orders follow the data until a person picks one", () => {
    const f = facts(ask({ groupBy: ["order_date", "region"], groupByBuckets: { order_date: "month" }, summarize: [sum("amount")] } as Partial<VisualQuery>),
      answer(...["2026-01-01", "2026-02-01", "2026-03-01"].flatMap((order_date) => ["North", "South"].map((region, i) => ({ order_date, region, amount_sum: i + 1 })))));
    const start = settle("pivot", {}, f);
    expect([pivot(start).rows, pivot(start).cols, pivot(start).rowOrder, pivot(start).colOrder]).toEqual([["order_date"], ["region"], "key_a_to_z", "value_z_to_a"]);
    const turned = person("pivot", start, { dslConfig: { ...pivot(start), rows: ["region"], cols: ["order_date"] } as never }, f);
    expect([pivot(turned).rowOrder, pivot(turned).colOrder]).toEqual(["value_z_to_a", "key_a_to_z"]);
    const own = person("pivot", start, { dslConfig: { ...pivot(start), rowOrder: "key_z_to_a" } as never }, f);
    expect(pivot(person("pivot", own, { dslConfig: { ...pivot(own), cols: [] } as never }, f)).rowOrder).toBe("key_z_to_a");
  });
  it("the rows of a table are not laid out: there is a first question to ask, and the panel waits for it", () => {
    const raw = facts(ask({}), answer({ order_id: 1, region: "North", amount: 3 }, { order_id: 2, region: "South", amount: 4 }));
    const start = settle("pivot", {}, raw);
    expect(start).toEqual({});
    expect(problemOf("pivot", start, raw)?.asks).toBe(true);
    expect(pivot(settle("pivot", start, byRegionAndCategory, raw.columns)).values).toEqual(["amount_sum"]);
  });
  it("what is wrong with it can be put right with one click, and the setting is the person's then", () => {
    const start = settle("pivot", {}, byRegion);
    const emptied = person("pivot", start, { dslConfig: { ...pivot(start), rows: [], cols: [], values: [] } as never }, byRegion);
    const again = person("pivot", emptied, problemOf("pivot", emptied, byRegion)!.fix!.settings, byRegion);
    expect(again).withContext("laid out by the data").toEqual(start);
    const bare = person("pivot", start, { dslConfig: { ...pivot(start), values: [] } as never }, byRegion);
    const added = person("pivot", bare, problemOf("pivot", bare, byRegion)!.fix!.settings, byRegion);
    expect([pivot(added).values, isPickedFromData(added, "pivotLayout")]).toEqual([["amount_sum"], false]);
  });
  it("a pivot whose columns are all gone is laid out again", () => {
    const own = { dslConfig: { type: "table", rows: ["old"], cols: ["older"], values: ["oldest"] } } as unknown as WidgetDisplayConfig;
    expect(pivot(settle("pivot", own, byRegion)).rows).toEqual(["region"]);
  });
});

describe("WIDGET SETTINGS — a trend", () => {
  const f = facts(bySql, answer({ month: "2026-10", shipping_cost: 410, sales: 900 }, { month: "2026-11", shipping_cost: 520, sales: 950 }), null);
  const start = settle("trend", {}, f);
  it("more of a cost is worse, and a person can say otherwise", () => {
    expect([start.field, start.higherIsWorse]).toEqual(["shipping_cost", true]);
    const own = person("trend", start, { higherIsWorse: false }, f);
    expect(own.higherIsWorse).toBe(false);
    expect(settle("trend", own, f)).toBe(own);
    expect(person("trend", own, { higherIsWorse: true }, f)).withContext("as the data says it").toEqual(start);
  });
  it("another number has its own good direction", () => {
    const sales = person("trend", start, { field: "sales" }, f);
    expect(sales.higherIsWorse).toBeUndefined();
    const own = person("trend", sales, { higherIsWorse: true }, f);
    expect(own.higherIsWorse).toBe(true);
    expect(settingsForType("gauge", own).higherIsWorse).withContext("a gauge of it knows").toBe(true);
    expect(person("trend", own, { field: "shipping_cost" }, f)).toEqual(jasmine.objectContaining({ higherIsWorse: true, _auto_higherIsWorse: true }));
  });
  it("a year is the date and not the number", () => {
    const years = facts(bySql, answer({ year: 2024, sales: 900 }, { year: 2025, sales: 950 }), null);
    expect([settle("trend", {}, years).dateField, settle("trend", {}, years).field]).toEqual(["year", "sales"]);
  });
});

describe("WIDGET SETTINGS — gauge and progress", () => {
  const of = (name: string, value: number) => facts(bySql, answer({ [name]: value }), null);
  const ends = (config: WidgetDisplayConfig) => [config.min, config.max];
  const both = (sales: number, other: Record<string, number>) => facts(bySql, answer({ sales, ...other }), null);
  it("the number has room to grow, whatever its size", () => {
    expect(ends(settle("gauge", {}, of("total", 1354458.59)))).toEqual([0, 3000000]);
    expect(ends(settle("gauge", {}, of("total", 30)))).toEqual([0, 60]);
    expect(ends(settle("gauge", {}, of("total", 0)))).toEqual([0, 100]);
    expect(ends(settle("gauge", {}, of("balance", -40)))).toEqual([-80, 80]);
    expect(ends(settle("gauge", {}, of("satisfaction_rate", 0.73)))).toEqual([0, 1]);
    expect(ends(settle("gauge", {}, of("discount_percent", 73)))).toEqual([0, 100]);
  });
  it("colored ranges are the person's to ask for, and one that does not fit the scale any more shares it again", () => {
    const start = settle("gauge", {}, of("total", 30));
    expect(start.bands).toBeUndefined();
    const own = person("gauge", start, { bands: [{ to: 50, color: "red" }, {}] }, of("total", 30));
    expect(settle("gauge", own, of("total", 40))).withContext("a filter moves the number only").toBe(own);
    expect(person("gauge", own, { max: 40 }, of("total", 30)).bands).toEqual([{ color: "red" }, {}]);
    expect(person("gauge", own, { max: 400 }, of("total", 30)).bands).toEqual([{ to: 50, color: "red" }, {}]);
  });
  it("the maximum is the column whose name says so, until a person takes another one or types it", () => {
    expect(bestType(both(30, { capacity: 80 }))).toBe("gauge");
    const f = both(30, { visits: 9, capacity: 80 });
    const start = settle("gauge", {}, f);
    expect([start.field, start.maxField, start.max]).toEqual(["sales", "capacity", undefined]);
    expect(limitOf("max", start, f)).toBe(80);
    expect(person("gauge", start, { maxField: "visits" }, f).maxField).toBe("visits");
    const typed = settle("gauge", withPersonsChanges(start, { ...withNone(start, "maxField"), max: 80 }), f);
    expect([typed.maxField, typed.max]).toEqual([undefined, 80]);
    const emptied = person("gauge", typed, { max: undefined }, f);
    expect([emptied.maxField, emptied.max]).withContext("the box stays while a person types another number").toEqual([undefined, 60]);
    expect(person("gauge", start, { field: "capacity" }, f).maxField).withContext("no number is its own maximum").toBeUndefined();
  });
  it("a filter moves the number and not the scale, and a number outside the scale moves the scale", () => {
    const start = settle("gauge", {}, of("total", 30));
    expect(settle("gauge", start, of("total", 50))).toBe(start);
    expect(ends(settle("gauge", start, of("total", 900)))).toEqual([0, 2000]);
    const own = person("gauge", start, { max: 120 }, of("total", 30));
    expect(ends(settle("gauge", own, of("total", 900)))).withContext("the person's end stays").toEqual([0, 120]);
  });
  it("another number has other ends, an end the person emptied is picked again", () => {
    const f = facts(bySql, answer({ sales: 30, visits: 9000 }), null);
    const start = settle("gauge", {}, f);
    expect(ends(person("gauge", start, { field: "visits" }, f))).toEqual([0, 20000]);
    const own = person("gauge", start, { max: 40 }, f);
    expect(ends(person("gauge", own, { max: undefined }, f))).toEqual([0, 60]);
  });
  it("a goal is never made up", () => {
    const config = settle("progress", {}, of("total", 30));
    expect(config.goal).toBeUndefined();
    expect(problemOf("progress", config, of("total", 30))?.says).toBe("How much is 100%? Type the goal in the panel on the right.");
    expect(problemOf("progress", { ...config, goal: 50 }, of("total", 30))).toBeNull();
  });
  it("all of a percentage is 100%", () => {
    expect(settle("progress", {}, of("conversion_rate", 0.4)).goal).toBe(1);
    const whole = settle("progress", {}, of("conversion_rate", 40));
    expect(whole.goal).toBe(100);
    expect(person("progress", whole, { format: "number" }, of("conversion_rate", 40)).goal).withContext("40 of what?").toBeUndefined();
    expect(person("progress", whole, { goal: 60 }, of("conversion_rate", 40)).goal).toBe(60);
  });
  it("a fraction that fills an arc or a bar is a part of the whole, and stays one through a filter", () => {
    const start = settle("gauge", {}, of("not_overdue", 0.83));
    expect([start.format, ...ends(start)]).toEqual(["percent", 0, 1]);
    expect([settle("progress", {}, of("attained", 0.94)).format, settle("progress", {}, of("attained", 0.94)).goal]).toEqual(["percent", 1]);
    for (const none of [0, 1, 1.04]) expect(settle("gauge", start, of("not_overdue", none)).format).withContext(`${none} of it`).toBe("percent");
    expect(settle("gauge", start, of("not_overdue", 12)).format).toBe("number");
    expect(settle("value", {}, of("not_overdue", 0.83)).format).withContext("a value alone fills nothing").toBe("number");
    expect(person("gauge", start, { format: "number" }, of("not_overdue", 0.83)).format).toBe("number");
    const two = facts(bySql, answer({ part: 0.5, visits: 1.5 }), null);
    expect(person("gauge", settle("gauge", {}, two), { field: "visits" }, two).format).withContext("another number").toBe("number");
  });
  it("the goal is the column whose name says so, and a goal of nothing is said", () => {
    const f = both(30, { sales_target: 80 });
    expect(bestType(f)).toBe("progress");
    const start = settle("progress", {}, f);
    expect([start.field, start.goalField, limitOf("goal", start, f)]).toEqual(["sales", "sales_target", 80]);
    expect(problemOf("progress", start, both(30, { sales_target: 0 }))?.says).toBe('The goal, "sales_target", is 0 here. It has to be more than zero.');
    expect(settle("progress", {}, facts(bySql, answer({ sales_target: 80, sales: 30 }), null)).field).withContext("the target is not the value").toBe("sales");
  });
  it("a goal belongs to the number it was typed for", () => {
    const f = both(30, { visits: 9000 });
    const own = person("progress", settle("progress", {}, f), { goal: 50 }, f);
    expect(own.goal).toBe(50);
    expect(person("progress", own, { field: "visits" }, f).goal).toBeUndefined();
    expect(person("progress", own, { widgetTitle: "Sold" }, f).goal).toBe(50);
  });
});

describe("WIDGET SETTINGS — the other types", () => {
  it("a rate reads as a percent, money as money, by the column's name", () => {
    const of = (name: string) => facts(bySql, answer({ [name]: 0.5 }), null);
    expect(settle("progress", {}, of("conversion_rate")).format).toBe("percent");
    expect(settle("value", {}, of("revenue")).format).toBe("currency");
    expect(settle("value", {}, of("visitors")).format).toBe("number");
    expect(["churn_last_month", "quota_attainment", "vs_last_year"].map((name) => settle("value", {}, of(name)).format)).withContext("no name says percent").toEqual(Array(3).fill("percent"));
  });
  it("the answer of a query that is one text is shown as it is", () => {
    expect(settle("value", {}, facts(bySql, answer({ best_city: "Bern" }), null)).field).toBe("best_city");
  });
  it("a flow goes from one column to another", () => {
    const flow = settle("sankey", {}, byRegionAndCategory);
    expect([flow.sourceField, flow.targetField, flow.field]).toEqual(["region", "category", "amount_sum"]);
    const turned = person("sankey", flow, { targetField: "region" }, byRegionAndCategory);
    expect([turned.sourceField, turned.targetField]).withContext("the other end gives way").toEqual(["category", "region"]);
    expect(problemOf("sankey", settle("sankey", {}, byRegion), byRegion)?.says).toBe("A sankey needs two names, from and to, and a number.");
  });
  it("countries fill the map of the world, places are pins, and Auto gives the choice back", () => {
    const byCountry = facts(ask({ groupBy: ["country"], summarize: [sum("amount")] }), answer({ country: "Germany", amount_sum: 1 }));
    const world = settle("map", {}, byCountry);
    expect([world.mapType, world.region, world.regionField, world.field]).toEqual(["region", "world_countries", "country", "amount_sum"]);
    const places = facts(bySql, answer({ latitude: 47.1, longitude: 7.5, people: 5 }), null);
    const pins = settle("map", {}, places);
    expect([pins.mapType, pins.latitudeField, pins.longitudeField, pins.field]).toEqual(["pin", "latitude", "longitude", "people"]);
    expect(settle("map", { ...world, mapType: "auto", _auto_mapType: false }, byCountry).mapType).toBe("region");
  });
  it("a map that a filter leaves with CA alone stays the one it was", () => {
    const by = (...regions: string[]) => facts(bySql, answer(...regions.map((region_code, i) => ({ region_code, orders: i + 1 }))), null);
    const us = settle("map", {}, by("CA", "NY", "TX", "OH"));
    expect([us.region, us.regionField]).toEqual(["us_states", "region_code"]);
    expect(settle("map", us, by("CA", "DE")).region).toBe("us_states");
    expect(settle("map", us, by("Spain", "Italy")).region).withContext("other data").toBe("world_countries");
  });
  it("the size of a point is an amount or a count, or nothing", () => {
    const place = { latitude: 47.1, longitude: 7.5 };
    const one = (extra: Record<string, unknown>) => facts(bySql, answer({ ...place, ...extra }), null);
    expect(settle("map", {}, one({ avg_price: 5 })).field).toBeUndefined();
    const plain = settle("map", withNone(settle("map", {}, one({ visitors: 5 })), "field"), one({ visitors: 5 }));
    expect([plain.field, plain.format, plain.widgetTitle]).toEqual([undefined, undefined, undefined]);
  });
  it("a map and a flow are called by what they show", () => {
    const flow = (from: string, to: string) => settle("sankey", {}, facts(bySql, answer({ [from]: "a", [to]: "b", revenue: 5 }), null));
    expect(flow("channel", "order_status").widgetTitle).toBe("Revenue from channel to order status");
    expect(flow("from_status", "to_status").widgetTitle).toBe("Revenue");
    const map = settle("map", {}, facts(bySql, answer({ country_code: "DE", revenue: 5000 }, { country_code: "FR", revenue: 200 }), null));
    expect([map.widgetTitle, map.format, map.decimals]).toEqual(["Revenue by country", "currency", 0]);
  });
  it("a table, a record and a pivot are called by what they show, too", () => {
    const listed = facts(ask({}), answer({ order_id: 1, region: "North", amount: 2 }));
    expect([settle("tabulator", {}, listed).widgetTitle, settle("detail", {}, listed).widgetTitle]).toEqual(["Sales", "Sales"]);
    expect(settle("tabulator", {}, facts(ask({ table: "tbl_order_lines" }), answer({ order_id: 1 }))).widgetTitle).toBe("Order lines");
    expect(["tabulator", "pivot"].map((type) => settle(type as WidgetType, {}, byRegionAndCategory).widgetTitle)).toEqual(["Amount by region and category", "Amount by category and region"]);
    expect(settle("tabulator", {}, byMonth).widgetTitle).toBe("Amount and quantity per month");
    const daily = (...days: string[]) => facts(ask({ groupBy: ["order_date"], summarize: [sum("amount")] }), answer(...days.map((order_date) => ({ order_date, amount_sum: 2 }))));
    expect([daily("2026-01-01", "2026-01-02"), daily("2026-01-01")].map((f) => settle("tabulator", {}, f).widgetTitle)).withContext("one row is one moment").toEqual(["Amount over time", "Amount"]);
    const shops = facts(ask({ table: "shops" }), answer({ name: "Bern", latitude: 47.1, longitude: 7.5 }, { name: "Basel", latitude: 47.5, longitude: 7.6 }), null);
    expect(settle("map", {}, shops).widgetTitle).withContext("points of no number are the rows of their table").toBe("Shops");
    expect(settle("tabulator", {}, facts(bySql, answer({ region: "North", amount: 2 }), null)).widgetTitle).withContext("nobody can tell").toBeUndefined();
    expect(settle("tabulator", { widgetTitle: "What we sold" }, listed).widgetTitle).toBe("What we sold");
  });
  it("the names of the rows are called after their table: a product, not a name", () => {
    const byName = (table: string) => facts(ask({ table, groupBy: ["name"], summarize: [sum("amount")] }), answer({ name: "Bern", amount_sum: 2 }, { name: "Basel", amount_sum: 5 }));
    const title = (table: string) => settle("chart", {}, byName(table)).widgetTitle;
    expect(["products", "categories", "statuses", "addresses", "sales_reps", "inventory"].map(title))
      .toEqual(["product", "category", "status", "address", "sales rep", "name"].map((one) => `Amount by ${one}`));
    expect(settle("chart", { columnSettings: { name: { columnTitle: "Town" } } }, byName("shops")).widgetTitle).withContext("a person's own word").toBe("Amount by town");
    const placed = facts(ask({ table: "warehouses" }), answer({ name: "Bern", latitude: 47.1, longitude: 7.5, capacity: 20 }, { name: "Basel", latitude: 47.5, longitude: 7.6, capacity: 30 }), null);
    expect(settle("map", {}, placed).widgetTitle).toBe("Capacity by warehouse");
  });
  it("a count says of what, where the name of its table does", () => {
    const counted = (more: Partial<VisualQuery>, row: Record<string, unknown>) => facts(ask({ table: "orders", summarize: [sum("*", "count")], ...more }), answer(row, { ...row, region: "South" }));
    const [all, by] = [counted({}, { count: 3 }), counted({ groupBy: ["region"] }, { region: "North", count: 3 })];
    for (const type of ["value", "gauge", "progress"] as const) expect(settle(type, {}, all).widgetTitle).withContext(type).toBe("Number of orders");
    expect(settle("chart", {}, by).widgetTitle).toBe("Number of orders by region");
    expect(settle("value", { columnSettings: { count: { columnTitle: "Sold" } } }, all).widgetTitle).withContext("a person's own word").toBe("Sold");
    expect(settle("value", {}, counted({ table: "inventory" }, { count: 3 })).widgetTitle).withContext("no plural").toBeUndefined();
    expect(settle("value", settle("value", {}, all), total).widgetTitle).withContext("another number").toBeUndefined();
  });
  it("a number that looks at some of the rows says at which", () => {
    const some = (value: string, more: Partial<VisualQuery> = {}, field = "amount", fn = "sum") => {
      const summed = { ...sum(field, fn), where: { column: "status", operator: "equals", value } };
      const query = ask({ table: "orders", summarize: [summed], ...more });
      return settle("value", {}, facts(query, answer({ [`${field === "*" ? "count" : `${field}_${fn}`}_where_status${value && `_${value}`}`]: 2 }))).widgetTitle;
    };
    expect([some("paid"), some("paid", {}, "*", "count")]).toEqual(["Amount (paid)", "Number of orders (paid)"]);
    expect([some(""), some("", {}, "*", "count")]).withContext("while nobody has said which").toEqual(["Amount", "Number of orders"]);
    expect(some("paid", { filters: [{ column: "region", operator: "equals", value: "North" }] })).toBe("Amount (paid, North)");
  });
  it("a number of some of the rows says which, where a word does", () => {
    const only = (...filters: VisualQuery["filters"]) => settle("value", {}, facts(ask({ summarize: [sum("amount")], filters }), answer({ amount_sum: 2 }))).widgetTitle;
    const status = { column: "status", operator: "equals", value: "overdue" };
    expect(only(status)).toBe("Amount (overdue)");
    expect(only({ ...status, operator: "in", value: "open, partially_paid" })).toBe("Amount (open, partially paid)");
    expect(settle("chart", {}, facts(ask({ summarize: [sum("amount")], groupBy: ["region"], filters: [status] }), answer({ region: "North", amount_sum: 2 }, { region: "South", amount_sum: 3 }))).widgetTitle).toBe("Amount by region (overdue)");
    const silent: VisualQuery["filters"][] = [
      [{ ...status, value: "${status}" }], [{ ...status, value: "12" }], [{ ...status, value: "true" }], [{ ...status, operator: "not_equals" }],
      [status, { ...status, value: "open", join: "or" }], [{ ...status, switchParam: "late", switchOn: "on" }], [{ ...status, operator: "in", value: "a, b, c, d" }],
    ];
    for (const filters of silent) expect(only(...filters)).withContext(JSON.stringify(filters)).toBeUndefined();
  });
  it("IDs are hidden in a record, until the person says which columns", () => {
    const one = facts(ask({}), answer({ order_id: 1, region: "North", amount: 2 }));
    expect(settle("detail", {}, one).hiddenColumns).toEqual(["order_id"]);
    const shown = person("detail", settle("detail", {}, one), { hiddenColumns: [] }, one);
    expect(shown.hiddenColumns).toEqual([]);
  });
  it("an ID somebody asks for by its name is shown in a record", () => {
    const hidden = (dataSource: DataSource) => settle("detail", {}, facts(dataSource, answer({ order_id: 1, region: "North", amount: 2 }))).hiddenColumns;
    const sql = (generatedSql: string): DataSource => ({ mode: "sql", generatedSql });
    expect(hidden(ask({ columns: ["order_id", "region", "amount"] }))).toBeUndefined();
    expect(hidden(sql("SELECT o.order_id, c.region, o.amount FROM orders o JOIN customers c ON c.id = o.customer_id"))).toBeUndefined();
    expect(hidden(sql("SELECT o.*, c.region FROM orders o JOIN customers c ON c.id = o.customer_id"))).toEqual(["order_id"]);
    expect(hidden(sql("SELECT c.region, o.* FROM orders o JOIN customers c ON c.id = o.customer_id"))).toEqual(["order_id"]);
  });
});

describe("WIDGET SETTINGS — HTML of a person's own", () => {
  const NONE = facts(ask({ groupBy: ["region"], summarize: [sum("amount")] }), answer());
  const own = (html: string) => person("html", settle("html", {}, byRegion), { html }, byRegion);

  it("starts with its rows, and follows them until somebody writes something", () => {
    const start = settle("html", {}, byRegion);
    expect([start.html, start.widgetTitle]).toEqual(['<ul>\n  <#list rows as r>\n    <li>${r.region}: ${r.amount_sum?string["#,##0.00"]}</li>\n  </#list>\n</ul>', "Amount by region"]);
    expect(settle("html", start, byMonth).html).toContain("${r.order_date}: Amount ${r.amount_sum");
    expect(settle("html", own("<p>x</p>"), byMonth).html).toBe("<p>x</p>");
  });
  it("a day without rows changes nothing in it", () => {
    const start = settle("html", {}, byRegion);
    expect(settle("html", start, NONE).html).toBe(start.html);
    expect(settle("html", {}, NONE).html).withContext("nobody knows yet how its numbers are written").toContain("<li>${r.region}: ${r.amount_sum}</li>");
  });
  it("emptied it stays empty and says so, and one click brings the first lines back", () => {
    const empty = settle("html", withNone(own("<p>x</p>"), "html"), byRegion);
    const problem = problemOf("html", empty, byRegion);
    expect([empty.html, problem?.says, problem?.fix?.called]).toEqual([undefined, "It has no HTML yet. Write some in the panel on the right.", "Start with its rows"]);
    expect(settle("html", problem!.fix!.settings, byRegion).html).toBe(settle("html", {}, byRegion).html);
    expect(problemOf("html", own("<p>x</p>"), byRegion)).toBeNull();
  });
  it("waits while the widget is another one, also in a canvas that is opened anew, and is there again with that one's settings", () => {
    let config = own("<p>x</p>");
    for (const type of ["tabulator", "gauge", "chart"] as const) {
      config = settle(type, settingsForType(type, JSON.parse(JSON.stringify(config))), byRegion);
      expect([config.html, config._html]).withContext(type).toEqual([undefined, "<p>x</p>"]);
    }
    const back = settle("html", settingsForType("html", config), byRegion);
    expect([back.html, isPickedFromData(back, "html"), "_html" in back]).toEqual(["<p>x</p>", false, false]);
    expect(settingsForType("tabulator", settle("html", {}, byRegion))._html).withContext("the lines it starts with are nobody's work").toBeUndefined();
  });
  it("another table takes the first lines with it, and leaves what somebody wrote", () => {
    expect([withoutColumns(settle("html", {}, byRegion)).html, withoutColumns(own("<p>x</p>")).html]).toEqual([undefined, "<p>x</p>"]);
  });
});

describe("WIDGET SETTINGS — another table", () => {
  it("forgets the columns, keeps the type, the colors and the title", () => {
    const own = {
      widgetTitle: "Sales",
      dslConfig: { type: "line", options: { palette: "warm" }, data: { labelField: "region", datasets: [{ field: "amount_sum" }] } },
    } as unknown as WidgetDisplayConfig;
    expect(withoutColumns(own) as unknown).toEqual({ widgetTitle: "Sales", dslConfig: { type: "line", options: { palette: "warm" } } });
    expect(withoutColumns({ dslConfig: { field: "region", label: "Where" } } as never) as unknown).withContext("a slicer").toEqual({ dslConfig: { label: "Where" } });
    expect(withoutColumns({ field: "amount_sum", max: 10, format: "currency", decimals: 2, currency: "EUR", bands: [{ to: 5, color: "red" }, {}] } as never) as unknown)
      .toEqual({ currency: "EUR", bands: [{ color: "red" }, {}] });
  });
});

describe("WIDGET SETTINGS — the name and the unit of a tile with one number", () => {
  it("is called what the person says, else what its column says", () => {
    const config = settle("value", {}, total);
    expect(tileTitle(config)).toBe("Amount");
    expect(tileTitle({ ...config, widgetTitle: " Sales " })).toBe("Sales");
    expect(tileDrawnWith({ ...config, widgetTitle: "Sales" }).label).withContext("the component writes it").toBe("Sales");
  });
  it("a unit goes with the kind of number it was typed for", () => {
    const f = facts(bySql, answer({ distance: 12, revenue: 90 }), null);
    const own = person("value", settle("value", {}, f), { suffix: " km" }, f);
    expect(own.suffix).toBe(" km");
    expect(person("value", own, { widgetTitle: "Way" }, f).suffix).toBe(" km");
    expect(person("value", own, { field: "revenue" }, f).suffix).withContext("revenue in km").toBeUndefined();
  });
});
