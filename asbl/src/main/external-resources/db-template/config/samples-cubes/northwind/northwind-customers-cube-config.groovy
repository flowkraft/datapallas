// ═══════════════════════════════════════════════════════════════════════════
// Northwind Customer Management cube
// ═══════════════════════════════════════════════════════════════════════════
//
// Cube source: Customers
// Connection: rbt-sample-northwind-sqlite-4f2
//
// Entire point: CRM / sales-ops view of the customer base — who they are,
// where they are, how active they are, AND how much they spend.
//
// Different cube source from the Sales cube — grain is "one row per customer"
// (not one row per order line) — so it answers questions Sales cannot answer
// naturally:
//   - "How many customers do we have in each country?"
//   - "Which customers spend the most money?" ← THE entire point of CRM
//   - "What's the average order value per customer?"
//   - "When did each customer first/last order?"
//   - "Which contact titles are decision-makers?"
//
// JOIN graph (2-level chain — Order Details required for revenue):
//
//   Customers (cube source)
//     └── Orders         (L1, oneToMany)
//           └── "Order Details" (L2, via Orders, oneToMany)
//
// Why join Order Details? Because Northwind Orders has NO total/value column —
// order value is COMPUTED from line items. Without this join the Customer
// cube cannot answer "who are our biggest customers by revenue".
//
// Schema validated against db-northwind-sqlite-information-schema.json:
// Customers columns are CustomerID, PostalCode, City, Country, Region, Fax,
// Phone, ContactName, ContactTitle, CompanyName, Address, Email.
// ═══════════════════════════════════════════════════════════════════════════

cube {
  table '"Customers"'
  label 'Northwind Customer Management'
  description 'Customer base, order activity and revenue analysis for CRM and sales-ops'
  currency 'USD'

  // ── Dimensions: Customers (cube source) ────────────────────────────────
  dimension('CustomerID') {
    label 'Customer ID'
    description 'Unique customer identifier (5-character code)'
    sql '${table}."CustomerID"'
    type 'string'
    primaryKey true
  }
  dimension('CustomerCompanyName') {
    label 'Company'
    description 'Customer company name'
    sql '"CompanyName"'
    type 'string'
  }
  dimension('ContactName') {
    label 'Contact Name'
    description 'Primary contact person at the customer'
    sql '"ContactName"'
    type 'string'
  }
  dimension('ContactTitle') {
    label 'Contact Title'
    description 'Job title of the primary contact (decision-maker analysis)'
    sql '"ContactTitle"'
    type 'string'
  }
  dimension('Country') {
    label 'Country'
    description 'Customer country'
    sql '"Country"'
    type 'string'
  }
  dimension('City') {
    label 'City'
    description 'Customer city'
    sql '"City"'
    type 'string'
  }

  // ── Dimensions: Orders (L1 join — for time slicing AND per-order browsing) ──
  // Pick OrderID + OrderDate (and optionally ShippedDate) when you want a row
  // per individual order for invoice-ledger / order-history browsing.
  // When grouping by OrderID, use the OrderValue measure (not CustomerLifetimeValue).
  dimension('OrderID') {
    label 'Order ID'
    description 'Unique order identifier. Pick this dimension to establish per-order grain for invoice/order-ledger browsing.'
    sql '"Orders"."OrderID"'
    type 'number'
  }
  dimension('OrderDate') {
    label 'Order Date'
    description 'When the order was placed (slice customers by ordering era, or list individual orders chronologically)'
    sql '"Orders"."OrderDate"'
    type 'time'
  }
  dimension('OrderShippedDate') {
    label 'Order Shipped Date'
    description 'When the order shipped (NULL = not yet shipped). Useful in per-order browsing alongside OrderDate.'
    sql '"Orders"."ShippedDate"'
    type 'time'
  }

  // ── Measures ────────────────────────────────────────────────────────────
  measure('CustomerCount') {
    label 'Customer Count'
    description 'Number of distinct customers'
    sql '${table}."CustomerID"'
    type 'countUnique'
  }
  measure('OrderCount') {
    label 'Order Count'
    description 'Number of distinct orders placed'
    sql '"Orders"."OrderID"'
    type 'countUnique'
  }
  // ── Revenue measures (two grain-specific names for the same SQL) ──
  // Both measures compute SUM(UnitPrice \u00d7 Quantity \u00d7 (1 - Discount)) across line
  // items. The semantic difference depends on the GROUP BY grain:
  //   - At customer grain (no OrderID picked):     this is the customer's total
  //     spend with us \u2192 use CustomerLifetimeValue.
  //   - At order grain (OrderID picked):           the SUM rolls up to a single
  //     order \u2192 use OrderValue.
  // Same math, different label \u2014 pick the one whose name matches your grain.
  measure('CustomerLifetimeValue') {
    label 'Customer Lifetime Value (CLV)'
    description 'Total revenue from a customer across all their orders. PICK THIS WHEN: grouping by Customer (no OrderID). DO NOT pick this when grouping by Order ID \u2014 use Order Value instead.'
    sql '("Order Details"."UnitPrice" * "Order Details"."Quantity" * (1 - "Order Details"."Discount"))'
    type 'sum'
    format 'currency'
  }
  measure('OrderValue') {
    label 'Order Value'
    description 'Total value of an individual order. PICK THIS WHEN: grouping by Order ID for invoice/order-ledger browsing. For customer totals use Customer Lifetime Value instead.'
    sql '("Order Details"."UnitPrice" * "Order Details"."Quantity" * (1 - "Order Details"."Discount"))'
    type 'sum'
    format 'currency'
  }
  measure('AvgOrderValue') {
    label 'Average Order Value'
    description "Average line revenue \u2014 grain-agnostic. At customer grain it shows avg line value per customer; at order grain it shows the order's avg line value."
    sql '("Order Details"."UnitPrice" * "Order Details"."Quantity" * (1 - "Order Details"."Discount"))'
    type 'average'
    format 'currency'
  }
  measure('EarliestOrderDate') {
    label 'First Order'
    description 'Date of the earliest order from this customer'
    sql '"Orders"."OrderDate"'
    type 'minimum'
  }
  measure('LatestOrderDate') {
    label 'Most Recent Order'
    description 'Date of the most recent order from this customer (churn risk indicator)'
    sql '"Orders"."OrderDate"'
    type 'maximum'
  }

  // ── Joins (2-level chain) ──────────────────────────────────────────────
  join('"Orders"') {
    on '${table}."CustomerID" = "Orders"."CustomerID"'
    relationship 'oneToMany'
  }
  join('"Order Details"') {
    via '"Orders"'
    on '"Orders"."OrderID" = "Order Details"."OrderID"'
    relationship 'oneToMany'
  }

  // ── Segments ────────────────────────────────────────────────────────────
  segment('usa_customers') {
    label 'USA Customers'
    description 'Customers based in the USA'
    where "\${table}.\"Country\" = 'USA'"
  }
  segment('uk_customers') {
    label 'UK Customers'
    description 'Customers based in the United Kingdom'
    where "\${table}.\"Country\" = 'UK'"
  }
  segment('german_customers') {
    label 'German Customers'
    description 'Customers based in Germany'
    where "\${table}.\"Country\" = 'Germany'"
  }
  segment('french_customers') {
    label 'French Customers'
    description 'Customers based in France'
    where "\${table}.\"Country\" = 'France'"
  }
  segment('decision_makers') {
    label 'Decision Makers'
    description 'Customers whose contact is an Owner or Manager (decision-makers)'
    where "\${table}.\"ContactTitle\" LIKE '%Owner%' OR \${table}.\"ContactTitle\" LIKE '%Manager%'"
  }
  segment('with_email') {
    label 'Has Email Contact'
    description 'Customers with an email address on file (data-quality / outreach segment)'
    where "\${table}.\"Email\" IS NOT NULL AND \${table}.\"Email\" != ''"
  }
  segment('shipped_orders') {
    label 'Shipped Orders'
    description 'Limit to orders that have been shipped'
    where '"Orders"."ShippedDate" IS NOT NULL'
  }
  segment('unshipped_orders') {
    label 'Outstanding Orders'
    description 'Limit to orders not yet shipped (outstanding)'
    where '"Orders"."ShippedDate" IS NULL'
  }

  // ── Hierarchies ─────────────────────────────────────────────────────────
  hierarchy('customer_geography') {
    label 'Customer Geography'
    levels 'Country', 'City', 'CustomerCompanyName'
  }
  hierarchy('contact_role') {
    label 'Contact Role'
    levels 'ContactTitle', 'CustomerCompanyName'
  }
}
