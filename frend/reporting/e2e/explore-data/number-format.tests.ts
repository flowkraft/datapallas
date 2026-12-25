// How a widget of the Canvas writes its numbers: which format, currency and decimals it starts with, and what stays a
// person's own. How each format reads is tested where it is written (`frend/rb-webcomponents/src/shared/*.test.ts`).

import * as fs from "fs";
import * as path from "path";
import type { Widget, WidgetDisplayConfig, WidgetType } from "@/lib/stores/canvas-store";
import type { WidgetFacts } from "@/lib/explore-data/widget-data";
import { settled } from "@/lib/explore-data/widget-record";
import { isPickedFromData, numbersOfTile, openMoney, settle, settingsForType, withoutColumns, withPersonsChanges } from "@/lib/explore-data/widget-settings";
import { answer, bySql } from "./helpers/data-of";

const REPO = path.resolve(__dirname, "../../../..");
const UI = path.join(REPO, "asbl/src/main/external-resources/db-template/_apps/flowkraft/agora/ui-startpage/lib/explore-data");
const COMPONENTS = path.join(REPO, "frend/rb-webcomponents/src/shared");

const one = (name: string, ...values: unknown[]): WidgetFacts => bySql(answer(values.map((v) => ({ [name]: v }))));
/** How the one number of a widget is written, without the marks. */
const how = ({ format, currency, decimals, compact }: WidgetDisplayConfig) => ({ format, currency, decimals, compact });
/** A person changes settings in the panel. */
function change(type: WidgetType, config: WidgetDisplayConfig, by: WidgetDisplayConfig, facts: WidgetFacts): WidgetDisplayConfig {
  return settle(type, withPersonsChanges(config, { ...config, ...by }), facts);
}

describe("NUMBER FORMAT — one way to write a number", () => {
  for (const file of ["number-format.ts", "cell-format.ts", "column-titles.ts", "gauge-scale.ts", "chart-colors.ts", "pivot-fields.ts", "places.ts"]) {
    it(`${file} is the same for the Canvas and for the web components`, () => {
      const read = (dir: string) => fs.readFileSync(path.join(dir, file), "utf8").replace(/\r\n/g, "\n").replace(/(from '\.\/[\w-]+)\.ts'/g, "$1'");
      expect(read(UI) === read(COMPONENTS)).withContext("change both").toBeTrue();
    });
  }
  it("the locked frame of the chat, the Canvas and a published page is one, word for word", () => {
    const read = (dir: string) => fs.readFileSync(path.join(dir, "locked-frame.ts"), "utf8").replace(/\r\n/g, "\n");
    expect(read(path.dirname(UI)) === read(COMPONENTS)).withContext("change both").toBeTrue();
  });
});

describe("NUMBER FORMAT — what a tile starts with", () => {
  for (const type of ["value", "gauge", "progress"] as const) {
    it(`${type}: money, shares, counts and names, by the column's name and values`, () => {
      const start = (name: string, value: unknown) => how(settle(type, {}, one(name, value)));
      expect(start("revenue", 612.5)).withContext("nobody said whose").toEqual({ format: "currency", currency: undefined, decimals: undefined, compact: undefined });
      expect(start("price_eur", 612.5)).toEqual({ format: "currency", currency: "EUR", decimals: undefined, compact: undefined });
      expect(start("late_rate", 0.12).format).toBe("percent");
      expect(start("late_percent", 12).format).toBe("percent100");
      expect(start("orders", 1200)).toEqual({ format: "number", currency: undefined, decimals: undefined, compact: undefined });
      expect(start("fiscal_year", 2026).format).toBe("raw");
    });
  }
  it("a percentage the Canvas worked out itself is counted to a hundred: less than one percent is never read as a fraction", () => {
    for (const type of ["value", "gauge", "progress"] as const) {
      expect(settle(type, {}, one("pct_of_rows_returned", 0.4)).format).withContext(type).toBe("percent100");
      expect(settle(type, {}, one("pct_of_rows_with_order_id", 100)).format).withContext(type).toBe("percent100");
      expect(settle(type, {}, one("total_amount_sum_pct", 0.02)).format).withContext(type).toBe("percent100");
      expect(settle(type, {}, one("count_where_status_returned_pct", 0.02)).format).withContext(type).toBe("percent100");
    }
  });
  it("a large number stands without decimals, and keeps standing so when a filter makes it small", () => {
    const large = settle("value", {}, one("revenue", 58153.27));
    expect(large.decimals).toBe(0);
    expect(settle("value", large, one("revenue", 812.4)).decimals).toBe(0);
    expect(settle("value", {}, one("revenue", 812.4)).decimals).toBeUndefined();
    expect(settle("value", {}, one("weight", 58153.27)).decimals).toBe(0);
    expect(settle("value", {}, one("late_percent", 1200.5)).decimals).toBeUndefined();
  });
  it("another question's number brings its own decimals", () => {
    const large = settle("value", {}, one("weight_sum", 58153.27));
    const average = one("weight_avg", 4.31);
    expect(settle("value", large, average, one("weight_sum", 58153.27).columns).decimals).toBeUndefined();
    expect(settle("value", { ...large, decimals: 1, _auto_decimals: undefined }, average).decimals).withContext("a person's stay").toBe(1);
  });
  it("short numbers have decimals of their own", () => {
    const facts = one("revenue", 58153.27);
    const short = change("value", settle("value", {}, facts), { compact: true }, facts);
    expect(how(short)).toEqual({ format: "currency", currency: undefined, decimals: undefined, compact: true });
    expect(change("value", short, { compact: false }, facts).decimals).toBe(0);
  });
  it("a text and a date have no number format", () => {
    expect(how(settle("value", {}, one("best_city", "Bern")))).toEqual({ format: undefined, currency: undefined, decimals: undefined, compact: undefined });
    expect(settle("value", {}, one("last_order", "2026-05-15T12:00:00.000+00:00")).format).toBe("date");
  });
  it("what the cube or a table says of the column comes first", () => {
    const columnSettings = { turnover_index: { format: "currency", currency: "CHF", decimals: 1 } };
    expect(how(settle("value", { columnSettings }, one("turnover_index", 5)))).toEqual({ format: "currency", currency: "CHF", decimals: 1, compact: undefined });
    expect(settle("value", { columnSettings: { sent: { format: "date" } } }, one("sent", 5)).format).withContext("no format of a number").toBe("number");
  });
});

describe("NUMBER FORMAT — what a person chose", () => {
  const facts = bySql(answer([{ revenue: 58153.27, freight: 1500.5, quantity: 1200 }]));
  const start = () => settle("value", {}, facts);

  it("stays, whatever the numbers become", () => {
    const own = change("value", start(), { currency: "EUR", decimals: 2 }, facts);
    expect(how(settle("value", own, bySql(answer([{ revenue: 3, freight: 1, quantity: 1 }]))))).toEqual({ format: "currency", currency: "EUR", decimals: 2, compact: undefined });
    expect([isPickedFromData(own, "currency"), isPickedFromData(own, "decimals"), isPickedFromData(own, "format")]).toEqual([false, false, true]);
  });
  it("another format has no currency, and the chosen one is there again when it is money again", () => {
    const euros = change("value", start(), { currency: "EUR" }, facts);
    const plain = change("value", euros, { format: "raw" }, facts);
    expect(plain.decimals).toBeUndefined();
    expect(change("value", plain, { format: "currency" }, facts).currency).toBe("EUR");
    expect(change("value", start(), { format: "number" }, facts).currency).withContext("nobody chose dollars").toBeUndefined();
  });
  it("holds for another column of its kind, and not for a quantity", () => {
    const own = change("value", start(), { currency: "EUR", decimals: 2, compact: true }, facts);
    expect(how(change("value", own, { field: "freight" }, facts))).toEqual({ format: "currency", currency: "EUR", decimals: 2, compact: true });
    const asNumber = change("value", start(), { format: "raw" }, facts);
    expect(change("value", asNumber, { field: "quantity" }, facts).format).toBe("number");
  });
  it("goes along to another type, and not to another table", () => {
    const own = change("value", start(), { currency: "EUR", decimals: 1 }, facts);
    expect(how(settle("gauge", settingsForType("gauge", own), facts))).toEqual({ format: "currency", currency: "EUR", decimals: 1, compact: undefined });
    expect(withoutColumns(own)).toEqual({ currency: "EUR" });
  });
});

describe("NUMBER FORMAT — what the dashboard says, a widget does not write down", () => {
  const large = one("revenue", 58153.27);
  /** Without what is not said. */
  const numbers = (config: WidgetDisplayConfig) => JSON.parse(JSON.stringify(numbersOfTile(config)));
  it("its currency is no setting of a widget; the one in the name of a column or of a cube is, and is told apart from a person's", () => {
    const start = settle("value", {}, large, null, { currency: "EUR" });
    expect([start.currency, numbers(start)]).toEqual([undefined, { how: { format: "currency" }, said: { decimals: 0 } }]);
    expect(numbers(settle("value", {}, one("price_gbp", 5), null, { currency: "EUR" }))).toEqual({ how: { format: "currency" }, said: { currency: "GBP" } });
    expect(numbers(change("value", start, { currency: "CHF" }, large)).how).toEqual({ format: "currency", currency: "CHF" });
  });
  it("its decimals and its short numbers take the place of those that suit the number, both ways", () => {
    const decimals = (config: WidgetDisplayConfig, dashboard: object) => settle("value", config, large, null, dashboard).decimals;
    const start = settle("value", {}, large);
    expect([decimals(start, {}), decimals(start, { decimals: 2 }), decimals(start, { compact: true })]).toEqual([0, undefined, undefined]);
    expect(decimals(settle("value", {}, large, null, { decimals: 2 }), {})).withContext("automatic again").toBe(0);
    expect(decimals({ ...start, compact: false }, { compact: true })).withContext("this one in full").toBe(0);
  });
  it("a chart, a table, a record and a pivot name none either, and say which of their money nobody does", () => {
    const facts = bySql(answer([{ city: "Bern", revenue: 5.25, price_gbp: 2 }, { city: "Rome", revenue: 7.5, price_gbp: 3 }]));
    for (const type of ["chart", "tabulator", "pivot", "detail"] as const) {
      const start = settle(type, {}, facts, null, { currency: "EUR" });
      expect([start.currency, (start.dslConfig as Record<string, unknown> | undefined)?.currency]).withContext(type).toEqual([undefined, undefined]);
    }
    expect(openMoney({}, facts)).toEqual(["revenue"]);
    expect(openMoney({ columnSettings: { revenue: { format: "currency", currency: "CHF" } } }, facts)).toEqual([]);
    const table = settle("tabulator", {}, facts);
    const own = change("tabulator", table, { dslConfig: { ...(table.dslConfig as object), currency: "CHF" } as never }, facts);
    expect((settle("tabulator", own, facts, null, { currency: "EUR" }).dslConfig as Record<string, unknown>).currency).withContext("a person's stays").toBe("CHF");
  });
  it("the next answer of a widget keeps to it", () => {
    const widget = { type: "value", displayConfig: {}, dataSource: { mode: "sql", generatedSql: "SELECT 1" } } as unknown as Widget;
    const rows = answer([{ revenue: 58153.27 }]);
    expect(settled(widget, rows, null, { currency: "EUR", decimals: 2 }).displayConfig.decimals).toBeUndefined();
    expect(settled(widget, rows, null, { currency: "EUR" }).displayConfig.decimals).toBe(0);
  });
});

describe("NUMBER FORMAT — a chart", () => {
  const facts = bySql(answer([{ city: "Bern", revenue: 5, orders: 2 }, { city: "Rome", revenue: 7, orders: 3 }]));
  const dsl = (config: WidgetDisplayConfig) => config.dslConfig as Record<string, unknown>;
  const picks = (config: WidgetDisplayConfig) => [dsl(config).format, dsl(config).currency];

  it("writes each line as its column says, and names no format for it", () => {
    expect(picks(settle("chart", {}, facts))).toEqual([undefined, undefined]);
  });
  it("follows what the cube says where all its lines agree", () => {
    const columnSettings = { revenue: { format: "currency", currency: "CHF" }, orders: { format: "number" } };
    expect(picks(settle("chart", { columnSettings }, facts))).toEqual([undefined, undefined]);
    const single = bySql(answer([{ city: "Bern", revenue: 5 }, { city: "Rome", revenue: 7 }]));
    const start = settle("chart", { columnSettings }, single);
    expect(picks(start)).toEqual(["currency", "CHF"]);
    expect([isPickedFromData(start, "dslFormat"), isPickedFromData(start, "dslCurrency")]).toEqual([true, true]);
    const own = change("chart", start, { dslConfig: { ...dsl(start), format: "raw" } as never }, single);
    expect(picks(own)[0]).toBe("raw");
  });
});
