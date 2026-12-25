// The code view of a widget (`lib/explore-data/code-view.ts`): what becomes of a text while it is typed, wrong, put right, set aside by a
// click, and when the canvas is published. The server reads the text for real in `DslCheckTest`; here it reads JSON: what does not parse is
// refused, and a word `wrong` in it is a mistake.
import { useCanvasStore, type Widget, type WidgetType } from "@/lib/stores/canvas-store";
import { bringCodeBack, codeText, leaveCode, readCode, readSoon, saidOf, settingsInCode, typeCode, writeCode } from "@/lib/explore-data/code-view";
import { whatKeepsFromPublishing } from "@/lib/explore-data/publish-check";
import { answer } from "./helpers/data-of";

const COLUMNS = ["channel", "total_amount_sum"].map((columnName) => ({ columnName, typeName: "VARCHAR", isNullable: true }));
const NEVER_CLOSED = { line: 1, word: "{", message: "The { of this line is never closed: a } is missing." };
const NO_WORD = { line: 2, word: "wrong", message: "wrong is not a word of chart { }." };

describe("CODE VIEW — the settings of a widget as text", () => {
  const { fetch } = globalThis, before = useCanvasStore.getState();
  let asked: { path: string; body: Record<string, any> }[] = [], isUp = true;
  beforeEach(() => {
    asked = []; isUp = true;
    globalThis.fetch = (async (url: string, init: { body: string }) => {
      if (!isUp) throw new TypeError("Failed to fetch");
      const body = JSON.parse(init.body), path = String(url).split("/dsl/")[1];
      asked.push({ path, body });
      const say = (status: number, answer: unknown) => ({ ok: status === 200, status, json: async () => answer });
      if (path.endsWith("serialize")) return say(200, { dslCode: JSON.stringify(body.options) });
      try { const options = JSON.parse(body.dslCode); return say(200, { options, problems: "wrong" in options ? [NO_WORD] : [] }); }
      catch { return say(400, { error: "it does not parse", problems: [NEVER_CLOSED] }); }
    }) as unknown as typeof globalThis.fetch;
  });
  afterEach(() => { globalThis.fetch = fetch; useCanvasStore.setState(before, true); });

  const load = (type: WidgetType = "chart", dslConfig: object = { type: "bar" }, more: Partial<Widget> = {}) =>
    useCanvasStore.setState({ connectionId: "sample", widgets: [{ id: "w", type, gridPosition: { x: 0, y: 0, w: 6, h: 4 }, dataSource: { mode: "sql", sql: "SELECT 1" }, displayConfig: { dslConfig: dslConfig as Record<string, unknown> }, columns: COLUMNS, shape: null, ...more }] });
  const store = useCanvasStore.getState, now = () => store().widgets[0], shown = () => codeText(now()), set = () => now().displayConfig.dslConfig;
  const said = () => (store().codeReads.w?.problems ?? []).map(saidOf);
  /** Types a text and stops, as the pause of the editor does. */
  const type = async (text: string) => { typeCode("w", text); await readCode("w"); };

  it("shows the settings, and says what somebody else set wrong", async () => {
    load("chart", { type: "bar", wrong: 1 });
    expect(shown()).withContext("before the server has written it").toBeNull();
    await writeCode("w");
    expect([shown(), said()]).toEqual(['{"type":"bar","wrong":1}', ["Line 2: wrong is not a word of chart { }."]]);
    expect(asked[1].body.columns).withContext("the check knows the columns of the data").toEqual(["channel", "total_amount_sum"]);
  });

  it("a text that is right becomes the settings, and stays as it was typed", async () => {
    load(); await writeCode("w"); await type('{ "type" : "line" }');
    expect([(set() as { type: string }).type, shown(), said(), now().code]).toEqual(["line", '{ "type" : "line" }', [], undefined]);
  });

  it("a wrong text changes nothing but what is said, and is saved with the canvas", async () => {
    load(); await writeCode("w"); const settings = set();
    await type('{"type":"line"');
    expect([set(), shown(), said()]).toEqual([settings, '{"type":"line"', ["Line 1: The { of this line is never closed: a } is missing."]]);
    await type('{"type":"line","wrong":1}');
    expect([set(), said()]).withContext("it parses, and one word of it is none").toEqual([settings, ["Line 2: wrong is not a word of chart { }."]]);
    expect(now().code).toEqual({ draft: '{"type":"line","wrong":1}' });
  });

  it("typed back to what it was, there is nothing left to save", async () => {
    load(); await writeCode("w"); const text = shown()!;
    await type(text + "}"); await type(text);
    expect([now().code?.draft, shown()]).toEqual([undefined, text]);
  });

  it("an answer about a text nobody has any more says nothing", async () => {
    load(); await writeCode("w");
    typeCode("w", '{"type":"line"'); const first = readCode("w");
    typeCode("w", '{"type":"pie"}'); await Promise.all([first, readCode("w")]);
    expect([(set() as { type: string }).type, said()]).toEqual(["pie", []]);
  });

  it("a click while the code is wrong goes on; the text is set aside and can be brought back", async () => {
    load(); await writeCode("w"); await type('{"type":"line"');
    store().updateWidgetDisplayConfig("w", { ...now().displayConfig, dslConfig: { type: "bar", palette: "warm" } });
    expect(now().code).toEqual({ kept: '{"type":"line"' });
    await writeCode("w"); expect(shown()).toContain("warm");
    bringCodeBack("w"); await readCode("w");
    expect([shown(), said().length, set()]).toEqual(['{"type":"line"', 1, jasmine.objectContaining({ palette: "warm" })]);
  });

  it("a wrong text that Undo brings back is read again, once nothing more comes", async () => {
    load(); await writeCode("w"); await type('{"type":"line"');
    store().updateWidgetDisplayConfig("w", { ...now().displayConfig, dslConfig: { type: "pie" } }); await writeCode("w");
    expect(said()).toEqual([]);
    jasmine.clock().install();
    try { store().setWidgetCode("w", { draft: '{"type":"line"' }); asked = []; readSoon("w"); readSoon("w"); jasmine.clock().tick(1000); } finally { jasmine.clock().uninstall(); }
    await readCode("w");
    expect([asked.length, said()]).toEqual([1, ["Line 1: The { of this line is never closed: a } is missing."]]);
  });

  it("an editor left empty has its code again; while it is empty nothing is said", async () => {
    load(); await writeCode("w"); const text = shown();
    await type(" "); expect([said(), shown()]).toEqual([[], " "]);
    await leaveCode("w"); expect(shown()).toBe(text);
  });

  it("another type of widget has code of its own", async () => {
    load(); await writeCode("w"); await type('{"type":"line"');
    store().pickWidgetType("w", "tabulator");
    expect(now().code).toBeUndefined();
  });

  it("a server that does not answer is said, and nothing is lost", async () => {
    load(); await writeCode("w"); isUp = false; await type('{"type":"line"}');
    expect([said(), shown()]).toEqual([["The server does not answer, so this code could not be checked."], '{"type":"line"}']);
    isUp = true; await readCode("w"); expect((set() as { type: string }).type).toBe("line");
  });

  it("a column that is gone is not said of a table that hides or orders it: it changes nothing there", () => {
    const code = (dslConfig: object, type: WidgetType = "tabulator") => settingsInCode({ type, displayConfig: { dslConfig: dslConfig as Record<string, unknown> }, columns: COLUMNS });
    expect(code({ hiddenColumns: ["gone", "channel"], columnOrder: ["gone"], totals: true })).toEqual({ hiddenColumns: ["channel"], totals: true });
    expect(code({ data: { labelField: "gone" } }, "chart")).withContext("a chart cannot be drawn without it").toEqual({ data: { labelField: "gone" } });
  });

  it("publishing is refused in the words the editor says, also for what was typed a moment ago", async () => {
    load("tabulator", {}); store().setWidgetQueryResult("w", answer([{ channel: "web", total_amount_sum: 12 }]));
    await writeCode("w"); typeCode("w", '{"totals":true'); // the pause is not over
    expect(await whatKeepsFromPublishing()).toEqual({ widgetId: "w", at: "code", says: "The code of the table does not work: line 1: The { of this line is never closed: a } is missing." });
    typeCode("w", '{"totals":true}'); await readCode("w");
    expect(await whatKeepsFromPublishing()).toBeNull();
  });
});
