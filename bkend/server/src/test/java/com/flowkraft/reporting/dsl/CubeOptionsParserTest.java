package com.flowkraft.reporting.dsl;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import org.junit.jupiter.api.Test;

import com.flowkraft.reporting.dsl.cube.CubeOptions;
import com.flowkraft.reporting.dsl.cube.CubeOptionsParser;

/**
 * Business use-case tests for the Cube Groovy DSL.
 *
 * Each test is a real-world scenario that a DataPallas user would configure
 * in their {reportCode}-cube-config.groovy file:
 *
 *   GETTING STARTED — first cubes a new user creates
 *     #1   CRM Customer List             — simplest useful cube
 *     #2   E-Commerce Revenue Dashboard  — KPI measures with drill-down
 *     #3   Completed Orders Report       — custom SQL + filtered measures
 *
 *   JOINS — connecting related tables
 *     #4   Customer 360 with Order Stats — subQuery dimension for nested aggregation
 *     #5   Product Sales Star Schema     — fact table joining two dimension tables
 *
 *   RICH DIMENSIONS — beyond simple columns
 *     #6   Clothing Store Size Labels    — cases for conditional value mapping
 *     #7   Delivery Fleet Tracker        — geo dimensions for map visualization
 *     #8   Retail Chain Store Locator    — hierarchies for geographic drill-down
 *
 *   GOVERNANCE & REUSE
 *     #9   Finance Internal Staging Cube — hidden cube with alias
 *     #10  Regional Orders (extends)     — inherit from base cube
 *
 *   MULTI-CUBE & KITCHEN SINK
 *     #11  Multi-Department Dashboard    — two named cubes in one config
 *     #12  Sales Pipeline Full Model     — every feature combined
 *     #13  Empty Config Fallback         — graceful defaults
 *
 *   THE VIEWER'S OWN FILTERS
 *     #16  Filter lists (choices)  — a dimension says where its values come from
 *
 * <p><b>📖 Tests are the regression net for the DSL syntax contract.</b>
 * Every test fixture uses canonical block form. Adding a test that uses the
 * legacy parens/list-of-maps form silently weakens the contract — refuse it
 * in review. See
 * {@link com.flowkraft.reporting.dsl.common.DSLPrinciplesReadme#iAmImportantReadme()}
 * for the full principles.
 */
public class CubeOptionsParserTest {

    static { com.flowkraft.reporting.dsl.common.DSLPrinciplesReadme.iAmImportantReadme(); }


	// ═════════════════════════════════════════════════════════════════════════════
	// GETTING STARTED — First cubes a new user would create
	// ═════════════════════════════════════════════════════════════════════════════

	// ─────────────────────────────────────────────────────────────────────────────
	// #1  CRM Customer List
	//     A sales rep wants to explore their customer table — just list who's in
	//     the database with name, country, and a count. The simplest useful cube.
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	public void testCrmCustomerList() throws Exception {
		String dsl = CubeDslSamples.CRM_CUSTOMER_LIST;

		CubeOptions result = CubeOptionsParser.parseGroovyCubeDslCode(dsl);

		assertEquals("public.customers", result.getTable());
		assertEquals("Customers", result.getLabel());
		assertEquals("All registered customers", result.getDescription());

		List<Map<String, Object>> dims = result.getDimensions();
		assertEquals(3, dims.size());
		assertEquals(true, dims.get(0).get("primaryKey"));
		assertEquals("string", dims.get(1).get("type"));
		// Default sort on country dimension
		assertEquals("asc", dims.get(2).get("order"));

		assertEquals(1, result.getMeasures().size());
		assertEquals("count", result.getMeasures().get(0).get("type"));

		assertTrue(result.getJoins().isEmpty());
		assertTrue(result.getSegments().isEmpty());
		assertTrue(result.getHierarchies().isEmpty());
	}

	// ─────────────────────────────────────────────────────────────────────────────
	// #2  E-Commerce Revenue Dashboard
	//     The dashboard every online store has: how many orders, total revenue,
	//     average order value. The count measure has drillDown so the user
	//     can click on the number and see the underlying orders.
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	@SuppressWarnings("unchecked")
	public void testEcommerceRevenueDashboard() throws Exception {
		String dsl = CubeDslSamples.ECOMMERCE_REVENUE_DASHBOARD;

		CubeOptions result = CubeOptionsParser.parseGroovyCubeDslCode(dsl);

		assertEquals("Orders", result.getLabel());
		assertEquals("shopping-cart", result.getMeta().get("icon"));

		// Time dimension with default sort descending (newest first)
		assertEquals("desc", result.getDimensions().get(2).get("order"));

		// Drill-down on count measure — click to see underlying orders
		List<Map<String, Object>> meas = result.getMeasures();
		assertEquals(5, meas.size());
		List<String> drillMembers = (List<String>) meas.get(0).get("drillDown");
		assertNotNull(drillMembers);
		assertEquals(3, drillMembers.size());
		assertEquals("order_id", drillMembers.get(0));
		assertEquals("status", drillMembers.get(1));
		assertEquals("created_at", drillMembers.get(2));

		// Revenue measures with currency format
		assertEquals("currency", meas.get(1).get("format"));
		assertEquals("average", meas.get(2).get("type"));

		// Analysis measures - a share of the total and the same months a year earlier
		assertEquals(Boolean.TRUE, meas.get(3).get("shareOfTotal"));
		assertEquals("percent", meas.get(3).get("format"));
		assertEquals("1 year", meas.get(4).get("earlierBy"));
	}

	// ─────────────────────────────────────────────────────────────────────────────
	// #3  Completed Orders Report
	//     Accounting needs total orders AND completed orders side by side.
	//     The completed_count measure uses a filter — only counts rows where
	//     status = 'completed'. This is the most common measure filter pattern.
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	@SuppressWarnings("unchecked")
	public void testCompletedOrdersFilteredKpis() throws Exception {
		String dsl = CubeDslSamples.COMPLETED_ORDERS_FILTERED_KPIS;

		CubeOptions result = CubeOptionsParser.parseGroovyCubeDslCode(dsl);

		assertNull(result.getTable());
		assertTrue(result.getSql().contains("2024-01-01"));
		assertEquals("Orders 2024+", result.getLabel());

		List<Map<String, Object>> meas = result.getMeasures();
		assertEquals(3, meas.size());

		// Unfiltered total
		assertEquals("total_orders", meas.get(0).get("name"));
		assertNull(meas.get(0).get("where"));

		// Filtered: only completed
		assertEquals("completed_count", meas.get(1).get("name"));
		List<String> where1 = (List<String>) meas.get(1).get("where");
		assertNotNull(where1);
		assertEquals(1, where1.size());
		assertTrue(where1.get(0).contains("completed"));

		// Filtered: only high-value
		List<String> where2 = (List<String>) meas.get(2).get("where");
		assertEquals(1, where2.size());
		assertTrue(where2.get(0).contains("500"));
		assertEquals("currency", meas.get(2).get("format"));
	}

	// ═════════════════════════════════════════════════════════════════════════════
	// JOINS — Connecting related tables
	// ═════════════════════════════════════════════════════════════════════════════

	// ─────────────────────────────────────────────────────────────────────────────
	// #4  Customer 360 with Order Stats
	//     Support team wants each customer with their order count displayed as
	//     a dimension (not a measure). The subQuery dimension pulls the count
	//     from the orders cube — enabling "avg orders per customer" in pivots.
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	public void testCustomer360WithOrderStats() throws Exception {
		String dsl = CubeDslSamples.CUSTOMER360_WITH_ORDER_STATS;

		CubeOptions result = CubeOptionsParser.parseGroovyCubeDslCode(dsl);

		assertEquals("Customer 360", result.getLabel());

		// Sub-query dimension: order count as a customer attribute
		Map<String, Object> orderCountDim = result.getDimensions().get(4);
		assertEquals("order_count", orderCountDim.get("name"));
		assertEquals("number", orderCountDim.get("type"));
		assertEquals(true, orderCountDim.get("subQuery"));
		assertTrue(((String) orderCountDim.get("sql")).contains("orders.count"));

		// Join
		assertEquals(1, result.getJoins().size());
		assertEquals("oneToMany", result.getJoins().get(0).get("relationship"));
	}

	// ─────────────────────────────────────────────────────────────────────────────
	// #5  Product Sales Star Schema
	//     Product manager wants revenue per product. The order_items fact table
	//     joins to both orders and products. All six standard measure types.
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	@SuppressWarnings("unchecked")
	public void testProductSalesStarSchema() throws Exception {
		String dsl = CubeDslSamples.PRODUCT_SALES_STAR_SCHEMA;

		CubeOptions result = CubeOptionsParser.parseGroovyCubeDslCode(dsl);

		// Computed SQL in measure
		assertEquals("quantity * unit_price", result.getMeasures().get(1).get("sql"));

		// All six measure types
		List<Map<String, Object>> meas = result.getMeasures();
		assertEquals(6, meas.size());
		assertEquals("count", meas.get(0).get("type"));
		assertEquals("sum", meas.get(1).get("type"));
		assertEquals("countUnique", meas.get(2).get("type"));
		assertEquals("average", meas.get(3).get("type"));
		assertEquals("minimum", meas.get(4).get("type"));
		assertEquals("maximum", meas.get(5).get("type"));

		// Drill-down on items_sold
		List<String> drill = (List<String>) meas.get(0).get("drillDown");
		assertEquals(1, drill.size());
		assertEquals("id", drill.get(0));

		// Two joins
		assertEquals(2, result.getJoins().size());
		for (Map<String, Object> j : result.getJoins()) {
			assertEquals("manyToOne", j.get("relationship"));
		}
	}

	// ═════════════════════════════════════════════════════════════════════════════
	// RICH DIMENSIONS — Beyond simple columns
	// ═════════════════════════════════════════════════════════════════════════════

	// ─────────────────────────────────────────────────────────────────────────────
	// #6  Clothing Store Size Labels
	//     The database stores sizes as codes ('xs', 'sm', 'md', 'lg', 'xl').
	//     The report needs human-readable labels. The cases dimension maps
	//     raw codes to display names — no SQL CASE statement needed in the query.
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	@SuppressWarnings("unchecked")
	public void testClothingStoreSizeLabels() throws Exception {
		String dsl = CubeDslSamples.CLOTHING_STORE_SIZE_LABELS;

		CubeOptions result = CubeOptionsParser.parseGroovyCubeDslCode(dsl);

		// Size label dimension with cases
		Map<String, Object> sizeDim = result.getDimensions().get(2);
		assertEquals("size_label", sizeDim.get("name"));
		Map<String, Object> sizeCase = (Map<String, Object>) sizeDim.get("cases");
		assertNotNull(sizeCase);

		List<Map<String, Object>> sizeWhens = (List<Map<String, Object>>) sizeCase.get("when");
		assertEquals(5, sizeWhens.size());
		assertTrue(((String) sizeWhens.get(0).get("sql")).contains("xs"));
		assertEquals("Extra Small", sizeWhens.get(0).get("label"));
		assertEquals("Extra Large", sizeWhens.get(4).get("label"));

		assertEquals("Unknown", sizeCase.get("otherwise"));

		// Price tier dimension — cases without otherwise
		Map<String, Object> priceDim = result.getDimensions().get(3);
		Map<String, Object> priceCase = (Map<String, Object>) priceDim.get("cases");
		List<Map<String, Object>> priceWhens = (List<Map<String, Object>>) priceCase.get("when");
		assertEquals(3, priceWhens.size());
		assertEquals("Budget", priceWhens.get(0).get("label"));
		assertEquals("Premium", priceWhens.get(2).get("label"));
		assertNull(priceCase.get("otherwise")); // no otherwise line
	}

	// ─────────────────────────────────────────────────────────────────────────────
	// #7  Delivery Fleet Tracker
	//     Logistics team needs to see delivery trucks on a map. The geo dimension
	//     type combines latitude and longitude into a single plottable field.
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	@SuppressWarnings("unchecked")
	public void testDeliveryFleetTracker() throws Exception {
		String dsl = CubeDslSamples.DELIVERY_FLEET_TRACKER;

		CubeOptions result = CubeOptionsParser.parseGroovyCubeDslCode(dsl);

		assertEquals("Delivery Fleet", result.getLabel());

		// Current location — geo dimension with lat/lng
		Map<String, Object> location = result.getDimensions().get(3);
		assertEquals("current_location", location.get("name"));
		assertEquals("geo", location.get("type"));
		Map<String, Object> lat = (Map<String, Object>) location.get("latitude");
		Map<String, Object> lng = (Map<String, Object>) location.get("longitude");
		assertNotNull(lat);
		assertNotNull(lng);
		assertEquals("${table}.lat", lat.get("sql"));
		assertEquals("${table}.lng", lng.get("sql"));

		// Destination — second geo dimension
		Map<String, Object> dest = result.getDimensions().get(4);
		assertEquals("geo", dest.get("type"));
		Map<String, Object> destLat = (Map<String, Object>) dest.get("latitude");
		assertEquals("${table}.dest_lat", destLat.get("sql"));
	}

	// ─────────────────────────────────────────────────────────────────────────────
	// #8  Retail Chain Store Locator
	//     Operations team needs to drill down: Country → Region → City to find
	//     stores. Segments provide quick filters for new vs established stores.
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	@SuppressWarnings("unchecked")
	public void testRetailChainStoreLocator() throws Exception {
		String dsl = CubeDslSamples.RETAIL_CHAIN_STORE_LOCATOR;

		CubeOptions result = CubeOptionsParser.parseGroovyCubeDslCode(dsl);

		// Dimension with extra metadata
		Map<String, Object> openedDim = result.getDimensions().get(5);
		assertEquals("Opening Date", openedDim.get("label"));
		assertEquals("Date the store first opened", openedDim.get("description"));

		// Segment
		assertEquals(1, result.getSegments().size());
		assertEquals("new_stores", result.getSegments().get(0).get("name"));
		assertEquals("Opened within the last year", result.getSegments().get(0).get("description"));

		// Hierarchy
		assertEquals(1, result.getHierarchies().size());
		List<String> levels = (List<String>) result.getHierarchies().get(0).get("levels");
		assertEquals(3, levels.size());
		assertEquals("country", levels.get(0));
		assertEquals("region", levels.get(1));
		assertEquals("city", levels.get(2));
	}

	// ═════════════════════════════════════════════════════════════════════════════
	// GOVERNANCE & REUSE
	// ═════════════════════════════════════════════════════════════════════════════

	// ─────────────────────────────────────────────────────────────────────────────
	// #9  Finance Internal Staging Cube
	//     The finance team has a staging table for reconciliation. Hidden from
	//     the dashboard picker (public_ false) but joinable from other cubes.
	//     Uses alias because the table name exceeds Postgres' 63-char limit.
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	public void testFinanceInternalStagingCube() throws Exception {
		String dsl = CubeDslSamples.FINANCE_INTERNAL_STAGING_CUBE;

		CubeOptions result = CubeOptionsParser.parseGroovyCubeDslCode(dsl);

		assertEquals("fin_recon", result.getAlias());
		assertEquals(false, result.getVisible());
		assertEquals("Reconciliation (staging)", result.getLabel());
		assertEquals("debit - credit", result.getMeasures().get(1).get("sql"));
	}

	// ─────────────────────────────────────────────────────────────────────────────
	// #10  Regional Orders (extends base)
	//     The company has orders_us and orders_eu tables with identical structure.
	//     A base cube defines the common dimensions/measures, then each regional
	//     cube extends it and only overrides the table name. DRY principle.
	//     (Actual inheritance resolution happens in the backend, not the parser —
	//     the parser just captures the extends_ reference as a string.)
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	public void testRegionalOrdersExtends() throws Exception {
		String dsl = CubeDslSamples.REGIONAL_ORDERS_EXTENDS;

		CubeOptions result = CubeOptionsParser.parseGroovyCubeDslCode(dsl);

		Map<String, CubeOptions> named = result.getNamedOptions();
		assertEquals(3, named.size());

		// Base cube — no extends
		CubeOptions base = named.get("base_orders");
		assertNotNull(base);
		assertNull(base.getBasedOn());
		assertEquals("public.orders", base.getTable());
		assertEquals(3, base.getDimensions().size());
		assertEquals(2, base.getMeasures().size());

		// US cube — extends base, adds state dimension
		CubeOptions us = named.get("orders_us");
		assertNotNull(us);
		assertEquals("base_orders", us.getBasedOn());
		assertEquals("public.orders_us", us.getTable());
		assertEquals(1, us.getDimensions().size());
		assertEquals("us_state", us.getDimensions().get(0).get("name"));

		// EU cube — extends base, adds country dimension
		CubeOptions eu = named.get("orders_eu");
		assertEquals("base_orders", eu.getBasedOn());
		assertEquals("public.orders_eu", eu.getTable());
		assertEquals("eu_country", eu.getDimensions().get(0).get("name"));
	}

	// ═════════════════════════════════════════════════════════════════════════════
	// MULTI-CUBE & KITCHEN SINK
	// ═════════════════════════════════════════════════════════════════════════════

	// ─────────────────────────────────────────────────────────────────────────────
	// #11  Multi-Department Dashboard
	//     The CEO's dashboard shows HR headcount alongside Sales revenue.
	//     Two named cubes in one config file — one for each department.
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	public void testMultiDepartmentDashboard() throws Exception {
		String dsl = CubeDslSamples.MULTI_DEPARTMENT_DASHBOARD;

		CubeOptions result = CubeOptionsParser.parseGroovyCubeDslCode(dsl);

		// Unnamed default is empty
		assertNull(result.getTable());

		Map<String, CubeOptions> named = result.getNamedOptions();
		assertEquals(2, named.size());

		CubeOptions hr = named.get("hr_headcount");
		assertEquals("hr.employees", hr.getTable());
		assertEquals("Headcount", hr.getLabel());
		assertEquals("time", hr.getDimensions().get(2).get("type"));

		CubeOptions sales = named.get("sales_revenue");
		assertEquals("Revenue", sales.getLabel());
		assertEquals("currency", sales.getMeasures().get(1).get("format"));
	}

	// ─────────────────────────────────────────────────────────────────────────────
	// #12  Sales Pipeline Full Model
	//     A complete, realistic cube that a BI analyst would build: the sales
	//     fact table with every feature — metadata, KPI measures with drill-down
	//     and filters, joins, segments, hierarchy, and a geo dimension.
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	@SuppressWarnings("unchecked")
	public void testSalesPipelineFullModel() throws Exception {
		String dsl = CubeDslSamples.SALES_PIPELINE_FULL_MODEL;

		CubeOptions result = CubeOptionsParser.parseGroovyCubeDslCode(dsl);

		// ── Cube-level metadata ──
		assertEquals("public.sales", result.getTable());
		assertEquals("sales", result.getAlias());
		assertEquals("Sales Transactions", result.getLabel());
		assertEquals("Point-of-sale transactions across all channels", result.getDescription());
		assertEquals(true, result.getVisible());
		assertEquals("dollar-sign", result.getMeta().get("icon"));
		assertEquals(1, result.getMeta().get("priority"));

		// ── Dimensions ──
		assertEquals(8, result.getDimensions().size());

		// Primary key
		assertEquals(true, result.getDimensions().get(0).get("primaryKey"));

		// Case dimension
		Map<String, Object> channelLabel = result.getDimensions().get(5);
		assertEquals("channel_label", channelLabel.get("name"));
		Map<String, Object> caseBlock = (Map<String, Object>) channelLabel.get("cases");
		List<Map<String, Object>> whens = (List<Map<String, Object>>) caseBlock.get("when");
		assertEquals(2, whens.size());
		assertEquals("Website", whens.get(0).get("label"));
		assertEquals("Other", caseBlock.get("otherwise"));

		// Time dimension with sort
		assertEquals("desc", result.getDimensions().get(6).get("order"));

		// Geo dimension
		Map<String, Object> geo = result.getDimensions().get(7);
		assertEquals("geo", geo.get("type"));
		assertEquals("${table}.store_lat", ((Map<String, Object>) geo.get("latitude")).get("sql"));

		// ── Measures ──
		List<Map<String, Object>> meas = result.getMeasures();
		assertEquals(6, meas.size());

		// Drill-down on count
		List<String> drill = (List<String>) meas.get(0).get("drillDown");
		assertEquals(3, drill.size());

		// Filtered measure
		List<String> where = (List<String>) meas.get(3).get("where");
		assertEquals(1, where.size());
		assertTrue(where.get(0).contains("web"));

		// Analysis measures - a running total and a year-to-date total over the same base
		assertEquals("allTime", meas.get(4).get("runningTotal"));
		assertEquals("yearToDate", meas.get(5).get("runningTotal"));

		// ── Joins ──
		assertEquals(2, result.getJoins().size());

		// ── Segments ──
		assertEquals(2, result.getSegments().size());
		assertEquals("high_value", result.getSegments().get(0).get("name"));

		// ── Hierarchies ──
		assertEquals(1, result.getHierarchies().size());
		List<String> levels = (List<String>) result.getHierarchies().get(0).get("levels");
		assertEquals(3, levels.size());
	}

	// ─────────────────────────────────────────────────────────────────────────────
	// #13  Empty Config Fallback
	//      User hasn't created a cube config yet, or the file is blank.
	//      Must return a valid empty CubeOptions, never throw.
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	public void testEmptyConfigFallback() throws Exception {
		CubeOptions result1 = CubeOptionsParser.parseGroovyCubeDslCode(null);
		assertNotNull(result1);
		assertNull(result1.getTable());
		assertNull(result1.getLabel());
		assertNull(result1.getBasedOn());
		assertTrue(result1.getDimensions().isEmpty());
		assertTrue(result1.getMeasures().isEmpty());
		assertTrue(result1.getJoins().isEmpty());
		assertTrue(result1.getSegments().isEmpty());
		assertTrue(result1.getHierarchies().isEmpty());

		CubeOptions result2 = CubeOptionsParser.parseGroovyCubeDslCode("");
		assertNotNull(result2);

		CubeOptions result3 = CubeOptionsParser.parseGroovyCubeDslCode("   ");
		assertNotNull(result3);
	}

	// ═════════════════════════════════════════════════════════════════════════════
	// WHAT THE PARSER TELLS THE AUTHOR — warnings, errors and folders
	// ═════════════════════════════════════════════════════════════════════════════

	/** A cube whose author misspelled things, one mistake per member. */
	private static final String TYPOS = "cube {\n" +
			"  table 'Orders'\n" +
			"  join('Customers') { on '${table}.CustomerID = Customers.CustomerID'; relationshp 'manyToOne' }\n" +
			"  join('Shippers') { on '${table}.ShipVia = Shippers.ShipperID'; relationship 'oneToMnay' }\n" +
			"  dimension('OrderID') { sql '${table}.OrderID'; type 'number'; primayKey true }\n" +
			"  dimension('Key1') { sql '${table}.OrderID'; type 'number'; primaryKey true }\n" +
			"  dimension('Key2') { sql '${table}.CustomerID'; type 'string'; primaryKey true }\n" +
			"  dimension('Country') { sql '${table}.ShipCountry'; type 'strng'; owner_team 'analytics' }\n" +
			"  measure('Freight') { sql '${table}.Freight'; type 'sum'; format 'krona'; lable 'Freight' }\n" +
			"}";

	private static List<String> messages(CubeOptions cube, String level) {
		List<String> lines = new ArrayList<>();
		for (Map<String, Object> warning : cube.getWarnings()) {
			if (level.equals(warning.get("level"))) lines.add(warning.get("message").toString());
		}
		return lines;
	}

	// ─────────────────────────────────────────────────────────────────────────────
	// #14  What the author is told
	//      A cube nobody can run is worth saying so about, and a cube that runs but
	//      ignores half of what its author wrote is worth saying so too. Both are in
	//      the parsed cube, so the editor shows them without asking again.
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	public void testWarningsAndErrorsSayWhatToFix() throws Exception {
		// The tests' own cubes are written correctly, so the only warnings they hear are about the
		// two keys DataPallas keeps for other tools and does not read. A new warning that fires on
		// a good cube fails here — and so does a key that says it is "not used yet" once something
		// uses it: W4 reads format, runningTotal and drillDown, and none of the three may
		// still be telling the author that nothing does.
		Set<String> kept = Set.of("meta", "basedOn");
		for (Map.Entry<String, String> sample : CubeDslSamples.all().entrySet()) {
			CubeOptions parsed = CubeOptionsParser.parseGroovyCubeDslCode(sample.getValue());
			for (Map<String, Object> warning : parsed.getWarnings()) {
				String key = Objects.toString(warning.get("key"), "");
				assertEquals("warning", warning.get("level"),
						sample.getKey() + " is a correct cube, so it has no error: " + warning);
				assertTrue(kept.contains(key),
						sample.getKey() + " should say nothing about '" + key + "': " + warning);
				assertFalse(warning.get("message").toString().contains("is not used yet"),
						"W4 reads these keys, so nothing may still say they are unused: " + warning);
			}
		}

		CubeOptions typos = CubeOptionsParser.parseGroovyCubeDslCode(TYPOS);
		List<String> said = messages(typos, "warning");
		assertTrue(messages(typos, "error").isEmpty(), "A typo is not an error: the cube still runs");

		assertTrue(said.contains("unknown key 'primayKey' in dimension OrderID — did you mean 'primaryKey'?"),
				"A misspelled key is named, with the key it is close to: " + said);
		assertTrue(said.contains("unknown key 'lable' in measure Freight — did you mean 'label'?"), said.toString());
		assertTrue(said.contains("unknown key 'relationshp' in join Customers — did you mean 'relationship'?"), said.toString());
		assertEquals(1, said.stream().filter(line -> line.contains("'relationshp'")).count(),
				"One line per mistake, not one per rule that noticed it: " + said);
		assertTrue(said.contains("unknown key 'owner_team' in dimension Country"),
				"A key far from every known one is still kept and still mentioned, with no guess: " + said);

		assertTrue(said.contains("dimension 'Country': type 'strng' is not a dimension type, so it is read "
				+ "as a plain string — did you mean 'string'?"), said.toString());
		assertTrue(said.contains("join 'Shippers': relationship 'oneToMnay' is not a relationship, so it is counted as 'manyToOne' and this join is left out of the double-counting fix — did you mean 'oneToMany'?"), said.toString());
		assertTrue(said.contains("measure 'Freight': format 'krona' is not a format, so the number is shown "
				+ "as it is returned."), said.toString());
		assertTrue(said.contains("dimension 'Key2': primaryKey is already declared on another dimension, and the first declared is the key."), said.toString());

		// P2/P4: what the author wrote is still there, in the order they wrote it — the warning is
		// about what DataPallas reads, not about what it throws away.
		Map<String, Object> orderId = typos.getDimensions().get(0);
		assertEquals("true", Objects.toString(orderId.get("primayKey")), "The unknown key is kept");
		assertEquals(List.of("name", "sql", "type", "primayKey"), new ArrayList<>(orderId.keySet()),
				"and it is kept where the author wrote it");
		assertEquals("manyToOne", typos.getJoins().get(0).get("relationshp"), "and so is a join's");

		// The error DSL: one member per thing a cube can get wrong, one error each, and the member
		// is named in the entry itself so the editor can point at it.
		CubeOptions file = CubeOptionsParser.parseGroovyCubeDslCode(CubeDslSamples.ERROR_CASES);
		List<Map<String, Object>> errors = new ArrayList<>();
		for (Map<String, Object> warning : file.getWarnings()) {
			if ("error".equals(warning.get("level"))) errors.add(warning);
		}
		assertEquals(11, errors.size(), "One error per broken member: " + errors);
		List<String> members = new ArrayList<>();
		for (Map<String, Object> error : errors) {
			assertEquals("broken", error.get("cube"), "A named cube is checked like any other: " + error);
			assertTrue(error.get("message").toString().contains("'" + error.get("member") + "'"),
					"The message names the member it is about: " + error);
			members.add(error.get("member").toString());
		}
		assertEquals(List.of("HalfWhere", "Where", "FarAway", "Sideways", "Median", "Dotted", "Nope",
				"ShareOfAnAverage", "ThreeMonths", "Muddled", "Nowhere"), members,
				"Every error case has exactly one member");
	}

	// ─────────────────────────────────────────────────────────────────────────────
	// #15  Which table each field lives on
	//      The field picker groups a cube's dimensions by the table they read, so it
	//      needs the answer next to the cube, not one HTTP call per field.
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	public void testDimensionTablesSayWhereEachFieldLives() throws Exception {
		String sales = Files.readString(Paths.get(
				"../../asbl/src/main/external-resources/db-template/config/samples-cubes/northwind",
				"northwind-sales-cube-config.groovy"));
		Map<String, String> where = CubeOptionsParser.parseGroovyCubeDslCode(sales).getDimensionTables();
		// The Northwind cubes name every table the ANSI way, because that is how their bundled
		// SQLite Northwind creates them, so the table a field lives on comes back as the cube
		// writes it - quotes and all. A picker that wants it plain unquotes it for display.
		assertEquals("\"Categories\"", where.get("CategoryName"), "A field of a joined table names it");
		assertEquals("\"Order Details\"", where.get("Quantity"),
				"and a joined table whose name needs quotes is named as the cube writes it");
		assertEquals("", where.get("ShipCountry"), "A field of the cube's own table names nothing");

		String rules = "cube {\n" +
				"  table 'Orders'\n" +
				"  join('Orders2') { on '${table}.OrderID = Orders2.OrderID'; relationship 'manyToOne' }\n" +
				"  join('Customers') { on '${table}.CustomerID = Customers.CustomerID'; relationship 'manyToOne' }\n" +
				"  join('Shippers') { on '${table}.ShipVia = Shippers.ShipperID'; relationship 'manyToOne' }\n" +
				"  join('Regions') { via 'Customers'; on 'Customers.Region = Regions.Region'; relationship 'manyToOne' }\n" +
				"  dimension('NotAJoin') { sql 'myOrders2.Freight'; type 'number' }\n" +
				"  dimension('Cased') { sql 'orders2.Freight'; type 'number' }\n" +
				"  dimension('InAString') { sql \"CASE WHEN ${table}.ShipCountry = 'Customers.Region' THEN 1 END\"; type 'number' }\n" +
				"  dimension('HowMany') { sql '${Customers.count}'; type 'number'; subQuery true }\n" +
				"  dimension('Both') { sql 'Customers.Region || Shippers.CompanyName'; type 'string' }\n" +
				"  dimension('FarSide') { sql 'Regions.Description'; type 'string' }\n" +
				"}";
		Map<String, String> byRule = CubeOptionsParser.parseGroovyCubeDslCode(rules).getDimensionTables();
		assertEquals("", byRule.get("NotAJoin"), "A longer name that ends in a join's name is not that join");
		assertEquals("Orders2", byRule.get("Cased"), "A table name is read whichever case it is written in");
		assertEquals("", byRule.get("InAString"), "A join's name inside a string literal is text, not a table");
		assertEquals("", byRule.get("HowMany"),
				"A subQuery reads its table inside itself, so the field is the cube's own");
		assertEquals("Customers", byRule.get("Both"), "Two tables: the first the cube declares");
		assertEquals("Regions", byRule.get("FarSide"),
				"A join hanging off another join is still the one table the field reads");

		// A file with several cubes: each one gets its own map, because each has its own joins.
		CubeOptions file = CubeOptionsParser.parseGroovyCubeDslCode(CubeDslSamples.MULTI_DEPARTMENT_DASHBOARD);
		for (Map.Entry<String, CubeOptions> named : file.getNamedOptions().entrySet()) {
			assertEquals(named.getValue().getDimensions().size(), named.getValue().getDimensionTables().size(),
					"Every dimension of '" + named.getKey() + "' is in its own map");
		}
	}

	// ─────────────────────────────────────────────────────────────────────────────
	// #16  The keys the viewer's own filters bring (W1)
	//      A filter list is a dimension's business: the author says where its values
	//      come from, and a measure asking for one is told that nothing reads it.
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	public void testFilterOptionsIsADimensionKey() throws Exception {
		String dsl = "cube {\n" +
				"  table 'Orders'\n" +
				"  dimension('ShipCountry') { label 'Ship Country'; sql '\"ShipCountry\"'; type 'string'\n" +
				"    choices 'SELECT Country FROM Customers ORDER BY Country' }\n" +
				"  dimension('OrderDate') { sql '\"OrderDate\"'; type 'time' }\n" +
				"  measure('Freight') { sql '\"Freight\"'; type 'sum'\n" +
				"    choices 'SELECT 1' }\n" +
				"}";

		CubeOptions cube = CubeOptionsParser.parseGroovyCubeDslCode(dsl);

		// The author's SQL is kept exactly as written: the endpoint runs it, so a changed character
		// is a changed query.
		assertEquals("SELECT Country FROM Customers ORDER BY Country",
				cube.getDimensions().get(0).get("choices"),
				"choices is stored on the dimension, verbatim");
		assertFalse(cube.getDimensions().get(1).containsKey("choices"),
				"and a dimension the author left alone has no filter list of its own");

		List<String> said = messages(cube, "warning");
		assertTrue(messages(cube, "error").isEmpty(), "Nothing here stops the cube from running: " + said);
		assertTrue(said.stream().noneMatch(line -> line.contains("unknown key 'choices' in dimension")),
				"choices is a known dimension key, not a typo: " + said);
		assertEquals(1, said.stream().filter(line -> line.contains("choices")).count(),
				"One line about it, and it is the measure's: " + said);
		assertTrue(said.contains("measure 'Freight': choices is ignored, because only dimensions have "
				+ "filter lists."), said.toString());

		// A dimension with no choices says nothing at all: the list is then the generator's,
		// which is the usual case and not worth a word.
		assertTrue(said.stream().noneMatch(line -> line.contains("OrderDate")),
				"A dimension without choices is not mentioned: " + said);
	}

	// ─────────────────────────────────────────────────────────────────────────────
	// #17  The keys the analysis features bring (W4)
	//      What a number means (format, currency) and how it is read over the
	//      finished groups (share, window, prior period) - each reaching the parsed
	//      output as written, and each refused where it cannot mean anything.
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	public void testAnalysisKeysReachTheParsedCube() throws Exception {
		String dsl = "cube {\n" +
				"  table 'Orders'\n" +
				"  currency 'EUR'\n" +
				"  dimension('OrderDate') { sql '${table}.OrderDate'; type 'time' }\n" +
				"  dimension('Depot') { type 'geo'; latitude '${table}.Lat'; longitude '${table}.Lng' }\n" +
				"  measure('Revenue') { sql '${table}.Amount'; type 'sum'; format 'currency'\n" +
				"            drillDown 'OrderDate' }\n" +
				"  measure('RevenueShare') { type 'calculated'; sql '${Revenue}'; shareOfTotal true; format 'percent' }\n" +
				"  measure('RevenueRunning') { type 'calculated'; sql '${Revenue}'; runningTotal 'allTime' }\n" +
				"  measure('RevenueYTD') { type 'calculated'; sql '${Revenue}'; runningTotal 'yearToDate' }\n" +
				"  measure('RevenuePriorYear') { type 'calculated'; sql '${Revenue}'; earlierBy '1 year' }\n" +
				"}";

		CubeOptions cube = CubeOptionsParser.parseGroovyCubeDslCode(dsl);
		assertTrue(messages(cube, "error").isEmpty(), "Nothing here is wrong: " + messages(cube, "error"));

		// What the numbers are in, for the one formatter every mode uses.
		assertEquals("EUR", cube.getCurrency(), "The cube's currency is the cube's");
		assertEquals("currency", measure(cube, "Revenue").get("format"));
		assertEquals("percent", measure(cube, "RevenueShare").get("format"));
		assertEquals(List.of("OrderDate"), measure(cube, "Revenue").get("drillDown"));

		// The three ways of reading a measure over the finished groups, each stored as written: the
		// generator is what turns them into SQL, and it reads exactly these keys.
		assertEquals(Boolean.TRUE, measure(cube, "RevenueShare").get("shareOfTotal"));
		assertEquals("allTime", measure(cube, "RevenueRunning").get("runningTotal"),
				"The running total from the first period");
		assertEquals("yearToDate", measure(cube, "RevenueYTD").get("runningTotal"), "and its to-date form");
		assertEquals("1 year", measure(cube, "RevenuePriorYear").get("earlierBy"));

		// A map point is a pair, and both halves of it are the author's own SQL.
		Map<String, Object> depot = cube.getDimensions().get(1);
		assertEquals("${table}.Lat", depot.get("latitude"));
		assertEquals("${table}.Lng", depot.get("longitude"));

		// A cube that says nothing about money is still in something: a formatter with no currency
		// to write has to guess, and the answer is the same everywhere instead.
		assertEquals("USD", CubeOptionsParser.parseGroovyCubeDslCode("cube { table 'Orders' }").getCurrency(),
				"A cube that does not say is in USD");
		assertTrue(messages(CubeOptionsParser.parseGroovyCubeDslCode(
				"cube { table 'Orders'; currency 'euros' }"), "warning").stream()
						.anyMatch(line -> line.contains("is not a currency code")),
				"and one that says something that is not a currency code is told so");
	}

	/** #17, the other half — the two analysis measures a cube cannot mean. */
	@Test
	public void testAnalysisKeysThatCannotMeanAnythingAreRefused() throws Exception {

		// A share of an average is not a share of anything: averages do not add up to a total.
		List<String> ofAnAverage = messages(CubeOptionsParser.parseGroovyCubeDslCode("cube {\n" +
				"  table 'Orders'\n" +
				"  measure('AvgRevenue') { sql '${table}.Amount'; type 'average' }\n" +
				"  measure('AvgShare') { type 'calculated'; sql '${AvgRevenue}'; shareOfTotal true }\n" +
				"}"), "error");
		assertTrue(ofAnAverage.stream().anyMatch(line -> line.contains("never of an average")),
				"A share of an average is an error, not a warning: " + ofAnAverage);

		// Only the runningTotal words the generator writes are offered, and the message says which.
		List<String> aMovingWindow = messages(CubeOptionsParser.parseGroovyCubeDslCode("cube {\n" +
				"  table 'Orders'\n" +
				"  measure('Revenue') { sql '${table}.Amount'; type 'sum' }\n" +
				"  measure('Revenue3M') { type 'calculated'; sql '${Revenue}'; runningTotal '3 month' }\n" +
				"}"), "error");
		assertTrue(aMovingWindow.stream().anyMatch(line -> line.contains(
				"runningTotal is one of allTime, yearToDate, quarterToDate, monthToDate, weekToDate")),
				"runningTotal '3 month' is refused, and the message says what is built: " + aMovingWindow);
	}

	/** One measure of a parsed cube, by name. */
	private static Map<String, Object> measure(CubeOptions cube, String name) {
		for (Map<String, Object> one : cube.getMeasures()) {
			if (name.equals(one.get("name"))) return one;
		}
		throw new AssertionError("No measure called '" + name + "'");
	}
}
