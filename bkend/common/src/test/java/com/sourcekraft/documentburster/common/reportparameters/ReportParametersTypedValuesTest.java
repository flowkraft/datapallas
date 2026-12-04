package com.sourcekraft.documentburster.common.reportparameters;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

/**
 * A data script's {@code params} ({@link ReportParametersHelper#typedValues}): the request's values,
 * which arrive as text, typed as the report declares its parameters.
 */
class ReportParametersTypedValuesTest {

	@Test
	void givenDeclaredTypes_whenTyped_thenEachValueIsItsType() {
		Map<String, Object> params = ReportParametersHelper.typedValues(
				List.of(declared("from", "date", null), declared("n", "integer", null), declared("min", "decimal", null),
						declared("region", null, null)),
				Map.of("from", "2026-01-31", "n", "12", "min", "31999.99", "region", "EU"));

		assertEquals(LocalDate.of(2026, 1, 31), params.get("from"));
		assertEquals(12L, params.get("n"));
		assertEquals(new BigDecimal("31999.99"), params.get("min"));
		assertEquals("EU", params.get("region"));
	}

	@Test
	void givenAMultiselect_whenTyped_thenItIsAListOfTypedItems() {
		Map<String, Object> params = ReportParametersHelper.typedValues(List.of(declared("ids", "integer", "multiselect")),
				Map.of("ids", "3, 4"));

		assertEquals(List.of(3L, 4L), params.get("ids"));
	}

	@Test
	void givenNoValue_whenTyped_thenItIsNull() {
		Map<String, Object> params = ReportParametersHelper.typedValues(
				List.of(declared("from", "date", null), declared("ids", null, "multiselect"),
						declared("all", null, "multiselect"), declared("left", null, null)),
				Map.of("from", "", "ids", List.of(), "all", "*"));

		assertTrue(params.containsKey("left"));
		assertNull(params.get("from"));
		assertNull(params.get("ids"));
		assertNull(params.get("all"));
		assertNull(params.get("left"));
	}

	@Test
	void givenAValueTheTypeRefuses_whenTyped_thenTheMessageNamesTheParameterAndTheForm() {
		IllegalArgumentException refused = assertThrows(IllegalArgumentException.class,
				() -> ReportParametersHelper.typedValues(List.of(declared("to", "date", null)), Map.of("to", "31/01/2026")));

		assertTrue(refused.getMessage().contains("'to'") && refused.getMessage().contains("yyyy-MM-dd"),
				refused.getMessage());
	}

	@Test
	void givenAValueNobodyDeclared_whenTyped_thenItIsNoParam() {
		assertEquals(Map.of(), ReportParametersHelper.typedValues(List.of(), Map.of("x", "1")));
	}

	private static ReportParameter declared(String id, String type, String control) {
		ReportParameter parameter = new ReportParameter();
		parameter.id = id;
		parameter.type = type;
		parameter.control = control;
		return parameter;
	}
}
