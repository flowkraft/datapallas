package com.sourcekraft.documentburster.common.db;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.sourcekraft.documentburster.common.db.schema.SchemaInfo;
import com.sourcekraft.documentburster.common.settings.Settings;
import com.sourcekraft.documentburster.common.settings.model.ConnectionDatabaseSettings;
import com.sourcekraft.documentburster.common.settings.model.DocumentBursterConnectionDatabaseSettings;
import com.sourcekraft.documentburster.common.settings.model.ServerDatabaseSettings;

import jakarta.xml.bind.JAXBContext;
import jakarta.xml.bind.Marshaller;

/**
 * Every opener of a DataZeus dataset in the server process meets the learner's working copy, read-write, with one DuckDB
 * configuration: the query pool behind /api/queries/run-sql, the manager's own connection, the schema fetcher (by code, and
 * by the connection's file in config/connections, as an older version wrote it, naming the shipped file), the connection
 * test, and the scripted reporter's open. DuckDB refuses a second connection to a file open in the process with another
 * configuration, so each order in which they come must work, and what one of them creates the others see. Any other DuckDB
 * stays read-only.
 *
 * <p>
 * A temporary installation: its shipped Northwind Co is two customers in schema northwind_co_s; the server's switch
 * ({@link DatazeusDatasets#useWorkingCopies}) is on for each test and off after it.
 * </p>
 */
class DatazeusWorkingCopyOpenersTest {

	private static final String CO = DatazeusDatasets.NORTHWIND_CO_SMALL;

	/** A connection of the person's own, a DuckDB file elsewhere. */
	private static final String OWN = "my-own-duckdb";

	@TempDir
	Path installation;

	private Path shipped;
	private byte[] shippedBytes;
	private String portableBefore;

	@BeforeEach
	void anInstallationWhoseServerUsesWorkingCopies() throws Exception {
		shipped = installation.resolve("db/datazeus/datasets/northwind-co/northwind_co.duckdb");
		Files.createDirectories(shipped.getParent());
		try (Connection c = DriverManager.getConnection("jdbc:duckdb:" + shipped);
				Statement s = c.createStatement()) {
			s.execute("CREATE SCHEMA northwind_co_s");
			s.execute("CREATE TABLE northwind_co_s.\"Customers\" (\"CustomerID\" VARCHAR)");
			s.execute("INSERT INTO northwind_co_s.\"Customers\" VALUES ('ALFKI'), ('BERGS')");
		}
		shippedBytes = Files.readAllBytes(shipped);
		portableBefore = System.getProperty("PORTABLE_EXECUTABLE_DIR");
		System.setProperty("PORTABLE_EXECUTABLE_DIR", installation.toString());
		DatazeusDatasets.useWorkingCopies(true);
	}

	@AfterEach
	void backAsItWas() throws Exception {
		DatazeusDatasets.useWorkingCopies(false);
		if (portableBefore == null)
			System.clearProperty("PORTABLE_EXECUTABLE_DIR");
		else
			System.setProperty("PORTABLE_EXECUTABLE_DIR", portableBefore);
		assertArrayEquals(shippedBytes, Files.readAllBytes(shipped), "the shipped file is never written");
	}

	/** The pool first (its connection stays open, idle), then each other opener; a view made by one, seen by all. */
	@Test
	void thePoolFirst_thenEveryOtherOpener_oneConfiguration_oneView() throws Exception {
		String oldXml = connectionFileAsAnOlderVersionWroteIt();
		try (DatabaseConnectionManager manager = new DatabaseConnectionManager(new Settings(""))) {
			SqlExecutor pool = new SqlExecutor(manager);
			assertEquals(2L, number(pool.queryOn(CO, "SELECT count(*) AS n FROM \"Customers\"")), "the pool");

			try (Connection own = manager.getJdbcConnection(CO); Statement s = own.createStatement()) {
				s.execute("CREATE VIEW alfki AS SELECT * FROM \"Customers\" WHERE \"CustomerID\" = 'ALFKI'");
			}
			assertEquals(1L, number(pool.queryOn(CO, "SELECT count(*) AS n FROM alfki")), "the pool sees the view");
			assertTrue(lists(new DatabaseSchemaFetcher().fetchSchemaByCode(CO), "alfki"), "the fetcher, by code");
			assertTrue(lists(new DatabaseSchemaFetcher().fetchSchema(oldXml), "alfki"), "the fetcher, by the old file");
			new DatabaseConnectionTester().testConnection(oldXml);
			try (Connection reporter = reporterOpen()) {
				assertEquals(1, countOn(reporter, "SELECT count(*) FROM northwind_co_s.alfki"), "the scripted reporter");
			}
		}
		try (Connection c = copyOpen()) {
			assertEquals(1, countOn(c, "SELECT count(*) FROM northwind_co_s.alfki"), "the view is in the copy");
		}
	}

	/** The others first, each one held open, then the pool; a table made through the pool, seen by the others. */
	@Test
	void everyOtherOpenerFirst_thenThePool_oneConfiguration_oneTable() throws Exception {
		String oldXml = connectionFileAsAnOlderVersionWroteIt();
		try (DatabaseConnectionManager manager = new DatabaseConnectionManager(new Settings(""));
				Connection held = manager.getJdbcConnection(CO);
				Connection reporter = reporterOpen()) {
			new DatabaseConnectionTester().testConnection(oldXml);
			assertTrue(lists(new DatabaseSchemaFetcher().fetchSchema(oldXml), "Customers"), "the fetcher, by the old file");
			assertTrue(lists(new DatabaseSchemaFetcher().fetchSchemaByCode(CO), "Customers"), "the fetcher, by code");

			try (Connection pooled = manager.getDataSource(CO).getConnection(); Statement s = pooled.createStatement()) {
				s.execute("CREATE TABLE bergs AS SELECT * FROM \"Customers\" WHERE \"CustomerID\" = 'BERGS'");
			}
			assertEquals(1, countOn(held, "SELECT count(*) FROM bergs"), "the manager's connection sees the table");
			assertTrue(lists(new DatabaseSchemaFetcher().fetchSchemaByCode(CO), "bergs"), "the fetcher sees it");
			try (Statement s = reporter.createStatement(); ResultSet rs = s.executeQuery("SELECT count(*) FROM northwind_co_s.bergs")) {
				rs.next();
				assertEquals(1, rs.getInt(1), "the scripted reporter sees it");
			}
		}
		try (Connection c = copyOpen()) {
			assertEquals(1, countOn(c, "SELECT count(*) FROM northwind_co_s.bergs"), "the table is in the copy");
		}
	}

	/** Another DuckDB, through the pool and the manager's connection: read-only, as before. */
	@Test
	void anotherDuckDb_staysReadOnly() throws Exception {
		Path ownFile = installation.resolve("own.duckdb");
		try (Connection c = DriverManager.getConnection("jdbc:duckdb:" + ownFile); Statement s = c.createStatement()) {
			s.execute("CREATE TABLE t (n INTEGER)");
		}
		Settings settings = new Settings("") {
			@Override
			public DocumentBursterConnectionDatabaseSettings loadSettingsConnectionDatabase(String code) throws Exception {
				return OWN.equals(code) ? duckDb(OWN, ownFile) : super.loadSettingsConnectionDatabase(code);
			}
		};
		try (DatabaseConnectionManager manager = new DatabaseConnectionManager(settings)) {
			try (Connection c = manager.getJdbcConnection(OWN); Statement s = c.createStatement()) {
				SQLException e = assertThrows(SQLException.class, () -> s.execute("INSERT INTO t VALUES (1)"));
				assertTrue(e.getMessage().toLowerCase().contains("read-only"), e.getMessage());
			}
			try (Connection c = manager.getDataSource(OWN).getConnection(); Statement s = c.createStatement()) {
				SQLException e = assertThrows(SQLException.class, () -> s.execute("CREATE TABLE u (n INTEGER)"));
				assertTrue(e.getMessage().toLowerCase().contains("read-only"), e.getMessage());
			}
		}
	}

	/** config/connections/{code}/{code}.xml naming the shipped file, as DataPallas wrote it before the working copies. */
	private String connectionFileAsAnOlderVersionWroteIt() throws Exception {
		File xml = installation.resolve("config/connections/" + CO + "/" + CO + ".xml").toFile();
		xml.getParentFile().mkdirs();
		Marshaller marshaller = JAXBContext.newInstance(DocumentBursterConnectionDatabaseSettings.class).createMarshaller();
		marshaller.marshal(duckDb(CO, shipped), xml);
		return xml.getAbsolutePath();
	}

	private Path copy() {
		return installation.resolve("db/datazeus-working-copies/northwind-co/northwind_co.duckdb");
	}

	/** As ScriptedReporter opens a DuckDB for a report's script: Sql.newInstance(url, these properties, driver). */
	private Connection reporterOpen() throws SQLException {
		String url = DatazeusDatasets.settingsOf(CO).connection.databaseserver.url;
		assertEquals("jdbc:duckdb:" + copy(), url);
		return DriverManager.getConnection(url, DatazeusDatasets.duckDbProperties(url, null, null));
	}

	/** The copy, once the server let go of it. */
	private Connection copyOpen() throws SQLException {
		return DriverManager.getConnection("jdbc:duckdb:" + copy());
	}

	private static DocumentBursterConnectionDatabaseSettings duckDb(String code, Path file) {
		ServerDatabaseSettings server = new ServerDatabaseSettings();
		server.type = "duckdb";
		server.driver = "org.duckdb.DuckDBDriver";
		server.database = file.toAbsolutePath().toString();
		server.url = "jdbc:duckdb:" + server.database;
		server.userid = "";
		server.userpassword = "";
		ConnectionDatabaseSettings connection = new ConnectionDatabaseSettings();
		connection.code = code;
		connection.name = code;
		connection.databaseserver = server;
		DocumentBursterConnectionDatabaseSettings settings = new DocumentBursterConnectionDatabaseSettings();
		settings.connection = connection;
		return settings;
	}

	private static boolean lists(SchemaInfo schema, String table) {
		return schema.tables.stream().anyMatch(t -> table.equalsIgnoreCase(t.tableName));
	}

	private static long number(List<Map<String, Object>> rows) {
		return ((Number) rows.get(0).values().iterator().next()).longValue();
	}

	/** The count a query gives, on a connection kept open. */
	private static int countOn(Connection connection, String sql) throws SQLException {
		try (Statement s = connection.createStatement(); ResultSet rs = s.executeQuery(sql)) {
			rs.next();
			return rs.getInt(1);
		}
	}
}
