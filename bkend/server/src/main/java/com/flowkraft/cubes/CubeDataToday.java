package com.flowkraft.cubes;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Objects;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import com.flowkraft.queries.ConnectionFactory;
import com.sourcekraft.documentburster.common.db.DatabaseConnectionManager;

/**
 * The data's today, read from the data (R7).
 *
 * <p>The demo data is seeded to the day it is installed, and the day it was seeded to is in the data
 * itself: {@code cube_demo.demo_info} holds {@code data_today}, the day the rows were generated
 * around, and {@code shift_days}, how far every date in them was then moved so that the newest data
 * lands near the day the demo was installed (Phase 1b, A3). The day the data on the connection now
 * calls today is therefore {@code data_today + shift_days} — which is what {@code seeded_on} holds,
 * and the invariant {@code CubeDemoDateShiftTest} asserts. This class reads that one row, and
 * {@link CubeDates} turns the samples' {@code {dataToday:…}} into days with it.
 *
 * <p>On the frozen demo data the shift is zero and the two days are one, which is why the checks'
 * numbers can be pinned; on an installation seeded later they are months apart, and a quarter
 * written against {@code data_today} alone would be a quarter with nothing in it.
 *
 * <p><b>Data that is somebody's own has no such row, and its today is today.</b> A dashboard's "last
 * 30 days" on a company's own database are the last 30 days, so there the day comes from this machine's
 * clock. Only the demo data ever carries the row, and there it always decides: read from the clock, its
 * numbers would be right on the day it was installed and drift away from the checks afterwards, a day
 * at a time. So a row that is there and cannot be read is refused, and so is a connection that does not
 * answer: nobody is given the clock's day because a question failed.
 *
 * <p><b>ANSI SQL only.</b> {@code SELECT data_today, shift_days FROM <marker>} is the whole
 * statement, and it reads the same on all nine databases.
 */
@Component
public class CubeDataToday {

	private static final Logger log = LoggerFactory.getLogger(CubeDataToday.class);

	/**
	 * The one row, on whichever database the connection is, looked for in each demo's marker table
	 * in turn: the cubes' {@code cube_demo.demo_info} first, then the dashboards'
	 * {@code dash_demo.as_of}, which holds the same two columns (A-data, Decision 4). A connection
	 * carries one of them, or neither when its data is not a demo's, so the first that reads is the
	 * answer.
	 */
	static final List<String> MARKERS = Collections.unmodifiableList(Arrays.asList(
			"SELECT data_today, shift_days FROM cube_demo.demo_info",
			"SELECT data_today, shift_days FROM dash_demo.as_of"));

	/**
	 * The same two markers, the dashboards' first. A connection that holds both demos (the shipped
	 * DuckDB does) has two days, each the day of its own rows, and a dashboard is read against the
	 * rows it shows - not against the cubes', which were seeded on another day.
	 */
	static final List<String> DASHBOARDS_FIRST = Collections.unmodifiableList(Arrays.asList(
			MARKERS.get(1), MARKERS.get(0)));

	/**
	 * The day the data on this connection calls today.
	 *
	 * @throws IllegalArgumentException when the connection does not answer, or its marker table holds
	 *                                 no day — a 400 rather than a 500, because what is wrong is the
	 *                                 data that was asked, not the server
	 */
	public LocalDate of(String connectionId) {
		return of(connectionId, MARKERS);
	}

	/**
	 * The day the data on this connection calls today, for a dashboard: the same row, but when the
	 * connection holds both demos the dashboards' {@code dash_demo.as_of} answers first.
	 */
	public LocalDate ofDashboards(String connectionId) {
		return of(connectionId, DASHBOARDS_FIRST);
	}

	private LocalDate of(String connectionId, List<String> markers) {

		try (DatabaseConnectionManager dbManager = ConnectionFactory.newConnectionManager();
				Connection connection = dbManager.getJdbcConnection(connectionId)) {
			return of(connection, connectionId, markers);
		} catch (IllegalArgumentException refused) {
			throw refused;
		} catch (Exception cannotConnect) {
			throw refuse(connectionId, cannotConnect.getMessage());
		}
	}

	/** The same, on a connection that is open. */
	static LocalDate of(Connection connection, String connectionId, List<String> markers) {

		boolean isEmpty = false;
		for (String marker : markers) {
			try (Statement statement = connection.createStatement(); ResultSet row = statement.executeQuery(marker)) {
				if (row.next())
					return dayOf(connectionId, row.getObject(1), row.getObject(2));
				isEmpty = true;
			} catch (SQLException notThere) {
				// A connection holds one demo's marker table, or none: a table that is not there is the
				// next one's turn.
				log.debug("No marker on connection '{}' ({}): {}", connectionId, marker, notThere.getMessage());
			}
		}
		if (isEmpty)
			throw refuse(connectionId, "the table is there and has no row in it");
		return LocalDate.now();
	}

	private static LocalDate dayOf(String connectionId, Object dataToday, Object shiftDays) {

		LocalDate generated = day(dataToday);
		if (generated == null)
			throw refuse(connectionId, "its data_today is '" + dataToday + "'");

		long shift = shiftDays(connectionId, shiftDays);
		LocalDate today = generated.plusDays(shift);

		log.debug("The data's today on connection '{}' is {} ({} shifted by {} days)", connectionId, today,
				generated, shift);
		return today;
	}

	/**
	 * How far the rows were moved. Missing or empty is no shift — the frozen data — and anything
	 * that is not a whole number of days is refused rather than guessed at.
	 */
	private static long shiftDays(String connectionId, Object value) {

		if (value == null)
			return 0L;
		if (value instanceof Number)
			return ((Number) value).longValue();

		String text = Objects.toString(value, "").trim();
		if (text.isEmpty())
			return 0L;
		try {
			return Long.parseLong(text);
		} catch (NumberFormatException notDays) {
			throw refuse(connectionId, "its shift_days is '" + text + "', which is not a number of days");
		}
	}

	/** The day a driver answered with, whichever of the four forms it chose. */
	private static LocalDate day(Object value) {

		if (value instanceof LocalDate)
			return (LocalDate) value;
		if (value instanceof LocalDateTime)
			return ((LocalDateTime) value).toLocalDate();
		if (value instanceof java.sql.Date)
			return ((java.sql.Date) value).toLocalDate();
		if (value instanceof java.util.Date)
			return new java.sql.Timestamp(((java.util.Date) value).getTime()).toLocalDateTime().toLocalDate();
		if (value == null)
			return null;

		try {
			// SQLite keeps a date as the text it was written as, and a longer text is a timestamp
			// whose day is its first ten characters.
			String text = Objects.toString(value, "").trim();
			return LocalDate.parse(text.length() > 10 ? text.substring(0, 10) : text);
		} catch (Exception notADay) {
			return null;
		}
	}

	private static IllegalArgumentException refuse(String connectionId, String why) {
		return new IllegalArgumentException("Which day is today for the data on connection '" + connectionId
				+ "' could not be read: " + why);
	}
}
