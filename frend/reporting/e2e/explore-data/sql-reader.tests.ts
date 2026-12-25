// The way back from SQL to clicks (`lib/explore-data/sql-reader.ts`): the Visual side of the Data tab shows what the SQL of the
// Finetune side says. What the clicks write is read back in the very same words, for every kind of question and on every vendor; SQL a
// person wrote becomes the clicks that ask for the same rows, or says why it cannot.

import type { TimeBucket, VisualQuery } from "@/lib/stores/canvas-store";
import { buildSql, columnKindsOf } from "@/lib/explore-data/sql-builder";
import { withLinkedColumns } from "@/lib/explore-data/linked-columns";
import { readSql, type ReadContext, type SqlReading } from "@/lib/explore-data/sql-reader";
import type { SqlLiteralKind } from "@/lib/explore-data/sql-dialects";
import type { ColumnSchema, SchemaInfo, TableSchema } from "@/lib/explore-data/types";
import { readAgoraCases, VENDOR_KEYS } from "./agora-sql";

const TYPE: Record<SqlLiteralKind | "string", string> = { number: "DECIMAL(12,2)", date: "DATE", timestamp: "TIMESTAMP", boolean: "BOOLEAN", string: "VARCHAR" };
const columnsOf = (kinds: Record<string, SqlLiteralKind | "string">): ColumnSchema[] =>
  Object.entries(kinds).map(([columnName, kind]) => ({ columnName, typeName: TYPE[kind], isNullable: true }));
const schemaOf = (tableName: string, schemaName: string, columns: ColumnSchema[]): SchemaInfo =>
  ({ defaultSchema: "main", tables: [{ tableName, schemaName, tableType: "TABLE", primaryKeyColumns: [], columns }], notes: null }) as unknown as SchemaInfo;

const ORDERS = columnsOf({
  order_id: "number", order_ts: "timestamp", promised_date: "date", delivered_ts: "timestamp", channel: "string", status: "string",
  country_code: "string", total_amount: "number", discount: "number", is_gift: "boolean",
});
const SHOP = schemaOf("orders", "shop", ORDERS);
const PARAMS = { country: "string", from: "date", to: "date", top: "number", only_web: "boolean" };
const context = (more: Partial<ReadContext> = {}): ReadContext => ({ schema: SHOP, connectionType: "duckdb", paramTypes: PARAMS, today: "2026-09-30", ...more });
const write = (query: VisualQuery, connectionType = "duckdb") =>
  buildSql(query, { connectionType, columnKinds: columnKindsOf(ORDERS), paramTypes: PARAMS, today: "2026-09-30" });
const question = (more: Partial<VisualQuery>): VisualQuery =>
  ({ kind: "table", table: "orders", tableSchema: "shop", filters: [], summarize: [], groupBy: [], sort: [], ...more });
const why = (reading: SqlReading): string => (reading.reads === false ? reading.why : reading.sameText ? "" : "other words");

/** The tables a question of the corpus takes columns from, each with its key and the columns that are named. */
function linkedTablesOf({ linked = [] }: VisualQuery, kinds: Record<string, SqlLiteralKind> = {}): TableSchema[] {
  const tables = new Map<string, TableSchema>();
  const has = (table: TableSchema, name: string, kind: SqlLiteralKind | "string" = "string") => {
    if (!table.columns.some((c) => c.columnName === name)) table.columns.push(...columnsOf({ [name]: kind }));
  };
  for (const { name, column, way } of linked) {
    way.forEach((link, i) => {
      if (!tables.has(link.table)) tables.set(link.table, { tableName: link.table, schemaName: link.tableSchema, tableType: "TABLE", primaryKeyColumns: link.key, columns: [] });
      const table = tables.get(link.table)!;
      [...link.key, ...(way[i + 1]?.from ?? [])].forEach((key) => has(table, key, "number"));
      if (i === way.length - 1) has(table, column, kinds[name]);
    });
  }
  return [...tables.values()];
}

/** What is wrong with the way there and back of these questions, one line each. */
function lostOnTheWay(questions: VisualQuery[], isAsked: boolean): string[] {
  const lost: string[] = [];
  for (const connectionType of VENDOR_KEYS) {
    for (const query of questions) {
      const sql = write(query, connectionType);
      const problem = why(readSql(sql, context({ connectionType, before: isAsked ? query : undefined })));
      if (problem) lost.push(`${connectionType}: ${problem}\n${sql}`);
    }
  }
  return lost;
}

describe("SYNC — what the clicks write is read back in the same words, on every vendor", () => {
  // Two write more than they ask, so what is read back is shorter and asks for the same: a list of values with nothing in it ("1=1"),
  // and a formula that is what "sum where" is for.
  const SHORTER = ["a23-deals-stage-in-empty", "a43-a-formula-column-the-won-money"];

  it("every question the databases are asked in the SQL corpus", () => {
    const lost: string[] = [];
    for (const { id, query, columnKinds = {}, paramTypes, today } of readAgoraCases().cases) {
      if (!query) continue;
      const linked = query.linked ?? [], made = [...(query.computed ?? []).map((c) => c.name), ...linked.map((one) => one.name)];
      const named = [...query.groupBy, ...query.filters.map((f) => f.column), ...query.filters.map((f) => f.valueColumn), ...query.sort.map((s) => s.column),
        ...query.summarize.map((m) => m.field), ...query.summarize.map((m) => m.where?.column), ...(query.computed ?? []).map((c) => c.left), ...(query.computed ?? []).map((c) => c.right)]
        .filter((name): name is string => Boolean(name) && name !== "*" && !made.includes(name!) && !/^-?[\d.]+$/.test(name!)
          && !query.summarize.some((m) => name === "count" || name!.startsWith(`${m.field}_`)));
      const own = [...Object.keys(columnKinds), ...named, ...linked.flatMap((one) => one.way[0].from)];
      const columns = columnsOf(Object.fromEntries([...new Set(own)].filter((n) => !made.includes(n)).map((n) => [n, columnKinds[n] ?? "string"])));
      const kinds = new Map([...columns.map((c) => c.columnName), ...linked.map((one) => one.name)].map((n) => [n, columnKinds[n] ?? "string"])) as ReadonlyMap<string, SqlLiteralKind>;
      for (const connectionType of VENDOR_KEYS) {
        const sql = buildSql(query, { connectionType, columnKinds: kinds, paramTypes, today });
        const schema = schemaOf(query.table, query.tableSchema ?? "main", columns);
        schema.tables.push(...linkedTablesOf(query, columnKinds));
        for (const before of [undefined, query]) {
          // ClickHouse promises nothing by its keys: there somebody asked whether each is there once.
          const reading = readSql(sql, { schema, connectionType, paramTypes, today, before, standsOnce: connectionType === "clickhouse" ? () => true : undefined });
          if (reading.reads && before && linked.length > 0) expect(reading.query.linked).withContext(`${id} on ${connectionType}`).toEqual(linked);
          if (SHORTER.includes(id) ? reading.reads === false : why(reading) !== "") lost.push(`${id} on ${connectionType}: ${why(reading)}`);
        }
      }
    }
    expect([...new Set(lost)]).toEqual([]);
  });

  const count = { aggregation: "COUNT", field: "*" }, sum = { aggregation: "SUM", field: "total_amount" };
  const BUCKETS: TimeBucket[] = ["day", "week", "month", "quarter", "year", "day-of-week", "hour-of-day", "month-of-year", "quarter-of-year"];
  const FILTERS: VisualQuery["filters"][] = [
    [], [{ column: "channel", operator: "equals", value: "web" }], [{ column: "status", operator: "in", value: "completed,returned" }],
    [{ column: "channel", operator: "contains", value: "it's 50%" }, { column: "total_amount", operator: "greater_than", value: "100" }],
    [{ column: "order_ts", operator: "between", value: "2026-01-01", valueTo: "2026-03-31" }], [{ column: "promised_date", operator: "less_or_equal", value: "2026-03-31" }],
    [{ column: "is_gift", operator: "equals", value: "true" }, { column: "country_code", operator: "is_not_null", value: "" }],
    [{ column: "country_code", operator: "equals", value: "${country}" }, { column: "order_ts", operator: "between", value: "${from}", valueTo: "${to}" }],
    [{ column: "promised_date", operator: "equals", value: "${from}" }], [{ column: "delivered_ts", operator: "not_equals", value: "${from}" }],
    [{ column: "delivered_ts", operator: "greater_than", value: "", valueColumn: "promised_date" }, { column: "status", operator: "not_in", value: "cancelled" }],
  ];
  const MEASURES: VisualQuery["summarize"][] = [
    [sum], [count, { aggregation: "AVG", field: "total_amount" }], [{ aggregation: "COUNT DISTINCT", field: "country_code" }], [{ ...sum, having: { operator: ">", value: "100" } }],
    [{ ...sum, share: true }], [{ ...count, where: { column: "status", operator: "equals", value: "returned" } }], [{ aggregation: "MEDIAN", field: "discount" }, { aggregation: "MAX", field: "order_ts" }],
    [{ aggregation: "MIN", field: "total_amount" }, { ...sum, where: { column: "channel", operator: "in", value: "web,app" } }], [sum, { ...sum, quickCalc: "rank" }],
  ];
  const LIMITS: Partial<VisualQuery>[] = [{}, { limit: 10 }, { limit: 0 }, { limitParam: "top" }];

  it("the kinds of a question put together: filters, sums, groups by date and by number, orders and limits", () => {
    const questions: VisualQuery[] = [];
    // Lists of different lengths, each gone through at its own pace: every two of their entries meet.
    for (let i = 0; i < 440; i++) {
      const bucket = BUCKETS[i % 9], summarize = MEASURES[(i + Math.floor(i / 9)) % 9], limit = LIMITS[i % 4];
      if (summarize.some((m) => m.aggregation === "MEDIAN")) continue; // not every vendor has one: below
      const groups: Partial<VisualQuery>[] = [
        { groupBy: ["order_ts"], groupByBuckets: { order_ts: bucket } }, { groupBy: ["channel"] }, { groupBy: ["order_ts", "channel"], groupByBuckets: { order_ts: bucket } },
        { groupBy: ["total_amount"], groupByNumericBuckets: { total_amount: { width: 50 } } }, { groupBy: ["country_code", "status"] },
      ];
      const group = groups[i % 5];
      questions.push(question({ filters: FILTERS[i % 11], summarize, ...group, ...limit, sort: i % 3 === 0 ? [] : [{ column: group.groupBy![0], direction: i % 3 === 1 ? "ASC" : "DESC" }] }));
    }
    expect(lostOnTheWay(questions, false)).toEqual([]);
    expect(lostOnTheWay(questions, true)).toEqual([]);
  });
  it("what only a series over time can say: a running total, a moving average, the change from the one before", () => {
    const questions = BUCKETS.slice(0, 5).flatMap((bucket) => [{ runningTotal: true }, { quickCalc: "moving" as const }, { quickCalc: "change" as const }]
      .map((reading) => question({ summarize: [{ ...sum, ...reading }], groupBy: ["order_ts"], groupByBuckets: { order_ts: bucket }, sort: [{ column: "order_ts", direction: "ASC" }] })));
    expect(lostOnTheWay(questions, true)).toEqual([]);
  });
  it("the percentage of the rows that meet a condition, and a sum of only those rows", () => {
    const wheres = FILTERS.flat().map(({ column, operator, value, valueTo, valueColumn }) => ({ column, operator, value, ...(valueTo ? { valueTo } : {}), ...(valueColumn ? { valueColumn } : {}) }));
    const percent = { aggregation: "PERCENT", field: "*" };
    const questions = wheres.flatMap((where, i) => [
      question({ summarize: [{ ...percent, where }], groupBy: i % 2 ? ["channel"] : [], sort: [] }),
      question({ summarize: [count, { ...percent, where, having: { operator: ">", value: "20" } }, { ...sum, where }], groupBy: ["country_code"], sort: [] }),
    ]);
    questions.push(question({ summarize: [percent] }));
    expect(lostOnTheWay(questions, true)).toEqual([]);
    // A condition on one of two dates that a dashboard fills is read with what the filters are: alone it is the same too.
    expect(lostOnTheWay(questions, false)).toEqual([]);
  });
  it("two parts of one date: the hours of a weekday, the months of a year", () => {
    const second = (name: string) => [{ name, left: "", operator: "", right: "", formula: "order_ts" }];
    const questions = [["day-of-week", "order_hour", "hour-of-day"], ["month-of-year", "order_year", "year"], ["quarter", "order_weekday", "day-of-week"]].flatMap(([first, name, part], i) => {
      const parts = { computed: second(name), groupBy: ["order_ts", name], groupByBuckets: { order_ts: first, [name]: part } as Record<string, TimeBucket> };
      return [
        question({ ...parts, summarize: [count, sum] }), question({ ...parts, filters: FILTERS[i + 1], summarize: [sum], sort: [{ column: name, direction: "ASC" }, { column: "order_ts", direction: "DESC" }] }),
        question({ ...parts, groupBy: [...parts.groupBy, "channel"], summarize: [count], filters: [{ column: name, operator: "greater_or_equal", value: "2026-01-01" }, { column: name, operator: "is_not_null", value: "" }] }),
      ];
    });
    expect(lostOnTheWay(questions, true)).toEqual([]);
    // Read alone, a condition on the second part is one on the date: the same rows.
    expect(lostOnTheWay(questions.filter((q) => !q.filters.some((f) => f.column !== "order_ts" && q.computed!.some((c) => c.name === f.column))), false)).toEqual([]);
  });
  it("lists of rows: all columns, some of them, calculated ones, any of the conditions", () => {
    const computed = [{ name: "net", left: "total_amount", operator: "-" as const, right: "discount" }];
    expect(lostOnTheWay(FILTERS.flatMap((filters, i) => [
      question({ filters }), question({ filters, columns: ["order_id", "channel"], limit: 20 }), question({ filters: filters.map((f, n) => (n > 0 ? { ...f, join: "or" as const } : f)) }),
      question({ filters, computed, sort: [{ column: i % 2 ? "net" : "order_ts", direction: "DESC" }] }),
      question({ filters, computed, summarize: [{ aggregation: "SUM", field: "net" }], groupBy: ["channel"] }),
    ]), true)).toEqual([]);
  });
  it("a relative date stays one beside the question it came from, and is its days without it", () => {
    const thisMonth = question({ filters: [{ column: "order_ts", operator: "this_month", value: "" }] }), sql = write(thisMonth);
    const again = readSql(sql, context({ before: thisMonth })), alone = readSql(sql, context());
    expect(again.reads && again.query.filters[0].operator).toBe("this_month");
    expect(alone.reads && alone.query.filters[0]).toEqual(jasmine.objectContaining({ operator: "between", value: "2026-09-01", valueTo: "2026-09-30" }));
  });
});

/** What the clicks show for this SQL. */
const clicks = (sql: string, more: Partial<ReadContext> = {}): VisualQuery => {
  const reading = readSql(sql, context(more));
  if (reading.reads === false) throw new Error(`${reading.why}: ${sql}`);
  return reading.query;
};

describe("SYNC — SQL a person writes is the clicks that ask for the same", () => {
  it("a sum by name, with their own names, numbers for the columns, or an alias for the table", () => {
    for (const sql of [
      "SELECT channel, SUM(total_amount) AS revenue FROM shop.orders GROUP BY channel ORDER BY revenue DESC",
      "select o.channel, sum(o.total_amount) as revenue from shop.orders o group by 1 order by 2 desc;",
      "-- what each channel sells\nSELECT channel, SUM(total_amount) AS revenue\nFROM shop.orders /* all of them */\nGROUP BY ALL\nORDER BY SUM(total_amount) DESC",
    ]) {
      expect(clicks(sql)).withContext(sql).toEqual(jasmine.objectContaining({
        table: "orders", tableSchema: "shop", groupBy: ["channel"], summarize: [{ aggregation: "SUM", field: "total_amount", name: "revenue" }],
        sort: [{ column: "revenue", direction: "DESC" }],
      }));
    }
  });
  it("dates in months, in the words of each database", () => {
    const FORMS: Record<string, string> = {
      duckdb: "DATE_TRUNC('month', order_ts)", postgres: "to_char(order_ts, 'YYYY-MM')", mysql: "DATE_FORMAT(order_ts, '%Y-%m')", sqlite: "strftime('%Y-%m', order_ts)",
      clickhouse: "toStartOfMonth(order_ts)", oracle: "TRUNC(order_ts, 'MM')", sqlserver: "FORMAT(order_ts, 'yyyy-MM')",
    };
    for (const [connectionType, month] of Object.entries(FORMS)) {
      const query = clicks(`SELECT ${month} AS month, COUNT(*) AS orders FROM shop.orders GROUP BY ${month}`, { connectionType });
      expect([query.groupBy, query.groupByBuckets]).withContext(`${connectionType}: ${month}`).toEqual([["order_ts"], { order_ts: "month" }]);
    }
  });
  it("a heat map of weekdays and hours", () => {
    const query = clicks("SELECT dayofweek(order_ts) AS weekday, hour(order_ts) AS hour, COUNT(*) AS orders FROM shop.orders GROUP BY 1, 2");
    expect([query.groupBy, query.groupByBuckets, query.names]).toEqual([["order_ts", "hour"], { order_ts: "day-of-week", hour: "hour-of-day" }, { order_ts: "weekday" }]);
    expect(query.computed).toEqual([{ name: "hour", left: "", operator: "", right: "", formula: "order_ts" }]);
    expect(() => clicks("SELECT hour(order_ts) AS a, hour(order_ts) AS b, COUNT(*) AS n FROM shop.orders GROUP BY 1, 2")).toThrowError(/in two ways/);
  });
  it("quarters and months put together from their year, as people do", () => {
    const bucket = (made: string) => clicks(`SELECT ${made} AS period, COUNT(*) AS n FROM shop.orders GROUP BY 1`).groupByBuckets;
    for (const made of ["YEAR(order_ts) || '-Q' || QUARTER(order_ts)", "CONCAT(YEAR(order_ts), '-Q', QUARTER(order_ts))",
      "strftime(order_ts, '%Y') || '-Q' || quarter(order_ts)", "'Q' || CAST(QUARTER(order_ts) AS VARCHAR) || ' ' || YEAR(order_ts)"]) {
      expect(bucket(made)).withContext(made).toEqual({ order_ts: "quarter" });
    }
    expect(bucket("YEAR(order_ts) || '-' || LPAD(MONTH(order_ts), 2, '0')")).toEqual({ order_ts: "month" });
  });
  it("conditions: a list, either of two, a search, whole days, no value, not", () => {
    const filters = (where: string) => clicks(`SELECT * FROM shop.orders WHERE ${where}`).filters.map((f) => [f.column, f.operator, f.value, ...(f.valueTo ? [f.valueTo] : []), ...(f.valueColumn ? [f.valueColumn] : [])]);
    expect(filters("channel IN ('web', 'app') AND total_amount >= 100")).toEqual([["channel", "in", "web, app"], ["total_amount", "greater_or_equal", "100"]]);
    expect(filters("order_ts BETWEEN '2026-01-01' AND '2026-03-31'")).toEqual([["order_ts", "between", "2026-01-01", "2026-03-31"]]);
    expect(filters("LOWER(channel) LIKE '%we%' AND country_code IS NOT NULL")).toEqual([["channel", "contains", "we"], ["country_code", "is_not_null", ""]]);
    expect(filters("NOT is_gift AND NOT (status = 'returned')")).toEqual([["is_gift", "equals", "false"], ["status", "not_equals", "returned"]]);
    const net = clicks("SELECT COUNT(*) AS n FROM shop.orders WHERE total_amount - discount > 100");
    expect([net.filters[0].column, net.filters[0].operator]).withContext("a number that is worked out").toEqual([net.computed![0].name, "greater_than"]);
    expect(filters("100 < total_amount AND delivered_ts > promised_date")).toEqual([["total_amount", "greater_than", "100"], ["delivered_ts", "greater_than", "", "promised_date"]]);
  });
  it("a count or a sum of some rows, whichever way it is written", () => {
    for (const sql of ["COUNT(CASE WHEN status = 'returned' THEN 1 END)", "SUM(CASE WHEN status = 'returned' THEN 1 ELSE 0 END)", "COUNT(*) FILTER (WHERE status = 'returned')"]) {
      expect(clicks(`SELECT channel, ${sql} AS returned FROM shop.orders GROUP BY channel`).summarize).withContext(sql)
        .toEqual([jasmine.objectContaining({ aggregation: "COUNT", name: "returned", where: jasmine.objectContaining({ column: "status", operator: "equals", value: "returned" }) })]);
    }
  });
  it("some of the columns, by other names, and the ones it works out", () => {
    expect(clicks("SELECT order_id AS id, channel, total_amount - discount AS net FROM shop.orders LIMIT 20")).toEqual(jasmine.objectContaining({
      columns: ["order_id", "channel"], names: { order_id: "id" }, limit: 20, computed: [jasmine.objectContaining({ name: "net" })],
    }));
  });
  it("the filters of the dashboard stay what they are", () => {
    expect(clicks("SELECT channel, COUNT(*) AS n FROM shop.orders WHERE country_code = ${country} AND order_ts >= ${from} GROUP BY channel LIMIT ${top}"))
      .toEqual(jasmine.objectContaining({ limitParam: "top", filters: [jasmine.objectContaining({ column: "country_code", value: "${country}" }), jasmine.objectContaining({ column: "order_ts", operator: "greater_or_equal", value: "${from}" })] }));
  });
  it("and once more: the SQL of those clicks is read back in the same words", () => {
    for (const sql of [
      "SELECT DISTINCT channel FROM shop.orders ORDER BY channel", "SELECT COUNT(*) FROM shop.orders", "SELECT FLOOR(total_amount / 500) * 500 AS band, COUNT(*) AS n FROM shop.orders GROUP BY 1 ORDER BY 1",
      "SELECT channel, ROUND(AVG(total_amount), 2) AS average FROM shop.orders GROUP BY channel HAVING AVG(total_amount) > 10",
      "SELECT CASE WHEN total_amount > 1000 THEN 'big' ELSE 'small' END AS size, COUNT(*) AS n FROM shop.orders GROUP BY size",
    ]) {
      const query = clicks(sql);
      expect(why(readSql(write(query), context({ before: query })))).withContext(sql).toBe("");
    }
  });
  it("what comes back a little different is said, and what does not is not", () => {
    const notes = (sql: string) => { const reading = readSql(sql, context()); return reading.reads === true ? reading.notes.join("; ") : `NO: ${reading.why}`; };
    expect(notes("SELECT DATE_TRUNC('month', order_ts) AS month, COUNT(*) FROM shop.orders GROUP BY 1")).toContain("months come back as 2026-01");
    expect(notes("SELECT * FROM shop.orders WHERE order_ts <= '2026-01-05'")).toContain("whole days");
    expect(notes("SELECT channel, ROUND(SUM(total_amount), 1) FROM shop.orders GROUP BY 1")).toContain("nothing is rounded");
    expect(notes("SELECT channel, SUM(total_amount) AS revenue FROM shop.orders WHERE status = 'completed' GROUP BY channel LIMIT 5")).toBe("");
  });
});

/** Tables as our dashboards join them, each with its key. */
const table = (tableName: string, key: string[], kinds: Record<string, SqlLiteralKind | "string">): TableSchema =>
  ({ tableName, schemaName: "shop", tableType: "TABLE", primaryKeyColumns: key, columns: columnsOf(kinds) });
const COMPANY: SchemaInfo = {
  defaultSchema: "main", notes: null, tables: [
    table("orders", ["order_id"], { order_id: "number", customer_id: "number", city_id: "number", order_ts: "timestamp", promised_date: "date", channel: "string", status: "string", total_amount: "number" }),
    table("order_lines", ["order_line_id"], { order_line_id: "number", order_id: "number", product_id: "number", qty: "number", line_amount: "number", line_cost: "number" }),
    table("products", ["product_id"], { product_id: "number", name: "string", category: "string", unit_cost: "number", rating: "number" }),
    table("customers", ["customer_id"], { customer_id: "number", name: "string", status: "string", segment: "string", city_id: "number", credit_limit: "number", signup_date: "date" }),
    table("geo_cities", ["city_id"], { city_id: "number", city: "string", country: "string", region: "string", latitude: "number", longitude: "number" }),
    table("stock_levels", ["product_id", "warehouse_id"], { product_id: "number", warehouse_id: "number", qty_on_hand: "number", reorder_level: "number", last_sold_date: "date" }),
    table("warehouses", ["warehouse_id"], { warehouse_id: "number", name: "string", day: "date" }),
    table("stock_counts", ["count_id"], { count_id: "number", product_id: "number", warehouse_id: "number", counted: "number" }),
    table("employees", ["employee_id"], { employee_id: "number", name: "string", department_id: "number", manager_id: "number", termination_date: "date" }),
    table("departments", ["department_id"], { department_id: "number", name: "string" }),
    table("payroll_lines", ["employee_id", "period_month"], { employee_id: "number", period_month: "date", gross_pay: "number", overtime_hours: "number" }),
    table("tickets", ["ticket_id"], { ticket_id: "number", customer_id: "number", employee_id: "number", priority: "string" }),
    // Views promise nothing.
    table("v_orders", [], { order_id: "number", customer_id: "number", amount: "number" }), table("v_customers", [], { customer_id: "number", name: "string" }),
  ],
};
const PARAM_TYPES = { from: "date", to: "date", region: "string", category: "string", top: "number", big_only: "boolean" };
const inCompany = (more: Partial<ReadContext> = {}): ReadContext => ({ schema: COMPANY, connectionType: "duckdb", paramTypes: PARAM_TYPES, today: "2026-09-30", ...more });
const joined = (sql: string, more: Partial<ReadContext> = {}): VisualQuery => {
  const reading = readSql(sql, inCompany(more));
  if (reading.reads === false) throw new Error(`${reading.why}: ${sql}`);
  return reading.query;
};
/** The same question in short: "category = products.category" for a linked column, with the tables on the way to it. */
const linksOf = ({ linked = [] }: VisualQuery) => linked.map(({ name, column, way }) => `${name} = ${way.map((l) => l.table).join(" > ")}.${column}`);
const filtersOf = ({ filters }: VisualQuery) => filters.map((f) => [f.column, f.operator, f.value || f.valueColumn || "", ...(f.valueTo ? [f.valueTo] : [])].join(" ").trim());
const sumsOf = ({ summarize }: VisualQuery) => summarize.map((m) => `${m.aggregation} ${m.field}`);

describe("SYNC — the joins of an SQL text are linked tables", () => {
  // Real ones: tiles of our own dashboards, their tables shortened to the columns they use.
  it("reads the joins people write", () => {
    const tiles: [string, Partial<Record<"table" | "groupBy" | "sums" | "linked" | "filters", unknown>>][] = [
      ["SELECT g.country AS country, round(sum(o.total_amount), 2) AS revenue FROM shop.orders o JOIN shop.geo_cities g ON g.city_id = o.city_id WHERE o.status <> 'cancelled' AND g.region = ${region} GROUP BY 1 ORDER BY revenue DESC",
        { table: "orders", groupBy: ["country"], sums: ["SUM total_amount"], linked: ["country = geo_cities.country", "city_region = geo_cities.region", "city_city_id = geo_cities.city_id"],
          filters: ["status not_equals cancelled", "city_region equals ${region}", "city_city_id is_not_null"] }],
      ["SELECT g.city AS city, g.country AS country, g.latitude AS latitude, g.longitude AS longitude, count(*) AS orders FROM shop.orders o JOIN shop.geo_cities g ON g.city_id = o.city_id WHERE g.region = 'EMEA' GROUP BY 1, 2, 3, 4 ORDER BY orders DESC",
        { table: "orders", groupBy: ["city", "country", "latitude", "longitude"], filters: ["city_region equals EMEA"] }],
      ["SELECT p.category AS category, ROUND(SUM(l.line_amount), 2) AS revenue\nFROM shop.order_lines l\nJOIN shop.orders o ON o.order_id = l.order_id\nJOIN shop.products p ON p.product_id = l.product_id\nWHERE o.status <> 'cancelled' AND o.order_ts >= ${from} AND o.order_ts < ${to__next_day}\nGROUP BY p.category ORDER BY revenue DESC",
        { table: "order_lines", groupBy: ["category"], sums: ["SUM line_amount"], filters: ["order_status not_equals cancelled", "order_ts between ${from} ${to}", "product_product_id is_not_null"] }],
      ["SELECT p.name AS product, round(sum(l.line_amount - l.line_cost), 2) AS gross_margin FROM shop.order_lines l JOIN shop.orders o ON o.order_id = l.order_id JOIN shop.products p ON p.product_id = l.product_id WHERE o.status <> 'cancelled' AND p.category = ${category} GROUP BY 1 ORDER BY gross_margin DESC LIMIT ${top}",
        { table: "order_lines", groupBy: ["product"], linked: ["order_status = orders.status", "product = products.name", "product_category = products.category", "product_product_id = products.product_id"] }],
      ["SELECT p.rating AS rating, sum(l.qty) AS units, p.name AS product FROM shop.order_lines l JOIN shop.products p ON p.product_id = l.product_id GROUP BY 1, 3 ORDER BY rating", { groupBy: ["rating", "product"], sums: ["SUM qty"] }],
      ["SELECT o.channel AS channel, p.category AS category, round(sum(l.line_amount), 2) AS revenue FROM shop.orders o JOIN shop.order_lines l ON l.order_id = o.order_id JOIN shop.products p ON p.product_id = l.product_id WHERE o.status <> 'cancelled' GROUP BY 1, 2 ORDER BY revenue DESC",
        { table: "order_lines", groupBy: ["channel", "category"], linked: ["channel = orders.channel", "order_status = orders.status", "category = products.category", "product_product_id = products.product_id"] }],
      ["SELECT round(sum(sl.qty_on_hand * pr.unit_cost), 2) AS stock_value FROM shop.stock_levels sl JOIN shop.products pr ON pr.product_id = sl.product_id JOIN shop.warehouses w ON w.warehouse_id = sl.warehouse_id WHERE true AND w.name = 'Lyon' AND pr.category IN ('Laptops', 'Phones')",
        { table: "stock_levels", filters: ["warehouse_name equals Lyon", "product_category in Laptops, Phones"], sums: ["SUM qty_on_hand * product_unit_cost"] }],
      ["SELECT count(*) AS below FROM shop.stock_levels sl JOIN shop.products pr ON pr.product_id = sl.product_id WHERE sl.qty_on_hand < sl.reorder_level AND pr.category = 'Laptops'",
        { filters: ["qty_on_hand less_than reorder_level", "product_category equals Laptops"], sums: ["COUNT *"] }],
      ["SELECT strftime(pl.period_month, '%Y-%m') AS month, round(sum(pl.overtime_hours), 1) AS overtime_hours FROM shop.payroll_lines pl JOIN shop.employees e ON e.employee_id = pl.employee_id JOIN shop.departments d ON d.department_id = e.department_id WHERE d.name = 'Warehouse' GROUP BY month ORDER BY month",
        { table: "payroll_lines", groupBy: ["period_month"], linked: ["department_name = employees > departments.name"], filters: ["department_name equals Warehouse"] }],
      ["SELECT COUNT(CASE WHEN (shop.employees.termination_date IS NULL) THEN 1 END) AS \"Headcount\" FROM shop.employees LEFT JOIN shop.departments ON shop.employees.department_id = shop.departments.department_id WHERE shop.departments.name = 'Sales'",
        { table: "employees", linked: ["department_name = departments.name"], filters: ["department_name equals Sales"] }],
      ["SELECT o.channel AS channel, round(100.0 * count(*) / sum(count(*)) OVER (), 2) AS share_pct FROM shop.orders o JOIN shop.geo_cities g ON g.city_id = o.city_id WHERE true AND g.country = 'France' GROUP BY o.channel ORDER BY share_pct DESC",
        { table: "orders", groupBy: ["channel"], filters: ["city_country equals France"] }],
    ];
    for (const [sql, is] of tiles) {
      const query = joined(sql), said = { table: query.table, groupBy: query.groupBy, sums: sumsOf(query), linked: linksOf(query), filters: filtersOf(query) };
      expect(said).withContext(sql).toEqual(jasmine.objectContaining(is as typeof said));
    }
  });

  it("the order of the tables, their short names and the way to say the key change nothing", () => {
    const forms = [
      "FROM shop.orders o LEFT JOIN shop.customers c ON o.customer_id = c.customer_id", "FROM shop.orders AS o LEFT OUTER JOIN shop.customers AS c ON c.customer_id = o.customer_id",
      "FROM shop.orders o LEFT JOIN shop.customers c USING (customer_id)", "FROM SHOP.Orders O left join Shop.CUSTOMERS C on C.Customer_ID = O.customer_id",
    ];
    for (const form of forms) {
      const query = joined(`SELECT c.segment AS segment, COUNT(*) AS n ${form} GROUP BY c.segment`);
      expect([query.table, linksOf(query), query.filters, query.linked![0].way]).withContext(form)
        .toEqual(["orders", ["segment = customers.segment"], [], [{ from: ["customer_id"], table: "customers", tableSchema: "shop", key: ["customer_id"] }]]);
    }
    for (const from of ["shop.orders o JOIN shop.customers c ON c.customer_id = o.customer_id JOIN shop.geo_cities g ON g.city_id = c.city_id",
      "shop.geo_cities g JOIN shop.customers c ON c.city_id = g.city_id JOIN shop.orders o ON o.customer_id = c.customer_id",
      "shop.customers c JOIN shop.orders o ON o.customer_id = c.customer_id JOIN shop.geo_cities g ON c.city_id = g.city_id"]) {
      const query = joined(`SELECT g.country, SUM(o.total_amount) AS revenue FROM ${from} GROUP BY g.country`);
      expect([query.table, linksOf(query)]).withContext(from).toEqual(["orders", ["country = customers > geo_cities.country", "city_city_id = customers > geo_cities.city_id"]]);
    }
  });
  it("a key of two columns, in either order", () => {
    for (const on of ["s.product_id = c.product_id AND s.warehouse_id = c.warehouse_id", "c.warehouse_id = s.warehouse_id AND c.product_id = s.product_id"]) {
      const { linked, table: own } = joined(`SELECT c.count_id, s.qty_on_hand FROM shop.stock_counts c LEFT JOIN shop.stock_levels s ON ${on}`);
      expect([own, [...linked![0].way[0].key].sort()]).toEqual(["stock_counts", ["product_id", "warehouse_id"]]);
    }
    expect(joined("SELECT c.count_id, s.qty_on_hand FROM shop.stock_counts c LEFT JOIN shop.stock_levels s USING (product_id, warehouse_id)").linked![0].way[0].from).toEqual(["product_id", "warehouse_id"]);
  });
  it("two ways to one table are two, and an employee has a manager", () => {
    const query = joined("SELECT a.country AS sent_to, b.country AS lives_in, COUNT(*) AS n FROM shop.orders o LEFT JOIN shop.geo_cities a ON a.city_id = o.city_id LEFT JOIN shop.customers c ON c.customer_id = o.customer_id LEFT JOIN shop.geo_cities b ON b.city_id = c.city_id GROUP BY 1, 2");
    expect(linksOf(query)).toEqual(["sent_to = geo_cities.country", "lives_in = customers > geo_cities.country"]);
    expect(linksOf(joined("SELECT e.name, m.name AS manager FROM shop.employees e LEFT JOIN shop.employees m ON m.employee_id = e.manager_id"))).toEqual(["manager = employees.name"]);
  });

  it("a linked column goes by the name it is shown by, and never by one of the table's own", () => {
    const query = joined("SELECT o.order_id, c.name AS customer, c.status AS status, c.segment FROM shop.orders o LEFT JOIN shop.customers c USING (customer_id) WHERE c.credit_limit > 5 ORDER BY status, o.status");
    expect(linksOf(query)).toEqual(["customer = customers.name", "customer_status = customers.status", "segment = customers.segment", "customer_credit_limit = customers.credit_limit"]);
    expect([query.columns, query.names, query.sort.map((s) => s.column)]).toEqual([["order_id", "customer", "customer_status", "segment"], { customer_status: "status" }, ["customer_status", "status"]]);
    const two = joined("SELECT l.qty, c.name, p.name FROM shop.order_lines l LEFT JOIN shop.products p USING (product_id) LEFT JOIN shop.orders o USING (order_id) LEFT JOIN shop.customers c USING (customer_id)");
    expect([linksOf(two), two.columns]).withContext("two are called name: neither is").toEqual([["product_name = products.name", "customer_name = orders > customers.name"], ["qty", "customer_name", "product_name"]]);
  });
  it("all columns: the table's own as they are, those of the others by a name each", () => {
    const own = joined("SELECT o.* FROM shop.orders o JOIN shop.customers c ON c.customer_id = o.customer_id WHERE c.segment = 'Retail'");
    expect([own.columns, linksOf(own)]).toEqual([undefined, ["customer_segment = customers.segment"]]);
    expect(joined("SELECT o.*, c.name AS customer FROM shop.orders o LEFT JOIN shop.customers c USING (customer_id)").columns!.slice(-2)).toEqual(["total_amount", "customer"]);
    const all = joined("SELECT * FROM shop.orders LEFT JOIN shop.customers USING (customer_id)");
    expect(all.columns).toEqual(["order_id", "customer_id", "city_id", "order_ts", "promised_date", "channel", "status", "total_amount",
      "name", "customer_status", "segment", "customer_city_id", "credit_limit", "signup_date"]);
    expect(joined("SELECT * FROM shop.orders o LEFT JOIN shop.customers c ON c.customer_id = o.customer_id").columns).withContext("without USING the key comes twice").toContain("customer_customer_id");
  });
  it("a plain name means the only table that has it, or what is shown by it", () => {
    const query = joined("SELECT segment, COUNT(*) AS total_amount FROM shop.orders JOIN shop.customers USING (customer_id) WHERE customer_id > 5 AND channel = 'web' AND segment <> 'Retail' GROUP BY segment ORDER BY total_amount DESC");
    expect([filtersOf(query), linksOf(query), query.sort]).toEqual([["customer_id greater_than 5", "channel equals web", "segment not_equals Retail"], ["segment = customers.segment"], [{ column: "total_amount", direction: "DESC" }]]);
    expect(joined("SELECT c.status AS status, COUNT(*) AS n FROM shop.orders o LEFT JOIN shop.customers c USING (customer_id) GROUP BY status").groupBy).withContext("two tables have a status, one is shown").toEqual(["customer_status"]);
    expect(joined("SELECT customer_id, COUNT(*) AS n FROM shop.customers LEFT JOIN shop.geo_cities USING (city_id) JOIN shop.orders USING (customer_id) WHERE channel = 'web' GROUP BY customer_id").groupBy)
      .withContext("what USING made one is the column of the orders").toEqual(["customer_id"]);
    const days = "SELECT COUNT(*) AS n FROM shop.stock_levels s LEFT JOIN shop.warehouses w ON w.warehouse_id = s.warehouse_id WHERE w.name = 'Lyon' AND DATEDIFF(day, s.last_sold_date, w.day) > 0";
    expect(filtersOf(joined(days, { connectionType: "sqlserver" }))).withContext("`day` is a unit there, and a column of the warehouses").toContain("warehouse_day greater_than last_sold_date");
  });

  it("an inner join leaves out what has no partner, and so do its clicks", () => {
    const filters = (rest: string, from = "shop.orders o JOIN shop.customers c ON c.customer_id = o.customer_id") => filtersOf(joined(`SELECT COUNT(*) AS n FROM ${from} ${rest}`));
    expect(filters("")).withContext("also when nothing else of the table is used").toEqual(["customer_customer_id is_not_null"]);
    expect(filters("", "shop.orders o LEFT JOIN shop.customers c ON c.customer_id = o.customer_id")).withContext("a LEFT JOIN keeps them").toEqual([]);
    expect(filters("WHERE c.name <> 'x'")).withContext("an empty value meets no condition").toEqual(["customer_name not_equals x"]);
    expect(filters("WHERE c.signup_date < o.promised_date")).toEqual(["customer_signup_date less_than promised_date"]);
    expect(filters("WHERE o.promised_date > c.signup_date")).toEqual(["promised_date greater_than customer_signup_date"]);
    expect(filters("WHERE c.customer_id IS NOT NULL")).toEqual(["customer_customer_id is_not_null"]);
    expect(filters("WHERE c.name IS NULL")).withContext("a customer without a name is a partner").toEqual(["customer_name is_null", "customer_customer_id is_not_null"]);
    expect(filters("WHERE c.segment = ${region}")).withContext("can be left empty").toEqual(["customer_segment equals ${region}", "customer_customer_id is_not_null"]);
    expect(filters("WHERE (${big_only} IS NULL OR ${big_only} = FALSE OR c.credit_limit > 5)")).withContext("can be switched off").toContain("customer_customer_id is_not_null");
    expect(filters("WHERE (c.segment = 'Retail' OR o.channel = 'web')")).withContext("the other half keeps them").toContain("customer_customer_id is_not_null");
    expect(filters("WHERE (c.segment = 'Retail' OR c.segment = 'Trade')")).withContext("neither half does").not.toContain("customer_customer_id is_not_null");
    expect(filters("WHERE o.customer_id > 0")).withContext("says nothing of the customer").toContain("customer_customer_id is_not_null");
  });
  it("the join of the corpus that a person typed is the clicks of the corpus beside it: the databases answer both with the same rows", () => {
    const { cases } = readAgoraCases(), typed = cases.find((c) => c.id === "d30-a-join-as-people-write-it")!, clicks = cases.find((c) => c.id === "j19-only-orders-with-a-customer")!;
    expect(typed.rows).toEqual(clicks.rows);
    const { query, columnKinds = {} } = clicks, orders = columnsOf({ order_id: "number", customer_id: "number", shipping_fee: "number" });
    const schema = { ...schemaOf("shop_orders", "cube_demo", orders), tables: [{ tableName: "shop_orders", schemaName: "cube_demo", tableType: "TABLE", primaryKeyColumns: ["order_id"], columns: orders }, ...linkedTablesOf(query!, columnKinds)] } as SchemaInfo;
    for (const connectionType of VENDOR_KEYS) {
      const reading = readSql(typed.sql as string, { schema, connectionType, standsOnce: ({ name }) => name === "shop_customers" });
      expect(reading.reads === true && reading.query).withContext(connectionType).toEqual({ ...query!, kind: "table" });
    }
  });
  it("behind another table one condition is enough, on the farthest", () => {
    const from = (first: string, second: string) => `SELECT COUNT(*) AS n FROM shop.orders o ${first} shop.customers c ON c.customer_id = o.customer_id ${second} shop.geo_cities g ON g.city_id = c.city_id`;
    expect(filtersOf(joined(from("JOIN", "JOIN")))).toEqual(["city_city_id is_not_null"]);
    expect(filtersOf(joined(from("LEFT JOIN", "JOIN")))).toEqual(["city_city_id is_not_null"]);
    expect(filtersOf(joined(from("JOIN", "LEFT JOIN")))).toEqual(["customer_customer_id is_not_null"]);
    expect(filtersOf(joined(`${from("JOIN", "LEFT JOIN")} WHERE g.country = 'France'`))).toEqual(["city_country equals France"]);
    expect(filtersOf(joined(`${from("JOIN", "JOIN")} WHERE c.segment = 'Retail'`))).toEqual(["customer_segment equals Retail", "city_city_id is_not_null"]);
  });
  it("what an inner join asks beside its key is a filter", () => {
    const query = joined("SELECT COUNT(*) AS n FROM shop.orders o JOIN shop.customers c ON c.customer_id = o.customer_id AND c.segment = 'Retail' AND o.channel = 'web' WHERE o.status = 'open'");
    expect(filtersOf(query)).toEqual(["status equals open", "customer_segment equals Retail", "channel equals web"]);
  });

  it("beside the question it came from, a linked column keeps its name and its place", () => {
    const [CUSTOMER, CITY] = [{ from: ["customer_id"], table: "customers", tableSchema: "shop", key: ["customer_id"] }, { from: ["city_id"], table: "geo_cities", tableSchema: "shop", key: ["city_id"] }];
    const before: VisualQuery = { ...question({}), linked: [{ name: "my_country", column: "country", way: [CITY] }, { name: "customer_limit", column: "credit_limit", way: [CUSTOMER] }],
      computed: [{ name: "of_limit", left: "total_amount", operator: "*", right: "customer_limit" }] };
    const sql = "SELECT c.segment, g.country AS land, AVG(o.total_amount * c.credit_limit) AS n FROM shop.orders o LEFT JOIN shop.customers c USING (customer_id) LEFT JOIN shop.geo_cities g ON g.city_id = o.city_id GROUP BY 1, 2";
    const query = joined(sql, { before });
    expect([linksOf(query), query.names, sumsOf(query)]).toEqual([["my_country = geo_cities.country", "customer_limit = customers.credit_limit", "segment = customers.segment"], { my_country: "land" }, ["AVG of_limit"]]);
    expect(joined("SELECT channel FROM shop.orders", { before }).linked).withContext("and is gone when no join is there").toBeUndefined();
    const pair = { from: ["product_id", "warehouse_id"], table: "stock_levels", tableSchema: "shop", key: ["product_id", "warehouse_id"] };
    const counts: VisualQuery = { ...question({}), table: "stock_counts", linked: [{ name: "on_hand", column: "qty_on_hand", way: [pair] }] };
    expect(joined("SELECT c.count_id, s.qty_on_hand FROM shop.stock_counts c LEFT JOIN shop.stock_levels s ON s.warehouse_id = c.warehouse_id AND s.product_id = c.product_id", { before: counts }).linked)
      .withContext("a pair the other way round is the same pair").toEqual(counts.linked);
  });
  it("tables behind tables are joined in one order, whichever column was picked first", () => {
    const to = (table: string, key: string) => ({ from: [key], table, tableSchema: "shop", key: [key] });
    const [customer, employee] = [to("customers", "customer_id"), to("employees", "employee_id")], groupBy = ["segment", "department", "country"];
    const text = buildSql({ ...question({ groupBy, summarize: [{ aggregation: "COUNT", field: "*" }] }), table: "tickets", linked: [
      { name: "segment", column: "segment", way: [customer] }, { name: "department", column: "name", way: [employee, to("departments", "department_id")] },
      { name: "country", column: "country", way: [customer, to("geo_cities", "city_id")] },
    ] }, { connectionType: "duckdb", columnKinds: columnKindsOf(COMPANY.tables.find((t) => t.tableName === "tickets")!.columns), paramTypes: PARAM_TYPES });
    expect(why(readSql(text, inCompany()))).withContext(text).toBe("");
  });
  it("and once more: the clicks of a join are read back in the same words, on every vendor", () => {
    for (const sql of [
      "SELECT c.segment, SUM(o.total_amount) AS revenue FROM shop.orders o JOIN shop.customers c ON c.customer_id = o.customer_id GROUP BY c.segment ORDER BY revenue DESC LIMIT 5",
      "SELECT o.order_id, g.country, m.name AS customer FROM shop.orders o LEFT JOIN shop.customers m USING (customer_id) LEFT JOIN shop.geo_cities g ON g.city_id = m.city_id WHERE g.region = 'EMEA'",
      "SELECT o.* FROM shop.orders o JOIN shop.customers c ON c.customer_id = o.customer_id",
    ]) {
      const query = joined(sql), own = COMPANY.tables[0];
      for (const connectionType of VENDOR_KEYS) {
        const text = buildSql(query, { connectionType, columnKinds: columnKindsOf(withLinkedColumns(own, query.linked, COMPANY).columns), paramTypes: PARAM_TYPES });
        for (const before of [undefined, query]) expect(why(readSql(text, inCompany({ connectionType, before, standsOnce: () => true })))).withContext(text).toBe("");
      }
    }
  });

  it("a join that clicks cannot say is refused, with the reason", () => {
    const refused: [string, RegExp][] = [
      ["FROM shop.customers c LEFT JOIN shop.orders o ON o.customer_id = c.customer_id", /one row of customers can have several in orders/],
      ["FROM shop.orders o JOIN shop.customers c ON c.customer_id = o.customer_id JOIN shop.tickets t ON t.customer_id = c.customer_id", /one row of customers can have several in tickets/],
      ["FROM shop.orders o JOIN shop.customers c ON c.credit_limit > o.total_amount", /something else than equal columns/],
      ["FROM shop.orders o LEFT JOIN shop.customers c ON c.customer_id = o.customer_id AND c.segment = 'Retail'", /joins customers on more than equal columns/],
      ["FROM shop.orders o RIGHT JOIN shop.customers c ON c.customer_id = o.customer_id", /RIGHT JOIN/], ["FROM shop.orders o FULL OUTER JOIN shop.customers c ON c.customer_id = o.customer_id", /FULL JOIN/],
      ["FROM shop.orders o CROSS JOIN shop.customers c", /CROSS JOIN/], ["FROM shop.orders o NATURAL JOIN shop.customers c", /which columns link/], ["FROM shop.orders o, shop.customers c WHERE c.customer_id = o.customer_id", /comma/],
      ["FROM shop.orders o ASOF JOIN shop.customers c ON c.customer_id = o.customer_id", /special way \(ASOF\)/], ["FROM shop.orders o LEFT ANY JOIN shop.customers c ON c.customer_id = o.customer_id", /special way \(ANY\)/],
      ["FROM shop.orders ANY LEFT JOIN shop.customers c ON c.customer_id = shop.orders.customer_id", /special way \(ANY\)/],
      ["FROM shop.orders o JOIN shop.orders p ON p.channel = o.channel", /nobody has said yet that each channel is there only once in orders/], ["FROM shop.orders o JOIN (SELECT customer_id FROM shop.customers) c ON c.customer_id = o.customer_id", /query inside it/],
      ["FROM shop.stock_counts c JOIN shop.products p ON p.product_id = c.product_id JOIN shop.stock_levels s ON s.product_id = p.product_id AND s.warehouse_id = c.warehouse_id", /two tables at once/],
      ["FROM shop.orders o JOIN shop.customers o ON o.customer_id = o.customer_id", /two tables called o/], ["FROM shop.orders o JOIN shop.customers c ON c.customer_id = x.customer_id", /names x/],
      ["FROM shop.orders o JOIN shop.customers c ON c.customer = o.customer_id", /customers has no column customer$/], ["FROM shop.orders o JOIN shop.nobody c USING (customer_id)", /not in the list/],
      ["FROM shop.orders o JOIN shop.customers c ON c.customer_id = o.customer_id WHERE status = 'open'", /several of its tables have a column status/],
    ];
    for (const [from, reason] of refused) expect(why(readSql(`SELECT COUNT(*) AS n ${from}`, inCompany()))).withContext(from).toMatch(reason);
    const JOIN = "FROM shop.orders o JOIN shop.customers c ON c.customer_id = o.customer_id";
    expect(why(readSql(`SELECT COUNT(c.*) AS n ${JOIN}`, inCompany()))).toMatch(/rows of c alone/);
    expect(why(readSql(`SELECT SUM(c.credit_limit) AS n ${JOIN}`, inCompany()))).withContext("each order counts the limit again").toMatch(/^the sum of .*would be wrong here.*customers/);
    expect(sumsOf(joined(`SELECT MAX(c.credit_limit) AS n ${JOIN}`))).toEqual(["MAX customer_credit_limit"]);
  });

  it("where no key promises that a row is there once, the database is asked first", () => {
    const sql = "SELECT c.name, SUM(o.amount) AS n FROM shop.v_customers c JOIN shop.v_orders o ON o.customer_id = c.customer_id GROUP BY c.name";
    const asked: string[] = [], read = (known: Record<string, boolean>) => readSql(sql, inCompany({ standsOnce: (t, key) => { asked.push(`${t.schema}.${t.name} ${key}`); return known[t.name] ?? null; } }));
    const first = read({}), second = read({ v_orders: false }), third = read({ v_orders: false, v_customers: true });
    expect(first.reads === false && [first.why, first.ask]).toEqual(["nobody has said yet that each customer_id is there only once in v_orders", [{ table: { name: "v_orders", schema: "shop" }, key: ["customer_id"] }]]);
    expect(second.reads === false && second.ask![0].table.name).withContext("several orders of one customer: then the question is about orders").toBe("v_customers");
    expect(third.reads && third.query.table).toBe("v_orders");
    expect(why(read({ v_orders: false, v_customers: false }))).toMatch(/can have several/);
    expect(new Set(asked)).toEqual(new Set(["shop.v_orders customer_id", "shop.v_customers customer_id"]));
    // What the question before went through was asked when it was picked.
    expect(readSql(sql, inCompany({ before: third.reads ? third.query : null })).reads).toBeTrue();
    // ClickHouse calls its order a key: there no key counts before the database has been asked.
    const known = "SELECT COUNT(*) AS n FROM shop.orders o JOIN shop.customers c ON c.customer_id = o.customer_id";
    const reading = readSql(known, inCompany({ connectionType: "clickhouse" }));
    expect(reading.reads === false && reading.ask!.map((one) => one.table.name)).toEqual(["customers"]);
    expect(readSql(known, inCompany({ connectionType: "clickhouse", standsOnce: ({ name }) => name === "customers" })).reads).toBeTrue();
  });
  it("ClickHouse without its setting has a 0 for a row without a partner: shown it is a small difference, counted it is another answer", () => {
    const from = "FROM shop.orders o LEFT JOIN shop.customers c ON c.customer_id = o.customer_id";
    const read = (sql: string) => readSql(sql, inCompany({ connectionType: "clickhouse", standsOnce: () => true }));
    const notes = (sql: string) => { const reading = read(sql); return reading.reads === true ? reading.notes : reading.why; };
    expect(notes(`SELECT c.segment, COUNT(*) AS n ${from} GROUP BY c.segment`)).toEqual(["a row without a partner comes back empty, and not with a 0"]);
    expect(notes(`SELECT c.segment, COUNT(*) AS n ${from} GROUP BY c.segment SETTINGS join_use_nulls = 1`)).toEqual([]);
    for (const sql of [`SELECT COUNT(*) AS n ${from} WHERE c.segment <> 'Retail'`, `SELECT COUNT(c.segment) AS n ${from}`]) {
      expect(notes(sql)).withContext(sql).toMatch(/join_use_nulls/);
      expect(notes(`${sql} SETTINGS join_use_nulls = 1`)).withContext(sql).toEqual([]);
    }
    expect(notes(`SELECT COUNT(*) AS n ${from.replace("LEFT", "INNER")} WHERE c.segment <> 'Retail'`)).withContext("an inner join has no such row").toEqual([]);
    expect(notes(`SELECT COUNT(*) AS n ${from} SETTINGS max_threads = 1`)).toMatch(/SETTINGS/);
  });
});

describe("SYNC — SQL that clicks cannot say is not guessed at", () => {
  it("it says why, in words a person can use", () => {
    const refused: [string, RegExp][] = [
      ["SELECT o.channel, c.segment FROM shop.orders o JOIN shop.customers c ON c.id = o.customer_id", /shop.customers is not in the list of tables/],
      ["WITH m AS (SELECT * FROM shop.orders) SELECT COUNT(*) FROM m", /WITH/],
      ["SELECT channel FROM shop.orders UNION SELECT status FROM shop.orders", /./],
      ["SELECT channel, SUM(total_amount) / COUNT(*) AS each_one FROM shop.orders GROUP BY channel", /works out/],
      ["SELECT channel, SUM(total_amount) AS a FROM shop.orders GROUP BY channel ORDER BY SUM(discount) DESC", /does not show/],
      ["SELECT * FROM shop.orders WHERE total_amount > (SELECT AVG(total_amount) FROM shop.orders)", /./],
      ["SELECT * FROM shop.nothing_like_this", /./],
      ["SELECT chanel FROM shop.orders", /./],
      ["SELECT 1", /reads no table/],
      ["SELECT channel FROM", /./], ["", /./], ["DELETE FROM shop.orders", /./],
    ];
    for (const [sql, reason] of refused) expect(why(readSql(sql, context()))).withContext(sql).toMatch(reason);
  });
  it("one that sums what clicks sum, but over other rows, is refused and not shown without its condition", () => {
    for (const where of ["length(channel) > 3", "channel = status || 'x'", "order_ts > now()"]) {
      expect(readSql(`SELECT COUNT(*) FROM shop.orders WHERE ${where}`, context()).reads).withContext(where).toBeFalse();
    }
  });
});
