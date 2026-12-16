package com.sourcekraft.documentburster.engine.reporting;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.io.File;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import org.junit.After;
import org.junit.Before;
import org.junit.Test;

import com.sourcekraft.documentburster.common.reportparameters.ReportParameter;

/**
 * The rows of a {@code loop-multiple-rows} report ({@code --param-rows}, {@link ScriptedReporter#readParamRows}): a CSV
 * whose header is the parameters' ids, each row typed as declared, the way {@code params} is.
 */
public class ScriptedReporterParamRowsTest {

	private static final List<ReportParameter> DECLARED = List.of(declared("InvoiceNumber", "string"),
			declared("InvoiceDate", "date"), declared("CustomerName", "string"), declared("Quantity", "decimal"),
			declared("UnitPrice", "decimal"));

	private Path csv;

	@Before
	public void makeFile() throws Exception {
		csv = Files.createTempFile("param-rows", ".csv");
	}

	@After
	public void removeFile() throws Exception {
		Files.deleteIfExists(csv);
	}

	@Test
	public void givenRows_whenRead_thenEachRowIsTypedAsDeclared() throws Exception {
		List<Map<String, Object>> rows = read(String.join("\n",
				"InvoiceNumber,InvoiceDate,CustomerName,Quantity,UnitPrice",
				"INV-001,2026-12-01,\"Smith, Jones & Co\",7.5,120.00",
				"",
				"INV-002,2026-12-02,Alfreds Futterkiste,1,1200",
				""));

		assertEquals(2, rows.size());
		assertEquals("INV-001", rows.get(0).get("InvoiceNumber"));
		assertEquals(LocalDate.of(2026, 12, 1), rows.get(0).get("InvoiceDate"));
		assertEquals("Smith, Jones & Co", rows.get(0).get("CustomerName"));
		assertEquals(new BigDecimal("7.5"), rows.get(0).get("Quantity"));
		assertEquals("INV-002", rows.get(1).get("InvoiceNumber"));
		assertEquals(new BigDecimal("1200"), rows.get(1).get("UnitPrice"));
	}

	@Test
	public void givenABomAndALeftOutColumn_whenRead_thenTheBomIsNoPartOfTheIdAndTheValueIsNull() throws Exception {
		List<Map<String, Object>> rows = read("\uFEFFInvoiceNumber,UnitPrice\nINV-003,99.90\n");

		assertEquals("INV-003", rows.get(0).get("InvoiceNumber"));
		assertTrue(rows.get(0).containsKey("CustomerName"));
		assertNull(rows.get(0).get("CustomerName"));
	}

	@Test
	public void givenABackslashAndADoubledQuote_whenRead_thenBothAreKeptAsTyped() throws Exception {
		List<Map<String, Object>> rows = read("InvoiceNumber,CustomerName\nINV-007,\"C:\\Clients\\Bon app' \"\"Paris\"\"\"\n");

		assertEquals("C:\\Clients\\Bon app' \"Paris\"", rows.get(0).get("CustomerName"));
	}

	@Test
	public void givenAHeaderThatNamesNoParameter_whenRead_thenTheMessageNamesItAndTheParameters() throws Exception {
		try {
			read("InvoiceNumber,Total\nINV-004,10\n");
			fail("a column that is no parameter is refused");
		} catch (IllegalArgumentException refused) {
			assertTrue(refused.getMessage(),
					refused.getMessage().contains("'Total'") && refused.getMessage().contains("InvoiceNumber"));
		}
	}

	@Test
	public void givenAValueTheTypeRefuses_whenRead_thenTheMessageNamesTheLine() throws Exception {
		try {
			read("InvoiceNumber,InvoiceDate\nINV-005,2026-12-05\nINV-006,05/12/2026\n");
			fail("a date that does not read as a date is refused");
		} catch (IllegalArgumentException refused) {
			assertTrue(refused.getMessage(),
					refused.getMessage().contains("line 3") && refused.getMessage().contains("'InvoiceDate'"));
		}
	}

	private List<Map<String, Object>> read(String text) throws Exception {
		Files.writeString(csv, text, StandardCharsets.UTF_8);
		return ScriptedReporter.readParamRows(new File(csv.toString()), DECLARED);
	}

	private static ReportParameter declared(String id, String type) {
		ReportParameter parameter = new ReportParameter();
		parameter.id = id;
		parameter.type = type;
		return parameter;
	}
}
