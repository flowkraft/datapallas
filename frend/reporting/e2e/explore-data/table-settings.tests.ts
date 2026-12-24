// What is said of the columns of a table and of a record, and how the two are handed to the components that draw them.
import { recordDrawnWith, titleOfColumn, withColumnSettings } from "@/lib/explore-data/column-settings";
import { sortOfQuestion, tableDrawnWith } from "@/lib/explore-data/dsl-sync/tabulator-mapping";
import { shownColumns, withColumnOrder, withHidden } from "@/lib/explore-data/shown-columns";
import { columnsWithTotal, settle, withoutColumns } from "@/lib/explore-data/widget-settings";
import type { VisualQuery, WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import { answer, bySql } from "./helpers/data-of";

const query = (over: Partial<VisualQuery>) => ({ table: "orders", filters: [], summarize: [], sort: [], groupBy: [], ...over }) as unknown as VisualQuery;
const byMonth = query({ groupBy: ["order_date"], groupByBuckets: { order_date: "month", other: "year" } } as Partial<VisualQuery>);
const FIELDS = ["id", "city", "amount"];
const shown = (type: "tabulator" | "detail", config: WidgetDisplayConfig, fields = FIELDS) =>
  shownColumns(type, config, fields).map((c) => (c.isHidden ? `(${c.field})` : c.field));

describe("COLUMN SETTINGS", () => {
  it("one that is emptied is gone, and a column without one is not mentioned", () => {
    let config = withColumnSettings({}, "amount", { columnTitle: "Revenue" });
    config = withColumnSettings(config, "amount", { decimals: 0 });
    expect(config.columnSettings).toEqual({ amount: { columnTitle: "Revenue", decimals: 0 } });
    expect(titleOfColumn("amount", config.columnSettings as never)).toBe("Revenue");
    config = withColumnSettings(config, "amount", { columnTitle: "", compact: false });
    expect(config.columnSettings).toEqual({ amount: { decimals: 0 } });
    expect(withColumnSettings(config, "amount", { decimals: undefined }).columnSettings).toEqual({});
    expect(withColumnSettings(config, "amount", undefined).columnSettings).toEqual({});
  });
  it("a table and a record show their columns in the order a person gave them, without the hidden ones", () => {
    for (const type of ["tabulator", "detail"] as const) {
      let config = withColumnOrder(type, {}, ["amount", "city"]);
      expect(shown(type, config)).toEqual(["amount", "city", "id"]);
      config = withHidden(type, config, ["id"]);
      expect(shown(type, config)).toEqual(["amount", "city", "(id)"]);
      expect(shown(type, withHidden(type, config, []))).toEqual(["amount", "city", "id"]);
      expect(shown(type, withoutColumns(config))).toEqual(FIELDS);
    }
  });
  it("a table with its columns written in code has only those, and a hidden one of Tabulator's own can be shown", () => {
    expect(shown("tabulator", { dslConfig: { columns: [{ field: "city" }, { field: "gone" }, { field: "amount" }] } })).toEqual(["city", "amount"]);
    const coded = { dslConfig: { options: { autoColumnsDefinitions: [{ field: "id", visible: false }, { field: "city", visible: false, width: 90 }] } } };
    expect(shown("tabulator", coded)).toEqual(["(id)", "(city)", "amount"]);
    const opened = withHidden("tabulator", coded, ["id"]);
    expect(shown("tabulator", opened)).toEqual(["(id)", "city", "amount"]);
    expect(opened.dslConfig as unknown).toEqual({ hiddenColumns: ["id"], options: { autoColumnsDefinitions: [{ field: "city", width: 90 }] } });
  });
});

describe("A TABLE AS IT IS DRAWN", () => {
  const settings = { amount: { columnTitle: "Revenue", decimals: 0, highlight: { kind: "bars" as const }, width: 120 } };
  it("has what is said of its columns written into them, and how fine the question groups its dates", () => {
    expect(tableDrawnWith({ columnSettings: settings, dslConfig: { totals: true, options: { layout: "fitColumns" } } }, byMonth)).toEqual({
      totals: true,
      options: {
        layout: "fitColumns", initialSort: [{ column: "order_date", dir: "asc" }],
        autoColumnsDefinitions: [{ field: "order_date", dateUnit: "month" }, { field: "amount", title: "Revenue", decimals: 0, highlight: { kind: "bars" }, width: 120 }],
      },
    });
    expect(tableDrawnWith({ columnSettings: settings, dslConfig: { columns: [{ field: "city" }, { field: "amount", label: "Total" }] } }).columns)
      .toEqual([{ field: "city" }, { field: "amount", label: "Revenue", decimals: 0, highlight: { kind: "bars" }, width: 120 }]);
    expect(tableDrawnWith({ columnSettings: settings, dslConfig: { options: { autoColumnsDefinitions: { amount: { title: "A", hozAlign: "left" } } } } }).options!.autoColumnsDefinitions as unknown)
      .toEqual([{ field: "amount", title: "Revenue", hozAlign: "left", decimals: 0, highlight: { kind: "bars" }, width: 120 }]);
  });
  it("a date written finer than it is grouped stays as its author wants it", () => {
    expect(recordDrawnWith({ columnSettings: { order_date: { format: "date", dateUnit: "quarter", columnTitle: "When" } } }, byMonth))
      .toEqual(jasmine.objectContaining({ columnTitles: { order_date: "When" }, columnFormats: { order_date: { format: "date", dateUnit: "quarter" } } }));
  });
  it("a record knows nothing of a highlight, a total or a width", () => {
    expect(recordDrawnWith({ columnSettings: { ...settings, city: { width: 40 } }, hiddenColumns: ["id"], _auto_hiddenColumns: true }, undefined))
      .toEqual({ hiddenColumns: ["id"], columnSettings: { ...settings, city: { width: 40 } }, columnTitles: { amount: "Revenue" }, columnFormats: { amount: { decimals: 0 } } });
  });
  it("shows how its question is sorted, the first key last as Tabulator takes it; groups come in their own order", () => {
    expect(sortOfQuestion(query({ sort: [{ column: "amount", direction: "DESC" }, { column: "city", direction: "ASC" }] }))).toEqual([{ column: "city", dir: "asc" }, { column: "amount", dir: "desc" }]);
    expect(sortOfQuestion(query({ groupBy: ["city", "channel"] }))).toEqual([{ column: "channel", dir: "asc" }, { column: "city", dir: "asc" }]);
    expect([sortOfQuestion(query({})), sortOfQuestion(undefined)]).toEqual([[], []]);
    const own = { dslConfig: { options: { initialSort: [{ column: "city", dir: "desc" }] } } };
    expect(tableDrawnWith(own, query({ groupBy: ["city"] })).options!.initialSort).toEqual([{ column: "city", dir: "desc" }]);
  });
});

describe("A TABLE AND A RECORD FROM THE DATA", () => {
  it("totals are for what adds up, and for what a person wants one of", () => {
    const facts = bySql(answer([{ order_id: 1, year: 2024, amount: 5, late_pct: 3 }, { order_id: 2, year: 2025, amount: 7, late_pct: 4 }]));
    expect(columnsWithTotal({}, facts)).toEqual(["amount"]);
    expect(columnsWithTotal({ columnSettings: { late_pct: { total: "avg" }, amount: { total: "none" } } }, facts)).toEqual(["late_pct"]);
  });
  it("a record hides the numbers of its row, not a code a person can read", () => {
    const facts = bySql(answer([{ customer_id: 7, name: "Ann", country_code: "DE", city_id: 3 }]));
    expect(settle("detail", {}, facts).hiddenColumns).toEqual(["customer_id", "city_id"]);
  });
  it("a table has every column of the data", () => {
    expect(settle("tabulator", {}, bySql(answer([{ city: "Bern" }]))).dslConfig as unknown).toEqual({ options: { layout: "fitColumns", autoColumns: true } });
    const coded = { dslConfig: { totals: true } };
    expect(settle("tabulator", coded, bySql(answer([{ city: "Bern" }])))).toEqual(coded);
  });
});
