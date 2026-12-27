// "Your own HTML": the lines it starts with (`lib/explore-data/html-start.ts`), and what becomes of a text while somebody writes it
// (`lib/explore-data/own-html.ts`): asked for after a pause, an older answer never in the place of a newer one, a mistake with its line, and
// the last good drawing while it is still true. That Freemarker reads what stands here is proved on the server (`WidgetHtmlTest`); here a
// server answers when it is told to.
import * as fs from "fs";
import * as path from "path";
import type { ColumnSchema, TableSchema } from "@/lib/explore-data/types";
import { useCanvasStore, type Widget } from "@/lib/stores/canvas-store";
import { columnOfRow, isSameStart, startHtml } from "@/lib/explore-data/html-start";
import { fillHtml, frameSaid, problemIn, whatIsWrongInHtml } from "@/lib/explore-data/own-html";
import { buildAiPrompt, buildDslAiPrompt, fetchDslExample, type OwnHtmlNow } from "@/lib/explore-data/ai-prompt-builder";
import { whatKeepsFromPublishing } from "@/lib/explore-data/publish-check";
import { answer, asked, bySql, opened, rowsFor } from "./helpers/data-of";

const column = (columnName: string, typeName: string): ColumnSchema => ({ columnName, typeName, isNullable: true });
const ORDERS: TableSchema = {
  tableName: "orders", tableType: "TABLE", primaryKeyColumns: ["order_id"],
  columns: [column("order_id", "BIGINT"), column("channel", "VARCHAR"), column("total_amount", "DECIMAL(12,2)"), column("discount", "DECIMAL(12,2)")],
};
/** What stands in the one line of the list. */
const lineOf = (html: string) => /<li>(.*)<\/li>/.exec(html)![1];

describe("OWN HTML — the lines it starts with", () => {
  const byChannel = (rows: Record<string, unknown>[]) => asked(ORDERS, { groupBy: ["channel"], summarize: [{ aggregation: "SUM", field: "total_amount" }] }, answer(rows));

  it("a list of the rows: the name, and the number as the other widgets write it", () => {
    expect(startHtml(byChannel([{ channel: "web", total_amount_sum: 12.5 }, { channel: null, total_amount_sum: null }]), ["channel"]))
      .toBe('<ul>\n  <#list rows as r>\n    <li>${r.channel}: ${r.total_amount_sum?string["#,##0.00"]}</li>\n  </#list>\n</ul>');
  });

  it("two numbers, and one alone, are named; more than two names or numbers are left to the person", () => {
    const line = (row: Record<string, unknown>, names: string[]) => lineOf(startHtml(bySql(answer([row, row])), names));
    expect(line({ region: "N", kind: "a", team: "x", orders: 1200, revenue: 5.5, margin: 0.25 }, ["region", "kind", "team"]))
      .toBe('${r.region}, ${r.kind}: Orders ${r.orders?string["#,##0.##"]}, Revenue ${r.revenue?string["#,##0.00"]}');
    expect(line({ margin_pct: 0.25 }, [])).toBe('Margin % ${r.margin_pct?string["0.#%"]}');
    expect(line({ region: "N", kind: "a" }, ["region", "kind"])).toBe("${r.region}, ${r.kind}");
    expect([line({ year: 2026, revenue: 5.5 }, ["year"]), line({ order_id: 10248, revenue: 5.5 }, ["order_id"])].map((one) => one.split(":")[0])).withContext("no amounts").toEqual(["${r.year}", "${r.order_id}"]);
    expect(line({ note: "x" }, [])).withContext("nothing names a row, nothing is a number").toBe("${r.note}");
  });

  it("the rows of a table have one number, which nobody chose yet", () => {
    expect(lineOf(startHtml(opened(ORDERS, rowsFor(ORDERS, 3)), ["channel"]))).toBe('${r.channel}: ${r.total_amount?string["#,##0.00"]}');
  });

  it("a number the database sends as text takes no format: the text would be a mistake", () => {
    const text = byChannel([{ channel: "web", total_amount_sum: "12.5" }]);
    expect(lineOf(startHtml(text, ["channel"]))).toBe("${r.channel}: ${r.total_amount_sum}");
  });

  it("a column is written so that it is found, whatever it is called, and a title is text", () => {
    expect(["total", "Ship city", 'a"b\\c', "${x}", "2nd"].map(columnOfRow)).toEqual(["r.total", 'r["Ship city"]', 'r["a\\"b\\\\c"]', 'r["$\\{x}"]', 'r["2nd"]']);
    expect(lineOf(startHtml(bySql(answer([{ "<b>${x}": 5 }])), []))).toMatch(/^&lt;b&gt;\$&#123;x\} \$\{r\["/i);
  });

  it("without a row nobody knows how its numbers are written: that is no other start", () => {
    const [full, empty] = [byChannel([{ channel: "web", total_amount_sum: 12.5 }]), byChannel([])].map((facts) => startHtml(facts, ["channel"]));
    expect([full === empty, isSameStart(full, empty), isSameStart(full, startHtml(byChannel([{ channel: "web", total_amount_sum: 1 }]), [])), isSameStart(undefined, empty)]).toEqual([false, true, false, false]);
    expect(isSameStart('${r.a?string["0.#"]}%', "${r.a}")).toBeTrue();
  });
});

describe("OWN HTML — the prompt for an AI", () => {
  const { fetch } = globalThis, PROMPTS = path.join(__dirname, "../../../../bkend/server/src/main/java/com/flowkraft/ai/prompts");
  /** The prompts as the server has them: the texts of its Java sources, but for what several of them share. */
  beforeAll(() => {
    globalThis.fetch = (async (url: string) => {
      const id = String(url).split("/").pop(), sources = fs.readdirSync(PROMPTS).map((file) => fs.readFileSync(path.join(PROMPTS, file), "utf8"));
      const source = sources.find((text) => text.includes(`            "${id}",`))!;
      return { ok: true, json: async () => ({ promptText: [...source.matchAll(/"""\n([\s\S]*?)"""/g)].map(([, text]) => text).join("") }) };
    }) as never;
  });
  afterAll(() => { globalThis.fetch = fetch; });

  const ROWS = [1, 2, 3, 4, 5, 6].map((n) => ({ channel: `channel ${n}`, total_amount: n }));
  const SCHEMA = { tables: [ORDERS, { ...ORDERS, tableName: "customers", columns: [column("full_name", "VARCHAR")] }] };
  const FILTERS = [{ id: "country", type: "string", label: "Country", control: "multiselect" }, { id: "day", type: "date" }];
  const promptFor = (now: Partial<OwnHtmlNow>, tableNames: string[] = []) => buildAiPrompt({
    mode: "html", kind: "table", requirement: "a bar for each channel, $& and $1", connectionType: "duckdb", schema: SCHEMA as never, tableNames,
    ownHtml: { columns: [], rows: [], filters: FILTERS, html: "", mistake: "", ...now },
  });

  it("a widget with data: its columns, five rows, the filters, the HTML so far and what is wrong with it", async () => {
    const html = "<p>${rows?size} for $5, $& and $'</p>";
    const prompt = await promptFor({ columns: ORDERS.columns.slice(1, 3), rows: ROWS, params: { country: ["France"], day: null }, html, mistake: "Line 1: This is wrong: $`." });
    for (const said of ["channel (VARCHAR), total_amount (DECIMAL(12,2))", "It has 6 rows now", '"channel": "channel 5"', "a bar for each channel, $& and $1", html, "\nWhat does not work in it: Line 1: This is wrong: $`.\n", "The widget has its data"]) expect(prompt).toContain(said);
    expect(JSON.parse(/# The filters of the dashboard\n\n([\s\S]*?)\n\n#/.exec(prompt)![1])).toEqual([
      { name: "country", label: "Country", type: "string", severalValues: true, valueNow: ["France"] }, { name: "day", type: "date", valueNow: null },
    ]);
    for (const notSaid of ["channel 6", "[INSERT", "[DATABASE_VENDOR]", "WIDGET_WITH", "The widget has no data yet", "Run Query"]) expect(prompt).not.toContain(notSaid);
  });

  it("one without data: the picked tables and their database, and both answers with their places; no table picked is said", async () => {
    const prompt = await promptFor({ filters: [] }, ["customers"]);
    for (const said of ["The widget has no data yet", "Database vendor: DuckDB", '"tableName": "customers"', '"full_name"', "The dashboard has no filters.", "NO HTML YET", "Data tab", "Run Query", "Display tab"]) expect(prompt).toContain(said);
    for (const notSaid of ["order_id", "[INSERT", "[DATABASE_VENDOR]", "WIDGET_WITH", "The widget has its data", "INFORMATION_NOT_AVAILABLE"]) expect(prompt).not.toContain(notSaid);
    expect(await promptFor({})).toContain("No table was picked. Ask for the tables");
  });

  it("Show Example shows the one that stands in the prompt", async () => {
    const example = await fetchDslExample("html");
    expect([example.includes("<#list rows as r>"), example.includes("<script>"), (await promptFor({})).includes(example)]).toEqual([true, true, true]);
  });

  it("the prompts for settings as code get the wish as well, and nothing in them is left to fill", async () => {
    for (const componentType of ["tabulator", "chart", "pivot", "slicer", "filter-bar"]) {
      const prompt = await buildDslAiPrompt({ componentType, requirement: "in red, for $& only", columns: ORDERS.columns, sampleData: ROWS, currentDsl: "a '$1'" });
      expect(prompt).withContext(componentType).toContain("<REQUIREMENT>\nin red, for $& only\n</REQUIREMENT>");
      expect(prompt).withContext(componentType).not.toContain("[INSERT");
    }
  });
});

describe("OWN HTML — while somebody writes", () => {
  const { fetch } = globalThis, before = useCanvasStore.getState();
  interface Asked { html: string; data: unknown[]; params: Record<string, string>; parameters: unknown[]; isGone: boolean; says(status: number, body: object): Promise<void> }
  let calls: Asked[] = [];
  /** What is on its way inside the browser arrives; no time goes by. */
  const now = () => new Promise<void>((done) => setImmediate(done));

  beforeEach(() => {
    calls = [];
    jasmine.clock().install();
    globalThis.fetch = ((url: string, { body, signal }: { body: string; signal?: AbortSignal }) => new Promise((resolve, reject) => {
      if (!String(url).endsWith("/queries/render-html")) return reject(new Error(url));
      const call: Asked = {
        ...JSON.parse(body), isGone: false,
        says: (status, answer) => { resolve({ ok: status === 200, status, json: async () => answer, text: async () => JSON.stringify(answer) }); return now(); },
      };
      signal?.addEventListener("abort", () => { call.isGone = true; });
      calls.push(call);
    })) as unknown as typeof globalThis.fetch;
  });
  afterEach(() => {
    useCanvasStore.setState({ widgets: [] }); fillHtml("w"); // nothing of it is on its way into the next test
    jasmine.clock().uninstall(); globalThis.fetch = fetch; useCanvasStore.setState(before, true);
  });

  const store = useCanvasStore.getState, drawing = () => store().htmlDrawings.w;
  const ROWS = [{ channel: "web", total: 12 }];
  const load = (html: string, more: Partial<Widget> = {}, rows: Record<string, unknown>[] = ROWS) => {
    const widget = { id: "w", type: "html", gridPosition: { x: 0, y: 0, w: 6, h: 4 }, dataSource: { mode: "sql", sql: "SELECT 1" }, displayConfig: { html }, columns: null, shape: null, ...more } as Widget;
    useCanvasStore.setState({ connectionId: "sample", widgets: [widget], filterValues: { from: "2026-01-01" }, htmlDrawings: {}, parametersConfig: { parameters: [{ id: "from", type: "Date", control: "date", label: "From" }] } as never });
    store().setWidgetQueryResult("w", answer(rows));
    fillHtml("w");
  };
  /** Types a text; the widget asks again, as it does after every change. */
  const type = (html: string) => { useCanvasStore.setState({ widgets: store().widgets.map((w) => ({ ...w, displayConfig: { ...w.displayConfig, html } })) }); fillHtml("w"); };
  const fine = (text: string) => ({ renderedHtml: text, params: { from: 1 } });
  const drawn = () => drawing()?.filled?.text;

  it("the first time it asks at once, with the rows and the filters; then after a pause in the typing, and once", async () => {
    load("a");
    expect(calls.map(({ html, data, params, parameters }) => ({ html, data, params, parameters })))
      .toEqual([{ html: "a", data: ROWS, params: { from: "2026-01-01" }, parameters: [{ id: "from", type: "Date", control: "date" }] }]);
    await calls[0].says(200, fine("A"));
    expect([drawn(), drawing()!.filled!.params, drawing()!.isAsking]).toEqual(["A", { from: 1 }, false]);
    type("a b"); jasmine.clock().tick(300); type("a b c"); jasmine.clock().tick(300);
    expect([calls.length, drawn()]).withContext("what stood there stays").toEqual([1, "A"]);
    jasmine.clock().tick(100);
    expect(calls.map((c) => c.html)).toEqual(["a", "a b c"]);
    fillHtml("w"); jasmine.clock().tick(1000);
    expect(calls.length).withContext("the same is asked once").toBe(2);
  });

  it("an older answer never takes the place of a newer one, whether it is fine or not", async () => {
    load("a"); type("b"); jasmine.clock().tick(400); type("c"); jasmine.clock().tick(400);
    expect(calls.map((c) => [c.html, c.isGone])).toEqual([["a", true], ["b", true], ["c", false]]);
    await calls[2].says(200, fine("C"));
    await calls[0].says(200, fine("A"));
    await calls[1].says(400, { message: "Line 1: b is wrong" });
    expect([drawn(), problemIn(drawing())]).toEqual(["C", null]);
  });

  it("a mistake is said with its line, and the last good drawing stays while it shows these rows and filters", async () => {
    load("a"); await calls[0].says(200, fine("A"));
    type("a ${"); jasmine.clock().tick(400); await calls[1].says(400, { message: "Line 3: The ${ of this line is never closed.\nIt needs a }." });
    expect([drawn(), problemIn(drawing())]).toEqual(["A", { line: 3, word: "", message: "The ${ of this line is never closed.\nIt needs a }." }]);
    useCanvasStore.setState({ filterValues: { from: "2026-02-01" } }); fillHtml("w");
    expect([calls.length, drawn()]).withContext("other values are asked for at once").toEqual([3, "A"]);
    await calls[2].says(400, { message: "Line 3: no" });
    expect([drawn(), problemIn(drawing())!.line]).withContext("the drawing was of other values").toEqual([undefined, 3]);
  });

  it("other rows: the drawing of the rows before does not stay beside a mistake, one of the same rows does", async () => {
    load("a"); await calls[0].says(200, fine("A"));
    store().setWidgetQueryResult("w", answer([{ channel: "web", total: 12 }])); fillHtml("w"); await calls[1].says(400, { message: "Line 1: no" });
    expect(drawn()).withContext("the same rows, asked again").toBe("A");
    store().setWidgetQueryResult("w", answer([{ channel: "web", total: 13 }])); fillHtml("w"); await calls[2].says(400, { message: "Line 1: no" });
    expect(drawn()).toBeUndefined();
  });

  it("nothing is asked without rows or without HTML, and nothing is wrong then", async () => {
    load("a", {}, []);
    expect([calls.length, drawing()]).toEqual([0, undefined]);
    load("a"); await calls[0].says(400, { message: "Line 1: no" }); type(" ");
    expect([calls.length, drawing()]).toEqual([1, undefined]);
  });

  it("a server that does not answer is said as such", async () => {
    load("a");
    let tries = 0;
    globalThis.fetch = (async () => { tries++; throw new TypeError("Failed to fetch"); }) as never;
    type("c"); jasmine.clock().tick(400); await now();
    expect([tries, problemIn(drawing())]).withContext("it is asked once more, a second later").toEqual([1, null]);
    jasmine.clock().tick(1000); await now();
    expect(tries).toBe(2);
    expect(problemIn(drawing())!.message).toBe("DataPallas did not answer. The next change asks again.");
  });

  it("what the frame says of a mistake in a script stands in the line the person wrote it in", async () => {
    const script = "<script>\nx();\n</script>";
    load(`<#list rows as r>\${r.channel}</#list>${script}`);
    const text = `web\nshop\n${script}`; await calls[0].says(200, fine(text));
    frameSaid("w", "another text", { stands: "new", mistake: { says: "not of this one", line: 1 } });
    expect(problemIn(drawing())).toBeNull();
    frameSaid("w", text, { stands: "new", mistake: { says: "x is not defined", line: 4 } });
    expect(problemIn(drawing())).toEqual({ line: 2, word: "", message: "x is not defined" });
    store().setWidgetQueryResult("w", answer([{ channel: "web", total: 12 }])); fillHtml("w"); await calls[1].says(200, fine(text));
    expect(problemIn(drawing())!.line).withContext("the frame does not draw the same again, and does not say it again").toBe(2);
  });

  it("publishing waits for the answer, does not wait for the pause, and names the line", async () => {
    load("a"); await calls[0].says(200, fine("A")); frameSaid("w", "A", { stands: "new" });
    expect(await whatKeepsFromPublishing()).toBeNull();
    type("a ${x}");
    const stop = whatKeepsFromPublishing(); while (calls.length < 2) await now();
    await calls[1].says(400, { message: "Line 1: The rows have no x." });
    expect(await stop).toEqual({ widgetId: "w", at: "display", says: "The HTML of the HTML widget does not work: line 1: The rows have no x." });
  });

  it("publishing waits for what the frame says of a script, but not for ever", async () => {
    load("a"); await calls[0].says(200, fine("A"));
    const wrong = whatIsWrongInHtml("w"); await now(); frameSaid("w", "A", { stands: "new", mistake: { says: "x is not defined" } });
    expect(await wrong).toEqual({ line: 0, word: "", message: "x is not defined" });
    type("b"); jasmine.clock().tick(400); await calls[1].says(200, fine("B"));
    const nobodySays = whatIsWrongInHtml("w"); await now(); jasmine.clock().tick(5000);
    expect(await nobodySays).toBeNull();
  });

  it("HTML that is not written keeps a dashboard from its readers, also on a day without rows", async () => {
    for (const rows of [ROWS, []]) {
      load("", { displayConfig: { _auto_html: false } }, rows); // as the panel leaves it
      expect(await whatKeepsFromPublishing()).toEqual({ widgetId: "w", at: "display", says: "The HTML widget shows nothing yet. It has no HTML yet. Write some in the panel on the right." });
    }
  });
});
