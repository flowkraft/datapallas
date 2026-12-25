// What becomes of a widget (`lib/explore-data/widget-record.ts`): its data arrives, a person picks another type, asks another
// question or changes a setting. The canvas store only writes the widget these functions return.

import type { DataSource, Widget, WidgetType } from "@/lib/stores/canvas-store";
import type { ColumnSchema, QueryResult, TableSchema } from "@/lib/explore-data/types";
import { answered, asked, inItsPlace, opened, pickedType, placeFor, setByPerson, settled, TYPE_FROM_DATA } from "@/lib/explore-data/widget-record";

const column = (columnName: string, typeName: string): ColumnSchema => ({ columnName, typeName, isNullable: true });
const SALES: TableSchema = {
  tableName: "sales", tableType: "TABLE", primaryKeyColumns: [],
  columns: [column("order_date", "DATE"), column("region", "VARCHAR"), column("amount", "DECIMAL(12,2)")],
};
const STAFF: TableSchema = { tableName: "staff", tableType: "TABLE", primaryKeyColumns: [], columns: [column("name", "VARCHAR"), column("salary", "INTEGER")] };
const tableOf = (ds: DataSource) => [SALES, STAFF].find((t) => t.tableName === ds.visualQuery?.table) ?? null;
const ask = (table: string, groupBy: string[] = [], field?: string): DataSource => ({
  mode: "visual",
  visualQuery: { table, filters: [], summarize: field ? [{ aggregation: "sum", field }] : [], groupBy, sort: [], limit: 500 },
});
const answer = (...data: Record<string, unknown>[]) => ({ data, totalRows: data.length }) as unknown as QueryResult;
const RAW = answer({ order_date: "2026-01-01", region: "North", amount: 1 }, { order_date: "2026-01-02", region: "South", amount: 2 });
const TOTAL = answer({ amount_sum: 3 });
const BY_REGION = answer({ region: "North", amount_sum: 1 }, { region: "South", amount_sum: 2 });

let made = 0;
const widget = (type: WidgetType, dataSource: DataSource | null, displayConfig: Widget["displayConfig"] = TYPE_FROM_DATA): Widget =>
  ({ id: `w${++made}`, type, gridPosition: { x: 0, y: 0, w: 12, h: 4 }, dataSource, displayConfig, columns: null, shape: null });
/** The widget once its question is answered. */
const with_ = (w: Widget, source: DataSource, result: QueryResult) => settled(asked(w, source, tableOf).widget, result, tableOf(source));

describe("WIDGET — its type follows the data until a person picks one", () => {
  it("rows are a table, one number is a number, numbers by name are a chart", () => {
    let w = with_(widget("tabulator", null), ask("sales"), RAW);
    expect(w.type).toBe("tabulator");
    w = with_(w, ask("sales", [], "amount"), TOTAL);
    expect(w.type).toBe("value");
    expect(w.gridPosition).withContext("and takes the size of its type").toEqual({ x: 0, y: 0, w: 3, h: 2 });
    w = with_(w, ask("sales", ["region"], "amount"), BY_REGION);
    expect(w.type).toBe("chart");
  });
  it("a picked type stays, and so does the type of a widget the person has set up", () => {
    let w = pickedType(with_(widget("tabulator", null), ask("sales", ["region"], "amount"), BY_REGION), "pivot", BY_REGION, SALES);
    expect(with_(w, ask("sales", [], "amount"), TOTAL).type).toBe("pivot");
    w = with_(widget("tabulator", null), ask("sales", ["region"], "amount"), BY_REGION);
    w = setByPerson(w, { ...w.displayConfig, dslConfig: { ...(w.displayConfig.dslConfig as object), palette: "warm" } }, BY_REGION);
    expect(with_(w, ask("sales", [], "amount"), TOTAL).type).toBe("chart");
  });
  it("HTML of a person's own is only there when a person picks it, and stays whatever comes", () => {
    const answers = [[ask("sales"), RAW], [ask("sales", [], "amount"), TOTAL], [ask("sales", ["region"], "amount"), BY_REGION]] as const;
    expect(answers.map(([source, result]) => with_(widget("tabulator", null), source, result).type)).not.toContain("html");
    const picked = pickedType(with_(widget("tabulator", null), ask("sales"), RAW), "html", RAW, SALES);
    expect(answers.map(([source, result]) => with_(picked, source, result).type)).toEqual(["html", "html", "html"]);
    expect([picked.gridPosition.w, picked.gridPosition.h]).toEqual([6, 4]);
  });
  it("a widget that came with its type keeps it when its data arrives, whatever suits the data better", () => {
    const saved = settled(widget("tabulator", ask("sales", ["region"], "amount"), {}), BY_REGION, SALES);
    expect([saved.type, saved.gridPosition.w]).toEqual(["tabulator", 12]);
  });
  it("a title is not a choice of type, and neither is a look at the rows of a table", () => {
    let w = with_(widget("tabulator", null), ask("sales"), RAW);
    w = setByPerson(w, { ...w.displayConfig, dslConfig: { options: { layout: "fitData", autoColumns: true } } }, RAW);
    w = setByPerson(w, { ...w.displayConfig, widgetTitle: "Our sales" }, RAW);
    w = with_(w, ask("sales", [], "amount"), TOTAL);
    expect([w.type, w.displayConfig.widgetTitle]).toEqual(["value", "Our sales"]);
  });
  it("a widget near the right edge does not grow out of the canvas", () => {
    const w = { ...with_(widget("tabulator", null), ask("sales", [], "amount"), TOTAL), gridPosition: { x: 9, y: 0, w: 3, h: 2 } };
    expect(pickedType(w, "tabulator", TOTAL, SALES).gridPosition).toEqual({ x: 0, y: 0, w: 12, h: 4 });
  });
});

describe("WIDGET — a saved canvas opens, whoever wrote it", () => {
  const source = ask("sales", [], "amount");
  it("a type that does not exist becomes the one that suits the data, in the place it was given", () => {
    const [known, other] = opened([widget("value", source, {}), { ...widget("value", source, { widgetTitle: "Sales" }), type: "number" as WidgetType, gridPosition: { x: 3, y: 0, w: 4, h: 3 } }]);
    expect(known.type).toBe("value");
    const drawn = settled(other, TOTAL, SALES);
    expect([drawn.type, drawn.displayConfig.widgetTitle, drawn.gridPosition]).toEqual(["value", "Sales", { x: 3, y: 0, w: 4, h: 3 }]);
  });
  it("a widget without a place or settings gets them, and keeps its type", () => {
    const [first, second] = opened([widget("chart", source, {}), { id: "short", type: "chart", dataSource: source }]);
    expect(first.gridPosition.w).toBe(12);
    expect([second.type, second.displayConfig, second.gridPosition]).toEqual(["chart", {}, { x: 0, y: 4, w: 6, h: 4 }]);
  });
  it("a widget that lacks nothing is the very same one", () => {
    const whole = widget("chart", source, {});
    expect(opened([whole])[0]).toBe(whole);
  });
});

describe("WIDGET — nothing of the one before is left", () => {
  it("another type and back: as it was", () => {
    const chart = with_(widget("tabulator", null), ask("sales", ["region"], "amount"), BY_REGION);
    const lines = setByPerson(chart, { ...chart.displayConfig, dslConfig: { ...(chart.displayConfig.dslConfig as object), type: "line", palette: "warm" } }, BY_REGION);
    const gauge = pickedType(lines, "gauge", BY_REGION, SALES);
    expect(Object.keys(gauge.displayConfig).some((k) => k.includes("chart") || k === "dslConfig")).toBeFalse();
    expect(pickedType(gauge, "chart", BY_REGION, SALES).displayConfig).toEqual(lines.displayConfig);
  });
  it("another table: its columns at once, and none of the old ones", () => {
    const chart = with_(widget("tabulator", null), ask("sales", ["region"], "amount"), BY_REGION);
    const { widget: next, isAnother } = asked(chart, ask("staff"), tableOf);
    expect(isAnother).toBeTrue();
    expect(next.columns!.map((c) => c.columnName)).toEqual(["name", "salary"]);
    expect(JSON.stringify(next.displayConfig)).not.toMatch(/region|amount/);
  });
  it("the same table asked another way keeps what is known until the rows arrive", () => {
    const chart = with_(widget("tabulator", null), ask("sales", ["region"], "amount"), BY_REGION);
    const { widget: next, isAnother } = asked(chart, ask("sales", [], "amount"), tableOf);
    expect(isAnother).toBeFalse();
    expect(next.columns).toBe(chart.columns);
  });
  it("read again from the saved canvas, the same rows change nothing", () => {
    const chart = with_(widget("tabulator", null), ask("sales", ["region"], "amount"), BY_REGION);
    const saved = JSON.parse(JSON.stringify(chart)) as Widget;
    expect(settled(saved, BY_REGION, SALES)).toEqual(chart);
  });
});

describe("WR-7 — where a new widget stands", () => {
  type Tile = [type: WidgetType, x: number, y: number, w: number, h: number];
  const standing = (...tiles: Tile[]) => tiles.map(([type, x, y, w, h]) => ({ ...widget(type, null), gridPosition: { x, y, w, h } }));
  const at = (type: WidgetType, ...others: Tile[]) => { const { x, y } = placeFor(type, standing(...others)); return `${x},${y}`; };

  it("one number stands beside the widget before it, and the next row begins when this one is full", () => {
    expect(at("value")).toBe("0,0");
    expect(at("value", ["value", 0, 0, 3, 2])).toBe("3,0");
    expect(at("trend", ["gauge", 0, 0, 3, 3], ["value", 3, 0, 3, 2])).toBe("6,0");
    expect(at("value", ["value", 0, 0, 3, 2], ["value", 3, 0, 3, 2], ["value", 6, 0, 3, 2], ["value", 9, 0, 3, 2])).toBe("0,2");
    expect(at("progress", ["value", 0, 0, 3, 2], ["value", 3, 0, 3, 2], ["value", 6, 0, 3, 2])).withContext("four columns, three are free").toBe("0,2");
    expect(at("value", ["chart", 0, 0, 6, 4])).toBe("6,0");
  });
  it("numbers beside a chart fill the room next to it, two by two, before a new row begins", () => {
    const chart: Tile = ["chart", 0, 0, 6, 4], [a, b, c, d]: Tile[] = [["value", 6, 0, 3, 2], ["value", 9, 0, 3, 2], ["value", 6, 2, 3, 2], ["value", 9, 2, 3, 2]];
    expect([at("value", chart, a), at("value", chart, a, b), at("trend", chart, a, b, c), at("value", chart, a, b, c, d)]).toEqual(["9,0", "6,2", "9,2", "0,4"]);
    expect(at("gauge", chart, a, b)).withContext("three rows, two are left").toBe("0,4");
  });
  it("it moves no other widget, slides into no hole, and leaves a heading and a slicer alone", () => {
    expect(at("gauge", ["chart", 0, 2, 12, 4], ["value", 0, 0, 3, 2])).withContext("the chart is in the way").toBe("0,6");
    expect(at("value", ["value", 0, 0, 3, 2], ["chart", 0, 2, 6, 4])).withContext("nothing holds it up there").toBe("0,6");
    expect(at("value", ["text", 0, 0, 6, 2])).toBe("0,2");
    expect(at("value", ["text", 0, 0, 12, 1], ["value", 0, 1, 3, 2])).toBe("3,1");
    expect(at("value", ["slicer", 0, 0, 3, 4])).toBe("0,4");
  });
  it("a chart stands beside the chart or the map before it, not beside a single number", () => {
    expect([at("chart", ["chart", 0, 0, 6, 4]), at("map", ["text", 0, 0, 12, 1], ["chart", 0, 1, 6, 4])]).toEqual(["6,0", "6,1"]);
    expect([at("chart", ["chart", 0, 0, 6, 4], ["map", 6, 0, 6, 4]), at("chart", ["value", 0, 0, 3, 2]), at("sankey", ["chart", 0, 0, 6, 4])]).toEqual(["0,4", "0,2", "0,4"]);
  });
  it("a table, and a heading, get a row of their own", () => {
    expect([at("tabulator", ["chart", 0, 0, 6, 4]), at("text", ["value", 0, 0, 3, 2])]).toEqual(["0,4", "0,2"]);
  });

  const [first, made] = standing(["value", 0, 0, 3, 2], ["tabulator", 0, 2, 12, 4]);
  const as = (w: Widget, type: WidgetType) => inItsPlace([first, w], w, pickedType(w, type, null, null)).gridPosition;
  it("a new table that becomes a number goes there, and back below when it becomes a chart", () => {
    const number = { ...pickedType(made, "value", null, null), gridPosition: as(made, "value") };
    expect(number.gridPosition).toEqual({ x: 3, y: 0, w: 3, h: 2 });
    expect(as(number, "chart")).toEqual({ x: 0, y: 2, w: 6, h: 4 });
  });
  it("one that a person moved or sized, or that others came after, stays where it is", () => {
    expect(as({ ...made, gridPosition: { x: 0, y: 2, w: 12, h: 6 } }, "value")).toEqual({ x: 0, y: 2, w: 12, h: 6 });
    const moved = { ...pickedType(made, "chart", null, null), gridPosition: { x: 6, y: 2, w: 6, h: 4 } };
    expect(as(moved, "value")).toEqual({ x: 6, y: 2, w: 3, h: 2 });
    expect(inItsPlace([made, first], made, pickedType(made, "value", null, null)).gridPosition).toEqual({ x: 0, y: 2, w: 3, h: 2 });
  });
  it("one that becomes a wider type takes the room beside its neighbours, and stays in its row", () => {
    const beside = (...others: Parameters<typeof standing>) => {
      const w = { ...pickedType(made, "chart", null, null), gridPosition: { x: 6, y: 2, w: 6, h: 4 } };
      return inItsPlace([...standing(...others), w], w, pickedType(w, "tabulator", null, null)).gridPosition;
    };
    expect([beside(["chart", 0, 2, 6, 4]), beside(["value", 0, 2, 3, 2], ["value", 0, 4, 3, 2])]).toEqual([{ x: 6, y: 2, w: 6, h: 4 }, { x: 3, y: 2, w: 9, h: 4 }]);
    expect(beside(["value", 0, 0, 3, 2])).withContext("alone in its row").toEqual({ x: 0, y: 2, w: 12, h: 4 });
  });
});

describe("WIDGET — SQL that finds nothing says nothing about its columns", () => {
  const SQL: DataSource = { mode: "sql", sql: "SELECT channel, SUM(net) OVER () AS net FROM sales WHERE 1 = 0" };
  const first = (w: Widget, result: QueryResult) => settled(answered({ ...w, dataSource: SQL }, result), result, null);
  const chart = pickedType(with_(widget("tabulator", null), ask("sales", ["region"], "amount"), BY_REGION), "chart", BY_REGION, SALES);

  it("the columns and the title of the answer before it go", () => {
    expect(chart.displayConfig.widgetTitle).toBe("Amount by region");
    const w = first(chart, answer());
    expect([w.type, w.columns, w.shape]).toEqual(["chart", null, null]);
    expect(w.displayConfig.widgetTitle).toBeUndefined();
    expect((w.displayConfig.dslConfig as { data?: unknown }).data).toBeUndefined();
  });
  it("what a person set waits for the rows, and is there again with them", () => {
    let w = setByPerson(chart, { ...chart.displayConfig, widgetTitle: "Where we sell" }, BY_REGION);
    w = setByPerson(w, { ...w.displayConfig, dslConfig: { ...(w.displayConfig.dslConfig as object), goal: 100 } }, BY_REGION);
    w = first(w, answer());
    expect(w.displayConfig.widgetTitle).toBe("Where we sell");
    w = first(w, BY_REGION);
    const dsl = w.displayConfig.dslConfig as { goal?: number; data?: { labelField?: string } };
    expect([dsl.goal, dsl.data?.labelField]).toEqual([100, "region"]);
  });
  it("a tile lets go of the number it showed, and keeps the one a person picked", () => {
    const tile = with_(widget("value", null, {}), ask("sales", [], "amount"), TOTAL);
    expect(tile.displayConfig.field).toBe("amount_sum");
    expect(first(tile, answer()).displayConfig.field).toBeUndefined();
    const picked = setByPerson({ ...tile, displayConfig: { ...tile.displayConfig, field: undefined } }, { ...tile.displayConfig, field: "amount_sum" }, TOTAL);
    expect(first(picked, answer()).displayConfig.field).toBe("amount_sum");
  });
  it("an answer with rows, and a slicer, keep what they know until it is settled", () => {
    expect(answered(chart, BY_REGION)).toBe(chart);
    const slicer = widget("slicer", ask("sales"), {});
    expect(answered(slicer, answer())).toBe(slicer);
  });
});

describe("WIDGET — the kind of a chart follows the numbers a person left in it", () => {
  const TWO = answer({ region: "North", net: 910000, orders: 212 }, { region: "South", net: 640000, orders: 180 });
  const kind = (w: Widget) => (w.displayConfig.dslConfig as { type?: string }).type;
  const withNumbers = (w: Widget, ...fields: string[]) => {
    const dsl = w.displayConfig.dslConfig as { data: object };
    return setByPerson(w, { ...w.displayConfig, dslConfig: { ...dsl, data: { ...dsl.data, datasets: fields.map((field) => ({ field })) } } }, TWO);
  };
  it("a line over bars for two numbers of another size, bars for the one that is left, and back", () => {
    const both = settled({ ...widget("chart", { mode: "sql", sql: "SELECT 1" }, {}) }, TWO, null);
    expect(kind(both)).toBe("combo");
    const one = withNumbers(both, "net");
    expect(kind(one)).toBe("bar");
    expect(kind(withNumbers(one, "net", "orders"))).toBe("combo");
  });
});
