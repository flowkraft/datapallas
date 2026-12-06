package com.flowkraft.connections;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.server.ResponseStatusException;

import com.flowkraft.iam.limits.LimitsService;
import com.flowkraft.queries.services.DatazeusSessions;
import com.flowkraft.security.MachineTokens;
import com.sourcekraft.documentburster.common.db.DatazeusDatasets;

/**
 * The reset of a DataZeus dataset from Mnemosyne's database bar ({@code /api/connections/{connectionId}/working-copy}
 * and {@code .../reset}): the learner's view gone, the shipped rows back, the state for the line next to the button; a
 * machine token refused the reset, and a caller whose plan does not allow the dataset both; any other connection, or a server without working copies, 404. A temporary
 * installation whose shipped Northwind Co is two orders.
 */
class DatazeusWorkingCopyControllerTest {

	private static final String CO = DatazeusDatasets.NORTHWIND_CO_SMALL;

	@TempDir
	Path installation;

	private String portableBefore;
	private DatazeusSessions sessions;
	private LimitsService limits;
	private DatazeusWorkingCopyController controller;

	@BeforeEach
	void theServerOfAnInstallation() throws Exception {
		Path shipped = installation.resolve("db/datazeus/datasets/northwind-co/northwind_co.duckdb");
		Files.createDirectories(shipped.getParent());
		try (Connection c = DriverManager.getConnection("jdbc:duckdb:" + shipped); Statement s = c.createStatement()) {
			s.execute("CREATE SCHEMA northwind_co_s");
			s.execute("CREATE TABLE northwind_co_s.\"Orders\" (\"OrderID\" INTEGER)");
			s.execute("INSERT INTO northwind_co_s.\"Orders\" VALUES (1), (2)");
		}
		portableBefore = System.getProperty("PORTABLE_EXECUTABLE_DIR");
		System.setProperty("PORTABLE_EXECUTABLE_DIR", installation.toString());
		DatazeusDatasets.useWorkingCopies(true);
		sessions = new DatazeusSessions();
		limits = mock(LimitsService.class);
		controller = new DatazeusWorkingCopyController(sessions, limits);
		SecurityContextHolder.getContext()
				.setAuthentication(new UsernamePasswordAuthenticationToken("ana", null, List.of()));
	}

	@AfterEach
	void backAsItWas() {
		sessions.destroy();
		SecurityContextHolder.clearContext();
		DatazeusDatasets.useWorkingCopies(false);
		if (portableBefore == null)
			System.clearProperty("PORTABLE_EXECUTABLE_DIR");
		else
			System.setProperty("PORTABLE_EXECUTABLE_DIR", portableBefore);
	}

	@Test
	void theReset_takesTheLearnersWorkAway_andSaysSo() throws Exception {
		assertEquals(Map.of("workingCopy", false, "shippedChanged", false), controller.workingCopy(CO).block(),
				"nothing run on it yet");
		sessions.run("ana", CO, "CREATE VIEW one AS SELECT * FROM \"Orders\" WHERE \"OrderID\" = 1", 0, 0);
		sessions.run("ana", CO, "DELETE FROM \"Orders\"", 0, 0);
		assertEquals(Map.of("workingCopy", true, "shippedChanged", false), controller.workingCopy(CO).block());

		assertEquals(Map.of("workingCopy", true, "shippedChanged", false), controller.reset(CO).block());

		Exception gone = assertThrows(Exception.class, () -> sessions.run("ana", CO, "SELECT * FROM one", 0, 0));
		assertTrue(gone.getMessage().contains("one"), gone.getMessage());
		assertEquals(2L, ((Number) sessions.run("ana", CO, "SELECT count(*) AS n FROM \"Orders\"", 0, 0).get(0).get("n"))
				.longValue(), "the shipped rows");
	}

	@Test
	void aMachineToken_mayLook_butNotReset() throws Exception {
		sessions.run("ana", CO, "CREATE VIEW one AS SELECT 1 AS n", 0, 0);
		SecurityContextHolder.getContext().setAuthentication(mock(MachineTokens.Caller.class));
		assertEquals(true, controller.workingCopy(CO).block().get("workingCopy"));
		assertEquals(HttpStatus.FORBIDDEN,
				assertThrows(ResponseStatusException.class, () -> controller.reset(CO)).getStatusCode());
		assertEquals(1L, ((Number) sessions.run("ana", CO, "SELECT n FROM one", 0, 0).get(0).get("n")).longValue());
	}

	@Test
	void aDatasetOutsideTheCallersPlan_isRefused() {
		RuntimeException refused = new RuntimeException("not in your plan");
		doThrow(refused).when(limits).assertConnectionAllowed(CO);
		assertEquals(refused, assertThrows(RuntimeException.class, () -> controller.reset(CO)));
		assertEquals(refused, assertThrows(RuntimeException.class, () -> controller.workingCopy(CO)));
	}

	@Test
	void anotherConnection_orAServerWithoutCopies_isNotFound() {
		assertEquals(HttpStatus.NOT_FOUND,
				assertThrows(ResponseStatusException.class, () -> controller.reset("db-my-own-duckdb")).getStatusCode());
		assertEquals(HttpStatus.NOT_FOUND, assertThrows(ResponseStatusException.class,
				() -> controller.workingCopy("db-my-own-duckdb")).getStatusCode());
		DatazeusDatasets.useWorkingCopies(false);
		assertEquals(HttpStatus.NOT_FOUND,
				assertThrows(ResponseStatusException.class, () -> controller.reset(CO)).getStatusCode());
		assertTrue(Files.notExists(installation.resolve("db/datazeus-working-copies/northwind-co/northwind_co.duckdb")));
	}
}
