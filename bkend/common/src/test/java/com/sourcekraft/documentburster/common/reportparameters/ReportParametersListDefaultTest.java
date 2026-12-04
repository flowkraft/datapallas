package com.sourcekraft.documentburster.common.reportparameters;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

/**
 * The parameters DSL as the report reads it: one {@code parameter('id') { }} block per parameter,
 * one keyword per setting, types as words.
 *
 * <p>A multi-select's value is a comma-separated string. A list written as its default must reach the
 * filter bar as that string - not as the list's own text, which a report script reads as a value
 * (file 9, DD02: {@code channel=[]} matched no row and every chart came back empty).
 */
class ReportParametersListDefaultTest {

	private static List<ReportParameter> parse(String dsl) throws Exception {
		return ReportParametersHelper.parseGroovyParametersDslCode(dsl);
	}

	private static String defaultOf(String declaration) throws Exception {
		return parse("reportParameters {\n  parameter('p') {\n    type 'string'\n    label 'P'\n" + declaration
				+ "  }\n}\n").get(0).defaultValue;
	}

	@Test
	void anEmptyListIsNoValue() throws Exception {
		assertEquals("", defaultOf("    defaultValue([])\n"));
	}

	@Test
	void aListIsItsValuesSeparatedByCommas() throws Exception {
		assertEquals("web,sales_rep", defaultOf("    defaultValue(['web', 'sales_rep'])\n"));
	}

	@Test
	void aPlainDefaultIsUnchangedAndNoDefaultStaysNone() throws Exception {
		assertEquals("2025-01-01", defaultOf("    defaultValue '2025-01-01'\n"));
		assertNull(defaultOf(""));
	}

	@Test
	void everyKeywordIsReadAsWrittenAndABareNameIsAnotherParameter() throws Exception {

		// given two dates, the second bounded by the first, a number and two kinds of choices
		String dsl = String.join("\n",
				"reportParameters {",
				"  parameter('startDate') {",
				"    type 'date'",
				"    label 'Start date'",
				"    defaultValue LocalDate.of(2024, 1, 1)",
				"    required false",
				"    min '2020-01-01'",
				"    max endDate",
				"    control 'date'",
				"    format 'yyyy-MM-dd'",
				"  }",
				"  parameter('endDate') {",
				"    type 'date'",
				"    defaultValue '{dataToday:minus 1 days}'",
				"    min startDate",
				"  }",
				"  parameter('topN') {",
				"    type 'integer'",
				"    required true",
				"    min 1",
				"    max 50",
				"    control 'select'",
				"    choices {",
				"      choice 5",
				"      choice 10, 'Ten'",
				"    }",
				"  }",
				"  parameter('country') {",
				"    type 'string'",
				"    maxLength 40",
				"    pattern '[A-Za-z ]+'",
				"    control 'multiselect'",
				"    choices 'SELECT name AS value, name AS label FROM countries'",
				"    searchable true",
				"  }",
				"}");

		// when it is parsed (no import line: java.time is there)
		List<ReportParameter> parameters = parse(dsl);

		// then each keyword sits under its own name, the type and the control as words
		ReportParameter start = parameters.get(0);
		assertEquals("startDate", start.id);
		assertEquals("date", start.type);
		assertEquals("Start date", start.label);
		assertEquals(LocalDate.of(2024, 1, 1).toString(), start.defaultValue);
		assertEquals(Boolean.FALSE, start.required);
		assertEquals("2020-01-01", start.min);
		assertEquals("endDate", assertInstanceOf(ParamRef.class, start.max).name);
		assertEquals("date", start.control);
		assertEquals("yyyy-MM-dd", start.format);

		// and a built-in variable stays the text it was written as, resolved later
		ReportParameter end = parameters.get(1);
		assertEquals("{dataToday:minus 1 days}", end.defaultValue);
		assertEquals("startDate", assertInstanceOf(ParamRef.class, end.min).name);
		assertNull(end.required);

		ReportParameter topN = parameters.get(2);
		assertEquals("integer", topN.type);
		assertEquals(Boolean.TRUE, topN.required);
		assertEquals(1, topN.min);
		assertEquals(50, topN.max);
		assertEquals(List.of(Map.of("value", 5, "label", "5"), Map.of("value", 10, "label", "Ten")),
				topN.choices);

		ReportParameter country = parameters.get(3);
		assertEquals(40, country.maxLength);
		assertEquals("[A-Za-z ]+", country.pattern);
		assertEquals("multiselect", country.control);
		assertEquals("SELECT name AS value, name AS label FROM countries", country.choices);
		assertEquals(Boolean.TRUE, country.searchable);
	}

	@Test
	void theNamedArgumentFormIsNotTheDsl() {

		// given the old map form
		String old = "reportParameters {\n  parameter(id: 'p', type: 'string') { }\n}\n";

		// when it is parsed, then it is refused: there is no parameter(Map, Closure)
		assertThrows(Exception.class, () -> parse(old));
	}
}
