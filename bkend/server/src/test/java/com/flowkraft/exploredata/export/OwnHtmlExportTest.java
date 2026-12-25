package com.flowkraft.exploredata.export;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.regex.Pattern;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** "Your own HTML" on a published dashboard: a tile, the rows its question brings, and the HTML in a file a person can read and edit. */
class OwnHtmlExportTest {

	private static final String HTML = "<ul>\n  <#list rows as r>\n    <li>${r.channel}: ${r.n} ''' é</li>\n  </#list>\n</ul>";

	private static Map<String, Object> widget(String id, String type, int y, Map<String, Object> displayConfig) {
		Map<String, Object> widget = new LinkedHashMap<>();
		widget.put("id", id);
		widget.put("type", type);
		widget.put("dataSource", Map.of("mode", "visual", "visualQuery", Map.of("kind", "table", "table", "orders"),
				"generatedSql", "SELECT channel, COUNT(*) AS n\nFROM orders\nWHERE order_ts >= ${from}\nGROUP BY channel\nLIMIT 2000"));
		widget.put("gridPosition", Map.of("x", 0, "y", y, "w", 6, "h", 4));
		widget.put("displayConfig", displayConfig);
		return widget;
	}

	private static final Map<String, Object> CHART = widget("w-1", "chart", 0, Map.of("dslConfig", Map.of("type", "bar")));

	@SafeVarargs
	private static Map<String, String> published(Map<String, Object>... widgets) throws Exception {
		return new TreeMap<>(DashboardDemosExporter.publish("own-html", Map.of("name", "Own HTML", "connection_id", "db-orders", "state", Map.of(
				"widgets", List.of(widgets),
				"parametersConfig", Map.of("parameters", List.of(Map.of("id", "from", "type", "date", "label", "From")))))));
	}

	@Test
	@DisplayName("the HTML is a file of its own, as it was written; the files of the other widgets stay the same, and it goes with its widget")
	void itsFile() throws Exception {
		Map<String, String> before = published(CHART);
		Map<String, String> with = published(CHART, widget("w-1798-a1", "html", 4, Map.of("html", HTML)));
		assertEquals(HTML, with.remove("own-html-html_1798-a1-widget.html"));
		assertEquals(before.keySet(), with.keySet());
		for (String name : before.keySet())
			if (!name.endsWith("-script.groovy") && !name.endsWith("-template.html"))
				assertEquals(before.get(name), with.get(name), name);

		String block = "component('html_1798-a1') {\n    ctx.reportData = query('''\nSELECT channel, COUNT(*) AS n\nFROM orders\nWHERE order_ts >= :from\n";
		assertTrue(with.get("own-html-script.groovy").contains(block), with.get("own-html-script.groovy"));

		// Without its tile, the page is the one of before.
		String page = with.get("own-html-template.html");
		int tile = page.lastIndexOf("    <div class=\"grid-item\"", page.indexOf("<rb-html "));
		assertEquals(before.get("own-html-template.html"), page.substring(0, tile) + page.substring(page.indexOf("    </div>\n", tile) + "    </div>\n".length()));

		assertEquals(before, published(CHART), "published again without it");
	}

	@Test
	@DisplayName("its tile has its title, its subtitle and its words for no rows, and tells where its question stops reading")
	void itsTile() throws Exception {
		String page = published(widget("w-9", "html", 0, Map.of("html", HTML, "widgetTitle", "Orders <now>", "widgetSubtitle", "By channel", "noDataMessage", "None yet")))
				.get("own-html-template.html");
		assertTrue(Pattern.compile("<div class=\"grid-item\" data-no-data=\"None yet\" style=\"[^\"]*min-height: 320px;[^\"]*\">\n"
				+ "\\s*<div class=\"rb-tile-title\" id=\"tileTitle-html_9\"[^>]*>Orders &lt;now&gt;</div>\n"
				+ "\\s*<div class=\"rb-tile-subtitle\" id=\"tileSubtitle-html_9\"[^>]*>By channel</div>\n"
				+ "\\s*<rb-html report-id=\"own-html\" api-base-url=\"[^\"]+\" component-id=\"html_9\" row-limit=\"2000\" style=\"[^\"]+\"></rb-html>\n    </div>")
				.matcher(page).find(), page);
		assertFalse(page.contains("<#list"), "the page has none of the HTML: the server fills it with the rows");
	}

	private static String refusalOf(Map<String, Object> displayConfig) {
		CanvasExportException refused = assertThrows(CanvasExportException.class,
				() -> CanvasExportService.assertHtmlIsRight(List.of(CHART, widget("w-9", "html", 0, displayConfig))));
		assertEquals("w-9", refused.widgetId);
		assertEquals(CanvasExportException.At.code, refused.at);
		return refused.getMessage();
	}

	@Test
	@DisplayName("one without HTML, or with HTML that nobody can read, is not published")
	void refused() {
		assertEquals("The HTML widget about orders has no HTML yet.", refusalOf(Map.of()));
		assertEquals("\"Orders\" has no HTML yet.", refusalOf(Map.of("widgetTitle", "Orders", "html", " \n ")));
		String unread = refusalOf(Map.of("widgetTitle", "Orders", "html", "<ul>\n<#list rows as r>${r.n}</ul>"));
		assertTrue(unread.startsWith("The HTML of \"Orders\" does not work: "), unread);
		assertDoesNotThrow(() -> CanvasExportService.assertHtmlIsRight(List.of(CHART, widget("w-9", "html", 0, Map.of("html", "${rows[0].gone}")))),
				"what the rows are is only known with them");

		// Its cube is on the dashboard in its place.
		Map<String, Object> cube = widget("w-9", "html", 0, Map.of());
		cube.put("dataSource", Map.of("mode", "visual", "visualQuery", Map.of("kind", "cube", "cubeId", "sales", "showInDashboard", true)));
		assertDoesNotThrow(() -> CanvasExportService.assertHtmlIsRight(List.of(cube)));
	}
}
