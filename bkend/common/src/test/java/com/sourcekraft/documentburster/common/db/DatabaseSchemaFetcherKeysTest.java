package com.sourcekraft.documentburster.common.db;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.Arrays;
import java.util.List;
import java.util.stream.Collectors;

import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import com.sourcekraft.documentburster.common.db.schema.SchemaInfo;
import com.sourcekraft.documentburster.common.db.schema.TableSchema;
import com.sourcekraft.documentburster.common.settings.model.ConnectionDatabaseSettings;
import com.sourcekraft.documentburster.common.settings.model.DocumentBursterConnectionDatabaseSettings;
import com.sourcekraft.documentburster.common.settings.model.ServerDatabaseSettings;

/**
 * The primary and foreign keys the fetcher reports: the Canvas links tables by them, and a key that is told in
 * part, or of another table, puts the wrong rows together.
 *
 * <p>
 * The tables are the same on both databases, each made by plain ANSI <code>CREATE TABLE</code>: a key of one
 * column, of two columns whose order in the key is not the one of the table, a key to a row of the same table, two
 * keys to one table, and a table without any. Only DuckDB has schemas, so only there a key goes to another one.
 * </p>
 *
 * <p>
 * <b>Made to go red:</b> asking for keys only where the driver says <code>TABLE</code> (DuckDB says <code>BASE
 * TABLE</code>, and until December 2026 no key of a DuckDB table was ever reported); leaving the columns of a key in the
 * order of their names; leaving out the schema of the table a key goes to.
 * </p>
 */
class DatabaseSchemaFetcherKeysTest {

	private static final List<String> TABLES = Arrays.asList(
			"CREATE TABLE customers (customer_id INTEGER PRIMARY KEY, name VARCHAR(50))",
			"CREATE TABLE employees (employee_id INTEGER PRIMARY KEY, reports_to INTEGER, FOREIGN KEY (reports_to) REFERENCES employees (employee_id))",
			"CREATE TABLE order_lines (line_no INTEGER, order_id INTEGER, qty INTEGER, PRIMARY KEY (order_id, line_no))",
			"CREATE TABLE returns (return_id INTEGER PRIMARY KEY, its_line INTEGER, its_order INTEGER, FOREIGN KEY (its_order, its_line) REFERENCES order_lines (order_id, line_no))",
			"CREATE TABLE handovers (from_employee INTEGER, to_employee INTEGER, FOREIGN KEY (from_employee) REFERENCES employees (employee_id), FOREIGN KEY (to_employee) REFERENCES employees (employee_id))",
			"CREATE TABLE notes (note VARCHAR(50))");

	@ParameterizedTest(name = "{0}")
	@ValueSource(strings = { "duckdb", "sqlite" })
	void ansi_primaryKeys_inTheOrderOfTheKey(String type, @TempDir Path temp) throws Exception {
		SchemaInfo schema = schemaOf(type, temp, TABLES);
		assertEquals("customer_id", primaryKey(schema, "customers"));
		assertEquals("order_id, line_no", primaryKey(schema, "order_lines"), "not the order of the columns, and not of their names");
		assertEquals("", primaryKey(schema, "notes"));
	}

	@ParameterizedTest(name = "{0}")
	@ValueSource(strings = { "duckdb", "sqlite" })
	void ansi_foreignKeys_eachWithAllOfItsColumns(String type, @TempDir Path temp) throws Exception {
		SchemaInfo schema = schemaOf(type, temp, TABLES);
		assertEquals("1 its_order > order_lines.order_id, 2 its_line > order_lines.line_no", foreignKeys(schema, "returns"));
		assertEquals("1 reports_to > employees.employee_id", foreignKeys(schema, "employees"), "to a row of the same table");
		assertEquals("1 from_employee > employees.employee_id, 1 to_employee > employees.employee_id", foreignKeys(schema, "handovers"),
				"two keys to one table");
		assertEquals(2, table(schema, "handovers").foreignKeys.stream().map(fk -> fk.fkName + "/" + fk.fkColumnName).distinct().count());
		assertEquals("", foreignKeys(schema, "customers"));
		assertEquals("", foreignKeys(schema, "notes"));
	}

	@ParameterizedTest(name = "{0}")
	@ValueSource(strings = { "duckdb" })
	void ansi_foreignKey_saysTheSchemaOfItsTable(String type, @TempDir Path temp) throws Exception {
		SchemaInfo schema = schemaOf(type, temp, Arrays.asList(
				"CREATE SCHEMA crm",
				"CREATE TABLE crm.people (person_id INTEGER PRIMARY KEY)",
				"CREATE TABLE crm.visits (visit_id INTEGER PRIMARY KEY, person_id INTEGER, FOREIGN KEY (person_id) REFERENCES crm.people (person_id))",
				"CREATE TABLE people (person_id INTEGER PRIMARY KEY)"));
		assertEquals("crm", table(schema, "visits").foreignKeys.get(0).pkTableSchema, "not the people of the default schema");
		assertEquals("1 person_id > people.person_id", foreignKeys(schema, "visits"));
	}

	private static String primaryKey(SchemaInfo schema, String table) {
		return String.join(", ", table(schema, table).primaryKeyColumns);
	}

	/** Sorted by the keys' own columns, for the order of several keys is the driver's. The columns of one key come in their order. */
	private static String foreignKeys(SchemaInfo schema, String table) {
		return table(schema, table).foreignKeys.stream()
				.sorted((a, b) -> a.keySeq != b.keySeq ? a.keySeq - b.keySeq : a.fkColumnName.compareTo(b.fkColumnName))
				.map(fk -> fk.keySeq + " " + fk.fkColumnName + " > " + fk.pkTableName + "." + fk.pkColumnName).collect(Collectors.joining(", "));
	}

	private static TableSchema table(SchemaInfo schema, String name) {
		return schema.tables.stream().filter(t -> name.equals(t.tableName)).findFirst().get();
	}

	private static SchemaInfo schemaOf(String type, Path temp, List<String> statements) throws Exception {
		Path file = temp.resolve("keys." + type);
		try (Connection connection = DriverManager.getConnection("jdbc:" + type + ":" + file.toAbsolutePath());
				Statement statement = connection.createStatement()) {
			for (String sql : statements)
				statement.execute(sql);
		}
		ServerDatabaseSettings server = new ServerDatabaseSettings();
		server.type = type;
		server.database = file.toAbsolutePath().toString();
		ConnectionDatabaseSettings connection = new ConnectionDatabaseSettings();
		connection.code = "keys";
		connection.name = "keys";
		connection.databaseserver = server;
		DocumentBursterConnectionDatabaseSettings settings = new DocumentBursterConnectionDatabaseSettings();
		settings.connection = connection;
		return new DatabaseSchemaFetcher().fetchSchema(settings);
	}
}
