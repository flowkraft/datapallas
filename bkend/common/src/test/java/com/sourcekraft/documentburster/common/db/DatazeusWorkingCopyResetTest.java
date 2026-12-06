package com.sourcekraft.documentburster.common.db;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * A learner's working copy put back as it shipped ({@link DatazeusDatasets#resetWorkingCopy}), and what an update that
 * brings a new shipped file does to it: nothing, except that {@link DatazeusDatasets#shippedChangedSince} says so until
 * the learner resets. Each test on files of its own in a temporary folder.
 */
class DatazeusWorkingCopyResetTest {

	@TempDir
	Path temp;

	@Test
	void reset_theViewIsGone_theShippedDataIsBack() throws Exception {
		Path shipped = shipped("Germany", "Germany", "France");
		Path copy = copyOf(shipped);
		try (Connection c = open(copy); Statement s = c.createStatement()) {
			s.execute("CREATE VIEW france AS SELECT * FROM orders WHERE country = 'France'");
			s.execute("UPDATE orders SET country = 'France'");
		}
		assertEquals(3, count(copy, "SELECT count(*) FROM france"));

		assertEquals(copy, DatazeusDatasets.resetWorkingCopy(shipped, copy));
		assertArrayEquals(Files.readAllBytes(shipped), Files.readAllBytes(copy), "the copy is the shipped file again");
		SQLException e = assertThrows(SQLException.class, () -> count(copy, "SELECT count(*) FROM france"));
		assertTrue(e.getMessage().contains("france"), e.getMessage());
		assertEquals(2, count(copy, "SELECT count(*) FROM orders WHERE country = 'Germany'"), "the shipped rows");
		assertFalse(DatazeusDatasets.shippedChangedSince(shipped, copy));
	}

	@Test
	void reset_alsoTakesTheWriteAheadLogAway() throws Exception {
		Path shipped = shipped("Germany");
		Path copy = copyOf(shipped);
		Path wal = copy.resolveSibling(copy.getFileName() + ".wal");
		Files.writeString(wal, "a log of changes not yet in the file");
		DatazeusDatasets.resetWorkingCopy(shipped, copy);
		assertTrue(Files.notExists(wal), "an old log would be replayed onto the fresh copy");
		assertEquals(1, count(copy, "SELECT count(*) FROM orders"));
	}

	@Test
	void reset_withoutTheShippedFile_keepsTheCopy() throws Exception {
		Path shipped = shipped("Germany");
		Path copy = copyOf(shipped);
		Files.delete(shipped);
		assertThrows(java.io.FileNotFoundException.class, () -> DatazeusDatasets.resetWorkingCopy(shipped, copy));
		assertEquals(1, count(copy, "SELECT count(*) FROM orders"));
	}

	/** An update replaces the shipped file: the learner's copy stays as it was, and the change is told. */
	@Test
	void anUpdate_keepsTheCopyAsItWas_andSaysTheShippedFileChanged() throws Exception {
		Path shipped = shipped("Germany", "France");
		Path copy = copyOf(shipped);
		try (Connection c = open(copy); Statement s = c.createStatement()) {
			s.execute("CREATE VIEW france AS SELECT * FROM orders WHERE country = 'France'");
		}
		byte[] learnersCopy = Files.readAllBytes(copy);
		assertFalse(DatazeusDatasets.shippedChangedSince(shipped, copy), "the copy's own shipped file");

		// the update: a new shipped file, one more order
		Files.delete(shipped);
		try (Connection c = open(shipped); Statement s = c.createStatement()) {
			s.execute("CREATE TABLE orders AS SELECT * FROM (VALUES ('Germany'), ('France'), ('Spain')) t(country)");
		}

		assertEquals(copy, DatazeusDatasets.ensureWorkingCopy(shipped, copy), "the next open");
		assertArrayEquals(learnersCopy, Files.readAllBytes(copy), "the learner's copy as it was");
		assertEquals(1, count(copy, "SELECT count(*) FROM france"));
		assertTrue(DatazeusDatasets.shippedChangedSince(shipped, copy), "told next to the reset");

		DatazeusDatasets.resetWorkingCopy(shipped, copy);
		assertEquals(3, count(copy, "SELECT count(*) FROM orders"), "the reset takes the new shipped data");
		assertFalse(DatazeusDatasets.shippedChangedSince(shipped, copy));
	}

	/** A DuckDB file with a table orders(country), one row per country given. */
	private Path shipped(String... countries) throws Exception {
		Path file = temp.resolve("db/datazeus/datasets/northwind/northwind.duckdb");
		Files.createDirectories(file.getParent());
		try (Connection c = open(file); Statement s = c.createStatement()) {
			s.execute("CREATE TABLE orders (country VARCHAR)");
			for (String country : countries)
				s.execute("INSERT INTO orders VALUES ('" + country + "')");
		}
		return file;
	}

	private Path copyOf(Path shipped) throws Exception {
		return DatazeusDatasets.ensureWorkingCopy(shipped,
				temp.resolve("db/datazeus-working-copies/northwind/northwind.duckdb"));
	}

	private static Connection open(Path file) throws SQLException {
		return DriverManager.getConnection("jdbc:duckdb:" + file);
	}

	private static int count(Path file, String sql) throws SQLException {
		try (Connection c = open(file); Statement s = c.createStatement(); ResultSet rs = s.executeQuery(sql)) {
			rs.next();
			return rs.getInt(1);
		}
	}
}
