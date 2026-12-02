package com.sourcekraft.documentburster.common.db;

import java.io.File;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.LinkedHashMap;
import java.util.Map;

import com.sourcekraft.documentburster.common.settings.model.ConnectionDatabaseSettings;
import com.sourcekraft.documentburster.common.settings.model.DocumentBursterConnectionDatabaseSettings;
import com.sourcekraft.documentburster.common.settings.model.ServerDatabaseSettings;
import com.sourcekraft.documentburster.utils.Utils;

/**
 * The DataZeus datasets DataPallas ships in db/datazeus (the courses' Northwind data, fetched from the DataZeus repository at
 * package time). Mnemosyne's chat page (/chat2mnemo) always lists them, whatever "Show sample connections" says, so a learner can
 * talk with her about them and run SQL on them in its SQL panel; no other screen lists them. Like the Northwind samples they are
 * virtual connections: no file in config/connections until the first use writes one (ConnectionsService), read-only DuckDB (the
 * koans open copies of the same files, so they never collide), never saved nor deleted.
 */
public final class DatazeusDatasets {

	/** Northwind, Tiny: 79 orders, Learn SQL Series 1. */
	public static final String NORTHWIND_TINY = "rbt-datazeus-northwind-tiny-duckdb";

	/** Northwind Company, Small (scale S): 10,000 orders, Series 2 onwards; its tables are in schema northwind_co_s. */
	public static final String NORTHWIND_CO_SMALL = "rbt-datazeus-northwind-co-small-duckdb";

	/** code → { name, file relative to the installation, schema of its tables (null: DuckDB's own, main) } */
	private static final Map<String, String[]> DATASETS = new LinkedHashMap<>();
	static {
		DATASETS.put(NORTHWIND_TINY, new String[] { "DataZeus Northwind, Tiny (79 orders)",
				"db/datazeus/datasets/northwind/northwind.duckdb", null });
		DATASETS.put(NORTHWIND_CO_SMALL, new String[] { "DataZeus Northwind Co, Small (10,000 orders)",
				"db/datazeus/datasets/northwind-co/northwind_co.duckdb", "northwind_co_s" });
	}

	private DatazeusDatasets() {
	}

	private static String key(String code) {
		return code == null ? "" : code.trim().toLowerCase();
	}

	/** Is this the code of a DataZeus dataset? */
	public static boolean isDatazeusCode(String code) {
		return DATASETS.containsKey(key(code));
	}

	/** The dataset's file, relative to the installation; null for another code. */
	public static String fileOf(String code) {
		String[] d = DATASETS.get(key(code));
		return d == null ? null : d[1];
	}

	/**
	 * The SQL that lets a connection to this dataset find its tables by their plain names, as every lesson writes them
	 * ({@code FROM "Customers"}); null when nothing is needed, as for Tiny, whose tables are in DuckDB's main. Northwind
	 * Co keeps its tables in schema northwind_co_s, beside northwind_co_dw_s and northwind_co_changes_s: without this every
	 * Series 2 query failed in Mnemosyne's SQL panel ("Table with name Customers does not exist!") while it ran on
	 * DataPallas's PostgreSQL, whose northwind_co database has the same search_path (NorthwindManager). A session setting,
	 * run once the connection is open: a property at open time would change the file's DuckDB configuration, which every
	 * opener of the file must share (see DatabaseConnectionManager.getDataSource).
	 */
	public static String sessionSqlOf(String code) {
		String[] d = DATASETS.get(key(code));
		return d == null || d[2] == null ? null : "SET search_path = '" + d[2] + "'";
	}

	/**
	 * A connection just opened, given {@link #sessionSqlOf} when its code is a DataZeus dataset's, else as it is. If the
	 * setting fails, the connection is closed and the error thrown.
	 */
	public static Connection prepare(String code, Connection connection) throws SQLException {
		String sql = sessionSqlOf(code);
		if (sql == null)
			return connection;
		try (Statement statement = connection.createStatement()) {
			statement.execute(sql);
		} catch (SQLException e) {
			connection.close();
			throw e;
		}
		return connection;
	}

	/**
	 * The connection of a DataZeus dataset: DuckDB on its file in the installation (opened read-only by
	 * DatabaseConnectionManager and DatabaseSchemaFetcher, as every DuckDB); null for another code.
	 */
	public static DocumentBursterConnectionDatabaseSettings settingsOf(String code) {
		String[] d = DATASETS.get(key(code));
		if (d == null)
			return null;
		String file = new File(Utils.resolvePathAgainstPortableDir(d[1])).getAbsolutePath();
		ServerDatabaseSettings server = new ServerDatabaseSettings();
		server.type = "duckdb";
		server.driver = "org.duckdb.DuckDBDriver";
		server.url = "jdbc:duckdb:" + file;
		server.database = file;
		server.userid = "";
		server.userpassword = "";
		ConnectionDatabaseSettings connection = new ConnectionDatabaseSettings();
		connection.code = key(code);
		connection.name = d[0];
		connection.databaseserver = server;
		DocumentBursterConnectionDatabaseSettings settings = new DocumentBursterConnectionDatabaseSettings();
		settings.connection = connection;
		return settings;
	}
}
