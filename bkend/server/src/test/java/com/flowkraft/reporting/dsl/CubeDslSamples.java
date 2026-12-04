package com.flowkraft.reporting.dsl;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * The cube DSLs the tests are written against, in one place.
 *
 * <p>They were the parser test's own DSLs, and they still are — {@code CubeOptionsParserTest} reads
 * them from here and keeps every assertion it had. They live here because the generator's drift
 * guard runs over the same DSLs: every cube in every one of them, every dimension alone and every
 * measure alone, must generate SQL that reaches the database whole. A DSL feature taught to the
 * parser alone then fails a test instead of reaching a user as a broken query.
 */
public final class CubeDslSamples {

	private CubeDslSamples() {
	}

	public static final String CRM_CUSTOMER_LIST =
			"cube {\n" +
			"  table 'public.customers'\n" +
			"  label 'Customers'\n" +
			"  description 'All registered customers'\n" +
			"\n" +
			"  dimension('customer_id') { sql 'id'; type 'number'; primaryKey true }\n" +
			"  dimension('name') { sql 'name'; type 'string' }\n" +
			"  dimension('country') { sql 'country'; type 'string'; order 'asc' }\n" +
			"\n" +
			"  measure('count') { type 'count' }\n" +
			"}";

	public static final String ECOMMERCE_REVENUE_DASHBOARD =
			"cube {\n" +
			"  table 'public.orders'\n" +
			"  label 'Orders'\n" +
			"  meta icon: 'shopping-cart', category: 'sales'\n" +
			"\n" +
			"  dimension('order_id') { sql 'id'; type 'number'; primaryKey true }\n" +
			"  dimension('status') { sql 'status'; type 'string' }\n" +
			"  dimension('created_at') { sql 'created_at'; type 'time'; order 'desc' }\n" +
			"\n" +
			"  measure('total_orders') { type 'count'\n" +
			"    drillDown 'order_id', 'status', 'created_at'\n" +
			"  }\n" +
			"  measure('revenue') { sql 'amount'; type 'sum'; format 'currency' }\n" +
			"  measure('avg_order_value') { sql 'amount'; type 'average'; format 'currency' }\n" +
			"  measure('revenue_share') { type 'calculated'; sql '${revenue}'; shareOfTotal true; format 'percent' }\n" +
			"  measure('revenue_last_year') { type 'calculated'; sql '${revenue}'; earlierBy '1 year'; format 'currency' }\n" +
			"}";

	public static final String COMPLETED_ORDERS_FILTERED_KPIS =
			"cube {\n" +
			"  sql 'SELECT * FROM orders WHERE created_at >= \\'2024-01-01\\''\n" +
			"  label 'Orders 2024+'\n" +
			"\n" +
			"  dimension('order_id') { sql 'id'; type 'number'; primaryKey true }\n" +
			"  dimension('status') { sql 'status'; type 'string' }\n" +
			"  dimension('created_at') { sql 'created_at'; type 'time' }\n" +
			"\n" +
			"  measure('total_orders') { type 'count' }\n" +
			"  measure('completed_count') {\n" +
			"    type 'count'\n" +
			"    sql 'id'\n" +
			"    where \"${table}.status = 'completed'\"\n" +
			"  }\n" +
			"  measure('high_value_revenue') {\n" +
			"    type 'sum'\n" +
			"    sql 'amount'\n" +
			"    format 'currency'\n" +
			"    where '${table}.amount > 500'\n" +
			"  }\n" +
			"}";

	public static final String CUSTOMER360_WITH_ORDER_STATS =
			"cube {\n" +
			"  table 'public.customers'\n" +
			"  label 'Customer 360'\n" +
			"  description 'Customer profiles with order history'\n" +
			"\n" +
			"  dimension('customer_id') { sql 'id'; type 'number'; primaryKey true }\n" +
			"  dimension('name') { sql 'name'; type 'string' }\n" +
			"  dimension('email') { sql 'email'; type 'string' }\n" +
			"  dimension('signed_up_at') { sql 'created_at'; type 'time' }\n" +
			"  dimension('order_count') {\n" +
			"    sql '${orders.count}'\n" +
			"    type 'number'\n" +
			"    subQuery true\n" +
			"    description 'Total orders placed by this customer'\n" +
			"  }\n" +
			"\n" +
			"  measure('count') { type 'count' }\n" +
			"\n" +
			"  join('orders') {\n" +
			"    on '${table}.id = orders.customer_id'\n" +
			"    relationship 'oneToMany'\n" +
			"  }\n" +
			"}";

	public static final String PRODUCT_SALES_STAR_SCHEMA =
			"cube {\n" +
			"  table 'public.order_items'\n" +
			"  label 'Product Sales'\n" +
			"\n" +
			"  dimension('id') { sql 'id'; type 'number'; primaryKey true }\n" +
			"\n" +
			"  measure('items_sold') { type 'count'\n" +
			"    drillDown 'id'\n" +
			"  }\n" +
			"  measure('revenue') { sql 'quantity * unit_price'; type 'sum'; format 'currency' }\n" +
			"  measure('unique_products') { sql 'product_id'; type 'countUnique' }\n" +
			"  measure('avg_unit_price') { sql 'unit_price'; type 'average' }\n" +
			"  measure('cheapest_item') { sql 'unit_price'; type 'minimum' }\n" +
			"  measure('most_expensive') { sql 'unit_price'; type 'maximum' }\n" +
			"\n" +
			"  join('orders') {\n" +
			"    on '${table}.order_id = orders.id'\n" +
			"    relationship 'manyToOne'\n" +
			"  }\n" +
			"  join('products') {\n" +
			"    on '${table}.product_id = products.id'\n" +
			"    relationship 'manyToOne'\n" +
			"  }\n" +
			"}";

	public static final String CLOTHING_STORE_SIZE_LABELS =
			"cube {\n" +
			"  table 'retail.products'\n" +
			"  label 'Product Catalog'\n" +
			"\n" +
			"  dimension('product_id') { sql 'id'; type 'number'; primaryKey true }\n" +
			"  dimension('name') { sql 'name'; type 'string' }\n" +
			"  dimension('size_label') {\n" +
			"    type 'string'\n" +
			"    cases {\n" +
			"      when \"${table}.size_code = 'xs'\", 'Extra Small'\n" +
			"      when \"${table}.size_code = 'sm'\", 'Small'\n" +
			"      when \"${table}.size_code = 'md'\", 'Medium'\n" +
			"      when \"${table}.size_code = 'lg'\", 'Large'\n" +
			"      when \"${table}.size_code = 'xl'\", 'Extra Large'\n" +
			"      otherwise 'Unknown'\n" +
			"    }\n" +
			"  }\n" +
			"  dimension('price_tier') {\n" +
			"    type 'string'\n" +
			"    cases {\n" +
			"      when '${table}.price < 25', 'Budget'\n" +
			"      when '${table}.price < 100', 'Mid-Range'\n" +
			"      when '${table}.price >= 100', 'Premium'\n" +
			"    }\n" +
			"  }\n" +
			"\n" +
			"  measure('product_count') { type 'count' }\n" +
			"  measure('avg_price') { sql 'price'; type 'average'; format 'currency' }\n" +
			"}";

	public static final String DELIVERY_FLEET_TRACKER =
			"cube {\n" +
			"  table 'logistics.deliveries'\n" +
			"  label 'Delivery Fleet'\n" +
			"\n" +
			"  dimension('delivery_id') { sql 'id'; type 'number'; primaryKey true }\n" +
			"  dimension('driver_name') { sql 'driver'; type 'string' }\n" +
			"  dimension('status') { sql 'status'; type 'string' }\n" +
			"  dimension('current_location') {\n" +
			"    type 'geo'\n" +
			"    latitude { sql '${table}.lat' }\n" +
			"    longitude { sql '${table}.lng' }\n" +
			"  }\n" +
			"  dimension('destination') {\n" +
			"    type 'geo'\n" +
			"    latitude { sql '${table}.dest_lat' }\n" +
			"    longitude { sql '${table}.dest_lng' }\n" +
			"  }\n" +
			"\n" +
			"  measure('active_deliveries') { type 'count' }\n" +
			"}";

	public static final String RETAIL_CHAIN_STORE_LOCATOR =
			"cube {\n" +
			"  table 'public.stores'\n" +
			"  label 'Store Directory'\n" +
			"\n" +
			"  dimension('store_id') { sql 'id'; type 'number'; primaryKey true }\n" +
			"  dimension('store_name') { sql 'name'; type 'string' }\n" +
			"  dimension('country') { sql 'country'; type 'string' }\n" +
			"  dimension('region') { sql 'region'; type 'string' }\n" +
			"  dimension('city') { sql 'city'; type 'string' }\n" +
			"  dimension('opened_at') { sql 'opened_at'; type 'time'\n" +
			"    label 'Opening Date'\n" +
			"    description 'Date the store first opened'\n" +
			"  }\n" +
			"\n" +
			"  measure('store_count') { type 'count' }\n" +
			"\n" +
			"  segment('new_stores') {\n" +
			"    where \"${table}.opened_at >= CURRENT_DATE - INTERVAL '1 year'\"\n" +
			"    description 'Opened within the last year'\n" +
			"  }\n" +
			"\n" +
			"  hierarchy('geography') {\n" +
			"    label 'Location'\n" +
			"    levels 'country', 'region', 'city'\n" +
			"  }\n" +
			"}";

	public static final String FINANCE_INTERNAL_STAGING_CUBE =
			"cube {\n" +
			"  table 'finance.staging_quarterly_reconciliation_transactions_v2'\n" +
			"  alias 'fin_recon'\n" +
			"  label 'Reconciliation (staging)'\n" +
			"  visible false\n" +
			"\n" +
			"  dimension('txn_id') { sql 'id'; type 'number'; primaryKey true }\n" +
			"  dimension('account') { sql 'gl_account'; type 'string' }\n" +
			"  dimension('posted_at') { sql 'posted_at'; type 'time' }\n" +
			"\n" +
			"  measure('count') { type 'count' }\n" +
			"  measure('net_amount') { sql 'debit - credit'; type 'sum'; format 'currency' }\n" +
			"}";

	public static final String REGIONAL_ORDERS_EXTENDS =
			"cube('base_orders') {\n" +
			"  table 'public.orders'\n" +
			"  dimension('order_id') { sql 'id'; type 'number'; primaryKey true }\n" +
			"  dimension('status') { sql 'status'; type 'string' }\n" +
			"  dimension('created_at') { sql 'created_at'; type 'time' }\n" +
			"  measure('count') { type 'count' }\n" +
			"  measure('revenue') { sql 'amount'; type 'sum'; format 'currency' }\n" +
			"}\n" +
			"cube('orders_us') {\n" +
			"  basedOn 'base_orders'\n" +
			"  table 'public.orders_us'\n" +
			"  dimension('us_state') { sql 'state'; type 'string' }\n" +
			"}\n" +
			"cube('orders_eu') {\n" +
			"  basedOn 'base_orders'\n" +
			"  table 'public.orders_eu'\n" +
			"  dimension('eu_country') { sql 'country'; type 'string' }\n" +
			"}";

	public static final String MULTI_DEPARTMENT_DASHBOARD =
			"cube('hr_headcount') {\n" +
			"  table 'hr.employees'\n" +
			"  label 'Headcount'\n" +
			"  dimension('emp_id') { sql 'id'; type 'number'; primaryKey true }\n" +
			"  dimension('department') { sql 'department'; type 'string' }\n" +
			"  dimension('hire_date') { sql 'hire_date'; type 'time' }\n" +
			"  measure('headcount') { type 'count' }\n" +
			"}\n" +
			"cube('sales_revenue') {\n" +
			"  table 'sales.orders'\n" +
			"  label 'Revenue'\n" +
			"  dimension('order_id') { sql 'id'; type 'number'; primaryKey true }\n" +
			"  dimension('region') { sql 'region'; type 'string' }\n" +
			"  measure('total_orders') { type 'count' }\n" +
			"  measure('revenue') { sql 'amount'; type 'sum'; format 'currency' }\n" +
			"}";

	public static final String SALES_PIPELINE_FULL_MODEL =
			"cube {\n" +
			"  table 'public.sales'\n" +
			"  alias 'sales'\n" +
			"  label 'Sales Transactions'\n" +
			"  description 'Point-of-sale transactions across all channels'\n" +
			"  visible true\n" +
			"  meta icon: 'dollar-sign', color: '#28a745', priority: 1\n" +
			"\n" +
			"  // Primary key\n" +
			"  dimension('sale_id') { sql 'id'; type 'number'; primaryKey true }\n" +
			"\n" +
			"  // Categorical\n" +
			"  dimension('channel') { sql 'sales_channel'; type 'string'; label 'Sales Channel' }\n" +
			"  dimension('country') { sql 'country'; type 'string' }\n" +
			"  dimension('region') { sql 'region'; type 'string' }\n" +
			"  dimension('city') { sql 'city'; type 'string' }\n" +
			"\n" +
			"  // Conditional — map channel codes to labels\n" +
			"  dimension('channel_label') {\n" +
			"    type 'string'\n" +
			"    cases {\n" +
			"      when \"${table}.sales_channel = 'web'\", 'Website'\n" +
			"      when \"${table}.sales_channel = 'pos'\", 'In-Store'\n" +
			"      otherwise 'Other'\n" +
			"    }\n" +
			"  }\n" +
			"\n" +
			"  // Time\n" +
			"  dimension('sold_at') { sql 'sold_at'; type 'time'; order 'desc' }\n" +
			"\n" +
			"  // Geo — for map visualization\n" +
			"  dimension('store_location') {\n" +
			"    type 'geo'\n" +
			"    latitude { sql '${table}.store_lat' }\n" +
			"    longitude { sql '${table}.store_lng' }\n" +
			"  }\n" +
			"\n" +
			"  // KPI measures with drill-down\n" +
			"  measure('total_transactions') { type 'count'\n" +
			"    drillDown 'sale_id', 'channel', 'sold_at'\n" +
			"  }\n" +
			"  measure('revenue') { sql 'revenue'; type 'sum'; format 'currency' }\n" +
			"  measure('avg_sale') { sql 'revenue'; type 'average'; format 'currency' }\n" +
			"\n" +
			"  // Filtered measure — only online revenue\n" +
			"  measure('online_revenue') {\n" +
			"    sql 'revenue'\n" +
			"    type 'sum'\n" +
			"    format 'currency'\n" +
			"    where \"${table}.sales_channel = 'web'\"\n" +
			"  }\n" +
			"\n" +
			"  // Analysis measures - read over the finished groups, not inside them\n" +
			"  measure('revenue_running') { type 'calculated'; sql '${revenue}'; runningTotal 'allTime'; format 'currency' }\n" +
			"  measure('revenue_ytd') { type 'calculated'; sql '${revenue}'; runningTotal 'yearToDate'; format 'currency' }\n" +
			"\n" +
			"  // Star schema joins\n" +
			"  join('customers') {\n" +
			"    on '${table}.customer_id = customers.id'\n" +
			"    relationship 'manyToOne'\n" +
			"  }\n" +
			"  join('products') {\n" +
			"    on '${table}.product_id = products.id'\n" +
			"    relationship 'manyToOne'\n" +
			"  }\n" +
			"\n" +
			"  // Quick filters\n" +
			"  segment('high_value') {\n" +
			"    where '${table}.revenue > 1000'\n" +
			"    description 'Transactions above $1,000'\n" +
			"  }\n" +
			"  segment('last_30_days') {\n" +
			"    where \"${table}.sold_at >= CURRENT_DATE - INTERVAL '30 days'\"\n" +
			"  }\n" +
			"\n" +
			"  // Drill-down\n" +
			"  hierarchy('geography') {\n" +
			"    label 'Geography'\n" +
			"    levels 'country', 'region', 'city'\n" +
			"  }\n" +
			"}";

	/**
	 * One member per thing a cube can get wrong, so that every {@code error} the rules produce has a
	 * cube that produces it. A named cube, because a file may hold several and the mistakes must be
	 * found in each of them.
	 */
	public static final String ERROR_CASES =
			"cube('broken') {\n" +
			"  table 'Orders'\n" +
			"  join('Customers') { on '${table}.CustomerID = Customers.CustomerID'; relationship 'manyToOne' }\n" +
			"  join('Shippers') { via 'Customers'; on 'Customers.Region = Shippers.Region'; relationship 'oneToMany' }\n" +
			"  dimension('OrderID') { sql '${table}.OrderID'; type 'number'; primaryKey true }\n" +
			"  dimension('HalfWhere') { type 'geo'; latitude '${table}.Lat' }\n" +
			"  dimension('Where') { type 'geo'; latitude '${table}.Lat'; longitude '${table}.Lng'; order 'asc' }\n" +
			"  dimension('FarAway') { sql '${Shippers.count}'; type 'number'; subQuery true }\n" +
			"  dimension('Sideways') { sql '${table}.ShipCountry'; type 'string'; order 'sideways' }\n" +
			"  measure('Median') { sql '${table}.Freight'; type 'median' }\n" +
			"  measure('Dotted') { sql '${Customers.Region}'; type 'sum' }\n" +
			"  measure('Nope') { sql '${NotAMeasure} + 1'; type 'calculated' }\n" +
			"  measure('Freight') { sql '${table}.Freight'; type 'sum' }\n" +
			"  measure('AvgFreight') { sql '${table}.Freight'; type 'average' }\n" +
			"  measure('ShareOfAnAverage') { type 'calculated'; sql '${AvgFreight}'; shareOfTotal true }\n" +
			"  measure('ThreeMonths') { type 'calculated'; sql '${Freight}'; runningTotal '3 month' }\n" +
			"  measure('Muddled') { type 'calculated'; sql '${Freight}'; shareOfTotal true; earlierBy '1 year' }\n" +
			"  hierarchy('Nowhere') { levels(['NoSuchDimension']) }\n" +
			"}";

	/** Every sample, by name, in the order they are declared. */
	public static Map<String, String> all() {
		Map<String, String> all = new LinkedHashMap<>();
		all.put("CRM_CUSTOMER_LIST", CRM_CUSTOMER_LIST);
		all.put("ECOMMERCE_REVENUE_DASHBOARD", ECOMMERCE_REVENUE_DASHBOARD);
		all.put("COMPLETED_ORDERS_FILTERED_KPIS", COMPLETED_ORDERS_FILTERED_KPIS);
		all.put("CUSTOMER360_WITH_ORDER_STATS", CUSTOMER360_WITH_ORDER_STATS);
		all.put("PRODUCT_SALES_STAR_SCHEMA", PRODUCT_SALES_STAR_SCHEMA);
		all.put("CLOTHING_STORE_SIZE_LABELS", CLOTHING_STORE_SIZE_LABELS);
		all.put("DELIVERY_FLEET_TRACKER", DELIVERY_FLEET_TRACKER);
		all.put("RETAIL_CHAIN_STORE_LOCATOR", RETAIL_CHAIN_STORE_LOCATOR);
		all.put("FINANCE_INTERNAL_STAGING_CUBE", FINANCE_INTERNAL_STAGING_CUBE);
		all.put("REGIONAL_ORDERS_EXTENDS", REGIONAL_ORDERS_EXTENDS);
		all.put("MULTI_DEPARTMENT_DASHBOARD", MULTI_DEPARTMENT_DASHBOARD);
		all.put("SALES_PIPELINE_FULL_MODEL", SALES_PIPELINE_FULL_MODEL);
		return all;
	}
}
