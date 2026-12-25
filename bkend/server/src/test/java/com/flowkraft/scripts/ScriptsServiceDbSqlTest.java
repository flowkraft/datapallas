package com.flowkraft.scripts;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import com.flowkraft.queries.WidgetTimer;
import com.flowkraft.queries.services.QueriesService;
import com.sourcekraft.documentburster.common.reportparameters.ReportParameter;

/**
 * A Script-mode widget's Groovy is the body of its {@code component('id') { }} block in the data
 * script the dashboard is published with, so a Run on the canvas answers to the same words:
 * {@code ctx.dbSql} on the widget's connection, {@code params} typed as the canvas declares them,
 * and {@code query(sql)} with {@code :name} where a value goes.
 */
class ScriptsServiceDbSqlTest {

	private QueriesService queries;

	private ScriptsService service;

	@BeforeEach
	void setUp() throws Exception {
		queries = mock(QueriesService.class);
		when(queries.executeQuery(eq("c1"), anyString(), any())).thenReturn(
				List.of(Map.of("area", "Sales", "target", 10), Map.of("area", "Support", "target", 20)));
		when(queries.withRelativeDays(anyString(), any())).thenAnswer(call -> call.getArgument(1));
		service = new ScriptsService();
		ReflectionTestUtils.setField(service, "queriesService", queries);
		ReflectionTestUtils.setField(service, "widgetTimer", new WidgetTimer(10));
	}

	@Test
	void ctxDbSqlIsTheWidgetsConnection() throws Exception {
		List<Map<String, Object>> rows = service.executeScript("c1", "ctx.dbSql.rows('SELECT 1')", null, null);
		assertEquals(2, rows.size());
	}

	@Test
	void rowsStoredInCtxReportDataAreTheWidgetsRows() throws Exception {
		List<Map<String, Object>> rows = service.executeScript("c1",
				"ctx.reportData = ctx.dbSql.rows('SELECT 1')\nlog.info('rows ready')", null, null);
		assertEquals(2, rows.size());
		assertEquals("Sales", rows.get(0).get("area"));
	}

	@Test
	void rowsStoredWithTheBlocksIdAreTheWidgetsRows() throws Exception {
		List<Map<String, Object>> rows = service.executeScript("c1",
				"ctx.reportData('salesGrid', [[area: 'North']])\nlog.info('rows ready')", null, null);
		assertEquals("North", rows.get(0).get("area"));
	}

	@Test
	void rowsStoredWinOverTheRowsTheScriptEndsWith() throws Exception {
		List<Map<String, Object>> rows = service.executeScript("c1",
				"ctx.reportData = [[area: 'North']]\n[[area: 'South']]", null, null);
		assertEquals("North", rows.get(0).get("area"));
	}

	@Test
	void firstRowTakesPositionalParameters() throws Exception {
		List<Map<String, Object>> rows = service.executeScript("c1",
				"def r = ctx.dbSql.firstRow('SELECT area FROM t WHERE x = ?', [1]); [[area: r.area]]", null, null);
		assertEquals("Sales", rows.get(0).get("area"));
	}

	@Test
	void eachRowWalksTheResult() throws Exception {
		List<Map<String, Object>> rows = service.executeScript("c1",
				"def out = []; ctx.dbSql.eachRow('SELECT area FROM t') { r -> out << [area: r.area] }; out", null, null);
		assertEquals(2, rows.size());
		assertEquals("Support", rows.get(1).get("area"));
	}

	@Test
	void aDateParameterReachesTheScriptAsADay() throws Exception {
		List<Map<String, Object>> rows = service.executeScript("c1",
				"[[day: params.from, plusOne: params.from.plusDays(1)]]", Map.of("from", "2026-01-31"),
				List.of(declared("from", "date", null)));

		assertEquals(LocalDate.of(2026, 1, 31), rows.get(0).get("day"));
		assertEquals(LocalDate.of(2026, 2, 1), rows.get(0).get("plusOne"));
	}

	@Test
	void queryBindsANamedValueAsAValueNeverAsText() throws Exception {
		service.executeScript("c1", "query('SELECT area FROM t WHERE day >= :from')", Map.of("from", "2026-01-31"),
				List.of(declared("from", "date", null)));

		verify(queries).executeQuery("c1", "SELECT area FROM t WHERE day >= :p0",
				Map.of("p0", LocalDate.of(2026, 1, 31)));
	}

	@Test
	void aMultiselectIsAListAndQuerySpreadsIt() throws Exception {
		List<Map<String, Object>> rows = service.executeScript("c1",
				"assert params.areas == ['Sales', 'Support']; query('SELECT area FROM t WHERE area IN (:areas)')",
				Map.of("areas", "Sales,Support"), List.of(declared("areas", null, "multiselect")));

		assertEquals(2, rows.size());
		verify(queries).executeQuery("c1", "SELECT area FROM t WHERE area IN (:p0, :p1)",
				Map.of("p0", "Sales", "p1", "Support"));
	}

	@Test
	void aParameterWithNoValueTurnsItsLineOff() throws Exception {
		service.executeScript("c1", "query('''SELECT area FROM t\nWHERE 1=1\nAND area IN (:areas)''')",
				Map.of("areas", "*"), List.of(declared("areas", null, "multiselect")));

		verify(queries).executeQuery("c1", "SELECT area FROM t\nWHERE 1=1\nAND 1=1", null);
	}

	@Test
	void aQueryNamingNoParameterIsRefusedInWords() {
		IllegalArgumentException refused = assertThrows(IllegalArgumentException.class,
				() -> service.executeScript("c1", "query('SELECT area FROM t WHERE area = :region')",
						Map.of("area", "Sales"), List.of(declared("area", null, null))));
		assertTrue(refused.getMessage().contains(":region, which is no parameter"), refused.getMessage());
		assertTrue(refused.getMessage().contains("Its parameters are: area."), refused.getMessage());
	}

	@Test
	void aValuePastedIntoTheSqlIsRefused() throws Exception {
		IllegalArgumentException refused = assertThrows(IllegalArgumentException.class,
				() -> service.executeScript("c1", "def a = 'x'; query(\"SELECT area FROM t WHERE area = ${a}\")",
						null, null));
		assertTrue(refused.getMessage().contains(":name where a value goes"), refused.getMessage());
		verify(queries, never()).executeQuery(anyString(), anyString(), any());
	}

	@Test
	void aFilterNamedCtxStaysAValue() throws Exception {
		List<Map<String, Object>> rows = service.executeScript("c1",
				"[[ctx: ctx.getClass().simpleName, value: params.ctx]]", Map.of("ctx", "x"),
				List.of(declared("ctx", null, null)));

		assertEquals("ScriptContext", rows.get(0).get("ctx"));
		assertEquals("x", rows.get(0).get("value"));
	}

	@Test
	void aDateFilterHeldAsARelativeDayIsReadAsTheDay() throws Exception {
		Map<String, Object> asWritten = Map.of("dateFrom", "{dataToday:startOf year}");
		when(queries.withRelativeDays("c1", asWritten)).thenReturn(Map.of("dateFrom", "2026-01-01"));

		List<Map<String, Object>> rows = service.executeScript("c1", "[[day: params.dateFrom]]", asWritten,
				List.of(declared("dateFrom", "date", null)));

		assertEquals(LocalDate.of(2026, 1, 1), rows.get(0).get("day"));
	}

	@Test
	void aParameterTheRequestLeftOutIsNull() throws Exception {
		List<Map<String, Object>> rows = service.executeScript("c1", "[[none: params.containsKey('n'), v: params.n]]",
				null, new ArrayList<>(List.of(declared("n", "integer", null))));

		assertEquals(true, rows.get(0).get("none"));
		assertNull(rows.get(0).get("v"));
	}

	@Test
	void aScriptWithoutAnEndIsGivenUpWhenItsTimeIsOver() {
		ReflectionTestUtils.setField(service, "widgetTimer", new WidgetTimer(1));
		assertEquals("Script did not finish within 1 seconds",
				assertThrows(IllegalStateException.class, () -> service.executeScript("c1", "sleep(60_000) { true }", null, null)).getMessage());
	}

	private static ReportParameter declared(String id, String type, String control) {
		ReportParameter parameter = new ReportParameter();
		parameter.id = id;
		parameter.type = type;
		parameter.control = control;
		return parameter;
	}
}
