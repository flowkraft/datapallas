package com.flowkraft.connections;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpStatus;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.server.ResponseStatusException;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.flowkraft.iam.limits.LimitsService;
import com.flowkraft.reports.ReportsService;
import com.sourcekraft.documentburster.common.settings.model.ConnectionDatabaseSettings;
import com.sourcekraft.documentburster.common.settings.model.ConnectionEmailSettings;
import com.sourcekraft.documentburster.common.settings.model.DocumentBursterConnectionDatabaseSettings;
import com.sourcekraft.documentburster.common.settings.model.DocumentBursterConnectionEmailSettings;
import com.sourcekraft.documentburster.common.settings.model.ServerDatabaseSettings;
import com.sourcekraft.documentburster.common.settings.model.ServerEmailSettings;

/**
 * PUT /api/connections/{id}: a secret sent as the mask (the form shows it masked) is the saved one, of the file being
 * saved or, for a Duplicate, of copyOf's, while the server and the user stay the same; else a 400, the mask itself is
 * never stored. Before copyOf a copy stored the literal mask as its password (f14c385d).
 */
class ConnectionsControllerSaveConnectionTest {

	private static final String MASK = "******";
	private static final String SAVED = "ENC(saved-password)";
	private static final String SAVED_TOKEN = "ENC(saved-refresh-token)";

	@TempDir
	Path dir;

	private final ConnectionsService connections = mock(ConnectionsService.class);
	private final ReportsService reports = mock(ReportsService.class);

	// ── database ──

	@Test
	void aDuplicateOnTheSameServerGetsTheSourcesSavedPassword() throws Exception {
		databaseSource("db-sales-postgres", database("db.example.com", "5432", "sales", SAVED));
		String copy = databaseFile("db-sales-copy-postgres", false);

		save("db-sales-copy-postgres", "db-sales-postgres", database("db.example.com", "5432", "sales", MASK));

		assertEquals(SAVED, savedDatabase(copy).userpassword);
	}

	@Test
	void aDuplicatePointedAtAnotherHostIsRefusedAndNothingIsSaved() throws Exception {
		databaseSource("db-sales-postgres", database("db.example.com", "5432", "sales", SAVED));
		databaseFile("db-sales-copy-postgres", false);

		assertBadRequest(() -> save("db-sales-copy-postgres", "db-sales-postgres",
				database("their-server.example.org", "5432", "sales", MASK)));

		verify(reports, never()).saveSettingsConnectionDatabase(any(), anyString());
	}

	@Test
	void aDuplicateAsAnotherUserIsRefused() throws Exception {
		databaseSource("db-sales-postgres", database("db.example.com", "5432", "sales", SAVED));
		databaseFile("db-sales-copy-postgres", false);

		assertBadRequest(() -> save("db-sales-copy-postgres", "db-sales-postgres",
				database("db.example.com", "5432", "postgres", MASK)));
	}

	@Test
	void aMaskedPasswordWithNothingToKeepItFromIsRefused() throws Exception {
		databaseFile("db-new-postgres", false);

		assertBadRequest(() -> save("db-new-postgres", null, database("db.example.com", "5432", "sales", MASK)));

		verify(reports, never()).saveSettingsConnectionDatabase(any(), anyString());
	}

	@Test
	void anEditOnTheSameServerKeepsItsPassword() throws Exception {
		String file = databaseFile("db-sales-postgres", true);
		when(reports.loadSettingsConnectionDatabase(file)).thenReturn(database("db.example.com", "5432", "sales", SAVED));

		save("db-sales-postgres", null, database("db.example.com", "5432", "sales", MASK));

		assertEquals(SAVED, savedDatabase(file).userpassword);
	}

	@Test
	void anEditThatPointsTheConnectionAtAnotherPortMustRetypeThePassword() throws Exception {
		String file = databaseFile("db-sales-postgres", true);
		when(reports.loadSettingsConnectionDatabase(file)).thenReturn(database("db.example.com", "5432", "sales", SAVED));

		assertBadRequest(() -> save("db-sales-postgres", null, database("db.example.com", "5433", "sales", MASK)));
	}

	@Test
	void aPasswordTypedForAnotherServerIsSavedAsTyped() throws Exception {
		String file = databaseFile("db-sales-postgres", true);
		when(reports.loadSettingsConnectionDatabase(file)).thenReturn(database("db.example.com", "5432", "sales", SAVED));

		save("db-sales-postgres", null, database("db2.example.com", "5432", "sales", "typed-password"));

		assertEquals("typed-password", savedDatabase(file).userpassword);
	}

	@Test
	void theMaskIsNeverStoredEvenWhenTheSourceHoldsIt() throws Exception {
		// a copy saved before this fix holds the literal mask
		databaseSource("db-old-copy-postgres", database("db.example.com", "5432", "sales", MASK));
		databaseFile("db-new-copy-postgres", false);

		assertBadRequest(() -> save("db-new-copy-postgres", "db-old-copy-postgres",
				database("db.example.com", "5432", "sales", MASK)));
	}

	@Test
	void aCopyOfThatIsNotAConnectionIdIsRefused() throws Exception {
		databaseFile("db-new-postgres", false);

		assertBadRequest(() -> save("db-new-postgres", "../../other/db-sales-postgres",
				database("db.example.com", "5432", "sales", MASK)));
	}

	// ── email ──

	@Test
	void anEmailDuplicateOnTheSameServerGetsTheSourcesPasswordAndRefreshToken() throws Exception {
		emailSource("eml-office", email("smtp.example.com", "587", "reports@example.com", SAVED, SAVED_TOKEN, "https://login.example.com/token"));
		String copy = emailFile("eml-office-copy", false);

		save("eml-office-copy", "eml-office",
				email("smtp.example.com", "587", "reports@example.com", MASK, MASK, "https://login.example.com/token"));

		ServerEmailSettings saved = savedEmail(copy);
		assertEquals(SAVED, saved.userpassword);
		assertEquals(SAVED_TOKEN, saved.oauth2refreshtoken);
	}

	@Test
	void anEmailDuplicatePointedAtAnotherSmtpServerIsRefused() throws Exception {
		emailSource("eml-office", email("smtp.example.com", "587", "reports@example.com", SAVED, "", ""));
		emailFile("eml-office-copy", false);

		assertBadRequest(() -> save("eml-office-copy", "eml-office",
				email("smtp.their-server.example.org", "587", "reports@example.com", MASK, "", "")));

		verify(reports, never()).saveSettingsConnectionEmail(any(), anyString());
	}

	@Test
	void anEmailRefreshTokenIsNotSpentAtAnotherTokenUrl() throws Exception {
		emailSource("eml-office", email("smtp.example.com", "587", "reports@example.com", "", SAVED_TOKEN, "https://login.example.com/token"));
		emailFile("eml-office-copy", false);

		assertBadRequest(() -> save("eml-office-copy", "eml-office",
				email("smtp.example.com", "587", "reports@example.com", "", MASK, "https://their-server.example.org/token")));
	}

	@Test
	void anEmailMaskedPasswordWithNothingToKeepItFromIsRefused() throws Exception {
		emailFile("eml-new", false);

		assertBadRequest(() -> save("eml-new", null, email("smtp.example.com", "587", "reports@example.com", MASK, "", "")));
	}

	// ── helpers ──

	private void save(String connectionId, String copyOf, Object settings) throws Exception {
		@SuppressWarnings("unchecked")
		Map<String, Object> body = new ObjectMapper().convertValue(settings, Map.class);
		controller().saveConnection(connectionId, copyOf, body).block();
	}

	private static void assertBadRequest(org.junit.jupiter.api.function.Executable save) {
		ResponseStatusException refused = assertThrows(ResponseStatusException.class, save);
		assertEquals(HttpStatus.BAD_REQUEST.value(), refused.getStatusCode().value());
	}

	private ConnectionsController controller() {
		ConnectionsController controller = new ConnectionsController(connections, reports);
		ReflectionTestUtils.setField(controller, "limitsService", mock(LimitsService.class));
		ReflectionTestUtils.setField(controller, "objectMapper", new ObjectMapper());
		return controller;
	}

	private String databaseFile(String connectionId, boolean exists) throws Exception {
		String path = file(connectionId, exists);
		when(connections.resolveDbConnectionPath(connectionId)).thenReturn(path);
		return path;
	}

	private void databaseSource(String connectionId, DocumentBursterConnectionDatabaseSettings saved) throws Exception {
		String path = file(connectionId, true);
		when(connections.prepareConnectionFilePath(connectionId)).thenReturn(path);
		when(reports.loadSettingsConnectionDatabase(path)).thenReturn(saved);
	}

	private String emailFile(String connectionId, boolean exists) throws Exception {
		String path = file(connectionId, exists);
		when(connections.resolveEmailConnectionPath(connectionId)).thenReturn(path);
		return path;
	}

	private void emailSource(String connectionId, DocumentBursterConnectionEmailSettings saved) throws Exception {
		String path = emailFile(connectionId, true);
		when(reports.loadSettingsConnectionEmail(path)).thenReturn(saved);
	}

	private String file(String connectionId, boolean exists) throws Exception {
		File file = dir.resolve(connectionId + ".xml").toFile();
		if (exists)
			Files.writeString(file.toPath(), "<documentburster/>");
		return file.getPath();
	}

	private ServerDatabaseSettings savedDatabase(String path) throws Exception {
		ArgumentCaptor<DocumentBursterConnectionDatabaseSettings> saved =
				ArgumentCaptor.forClass(DocumentBursterConnectionDatabaseSettings.class);
		verify(reports).saveSettingsConnectionDatabase(saved.capture(), org.mockito.ArgumentMatchers.eq(path));
		return saved.getValue().connection.databaseserver;
	}

	private ServerEmailSettings savedEmail(String path) throws Exception {
		ArgumentCaptor<DocumentBursterConnectionEmailSettings> saved =
				ArgumentCaptor.forClass(DocumentBursterConnectionEmailSettings.class);
		verify(reports).saveSettingsConnectionEmail(saved.capture(), org.mockito.ArgumentMatchers.eq(path));
		return saved.getValue().connection.emailserver;
	}

	private static DocumentBursterConnectionDatabaseSettings database(String host, String port, String user, String password) {
		ServerDatabaseSettings server = new ServerDatabaseSettings();
		server.type = "postgres";
		server.host = host;
		server.port = port;
		server.database = "sales";
		server.userid = user;
		server.userpassword = password;
		DocumentBursterConnectionDatabaseSettings settings = new DocumentBursterConnectionDatabaseSettings();
		settings.connection = new ConnectionDatabaseSettings();
		settings.connection.databaseserver = server;
		return settings;
	}

	private static DocumentBursterConnectionEmailSettings email(String host, String port, String user, String password,
			String refreshToken, String tokenUrl) {
		ServerEmailSettings server = new ServerEmailSettings();
		server.host = host;
		server.port = port;
		server.userid = user;
		server.userpassword = password;
		server.oauth2provider = tokenUrl.isEmpty() ? "NONE" : "GENERIC";
		server.oauth2clientid = tokenUrl.isEmpty() ? "" : "datapallas";
		server.oauth2tokenurl = tokenUrl;
		server.oauth2refreshtoken = refreshToken;
		DocumentBursterConnectionEmailSettings settings = new DocumentBursterConnectionEmailSettings();
		settings.connection = new ConnectionEmailSettings();
		settings.connection.emailserver = server;
		return settings;
	}
}
