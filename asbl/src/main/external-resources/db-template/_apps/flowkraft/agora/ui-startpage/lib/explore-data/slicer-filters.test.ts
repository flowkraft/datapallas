// A slicer's greys, and which widgets it reaches (slicer-filters.ts). No database, no browser: run with
// `npx --yes tsx@4.21.0 --test lib/explore-data/slicer-filters.test.ts`.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { VisualQuery, Widget, WidgetType } from "@/lib/stores/canvas-store";
import { slicerFilterPlanFor, slicerGreys, type AskedTable } from "./slicer-filters";
import type { SchemaInfo, TableSchema } from "./types";

describe("a slicer greys the values its narrowed list no longer holds", () => {
  it("keeps the values that still answer rows and greys the rest, in the list's order", () => {
    // given: the whole list, and the list narrowed by a pick on another slicer
    const all = ["Austria", "Brazil", "Canada", "Denmark"];
    const stillAnswering = ["Canada", "Austria"];

    // when
    const greys = slicerGreys(all, stillAnswering);

    // then
    assert.deepEqual(greys, { associated: ["Austria", "Canada"], excluded: ["Brazil", "Denmark"] });
  });

  it("greys nothing when the narrowed list holds every value", () => {
    // given
    const all = ["East", "West"];

    // when
    const greys = slicerGreys(all, ["West", "East"]);

    // then
    assert.deepEqual(greys, { associated: ["East", "West"], excluded: [] });
  });

  it("reads numbers as the text the slicer shows, and a row with no value as no value", () => {
    // given: a numeric field, with an empty row in the whole list
    const all = [10, 20, null, 30, undefined];
    const stillAnswering = ["20", 30];

    // when
    const greys = slicerGreys(all, stillAnswering);

    // then
    assert.deepEqual(greys, { associated: ["20", "30"], excluded: ["10"] });
  });
});

describe("what is picked on one table narrows the questions on the tables that lead to it", () => {
  const table = (tableName: string, columns: string[], links: Record<string, string> = {}): TableSchema => ({
    tableName, tableType: "TABLE", primaryKeyColumns: [columns[0]], columns: columns.map((columnName) => ({ columnName, typeName: columnName.endsWith("_id") ? "INTEGER" : "VARCHAR", isNullable: true })),
    foreignKeys: Object.entries(links).map(([from, to]) => ({ fkName: `fk_${tableName}_${from}`, fkColumnName: from, pkTableName: to, pkColumnName: `${to.slice(0, -1)}_id`, keySeq: 1 })),
  }) as unknown as TableSchema;
  // A parcel has two customers, equally near: who sent it and who gets it.
  const schema = {
    notes: null, tables: [
      table("customers", ["customer_id", "country"]), table("products", ["product_id", "category"]),
      table("orders", ["order_id", "customer_id", "status"], { customer_id: "customers" }), table("order_lines", ["line_id", "order_id", "product_id"], { order_id: "orders", product_id: "products" }),
      table("parcels", ["parcel_id", "sender_id", "receiver_id", "country"], { sender_id: "customers", receiver_id: "customers" }),
    ],
  } as unknown as SchemaInfo;
  const CUSTOMER = { from: ["customer_id"], table: "customers", key: ["customer_id"] }, ORDER = { from: ["order_id"], table: "orders", key: ["order_id"] };
  const SENDER = { ...CUSTOMER, from: ["sender_id"] }, RECEIVER = { ...CUSTOMER, from: ["receiver_id"] };

  const widget = (type: WidgetType, of: string, query: Partial<VisualQuery> = {}, dslConfig: object = {}): Widget => ({
    id: `${type}-${of}`, type, gridPosition: { x: 0, y: 0, w: 6, h: 4 }, columns: null, shape: null, displayConfig: { dslConfig },
    dataSource: { mode: "visual", visualQuery: { kind: "table", table: of, filters: [], summarize: [], groupBy: [], sort: [], ...query } },
  }) as unknown as Widget;
  const country = widget("slicer", "customers", {}, { field: "country" });
  /** A chart whose clicks filter the dashboard, by the country of a customer. */
  const clicked = (of: string, way: object[], name = "customer_country", more: Partial<VisualQuery> = {}) =>
    widget("chart", of, { linked: [{ name, column: "country", way }] as VisualQuery["linked"], groupBy: [name], ...more }, { clicksFilter: true, data: { labelField: name } });
  const planOf = (one: Widget, widgets: Widget[], rules: AskedTable["rules"] = { keysAreUnique: true }) => {
    const query = one.dataSource!.visualQuery!, asked = schema.tables.find((t) => t.tableName === query.table)!;
    return slicerFilterPlanFor(one, [...widgets, one], null, [...asked.columns.map((c) => c.columnName), ...(query.linked ?? []).map((l) => l.name)], { table: asked, schema, rules });
  };
  const saysOf = (one: Widget, widgets: Widget[], rules?: AskedTable["rules"]) => {
    const { filters, far, notFiltered } = planOf(one, widgets, rules);
    return { asks: filters.map((f) => `${f.column} ${f.operator} ${f.value}`), by: far.map((f) => f.by && `${f.by.title}: ${f.by.column}`), notFiltered };
  };
  const NARROWED = (column: string, field = "country") => [`${column} in \${__slicer_${field}}`];

  it("a slicer on the customers' country narrows them, their orders and the lines of these, and nothing else", () => {
    assert.deepEqual(saysOf(widget("value", "customers"), [country]), { asks: NARROWED("country"), by: [], notFiltered: [] });
    assert.deepEqual(saysOf(widget("value", "orders"), [country]), { asks: NARROWED("customer_country"), by: ["Customer: country"], notFiltered: [] });
    assert.deepEqual(saysOf(widget("value", "order_lines"), [country]), { asks: NARROWED("customer_country"), by: ["Order › Customer: country"], notFiltered: [] });
    assert.deepEqual(planOf(widget("value", "order_lines"), [country]).linked, [{ name: "customer_country", column: "country", way: [ORDER, CUSTOMER] }]);
    // Of a product nobody can say whose country it is, and there is nothing to say about it. Never from the customers to their orders.
    assert.deepEqual(saysOf(widget("value", "products"), [country]), { asks: [], by: [], notFiltered: [] });
    assert.deepEqual(saysOf(widget("value", "customers"), [widget("slicer", "orders", {}, { field: "status" })]), { asks: [], by: [], notFiltered: [] });
  });

  it("two ways that are equally short: nothing by itself, and the widget says so until its author picked one", () => {
    const parcels = (slicedBy?: VisualQuery["slicedBy"]) => widget("value", "parcels", { slicedBy });
    assert.deepEqual(saysOf(parcels(), [country]), { asks: [], by: [null], notFiltered: ["country"] });
    assert.deepEqual(planOf(parcels(), [country]).far[0].could.map((r) => r.title), ["Sender", "Receiver"]);
    assert.deepEqual(saysOf(parcels({ country: { column: "country", way: [RECEIVER] } }), [country]), { asks: NARROWED("receiver_country"), by: ["Receiver: country"], notFiltered: [] });
  });

  it("taken off, it does not narrow the widget; what was said of another slicer says nothing", () => {
    const orders = (slicedBy: VisualQuery["slicedBy"]) => widget("value", "orders", { slicedBy });
    assert.deepEqual(saysOf(orders({ country: null }), [country]), { asks: [], by: [null], notFiltered: ["country"] });
    assert.deepEqual(saysOf(orders({ country: { column: "country", way: [{ ...CUSTOMER, table: "suppliers" }] }, status: null }), [country]).by, ["Customer: country"]);
  });

  it("a link that nobody promises is used once its author, or the database, said yes", () => {
    const rules = { keysAreUnique: false }, orders = widget("value", "orders");
    assert.deepEqual(saysOf(orders, [country], rules), { asks: [], by: [null], notFiltered: ["country"] });
    assert.deepEqual(planOf(orders, [country], rules).far[0].toSettle?.way, [CUSTOMER]);
    assert.equal(planOf(orders, [country]).far[0].toSettle, undefined);
    assert.deepEqual(saysOf(widget("value", "orders", { slicedBy: { country: { column: "country", way: [CUSTOMER] } } }), [country], rules).by, ["Customer: country"]);
  });

  it("a click on a widget narrows the others by the very link it shows, on its own table and on every other", () => {
    const orders = clicked("orders", [CUSTOMER]), parcels = clicked("parcels", [RECEIVER], "receiver_country");
    assert.deepEqual(saysOf(widget("value", "orders"), [orders]), { asks: NARROWED("customer_country", "customer_country"), by: ["Customer: country"], notFiltered: [] });
    assert.deepEqual(saysOf(widget("value", "customers"), [orders]).asks, NARROWED("country", "customer_country"));
    assert.deepEqual(saysOf(widget("value", "order_lines"), [orders]).by, ["Order › Customer: country"]);
    // Not by the country the parcel itself is in.
    assert.deepEqual(saysOf(widget("value", "parcels"), [parcels]), { asks: NARROWED("receiver_country", "receiver_country"), by: ["Receiver: country"], notFiltered: [] });
    // Never by its own click, and a column it has already is not asked for a second time.
    assert.deepEqual(planOf(orders, [orders]).filters, []);
    assert.equal(planOf(orders, [country]).linked, orders.dataSource!.visualQuery!.linked);
    assert.deepEqual(planOf(orders, [country]).filters.map((f) => f.column), ["customer_country"]);
  });

  it("a name that a widget gave its group stands for the column behind it", () => {
    const named = widget("chart", "customers", { groupBy: ["country"], names: { country: "status" } }, { clicksFilter: true, data: { labelField: "status" } });
    assert.deepEqual(saysOf(widget("value", "customers"), [named]), { asks: NARROWED("country", "status"), by: [], notFiltered: [] });
    assert.deepEqual(saysOf(widget("value", "orders"), [named]).asks, NARROWED("customer_country", "status"));
  });

  it("a part of a date, a step of a number and a calculated column are values no table has: they reach nobody by a link", () => {
    for (const more of [{ groupByBuckets: { country: "month" } }, { groupByNumericBuckets: { country: { width: 10 } } }, { computed: [{ name: "country", left: "customer_id", operator: "+", right: "1" }] }] as Partial<VisualQuery>[]) {
      const chart = widget("chart", "customers", { groupBy: ["country"], ...more }, { clicksFilter: true, data: { labelField: "country" } });
      assert.deepEqual(saysOf(widget("value", "orders"), [chart]), { asks: [], by: [], notFiltered: [] });
    }
  });

  it("a cube, a script and SQL that read the customers say what they say today", () => {
    const own = (dataSource: object, answered: string[] | null = null) => {
      const { filters, wrapFields, notFiltered, far } = slicerFilterPlanFor({ ...country, id: "own", type: "chart", dataSource } as unknown as Widget, [country], answered, null);
      return { filters, wrapFields, notFiltered, far };
    };
    const NOT = { filters: [], wrapFields: [], notFiltered: ["country"], far: [] };
    assert.deepEqual(own({ mode: "visual", visualQuery: { kind: "cube", cubeId: "sales", table: "" }, tables: ["customers"] }), NOT);
    assert.deepEqual(own({ mode: "script", script: "[]", tables: ["customers"] }, ["country"]), NOT);
    assert.deepEqual(own({ mode: "sql", sql: "SELECT 1", tables: ["customers"] }, ["n"]), NOT);
    assert.deepEqual(own({ mode: "sql", sql: "SELECT country", tables: ["customers"] }, ["country"]), { ...NOT, wrapFields: ["country"], notFiltered: [] });
    assert.deepEqual(own({ mode: "sql", sql: "SELECT country", tables: ["orders"] }, ["country"]), { ...NOT, notFiltered: [] });
  });
});
