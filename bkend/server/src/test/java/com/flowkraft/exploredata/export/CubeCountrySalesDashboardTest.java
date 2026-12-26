package com.flowkraft.exploredata.export;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.flowkraft.cubes.CubeSqlGenerator;
import com.flowkraft.exploredata.export.DashboardDemos.Demo;
import com.flowkraft.reporting.dsl.chart.ChartOptions;
import com.flowkraft.reporting.dsl.chart.ChartOptionsParser;
import com.flowkraft.reporting.dsl.cube.CubeOptions;
import com.flowkraft.reporting.dsl.cube.CubeOptionsParser;
import com.sourcekraft.documentburster.common.db.northwind.NorthwindFixture;

/**
 * Story 24, the Country Sales Dashboard: a country manager picks their country at the top of a
 * published dashboard and every tile follows.
 *
 * <p>The sample's one source is its canvas, {@code g-cube-country-sales.canvas.json}: what the Canvas
 * saved when the dashboard was built by clicks (the recipe {@code cube-country-sales.recipe.ts}). Its
 * tiles ask the Online Sales cube, and the filter Country became, by itself, a condition on the cube's
 * {@code Country}. So the SQL the canvas holds carries {@code ${country}}, and from there it is an
 * ordinary published dashboard: {@link ScriptAssembler} writes it as {@code :country}, and the data
 * script's {@code query()} leaves its line out when nothing is picked.
 *
 * <p>Everything here is the real path: the real exporter writes the files, the files it writes are the
 * ones the sample ships, and the script it writes is run on the frozen {@code cube_demo} rows. The
 * numbers are the plan's, which are {@code truths-stories-21-30.out}'s.
 */
class CubeCountrySalesDashboardTest {

	private static final String SHOP =
			"../../asbl/src/main/external-resources/db-template/config/samples-cubes/retail-ecommerce/"
					+ "online-sales-cube-config.groovy";

	private static final String REPORT_ID = "g-cube-country-sales";

	/** What the filter bar sends for "All": nothing is picked. */
	private static final String ALL = "";

	/** The stories the live tile offers, in the order it offers them (D7). */
	private static final List<String> STORIES = List.of("revenue-mix", "sales-by-month",
			"sales-by-city", "discount-by-category", "category-margin", "sales-for-a-period");

	private static final ObjectMapper JSON = new ObjectMapper();

	@TempDir
	Path tempDir;

	// ── The canvas ───────────────────────────────────────────────────────────────

	/** The sample as it ships, read anew each time: a test may change what it was given. */
	@SuppressWarnings("unchecked")
	private static Demo sample() throws Exception {
		return new Demo(0, "cube-country-sales", REPORT_ID, Map.of(),
				JSON.readValue(shipped(".canvas.json"), Map.class), Map.of());
	}

	/** The same dashboard with no tile bound to its filter: the one that ignores its own country. */
	private static Demo unbound() throws Exception {
		Demo sample = sample();
		for (Map<String, Object> widget : tiles(sample)) {
			selection(widget).remove("paramBindings");
			dataSource(widget).put("generatedSql", sqlOf(widget));
		}
		return sample;
	}

	/** The tiles that ask the cube. */
	private static List<Map<String, Object>> tiles(Demo sample) {
		return sample.widgets().stream().filter(widget -> widget.get("dataSource") != null).toList();
	}

	@SuppressWarnings("unchecked")
	private static Map<String, Object> dataSource(Map<String, Object> widget) {
		return (Map<String, Object>) widget.get("dataSource");
	}

	@SuppressWarnings("unchecked")
	private static Map<String, Object> visualQuery(Map<String, Object> widget) {
		return (Map<String, Object>) dataSource(widget).get("visualQuery");
	}

	@SuppressWarnings("unchecked")
	private static Map<String, Object> selection(Map<String, Object> widget) {
		return (Map<String, Object>) visualQuery(widget).get("cubeSelection");
	}

	private static String savedSql(Map<String, Object> widget) {
		return String.valueOf(dataSource(widget).get("generatedSql"));
	}

	/**
	 * The SQL the shipped cube gives for what a tile asks: what {@code POST /api/cubes/{id}/sql}
	 * answers the Canvas, which sends each binding as a condition whose value is the filter's name.
	 */
	@SuppressWarnings("unchecked")
	private static String sqlOf(Map<String, Object> widget) throws Exception {
		Map<String, Object> asked = new LinkedHashMap<>(selection(widget));
		List<Map<String, Object>> filters = new ArrayList<>((List<Map<String, Object>>) asked.get("filters"));
		Object bindings = asked.remove("paramBindings");
		if (bindings instanceof List<?> list)
			for (Map<String, Object> binding : (List<Map<String, Object>>) list)
				filters.add(Map.of("member", binding.get("member"), "operator", binding.get("operator"),
						"values", List.of("${" + binding.get("param") + "}")));
		asked.put("filters", filters);

		CubeOptions cube = CubeOptionsParser.parseGroovyCubeDslCode(Files.readString(Path.of(SHOP)));
		return CubeSqlGenerator.buildQuery(cube, asked, "duckdb").toInlineSql("duckdb");
	}

	// ── What the canvas holds ────────────────────────────────────────────────────

	@Test
	@DisplayName("Every tile's SQL is the cube's own answer to its question, and carries the dashboard's filter")
	void theBindingIsWhatTheSqlCarries() throws Exception {

		List<Map<String, Object>> tiles = tiles(sample());
		assertEquals(5, tiles.size(), "four tiles that show an answer, and the cube itself");

		for (Map<String, Object> tile : tiles) {
			String sql = savedSql(tile);
			// A cube changed after the canvas was saved would leave the sample behind it.
			assertEquals(sqlOf(tile), sql, tile.get("id") + " holds the SQL the shipped cube gives");
			// The condition stands on a line of its own, so it can be left out when nothing is picked.
			assertTrue(sql.lines().anyMatch(line -> line.trim()
					.matches("(WHERE|AND) cube_demo\\.shop_customers\\.country = \\$\\{country\\}")),
					tile.get("id") + " carries the filter: " + sql);
			// Net Sales leaves the cancelled and the returned orders out by itself, and a tile that
			// counts something else is told to: otherwise it would not agree with the money beside it.
			assertTrue(sql.contains("cube_demo.shop_orders.status NOT IN ('Cancelled', 'Returned')"),
					tile.get("id") + " excludes the cancelled and the returned: " + sql);
			assertFalse(sql.contains("'Germany'"), "No country is frozen into the dashboard: " + sql);
		}

		// The negative half: the same questions without the binding know nothing of a country.
		for (Map<String, Object> tile : tiles(unbound()))
			assertFalse(savedSql(tile).contains("country"), tile.get("id") + ": " + savedSql(tile));
	}

	// ── What it is published as ──────────────────────────────────────────────────

	@Test
	@DisplayName("The sample that ships is what the exporter writes for its canvas")
	void theSampleIsWhatTheExporterWrites() throws Exception {

		Map<String, String> exported = DashboardDemosExporter.publish(sample());
		if (Boolean.getBoolean(DashboardDemosExporter.WRITE))
			System.out.println("-Ddd.write=true: " + DashboardDemosExportParityTest.install(sample(), exported,
					published()));
		assertEquals(published(), exported, "regenerate with -Ddd.write=true");

		String template = exported.get(REPORT_ID + "-template.html");
		String cubeWidgets = exported.get(REPORT_ID + "-cube-widgets.json");

		// The page opens with what it is: the heading and the line under it, above everything else the
		// reader sees. A dashboard reached by a share link has nothing else to say so (D2).
		assertTrue(template.contains("<h1>Country Sales</h1>"), template);
		assertTrue(template.contains("What the country you picked sold"), template);
		assertTrue(template.indexOf("Country Sales</h1>") < template.indexOf("<rb-value"), template);

		// The filter the tiles are bound to is the one the dashboard offers.
		assertTrue(exported.get(REPORT_ID + "-report-parameters-spec.groovy").contains("parameter('country')"));
		assertTrue(template.contains("<rb-parameters"), template);

		// Both kinds on one dashboard: four tiles that show an answer, and the cube itself. Its title is
		// its own: the question it opens with is only the first of many.
		assertTrue(template.contains("<rb-cube-renderer"), template);
		assertTrue(template.contains("Ask your own questions"), template);
		assertFalse(template.contains("Net Sales by channel"), template);

		// The live tile offers exactly these six stories, in this order (D7): a reader opening the
		// dashboard cold is told what the cube can answer. The ones left out would fight this dashboard:
		// the two that group by Country would answer in one row.
		Map<?, ?> entry = (Map<?, ?>) JSON.readValue(cubeWidgets, Map.class).get("tabulator_live-shop");
		assertEquals(STORIES, entry.get("showHints"));

		// The binding rides in the entry, never in the markup and never in a request; and what the cube
		// opens with is the author's own question, with no name of a filter in it.
		assertEquals(List.of(Map.of("param", "country", "member", "Country", "operator", "equals")),
				entry.get("paramBindings"));
		assertFalse(cubeWidgets.contains("${country}"), cubeWidgets);
	}

	@Test
	@DisplayName("The script binds the country and never writes it into the SQL")
	void theScriptBindsRatherThanWritesTheCountry() throws Exception {

		String script = shipped("-script.groovy");

		// A dashboard that pasted the value in would be one quote away from being a different question.
		assertTrue(script.contains("cube_demo.shop_customers.country = :country"), script);
		assertFalse(script.contains("'Germany'"), script);
		assertFalse(script.contains("${country}"), script);
		// The live cube is asked while it is looked at: the script holds nothing for it.
		assertFalse(script.contains("live-shop"), script);
	}

	// ── What the published dashboard answers ─────────────────────────────────────

	@Test
	@DisplayName("Germany is picked and every tile follows; All is more than the countries add up to")
	void theWholeChainOnTheFrozenRows() throws Exception {

		try (Connection connection = duckdb()) {

			Map<String, List<Map<String, Object>>> germany = answers(sample(), "Germany", connection);
			assertEquals(859422.88, money(germany, "value_netsales_net", "NetSales"), 0.01,
					"Germany's net sales");
			assertEquals(3508.0, money(germany, "value_units_units", "Units"), 0.5, "Germany's units");
			assertEquals(Map.of("Web", 295.0, "Mobile App", 164.0, "Marketplace", 94.0, "Phone", 43.0),
					breakdown(germany, "chart_orders-channel", "Channel", "Orders"),
					"Germany's orders, by channel");
			// Story 23's eight Germany rows, the same eight the Revenue Mix hint answers.
			Map<String, Double> categories = breakdown(germany, "tabulator_net-category",
					"Category", "NetSales");
			assertEquals(8, categories.size(), categories.toString());
			assertEquals(261897.29, categories.get("Displays"), 0.005);
			assertEquals(204407.62, categories.get("Video"), 0.005);
			assertEquals(12210.33, categories.get("Cables & Power"), 0.005);
			assertEquals(859422.88, categories.values().stream().mapToDouble(Double::doubleValue).sum(),
					0.05, "the categories add up to the KPI beside them");

			Map<String, List<Map<String, Object>>> all = answers(sample(), ALL, connection);
			assertEquals(3571889.64, money(all, "value_netsales_net", "NetSales"), 0.01,
					"the whole shop's net sales");
			assertEquals(14438.0, money(all, "value_units_units", "Units"), 0.5, "the whole shop's units");
			assertEquals(Map.of("Web", 1141.0, "Mobile App", 683.0, "Marketplace", 390.0, "Phone", 182.0),
					breakdown(all, "chart_orders-channel", "Channel", "Orders"),
					"every order, by channel");

			// The question every real dashboard gets asked: All is more than the countries add up
			// to, because the guest orders have no customer and so belong to no country.
			assertTrue(money(all, "value_netsales_net", "NetSales")
					> money(germany, "value_netsales_net", "NetSales"),
					"All holds what no country does");
		}
	}

	@Test
	@DisplayName("A tile that is not bound stays on the whole shop, whatever the viewer picks")
	void theNegativeHalfIsATileWithoutTheBinding() throws Exception {

		try (Connection connection = duckdb()) {

			Map<String, List<Map<String, Object>>> germany = answers(unbound(), "Germany", connection);
			assertEquals(3571889.64, money(germany, "value_netsales_net", "NetSales"), 0.01,
					"Germany is picked and the unbound KPI still answers the whole shop");
			assertEquals(14438.0, money(germany, "value_units_units", "Units"), 0.5,
					"and so does the unbound Units KPI");
		}
	}

	@Test
	@DisplayName("The shipped chart plots a column its own SQL returns, and says so in its title")
	void aChartWithNoDatasetPlotsNothing() throws Exception {

		Map<String, List<Map<String, Object>>> reported;
		try (Connection connection = duckdb()) {
			reported = answers(sample(), ALL, connection);
		}

		// The positive half: the file the sample ships, parsed by the chart DSL the runtime parses it
		// with, plots a column the widget's SQL really returned - so there is something to draw.
		assertChartsPlotColumnsTheirSqlReturns(shipped("-chart-config.groovy"), reported);

		// And the reader is told what they are looking at, over the chart.
		assertTrue(shipped("-template.html").contains("id=\"tileTitle-chart_orders-channel\""),
				"the chart has a title on the page");

		// The negative half, and the defect the owner met: `title`, `xField` and `yFields` are not
		// chart DSL keywords, so the chart is built with no dataset at all - four channel names on an
		// empty 0-1 axis. This is the assertion that would have caught it.
		String asItWasShipped = "chart('chart_orders-channel') {\n"
				+ "  type 'bar'\n"
				+ "  title 'Orders by Channel'\n"
				+ "  xField 'Channel'\n"
				+ "  yFields 'Orders'\n"
				+ "}\n";
		AssertionError red = assertThrows(AssertionError.class,
				() -> assertChartsPlotColumnsTheirSqlReturns(asItWasShipped, reported));
		assertTrue(red.getMessage().contains("nothing is plotted"), red.getMessage());
	}

	/**
	 * Every chart a dashboard ships plots at least one column the widget's own SQL returned, and
	 * labels the bars by one too.
	 *
	 * <p>This is the check the sample's equality assertion cannot make: that one compares the
	 * shipped file with the generator's output, so a chart configured with keys the DSL does not
	 * know is compared with itself and stays green while the reader sees an empty axis.
	 */
	private static void assertChartsPlotColumnsTheirSqlReturns(String chartConfigGroovy,
			Map<String, List<Map<String, Object>>> reported) throws Exception {

		Map<String, ChartOptions> charts = ChartOptionsParser
				.parseGroovyChartDslCode(chartConfigGroovy).getNamedOptions();
		assertFalse(charts.isEmpty(), "the chart config declares no chart at all");

		for (Map.Entry<String, ChartOptions> entry : charts.entrySet()) {
			String componentId = entry.getKey();
			ChartOptions chart = entry.getValue();

			List<Map<String, Object>> rows = reported.get(componentId);
			if (rows == null || rows.isEmpty())
				throw new AssertionError(componentId + " was asked and answered nothing: "
						+ reported.keySet());
			Set<String> columns = rows.get(0).keySet();

			if (chart.getDatasets().isEmpty())
				throw new AssertionError(componentId + " has no dataset, so nothing is plotted;"
						+ " its SQL returns " + columns);
			for (Map<String, Object> dataset : chart.getDatasets())
				assertTrue(columns.contains(String.valueOf(dataset.get("field"))),
						componentId + " plots '" + dataset.get("field")
								+ "', which its SQL does not return: " + columns);
			assertTrue(columns.contains(String.valueOf(chart.getLabelField())),
					componentId + " labels its bars by '" + chart.getLabelField()
							+ "', which its SQL does not return: " + columns);
		}
	}

	// ── Helpers ──────────────────────────────────────────────────────────────────

	/** What the published dashboard answers for this canvas and this picked country. */
	private static Map<String, List<Map<String, Object>>> answers(Demo canvas, String country,
			Connection connection) throws Exception {
		return DashboardDemos.answers(canvas, Map.of("country", country), connection);
	}

	/** The one number a KPI tile reported. */
	private static double money(Map<String, List<Map<String, Object>>> reported, String componentId,
			String column) {
		List<Map<String, Object>> rows = reported.get(componentId);
		if (rows == null || rows.isEmpty())
			throw new IllegalStateException(componentId + " reported nothing: " + reported.keySet());
		return ((Number) rows.get(0).get(column)).doubleValue();
	}

	/** A breakdown tile's rows, as the pairs a reader of the dashboard sees. */
	private static Map<String, Double> breakdown(Map<String, List<Map<String, Object>>> reported,
			String componentId, String keyColumn, String valueColumn) {
		List<Map<String, Object>> rows = reported.get(componentId);
		if (rows == null || rows.isEmpty())
			throw new IllegalStateException(componentId + " reported nothing: " + reported.keySet());
		Map<String, Double> out = new LinkedHashMap<>();
		for (Map<String, Object> row : rows)
			out.put(String.valueOf(row.get(keyColumn)), ((Number) row.get(valueColumn)).doubleValue());
		return out;
	}

	/** The files the sample ships that the exporter wrote, by name. */
	private static Map<String, String> published() throws Exception {
		Map<String, String> files = DashboardDemosExporter.shipped(sample());
		files.remove("keep.txt");
		return files;
	}

	/** One of the sample's shipped files. */
	private static String shipped(String suffix) throws Exception {
		return Files.readString(Path.of(DashboardDemos.SAMPLES, REPORT_ID, REPORT_ID + suffix));
	}

	/** A throwaway DuckDB carrying the frozen {@code cube_demo} rows. */
	private Connection duckdb() throws Exception {
		return DriverManager.getConnection("jdbc:duckdb:"
				+ NorthwindFixture.writableCopy(tempDir.resolve("northwind.duckdb")).toAbsolutePath());
	}

}
