package com.sourcekraft.documentburster.common.db;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.stream.Stream;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * The learner's working copy of a DataZeus dataset ({@link DatazeusDatasets#ensureWorkingCopy}): made from the shipped file
 * the first time, kept afterwards, the shipped file never written. Each test works on files of its own in a temporary folder.
 */
class DatazeusWorkingCopyTest {

	@Test
	void theFirstOpenMakesTheCopy_theSecondKeepsIt_theShippedFileStaysAsItCame(@TempDir Path temp) throws Exception {
		Path shipped = shippedLike(temp, 10);
		byte[] shippedBytes = Files.readAllBytes(shipped);
		Path copy = temp.resolve("db/datazeus-working-copies/northwind-co/northwind_co.duckdb");

		assertEquals(copy, DatazeusDatasets.ensureWorkingCopy(shipped, copy));
		assertArrayEquals(shippedBytes, Files.readAllBytes(copy), "the copy is the shipped file");

		// the learner's work, in the copy
		try (Connection c = DriverManager.getConnection("jdbc:duckdb:" + copy);
				Statement s = c.createStatement()) {
			s.execute("CREATE VIEW big_numbers AS SELECT * FROM numbers WHERE n > 5");
		}
		assertEquals(copy, DatazeusDatasets.ensureWorkingCopy(shipped, copy));
		assertEquals(5, count(copy, "SELECT count(*) FROM big_numbers"), "the second open keeps the copy and its view");

		assertArrayEquals(shippedBytes, Files.readAllBytes(shipped), "the shipped file is not written");
		assertEquals(List.of(), leftovers(copy.getParent()));
	}

	@Test
	void twoFirstOpensAtOnce_leaveOneWholeCopy(@TempDir Path temp) throws Exception {
		Path shipped = shippedLike(temp, 1_000_000);
		byte[] shippedBytes = Files.readAllBytes(shipped);
		Path copy = temp.resolve("db/datazeus-working-copies/northwind/northwind.duckdb");

		int openers = 8;
		CountDownLatch start = new CountDownLatch(1);
		ExecutorService pool = Executors.newFixedThreadPool(openers);
		try {
			List<Future<Path>> opened = new ArrayList<>();
			for (int i = 0; i < openers; i++)
				opened.add(pool.submit(() -> {
					start.await();
					return DatazeusDatasets.ensureWorkingCopy(shipped, copy);
				}));
			start.countDown();
			for (Future<Path> f : opened)
				assertEquals(copy, f.get());
		} finally {
			pool.shutdownNow();
		}
		assertArrayEquals(shippedBytes, Files.readAllBytes(copy), "one whole copy");
		assertEquals(1_000_000, count(copy, "SELECT count(*) FROM numbers"));
		assertEquals(List.of(), leftovers(copy.getParent()));
	}

	@Test
	void withoutAShippedFile_noCopyIsMade(@TempDir Path temp) throws Exception {
		Path copy = temp.resolve("db/datazeus-working-copies/northwind/northwind.duckdb");
		assertNull(DatazeusDatasets.ensureWorkingCopy(temp.resolve("db/datazeus/datasets/northwind/northwind.duckdb"), copy));
		assertTrue(Files.notExists(copy), "no empty database where the copy goes");
	}

	/** In the installation: the server (working copies on) opens the copy, any other process the shipped file. */
	@Test
	void settingsOf_theServerOpensTheCopy_anotherProcessTheShippedFile(@TempDir Path installation) throws Exception {
		Path shipped = installation.resolve("db/datazeus/datasets/northwind/northwind.duckdb");
		Files.createDirectories(shipped.getParent());
		Files.move(shippedLike(installation, 3), shipped);
		Path copy = installation.resolve("db/datazeus-working-copies/northwind/northwind.duckdb");
		assertEquals("db/datazeus-working-copies/northwind/northwind.duckdb",
				DatazeusDatasets.workingCopyOf(DatazeusDatasets.NORTHWIND_TINY));

		String before = System.getProperty("PORTABLE_EXECUTABLE_DIR");
		System.setProperty("PORTABLE_EXECUTABLE_DIR", installation.toString());
		try {
			assertEquals(shipped.toString(), databaseOf(DatazeusDatasets.NORTHWIND_TINY), "another process");
			assertTrue(Files.notExists(copy), "no copy made by another process");

			DatazeusDatasets.useWorkingCopies(true);
			assertEquals(copy.toString(), databaseOf(DatazeusDatasets.NORTHWIND_TINY), "the server");
			assertArrayEquals(Files.readAllBytes(shipped), Files.readAllBytes(copy));
		} finally {
			DatazeusDatasets.useWorkingCopies(false);
			if (before == null)
				System.clearProperty("PORTABLE_EXECUTABLE_DIR");
			else
				System.setProperty("PORTABLE_EXECUTABLE_DIR", before);
		}
	}

	private static String databaseOf(String code) {
		return DatazeusDatasets.settingsOf(code).connection.databaseserver.database;
	}

	/** A DuckDB file with a table numbers(n) of 1..rows, as a shipped dataset stands for here. */
	private static Path shippedLike(Path temp, int rows) throws Exception {
		Path file = Files.createTempFile(temp, "shipped", ".duckdb");
		Files.delete(file);
		try (Connection c = DriverManager.getConnection("jdbc:duckdb:" + file);
				Statement s = c.createStatement()) {
			s.execute("CREATE TABLE numbers AS SELECT range + 1 AS n FROM range(" + rows + ")");
			s.execute("CHECKPOINT");
		}
		return file;
	}

	private static long count(Path file, String sql) throws Exception {
		try (Connection c = DriverManager.getConnection("jdbc:duckdb:" + file);
				Statement s = c.createStatement();
				ResultSet rs = s.executeQuery(sql)) {
			rs.next();
			return rs.getLong(1);
		}
	}

	/** Temporary files left beside the copy. */
	private static List<String> leftovers(Path folder) throws Exception {
		try (Stream<Path> files = Files.list(folder)) {
			return files.map(f -> f.getFileName().toString()).filter(n -> n.endsWith(".partial")).toList();
		}
	}
}
