// The one list of columns that every step of a question opens (`lib/explore-data/column-list.ts`): what stands in it for each step, in which
// order, and what a search finds. The columns of the table come first; a table without a link gets the list it had before there were links.
import { columnGroups, findColumns, nameInList, type ColumnGroup, type Offered } from "@/lib/explore-data/column-list";
import { saidOfTables } from "@/lib/explore-data/link-names";
import { linkedColumn, withLinkedColumns, type LinkedColumn } from "@/lib/explore-data/linked-columns";
import { waysFrom } from "@/lib/explore-data/linked-tables";
import { columnsFor, fieldsOf, groupColumns, kindOf, withColumn, withLinkedInUse } from "@/lib/explore-data/question-steps";
import { nameOfRow } from "@/lib/explore-data/smart-defaults";
import { readWidgetData } from "@/lib/explore-data/widget-data";
import type { SchemaInfo } from "@/lib/explore-data/types";
import type { VisualQuery } from "@/lib/stores/canvas-store";
import { DASH_DEMO, NORTHWIND_DUCKDB, tableNamed, tablesOf } from "./fixtures/sample-schemas";

const RULES = { keysAreUnique: true };
const offered = (name: string, more: Partial<Offered> = {}, schema: SchemaInfo = DASH_DEMO): Offered => {
  const table = tableNamed(schema, name);
  return { table, own: table.columns, ways: waysFrom(table, schema, RULES), ...more };
};
const titles = (groups: ColumnGroup[]) => groups.map((g) => (g.isShut ? `(${g.title})` : g.title));
const names = (group: ColumnGroup | undefined) => group?.first.map(nameInList);
/** Each group in one line: its title and what a person sees of it. */
const said = (groups: ColumnGroup[]) => groups.map((g) => `${g.title}: ${names(g)!.join(", ")}${g.more.length > 0 ? ` +${g.more.length}` : ""}`);
const wayTo = (offer: Offered, title: string) => offer.ways!.find((w) => w.title === title)!;
const taken = (offer: Offered, title: string, column: string): LinkedColumn => linkedColumn(wayTo(offer, title).links, wayTo(offer, title).name, column, offer.table.columns.map((c) => c.columnName));

describe("COLUMN LIST — what stands in it", () => {
  const lines = offered("order_lines");
  it("the columns of the table as they are, then the tables one link away, then the farther ones, shut", () => {
    const groups = columnGroups(lines);
    expect(titles(groups)).toEqual(["order_lines", "Order", "Product", "(Order › Customer)", "(Order › City)", "(Order › Warehouse)", "(Order › Customer › City)", "(Order › Warehouse › City)"]);
    expect(names(groups[0])).toEqual(lines.table.columns.map((c) => c.columnName));
    expect(groups[0].more).toEqual([]);
  });
  it("a table without a link has its own columns and nothing else", () => {
    const cities = offered("geo_cities");
    expect(columnGroups(cities)).toEqual([{ id: "own", title: "geo_cities", first: cities.table.columns.map((column) => ({ id: column.columnName, column, table: cities.table })), more: [], isShut: false }]);
  });
  it("of a linked table the useful ones are in sight: its name, a country, what tells its rows apart, before dates, numbers and ids", () => {
    const customer = columnGroups(offered("orders")).find((g) => g.title === "Customer")!;
    expect(names(customer)).toEqual(["name", "country_code", "customer_type", "company_name", "segment"]);
    expect(customer.more.map(nameInList)).toContain("customer_id");
    expect(names(columnGroups(offered("Orders", {}, NORTHWIND_DUCKDB)).find((g) => g.title === "Customer"))).toEqual(["CompanyName", "Country", "ContactName", "ContactTitle", "City"]);
  });
  it("the name of a row is the plain one, else the one called like its table, else the first that says a name; never a number, a key, a linked one or the name of a part of it", () => {
    const tables = tablesOf(["books (book_id): book_id INTEGER, publisher_name VARCHAR, title VARCHAR", "Shippers (ShipperID): ShipperID INTEGER, CompanyName VARCHAR, Phone VARCHAR",
      "cities (city_id): city_id INTEGER, country_name VARCHAR, city_name VARCHAR", "people (name): name VARCHAR, job_title VARCHAR", "visits (visit_id): visit_id INTEGER, page_title INTEGER, city VARCHAR",
      "shops (shop_id): shop_id INTEGER, shop_name VARCHAR, name VARCHAR", "Employees (EmployeeID): EmployeeID INTEGER, FirstName VARCHAR, LastName VARCHAR, Title VARCHAR",
      "geo_cities (city_id): city_id INTEGER, country VARCHAR, city VARCHAR", "Orders (OrderID): OrderID INTEGER, ShipName VARCHAR, ShipCity VARCHAR", "clients (no): no INTEGER, ContactName VARCHAR, ContactTitle VARCHAR, CompanyName VARCHAR",
      "dim_customer (customer_key): customer_key INTEGER, customer_company_name VARCHAR, customer_country VARCHAR"].join("\n"));
    expect(tables.map((t) => nameOfRow(t)?.columnName)).toEqual(["title", "CompanyName", "city_name", "job_title", undefined, "name", "LastName", "city", undefined, "CompanyName", "customer_company_name"]);
    const orders = offered("orders"), linked = [taken(orders, "Customer", "name")];
    expect(nameOfRow(withLinkedColumns(orders.table, linked, DASH_DEMO))).withContext("the name of the customer is not that of the order").toBeUndefined();
  });
  it("a small table is there as a whole: one more is no list of its own", () => {
    const small: SchemaInfo = { notes: null, defaultSchema: null, tables: tablesOf(["a (a_id): a_id INTEGER, b_id INTEGER", "b (b_id): b_id INTEGER, k VARCHAR, l VARCHAR, m VARCHAR, n VARCHAR, o VARCHAR"].join("\n")) };
    const [, b] = columnGroups(offered("a", {}, small));
    expect([names(b), b.more]).toEqual([["k", "l", "m", "n", "o", "b_id"], []]);
  });
  it("numbers that only say which row it is never fill the places of useful ones", () => {
    const small: SchemaInfo = { notes: null, defaultSchema: null, tables: tablesOf(["a (a_id): a_id INTEGER, b_id INTEGER", "b (b_id): b_id INTEGER, c_id INTEGER, d_code VARCHAR, e_id INTEGER, f_id INTEGER, k VARCHAR, l VARCHAR"].join("\n")) };
    const [, b] = columnGroups(offered("a", {}, small));
    expect([names(b), b.more.map(nameInList)]).toEqual([["k", "l"], ["b_id", "c_id", "d_code", "e_id", "f_id"]]);
  });
  it("every row has an id of its own, the same each time", () => {
    const ids = columnGroups(lines).flatMap((g) => [...g.first, ...g.more].map((c) => c.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(jasmine.arrayContaining(["line_amount", "product.category", "customer.country_code", "warehouse_city.country"]));
  });
  it("what the question takes from a linked table already stands in its group by the name the question has for it, and in sight", () => {
    const linked = [taken(lines, "Order › Customer", "customer_id"), taken(lines, "Product", "product_id")];
    const own = withLinkedColumns(lines.table, linked, DASH_DEMO).columns;
    const groups = columnGroups({ ...lines, own, linked }), customer = groups.find((g) => g.title === "Order › Customer")!;
    expect(names(groups[0])).withContext("and not among the table's own").toEqual(lines.table.columns.map((c) => c.columnName));
    expect([customer.isShut, customer.first.at(-1)!.column.columnName]).toEqual([false, "customer_id"]);
    expect(customer.first.filter((c) => !c.isNew).map(nameInList)).withContext("the check mark is for this one, not for an own column of the same name").toEqual(["customer_id"]);
    expect(groups.find((g) => g.title === "Product")!.first.at(-1)!.column.columnName).withContext("the lines have a product_id themselves").toBe("product_product_id");
    // A guess that comes out differently today: the column the question has can still be picked.
    expect(names(columnGroups({ ...lines, own, linked, ways: [] })[0])!.slice(-2)).toEqual(["customer_id", "product_id"]);
  });
});

describe("COLUMN LIST — for each step", () => {
  const orders = offered("orders"), all = columnsFor({}, orders.table.columns);
  const measured = (fn: string) => columnGroups({ ...orders, own: fieldsOf(fn, all), offers: (c) => fieldsOf(fn, [c]).length > 0 });
  it("a sum, an average and a median are of the table's own numbers: no linked table is offered", () => {
    for (const fn of ["SUM", "AVG", "MEDIAN"]) expect(titles(measured(fn))).withContext(fn).toEqual(["orders"]);
  });
  it("what is counted, the smallest and the largest can be of a linked table", () => {
    for (const fn of ["COUNT", "COUNT DISTINCT", "MIN", "MAX"]) expect(titles(measured(fn))).withContext(fn).toContain("Customer");
  });
  it("a calculated column takes numbers, and a table without one is not there", () => {
    const groups = columnGroups({ ...offered("order_lines"), own: [], offers: (c) => kindOf(c) === "number" });
    expect(said(groups.slice(0, 2))).toEqual(["Order: subtotal, discount_amount, shipping_fee, tax_amount, total_amount +4", "Product: unit_cost, list_price, rating, product_id"]);
    expect(groups.every((g) => [...g.first, ...g.more].every((c) => kindOf(c.column) === "number"))).toBeTrue();
  });
  it("Group by: what has a button beside the list is not said twice, but a search finds it", () => {
    const { first, others } = groupColumns(all, orders.table, "chart", 0), offer = { ...orders, own: others, beside: first };
    expect(first.map((c) => c.columnName)).toContain("channel");
    expect(names(columnGroups(offer)[0])).not.toContain("channel");
    expect(names(findColumns(offer, "channel")[0])).toEqual(["channel"]);
  });
  it("where some numbers are usual and some are not, the others have a heading of their own", () => {
    const [total, id] = [all.find((c) => c.columnName === "total_amount")!, all.find((c) => c.columnName === "city_id")!];
    expect(said(columnGroups({ table: orders.table, own: [total], others: [id] }))).toEqual(["orders: total_amount", "Other columns: city_id"]);
  });
});

describe("COLUMN LIST — a search", () => {
  const lines = offered("order_lines"), find = (text: string, offer = lines) => said(findColumns(offer, text));
  it("finds a column in every table, also two and three links away, the nearer one first", () => {
    expect(find("country")).toEqual(["Order: country_code", "Order › Customer: country_code", "Order › City: country, country_code", "Order › Customer › City: country, country_code", "Order › Warehouse › City: country, country_code"]);
  });
  it("takes the words of the table and of the column together, as they are said in the steps", () => {
    for (const text of ["customer: name", "Customer name", "customers.name", "  CUSTOMER › name "]) expect(find(text)).withContext(text).toContain("Order › Customer: name, company_name");
    expect(find("product cat")).toEqual(["Product: category, subcategory"]);
  });
  it("who types a column means the column, before all of a table that is called so", () => {
    expect(find("product")[0]).toBe("order_lines: product_id");
    expect(find("warehouse")[0]).toBe("Order: warehouse_id");
    const shops: SchemaInfo = { notes: null, defaultSchema: null, tables: tablesOf(["sales (sale_id): sale_id INTEGER, region_id INTEGER, shop_id INTEGER", "regions (id): id INTEGER, name VARCHAR", "shops (shop_id): shop_id INTEGER, region VARCHAR"].join("\n")) };
    expect(find("region", offered("sales", {}, shops))).withContext("the region of the shop before all there is of a region").toEqual(["sales: region_id", "Shop: region", "Region: name, id"]);
    expect(find("name", offered("orders"))[0]).withContext("written in full it is the first").toBe("Customer: name, company_name");
  });
  it("finds nothing where nothing is called so, and the whole list for an empty box", () => {
    expect([find("zzz"), findColumns(lines, "  ")]).toEqual([[], columnGroups(lines)]);
  });
});

describe("COLUMN LIST — what a pick does to the question", () => {
  const orders = offered("orders"), name = taken(orders, "Customer", "name"), segment = taken(orders, "Customer", "segment");
  const question = (more: Partial<VisualQuery>): VisualQuery => ({ kind: "table", table: "orders", filters: [], summarize: [], groupBy: [], sort: [], ...more });
  it("a linked column nobody uses any more is not kept", () => {
    const linked = [name, segment], used = (more: Partial<VisualQuery>) => withLinkedInUse(question({ linked, ...more })).linked?.map((l) => l.name);
    expect(used({})).toBeUndefined();
    expect("linked" in withLinkedInUse(question({ linked }))).withContext("the question is the one it was before").toBeFalse();
    expect(used({ groupBy: ["customer_name"] })).toEqual(["customer_name"]);
    expect(used({ columns: ["order_id", "customer_segment"] })).toEqual(["customer_segment"]);
    expect(used({ filters: [{ column: "status", operator: "equals", value: "", valueColumn: "customer_segment" }] })).toEqual(["customer_segment"]);
    expect(used({ filters: [{ column: "customer_name", operator: "equals", value: "" }] })).withContext("a condition nobody finished yet").toEqual(["customer_name"]);
    expect(used({ summarize: [{ aggregation: "COUNT", field: "*", where: { column: "customer_segment", operator: "equals", value: "SMB" } }] })).toEqual(["customer_segment"]);
    expect(used({ sort: [{ column: "customer_name", direction: "ASC" }] })).toEqual(["customer_name"]);
    expect(used({ computed: [{ name: "a", left: "", operator: "", right: "", formula: "IF(Customer_Segment = 'SMB', 1, 0)" }] })).toEqual(["customer_segment"]);
    const written = question({ linked: [{ ...segment, name: "CustomerSegment" }], computed: [{ name: "a", left: "", operator: "", right: "", formula: "UPPER(customersegment)" }] });
    expect(withLinkedInUse(written)).withContext("a formula is not strict about capitals").toBe(written);
    expect(used({ computed: [{ name: "customer_name", left: "1", operator: "*", right: "2" }], groupBy: ["customer_name"] })).withContext("a calculated column of that name").toBeUndefined();
  });
  it("a list of all columns does not show the one that only a condition uses", () => {
    const table = withLinkedColumns(orders.table, [segment], DASH_DEMO), own = orders.table.columns.map((c) => c.columnName);
    const shown = (more: Partial<VisualQuery>) => readWidgetData(null, question({ linked: [segment], ...more }), table)!.columns.map((c) => c.columnName);
    const filters: VisualQuery["filters"] = [{ column: "customer_segment", operator: "equals", value: "SMB" }];
    expect(shown({ filters })).toEqual(own);
    expect(shown({ filters, computed: [{ name: "twice", left: "total_amount", operator: "*", right: "2" }] })).toEqual([...own, "twice"]);
    expect(shown({ columns: ["order_id", "customer_segment"], names: { customer_segment: "Segment" } })).toEqual(["order_id", "Segment"]);
  });
  it("in a list of rows it stands behind the table's own, and goes and comes without moving them", () => {
    const all = ["a", "b", "c"];
    expect(withColumn(["a", "b", "c", "customer_name"], all, "customer_name")).withContext("without it the list is the whole table again").toBeUndefined();
    expect(withColumn(["a", "b", "c", "customer_name"], all, "b")).toEqual(["a", "c", "customer_name"]);
    expect(withColumn(["a", "c", "customer_name"], all, "b")).toEqual(["a", "b", "c", "customer_name"]);
    expect(withColumn(["a", "c"], all, "customer_name")).toEqual(["a", "c", "customer_name"]);
    expect(withColumn(undefined, all, "customer_name")).toEqual(["a", "b", "c", "customer_name"]);
    expect(withColumn(["customer_name"], all, "customer_name")).withContext("the last one stays").toEqual(["customer_name"]);
    expect(withColumn(["customer_name"], all, "b")).withContext("clicked after it, it stands after it").toEqual(["customer_name", "b"]);
    expect(withColumn(["customer_name", "b"], all, "a")).withContext("somebody put it in front").toEqual(["customer_name", "b", "a"]);
  });
  it("the linked tables in a line of text", () => {
    expect([[], ["Customer"], ["Customer", "City"], ["A", "B", "C"], ["A", "B", "C", "D", "E"]].map((t) => saidOfTables(t))).toEqual(["", "Customer", "Customer and City", "A, B and C", "A, B, C and others"]);
  });
});
