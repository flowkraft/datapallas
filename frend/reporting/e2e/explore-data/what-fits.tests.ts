// "Visualize as" (`lib/explore-data/smart-defaults/what-fits.ts`): which type shows the data best, which others can show it, and
// what the rest needs. A type that is enabled draws a true result; one that is not says why; and a widget whose data changed
// under it always has a way out.

import type { TimeBucket, VisualQuery, WidgetDisplayConfig, WidgetType } from "@/lib/stores/canvas-store";
import type { ColumnSchema, TableSchema } from "@/lib/explore-data/types";
import { factsOf, type WidgetFacts } from "@/lib/explore-data/widget-data";
import {
  bestChart, bestType, CHART_KINDS, DATA_TYPES, drawsRows, misfitOf, namesOfBoxes, needsQuestion, numbersFor, whatChartLacks, whatItLacks,
} from "@/lib/explore-data/smart-defaults";
import { groupsNotDrawn, hasSettings, numbersNotDrawn, pickedAgain, problemOf, settingsForType, settle } from "@/lib/explore-data/widget-settings";
import { answer, asked, bySql, fitting, fittingCharts, opened, rowsFor } from "./helpers/data-of";
import * as northwind from "./fixtures/northwind.fixture";
import type { VisualizeAs } from "./fixtures/northwind.fixture";

const column = (columnName: string, typeName: string): ColumnSchema => ({ columnName, typeName, isNullable: true });
const SALES: TableSchema = {
  tableName: "sales", tableType: "TABLE", primaryKeyColumns: ["order_id"],
  columns: [
    column("order_id", "INTEGER"), column("order_date", "DATE"), column("region", "VARCHAR"), column("category", "VARCHAR"),
    column("channel", "VARCHAR"), column("country", "VARCHAR"), column("quantity", "INTEGER"), column("amount", "DECIMAL(12,2)"),
    column("cost", "DECIMAL(12,2)"),
  ],
};
type Row = Record<string, unknown>;
const sums = (...fields: string[]): VisualQuery["summarize"] => fields.map((field) => ({ aggregation: "sum", field }));
/** The sum of the amounts, by these columns. */
const amountBy = (groupBy: string[], rows: Row[], bucket?: TimeBucket): WidgetFacts =>
  asked(SALES, { groupBy, summarize: sums("amount"), ...(bucket ? { groupByBuckets: { order_date: bucket } } : {}) }, answer(rows));
const sql = (...rows: Row[]) => bySql(answer(rows));

const total = asked(SALES, { summarize: sums("amount") }, answer([{ amount_sum: 5 }]));
const byRegion = amountBy(["region"], [{ region: "N", amount_sum: 5 }, { region: "S", amount_sum: 7 }, { region: "W", amount_sum: 6 }]);
const byMonth = amountBy(["order_date"], [{ order_date: "2026-01-01", amount_sum: 5 }, { order_date: "2026-02-01", amount_sum: 7 }], "month");
const byCountry = amountBy(["country"], [{ country: "Germany", amount_sum: 5 }, { country: "France", amount_sum: 7 }]);
const byRegionAndCategory = amountBy(["region", "category"],
  [{ region: "N", category: "a", amount_sum: 5 }, { region: "N", category: "b", amount_sum: 7 }, { region: "S", category: "b", amount_sum: 6 }]);

/** Every kind of data a widget can have. */
const DATA: Record<string, WidgetFacts> = {
  "the rows of a table": opened(SALES, rowsFor(SALES, 60, { region: 3, category: 4, channel: 2, country: 6 })),
  "the rows of a table, not read yet": opened(SALES, null),
  "the rows of a table of numbers": opened(northwind.orderDetailsSchema, rowsFor(northwind.orderDetailsSchema, 60, { Discount: 5 })),
  "the rows of a list of names": opened(northwind.categoriesSchema, rowsFor(northwind.categoriesSchema, 8)),
  "one number": total,
  "two numbers in one row": asked(SALES, { summarize: sums("amount", "quantity") }, answer([{ amount_sum: 5, quantity_sum: 2 }])),
  "one text": sql({ best_city: "Bern" }),
  "one record": sql({ customer: "Ann", city: "Bern", orders: 5, revenue: 9.5 }),
  "a number per name": byRegion,
  "a number per name, one row left by a filter": amountBy(["region"], [{ region: "N", amount_sum: 5 }]),
  "a number per name, no row left by a filter": amountBy(["region"], []),
  "three numbers per name": asked(SALES, { groupBy: ["region"], summarize: sums("amount", "cost", "quantity") },
    answer([{ region: "N", amount_sum: 5, cost_sum: 3, quantity_sum: 1 }, { region: "S", amount_sum: 8, cost_sum: 2, quantity_sum: 4 }])),
  "names without a number": asked(SALES, { groupBy: ["region"] }, answer([{ region: "N" }, { region: "S" }])),
  "a number per month": byMonth,
  "a number per day of the week": amountBy(["order_date"], [{ order_date: 1, amount_sum: 5 }, { order_date: 2, amount_sum: 7 }], "day-of-week"),
  "a number per month and name": amountBy(["order_date", "region"],
    [{ order_date: "2026-01-01", region: "N", amount_sum: 5 }, { order_date: "2026-01-01", region: "S", amount_sum: 7 }], "month"),
  "a number per country": byCountry,
  "a number per country and month": amountBy(["country", "order_date"],
    [{ country: "Germany", order_date: "2026-01-01", amount_sum: 5 }, { country: "Germany", order_date: "2026-02-01", amount_sum: 7 }], "month"),
  "a number per two names": byRegionAndCategory,
  "a number per three names": amountBy(["region", "category", "channel"],
    [{ region: "N", category: "a", channel: "web", amount_sum: 5 }, { region: "S", category: "b", channel: "shop", amount_sum: 7 }]),
  "a flow": sql({ source: "Web", target: "Paid", orders: 5 }, { source: "Web", target: "Open", orders: 2 }),
  "places": sql({ city: "Bern", latitude: 46.9, longitude: 7.4, people: 5 }, { city: "Rome", latitude: 41.9, longitude: 12.4, people: 9 }),
  "two numbers per row": sql({ price: 1.5, stock: 3 }, { price: 1.7, stock: 5 }, { price: 1.5, stock: 6 }),
  "one column of numbers": sql({ price: 1.5 }, { price: 1.7 }),
};

describe("WHAT FITS — every type in every state", () => {
  for (const [name, facts] of Object.entries(DATA)) {
    it(`${name}: what is enabled can be drawn, what is not says why and has a way out`, () => {
      for (const type of DATA_TYPES) {
        const lacks = whatItLacks(type, facts);
        const config = settle(type, {}, facts);
        const problem = problemOf(type, config, facts);
        if (lacks === null) {
          const asks = needsQuestion(type, config, facts);
          expect(problem?.asks ?? false).withContext(type).toBe(asks);
          expect(hasSettings(type, config, facts)).withContext(type).toBe(!asks);
          // The goal of a progress bar is the person's to say.
          if (!asks && type !== "progress") expect(problem).withContext(type).toBeNull();
          continue;
        }
        expect(problem?.says).withContext(type).toMatch(/^An? [a-z ]+ needs .+\.$/);
        expect(problem?.says).withContext(type).toContain(lacks);
        expect(hasSettings(type, config, facts)).withContext(type).toBe(false);
        const out = problem!.instead!.type;
        expect(whatItLacks(out, facts)).withContext(`${out} instead of ${type}`).toBeNull();
        const next = problemOf(out, settle(out, settingsForType(out, config), facts), facts);
        expect(next === null || next.asks).withContext(`${out} instead of ${type}`).toBeTrue();
      }
    });
    it(`${name}: the same for every kind of chart`, () => {
      if (whatItLacks("chart", facts) !== null) return;
      expect(whatChartLacks(bestChart(facts), facts)).toBeNull();
      for (const kind of CHART_KINDS) {
        const config = settle("chart", { dslConfig: { type: kind } } as unknown as WidgetDisplayConfig, facts);
        const problem = problemOf("chart", config, facts);
        const lacks = whatChartLacks(kind, facts);
        if (lacks === null) {
          expect(problem === null || problem.asks).withContext(kind).toBeTrue();
          continue;
        }
        expect(problem?.says).withContext(kind).toContain(lacks);
        expect(problem?.instead?.type).withContext(kind).toBe("chart");
        const next = problemOf("chart", settle("chart", pickedAgain(config, "chartType"), facts), facts);
        expect(next === null || next.asks).withContext(`instead of ${kind}`).toBeTrue();
      }
    });
    it(`${name}: the best type is one that fits`, () => expect(fitting(facts)).toContain(bestType(facts)));
  }

  it("needs are said as a person would say them", () => {
    const needs = (facts: WidgetFacts, ...types: WidgetType[]) => types.map((type) => whatItLacks(type, facts));
    expect(needs(byRegion, "value", "gauge", "progress")).toEqual(Array(3).fill("one number, not 3 rows"));
    expect(needs(byRegion, "trend", "sankey", "map"))
      .toEqual(["a date and a number", "two names, from and to, and a number", "a country, a state, or a latitude and longitude"]);
    expect(needs(total, "chart", "pivot")).toEqual(["a name or a date, and a number", "a name or a date to group by"]);
    expect(needs(DATA["one text"], "value", "gauge")).toEqual([null, "a number"]);
    expect(needs(DATA["a number per month and name"], "trend")).toEqual(["one row per date"]);
    expect(needs(DATA["a number per country and month"], "map")).withContext("amounts of one place add up").toEqual([null]);
    const twice = (field: string) => sql({ country: "Germany", [field]: 5 }, { country: "Germany", [field]: 7 }, { country: "Spain", [field]: 1 });
    expect(needs(twice("avg_price"), "map")).toEqual(["sums or counts, not averages, or one row per place"]);
    expect(needs(twice("revenue"), "map")).toEqual([null]);
    expect(needs(sql({ country: "Germany" }, { country: "Germany" }, { country: "Spain" }), "map")).withContext("the rows are counted").toEqual([null]);
    expect(needs(sql({ channel: "web", status: "paid", avg_price: 5 }, { channel: "shop", status: "open", avg_price: 7 }), "sankey")).toEqual(["sums or counts, not averages"]);
    expect(needs(DATA["the rows of a list of names"], "trend", "sankey")).toEqual(["a date", "two names, from and to"]);
    expect(CHART_KINDS.map((kind) => whatChartLacks(kind, byRegionAndCategory)).filter(Boolean)).toEqual([
      "a name or a date, and two numbers", "two numbers, and many rows", "three numbers, and many rows", "a name with 5 rows or more, and a number",
    ]);
  });
  it("a chart that shows the parts of something is offered only where the numbers are parts", () => {
    const refused = (rows: Row[]) => Object.fromEntries(CHART_KINDS.flatMap((kind) => { const why = whatChartLacks(kind, sql(...rows)); return why && kind !== "boxplot" && kind !== "combo" && !kind.startsWith("s") && kind !== "bubble" ? [[kind, why]] : []; }));
    const [adds, noLoss] = ["sums or counts, not averages", "numbers of zero and more"];
    expect(refused([{ product: "a", revenue: 5 }, { product: "b", revenue: 7 }])).toEqual({});
    expect(refused([{ product: "a", profit: 5 }, { product: "b", profit: -7 }])).toEqual({ pie: noLoss, doughnut: noLoss, funnel: noLoss });
    expect(refused([{ product: "a", avg_price: 5 }, { product: "b", avg_price: 7 }])).toEqual({ pie: adds, doughnut: adds, waterfall: adds });
    expect(refused([{ product: "a", change: 5 }, { product: "b", change: 7 }])).withContext("a change is a step").toEqual({ pie: adds, doughnut: adds });
  });
  it("one that has a number it cannot show says so, and one that fits is there to pick", () => {
    const facts = sql({ product: "a", revenue: 5, profit: 2 }, { product: "b", revenue: 7, profit: -1 });
    expect([numbersFor("pie", facts), numbersFor("waterfall", facts), numbersFor("bar", facts)]).toEqual([["revenue"], ["revenue", "profit"], ["revenue", "profit"]]);
    const pie = { dslConfig: { type: "pie", data: { labelField: "product", datasets: [{ field: "profit" }] } } } as WidgetDisplayConfig;
    expect(misfitOf("chart", pie, facts)?.says).toBe("A pie chart needs numbers of zero and more.");
  });
  it("a box is made of five rows or more", () => {
    const people = (each: number) => sql(...["junior", "senior"].flatMap((level) => Array.from({ length: each }, (_, i) => ({ level, name: `${level} ${i}`, salary: 100 + i }))));
    expect([whatChartLacks("boxplot", people(4)), whatChartLacks("boxplot", people(5))]).toEqual(["a name with 5 rows or more, and a number", null]);
    expect(namesOfBoxes(people(5))).withContext("not one box for each person").toEqual(["level"]);
  });
});

describe("WHAT FITS — what people ask", () => {
  const { ordersSchema, customersSchema, productsSchema, employeesSchema, categoriesSchema, suppliersSchema, shippersSchema, orderDetailsSchema } = northwind;
  const rows = (table: TableSchema, count: number, different?: Record<string, number>) => opened(table, rowsFor(table, count, different));
  /** The categories where the database keeps their description as VARCHAR (SQLite, DuckDB) and not as CLOB. */
  const shortText = { ...categoriesSchema, columns: categoriesSchema.columns.map((c) => (c.typeName === "CLOB" ? { ...c, typeName: "VARCHAR" } : c)) };
  const withPicture = { ...categoriesSchema, columns: [...categoriesSchema.columns, column("Picture", "BLOB")] };
  const ASKED: [string, WidgetFacts, VisualizeAs, string?][] = [
    ["Nancy opens the customers to phone her German accounts", rows(customersSchema, 25, northwind.customersCardinality), northwind.ROWS_WITH_PLACES],
    ["a new hire puts the orders on the canvas", rows(ordersSchema, 79, northwind.ordersCardinality), northwind.ROWS_WITH_PLACES_AND_DATES],
    ["the warehouse opens the products", rows(productsSchema, 20, northwind.productsCardinality), northwind.ROWS_WITH_NAMES],
    ["HR opens the employees", rows(employeesSchema, 3, northwind.employeesCardinality), northwind.ROWS_WITH_PLACES_AND_DATES],
    ["an analyst opens the categories, a name and a description", rows(categoriesSchema, 8), northwind.ROWS_WITH_ONE_NAME],
    ["an analyst opens them in another database", rows(shortText, 8), northwind.ROWS_WITH_ONE_NAME],
    ["an analyst opens them with their pictures, which nobody has added yet", rows(withPicture, 8, { Picture: 0 }), northwind.ROWS_WITH_ONE_NAME],
    ["procurement opens the suppliers", rows(suppliersSchema, 6, { Region: 3 }), northwind.ROWS_WITH_PLACES],
    ["a developer opens the order details: keys and numbers", rows(orderDetailsSchema, 60, { Discount: 5 }), northwind.ROWS_OF_NUMBERS],
    ["Andrew: what did we spend on freight?", bySql(northwind.totalFreightKpiResult), northwind.ONE_NUMBER],
    ["Andrew: how many orders did we process?", bySql(northwind.orderCountKpiResult), northwind.ONE_NUMBER],
    ["the CFO: freight and orders, two numbers", sql({ total_freight: 4237.82, order_count: 79 }), northwind.TWO_NUMBERS_IN_ONE_ROW],
    ["Janet: freight per month", bySql(northwind.salesByMonthResult), northwind.NUMBER_PER_DATE, "line"],
    ["marketing: which countries bring in the most freight?", bySql(northwind.salesByCountryResult), northwind.NUMBER_PER_PLACE, "bar"],
    ["the sales director: the top 10 products", bySql(northwind.top10ProductsByRevenueResult), northwind.NUMBER_PER_NAME, "row"],
    ["Janet: the top 15 customers", bySql(northwind.topCustomersByOrderCountResult), northwind.NUMBER_PER_NAME, "row"],
    ["marketing: how many products per category?", bySql(northwind.productsPerCategoryResult), northwind.NUMBER_PER_NAME, "bar"],
    ["operations: which shipper handles most orders?", bySql(northwind.ordersByShipperResult), northwind.NUMBER_PER_NAME, "bar"],
    ["marketing: which day of the week has most orders?", bySql(northwind.ordersByDayOfWeekResult), northwind.NUMBER_PER_NAME, "bar"],
    ["the regional manager: freight per country and month", bySql(northwind.salesByCountryAndMonthResult), northwind.withMap(northwind.NUMBER_PER_DATE_AND_NAME), "line"],
    ["the sales director: freight per employee and month", bySql(northwind.employeePerformanceByMonthResult), northwind.NUMBER_PER_DATE_AND_NAME, "line"],
    ["an analyst: which customer buys which product?", bySql(northwind.customerProductFlowResult), northwind.NUMBER_PER_TWO_NAMES, "bar"],
    ["an analyst: which customer ships to which country?", bySql(northwind.customerCountryFlowResult), northwind.withMap(northwind.NUMBER_PER_TWO_NAMES), "bar"],
    ["three names and a number", DATA["a number per three names"], northwind.NUMBER_PER_THREE_NAMES],
  ];
  for (const [question, facts, { best, fits }, chart] of ASKED) {
    it(question, () => {
      expect(fitting(facts)).toEqual(fits);
      expect(bestType(facts)).toBe(best);
      if (chart) expect(bestChart(facts)).toBe(chart as never);
    });
  }
  it("the 3 shippers: a name and a phone number", () => expect(bestType(rows(shippersSchema, 3))).toBe("tabulator"));
});

describe("WHAT FITS — the best one", () => {
  it("a filter that leaves one row, or none, changes nothing", () => {
    for (const name of ["a number per name, one row left by a filter", "a number per name, no row left by a filter"]) {
      expect([bestType(DATA[name]), bestChart(DATA[name])]).withContext(name).toEqual(["chart", "bar"]);
    }
  });
  it("how many orders there are and when the last one came is one row to read, no line with a single dot", () => {
    const latest = asked(SALES, { summarize: [{ aggregation: "count", field: "" }, { aggregation: "max", field: "order_date" }] },
      answer([{ count: 24000, order_date_max: "2026-09-30" }]));
    expect(bestType(latest)).toBe("tabulator");
    expect(fitting(latest)).not.toContain("chart");
    expect(fitting(latest)).not.toContain("trend");
    expect(bestType(asked(SALES, { summarize: [{ aggregation: "max", field: "order_date" }] }, answer([{ order_date_max: "2026-09-30" }])))).toBe("value");
    // The same question for each region has names again.
    expect(bestType(asked(SALES, { groupBy: ["region"], summarize: sums("amount") }, answer([{ region: "N", amount_sum: 5 }])))).toBe("chart");
  });
  it("SQL that names its rows by a number: a year, a yes or no, a rating", () => {
    const best = (...data: Row[]) => [bestType(sql(...data)), bestChart(sql(...data))];
    expect(best({ year: 2024, revenue: 5.5 }, { year: 2025, revenue: 7.5 })).toEqual(["chart", "line"]);
    expect(best({ is_active: 0, revenue: 5.5 }, { is_active: 1, revenue: 7.5 })).toEqual(["chart", "bar"]);
    expect(best({ rating: 1, answers: 5 }, { rating: 2, answers: 7 }, { rating: 3, answers: 7 })).toEqual(["chart", "bar"]);
    expect(best({ price: 1.5, stock: 3 }, { price: 1.7, stock: 5 })).toEqual(["chart", "scatter"]);
    // An amount or a count names the rows only where they come in its order: the customers with one order, with two, with three.
    expect(best({ orders: 1, customers: 50 }, { orders: 2, customers: 31 }, { orders: 3, customers: 8 })).toEqual(["chart", "bar"]);
    expect(best({ qty: 128, revenue: 17000 }, { qty: 70, revenue: 7100 }, { qty: 84, revenue: 2500 })).toEqual(["chart", "scatter"]);
    expect(best({ revenue: 900, profit: 120 }, { revenue: 400, profit: 90 }, { revenue: 700, profit: 60 })).toEqual(["chart", "scatter"]);
    // None and all of them are shares, not a yes and a no.
    const rates = sql({ status: "open", return_rate: 0 }, { status: "returned", return_rate: 1 });
    expect(rates.numbers.map((c) => c.columnName)).toEqual(["return_rate"]);
  });
  it("SQL that names its rows by a number and a name together: the months since somebody signed up, for each group", () => {
    const curve = sql(...[1, 2, 3].flatMap((month_since_signup) => ["before March", "from March"].map((cohort_group, i) => ({ month_since_signup, cohort_group, kept: 90 - month_since_signup * 7 + i }))));
    expect(curve.dims.map((c) => c.columnName)).toEqual(["month_since_signup", "cohort_group"]);
    expect([bestType(curve), curve.numbers.map((c) => c.columnName)]).toEqual(["chart", ["kept"]]);
    // A number beside a name that is there once is an amount, and so is one whose values do not come back.
    expect(sql({ product: "a", sold: 3, revenue: 7 }, { product: "b", sold: 3, revenue: 9 }).dims.length).toBe(1);
    expect(sql({ shop: "a", sold: 31, revenue: 7 }, { shop: "a", sold: 45, revenue: 9 }, { shop: "b", sold: 28, revenue: 4 }, { shop: "b", sold: 31, revenue: 5 }).dims.length).toBe(1);
  });
  it("two numbers of another kind or size are bars and a line, each on its own axis", () => {
    expect(bestChart(sql({ channel: "web", revenue: 910000, orders: 212 }, { channel: "store", revenue: 640000, orders: 180 }))).toBe("combo");
    expect(bestChart(sql({ channel: "web", revenue: 910, cost: 212 }, { channel: "store", revenue: 640, cost: 180 }))).toBe("bar");
  });
  it("long names stand beside the bars, short ones under them", () => {
    const of = (name: (i: number) => string, many = 12) => sql(...Array.from({ length: many }, (_, i) => ({ product: name(i), revenue: 900 - i })));
    expect([bestChart(of((i) => `Cobalt Workstation ${i}`)), bestChart(of((i) => `P-${i}`)), bestChart(of((i) => `Cobalt Workstation ${i}`, 4))]).toEqual(["row", "bar", "bar"]);
    expect(bestChart(of((i) => `P-${i}`, 400))).withContext("twenty of them are drawn").toBe("bar");
    const kept = (i: number) => ["Oslo", "Lima"][i % 2];
    const stock = (names: number) => sql(...Array.from({ length: 12 }, (_, i) => ({ product: `Cobalt Workstation ${i % names}`, warehouse: kept(i), in_stock: 90 - i })));
    expect([bestChart(stock(12)), bestChart(stock(6))]).withContext("the warehouse of each product, and each product in two of them").toEqual(["row", "bar"]);
  });
  it("two names with hundreds of values each are a table: no picture tells so many colors apart", () => {
    const many = Array.from({ length: 120 }, (_, i) => ({ customer: `Customer ${i}`, product: `Product ${(i * 7) % 90}`, revenue: i }));
    expect(bestType(sql(...many, ...many.map((r) => ({ ...r, product: "Product 3" }))))).toBe("tabulator");
  });
  it("the values of a column count, not its name alone", () => {
    const status = sql({ state: "open", orders: 5 }, { state: "paid", orders: 7 });
    expect([bestType(status), whatItLacks("map", status)]).toEqual(["chart", "a country, a state, or a latitude and longitude"]);
    expect(bestType(sql({ state: "Texas", orders: 5 }, { state: "Ohio", orders: 7 }))).toBe("map");
    expect(bestType(sql({ region: "EMEA", orders: 5 }, { region: "APAC", orders: 7 }))).toBe("chart");
    expect(bestType(sql({ market: "Germany", orders: 5 }, { market: "Spain", orders: 7 }))).withContext("countries, whatever their column is called").toBe("map");
    expect(bestType(sql({ state: "OK", orders: 5 }, { state: "FAILED", orders: 7 }))).withContext("not Oklahoma").toBe("chart");
    expect(bestType(sql({ word: "it", uses: 5 }, { word: "no", uses: 7 }))).withContext("not Italy and Norway").toBe("chart");
    expect(bestChart(sql({ date: "soon", orders: 5 }, { date: "later", orders: 7 }))).toBe("bar");
  });
  it("a flow is one when its columns say so, two other names are bars in colors", () => {
    expect(bestType(DATA["a flow"])).toBe("sankey");
    expect(bestType(byRegionAndCategory)).toBe("chart");
    // A chart has room for one number there, a pivot for all of them.
    const [one, two] = [{ region: "N", category: "a", revenue: 5, orders: 2 }, { region: "S", category: "b", revenue: 7, orders: 3 }];
    expect(bestType(sql(one, two, { ...one, category: "b" }))).toBe("pivot");
  });
  it("a latitude and a longitude are one place: pins, and nothing to group by or to add up", () => {
    const { places } = DATA;
    expect(bestType(places)).toBe("map");
    expect(whatItLacks("sankey", places)).toBe("two names, from and to, and a number");
    const pivot = settle("pivot", {}, places).dslConfig as { rows: string[]; cols: string[]; values: string[] };
    expect([...pivot.rows, ...pivot.cols, ...pivot.values]).toEqual(["city", "people"]);
    expect(bestType(sql({ latitude: 46.9, longitude: 7.4 }, { latitude: 41.9, longitude: 12.4 }))).toBe("map");
  });
});

describe("WHAT FITS — the data changes under a type a person picked", () => {
  const says = (type: WidgetType, facts: WidgetFacts, config: WidgetDisplayConfig = {}) => misfitOf(type, config, facts);
  it("it says what it needs and offers the type that shows this data", () => {
    expect(says("value", byRegion)).toEqual({ says: "A value needs one number, not 3 rows.", instead: { type: "chart", called: "bar chart" } });
    expect(says("trend", byRegion)).toEqual({ says: "A trend needs a date and a number.", instead: { type: "chart", called: "bar chart" } });
    expect(says("chart", total)).toEqual({ says: "A bar chart needs a name or a date, and a number.", instead: { type: "value", called: "value" } });
    expect(says("map", byMonth)?.instead).toEqual({ type: "chart", called: "line chart" });
    expect(says("sankey", byCountry)?.instead).toEqual({ type: "map", called: "map" });
    expect(says("pivot", DATA["two numbers in one row"])?.instead).toEqual({ type: "tabulator", called: "table" });
  });
  it("a chart that is right but of the wrong kind stays a chart", () => {
    const scatter = { dslConfig: { type: "scatter" } } as unknown as WidgetDisplayConfig;
    expect(says("chart", byMonth, scatter)).toEqual({ says: "A scatter chart needs two numbers, and many rows.", instead: { type: "chart", called: "line chart" } });
    const area = { dslConfig: { type: "area" } } as unknown as WidgetDisplayConfig;
    expect(says("chart", total, area)).toEqual({ says: "An area chart needs a name or a date, and a number.", instead: { type: "value", called: "value" } });
  });
  it("where a setting of the type is the way out, it stays in reach", () => {
    const regions: WidgetDisplayConfig = { mapType: "region" };
    expect(says("map", DATA.places, regions)).toEqual({ says: "A map needs a country or a state." });
    expect(hasSettings("map", regions, DATA.places)).toBe(true);
  });
  it("a picture of a hundred colors tells nothing: it says so and what to do", () => {
    const facts = sql(...Array.from({ length: 240 }, (_, i) => ({ invoice: `No ${i}`, month: `2026-0${1 + (i % 2)}-01`, product: `Product ${i % 120}`, channel: `Channel ${i % 3}`, revenue: i })));
    const by = (seriesField: string, labelField = "invoice") => ({ dslConfig: { type: "line", data: { labelField, seriesField, datasets: [{ field: "revenue" }] } } }) as unknown as WidgetDisplayConfig;
    expect(says("chart", facts, by("product"))?.says).toBe('"product" has 120 values, too many colors to tell apart. Pick another column for the colors in the panel on the right.');
    expect(says("chart", facts, by("channel"))).toBeNull();
    expect(says("chart", facts, by("product", "month"))).withContext("by month every other column would leave some of it out")
      .toEqual({ says: '"product" has 120 values, too many colors to tell apart.', instead: { type: "tabulator", called: "table" } });
  });
  it("a chart written in code is its author's business", () => {
    const coded = { dslConfig: { type: "bar", data: { labels: ["a"], datasets: [{ label: "x", data: [1] }] } } } as unknown as WidgetDisplayConfig;
    expect(problemOf("chart", coded, total)).toBeNull();
  });
});

describe("WHAT FITS — no drawing shows only a part of its numbers without a word", () => {
  // The lines of the sales, and what a question with these groups answers, added up here by hand.
  const LINES = rowsFor(SALES, 420, { region: 3, category: 4, channel: 5, country: 6, amount: 90 });
  const add = (values: unknown[]) => values.reduce<number>((all, v) => all + Number(v), 0);
  const answered = (groupBy: string[], limit = 1000): WidgetFacts => {
    const groups = new Map<string, Row[]>();
    for (const line of LINES) { const key = JSON.stringify(groupBy.map((g) => line[g])); groups.set(key, [...(groups.get(key) ?? []), line]); }
    const rows = [...groups.values()].map((lines) => ({ ...Object.fromEntries(groupBy.map((g) => [g, lines[0][g]])), amount_sum: add(lines.map((l) => l.amount)) }));
    return asked(SALES, { groupBy, summarize: sums("amount"), limit }, answer(rows.slice(0, limit)));
  };
  const all = add(LINES.map((l) => l.amount));
  const kind = (type: string) => ({ dslConfig: { type } }) as unknown as WidgetDisplayConfig;
  const drawnBy = (type: WidgetType, config: WidgetDisplayConfig, facts: WidgetFacts) => { const settled = settle(type, config, facts); return { settled, problem: problemOf(type, settled, facts) }; };
  /** The numbers as such a chart puts them on the page: one for each name of each color, the last row of it, or, for parts, all of them. */
  const seen = (config: WidgetDisplayConfig, facts: WidgetFacts, isAdded: boolean) => {
    const { data } = config.dslConfig as { data: { labelField: string; seriesField?: string; datasets: { field: string }[] } }, marks = new Map<string, unknown[]>();
    for (const row of facts.rows) {
      const at = JSON.stringify([row[data.labelField], isAdded || data.seriesField === undefined ? null : row[data.seriesField]]), value = row[data.datasets[0].field];
      marks.set(at, isAdded ? [...(marks.get(at) ?? []), value] : [value]);
    }
    return add([...marks.values()].flat());
  };
  const GROUPS = [["region"], ["region", "category"], ["region", "category", "channel"], ["category", "country", "region", "channel"]];

  for (const type of ["bar", "row", "line", "area", "pie", "doughnut", "waterfall", "funnel"]) {
    it(`a ${type} that is drawn has all of it, and one that would not says so`, () => {
      const isAdded = !["bar", "row", "line", "area"].includes(type);
      for (const limit of [1000, 40]) for (const groupBy of GROUPS) {
        const facts = answered(groupBy, limit), { settled, problem } = drawnBy("chart", kind(type), facts), isAll = seen(settled, facts, isAdded) === all;
        expect(problem === null).withContext(`${groupBy.join()}, ${limit} rows at most`).toBe(isAll);
        if (problem) expect([problem.instead?.type, hasSettings("chart", settled, facts)]).toEqual([isAdded ? "tabulator" : "pivot", true]);
      }
    });
  }
  it("it says which names it has no place for, with a pivot or a table one click away, and both of them show all", () => {
    const facts = answered(["region", "category", "channel"]), { settled, problem } = drawnBy("chart", kind("bar"), facts);
    expect((settled.dslConfig as { data: unknown }).data).toEqual(jasmine.objectContaining({ labelField: "region", seriesField: "category" }));
    expect(problem).toEqual({
      says: 'A bar chart has no place for "channel": each bar would show only a part.',
      instead: { type: "pivot", called: "pivot" }, or: { type: "tabulator", called: "table" }, leavesOut: ["channel"],
    });
    for (const { type } of [problem!.instead!, problem!.or!]) expect(drawnBy(type, settled, facts).problem).withContext(type).toBeNull();
    expect(drawnBy("chart", kind("line"), answered(["region", "category", "channel", "country"])).problem?.says)
      .toBe('A line chart has no place for "channel" and "country": each point would show only a part.');
  });
  it("the groups that are not drawn are named where the question is asked", () => {
    const groupBy = ["region", "category", "channel"], query: VisualQuery = { table: "sales", filters: [], summarize: sums("amount"), groupBy, sort: [], names: { category: "kind" } };
    const at = (x: string, split?: string, type = "bar") => ({ dslConfig: { type, data: { labelField: x, seriesField: split } } }) as unknown as WidgetDisplayConfig;
    const said = (type: WidgetType, config: WidgetDisplayConfig, more: Partial<VisualQuery> = {}) => groupsNotDrawn(type, config, { ...query, ...more });
    expect([said("chart", at("region", "kind")), said("chart", at("kind", undefined, "pie")), said("chart", at("region"))]).toEqual([["channel"], ["region", "channel"], ["category", "channel"]]);
    expect([said("map", { mapType: "region", regionField: "region" }), said("sankey", { sourceField: "region", targetField: "kind" }), said("trend", { dateField: "channel" })])
      .toEqual([["category", "channel"], ["channel"], ["region", "category"]]);
    // What shows every column, and what has nothing to draw yet.
    for (const [type, config] of [["tabulator", {}], ["pivot", {}], ["map", { mapType: "pin" }], ["chart", { dslConfig: { type: "scatter" } }], ["chart", {}], ["map", {}],
      ["map", { mapType: "region" }], ["chart", { dslConfig: { type: "bar" } }]] as [WidgetType, WidgetDisplayConfig][]) {
      expect(said(type, config)).withContext(JSON.stringify([type, config])).toEqual([]);
    }
    expect(said("chart", at("region", "kind"), { groupBy: ["region", "category"] })).toEqual([]);
    // The id that keeps two customers of one name apart: each has a bar of its own. Another id has none.
    const linked = [{ name: "customer_name", column: "name", way: [{ from: ["customer_id"], table: "customers", key: ["customer_id"] }] }];
    expect(said("chart", at("customer_name"), { linked, groupBy: ["customer_name", "customer_id"] })).toEqual([]);
    expect(said("chart", at("customer_name"), { linked, groupBy: ["customer_name", "order_id"] })).toEqual(["order_id"]);
    expect(said("chart", at("region"), { linked, groupBy: ["region", "customer_name", "customer_id"] })).toEqual(["customer_name", "customer_id"]);
  });
  it("two customers of one name have a bar each, and the id that keeps them apart is no second name to draw", () => {
    const people: TableSchema = { tableName: "customers", tableType: "TABLE", primaryKeyColumns: ["customer_id"], columns: [column("customer_id", "INTEGER"), column("name", "VARCHAR"), column("credit", "DOUBLE")] };
    for (const groupBy of [["customer_id", "name"], ["name", "customer_id"]]) {
      const facts = asked(people, { groupBy, summarize: sums("credit") }, answer(["Karl Park", "Karl Park", "Ann Lee"].map((name, i) => ({ customer_id: i, name, credit_sum: 5 + i }))));
      const { settled, problem } = drawnBy("chart", {}, facts), { data } = settled.dslConfig as { data: { labelField: string; seriesField?: string } };
      expect([bestType(facts), data.labelField, data.seriesField, problem]).withContext(groupBy.join()).toEqual(["chart", "name", undefined, null]);
    }
  });
  it("the numbers that are not drawn are named there too, and one that has another use is not", () => {
    const query: VisualQuery = { table: "sales", filters: [], summarize: sums("amount", "cost", "quantity"), groupBy: ["region"], sort: [] };
    const answered = ["region", "amount_sum", "cost_sum", "quantity_sum"].map((name) => column(name, "DOUBLE"));
    const said = (type: WidgetType, config: WidgetDisplayConfig, more: Partial<VisualQuery> = {}, columns: ColumnSchema[] | null = answered) =>
      numbersNotDrawn(type, config, { ...query, ...more }, columns).map((measure) => measure.field);
    const at = (type: string, fields: string[], more: object = {}, data: object = {}) =>
      ({ dslConfig: { type, ...more, data: { labelField: "region", datasets: fields.map((field) => ({ field })), ...data } } }) as unknown as WidgetDisplayConfig;
    // A widget with one number, and a chart with room for one: a pie, and bars that a second name colors.
    for (const [type, config] of [["value", { field: "amount_sum" }], ["trend", { field: "amount_sum", dateField: "region" }], ["map", { mapType: "region", regionField: "region", field: "amount_sum" }],
      ["sankey", { field: "amount_sum" }], ["gauge", { field: "amount_sum" }], ["progress", { field: "amount_sum" }], ["chart", at("pie", ["amount_sum", "cost_sum"])],
      ["chart", at("bar", ["amount_sum", "cost_sum"], {}, { seriesField: "category" })], ["chart", at("bar", ["amount_sum"])]] as [WidgetType, WidgetDisplayConfig][]) {
      expect(said(type, config)).withContext(JSON.stringify([type, config])).toEqual(["cost", "quantity"]);
    }
    // A goal, an end of a scale, the size of a point, the order of the rows, and which groups stay.
    expect(said("chart", at("bar", ["amount_sum"], { goalField: "cost_sum" }))).toEqual(["quantity"]);
    expect(said("gauge", { field: "amount_sum", maxField: "cost_sum" })).toEqual(["quantity"]);
    expect(said("progress", { field: "amount_sum", goalField: "cost_sum" })).toEqual(["quantity"]);
    expect(said("chart", at("bubble", ["amount_sum"], { bubbleSizeField: "cost_sum" }, { labelField: "quantity_sum" }))).toEqual([]);
    expect(said("value", { field: "amount_sum" }, { sort: [{ column: "cost_sum", direction: "DESC" }] })).toEqual(["quantity"]);
    expect(said("value", { field: "amount_sum" }, { summarize: [...sums("amount"), { ...sums("cost")[0], having: { operator: ">", value: "5" } }] })).toEqual([]);
    // While the answer is on its way nothing is said, and nothing of what shows every number, or has none to draw.
    expect(said("value", { field: "amount_sum" }, {}, answered.slice(0, 2))).toEqual([]);
    for (const [type, config] of [["tabulator", {}], ["pivot", {}], ["html", {}], ["map", { mapType: "pin", field: "amount_sum" }], ["value", {}], ["value", { field: "gone" }],
      ["chart", { dslConfig: { type: "bar", data: { datasets: [{ data: [1, 2] }] } } }], ["chart", at("line", ["amount_sum", "cost_sum", "quantity_sum"])]] as [WidgetType, WidgetDisplayConfig][]) {
      expect(said(type, config)).withContext(JSON.stringify([type, config])).toEqual([]);
    }
  });
  it("two numbers have no color for a second name: each bar would stand there several times", () => {
    const rows = [["N", "a"], ["N", "b"], ["S", "a"], ["S", "b"], ["W", "a"], ["W", "b"]].map(([region, category], i) => ({ region, category, amount_sum: i, cost_sum: i }));
    const facts = asked(SALES, { groupBy: ["region", "category"], summarize: sums("amount", "cost") }, answer(rows));
    const both = { dslConfig: { type: "bar", data: { labelField: "region", datasets: [{ field: "amount_sum" }, { field: "cost_sum" }] } } } as unknown as WidgetDisplayConfig;
    expect(misfitOf("chart", both, facts)?.leavesOut).toEqual(["category"]);
    expect(drawnBy("chart", { ...both, _auto_chartY: false }, facts).problem?.leavesOut).toEqual(["category"]);
  });
  it("two orders of one name are two bars: an id says no more than that", () => {
    const people = ["Ann", "Ben", "Ann", "Cem", "Dora", "Eva"].map((region, i) => ({ order_id: i + 1, region, amount_sum: i + 1 }));
    const byPerson = { dslConfig: { type: "bar", data: { labelField: "region", datasets: [{ field: "amount_sum" }] } } } as unknown as WidgetDisplayConfig;
    const facts = asked(SALES, { groupBy: ["order_id", "region"], summarize: sums("amount") }, answer(people));
    expect(misfitOf("chart", byPerson, facts)).toBeNull();
    const many = asked(SALES, { groupBy: ["order_id", "region"], summarize: sums("amount") }, answer(people.map((p, i) => ({ ...p, region: `R${i % 2}` }))));
    expect(misfitOf("chart", byPerson, many)?.leavesOut).withContext("the orders of a region are no bars of it").toEqual(["order_id"]);
  });
  it("the rows of a person's own SQL: bars as they come, and never one over the other", () => {
    const lines = sql(...LINES.slice(0, 60).map(({ region, category, amount }) => ({ region, category, amount })));
    expect(bestType(lines)).withContext("a pivot adds them up").toBe("pivot");
    expect(bestType(sql(...LINES.slice(0, 60).map(({ region, category, amount }) => ({ region, category, avg_price: amount }))))).toBe("tabulator");
    expect(drawnBy("chart", kind("bar"), lines).problem?.says)
      .toBe('A bar chart draws one row for each, and several rows have the same "region" and "category": each bar would show only a part.');
    expect(drawnBy("chart", kind("bar"), sql(...LINES.slice(0, 60).map(({ region, amount }) => ({ region, amount })))).problem).toBeNull();
  });
  it("parts, flows and places are not added up from an answer that stops: it says so, and which name to take out", () => {
    const says = 'Only the first 40 rows are read, so each slice would show only a part. Take "category" and "channel" out of Group by to have all of them.';
    expect(drawnBy("chart", kind("pie"), answered(["region", "category", "channel"], 40)).problem).toEqual({ says, instead: { type: "tabulator", called: "table" }, leavesOut: ["category", "channel"] });
    const flow: WidgetDisplayConfig = { sourceField: "region", targetField: "category" };
    expect(misfitOf("sankey", flow, answered(["region", "category", "channel"], 40))?.says).toContain("so each flow would show only a part. Take \"channel\" out");
    expect(misfitOf("sankey", flow, answered(["region", "category", "channel"]))).toBeNull();
    expect(misfitOf("sankey", flow, answered(["region", "category"], 12))).withContext("each flow has a row of its own").toBeNull();
    // Nobody can tell how many a filter of the dashboard asks for.
    const bound = asked(SALES, { groupBy: ["region", "category"], summarize: sums("amount"), limitParam: "howMany" }, answer(answered(["region", "category"]).rows));
    expect(misfitOf("chart", { dslConfig: { type: "pie", data: { labelField: "region", datasets: [{ field: "amount_sum" }] } } } as unknown as WidgetDisplayConfig, bound)?.leavesOut).toEqual(["category"]);
  });
});

describe("WHAT FITS — the rows of a table have no answer yet", () => {
  const raw = DATA["the rows of a table"];
  const chart = (type: string) => ({ dslConfig: { type } }) as unknown as WidgetDisplayConfig;
  it("a type that shows an answer offers a first question, one that shows rows draws them", () => {
    const offers = DATA_TYPES.filter((type) => needsQuestion(type, settle(type, {}, raw), raw));
    expect(offers).toEqual(["chart", "value", "pivot", "trend", "gauge", "progress", "map", "sankey"]);
    expect(CHART_KINDS.filter((kind) => !needsQuestion("chart", chart(kind), raw))).toEqual(["scatter", "bubble", "boxplot"]);
  });
  it("rows a person's own SQL lists are drawn as they come, also where clicks could ask for the same", () => {
    const { columns, shape, rows } = raw;
    const asks: VisualQuery = { table: "sales", filters: [], summarize: [], groupBy: [], sort: [] };
    const listed = factsOf({ columns, shape, dataSource: { mode: "sql", sql: "SELECT * FROM sales" }, asks }, answer(rows))!;
    for (const type of DATA_TYPES) expect(needsQuestion(type, settle(type, {}, listed), listed)).withContext(type).toBe(false);
    expect((settle("pivot", {}, listed).dslConfig as { rows?: string[] }).rows?.length).withContext("the pivot sums them itself").toBeGreaterThan(0);
  });
  it("an answer needs none", () => {
    for (const type of DATA_TYPES) expect(needsQuestion(type, {}, byRegion)).withContext(type).toBe(false);
    for (const type of DATA_TYPES) expect(needsQuestion(type, {}, DATA["a flow"])).withContext(type).toBe(false);
  });
  it("bars count the rows by a name; a second number is there for a combo chart when the table has one", () => {
    expect(fittingCharts(raw)).toEqual([...CHART_KINDS]);
    expect(whatChartLacks("combo", DATA["the rows of a list of names"])).toBe("a name or a date, and two numbers");
  });
  it("only what draws the rows themselves needs all of them", () => {
    expect(CHART_KINDS.filter((kind) => drawsRows("chart", chart(kind)))).toEqual(["scatter", "bubble", "boxplot"]);
    expect(DATA_TYPES.filter((type) => drawsRows(type, {}))).toEqual(["map"]);
    expect(drawsRows("html", {})).withContext("what somebody draws themselves").toBeTrue();
  });
});
