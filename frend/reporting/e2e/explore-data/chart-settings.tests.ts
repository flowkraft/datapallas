// The settings of a chart: what one of them writes in its DSL (`lib/explore-data/chart-settings.ts`), and which ones are picked
// from the data (`lib/explore-data/widget-settings.ts`). What `<rb-chart>` draws of them is tested beside it
// (`frend/rb-webcomponents/src/shared/chart-*.test.ts`).

import type { TableSchema } from "@/lib/explore-data/types";
import type { WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import {
  axisEndOf, canSort, axisTitleOf, type ChartMap, drawnAs, legendOf, numbersOf, rightOf, secondAxisOf, seriesOf, splitOf, stackingOf, titleOfChart, withAxisEnd,
  withAxisTitle, withKey, withLegend, withNumberAt, withNumbers, withRight, withSeriesKey, withStacking, withType, withWritten, withXColumn, writtenOf, xOf,
} from "@/lib/explore-data/chart-settings";
import { addsUp } from "@/lib/explore-data/number-format";
import type { WidgetFacts } from "@/lib/explore-data/widget-data";
import { isPickedFromData, pickedAgain, settle, withNone, withPersonsChanges } from "@/lib/explore-data/widget-settings";
import { answer, asked, bySql, factsAbout } from "./helpers/data-of";

type Row = Record<string, unknown>;
const rows = (...data: Row[]): WidgetFacts => bySql(answer(data));
const chartOf = (config: WidgetDisplayConfig): ChartMap => config.dslConfig as ChartMap;
/** What a chart of this data is, with these settings of a person. */
const settled = (facts: WidgetFacts, own: ChartMap = {}): ChartMap => chartOf(settle("chart", { dslConfig: own } as never, facts));
/** A person changes the chart in the panel. */
const change = (config: WidgetDisplayConfig, by: (map: ChartMap) => ChartMap, facts: WidgetFacts): WidgetDisplayConfig =>
  settle("chart", withPersonsChanges(config, { ...config, dslConfig: by(chartOf(config)) } as never), facts);

const CHANNELS = rows({ channel: "web", revenue: 30 }, { channel: "store", revenue: 50 }, { channel: "partner", revenue: 20 });
const MONTHS = rows({ month: "2026-01-01", revenue: 30 }, { month: "2026-02-01", revenue: 50 });
const SPLIT = rows({ channel: "web", segment: "A", revenue: 3 }, { channel: "web", segment: "B", revenue: 5 }, { channel: "store", segment: "A", revenue: 2 }, { channel: "store", segment: "B", revenue: 9 });
const TWO_SIZES = rows({ channel: "web", revenue: 910000, orders: 212 }, { channel: "store", revenue: 640000, orders: 180 });
const MANY = rows(...Array.from({ length: 30 }, (_, i) => ({ product: `Product ${i}`, revenue: i + 1 })));

describe("CHART — one setting in its DSL", () => {
  const bar: ChartMap = { type: "bar", data: { labelField: "channel", datasets: [{ field: "revenue" }, { field: "orders" }] } };

  it("a setting that goes leaves nothing behind", () => {
    const titled = withAxisTitle(bar, "y", "EUR");
    expect(titled.options).toEqual({ scales: { y: { title: { display: true, text: "EUR" } } } });
    expect(withAxisTitle(titled, "y", "")).toEqual(bar);
    expect(withAxisEnd(withAxisEnd(bar, "min", 10), "min", undefined)).toEqual(bar);
    expect(withLegend(withLegend(bar, "none"), "auto")).toEqual(bar);
    expect(withKey(withKey(bar, "sort", "largest"), "sort", undefined)).toEqual(bar);
  });
  it("what an author wrote beside it in code stays", () => {
    const own: ChartMap = { ...bar, options: { scales: { y: { ticks: { stepSize: 5 } } }, plugins: { legend: { labels: { boxWidth: 4 } } } } };
    expect(withAxisEnd(own, "max", 90).options).toEqual({ scales: { y: { ticks: { stepSize: 5 }, max: 90 } }, plugins: { legend: { labels: { boxWidth: 4 } } } });
    expect(withLegend(withLegend(own, "right"), "auto")).toEqual(own);
  });
  it("laid on its side, a chart keeps what was said about its axes", () => {
    const said = withRight(withAxisEnd(withAxisTitle(withAxisTitle(bar, "x", "Channel"), secondAxisOf("bar"), "Orders"), "min", 10), ["orders"]);
    const row = withType(said, "row");
    expect([axisTitleOf(row, "y"), axisEndOf(row, "min"), axisTitleOf(row, secondAxisOf("row")), rightOf(row)]).toEqual(["Channel", 10, "Orders", ["orders"]]);
    expect(withType(row, "bar")).toEqual(said);
  });
  it("a pie has no axes and nothing that stands on another", () => {
    expect(withType(withStacking(withAxisEnd(bar, "min", 10), "on"), "pie")).toEqual({ ...bar, type: "pie" });
  });
  it("bars stand side by side and areas on each other, unless something says otherwise", () => {
    expect([stackingOf(bar), stackingOf({ ...bar, type: "area" })]).toEqual(["off", "on"]);
    for (const stacking of ["on", "off", "percent"] as const) expect(stackingOf(withStacking(bar, stacking))).toBe(stacking);
    expect(stackingOf({ ...bar, options: { scales: { y: { stacked: true } } } })).withContext("in Chart.js's words").toBe("on");
    expect(withStacking({ ...bar, options: { scales: { x: { stacked: true }, y: { stacked: true } } } }, "off")).toEqual({ ...bar, stacked: false });
  });
  it("another number in the place of one keeps its axis and its type, and not its name", () => {
    const own = withSeriesKey(withSeriesKey(withRight(bar, ["orders"]), 1, "type", "line"), 1, "label", "Number of orders");
    expect(seriesOf(withNumbers(own, ["revenue", "visits"]))[1]).toEqual({ field: "visits", yAxisID: "y1", type: "line" });
    expect(seriesOf(withNumbers(own, ["orders"]))).toEqual([{ field: "orders", yAxisID: "y1", type: "line", label: "Number of orders" }]);
  });
  it("a column that is in the chart already changes places with the one it takes", () => {
    const own = withSeriesKey(withRight({ ...bar, type: "combo" }, ["orders"]), 0, "label", "Sales");
    expect(seriesOf(withNumberAt(own, 1, "revenue"))).toEqual([{ field: "orders" }, { field: "revenue", yAxisID: "y1", label: "Sales" }]);
    const points: ChartMap = { type: "scatter", data: { labelField: "discount", datasets: [{ field: "profit" }] } };
    const turned: ChartMap = { type: "scatter", data: { labelField: "profit", datasets: [{ field: "discount" }] } };
    expect([withXColumn(points, "profit"), withNumberAt(points, 0, "discount")]).toEqual([turned, turned]);
    const split: ChartMap = { ...bar, data: { ...bar.data, seriesField: "segment" } };
    expect([xOf(withXColumn(split, "segment")), splitOf(withXColumn(split, "segment"))]).toEqual(["segment", "channel"]);
  });
  it("a line whose numbers are written in code is left alone", () => {
    const coded: ChartMap = { type: "bar", data: { labelField: "channel", datasets: [{ field: "revenue" }, { data: [1, 2], label: "Plan" } as never] } };
    expect(numbersOf(coded)).toEqual(["revenue"]);
    expect(withNumbers(coded, ["orders"]).data!.datasets).toEqual([{ field: "orders" }, { data: [1, 2], label: "Plan" } as never]);
  });
  it("a combo chart is lines over bars", () => {
    expect([drawnAs(bar, 0), drawnAs(bar, 1), drawnAs(withSeriesKey(bar, 1, "type", "bar"), 1)]).toEqual(["bar", "line", "bar"]);
  });
  it("the legend is where it is said to be", () => {
    for (const legend of ["auto", "none", "top", "right", "bottom"] as const) expect(legendOf(withLegend(bar, legend))).toBe(legend);
  });
});

describe("CHART — do the numbers of a column add up?", () => {
  it("amounts, counts and the parts of a whole do, an average, a price and a rate do not", () => {
    for (const name of ["revenue", "amount_sum", "orders", "count", "Freight_sum", "share_pct", "amount_sum_pct", "order_id_count_pct"]) expect(addsUp(name)).withContext(name).toBeTrue();
    for (const name of ["amount_avg", "unit_price", "margin_pct", "win_rate_pct", "amount_sum_change", "margin_rate", "avg_order_value", "customers_distinct", "price_max"]) expect(addsUp(name)).withContext(name).toBeFalse();
  });
});

describe("CHART — its order and how many are shown", () => {
  it("the largest first, a time line as time goes, days and ranges in their own order", () => {
    expect(settled(CHANNELS).sort).toBe("largest");
    expect(settled(MONTHS).sort).toBe("name");
    expect(settled(rows({ day: "Tue", orders: 5 }, { day: "Mon", orders: 9 })).sort).toBe("name");
    expect(settled(rows({ age: "31-60 days", orders: 5 }, { age: "0-30 days", orders: 9 })).sort).toBe("name");
  });
  it("a question that says its order is drawn in it", () => {
    const table: TableSchema = { tableName: "sales", tableType: "TABLE", primaryKeyColumns: [], columns: [{ columnName: "channel", typeName: "VARCHAR", isNullable: true }, { columnName: "amount", typeName: "DOUBLE", isNullable: true }] };
    const f = asked(table, { groupBy: ["channel"], summarize: [{ aggregation: "sum", field: "amount" }], sort: [{ column: "channel", direction: "desc" }] } as never, answer([{ channel: "web", amount_sum: 1 }, { channel: "store", amount_sum: 9 }]));
    expect(settled(f).sort).toBeUndefined();
  });
  it("of more than 20 names the 20 largest, 10 where the bars lie, and never a piece of a time line", () => {
    expect([settled(MANY, { type: "bar" }).topN, settled(MANY).type, settled(MANY).topN]).toEqual([20, "row", 10]);
    expect(settled(rows(...Array.from({ length: 15 }, (_, i) => ({ product: `Product ${i}`, revenue: i + 1 })))).topN).withContext("a few more than ten are all there").toBeUndefined();
    expect(settled(CHANNELS).topN).toBeUndefined();
    const days = rows(...Array.from({ length: 60 }, (_, i) => ({ day: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), orders: i })));
    expect(settled(days, { type: "bar" }).topN).toBeUndefined();
  });
  it("a question in an order of its own is cut only where nobody could read it", () => {
    const bins = (count: number) => factsAbout({ mode: "sql", sql: "SELECT bin, n FROM bins ORDER BY 1" }, answer(Array.from({ length: count }, (_, i) => ({ bin: `Bin ${i}`, n: i + 1 }))), null);
    expect([settled(bins(40)).topN, settled(bins(51)).topN]).toEqual([undefined, 20]);
  });
  it("bars that lie for their long names stay so when a filter leaves a few of them", () => {
    const all = settle("chart", {}, MANY), few = rows({ product: "Product 1", revenue: 5 }, { product: "Product 2", revenue: 7 });
    expect([chartOf(settle("chart", all, few)).type, settled(few).type]).toEqual(["row", "bar"]);
    expect(chartOf(settle("chart", all, CHANNELS)).type).withContext("other names").toBe("bar");
  });
  it("a person can have the order of the data, and all of the names", () => {
    const start = settle("chart", {}, MANY);
    const asGiven = settle("chart", withNone({ ...start, dslConfig: withKey(chartOf(start), "sort", undefined) } as never, "chartSort"), MANY);
    expect([chartOf(asGiven).sort, isPickedFromData(asGiven, "chartSort")]).toEqual([undefined, false]);
    expect(settle("chart", asGiven, MANY)).withContext("and it stays so").toBe(asGiven);
    const five = change(start, (map) => withKey(map, "topN", 5), MANY);
    expect(chartOf(five).topN).toBe(5);
    expect(chartOf(settle("chart", pickedAgain({ ...five, dslConfig: withKey(chartOf(five), "topN", undefined) } as never, "chartTopN"), MANY)).topN).toBe(10);
  });
  it("another column along the axis is not cut and sorted as the one before", () => {
    const two = rows({ product: "A", region: "N", revenue: 3 }, { product: "B", region: "N", revenue: 5 }, { product: "C", region: "S", revenue: 1 });
    const own = change(change(settle("chart", {}, two), (map) => withKey(withKey(map, "sort", "smallest"), "topN", 2), two), (map) => ({ ...map, data: { ...map.data, labelField: "region" } }), two);
    expect([xOf(chartOf(own)), chartOf(own).sort, chartOf(own).topN]).toEqual(["region", "largest", undefined]);
  });
});

describe("CHART — how several numbers stand", () => {
  it("parts of a whole stand on each other, averages side by side", () => {
    expect(settled(SPLIT)).toEqual(jasmine.objectContaining({ type: "bar", stacked: true }));
    expect(splitOf(settled(SPLIT))).toBe("segment");
    expect(settled(rows({ channel: "web", segment: "A", price_avg: 3 }, { channel: "web", segment: "B", price_avg: 5 }, { channel: "store", segment: "A", price_avg: 2 })).stacked).toBeUndefined();
    expect(settled(SPLIT, { type: "area" }).stacked).withContext("an area is, by itself").toBeUndefined();
    expect(settled(rows({ channel: "web", revenue: 3, cost: 2 }, { channel: "store", revenue: 5, cost: 1 }), { type: "area" }).stacked).withContext("revenue on cost is a height that means nothing").toBe(false);
    expect(settled(rows({ channel: "web", segment: "A", profit: -3 }, { channel: "web", segment: "B", profit: 5 }, { channel: "store", segment: "A", profit: 2 })).stacked).withContext("below zero").toBeUndefined();
  });
  it("two numbers of very different size, or of another kind, have an axis each", () => {
    expect(rightOf(settled(TWO_SIZES))).toEqual(["orders"]);
    expect(rightOf(settled(rows({ channel: "web", revenue: 90, late_rate: 0.1 }, { channel: "store", revenue: 60, late_rate: 0.2 })))).toEqual(["late_rate"]);
    expect(rightOf(settled(rows({ channel: "web", revenue: 90, cost: 60 }, { channel: "store", revenue: 70, cost: 40 })))).toEqual([]);
    const planned = rows({ month: "2026-01-01", actual: 90, revenue_target: 80 }, { month: "2026-02-01", actual: 60, revenue_target: 85 });
    const both = { type: "combo", data: { labelField: "month", datasets: [{ field: "actual" }, { field: "revenue_target" }] } } as ChartMap;
    expect(rightOf(settled(planned, both))).withContext("what is compared stands on one axis").toEqual([]);
  });
  it("a goal in a column of its own is a line across, and no bar", () => {
    const f = rows({ month: "2026-01-01", revenue: 30, target: 40 }, { month: "2026-02-01", revenue: 50, target: 45 });
    expect([numbersOf(settled(f)), settled(f).goalField]).toEqual([["revenue"], "target"]);
    const typed = change(settle("chart", {}, f), (map) => withKey(withKey(map, "goalField", undefined), "goal", 60), f);
    expect([chartOf(typed).goalField, chartOf(typed).goal]).toEqual([undefined, 60]);
  });
});

describe("CHART — parts, steps, points and boxes", () => {
  it("a pie shows the seven largest and the rest as one, however its question is sorted", () => {
    const pie = settled(MANY, { type: "pie" });
    expect([pie.sort, pie.topN, pie.others]).toEqual(["largest", 7, undefined]);
    expect(settled(CHANNELS, { type: "doughnut" }).topN).toBeUndefined();
    const sorted: WidgetFacts = { ...MANY, isSorted: true };
    expect([settled(sorted, { type: "pie" }).sort, settled({ ...CHANNELS, isSorted: true }, { type: "pie" }).sort]).toEqual(["largest", undefined]);
  });
  it("the steps of a waterfall and of a funnel stand as the question has them", () => {
    const steps: WidgetFacts = { ...CHANNELS, isSorted: true };
    for (const type of ["waterfall", "funnel"] as const) expect([type, settled(steps, { type }).sort, settled(CHANNELS, { type }).sort]).toEqual([type, undefined, "largest"]);
  });
  it("takes the first number whose parts there can be, and leaves the others of a person behind it", () => {
    const facts = rows({ product: "a", profit: 5, revenue: 9 }, { product: "b", profit: -2, revenue: 7 });
    expect(numbersOf(settled(facts, { type: "pie" }))).toEqual(["revenue"]);
    const bars: ChartMap = { type: "bar", data: { labelField: "product", datasets: [{ field: "profit" }, { field: "revenue" }] } };
    const start = settle("chart", { dslConfig: bars } as never, facts);
    const pie = change(start, (map) => withType(map, "pie"), facts);
    expect(numbersOf(chartOf(pie))).toEqual(["revenue", "profit"]);
  });
  it("says what is written on it: the shares of a pie, both on a funnel, the numbers of a waterfall, unless a person says else", () => {
    expect((["bar", "pie", "doughnut", "waterfall", "funnel"] as const).map((type) => writtenOf({ type }))).toEqual(["none", "percent", "percent", "number", "both"]);
    for (const type of ["pie", "funnel", "waterfall", "bar"] as const) {
      expect(writtenOf(withWritten({ type }, "none"))).withContext(type).toBe("none");
      expect(withWritten(withWritten({ type }, "none"), writtenOf({ type }))).withContext("and nothing is left behind").toEqual({ type });
    }
    expect(withWritten({ type: "pie" }, "number")).toEqual({ type: "pie", valueLabels: true });
  });
  it("another kind of chart does not keep what only the last one had", () => {
    expect(withType({ type: "waterfall", total: "Net", valueLabels: false }, "bar")).toEqual({ type: "bar" });
    expect(withType({ type: "scatter", trendLine: true }, "bar")).toEqual({ type: "bar" });
    expect(withType({ type: "scatter", trendLine: true }, "bubble")).toEqual({ type: "bubble", trendLine: true });
    expect(withType({ type: "pie", valueLabels: "both" }, "funnel")).toEqual({ type: "funnel", valueLabels: "both" });
    expect(withType({ type: "pie", valueLabels: "both" }, "bar")).toEqual({ type: "bar" });
    expect(withType({ type: "bar", sort: "smallest" }, "pie")).toEqual({ type: "pie" });
  });
  it("points have no order, a handful of them have their names, and a person can take those away", () => {
    const [few, many] = [8, 40].map((n) => rows(...Array.from({ length: n }, (_, i) => ({ product: `Product ${i}`, price: i, sold: 3 * i }))));
    const points = { type: "scatter" } as const;
    expect([canSort("scatter"), settled(few, points).valueLabels, settled(many, points).valueLabels]).toEqual([false, true, undefined]);
    const start = settle("chart", { dslConfig: points } as never, few);
    const none = settle("chart", withNone({ ...start, dslConfig: withWritten(chartOf(start), "none") } as never, "chartLabels"), few);
    expect(writtenOf(chartOf(none))).toBe("none");
    expect(chartOf(change(start, (map) => withType(map, "bar"), few)).valueLabels).withContext("bars say no names").toBeUndefined();
  });
  it("the size of a bubble is a number that is never below zero", () => {
    const facts = rows({ product: "a", price: 3, rating: 4, growth: -2, sold: 9 }, { product: "b", price: 5, rating: 3, growth: 1, sold: 7 });
    expect(settled(facts, { type: "bubble" }).bubbleSizeField).toBe("sold");
  });
  it("the boxes stand at a name with many rows, not at one for each", () => {
    const people = rows(...["junior", "senior"].flatMap((level) => Array.from({ length: 6 }, (_, i) => ({ name: `${level} ${i}`, level, salary: 100 + i }))));
    expect(xOf(settled(people, { type: "boxplot" }))).toBe("level");
  });
});

describe("CHART — its title says what it shows", () => {
  const title = (facts: WidgetFacts, own?: ChartMap) => settle("chart", { dslConfig: own } as never, facts).widgetTitle;
  it("as a person would say it", () => {
    expect(title(CHANNELS)).toBe("Revenue by channel");
    expect(title(MONTHS)).toBe("Revenue per month");
    expect(title(SPLIT)).toBe("Revenue by channel and segment");
    expect(title(TWO_SIZES)).toBe("Revenue and orders by channel");
    expect(titleOfChart({ type: "scatter", data: { labelField: "discount", datasets: [{ field: "profit" }] } }, rows({ discount: 1, profit: 2 }), (c) => c)).toBe("profit against discount");
  });
  it("calls a number what its owner calls it, letter for letter", () => {
    const map = settled(TWO_SIZES);
    expect(titleOfChart(withSeriesKey(map, 1, "label", "Orders EU"), TWO_SIZES, (c) => c)).toBe("revenue and Orders EU by channel");
  });
  it("and so do the chart itself and its title, where a label is written in capitals", () => {
    const said = { columnSettings: { orders: { columnTitle: "Gross Orders" }, channel: { columnTitle: "Sales Channel" } } };
    const config = settle("chart", said, TWO_SIZES);
    expect(config.widgetTitle).toBe("Revenue and gross orders by sales channel");
    expect(seriesOf(chartOf(config)).map((d) => d.label)).toEqual([undefined, "Gross Orders"]);
    const points = settle("chart", { columnSettings: { price: { columnTitle: "List Price" } } }, rows({ price: 1.5, sold: 5 }, { price: 1.7, sold: 9 }));
    expect([chartOf(points).type, axisTitleOf(chartOf(points), "x")]).toEqual(["scatter", "List Price"]);
    const goal = settle("chart", { columnSettings: { target: { columnTitle: "To Reach" } } }, rows({ channel: "web", revenue: 5, target: 6 }, { channel: "store", revenue: 7, target: 8 }));
    expect([chartOf(goal).goalField, chartOf(goal).goalLabel]).toEqual(["target", "To Reach"]);
  });
  it("follows the chart until a person writes their own, and can be left out", () => {
    const start = settle("chart", {}, TWO_SIZES);
    const one = change(start, (map) => withNumbers(map, ["orders"]), TWO_SIZES);
    expect(one.widgetTitle).toBe("Orders by channel");
    const own = settle("chart", withPersonsChanges(one, { ...one, widgetTitle: "What we sold" }), TWO_SIZES);
    expect(change(own, (map) => withNumbers(map, ["revenue"]), TWO_SIZES).widgetTitle).toBe("What we sold");
    const none = settle("chart", withNone(start, "widgetTitle"), TWO_SIZES);
    expect(none.widgetTitle || "").toBe("");
    expect(settle("chart", none, TWO_SIZES)).toBe(none);
  });
  it("one that is written into the drawing in code is enough", () => {
    expect(title(CHANNELS, { type: "bar", options: { plugins: { title: { display: true, text: "Sales" } } } })).toBeUndefined();
  });
});
