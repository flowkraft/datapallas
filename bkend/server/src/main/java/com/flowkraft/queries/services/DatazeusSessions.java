package com.flowkraft.queries.services;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.SQLException;
import java.sql.SQLTimeoutException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import com.sourcekraft.documentburster.common.db.DatabaseConnectionManager;
import com.sourcekraft.documentburster.common.db.DatazeusDatasets;
import com.sourcekraft.documentburster.common.db.SqlExecutor;
import com.sourcekraft.documentburster.common.settings.Settings;

/**
 * The SQL a learner runs on a DataZeus dataset in Mnemosyne's SQL panel (and anything else that sends a DataZeus dataset's SQL
 * to {@code /api/queries/run-sql}): one DuckDB connection per signed-in user and dataset, on the learner's working copy, kept
 * from one run to the next. So a {@code CREATE TEMP TABLE} in one run is there for the {@code SELECT} of the next, as in a
 * SQL console, while two users never see each other's temporary tables; views, tables and changed rows are in the copy
 * itself (autocommit), for every session. A connection unused for {@link #IDLE_MILLIS} is closed, its temporary tables
 * with it, as a console's would be.
 */
@Component
public class DatazeusSessions implements DisposableBean {

	private static final Logger log = LoggerFactory.getLogger(DatazeusSessions.class);

	/** How long a learner's connection stays open with nothing run on it. */
	static final long IDLE_MILLIS = 30L * 60 * 1000;

	private static final class Session {
		final String code;
		final Connection connection;
		volatile long lastUsed = System.currentTimeMillis();

		Session(String code, Connection connection) {
			this.code = code;
			this.connection = connection;
		}
	}

	/** user + "\n" + dataset code → that user's connection to the dataset */
	private final Map<String, Session> sessions = new ConcurrentHashMap<>();

	/**
	 * Runs the SQL (one statement or several; the last one's rows come back) on this user's connection to the dataset,
	 * opened now if there is none. A statement with no rows (CREATE, UPDATE ...) gives no rows.
	 *
	 * @param maxRows        at most so many rows read; 0 reads them all
	 * @param timeoutSeconds the statement is stopped after so long; 0 lets it run
	 */
	public List<Map<String, Object>> run(String user, String code, String sql, int maxRows, int timeoutSeconds)
			throws Exception {
		closeIdle();
		String key = user + "\n" + code.trim().toLowerCase();
		Session session;
		synchronized (sessions) { // two first runs of one user at once open one connection
			session = sessions.get(key);
			if (session == null || session.connection.isClosed()) {
				session = new Session(code, open(code));
				sessions.put(key, session);
			}
		}
		synchronized (session) {
			session.lastUsed = System.currentTimeMillis();
			try (Statement statement = session.connection.createStatement()) {
				if (maxRows > 0)
					statement.setMaxRows(maxRows);
				if (timeoutSeconds > 0)
					statement.setQueryTimeout(timeoutSeconds);
				if (!statement.execute(sql))
					return List.of();
				return rowsOf(statement.getResultSet());
			} catch (SQLTimeoutException e) {
				throw new IllegalStateException(SqlExecutor.ranTooLong(timeoutSeconds), e);
			} finally {
				session.lastUsed = System.currentTimeMillis();
			}
		}
	}

	/** Closes every user's connection to this dataset (before its working copy is put back as it shipped). */
	public void closeAll(String code) {
		String dataset = code.trim().toLowerCase();
		sessions.entrySet().removeIf(e -> {
			if (!e.getKey().endsWith("\n" + dataset))
				return false;
			close(e.getValue());
			return true;
		});
	}

	/**
	 * Puts the dataset back as it shipped, for everyone: every user's connection to it is closed (their temporary tables
	 * go with them), the working copy is made again from the shipped file, and the next run opens it. A query of another
	 * screen running at that very moment can keep the old copy alive until it ends.
	 */
	public void reset(String code) throws java.io.IOException {
		synchronized (sessions) { // no session opens on the copy while it is replaced
			closeAll(code);
			DatazeusDatasets.resetWorkingCopy(DatazeusDatasets.shippedPathOf(code),
					DatazeusDatasets.workingCopyPathOf(code));
		}
	}

	/**
	 * What the learner is told next to the reset action: whether the dataset has a working copy yet, and whether an update
	 * brought a shipped file other than the one the copy was made from (the copy is kept; the reset would take the new one).
	 */
	public Map<String, Object> workingCopyOf(String code) throws java.io.IOException {
		java.nio.file.Path copy = DatazeusDatasets.workingCopyPathOf(code);
		Map<String, Object> state = new LinkedHashMap<>();
		state.put("workingCopy", java.nio.file.Files.isRegularFile(copy));
		state.put("shippedChanged", DatazeusDatasets.shippedChangedSince(DatazeusDatasets.shippedPathOf(code), copy));
		return state;
	}

	/** Closes the connections nobody used for {@link #IDLE_MILLIS}; every 5 minutes, and before each run. */
	@Scheduled(fixedDelay = 5 * 60 * 1000)
	public void closeIdle() {
		long now = System.currentTimeMillis();
		sessions.entrySet().removeIf(e -> {
			if (now - e.getValue().lastUsed < IDLE_MILLIS)
				return false;
			close(e.getValue());
			return true;
		});
	}

	@Override
	public void destroy() {
		sessions.values().forEach(DatazeusSessions::close);
		sessions.clear();
	}

	/** The dataset's connection as DataPallas opens it: the working copy, its tables by their plain names. */
	Connection open(String code) throws Exception {
		try (DatabaseConnectionManager manager = new DatabaseConnectionManager(new Settings(""))) {
			return manager.getJdbcConnection(code);
		}
	}

	private static void close(Session session) {
		synchronized (session) {
			try {
				session.connection.close();
			} catch (SQLException e) {
				log.debug("Closing a DataZeus session on {}: {}", session.code, e.getMessage());
			}
		}
	}

	/** Each row a map of its columns by their labels, as the other run-sql rows (SqlExecutor). */
	private static List<Map<String, Object>> rowsOf(ResultSet rs) throws SQLException {
		List<Map<String, Object>> rows = new ArrayList<>();
		ResultSetMetaData meta = rs.getMetaData();
		while (rs.next()) {
			Map<String, Object> row = new LinkedHashMap<>();
			for (int i = 1; i <= meta.getColumnCount(); i++)
				row.put(meta.getColumnLabel(i), rs.getObject(i));
			rows.add(row);
		}
		return rows;
	}
}
