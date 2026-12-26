package com.flowkraft.reporting.services;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.converter.json.Jackson2ObjectMapperBuilder;

import com.fasterxml.jackson.databind.SerializationFeature;
import com.flowkraft.cubes.CubeDataToday;
import com.flowkraft.queries.WidgetHtml;
import com.flowkraft.queries.WidgetTimer;
import com.sourcekraft.documentburster.common.db.ReportDataResult;

/**
 * The published widget that draws itself with its own HTML: its rows come with that HTML, filled with them and with the filters. The HTML is a
 * file beside the settings of its dashboard, and only the widget it belongs to gets it.
 */
class ReportingServiceWidgetHtmlTest {

	private static final String SPEC = """
			reportParameters {
			  parameter('from') {
			    type 'date'
			    label 'From'
			    defaultValue '{dataToday:startOf year}'
			    required true
			  }
			  parameter('least') {
			    type 'decimal'
			    label 'At least'
			  }
			  parameter('status') {
			    type 'string'
			    label 'Status'
			    control 'multiselect'
			  }
			}
			""";

	@TempDir
	Path reports;

	private Path settings;
	private ReportingService service;

	@BeforeEach
	void aDashboardWithSuchAWidget() throws Exception {
		settings = Files.createDirectories(reports.resolve("orders")).resolve("settings.xml");
		Files.writeString(settings.resolveSibling("orders-report-parameters-spec.groovy"), SPEC);
		Files.writeString(settings.resolveSibling("reporting.xml"), "<conncode>db-orders</conncode>");
		service = new ReportingService();
		service.widgetHtml = new WidgetHtml(Jackson2ObjectMapperBuilder.json().featuresToDisable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS).build(),
				new WidgetTimer(60));
		service.useDataToday(new CubeDataToday() {
			@Override
			public LocalDate ofDashboards(String connectionId) {
				return LocalDate.of(2026, 9, 30);
			}
		});
	}

	private ReportDataResult answer(String html, String componentId, Map<String, String> parameters) throws Exception {
		Files.writeString(settings.resolveSibling("orders-html_w1-widget.html"), html);
		ReportDataResult result = new ReportDataResult();
		result.data = new ArrayList<>(List.of(new LinkedHashMap<>(Map.of("customer", "Tom & Jerry"))));
		result.reportColumnNames = new ArrayList<>(List.of("customer"));
		result.totalRows = 1;
		service.fillHtml(settings, componentId, parameters, result);
		return result;
	}

	@Test
	void itsRowsComeWithTheHtmlFilledWithThemAndWithTheFilters() throws Exception {
		String html = "<#list rows as r><b>${r.customer}</b></#list> from ${params.from}<#if params.least??>, at least ${params.least + 1}</#if>";

		ReportDataResult set = answer(html, "html_w1", Map.of("componentId", "html_w1", "from", "2025-02-03", "least", "9.5", "status", "open,paid"));
		assertEquals("<b>Tom &amp; Jerry</b> from 2025-02-03, at least 10.5", set.renderedHtml);
		assertEquals("{from=2025-02-03, least=9.5, status=[open, paid]}", set.params.toString(), "the scripts in it get each with its type");
		assertEquals("[{customer=Tom & Jerry}]", set.data.toString());

		ReportDataResult empty = answer(html, "html_w1", Map.of("componentId", "html_w1", "from", "", "least", ""));
		assertEquals("<b>Tom &amp; Jerry</b> from 2026-01-01", empty.renderedHtml, "a required filter without a value is its default, as for the rows");
	}

	@Test
	void aTimeIsWrittenAsInTheCanvas() throws Exception {
		Files.writeString(settings.resolveSibling("orders-html_w1-widget.html"), "${rows[0].opened?string['d MMM yyyy, HH:mm']}");
		ReportDataResult result = new ReportDataResult();
		// As a report's script hands them over: java.sql.Timestamp in words, a day, and texts that only look like one.
		Map<String, Object> row = new LinkedHashMap<>();
		row.put("opened", "2026-09-24 00:04:57.0");
		row.put("closed", "2026-09-27 18:40:51.123456");
		row.put("day", "2026-09-24");
		row.put("note", "2026-09-24 00:04:57.0 or later");
		row.put("total", 7);
		row.put("nobody", null);
		result.data = new ArrayList<>(List.of(new LinkedHashMap<>(row)));
		result.reportColumnNames = new ArrayList<>(row.keySet());
		service.fillHtml(settings, "html_w1", Map.of(), result);
		assertEquals("24 Sep 2026, 00:04", result.renderedHtml);
		assertEquals("[{opened=2026-09-24T00:04:57.000+00:00, closed=2026-09-27T18:40:51.123+00:00, day=2026-09-24, note=2026-09-24 00:04:57.0 or later, total=7, nobody=null}]",
				result.data.toString());
	}

	@Test
	void aMistakeInItIsSaidInPlaceOfTheRows() throws Exception {
		ReportDataResult wrong = answer("<p>\n${params.fron}", "html_w1", Map.of("from", "2025-02-03"));
		assertEquals("[{ERROR_MESSAGE=The HTML of this widget does not work. Line 2: The dashboard has no filter \"fron\". It has: from, least, status.}]",
				wrong.data.toString());
		assertEquals(List.of("ERROR_MESSAGE"), wrong.reportColumnNames);
		assertNull(wrong.renderedHtml);
	}

	@Test
	void withoutRowsThereIsNothingToFillAndNoMistake() throws Exception {
		Files.writeString(settings.resolveSibling("orders-html_w1-widget.html"), "${rows[0].customer}");
		ReportDataResult none = new ReportDataResult();
		none.data = new ArrayList<>();
		none.reportColumnNames = new ArrayList<>(List.of("customer"));
		service.fillHtml(settings, "html_w1", Map.of(), none);
		assertEquals("[]", none.data.toString());
		assertNull(none.renderedHtml);
	}

	@Test
	void whatWentWrongWithTheRowsIsSaidFirst() throws Exception {
		Files.writeString(settings.resolveSibling("orders-html_w1-widget.html"), "${rows[0].customer}");
		ReportDataResult failed = new ReportDataResult();
		failed.data = new ArrayList<>(List.of(new LinkedHashMap<>(Map.of("ERROR_MESSAGE", "no such table: Orders"))));
		failed.reportColumnNames = new ArrayList<>(List.of("ERROR_MESSAGE"));
		service.fillHtml(settings, "html_w1", Map.of(), failed);
		assertEquals("[{ERROR_MESSAGE=no such table: Orders}]", failed.data.toString());
		assertNull(failed.renderedHtml);
	}

	/** Another widget of the dashboard, and names that are a path to the file of this one or to another dashboard's. */
	@ParameterizedTest
	@ValueSource(strings = { "table_w2", "", "../orders/orders-html_w1", "x/../orders-html_w1", "html_w1-widget.html", "html_w1 " })
	void noOtherNameGetsIt(String componentId) throws Exception {
		Files.createDirectories(settings.resolveSibling("orders-x"));
		Files.createDirectories(settings.resolveSibling("orders-.."));
		ReportDataResult other = answer("mine", componentId, Map.of());
		assertNull(other.renderedHtml);
		assertNull(other.params);
		assertEquals("[{customer=Tom & Jerry}]", other.data.toString());
	}
}
