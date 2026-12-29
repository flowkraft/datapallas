package com.flowkraft.reporting.dsl;

import static org.junit.jupiter.api.Assertions.*;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

import com.flowkraft.reporting.dsl.pivottable.PivotTableOptions;
import com.flowkraft.reporting.dsl.pivottable.PivotTableOptionsParser;

/**
 * Business use-case tests for the pivotTable DSL.
 *
 * Tests #1-#16 mirror the 16 pivot table examples in pivottables.mdx
 * (the ground truth documentation), in the exact same order:
 *   #1-#4   Fundamentals          — sum, cross-tab, multi-dimension, average
 *   #5-#7   Filtering & Sorting   — exclude, sorted descending, custom sorters
 *   #8-#10  Types                 — heatmap, grouped bar chart, line chart
 *   #11-#13 Aggregations          — sum over sum, fraction of total, count unique
 *   #14-#15 Advanced              — derived attributes, field visibility
 *   #16     Putting It All Together — full 64-row sales overview
 *   #17+    Edge cases & utilities — refused keywords, empty/null, kitchen sink, named blocks
 *
 * Each test contains the exact Groovy DSL a user would write in their
 * {reportCode}-pivot-config.groovy file. Every assertion checks the parsed
 * settings in the DSL's own words.
 *
 * <p><b>📖 Tests are the regression net for the DSL syntax contract.</b>
 * Every test fixture uses the block form. See
 * {@link com.flowkraft.reporting.dsl.common.DSLPrinciplesReadme#iAmImportantReadme()}
 * for the full principles.
 */
public class PivotTableOptionsParserTest {

    static { com.flowkraft.reporting.dsl.common.DSLPrinciplesReadme.iAmImportantReadme(); }


	// ═════════════════════════════════════════════════════════════════════════════
	// FUNDAMENTALS
	// ═════════════════════════════════════════════════════════════════════════════

	// ─────────────────────────────────────────────────────────────────────────────
	// #1  Basic Sum Pivot Table
	//     One row dimension, one value field, sum aggregation — the four settings
	//     every pivot config needs. Groups revenue by region.
	//     Mirrors: pivottables.mdx → salesByRegionSum
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	public void testSalesByRegionSumPivot() throws Exception {
		String dsl = "pivotTable {\n" +
			"  rows 'region'\n" +
			"  values 'revenue'\n" +
			"  aggregation 'sum'\n" +
			"  type 'table'\n" +
			"  table 'sales_data'\n" +
			"}";

		PivotTableOptions result = PivotTableOptionsParser.parseGroovyPivotTableDslCode(dsl);

		assertEquals(1, result.getRows().size());
		assertEquals("region", result.getRows().get(0));
		assertEquals(1, result.getValues().size());
		assertEquals("revenue", result.getValues().get(0));
		assertEquals("sum", result.getAggregation());
		assertEquals("table", result.getType());
		assertEquals("sales_data", result.getTable());
		assertTrue(result.getCols().isEmpty());
	}

	// ─────────────────────────────────────────────────────────────────────────────
	// #2  Cross-Tabulation
	//     Adding cols turns a flat list into a matrix. Products form rows,
	//     quarters form columns, the count aggregation tallies orders per cell.
	//     Mirrors: pivottables.mdx → orderCountByProductQuarter
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	public void testOrderCountByProductAndQuarter() throws Exception {
		String dsl = "pivotTable {\n" +
			"  rows 'product'\n" +
			"  cols 'quarter'\n" +
			"  aggregation 'count'\n" +
			"  type 'table'\n" +
			"  table 'orders'\n" +
			"}";

		PivotTableOptions result = PivotTableOptionsParser.parseGroovyPivotTableDslCode(dsl);

		assertEquals(1, result.getRows().size());
		assertEquals("product", result.getRows().get(0));
		assertEquals(1, result.getCols().size());
		assertEquals("quarter", result.getCols().get(0));
		assertEquals("count", result.getAggregation());
		assertTrue(result.getValues().isEmpty());
	}

	// ─────────────────────────────────────────────────────────────────────────────
	// #3  Multi-Dimension
	//     Multiple entries in rows and cols create nested hierarchies — region
	//     then country on the left, product line across the top.
	//     Mirrors: pivottables.mdx → revenueMultiDimension
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	public void testRevenueByRegionAndProductMultiDimension() throws Exception {
		String dsl = "pivotTable {\n" +
			"  rows 'region', 'country'\n" +
			"  cols 'productLine'\n" +
			"  values 'revenue'\n" +
			"  aggregation 'sum'\n" +
			"  type 'table'\n" +
			"  table 'sales_warehouse'\n" +
			"}";

		PivotTableOptions result = PivotTableOptionsParser.parseGroovyPivotTableDslCode(dsl);

		assertEquals(2, result.getRows().size());
		assertEquals("region", result.getRows().get(0));
		assertEquals("country", result.getRows().get(1));
		assertEquals(1, result.getCols().size());
		assertEquals("productLine", result.getCols().get(0));
		assertEquals(1, result.getValues().size());
		assertEquals("revenue", result.getValues().get(0));
	}

	// ─────────────────────────────────────────────────────────────────────────────
	// #4  Average Aggregation
	//     average instead of sum reveals that Enterprise orders are 10x the size
	//     of Marketplace orders — information hidden when you only look at totals.
	//     Mirrors: pivottables.mdx → avgOrderValueByChannel
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	public void testAverageOrderValueByChannel() throws Exception {
		String dsl = "pivotTable {\n" +
			"  rows 'salesChannel'\n" +
			"  values 'orderValue'\n" +
			"  aggregation 'average'\n" +
			"  type 'table'\n" +
			"  table 'ecommerce_orders'\n" +
			"}";

		PivotTableOptions result = PivotTableOptionsParser.parseGroovyPivotTableDslCode(dsl);

		assertEquals("average", result.getAggregation());
		assertEquals("salesChannel", result.getRows().get(0));
		assertEquals("orderValue", result.getValues().get(0));
	}

	// ═════════════════════════════════════════════════════════════════════════════
	// FILTERING & SORTING
	// ═════════════════════════════════════════════════════════════════════════════

	// ─────────────────────────────────────────────────────────────────────────────
	// #5  Exclude — Revenue Leaving Out Inactive/Pending
	//     exclude removes specific dimension values before any calculation
	//     runs. Here Inactive and Pending records are excluded so the pivot shows
	//     only Active revenue.
	//     Mirrors: pivottables.mdx → filteredByStatus
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	public void testFilteredPivotExcludingInactiveRecords() throws Exception {
		String dsl = "pivotTable {\n" +
			"  rows 'category'\n" +
			"  values 'revenue'\n" +
			"  aggregation 'sum'\n" +
			"  type 'table'\n" +
			"  exclude {\n" +
			"    status 'Inactive', 'Pending'\n" +
			"  }\n" +
			"}";

		PivotTableOptions result = PivotTableOptionsParser.parseGroovyPivotTableDslCode(dsl);

		assertEquals(Map.of("status", List.of("Inactive", "Pending")), result.getExclude());
	}

	// ─────────────────────────────────────────────────────────────────────────────
	// #6  Sorted by Value Descending — rowOrder + colOrder
	//     rowOrder 'value_z_to_a' ranks rows by aggregated total (highest first),
	//     colOrder 'key_a_to_z' keeps years chronological. Standard executive
	//     summary layout: value-ranked rows, time-ordered columns.
	//     Mirrors: pivottables.mdx → sortedRevenue
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	public void testSortedPivotRevenueLargestFirst() throws Exception {
		String dsl = "pivotTable {\n" +
			"  rows 'region'\n" +
			"  cols 'year'\n" +
			"  values 'revenue'\n" +
			"  aggregation 'sum'\n" +
			"  type 'table'\n" +
			"  rowOrder 'value_z_to_a'\n" +
			"  colOrder 'key_a_to_z'\n" +
			"}";

		PivotTableOptions result = PivotTableOptionsParser.parseGroovyPivotTableDslCode(dsl);

		assertEquals("value_z_to_a", result.getRowOrder());
		assertEquals("key_a_to_z", result.getColOrder());
	}

	// ─────────────────────────────────────────────────────────────────────────────
	// #7  Custom Sort Order — sorters override alphabetical
	//     options { sorters } overrides alphabetical ordering with a business-specific
	//     sequence: West → Central → East → International, matching how the
	//     sales organization is structured.
	//     Mirrors: pivottables.mdx → customSorters
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	public void testCustomSortersForRegionalOrder() throws Exception {
		String dsl = "pivotTable {\n" +
			"  rows 'region'\n" +
			"  values 'revenue'\n" +
			"  aggregation 'sum'\n" +
			"  type 'table'\n" +
			"  options {\n" +
			"    sorters { region 'West', 'Central', 'East', 'International' }\n" +
			"  }\n" +
			"}";

		PivotTableOptions result = PivotTableOptionsParser.parseGroovyPivotTableDslCode(dsl);

		assertEquals(Map.of("region", List.of("West", "Central", "East", "International")),
				result.getOptions().get("sorters"));
	}

	// ═════════════════════════════════════════════════════════════════════════════
	// TYPES
	// ═════════════════════════════════════════════════════════════════════════════

	// ─────────────────────────────────────────────────────────────────────────────
	// #8  Heatmap — the heatmap type
	//     heatmap colors every cell relative to the global maximum.
	//     In this CRM pipeline, Nora's Negotiation deals stand out as the peak.
	//     Mirrors: pivottables.mdx → pipelineHeatmap
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	public void testHeatmapTypeForPipelineAnalysis() throws Exception {
		String dsl = "pivotTable {\n" +
			"  rows 'dealStage'\n" +
			"  cols 'salesRep'\n" +
			"  values 'dealValue'\n" +
			"  aggregation 'sum'\n" +
			"  type 'heatmap'\n" +
			"}";

		PivotTableOptions result = PivotTableOptionsParser.parseGroovyPivotTableDslCode(dsl);

		assertEquals("heatmap", result.getType());
		assertEquals("dealStage", result.getRows().get(0));
		assertEquals("salesRep", result.getCols().get(0));
		assertEquals("dealValue", result.getValues().get(0));
	}

	// ─────────────────────────────────────────────────────────────────────────────
	// #9  Grouped Bar Chart — side-by-side bars per rep
	//     groupedBarChart places one bar per column value side by side for each
	//     row. Nora dominates Negotiation, Priya leads Qualification, Marco
	//     dominates Closed Won.
	//     Mirrors: pivottables.mdx → pipelineGroupedBar
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	public void testPipelineGroupedBarChart() throws Exception {
		String dsl = "pivotTable {\n" +
			"  rows 'dealStage'\n" +
			"  cols 'salesRep'\n" +
			"  values 'dealValue'\n" +
			"  aggregation 'sum'\n" +
			"  type 'groupedBarChart'\n" +
			"}";

		PivotTableOptions result = PivotTableOptionsParser.parseGroovyPivotTableDslCode(dsl);

		assertEquals("groupedBarChart", result.getType());
		assertEquals("dealStage", result.getRows().get(0));
		assertEquals("salesRep", result.getCols().get(0));
		assertEquals("dealValue", result.getValues().get(0));
	}

	// ─────────────────────────────────────────────────────────────────────────────
	// #10 Line Chart — pipeline trajectory per rep
	//     lineChart draws one line per sales rep across deal stages. All three
	//     reps peak at Negotiation before dropping at Closed Won — the classic
	//     pipeline funnel shape.
	//     Mirrors: pivottables.mdx → pipelineLineChart
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	public void testPipelineLineChart() throws Exception {
		String dsl = "pivotTable {\n" +
			"  rows 'dealStage'\n" +
			"  cols 'salesRep'\n" +
			"  values 'dealValue'\n" +
			"  aggregation 'sum'\n" +
			"  type 'lineChart'\n" +
			"}";

		PivotTableOptions result = PivotTableOptionsParser.parseGroovyPivotTableDslCode(dsl);

		assertEquals("lineChart", result.getType());
		assertEquals("dealStage", result.getRows().get(0));
		assertEquals("salesRep", result.getCols().get(0));
	}

	// ═════════════════════════════════════════════════════════════════════════════
	// AGGREGATIONS
	// ═════════════════════════════════════════════════════════════════════════════

	// ─────────────────────────────────────────────────────────────────────────────
	// #11 Revenue per Unit — sumOverSum (ratio aggregation)
	//     sumOverSum divides the first value by the second — revenue / quantity —
	//     producing price-per-unit. The only aggregation using TWO value fields.
	//     Mirrors: pivottables.mdx → revenuePerUnit
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	public void testRevenuePerUnitSumOverSum() throws Exception {
		String dsl = "pivotTable {\n" +
			"  rows 'product'\n" +
			"  cols 'quarter'\n" +
			"  values 'revenue', 'quantity'\n" +
			"  aggregation 'sumOverSum'\n" +
			"  type 'table'\n" +
			"}";

		PivotTableOptions result = PivotTableOptionsParser.parseGroovyPivotTableDslCode(dsl);

		assertEquals("sumOverSum", result.getAggregation());
		assertEquals(2, result.getValues().size());
		assertEquals("revenue", result.getValues().get(0));
		assertEquals("quantity", result.getValues().get(1));
		assertEquals("product", result.getRows().get(0));
	}

	// ─────────────────────────────────────────────────────────────────────────────
	// #12 Percentage of Total — sumAsFractionOfTotal
	//     Converts raw numbers into percentages of the grand total. North America
	//     Software alone accounts for nearly a third of all revenue.
	//     Mirrors: pivottables.mdx → fractionOfTotal
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	public void testFractionOfTotalPercentages() throws Exception {
		String dsl = "pivotTable {\n" +
			"  rows 'region'\n" +
			"  cols 'productLine'\n" +
			"  values 'revenue'\n" +
			"  aggregation 'sumAsFractionOfTotal'\n" +
			"  type 'table'\n" +
			"}";

		PivotTableOptions result = PivotTableOptionsParser.parseGroovyPivotTableDslCode(dsl);

		assertEquals("sumAsFractionOfTotal", result.getAggregation());
		assertEquals("region", result.getRows().get(0));
		assertEquals("productLine", result.getCols().get(0));
		assertEquals("revenue", result.getValues().get(0));
	}

	// ─────────────────────────────────────────────────────────────────────────────
	// #13 Count Distinct — countUnique
	//     Counts how many distinct values appear, not how many rows exist.
	//     "How many different products were ordered per region per quarter?"
	//     Mirrors: pivottables.mdx → countUniqueValues
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	public void testCountUniqueValues() throws Exception {
		String dsl = "pivotTable {\n" +
			"  rows 'region'\n" +
			"  cols 'quarter'\n" +
			"  values 'product'\n" +
			"  aggregation 'countUnique'\n" +
			"  type 'table'\n" +
			"}";

		PivotTableOptions result = PivotTableOptionsParser.parseGroovyPivotTableDslCode(dsl);

		assertEquals("countUnique", result.getAggregation());
		assertEquals("region", result.getRows().get(0));
		assertEquals("quarter", result.getCols().get(0));
		assertEquals("product", result.getValues().get(0));
	}

	// ═════════════════════════════════════════════════════════════════════════════
	// ADVANCED
	// ═════════════════════════════════════════════════════════════════════════════

	// ─────────────────────────────────────────────────────────────────────────────
	// #14 Derived Attributes — Year/Quarter from Date
	//     options { derivedAttributes } creates new dimensions from existing fields at render
	//     time. year and quarter are extracted from raw orderDate timestamps.
	//     Mirrors: pivottables.mdx → derivedAttributes
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	public void testDerivedAttributeYearExtraction() throws Exception {
		String dsl = "pivotTable {\n" +
			"  rows 'region'\n" +
			"  cols 'year'\n" +
			"  values 'revenue'\n" +
			"  aggregation 'sum'\n" +
			"  type 'table'\n" +
			"  options {\n" +
			"    derivedAttributes {\n" +
			"      year 'dateFormat(orderDate, \"%y\")'\n" +
			"      quarter 'dateFormat(orderDate, \"Q%q\")'\n" +
			"    }\n" +
			"  }\n" +
			"}";

		PivotTableOptions result = PivotTableOptionsParser.parseGroovyPivotTableDslCode(dsl);

		assertEquals(Map.of("year", "dateFormat(orderDate, \"%y\")", "quarter", "dateFormat(orderDate, \"Q%q\")"),
				result.getOptions().get("derivedAttributes"));
	}

	// ─────────────────────────────────────────────────────────────────────────────
	// #15 Field Visibility Controls — Three Restriction Levels
	//     hiddenAttributes removes fields entirely (internal IDs, timestamps).
	//     hiddenFromAggregators keeps fields draggable but prevents sum/average
	//     (employee names, free-text notes). hiddenFromDragDrop locks a field in
	//     place so users cannot rearrange it.
	//     Mirrors: pivottables.mdx → fieldVisibility
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	public void testFieldVisibilityThreeLevels() throws Exception {
		String dsl = "pivotTable {\n" +
			"  rows 'department'\n" +
			"  values 'salary'\n" +
			"  aggregation 'average'\n" +
			"  type 'table'\n" +
			"  options {\n" +
			"    hiddenAttributes 'employee_id', 'manager_id', 'created_at'\n" +
			"    hiddenFromAggregators 'employeeName', 'notes'\n" +
			"    hiddenFromDragDrop 'department'\n" +
			"  }\n" +
			"}";

		PivotTableOptions result = PivotTableOptionsParser.parseGroovyPivotTableDslCode(dsl);

		Map<String, Object> options = result.getOptions();
		// hiddenAttributes — completely removed from UI
		assertEquals(List.of("employee_id", "manager_id", "created_at"), options.get("hiddenAttributes"));
		// hiddenFromAggregators — draggable but not summable
		assertEquals(List.of("employeeName", "notes"), options.get("hiddenFromAggregators"));
		// hiddenFromDragDrop — locked in place (one field comes back as a plain value)
		assertEquals("department", options.get("hiddenFromDragDrop"));
	}

	// ═════════════════════════════════════════════════════════════════════════════
	// PUTTING IT ALL TOGETHER
	// ═════════════════════════════════════════════════════════════════════════════

	// ─────────────────────────────────────────────────────────────────────────────
	// #16 Sales Overview — Region × Product × Quarter
	//     64 rows (4 regions × 4 products × 4 quarters). The full analysis grid
	//     with row and column ordering for a clean executive summary.
	//     Mirrors: pivottables.mdx → salesOverview
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	public void testSalesOverviewFullPivot() throws Exception {
		String dsl = "pivotTable {\n" +
			"  rows 'Region', 'Product'\n" +
			"  cols 'Quarter'\n" +
			"  values 'Revenue'\n" +
			"  aggregation 'sum'\n" +
			"  type 'table'\n" +
			"  rowOrder 'key_a_to_z'\n" +
			"  colOrder 'key_a_to_z'\n" +
			"}";

		PivotTableOptions result = PivotTableOptionsParser.parseGroovyPivotTableDslCode(dsl);

		assertEquals(2, result.getRows().size());
		assertEquals("Region", result.getRows().get(0));
		assertEquals("Product", result.getRows().get(1));
		assertEquals(1, result.getCols().size());
		assertEquals("Quarter", result.getCols().get(0));
		assertEquals("Revenue", result.getValues().get(0));
		assertEquals("sum", result.getAggregation());
		assertEquals("table", result.getType());
		assertEquals("key_a_to_z", result.getRowOrder());
		assertEquals("key_a_to_z", result.getColOrder());
	}

	// ═════════════════════════════════════════════════════════════════════════════
	// UTILITY & EDGE CASES — Parser features not tied to specific MDX examples
	// ═════════════════════════════════════════════════════════════════════════════

	// ─────────────────────────────────────────────────────────────────────────────
	// #13 A keyword the pivot does not know is refused
	//     The pivot's data comes from the report's query; the pivot's tuning lives
	//     in options { }. A word outside the pivot's keywords stops the parse
	//     instead of being dropped without a word.
	//     Used by: Any app type — a mistyped or misplaced keyword
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	public void testUnknownKeywordIsRefused() {
		// given: a menu limit written outside options { }
		String dsl = "pivotTable {\n" +
			"  rows 'product'\n" +
			"  menuLimit 500\n" +
			"}";

		// when / then
		assertThrows(groovy.lang.MissingMethodException.class,
				() -> PivotTableOptionsParser.parseGroovyPivotTableDslCode(dsl));
	}

	// ─────────────────────────────────────────────────────────────────────────────
	// #14 UI Performance Tuning — options { menuLimit, unusedOrientationCutoff }
	//     For large datasets with 1000+ distinct values, the filter dropdown
	//     menus become slow. menuLimit caps the values shown.
	//     unusedOrientationCutoff controls when unused attributes switch from
	//     horizontal to vertical layout.
	//     Used by: ERP, SaaS — large dataset performance tuning
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	public void testMenuLimitAndOrientationCutoff() throws Exception {
		String dsl = "pivotTable {\n" +
			"  rows 'product'\n" +
			"  values 'revenue'\n" +
			"  aggregation 'sum'\n" +
			"  type 'table'\n" +
			"  table 'large_catalog'\n" +
			"  options {\n" +
			"    menuLimit 500\n" +
			"    unusedOrientationCutoff 120\n" +
			"  }\n" +
			"}";

		PivotTableOptions result = PivotTableOptionsParser.parseGroovyPivotTableDslCode(dsl);

		assertEquals(500, result.getOptions().get("menuLimit"));
		assertEquals(120, result.getOptions().get("unusedOrientationCutoff"));
	}

	// ─────────────────────────────────────────────────────────────────────────────
	// #15 Nested Options Block — options closure passthrough
	//     The options block carries the pivot's own tuning to the frontend as
	//     it is written, whatever its names.
	//     Used by: Any app type — advanced frontend configuration
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	public void testOptionsNestedMapPassthrough() throws Exception {
		String dsl = "pivotTable {\n" +
			"  rows 'category'\n" +
			"  values 'revenue'\n" +
			"  aggregation 'sum'\n" +
			"  type 'table'\n" +
			"  table 'products'\n" +
			"  options {\n" +
			"    menuLimit 250\n" +
			"    customThreshold 0.05\n" +
			"  }\n" +
			"}";

		PivotTableOptions result = PivotTableOptionsParser.parseGroovyPivotTableDslCode(dsl);

		Map<String, Object> opts = result.getOptions();
		assertEquals(250, opts.get("menuLimit"));
		assertEquals(new java.math.BigDecimal("0.05"), opts.get("customThreshold"));
	}

	// ═════════════════════════════════════════════════════════════════════════════
	// EDGE CASES & FUTURE-PROOFING
	// ═════════════════════════════════════════════════════════════════════════════

	// ─────────────────────────────────────────────────────────────────────────────
	// #17 Edge Case — Empty/Null DSL Returns Default Options
	//     Guards against misconfigured or missing .groovy files.
	//     Used by: Internal — error handling for missing config files
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	public void testEmptyAndNullDslReturnsDefaults() throws Exception {
		PivotTableOptions resultEmpty = PivotTableOptionsParser.parseGroovyPivotTableDslCode("");
		assertNotNull(resultEmpty);
		assertTrue(resultEmpty.getRows().isEmpty());
		assertTrue(resultEmpty.getCols().isEmpty());
		assertTrue(resultEmpty.getValues().isEmpty());
		assertEquals(null, resultEmpty.getAggregation());
		assertEquals("table", resultEmpty.getType());

		PivotTableOptions resultNull = PivotTableOptionsParser.parseGroovyPivotTableDslCode(null);
		assertNotNull(resultNull);
		assertTrue(resultNull.getRows().isEmpty());
		assertEquals(null, resultNull.getAggregation());
		assertEquals("table", resultNull.getType());
	}

	// rowTotals / colTotals: the Canvas writes them, the published pivot reads them back
	@Test
	public void testRowAndColumnTotalsSwitchedOff() throws Exception {
		String dsl = "pivotTable {\n" +
			"  rows 'region'\n" +
			"  cols 'year'\n" +
			"  rowOrder 'value_z_to_a'\n" +
			"  rowTotals false\n" +
			"  colTotals false\n" +
			"}";

		PivotTableOptions result = PivotTableOptionsParser.parseGroovyPivotTableDslCode(dsl);

		assertEquals(Boolean.FALSE, result.getRowTotals());
		assertEquals(Boolean.FALSE, result.getColTotals());
		assertEquals("value_z_to_a", result.getRowOrder());
	}

	// What a dashboard's pivot says of its fields and shows of itself, in the words of a table's column
	@Test
	public void testTitlesFormatsSubtotalsAndFieldList() throws Exception {
		String dsl = "pivotTable {\n" +
			"  rows 'region', 'Sales rep'\n" +
			"  values 'revenue'\n" +
			"  subtotals true\n" +
			"  fieldList false\n" +
			"  columnTitles {\n" +
			"    revenue 'Revenue, all channels'\n" +
			"  }\n" +
			"  columnFormats {\n" +
			"    revenue { format 'currency'; decimals 0 }\n" +
			"  }\n" +
			"  columnTitles(['Sales rep': 'Who sold it'])\n" +
			"  currency 'EUR'\n" +
			"}";

		PivotTableOptions result = PivotTableOptionsParser.parseGroovyPivotTableDslCode(dsl);

		Map<String, Object> config = result.toConfigMap();
		assertEquals(true, config.get("subtotals"));
		assertEquals(false, config.get("fieldList"));
		assertEquals(Map.of("revenue", "Revenue, all channels", "Sales rep", "Who sold it"), config.get("columnTitles"));
		assertEquals(Map.of("revenue", Map.of("format", "currency", "decimals", 0)), config.get("columnFormats"));
		assertEquals("EUR", config.get("currency"));
		// Unsaid, the pivot sums up each value in its own way, and nobody is told it counts.
		assertEquals(null, config.get("aggregation"));
	}

	@Test
	public void testTotalsLeftAloneWhenNotWritten() throws Exception {
		PivotTableOptions result = PivotTableOptionsParser.parseGroovyPivotTableDslCode("pivotTable {\n  rows 'region'\n}");

		assertEquals(null, result.getRowTotals());
		assertEquals(null, result.getColTotals());
	}

	// ─────────────────────────────────────────────────────────────────────────────
	// #18 Kitchen Sink — every DSL feature combined in one config
	//     Validates that all DSL features work together without interference:
	//     rows, cols, values, aggregation, type, rowOrder, colOrder, exclude,
	//     table, and options with hiddenAttributes, hiddenFromAggregators,
	//     hiddenFromDragDrop, unusedOrientationCutoff, menuLimit, sorters,
	//     derivedAttributes.
	//     Used by: Internal — regression safety net for every keyword
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	public void testFullKitchenSinkConfiguration() throws Exception {
		String dsl = "pivotTable {\n" +
			"  rows 'customer_country', 'category_name'\n" +
			"  cols 'year_quarter'\n" +
			"  values 'net_revenue'\n" +
			"  aggregation 'sum'\n" +
			"  type 'heatmap'\n" +
			"  rowOrder 'value_z_to_a'\n" +
			"  colOrder 'key_a_to_z'\n" +
			"  table 'vw_sales_detail'\n" +
			"  exclude {\n" +
			"    status 'Cancelled'\n" +
			"  }\n" +
			"  options {\n" +
			"    menuLimit 1000\n" +
			"    unusedOrientationCutoff 85\n" +
			"    hiddenAttributes 'sales_key'\n" +
			"    hiddenFromAggregators 'customer_name', 'product_name'\n" +
			"    hiddenFromDragDrop 'continent'\n" +
			"    sorters { customer_country 'USA', 'UK', 'Germany' }\n" +
			"    derivedAttributes { fiscal_year 'extractYear(orderDate)' }\n" +
			"    responsive true\n" +
			"  }\n" +
			"}";

		PivotTableOptions result = PivotTableOptionsParser.parseGroovyPivotTableDslCode(dsl);

		// Dimensions
		assertEquals(2, result.getRows().size());
		assertEquals("customer_country", result.getRows().get(0));
		assertEquals("category_name", result.getRows().get(1));
		assertEquals(1, result.getCols().size());
		assertEquals("year_quarter", result.getCols().get(0));
		assertEquals(1, result.getValues().size());
		assertEquals("net_revenue", result.getValues().get(0));

		// Aggregation & type
		assertEquals("sum", result.getAggregation());
		assertEquals("heatmap", result.getType());

		// Sorting
		assertEquals("value_z_to_a", result.getRowOrder());
		assertEquals("key_a_to_z", result.getColOrder());

		// Server-side table
		assertEquals("vw_sales_detail", result.getTable());

		// Values left out
		assertEquals(Map.of("status", List.of("Cancelled")), result.getExclude());

		// The pivot's own tuning
		Map<String, Object> options = result.getOptions();
		assertEquals(1000, options.get("menuLimit"));
		assertEquals(85, options.get("unusedOrientationCutoff"));
		assertEquals("sales_key", options.get("hiddenAttributes"));
		assertEquals(List.of("customer_name", "product_name"), options.get("hiddenFromAggregators"));
		assertEquals("continent", options.get("hiddenFromDragDrop"));
		assertEquals(Map.of("customer_country", List.of("USA", "UK", "Germany")), options.get("sorters"));
		assertEquals(Map.of("fiscal_year", "extractYear(orderDate)"), options.get("derivedAttributes"));
		assertEquals(true, options.get("responsive"));
	}

	// ═════════════════════════════════════════════════════════════════════════════
	// AGGREGATOR REPORTS — Named blocks for multi-component dashboards
	// ═════════════════════════════════════════════════════════════════════════════

	// ─────────────────────────────────────────────────────────────────────────────
	// #19 Named Pivot Table Blocks — Multi-Component Dashboard Pattern
	//     When a single report needs multiple pivot tables side-by-side (e.g., a
	//     CFO dashboard with a regional revenue pivot AND a product breakdown
	//     pivot), each pivotTable block gets a unique string ID. The parser stores
	//     each named block independently in namedOptions, leaving the unnamed
	//     defaults empty.
	//     Used by: Multi-component reports, aggregator dashboards — see
	//     /docs/bi-analytics/performance-real-time#multi-component-reports
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	public void testNamedPivotTableBlocks() throws Exception {
		String dsl =
			"pivotTable('regionPivot') {\n" +
			"  rows 'region'\n" +
			"  values 'revenue'\n" +
			"  aggregation 'sum'\n" +
			"  type 'heatmap'\n" +
			"}\n" +
			"\n" +
			"pivotTable('productPivot') {\n" +
			"  rows 'product', 'category'\n" +
			"  cols 'quarter'\n" +
			"  values 'quantity'\n" +
			"  aggregation 'average'\n" +
			"  type 'table'\n" +
			"  options {\n" +
			"    hiddenAttributes 'internal_id'\n" +
			"  }\n" +
			"}\n";

		PivotTableOptions result = PivotTableOptionsParser.parseGroovyPivotTableDslCode(dsl);

		// Unnamed options should have defaults (no unnamed pivotTable block)
		assertTrue(result.getRows().isEmpty());

		// Named options should have 2 entries
		Map<String, PivotTableOptions> named = result.getNamedOptions();
		assertEquals(2, named.size());

		// Verify regionPivot
		PivotTableOptions region = named.get("regionPivot");
		assertNotNull(region);
		assertEquals(1, region.getRows().size());
		assertEquals("region", region.getRows().get(0));
		assertEquals("sum", region.getAggregation());
		assertEquals("heatmap", region.getType());

		// Verify productPivot
		PivotTableOptions product = named.get("productPivot");
		assertNotNull(product);
		assertEquals(2, product.getRows().size());
		assertEquals("product", product.getRows().get(0));
		assertEquals("category", product.getRows().get(1));
		assertEquals(1, product.getCols().size());
		assertEquals("quarter", product.getCols().get(0));
		assertEquals("average", product.getAggregation());
		assertEquals("internal_id", product.getOptions().get("hiddenAttributes"));
	}

	// ─────────────────────────────────────────────────────────────────────────────
	// #20 Mixed Unnamed + Named Blocks — Coexistence Pattern
	//     A report can have ONE unnamed pivotTable block (the default/primary
	//     visualization) alongside one or more named blocks. The unnamed block
	//     populates the root-level DTO fields; named blocks populate namedOptions.
	//     This pattern is used when a report has a main pivot table plus
	//     supplementary detail pivots embedded alongside it.
	//     Used by: Reports that need a primary view plus secondary detail views
	// ─────────────────────────────────────────────────────────────────────────────
	@Test
	public void testMixedUnnamedAndNamedPivotTableBlocks() throws Exception {
		String dsl =
			"pivotTable {\n" +
			"  rows 'region'\n" +
			"  values 'revenue'\n" +
			"  aggregation 'sum'\n" +
			"}\n" +
			"\n" +
			"pivotTable('detailPivot') {\n" +
			"  rows 'customer'\n" +
			"  cols 'month'\n" +
			"  values 'amount'\n" +
			"  aggregation 'count'\n" +
			"}\n";

		PivotTableOptions result = PivotTableOptionsParser.parseGroovyPivotTableDslCode(dsl);

		// Unnamed block should be populated
		assertEquals(1, result.getRows().size());
		assertEquals("region", result.getRows().get(0));
		assertEquals("sum", result.getAggregation());

		// Named block should also be populated
		assertEquals(1, result.getNamedOptions().size());
		PivotTableOptions detail = result.getNamedOptions().get("detailPivot");
		assertNotNull(detail);
		assertEquals("customer", detail.getRows().get(0));
		assertEquals("count", detail.getAggregation());
		assertEquals(1, detail.getCols().size());
		assertEquals("month", detail.getCols().get(0));
	}
}
