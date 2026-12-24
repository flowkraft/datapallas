// The layout a pivot starts with (`autoPivotLayout`).

import { autoPivotLayout, MAX_PIVOT_CELLS } from "@/lib/explore-data/smart-defaults";
import type { ColumnSchema } from "@/lib/explore-data/types";
import {
  categoriesSchema, customersSchema, employeesCardinality, employeesSchema, productsCardinality, productsSchema,
} from "./fixtures/northwind.fixture";

describe("autoPivotLayout — builds default pivot rows/cols/values from table schema", () => {
  it("Employees (low-card dims, no non-ID measures) → dims to cols/rows, aggregation=count", () => {
    // employeesCardinality: EmployeeID=3, Title=2, City=3, Country=1
    // classifyColumn with cardinality + table schema:
    //   EmployeeID → "id" (PK — primaryKeyColumns)
    //   ReportsTo  → "id" (FK — foreignKeys; no _id suffix but FK schema wins)
    //   Title      → cardinality=2 → "boolean"
    //   City       → cardinality=3 → "category-low"
    //   Country    → cardinality=1 → "category-low" (1 < CATEGORY_LOW_MAX=50)
    //   BirthDate/HireDate → "temporal"
    // Employees has NO numeric non-ID columns → measures=[] → aggregation="count".
    // EmployeeID and ReportsTo look numeric but are both IDs (PK+FK) — they are
    // excluded from the measures pool by classifyColumn returning "id".
    // PK/FK columns are never aggregated as metrics.
    const layout = autoPivotLayout(employeesSchema, employeesCardinality);
    // Low-card dims → cols (Country card=1 or Title card=2 goes first)
    expect(layout.cols.length).toBeGreaterThanOrEqual(1);
    // No non-ID numeric measures → Count, not Sum
    expect(layout.aggregation).toBe("count");
    // No measures → empty values
    expect(layout.values).toEqual([]);
  });

  it("Categories (1 dim + no numeric measures) → dim to rows, aggregation=count", () => {
    // Categories: CategoryID (INTEGER, PK → "id"), CategoryName (VARCHAR), Description (CLOB → "text-free")
    // Only CategoryName is a valid dim candidate (non-ID, non-text-free)
    const layout = autoPivotLayout(categoriesSchema);
    expect(layout.rows.length).toBeGreaterThanOrEqual(1);
    expect(layout.aggregation).toBe("count");
  });

  it("Customers (no numeric measures) → aggregation=count, empty values", () => {
    const layout = autoPivotLayout(customersSchema);
    expect(layout.aggregation).toBe("count");
    expect(layout.values).toEqual([]);
  });

  it("Products with cardinality → dims sorted by cardinality, measures to values", () => {
    // productsCardinality: ProductID=20, ProductName=20, SupplierID=6, CategoryID=8, Discontinued=2
    // classifyColumn with cardinality:
    //   ProductID → "id" (PK)
    //   ProductName → "category-low" (card=20 < 50)
    //   SupplierID → "id" (FK)
    //   CategoryID → "id" (FK)
    //   Discontinued → "boolean" (BOOLEAN type)
    //   UnitPrice etc → "measure"
    const layout = autoPivotLayout(productsSchema, productsCardinality);
    // Discontinued(2) is boolean → valid dim, ProductName(20) is category-low → valid dim
    // Sorted by cardinality: Discontinued(2), ProductName(20)
    expect(layout.aggregation).toBe("sum");
    expect(layout.values.length).toBeGreaterThanOrEqual(1);
  });
});

describe("autoPivotLayout — which columns go on top", () => {
  it("Year (low-card) + Country + Revenue → year on COLUMNS, country on ROWS", () => {
    const cols: ColumnSchema[] = [
      { columnName: "year",    typeName: "INTEGER", isNullable: true },
      { columnName: "country", typeName: "VARCHAR", isNullable: true },
      { columnName: "revenue", typeName: "DECIMAL", isNullable: true },
    ];
    const cardinality = { year: 5, country: 20 };
    const layout = autoPivotLayout({ tableName: "test", tableType: "TABLE", primaryKeyColumns: [], columns: cols }, cardinality);
    expect(layout.cols).toEqual(["year"]);
    expect(layout.rows).toEqual(["country"]);
    expect(layout.values).toEqual(["revenue"]);
    expect(layout.aggregation).toBe("sum");
  });

  it("4+ dims → first 2 become columns, rest become rows", () => {
    const cols: ColumnSchema[] = [
      { columnName: "q",       typeName: "VARCHAR", isNullable: true },
      { columnName: "region",  typeName: "VARCHAR", isNullable: true },
      { columnName: "product", typeName: "VARCHAR", isNullable: true },
      { columnName: "channel", typeName: "VARCHAR", isNullable: true },
      { columnName: "revenue", typeName: "DECIMAL", isNullable: true },
    ];
    // The four dimensions' distinct counts, because this grid has to be drawable: without them
    // four dimensions are assumed to be 20 values each and the layout gives rows up (case 90b).
    const cardinality = { channel: 3, q: 4, region: 5, product: 10 };
    const layout = autoPivotLayout({ tableName: "test", tableType: "TABLE", primaryKeyColumns: [], columns: cols }, cardinality);
    expect(layout.cols).toEqual(["channel", "q"]);
    expect(layout.rows).toEqual(["region", "product"]);
    expect(layout.values).toEqual(["revenue"]);
  });

  it("4 dims and no distinct counts → trimmed to the cells a pivot will draw", () => {
    const cols: ColumnSchema[] = [
      { columnName: "q",       typeName: "VARCHAR", isNullable: true },
      { columnName: "region",  typeName: "VARCHAR", isNullable: true },
      { columnName: "product", typeName: "VARCHAR", isNullable: true },
      { columnName: "channel", typeName: "VARCHAR", isNullable: true },
      { columnName: "revenue", typeName: "DECIMAL", isNullable: true },
    ];
    const layout = autoPivotLayout({ tableName: "test", tableType: "TABLE", primaryKeyColumns: [], columns: cols });
    // 20 values assumed per unprobed dimension: four of them are 160,000 cells, so the
    // dimensions with the most values are dropped until the grid fits.
    expect(layout.cols.length).toBe(2);
    expect(layout.rows.length).toBe(1);
    expect(20 ** (layout.cols.length + layout.rows.length)).toBeLessThanOrEqual(MAX_PIVOT_CELLS);
  });

  it("No measures → aggregation falls back to 'count'", () => {
    const cols: ColumnSchema[] = [
      { columnName: "category", typeName: "VARCHAR", isNullable: true },
      { columnName: "sub_cat",  typeName: "VARCHAR", isNullable: true },
    ];
    const layout = autoPivotLayout({ tableName: "test", tableType: "TABLE", primaryKeyColumns: [], columns: cols });
    expect(layout.aggregation).toBe("count");
  });
});

describe("autoPivotLayout — nothing with few values", () => {
  it("one long list of names is better than an empty pivot", () => {
    const columns: ColumnSchema[] = [
      { columnName: "customer", typeName: "VARCHAR", isNullable: true }, { columnName: "revenue", typeName: "DECIMAL", isNullable: true },
    ];
    const layout = autoPivotLayout({ tableName: "t", tableType: "TABLE", primaryKeyColumns: [], columns }, { customer: 400 });
    expect([layout.rows, layout.cols, layout.values]).toEqual([["customer"], [], ["revenue"]]);
  });
});
