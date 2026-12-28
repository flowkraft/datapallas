package com.sourcekraft.documentburster.cli;

import static org.junit.Assert.assertEquals;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.PrintStream;
import java.nio.file.Files;

import org.junit.After;
import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import com.sourcekraft.documentburster.MainProgram;

import picocli.CommandLine;

/**
 * The commands that answer {@code --json} with a list: the list on one line, the only thing datapallas.sh and
 * datapallas.bat show on the screen.
 */
public class JsonAnswersTest {

	@Rule
	public TemporaryFolder installation = new TemporaryFolder();

	private File connections;

	@Before
	public void anInstallationWithoutConnections() throws Exception {
		connections = installation.newFolder("config", "connections");
		installation.newFolder("temp");
		System.setProperty("PORTABLE_EXECUTABLE_DIR", installation.getRoot().getPath());
	}

	@After
	public void leavesIt() {
		System.clearProperty("PORTABLE_EXECUTABLE_DIR");
	}

	@Test
	public void connectionListAnswersWithTheConnections() throws Exception {
		assertEquals("[]", answerOf("connection", "list", "--json"));

		// when
		new File(connections, "db-northwind").mkdir();
		new File(connections, "eml-contact.xml").createNewFile();

		// then
		assertEquals("[{\"id\":\"db-northwind\",\"type\":\"database\"},{\"id\":\"eml-contact\",\"type\":\"email\"}]",
				answerOf("connection", "list", "--json"));
	}

	@Test
	public void connectionRunSqlAnswersWithTheRows() throws Exception {
		// given
		File connection = new File(connections, "db-small/db-small.xml");
		connection.getParentFile().mkdir();
		Files.writeString(connection.toPath(), "<documentburster><connection><code>db-small</code><name>Small</name>"
				+ "<databaseserver><type>sqlite</type><driver>org.sqlite.JDBC</driver><url>jdbc:sqlite::memory:</url>"
				+ "</databaseserver></connection></documentburster>");

		// then
		assertEquals("[{\"one\":1,\"name\":\"a\"},{\"one\":2,\"name\":null}]", answerOf("connection", "run-sql",
				"--connection-id", "db-small", "-q", "SELECT 1 AS one, 'a' AS name UNION ALL SELECT 2, NULL", "--json"));
		assertEquals("[]", answerOf("connection", "run-sql", "--connection-id", "db-small", "-q",
				"SELECT 1 AS one WHERE 1 = 0", "--json"));
	}

	/** What the command prints. */
	private static String answerOf(String... args) {
		PrintStream screen = System.out;
		ByteArrayOutputStream printed = new ByteArrayOutputStream();
		System.setOut(new PrintStream(printed));
		try {
			assertEquals(0, new CommandLine(new MainProgram()).execute(args));
		} finally {
			System.setOut(screen);
		}
		return printed.toString().trim();
	}
}
