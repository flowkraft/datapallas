// How a widget of the Canvas writes its numbers: which format, currency and decimals it starts with, and what stays a
// person's own. How each format reads is tested where it is written (`frend/rb-webcomponents/src/shared/*.test.ts`).

import * as fs from "fs";
import * as path from "path";
import type { Widget, WidgetDisplayConfig, WidgetType } from "@/lib/stores/canvas-store";
import { saidFormats } from "@/lib/explore-data/column-settings";
import type { WidgetFacts } from "@/lib/explore-data/widget-data";
import { settled } from "@/lib/explore-data/widget-record";
import { currencyInUse, isPickedFromData, openMoney, settle, settingsForType, withoutColumns, withPersonsChanges } from "@/lib/explore-data/widget-settings";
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
  for (const file of ["number-format.ts", "cell-format.ts", "column-titles.ts", "gauge-scale.ts"]) {
    it(`${file} is the same for the Canvas and for the web components`, () => {
      const read = (dir: string) => fs.readFileSync(path.join(dir, file), "utf8").replace(/\r\n/g, "\n").replace(/(from '\.\/[\w-]+)\.ts'/g, "$1'");
      expect(read(UI) === read(COMPONENTS)).withContext("change both").toBeTrue();
    });
  }
});

describe("NUMBER FORMAT — what a tile starts with", () => {
  for (const type of ["value", "gauge", "progress"] as const) {
    it(`${type}: money, shares, counts and names, by the column's name and values`, () => {
      const start = (name: string, value: unknown) => how(settle(type, {}, one(name, value)));
      expect(start("revenue", 612.5)).toEqual({ format: "currency", currency: "USD", decimals: undefined, compact: undefined });
      expect(start("price_eur", 612.5)).toEqual({ format: "currency", currency: "EUR", decimals: undefined, compact: undefined });
      expect(start("late_rate", 0.12).format).toBe("percent");
      expect(start("late_percent", 12).format).toBe("percent100");
      expect(start("orders", 1200)).toEqual({ format: "number", currency: undefined, decimals: undefined, compact: undefined });
      expect(start("fiscal_year", 2026).format).toBe("raw");
    });
  }
  it("a large number stands without decimals, and keeps standing so when a filter makes it small", () => {
    const large = settle("value", {}, one("revenue", 58153.27));
    expect(large.decimals).toBe(0);
    expect(settle("value", large, one("revenue", 812.4)).decimals).toBe(0);
    expect(settle("value", {}, one("revenue", 812.4)).decimals).toBeUndefined();
    expect(settle("value", {}, one("weight", 58153.27)).decimals).toBe(0);
    expect(settle("value", {}, one("late_percent", 1200.5)).decimals).toBeUndefined();
  });
  it("short numbers have decimals of their own", () => {
    const facts = one("revenue", 58153.27);
    const short = change("value", settle("value", {}, facts), { compact: true }, facts);
    expect(how(short)).toEqual({ format: "currency", currency: "USD", decimals: undefined, compact: true });
    expect(change("value", short, { compact: false }, facts).decimals).toBe(0);
  });
  it("a text and a date have no number format", () => {
    expect(how(settle("value", {}, one("best_city", "Bern")))).toEqual({ format: "raw", currency: undefined, decimals: undefined, compact: undefined });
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
  it("the money of a canvas that names no currency is in the one a person chose or a cube says", () => {
    const widget = (displayConfig: WidgetDisplayConfig) => ({ type: "value", displayConfig, dataSource: { mode: "sql", generatedSql: "SELECT 1" } }) as unknown as Widget;
    const euros = widget(change("value", start(), { currency: "EUR" }, facts));
    const dollars = widget(start());
    expect(currencyInUse([dollars, euros])).toBe("EUR");
    expect(currencyInUse([dollars])).toBeUndefined();
    expect(currencyInUse([dollars, widget({ columnSettings: { NetSales: { format: "currency", currency: "EUR" }, city: {} } })])).toBe("EUR");
    expect(currencyInUse([euros, widget({ dslConfig: { type: "bar", currency: "CHF" } })])).toBeUndefined();
    const rows = answer([{ revenue: 5 }]);
    expect(settled(widget({ userPicked: true }), rows, null, "EUR").displayConfig.currency).toBe("EUR");
    expect(settled(dollars, rows, null, "EUR").displayConfig.currency).toBe("EUR");
    expect(settled(euros, rows, null, "USD").displayConfig.currency).toBe("EUR");
    expect(settled(settled(dollars, rows, null, "EUR"), rows, null).displayConfig.currency).toBe("EUR");
    expect(settled(widget({ userPicked: true }), answer([{ price_gbp: 5 }]), null, "EUR").displayConfig.currency).toBe("GBP");
  });
});

describe("NUMBER FORMAT — a chart", () => {
  const facts = bySql(answer([{ city: "Bern", revenue: 5, orders: 2 }, { city: "Rome", revenue: 7, orders: 3 }]));
  const dsl = (config: WidgetDisplayConfig) => config.dslConfig as Record<string, unknown>;
  const picks = (config: WidgetDisplayConfig) => [dsl(config).format, dsl(config).currency];

  it("writes each line as its column says, and names no format for it", () => {
    expect(picks(settle("chart", {}, facts))).toEqual([undefined, undefined]);
  });
  it("is in the currency of the canvas when it shows money that names none", () => {
    const start = settle("chart", {}, facts, null, "EUR");
    expect(picks(start)).toEqual([undefined, "EUR"]);
    expect(picks(settle("chart", settle("chart", {}, facts), facts, null, "EUR"))).toEqual([undefined, "EUR"]);
    expect(picks(settle("chart", start, facts))).toEqual([undefined, "EUR"]);
    const counts = bySql(answer([{ city: "Bern", orders: 2 }, { city: "Rome", orders: 3 }]));
    expect(picks(settle("chart", {}, counts, null, "EUR"))).toEqual([undefined, undefined]);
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

describe("NUMBER FORMAT — the columns of a table", () => {
  it("are in one currency where they name none, and only a table or a record with such a column has one", () => {
    const facts = bySql(answer([{ city: "Bern", revenue: 5.25, price_gbp: 2 }, { city: "Rome", revenue: 7.5, price_gbp: 3 }]));
    const currencyOf = (config: WidgetDisplayConfig) => (config.dslConfig as Record<string, unknown>).currency;
    const start = settle("tabulator", {}, facts);
    expect([openMoney(start, facts), currencyOf(start)]).toEqual([["revenue"], undefined]);
    expect(currencyOf(settle("tabulator", start, facts, null, "EUR"))).toBe("EUR");
    expect(settle("detail", {}, facts, null, "EUR").currency).toBe("EUR");
    const own = change("tabulator", start, { dslConfig: { ...(start.dslConfig as object), currency: "CHF" } as never }, facts);
    expect(currencyOf(settle("tabulator", own, facts, null, "EUR"))).toBe("CHF");
    const said = { columnSettings: { revenue: { format: "currency", currency: "CHF" } } };
    expect([openMoney(said, facts), currencyOf(settle("tabulator", said, facts, null, "EUR"))]).toEqual([[], undefined]);
  });
  it("are written as fine as the question groups its dates, unless a person says otherwise", () => {
    const query = { table: "orders", filters: [], summarize: [], sort: [], limit: 1, groupBy: ["order_date"], groupByBuckets: { order_date: "month", other: "year" } } as never;
    expect(saidFormats(undefined, query)).toEqual({ order_date: { dateUnit: "month" } });
    expect(saidFormats({ order_date: { format: "date", dateUnit: "quarter", columnTitle: "When" }, amount: { decimals: 0 } }, query))
      .toEqual({ order_date: { format: "date", dateUnit: "quarter" }, amount: { decimals: 0 } });
  });
});
