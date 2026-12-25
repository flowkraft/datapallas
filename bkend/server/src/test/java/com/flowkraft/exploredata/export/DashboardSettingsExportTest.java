package com.flowkraft.exploredata.export;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

/**
 * What the canvas's dashboard settings put into the published template (#22): how often it refreshes, how its numbers
 * and dates are written and its colours stand on its root, where the web components read them, and every other
 * dashboard is written exactly as before.
 */
class DashboardSettingsExportTest {

	private static String templateWith(Map<String, Object> settings) throws Exception {
		return DashboardFileGenerator.generate(List.of(), List.of(), "e2e-settings", "http://localhost:9090/api",
				"conn", settings).templateHtml();
	}

	@Test
	void a_dashboard_set_to_refresh_says_how_often_on_its_root() throws Exception {
		assertTrue(templateWith(Map.of("autoRefreshMinutes", 5))
				.contains("<div class=\"rb-dashboard-root\" data-auto-refresh=\"5\">"));
	}

	@Test
	void a_dashboard_with_no_setting_is_written_as_before() throws Exception {
		String before = DashboardFileGenerator.generate(List.of(), List.of(), "e2e-settings", "http://localhost:9090/api",
				"conn").templateHtml();
		assertTrue(before.contains("<div class=\"rb-dashboard-root\">"));
		assertTrue(before.equals(templateWith(Map.of())), "no settings: the same bytes");
	}

	@Test
	void anything_but_a_whole_number_from_one_up_is_never() throws Exception {
		Map<String, Object> withNull = new HashMap<>();
		withNull.put("autoRefreshMinutes", null);
		for (Map<String, Object> settings : List.of(Map.<String, Object>of("autoRefreshMinutes", 0),
				Map.<String, Object>of("autoRefreshMinutes", 1.5), Map.<String, Object>of("autoRefreshMinutes", "5"),
				Map.<String, Object>of("autoRefreshMinutes", -3), withNull)) {
			assertFalse(templateWith(settings).contains("data-auto-refresh"), String.valueOf(settings));
		}
	}

	@Test
	void a_dashboard_palette_is_named_on_its_root_and_only_a_known_one() throws Exception {
		assertTrue(templateWith(Map.of("palette", "warm")).contains("<div class=\"rb-dashboard-root\" data-palette=\"warm\">"));
		assertTrue(templateWith(Map.of("autoRefreshMinutes", 5, "palette", "cool"))
				.contains("<div class=\"rb-dashboard-root\" data-auto-refresh=\"5\" data-palette=\"cool\">"));
		for (Object palette : List.of("default", "neon", "\"><script>", 3)) {
			assertFalse(templateWith(Map.of("palette", palette)).contains("data-palette"), String.valueOf(palette));
		}
	}

	@Test
	void what_is_said_once_for_all_numbers_and_dates_is_on_its_root() throws Exception {
		Map<String, Object> said = new HashMap<>(Map.of("currency", "EUR", "decimals", 0, "compact", true, "locale", "de-DE"));
		assertTrue(templateWith(said).contains("<div class=\"rb-dashboard-root\" data-currency=\"EUR\" data-decimals=\"0\""
				+ " data-compact=\"true\" data-locale=\"de-DE\">"));
		for (Map<String, Object> unread : List.of(Map.<String, Object>of("currency", "euros"), Map.<String, Object>of("currency", "\">x"),
				Map.<String, Object>of("decimals", 1.5), Map.<String, Object>of("decimals", 11), Map.<String, Object>of("decimals", -1),
				Map.<String, Object>of("compact", false), Map.<String, Object>of("compact", "true"),
				Map.<String, Object>of("locale", "\"><script>"), Map.<String, Object>of("locale", ""))) {
			assertTrue(templateWith(unread).contains("<div class=\"rb-dashboard-root\">"), String.valueOf(unread));
		}
	}

	@Test
	void on_paper_the_page_is_white_and_no_tile_is_cut_in_two() throws Exception {
		String template = templateWith(Map.of());
		assertTrue(template.contains("@media print {"));
		assertTrue(template.contains(".rb-dashboard-root .grid-item { break-inside: avoid; box-shadow: none; }"));
	}
}
