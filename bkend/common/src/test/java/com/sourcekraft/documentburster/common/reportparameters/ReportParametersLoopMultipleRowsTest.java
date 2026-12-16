package com.sourcekraft.documentburster.common.reportparameters;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.stream.Collectors;

import org.junit.jupiter.api.Test;

/**
 * {@code type 'loop-multiple-rows'} at the {@code reportParameters} level ({@link ReportParametersHelper#parseGroovyParametersDsl}):
 * the spec says its values come as rows, one per document, while each parameter keeps its own {@code type}.
 */
class ReportParametersLoopMultipleRowsTest {

	@Test
	void givenTypeLoopMultipleRows_whenParsed_thenTheSpecLoopsAndEachParameterKeepsItsOwnType() throws Exception {
		ReportParametersHelper.Spec spec = ReportParametersHelper.parseGroovyParametersDsl(String.join("\n",
				"reportParameters {",
				"  type 'loop-multiple-rows'",
				"  parameter('InvoiceNumber') {",
				"    type     'string'",
				"    required true",
				"  }",
				"  parameter('UnitPrice') {",
				"    type 'decimal'",
				"  }",
				"}"));

		assertEquals(ReportParametersHelper.LOOP_MULTIPLE_ROWS, spec.type);
		assertTrue(spec.loopsMultipleRows());
		assertEquals(List.of("InvoiceNumber", "UnitPrice"),
				spec.parameters.stream().map(p -> p.id).collect(Collectors.toList()));
		assertEquals(List.of("string", "decimal"),
				spec.parameters.stream().map(p -> p.type).collect(Collectors.toList()));
	}

	@Test
	void givenNoType_whenParsed_thenTheSpecIsOneForm() throws Exception {
		String dsl = "reportParameters {\n  parameter('EmployeeID') {\n    type 'string'\n  }\n}";

		ReportParametersHelper.Spec spec = ReportParametersHelper.parseGroovyParametersDsl(dsl);

		assertNull(spec.type);
		assertFalse(spec.loopsMultipleRows());
		assertEquals("EmployeeID", ReportParametersHelper.parseGroovyParametersDslCode(dsl).get(0).id);
	}

	@Test
	void givenAnUnknownType_whenParsed_thenTheMessageNamesTheOneType() {
		IllegalArgumentException refused = assertThrows(IllegalArgumentException.class,
				() -> ReportParametersHelper.parseGroovyParametersDsl(
						"reportParameters {\n  type 'loop-rows'\n  parameter('a') { type 'string' }\n}"));

		assertTrue(refused.getMessage().contains("'loop-rows'") && refused.getMessage().contains("'loop-multiple-rows'"),
				refused.getMessage());
	}
}
