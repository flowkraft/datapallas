// Where the fields of a pivot stand when nobody said, what is left of a layout when the data changes, what each list offers to who
// arranges it by hand, and what is said of a pivot that would be empty, untrue or unreadable (`lib/explore-data/pivot-layout.ts`).

import type { WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import { pivotDrawnWith, type PivotDslOptions, type PivotLists } from "@/lib/explore-data/dsl-sync/pivot-mapping";
import { canSummarize, fieldsFor, hasTotals, keptLayout, offersFor, pivotProblem, repairedLayout, suggestedLayout, suggestedOrder } from "@/lib/explore-data/pivot-layout";
import type { TableSchema } from "@/lib/explore-data/types";
import { answer, asked, bySql } from "./helpers/data-of";

type Row = Record<string, unknown>;
const ORDERS: TableSchema = {
  tableName: "orders", tableType: "TABLE", primaryKeyColumns: ["order_id"],
  columns: [
    { columnName: "order_id", typeName: "INTEGER" }, { columnName: "order_date", typeName: "DATE" }, { columnName: "channel", typeName: "VARCHAR" },
    { columnName: "status", typeName: "VARCHAR" }, { columnName: "country", typeName: "VARCHAR" }, { columnName: "city", typeName: "VARCHAR" },
    { columnName: "total", typeName: "DECIMAL(12,2)" }, { columnName: "price", typeName: "DECIMAL(12,2)" },
  ].map((c) => ({ ...c, isNullable: true })),
};
/** A row for every combination of so many values of each name, as a question grouped by them answers. */
function grid(names: Record<string, number>, numbers: string[]): Row[] {
  return Object.entries(names).reduce<Row[]>((rows, [name, many]) =>
    rows.flatMap((row) => Array.from({ length: many }, (_, i) => ({ ...row, [name]: name === "order_date" ? `2026-${String(i + 1).padStart(2, "0")}-01` : `${name} ${i}` }))), [{}])
    .map((row, i) => ({ ...row, ...Object.fromEntries(numbers.map((n) => [n, 100 + i])) }));
}
const SUMS = { total_sum: { aggregation: "sum", field: "total" }, price_avg: { aggregation: "avg", field: "price" }, count: { aggregation: "count", field: "*" } };
type Sum = keyof typeof SUMS;
function question(names: Record<string, number>, sums: Sum[], more: object = {}, rows = grid(names, sums)) {
  return asked(ORDERS, { groupBy: Object.keys(names), summarize: sums.map((s) => SUMS[s]), ...("order_date" in names ? { groupByBuckets: { order_date: "month" } } : {}), ...more }, answer(rows));
}
const none = () => false;
const pivotIs = (dslConfig: PivotDslOptions, more: WidgetDisplayConfig = {}): WidgetDisplayConfig => ({ ...more, dslConfig: dslConfig as Record<string, unknown> });

describe("PIVOT LAYOUT — the one nobody has to touch", () => {
  it("the name with the fewest values stands on top, the others down the rows, and every number in the cells", () => {
    expect(suggestedLayout(question({ status: 3, channel: 4 }, ["total_sum", "count"]))).toEqual({ rows: ["channel"], cols: ["status"], values: ["total_sum", "count"] });
    expect(suggestedLayout(question({ order_date: 9, channel: 4 }, ["count"]))).withContext("time goes down").toEqual({ rows: ["order_date"], cols: ["channel"], values: ["count"] });
    expect(suggestedLayout(question({ status: 3, order_date: 9, channel: 4 }, ["count"]))).toEqual({ rows: ["channel", "order_date"], cols: ["status"], values: ["count"] });
  });
  it("one name goes down the rows", () => {
    expect(suggestedLayout(question({ status: 3 }, ["total_sum", "price_avg"]))).toEqual({ rows: ["status"], cols: [], values: ["total_sum", "price_avg"] });
  });
  it("names that would make too many columns stand under each other", () => {
    expect(suggestedLayout(question({ status: 30, channel: 40 }, ["count"]))).toEqual({ rows: ["status", "channel"], cols: [], values: ["count"] });
    expect(suggestedLayout(question({ status: 10, channel: 11 }, ["total_sum", "price_avg", "count"]))).withContext("three numbers for each").toEqual(jasmine.objectContaining({ cols: [] }));
  });
  it("the cities of a country stand under it, and a name with one value is no heading", () => {
    const places = Array.from({ length: 12 }, (_, i) => ({ country: `country ${i % 3}`, city: `city ${i}`, count: i }));
    expect(suggestedLayout(question({ country: 3, city: 12 }, ["count"], {}, places))).toEqual({ rows: ["country", "city"], cols: [], values: ["count"] });
    expect(suggestedLayout(question({ status: 1, channel: 4, order_date: 6 }, ["count"]))).toEqual({ rows: ["status", "order_date"], cols: ["channel"], values: ["count"] });
  });
  it("of the rows of a query in SQL it takes two names that tell them apart, and an amount", () => {
    const rows = Array.from({ length: 200 }, (_, i) => ({
      order_id: i, customer_id: i % 90, is_gift: i % 2 === 0, status: `status ${i % 3}`, channel: `channel ${i % 4}`, country: `country ${i % 20}`,
      price: 2, quantity: i, total: 3 * i, cost: i,
    }));
    const layout = suggestedLayout(bySql(answer(rows)));
    expect([[...layout.rows, ...layout.cols].sort(), layout.values]).toEqual([["channel", "status"], ["quantity"]]);
  });
});

describe("PIVOT LAYOUT — the data changes", () => {
  const now: PivotLists = { rows: ["channel"], cols: ["status"], values: ["count"] };
  it("a filter does not turn it round", () => {
    expect(keptLayout(now, question({ status: 3, channel: 2 }, ["count"]), none)).toBe(now);
    expect(keptLayout(now, question({ status: 1, channel: 1 }, ["count"]), none)).toBe(now);
    expect(keptLayout(now, question({ status: 3, channel: 2 }, ["count"], {}, []), none)).withContext("no rows at all").toBe(now);
    expect(keptLayout({ rows: [], cols: [], values: [] }, question({ status: 3, channel: 2 }, ["count"], {}, []), none)).toEqual({ rows: ["status", "channel"], cols: [], values: ["count"] });
  });
  it("another field, or more columns than fit, lays it out again", () => {
    expect(keptLayout(now, question({ status: 3, channel: 4 }, ["count", "total_sum"]), none).values).toEqual(["count", "total_sum"]);
    expect(keptLayout(now, question({ status: 30, channel: 4 }, ["count"]), none)).toEqual({ rows: ["status"], cols: ["channel"], values: ["count"] });
  });
  const newly = (...names: string[]) => (name: string) => names.includes(name);
  it("in a person's own, a renamed sum keeps its place, what is gone goes, and what is new finds its own", () => {
    const own: PivotLists = { rows: ["status"], cols: ["channel"], values: ["count"] };
    expect(repairedLayout(own, question({ status: 3, channel: 4 }, ["total_sum"]), newly("total_sum"))).toEqual({ ...own, values: ["total_sum"] });
    expect(repairedLayout(own, question({ status: 3 }, ["count"]), none)).toEqual({ ...own, cols: [] });
    expect(repairedLayout(own, question({ status: 3, order_date: 4 }, ["count"]), newly("order_date"))).toEqual({ ...own, cols: ["order_date"] });
    expect(repairedLayout(own, question({ status: 3, channel: 4, order_date: 5 }, ["count", "total_sum"]), newly("order_date", "total_sum")))
      .toEqual({ rows: ["status", "order_date"], cols: ["channel"], values: ["count", "total_sum"] });
  });
  it("what a person took out stays out, and a layout of which nothing is left is none", () => {
    const own: PivotLists = { rows: ["status"], cols: [], values: ["count"] };
    expect(repairedLayout(own, question({ status: 3, channel: 4 }, ["count"]), none)).toEqual(own);
    expect(repairedLayout({ rows: ["old"], cols: ["older"], values: ["oldest"] }, question({ status: 3 }, ["count"]), none)).toBeNull();
    expect(repairedLayout({ rows: [], cols: [], values: [] }, question({ status: 3 }, ["count"]), none)).withContext("emptied by hand").toEqual({ rows: [], cols: [], values: [] });
  });
});

describe("PIVOT ORDER", () => {
  it("time goes on, and names stand with the largest first", () => {
    const f = question({ channel: 4, order_date: 5 }, ["count"]);
    expect([suggestedOrder(f, ["order_date"]), suggestedOrder(f, ["channel"]), suggestedOrder(f, [])]).toEqual(["key_a_to_z", "value_z_to_a", undefined]);
  });
  it("a question that sorts its rows says how", () => {
    const by = (column: string, direction: string) => question({ channel: 4, order_date: 5 }, ["count"], { sort: [{ column, direction }] });
    expect(suggestedOrder(by("order_date", "DESC"), ["order_date"])).toBe("key_z_to_a");
    expect(suggestedOrder(by("count", "ASC"), ["channel"])).toBe("value_a_to_z");
    const sql = { ...bySql(answer(grid({ channel: 4, status: 3 }, ["count"]))), isSorted: true };
    expect(suggestedOrder(sql, ["channel"])).toBe("as_in_data");
  });
});

describe("PIVOT — nothing ends in an empty or an untrue pivot without a word", () => {
  const f = question({ status: 3, channel: 4 }, ["count", "price_avg"]);
  const said = (pivot: PivotDslOptions, facts = f) => pivotProblem(pivotIs(pivot), facts);
  it("a true one has nothing to say", () => {
    expect(said({ rows: ["status"], cols: ["channel"], values: ["count", "price_avg"] })).toBeNull();
    expect(said({ rows: ["status"], cols: [], values: ["count"] })).withContext("counts add up").toBeNull();
    expect(said({ rows: [], cols: [], values: ["count"] })).withContext("the count of all").toBeNull();
  });
  it("an empty one offers to be laid out", () => {
    expect(said({ rows: [], cols: [], values: [] })?.fix).toEqual({ called: "Lay it out for me", pivot: "suggested" });
  });
  it("without a number there is one to add", () => {
    const fix = said({ rows: ["status"], cols: ["channel"], values: [] })?.fix;
    expect(fix).toEqual({ called: "Add “Count”", pivot: { rows: ["status"], cols: ["channel"], values: ["count"] } });
    expect(said({ rows: ["status"], cols: ["channel"], values: [], aggregation: "count" })).withContext("whoever asks to count gets it").toBeNull();
  });
  it("averages of averages are not shown: the name that is missing goes in", () => {
    const problem = said({ rows: ["status"], cols: [], values: ["count", "price_avg"] });
    expect(problem?.says).toBe("“Average price” does not add up: without “Channel” its numbers would not be true. Take it out in the Data tab too, or add it here.");
    expect(problem?.fix).toEqual({ called: "Add “Channel”", pivot: { rows: ["status"], cols: ["channel"], values: ["count", "price_avg"] } });
    expect(said({ rows: ["status"], cols: [], values: ["price_avg"], aggregation: "maximum" })).withContext("the largest average is one").toBeNull();
    const prices = bySql(answer([{ kind: "a", price: 2 }, { kind: "a", price: 4 }, { kind: "b", price: 6 }]));
    expect(said({ rows: [], cols: ["kind"], values: ["price"] }, prices)).withContext("the average of the prices themselves is true").toBeNull();
  });
  it("a number is no heading and a name is no number, wherever they were dropped", () => {
    const top = said({ rows: ["status", "channel"], cols: ["count"], values: ["price_avg"] });
    expect([top?.says, top?.fix]).toEqual(["“Count” is a number. Each of its 12 values would get a column of its own.",
      { called: "Put “Count” in the values", pivot: { rows: ["status", "channel"], cols: [], values: ["price_avg", "count"] } }]);
    const cell = said({ rows: ["status"], cols: [], values: ["channel", "count"] });
    expect([cell?.says, cell?.fix]).toEqual(["“Channel” is a name, and the cells of a pivot hold numbers.",
      { called: "Put “Channel” in the columns", pivot: { rows: ["status"], cols: ["channel"], values: ["count"] } }]);
    const prices = bySql(answer([{ item: "a", price: 2, stock: 9 }, { item: "b", price: 4, stock: 8 }, { item: "c", price: 6, stock: 7 }]));
    expect(said({ rows: ["item", "price"], cols: [], values: ["stock"] }, prices)).withContext("the price of each item beside its name").toBeNull();
  });
  it("too many names side by side go down the rows, and what no pivot can show is a table", () => {
    const many = question({ status: 150, channel: 4 }, ["count"]);
    const wide = said({ rows: ["channel"], cols: ["status"], values: ["count"] }, many);
    expect([wide?.says, wide?.fix?.pivot]).toEqual(["“Status” has 150 values, too many to stand side by side.", { rows: ["channel", "status"], cols: [], values: ["count"] }]);
    const long = said({ rows: ["city"], cols: [], values: ["count"] }, question({ city: 21_000 }, ["count"]));
    expect([long?.asTable, long?.fix]).toEqual([true, undefined]);
  });
});

describe("PIVOT — who adds, moves and takes out fields without thinking ends with a good one", () => {
  const ways = (fields: string[]): PivotLists[] => fields.reduce<PivotLists[]>((all, field) => all.flatMap((l) =>
    [l, { ...l, rows: [...l.rows, field] }, { ...l, cols: [...l.cols, field] }, { ...l, values: [...l.values, field] }]), [{ rows: [], cols: [], values: [] }]);
  const orders = Array.from({ length: 240 }, (_, i) => ({ order_id: i, customer_id: i % 90, status: `status ${i % 3}`, channel: `channel ${i % 4}`, rating: 1 + (i % 5), price: 2 + i, total: 3 * i }));
  const DATA = {
    "two names and a sum": question({ status: 3, channel: 4 }, ["total_sum"]),
    "three names, a count and an average": question({ status: 3, order_date: 9, channel: 4 }, ["count", "price_avg"]),
    "a name with hundreds of values": question({ city: 300, status: 3 }, ["count", "price_avg"]),
    "the orders themselves, in SQL": bySql(answer(orders)),
  };
  for (const [data, f] of Object.entries(DATA)) {
    it(`${data}: every arrangement is good, or says what is wrong and one click puts it right`, () => {
      for (const start of ways(f.columns.map((c) => c.columnName))) {
        const problem = pivotProblem(pivotIs({ ...start }), f);
        if (!problem) continue;
        expect(problem.says.length).withContext(JSON.stringify(start)).toBeGreaterThan(20);
        if (!problem.fix) { expect(problem.asTable).withContext(JSON.stringify(start)).toBe(true); continue; }
        const right = problem.fix.pivot === "suggested" ? { ...suggestedLayout(f) } : problem.fix.pivot;
        expect(pivotProblem(pivotIs(right), f)).withContext(`${JSON.stringify(start)} -> ${JSON.stringify(right)}`).toBeNull();
      }
    });
    it(`${data}: a field that is left out can be added, and what is offered makes a pivot`, () => {
      for (const lists of ways(f.columns.map((c) => c.columnName))) {
        const zones = ["rows", "cols", "values"] as const;
        const left = f.columns.map((c) => c.columnName).filter((n) => ![...lists.rows, ...lists.cols, ...lists.values].includes(n));
        expect(left.filter((n) => !zones.some((zone) => fieldsFor(zone, lists, f).includes(n)))).withContext(JSON.stringify(lists)).toEqual([]);
      }
      const empty: PivotLists = { rows: [], cols: [], values: [] };
      for (const zone of ["rows", "cols"] as const) for (const { field, isTooMuch } of offersFor(zone, empty, f)) {
        const says = pivotProblem(pivotIs({ ...empty, [zone]: [field], aggregation: "count" }), f)?.says ?? "";
        expect(says !== "").withContext(`${zone} ${field}: ${says}`).toBe(isTooMuch === true);
      }
    });
  }
});

describe("PIVOT — what each list offers", () => {
  const empty: PivotLists = { rows: [], cols: [], values: [] };
  it("the ones that make the best pivot first, with what they make of it", () => {
    const f = question({ status: 3, order_date: 9, channel: 4 }, ["count", "price_avg"]);
    expect(offersFor("cols", empty, f)).toEqual([
      { field: "status", makes: "3 columns" }, { field: "channel", makes: "4 columns" }, { field: "order_date", makes: "9 columns" }]);
    expect(offersFor("rows", empty, f).map((o) => o.field)).toEqual(["channel", "order_date", "status"]);
    expect(offersFor("values", empty, f)).toEqual([{ field: "count" }, { field: "price_avg" }]);
    expect(offersFor("cols", { rows: ["order_date"], cols: ["status"], values: ["count", "price_avg"] }, f)).withContext("two numbers under each").toEqual([{ field: "channel", makes: "24 columns" }]);
  });
  it("what nobody could read is last, with the reason", () => {
    const f = question({ city: 300, status: 3, country: 20 }, ["count"], {}, grid({ city: 300, status: 3 }, ["count"]).map((r, i) => ({ ...r, country: `country ${i % 20}` })));
    expect(offersFor("cols", { ...empty, values: ["count"] }, f)).toEqual([
      { field: "status", makes: "3 columns" }, { field: "country", makes: "20 columns" }, { field: "city", makes: "300 columns, too many", isTooMuch: true }]);
  });
  it("the cities of a country stand under it, not beside it", () => {
    const places = Array.from({ length: 24 }, (_, i) => ({ country: `country ${i % 6}`, city: `city ${i % 12}`, status: `status ${i % 10}`, count: i }));
    const f = question({ country: 6, city: 12, status: 10 }, ["count"], {}, places);
    expect(offersFor("cols", { rows: ["country"], cols: [], values: ["count"] }, f).map((o) => o.field)).toEqual(["status", "city"]);
  });
  it("in the rows of a query a rating groups, an amount does not, and customers can be counted", () => {
    const rows = Array.from({ length: 60 }, (_, i) => ({ customer_id: i % 20, channel: `channel ${i % 4}`, rating: 1 + (i % 5), total: 3 * i }));
    const f = bySql(answer(rows));
    expect(offersFor("rows", empty, f).map((o) => o.field)).toEqual(["channel", "rating", "customer_id"]);
    expect(offersFor("values", empty, f)).toEqual([{ field: "total" }, { field: "rating" }, { field: "customer_id", makes: "counted" }]);
  });
});

describe("PIVOT — what the panel offers", () => {
  const layout: PivotDslOptions = { rows: ["status"], cols: ["channel"], values: ["count"] };
  it("a way to sum up only where a cell holds several rows", () => {
    const rows = [...grid({ status: 3, channel: 4 }, ["count"]), { status: "status 0", channel: "channel 0", count: 1 }];
    expect(canSummarize(layout, bySql(answer(rows)))).toBe(true);
    expect(canSummarize(layout, bySql(answer(rows.slice(1))))).toBe(false);
    expect(canSummarize({ ...layout, cols: [] }, question({ status: 3, channel: 4 }, ["count"]))).withContext("a count of counts is their sum").toBe(false);
    expect(canSummarize({ ...layout, aggregation: "median" }, question({ status: 3, channel: 4 }, ["count"]))).withContext("said in code").toBe(true);
  });
  it("totals only where they are true", () => {
    const f = question({ status: 3, channel: 4 }, ["count", "price_avg"]);
    expect([hasTotals(layout, f), hasTotals({ ...layout, values: ["price_avg"] }, f)]).toEqual([true, false]);
  });
});

describe("PIVOT — as it is drawn", () => {
  it("nobody rearranges it until its author wants that, and what is said of a field goes with it", () => {
    const drawn = pivotDrawnWith(pivotIs({ rows: ["order_date"], cols: [], values: ["total"], columnTitles: { total: "Sum", status: "State" } },
      { columnSettings: { total: { columnTitle: "Revenue", decimals: 0 } } }), {
      table: "orders", filters: [], summarize: [], groupBy: ["order_date"], groupByBuckets: { order_date: "month" }, sort: [], limit: 1,
    });
    expect(drawn.fieldList).toBe(false);
    expect(drawn.columnTitles).toEqual({ total: "Revenue", status: "State" });
    expect(drawn.columnFormats).toEqual({ order_date: { dateUnit: "month" }, total: { decimals: 0 } });
    expect(pivotDrawnWith(pivotIs({ fieldList: true })).fieldList).toBe(true);
  });
});
