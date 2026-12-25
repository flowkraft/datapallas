// ═══════════════════════════════════════════════════════════════════════════
// Northwind Product Inventory cube
// ═══════════════════════════════════════════════════════════════════════════
//
// Cube source: Products
// Connection: rbt-sample-northwind-sqlite-4f2
//
// Entire point: manage the product catalog and stock — what we have, what's
// running low, who supplies it, what's our inventory worth.
//
// Different grain than the Sales cube — one row per product (not one row per
// sale) — so it answers questions the Sales cube cannot answer naturally:
//   - "Which products are low stock?"
//   - "What is the dollar value of stock on hand?" (THE inventory KPI)
//   - "Which suppliers have the most products?"
//   - "Average unit price by category?"
//   - "How many products are discontinued?"
//
// JOIN graph (only L1 joins):
//
//   Products (cube source)
//     ├── Categories (L1, manyToOne)
//     └── Suppliers  (L1, manyToOne)
// ═══════════════════════════════════════════════════════════════════════════

cube {
  table '"Products"'
  label 'Northwind Product Inventory'
  description 'Product catalog with stock levels, categories and suppliers'
  currency 'USD'

  // ── Dimensions: Products (cube source) ─────────────────────────────────
  dimension('ProductID') {
    label 'Product ID'
    description 'Unique product identifier'
    sql '"ProductID"'
    type 'number'
    primaryKey true
  }
  dimension('ProductName') {
    label 'Product Name'
    description 'Name of the product'
    sql '"ProductName"'
    type 'string'
  }
  dimension('QuantityPerUnit') {
    label 'Pack Size'
    description 'Quantity per package (e.g. "10 boxes x 20 bags")'
    sql '"QuantityPerUnit"'
    type 'string'
  }
  dimension('Discontinued') {
    label 'Discontinued'
    description '1 if the product is no longer sold, 0 if active'
    sql '"Discontinued"'
    type 'number'
    // The column holds 0 and 1; a person filtering wants Active and Discontinued. The second
    // column is the label, the first is what the filter binds.
    choices 'SELECT 0 AS value, \'Active\' AS label UNION ALL SELECT 1, \'Discontinued\''
  }
  dimension('UnitsInStock') {
    label 'Units In Stock'
    description 'Current inventory count'
    sql '"UnitsInStock"'
    type 'number'
  }
  dimension('UnitsOnOrder') {
    label 'Units On Order'
    description 'Units currently on order from suppliers'
    sql '"UnitsOnOrder"'
    type 'number'
  }
  dimension('ReorderLevel') {
    label 'Reorder Level'
    description 'Minimum stock threshold before reordering (may be NULL)'
    sql '"ReorderLevel"'
    type 'number'
  }
  dimension('UnitPrice') {
    label 'Unit Price'
    description 'Catalog price per unit'
    sql '"UnitPrice"'
    type 'number'
  }

  // ── Dimensions: Categories (L1 join) ───────────────────────────────────
  dimension('CategoryName') {
    label 'Category'
    description 'Product category name'
    sql '"Categories"."CategoryName"'
    type 'string'
  }

  // ── Dimensions: Suppliers (L1 join) ────────────────────────────────────
  dimension('SupplierName') {
    label 'Supplier'
    description 'Supplier company name'
    sql '"Suppliers"."CompanyName"'
    type 'string'
  }
  dimension('SupplierCountry') {
    label 'Supplier Country'
    description 'Country where the supplier is based (sourcing strategy / compliance)'
    sql '"Suppliers"."Country"'
    type 'string'
  }
  dimension('SupplierCity') {
    label 'Supplier City'
    description 'City where the supplier is based (concentration-risk analysis)'
    sql '"Suppliers"."City"'
    type 'string'
  }

  // ── Measures ────────────────────────────────────────────────────────────
  // Most measures here are designed for category / supplier grain. At
  // per-product grain (grouping by ProductID or ProductName) they degenerate:
  // ProductCount/UniqueSuppliers always = 1, AvgUnitPrice = the product's own
  // price. Use the per-product dimensions (UnitsInStock, UnitPrice, etc.) for
  // browsing one row per product.
  measure('ProductCount') {
    label 'Product Count'
    description 'Number of distinct products. PICK THIS WHEN: grouping by category / supplier / segment. (At product grain it always returns 1.)'
    type 'count'
  }
  measure('InventoryValue') {
    label 'Inventory Value'
    description 'Dollar value of stock on hand (UnitsInStock \u00d7 UnitPrice). The classic inventory KPI.'
    sql '(${table}."UnitsInStock" * ${table}."UnitPrice")'
    type 'sum'
    format 'currency'
  }
  measure('TotalUnitsInStock') {
    label 'Total Units In Stock'
    description 'Sum of all units currently in stock'
    sql '${table}."UnitsInStock"'
    type 'sum'
  }
  measure('TotalUnitsOnOrder') {
    label 'Total Units On Order'
    description 'Sum of all units currently on order from suppliers'
    sql '${table}."UnitsOnOrder"'
    type 'sum'
  }
  measure('AvgUnitPrice') {
    label 'Average Unit Price'
    description "Average catalog price. PICK THIS WHEN: grouping by category / supplier. (At product grain it just returns the single product's own price.)"
    sql '${table}."UnitPrice"'
    type 'average'
    format 'currency'
  }
  measure('UniqueSuppliers') {
    label 'Unique Suppliers'
    description 'Number of distinct suppliers. PICK THIS WHEN: grouping by category / segment. (At product or supplier grain it always returns 1.)'
    sql '${table}."SupplierID"'
    type 'countUnique'
  }

  // ── Joins (L1 only) ─────────────────────────────────────────────────────
  join('"Categories"') {
    on '${table}."CategoryID" = "Categories"."CategoryID"'
    relationship 'manyToOne'
  }
  join('"Suppliers"') {
    on '${table}."SupplierID" = "Suppliers"."SupplierID"'
    relationship 'manyToOne'
  }

  // ── Segments ────────────────────────────────────────────────────────────
  segment('in_stock') {
    label 'In Stock'
    description 'Products with at least one unit in stock'
    where '${table}."UnitsInStock" > 0'
  }
  segment('out_of_stock') {
    label 'Out of Stock'
    description 'Products with zero units in stock'
    where '${table}."UnitsInStock" = 0'
  }
  segment('reorder_needed') {
    label 'Reorder Needed'
    description 'Products at or below their reorder level'
    where '${table}."UnitsInStock" <= ${table}."ReorderLevel" AND ${table}."ReorderLevel" > 0'
  }
  segment('active') {
    label 'Active Products'
    description 'Products that are not discontinued'
    where '${table}."Discontinued" = 0'
  }
  segment('discontinued') {
    label 'Discontinued'
    description 'Products that are discontinued'
    where '${table}."Discontinued" = 1'
  }

  // ── Hierarchies ─────────────────────────────────────────────────────────
  hierarchy('product_taxonomy') {
    label 'Product Taxonomy'
    levels 'CategoryName', 'ProductName'
  }
  hierarchy('supplier_geography') {
    label 'Supplier Geography'
    levels 'SupplierCountry', 'SupplierCity', 'SupplierName'
  }
}
