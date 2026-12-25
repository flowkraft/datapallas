// The way back from SQL to clicks (`lib/explore-data/sql-reader.ts`): the Visual side of the Data tab shows what the SQL of the
// Finetune side says. What the clicks write is read back in the very same words, for every kind of question and on every vendor; SQL a
// person wrote becomes the clicks that ask for the same rows, or says why it cannot.

import type { TimeBucket, VisualQuery } from "@/lib/stores/canvas-store";
import { buildSql, columnKindsOf } from "@/lib/explore-data/sql-builder";
import { readSql, type ReadContext, type SqlReading } from "@/lib/explore-data/sql-reader";
import type { SqlLiteralKind } from "@/lib/explore-data/sql-dialects";
import type { ColumnSchema, SchemaInfo } from "@/lib/explore-data/types";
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
      const made = (query.computed ?? []).map((c) => c.name);
      const named = [...query.groupBy, ...query.filters.map((f) => f.column), ...query.filters.map((f) => f.valueColumn), ...query.sort.map((s) => s.column),
        ...query.summarize.map((m) => m.field), ...query.summarize.map((m) => m.where?.column), ...(query.computed ?? []).map((c) => c.left), ...(query.computed ?? []).map((c) => c.right)]
        .filter((name): name is string => Boolean(name) && name !== "*" && !made.includes(name!) && !/^-?[\d.]+$/.test(name!)
          && !query.summarize.some((m) => name === "count" || name!.startsWith(`${m.field}_`)));
      const columns = columnsOf(Object.fromEntries([...new Set([...Object.keys(columnKinds), ...named])].filter((n) => !made.includes(n)).map((n) => [n, columnKinds[n] ?? "string"])));
      const kinds = new Map(columns.map((c) => [c.columnName, columnKinds[c.columnName] ?? "string"])) as ReadonlyMap<string, SqlLiteralKind>;
      for (const connectionType of VENDOR_KEYS) {
        const sql = buildSql(query, { connectionType, columnKinds: kinds, paramTypes, today });
        const schema = schemaOf(query.table, query.tableSchema ?? "main", columns);
        for (const before of [undefined, query]) {
          const reading = readSql(sql, { schema, connectionType, paramTypes, today, before });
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

describe("SYNC — SQL that clicks cannot say is not guessed at", () => {
  it("it says why, in words a person can use", () => {
    const refused: [string, RegExp][] = [
      ["SELECT o.channel, c.segment FROM shop.orders o JOIN shop.customers c ON c.id = o.customer_id", /several tables/],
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
