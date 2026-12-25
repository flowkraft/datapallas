package com.flowkraft.exploredata.export;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

import com.flowkraft.reporting.dsl.chart.ChartOptionsParser;
import com.flowkraft.reporting.dsl.pivottable.PivotTableOptions;
import com.flowkraft.reporting.dsl.pivottable.PivotTableOptionsParser;
import com.flowkraft.reporting.dsl.tabulator.TabulatorOptionsParser;

/** A table, a record and a pivot on the published page have what the Canvas gives them (tabulator-mapping.ts, column-settings.ts). */
class TableExportTest {

	private static Map<String, Object> widget(String type, String sql, Map<String, Object> question, Map<String, Object> displayConfig) {
		Map<String, Object> dataSource = new LinkedHashMap<>(Map.of("mode", "visual", "generatedSql", sql, "visualQuery", question));
		return new LinkedHashMap<>(Map.of("id", "w-table-1", "type", type, "dataSource", dataSource,
				"gridPosition", Map.of("x", 0, "y", 0, "w", 6, "h", 4), "displayConfig", displayConfig));
	}

	private static DashboardFileGenerator.GeneratedFiles filesOf(Map<String, Object> widget) throws Exception {
		return DashboardFileGenerator.generate(List.of(widget), List.of(), "table-export", "http://localhost:9090/api", "conn");
	}

	private static Map<String, Object> tableOf(Map<String, Object> widget) throws Exception {
		return TabulatorOptionsParser.parseGroovyTabulatorDslCode(filesOf(widget).tabulatorConfigGroovy())
				.getNamedOptions().values().iterator().next();
	}

	@Test
	void a_table_shows_how_its_question_is_sorted_the_first_key_last() throws Exception {
		Map<String, Object> sorted = Map.of("table", "orders", "groupBy", List.of("city"),
				"sort", List.of(Map.of("column", "amount", "direction", "DESC"), Map.of("column", "city", "direction", "ASC")));
		assertEquals(List.of(Map.of("column", "city", "dir", "asc"), Map.of("column", "amount", "dir", "desc")),
				((Map<?, ?>) tableOf(widget("tabulator", "", sorted, Map.of())).get("options")).get("initialSort"));

		Map<String, Object> groups = Map.of("table", "orders", "groupBy", List.of("city"), "sort", List.of());
		assertEquals(List.of(Map.of("column", "city", "dir", "asc")),
				((Map<?, ?>) tableOf(widget("tabulator", "", groups, Map.of())).get("options")).get("initialSort"));

		Map<String, Object> asSql = widget("tabulator", "", sorted, Map.of());
		asSql.put("dataSource", Map.of("mode", "sql", "sql", "SELECT 1", "visualQuery", sorted));
		assertFalse(((Map<?, ?>) tableOf(asSql).get("options")).containsKey("initialSort"), "the question it was before is not its own");
	}

	@Test
	void what_is_said_of_a_column_is_in_its_definition() throws Exception {
		Map<String, Object> said = Map.of("amount", Map.of("columnTitle", "Revenue", "highlight", Map.of("kind", "bars"), "width", 120));
		Map<String, Object> table = tableOf(widget("tabulator", "", Map.of("table", "orders"),
				Map.of("columnSettings", said, "dslConfig", Map.of("totals", true, "hiddenColumns", List.of("id")))));
		assertEquals(true, table.get("totals"));
		assertEquals(List.of("id"), table.get("hiddenColumns"));
		assertEquals(List.of(Map.of("field", "amount", "title", "Revenue", "highlight", Map.of("kind", "bars"), "width", 120)),
				((Map<?, ?>) table.get("options")).get("autoColumnsDefinitions"));
	}

	@Test
	void a_record_is_told_how_its_cells_are_written_and_nothing_of_a_table() throws Exception {
		Map<String, Object> said = Map.of("amount", Map.of("columnTitle", "Revenue", "decimals", 0, "highlight", Map.of("kind", "bars")),
				"city", Map.of("width", 90));
		String json = filesOf(widget("detail", "", Map.of("table", "orders"),
				Map.of("columnSettings", said, "columnOrder", List.of("city")))).detailConfigJson().replaceAll("\\s", "");
		assertTrue(json.contains("\"columnFormats\":{\"amount\":{\"decimals\":0}}"), json);
		assertTrue(json.contains("\"columnTitles\":{\"amount\":\"Revenue\"}") && json.contains("\"columnOrder\":[\"city\"]"), json);
	}

	@Test
	void a_pivot_is_the_table_alone_with_the_titles_and_formats_of_its_fields() throws Exception {
		Map<String, Object> question = Map.of("table", "orders", "groupBy", List.of("created_at", "Order class"),
				"groupByBuckets", Map.of("created_at", "month"));
		Map<String, Object> said = Map.of("Order class", Map.of("columnTitle", "Class"), "amount", Map.of("decimals", 0));
		Map<String, Object> dsl = Map.of("rows", List.of("created_at"), "cols", List.of("Order class"), "values", List.of("amount"), "currency", "EUR");
		var files = filesOf(widget("pivot", "", question, Map.of("columnSettings", said, "dslConfig", dsl)));
		assertTrue(files.templateHtml().contains("<rb-pivot-table engine=\"browser\" "), files.templateHtml());

		PivotTableOptions pivot = PivotTableOptionsParser.parseGroovyPivotTableDslCode(files.pivotConfigGroovy()).getNamedOptions().values().iterator().next();
		assertEquals(List.of("Order class"), pivot.getCols());
		assertEquals(false, pivot.getFieldList());
		assertEquals("EUR", pivot.getCurrency());
		assertEquals(Map.of("Order class", "Class"), pivot.getColumnTitles());
		assertEquals(Map.of("created_at", Map.of("dateUnit", "month"), "amount", Map.of("decimals", 0)), pivot.getColumnFormats());
		assertEquals(null, pivot.getAggregation(), "nobody chose one: the pivot sums up each value in its own way");

		var open = filesOf(widget("pivot", "", question, Map.of("dslConfig", Map.of("fieldList", true))));
		assertTrue(open.pivotConfigGroovy().contains("fieldList true"), open.pivotConfigGroovy());
	}

	@Test
	void a_table_of_a_cube_has_the_cubes_labels_and_its_dates_as_fine_as_they_are_asked_for() throws Exception {
		Map<String, Object> question = Map.of("kind", "cube", "cubeId", "sales", "cubeSelection",
				Map.of("dimensions", List.of("OrderedAt.month", "City"), "measures", List.of("MarginPct"), "granularities", Map.of("OrderedAt", "month")));
		Map<String, Object> said = Map.of("MarginPct", Map.of("columnTitle", "Margin %", "format", "percent"));
		String table = filesOf(widget("tabulator", "", question, Map.of("columnSettings", said))).tabulatorConfigGroovy();
		assertTrue(table.contains("Margin %") && table.contains("dateUnit: 'month'"), table);
	}

	@Test
	void a_chart_by_the_day_of_the_week_names_the_days() throws Exception {
		Map<String, Object> byDay = Map.of("table", "orders", "groupBy", List.of("created_at"), "groupByBuckets", Map.of("created_at", "day-of-week"));
		Map<String, Object> dsl = Map.of("type", "bar", "data", Map.of("labelField", "created_at", "datasets", List.of(Map.of("field", "amount"))));
		var options = ChartOptionsParser.parseGroovyChartDslCode(filesOf(widget("chart", "", byDay, Map.of("dslConfig", dsl))).chartConfigGroovy());
		var chart = options.getNamedOptions().values().iterator().next();
		assertEquals(Map.of("created_at", Map.of("dateUnit", "day-of-week")), chart.getSettings().get("columnFormats"));
		assertEquals(List.of(), chart.getWarnings());

		Map<String, Object> byMonth = Map.of("table", "orders", "groupBy", List.of("created_at"), "groupByBuckets", Map.of("created_at", "month"));
		String months = filesOf(widget("chart", "", byMonth, Map.of("dslConfig", dsl))).chartConfigGroovy();
		assertFalse(months.contains("columnFormats"), "a month says itself what it is: " + months);
	}

	@Test
	void sql_that_clicks_could_have_asked_is_published_like_the_clicks() throws Exception {
		Map<String, Object> asks = Map.of("table", "orders", "groupBy", List.of("created_at"), "groupByBuckets", Map.of("created_at", "day-of-week"),
				"sort", List.of(), "limit", 500);
		Map<String, Object> widget = new java.util.HashMap<>(widget("tabulator", "", Map.of(), Map.of()));
		widget.put("dataSource", Map.of("mode", "sql", "sql", "SELECT dayofweek(created_at) AS created_at FROM orders GROUP BY 1 LIMIT 500"));
		widget.put("asks", asks);
		var files = filesOf(widget);
		assertTrue(files.tabulatorConfigGroovy().contains("dateUnit: 'day-of-week'") && files.tabulatorConfigGroovy().contains("initialSort"), files.tabulatorConfigGroovy());
		assertTrue(files.templateHtml().contains(" row-limit=\"500\""), files.templateHtml());
	}

	@Test
	void it_knows_how_many_rows_its_question_reads_at_most() throws Exception {
		Map<String, Object> question = Map.of("table", "orders");
		for (String sql : List.of("SELECT *\nFROM orders\nLIMIT 500", "SELECT *\nFROM orders\nFETCH FIRST 500 ROWS ONLY", "SELECT DISTINCT TOP 500 *\nFROM orders"))
			for (String type : List.of("tabulator", "detail", "pivot", "chart", "map", "sankey"))
				assertTrue(filesOf(widget(type, sql, question, Map.of())).templateHtml().contains(" row-limit=\"500\""), type + ": " + sql);
		for (String sql : List.of("SELECT * FROM orders", "SELECT *\nFROM orders\nLIMIT :limit"))
			assertFalse(filesOf(widget("tabulator", sql, question, Map.of())).templateHtml().contains("row-limit"), sql);
	}
}
