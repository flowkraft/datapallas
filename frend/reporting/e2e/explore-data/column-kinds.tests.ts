// What one column is, told by its name, its type and its values (`lib/explore-data/smart-defaults/classification.ts` and
// `probes.ts`): a key, a country, a date, a yes or no, a number to add up.

import {
  classifyColumn, hasLatLonColumns, hintOf, isCountry, isDatePart, isFK, isIdColumn, isLatitude, isLongitude, isPK, isState,
  isTemporalLike, splitDimsAndMeasures,
} from "@/lib/explore-data/smart-defaults";
import { formatOfCells } from "@/lib/explore-data/cell-format";
import { groupColumns, isMeasure } from "@/lib/explore-data/question-steps";
import type { ColumnSchema } from "@/lib/explore-data/types";
import { categoriesSchema, customersSchema, orderDetailsSchema, ordersSchema, productsSchema, warehouseLocationsColumns } from "./fixtures/northwind.fixture";
import { CUBE_DEMO, DASH_DEMO, tableNamed, withoutKeys } from "./fixtures/sample-schemas";

describe("Column classification", () => {
  it("'Discontinued' is classified as boolean", () => {
    const discontinuedCol = productsSchema.columns.find((c) => c.columnName === "Discontinued")!;
    expect(classifyColumn(discontinuedCol, productsSchema)).toBe("boolean");
  });

  it("'UnitPrice' is classified as measure", () => {
    const priceCol = productsSchema.columns.find((c) => c.columnName === "UnitPrice")!;
    expect(classifyColumn(priceCol, productsSchema)).toBe("measure");
  });

  it("'CategoryName' classified as category-low (8 distinct values)", () => {
    const categoryNameCol = categoriesSchema.columns.find((c) => c.columnName === "CategoryName")!;
    const kind = classifyColumn(categoryNameCol, categoriesSchema, { CategoryName: 8 });
    expect(kind).toBe("category-low");
  });

  it("a column where every row has its own is nothing to group by, until its values say otherwise", () => {
    const text = (columnName: string): ColumnSchema => ({ columnName, typeName: "VARCHAR", isNullable: true });
    expect(["invoice_no", "InvoiceNumber", "contact_email", "Phone"].map((name) => classifyColumn(text(name)))).toEqual(Array(4).fill("category-high"));
    expect([classifyColumn(text("status")), classifyColumn(text("invoice_no"), undefined, { invoice_no: 8 })]).toEqual(["category-low", "category-low"]);
  });
});

describe("Columns that name things and columns of numbers", () => {
  const split = (columns: ColumnSchema[]) => {
    const { dims, measures } = splitDimsAndMeasures(columns);
    return { names: dims.map((c) => c.columnName), numbers: measures.map((c) => c.columnName) };
  };
  it("a text and a date name, a number counts, and the number of an order does neither", () => {
    const { names, numbers } = split(ordersSchema.columns);
    expect(names).toEqual(jasmine.arrayContaining(["CustomerID", "OrderDate", "ShipCountry"]));
    expect(numbers).toEqual(jasmine.arrayContaining(["Freight"]));
    expect([...names, ...numbers]).not.toContain("OrderID");
  });
  it("a key is one in every way a database writes it, and a word that ends like one is none", () => {
    expect(["customer_id", "CustomerID", "customerId", "CUSTOMER_ID", "PostalCode", "id"].filter((name) => !isIdColumn(name))).toEqual([]);
    expect(["Paid", "is_valid", "grid", "Barcode", "monkey"].filter((name) => isIdColumn(name))).toEqual([]);
  });
  it("a yes or no names", () => expect(split(productsSchema.columns).names).toContain("Discontinued"));
  it("a table may have one kind only", () => {
    expect(split(customersSchema.columns).numbers).toEqual([]);
    expect(split(orderDetailsSchema.columns).names).toEqual([]);
  });
});

describe("ShipVia is correctly detected as an ID column (FK without '_id' suffix)", () => {
  it("isIdColumn('ShipVia', ordersSchema) returns true — FK detection uses schema metadata", () => {
    expect(isIdColumn("ShipVia", ordersSchema)).toBe(true);
  });

  it("isIdColumn('ShipCountry', ordersSchema) returns false — not an ID or FK", () => {
    expect(isIdColumn("ShipCountry", ordersSchema)).toBe(false);
  });
});

describe("A key of several columns", () => {
  const targets = tableNamed(DASH_DEMO, "sales_targets"), lines = tableNamed(DASH_DEMO, "order_lines");
  it("the month and the region of a target are a date and a name like any other", () => {
    expect(["month", "region"].filter((c) => isIdColumn(c, targets))).toEqual([]);
    expect(groupColumns(targets.columns, targets, "chart", 0).first.map((c) => c.columnName)).toEqual(["month", "region"]);
  });
  it("the number of a line is nothing to add up", () => {
    expect(isMeasure(lines.columns.find((c) => c.columnName === "line_no")!, lines)).toBeFalse();
    expect(isMeasure(lines.columns.find((c) => c.columnName === "qty")!, lines)).toBeTrue();
  });
  it("a text alone is the key of its row, and a date stays a date", () => {
    const of = (columnName: string, typeName: string) => isIdColumn(columnName, { tableName: "t", tableType: "TABLE", primaryKeyColumns: [columnName], columns: [{ columnName, typeName, isNullable: false }] });
    expect([of("ticker", "VARCHAR"), of("day", "DATE")]).toEqual([true, false]);
  });
  it("what a table is grouped by first is the same whether its database says the keys or not", () => {
    for (const schema of [DASH_DEMO, CUBE_DEMO]) {
      const first = (s: typeof schema) => s.tables.map((t) => [t.tableName, ...groupColumns(t.columns, t, "chart", 0).first.map((c) => c.columnName)].join(" "));
      expect(first(schema)).toEqual(first(withoutKeys(schema)));
    }
  });
});

describe("PK/FK primitives — detecting the structural roles of columns", () => {
  it("isPK('CustomerID', customersSchema) returns true — declared in primaryKeyColumns", () => {
    const col = customersSchema.columns.find((c) => c.columnName === "CustomerID")!;
    expect(isPK(col, customersSchema)).toBe(true);
  });

  it("isPK('CompanyName', customersSchema) returns false — not a PK", () => {
    const col = customersSchema.columns.find((c) => c.columnName === "CompanyName")!;
    expect(isPK(col, customersSchema)).toBe(false);
  });

  it("isFK('CustomerID', ordersSchema) returns true — FK to Customers", () => {
    const col = ordersSchema.columns.find((c) => c.columnName === "CustomerID")!;
    expect(isFK(col, ordersSchema)).toBe(true);
  });

  it("isFK('OrderDate', ordersSchema) returns false — regular column", () => {
    const col = ordersSchema.columns.find((c) => c.columnName === "OrderDate")!;
    expect(isFK(col, ordersSchema)).toBe(false);
  });
});

describe("splitDimsAndMeasures — excludes IDs from measures", () => {
  it("A mix of PK-looking INT + text + date + measure correctly separates dims from measures", () => {
    const mixedCols: ColumnSchema[] = [
      { columnName: "order_id",     typeName: "INTEGER",   isNullable: false },
      { columnName: "ship_country", typeName: "VARCHAR",   isNullable: true  },
      { columnName: "order_date",   typeName: "TIMESTAMP", isNullable: true  },
      { columnName: "freight",      typeName: "DECIMAL",   isNullable: true  },
    ];
    const { dims, measures } = splitDimsAndMeasures(mixedCols);
    expect(measures.map((c) => c.columnName)).toContain("freight");
    expect(measures.map((c) => c.columnName)).not.toContain("order_id");
    expect(dims.map((c) => c.columnName)).toContain("ship_country");
  });
});

describe("Countries and states by name: 'Ship*' / 'Billing*' / 'Customer*' geo prefixes", () => {
  it("'ShipCountry' is recognized as a country column", () => {
    const col: ColumnSchema = { columnName: "ShipCountry", typeName: "VARCHAR", isNullable: true };
    expect(isCountry(col)).toBe(true);
  });

  it("'BillingCountry' is recognized", () => {
    const col: ColumnSchema = { columnName: "BillingCountry", typeName: "VARCHAR", isNullable: true };
    expect(isCountry(col)).toBe(true);
  });

  it("'CustomerCountry' is recognized", () => {
    const col: ColumnSchema = { columnName: "CustomerCountry", typeName: "VARCHAR", isNullable: true };
    expect(isCountry(col)).toBe(true);
  });

  it("'country_code' is recognized (snake_case prefix)", () => {
    const col: ColumnSchema = { columnName: "country_code", typeName: "VARCHAR", isNullable: true };
    expect(isCountry(col)).toBe(true);
  });

  it("'OrderID' is NOT a country — no false positive on IDs", () => {
    const col: ColumnSchema = { columnName: "OrderID", typeName: "INTEGER", isNullable: false };
    expect(isCountry(col)).toBe(false);
  });

  // "region" is no longer a state word: on the demo data a region is a sales region (EMEA, NA, ...),
  // and read as a state it drew an empty US map. Northwind's ShipRegion holds US states and other
  // countries' regions alike; US states stay one choice away, in the map's Region setting.
  it("'ShipRegion' is NOT a state — a region is a category (D11)", () => {
    const col: ColumnSchema = { columnName: "ShipRegion", typeName: "VARCHAR", isNullable: true };
    expect(isState(col)).toBe(false);
  });

  it("'BillingState' is recognized", () => {
    const col: ColumnSchema = { columnName: "BillingState", typeName: "VARCHAR", isNullable: true };
    expect(isState(col)).toBe(true);
  });
});

describe("Latitude / Longitude detection — pin-map territory", () => {
  it("'Latitude' (DOUBLE) is detected", () => {
    const col: ColumnSchema = { columnName: "Latitude", typeName: "DOUBLE", isNullable: true };
    expect(isLatitude(col)).toBe(true);
  });

  it("'Longitude' (DOUBLE) is detected", () => {
    const col: ColumnSchema = { columnName: "Longitude", typeName: "DOUBLE", isNullable: true };
    expect(isLongitude(col)).toBe(true);
  });

  it("'HomeLatitude' is detected (prefix convention)", () => {
    const col: ColumnSchema = { columnName: "HomeLatitude", typeName: "DOUBLE", isNullable: true };
    expect(isLatitude(col)).toBe(true);
  });

  it("VARCHAR 'lat' is NOT latitude — type guard rejects non-numeric", () => {
    const col: ColumnSchema = { columnName: "lat", typeName: "VARCHAR", isNullable: true };
    expect(isLatitude(col)).toBe(false);
  });

  it("hasLatLonColumns finds both lat+lon in the warehouse fixture", () => {
    expect(hasLatLonColumns(warehouseLocationsColumns)).toBe(true);
  });
});

describe("What the values say", () => {
  const text = (columnName: string): ColumnSchema => ({ columnName, typeName: "VARCHAR", isNullable: true });
  const told = (columnName: string, ...values: string[]) => {
    const column = text(columnName);
    const semanticHint = hintOf(column, values);
    return semanticHint ? { ...column, semanticHint } : column;
  };

  it("a status is not a state, whatever its column is called", () => {
    expect(isState(told("state", "open", "paid", "shipped"))).toBe(false);
    expect(isState(told("state", "Texas", "Ohio"))).toBe(true);
    expect(isState(told("us_state", "TX", "OH"))).toBe(true);
    expect(isState(text("state"))).withContext("before the rows are there").toBe(true);
  });
  it("CA, DE and IN are states and countries both: the name decides", () => {
    expect(isCountry(told("country_code", "CA", "DE", "IN"))).toBe(true);
    expect(isState(told("country_code", "CA", "DE", "IN"))).toBe(false);
  });
  it("a sales region is a name like any other", () => {
    const region = told("region", "EMEA", "APAC", "LATAM");
    expect([isState(region), isCountry(region)]).toEqual([false, false]);
    expect(formatOfCells("region", ["EMEA", "APAC", "LATAM"])).toEqual({ format: "raw" });
  });
  it("a date in a text column has a number in it", () => {
    expect(isTemporalLike(told("order_month", "2026-01", "2026-02"))).toBe(true);
    expect(isTemporalLike(told("date", "soon", "later"))).toBe(false);
  });
  it("a year or a month kept as a number says when, an amount does not", () => {
    expect(isDatePart("order_year", [2024, 2025])).toBe(true);
    expect(isDatePart("month", [1, 12])).toBe(true);
    expect(isDatePart("month", [120, 340])).withContext("sales of the month").toBe(false);
    expect(isDatePart("quantity", [1, 2])).toBe(false);
  });
});
