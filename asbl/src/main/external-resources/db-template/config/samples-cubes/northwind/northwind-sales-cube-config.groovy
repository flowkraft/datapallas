// ═══════════════════════════════════════════════════════════════════════════
// Northwind Sales Analysis cube
// ═══════════════════════════════════════════════════════════════════════════
//
// Cube source: Orders (the order header table)
// Connection: rbt-sample-northwind-sqlite-4f2 (bundled SQLite Northwind)
//
// Entire point: answer transactional sales questions — who bought what, when,
// for how much money, by which sales rep, was it shipped on time, was a
// discount applied. Covers the samples Customer Statements, Customer Sales
// Summary, Customer Invoices, Category-Region Crosstab, Monthly Sales Trend,
// Supplier Scorecards and Sales Dashboard.
//
// Design discipline: every dimension/measure/segment is here because it
// directly supports a real sales-analysis question. Customer-CRM details
// belong in the Customer cube. Product-catalog details belong in the
// Inventory cube. HR details belong in the HR cube. Sales cube focuses
// on the SALE itself.
//
// JOIN graph (validated by transitive join resolution):
//
//   Orders (cube source)
//     ├── "Order Details"  (L1, oneToMany)
//     │     └── Products    (L2, via "Order Details", manyToOne)
//     │           ├── Categories (L3, via Products, manyToOne)
//     │           └── Suppliers  (L3, via Products, manyToOne)
//     ├── Customers          (L1, manyToOne)
//     ├── Employees          (L1, manyToOne)
//     └── Shippers           (L1, manyToOne)
// ═══════════════════════════════════════════════════════════════════════════

cube {
  table '"Orders"'
  label 'Northwind Sales Analysis'
  description 'Sales transactions by customer, employee, product, time and geography'
  currency 'USD'

  // ── Dimensions: Orders (cube source) ───────────────────────────────────
  dimension('OrderID') {
    label 'Order ID'
    description 'Unique order identifier'
    sql '${table}."OrderID"'
    type 'number'
    primaryKey true
  }
  dimension('OrderDate') {
    label 'Order Date'
    description 'When the order was placed'
    sql '"OrderDate"'
    type 'time'
  }
  dimension('ShippedDate') {
    label 'Shipped Date'
    description 'When the order shipped (NULL = not yet shipped)'
    sql '"ShippedDate"'
    type 'time'
  }
  dimension('ShipCountry') {
    label 'Ship Country'
    description 'Destination country'
    sql '"ShipCountry"'
    type 'string'
  }
  dimension('ShipCity') {
    label 'Ship City'
    description 'Destination city'
    sql '"ShipCity"'
    type 'string'
  }

  // ── Dimensions: Order Details (L1 join, spaced identifier) ─────────────
  dimension('Quantity') {
    label 'Line Quantity'
    description 'Units sold per line item'
    sql '"Order Details"."Quantity"'
    type 'number'
  }
  dimension('LineUnitPrice') {
    label 'Line Unit Price'
    description 'Unit price actually paid (per line item)'
    sql '"Order Details"."UnitPrice"'
    type 'number'
  }
  dimension('Discount') {
    label 'Discount'
    description 'Discount applied to line item (0.0 to 1.0)'
    sql '"Order Details"."Discount"'
    type 'number'
  }

  // ── Dimensions: Products (L2 join via Order Details) ───────────────────
  dimension('ProductName') {
    label 'Product'
    description 'Product name'
    sql '"Products"."ProductName"'
    type 'string'
  }

  // ── Dimensions: Categories (L3 join via Products) ─────────────────────
  dimension('CategoryName') {
    label 'Category'
    description 'Product category name'
    sql '"Categories"."CategoryName"'
    type 'string'
  }

  // ── Dimensions: Suppliers (L3 join via Products) ──────────────────────
  dimension('SupplierName') {
    label 'Supplier'
    description 'Supplier company name'
    sql '"Suppliers"."CompanyName"'
    type 'string'
  }
  dimension('SupplierCountry') {
    label 'Supplier Country'
    description 'Country where the supplier is based'
    sql '"Suppliers"."Country"'
    type 'string'
  }

  // ── Dimensions: Customers (L1 join) ────────────────────────────────────
  dimension('CustomerCompanyName') {
    label 'Customer'
    description 'Customer company name'
    sql '"Customers"."CompanyName"'
    type 'string'
    // The list of customers to filter by, read straight from the small table instead of from the
    // order lines: 91 names either way, one cheap query rather than a grouped join.
    choices 'SELECT CompanyName FROM Customers ORDER BY CompanyName'
  }
  dimension('CustomerCountry') {
    label 'Customer Country'
    description 'Country where the customer is based'
    sql '"Customers"."Country"'
    type 'string'
  }
  dimension('CustomerCity') {
    label 'Customer City'
    description 'City where the customer is based'
    sql '"Customers"."City"'
    type 'string'
  }

  // ── Dimensions: Employees (L1 join) ────────────────────────────────────
  dimension('EmployeeName') {
    label 'Sales Rep'
    description 'Employee who took the order (concatenated first + last name)'
    sql "\"Employees\".\"FirstName\" || ' ' || \"Employees\".\"LastName\""
    type 'string'
  }

  // ── Dimensions: Shippers (L1 join) ─────────────────────────────────────
  dimension('ShipperName') {
    label 'Shipper'
    description 'Shipping company name'
    sql '"Shippers"."CompanyName"'
    type 'string'
  }

  // ── Measures ────────────────────────────────────────────────────────────
  measure('OrderCount') {
    label 'Order Count'
    description 'Number of unique orders. PICK THIS WHEN: NOT grouping by OrderID. (At order grain it always returns 1, which is meaningless.)'
    sql '${table}."OrderID"'
    type 'countUnique'
  }
  // ── Revenue measures (two grain-specific names for the same SQL) ──
  // Both compute SUM(UnitPrice \u00d7 Quantity \u00d7 (1 - Discount)) across line items.
  // The semantic difference depends on the GROUP BY grain:
  //   - At customer / category / supplier / time grain: this is total revenue
  //     for that group \u2192 use Revenue.
  //   - At order grain (OrderID picked): the SUM rolls up to a single order's
  //     value \u2192 use OrderValue (semantically honest label).
  // Same math, different label \u2014 pick the one whose name matches your grain.
  measure('Revenue') {
    label 'Revenue'
    description 'Sum of (UnitPrice \u00d7 Quantity \u00d7 (1 - Discount)) across all line items in scope. PICK THIS WHEN: grouping at customer / product / category / supplier / time grain. For per-order browsing use Order Value instead.'
    sql '("Order Details"."UnitPrice" * "Order Details"."Quantity" * (1 - "Order Details"."Discount"))'
    type 'sum'
    format 'currency'
    // Click a revenue number and these are the order lines behind it, in this order.
    drillDown 'OrderID', 'OrderDate', 'CustomerCompanyName', 'EmployeeName', 'OrderValue'
  }
  measure('OrderValue') {
    label 'Order Value'
    description 'Total value of an individual order. PICK THIS WHEN: grouping by Order ID for invoice-ledger / per-order browsing. For aggregated revenue use Revenue instead.'
    sql '("Order Details"."UnitPrice" * "Order Details"."Quantity" * (1 - "Order Details"."Discount"))'
    type 'sum'
    format 'currency'
  }
  measure('TotalQuantity') {
    label 'Units Sold'
    description 'Total quantity sold across all line items'
    sql '"Order Details"."Quantity"'
    type 'sum'
  }
  measure('AvgDiscount') {
    label 'Average Discount'
    description 'Average discount applied across line items (0.0 to 1.0 \u2014 multiply by 100 for percent)'
    sql '"Order Details"."Discount"'
    type 'average'
  }
  measure('TotalFreight') {
    label 'Total Freight'
    description 'Sum of freight charges.'
    sql '${table}."Freight"'
    type 'sum'
    format 'currency'
  }
  measure('UniqueCustomers') {
    label 'Unique Customers'
    description 'Number of distinct customers'
    sql '${table}."CustomerID"'
    type 'countUnique'
  }
  measure('UniqueProducts') {
    label 'Unique Products'
    description 'Number of distinct products sold'
    sql '"Order Details"."ProductID"'
    type 'countUnique'
  }

  // ── Analysis measures (read over the finished groups, not inside them) ──
  // Each one is Revenue seen a different way, so they are ticked beside it, never instead of it.
  measure('RevenueShare') {
    label 'Revenue Share'
    description "This group's share of the revenue of every group in the answer (0.0 to 1.0). PICK THIS WHEN: asking how the total splits - by category, by country, by rep."
    sql '${Revenue}'
    type 'calculated'
    shareOfTotal true
    format 'percent'
  }
  measure('RevenueRunning') {
    label 'Running Revenue'
    description 'Revenue added up along the date, from the first row of the answer to this one. PICK THIS WHEN: Order Date is one of the fields. Needs a date in the question.'
    sql '${Revenue}'
    type 'calculated'
    runningTotal 'allTime'
    format 'currency'
  }
  measure('RevenueYTD') {
    label 'Revenue Year To Date'
    description 'The running revenue, restarted every year. PICK THIS WHEN: Order Date is asked for by a grain finer than a year, month or quarter.'
    sql '${Revenue}'
    type 'calculated'
    runningTotal 'yearToDate'
    format 'currency'
  }
  measure('RevenuePriorYear') {
    label 'Revenue Prior Year'
    description 'The same period one year earlier, for the same groups. PICK THIS WHEN: comparing this year with last. Without a date it is one number for the whole earlier period.'
    sql '${Revenue}'
    type 'calculated'
    earlierBy '1 year'
    format 'currency'
  }

  // ── Joins (with via chains for transitive resolution) ────────────────
  // Note: "Order Details" join name is pre-quoted because the table has a space.
  // The renderTableName() helper passes pre-quoted names through verbatim, and
  // the substring detection in detectReferencedTables looks for "Order Details".
  join('"Order Details"') {
    on '${table}."OrderID" = "Order Details"."OrderID"'
    relationship 'oneToMany'
  }
  join('"Products"') {
    via '"Order Details"'
    on '"Order Details"."ProductID" = "Products"."ProductID"'
    relationship 'manyToOne'
  }
  join('"Categories"') {
    via '"Products"'
    on '"Products"."CategoryID" = "Categories"."CategoryID"'
    relationship 'manyToOne'
  }
  join('"Suppliers"') {
    via '"Products"'
    on '"Products"."SupplierID" = "Suppliers"."SupplierID"'
    relationship 'manyToOne'
  }
  join('"Customers"') {
    on '${table}."CustomerID" = "Customers"."CustomerID"'
    relationship 'manyToOne'
  }
  join('"Employees"') {
    on '${table}."EmployeeID" = "Employees"."EmployeeID"'
    relationship 'manyToOne'
  }
  join('"Shippers"') {
    on '${table}."ShipVia" = "Shippers"."ShipperID"'
    relationship 'manyToOne'
  }

  // ── Segments (named WHERE clauses) ─────────────────────────────────────
  segment('shipped') {
    label 'Shipped Orders'
    description 'Orders that have been shipped'
    where '${table}."ShippedDate" IS NOT NULL'
  }
  segment('unshipped') {
    label 'Not Yet Shipped'
    description 'Orders still pending shipment (outstanding)'
    where '${table}."ShippedDate" IS NULL'
  }
  segment('late_shipment') {
    label 'Late Shipments'
    description 'Orders shipped after the customer-promised required date'
    where '${table}."ShippedDate" > ${table}."RequiredDate"'
  }
  segment('with_discount') {
    label 'Discounted Lines'
    description 'Line items with a non-zero discount applied'
    where '"Order Details"."Discount" > 0'
  }

  // ── Hierarchies (drill-down paths) ─────────────────────────────────────
  hierarchy('customer_geography') {
    label 'Customer Geography'
    levels 'CustomerCountry', 'CustomerCity'
  }
  hierarchy('ship_geography') {
    label 'Ship-To Geography'
    levels 'ShipCountry', 'ShipCity'
  }
  hierarchy('product_taxonomy') {
    label 'Product Taxonomy'
    levels 'CategoryName', 'ProductName'
  }
}
