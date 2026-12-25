package com.flowkraft.exploredata.export;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.flowkraft.queries.services.QueriesService;
import com.sourcekraft.documentburster.common.db.northwind.NorthwindFixture;
import com.sourcekraft.documentburster.common.reportparameters.SqlParameterLines;

/**
 * A dashboard filter with nothing in it is not a filter: the rows come back as if it were not
 * there - on the canvas and on the published dashboard, which is the same question asked twice.
 *
 * <p>Both paths are run here against the frozen {@code cube_demo} rows on the two legs that need no
 * container. The canvas path is {@code QueriesService.prepare} followed by JDBI, the production
 * path; the published path is the script {@link ScriptAssembler} writes, run as the server runs a
 * data script ({@link PublishedDataScript}) on the same connection. The three answers - 1,200 with nothing filled in, 394 and 425 with one
 * filter filled in - are the frozen data's own (the Agora cases p1d and p1a of
 * {@code truths-agora.out}, and the 1,200 rows of {@code crm_deals.psv}), and both paths are held
 * to all three.
 */
class EmptyParameterMeansNoFilterTest {

	/** Every deal: what an unfiltered question answers (crm_deals.psv). */
	private static final int ALL_DEALS = 1200;

	/** Over 31999.99, all of them, whenever the close date is not filtered (case p1d). */
	private static final int DEALS_OVER_AMOUNT = 394;

	/** Closing on or before 2026-01-31, whatever the amount (case p1a). */
	private static final int DEALS_BY_DATE = 425;

	/** Deals at one stage, and at two: {@code crm_deals.psv} counted by its {@code stage} column
	 *  (Closed Won 402, Negotiation 189, and the four other stages making the 1,200 up). */
	private static final int DEALS_CLOSED_WON = 402;
	private static final int DEALS_CLOSED_WON_OR_NEGOTIATION = 402 + 189;

	/** The stages the frozen deals really sit at: what a slicer on that field lists. */
	private static final List<String> STAGES = List.of("Closed Lost", "Closed Won", "Negotiation",
			"Proposal", "Prospecting", "Qualification");

	/**
	 * What a slicer does to the widget beside it, as the canvas writes it: the widget's own
	 * query with one condition per slicer field, bound to the slicer's own parameter. Nothing is
	 * declared on the parameters tab for it - a slicer parameter is the slicer's, not the author's - so
	 * this is also the proof that the assembler finds it in the SQL itself.
	 */
	private static final String SLICER_FILTERED_SQL = "SELECT COUNT(*) AS deal_count\n"
			+ "FROM cube_demo.crm_deals\n"
			+ "WHERE stage IN (${__slicer_stage})";

	/** Every order, 240 of them without a customer, and those of the customers in Germany (shop_orders.psv, shop_customers.psv). */
	private static final int ALL_ORDERS = 3000;
	private static final int ORDERS_FROM_GERMANY = 749;

	/**
	 * What a slicer on the customers' country does to a widget on the orders, as the canvas writes it: the customers are joined
	 * and the pick is bound to their column. The JOIN stays when the condition is switched off, so it must not lose an order.
	 */
	private static final String LINKED_SQL = "SELECT COUNT(*) AS \"count\"\n"
			+ "FROM \"cube_demo\".\"shop_orders\"\n"
			+ "LEFT JOIN \"cube_demo\".\"shop_customers\" \"customer\" ON \"shop_orders\".\"customer_id\" = \"customer\".\"customer_id\"\n"
			+ "WHERE \"customer\".\"country\" IN (${__slicer_country})";

	/** The slicer's own question: the values of its field, which is all a slicer ever asks. */
	private static final String SLICER_VALUES_SQL = "SELECT DISTINCT stage\n"
			+ "FROM cube_demo.crm_deals\n"
			+ "WHERE stage IS NOT NULL\n"
			+ "ORDER BY stage";

	/**
	 * The same question with the OTHER slicer's pick applied, which is how a published slicer greys out:
	 * the list it gets while nothing is picked is every value it can show, and the shorter list it
	 * gets once the other slicer has a pick is the values that still answer rows - the difference is
	 * the greys. Its own field is never in its own query, so its own pick never shortens its own
	 * list (`slicerNarrowingLines` in the canvas writes both of these).
	 */
	private static final String SLICER_VALUES_SQL_STAGE = "SELECT DISTINCT stage\n"
			+ "FROM cube_demo.crm_deals\n"
			+ "WHERE stage IS NOT NULL\n"
			+ "AND probability_pct IN (${__slicer_probability_pct})\n"
			+ "ORDER BY stage";

	private static final String SLICER_VALUES_SQL_PROBABILITY = "SELECT DISTINCT probability_pct\n"
			+ "FROM cube_demo.crm_deals\n"
			+ "WHERE probability_pct IS NOT NULL\n"
			+ "AND stage IN (${__slicer_stage})\n"
			+ "ORDER BY probability_pct";

	/** The probabilities the frozen deals sit at, one per stage: 0 Closed Lost, 10 Prospecting,
	 *  25 Qualification, 50 Proposal, 75 Negotiation, 100 Closed Won (crm_deals.psv). */
	private static final List<String> PROBABILITIES = List.of("0", "10", "25", "50", "75", "100");

	/**
	 * The shape the Visualize step writes: one condition per line, the first carrying the WHERE and
	 * the rest joined with AND - a date, a number and a list, each bound to a dashboard parameter.
	 */
	private static final String SQL = "SELECT COUNT(*) AS deal_count\n"
			+ "FROM cube_demo.crm_deals\n"
			+ "WHERE close_date <= ${to}\n"
			+ "  AND amount > ${min}\n"
			+ "  AND stage IN (${stages})";

	private static final Map<String, String> TYPES = Map.of("to", "date", "min", "decimal");

	/**
	 * A filter inside a column rather than on a condition line of its own: the shape of DD25's "here
	 * against everyone". There is no way to switch such a line off - left out, the SELECT loses a
	 * column and ends on a comma - so its filter has to be required.
	 */
	private static final String COLUMN_SQL = "SELECT sum(CASE WHEN stage = ${stage} THEN 1 ELSE 0 END) AS here,\n"
			+ "       COUNT(*) AS everyone\n"
			+ "FROM cube_demo.crm_deals";

	@TempDir
	Path tempDir;

	@Test
	void ansi_an_empty_date_number_or_list_parameter_leaves_its_filter_out() throws Exception {
		for (String vendor : List.of("duckdb", "sqlite")) {
			try (Connection connection = open(vendor)) {

				// Nothing filled in: three filters, none of them applied, every deal.
				assertEquals(ALL_DEALS, onCanvas(connection, values("", "", "")),
						vendor + ", canvas: no value in any of the three filters, so none is applied");

				// The amount filled in, the date and the list still empty. This is the line the
				// WHERE sits on being left out: what is left has to keep asking a whole question.
				assertEquals(DEALS_OVER_AMOUNT, onCanvas(connection, values("", "31999.99", "")),
						vendor + ", canvas: only the amount filter is applied");

				// The other way round: the first filter applied, the two after it left out.
				assertEquals(DEALS_BY_DATE, onCanvas(connection, values("2026-01-31", "", "")),
						vendor + ", canvas: only the date filter is applied");
			}
		}
	}

	@Test
	void ansi_the_published_dashboard_answers_the_same_as_the_canvas() throws Exception {
		for (String vendor : List.of("duckdb", "sqlite")) {
			try (Connection connection = open(vendor)) {

				assertEquals(ALL_DEALS, published(connection, values("", "", "")),
						vendor + ", published: no value in any of the three filters");
				assertEquals(DEALS_OVER_AMOUNT, published(connection, values("", "31999.99", "")),
						vendor + ", published: only the amount filter is applied");
				assertEquals(DEALS_BY_DATE, published(connection, values("2026-01-31", "", "")),
						vendor + ", published: only the date filter is applied");
			}
		}
	}

	/**
	 * A slicer is the same rule as a filter bar, on a parameter the author never declared:
	 * nothing picked is every row, one value picked narrows to that value, two values OR together.
	 * The slicer itself lists its field's values whatever is picked - a slicer that lost the values it
	 * had just dimmed would be a slicer nobody can click twice.
	 */
	@Test
	void ansi_a_pane_filters_the_published_dashboard_and_nothing_picked_is_every_row() throws Exception {
		for (String vendor : List.of("duckdb", "sqlite")) {
			try (Connection connection = open(vendor)) {

				assertEquals(ALL_DEALS, underSlicer(connection, ""),
						vendor + ", published: nothing picked in the slicer, so every deal");
				assertEquals(DEALS_CLOSED_WON, underSlicer(connection, "Closed Won"),
						vendor + ", published: one value picked");
				assertEquals(DEALS_CLOSED_WON_OR_NEGOTIATION, underSlicer(connection, "Closed Won,Negotiation"),
						vendor + ", published: two values of one slicer OR together");
			}
		}
	}

	/** A slicer on a column of a linked table: nothing picked is every order, also those without a customer. */
	@Test
	void ansi_a_slicer_on_a_linked_table_filters_and_nothing_picked_is_every_row() throws Exception {
		Map<String, Object> kpi = widget(LINKED_SQL);
		String script = ScriptAssembler.assemble(List.of(kpi), List.of()).text();
		for (String vendor : List.of("duckdb", "sqlite")) {
			try (Connection connection = open(vendor)) {
				for (Map.Entry<String, Integer> expected : Map.of("", ALL_ORDERS, "Germany", ORDERS_FROM_GERMANY).entrySet()) {
					Map<String, Object> picked = Map.of("__slicer_country", expected.getKey());
					String says = vendor + ", '" + expected.getKey() + "' picked";
					assertEquals(expected.getValue().longValue(), onCanvas(connection, LINKED_SQL, picked, Map.of()),
							says + ", canvas");
					Map<String, Object> row = run(connection, script, picked, List.of()).get("tabulator_a").get(0);
					assertEquals(expected.getValue().longValue(), ((Number) row.values().iterator().next()).longValue(),
							says + ", published");
				}
			}
		}
	}

	/** The slicer's own value list is its field's values, whatever is picked in it. */
	@Test
	void ansi_a_published_pane_lists_its_values_whatever_is_picked() throws Exception {
		try (Connection connection = open("duckdb")) {
			for (String picked : List.of("", "Closed Won")) {
				assertEquals(STAGES, slicerValues(connection, picked),
						"the slicer lists every stage, with '" + picked + "' picked");
			}
		}
	}

	/**
	 * Two slicers on one table: each one's list is narrowed by the other's pick and never by its own.
	 *
	 * This is the whole of the grey-outs, on the canvas and published alike: a slicer reads them off
	 * its own list, narrowed by the other slicers' picks, and greys what the narrowing dropped. The
	 * canvas runs that query itself; a published slicer asks the report for it. The frozen deals make
	 * the answer exact: every stage sits at
	 * one probability, so picking 100 leaves one stage, and picking Negotiation leaves one
	 * probability.
	 */
	@Test
	void ansi_two_published_panes_narrow_each_other_and_never_themselves() throws Exception {
		for (String vendor : List.of("duckdb", "sqlite")) {
			try (Connection connection = open(vendor)) {

				// Nothing picked anywhere: each slicer lists every value it can ever show, which is
				// the list its greys are measured against.
				assertEquals(STAGES, listedBy(connection, "slicer_stage_p", "", ""),
						vendor + ": nothing picked, so the stage slicer lists every stage");
				assertEquals(PROBABILITIES, listedBy(connection, "slicer_probability_pct_q", "", ""),
						vendor + ": nothing picked, so the probability slicer lists every probability");

				// One slicer picked: the other slicer's list is down to what still answers rows, and
				// the picked slicer's own list is untouched - or a reader could not pick twice.
				assertEquals(List.of("Closed Won"), listedBy(connection, "slicer_stage_p", "", "100"),
						vendor + ": 100 picked in the probability slicer, so one stage still answers");
				assertEquals(PROBABILITIES, listedBy(connection, "slicer_probability_pct_q", "", "100"),
						vendor + ": a slicer's own pick leaves its own list whole");

				assertEquals(List.of("75"), listedBy(connection, "slicer_probability_pct_q", "Negotiation", ""),
						vendor + ": Negotiation picked in the stage slicer, so one probability still answers");
				assertEquals(STAGES, listedBy(connection, "slicer_stage_p", "Negotiation", ""),
						vendor + ": and the stage slicer still lists every stage");

				// Two values of one slicer OR together here too: two stages, two probabilities.
				assertEquals(List.of("75", "100"),
						listedBy(connection, "slicer_probability_pct_q", "Negotiation,Closed Won", ""),
						vendor + ": two stages picked, so both their probabilities still answer");
			}
		}
	}

	/**
	 * The assembled script names the slicer's parameter in its query, nobody having declared it: the
	 * query takes it from the request, and switches its line off while nothing is picked.
	 */
	@Test
	void the_assembled_script_names_the_pane_parameter_nobody_declared() throws Exception {
		String script = ScriptAssembler.assemble(slicerCanvas(), List.of()).text();
		assertTrue(script.contains("component('value_a') {"), "the KPI answers its own component:\n" + script);
		assertTrue(script.contains("WHERE stage IN (:__slicer_stage)"),
				"the slicer's pick is a value of the query, never text in it:\n" + script);
		assertFalse(script.contains("${"), "no value is pasted into the SQL:\n" + script);
	}

	/**
	 * A required filter is never off, so its line is written as it is, wherever in the query it sits,
	 * and the published dashboard counts the deals at the stage it names. Before, the script wrapped
	 * the line in {@code if (hasStage)} and, with no value, left the column out: the SELECT ended on a
	 * comma and the database refused it - DD25 on every request that came without a country.
	 */
	@Test
	void ansi_a_required_filter_inside_a_column_is_always_applied() throws Exception {
		List<Map<String, Object>> required = List.of(Map.of("id", "stage", "required", true));
		String script = ScriptAssembler.assemble(List.of(widget(COLUMN_SQL)), required).text();
		assertTrue(script.contains("sum(CASE WHEN stage = :stage THEN 1 ELSE 0 END) AS here,"),
				"a required filter's line is written as it is:\n" + script);

		for (String vendor : List.of("duckdb", "sqlite")) {
			try (Connection connection = open(vendor)) {
				Map<String, Object> row = run(connection, script, Map.of("stage", "Closed Won"), required)
						.get("tabulator_a").get(0);
				List<Object> counts = new ArrayList<>(row.values());
				assertEquals(DEALS_CLOSED_WON, ((Number) counts.get(0)).longValue(), vendor + ": the deals at the stage");
				assertEquals(ALL_DEALS, ((Number) counts.get(1)).longValue(), vendor + ": and every deal");
			}
		}
	}

	/**
	 * The same line with the filter optional cannot be published: it would break the first time the
	 * filter is left empty. The save is refused, naming the widget, the filter and the line, instead
	 * of writing a dashboard that fails for its viewers.
	 */
	@Test
	void the_export_refuses_an_optional_filter_its_line_cannot_go_without() {
		CanvasExportException refused = assertThrows(CanvasExportException.class,
				() -> ScriptAssembler.assemble(List.of(widget(COLUMN_SQL)), List.of(Map.of("id", "stage"))));
		assertEquals("w-a", refused.widgetId);
		assertTrue(refused.getMessage().contains("the filter 'stage' is not required"), refused.getMessage());
		assertTrue(refused.getMessage().contains("sum(CASE WHEN stage = ${stage} THEN 1 ELSE 0 END) AS here,"),
				refused.getMessage());
	}

	/**
	 * On the canvas the same line with the filter empty is a message about the filter, not the
	 * database's syntax error about a query nobody wrote.
	 */
	@Test
	void the_canvas_names_the_filter_a_line_cannot_go_without() {
		SqlParameterLines.FilterLineException refused = assertThrows(SqlParameterLines.FilterLineException.class,
				() -> QueriesService.prepare(COLUMN_SQL, Map.of("stage", ""), Map.of()));
		assertEquals(List.of("stage"), refused.filters());
	}

	// ── The two paths ────────────────────────────────────────────────────────────

	/** One SQL widget, as the canvas saves it. */
	private static Map<String, Object> widget(String sql) {
		Map<String, Object> dataSource = new LinkedHashMap<>();
		dataSource.put("mode", "sql");
		dataSource.put("sql", sql);
		Map<String, Object> widget = new LinkedHashMap<>();
		widget.put("id", "w-a");
		widget.put("type", "tabulator");
		widget.put("dataSource", dataSource);
		return widget;
	}

	/** What the canvas asks: the production {@code prepare}, then JDBI, on this connection. */
	private static long onCanvas(Connection connection, Map<String, Object> values) {
		return onCanvas(connection, SQL, values, TYPES);
	}

	private static long onCanvas(Connection connection, String sql, Map<String, Object> values, Map<String, String> types) {
		QueriesService.PreparedSql prepared = QueriesService.prepare(sql, values, types);
		org.jdbi.v3.core.Jdbi jdbi = com.sourcekraft.documentburster.common.reportparameters.ParameterArguments
				.install(org.jdbi.v3.core.Jdbi.create(() -> notClosing(connection)));
		try (org.jdbi.v3.core.Handle handle = jdbi.open()) {
			org.jdbi.v3.core.statement.Query query = handle.createQuery(prepared.sql());
			if (prepared.params() != null) {
				for (Map.Entry<String, Object> bind : prepared.params().entrySet()) {
					if (bind.getValue() instanceof List<?> list) query.bindList(bind.getKey(), list);
					else query.bind(bind.getKey(), bind.getValue());
				}
			}
			return query.mapTo(Long.class).one();
		}
	}

	/** What the published dashboard asks: the assembled script, on the same connection. */
	@SuppressWarnings("unchecked")
	private static long published(Connection connection, Map<String, Object> values) throws Exception {

		Map<String, Object> dataSource = new LinkedHashMap<>();
		dataSource.put("mode", "sql");
		dataSource.put("sql", SQL);
		Map<String, Object> widget = new LinkedHashMap<>();
		widget.put("id", "w-a");
		widget.put("type", "tabulator");
		widget.put("dataSource", dataSource);

		List<Map<String, Object>> parameters = new ArrayList<>();
		parameters.add(Map.of("id", "to", "type", "date"));
		parameters.add(Map.of("id", "min", "type", "decimal"));
		parameters.add(Map.of("id", "stages"));
		String script = ScriptAssembler.assemble(List.of(widget), parameters).text();

		Map<String, List<Map<String, Object>>> reported = run(connection, script, values, parameters);

		List<Map<String, Object>> rows = reported.get("tabulator_a");
		if (rows == null || rows.isEmpty()) {
			throw new IllegalStateException("the widget reported no rows: " + reported);
		}
		return ((Number) rows.get(0).values().iterator().next()).longValue();
	}

	/** The canvas a slicer makes: a KPI on a table and a slicer on one of its fields. */
	private static List<Map<String, Object>> slicerCanvas() {

		Map<String, Object> filteredSource = new LinkedHashMap<>();
		filteredSource.put("mode", "visual");
		// What the widget ran before any slicer was added - left in on purpose: a slicer must not be
		// able to change what a widget asks except through slicerSql.
		filteredSource.put("generatedSql", "SELECT COUNT(*) AS deal_count\nFROM cube_demo.crm_deals");
		filteredSource.put("slicerSql", SLICER_FILTERED_SQL);
		Map<String, Object> kpi = new LinkedHashMap<>();
		kpi.put("id", "w-a");
		kpi.put("type", "value");
		kpi.put("dataSource", filteredSource);

		Map<String, Object> slicerSource = new LinkedHashMap<>();
		slicerSource.put("mode", "visual");
		slicerSource.put("slicerValuesSql", SLICER_VALUES_SQL);
		Map<String, Object> slicer = new LinkedHashMap<>();
		slicer.put("id", "w-p");
		slicer.put("type", "slicer");
		slicer.put("dataSource", slicerSource);
		slicer.put("displayConfig", Map.of("dslConfig", Map.of("field", "stage")));

		return List.of(kpi, slicer);
	}

	/** The KPI's number on a published dashboard whose slicer is picked at these values. */
	private static long underSlicer(Connection connection, String picked) throws Exception {
		Map<String, Object> values = new LinkedHashMap<>();
		values.put("__slicer_stage", picked);
		Map<String, List<Map<String, Object>>> reported = runPublished(connection, values);
		List<Map<String, Object>> rows = reported.get("value_a");
		if (rows == null || rows.isEmpty())
			throw new IllegalStateException("the KPI reported no rows: " + reported);
		return ((Number) rows.get(0).values().iterator().next()).longValue();
	}

	/** The values the published slicer itself was handed, in the order it got them. */
	private static List<String> slicerValues(Connection connection, String picked) throws Exception {
		Map<String, Object> values = new LinkedHashMap<>();
		values.put("__slicer_stage", picked);
		Map<String, List<Map<String, Object>>> reported = runPublished(connection, values);
		List<Map<String, Object>> rows = reported.get("slicer_stage_p");
		if (rows == null)
			throw new IllegalStateException("the slicer reported nothing: " + reported);
		List<String> listed = new ArrayList<>();
		for (Map<String, Object> row : rows)
			listed.add(String.valueOf(row.values().iterator().next()));
		return listed;
	}

	/**
	 * A canvas with two slicers on one table, each listing its own field under the other's pick.
	 *
	 * @param id    the widget id, which decides the component id the published slicer reports under
	 * @param field the field the slicer filters by
	 * @param sql   the slicer's own value query
	 */
	private static Map<String, Object> slicer(String id, String field, String sql) {
		Map<String, Object> source = new LinkedHashMap<>();
		source.put("mode", "visual");
		source.put("slicerValuesSql", sql);
		Map<String, Object> slicer = new LinkedHashMap<>();
		slicer.put("id", id);
		slicer.put("type", "slicer");
		slicer.put("dataSource", source);
		slicer.put("displayConfig", Map.of("dslConfig", Map.of("field", field)));
		return slicer;
	}

	private static List<Map<String, Object>> twoSlicerCanvas() {
		List<Map<String, Object>> widgets = new ArrayList<>(slicerCanvas());
		widgets.set(1, slicer("w-p", "stage", SLICER_VALUES_SQL_STAGE));
		widgets.add(slicer("w-q", "probability_pct", SLICER_VALUES_SQL_PROBABILITY));
		return widgets;
	}

	/** What one slicer of the two-slicer dashboard listed, with these values picked in each slicer. */
	private static List<String> listedBy(Connection connection, String componentId, String stagePicked,
			String probabilityPicked) throws Exception {
		Map<String, Object> values = new LinkedHashMap<>();
		values.put("__slicer_stage", stagePicked);
		values.put("__slicer_probability_pct", probabilityPicked);
		String script = ScriptAssembler.assemble(twoSlicerCanvas(), List.of()).text();
		Map<String, List<Map<String, Object>>> reported = run(connection, script, values, List.of());
		List<Map<String, Object>> rows = reported.get(componentId);
		if (rows == null)
			throw new IllegalStateException(componentId + " reported nothing: " + reported);
		List<String> listed = new ArrayList<>();
		for (Map<String, Object> row : rows)
			listed.add(String.valueOf(row.values().iterator().next()));
		return listed;
	}

	/** The slicer canvas published and run: what each of its widgets reported. */
	private static Map<String, List<Map<String, Object>>> runPublished(Connection connection,
			Map<String, Object> values) throws Exception {
		String script = ScriptAssembler.assemble(slicerCanvas(), List.of()).text();
		return run(connection, script, values, List.of());
	}

	/** One published script, run the way the server runs it ({@link PublishedDataScript}). */
	private static Map<String, List<Map<String, Object>>> run(Connection connection, String script,
			Map<String, Object> values, List<Map<String, Object>> parameters) {
		return PublishedDataScript.run(script, connection, values, parameters);
	}

	// ── Helpers ──────────────────────────────────────────────────────────────────

	/** The three filter-bar values, as text - which is all an HTML control ever writes. */
	private static Map<String, Object> values(String to, String min, String stages) {
		Map<String, Object> values = new LinkedHashMap<>();
		values.put("to", to);
		values.put("min", min);
		values.put("stages", stages);
		return values;
	}

	/**
	 * A handle closes its connection when it closes; this is the one connection of the throwaway
	 * database, so it is handed over as a proxy that ignores close().
	 */
	private static Connection notClosing(Connection connection) {
		return (Connection) java.lang.reflect.Proxy.newProxyInstance(
				EmptyParameterMeansNoFilterTest.class.getClassLoader(), new Class<?>[] { Connection.class },
				(proxy, method, arguments) -> {
					if ("close".equals(method.getName())) return null;
					try {
						return method.invoke(connection, arguments);
					} catch (java.lang.reflect.InvocationTargetException wrapped) {
						throw wrapped.getCause();
					}
				});
	}

	/** A throwaway database of this vendor, carrying the frozen {@code cube_demo} rows. */
	private Connection open(String vendor) throws Exception {

		if ("duckdb".equals(vendor)) {
			return DriverManager.getConnection("jdbc:duckdb:"
					+ NorthwindFixture.writableCopy(tempDir.resolve("northwind.duckdb")).toAbsolutePath());
		}

		Path main = NorthwindFixture.writableSqliteCopy(tempDir.resolve("northwind.db"));
		Connection connection = DriverManager
				.getConnection("jdbc:sqlite:" + main.toAbsolutePath().toString().replace("\\", "/"));
		try (Statement statement = connection.createStatement()) {
			statement.execute("ATTACH DATABASE '"
					+ NorthwindFixture.writableSqliteCubeDemoCopy(tempDir.resolve("cube-demo.db"))
							.toAbsolutePath().toString().replace("\\", "/")
					+ "' AS cube_demo");
		}
		return connection;
	}
}
