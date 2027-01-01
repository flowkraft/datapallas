// The filters of a dashboard, as a person sets them up in the dialog: what a filter asks for, where its choices come from, what it starts
// with, which widgets follow it, and what becomes of them when it goes or gets another name.
import { dayInWords, periodOf, readDay, startValue, USUAL_DAYS, USUAL_PERIODS, writeDay } from "@/lib/explore-data/filter-days";
import {
  asKind, choicesOf, columnChoicesSql, entriesOf, filterInWords, filterOfKind, filterOnColumn, FILTER_KINDS, idOfLabel, kindOfFilter, readList, startsWith, writeList,
} from "@/lib/explore-data/filter-kinds";
import { cubeBindableMembers } from "@/lib/explore-data/cube-selection";
import {
  bindingsFor, columnIn, columnOf, conditionsFor, filtersAfter, following, isSameColumn, isSameSort, renamedBetween, renamedChoices, renamedIn, widgetsReading, widgetsToFilter, withColumn, withCondition,
  withoutFilter, type Links,
} from "@/lib/explore-data/filter-uses";
import { reachesOf } from "@/lib/explore-data/filter-reach";
import { addTable, ask, askTable, follow, settlePicks } from "@/lib/explore-data/question-clicks";
import { shownValue, startText, valuesFor } from "@/lib/explore-data/filter-values";
import { dialectFor } from "@/lib/explore-data/sql-dialects";
import type { SchemaInfo } from "@/lib/explore-data/types";
import { useCanvasStore, type CubeSelection, type ParamMeta, type ParametersConfig, type VisualQuery, type Widget } from "@/lib/stores/canvas-store";

const TODAY = "2026-08-15";
const table = (tableName: string, columns: Record<string, string>, primaryKeyColumns: string[] = []) => ({
  tableName, schemaName: "shop", tableType: "TABLE", primaryKeyColumns, columns: Object.entries(columns).map(([columnName, typeName]) => ({ columnName, typeName, isNullable: true })),
});
const SCHEMA = {
  notes: null, defaultSchema: "main", tables: [
    table("orders", { order_id: "INTEGER", customer_id: "INTEGER", order_ts: "TIMESTAMP", channel: "VARCHAR", is_paid: "BOOLEAN", total_amount: "DECIMAL(12,2)" }, ["order_id"]),
    table("customers", { customer_id: "INTEGER", name: "VARCHAR", segment: "VARCHAR" }, ["customer_id"]),
  ],
} as unknown as SchemaInfo;
const DUCK = dialectFor("duckdb");
const [ORDERS, CUSTOMERS] = SCHEMA.tables;
const columnOfTable = (t: typeof ORDERS, name: string) => t.columns.find((c) => c.columnName === name)!;
const on = (name: string, params: ParamMeta[] = []) => filterOnColumn(columnOfTable(ORDERS, name), ORDERS, SCHEMA, DUCK, params);

const query = (filters: VisualQuery["filters"] = [], more: Partial<VisualQuery> = {}): VisualQuery =>
  ({ kind: "table", table: "orders", tableSchema: "shop", filters, summarize: [], groupBy: ["channel"], sort: [], ...more });
const widget = (id: string, dataSource: Widget["dataSource"], type: Widget["type"] = "chart"): Widget =>
  ({ id, type, gridPosition: { x: 0, y: 0, w: 6, h: 4 }, dataSource, displayConfig: {} }) as unknown as Widget;
const byClicks = (id: string, q = query()) => widget(id, { mode: "visual", visualQuery: q });

describe("FILTERS — the day a filter starts with", () => {
  it("is the day the server reads the same formula as", () => {
    const days: [string, string][] = [
      ["{dataToday}", "2026-08-15"], ["{dataToday:minus 90 days}", "2026-05-17"], ["{dataToday:minus 11 months, startOf month}", "2025-09-01"],
      ["{dataToday:startOf quarter}", "2026-07-01"], ["{dataToday:endOf quarter}", "2026-09-30"], ["{dataToday:minus 1 year, startOf year}", "2025-01-01"],
      ["{dataToday: minus 7 quarter , startOf quarter}", "2024-10-01"], ["{dataToday:startOf week}", "2026-08-10"], ["{dataToday:plus 1 month, endOf month}", "2026-09-30"],
    ];
    for (const [formula, day] of days) expect(startValue(formula, TODAY)).withContext(formula).toBe(day);
  });
  it("stays as it is written when nobody can read it, and while today is not known", () => {
    expect(startValue("{dataToday:minus some days}", TODAY)).toBe("{dataToday:minus some days}");
    expect(startValue("{dataToday}", undefined)).toBe("{dataToday}");
    expect([startValue(7, TODAY), startValue("2026-01-01", TODAY)] as unknown[]).toEqual([7, "2026-01-01"]);
  });
  it("reads back as it was picked, each of the list and a number of any unit ago", () => {
    for (const { value } of USUAL_DAYS) expect(writeDay(readDay(value))).toBe(value);
    for (const text of ["{dataToday:minus 1 day}", "{dataToday:minus 3 months}", "{dataToday:minus 7 quarters, startOf quarter}", "{dataToday:minus 2 years, endOf year}", "2026-03-01"]) expect(writeDay(readDay(text))).toBe(text);
    expect(readDay("{dataToday:minus 7 quarter, startOf quarter}")).toEqual({ is: "ago", many: 7, unit: "quarter", at: "startOf" });
    expect(readDay("{dataToday:startOf month, minus 1 day}").is).withContext("only the code says this").toBe("code");
  });
  it("is said in words", () => {
    expect(["{dataToday}", "{dataToday:startOf year}", "{dataToday:minus 90 days}", "{dataToday:minus 1 month, startOf month}", "2026-03-01", ""].map(dayInWords))
      .toEqual(["today", "first day of this year", "90 days ago", "first day of the month 1 month ago", "2026-03-01", ""]);
  });
  it("a usual period is known by its two days, however they are written", () => {
    for (const { value, from, to } of USUAL_PERIODS) expect(periodOf(from, to)).toBe(value);
    expect([periodOf(undefined, ""), periodOf("{dataToday:minus 6 day}", "{dataToday}"), periodOf("2026-01-01", undefined)]).toEqual(["", "last_7_days", "own"]);
  });
});

describe("FILTERS — a filter on a column is ready to use", () => {
  it("a word is a list of its values, a date is a period, yes/no and money are asked for as such", () => {
    expect(on("channel")).toEqual([{ id: "channel", label: "Channel", type: "string", control: "select", choices: `SELECT DISTINCT "channel" FROM "shop"."orders" WHERE "channel" IS NOT NULL ORDER BY "channel"` }]);
    expect(on("order_ts").map(({ id, type, control }) => [id, type, control])).toEqual([["order_date_from", "date", "dateRange"], ["order_date_to", "date", undefined]]);
    expect(on("total_amount").map(({ id, type }) => [id, type])).toEqual([["total_amount", "decimal"]]);
    expect(on("is_paid")[0].choices).toEqual([{ value: true, label: "Yes" }, { value: false, label: "No" }]);
  });
  it("the number of a customer is picked by the customer's name", () => {
    const [customer] = filterOnColumn(columnOfTable(CUSTOMERS, "customer_id"), CUSTOMERS, SCHEMA, DUCK, []);
    expect([customer.label, customer.type]).toEqual(["Customer", "integer"]);
    expect(choicesOf(customer.choices, SCHEMA, DUCK)).toEqual({ from: "column", pick: { table: { schema: "shop", name: "customers" }, column: "customer_id", shown: "name" } });
  });
  it("a key in another table is picked by the name of what it stands for, from the table that has it", () => {
    const from = (tables: typeof SCHEMA.tables, name: string) => {
      const said = choicesOf(filterOnColumn(columnOfTable(ORDERS, name), ORDERS, { ...SCHEMA, tables }, DUCK, [])[0].choices, { ...SCHEMA, tables }, DUCK);
      return said.from === "column" ? [`${said.pick.table.schema}.${said.pick.table.name}`, said.pick.shown] : said.from;
    };
    expect(from(SCHEMA.tables, "customer_id")).toEqual(["shop.customers", "name"]);
    // One of the same schema goes before one of another; of two nobody knows which, and one without a name says no more than the number.
    const old = { ...CUSTOMERS, schemaName: "old" }, others = { ...CUSTOMERS, tableName: "customers_2024" };
    const nameless = { ...CUSTOMERS, columns: CUSTOMERS.columns.filter((c) => c.columnName !== "name") };
    expect([[ORDERS, old, CUSTOMERS], [ORDERS, old], [ORDERS, CUSTOMERS, others], [ORDERS, nameless]].map((tables) => from(tables, "customer_id")))
      .toEqual([["shop.customers", "name"], ["old.customers", "name"], ["shop.orders", undefined], ["shop.orders", undefined]]);
    expect(from(SCHEMA.tables, "order_id")).toEqual(["shop.orders", undefined]);
    // It still filters every table that has the key.
    expect(columnOf({ param: on("customer_id")[0] }, undefined, SCHEMA, DUCK)?.tables).toEqual(["shop.customers", "shop.orders"]);
  });
  it("a code is shown as what it stands for, and nobody else's name stands for a key", () => {
    const cities = table("geo_cities", { city_id: "INTEGER", city: "VARCHAR", country_code: "VARCHAR", country: "VARCHAR" }) as typeof ORDERS;
    const people = table("employees", { employee_id: "INTEGER", name: "VARCHAR", department_id: "INTEGER", country_code: "VARCHAR" }) as typeof ORDERS;
    const said = (t: typeof ORDERS, name: string) => {
      const [param] = filterOnColumn(columnOfTable(t, name), t, SCHEMA, DUCK, []);
      return [param.label, String(param.choices).split(" FROM ")[0].replace("SELECT DISTINCT ", "")];
    };
    expect(said(cities, "country_code")).toEqual(["Country", '"country_code", "country"']);
    expect(said(cities, "city_id")).toEqual(["City", '"city_id", "city"']);
    expect(said(people, "employee_id")).toEqual(["Employee", '"employee_id", "name"']);
    expect(said(people, "department_id")).toEqual(["Department", '"department_id"']);
    expect(said(people, "country_code")).toEqual(["Country code", '"country_code"']);
  });
  it("the choices of a column read back as that column in every database; more than that stays SQL", () => {
    const pick = { table: { schema: "shop", name: "orders" }, column: "channel" };
    for (const type of ["duckdb", "postgres", "mysql", "sqlserver", "oracle", "clickhouse", "sqlite", "db2"]) {
      expect(choicesOf(columnChoicesSql(pick, dialectFor(type)), SCHEMA, dialectFor(type))).withContext(type).toEqual({ from: "column", pick });
    }
    const own = `SELECT DISTINCT "channel" FROM "shop"."orders" WHERE "is_paid" ORDER BY "channel"`;
    expect(choicesOf(own, SCHEMA, DUCK)).toEqual({ from: "sql", sql: own });
    expect([choicesOf(undefined, SCHEMA, DUCK), choicesOf([], SCHEMA, DUCK)]).toEqual([{ from: "nothing" }, { from: "nothing" }]);
  });
  it("two filters never share a name, and a label gives a name SQL can use", () => {
    expect(on("channel", on("channel"))[0].id).toBe("channel_2");
    expect(on("order_ts", on("order_ts")).map((p) => p.id)).toEqual(["order_date_2_from", "order_date_2_to"]);
    expect(["Order date", "2. half", "Übersicht (€)", "!"].map(idOfLabel)).toEqual(["order_date", "filter_2_half", "bersicht", "filter"]);
  });
});

describe("FILTERS — what a filter asks for", () => {
  it("each kind is that kind again once it is stored, whatever it was before", () => {
    for (const { value: from } of FILTER_KINDS) for (const { value: to } of FILTER_KINDS) {
      const [entry] = entriesOf(asKind(entriesOf(filterOfKind(from, []))[0], to));
      expect(kindOfFilter(entry)).withContext(`${from} → ${to}`).toBe(to);
    }
  });
  it("a period is one filter of two days, and it is the filter's own name again when it is one day", () => {
    const period = on("order_ts"), [entry] = entriesOf(period);
    expect(entriesOf(period).length).toBe(1);
    expect(asKind(entry, "day").map((p) => [p.id, p.type])).toEqual([["order_date", "date"]]);
    expect(filterInWords(entry, { from: "nothing" })).toBe("Dates, from – to");
    expect(filterInWords({ param: { ...entry.param, defaultValue: "{dataToday:minus 29 days}" }, to: { ...entry.to!, defaultValue: "{dataToday}" } }, { from: "nothing" })).toBe("Dates, from – to, starts with last 30 days");
  });
  it("a list that starts with all of them names none, also where the code says so with its *", () => {
    const list = (defaultValue?: unknown) => ({ param: { id: "runs", type: "integer", control: "multiselect", ...(defaultValue === undefined ? {} : { defaultValue }) } });
    for (const all of [undefined, "", "*", [], ["*"]]) {
      expect(startsWith(list(all).param)).withContext(JSON.stringify(all) ?? "nothing").toEqual([]);
      expect(filterInWords(list(all), { from: "nothing" })).toBe("List of choices");
    }
    expect(startsWith(list([1, 2]).param)).toEqual(["1", "2"]);
    expect(filterInWords(list([1, 2]), { from: "nothing" }, [{ value: 1, label: "Run 1" }])).toBe("List of choices, starts with Run 1, 2");
  });
  it("a list of one's own says of what type its values are", () => {
    expect(readList("5, 10=Ten").choices).toEqual([{ value: 5, label: "5" }, { value: 10, label: "Ten" }]);
    expect(["5, 10", "0.5, 1", "true=Yes, false=No", "01, 02", "Low, High", ""].map((t) => readList(t).type)).toEqual(["integer", "decimal", "boolean", "string", "string", "string"]);
    expect(writeList(readList(" DE = Germany ,US").choices)).toBe("DE=Germany, US");
  });
});

describe("FILTERS — the value a filter has on the canvas", () => {
  const channel: ParamMeta = { id: "channel", type: "string", control: "select" };
  it("is what it starts with, as the text a query is sent", () => {
    expect([startText({ type: "boolean" }), startText({ type: "boolean", control: "select" }), startText({ type: "string" }), startText({ type: "integer", defaultValue: 0 }), startText({ type: "string", defaultValue: ["a", "b,c"] })]).toEqual(["false", "", "", "0", "a,b\\,c"]);
    expect([shownValue({ type: "date" }, "{dataToday}", TODAY), shownValue({ type: "datetime" }, "{dataToday}", TODAY)]).toEqual([TODAY, `${TODAY}T00:00`]);
    expect(shownValue({ type: "date" }, "{dataToday:minus 11 months, startOf month}", undefined)).withContext("until the day is known").toBe("");
  });
  it("what is picked stays while another filter is worked on, and under its new name", () => {
    const picked = { channel: "web" };
    expect(valuesFor([channel], [channel], picked)).toBe(picked);
    expect(valuesFor([channel, { id: "day", type: "date", defaultValue: "{dataToday}" }], [channel], picked)).toEqual({ channel: "web", day: "{dataToday}" });
    expect(valuesFor([{ ...channel, id: "sold_by" }], [channel], picked)).toEqual({ sold_by: "web" });
    expect(valuesFor([], [channel], picked)).toEqual({});
  });
  it("another start is there at once, and so is the start of a filter that asks for something else", () => {
    const picked = { channel: "web" };
    expect(valuesFor([{ ...channel, defaultValue: "shop" }], [channel], picked)).toEqual({ channel: "shop" });
    expect(valuesFor([{ ...channel, control: "multiselect", defaultValue: [] }], [channel], picked)).toEqual({ channel: "" });
    expect(valuesFor([{ ...channel, type: "integer" }], [channel], picked)).toEqual({ channel: "" });
  });
  it("a canvas opens with what its filters start with", () => {
    const before = useCanvasStore.getState();
    const { filterValues: _picked, ...canvas } = before;
    before.loadCanvas({ ...canvas, widgets: [], parametersConfig: { parameters: [{ ...channel, defaultValue: "web" }, { id: "returns", type: "boolean" }] } });
    expect(useCanvasStore.getState().filterValues).toEqual({ channel: "web", returns: "false" });
    useCanvasStore.setState(before, true);
  });
});

describe("FILTERS — a filter as code gets another name", () => {
  const country = { id: "country", label: "Country", type: "string", control: "select" }, day = { id: "day", label: "Day", type: "date" };
  it("is the same filter when it stands in its place and asks for the same", () => {
    expect(renamedBetween([country, day], [{ ...country, id: "land", label: "Land" }, day])).toEqual({ country: "land" });
    expect(renamedBetween([country, day], [{ id: "land", type: "string", control: "select" }, day])).withContext("its label may go too").toEqual({ country: "land" });
  });
  it("is another one when it asks for something else, when there is one more or fewer, and when they only changed places", () => {
    expect(renamedBetween([country, day], [{ id: "least", type: "integer" }, day])).toEqual({});
    expect(renamedBetween([country, day], [day])).toEqual({});
    expect(renamedBetween([country, day], [day, country])).toEqual({});
  });
});

describe("FILTERS — the widgets that follow a filter", () => {
  const [channel] = on("channel"), period = entriesOf(on("order_ts"))[0];
  const free = byClicks("free"), other = byClicks("other", query([], { table: "customers" })), sql = widget("sql", { mode: "sql", sql: "SELECT 1" });
  it("a new filter is asked by every question by clicks on its table, and by no other", () => {
    const where = columnIn("shop.orders", "channel", SCHEMA);
    expect(widgetsToFilter({ param: channel }, where, [free, other, sql])).toEqual([{ widgetId: "free", condition: { column: "channel", operator: "equals", value: "${channel}" } }]);
    expect(widgetsToFilter(period, columnIn("shop.orders", "order_ts", SCHEMA), [free])).toEqual([{ widgetId: "free", condition: { column: "order_ts", operator: "between", value: "${order_date_from}", valueTo: "${order_date_to}" } }]);
    expect(widgetsToFilter({ param: { ...channel, control: "multiselect" } }, where, [free])).toEqual([{ widgetId: "free", condition: { column: "channel", operator: "in", value: "${channel}" } }]);
  });
  const FIELDS = cubeBindableMembers({
    table: "shop.order_lines",
    dimensions: [
      { name: "OrderedAt", type: "time", sql: "shop.orders.order_ts" }, { name: "Channel", type: "string", sql: "shop.orders.channel" }, { name: "OrderId", type: "number", sql: "${table}.order_id" },
      { name: "Buyer", type: "string", sql: '"Customers"."Name"' }, { name: "Shouted", type: "string", sql: "upper(shop.orders.channel)" },
    ],
    measures: [{ name: "Revenue", type: "sum", sql: "${table}.amount" }],
  }, "");
  const cube = (id: string, more: Partial<CubeSelection> = {}) => byClicks(id, query([], {
    kind: "cube", cubeId: "sales", table: "", groupBy: [], cubeSelection: { dimensions: ["Channel"], measures: ["Revenue"], segments: [], filters: [], granularities: {}, order: [], limit: null, ...more },
  }));
  it("a cube knows the column behind a field that is one", () => {
    expect(FIELDS.map((f) => f.column && `${f.column.table}|${f.column.column}`)).toEqual(["shop.orders|order_ts", "shop.orders|channel", "shop.order_lines|order_id", "Customers|Name", undefined, undefined]);
    expect(cubeBindableMembers({ table: '"Orders"', dimensions: [{ name: "Country", sql: '"Country"' }] }, "")[0].column).toEqual({ table: "Orders", column: "Country" });
  });
  it("a question to a cube follows a filter by the field that shows its column, once, and one that asks nothing yet with its first field", () => {
    const where = columnIn("shop.orders", "channel", SCHEMA), days = columnIn("shop.orders", "order_ts", SCHEMA);
    const bound = cube("bound", { paramBindings: [{ member: "Channel", param: "channel" }] }), empty = byClicks("empty", query([], { kind: "cube", cubeId: "sales", table: "" }));
    expect(widgetsToFilter({ param: channel }, where, [cube("cube"), bound, empty], () => FIELDS)).toEqual([{ widgetId: "cube", binding: { member: "Channel", param: "channel", operator: "equals", paramTo: undefined } }]);
    expect(widgetsToFilter({ param: { ...channel, control: "multiselect" } }, where, [cube("cube")], () => FIELDS)).toEqual([{ widgetId: "cube", binding: { member: "Channel", param: "channel", operator: "in", paramTo: undefined } }]);
    expect(widgetsToFilter(period, days, [cube("cube")], () => FIELDS)).toEqual([{ widgetId: "cube", binding: { member: "OrderedAt", param: "order_date_from", operator: "between", paramTo: "order_date_to" } }]);
    expect(widgetsToFilter({ param: channel }, columnIn("shop.customers", "segment", SCHEMA), [cube("cube")], () => FIELDS)).withContext("no field shows it").toEqual([]);
    expect(widgetsToFilter({ param: channel }, where, [cube("cube")])).withContext("a cube nobody has read").toEqual([]);
    const both = { parameters: [channel, ...on("order_ts")], columns: { order_date_from: { table: "shop.orders", column: "order_ts" } } };
    expect(bindingsFor(FIELDS, both, SCHEMA, DUCK).map((b) => [b.member, b.param, b.paramTo])).toEqual([["Channel", "channel", undefined], ["OrderedAt", "order_date_from", "order_date_to"]]);
  });
  it("a table of the default schema is the same with and without its name", () => {
    const plain = { param: { ...channel, id: "country" } }, on = { column: "Country", tables: ["Orders"] };
    for (const table of ["Orders", "main.Orders"]) expect(widgetsToFilter(plain, on, [cube("cube")], () => [{ name: "Land", type: "string", measure: false, column: { table, column: "Country" } }], "main").length).withContext(table).toBe(1);
  });
  it("a customer filters the orders too: they say whose they are by the same name", () => {
    expect(columnIn("shop.customers", "customer_id", SCHEMA).tables).toEqual(["shop.customers", "shop.orders"]);
    expect(columnOf({ param: channel }, undefined, SCHEMA, DUCK)).toEqual({ column: "channel", tables: ["shop.orders"] });
    expect(columnOf({ param: { ...channel, choices: [{ value: "web", label: "Web" }] } }, undefined, SCHEMA, DUCK)).toBeNull();
  });
  const ORDER_DATE = { table: "shop.orders", column: "order_ts" }, days = on("order_ts");
  const asked = (table: string, config: ParametersConfig) => conditionsFor({ schema: "shop", name: table.slice("shop.".length) }, config, SCHEMA, DUCK).filters;
  it("a new question is asked by the filters about its table, whatever they ask for, and by no other", () => {
    const both = { parameters: [channel, ...days], columns: { [days[0].id]: ORDER_DATE } };
    expect(asked("shop.orders", both)).toEqual([
      { column: "channel", operator: "equals", value: "${channel}" }, { column: "order_ts", operator: "between", value: "${order_date_from}", valueTo: "${order_date_to}" }]);
    expect(asked("shop.customers", both)).toEqual([]);
    expect(asked("shop.orders", { parameters: [...days, { id: "note", type: "string" }] })).toEqual([]);
    const [customer] = filterOnColumn(columnOfTable(CUSTOMERS, "customer_id"), CUSTOMERS, SCHEMA, DUCK, []);
    expect(asked("shop.orders", { parameters: [customer] }).map((c) => c.column)).toEqual(["customer_id"]);
  });
  it("a filter by a day and a time begins there: hardly a row is of that very minute", () => {
    const since: ParamMeta = { id: "since", type: "datetime" };
    expect(asked("shop.orders", { parameters: [since], columns: { since: ORDER_DATE } })).toEqual([{ column: "order_ts", operator: "greater_or_equal", value: "${since}" }]);
    expect(bindingsFor(FIELDS, { parameters: [since], columns: { since: ORDER_DATE } }, SCHEMA, DUCK).map((b) => [b.member, b.operator, b.param])).toEqual([["OrderedAt", "greater_or_equal", "since"]]);
    // − a filter by a day stays that day.
    expect(asked("shop.orders", { parameters: [{ id: "since", type: "date" }], columns: { since: ORDER_DATE } }).map((c) => c.operator)).toEqual(["equals"]);
  });
  it("a widget made from a table, and one that gets another table, start with them", () => {
    const before = useCanvasStore.getState();
    before.loadCanvas({ id: "c", name: "", description: "", connectionId: "", widgets: [], parametersConfig: { parameters: days, columns: { [days[0].id]: ORDER_DATE } }, dashboardSettings: {}, exportedReportCode: null });
    useCanvasStore.setState({ schema: { connectionId: "", info: SCHEMA } });
    const columnsAsked = () => useCanvasStore.getState().widgets.map((w) => w.dataSource?.visualQuery?.filters.map((c) => c.column));
    const id = useCanvasStore.getState().addWidgetFromTable("orders", "shop");
    useCanvasStore.getState().addWidgetFromTable("customers", "shop");
    expect(columnsAsked()).toEqual([["order_ts"], []]);
    askTable(id, CUSTOMERS, SCHEMA);
    expect(columnsAsked()).toEqual([[], []]);
    askTable(id, ORDERS, SCHEMA);
    expect(columnsAsked()).toEqual([["order_ts"], []]);
    useCanvasStore.setState(before, true);
  });
  it("a filter stays about its column under another name and with choices of one's own, and not once it asks for something else", () => {
    const before: ParametersConfig = { parameters: [channel, ...days], columns: { order_date_from: ORDER_DATE } };
    const after = (parameters: ParamMeta[], names: Record<string, string> = {}) => filtersAfter(before, parameters, names, SCHEMA, DUCK).columns;
    const CHANNEL = { table: "shop.orders", column: "channel" };
    expect(after([{ ...channel, id: "sold_by", choices: [{ value: "web", label: "Web shop" }] }], { channel: "sold_by" })).toEqual({ sold_by: CHANNEL });
    expect(after([{ id: "order_date", type: "date" }], { order_date_from: "order_date" })).toEqual({ order_date: ORDER_DATE });
    expect(after([{ id: "order_date", type: "decimal" }], { order_date_from: "order_date" })).toBeUndefined();
    expect(after([])).toBeUndefined();
  });
  const follows = query([{ column: "channel", operator: "equals", value: "${channel}" }, { column: "is_paid", operator: "equals", value: "true", switchParam: "only_paid" }], { limitParam: "top" });
  const reading = byClicks("reading", follows);
  it("what it was compared with can be compared with it for as long as it asks for something of the same sort", () => {
    const [channel] = on("channel"), asks = (kind: Parameters<typeof asKind>[1]) => asKind({ param: channel }, kind)[0];
    expect(FILTER_KINDS.filter(({ value }) => isSameSort(channel, asks(value))).map(({ value }) => value)).toEqual(["list", "text"]);
    expect([isSameSort(asks("day"), asks("moment")), isSameSort(asks("day"), asks("number"))]).toEqual([true, false]);
  });
  it("a widget reads a filter in a condition, a switch, a number of rows, its SQL or its script", () => {
    const ids = (name: string) => widgetsReading([name], [reading, free, widget("sql", { mode: "sql", sql: "SELECT ${top}" }), widget("script", { mode: "script", script: "ctx.params.top" })]).map((w) => w.id);
    expect([ids("channel"), ids("only_paid"), ids("top"), ids("chan")]).toEqual([["reading"], ["reading"], ["reading", "sql", "script"], []]);
  });
  it("when it goes, its conditions go; what a switch turned on is not asked", () => {
    expect(withoutFilter(follows, ["channel"]).filters).toEqual([follows.filters[1]]);
    expect(withoutFilter(follows, ["only_paid"]).filters).toEqual([follows.filters[0]]);
    expect(withoutFilter(follows, ["top"])).toEqual({ filters: follows.filters, limitParam: undefined });
    expect(withoutFilter(query([{ column: "order_ts", operator: "between", value: "${order_date_from}", valueTo: "${order_date_to}" }]), ["order_date_from", "order_date_to"]).filters).toEqual([]);
  });
  it("its new name is in every place that reads it, and in no name that only begins like it", () => {
    const names = { channel: "sold_by", top: "many" };
    const now = renamedIn(follows, names);
    expect([now.filters[0].value, now.filters[0].column, now.limitParam]).toEqual(["${sold_by}", "channel", "many"]);
    expect(renamedIn("${channel} ${channel__next_day} ${channels} channel", names)).toBe("${sold_by} ${sold_by__next_day} ${channels} channel");
    expect(renamedChoices([{ id: "city", type: "string", choices: "SELECT city FROM t WHERE c = ${channel}" }], names)[0].choices).toBe("SELECT city FROM t WHERE c = ${sold_by}");
  });
  it("several values are looked up, one is compared", () => {
    const many = withCondition(follows, "channel", true).filters!;
    expect([many[0].operator, many[1].operator]).toEqual(["in", "equals"]);
    expect(withCondition({ ...follows, filters: many }, "channel", false).filters).toEqual(follows.filters);
    const operators = (q: Partial<VisualQuery>) => q.cubeSelection?.paramBindings?.map((b) => b.operator);
    const bound = cube("cube", { paramBindings: [{ member: "Channel", param: "channel", operator: "equals" }, { member: "OrderId", param: "order", operator: "equals" }] });
    expect(operators(withCondition(bound.dataSource!.visualQuery!, "channel", true))).toEqual(["in", "equals"]);
  });
  it("about another column of its table, it is compared with that one; a question without it goes on unfiltered", () => {
    const [was, now] = ["channel", "status"].map((c) => columnIn("shop.orders", c, SCHEMA));
    const entry = { param: channel }, name = columnIn("Customers", "Name", SCHEMA);
    expect(withColumn(follows, entry, was, now).filters).toEqual([{ ...follows.filters[0], column: "status" }, follows.filters[1]]);
    expect(withColumn(follows, entry, was, name).filters).withContext("the name of a customer is no channel").toEqual([follows.filters[1]]);
    // A cube: by the field that shows the new column, or not at all. What a person bound to another field stays.
    const own = { member: "OrderId", param: "channel", operator: "equals" }, bound = { member: "Channel", param: "channel", operator: "equals" };
    const members = (paramBindings: typeof own[], to: typeof now) => withColumn(cube("cube", { paramBindings }).dataSource!.visualQuery!, entry, was, to, FIELDS).cubeSelection?.paramBindings?.map((b) => b.member);
    expect([members([bound, own], name), members([bound], now), members([own], name)]).toEqual([["OrderId", "Buyer"], [], undefined]);
  });
});

describe("FILTERS — a filter on a linked table", () => {
  const keyed = (name: string, columns: string[], links: Record<string, string> = {}) => ({
    ...table(name, Object.fromEntries(columns.map((c) => [c, /_id$/.test(c) ? "INTEGER" : "VARCHAR"])), [columns[0]]),
    foreignKeys: Object.entries(links).map(([from, to]) => ({ fkName: `fk_${name}_${from}`, fkColumnName: from, pkTableSchema: "shop", pkTableName: to, pkColumnName: `${to.slice(0, -1)}_id`, keySeq: 1 })),
  });
  // A parcel has two customers, equally near: who sent it and who gets it. A supplier has a country too, and it is another one.
  const SHOP = {
    notes: null, defaultSchema: "main", tables: [
      keyed("customers", ["customer_id", "country", "segment"]), keyed("products", ["product_id", "category", "supplier_id"], { supplier_id: "suppliers" }),
      keyed("orders", ["order_id", "customer_id", "status"], { customer_id: "customers" }), keyed("order_lines", ["line_id", "order_id", "product_id"], { order_id: "orders", product_id: "products" }),
      keyed("parcels", ["parcel_id", "sender_id", "receiver_id"], { sender_id: "customers", receiver_id: "customers" }), keyed("suppliers", ["supplier_id", "country"]),
    ],
  } as unknown as SchemaInfo;
  const links = (isSure: Links["isSure"] = () => true): Links => ({ schema: SHOP, rules: { keysAreUnique: true }, isSure });
  const of = (name: string) => SHOP.tables.find((t) => t.tableName === name)!;
  const asks = (name: string, filters: VisualQuery["filters"] = [], more: Partial<VisualQuery> = {}) => query(filters, { table: name, groupBy: [], ...more });
  const every = SHOP.tables.map((t) => byClicks(t.tableName, asks(t.tableName)));
  const [country] = filterOnColumn(columnOfTable(of("customers"), "country"), of("customers"), SHOP, DUCK, []), entry = { param: country };
  const onCountry = columnIn("shop.customers", "country", SHOP);
  const CUSTOMER = { from: ["customer_id"], table: "customers", tableSchema: "shop", key: ["customer_id"] }, ORDER = { from: ["order_id"], table: "orders", tableSchema: "shop", key: ["order_id"] };
  const byCountry = { column: "customer_country", operator: "equals", value: "${country}" }, linked = [{ name: "customer_country", column: "country", way: [CUSTOMER] }];

  it("on a customer narrows the orders and their lines by the shortest way; not the products, and not where two ways are as short", () => {
    const found = widgetsToFilter(entry, onCountry, every, undefined, "main", links());
    expect(found.map((f) => [f.widgetId, "reach" in f ? f.reach?.title : "its own"])).toEqual([["customers", "its own"], ["orders", "Customer"], ["order_lines", "Order › Customer"]]);
    expect(widgetsToFilter(entry, onCountry, every).map((f) => f.widgetId)).withContext("while nobody knows the links").toEqual(["customers"]);
    expect(widgetsToFilter(entry, columnIn("shop.customers", "gone", SHOP), every, undefined, "main", links()).map((f) => f.widgetId)).withContext("a column the customers do not have any more").toEqual(["customers"]);
    // The customer of an order line is the one its order names: that column is nearer than the customer's own.
    const [line] = widgetsToFilter({ param: { ...country, id: "customer" } }, columnIn("shop.customers", "customer_id", SHOP), [every[3]], undefined, "main", links());
    expect("reach" in line && [line.reach!.way, line.reach!.column]).toEqual([[ORDER], "customer_id"]);
  });
  it("stands in the question as a condition on the linked column, once more beside what the question has of that table", () => {
    const [, orders] = widgetsToFilter(entry, onCountry, every, undefined, "main", links());
    if (!("condition" in orders)) throw new Error("the orders ask by clicks");
    expect(following(asks("orders"), orders.condition, orders.reach, of("orders"))).toEqual({ filters: [byCountry], linked });
    const own = asks("orders", [], { linked: [{ ...linked[0], name: "land" }], groupBy: ["land"] });
    expect(following(own, orders.condition, orders.reach, of("orders"))).toEqual({ filters: [{ ...byCountry, column: "land" }], linked: own.linked });
    // A column of the question that is called so already keeps its name.
    const taken = asks("orders", [], { computed: [{ name: "customer_country", left: "order_id", operator: "+", right: "1" }] as VisualQuery["computed"] });
    expect(following(taken, orders.condition, orders.reach, of("orders")).filters[0].column).toBe("customer_country_2");
  });
  it("a new question on the orders starts with it, where nobody has to be asked first whether the link is right", () => {
    const config = { parameters: [country] }, start = (isSure?: Links["isSure"]) => conditionsFor({ schema: "shop", name: "orders" }, config, SHOP, DUCK, links(isSure));
    expect(start()).toEqual({ filters: [byCountry], linked });
    expect(start(() => false)).toEqual({ filters: [] });
    expect(conditionsFor({ schema: "shop", name: "parcels" }, config, SHOP, DUCK, links())).toEqual({ filters: [] });
  });
  it("about another column of the customers, the orders ask for that one; about a column they do not lead to, they go on without", () => {
    const orders = asks("orders", [byCountry, { column: "status", operator: "equals", value: "${country}" }], { linked });
    const now = (table: string, column: string) => withColumn(orders, entry, onCountry, columnIn(table, column, SHOP), [], "main", links());
    expect(now("shop.customers", "segment")).toEqual({ filters: [{ ...byCountry, column: "customer_segment" }, orders.filters[1]], linked: [...linked, { name: "customer_segment", column: "segment", way: [CUSTOMER] }] });
    expect(now("shop.orders", "status").filters![0]).withContext("a column of their own").toEqual({ ...byCountry, column: "status" });
    expect(now("shop.products", "category")).toEqual({ filters: [orders.filters[1]] });
    expect(isSameColumn(onCountry, columnIn("shop.suppliers", "country", SHOP))).withContext("the suppliers have a country too").toBeFalse();
    expect(isSameColumn(columnIn("shop.orders", "customer_id", SHOP), columnIn("shop.customers", "customer_id", SHOP))).toBeTrue();
  });
  it("what is picked by way of a link means that link: the receiver's country is not the sender's, and an order narrows its lines by its own", () => {
    const RECEIVER = { ...CUSTOMER, from: ["receiver_id"] }, rules = links().rules;
    const meant = (name: string, origin: Parameters<typeof reachesOf>[1]) => reachesOf(of(name), origin, SHOP, rules).meant.map((r) => [r.title, r.column]);
    expect(meant("parcels", { table: "shop.parcels", way: [RECEIVER], column: "country" })).toEqual([["Receiver", "country"]]);
    expect(meant("customers", { table: "shop.parcels", way: [RECEIVER], column: "country" })).withContext("the customers themselves").toEqual([["", "country"]]);
    expect(meant("order_lines", { table: "shop.orders", way: [CUSTOMER], column: "country" })).toEqual([["Order › Customer", "country"]]);
    expect(meant("orders", { table: "shop.order_lines", way: [ORDER, CUSTOMER], column: "country" })).toEqual([["Customer", "country"]]);
    const alone = { ...SHOP, tables: [of("orders")] };
    expect(reachesOf(of("orders"), { table: "shop.customers", way: [], column: "country" }, alone, rules).meant).withContext("the customers are gone since").toEqual([]);
  });
  it("on the canvas it is in the Filter list and in the SQL; taken off there, the link goes with it", () => {
    const before = useCanvasStore.getState();
    before.loadCanvas({ id: "c", name: "", description: "", connectionId: "", widgets: [], parametersConfig: { parameters: [country] }, dashboardSettings: {}, exportedReportCode: null });
    useCanvasStore.setState({ schema: { connectionId: "", info: SHOP } });
    const now = () => useCanvasStore.getState().widgets.map((w) => w.dataSource!), id = useCanvasStore.getState().addWidgetFromTable("order_lines", "shop");
    expect(now()[0].visualQuery!.filters).toEqual([byCountry]);
    ask(id, { filters: [] });
    expect([now()[0].visualQuery!.linked, now()[0].generatedSql!.includes("JOIN")]).toEqual([undefined, false]);
    // Put back by hand, as "Filter the others too" of the filter does, and only once.
    const [again] = widgetsToFilter(entry, onCountry, useCanvasStore.getState().widgets, undefined, "main", links());
    if ("condition" in again) { follow(again); follow(again); }
    expect(now()[0].visualQuery!.filters).toEqual([byCountry]);
    expect(now()[0].generatedSql!.replace(/\s+/g, " ")).toMatch(/LEFT JOIN .*LEFT JOIN .*WHERE .*country.* = \$\{country\}/);
    askTable(id, of("products"), SHOP);
    expect(now()[0].visualQuery!.filters).toEqual([]);
    askTable(id, of("orders"), SHOP);
    expect([now()[0].visualQuery!.filters, now()[0].visualQuery!.linked] as unknown[]).toEqual([[byCountry], linked]);
    useCanvasStore.setState(before, true);
  });

  describe("where no key says that a customer is there once, the database is asked", () => {
    const real = globalThis.fetch, before = useCanvasStore.getState();
    const LOOSE = { ...SHOP, tables: SHOP.tables.map((t) => ({ ...t, primaryKeyColumns: [], foreignKeys: [] })) } as SchemaInfo;
    /** The database says whether a customer is there twice, once the test lets it. */
    let answer: () => Promise<void>;
    /** A canvas on a database that was not asked yet, with a slicer on the customers' country. */
    const open = (connectionId: string, isTwice: boolean, parameters: ParamMeta[] = []) => {
      let say = () => {};
      const said = new Promise<void>((resolve) => { say = resolve; });
      globalThis.fetch = (async () => { await said; return { ok: true, json: async () => ({ data: isTwice ? [{ n: 2 }] : [], totalRows: 0 }) } as Response; }) as unknown as typeof fetch;
      answer = async () => { say(); await new Promise((resolve) => setTimeout(resolve, 5)); };
      const slicer = { ...byClicks("pick", asks("customers")), type: "slicer", displayConfig: { dslConfig: { field: "country" } } } as unknown as Widget;
      useCanvasStore.getState().loadCanvas({ id: "c", name: "", description: "", connectionId, widgets: [slicer], parametersConfig: { parameters }, dashboardSettings: {}, exportedReportCode: null });
      useCanvasStore.setState({ schema: { connectionId, info: LOOSE } });
      return useCanvasStore.getState().addWidgetFromTable("orders", "shop");
    };
    const queryOf = (id: string) => useCanvasStore.getState().widgets.find((w) => w.id === id)!.dataSource!.visualQuery!;
    const toOrders = () => { const [, orders] = widgetsToFilter(entry, onCountry, [every[0], ...useCanvasStore.getState().widgets.slice(1)], undefined, "main", { ...links(), schema: LOOSE }); if (!("condition" in orders)) throw new Error("the orders ask by clicks"); return orders; };
    afterEach(() => { globalThis.fetch = real; useCanvasStore.setState(before, true); });

    it("a filter stands in the question once it said yes, and never where it said no", async () => {
      for (const isTwice of [false, true]) {
        const id = open(`filter-${isTwice}`, isTwice, [country]);
        follow(toOrders());
        expect(queryOf(id).filters).withContext("not said yet").toEqual([]);
        await answer();
        expect(queryOf(id).filters).withContext(`there twice: ${isTwice}`).toEqual(isTwice ? [] : [byCountry]);
      }
    });
    it("not when the filter is gone by then, nor when the widget asks for something else", async () => {
      const id = open("filter-gone", false, [country]);
      follow(toOrders());
      useCanvasStore.setState({ parametersConfig: { parameters: [] } });
      await answer();
      expect(queryOf(id).filters).toEqual([]);
      const other = open("filter-other", false, [country]);
      follow(toOrders());
      askTable(other, LOOSE.tables.find((t) => t.tableName === "products")!, LOOSE);
      await answer();
      expect(queryOf(other).filters).toEqual([]);
    });
    it("a new widget on the orders asks by itself, and follows the filter then", async () => {
      open("filter-new", false, [country]);
      const id = addTable("orders", "shop");
      await answer();
      expect(queryOf(id).filters).toEqual([byCountry]);
    });
    it("the slicer's way is kept in the question once it said yes, so the published dashboard asks the same; never where it said no", async () => {
      for (const isTwice of [false, true]) {
        const id = open(`slicer-${isTwice}`, isTwice), settled = settlePicks(id);
        await answer(); await settled;
        expect(queryOf(id).slicedBy).withContext(`there twice: ${isTwice}`).toEqual(isTwice ? undefined : { country: { column: "country", way: [CUSTOMER] } });
      }
    });
    it("what the author said meanwhile stays, and a widget on another table is left alone", async () => {
      const id = open("slicer-said", false), settled = settlePicks(id);
      ask(id, { slicedBy: { country: null } });
      await answer(); await settled;
      expect(queryOf(id).slicedBy).toEqual({ country: null });
      const other = open("slicer-other", false), late = settlePicks(other);
      askTable(other, LOOSE.tables.find((t) => t.tableName === "products")!, LOOSE);
      await answer(); await late;
      expect(queryOf(other).slicedBy).toBeUndefined();
    });
  });
});
