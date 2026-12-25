package com.flowkraft.cubes;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.time.LocalDate;

import org.junit.jupiter.api.Test;

/**
 * The shipped DuckDB holds both demos, each with its own day. A dashboard is read against its own
 * rows' day, so it asks for {@code dash_demo.as_of} first (file 9, DD02: its end date came out as
 * the cubes' day, a week after its data ends).
 *
 * <p>Data of somebody's own carries no marker, and the filters of its dashboards start from today all
 * the same: "last 30 days" was offered there and every widget failed.
 */
class CubeDataTodayMarkersTest {

	@Test
	void aDashboardAsksItsOwnMarkerFirstAndTheCubesAskTheirs() {
		assertEquals("SELECT data_today, shift_days FROM dash_demo.as_of",
				CubeDataToday.DASHBOARDS_FIRST.get(0));
		assertEquals("SELECT data_today, shift_days FROM cube_demo.demo_info",
				CubeDataToday.DASHBOARDS_FIRST.get(1));
		assertEquals("SELECT data_today, shift_days FROM cube_demo.demo_info", CubeDataToday.MARKERS.get(0));
	}

	private static LocalDate todayOn(String... data) throws Exception {
		try (Connection connection = DriverManager.getConnection("jdbc:sqlite::memory:")) {
			try (Statement statement = connection.createStatement()) {
				statement.execute("ATTACH DATABASE ':memory:' AS dash_demo");
				for (String sql : data)
					statement.execute(sql);
			}
			return CubeDataToday.of(connection, "own", CubeDataToday.DASHBOARDS_FIRST);
		}
	}

	private static final String MARKER = "CREATE TABLE dash_demo.as_of (data_today TEXT, shift_days INTEGER)";

	@Test
	void theDemoDataSaysItsDayAndAnyOtherDataIsReadToday() throws Exception {
		assertEquals(LocalDate.of(2026, 10, 3),
				todayOn(MARKER, "INSERT INTO dash_demo.as_of VALUES ('2026-09-30', 3)"));
		LocalDate before = LocalDate.now();
		LocalDate said = todayOn("CREATE TABLE orders (order_date TEXT)");
		assertEquals(true, !said.isBefore(before) && !said.isAfter(LocalDate.now()), "own data: " + said);
	}

	@Test
	void aMarkerThatSaysNoDayIsRefusedAndNeverReplacedByTheClock() {
		assertThrows(IllegalArgumentException.class, () -> todayOn(MARKER));
		assertThrows(IllegalArgumentException.class,
				() -> todayOn(MARKER, "INSERT INTO dash_demo.as_of VALUES ('soon', 0)"));
	}
}
