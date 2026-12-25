// The tables of the three sample databases, as their drivers report them (2026-12-25): one table a line, its declared key in brackets, then its
// columns with their types. No table of theirs declares a foreign key.
import type { SchemaInfo, TableSchema } from "@/lib/explore-data/types";

/** `name (key, key): column TYPE, column TYPE`, as a table. */
export function tablesOf(text: string, schemaName: string | null = null): TableSchema[] {
  return text.trim().split("\n").map((line) => {
    const [, tableName, key, view, columns] = /^\s*(.+?) \((.*?)\)( VIEW)?: (.+)$/.exec(line)!;
    return {
      tableName, schemaName, tableType: view ? "VIEW" : "TABLE", primaryKeyColumns: key ? key.split(", ") : [], foreignKeys: [],
      columns: columns.split(", ").map((c) => { const at = c.lastIndexOf(" "); return { columnName: c.slice(0, at), typeName: c.slice(at + 1), isNullable: true }; }),
    } as TableSchema;
  });
}

const schemaOf = (tables: TableSchema[], defaultSchema: string | null): SchemaInfo => ({ notes: null, defaultSchema, tables });
/** The same tables where nobody declared a key. */
export const withoutKeys = (schema: SchemaInfo): SchemaInfo => ({ ...schema, tables: schema.tables.map((t) => ({ ...t, primaryKeyColumns: [] })) });
export const tableNamed = (schema: SchemaInfo, name: string): TableSchema => schema.tables.find((t) => t.tableName === name)!;

/** The Northwind file of SQLite: every table has its key. */
export const NORTHWIND = schemaOf(tablesOf(`
Categories (CategoryID): CategoryID INTEGER, CategoryName VARCHAR, Description VARCHAR, Picture BLOB
CustomerCustomerDemo (CustomerID, CustomerTypeID): CustomerID VARCHAR, CustomerTypeID VARCHAR
CustomerDemographics (CustomerTypeID): CustomerTypeID VARCHAR, CustomerDesc VARCHAR
Customers (CustomerID): CustomerID VARCHAR, PostalCode VARCHAR, City VARCHAR, Country VARCHAR, Region VARCHAR, Fax VARCHAR, Phone VARCHAR, ContactName VARCHAR, ContactTitle VARCHAR, CompanyName VARCHAR, Address VARCHAR, Email VARCHAR
EmployeeTerritories (EmployeeID, TerritoryID): EmployeeID INTEGER, TerritoryID VARCHAR
Employees (EmployeeID): BirthDate DATE, EmployeeID INTEGER, Extension VARCHAR, HireDate DATE, ReportsTo INTEGER, FirstName VARCHAR, PostalCode VARCHAR, City VARCHAR, Country VARCHAR, Region VARCHAR, LastName VARCHAR, HomePhone VARCHAR, Mobile VARCHAR, TitleOfCourtesy VARCHAR, Title VARCHAR, Address VARCHAR, Email VARCHAR, Notes VARCHAR, Photo BLOB, PhotoPath VARCHAR
Order Details (OrderID, ProductID): Discount NUMERIC, OrderID INTEGER, ProductID INTEGER, Quantity SMALLINT, UnitPrice NUMERIC
Orders (OrderID): EmployeeID INTEGER, Freight NUMERIC, OrderID INTEGER, ShipVia INTEGER, CustomerID VARCHAR, OrderDate TIMESTAMP, RequiredDate TIMESTAMP, ShippedDate TIMESTAMP, ShipPostalCode VARCHAR, ShipCity VARCHAR, ShipCountry VARCHAR, ShipRegion VARCHAR, ShipName VARCHAR, ShipAddress VARCHAR
Products (ProductID): CategoryID INTEGER, Discontinued BOOLEAN, ProductID INTEGER, ReorderLevel SMALLINT, SupplierID INTEGER, UnitPrice NUMERIC, UnitsInStock SMALLINT, UnitsOnOrder SMALLINT, QuantityPerUnit VARCHAR, ProductName VARCHAR
Region (RegionID): RegionID INTEGER, RegionDescription VARCHAR
Shippers (ShipperID): ShipperID INTEGER, Phone VARCHAR, CompanyName VARCHAR
Suppliers (SupplierID): SupplierID INTEGER, PostalCode VARCHAR, City VARCHAR, Country VARCHAR, Region VARCHAR, Fax VARCHAR, Phone VARCHAR, ContactName VARCHAR, ContactTitle VARCHAR, CompanyName VARCHAR, Address VARCHAR, Email VARCHAR, HomePage VARCHAR
Territories (TerritoryID): RegionID INTEGER, TerritoryID VARCHAR, TerritoryDescription VARCHAR
`), null);

/** The same shop in DuckDB, with a star schema and two views beside it: no table declares a key. */
export const NORTHWIND_DUCKDB = schemaOf(tablesOf(`
Categories (): CategoryID INTEGER, CategoryName VARCHAR, Description VARCHAR, Picture BLOB
CustomerCustomerDemo (): CustomerID VARCHAR, CustomerTypeID VARCHAR
CustomerDemographics (): CustomerTypeID VARCHAR, CustomerDesc VARCHAR
Customers (): CustomerID VARCHAR, CompanyName VARCHAR, ContactName VARCHAR, ContactTitle VARCHAR, Address VARCHAR, City VARCHAR, Region VARCHAR, PostalCode VARCHAR, Country VARCHAR, Phone VARCHAR, Fax VARCHAR, Email VARCHAR
EmployeeTerritories (): EmployeeID INTEGER, TerritoryID VARCHAR
Employees (): EmployeeID INTEGER, LastName VARCHAR, FirstName VARCHAR, Title VARCHAR, TitleOfCourtesy VARCHAR, BirthDate DATE, HireDate DATE, Address VARCHAR, City VARCHAR, Region VARCHAR, PostalCode VARCHAR, Country VARCHAR, HomePhone VARCHAR, Extension VARCHAR, Photo BLOB, Notes VARCHAR, ReportsTo INTEGER, PhotoPath VARCHAR, Mobile VARCHAR, Email VARCHAR
Order Details (): OrderID INTEGER, ProductID INTEGER, UnitPrice DECIMAL, Quantity SMALLINT, Discount DECIMAL
Orders (): OrderID INTEGER, CustomerID VARCHAR, EmployeeID INTEGER, OrderDate TIMESTAMP, RequiredDate TIMESTAMP, ShippedDate TIMESTAMP, ShipVia INTEGER, Freight DECIMAL, ShipName VARCHAR, ShipAddress VARCHAR, ShipCity VARCHAR, ShipRegion VARCHAR, ShipPostalCode VARCHAR, ShipCountry VARCHAR
Products (): ProductID INTEGER, ProductName VARCHAR, SupplierID INTEGER, CategoryID INTEGER, QuantityPerUnit VARCHAR, UnitPrice DECIMAL, UnitsInStock SMALLINT, UnitsOnOrder SMALLINT, ReorderLevel SMALLINT, Discontinued BOOLEAN
Region (): RegionID INTEGER, RegionDescription VARCHAR
Shippers (): ShipperID INTEGER, CompanyName VARCHAR, Phone VARCHAR
Suppliers (): SupplierID INTEGER, CompanyName VARCHAR, ContactName VARCHAR, ContactTitle VARCHAR, Address VARCHAR, City VARCHAR, Region VARCHAR, PostalCode VARCHAR, Country VARCHAR, Phone VARCHAR, Fax VARCHAR, HomePage VARCHAR, Email VARCHAR
Territories (): TerritoryID VARCHAR, TerritoryDescription VARCHAR, RegionID INTEGER
dim_customer (): customer_key INTEGER, company_name VARCHAR, country VARCHAR, continent VARCHAR
dim_employee (): employee_key INTEGER, full_name VARCHAR, title VARCHAR
dim_product (): product_key INTEGER, product_name VARCHAR, category_name VARCHAR, list_price DECIMAL
dim_time (): date_key DATE, year SMALLINT, quarter SMALLINT, year_quarter VARCHAR, month SMALLINT, month_name VARCHAR
fact_sales (): sales_key INTEGER, date_key DATE, customer_key INTEGER, product_key INTEGER, employee_key INTEGER, quantity SMALLINT, unit_price DECIMAL, discount_rate FLOAT, gross_revenue DECIMAL, net_revenue DECIMAL
vw_monthly_sales () VIEW: year SMALLINT, month SMALLINT, month_name VARCHAR, year_quarter VARCHAR, num_transactions BIGINT, total_quantity HUGEINT, total_gross_revenue DECIMAL, total_net_revenue DECIMAL, avg_transaction_value DOUBLE
vw_sales_detail () VIEW: sales_key INTEGER, date_key DATE, customer_key INTEGER, product_key INTEGER, employee_key INTEGER, quantity SMALLINT, unit_price DECIMAL, discount_rate FLOAT, gross_revenue DECIMAL, net_revenue DECIMAL, year SMALLINT, quarter SMALLINT, year_quarter VARCHAR, month SMALLINT, month_name VARCHAR, customer_name VARCHAR, customer_country VARCHAR, continent VARCHAR, product_name VARCHAR, category_name VARCHAR, employee_name VARCHAR
`, "main"), "main");

/** What the dashboard demos ask. */
export const DASH_DEMO = schemaOf(tablesOf(`
as_of (): as_of DATE, web_session_sample_rate INTEGER, data_today DATE, seeded_on TIMESTAMP, shift_days INTEGER, data_version INTEGER
crm_opportunities (opportunity_id): opportunity_id INTEGER, customer_id INTEGER, owner_employee_id INTEGER, stage VARCHAR, lead_source VARCHAR, amount DECIMAL, probability_pct INTEGER, created_date DATE, expected_close_date DATE, closed_date DATE
customers (customer_id): customer_id INTEGER, customer_type VARCHAR, name VARCHAR, company_name VARCHAR, segment VARCHAR, country_code VARCHAR, city_id INTEGER, signup_date DATE, acquisition_channel VARCHAR, payment_terms_days INTEGER, credit_limit DECIMAL, account_manager_id INTEGER
departments (department_id): department_id INTEGER, name VARCHAR, cost_center VARCHAR
employees (employee_id): employee_id INTEGER, name VARCHAR, department_id INTEGER, job_title VARCHAR, level VARCHAR, country_code VARCHAR, city_id INTEGER, hire_date DATE, termination_date DATE, termination_reason VARCHAR, employment_type VARCHAR, base_salary_annual DECIMAL, manager_id INTEGER
geo_cities (city_id): city_id INTEGER, city VARCHAR, country_code VARCHAR, country VARCHAR, region VARCHAR, latitude DECIMAL, longitude DECIMAL, state_code VARCHAR
invoice_payments (payment_id): payment_id INTEGER, invoice_id INTEGER, paid_date DATE, amount DECIMAL, method VARCHAR
invoices (invoice_id): invoice_id INTEGER, invoice_no VARCHAR, customer_id INTEGER, source VARCHAR, order_id INTEGER, subscription_id INTEGER, issue_date DATE, due_date DATE, amount DECIMAL, tax_amount DECIMAL, status VARCHAR, last_paid_date DATE
kpi_targets (area, kpi): area VARCHAR, kpi VARCHAR, target DECIMAL, direction VARCHAR, unit VARCHAR
order_lines (order_id, line_no): order_id INTEGER, line_no INTEGER, product_id INTEGER, qty INTEGER, unit_price DECIMAL, discount_pct DECIMAL, line_amount DECIMAL, line_cost DECIMAL
orders (order_id): order_id INTEGER, customer_id INTEGER, order_ts TIMESTAMP, channel VARCHAR, device VARCHAR, status VARCHAR, country_code VARCHAR, city_id INTEGER, subtotal DECIMAL, discount_amount DECIMAL, shipping_fee DECIMAL, tax_amount DECIMAL, total_amount DECIMAL, warehouse_id INTEGER, carrier VARCHAR, shipped_ts TIMESTAMP, promised_date DATE, delivered_ts TIMESTAMP
payroll_lines (period_month, employee_id): period_month DATE, employee_id INTEGER, gross_pay DECIMAL, base_pay DECIMAL, bonus DECIMAL, overtime_pay DECIMAL, overtime_hours DECIMAL, employer_taxes DECIMAL, benefits DECIMAL, net_pay DECIMAL
products (product_id): product_id INTEGER, sku VARCHAR, name VARCHAR, category VARCHAR, subcategory VARCHAR, brand VARCHAR, unit_cost DECIMAL, list_price DECIMAL, launch_date DATE, discontinued BOOLEAN, rating DECIMAL
rep_quotas (employee_id, quarter_start): employee_id INTEGER, quarter_start DATE, quota DECIMAL
sales_targets (month, region): month DATE, region VARCHAR, revenue_target DECIMAL, orders_target INTEGER
stock_levels (product_id, warehouse_id): product_id INTEGER, warehouse_id INTEGER, qty_on_hand INTEGER, reorder_level INTEGER, reorder_qty INTEGER, last_received_date DATE, last_sold_date DATE
stock_movements (movement_id): movement_id INTEGER, product_id INTEGER, warehouse_id INTEGER, movement_ts TIMESTAMP, movement_type VARCHAR, qty INTEGER
subscription_changes (change_id): change_id INTEGER, subscription_id INTEGER, change_date DATE, change_type VARCHAR, mrr_delta DECIMAL
subscriptions (subscription_id): subscription_id INTEGER, customer_id INTEGER, plan VARCHAR, seats INTEGER, mrr DECIMAL, start_date DATE, cancel_date DATE, cancel_reason VARCHAR, status VARCHAR
support_agents (agent_id): agent_id INTEGER, employee_id INTEGER, name VARCHAR, team VARCHAR, country_code VARCHAR, hire_date DATE
support_tickets (ticket_id): ticket_id INTEGER, customer_id INTEGER, order_id INTEGER, agent_id INTEGER, opened_ts TIMESTAMP, first_response_ts TIMESTAMP, resolved_ts TIMESTAMP, status VARCHAR, priority VARCHAR, channel VARCHAR, category VARCHAR, sla_hours INTEGER, sla_breached BOOLEAN, csat_score INTEGER, reopened BOOLEAN
warehouses (warehouse_id): warehouse_id INTEGER, name VARCHAR, city_id INTEGER, latitude DECIMAL, longitude DECIMAL, capacity_units INTEGER
web_sessions (session_id): session_id INTEGER, started_ts TIMESTAMP, customer_id INTEGER, traffic_source VARCHAR, device VARCHAR, country_code VARCHAR, pages_viewed INTEGER, duration_sec INTEGER, reached_product BOOLEAN, reached_cart BOOLEAN, reached_checkout BOOLEAN, purchased BOOLEAN, order_id INTEGER
`, "dash_demo"), "main");

/** What the cubes ask, on all nine databases. */
export const CUBE_DEMO = schemaOf(tablesOf(`
crm_accounts (account_id): account_id INTEGER, name VARCHAR, industry VARCHAR, country VARCHAR, city VARCHAR, employees INTEGER, account_tier VARCHAR
crm_deals (deal_id): deal_id INTEGER, deal_name VARCHAR, account_id INTEGER, rep_id INTEGER, stage VARCHAR, lead_source VARCHAR, deal_type VARCHAR, amount DECIMAL, probability_pct INTEGER, created_date DATE, expected_close_date DATE, close_date DATE
crm_sales_reps (rep_id): rep_id INTEGER, name VARCHAR, region VARCHAR, hire_date DATE, quota_amount DECIMAL
demo_info (): data_today DATE, seeded_on DATE, shift_days INTEGER, data_version INTEGER
erp_customers (customer_id): customer_id INTEGER, name VARCHAR, country VARCHAR, payment_terms_days INTEGER, credit_limit DECIMAL
erp_invoice_lines (invoice_id, line_no): invoice_id INTEGER, line_no INTEGER, item VARCHAR, qty INTEGER, unit_price DECIMAL, amount DECIMAL
erp_invoices (invoice_id): invoice_id INTEGER, invoice_no VARCHAR, customer_id INTEGER, issue_date DATE, due_date DATE, status VARCHAR, total_amount DECIMAL
erp_payments (payment_id): payment_id INTEGER, invoice_id INTEGER, paid_date DATE, method VARCHAR, amount DECIMAL
logistics_carriers (carrier_id): carrier_id INTEGER, name VARCHAR, transport_mode VARCHAR, country VARCHAR
logistics_depots (depot_id): depot_id INTEGER, name VARCHAR, city VARCHAR, country VARCHAR, latitude DECIMAL, longitude DECIMAL, capacity_pallets INTEGER, docks INTEGER
logistics_shipments (shipment_id): shipment_id INTEGER, tracking_no VARCHAR, carrier_id INTEGER, origin_depot_id INTEGER, booked_date DATE, delivered_date DATE, status VARCHAR, dest_country VARCHAR, dest_city VARCHAR, weight_kg DECIMAL, shipping_cost DECIMAL, service_level VARCHAR, pallets INTEGER, transit_days INTEGER
school_courses (course_id): course_id INTEGER, code VARCHAR, title VARCHAR, department VARCHAR, credits INTEGER
school_enrollments (enrollment_id): enrollment_id INTEGER, student_id INTEGER, course_id INTEGER, term VARCHAR, score DECIMAL, attendance_pct DECIMAL
school_students (student_id): student_id INTEGER, first_name VARCHAR, last_name VARCHAR, program VARCHAR, start_year INTEGER, country VARCHAR
shop_customers (customer_id): customer_id INTEGER, first_name VARCHAR, last_name VARCHAR, country VARCHAR, city VARCHAR, signup_date DATE
shop_order_lines (order_id, line_no): order_id INTEGER, line_no INTEGER, product_id INTEGER, qty INTEGER, unit_price DECIMAL, discount_pct INTEGER
shop_orders (order_id): order_id INTEGER, customer_id INTEGER, order_date DATE, status VARCHAR, channel VARCHAR, shipping_fee DECIMAL
shop_products (product_id): product_id INTEGER, sku VARCHAR, name VARCHAR, category VARCHAR, list_price DECIMAL, cost_price DECIMAL, brand VARCHAR
support_agents (agent_id): agent_id INTEGER, name VARCHAR, team VARCHAR, email VARCHAR
support_tickets (ticket_id): ticket_id INTEGER, subject VARCHAR, account_id INTEGER, agent_id INTEGER, channel VARCHAR, category VARCHAR, priority VARCHAR, status VARCHAR, opened_date DATE, resolved_date DATE, sla_breached INTEGER, first_response_minutes INTEGER, resolution_hours DECIMAL
`, "cube_demo"), "main");
