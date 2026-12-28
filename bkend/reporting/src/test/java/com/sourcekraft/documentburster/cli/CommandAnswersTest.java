package com.sourcekraft.documentburster.cli;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.PrintStream;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.net.InetSocketAddress;
import java.nio.file.Files;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.List;
import java.util.stream.Stream;

import org.junit.After;
import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import com.sourcekraft.documentburster.DocumentBurster;
import com.sourcekraft.documentburster.common.settings.Settings;
import com.sun.net.httpserver.HttpServer;

/**
 * What a command shows on the screen: its answer in words, or with {@code --json} one line of JSON, the same shape for
 * every command; and why it failed.
 */
public class CommandAnswersTest {

	@Rule
	public TemporaryFolder installation = new TemporaryFolder();

	private final String installationBefore = Settings.PORTABLE_EXECUTABLE_DIR_PATH;

	private File connections;

	private HttpServer server;

	/** What the server answers, and what it was asked. */
	private int status = 200;
	private String body = "";
	private String asked;

	@Before
	public void anInstallationAndItsServer() throws Exception {
		server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
		server.createContext("/", exchange -> {
			asked = exchange.getRequestMethod() + " " + exchange.getRequestURI() + " "
					+ new String(exchange.getRequestBody().readAllBytes(), UTF_8);
			byte[] answer = body.getBytes(UTF_8);
			exchange.sendResponseHeaders(status, answer.length == 0 ? -1 : answer.length);
			exchange.getResponseBody().write(answer);
			exchange.close();
		});
		server.start();
		connections = installation.newFolder("config", "connections");
		installation.newFolder("temp");
		Files.writeString(installation.newFolder("config", "_internal").toPath().resolve("settings.xml"),
				"<documentburster><settings><backendurl>http://127.0.0.1:" + server.getAddress().getPort()
						+ "/api</backendurl></settings></documentburster>");
		System.setProperty("PORTABLE_EXECUTABLE_DIR", installation.getRoot().getPath());
		Settings.PORTABLE_EXECUTABLE_DIR_PATH = installation.getRoot().getPath();
	}

	@After
	public void leavesThem() {
		server.stop(0);
		System.clearProperty("PORTABLE_EXECUTABLE_DIR");
		Settings.PORTABLE_EXECUTABLE_DIR_PATH = installationBefore;
	}

	@Test
	public void theConnections() throws Throwable {
		assertEquals("No connections configured.", answerOf("connection", "list"));
		assertEquals("{\"status\":\"ok\",\"details\":[]}", answerOf("connection", "list", "--json"));

		// when
		new File(connections, "db-northwind").mkdir();
		new File(connections, "eml-contact.xml").createNewFile();

		// then
		assertEquals(List.of("id            type      ", "------------  --------  ", "db-northwind  database  ",
				"eml-contact   email     "), answerOf("connection", "list").lines().toList());
		assertEquals("{\"status\":\"ok\",\"details\":[{\"id\":\"db-northwind\",\"type\":\"database\"},"
				+ "{\"id\":\"eml-contact\",\"type\":\"email\"}]}", answerOf("connection", "list", "--json"));
	}

	@Test
	public void theRowsOfAQuery() throws Throwable {
		// given
		File connection = new File(connections, "db-small/db-small.xml");
		connection.getParentFile().mkdir();
		Files.writeString(connection.toPath(), "<documentburster><connection><code>db-small</code><name>Small</name>"
				+ "<databaseserver><type>sqlite</type><driver>org.sqlite.JDBC</driver><url>jdbc:sqlite::memory:</url>"
				+ "</databaseserver></connection></documentburster>");
		String[] query = { "connection", "run-sql", "--connection-id", "db-small", "-q",
				"SELECT 1 AS one, 'a' AS name UNION ALL SELECT 2, NULL", "--format", "csv" };
		String[] quoted = { "connection", "run-sql", "--connection-id", "db-small", "-q", "SELECT 'a \"b\"' AS name" };
		File file = new File(installation.getRoot(), "rows.csv");

		// then
		assertEquals("one,name\n1,a\n2,", answerOf(query));
		assertEquals("{\"status\":\"ok\",\"details\":[{\"one\":1,\"name\":\"a\"},{\"one\":2,\"name\":null}]}",
				answerOf(and(query, "--json")));
		assertEquals("Written 2 rows to " + file, answerOf(and(query, "--out", file.getPath())));
		assertEquals("one,name\n1,a\n2,\n", Files.readString(file.toPath()));
		assertEquals("name\n\"a \"\"b\"\"\"", answerOf(and(quoted, "--format", "csv")));
	}

	@Test
	public void theDatesOfARowInJson() throws Exception {
		assertEquals("[\"2026-12-28\",\"2026-12-28T10:11\",\"2026-12-28\",\"2026-12-28 10:11:12.0\"]",
				JsonOutputMixin.MAPPER.writeValueAsString(List.of(LocalDate.of(2026, 12, 28),
						LocalDateTime.of(2026, 12, 28, 10, 11), java.sql.Date.valueOf("2026-12-28"),
						Timestamp.valueOf("2026-12-28 10:11:12"))));
	}

	@Test
	public void theTokens() throws Throwable {
		body = "{\"name\":\"nightly\",\"role\":\"JOB_OPERATOR\",\"token\":\"dpt_1\"}";
		String[] issue = { "system", "token", "issue", "--name", "nightly", "--role", "JOB_OPERATOR" };
		assertEquals("Token nightly (JOB_OPERATOR):\n  dpt_1\nShown this once: put it where its caller reads it.",
				answerOf(issue));
		assertTrue(asked, asked.startsWith("POST /api/iam/tokens {"));
		assertEquals("{\"status\":\"ok\",\"details\":" + body + "}", answerOf(and(issue, "--json")));

		body = "[{\"name\":\"nightly\",\"role\":\"JOB_OPERATOR\",\"createdAt\":\"2026-12-28T20:00:00Z\",\"lastUsedAt\":null}]";
		assertEquals("nightly  JOB_OPERATOR  created 2026-12-28T20:00:00Z  last used never",
				answerOf("system", "token", "list"));
		assertEquals("{\"status\":\"ok\",\"details\":" + body + "}", answerOf("system", "token", "list", "--json"));

		status = 204;
		body = "";
		assertEquals("Revoked nightly", answerOf("system", "token", "revoke", "--name", "nightly"));
		assertEquals("DELETE /api/iam/tokens/nightly ", asked);
		assertTrue(answerOf("system", "token", "revoke", "--name", "nightly", "--json")
				.startsWith("{\"status\":\"ok\",\"details\":{"));
	}

	@Test
	public void theServicesOfThisInstallation() throws Throwable {
		// given
		body = "[{\"name\":\"northwind-postgres\",\"status\":\"running\",\"foreign\":false},"
				+ "{\"name\":\"grails-playground\",\"status\":\"starting\",\"foreign\":false},"
				+ "{\"name\":\"somebody-elses\",\"status\":\"running\",\"foreign\":true}]";

		// then
		assertEquals("northwind-postgres  running\ngrails-playground  starting", answerOf("system", "service", "status"));
		assertEquals("GET /api/system/services/status?forceProbe=true ", asked);
		assertEquals("northwind-postgres  running", answerOf("system", "service", "status", "northwind"));
		assertEquals("No services are running", answerOf("system", "service", "status", "clickhouse"));
	}

	@Test
	public void whyACommandFailed() throws Throwable {
		status = 409;
		body = "{\"error\":\"Conflict\",\"message\":\"A live token is named 'nightly'\"}";
		String[] issue = { "system", "token", "issue", "--name", "nightly", "--role", "JOB_OPERATOR" };
		assertFails(1, "Error: The server answered 409: A live token is named 'nightly'\nMore in logs/errors.log", "", issue);
		assertFails(1, "", "{\"status\":\"error\",\"message\":\"The server answered 409: A live token is named 'nightly'\"}",
				and(issue, "--json"));

		status = 404;
		body = "";
		assertFails(1, "Error: Job not found: 42\nMore in logs/errors.log", "", "job", "status", "--job-id", "42");

		server.stop(0);
		assertFails(1, "Error: DataPallas does not answer at http://127.0.0.1:" + server.getAddress().getPort()
				+ "/api: this command needs it running\nMore in logs/errors.log", "", "system", "token", "list");
	}

	@Test
	public void whatIsWrongWithTheCommandLine() throws Throwable {
		assertFails(2, "", "{\"status\":\"error\",\"message\":\"Missing required option: '--name=<name>'\"}", "system", "token",
				"revoke", "--json");

		Screen screen = run("system", "token", "revoke");
		assertEquals(2, screen.exitCode);
		assertTrue(screen.errors, screen.errors.startsWith("Error: Missing required option: '--name=<name>'"));
		assertTrue(screen.errors, screen.errors.contains("Usage: DataPallas system token revoke"));
	}

	private static String[] and(String[] args, String... more) {
		return Stream.of(args, more).flatMap(Arrays::stream).toArray(String[]::new);
	}

	private static String answerOf(String... args) throws Throwable {
		Screen screen = run(args);
		assertEquals(screen.errors, 0, screen.exitCode);
		assertEquals("", screen.errors);
		return screen.answer;
	}

	private static void assertFails(int exitCode, String errors, String answer, String... args) throws Throwable {
		Screen screen = run(args);
		assertEquals(exitCode, screen.exitCode);
		assertEquals(errors, screen.errors);
		assertEquals(answer, screen.answer);
	}

	/** What the command left on the screen. */
	private static class Screen {
		int exitCode;
		String answer;
		String errors;
	}

	private static Screen run(String... args) throws Throwable {
		Screen screen = new Screen();
		PrintStream before = System.err;
		ByteArrayOutputStream errors = new ByteArrayOutputStream();
		StringWriter answer = new StringWriter();
		System.setErr(new PrintStream(errors, true));
		try {
			screen.exitCode = DocumentBurster.execute(args, new PrintWriter(answer, true));
		} finally {
			System.setErr(before);
		}
		screen.answer = shown(answer.toString());
		screen.errors = shown(errors.toString());
		return screen;
	}

	/** The lines as a person sees them, without the last one's end. */
	private static String shown(String printed) {
		return printed.replace("\r\n", "\n").replaceFirst("\n$", "");
	}
}
