// What a widget asks the server, and what is written beside it for the published dashboard, which asks the very same
// (`lib/explore-data/widget-request.ts`): by clicks, by SQL and by a script, with the picks of the slicers on the canvas.

import { useCanvasStore, type DataSource, type ExploreSelection, type VisualQuery, type Widget, type WidgetType } from "@/lib/stores/canvas-store";
import { fetchConnections } from "@/lib/rb-api";
import { addSlicer, askOfCube, nameFieldsOf, NO_FIELDS } from "@/lib/explore-data/question-clicks";
import { chartDrawnWith } from "@/lib/explore-data/dsl-sync/chart-mapping";
import { problemOf } from "@/lib/explore-data/widget-settings";
import { factsOf, questionOf } from "@/lib/explore-data/widget-data";
import { asPublished, columnListedBy, howToRead, requestOf, withWritten } from "@/lib/explore-data/widget-request";
import { startPicksOf, startValuesOf } from "@/lib/explore-data/slicer-filters";
import type { ColumnSchema, SchemaInfo, TableSchema } from "@/lib/explore-data/types";

const column = (columnName: string, typeName: string): ColumnSchema => ({ columnName, typeName, isNullable: true });
const ORDERS: TableSchema = {
  tableName: "orders", tableType: "TABLE", primaryKeyColumns: ["order_id"],
  columns: [column("order_id", "BIGINT"), column("channel", "VARCHAR"), column("status", "VARCHAR"), column("total_amount", "DECIMAL(12,2)")],
};
const query: VisualQuery = { kind: "table", table: "orders", filters: [], summarize: [{ aggregation: "SUM", field: "total_amount" }], groupBy: ["channel"], sort: [] };
let made = 0;
const widget = (type: WidgetType, dataSource: DataSource | null, more: Partial<Widget> = {}): Widget =>
  ({ id: `w${++made}`, type, gridPosition: { x: 0, y: 0, w: 6, h: 4 }, dataSource, displayConfig: {}, columns: null, shape: null, ...more });
const byClicks = (more: Partial<VisualQuery> = {}): DataSource => ({ mode: "visual", visualQuery: { ...query, ...more } });
const canvas = (widgets: Widget[], exploreSelections: ExploreSelection[] = [], filterValues: Record<string, string> = {}) => ({
  connectionId: "sample", schema: { connectionId: "sample", info: { defaultSchema: "main", tables: [ORDERS], notes: null } as unknown as SchemaInfo },
  widgets, exploreSelections, filterValues, parametersConfig: { parameters: [] }, dashboardSettings: {},
});
const slicer = (field: string, dsl: object = {}) => widget("slicer", byClicks({ summarize: [], groupBy: [] }), { displayConfig: { dslConfig: { field, ...dsl } } });
const flat = (sql: string | undefined | null) => (sql ?? "").replace(/\s+/g, " ");

describe("REQUEST — the published dashboard asks what the canvas asks", () => {
  it("a question by clicks: its SQL is what is sent, what Finetune shows and what is published", () => {
    const chart = widget("chart", byClicks()), asked = requestOf(canvas([chart]), chart)!;
    expect(flat(asked.exec.sql)).toContain("GROUP BY");
    expect(asked.written.generatedSql).toBe(asked.exec.sql);
    expect(asPublished(canvas([chart]), chart).dataSource).toEqual(jasmine.objectContaining({ mode: "visual", generatedSql: asked.exec.sql }));
    expect(asked.written.rowsFields).withContext("the rows behind one bar").toEqual(["channel"]);
  });
  it("SQL of a person's own is sent as it stands, whatever stood there before", () => {
    const own = widget("value", { mode: "sql", sql: "SELECT 42 AS n", visualQuery: query, generatedSql: "SELECT 1" });
    const asked = requestOf(canvas([own]), own)!;
    expect([asked.exec.sql, asked.written.generatedSql]).toEqual(["SELECT 42 AS n", "SELECT 1"]);
  });
  it("a script runs again with each value of the filter bar, and an empty question asks nothing", () => {
    const own = widget("tabulator", { mode: "script", script: "[[a: 1]]" });
    const snapshot = (values: Record<string, string>) => requestOf(canvas([own], [], values), own)!.exec.filterSnapshot;
    expect(snapshot({ country: "DE" })).not.toBe(snapshot({ country: "US" }));
    for (const ds of [null, { mode: "sql" }, { mode: "script", script: " " }] as (DataSource | null)[]) expect(requestOf(canvas([]), widget("chart", ds))).toBeNull();
  });
  it("a sum that would count a number of a linked table again and again is not asked: it says why, and nothing of it is published", async () => {
    const way = [{ from: ["order_id"], table: "invoices", key: ["order_id"] }], total = { name: "invoice_total", column: "total", way };
    const wrong = widget("value", { ...byClicks({ linked: [total], summarize: [{ aggregation: "SUM", field: "invoice_total" }], groupBy: [] }), generatedSql: "SELECT 1" });
    const asked = requestOf(canvas([wrong]), wrong)!;
    await expectAsync(asked.send()).toBeRejectedWithError(/^The sum of “Order: total” would be wrong here\. Several rows of orders share one row of invoices/);
    expect(asPublished(canvas([wrong]), wrong).dataSource!.generatedSql).toBeUndefined();
    const right = widget("value", byClicks({ linked: [total], summarize: [{ aggregation: "MAX", field: "invoice_total" }], groupBy: [] }));
    expect(flat(requestOf(canvas([right]), right)!.written.generatedSql)).toContain("LEFT JOIN");
  });
  it("what is typed and has not run is not asked for", () => {
    const chart = widget("chart", byClicks()), half = { ...chart, dataSource: { ...chart.dataSource!, draft: { language: "sql" as const, text: "SELEC" } } };
    expect(requestOf(canvas([half]), half)!.exec).toEqual(requestOf(canvas([chart]), chart)!.exec);
  });
  it("the same words written twice are one data source: nothing is saved anew for a look", () => {
    const chart = asPublished(canvas([]), widget("chart", byClicks()));
    expect(withWritten(chart.dataSource!, requestOf(canvas([chart]), chart)!.written)).toBe(chart.dataSource!);
  });
  it("what followed from the clicks goes with them: a chart and a slicer that become a script settle down", () => {
    for (const before of [widget("chart", byClicks()), slicer("channel")]) {
      const { dataSource } = asPublished(canvas([before]), before);
      const own = { ...before, dataSource: { ...dataSource!, mode: "script" as const, script: "[[channel: 'north']]" } };
      const once = asPublished(canvas([own]), own);
      expect([once.dataSource!.rowsSql, once.dataSource!.slicerValuesSql]).withContext(before.type).toEqual([undefined, undefined]);
      expect(asPublished(canvas([once]), once).dataSource).withContext(before.type).toBe(once.dataSource);
    }
  });
});

describe("REQUEST — the server writes the SQL of a cube a moment after the click", () => {
  const { fetch } = globalThis, before = useCanvasStore.getState();
  const cube = (...dimensions: string[]): DataSource => ({ mode: "visual", generatedSql: dimensions.join(), visualQuery: { ...query, table: "", summarize: [], groupBy: [], kind: "cube", cubeId: "sales", cubeSelection: { ...NO_FIELDS, dimensions } } });
  const answers: (() => void)[] = [];
  const now = () => useCanvasStore.getState().widgets[0].dataSource!;
  const pick = (name: string) => askOfCube("cube", (q) => ({ ...q, cubeSelection: { ...q.cubeSelection!, dimensions: [...q.cubeSelection!.dimensions, name] } }));
  beforeEach(() => {
    answers.length = 0;
    globalThis.fetch = ((_url: string, init: { body: string }) => new Promise((resolve) => {
      const body = { sql: (JSON.parse(init.body) as { dimensions: string[] }).dimensions.join(), success: true };
      answers.push(() => resolve({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) }));
    })) as never;
    useCanvasStore.setState({ connectionId: "sample", widgets: [widget("tabulator", cube("Channel"), { id: "cube" })], queryResults: {} });
  });
  afterAll(() => { globalThis.fetch = fetch; useCanvasStore.setState(before, true); });

  it("two quick ticks are both in the question, whichever answer comes first", async () => {
    const both = [pick("Status"), pick("Country")];
    answers.reverse().forEach((answer) => answer());
    await Promise.all(both);
    expect(now()).toEqual(jasmine.objectContaining({ generatedSql: "Channel,Status,Country" }));
  });
  it("an answer to a question that was undone meanwhile changes nothing, and the next tick goes on from what is there", async () => {
    const late = pick("Status");
    useCanvasStore.setState({ widgets: [widget("tabulator", cube("Brand"), { id: "cube" })] });
    answers[0]();
    await late;
    expect(now().generatedSql).toBe("Brand");
    const next = pick("Country");
    answers[1]();
    await next;
    expect(now().generatedSql).toBe("Brand,Country");
  });
  it("a cube widget an agent wrote gets the names and the money of its cube without a click", async () => {
    const file = { currency: "EUR", dimensions: [{ name: "Channel", label: "Sales channel" }], measures: [{ name: "Revenue", label: "Revenue", format: "currency" }] };
    globalThis.fetch = (async (url: string) => ({ ok: true, json: async () => (url.includes("parse-dsl") ? file : { dslCode: "cube {}", cubeName: "sales" }) })) as never;
    const written = cube("Channel");
    written.visualQuery!.cubeSelection!.measures = ["Revenue"];
    useCanvasStore.setState({ widgets: [widget("tabulator", written, { id: "cube" })] });
    await nameFieldsOf("cube");
    expect(useCanvasStore.getState().widgets[0].displayConfig.columnSettings).toEqual({ Channel: { columnTitle: "Sales channel" }, Revenue: { format: "currency", currency: "EUR" } });
  });
});

describe("REQUEST — SQL that asks what clicks could ask is drawn as if clicks had asked it", () => {
  const { fetch } = globalThis, before = useCanvasStore.getState();
  const DATED: TableSchema = { ...ORDERS, columns: [...ORDERS.columns, column("order_ts", "TIMESTAMP")] };
  const settledWith = (type: WidgetType, dataSource: DataSource, data: Record<string, unknown>[], displayConfig: Widget["displayConfig"] = {}) => {
    const own = widget(type, dataSource, { displayConfig });
    useCanvasStore.setState({ connectionId: "sample", schema: { connectionId: "sample", info: { defaultSchema: "main", tables: [DATED], notes: null } as unknown as SchemaInfo }, widgets: [own], queryResults: {} });
    useCanvasStore.getState().setWidgetQueryResult(own.id, { data, totalRows: data.length } as never);
    return useCanvasStore.getState().widgets[0];
  };
  const connectionsAre = async (list: object[]) => { globalThis.fetch = (async () => ({ ok: true, json: async () => list })) as never; await fetchConnections(); };
  beforeAll(() => connectionsAre([{ connectionCode: "sample", dbserver: { type: "duckdb" } }]));
  afterAll(async () => { await connectionsAre([]); globalThis.fetch = fetch; useCanvasStore.setState(before, true); });

  it("quarters stay a time line, whatever their column is called: a trend goes on", () => {
    const asClicksDo = "strftime(order_ts, '%Y') || '-Q' || CAST(quarter(order_ts) AS VARCHAR)";
    const data = [{ order_ts: "2026-Q1", total_amount_sum: 5 }, { order_ts: "2026-Q2", total_amount_sum: 7 }];
    for (const [quarter, asks] of [[asClicksDo, "quarter"], ["YEAR(order_ts) || '-Q' || QUARTER(order_ts)", undefined], ["max(order_quarter(order_ts))", undefined]]) {
      const trend = settledWith("trend", { mode: "sql", sql: `SELECT ${quarter} AS order_ts, SUM(total_amount) AS total_amount_sum\nFROM orders\nWHERE status = 'completed'\nGROUP BY 1` }, data);
      expect(trend.asks?.groupByBuckets?.order_ts).withContext(quarter!).toEqual(asks as never);
      const facts = factsOf(trend, { data, totalRows: 2 } as never)!;
      expect([problemOf("trend", trend.displayConfig, facts), facts.buckets.order_ts]).withContext(quarter!).toEqual([null, "quarter"]);
    }
  });
  it("the days of a week keep their names, and a chart grouped by clicks has them", () => {
    const sql = "SELECT CAST(dayofweek(order_ts) AS INTEGER) AS order_ts, SUM(total_amount) AS total_amount_sum FROM orders GROUP BY 1";
    const rows = [{ order_ts: 1, total_amount_sum: 5 }, { order_ts: 2, total_amount_sum: 7 }];
    const clicks = byClicks({ groupBy: ["order_ts"], groupByBuckets: { order_ts: "day-of-week" } });
    for (const dataSource of [{ mode: "sql" as const, sql }, clicks]) {
      const chart = settledWith("chart", dataSource, rows);
      expect(chartDrawnWith(chart.displayConfig, questionOf(chart))).withContext(dataSource.mode).toEqual(jasmine.objectContaining({
        labelField: "order_ts", columnFormats: { order_ts: { dateUnit: "day-of-week" } },
      }));
      expect(chart.displayConfig.widgetTitle).withContext(dataSource.mode).toBe("Total amount by day of the week");
    }
  });
  it("SQL that does more is known by its rows alone, and a click takes over from it", () => {
    const joined = settledWith("tabulator", { mode: "sql", sql: "SELECT o.channel, 1 AS n FROM orders o JOIN orders p ON p.channel = o.channel" }, [{ channel: "web", n: 1 }]);
    expect(joined.asks).toBeUndefined();
    const listed = settledWith("tabulator", { mode: "sql", sql: "SELECT channel FROM orders" }, [{ channel: "web" }]);
    expect(listed.asks?.columns).toEqual(["channel"]);
    useCanvasStore.getState().updateWidgetDataSource(listed.id, byClicks());
    expect(questionOf(useCanvasStore.getState().widgets[0])?.groupBy).toEqual(["channel"]);
  });
});

describe("REQUEST — slicers", () => {
  const picked = (field: string, value: string): ExploreSelection => ({ field, value });

  it("a pick filters the question before it sums, on the canvas and published, and is not in the SQL a person reads", () => {
    const pick = slicer("status"), total = widget("value", byClicks({ groupBy: [] })), all = canvas([pick, total], [picked("status", "completed")]);
    const { exec, written } = requestOf(all, total)!;
    expect(flat(exec.sql)).toMatch(/WHERE .*"status"/);
    expect(written.slicerSql).toBe(exec.sql);
    expect(flat(written.generatedSql)).not.toContain("WHERE");
  });
  it("a pick on a linked table narrows the question and the rows behind a click by a join; the SQL a person reads has none", () => {
    const CUSTOMERS: TableSchema = { tableName: "customers", tableType: "TABLE", primaryKeyColumns: ["customer_id"], columns: [column("customer_id", "BIGINT"), column("country", "VARCHAR"), column("since", "TIMESTAMP")] };
    const orders = { ...ORDERS, columns: [...ORDERS.columns, column("customer_id", "BIGINT")] };
    const on = (field: string, value: string, one = widget("chart", byClicks())) => {
      const pick = widget("slicer", { mode: "visual", visualQuery: { ...query, table: "customers", summarize: [], groupBy: [] } }, { displayConfig: { dslConfig: { field } } });
      const all = { ...canvas([pick, one], [picked(field, value)]), schema: { connectionId: "sample", info: { defaultSchema: "main", tables: [orders, CUSTOMERS], notes: null } as unknown as SchemaInfo } };
      return requestOf(all, one)!;
    };
    const { exec, written } = on("country", "Germany");
    expect(flat(exec.sql)).toMatch(/LEFT JOIN "?customers"? .* WHERE .*country.* IN \(\$\{__slicer_country\}\)/);
    expect(written.slicerSql).toBe(exec.sql);
    expect(flat(written.generatedSql)).not.toMatch(/JOIN|WHERE/);
    expect(flat(written.rowsSql)).toMatch(/LEFT JOIN .* WHERE .*__slicer_country.*__drill_channel/);
    expect(flat(on("since", "2026-01-31").exec.sql)).withContext("a moment is compared by its day").toMatch(/WHERE date\(.*"customer"\."since".*\) IN \(\$\{__slicer_since\}\)/);
    expect(on("country", "France").exec.filterSnapshot).withContext("another pick asks again").not.toBe(exec.filterSnapshot);
    // A list of rows is the table's own columns still, each one once.
    const rows = flat(on("country", "Germany", widget("tabulator", byClicks({ summarize: [], groupBy: [] }))).exec.sql);
    expect(rows.slice(0, rows.indexOf(" FROM "))).not.toContain("country");
    // Taken off in the widget, nothing of it is left.
    const free = on("country", "Germany", widget("chart", byClicks({ slicedBy: { country: null } })));
    expect([free.exec.sql, free.written.slicerSql]).toEqual([written.generatedSql!, undefined]);
  });
  it("SQL of a person's own is filtered around, when its answer has the column", () => {
    const pick = slicer("channel"), sql = "SELECT channel, 1 AS n FROM orders";
    const own = widget("tabulator", { mode: "sql", sql }, { columns: [column("channel", "VARCHAR"), column("n", "INTEGER")] });
    const other = widget("tabulator", { mode: "sql", sql: "SELECT 1 AS n FROM orders" }, { columns: [column("n", "INTEGER")] });
    const all = canvas([pick, own, other], [picked("channel", "web")]);
    // Once its tables are written down beside it, which its first run does.
    const sent = (w: Widget) => requestOf(all, asPublished(all, w))!.exec.sql;
    expect(sent(own)).toContain(sql);
    expect(sent(own)).not.toBe(sql);
    expect(sent(other)).toBe("SELECT 1 AS n FROM orders");
  });
  it("a slicer lists the values of its column; beside another one the page can tell which of them are left", () => {
    const one = slicer("channel"), two = slicer("status"), all = canvas([one, two], [picked("status", "completed")]);
    const { exec, written } = requestOf(all, one)!;
    expect(flat(exec.sql)).withContext("every value stays in sight").not.toContain("__slicer_status");
    expect(flat(written.slicerValuesSql)).toContain("__slicer_status");
    expect(columnListedBy(all, one, exec.sql!)).withContext("its own words are read back").toBe("channel");
    expect(columnListedBy(all, one, "SELECT DISTINCT channel FROM orders")).toBeNull();
    expect(howToRead(all, one).listsValues).toBeTrue();
  });
  it("one that starts with a value opens with it picked; where one value at a time is allowed, with one", () => {
    const start = slicer("channel", { defaultValue: ["web"] });
    expect(startValuesOf(start)).toEqual(["web"]);
    expect(startPicksOf([start, slicer("status")])).toEqual([picked("channel", "web")]);
    expect(startValuesOf(slicer("channel", { defaultValue: ["web", "app"], control: "select" }))).toEqual(["web"]);
  });
  it("a new one starts with the table most of the widgets read, and with none where nothing is read yet", () => {
    const before = useCanvasStore.getState(), info = { defaultSchema: "main", tables: [ORDERS, { ...ORDERS, tableName: "visits" }], notes: null } as unknown as SchemaInfo;
    const starts = (...read: string[]) => {
      const widgets = read.map((name, i) => widget("chart", { mode: "sql", sql: `SELECT COUNT(*) AS n FROM ${name}` }, { id: `w${i}` }));
      useCanvasStore.setState({ connectionId: "sample", schema: { connectionId: "sample", info }, widgets, queryResults: {} });
      addSlicer();
      const made = useCanvasStore.getState().widgets[read.length];
      return [made.type, made.dataSource?.visualQuery?.table];
    };
    expect(starts("visits", ORDERS.tableName, "visits")).toEqual(["slicer", "visits"]);
    expect(starts()).toEqual(["slicer", undefined]);
    useCanvasStore.setState(before, true);
  });
});
