// What a widget says while it has nothing to draw, and what a person can do about it: no answer, no rows, a column that is gone, a text or a
// web page nobody filled in yet. With what keeps such a canvas from being published, and which half of the panel is open.

import { useCanvasStore, type DataSource, type VisualQuery, type Widget, type WidgetType } from "@/lib/stores/canvas-store";
import { whatKeepsFromPublishing } from "@/lib/explore-data/publish-check";
import { goneOf } from "@/lib/explore-data/question-clicks";
import { isUnanswered, whatIsWrong } from "@/lib/explore-data/question-error";
import { goneFrom, saysGone, withoutGone } from "@/lib/explore-data/question-steps";
import { withMark, type Mark } from "@/lib/explore-data/text-format";
import type { ColumnSchema, SchemaInfo, TableSchema } from "@/lib/explore-data/types";
import { isShutOut, readAddress, siteOf } from "@/lib/explore-data/web-address";
import { narrowedBy } from "@/lib/explore-data/widget-request";
import { answer } from "./helpers/data-of";

const column = (columnName: string, typeName: string): ColumnSchema => ({ columnName, typeName, isNullable: true });
const ORDERS: TableSchema = {
  tableName: "orders", tableType: "TABLE", primaryKeyColumns: ["order_id"],
  columns: [column("order_id", "BIGINT"), column("channel", "VARCHAR"), column("status", "VARCHAR"), column("total_amount", "DECIMAL(12,2)")],
};
const query: VisualQuery = { kind: "table", table: "orders", filters: [], summarize: [{ aggregation: "SUM", field: "total_amount" }], groupBy: ["channel"], sort: [] };
const asks = (more: Partial<VisualQuery> = {}): DataSource => ({ mode: "visual", visualQuery: { ...query, ...more } });
let made = 0;
const widget = (type: WidgetType, dataSource: DataSource | null, displayConfig: Widget["displayConfig"] = {}): Widget =>
  ({ id: `n${++made}`, type, gridPosition: { x: 0, y: 0, w: 6, h: 4 }, dataSource, displayConfig, columns: null, shape: null });
const canvas = (widgets: Widget[], more: { exploreSelections?: []; filterValues?: Record<string, string> } = {}) => ({
  connectionId: "sample", schema: { connectionId: "sample", info: { defaultSchema: "main", tables: [ORDERS], notes: null } as unknown as SchemaInfo },
  widgets, exploreSelections: [], filterValues: {}, parametersConfig: { parameters: [] }, dashboardSettings: {}, ...more,
});

describe("GONE — a column that was renamed or dropped after the question was asked", () => {
  const asked: VisualQuery = {
    ...query, columns: ["order_id", "region"], groupBy: ["channel", "region"], sort: [{ column: "total_amount_sum", direction: "DESC" }],
    filters: [{ column: "Status", operator: "equals", value: "completed" }, { column: "region", operator: "is_not_null", value: "" }],
    summarize: [{ aggregation: "SUM", field: "total_amount" }, { aggregation: "SUM", field: "net" }, { aggregation: "COUNT", field: "*" }],
    computed: [{ name: "net", left: "total_amount", operator: "-", right: "discount" }, { name: "with_tax", left: "total_amount", operator: "*", right: "1.2" }],
  };
  it("every place that names it is found, a sum, a count of rows and a column worked out are not taken for one", () => {
    expect(goneFrom(asked, ORDERS.columns).sort()).toEqual(["discount", "region"]);
    expect(goneFrom(query, ORDERS.columns)).toEqual([]);
    expect(goneFrom({ ...query, summarize: [], groupBy: [], sort: [{ column: "region", direction: "ASC" }] }, ORDERS.columns)).withContext("the order of a list").toEqual(["region"]);
  });
  it("one click takes it out, with what was worked out from it, and the rest of the question stays", () => {
    const left = withoutGone(asked, ["discount", "region"]);
    expect(goneFrom(left, ORDERS.columns)).toEqual([]);
    expect([left.columns, left.groupBy, left.filters.map((f) => f.column), left.computed?.map((c) => c.name)]).toEqual([["order_id"], ["channel"], ["Status"], ["with_tax"]]);
    expect(left.summarize.map((m) => m.field)).toEqual(["total_amount", "*"]);
    expect(withoutGone({ ...query, columns: ["region"] }, ["region"]).columns).withContext("no column left is all columns, not none").toBeUndefined();
  });
  it("it is said by name, and a table that is gone is not blamed on its columns", () => {
    expect(saysGone({ table: "orders", columns: ["region"] })).toBe("The table “orders” has no column “region” any more.");
    expect(saysGone({ table: "orders", columns: ["a", "b", "c"] })).toBe("The table “orders” has no columns “a”, “b” and “c” any more.");
    expect(goneOf(canvas([]), widget("chart", asks({ table: "sales" })))).toEqual({ table: "sales", columns: [], canGo: false });
    expect(saysGone({ table: "sales", columns: [] })).toBe("There is no table “sales” any more.");
  });
  it("without its one column a slicer has nothing left, and SQL of a person's own is the database's to judge", () => {
    expect(goneOf(canvas([]), widget("slicer", asks({ summarize: [], groupBy: [] }), { dslConfig: { field: "region" } }))).toEqual({ table: "orders", columns: ["region"], canGo: false });
    expect(goneOf(canvas([]), widget("chart", { mode: "sql", sql: "SELECT region FROM orders" }))).toBeNull();
    expect(goneOf({ ...canvas([]), schema: null }, widget("chart", asks({ groupBy: ["region"] })))).withContext("the tables are not read yet").toBeNull();
  });
});

describe("NO ROWS, NO ANSWER — why there is nothing", () => {
  it("what is picked in the filters comes before the conditions of the question", () => {
    const some = widget("tabulator", asks({ filters: [{ column: "status", operator: "equals", value: "lost" }] }));
    const picked = widget("tabulator", asks({ filters: [{ column: "status", operator: "equals", value: "${state}" }] }));
    expect([narrowedBy(canvas([some]), some), narrowedBy(canvas([widget("tabulator", asks())]), widget("tabulator", asks()))]).toEqual(["conditions", null]);
    expect([narrowedBy(canvas([picked], { filterValues: { state: "lost" } }), picked), narrowedBy(canvas([picked], { filterValues: { state: "" } }), picked)]).toEqual(["picks", "conditions"]);
    const own = widget("tabulator", { mode: "sql", sql: "SELECT * FROM orders WHERE 1 = 0" });
    expect([narrowedBy(canvas([own]), own), narrowedBy(canvas([]), widget("chart", null))]).toEqual(["conditions", null]);
  });
  it("a database that does not answer is not a mistake in the question", () => {
    const says = (error: string) => whatIsWrong(error, { language: "sql", text: "SELECT 1" }, []);
    for (const error of ["Connection refused", "Communications link failure", "HikariPool-1 - Connection timed out", "Failed to obtain JDBC Connection"]) {
      expect(says(error)).withContext(error).toMatch(/^The database did not answer\. Is it running\? It says: /);
    }
    expect(says("Failed to fetch")).toBe("DataPallas did not answer. Is it running, and are you still connected to it?");
    expect(says("Binder Error: column connection_id not found")).toBe("Binder Error: column connection_id not found");
    expect([says("Connection refused"), says("Failed to fetch"), says("Binder Error: no column x")].map(isUnanswered)).toEqual([true, true, false]);
  });
});

describe("ADDRESS — a web page the way people have it at hand", () => {
  const read = (text: string) => { const r = readAddress(text); return r.is === "value" ? r.value : `? ${r.why}`; };
  it("as the browser shows it, as it was copied, and as a site hands it out", () => {
    expect([read(" https://example.com/a?b=1#c "), read("example.com/a"), read("//example.com"), read("localhost:3000/x"), read("")])
      .toEqual(["https://example.com/a?b=1#c", "https://example.com/a", "https://example.com/", "http://localhost:3000/x", ""]);
    expect(read('<iframe width="560" src="https://maps.example.com/embed?pb=1&amp;hl=en" allowfullscreen></iframe>')).toBe("https://maps.example.com/embed?pb=1&hl=en");
  });
  it("what no browser opens, or what would run in the dashboard, is not taken", () => {
    expect([read("hello"), read("two words.com"), read("<p>no page</p>")].every((r) => r.startsWith("? "))).toBeTrue();
    for (const text of ["javascript:alert(1)", "data:text/html,x", "file:///etc/hosts", '<iframe src="javascript:alert(1)"></iframe>']) expect(read(text)).withContext(text).toContain("An address starts with https://");
  });
  it("a page that is not secure stays blank in a dashboard that is, one on this computer does not", () => {
    expect([isShutOut("http://example.com/", "https:"), isShutOut("http://localhost:3000/", "https:"), isShutOut("http://example.com/", "http:"), isShutOut("https://example.com/", "https:")]).toEqual([true, false, false, false]);
    expect([siteOf("https://example.com:8080/a"), siteOf("")]).toEqual(["example.com:8080", ""]);
  });
});

describe("TEXT — a button writes the signs, and clicked again takes them back", () => {
  /** The text with what is marked in [brackets]. */
  const click = (shown: string, mark: Mark, times = 1): string => {
    let now = { text: shown.replace(/[[\]]/g, ""), from: shown.indexOf("["), to: shown.indexOf("]") - 1 };
    for (let i = 0; i < times; i++) now = withMark(now, mark);
    return `${now.text.slice(0, now.from)}[${now.text.slice(now.from, now.to)}]${now.text.slice(now.to)}`;
  };
  it("words", () => {
    expect([click("all [orders] here", "bold"), click("all [orders] here", "italic"), click("[]", "bold")]).toEqual(["all **[orders]** here", "all *[orders]* here", "**[bold]**"]);
    expect([click("all [orders] here", "bold", 2), click("all [orders] here", "italic", 2)]).toEqual(["all [orders] here", "all [orders] here"]);
    expect(click("**[orders]**", "italic")).withContext("both").toBe("***[orders]***");
  });
  it("lines", () => {
    expect([click("Sales[]\nof the year", "heading"), click("Sales[]", "heading", 2)]).toEqual(["# Sales[]\nof the year", "Sales[]"]);
    expect([click("[web\nshops]", "list"), click("[web\nshops]", "list", 2)]).toEqual(["[- web\n- shops]", "[web\nshops]"]);
    expect(click("- web[]", "heading")).withContext("one or the other").toBe("# web[]");
    expect([click("[web\n\nshops]", "list"), click("[web\n\nshops]", "list", 2)]).withContext("an empty line stays one").toEqual(["[- web\n\n- shops]", "[web\n\nshops]"]);
  });
  it("a link waits for its address", () => {
    const { text, from, to } = withMark({ text: "see our site", from: 8, to: 12 }, "link");
    expect([text, text.slice(from, to)]).toEqual(["see our [site](https://)", "https://"]);
  });
});

describe("PUBLISH, PANEL — what a person is asked to finish, and where", () => {
  const before = useCanvasStore.getState();
  afterEach(() => useCanvasStore.setState(before, true));
  const load = (widgets: Widget[], results: ReturnType<typeof useCanvasStore.getState>["queryResults"] = {}) =>
    useCanvasStore.setState({ ...before, ...canvas(widgets), queryResults: results } as typeof before, true);
  const loaded = (result: ReturnType<typeof answer> | null, error: string | null = null) => ({ result, loading: false, error });

  it("an empty text, a page without address and a widget without data keep a dashboard from its readers", async () => {
    const stopOf = async (w: Widget) => { load([w]); const stop = await whatKeepsFromPublishing(); return stop && [stop.at, stop.says]; };
    expect(await stopOf(widget("text", null, { textContent: " " }))).toEqual(["display", "A text block is still empty. Write its text, or delete it."]);
    expect(await stopOf(widget("iframe", null))).toEqual(["display", "The web page has no address yet. Give it one, or delete it."]);
    expect(await stopOf(widget("tabulator", null))).toEqual(["data", "The table has no data yet. Pick its data, or delete it."]);
    expect(await stopOf(widget("slicer", null))).toEqual(["data", "A slicer lists no column yet. Pick one, or delete it."]);
    expect(await stopOf(widget("chart", { mode: "visual", visualQuery: { ...query, table: "", kind: "cube", cubeId: "sales" } }, { widgetTitle: "Sales" }))).toEqual(["data", '"Sales" has no data yet. Pick its data, or delete it.']);
  });
  it("what works is published: a line, a written text, a widget without a row today, and fields a reader picks", async () => {
    const table = widget("tabulator", asks());
    const fields = widget("tabulator", { mode: "visual", visualQuery: { ...query, table: "", kind: "cube", cubeId: "sales", showInDashboard: true } });
    load([widget("divider", null), widget("text", null, { textContent: "# Sales" }), widget("iframe", null, { iframeUrl: "https://example.com/" }), table, fields], { [table.id]: loaded(answer([])) });
    expect(await whatKeepsFromPublishing()).toBeNull();
  });
  it("a question that fails is named with its first line, at its question", async () => {
    const chart = widget("chart", { mode: "sql", sql: "SELECT x" });
    load([chart], { [chart.id]: loaded(null, "Binder Error: no column x\nLINE 1: SELECT x") });
    expect(await whatKeepsFromPublishing()).toEqual({ widgetId: chart.id, at: "sql", says: "The SQL of the chart does not work: Binder Error: no column x" });
  });
  it("a widget without data opens where its data is picked; the half a person chose stays until then", () => {
    const [empty, drawn, text] = [widget("chart", null), { ...widget("chart", asks()), columns: [] as ColumnSchema[] } as unknown as Widget, widget("text", null)];
    load([empty, drawn, text]);
    const canvasNow = () => useCanvasStore.getState();
    const now = () => { const { isPanelOpen, panelTab } = canvasNow(); return isPanelOpen ? panelTab : "closed"; };
    canvasNow().selectWidget(drawn.id); canvasNow().openPanel("display");
    canvasNow().selectWidget(empty.id); expect(now()).toBe("data");
    canvasNow().openPanel("display"); canvasNow().closePanel(); canvasNow().selectWidget(empty.id);
    expect(now()).withContext("a press on the same widget does not open what was closed").toBe("closed");
    canvasNow().selectWidget(drawn.id); expect(now()).toBe("display");
    canvasNow().openSide(drawn.id, "sql"); expect(now()).toBe("data");
    canvasNow().openColumnSettings(drawn.id, "channel"); expect(now()).toBe("display");
    canvasNow().addWidget("chart"); expect(now()).withContext("a widget just added").toBe("data");
    canvasNow().selectWidget(null); expect(now()).toBe("closed");
  });
});
