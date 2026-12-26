package com.flowkraft.exploredata.export;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.junit.jupiter.api.Test;

/**
 * A data widget's title and subtitle (#23) are the first lines of its published tile, as typed and
 * escaped; a widget with neither, and a layout piece, are written exactly as before. One number has
 * its title inside its tile and its subtitle under it. A divider is a line between tiles, with no
 * card behind it.
 */
class WidgetHeadingExportTest {

	private static Map<String, Object> widget(String type, Map<String, Object> displayConfig) {
		Map<String, Object> dataSource = new LinkedHashMap<>();
		dataSource.put("mode", "sql");
		dataSource.put("sql", "SELECT channel, COUNT(*) AS n FROM orders GROUP BY channel");
		Map<String, Object> widget = new LinkedHashMap<>();
		widget.put("id", "w-heading-1");
		widget.put("type", type);
		widget.put("dataSource", dataSource);
		widget.put("gridPosition", Map.of("x", 0, "y", 0, "w", 6, "h", 4));
		widget.put("displayConfig", displayConfig);
		return widget;
	}

	private static String templateOf(Map<String, Object> widget) throws Exception {
		return DashboardFileGenerator.generate(List.of(widget), List.of(), "e2e-heading", "http://localhost:9090/api",
				"conn").templateHtml();
	}

	@Test
	void a_titled_chart_opens_its_tile_with_the_title_and_the_subtitle() throws Exception {
		String template = templateOf(widget("chart",
				Map.of("widgetTitle", "Orders by channel", "widgetSubtitle", "All orders, this year")));
		int start = template.indexOf("<div class=\"grid-item rb-chart-tile\"");
		int end = template.indexOf("</rb-chart>", start);
		assertTrue(start >= 0 && end > start, template);
		String tile = template.substring(start, end);
		Matcher heading = Pattern.compile("<div class=\"grid-item rb-chart-tile\"[^>]*>\\n"
				+ "\\s*<div class=\"rb-tile-title\" id=\"tileTitle-[^\"]+\"[^>]*>Orders by channel</div>\\n"
				+ "\\s*<div class=\"rb-tile-subtitle\" id=\"tileSubtitle-[^\"]+\"[^>]*>All orders, this year</div>\\n"
				+ "\\s*<rb-chart fill-height ").matcher(tile);
		assertTrue(heading.lookingAt(), tile);
	}

	@Test
	void what_is_typed_is_shown_never_run() throws Exception {
		String template = templateOf(widget("tabulator", Map.of("widgetTitle", "<b>Top</b> & \"best\"")));
		assertTrue(template.contains(">&lt;b&gt;Top&lt;/b&gt; &amp; &quot;best&quot;</div>"), template);
		assertFalse(template.contains("<b>Top</b>"));
		assertFalse(template.contains("tileSubtitle-"), "no subtitle typed, no subtitle line");
	}

	@Test
	void a_widget_with_no_heading_is_written_as_before() throws Exception {
		String none = templateOf(widget("chart", Map.of()));
		assertFalse(none.contains("rb-tile-title"));
		assertEquals(none, templateOf(widget("chart", Map.of("widgetTitle", "  ", "widgetSubtitle", ""))),
				"blank: the same bytes");
	}

	@Test
	void the_words_for_no_rows_ride_on_the_tile() throws Exception {
		String template = templateOf(widget("tabulator", Map.of("noDataMessage", "No \"orders\" yet")));
		assertTrue(template.contains("<div class=\"grid-item rb-table-tile\" data-no-data=\"No &quot;orders&quot; yet\" style=\""), template);
		assertFalse(templateOf(widget("tabulator", Map.of())).contains("data-no-data"), "none set, none written");
	}

	@Test
	void a_number_is_called_by_its_title_and_has_its_subtitle_under_it() throws Exception {
		String template = templateOf(widget("value",
				Map.of("field", "total_amount_sum", "widgetTitle", "Revenue", "widgetSubtitle", "This year")));
		String tile = template.substring(template.indexOf("<div class=\"grid-item value-card\""));
		assertTrue(Pattern.compile("<p class=\"value-label\" id=\"tileTitle-[^\"]+\">Revenue</p>\n"
				+ "\\s*<p class=\"value-figure\"><rb-value [^>]*></rb-value></p>\n"
				+ "\\s*<div class=\"rb-tile-subtitle\" id=\"tileSubtitle-[^\"]+\"[^>]*>This year</div>\n    </div>").matcher(tile).find(), tile);
	}

	@Test
	void a_number_without_a_title_is_called_after_its_column() throws Exception {
		assertTrue(templateOf(widget("value", Map.of("field", "total_amount_sum"))).contains(">Total amount</p>"));
		assertTrue(templateOf(widget("value", Map.of("field", "UnitPrice_avg"))).contains(">Average unit price</p>"));
		assertTrue(templateOf(widget("value", Map.of("field", "TotalUSD_sum"))).contains(">Total USD</p>"));
		assertTrue(templateOf(widget("value", Map.of("field", "ORDER_ID_count"))).contains(">Order count</p>"));
		assertTrue(templateOf(widget("value", Map.of("field", "order_ts_max"))).contains(">Latest order date</p>"));
		assertTrue(templateOf(widget("value", Map.of("field", "orders_sum_pct"))).contains(">Orders %</p>"));
		// A percentage of rows is called after its condition; the web components say the same (column-titles.ts).
		assertTrue(templateOf(widget("value", Map.of("field", "total_amount_sum_where_channel_web"))).contains(">Total amount where channel web</p>"));
		assertTrue(templateOf(widget("value", Map.of("field", "pct_of_rows_returned"))).contains(">% returned</p>"));
		assertTrue(templateOf(widget("value", Map.of("field", "pct_of_rows_total_amount_over_99_5"))).contains(">% total amount over 99.5</p>"));
		assertTrue(templateOf(widget("value", Map.of("field", "pct_of_rows_order_ts_since_2026_01_31"))).contains(">% order date since 2026-01-31</p>"));
		assertTrue(templateOf(widget("value", Map.of("field", "NetSales",
				"columnSettings", Map.of("NetSales", Map.of("columnTitle", "Net sales"))))).contains(">Net sales</p>"), "what the cube calls it");
	}

	@Test
	void a_gauge_a_trend_and_a_progress_write_their_title_themselves() throws Exception {
		for (String type : List.of("gauge", "trend", "progress")) {
			Map<String, Object> widget = widget(type, Map.of("field", "n", "widgetTitle", "Orders", "suffix", " km"));
			assertFalse(templateOf(widget).contains("rb-tile-title"), type);
			DashboardFileGenerator.GeneratedFiles files = DashboardFileGenerator.generate(List.of(widget), List.of(), "e2e-heading",
					"http://localhost:9090/api", "conn");
			String settings = files.gaugeConfigJson() + files.trendConfigJson() + files.progressConfigJson();
			assertTrue(settings.contains("\"label\" : \"Orders\"") && settings.contains("\"suffix\" : \" km\""), settings);
		}
	}

	@Test
	void a_web_page_stands_under_its_title_or_fills_its_tile() throws Exception {
		String url = "https://example.com/map?a=1&b=2";
		String titled = templateOf(widget("iframe", Map.of("iframeUrl", url, "widgetTitle", "Our shops")));
		assertTrue(Pattern.compile("<div class=\"rb-tile-title\" id=\"tileTitle-[^\"]+\"[^>]*>Our shops</div>\n"
				+ "\\s*<iframe src=\"https://example\\.com/map\\?a=1&amp;b=2\" title=\"Our shops\" ").matcher(titled).find(), titled);
		String untitled = templateOf(widget("iframe", Map.of("iframeUrl", url)));
		assertTrue(untitled.contains(" title=\"example.com\" ") && untitled.contains("padding: 0;"), untitled);
		assertFalse(untitled.contains("rb-tile-title"));
		assertTrue(templateOf(widget("iframe", Map.of("iframeUrl", "http://reports.local:9090/?shop=1")))
				.contains("title=\"reports.local:9090\""), "a site on a port of its own is called by both");
		assertFalse(templateOf(widget("iframe", Map.of("iframeUrl", " "))).contains("<iframe"), "no address, no tile");
	}

	@Test
	void a_layout_piece_has_no_heading() throws Exception {
		assertFalse(templateOf(widget("divider", Map.of("widgetTitle", "Section"))).contains("rb-tile-title"));
	}

	@Test
	void a_divider_is_a_line_between_tiles_not_an_empty_card() throws Exception {
		String template = templateOf(widget("divider", Map.of()));
		Matcher tile = Pattern.compile("<div class=\"grid-item rb-divider-tile\" style=\"([^\"]*)\">\\s*<hr class=\"divider\"")
				.matcher(template);
		assertTrue(tile.find(), template);
		assertTrue(tile.group(1).contains("background: transparent") && tile.group(1).contains("border: none")
				&& tile.group(1).contains("padding: 0"), "no card behind the line: " + tile.group(1));
	}
}
