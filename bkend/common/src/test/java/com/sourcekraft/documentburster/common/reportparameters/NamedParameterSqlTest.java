package com.sourcekraft.documentburster.common.reportparameters;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

/**
 * The SQL a data script's {@code query(sql)} takes ({@link NamedParameterSql}): {@code :name} where
 * a value goes, every value sent as a {@code ?}, and a filter with no value switching its line off.
 */
class NamedParameterSqlTest {

	@Test
	void givenNamedValues_whenBound_thenEachIsAPlaceholderInTheOrderWritten() {
		NamedParameterSql.Bound bound = NamedParameterSql.bind("SELECT *\nFROM t\nWHERE d BETWEEN :to AND :from",
				Map.of("from", "2024-01-01", "to", "2024-12-31"), Map.of());

		assertEquals("SELECT *\nFROM t\nWHERE d BETWEEN ? AND ?", bound.sql());
		assertEquals(List.of("2024-12-31", "2024-01-01"), bound.values());
	}

	@Test
	void givenColonsThatAreNoParameter_whenNamesAreRead_thenOnlyTheParametersAreFound() {
		String sql = "SELECT d::date, ':quoted' AS a, \":ident\" AS b, arr[1:n], arr[:m] -- :commented\n"
				+ "FROM t /* :blocked */ WHERE x = :real AND y = :real";

		assertEquals(List.of("real"), NamedParameterSql.names(sql));
	}

	@Test
	void givenAList_whenBound_thenEachItemIsAPlaceholderOfItsOwn() {
		NamedParameterSql.Bound bound = NamedParameterSql.bind("SELECT *\nFROM t\nWHERE y = :b AND id IN (:ids)",
				Map.of("b", "x", "ids", "3, 4"), Map.of());

		assertEquals("SELECT *\nFROM t\nWHERE y = ? AND id IN (?, ?)", bound.sql());
		assertEquals(List.of("x", 3L, 4L), bound.values());
	}

	@Test
	void givenATypedList_whenBound_thenEveryItemIsTyped() {
		NamedParameterSql.Bound bound = NamedParameterSql.bind("WHERE d IN (:days)",
				Map.of("days", List.of("2026-01-05", "2026-01-31")), Map.of("days", "date"));

		assertEquals(List.of(LocalDate.of(2026, 1, 5), LocalDate.of(2026, 1, 31)), bound.values());
	}

	@Test
	void givenAFilterWithNoValue_whenBound_thenItsLineIsOffAndSendsNothing() {
		Map<String, Object> values = new HashMap<>();
		values.put("from", null);
		values.put("regions", "*");
		NamedParameterSql.Bound bound = NamedParameterSql.bind(
				"SELECT *\nFROM t\nWHERE d >= :from\n  AND region IN (:regions)\nLIMIT :n", values, Map.of());

		assertEquals("SELECT *\nFROM t\nWHERE 1=1\n  AND 1=1", bound.sql());
		assertEquals(List.of(), bound.values());
	}

	@Test
	void givenABuiltinWithNoValue_whenBound_thenItsLineStaysAndMatchesNoRow() {
		NamedParameterSql.Bound bound = NamedParameterSql.bind("WHERE email = :dp_user_email\nAND g IN (:dp_user_groups)",
				Map.of("dp_user_email", "", "dp_user_groups", "*"), Map.of());

		assertEquals("WHERE email = ?\nAND g IN (?)", bound.sql());
		assertEquals(List.of("", "*"), bound.values());
	}

	@Test
	void givenAFilterWithNoValueInsideAColumn_whenBound_thenItIsRefusedInTheAuthorsWords() {
		SqlParameterLines.FilterLineException refused = assertThrows(SqlParameterLines.FilterLineException.class,
				() -> NamedParameterSql.bind("SELECT sum(CASE WHEN stage = :stage THEN 1 ELSE 0 END) AS here,\n"
						+ "COUNT(*) AS everyone\nFROM t", Map.of(), Map.of()));

		assertEquals(List.of("stage"), refused.filters());
		assertTrue(refused.getMessage().contains("stage = :stage"), refused.getMessage());
	}

	@Test
	void givenAListWhereOneValueIsWritten_whenBound_thenItIsRefused() {
		IllegalArgumentException refused = assertThrows(IllegalArgumentException.class,
				() -> NamedParameterSql.bind("WHERE region = :regions", Map.of("regions", List.of("EU", "US")), Map.of()));

		assertTrue(refused.getMessage().contains("IN (:regions)"), refused.getMessage());
	}

	@Test
	void givenEveryLineOff_whenBound_thenThereIsNothingToAsk() {
		assertEquals("", NamedParameterSql.bind("LIMIT :n", Map.of(), Map.of()).sql());
	}

	@Test
	void givenNoName_whenBound_thenTheSqlIsSentAsWritten() {
		NamedParameterSql.Bound bound = NamedParameterSql.bind("SELECT ':x' AS a", Map.of(), Map.of());

		assertEquals("SELECT ':x' AS a", bound.sql());
		assertEquals(List.of(), bound.values());
	}
}
