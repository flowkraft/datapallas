package com.sourcekraft.documentburster.common.db;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.sourcekraft.documentburster.common.settings.Settings;
import com.sourcekraft.documentburster.common.settings.model.ConnectionDatabaseSettings;
import com.sourcekraft.documentburster.common.settings.model.DocumentBursterConnectionDatabaseSettings;
import com.sourcekraft.documentburster.common.settings.model.ServerDatabaseSettings;

/**
 * Northwind Co's tables by their plain names, wherever DataPallas opens the dataset.
 *
 * <p>
 * The Small dataset keeps its tables in schema <code>northwind_co_s</code>, and DuckDB looks a plain name up in
 * <code>main</code>. Every Series 2 lesson writes <code>FROM "Customers"</code>, so on DataPallas 16.7.1 each one
 * failed in Mnemosyne's SQL panel with "Table with name Customers does not exist!", while the same SQL ran on
 * DataPallas's PostgreSQL, whose database carries <code>search_path = northwind_co_s</code>. Now
 * {@link DatazeusDatasets#sessionSqlOf} runs on each connection DataPallas opens to the dataset: the pool behind
 * <code>/api/queries/run-sql</code>, the manager's own connection, and the schema fetcher, whose default schema
 * tells the Agora which tables need no qualifying.
 * </p>
 *
 * <p>
 * The file is the smallest that shows it: two customers in <code>northwind_co_s</code>, nothing in
 * <code>main</code>, opened under the dataset's code. The same file under another code stays as DuckDB opens it:
 * a person's own DuckDB connection is not touched.
 * </p>
 *
 * <p>
 * <b>Made to go red:</b> on 16.7.1's classes the pool and the connection fail with the Catalog Error above, and
 * the fetcher reports <code>main</code>.
 * </p>
 */
class DatazeusDatasetsPlainTableNamesTest {

	private static final String CO = DatazeusDatasets.NORTHWIND_CO_SMALL;

	/** A connection of the person's own, on the same file. */
	private static final String OWN = "my-own-duckdb";

	private static final String SQL = "SELECT count(*) AS n FROM \"Customers\"";

	@Test
	void duckdb_northwindCo_thePoolTheConnectionAndTheFetcherFindCustomers(@TempDir Path temp) throws Exception {
		Path file = northwindCoLike(temp);
		try (DatabaseConnectionManager manager = managerOn(file)) {
			// the pool: QueriesService (/api/queries/run-sql) -> SqlExecutor.queryOnReadOnly -> getJdbi
			List<Map<String, Object>> rows = new SqlExecutor(manager).queryOnReadOnly(CO, SQL, Map.of());
			assertEquals(2L, ((Number) rows.get(0).get("n")).longValue(), "customers through the pool");
			// the manager's own connection
			assertEquals(2, countOn(manager.getJdbcConnection(CO)), "customers through getJdbcConnection");
		}
		assertEquals("northwind_co_s", new DatabaseSchemaFetcher().fetchSchema(settingsOf(CO, file)).defaultSchema,
				"the default schema, for which the Agora writes plain names");
	}

	@Test
	void duckdb_anotherCodeOnTheSameFile_staysAsDuckDbOpensIt(@TempDir Path temp) throws Exception {
		Path file = northwindCoLike(temp);
		try (DatabaseConnectionManager manager = managerOn(file)) {
			SQLException e = assertThrows(SQLException.class, () -> countOn(manager.getJdbcConnection(OWN)));
			assertTrue(e.getMessage().contains("Customers"), e.getMessage());
		}
		assertEquals("main", new DatabaseSchemaFetcher().fetchSchema(settingsOf(OWN, file)).defaultSchema);
	}

	/** Two customers in northwind_co_s, and nothing in main. */
	private static Path northwindCoLike(Path temp) throws Exception {
		Path file = temp.resolve("northwind_co.duckdb");
		try (Connection connection = DriverManager.getConnection("jdbc:duckdb:" + file.toAbsolutePath());
				Statement statement = connection.createStatement()) {
			statement.execute("CREATE SCHEMA northwind_co_s");
			statement.execute("CREATE TABLE northwind_co_s.\"Customers\" (\"CustomerID\" VARCHAR)");
			statement.execute("INSERT INTO northwind_co_s.\"Customers\" VALUES ('ALFKI'), ('BERGS')");
		}
		return file;
	}

	/** The product's manager, with every connection code on the test's file. */
	private static DatabaseConnectionManager managerOn(Path file) {
		return new DatabaseConnectionManager(new Settings("") {
			@Override
			public DocumentBursterConnectionDatabaseSettings loadSettingsConnectionDatabase(String code) {
				return settingsOf(code, file);
			}
		});
	}

	private static DocumentBursterConnectionDatabaseSettings settingsOf(String code, Path file) {
		ServerDatabaseSettings server = new ServerDatabaseSettings();
		server.type = "duckdb";
		server.database = file.toAbsolutePath().toString();
		ConnectionDatabaseSettings connection = new ConnectionDatabaseSettings();
		connection.code = code;
		connection.name = code;
		connection.databaseserver = server;
		DocumentBursterConnectionDatabaseSettings settings = new DocumentBursterConnectionDatabaseSettings();
		settings.connection = connection;
		return settings;
	}

	/** count(*) of "Customers" on a connection, which is closed afterwards. */
	private static int countOn(Connection connection) throws SQLException {
		try (Connection c = connection;
				Statement statement = c.createStatement();
				ResultSet rs = statement.executeQuery(SQL)) {
			rs.next();
			return rs.getInt(1);
		}
	}
}
