package com.sourcekraft.documentburster.engine.reporting;

import static org.junit.Assert.assertEquals;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;

import org.apache.commons.lang3.StringUtils;
import org.junit.Test;

import com.sourcekraft.documentburster.common.settings.Settings;
import com.sourcekraft.documentburster.common.settings.model.ReportSettings;
import com.sourcekraft.documentburster.common.settings.model.ReportingSettings;
import com.sourcekraft.documentburster.context.BurstingContext;
import com.sourcekraft.documentburster.variables.Variables;

/**
 * The ID column of a script report ({@code scriptoptions.idcolumn}): each row's burst token. It is optional: Not Used
 * (the default) numbers the rows 1, 2, 3, and whatever else is set never stops the run, a column it cannot find gives
 * the row number. First Column, Last Column and a 0-based column number work as for the other data sources.
 */
public class ScriptedReporterIdColumnTest {

	private static final List<LinkedHashMap<String, Object>> ROWS = Arrays.asList(
			row("INV-001", "Alfreds Futterkiste", "alfreds@example.com"),
			row("INV-002", "Ana Trujillo", "ana@example.com"),
			row("INV-003", "Antonio Moreno", "antonio@example.com"));

	@Test
	public void givenNotUsed_whenParsed_thenTheRowsAreNumberedFrom1() throws Exception {
		assertEquals(Arrays.asList("1", "2", "3"), tokens("notused").burstTokens);
	}

	@Test
	public void givenNoIdColumn_whenParsed_thenTheRowsAreNumberedFrom1() throws Exception {
		assertEquals(Arrays.asList("1", "2", "3"), tokens("").burstTokens);
	}

	@Test
	public void givenFirstColumn_whenParsed_thenEachTokenIsTheFirstValue() throws Exception {
		assertEquals(Arrays.asList("INV-001", "INV-002", "INV-003"), tokens("firstcolumn").burstTokens);
	}

	@Test
	public void givenLastColumn_whenParsed_thenEachTokenIsTheLastValue() throws Exception {
		assertEquals(Arrays.asList("alfreds@example.com", "ana@example.com", "antonio@example.com"),
				tokens("lastcolumn").burstTokens);
	}

	@Test
	public void givenAColumnNumber_whenParsed_thenItCountsFrom0() throws Exception {
		assertEquals(Arrays.asList("Alfreds Futterkiste", "Ana Trujillo", "Antonio Moreno"),
				tokens("1").burstTokens);
	}

	@Test
	public void givenAColumnName_whenParsed_thenEachTokenIsItsValueInAnyCase() throws Exception {
		assertEquals(Arrays.asList("INV-001", "INV-002", "INV-003"), tokens("invoicenumber").burstTokens);
	}

	@Test
	public void givenAColumnTheRowsDoNotHave_whenParsed_thenTheRowsAreNumberedFrom1() throws Exception {
		assertEquals(Arrays.asList("1", "2", "3"), tokens("OrderID").burstTokens);
	}

	@Test
	public void givenAColumnNumberPastTheLastColumn_whenParsed_thenTheRowsAreNumberedFrom1() throws Exception {
		assertEquals(Arrays.asList("1", "2", "3"), tokens("9").burstTokens);
	}

	@Test
	public void givenFirstColumn_whenParsed_thenEachTokenKeepsItsOwnRowValues() throws Exception {
		BurstingContext ctx = tokens("firstcolumn");

		assertEquals("Ana Trujillo", ctx.variables.getUserVariables("INV-002").get("CustomerName"));
		assertEquals("antonio@example.com", ctx.variables.getUserVariables("INV-003").get("CustomerEmail"));
	}

	/** The context after a script handed over {@link #ROWS} and the run parsed them with this ID column. */
	private static BurstingContext tokens(String idColumn) throws Exception {
		ScriptedReporter reporter = new ScriptedReporter(StringUtils.EMPTY) {
			{
				ctx = new BurstingContext();
				ctx.settings = new Settings("src/main/external-resources/template/config/burst/settings.xml");
				ctx.settings.reportingSettings = new ReportingSettings();
				ctx.settings.reportingSettings.report = new ReportSettings();
				ctx.settings.reportingSettings.report.datasource = new ReportSettings.DataSource();
				ctx.settings.reportingSettings.report.datasource.scriptoptions = new ReportSettings.DataSource.ScriptOptions();
				ctx.settings.reportingSettings.report.datasource.scriptoptions.idcolumn = idColumn;
				ctx.variables = new Variables("invoices", "en", "US", 20);
				ctx.burstTokens = new ArrayList<>();
				ctx.reportData = new ArrayList<>(ROWS);
			}
		};
		reporter.parseBurstingMetaData();
		return reporter.getCtx();
	}

	private static LinkedHashMap<String, Object> row(String invoiceNumber, String customerName, String customerEmail) {
		LinkedHashMap<String, Object> row = new LinkedHashMap<>();
		row.put("InvoiceNumber", invoiceNumber);
		row.put("CustomerName", customerName);
		row.put("CustomerEmail", customerEmail);
		return row;
	}
}
