package com.flowkraft.queries.services;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.util.ReflectionTestUtils;

import com.flowkraft.common.AppPaths;
import com.flowkraft.iam.limits.LimitsService;
import com.sourcekraft.documentburster.common.db.DatazeusDatasets;
import com.sourcekraft.documentburster.common.settings.Settings;

/**
 * Mnemosyne's SQL panel on a DataZeus dataset: each Run is one call of {@code /api/queries/run-sql}
 * ({@link QueriesService#executeAdHocQuery}), and a lesson's statements come in separate Runs. A temporary table made in one
 * Run is there in the next one of the same user, and only for that user; views and changed rows stay in the learner's
 * working copy. What the lessons do not need (other files, settings, extensions) stays refused, and any other connection
 * keeps the read-only rules.
 *
 * <p>
 * A temporary installation whose shipped Northwind Co is three orders in schema northwind_co_s; the server's switch
 * ({@link DatazeusDatasets#useWorkingCopies}) is on for each test and off after it.
 * </p>
 */
class DatazeusRunSqlSessionsTest {

	private static final String CO = DatazeusDatasets.NORTHWIND_CO_SMALL;

	@TempDir
	Path installation;

	private static final String SHIPPED_SETTINGS_XML = "../reporting/src/main/external-resources/template/config/burst/settings.xml";

	private String portableBefore;
	private String appPathsBefore;
	private String settingsPathBefore;
	private QueriesService queries;
	private DatazeusSessions sessions;

	@BeforeEach
	void theServerOfAnInstallation() throws Exception {
		Path shipped = installation.resolve("db/datazeus/datasets/northwind-co/northwind_co.duckdb");
		Files.createDirectories(shipped.getParent());
		try (Connection c = DriverManager.getConnection("jdbc:duckdb:" + shipped);
				Statement s = c.createStatement()) {
			s.execute("CREATE SCHEMA northwind_co_s");
			s.execute("CREATE TABLE northwind_co_s.\"Orders\" (\"OrderID\" INTEGER, \"ShipCountry\" VARCHAR)");
			s.execute("INSERT INTO northwind_co_s.\"Orders\" VALUES (1, 'Germany'), (2, 'Germany'), (3, 'France')");
		}
		portableBefore = System.getProperty("PORTABLE_EXECUTABLE_DIR");
		appPathsBefore = AppPaths.PORTABLE_EXECUTABLE_DIR_PATH;
		settingsPathBefore = Settings.PORTABLE_EXECUTABLE_DIR_PATH;
		System.setProperty("PORTABLE_EXECUTABLE_DIR", installation.toString());
		AppPaths.PORTABLE_EXECUTABLE_DIR_PATH = installation.toString();
		// the read-only path (a machine caller's) opens its manager on the installation's settings
		Files.createDirectories(installation.resolve("config/burst"));
		Files.copy(Path.of(SHIPPED_SETTINGS_XML), installation.resolve("config/burst/settings.xml"));
		DatazeusDatasets.useWorkingCopies(true);

		sessions = new DatazeusSessions();
		queries = new QueriesService();
		ReflectionTestUtils.setField(queries, "limitsService", mock(LimitsService.class));
		ReflectionTestUtils.setField(queries, "datazeusSessions", sessions);
	}

	@AfterEach
	void backAsItWas() {
		sessions.destroy();
		SecurityContextHolder.clearContext();
		DatazeusDatasets.useWorkingCopies(false);
		AppPaths.PORTABLE_EXECUTABLE_DIR_PATH = appPathsBefore;
		Settings.PORTABLE_EXECUTABLE_DIR_PATH = settingsPathBefore;
		if (portableBefore == null)
			System.clearProperty("PORTABLE_EXECUTABLE_DIR");
		else
			System.setProperty("PORTABLE_EXECUTABLE_DIR", portableBefore);
	}

	@Test
	void aTempTableOfOneRun_isThereInTheNextRunOfTheSameUser_andOnlyForThatUser() throws Exception {
		as("ana");
		assertEquals(List.of(), run("CREATE TEMP TABLE germany_orders AS SELECT * FROM \"Orders\" WHERE \"ShipCountry\" = 'Germany'"));
		assertEquals(2L, number(run("SELECT count(*) AS n FROM germany_orders")), "ana's next Run");

		as("bob");
		Exception e = assertThrows(Exception.class, () -> run("SELECT count(*) AS n FROM germany_orders"));
		assertTrue(e.getMessage().contains("germany_orders"), e.getMessage());
		run("CREATE TEMP TABLE germany_orders AS SELECT * FROM \"Orders\" WHERE \"OrderID\" = 1");
		assertEquals(1L, number(run("SELECT count(*) AS n FROM germany_orders")), "bob's own");

		as("ana");
		assertEquals(2L, number(run("SELECT count(*) AS n FROM germany_orders")), "ana's still hers");
	}

	@Test
	void viewsAndChangedRows_stayInTheWorkingCopy_forTheNextSession() throws Exception {
		as("ana");
		run("CREATE VIEW france_orders AS SELECT * FROM \"Orders\" WHERE \"ShipCountry\" = 'France'");
		run("UPDATE \"Orders\" SET \"ShipCountry\" = 'France' WHERE \"OrderID\" = 2");
		assertEquals(2L, number(run("SELECT count(*) AS n FROM france_orders")));
		// several statements in one Run (a selection): the last one's rows
		assertEquals(1L, number(run("DELETE FROM \"Orders\" WHERE \"OrderID\" = 3;\nSELECT count(*) AS n FROM france_orders;")));

		sessions.closeAll(CO); // the session ends: its connection closes
		as("bob");
		assertEquals(1L, number(run("SELECT count(*) AS n FROM france_orders")), "the view and the rows, for anyone, later");
		try (Connection c = DriverManager.getConnection("jdbc:duckdb:"
				+ installation.resolve("db/datazeus/datasets/northwind-co/northwind_co.duckdb"),
				DatazeusDatasets.duckDbProperties("jdbc:duckdb:shipped", null, null))) {
			try (Statement s = c.createStatement(); java.sql.ResultSet rs = s.executeQuery(
					"SELECT count(*) FROM northwind_co_s.\"Orders\" WHERE \"ShipCountry\" = 'Germany'")) {
				rs.next();
				assertEquals(2, rs.getInt(1), "the shipped file is as it came");
			}
		}
	}

	/** The reset, with learners' sessions open on the copy: their work is gone, the shipped data back, the next Run works. */
	@Test
	void reset_closesTheSessions_andPutsTheDatasetBackAsItShipped() throws Exception {
		as("ana");
		run("CREATE TEMP TABLE mine AS SELECT 1 AS n");
		run("CREATE VIEW france_orders AS SELECT * FROM \"Orders\" WHERE \"ShipCountry\" = 'France'");
		run("UPDATE \"Orders\" SET \"ShipCountry\" = 'France'");
		as("bob");
		assertEquals(3L, number(run("SELECT count(*) AS n FROM france_orders")));
		assertEquals(Map.of("workingCopy", true, "shippedChanged", false), sessions.workingCopyOf(CO));

		sessions.reset(CO);

		as("ana");
		assertTrue(assertThrows(Exception.class, () -> run("SELECT * FROM mine")).getMessage().contains("mine"));
		assertTrue(assertThrows(Exception.class, () -> run("SELECT * FROM france_orders")).getMessage()
				.contains("france_orders"));
		assertEquals(2L, number(run("SELECT count(*) AS n FROM \"Orders\" WHERE \"ShipCountry\" = 'Germany'")),
				"the shipped rows");
		as("bob");
		assertEquals(3L, number(run("SELECT count(*) AS n FROM \"Orders\"")));
	}

	@Test
	void whatTheLessonsDoNotNeed_staysRefused() throws Exception {
		as("ana");
		for (String sql : List.of("ATTACH '/tmp/other.duckdb' AS other", "SET search_path = 'main'",
				"COPY \"Orders\" TO '/tmp/orders.csv'", "SELECT * FROM read_csv('/etc/passwd')",
				"INSTALL httpfs", "PRAGMA database_list", "CREATE TABLE x AS SELECT 1; LOAD httpfs"))
			assertThrows(IllegalArgumentException.class, () -> run(sql), sql);
		assertTrue(Files.notExists(installation.resolve("db/datazeus-working-copies/northwind-co/northwind_co.duckdb")),
				"refused before the dataset is opened");
	}

	/** Chat2DB (a machine token; a model writes its SQL): the read-only rules, on the same copy, beside the learner. */
	@Test
	void aMachineCaller_readsTheCopy_butChangesNothing() throws Exception {
		as("ana");
		run("CREATE VIEW france_orders AS SELECT * FROM \"Orders\" WHERE \"ShipCountry\" = 'France'");

		SecurityContextHolder.getContext().setAuthentication(mock(com.flowkraft.security.MachineTokens.Caller.class));
		IllegalArgumentException e = assertThrows(IllegalArgumentException.class,
				() -> run("DROP VIEW france_orders"));
		assertTrue(e.getMessage().contains("Only a single SELECT/WITH"), e.getMessage());
		assertEquals(1L, number(run("SELECT count(*) AS n FROM france_orders")), "it sees the learner's view");

		as("ana");
		assertEquals(1L, number(run("SELECT count(*) AS n FROM france_orders")), "still there");
	}

	@Test
	void anotherConnection_keepsTheReadOnlyRules() {
		as("ana");
		IllegalArgumentException e = assertThrows(IllegalArgumentException.class,
				() -> queries.executeAdHocQuery("db-my-own-duckdb", "CREATE VIEW v AS SELECT 1", null));
		assertTrue(e.getMessage().contains("Only a single SELECT/WITH"), e.getMessage());
	}

	private static void as(String user) {
		SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(user, null, List.of()));
	}

	private List<Map<String, Object>> run(String sql) throws Exception {
		return queries.executeAdHocQuery(CO, sql, null);
	}

	private static long number(List<Map<String, Object>> rows) throws SQLException {
		return ((Number) rows.get(0).values().iterator().next()).longValue();
	}
}
