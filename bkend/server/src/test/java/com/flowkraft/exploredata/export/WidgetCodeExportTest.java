package com.flowkraft.exploredata.export;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** A dashboard is not published with code that does not work, and the person is told which widget, which line and what is wrong. */
class WidgetCodeExportTest {

	private static Map<String, Object> widget(String type, Map<String, Object> dslConfig, String title) {
		Map<String, Object> widget = new LinkedHashMap<>();
		widget.put("id", "w-1");
		widget.put("type", type);
		widget.put("dataSource", Map.of("mode", "visual", "generatedSql", "SELECT 1", "visualQuery", Map.of("table", "orders")));
		widget.put("displayConfig", new LinkedHashMap<>(Map.of("dslConfig", dslConfig, "widgetTitle", title)));
		widget.put("columns", List.of(Map.of("columnName", "country"), Map.of("columnName", "revenue")));
		return widget;
	}

	private static Map<String, Object> typed(Map<String, Object> widget, String code) {
		widget.put("code", Map.of("draft", code));
		return widget;
	}

	private static String refusalOf(Map<String, Object> widget) {
		CanvasExportException refused = assertThrows(CanvasExportException.class, () -> CanvasExportService.assertCodeIsRight(List.of(widget)));
		assertEquals("w-1", refused.widgetId);
		assertEquals(CanvasExportException.At.code, refused.at);
		return refused.getMessage();
	}

	@Test
	@DisplayName("wrong code that is still open is told by its line")
	void openCode() {
		assertEquals("The code of \"Sales\" does not work: line 2: sort takes 'largest', 'smallest' or 'name', not 'biggest'.",
				refusalOf(typed(widget("chart", Map.of(), "Sales"), "chart {\n  sort 'biggest'\n}")));
		assertEquals("The code of the table about orders does not work: line 1: The { of this line is never closed: a } is missing.",
				refusalOf(typed(widget("tabulator", Map.of(), ""), "tabulator {\n  height 400")));
		assertEquals("The code of the pivot about orders does not work: line 2: The data has no column contry. Did you mean country?",
				refusalOf(typed(widget("pivot", Map.of(), ""), "pivotTable {\n  rows 'contry'\n}")));
		assertEquals("The code of the slicer about orders does not work: line 1: maxValues takes a whole number from 1 up, not 0.",
				refusalOf(typed(widget("slicer", Map.of("field", "country"), ""), "slicer { maxValues 0 }")));
	}

	@Test
	@DisplayName("wrong settings are told too, without a line nobody wrote")
	void settings() {
		assertEquals("The code of \"Sales\" does not work: min (100) has to be below max (10).",
				refusalOf(widget("chart", Map.of("options", Map.of("scales", Map.of("y", Map.of("min", 100, "max", 10)))), "Sales")));
		assertEquals("The code of \"Sales\" does not work: The data has no column gone. It has country, revenue.",
				refusalOf(widget("chart", Map.of("data", Map.of("labelField", "gone")), "Sales")));
	}

	@Test
	@DisplayName("what is right is published: settings, code that is open, a hidden column that is gone, a type without code")
	void right() {
		assertDoesNotThrow(() -> CanvasExportService.assertCodeIsRight(List.of(
				widget("chart", Map.of("type", "bar", "goal", -5, "data", Map.of("labelField", "country")), "Sales"),
				typed(widget("chart", Map.of(), ""), "chart {\n  topN 5\n}"),
				widget("tabulator", Map.of("hiddenColumns", List.of("gone"), "columnOrder", List.of("gone", "country")), ""),
				widget("slicer", Map.of(), ""),
				widget("map", Map.of("palette", "nothing"), ""))));
	}

	@Test
	@DisplayName("a question that was changed since its last answer names its new columns itself")
	void changedSince() {
		Map<String, Object> chart = widget("chart", Map.of("data", Map.of("labelField", "channel")), "Sales");
		assertEquals("The code of \"Sales\" does not work: The data has no column channel. It has country, revenue.", refusalOf(chart));
		chart.put("dataSource", Map.of("mode", "visual", "visualQuery", Map.of("table", "orders", "groupBy", List.of("channel"))));
		assertDoesNotThrow(() -> CanvasExportService.assertCodeIsRight(List.of(chart)));
	}
}
