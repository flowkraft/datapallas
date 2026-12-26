// The links between tables, as the Canvas finds them by itself (`lib/explore-data/linked-tables.ts`): the right ones, all of them on the
// three sample databases, and no wrong one. A wrong link puts somebody else's name beside an order; a link to a table that has the value
// twice counts the order twice.
import { nameOfLink } from "@/lib/explore-data/link-names";
import { isProven, whyNot } from "@/lib/explore-data/link-proof";
import { linkedColumn, withLinkedColumns, type Link, type LinkedColumn } from "@/lib/explore-data/linked-columns";
import { isOwnKeyOf, linksOf, waysFrom, type LinkRules, type ToldLink } from "@/lib/explore-data/linked-tables";
import { idBehind, isIdOfName, nameInstead } from "@/lib/explore-data/name-instead";
import { suggestedLayout } from "@/lib/explore-data/pivot-layout";
import { whatKeepsFromPublishing } from "@/lib/explore-data/publish-check";
import { ask, goneOf, takeOut } from "@/lib/explore-data/question-clicks";
import { columnsToTell, linksIn, linkTo, targetsOf, toldOf, whyNoLink, withoutTold, withTold } from "@/lib/explore-data/told-links";
import type { ComputedColumn } from "@/lib/explore-data/computed-columns";
import { clickOnName, columnsFor, fieldsOf, nextMeasure, saysGone, withAggregation, withoutName, withSum, type Measure } from "@/lib/explore-data/question-steps";
import { repeatedNumbersOf, wrongSumIn } from "@/lib/explore-data/repeated-numbers";
import { firstQuestion, whatNumberLacks, type ChartKind } from "@/lib/explore-data/smart-defaults";
import { hasValueTwice, saidValueTwice, valueTwiceSql } from "@/lib/explore-data/smart-defaults/probes";
import { keysAreUnique } from "@/lib/explore-data/sql-dialects";
import type { ForeignKeySchema, SchemaInfo, TableSchema } from "@/lib/explore-data/types";
import { factsOf, readWidgetData } from "@/lib/explore-data/widget-data";
import { requestOf } from "@/lib/explore-data/widget-request";
import { columnsWithTotal, problemOf, settle } from "@/lib/explore-data/widget-settings";
import { useCanvasStore, type VisualQuery, type Widget, type WidgetDisplayConfig, type WidgetType } from "@/lib/stores/canvas-store";
import { answer, rowsFor } from "./helpers/data-of";
import { CUBE_DEMO, DASH_DEMO, NORTHWIND, NORTHWIND_DUCKDB, tableNamed, tablesOf, withoutKeys } from "./fixtures/sample-schemas";

const KEYS: LinkRules = { keysAreUnique: true };
/** ClickHouse: what it calls a primary key is an order to sort by. */
const NO_PROMISE: LinkRules = { keysAreUnique: false };

/** Each link of a schema in one line: `orders.customer_id > customers`. A "?" says that the database is to be asked first. */
const allLinks = (schema: SchemaInfo, rules: LinkRules = KEYS): string[] => schema.tables.flatMap((t) =>
  linksOf(t, schema, rules).map(({ link, mustAsk }) => `${t.tableName}.${link.from.join("+")} > ${link.table}${link.key.join() === link.from.join() ? "" : `.${link.key.join("+")}`}${mustAsk ? " ?" : ""}`));
const from = (schema: SchemaInfo, table: string, rules: LinkRules = KEYS): string[] =>
  allLinks({ ...schema }, rules).filter((l) => l.startsWith(`${table}.`)).map((l) => l.slice(table.length + 1));
const shop = (text: string): SchemaInfo => ({ notes: null, defaultSchema: null, tables: tablesOf(text) });
const withForeignKeys = (schema: SchemaInfo, table: string, foreignKeys: ForeignKeySchema[]): SchemaInfo =>
  ({ ...schema, tables: schema.tables.map((t) => (t.tableName === table ? { ...t, foreignKeys } : t)) });

const NORTHWIND_LINKS = [
  "CustomerCustomerDemo.CustomerID > Customers", "CustomerCustomerDemo.CustomerTypeID > CustomerDemographics",
  "EmployeeTerritories.EmployeeID > Employees", "EmployeeTerritories.TerritoryID > Territories",
  "Order Details.OrderID > Orders", "Order Details.ProductID > Products",
  "Orders.EmployeeID > Employees", "Orders.CustomerID > Customers",
  "Products.CategoryID > Categories", "Products.SupplierID > Suppliers",
  "Territories.RegionID > Region",
];
const DASH_LINKS = [
  "crm_opportunities.customer_id > customers", "crm_opportunities.owner_employee_id > employees.employee_id",
  "customers.city_id > geo_cities",
  "employees.department_id > departments", "employees.city_id > geo_cities",
  "invoice_payments.invoice_id > invoices",
  "invoices.customer_id > customers", "invoices.order_id > orders", "invoices.subscription_id > subscriptions",
  "order_lines.order_id > orders", "order_lines.product_id > products",
  "orders.customer_id > customers", "orders.city_id > geo_cities", "orders.warehouse_id > warehouses",
  "payroll_lines.employee_id > employees", "rep_quotas.employee_id > employees",
  "stock_levels.product_id > products", "stock_levels.warehouse_id > warehouses",
  "stock_movements.product_id > products", "stock_movements.warehouse_id > warehouses",
  "subscription_changes.subscription_id > subscriptions", "subscriptions.customer_id > customers",
  "support_agents.employee_id > employees",
  "support_tickets.customer_id > customers", "support_tickets.order_id > orders", "support_tickets.agent_id > support_agents",
  "warehouses.city_id > geo_cities",
  "web_sessions.customer_id > customers", "web_sessions.order_id > orders",
];
const CUBE_LINKS = [
  "crm_deals.account_id > crm_accounts", "crm_deals.rep_id > crm_sales_reps",
  "erp_invoice_lines.invoice_id > erp_invoices", "erp_invoices.customer_id > erp_customers", "erp_payments.invoice_id > erp_invoices",
  "logistics_shipments.carrier_id > logistics_carriers", "logistics_shipments.origin_depot_id > logistics_depots.depot_id",
  "school_enrollments.student_id > school_students", "school_enrollments.course_id > school_courses",
  "shop_order_lines.order_id > shop_orders", "shop_order_lines.product_id > shop_products", "shop_orders.customer_id > shop_customers",
  "support_tickets.account_id > crm_accounts", "support_tickets.agent_id > support_agents",
];
const asked = (links: string[]) => links.map((l) => `${l} ?`);

describe("LINKED TABLES — every link of the three sample databases, and none besides", () => {
  it("Northwind, where every table has its key and none a foreign key", () => expect(allLinks(NORTHWIND)).toEqual(NORTHWIND_LINKS));
  it("the tables of the dashboard demos", () => expect(allLinks(DASH_DEMO)).toEqual(DASH_LINKS));
  it("the tables of the cubes, where two of them have the key customer_id", () => expect(allLinks(CUBE_DEMO)).toEqual(CUBE_LINKS));

  it("the names alone say the same where no key is declared, and the database is asked", () => {
    expect(allLinks(withoutKeys(DASH_DEMO))).toEqual(asked(DASH_LINKS));
    expect(allLinks(withoutKeys(CUBE_DEMO))).toEqual(asked(CUBE_LINKS));
  });
  it("Northwind in DuckDB, without a key: all but the one whose name fits no table", () => {
    const shopOnly = { ...NORTHWIND_DUCKDB, tables: NORTHWIND_DUCKDB.tables.filter((t) => /^[A-Z]/.test(t.tableName)) };
    expect([...allLinks(shopOnly)].sort()).toEqual(asked(NORTHWIND_LINKS.filter((l) => !l.includes("CustomerDemographics"))).sort());
  });
  it("the star schema beside it: the sales have their customer, product and employee, also in the view", () => {
    const star = ["customer_key > dim_customer ?", "product_key > dim_product ?", "employee_key > dim_employee ?"];
    expect(from(NORTHWIND_DUCKDB, "fact_sales")).toEqual(star);
    expect(from(NORTHWIND_DUCKDB, "vw_sales_detail")).withContext("and the sale itself").toEqual(["sales_key > fact_sales ?", ...star]);
    expect(allLinks(NORTHWIND_DUCKDB).filter((l) => l.startsWith("dim_") || l.startsWith("vw_monthly"))).toEqual([]);
  });
});

describe("LINKED TABLES — the rules, in their order", () => {
  const SMALL = shop(`
    orders (order_id): order_id INTEGER, customer_id INTEGER, ship_via INTEGER, amount DOUBLE
    customers (customer_id): customer_id INTEGER, name VARCHAR
    shippers (shipper_id): shipper_id INTEGER, name VARCHAR`);

  it("1. a declared foreign key links also what the names do not", () => {
    expect(from(SMALL, "orders")).toEqual(["customer_id > customers"]);
    const declared = withForeignKeys(SMALL, "orders", [{ fkName: "fk1", fkColumnName: "ship_via", pkTableName: "shippers", pkColumnName: "shipper_id", keySeq: 1 }]);
    expect(from(declared, "orders")).toEqual(["customer_id > customers", "ship_via > shippers.shipper_id"]);
  });
  it("1. and it wins over the names", () => {
    const archive = shop(`
      orders (order_id): order_id INTEGER, customer_id INTEGER
      customers (customer_id): customer_id INTEGER, name VARCHAR
      people (person_id): person_id INTEGER, name VARCHAR`);
    const declared = withForeignKeys(archive, "orders", [{ fkName: "fk1", fkColumnName: "customer_id", pkTableName: "people", pkColumnName: "person_id", keySeq: 1 }]);
    expect(from(declared, "orders")).toEqual(["customer_id > people.person_id"]);
  });
  it("1. to a column that is not the other table's key: declared, but the database is asked", () => {
    const declared = withForeignKeys(SMALL, "orders", [{ fkName: "fk1", fkColumnName: "ship_via", pkTableName: "shippers", pkColumnName: "name", keySeq: 1 }]);
    expect(from(declared, "orders")).toContain("ship_via > shippers.name ?");
  });
  it("1. to the table of that name in another schema, when the database says which", () => {
    const two: SchemaInfo = { notes: null, defaultSchema: "main", tables: [
      ...tablesOf("orders (order_id): order_id INTEGER, ref INTEGER\npeople (id): id INTEGER, name VARCHAR", "main"), ...tablesOf("people (id): id INTEGER, name VARCHAR", "crm")] };
    const to = (pkTableSchema?: string) => linksOf(tableNamed(two, "orders"), withForeignKeys(two, "orders", [{ fkName: "f", fkColumnName: "ref", pkTableSchema, pkTableName: "people", pkColumnName: "id" }]), KEYS);
    const linked = (schema: SchemaInfo) => linksOf(tableNamed(schema, "orders"), schema, KEYS).map((l) => l.link.tableSchema ?? "the default one");
    expect(linked(withForeignKeys(two, "orders", [{ fkName: "f", fkColumnName: "ref", pkTableSchema: "crm", pkTableName: "people", pkColumnName: "id" }]))).toEqual(["crm"]);
    expect(linked(withForeignKeys(two, "orders", [{ fkName: "f", fkColumnName: "ref", pkTableName: "people", pkColumnName: "id" }]))).toEqual(["the default one"]);
    expect(to("gone")).withContext("a schema nobody can see").toEqual([]);
  });
  it("1. a link that a person told is one too, and wins over a guess", () => {
    const told: ToldLink[] = [{ table: "orders", link: { from: ["ship_via"], table: "shippers", key: ["shipper_id"] } }];
    expect(from(SMALL, "orders", { ...KEYS, told })).toEqual(["customer_id > customers", "ship_via > shippers.shipper_id"]);
    const other: ToldLink[] = [{ table: "orders", link: { from: ["customer_id"], table: "shippers", key: ["shipper_id"] } }];
    expect(from(SMALL, "orders", { ...KEYS, told: other })).toEqual(["customer_id > shippers.shipper_id"]);
  });
  it("1. but not when its table or its column is gone", () => {
    const gone = (link: ToldLink["link"]): LinkRules => ({ ...KEYS, told: [{ table: "orders", link }] });
    expect(from(SMALL, "orders", gone({ from: ["ship_via"], table: "carriers", key: ["id"] }))).toEqual(["customer_id > customers"]);
    expect(from(SMALL, "orders", gone({ from: ["ship_via"], table: "shippers", key: ["id"] }))).toEqual(["customer_id > customers"]);
  });
  it("1. told of a column that is not the key there: the database is asked, today too, as it can have a value twice by now", () => {
    const byName: LinkRules = { ...KEYS, told: [{ table: "orders", link: { from: ["ship_via"], table: "shippers", key: ["name"] } }] };
    expect(from(SMALL, "orders", byName)).toContain("ship_via > shippers.name ?");
    expect(from(SMALL, "orders", { ...NO_PROMISE, told: [{ table: "orders", link: { from: ["ship_via"], table: "shippers", key: ["shipper_id"] } }] })).toContain("ship_via > shippers.shipper_id ?");
  });
  it("1. to a table without a key: the database is asked", () => {
    const people = shop("orders (order_id): order_id INTEGER, ref INTEGER\npeople (): id INTEGER, name VARCHAR");
    expect(from(people, "orders", { ...KEYS, told: [{ table: "orders", link: { from: ["ref"], table: "people", key: ["id"] } }] })).toEqual(["ref > people.id ?"]);
  });
  it("2. the key of exactly one other table, however the two write it", () => {
    expect(from(shop("Orders (Id): Id INTEGER, CustomerID INTEGER\ncustomers (customer_id): customer_id INTEGER, name VARCHAR"), "Orders")).toEqual(["CustomerID > customers.customer_id"]);
    expect(from(shop("orders (orderid): orderid INTEGER, customerid INTEGER\ncustomers (customerid): customerid INTEGER, name VARCHAR"), "orders")).toEqual(["customerid > customers"]);
  });
  it("2. the key is called id, and the column says whose: customer_id", () => {
    const rails = shop("orders (id): id INTEGER, customer_id INTEGER, billing_address_id INTEGER\ncustomers (id): id INTEGER, name VARCHAR\naddresses (id): id INTEGER, city VARCHAR");
    expect(allLinks(rails)).toEqual(["orders.customer_id > customers.id", "orders.billing_address_id > addresses.id"]);
  });
  it("3. of two tables with that key, the one of the same family", () => {
    expect(from(CUBE_DEMO, "shop_orders")).toEqual(["customer_id > shop_customers"]);
    expect(from(CUBE_DEMO, "erp_invoices")).toEqual(["customer_id > erp_customers"]);
    const people = shop("shop_orders (order_id): order_id INTEGER, customer_id INTEGER\nshop_people (customer_id): customer_id INTEGER, name VARCHAR\nerp_customers (customer_id): customer_id INTEGER, name VARCHAR");
    expect(from(people, "shop_orders")).withContext("also when it is called otherwise").toEqual(["customer_id > shop_people"]);
  });
  it("3. and none when no family says which", () => {
    const outside = { ...CUBE_DEMO, tables: [...CUBE_DEMO.tables, ...tablesOf("visits (visit_id): visit_id INTEGER, customer_id INTEGER", "cube_demo")] };
    expect(from(outside, "visits")).toEqual([]);
  });
  it("3. the one that is called like the key, before one that only shares it", () => {
    const details = shop("orders (order_id): order_id INTEGER, customer_id INTEGER\ncustomers (customer_id): customer_id INTEGER, name VARCHAR\ncustomer_notes (customer_id): customer_id INTEGER, note VARCHAR");
    expect(from(details, "orders")).toEqual(["customer_id > customers"]);
  });
  it("4. without a key to go by, the table whose name fits, and the database is asked", () => {
    expect(from(withoutKeys(SMALL), "orders")).toEqual(["customer_id > customers ?"]);
    expect(from(shop("orders (order_id): order_id INTEGER, customer_id INTEGER\nvw_customers () VIEW: customer_id INTEGER, name VARCHAR"), "orders")).toEqual(["customer_id > vw_customers ?"]);
  });
  it("4. a table that has the column, and another name, is not the one", () =>
    expect(from(shop("orders (): order_id INTEGER, customer_id INTEGER\nvisits (): visit_id INTEGER, customer_id INTEGER"), "orders")).toEqual([]));
  it("5. a role before the key", () => {
    expect(from(CUBE_DEMO, "logistics_shipments")).toContain("origin_depot_id > logistics_depots.depot_id");
    expect(from(shop("categories (category_id): category_id INTEGER, parent_category_id INTEGER, name VARCHAR"), "categories"))
      .withContext("to another row of the same table").toEqual(["parent_category_id > categories.category_id"]);
  });
  it("5. the key with the most words, before a shorter one it ends with", () =>
    expect(from(shop("moves (move_id): move_id INTEGER, bank_account_id INTEGER\naccounts (account_id): account_id INTEGER\nbank_accounts (bank_account_id): bank_account_id INTEGER"), "moves"))
      .toEqual(["bank_account_id > bank_accounts"]));
  it("6. else nothing is guessed", () => {
    expect(from(NORTHWIND, "Orders").join()).not.toContain("ShipVia");
    expect(from(NORTHWIND, "Employees")).toEqual([]);
    expect(allLinks(DASH_DEMO).join()).not.toContain("manager_id");
  });
});

describe("LINKED TABLES — the traps", () => {
  it("a table's own key says who it is, and not whom it belongs to", () => {
    for (const schema of [CUBE_DEMO, withoutKeys(CUBE_DEMO)]) {
      expect(from(schema, "shop_customers")).toEqual([]);
      expect(from(schema, "erp_customers")).toEqual([]);
    }
  });
  it("where a key promises nothing, the database is asked for every link", () => {
    expect(allLinks(CUBE_DEMO, NO_PROMISE)).toEqual(asked(CUBE_LINKS));
    const sorted = shop("orders (customer_id): order_id INTEGER, customer_id INTEGER\nvisits (visit_id): visit_id INTEGER, customer_id INTEGER");
    expect(from(sorted, "visits", NO_PROMISE)).withContext("orders are sorted by their customer, and that is no key").toEqual([]);
  });
  it("a code that is a key in no table links nothing", () => expect(allLinks(DASH_DEMO).join()).not.toContain("country_code"));
  it("a column called code, name or month is no key of another table", () => {
    const bare = shop("products (product_id): product_id INTEGER, code VARCHAR, name VARCHAR, month DATE\ncurrencies (code): code VARCHAR, name VARCHAR\nseasons (month): month DATE, season VARCHAR\nlabels (name): name VARCHAR");
    expect(from(bare, "products")).toEqual([]);
  });
  it("a key of two columns is no key by one of them", () => {
    expect(allLinks(DASH_DEMO).filter((l) => /> (stock_levels|payroll_lines|rep_quotas|order_lines)/.test(l))).toEqual([]);
    expect(from(shop("visits (id): id INTEGER, store_id INTEGER\nstores (store_id, year): store_id INTEGER, year INTEGER"), "visits")).toEqual([]);
  });
  it("a foreign key of two columns is used whole, in its order", () => {
    const LINES = shop("returns (return_id): return_id INTEGER, order_no INTEGER, line INTEGER\norder_lines (order_id, line_no): order_id INTEGER, line_no INTEGER, qty INTEGER");
    const fk = (keySeq: number, fkColumnName: string, pkColumnName: string): ForeignKeySchema => ({ fkName: "fk_line", fkColumnName, pkTableName: "order_lines", pkColumnName, keySeq });
    expect(from(withForeignKeys(LINES, "returns", [fk(2, "line", "line_no"), fk(1, "order_no", "order_id")]), "returns")).toEqual(["order_no+line > order_lines.order_id+line_no"]);
    expect(from(withForeignKeys(LINES, "returns", [fk(2, "line", "line_no")]), "returns")).withContext("only its second half is known").toEqual([]);
  });
  it("two foreign keys to one table are two links, also without names", () => {
    const trips = shop("trips (trip_id): trip_id INTEGER, start_at INTEGER, end_at INTEGER\nstops (stop_id): stop_id INTEGER, name VARCHAR");
    const fk = (fkColumnName: string, fkName?: string): ForeignKeySchema => ({ fkName, fkColumnName, pkTableName: "stops", pkColumnName: "stop_id", keySeq: 1 });
    for (const names of [["a", "b"], [undefined, undefined]]) {
      expect(from(withForeignKeys(trips, "trips", [fk("start_at", names[0]), fk("end_at", names[1])]), "trips")).toEqual(["start_at > stops.stop_id", "end_at > stops.stop_id"]);
    }
  });
  it("a number and a text are not the same key", () => {
    const mixed = (type: string) => shop(`orders (order_id): order_id INTEGER, customer_id ${type}\ncustomers (customer_id): customer_id INTEGER, name VARCHAR`);
    expect(from(mixed("BIGINT"), "orders")).toEqual(["customer_id > customers"]);
    expect(from(mixed("VARCHAR"), "orders")).toEqual([]);
  });
  it("a table of the same name in another schema is not looked at", () => {
    const both: SchemaInfo = { notes: null, defaultSchema: "main", tables: [...DASH_DEMO.tables, ...CUBE_DEMO.tables] };
    expect(allLinks(both)).toEqual([...DASH_LINKS, ...CUBE_LINKS]);
  });
});

describe("LINKED TABLES — the ways to them", () => {
  const ways = (schema: SchemaInfo, table: string, rules = KEYS, most?: number) => waysFrom(tableNamed(schema, table), schema, rules, most).map((w) => `${w.title} (${w.name})`);

  it("near tables first, and each under its own way", () =>
    expect(ways(DASH_DEMO, "orders")).toEqual([
      "Customer (customer)", "City (city)", "Warehouse (warehouse)", "Customer › City (customer_city)", "Warehouse › City (warehouse_city)",
    ]));
  it("a table two links away has the short name when no nearer one has it", () =>
    expect(ways(CUBE_DEMO, "shop_order_lines")).toEqual(["Order (order)", "Product (product)", "Order › Customer (customer)"]));
  it("a circle ends", () => {
    const circle = withForeignKeys(DASH_DEMO, "customers", [{ fkName: "f", fkColumnName: "account_manager_id", pkTableName: "invoices", pkColumnName: "invoice_id", pkTableSchema: "dash_demo", keySeq: 1 }]);
    const titles = ways(circle, "invoices", KEYS, 9);
    expect(titles.length).toBeGreaterThan(5);
    for (const way of waysFrom(tableNamed(circle, "invoices"), circle, KEYS, 9)) {
      const passed = ["invoices", ...way.links.map((l) => l.table)];
      expect(new Set(passed).size).withContext(way.title).toBe(passed.length);
    }
  });
  it("to another row of the same table it goes once", () => {
    const staff = shop("employees (employee_id): employee_id INTEGER, name VARCHAR, manager_employee_id INTEGER\nsales (sale_id): sale_id INTEGER, employee_id INTEGER");
    expect(ways(staff, "sales")).toEqual(["Employee (employee)", "Employee › Manager employee (manager_employee)"]);
    expect(ways(staff, "employees")).toEqual(["Manager employee (manager_employee)"]);
  });
  it("three links and no further, unless more are asked for", () => {
    const row = shop(["a (a_id): a_id INTEGER, b_id INTEGER", "b (b_id): b_id INTEGER, c_id INTEGER", "c (c_id): c_id INTEGER, d_id INTEGER", "d (d_id): d_id INTEGER, e_id INTEGER", "e (e_id): e_id INTEGER"].join("\n"));
    expect(ways(row, "a").length).toBe(3);
    expect(ways(row, "a", KEYS, 1)).toEqual(["B (b)"]);
  });
  it("a way with one link that must be asked for must be asked for", () => {
    const viewed = shop("lines (line_id): line_id INTEGER, order_id INTEGER\norders () VIEW: order_id INTEGER, customer_id INTEGER\ncustomers (customer_id): customer_id INTEGER, name VARCHAR");
    expect(waysFrom(tableNamed(viewed, "lines"), viewed, KEYS).map((w) => [w.name, w.toAsk.map((l) => l.table)]))
      .withContext("the key of the customers is a promise, that of the orders is none").toEqual([["order", ["orders"]], ["customer", ["orders"]]]);
    const loose = shop("lines (line_id): line_id INTEGER, order_id INTEGER\norders () VIEW: order_id INTEGER, customer_id INTEGER\ncustomers () VIEW: customer_id INTEGER, name VARCHAR");
    expect(waysFrom(tableNamed(loose, "lines"), loose, KEYS).map((w) => w.toAsk.map((l) => l.table))).withContext("each of them").toEqual([["orders"], ["orders", "customers"]]);
  });
  it("a table without a link has none", () => expect(ways(DASH_DEMO, "geo_cities")).toEqual([]));
});

describe("LINKED TABLES — what a link is called", () => {
  const called = (column: string, table: string) => nameOfLink({ from: [column], table, key: ["id"] });
  it("by the column, without the word that makes it a key", () => {
    expect(called("customer_id", "shop_customers")).toBe("customer");
    expect(called("CustomerID", "Customers")).toBe("customer");
    expect(called("customerid", "customers")).toBe("customer");
    expect(called("owner_employee_id", "employees")).toBe("owner_employee");
    expect(called("ReportsTo", "Employees")).toBe("reports_to");
    expect(called("fk_customer", "customers")).toBe("customer");
  });
  it("by the table, where the column only shortens its name or says nothing", () => {
    expect(called("ShipVia", "Shippers")).toBe("shipper");
    expect(called("cust_id", "customers")).toBe("customer");
    expect(called("ref", "geo_cities")).toBe("ref");
    expect(nameOfLink({ from: ["order_id", "line_no"], table: "order_lines", key: ["order_id", "line_no"] })).toBe("order_line");
  });
});

describe("LINKED TABLES — has a column a value twice?", () => {
  const lines = { schema: "shop", name: "order_lines" };
  it("the database looks for one value that stands twice, and gives no more than one row", () => {
    expect(valueTwiceSql(lines, ["order_id"], "duckdb")).toBe('SELECT "order_id" FROM "shop"."order_lines" WHERE "order_id" IS NOT NULL GROUP BY "order_id" HAVING COUNT(*) > 1\nLIMIT 1');
    expect(valueTwiceSql("lines", ["order_id"], "sqlserver")).toBe("SELECT TOP 1 [order_id] FROM [lines] WHERE [order_id] IS NOT NULL GROUP BY [order_id] HAVING COUNT(*) > 1");
    expect(valueTwiceSql("lines", ["order_id"], "oracle")).toMatch(/\nFETCH FIRST 1 ROWS ONLY$/);
  });
  it("a pair is one key: neither of the two has to stand once by itself", () => expect(valueTwiceSql("lines", ["order_id", "line_no"], "sqlite"))
    .toBe('SELECT "order_id", "line_no" FROM "lines" WHERE "order_id" IS NOT NULL AND "line_no" IS NOT NULL GROUP BY "order_id", "line_no" HAVING COUNT(*) > 1\nLIMIT 1'));
  it("ClickHouse alone does not keep the values of its primary key apart", () => {
    expect((["sqlite", "duckdb", "postgres", "mysql", "mariadb", "clickhouse", "sqlserver", "oracle", "db2"] as const).filter((d) => !keysAreUnique(d))).toEqual(["clickhouse"]);
  });

  describe("asked", () => {
    const real = globalThis.fetch;
    let asked: string[];
    const answers = (says: () => Promise<unknown>) => { globalThis.fetch = ((_: string, init: { body: string }) => { asked.push(JSON.parse(init.body).sql); return says(); }) as unknown as typeof fetch; };
    const rows = (data: unknown[]) => () => Promise.resolve({ ok: true, json: async () => ({ data }) });
    beforeEach(() => { asked = []; });
    afterEach(() => { globalThis.fetch = real; });

    it("a row back is a value that stands twice, and none is a key; each is asked once", async () => {
      answers(rows([{ order_id: 7 }]));
      expect(await hasValueTwice("twice-1", "lines", ["order_id"])).toBeTrue();
      expect(await hasValueTwice("twice-1", "lines", ["order_id"])).toBeTrue();
      expect(asked.length).toBe(1);
      answers(rows([]));
      expect(await hasValueTwice("twice-1", "lines", ["order_id", "line_no"])).withContext("another key of the same table").toBeFalse();
      expect(await hasValueTwice("twice-2", "lines", ["order_id"])).withContext("the same table of another connection").toBeFalse();
      expect(asked.length).toBe(3);
    });
    it("no answer is no answer: neither a yes nor a no", async () => {
      answers(() => Promise.resolve({ ok: false, status: 500, text: async () => "no such table", json: async () => ({}) }));
      expect(await hasValueTwice("twice-3", "lines", ["order_id"])).toBeNull();
      expect(saidValueTwice("twice-3", "lines", ["order_id"])).toBeNull();
    });
    it("the list does not wait for a slow database longer than ten seconds, and has the answer the next time", async () => {
      let answer = (_: unknown) => {};
      answers(() => new Promise((done) => { answer = done; }));
      const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
      jasmine.clock().install();
      try {
        let says: boolean | null | undefined;
        void hasValueTwice("twice-4", "lines", ["order_id"]).then((v) => { says = v; });
        jasmine.clock().tick(9_000); await settle();
        expect(says).toBeUndefined();
        jasmine.clock().tick(1_000); await settle();
        expect(says).toBeNull();
      } finally { jasmine.clock().uninstall(); }
      answer({ ok: true, json: async () => ({ data: [] }) });
      expect(await hasValueTwice("twice-4", "lines", ["order_id"])).toBeFalse();
      expect(asked.length).toBe(1);
    });
    it("what was said is known without asking again, and stays known while the database is asked once more", async () => {
      expect(saidValueTwice("twice-5", "lines", ["order_id"])).withContext("nobody asked").toBeNull();
      answers(rows([]));
      await hasValueTwice("twice-5", "lines", ["order_id"]);
      expect([saidValueTwice("twice-5", "lines", ["order_id"]), saidValueTwice("twice-5", "lines", ["line_no"]), saidValueTwice("twice-6", "lines", ["order_id"])]).toEqual([false, null, null]);
      jasmine.clock().install().mockDate(new Date(Date.now() + 6 * 60 * 1000));
      try {
        answers(() => new Promise(() => {}));
        void hasValueTwice("twice-5", "lines", ["order_id"]);
        expect([asked.length, saidValueTwice("twice-5", "lines", ["order_id"])]).toEqual([2, false]);
      } finally { jasmine.clock().uninstall(); }
    });
    it("a way can be used once the database has said of each link on it that nothing is there twice; else a sentence says why not", async () => {
      const link = (table: string, key: string): Link => ({ from: [key], table, key: [key] });
      const order = link("v_orders", "order_id"), owner = link("v_owners", "owner_id"), both = { toAsk: [order, owner] };
      expect([isProven("proof-1", { toAsk: [] }), isProven(null, { toAsk: [] }), isProven("proof-1", both), isProven(null, both)]).withContext("a key of the database needs no question").toEqual([true, true, null, null]);
      answers(rows([]));
      expect(await whyNot("proof-1", { toAsk: [order] }, "lines")).toBe("");
      expect([isProven("proof-1", { toAsk: [order] }), isProven("proof-1", both)]).toEqual([true, null]);
      answers(rows([{ owner_id: 7 }]));
      expect(await whyNot("proof-1", both, "lines")).toBe("Several rows of v_owners have the same owner_id, so its columns cannot stand beside one row of lines.");
      expect([isProven("proof-1", both), isProven("proof-1", { toAsk: [order] })]).toEqual([false, true]);
      answers(() => Promise.reject(new Error("gone")));
      expect(await whyNot("proof-2", { toAsk: [order] }, "lines")).toBe("The database did not say yet whether each order_id is only once in v_orders. Try it again in a moment.");
      expect(isProven("proof-2", { toAsk: [order] })).withContext("no answer is no promise").toBeNull();
    });
  });
});

describe("LINKED TABLES — what a column of one is called in a question", () => {
  const called = (short: string, column: string, taken: string[] = []) => linkedColumn([], short, column, taken).name;
  it("by its way and its own name, written as the database writes its names", () => {
    expect([called("customer", "country"), called("customer", "Country"), called("customer", "COUNTRY"), called("ship_country", "shortName"), called("customer", "Zip Code")])
      .toEqual(["customer_country", "CustomerCountry", "CUSTOMER_COUNTRY", "shipCountryShortName", "Customer Zip Code"]);
  });
  it("without saying a word twice", () => {
    expect([called("customer", "customer_name"), called("owner_employee", "employee_id"), called("order", "order_date"), called("shipper", "CompanyName")])
      .toEqual(["customer_name", "owner_employee_id", "order_date", "ShipperCompanyName"]);
  });
  it("never as something else is called already, whatever its capitals", () => {
    expect(called("customer", "customer_id", ["order_id", "customer_id"])).toBe("customer_customer_id");
    expect(called("customer", "country", ["Customer_Country"])).toBe("customer_country_2");
    expect(called("customer", "customer_id", ["customer_id", "customer_customer_id"])).toBe("customer_customer_id_2");
  });
});

describe("LINKED TABLES — the table as a question sees it", () => {
  const orders = tableNamed(DASH_DEMO, "orders"), ways = waysFrom(orders, DASH_DEMO, KEYS), way = (title: string) => ways.find((w) => w.title === title)!;
  const take = (title: string, column: string): LinkedColumn => linkedColumn(way(title).links, way(title).name, column, orders.columns.map((c) => c.columnName));
  it("its own columns, then the linked ones, each with the type it has at home and whose it is", () => {
    // Never empty at home, and still empty for an order without a customer.
    const always = { ...DASH_DEMO, tables: DASH_DEMO.tables.map((t) => (t === orders ? t : { ...t, columns: t.columns.map((c) => ({ ...c, isNullable: false })) })) };
    const seen = withLinkedColumns(orders, [take("Customer", "country_code"), take("Customer › City", "latitude")], always).columns;
    expect(seen.slice(0, orders.columns.length)).toEqual(orders.columns);
    expect(seen.slice(orders.columns.length).map((c) => [c.columnName, c.typeName, c.isNullable, c.linked])).toEqual([
      ["customer_country_code", "VARCHAR", true, { title: "Customer", column: "country_code" }],
      ["customer_city_latitude", "DECIMAL", true, { title: "Customer › City", column: "latitude" }],
    ]);
  });
  it("one that is gone from the database is no column any more", () => {
    const gone = [{ ...take("Customer", "country_code"), column: "land" }, { ...take("Customer", "country_code"), way: [{ ...way("Customer").links[0], table: "clients" }] }];
    expect(withLinkedColumns(orders, gone, DASH_DEMO).columns).toEqual(orders.columns);
  });
  it("the same one each time, and the table itself when there is none", () => {
    const linked = [take("Customer", "country_code")];
    expect(withLinkedColumns(orders, linked, DASH_DEMO)).toBe(withLinkedColumns(orders, linked, DASH_DEMO));
    expect(withLinkedColumns(orders, [], DASH_DEMO)).toBe(orders);
    expect(withLinkedColumns(tableNamed(DASH_DEMO, "invoices"), linked, DASH_DEMO).tableName).withContext("another table with the same columns linked").toBe("invoices");
  });
});

describe("LINKED TABLES — only sums that are right", () => {
  const lines = tableNamed(CUBE_DEMO, "shop_order_lines"), ways = waysFrom(lines, CUBE_DEMO, KEYS);
  const take = (title: string, column: string): LinkedColumn => {
    const way = ways.find((w) => w.title === title)!;
    return linkedColumn(way.links, way.name, column, lines.columns.map((c) => c.columnName));
  };
  const LINKED = [take("Order", "shipping_fee"), take("Product", "cost_price"), take("Order", "order_date"), take("Order", "status")];
  const question = (more: Partial<VisualQuery> = {}): VisualQuery => ({ kind: "table", table: "shop_order_lines", linked: LINKED, filters: [], summarize: [], groupBy: [], sort: [], ...more });
  const seen = (query: VisualQuery) => columnsFor(query, withLinkedColumns(lines, query.linked, CUBE_DEMO).columns);
  const offered = (aggregation: string, query = question()) => fieldsOf(aggregation, seen(query)).map((c) => c.columnName);
  const formula = (text: string): ComputedColumn => ({ name: "it", left: "", operator: "", right: "", formula: text });
  const step = (left: string, operator: string, right: string): ComputedColumn => ({ name: "it", left, operator, right });
  /** Which of the three can be taken of this calculated column. */
  const taken = (one: ComputedColumn) => ["SUM", "AVG", "MEDIAN"].filter((aggregation) => offered(aggregation, question({ computed: [one] })).includes("it"));
  const ALL = ["SUM", "AVG", "MEDIAN"];

  it("a number of a linked table is counted, the largest and the smallest of it are found, and it is never added up", () => {
    const own = ["order_id", "line_no", "product_id", "qty", "unit_price", "discount_pct"];
    for (const aggregation of ALL) expect(offered(aggregation)).withContext(aggregation).toEqual(own);
    for (const aggregation of ["COUNT", "COUNT DISTINCT", "MIN", "MAX"]) expect(offered(aggregation)).withContext(aggregation).toEqual([...own, "order_shipping_fee", "product_cost_price", "order_date", "order_status"]);
  });
  it("the quantity times the cost of the product is an amount of the line, and adds up", () => {
    for (const one of [step("qty", "*", "product_cost_price"), step("product_cost_price", "*", "qty"), step("unit_price", "/", "product_cost_price"),
      formula("(unit_price - product_cost_price) * qty"), formula("ROUND(qty * PRODUCT_COST_PRICE * (1 - discount_pct / 100), 2)"), formula("-(qty * product_cost_price)"),
      formula("IF(order_status = 'Delivered', qty * unit_price, 0)"), formula("IF(order_status = 'Delivered', 1, 0)"), formula("qty + 5"), formula("order_shipping_fee / qty")]) {
      expect(taken(one)).withContext(JSON.stringify(one)).toEqual(ALL);
    }
  });
  it("what is calculated from linked numbers alone is as wrong to add up as they are", () => {
    for (const one of [step("product_cost_price", "*", "2"), step("order_shipping_fee", "+", "product_cost_price"), formula("ROUND(order_shipping_fee, 0)"), formula("-order_shipping_fee"),
      formula("IF(qty > 2, order_shipping_fee, 0)"), formula("CASE(qty > 2, 0, qty > 1, order_shipping_fee, 1)"), formula("CASE(qty > 2, 0, order_shipping_fee)"),
      formula("DAYS(order_date, TODAY())"), formula("COALESCE(order_shipping_fee, 0)"), formula("order_shipping_fee * product_cost_price / 100")]) {
      expect(taken(one)).withContext(JSON.stringify(one)).toEqual([]);
    }
  });
  it("beside a number of the row it still comes once for each row: it has an average, and no sum", () => {
    for (const one of [step("unit_price", "-", "product_cost_price"), formula("qty * unit_price + order_shipping_fee"), formula("(unit_price + order_shipping_fee) * 2"),
      formula("(qty + order_shipping_fee) * (qty + product_cost_price)"), formula("COALESCE(unit_price, product_cost_price)"), formula("IF(qty > 1, unit_price, product_cost_price)")]) {
      expect(taken(one)).withContext(JSON.stringify(one)).toEqual(["AVG", "MEDIAN"]);
    }
  });
  it("the days from a date of the order to one of the row are a number of the row", () => {
    const shipments: TableSchema = { ...lines, columns: [...lines.columns, { columnName: "sent_on", typeName: "DATE", isNullable: true }] };
    const [one] = columnsFor({ computed: [formula("DAYS(order_date, sent_on)")] }, withLinkedColumns(shipments, LINKED, CUBE_DEMO).columns).slice(-1);
    expect([one.columnName, one.repeated]).toEqual(["it", undefined]);
  });
  it("a new number starts with one that adds up, and changing what is done with it leaves the wrong ones", () => {
    const only: TableSchema = { ...lines, columns: lines.columns.filter((c) => c.columnName === "qty") }, columns = withLinkedColumns(only, LINKED, CUBE_DEMO).columns;
    const [count, sum, average, other] = [0, 1, 2, 3].reduce<Measure[]>((all) => [...all, nextMeasure(all, columns, only)], []);
    expect([count.field, sum.aggregation, sum.field, average.aggregation, average.field, other.aggregation]).toEqual(["*", "SUM", "qty", "AVG", "qty", "COUNT DISTINCT"]);
    expect(withAggregation({ aggregation: "MAX", field: "order_shipping_fee" }, "SUM", columns, only)).toEqual({ aggregation: "SUM", field: "qty" });
    expect(withAggregation({ aggregation: "SUM", field: "qty" }, "MAX", columns, only).field).toBe("qty");
  });
  it("a question that asks for one all the same says why it has no answer", () => {
    const says = (aggregation: string, field: string, computed: ComputedColumn[] = []) => wrongSumIn(question({ computed, summarize: [{ aggregation: "COUNT", field: "*" }, { aggregation, field }] }));
    expect(says("SUM", "order_shipping_fee")).toBe("The sum of “Order: shipping_fee” would be wrong here. Several rows of shop_order_lines share one row of shop_orders, and each would count it again. Ask shop_orders for it, or take the largest or the smallest.");
    expect(says("avg", "product_cost_price")).toContain("The average of “Product: cost_price” would be wrong here.");
    expect(says("MEDIAN", "it", [step("product_cost_price", "*", "2")])).toBe("The median of “it” would be wrong here. It is calculated from numbers of linked tables only, and several rows of shop_order_lines share each of them.");
    expect(says("SUM", "it", [step("unit_price", "+", "order_shipping_fee")])).toBe("The sum of “it” would be wrong here. A number of a linked table is added in it, and several rows of shop_order_lines share that number. Multiply it by a number of shop_order_lines, or leave it out.");
    for (const [aggregation, field] of [["SUM", "qty"], ["MAX", "order_shipping_fee"], ["COUNT", "order_shipping_fee"], ["SUM", "it"], ["AVG", "sum"]]) {
      expect(says(aggregation, field, [step("qty", "*", "product_cost_price"), { ...step("unit_price", "+", "order_shipping_fee"), name: "sum" }])).withContext(`${aggregation} ${field}`).toBeNull();
    }
    expect(wrongSumIn({ ...question({ summarize: [{ aggregation: "SUM", field: "order_shipping_fee" }] }), linked: undefined })).toBeNull();
  });
});

describe("LINKED TABLES — a link that a person tells", () => {
  const orders = tableNamed(NORTHWIND, "Orders"), shipVia = orders.columns.find((c) => c.columnName === "ShipVia")!;
  const links = linksOf(orders, NORTHWIND, KEYS).map(({ link }) => link);
  const target = (schema: SchemaInfo, id: string, search = "") => targetsOf(shipVia, tableNamed(schema, "Orders"), schema, search).find((t) => t.id === id)!;
  const TOLD: ToldLink = { table: "Orders", link: { from: ["ShipVia"], table: "Shippers", key: ["ShipperID"] } };

  it("which column: those called like a key, then whole numbers, text, the rest; the row's own number late, and last what leads somewhere", () => {
    const table = tablesOf("t (t_id): t_id INTEGER, made TIMESTAMP, price DECIMAL, label VARCHAR, via INTEGER, currency_code VARCHAR, ref_id INTEGER, u_id INTEGER, paid BOOLEAN")[0];
    const told = columnsToTell(table, [{ from: ["u_id"], table: "users", key: ["u_id"] }], KEYS);
    expect(told.map((c) => c.column.columnName)).toEqual(["currency_code", "ref_id", "via", "label", "price", "t_id", "made", "paid", "u_id"]);
    expect(told.map((c) => c.to).filter(Boolean)).toEqual(["users"]);
    expect(columnsToTell(orders, links, KEYS).filter((c) => c.to).map((c) => `${c.column.columnName}: ${c.to}`).sort()).toEqual(["CustomerID: Customers", "EmployeeID: Employees"]);
  });
  it("where to: of each table the column that says which row it is, the likely one first, another kind and another schema after", () => {
    const ids = (schema: SchemaInfo) => targetsOf(shipVia, tableNamed(schema, "Orders"), schema).map((t) => t.id);
    expect(ids(NORTHWIND)[0]).toBe("Shippers.ShipperID");
    expect(ids(NORTHWIND)).withContext("the key of the table itself: an order can follow another one").toContain("Orders.OrderID");
    expect(ids(NORTHWIND)).withContext("a key of two columns is no place to lead to").not.toContain("Order Details.OrderID");
    const ofText = ids(NORTHWIND).indexOf("Customers.CustomerID");
    expect(ofText).withContext("text is not the number of a shipper").toBeGreaterThan(ids(NORTHWIND).indexOf("Suppliers.SupplierID"));
    // Nobody declared a key here, and a table of parcels in another schema is called alike.
    expect(ids(NORTHWIND_DUCKDB)[0]).toBe("Shippers.ShipperID");
    const two: SchemaInfo = { notes: null, defaultSchema: "main", tables: [...tablesOf("orders (order_id): order_id INTEGER, ship_via INTEGER\nzones (zone_id): zone_id INTEGER", "main"), ...tablesOf("shippers (shipper_id): shipper_id INTEGER", "old")] };
    expect(targetsOf(tableNamed(two, "orders").columns[1], tableNamed(two, "orders"), two).map((t) => t.id)).toEqual(["orders.order_id", "zones.zone_id", "old.shippers.shipper_id"]);
  });
  it("where to: a search finds every column of every table, but never the column itself", () => {
    expect(targetsOf(shipVia, orders, NORTHWIND, "shippers").map((t) => t.id)).withContext("its number first, the others in their order").toEqual(["Shippers.ShipperID", "Shippers.Phone", "Shippers.CompanyName"]);
    expect(targetsOf(shipVia, orders, NORTHWIND, "phone shipp").map((t) => t.id)).toEqual(["Shippers.Phone"]);
    expect(targetsOf(shipVia, orders, NORTHWIND, "shipvia")).toEqual([]);
    const zones = shop("orders (order_id): order_id INTEGER, via INTEGER\nzones (zone_id): size INTEGER, zone_id INTEGER"), [own] = zones.tables;
    expect(targetsOf(own.columns[1], own, zones, "zones").map((t) => t.id)).withContext("the key before the size").toEqual(["zones.zone_id", "zones.size"]);
  });
  it("what is told, by the names everybody else uses", () => {
    expect(linkTo(shipVia, orders, NORTHWIND, target(NORTHWIND, "Shippers.ShipperID"))).toEqual(TOLD);
    const two: SchemaInfo = { notes: null, defaultSchema: "main", tables: [...tablesOf("orders (order_id): order_id INTEGER, ref INTEGER", "main"), ...tablesOf("people (id): id INTEGER", "crm")] };
    const [main, crm] = two.tables, [there] = targetsOf(main.columns[1], main, two, "people"), [back] = targetsOf(crm.columns[0], crm, two, "orders order_id");
    expect(linkTo(main.columns[1], main, two, there)).toEqual({ table: "orders", link: { from: ["ref"], table: "people", tableSchema: "crm", key: ["id"] } });
    expect(linkTo(crm.columns[0], crm, two, back)).toEqual({ table: "people", tableSchema: "crm", link: { from: ["id"], table: "orders", key: ["order_id"] } });
  });
  it("told, ShipVia leads to the shippers; what an employee reports to leads to the same table", () => {
    const rules = { ...KEYS, told: [TOLD, { table: "Employees", link: { from: ["ReportsTo"], table: "Employees", key: ["EmployeeID"] } }] };
    expect(waysFrom(orders, NORTHWIND, rules, 1).map((w) => w.title).sort()).toEqual(["Customer", "Employee", "Shipper"]);
    expect(waysFrom(tableNamed(NORTHWIND, "Employees"), NORTHWIND, rules, 1).map((w) => w.links[0].table)).toEqual(["Employees"]);
  });

  describe("is checked at once", () => {
    const real = globalThis.fetch;
    let asked: string[];
    beforeEach(() => { asked = []; });
    afterEach(() => { globalThis.fetch = real; });
    const database = (isTwice: boolean) => { globalThis.fetch = (async (_: string, init: RequestInit) => { asked.push(String(init.body)); return { ok: true, json: async () => ({ data: isTwice ? [{ n: 2 }] : [], totalRows: 0 }) } as Response; }) as unknown as typeof fetch; };

    it("a number cannot be the same as a text, and nobody is asked", async () => {
      database(false);
      expect(await whyNoLink("told-kinds", shipVia, orders, target(NORTHWIND, "Shippers.CompanyName", "shippers"), KEYS)).toBe("ShipVia is a number, but CompanyName of Shippers is text: no value is in both.");
      expect(asked).toEqual([]);
    });
    it("the key of a table needs no question, any other column does", async () => {
      database(true);
      expect(await whyNoLink("told-key", shipVia, orders, target(NORTHWIND, "Shippers.ShipperID"), KEYS)).toBe("");
      expect(asked).toEqual([]);
      expect(await whyNoLink("told-twice", shipVia, orders, target(NORTHWIND, "Order Details.ProductID", "details product"), KEYS)).toBe("Several rows of Order Details have the same ProductID, so its columns cannot stand beside one row of Orders.");
      expect(asked).toHaveSize(1);
    });
    it("a key that promises nothing is asked about as well", async () => {
      database(true);
      expect(await whyNoLink("told-promise", shipVia, orders, target(NORTHWIND, "Shippers.ShipperID"), NO_PROMISE)).toContain("Several rows of Shippers have the same ShipperID");
      database(false);
      expect(await whyNoLink("told-once", shipVia, orders, target(NORTHWIND, "Shippers.ShipperID"), NO_PROMISE)).toBe("");
    });
  });

  it("a file on a disk: only what is a link counts, and nothing breaks", () => {
    expect(linksIn(JSON.stringify([TOLD]))).toEqual([TOLD]);
    const inCrm: ToldLink = { table: "a", tableSchema: "crm", link: { from: ["x", "y"], table: "b", tableSchema: "erp", key: ["x", "y"] } };
    expect(linksIn(JSON.stringify([inCrm]))).toEqual([inCrm]);
    for (const text of ["", "not json", "{}", "null", '"text"']) expect(linksIn(text)).withContext(text).toEqual([]);
    const wrong = [null, 7, {}, { table: "Orders" }, { ...TOLD, table: "" }, { ...TOLD, tableSchema: 3 }, { ...TOLD, link: { ...TOLD.link, table: undefined } }, { ...TOLD, link: { ...TOLD.link, from: [] , key: [] } },
      { ...TOLD, link: { ...TOLD.link, key: ["ShipperID", "Phone"] } }, { ...TOLD, link: { ...TOLD.link, key: [1] } }, { ...TOLD, link: { ...TOLD.link, from: "ShipVia" } }];
    expect(linksIn(JSON.stringify([...wrong, TOLD]))).toEqual([TOLD]);
  });
  it("a column leads to one table: told anew, the link before goes; one of another table or schema stays", () => {
    const other: ToldLink = { ...TOLD, link: { ...TOLD.link, table: "Suppliers", key: ["SupplierID"] } }, lines: ToldLink = { ...TOLD, table: "Lines" }, old: ToldLink = { ...TOLD, tableSchema: "old" };
    expect(withTold([TOLD, lines, old], other)).toEqual([lines, old, other]);
    expect(withoutTold([TOLD, lines, old], other)).toEqual([lines, old]);
    expect(toldOf({ name: "Orders" }, [TOLD, lines, old])).toEqual([TOLD]);
    expect(toldOf({ schema: "old", name: "Orders" }, [TOLD, lines, old])).toEqual([old]);
  });
});

describe("LINKED TABLES — the name instead of an id", () => {
  /** What is offered in place of a column: `Customer: CompanyName`. */
  const instead = (schema: SchemaInfo, table: string, id: string, { rules = KEYS, linked = [] }: { rules?: LinkRules; linked?: LinkedColumn[] } = {}) => {
    const own = tableNamed(schema, table), ways = waysFrom(own, schema, rules);
    const column = withLinkedColumns(own, linked, schema).columns.find((c) => c.columnName === id)!;
    const name = nameInstead(column, own, { ways, linked, rules });
    return name && `${name.way ? `${name.way.title}: ` : ""}${name.column}`;
  };
  const lent = (schema: SchemaInfo, table: string, title: string, column: string): LinkedColumn => {
    const way = waysFrom(tableNamed(schema, table), schema, KEYS).find((w) => w.title === title)!;
    return linkedColumn(way.links, way.name, column, tableNamed(schema, table).columns.map((c) => c.columnName));
  };
  it("the customer of an order, by the name of the customer", () => {
    expect(instead(NORTHWIND, "Orders", "CustomerID")).toBe("Customer: CompanyName");
    expect(instead(NORTHWIND, "Orders", "EmployeeID")).toBe("Employee: LastName");
    expect(instead(DASH_DEMO, "orders", "customer_id")).toBe("Customer: name");
    expect(instead(NORTHWIND_DUCKDB, "Orders", "CustomerID", { rules: NO_PROMISE })).toBe("Customer: CompanyName");
  });
  it("the number of the row itself, by its own name, also where no key is declared", () => {
    expect(instead(NORTHWIND, "Products", "ProductID")).toBe("ProductName");
    expect(instead(NORTHWIND_DUCKDB, "Products", "ProductID")).toBe("ProductName");
    expect(instead(shop("things (): id INTEGER, name VARCHAR"), "things", "id")).toBe("name");
  });
  it("nothing where nobody has a name, and for what is no id", () => {
    expect(instead(NORTHWIND, "Orders", "OrderID")).withContext("the name on the parcel is not that of the order").toBeUndefined();
    expect(instead(NORTHWIND, "Orders", "ShipVia")).withContext("nobody told yet where it leads").toBeUndefined();
    expect(instead(NORTHWIND, "Orders", "Freight")).toBeUndefined();
    expect(instead(NORTHWIND, "Products", "UnitPrice")).withContext("a price is not the product").toBeUndefined();
  });
  it("half of a key says nothing, neither here nor where both of them lead", () => {
    const seats = withForeignKeys(shop("bookings (id): id INTEGER, row_no INTEGER, seat_no INTEGER\nseats (row_no, seat_no): row_no INTEGER, seat_no INTEGER, name VARCHAR"), "bookings",
      [{ fkName: "s", fkColumnName: "row_no", pkTableName: "seats", pkColumnName: "row_no", keySeq: 1 }, { fkName: "s", fkColumnName: "seat_no", pkTableName: "seats", pkColumnName: "seat_no", keySeq: 2 }]);
    expect(from(seats, "bookings")).toEqual(["row_no+seat_no > seats"]);
    expect([instead(seats, "bookings", "row_no"), instead(seats, "seats", "row_no")]).toEqual([undefined, undefined]);
  });
  it("the number of a row that belongs to one other row: the name there", () => {
    const passports = withForeignKeys(shop("passports (person_id): person_id INTEGER, passport_name VARCHAR\npeople (person_id): person_id INTEGER, name VARCHAR"), "passports",
      [{ fkName: "p", fkColumnName: "person_id", pkTableName: "people", pkColumnName: "person_id", keySeq: 1 }]);
    expect(instead(passports, "passports", "person_id")).toBe("Person: name");
  });
  it("told where it leads, ShipVia has a name too", () => {
    const told: ToldLink[] = [{ table: "Orders", link: { from: ["ShipVia"], table: "Shippers", key: ["ShipperID"] } }];
    expect(instead(NORTHWIND, "Orders", "ShipVia", { rules: { ...KEYS, told } })).toBe("Shipper: CompanyName");
  });
  it("an id of a linked table: the name of its own row, or of the one that it leads to", () => {
    const id = lent(DASH_DEMO, "orders", "Customer", "customer_id"), city = lent(DASH_DEMO, "orders", "Customer", "city_id");
    expect(instead(DASH_DEMO, "orders", id.name, { linked: [id] })).toBe("Customer: name");
    expect(instead(DASH_DEMO, "orders", city.name, { linked: [city] })).toBe("Customer › City: city");
    const depot = lent(DASH_DEMO, "order_lines", "Order › Warehouse", "city_id");
    expect(instead(DASH_DEMO, "order_lines", depot.name, { linked: [depot] })).withContext("not the city of the customer").toBe("Order › Warehouse › City: city");
    const segment = lent(DASH_DEMO, "orders", "Customer", "segment");
    expect(instead(DASH_DEMO, "orders", segment.name, { linked: [segment] })).toBeUndefined();
  });
  it("the way back, because two customers can have one name: the id behind it", () => {
    const behind = (table: string, title: string, column: string) => {
      const id = idBehind(lent(DASH_DEMO, table, title, column), waysFrom(tableNamed(DASH_DEMO, table), DASH_DEMO, KEYS));
      return id && `${id.way ? `${id.way.title}: ` : ""}${id.column}`;
    };
    expect(behind("support_tickets", "Customer", "name")).toBe("customer_id");
    expect(behind("order_lines", "Order › Customer", "name")).withContext("two links away it is taken from there").toBe("Order › Customer: customer_id");
    expect(behind("support_tickets", "Customer", "segment")).withContext("many customers have one segment, and that is its use").toBeUndefined();
  });
  it("which group of a question only keeps those of one name apart", () => {
    const named = (name: string, ...[table, title, column]: [string, string, string]): LinkedColumn => ({ ...lent(DASH_DEMO, table, title, column), name });
    const lines = { table: "order_lines", linked: [named("name", "order_lines", "Order › Customer", "name"), named("id", "order_lines", "Order › Customer", "customer_id"), named("other", "order_lines", "Order", "customer_id")] };
    expect(["id", "other", "customer_id", "gone"].map((group) => isIdOfName(lines, group, "name"))).toEqual([true, false, false, false]);
    const tickets = { table: "support_tickets", linked: [named("name", "support_tickets", "Customer", "name"), named("segment", "support_tickets", "Customer", "segment")] };
    expect(["customer_id", "agent_id", "segment"].map((group) => isIdOfName(tickets, group, "name"))).toEqual([true, false, false]);
    expect(isIdOfName(tickets, "customer_id", "segment")).withContext("the segment is not what the customer is called").toBe(false);
    // In the table of the customers itself.
    expect([isIdOfName({ table: "customers" }, "customer_id", "name"), isIdOfName({ table: "Products" }, "ProductID", "ProductName")]).toEqual([true, true]);
    expect([isIdOfName({ table: "customers" }, "city_id", "name"), isIdOfName({ table: "customers" }, "name", "customer_id"), isIdOfName({ table: "Orders" }, "CustomerID", "ShipCountry")]).toEqual([false, false, false]);
  });
  it("a sorting key is not the key: ClickHouse orders that are sorted by customer are no customers", () => {
    const sorted = shop("orders (region_id): order_id INTEGER, region_id INTEGER, order_name VARCHAR");
    expect([isOwnKeyOf(sorted.tables[0], "region_id", NO_PROMISE), isOwnKeyOf(sorted.tables[0], "order_id", NO_PROMISE), isOwnKeyOf(sorted.tables[0], "region_id", KEYS)]).toEqual([false, true, true]);
    expect(instead(sorted, "orders", "region_id", { rules: NO_PROMISE })).toBeUndefined();
  });
});

describe("LINKED TABLES — a click on the name of a linked column", () => {
  const orders = tableNamed(DASH_DEMO, "orders"), toCustomer: Link = { from: ["customer_id"], table: "customers", tableSchema: orders.schemaName, key: ["customer_id"] };
  const toCity: Link = { from: ["city_id"], table: "geo_cities", tableSchema: orders.schemaName, key: ["city_id"] };
  const linked: LinkedColumn[] = [
    { name: "customer_segment", column: "segment", way: [toCustomer] }, { name: "customer_id_2", column: "customer_id", way: [toCustomer] },
    { name: "credit_limit", column: "credit_limit", way: [toCustomer] }, { name: "city_latitude", column: "latitude", way: [toCity] },
  ];
  const table = withLinkedColumns(orders, linked, DASH_DEMO), column = (name: string) => table.columns.find((c) => c.columnName === name)!;
  const query: VisualQuery = { table: "orders", tableSchema: orders.schemaName, filters: [], summarize: [{ aggregation: "COUNT", field: "*" }], groupBy: ["channel"], sort: [], linked };

  it("does what a click on one of the table does, and its number is never added up", () => {
    expect(linked.map(({ name }) => { const { does, says } = clickOnName(query, column(name), table); return [does, says]; })).toEqual([
      ["group", "Group by Customer: segment"], ["group", "Group by Customer: customer_id"], ["largest", "Add the maximum of Customer: credit_limit"], ["group", "Group by City: latitude"],
    ]);
    const added = { ...query, ...withSum(query, "credit_limit", "MAX") };
    expect([added.summarize[1], wrongSumIn(added), wrongSumIn({ ...query, ...withSum(query, "credit_limit") }) !== null]).toEqual([{ aggregation: "MAX", field: "credit_limit" }, null, true]);
    expect(clickOnName(added, column("credit_limit"), table)).toEqual({ isIn: true, does: "out", says: "Take Customer: credit_limit out of Summarize" });
    expect({ ...added, ...withoutName(added, "credit_limit") }).toEqual(query);
  });
});

describe("LINKED TABLES — wherever else a question is used", () => {
  const lines = tableNamed(CUBE_DEMO, "shop_order_lines"), ways = waysFrom(lines, CUBE_DEMO, KEYS), before = useCanvasStore.getState(), real = globalThis.fetch;
  const take = (title: string, column: string): LinkedColumn => {
    const way = ways.find((w) => w.title === title)!;
    return linkedColumn(way.links, way.name, column, lines.columns.map((c) => c.columnName));
  };
  const [FEE, STATUS, NAME] = [take("Order", "shipping_fee"), take("Order", "status"), take("Product", "name")];
  const question = (more: Partial<VisualQuery> = {}): VisualQuery => ({ kind: "table", table: "shop_order_lines", linked: [FEE, STATUS, NAME], filters: [], summarize: [], groupBy: [], sort: [], ...more });
  let made = 0;
  const widget = (type: WidgetType, visualQuery: VisualQuery, displayConfig: WidgetDisplayConfig = {}): Widget =>
    ({ id: `l${++made}`, type, gridPosition: { x: 0, y: 0, w: 6, h: 4 }, dataSource: { mode: "visual", visualQuery }, displayConfig, columns: null, shape: null });
  const canvas = (widgets: Widget[], schema: SchemaInfo = CUBE_DEMO, connectionId = "sample") => ({
    connectionId, schema: { connectionId, info: schema }, widgets, exploreSelections: [], filterValues: {}, parametersConfig: { parameters: [] }, dashboardSettings: {},
  });
  const load = (widgets: Widget[], schema?: SchemaInfo, connectionId?: string) => useCanvasStore.setState({ ...before, ...canvas(widgets, schema, connectionId) } as typeof before, true);
  const queryOf = (id: string) => useCanvasStore.getState().widgets.find((w) => w.id === id)!.dataSource!.visualQuery!;
  const seen = (query: VisualQuery) => withLinkedColumns(lines, query.linked, CUBE_DEMO);
  /** What is known of the rows of a list with these columns. `isSql`: a person wrote the same question as SQL. */
  const facts = (query: VisualQuery, rows: Record<string, unknown>[], isSql = false) => {
    const result = answer(rows), data = readWidgetData(result, query, seen(query))!;
    return factsOf({ ...data, dataSource: isSql ? { mode: "sql", sql: "SELECT" } : { mode: "visual", visualQuery: query }, ...(isSql ? { asks: query } : {}) }, result)!;
  };
  const flat = (sql: string | undefined) => (sql ?? "").replace(/\s+/g, " ").trim();
  const listed = question({ columns: ["order_id", "qty", "order_shipping_fee", "product_name"], computed: [{ name: "with_fee", left: "unit_price", operator: "+", right: "order_shipping_fee" }] });
  const ROWS = Array.from({ length: 40 }, (_, i) => ({ order_id: 1 + (i >> 2), qty: i % 5, order_shipping_fee: 4.5 + (i >> 2), product_name: `Product ${i % 6}`, with_fee: 20 + i }));
  afterEach(() => { useCanvasStore.setState(before, true); globalThis.fetch = real; });

  it("the rows behind a click: those of the question's own table, for the name of the linked one that was clicked", () => {
    const bars = widget("chart", question({ summarize: [{ aggregation: "SUM", field: "qty" }], groupBy: ["product_name", "order_status"], filters: [{ column: "qty", operator: "greater_than", value: "1" }] }));
    const { rowsSql, rowsFields } = requestOf(canvas([bars]), bars)!.written, sql = flat(rowsSql);
    expect(rowsFields).toEqual(["product_name", "order_status"]);
    expect(sql.slice(0, sql.indexOf(" FROM "))).withContext("each line once, with its own columns").not.toMatch(/product_name|status|\*$/);
    expect(sql).toMatch(/ FROM "shop_order_lines" LEFT JOIN .*"shop_products".* WHERE .*"qty" > 1 AND "product"\."name" = \$\{__drill_product_name\} AND "order"\."status" = \$\{__drill_order_status\}/);
  });

  it("the largest ones and the rest as Other: what adds up does, the largest fee of each does not", () => {
    const by = (aggregation: string, field: string, name: string) => {
      const query = question({ summarize: [{ aggregation, field }], groupBy: ["product_name"] });
      const f = facts(query, Array.from({ length: 60 }, (_, i) => ({ product_name: `Product ${i}`, [name]: i })));
      return [((settle("chart", { dslConfig: { type: "bar" } }, f).dslConfig as { topN?: number }).topN ?? 0) > 0, whatNumberLacks("pie", f, name)];
    };
    expect(by("SUM", "qty", "qty_sum")).toEqual([true, null]);
    expect(by("MAX", "order_shipping_fee", "order_shipping_fee_max")).toEqual([true, "sums or counts, not averages"]);
  });

  it("the totals of a list leave out a number that several rows share, and the published table is told so", () => {
    const f = facts(listed, ROWS);
    expect([...f.repeated]).toEqual(["order_shipping_fee", "with_fee"]);
    expect(columnsWithTotal({}, f)).toEqual(["qty"]);
    const plain = settle("tabulator", {}, f), totals = settle("tabulator", { ...plain, dslConfig: { ...(plain.dslConfig as object), totals: true }, columnSettings: { with_fee: { columnTitle: "With the fee" } } }, f);
    expect(plain.columnSettings).withContext("a table without totals has nothing to say of them").toBeUndefined();
    expect(totals.columnSettings).toEqual({ with_fee: { columnTitle: "With the fee", total: "none" }, order_shipping_fee: { total: "none" } });
    expect(settle("tabulator", totals, f)).withContext("said once").toBe(totals);
    const grouped = facts(question({ summarize: [{ aggregation: "MAX", field: "order_shipping_fee" }, { aggregation: "SUM", field: "qty" }], groupBy: ["product_name"] }), [{ product_name: "Pen", order_shipping_fee_max: 5, qty_sum: 9 }]);
    expect([[...grouped.repeated], columnsWithTotal({}, grouped)]).toEqual([[], ["qty_sum"]]);
    expect(repeatedNumbersOf({ ...listed, groupBy: ["order_shipping_fee"] })).withContext("each fee once").toEqual([]);
  });

  it("the same rows by a person's own SQL: no pie and no pivot counts the fee once for each line", () => {
    const f = facts(listed, ROWS, true), OWN = "a number that each row has for itself";
    expect((["pie", "waterfall", "bar"] as ChartKind[]).map((kind) => whatNumberLacks(kind, f, "order_shipping_fee"))).toEqual([OWN, OWN, null]);
    expect(whatNumberLacks("pie", f, "qty")).toBeNull();
    const laidOut = suggestedLayout(f);
    expect(laidOut.values).toEqual(["qty"]);
    const problem = problemOf("pivot", { dslConfig: { ...laidOut, values: ["qty", "order_shipping_fee"] } }, f)!;
    expect(problem.says).toBe("Several rows share “Order shipping fee”, a number of a linked table, and a pivot would count it again for each of them.");
    expect((problem.fix as unknown as { called: string }).called).toBe("Take “Order shipping fee” out");
    expect(problemOf("pivot", { dslConfig: { ...laidOut, values: ["order_shipping_fee"], aggregation: "maximum" } }, f)).withContext("the largest is right").toBeNull();
  });

  it("a copy asks the same, and what is changed in it stays in it", () => {
    const table = widget("tabulator", question({ columns: ["qty", "product_name", "order_status"] }));
    load([table]);
    const copy = useCanvasStore.getState().duplicateWidget(table.id);
    expect(queryOf(copy)).toEqual(queryOf(table.id));
    ask(copy, { columns: ["qty", "product_name"] });
    expect([copy, table.id].map((id) => queryOf(id).linked!.map((one) => one.name))).toEqual([["product_name"], ["order_shipping_fee", "order_status", "product_name"]]);
  });

  describe("shown as something else, a list starts with a question that is right", () => {
    let sent: string[];
    beforeEach(() => {
      sent = [];
      globalThis.fetch = ((_: string, init: { body: string }) => {
        const { sql } = JSON.parse(init.body); sent.push(sql);
        const row = /minv/.test(sql) ? { minv: "2024-01-01", maxv: "2024-01-20" } : { status: 4, name: 30, order_id: 900 };
        return Promise.resolve({ ok: true, json: async () => ({ data: [row] }) });
      }) as unknown as typeof fetch;
    });
    const first = (type: WidgetType, query: VisualQuery, rows: Record<string, unknown>[], connection: string, chart?: ChartKind) => firstQuestion(type, connection, query, facts(query, rows), chart);
    it("the different names are counted where they are, and the fewest are taken", async () => {
      const query = question({ columns: ["order_id", "product_name", "order_status"] });
      const asked = await first("chart", query, ROWS.map((r, i) => ({ order_id: r.order_id, product_name: r.product_name, order_status: ["Delivered", "Open"][i % 2] })), "first-1", "bar");
      expect([asked.groupBy, asked.summarize, asked.linked]).toEqual([["order_status"], [{ aggregation: "count", field: "*" }], query.linked]);
      expect(sent.map((sql) => /FROM "cube_demo"\."(\w+)"/.exec(sql)![1]).sort()).toEqual(["shop_orders", "shop_products"]);
      expect(sent.map((sql) => ["order_status", "status", "product_name", "name"].filter((column) => sql.includes(`"${column}"`)).join()).sort()).withContext("each by the name it has there, and no other").toEqual(["name", "status"]);
    });
    it("a date of the linked table is asked there how far it reaches", async () => {
      const DATE = take("Order", "order_date"), query = question({ linked: [DATE], columns: ["qty", "order_date"] });
      const asked = await first("trend", query, ROWS.map((r, i) => ({ qty: r.qty, order_date: `2024-01-${String(1 + (i % 20)).padStart(2, "0")}` })), "first-2");
      expect([asked.groupBy, asked.groupByBuckets]).toEqual([["order_date"], { order_date: "day" }]);
      expect(sent.length).toBe(1);
      expect(sent[0]).toMatch(/ FROM "cube_demo"\."shop_orders" WHERE "order_date" IS NOT NULL$/);
    });
    it("a second number is one that adds up, else the largest of what several rows share", async () => {
      const second = async (query: VisualQuery, connection: string) => (await first("chart", query, ROWS, connection, "combo")).summarize[1];
      expect(await second(question({ columns: ["order_shipping_fee", "qty", "product_name"] }), "first-3")).toEqual({ aggregation: "sum", field: "qty" });
      const rows = ROWS.map(({ product_name, order_shipping_fee }) => ({ product_name, order_shipping_fee })), only = question({ columns: ["product_name", "order_shipping_fee"] });
      const [, largest] = (await first("chart", only, rows, "first-4", "combo")).summarize;
      expect(largest).toEqual({ aggregation: "max", field: "order_shipping_fee" });
      expect(wrongSumIn({ ...only, summarize: [largest] })).toBeNull();
    });
  });

  describe("gone from the database", () => {
    const asks = question({ columns: ["qty", "product_name", "order_status"], filters: [{ column: "order_status", operator: "equals", value: "Open" }] });
    /** The tables of the shop after somebody changed one of them; `null`: it is gone. */
    const after = (name: string, change: ((table: TableSchema) => TableSchema) | null): SchemaInfo =>
      ({ ...CUBE_DEMO, tables: CUBE_DEMO.tables.flatMap((t) => (t.tableName !== name ? [t] : change ? [change(t)] : [])) });
    const without = (...columns: string[]) => (t: TableSchema): TableSchema => ({ ...t, columns: t.columns.filter((c) => !columns.includes(c.columnName)) });
    const said = (schema: SchemaInfo, query = asks) => { const gone = goneOf(canvas([], schema), widget("tabulator", query)); return gone && [gone.columns, saysGone(gone)]; };

    it("it is said of the table that lacks it, with what cannot be read without it", () => {
      expect(said(CUBE_DEMO)).toBeNull();
      expect(said(after("shop_orders", without("status")))).toEqual([["order_status"], "The table “shop_orders” has no column “status” any more."]);
      expect(said(after("shop_orders", null))).toEqual([["order_status"], "There is no table “shop_orders” any more."]);
      expect(said(after("shop_products", without("product_id")))).toEqual([["product_name"], "The table “shop_products” has no column “product_id” any more."]);
      expect(said(after("shop_order_lines", without("order_id")))).toEqual([["order_status"], "The table “shop_order_lines” has no column “order_id” any more."]);
      expect(said(after("shop_order_lines", without("order_id", "qty")), { ...asks, columns: ["qty", "order_status", "order_shipping_fee"] }))
        .toEqual([["qty", "order_shipping_fee", "order_status"], "The table “shop_order_lines” has no column “qty” any more. The table “shop_order_lines” has no column “order_id” any more."]);
      expect(said(after("shop_orders", without("shipping_fee")))).withContext("nobody asks for the fee").toBeNull();
    });
    it("one click takes out what cannot be read, and the join with it", () => {
      const table = widget("tabulator", asks);
      load([table], after("shop_orders", null));
      takeOut(table.id, goneOf(useCanvasStore.getState(), table)!.columns);
      expect([queryOf(table.id).columns, queryOf(table.id).filters, queryOf(table.id).linked!.map((one) => one.name)]).toEqual([["qty", "product_name"], [], ["product_name"]]);
      expect(goneOf(useCanvasStore.getState(), useCanvasStore.getState().widgets[0])).toBeNull();
    });
    it("Publish names it the same way", async () => {
      const table = widget("tabulator", asks);
      load([table], after("shop_orders", null));
      useCanvasStore.setState({ queryResults: { [table.id]: { result: null, loading: false, error: "no such table: shop_orders" } } });
      expect((await whatKeepsFromPublishing())!.says).toBe("The question of the table about shop_order_lines does not work: There is no table “shop_orders” any more.");
    });
  });

  it("Publish asks again whether a key that nobody promises is there once, and only then", async () => {
    const free = withoutKeys(CUBE_DEMO), sent: string[] = [];
    let twice = true;
    globalThis.fetch = ((_: string, init: { body: string }) => { sent.push(JSON.parse(init.body).sql); return Promise.resolve({ ok: true, json: async () => ({ data: twice ? [{ product_id: 7 }] : [] }) }); }) as unknown as typeof fetch;
    const table = widget("tabulator", question({ columns: ["qty", "product_name"], linked: [NAME] }));
    const stop = async (schema: SchemaInfo, connection: string, one = table) => {
      load([one], schema, connection);
      useCanvasStore.setState({ queryResults: { [one.id]: { result: answer(rowsFor(lines, 3)), loading: false, error: null } } });
      return (await whatKeepsFromPublishing())?.says ?? null;
    };
    expect([await stop(CUBE_DEMO, "publish-1"), sent.length]).withContext("a key of the database needs no question").toEqual([null, 0]);
    expect(await stop(free, "publish-2")).toBe("The numbers of the table about shop_order_lines would be wrong. Several rows of shop_products have the same product_id, so its columns cannot stand beside one row of shop_order_lines.");
    const sliced = widget("tabulator", question({ linked: undefined, columns: ["qty"], slicedBy: { status: { column: "status", way: STATUS.way } } }));
    expect(await stop(free, "publish-3", sliced)).withContext("by a slicer on a linked table").toContain("Several rows of shop_orders have the same order_id");
    twice = false;
    expect(await stop(free, "publish-4")).toBeNull();
    globalThis.fetch = (() => Promise.reject(new Error("gone"))) as unknown as typeof fetch;
    expect(await stop(free, "publish-5")).withContext("a database that does not say it is no reason to stop").toBeNull();
  });
});
