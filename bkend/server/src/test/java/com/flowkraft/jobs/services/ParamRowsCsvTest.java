package com.flowkraft.jobs.services;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

/**
 * The rows of values the API takes ({@code paramRows}, JSON objects), as the CSV the engine reads: the ids the rows
 * name in the order they first appear, every cell quoted, a left-out value empty.
 */
class ParamRowsCsvTest {

	@Test
	void givenRowsThatNameDifferentIds_whenWritten_thenTheHeaderHasEveryIdAndALeftOutValueIsEmpty() {
		Map<String, Object> first = new LinkedHashMap<>();
		first.put("InvoiceNumber", "INV-1");
		first.put("CustomerName", "Smith, \"Jones\" & Co");
		Map<String, Object> second = new LinkedHashMap<>();
		second.put("InvoiceNumber", "INV-2");
		second.put("Quantity", 3);

		assertEquals(String.join("\n",
				"\"InvoiceNumber\",\"CustomerName\",\"Quantity\"",
				"\"INV-1\",\"Smith, \"\"Jones\"\" & Co\",\"\"",
				"\"INV-2\",\"\",\"3\"",
				""), ParamRowsCsv.of(List.of(first, second)));
	}

	@Test
	void givenABackslashAndALineBreak_whenWritten_thenTheyStayInsideTheQuotedCell() {
		Map<String, Object> row = new LinkedHashMap<>();
		row.put("CustomerAddress", "C:\\Clients\n12 rue des Bouchers");

		assertEquals("\"CustomerAddress\"\n\"C:\\Clients\n12 rue des Bouchers\"\n", ParamRowsCsv.of(List.of(row)));
	}
}
