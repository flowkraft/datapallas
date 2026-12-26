// The question of a widget on its two sides, Visual and Finetune (`lib/explore-data/question-sides.ts`): one of them is the source, the
// other is worked out from it, and nothing a person wrote is lost on the way. With the script that says the same as a query
// (`question-script.ts`), what is said of an error (`question-error.ts`) and the steps of the clicks (`question-steps.ts`).

import type { DataSource, VisualQuery, WidgetType } from "@/lib/stores/canvas-store";
import { whatIsWrong } from "@/lib/explore-data/question-error";
import { scriptOf, sqlOfScript } from "@/lib/explore-data/question-script";
import {
  askedInClicks, changedByClicks, editorText, hasClicksBefore, runsByItself, sqlOf, tablesOf, toRun, typed, visualSideOf, withText, writtenAs, type VisualSide,
} from "@/lib/explore-data/question-sides";
import { changed, clickOnName, columnsFor, datesToSplit, goneFrom, groupColumns, kindsOfType, needsOrder, nextFilter, nextMeasure, nextSort, partOf, readingsOf, stepsOf, stepsUsed, takingFilter, thatFit, withAggregation, withChange, withColumn, withGroup, withoutGone, withoutName, withPart, withSecondPart, withSum } from "@/lib/explore-data/question-steps";
import { withLinkedColumns } from "@/lib/explore-data/linked-columns";
import { buildSql, columnKindsOf } from "@/lib/explore-data/sql-builder";
import { chosenColumns } from "@/lib/explore-data/shown-columns";
import type { ColumnSchema, SchemaInfo, TableSchema } from "@/lib/explore-data/types";

const column = (columnName: string, typeName: string): ColumnSchema => ({ columnName, typeName, isNullable: true });
const ORDERS: TableSchema = {
  tableName: "orders", schemaName: "shop", tableType: "TABLE", primaryKeyColumns: ["order_id"],
  columns: [column("order_id", "BIGINT"), column("order_ts", "TIMESTAMP"), column("channel", "VARCHAR"), column("status", "VARCHAR"), column("total_amount", "DECIMAL(12,2)"), column("is_gift", "BOOLEAN")],
};
const CUSTOMERS: TableSchema = { ...ORDERS, tableName: "customers", columns: [column("customer_id", "BIGINT"), column("segment", "VARCHAR")] };
/** The same two tables with what links them. */
const LINKED = { defaultSchema: "main", tables: [{ ...ORDERS, columns: [...ORDERS.columns, column("customer_id", "BIGINT")] }, { ...CUSTOMERS, primaryKeyColumns: ["customer_id"] }], notes: null } as unknown as SchemaInfo;
const SCHEMA = { defaultSchema: "main", tables: [ORDERS, CUSTOMERS], notes: null } as unknown as SchemaInfo;
const CTX = { schema: SCHEMA, connectionType: "duckdb", today: "2026-09-30" };
const question = (more: Partial<VisualQuery> = {}): VisualQuery =>
  ({ kind: "table", table: "orders", tableSchema: "shop", filters: [], summarize: [{ aggregation: "SUM", field: "total_amount" }], groupBy: ["channel"], sort: [], ...more });
const write = (query: VisualQuery) => buildSql(query, { connectionType: "duckdb", columnKinds: columnKindsOf(ORDERS.columns), today: CTX.today });
const byClicks = (query = question()): DataSource => ({ mode: "visual", visualQuery: query, generatedSql: write(query) });
const JOINED = "SELECT o.channel, SUM(o.total_amount) AS total FROM shop.orders o JOIN shop.customers c ON c.customer_id = o.customer_id GROUP BY o.channel ORDER BY total DESC";
const ANSWER = [column("channel", "VARCHAR"), column("total", "DOUBLE")];
const kindOf = (side: VisualSide) => side.kind;
const run = (ds: DataSource | null, text: string, language: "sql" | "script" = "sql") => withText(typed(ds, language, text), language, text, CTX);

describe("SIDES — looking at the other side changes nothing", () => {
  it("Finetune opens with the question of the clicks, in SQL and as a script", () => {
    const ds = byClicks();
    expect(editorText(ds, "sql")).toBe(ds.generatedSql!);
    expect(sqlOfScript(editorText(ds, "script"))).withContext("the script runs the same query").toBe(ds.generatedSql!);
    expect([toRun(ds, "sql"), toRun(ds, "script")]).withContext("nothing to run again").toEqual([null, null]);
  });
  it("a text typed and taken back is no text", () => {
    const ds = byClicks(), half = typed(ds, "sql", "SELECT chan");
    expect([half.draft?.text, half.mode, sqlOf(half)]).toEqual(["SELECT chan", "visual", ds.generatedSql!]);
    expect(typed(half, "sql", ds.generatedSql!)).toEqual(ds);
  });
  it("the very words of the clicks are the clicks, those of a cube too", () => {
    const ds = byClicks();
    expect(run(ds, `${ds.generatedSql!.replace(/\n/g, "  ")};`).mode).toBe("visual");
    const cube: DataSource = { mode: "visual", visualQuery: { ...question(), kind: "cube", cubeId: "sales" }, generatedSql: "SELECT 1 AS a" };
    expect(run({ ...cube, draft: { language: "sql", text: "SELECT 2" } }, "SELECT 1 AS a")).toEqual(jasmine.objectContaining(cube));
  });
});

describe("SIDES — what a person writes is the question once it works", () => {
  it("SQL that clicks can say shows as clicks, and stays as it was written", () => {
    const sql = "SELECT channel, SUM(total_amount) AS revenue FROM shop.orders WHERE status = 'completed' GROUP BY channel";
    const ds = run(byClicks(), sql), side = visualSideOf(ds, null, CTX);
    expect([ds.mode, ds.sql, ds.draft]).toEqual(["sql", sql, undefined]);
    expect(side.kind === "question" && side.query.filters).toEqual([jasmine.objectContaining({ column: "status", value: "completed" })]);
    // One more click asks by clicks, with all the SQL said.
    const next = side.kind === "question" ? withChange(side.query, { limit: 5 }, ORDERS.columns) : question(), clicked = changedByClicks(ds, next, write(next));
    expect([clicked.mode, clicked.kept?.text]).withContext("what they wrote is one click away").toEqual(["visual", sql]);
    expect(clicked.generatedSql).toContain("'completed'");
  });
  it("SQL that clicks cannot say stays, its answer can be asked like a table, and the clicks of before wait", () => {
    const ds = run(byClicks(), JOINED), side = visualSideOf(ds, ANSWER, CTX);
    expect([kindOf(side), hasClicksBefore(ds)]).toEqual(["answer", true]);
    if (side.kind !== "answer") return;
    expect(side.query.sort).withContext("in the order it puts its rows in").toEqual([{ column: "total", direction: "DESC" }]);
    const filtered = buildSql({ ...side.query, filters: [{ column: "channel", operator: "equals", value: "web" }] }, { connectionType: "duckdb" });
    expect(filtered).toContain("JOIN shop.customers"); expect(filtered).toMatch(/WHERE "channel" = 'web'/);
    // And back: the same clicks on the same answer.
    const again = visualSideOf(changedByClicks(ds, { ...side.query, limit: 3 }, filtered), ANSWER, CTX);
    expect(again.kind === "question" && again.query.from?.sql).toContain("JOIN shop.customers");
    expect(kindOf(visualSideOf(ds, null, CTX))).withContext("before it has answered").toBe("unread");
  });
  it("a join typed by hand shows as clicks, and the next click asks the same rows by a linked table", () => {
    const ctx = { ...CTX, schema: LINKED }, sql = "SELECT c.segment AS segment, SUM(o.total_amount) AS total FROM shop.orders o JOIN shop.customers c ON c.customer_id = o.customer_id GROUP BY c.segment";
    const ds = withText(typed(byClicks(), "sql", sql), "sql", sql, ctx, ["segment", "total"]), side = visualSideOf(ds, ANSWER, ctx);
    if (side.kind !== "question") return fail(side);
    expect([ds.mode, side.query.table, side.query.groupBy, side.notes]).toEqual(["sql", "orders", ["segment"], []]);
    const writes = (query: VisualQuery) => buildSql(query, { connectionType: "duckdb", columnKinds: columnKindsOf(withLinkedColumns(LINKED.tables[0], query.linked, LINKED).columns) });
    const next = { ...side.query, limit: 5 }, clicked = changedByClicks(ds, next, writes(next));
    expect(clicked.kept?.text).toBe(sql);
    // Finetune shows a join a person can read, and what it says is these clicks again.
    expect(editorText(clicked, "sql")).toContain('FROM "shop"."orders" "orders"\nLEFT JOIN "shop"."customers" "customer" ON "orders"."customer_id" = "customer"."customer_id"\nWHERE "customer"."customer_id" IS NOT NULL\n');
    const typedAgain = clicked.generatedSql!.replace("LIMIT 5", "LIMIT 7"), again = withText(typed(clicked, "sql", typedAgain), "sql", typedAgain, ctx);
    expect([again.mode, again.visualQuery]).toEqual(["visual", { ...next, limit: 7 }]);
    expect(askedInClicks(ds, ["segment", "total"], ctx)?.linked?.map((one) => one.name)).toEqual(["segment", "customer_customer_id"]);
  });
  it("a join to a table without a key waits for the database, and says what to ask", () => {
    const views = { ...LINKED, tables: LINKED.tables.map((t) => ({ ...t, primaryKeyColumns: [] })) }, ds: DataSource = { mode: "sql", sql: "SELECT COUNT(*) AS n FROM shop.orders o JOIN shop.customers c USING (customer_id)" };
    const ask = [{ table: { name: "customers", schema: "shop" }, key: ["customer_id"] }];
    for (const [columns, kind] of [[[column("n", "BIGINT")], "answer"], [null, "unread"]] as const) {
      expect(visualSideOf(ds, columns ? [...columns] : null, { ...CTX, schema: views })).toEqual(jasmine.objectContaining({ kind, ask, why: jasmine.stringMatching(/only once in customers/) }) as never);
    }
    expect(kindOf(visualSideOf(ds, null, { ...CTX, schema: views, standsOnce: () => true }))).toBe("question");
  });
  it("half a query stays half a query: the widget keeps the one that worked, and the other language does not wipe it out", () => {
    const half = typed(byClicks(), "sql", "SELECT channel, SUM("), both = typed(half, "script", "[1, 2]");
    expect([editorText(half, "sql"), toRun(half, "sql"), sqlOf(half)]).toEqual(["SELECT channel, SUM(", "SELECT channel, SUM(", byClicks().generatedSql!]);
    expect([both.draft?.language, both.kept?.text]).toEqual(["script", "SELECT channel, SUM("]);
    expect(changedByClicks(half, question({ limit: 5 }), "x").kept?.text).withContext("a click beside it").toBe("SELECT channel, SUM(");
  });
  it("a script that only runs a query is that query; one that does more says so, with a way back", () => {
    const same = run(byClicks(), `ctx.reportData = query('''SELECT channel, COUNT(*) AS n FROM shop.orders WHERE status = :state GROUP BY channel''')`, "script");
    const side = visualSideOf(same, null, CTX);
    expect(side.kind === "question" && side.query.filters[0].value).withContext("a value of the filter bar").toBe("${state}");
    expect(writtenAs(same, "sql")).toContain("${state}");
    const own = run(byClicks(), "def rows = query('SELECT 1 AS a')\nrows.collect { [b: it.a * 2] }", "script");
    expect([kindOf(visualSideOf(own, null, CTX)), hasClicksBefore(own), writtenAs(own, "sql")]).toEqual(["script", true, byClicks().generatedSql!]);
    expect([toRun(own, "script"), toRun(own, "sql")]).withContext("the SQL beside it has to be asked for").toEqual([null, byClicks().generatedSql!]);
    expect([runsByItself("sql", JOINED), runsByItself("script", scriptOf(JOINED)), runsByItself("script", own.script!)]).toEqual([true, true, false]);
  });
  it("a new widget starts with either side, and an empty one asks nothing", () => {
    expect(run(null, JOINED)).toEqual({ mode: "sql", sql: JOINED, script: undefined });
    expect(run({ mode: "sql" }, "[[a: 1]]", "script")).toEqual({ mode: "script", script: "[[a: 1]]", sql: undefined });
    expect([kindOf(visualSideOf(null, null, CTX)), kindOf(visualSideOf({ mode: "sql" }, null, CTX)), kindOf(visualSideOf({ mode: "script" }, null, CTX))]).toEqual(["nothing", "nothing", "nothing"]);
  });
  it("the tables it reads are known, whichever way it is asked: a slicer on one of them filters it", () => {
    const of = (ds: DataSource) => tablesOf(ds, SCHEMA, "duckdb");
    const orders = of(byClicks());
    expect(orders.length).toBe(1);
    expect(of(run(null, "SELECT COUNT(*) FROM Shop.Orders"))).toEqual(orders);
    expect(of(run(null, JOINED)).length).toBe(2);
    expect(of(run(null, "WITH m AS (SELECT * FROM shop.orders) SELECT COUNT(*) FROM m"))).toEqual(orders);
  });
});

describe("SCRIPT — a query as a script, and back", () => {
  it("quotes, dollars, filters, casts and times of day come back as they were", () => {
    for (const sql of [
      "SELECT 'it''s' AS a", "SELECT * FROM t WHERE c = ${country} AND d >= #{from}".replace("#{from}", "${from}"), "SELECT x::date, '10:30:00' AS at FROM t", "SELECT '\\d+' AS r, \"a b\"\nFROM t -- :not_one\nWHERE a = ${b}",
      "SELECT 'a'", "SELECT * FROM t WHERE note = '${name}'".replace("'${name}'", "${name}"),
    ]) expect(sqlOfScript(scriptOf(sql))).withContext(sql).toBe(sql);
  });
  it("the ways people write it", () => {
    const sql = "SELECT 1 AS a";
    for (const script of [
      `query('${sql}')`, `return query("${sql}")`, `// one number\nctx.reportData = query('''${sql}''');`, `def rows = query('${sql}')\nreturn rows`, `def rows = query('${sql}')\nctx.reportData = rows`, `ctx.dbSql.rows('${sql}')`,
    ]) expect(sqlOfScript(script)).withContext(script).toBe(sql);
    for (const script of [`query('${sql}').take(3)`, `query("SELECT \${x}")`, `[[a: 1]]`, "", `query('${sql}')\nquery('SELECT 2')`]) expect(sqlOfScript(script)).withContext(script).toBeNull();
  });
});

describe("ERRORS — what is wrong, in the words of the database and without the wrapping", () => {
  const sql = (error: string, text = "SELECT 1", filters: string[] = [], type = "string") => whatIsWrong(error, { language: "sql", text }, filters.map((id) => ({ id, type })));
  it("the line and the place stay, the statement and the classes go", () => {
    expect(sql('Parser Error: syntax error at or near "FORM"\nLINE 1: SELECT * FORM t [statement:"SELECT * FORM t"]')).toBe('Parser Error: syntax error at or near "FORM"\nLINE 1: SELECT * FORM t');
    expect(whatIsWrong("startup failed:\nScript1.groovy: 2: Unexpected input: '}' @ line 2, column 7.\n1 error\n", { language: "script", text: "}" }, [])).toBe("Line 2: Unexpected input: '}' at character 7.");
  });
  it("a filter that is not there is named, and one the server sets itself is not", () => {
    expect(sql("syntax error at $", "SELECT * FROM t WHERE a = ${country}")).toContain("no filter “country”");
    expect(sql("syntax error at $", "SELECT * FROM t WHERE a = ${customer_id}", ["customer", "year"])).withContext("the ones that are there").toContain("It has ${customer}, ${year}.");
    expect(sql("no column a", "SELECT * FROM t WHERE a = ${country} AND b = ${dp_user}", ["country"])).toBe("no column a");
    expect(sql("no ${to__next_day}", "SELECT * FROM t WHERE d < ${to__next_day}", ["to"])).toContain("the filter “to” is not a Date any more");
    expect(sql("Connection refused", "SELECT * FROM t WHERE d < ${to__next_day}", ["to"], "date")).withContext("a Date has the day after it, so it is something else").toContain("The database did not answer.");
  });
  it("anything but a query is told what can run here", () => {
    expect(sql("Only a single SELECT/WITH query is allowed in run-sql (it starts with DELETE)", "DELETE FROM t")).toContain("starts with DELETE");
    expect(sql("")).not.toBe("");
  });
});

describe("STEPS — every click makes a question that can be answered", () => {
  it("what a type needs comes first", () => {
    expect([stepsOf("value").first, stepsOf("trend").first, stepsOf("detail").first, stepsOf("slicer").first])
      .toEqual([["filter", "summarize", "compute"], ["filter", "summarize", "group", "compute"], ["filter", "sort", "compute"], []]);
    expect(stepsOf("value").more).withContext("the others stand under More options").toEqual(["group", "sort", "limit"]);
    expect(stepsOf("pivot").first).withContext("a pivot draws nothing before it is summarized, and its tile sends a person here for that").toEqual(["filter", "summarize", "group", "compute"]);
    expect(stepsOf("tabulator")).withContext("a list has every step in sight, and nothing to fold away").toEqual({ first: ["filter", "summarize", "group", "sort", "limit", "compute"], more: [] });
    expect((["value", "map", "chart", "tabulator"] as const).map((type) => stepsOf(type, true).first)).withContext("the Canvas picked the type: the steps stay where they were")
      .toEqual(Array(4).fill(["filter", "summarize", "group", "sort", "limit", "compute"]));
  });
  it("a new row starts with the choice most people make, and never with one that fails", () => {
    expect(nextFilter([], ORDERS.columns, ORDERS).column).toBe("channel");
    expect(nextMeasure([], ORDERS.columns, ORDERS)).toEqual({ aggregation: "COUNT", field: "*" });
    expect(nextMeasure([{ aggregation: "COUNT", field: "*" }], ORDERS.columns, ORDERS)).toEqual({ aggregation: "SUM", field: "total_amount" });
    const parts = { ...ORDERS, columns: [column("subtotal", "DECIMAL"), column("total_tax", "DECIMAL"), column("total_amount", "DECIMAL")] };
    expect([withAggregation({ aggregation: "COUNT", field: "*" }, "SUM", parts.columns, parts).field, nextMeasure([{ aggregation: "COUNT", field: "*" }], parts.columns, parts).field])
      .withContext("what an order comes to, before the parts it is made of").toEqual(["total_amount", "total_amount"]);
    expect(nextSort(question(), ORDERS.columns, ORDERS)).toEqual({ column: "total_amount_sum", direction: "DESC" });
  });
  it("a condition on another column loses the value of the one before, and a value that still fits stays", () => {
    const web = { column: "channel", operator: "equals", value: "web" };
    expect(changed(web, { column: "total_amount" }, ORDERS.columns)).toEqual(jasmine.objectContaining({ operator: "greater_than", value: "" }));
    expect([changed(web, { operator: "in" }, ORDERS.columns).value, changed({ ...web, operator: "in", value: "web, app" }, { operator: "equals" }, ORDERS.columns).value]).toEqual(["web", ""]);
    expect(changed(web, { operator: "is_null" }, ORDERS.columns).value).toBe("");
  });
  it("a period picked for a condition fills both of its ends, and a single day one", () => {
    const period = { value: "period_from", to: "period_to" }, on = (operator: string) => ({ column: "order_ts", operator, value: "" });
    const both = { column: "order_ts", operator: "between", value: "${period_from}", valueTo: "${period_to}" };
    expect([takingFilter(on("between"), "value", period, ORDERS.columns), takingFilter(on("equals"), "value", period, ORDERS.columns)]).toEqual([both, both].map((c) => jasmine.objectContaining(c)) as never);
    expect(takingFilter(on("greater_than"), "value", period, ORDERS.columns)).toEqual({ ...on("greater_than"), value: "${period_from}" });
    expect(takingFilter(both, "valueTo", { value: "today" }, ORDERS.columns)).toEqual({ ...both, valueTo: "${today}" });
    // Only what can be compared with the column is offered.
    const offers = ["string", "date", "datetime", "integer", "decimal", "boolean"].map((type) => ({ type, kinds: kindsOfType(type) }));
    expect((["text", "date", "number", "boolean"] as const).map((kind) => thatFit(offers, kind).map((o) => o.type))).toEqual([["string"], ["date", "datetime"], ["integer", "decimal"], ["boolean"]]);
  });
  it("a percentage of rows starts with a condition, counts no column and has no share of a total", () => {
    const sum = { aggregation: "SUM", field: "total_amount", share: true };
    const percent = withAggregation(sum, "PERCENT", ORDERS.columns, ORDERS);
    expect(percent).withContext("a yes or no is an answer at once").toEqual({ aggregation: "PERCENT", field: "*", where: { column: "is_gift", operator: "equals", value: "true" } });
    expect(withAggregation({ aggregation: "COUNT", field: "*" }, "PERCENT", CUSTOMERS.columns, CUSTOMERS).where).toEqual({ column: "segment", operator: "equals", value: "" });
    const where = { column: "channel", operator: "equals", value: "web" };
    expect(withAggregation({ aggregation: "COUNT", field: "*", where }, "PERCENT", ORDERS.columns, ORDERS).where).withContext("the condition that is there").toEqual(where);
    expect(withAggregation({ aggregation: "PERCENT", field: "*", where }, "COUNT", ORDERS.columns, ORDERS)).toEqual({ aggregation: "COUNT", field: "*", where });
    expect(readingsOf(percent, true, true).map((r) => r.value)).toEqual(["plain"]);
    const byChannel = question({ summarize: [percent], sort: [{ column: "pct_of_rows_gift", direction: "DESC" }] });
    expect(withChange(byChannel, { summarize: [{ ...percent, where }] }, ORDERS.columns).sort).toEqual([{ column: "pct_of_rows_web", direction: "DESC" }]);
  });
  it("a condition of a number that compares two columns goes with either of them", () => {
    const late = question({ summarize: [{ aggregation: "PERCENT", field: "*", where: { column: "order_ts", operator: "greater_than", value: "", valueColumn: "promised_date" } }] });
    expect(goneFrom(late, ORDERS.columns)).toEqual(["promised_date"]);
    expect(withoutGone(late, goneFrom(late, ORDERS.columns)).summarize).toEqual([]);
  });
  it("an order goes on by the new name of its sum, and goes with a column that goes", () => {
    const sorted = question({ sort: [{ column: "total_amount_sum", direction: "DESC" }] });
    expect(withChange(sorted, { summarize: [{ aggregation: "AVG", field: "total_amount" }] }, ORDERS.columns).sort).toEqual([{ column: "total_amount_avg", direction: "DESC" }]);
    expect(withChange(sorted, { summarize: [] }, ORDERS.columns).sort).toEqual([]);
  });
  it("the first ten groups are the ten largest or the ten newest, never any ten", () => {
    const first = (query: VisualQuery) => withChange(query, { limit: 10 }, ORDERS.columns);
    expect(first(question()).sort).toEqual([{ column: "total_amount_sum", direction: "DESC" }]);
    expect(first(question({ groupBy: ["order_ts"], groupByBuckets: { order_ts: "month" } })).sort).toEqual([{ column: "order_ts", direction: "DESC" }]);
    expect(first(question({ sort: [{ column: "channel", direction: "ASC" }] })).sort).withContext("a person's own order").toEqual([{ column: "channel", direction: "ASC" }]);
    expect([needsOrder(first(question())), needsOrder(question()), needsOrder({ groupBy: [], limit: 10 })]).toEqual([true, false, false]);
    // SQL without a limit asks for all rows: no order is needed for that, and the step is not in use.
    expect([10, 0, undefined].map((limit) => [needsOrder(question({ limit })), stepsUsed(["limit"], question({ limit }))])).toEqual([[true, 1], [false, 0], [false, 0]]);
  });
  it("a running total without its dates is the plain number again", () => {
    const soFar = question({ summarize: [{ aggregation: "SUM", field: "total_amount", runningTotal: true }], groupBy: ["order_ts"], groupByBuckets: { order_ts: "month" } });
    expect(withChange(soFar, { groupBy: ["channel"], groupByBuckets: {} }, ORDERS.columns).summarize).toEqual([{ aggregation: "SUM", field: "total_amount" }]);
  });
  it("five columns are offered to group by: a date, a few values, a country though it is a code; the others are one click away", () => {
    const more = ["country_code", "city_id", "carrier", "note"].map((name) => column(name, "VARCHAR")), all = [...ORDERS.columns, ...more], table = { ...ORDERS, columns: all };
    const offered = (type: WidgetType, chosen = 0) => groupColumns(all, table, type, chosen).first.map((c) => c.columnName);
    expect(offered("chart")).toEqual(["order_ts", "channel", "status", "is_gift", "country_code"]);
    expect([offered("trend"), offered("map")]).toEqual([["order_ts"], ["country_code"]]);
    expect([offered("trend", 1), groupColumns(all, table, "trend", 1).others.length]).withContext("one is enough for a trend").toEqual([[], all.length]);
    // With nothing better left, the numbers of rows and customers are offered for a first group only.
    const left = all.filter((c) => /_id$|note/.test(c.columnName)), names = (chosen: number) => groupColumns(left, table, "chart", chosen).first.map((c) => c.columnName);
    expect([names(0), names(1)]).toEqual([left.map((c) => c.columnName), []]);
    for (const type of ["trend", "map"] as const) expect(groupColumns(left, table, type, 0).first).withContext(type).toEqual([]);
  });
  it("a date is grouped by a second part of it: the hours of a weekday, the months of a year", () => {
    const weekdays = question({ groupBy: ["order_ts"], groupByBuckets: { order_ts: "day-of-week" } }), [, date] = ORDERS.columns;
    expect(datesToSplit(weekdays, ORDERS.columns)).toEqual([date]);
    const heat = withChange(weekdays, withSecondPart(weekdays, date, ORDERS.columns), ORDERS.columns);
    expect([heat.groupBy, heat.groupByBuckets]).toEqual([["order_ts", "order_hour"], { order_ts: "day-of-week", order_hour: "hour-of-day" }]);
    expect(columnsFor(heat, ORDERS.columns).at(-1)).toEqual(column("order_hour", "TIMESTAMP"));
    expect([datesToSplit(heat, ORDERS.columns), partOf(heat, heat.computed![0]), stepsUsed(["compute"], heat)]).withContext("once, and no calculated column to a person").toEqual([[], "order_ts", 0]);
    expect(write(heat)).toMatch(/GROUP BY .*order_ts.*, .*order_ts.*/);
    // Another part: the name says it, and what named it follows.
    const sorted = { ...heat, sort: [{ column: "order_hour", direction: "ASC" as const }] };
    const monthly = withChange(sorted, withPart(sorted, "order_hour", "month-of-year", ORDERS.columns), ORDERS.columns);
    expect([monthly.groupBy, monthly.groupByBuckets, monthly.sort]).toEqual([["order_ts", "order_month"], { order_ts: "day-of-week", order_month: "month-of-year" }, [{ column: "order_month", direction: "ASC" }]]);
    // A year beside its months, a day without a time of the day has no hours.
    const years = question({ groupBy: ["order_ts"], groupByBuckets: { order_ts: "year" } });
    expect(withSecondPart(years, date, ORDERS.columns).groupByBuckets).toEqual({ order_ts: "year", order_month: "month-of-year" });
    expect(Object.values(withSecondPart(weekdays, column("order_ts", "DATE"), ORDERS.columns).groupByBuckets!)).toEqual(["day-of-week", "month-of-year"]);
    // The date is not in the table any more: both parts go.
    const others = ORDERS.columns.filter((c) => c !== date);
    expect(goneFrom(heat, others)).toEqual(["order_ts"]);
    expect([withoutGone(heat, ["order_ts"]).groupBy, withoutGone(heat, ["order_ts"]).computed]).toEqual([[], []]);
  });
  it("a click on a name of the table groups by it or adds its sum, an id is never added up, and a second click takes it out", () => {
    const table = { ...ORDERS, columns: [...ORDERS.columns, column("customer_id", "BIGINT"), column("subtotal", "DECIMAL"), column("fiscal_year", "INTEGER"), column("transit_days", "INTEGER"), column("latitude", "DOUBLE")] };
    const of = (name: string) => table.columns.find((c) => c.columnName === name)!, does = (query: VisualQuery) => Object.fromEntries(table.columns.map((c) => [c.columnName, clickOnName(query, c, table).does]));
    /** The question after a click, as the canvas keeps it. */
    const clicked = (query: VisualQuery, name: string) => {
      const { does: what } = clickOnName(query, of(name), table);
      return withChange(query, what === "group" ? withGroup(query, of(name)) : what === "sum" ? withSum(query, name) : withoutName(query, name), table.columns);
    };
    const now = question();
    expect(does(now)).toEqual({
      order_id: "group", order_ts: "group", channel: "out", status: "group", total_amount: "out", is_gift: "group", customer_id: "group", subtotal: "sum", fiscal_year: "group", transit_days: "sum", latitude: "group",
    });
    expect(["status", "subtotal", "customer_id", "channel", "total_amount"].map((name) => { const { says, isIn } = clickOnName(now, of(name), table); return [says, isIn]; })).toEqual([
      ["Group by status", false], ["Add the sum of subtotal", false], ["Group by customer_id", false], ["Take channel out of Group by", true], ["Take total_amount out of Summarize", true],
    ]);
    expect(clicked(now, "status").groupBy).toEqual(["channel", "status"]);
    expect(clicked(now, "subtotal").summarize).toEqual([...now.summarize, { aggregation: "SUM", field: "subtotal" }]);
    expect(clicked(now, "order_ts").groupByBuckets).withContext("a date by month, as in Group by").toEqual({ order_ts: "month" });
    for (const name of ["status", "subtotal", "order_ts", "customer_id"]) expect(write(clicked(clicked(now, name), name))).withContext(`${name}, twice`).toBe(write(now));
    // In both steps, and as two parts of a date: one click takes all of it out, and what was sorted by it.
    const both = question({ groupBy: ["channel", "status"], summarize: [{ aggregation: "COUNT", field: "*" }, { aggregation: "COUNT DISTINCT", field: "status" }, { aggregation: "MAX", field: "status" }], sort: [{ column: "status", direction: "ASC" }] });
    expect(clickOnName(both, of("status"), table).says).toBe("Take status out of Group by and Summarize");
    const { groupBy, summarize, sort } = clicked(both, "status");
    expect({ groupBy, summarize, sort }).toEqual({ groupBy: ["channel"], summarize: [{ aggregation: "COUNT", field: "*" }], sort: [] });
    const weekdays = question({ groupBy: ["channel", "order_ts"], groupByBuckets: { order_ts: "day-of-week" } }), heat = withChange(weekdays, withSecondPart(weekdays, of("order_ts"), table.columns), table.columns);
    expect(heat.groupBy).toHaveSize(3);
    expect([write(clicked(heat, "order_ts")), columnsFor(clicked(heat, "order_ts"), table.columns).length]).withContext("no part stays in the lists").toEqual([write(now), table.columns.length]);
    // Grouped by the second part alone it is in use as well, and a price grouped in steps is.
    const hours = withChange(heat, { groupBy: ["channel", "order_hour"], groupByBuckets: { order_hour: "hour-of-day" } }, table.columns), steps = question({ groupBy: ["subtotal"], groupByNumericBuckets: { subtotal: { width: 10 } } });
    expect([clickOnName(hours, of("order_ts"), table).says, clicked(hours, "order_ts").groupBy] as unknown[]).toEqual(["Take order_ts out of Group by", ["channel"]]);
    expect([clickOnName(steps, of("subtotal"), table).does, clicked(steps, "subtotal").groupByNumericBuckets]).toEqual(["out", undefined]);
  });
  it("a column of a list is left out and comes back at its place, and the last one stays", () => {
    const all = ["a", "b", "c"];
    expect([withColumn(undefined, all, "b"), withColumn(["a", "c"], all, "b"), withColumn(["b"], all, "b"), withColumn(["c", "a"], all, "b")]).toEqual([["a", "c"], undefined, ["b"], ["c", "a", "b"]]);
  });
  it("what is hidden in a table's settings is not among the columns its names choose", () => {
    expect(chosenColumns("tabulator", { dslConfig: { hiddenColumns: ["b"] } }, ["a", "b"])).toEqual(["a"]);
    expect(chosenColumns("detail", { hiddenColumns: ["a"] } as never, ["a", "b"])).toEqual(["b"]);
  });
});
