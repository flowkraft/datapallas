package com.flowkraft.connections;

import java.io.File;
import java.io.IOException;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.lang.Nullable;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.flowkraft.common.ApiAreas;
import com.flowkraft.common.AppPaths;
import com.flowkraft.iam.limits.LimitSettings;
import com.flowkraft.iam.limits.LimitsService;
import com.flowkraft.queries.services.QueriesService;
import com.flowkraft.reports.ReportsService;
import com.sourcekraft.documentburster.utils.ReportSettingsFiles;
import com.sourcekraft.documentburster.utils.Utils;
import com.sourcekraft.documentburster.common.db.DatazeusDatasets;
import com.sourcekraft.documentburster.common.db.schema.SchemaInfo;
import com.sourcekraft.documentburster.common.oauth.OAuthFlowHelper;
import com.sourcekraft.documentburster.common.oauth.OAuthFlowHelper.TokenResult;
import com.sourcekraft.documentburster.common.security.SecretsCipher;
import com.sourcekraft.documentburster.common.settings.model.ConnectionFileInfo;
import com.sourcekraft.documentburster.common.settings.model.DocumentBursterConnectionDatabaseSettings;
import com.sourcekraft.documentburster.common.settings.model.DocumentBursterConnectionEmailSettings;
import com.sourcekraft.documentburster.common.settings.model.DocumentBursterSettings;
import com.sourcekraft.documentburster.common.settings.model.ServerDatabaseSettings;
import com.sourcekraft.documentburster.common.settings.model.ServerEmailSettings;

import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;

/**
 * REST API for managing database and email connections.
 *
 * <p>Connections are tenant-shared assets, not per-user ones, because they hold credentials: an
 * email password, a database password, an OAuth refresh token.
 *
 * <p>Two levels, and the split is between naming a connection and owning it. {@code REPORT_AUTHOR} may
 * <em>list and read</em> connections, because that is how a report, a cube or an exploration picks the
 * datasource it runs through — the responses are masked, so what an author sees is a name and a shape,
 * never a secret. Everything that creates, edits, deletes, tests or decrypts one is {@code ADMIN}:
 * those are the operations that hand a credential to somebody, use it to reach a remote system, or
 * quietly repoint an existing connection at a different one.
 *
 * <p>A {@code JOB_OPERATOR} reaches none of this. They run jobs that use connections; they never see
 * the connections themselves.
 */
@RestController
@RequestMapping(value = "/api/connections", produces = MediaType.APPLICATION_JSON_VALUE)
@PreAuthorize("hasRole('REPORT_AUTHOR')")
@Tag(name = ApiAreas.CONNECTIONS)
public class ConnectionsController {

	/** The saved descriptions of a database, by type. */
	private static final String METADATA_TYPE =
			"domain-grouped-schema, er-diagram, ubiquitous-language, information-schema or linked-tables";

	private static final Logger log = LoggerFactory.getLogger(ConnectionsController.class);
	private static final String PASSWORD_MASK = "******";
	private static final long EMITTER_TIMEOUT_MS = 6L * 60L * 1000L;

	private final ConnectionsService connectionsService;
	private final ReportsService reportsService;

	@Autowired
	private ObjectMapper objectMapper;

	@Autowired
	private LimitsService limitsService;

	@Autowired
	private QueriesService queriesService;

	/** In-flight OAuth flows: flowId → SSE emitter bound to the waiting Angular client. */
	private final ConcurrentHashMap<String, SseEmitter> flows = new ConcurrentHashMap<>();

	public ConnectionsController(ConnectionsService connectionsService, ReportsService reportsService) {
		this.connectionsService = connectionsService;
		this.reportsService = reportsService;
	}

	// ── OAuth DTOs ──────────────────────────────────────────────────────────────

	public record OAuthStartRequest(
			String provider,
			String tenantId,
			String clientId,
			String authorizeUrl,
			String tokenUrl,
			String scope) {}

	public record OAuthStartResponse(String flowId) {}

	public record OAuthEvent(
			String status,
			@Nullable String userEmail,
			@Nullable String refreshToken,
			@Nullable String error) {

		static OAuthEvent pending() { return new OAuthEvent("pending", null, null, null); }
		static OAuthEvent success(String email, String rt) { return new OAuthEvent("success", email, rt, null); }
		static OAuthEvent error(String msg) { return new OAuthEvent("error", null, null, msg); }
	}

	// ========== LIST ALL CONNECTIONS (V3.1) ==========

	/**
	 * The connections, of one type ({@code email} or {@code database}) or, without {@code type}, of both: the
	 * email connections first, as the CLI's {@code connection list} prints them.
	 */
	@Operation(summary = "The connections, of one type or of both")
	@GetMapping(consumes = MediaType.ALL_VALUE)
	public Flux<ConnectionFileInfo> listConnections(
			@Parameter(description = "email or database; without it, both") @RequestParam(required = false) @Nullable String type)
			throws Exception {
		if (type != null && !"email".equals(type) && !"database".equals(type))
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
					"type is email or database (or absent, for both), not " + type);
		Flux<ConnectionFileInfo> email = "database".equals(type) ? Flux.empty()
				: Flux.fromStream(reportsService.loadSettingsConnectionEmailAll());
		if ("email".equals(type))
			return email.doOnNext(this::maskConnectionFileInfoPasswords);
		// A limited author sees only the database connections their groups allow, so every picker
		// built on this list — reports, cubes, the Agora — offers only those. Read once: the
		// limits cannot change half-way down a list. The email connections are untouched, because
		// the limit is on databases.
		LimitSettings limits = limitsService.currentLimits();
		Flux<ConnectionFileInfo> database = Flux.fromStream(reportsService.loadSettingsConnectionDatabaseAll()
				.filter(info -> limits == null || limits.allowsConnection(info.connectionCode)));
		return email.concatWith(database).doOnNext(this::maskConnectionFileInfoPasswords);
	}

	// ========== LOAD SINGLE CONNECTION (V3.2) ==========

	@Operation(summary = "One connection's settings")
	@GetMapping(value = "/{connectionId}", consumes = MediaType.ALL_VALUE)
	public Mono<Object> loadConnection(@PathVariable String connectionId) throws Exception {
		limitsService.assertDatabaseConnectionAllowed(connectionId);
		// The Northwind samples (rbt-sample-...) are database connections too, and prepareConnectionFilePath writes a
		// sample's file on first use. Read as email they failed with "Email connection file not found" (a 500), which
		// the Agora's Chat2DB shows as "You are not allowed to use the connection".
		if (connectionId.startsWith("db-") || isSampleConnectionCode(connectionId)) {
			String fullPath = connectionsService.prepareConnectionFilePath(connectionId);
			DocumentBursterConnectionDatabaseSettings result = reportsService.loadSettingsConnectionDatabase(fullPath);
			if (result != null && result.connection != null && result.connection.databaseserver != null) {
				result.connection.databaseserver.userpassword = maskIfSecret(result.connection.databaseserver.userpassword);
			}
			return Mono.just(result);
		} else {
			String fullPath = connectionsService.resolveEmailConnectionPath(connectionId);
			DocumentBursterConnectionEmailSettings result = reportsService.loadSettingsConnectionEmail(fullPath);
			if (result != null && result.connection != null && result.connection.emailserver != null) {
				result.connection.emailserver.userpassword = maskIfSecret(result.connection.emailserver.userpassword);
				result.connection.emailserver.oauth2refreshtoken = maskIfSecret(result.connection.emailserver.oauth2refreshtoken);
			}
			return Mono.just(result);
		}
	}

	// ========== SAVE CONNECTION (V3.2) ==========

	/**
	 * Creates or overwrites a connection, credentials included — {@code ADMIN}.
	 *
	 * <p>A secret sent as the mask (the form shows it masked, and a field nobody touched comes back the same) is the
	 * saved one: of the file being saved, or, for a new connection, of {@code copyOf}, the connection it is a copy of
	 * (Duplicate). It is kept only while the server it goes to and the user stay the saved one's: a connection
	 * pointed at another server, by an edit or in a copy, has to be given its password again, or anyone who may save
	 * a connection could send the saved password to a server of their choice. Without a saved secret to keep, the
	 * answer is a 400: the mask itself is never stored as a secret.
	 */
	@PreAuthorize("hasRole('ADMIN')")
	@Operation(summary = "Creates or replaces a connection")
	@PutMapping(value = "/{connectionId}", consumes = MediaType.APPLICATION_JSON_VALUE)
	public Mono<ResponseEntity<Void>> saveConnection(
			@PathVariable String connectionId,
			@Parameter(description = "Duplicate: the connection this new one is a copy of; a secret sent masked is taken from it")
			@RequestParam(required = false) @Nullable String copyOf,
			@RequestBody Map<String, Object> body) throws Exception {
		if (isSampleConnectionCode(connectionId)) {
			log.warn("Refused to save sample connection (read-only): {}", connectionId);
			return Mono.just(ResponseEntity.status(HttpStatus.FORBIDDEN).<Void>build());
		}
		if (copyOf != null && !CONNECTION_ID.matcher(copyOf).matches())
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "copyOf is a connection id, not " + copyOf);
		if (connectionId.startsWith("db-")) {
			log.info("Saving database connection: {}", connectionId);
			DocumentBursterConnectionDatabaseSettings settings =
					objectMapper.convertValue(body, DocumentBursterConnectionDatabaseSettings.class);
			String fullPath = connectionsService.resolveDbConnectionPath(connectionId);
			ServerDatabaseSettings server = settings.connection != null ? settings.connection.databaseserver : null;
			if (server != null && PASSWORD_MASK.equals(server.userpassword)) {
				ServerDatabaseSettings saved = savedDatabaseServer(fullPath, copyOf);
				if (saved == null || !sameDatabaseServer(server, saved) || !isSavedSecret(saved.userpassword))
					throw secretNotGiven("password", connectionId);
				server.userpassword = saved.userpassword;
			}
			reportsService.saveSettingsConnectionDatabase(settings, fullPath);
		} else {
			log.info("Saving email connection: {}", connectionId);
			DocumentBursterConnectionEmailSettings settings =
					objectMapper.convertValue(body, DocumentBursterConnectionEmailSettings.class);
			String filePath = connectionsService.resolveEmailConnectionPath(connectionId);
			ServerEmailSettings server = settings.connection != null ? settings.connection.emailserver : null;
			boolean passwordMasked = server != null && PASSWORD_MASK.equals(server.userpassword);
			boolean refreshTokenMasked = server != null && PASSWORD_MASK.equals(server.oauth2refreshtoken);
			if (passwordMasked || refreshTokenMasked) {
				ServerEmailSettings saved = savedEmailServer(filePath, copyOf);
				boolean sameServer = saved != null && sameEmailServer(server, saved);
				if (passwordMasked) {
					if (!sameServer || !isSavedSecret(saved.userpassword))
						throw secretNotGiven("password", connectionId);
					server.userpassword = saved.userpassword;
				}
				if (refreshTokenMasked) {
					// the token is spent at the provider's token URL, and the mail it signs in goes to the SMTP server
					if (!sameServer || !sameOAuth2Client(server, saved) || !isSavedSecret(saved.oauth2refreshtoken))
						throw secretNotGiven("OAuth2 sign-in", connectionId);
					server.oauth2refreshtoken = saved.oauth2refreshtoken;
				}
			}
			reportsService.saveSettingsConnectionEmail(settings, filePath);
		}
		return Mono.just(ResponseEntity.ok().<Void>build());
	}

	/** What a connection id looks like (copyOf names a file: no folders, no "..") */
	private static final Pattern CONNECTION_ID = Pattern.compile("[A-Za-z0-9_-][A-Za-z0-9._-]*");

	/** The saved database server a masked password is kept from: the file being saved, else copyOf's; null if none. */
	private ServerDatabaseSettings savedDatabaseServer(String fullPath, @Nullable String copyOf) throws Exception {
		String from = fullPath;
		if (!new File(fullPath).exists()) {
			if (copyOf == null || copyOf.contains("..") || !(copyOf.startsWith("db-") || isSampleConnectionCode(copyOf)))
				return null;
			limitsService.assertDatabaseConnectionAllowed(copyOf);
			from = connectionsService.prepareConnectionFilePath(copyOf);
			if (from == null || !new File(from).exists())
				return null;
		}
		DocumentBursterConnectionDatabaseSettings saved = reportsService.loadSettingsConnectionDatabase(from);
		return saved != null && saved.connection != null ? saved.connection.databaseserver : null;
	}

	/** The saved email server a masked secret is kept from: the file being saved, else copyOf's; null if none. */
	private ServerEmailSettings savedEmailServer(String filePath, @Nullable String copyOf) throws Exception {
		String from = filePath;
		if (!new File(filePath).exists()) {
			if (copyOf == null || copyOf.contains("..") || copyOf.startsWith("db-") || isSampleConnectionCode(copyOf))
				return null;
			from = connectionsService.resolveEmailConnectionPath(copyOf);
			if (!new File(from).exists())
				return null;
		}
		DocumentBursterConnectionEmailSettings saved = reportsService.loadSettingsConnectionEmail(from);
		return saved != null && saved.connection != null ? saved.connection.emailserver : null;
	}

	/** The password goes where it went: the same host, port and URL (a JDBC URL names its host), the same user. */
	private static boolean sameDatabaseServer(ServerDatabaseSettings sent, ServerDatabaseSettings saved) {
		return trimmed(sent.host).equalsIgnoreCase(trimmed(saved.host)) && trimmed(sent.port).equals(trimmed(saved.port))
				&& trimmed(sent.url).equals(trimmed(saved.url)) && trimmed(sent.userid).equals(trimmed(saved.userid));
	}

	private static boolean sameEmailServer(ServerEmailSettings sent, ServerEmailSettings saved) {
		return trimmed(sent.host).equalsIgnoreCase(trimmed(saved.host)) && trimmed(sent.port).equals(trimmed(saved.port))
				&& trimmed(sent.userid).equals(trimmed(saved.userid));
	}

	private static boolean sameOAuth2Client(ServerEmailSettings sent, ServerEmailSettings saved) {
		return trimmed(sent.oauth2provider).equals(trimmed(saved.oauth2provider))
				&& trimmed(sent.oauth2clientid).equals(trimmed(saved.oauth2clientid))
				&& trimmed(sent.oauth2tenantid).equals(trimmed(saved.oauth2tenantid))
				&& trimmed(sent.oauth2tokenurl).equals(trimmed(saved.oauth2tokenurl));
	}

	private static String trimmed(@Nullable String value) {
		return value == null ? "" : value.trim();
	}

	/** A secret there is to keep: not empty, and not the mask a bad save stored before. */
	private static boolean isSavedSecret(@Nullable String value) {
		return value != null && !value.isEmpty() && !PASSWORD_MASK.equals(value);
	}

	private static ResponseStatusException secretNotGiven(String what, String connectionId) {
		return new ResponseStatusException(HttpStatus.BAD_REQUEST, "The " + what + " of " + connectionId
				+ " was not given: type it (a saved one is kept only for the same server and user)");
	}

	// ========== TEST CONNECTIONS (V3.3) ==========

	/**
	 * {@code ADMIN}. A test is not a read — it decrypts the stored credential and opens a real
	 * connection to a real remote system, and in the email case it sends a real message.
	 */
	@PreAuthorize("hasRole('ADMIN')")
	@Operation(summary = "Sends a test email through the connection")
	@PostMapping(value = "/{connectionId}/test-email",
	             consumes = { MediaType.APPLICATION_JSON_VALUE, MediaType.ALL_VALUE })
	public Mono<ResponseEntity<Map<String, Object>>> testEmailConnection(
			@PathVariable String connectionId,
			@RequestBody(required = false) Map<String, String> request) throws Throwable {
		boolean inline = request != null && "true".equals(request.get("inline"));
		log.info("Testing {} email connection: {}", inline ? "inline" : "standard", connectionId);
		if (inline) {
			connectionsService.testInlineEmailConnection(connectionId);
		} else {
			connectionsService.testEmailConnection(connectionId);
		}
		return Mono.just(ResponseEntity.ok(Map.<String, Object>of(
				"status", "success",
				"message", "Email connection test passed")));
	}

	@PreAuthorize("hasRole('ADMIN')")
	@Operation(summary = "Opens the database connection, to test it")
	@PostMapping(value = "/{connectionId}/test-database",
	             consumes = { MediaType.APPLICATION_JSON_VALUE, MediaType.ALL_VALUE })
	public Mono<ResponseEntity<Map<String, Object>>> testDatabaseConnection(
			@PathVariable String connectionId,
			@RequestBody(required = false) Map<String, String> request) throws Throwable {
		log.info("Testing database connection: {}", connectionId);
		connectionsService.testDatabaseConnection(connectionId);
		return Mono.just(ResponseEntity.ok(Map.<String, Object>of(
				"status", "success",
				"message", "Database connection test passed")));
	}

	// ========== TEST SMS (V3.4 — {id} added) ==========

	@PreAuthorize("hasRole('ADMIN')")
	@Operation(summary = "Sends a test SMS through the connection")
	@PostMapping(value = "/{connectionId}/test-sms", consumes = MediaType.APPLICATION_JSON_VALUE)
	public Mono<ResponseEntity<Map<String, Object>>> testSms(
			@PathVariable String connectionId,
			@RequestBody SmsTestRequest request) throws Exception {
		String reportId = request.reportId() == null || request.reportId().isBlank() ? "burst" : request.reportId();
		String settingsPath = ReportSettingsFiles.find(reportId);
		if (settingsPath == null)
			throw new ResponseStatusException(HttpStatus.NOT_FOUND, "No report " + reportId);
		log.info("Testing SMS for connection {}: from={}, to={}", connectionId, request.fromNumber(),
				request.toNumber());
		connectionsService.testSms(request.fromNumber(), request.toNumber(), settingsPath);
		return Mono.just(ResponseEntity.ok(Map.<String, Object>of(
				"status", "success",
				"message", "SMS test sent successfully")));
	}

	// ========== OAUTH FLOW (V3.6 — moved from /api/oauth/email/*) ==========

	/** The whole OAuth round trip is {@code ADMIN} — it ends with a refresh token stored on the connection. */
	@PreAuthorize("hasRole('ADMIN')")
	@Operation(summary = "Starts the OAuth sign-in that gives the connection its refresh token")
	@PostMapping(value = "/{connectionId}/oauth-sign-in",
	             consumes = MediaType.APPLICATION_JSON_VALUE,
	             produces = MediaType.APPLICATION_JSON_VALUE)
	public ResponseEntity<OAuthStartResponse> startOAuth(
			@PathVariable String connectionId,
			@RequestBody OAuthStartRequest req) {
		String flowId = UUID.randomUUID().toString();

		SseEmitter emitter = new SseEmitter(EMITTER_TIMEOUT_MS);
		flows.put(flowId, emitter);
		emitter.onCompletion(() -> flows.remove(flowId));
		emitter.onTimeout(() -> { flows.remove(flowId); emitter.complete(); });
		emitter.onError(e -> flows.remove(flowId));

		Thread worker = new Thread(() -> {
			try {
				emitter.send(SseEmitter.event().name("pending").data(OAuthEvent.pending()));
				log.info("Starting OAuth2 flow [{}] for connection={}, provider={}", flowId, connectionId, req.provider());
				TokenResult result = OAuthFlowHelper.runAuthCodeFlow(
						req.provider(), req.tenantId(), req.clientId(),
						req.authorizeUrl(), req.tokenUrl(), req.scope());
				emitter.send(SseEmitter.event()
						.name("success")
						.data(OAuthEvent.success(result.userEmail, result.refreshToken)));
				emitter.complete();
			} catch (Exception ex) {
				log.error("OAuth2 flow [{}] failed: {}", flowId, ex.getMessage());
				try {
					emitter.send(SseEmitter.event()
							.name("error")
							.data(OAuthEvent.error(ex.getMessage())));
				} catch (IOException ignored) {}
				emitter.complete();
			} finally {
				flows.remove(flowId);
			}
		}, "oauth-flow-" + flowId);
		worker.setDaemon(true);
		worker.start();

		return ResponseEntity.ok(new OAuthStartResponse(flowId));
	}

	@PreAuthorize("hasRole('ADMIN')")
	@Operation(summary = "The OAuth sign-in's progress, as server-sent events")
	@GetMapping(value = "/{connectionId}/oauth-flow/{flowId}/events",
	            produces = MediaType.TEXT_EVENT_STREAM_VALUE)
	public SseEmitter oauthEvents(@PathVariable String connectionId, @PathVariable String flowId) {
		SseEmitter emitter = flows.get(flowId);
		if (emitter != null) {
			return emitter;
		}
		SseEmitter dead = new SseEmitter(0L);
		try {
			dead.send(SseEmitter.event()
					.name("error")
					.data(OAuthEvent.error("Unknown flowId: " + flowId)));
		} catch (IOException ignored) {}
		dead.complete();
		return dead;
	}

	@PreAuthorize("hasRole('ADMIN')")
	@Operation(summary = "Cancels an OAuth sign-in")
	@PostMapping("/{connectionId}/oauth-flow/{flowId}/cancel")
	public ResponseEntity<Void> cancelOAuth(@PathVariable String connectionId, @PathVariable String flowId) {
		SseEmitter emitter = flows.remove(flowId);
		if (emitter != null) {
			try {
				emitter.send(SseEmitter.event()
						.name("error")
						.data(OAuthEvent.error("cancelled by user")));
			} catch (IOException ignored) {}
			emitter.complete();
		}
		return ResponseEntity.noContent().build();
	}

	// ========== DELETE / METADATA / REVEAL-PASSWORD (unchanged) ==========

	@PreAuthorize("hasRole('ADMIN')")
	@Operation(summary = "Deletes a connection")
	@DeleteMapping("/{connectionId}")
	public Mono<ResponseEntity<Void>> deleteConnection(@PathVariable String connectionId) throws Exception {
		log.info("Deleting connection: {}", connectionId);
		if (isSampleConnectionCode(connectionId)) {
			log.warn("Refused to delete sample connection (read-only): {}", connectionId);
			return Mono.just(ResponseEntity.status(HttpStatus.FORBIDDEN).<Void>build());
		}
		connectionsService.deleteConnection(connectionId);
		return Mono.just(ResponseEntity.ok().<Void>build());
	}

	/** The connection's schema: its tables and their columns, read from the database now. */
	@Operation(summary = "The database's tables and columns, read now")
	@GetMapping(value = "/{connectionId}/schema", consumes = MediaType.ALL_VALUE)
	public Mono<SchemaInfo> getSchema(@PathVariable String connectionId) throws Exception {
		log.info("Fetching schema for connection '{}'", connectionId);
		return Mono.just(queriesService.getSchema(connectionId));
	}

	@Operation(summary = "One saved description of the database: grouped schema, ER diagram, glossary, information schema or the links between tables a person told")
	@GetMapping(value = "/{connectionId}/metadata/{type}", consumes = MediaType.ALL_VALUE)
	public Mono<ResponseEntity<Map<String, String>>> getMetadata(
			@PathVariable String connectionId,
			@Parameter(description = METADATA_TYPE) @PathVariable String type) throws Exception {
		// The information schema, the table names, the ER diagram and the glossary of a connection
		// are that connection's schema under another name, and GET /api/connections/{connectionId}/schema refuses
		// a hidden one. Refusing it here too is what keeps "hidden" meaning hidden.
		limitsService.assertDatabaseConnectionAllowed(connectionId);
		String content = connectionsService.getMetadata(connectionId, type);
		if (content == null) {
			return Mono.just(ResponseEntity.ok(Map.of("exists", "false", "content", "")));
		}
		return Mono.just(ResponseEntity.ok(Map.of("exists", "true", "content", content)));
	}

	@PreAuthorize("hasRole('ADMIN')")
	@Operation(summary = "Saves one description of the database")
	@PutMapping(value = "/{connectionId}/metadata/{type}", consumes = MediaType.APPLICATION_JSON_VALUE)
	public Mono<ResponseEntity<Void>> saveMetadata(
			@PathVariable String connectionId,
			@Parameter(description = METADATA_TYPE) @PathVariable String type,
			@RequestBody Map<String, String> request) throws Exception {
		String content = request.get("content");
		connectionsService.saveMetadata(connectionId, type, content);
		return Mono.just(ResponseEntity.ok().<Void>build());
	}

	/**
	 * Decrypts a stored secret and returns it in clear text. The single most sensitive endpoint in the
	 * API — an REPORT_AUTHOR who could call this would hold every credential in the tenant.
	 */
	@PreAuthorize("hasRole('ADMIN')")
	@Operation(summary = "The connection's stored password, in clear text")
	@PostMapping(value = "/{connectionId}/reveal-password")
	public Mono<ResponseEntity<Map<String, String>>> revealPassword(
			@PathVariable String connectionId,
			@RequestBody Map<String, String> request) throws Exception {
		String field = request.get("field");
		String reportId = request.get("reportId");

		final String configPath;
		if (reportId != null && !reportId.isEmpty()) {
			String reportsPath = "config/reports/" + reportId + "/settings.xml";
			if (new File(Utils.resolvePathAgainstPortableDir(reportsPath)).exists()) {
				configPath = reportsPath;
			} else {
				String samplesPath = "config/samples/" + reportId + "/settings.xml";
				if (new File(Utils.resolvePathAgainstPortableDir(samplesPath)).exists()) {
					configPath = samplesPath;
				} else if ("burst".equals(reportId)) {
					configPath = "config/burst/settings.xml";
				} else {
					configPath = reportsPath;
				}
			}
		} else {
			configPath = null;
		}

		SecretsCipher cipher = SecretsCipher.getInstance(AppPaths.PORTABLE_EXECUTABLE_DIR_PATH);
		String encryptedValue = null;

		if ("authtoken".equals(field) || "accountsid".equals(field) || "proxypassword".equals(field)) {
			if (configPath == null || configPath.isEmpty()) {
				return Mono.just(ResponseEntity.badRequest()
						.body(Map.of("error", "configPath is required for field: " + field)));
			}
			String fullPath = Utils.resolvePathAgainstPortableDir(configPath.replaceFirst("^/", ""));
			DocumentBursterSettings dbSettings = reportsService.loadSettings(fullPath);

			if ("authtoken".equals(field)
					&& dbSettings.settings.smssettings != null
					&& dbSettings.settings.smssettings.twilio != null) {
				encryptedValue = dbSettings.settings.smssettings.twilio.authtoken;
			} else if ("accountsid".equals(field)
					&& dbSettings.settings.smssettings != null
					&& dbSettings.settings.smssettings.twilio != null) {
				encryptedValue = dbSettings.settings.smssettings.twilio.accountsid;
			} else if ("proxypassword".equals(field)
					&& dbSettings.settings.simplejavamail != null
					&& dbSettings.settings.simplejavamail.proxy != null) {
				encryptedValue = dbSettings.settings.simplejavamail.proxy.password;
			}
		} else {
			String dbConnPath = Utils.resolvePathAgainstPortableDir(
					"config/connections/" + connectionId + "/" + connectionId + ".xml");
			if (new File(dbConnPath).exists()) {
				DocumentBursterConnectionDatabaseSettings dbConn = reportsService
						.loadSettingsConnectionDatabase(dbConnPath);
				encryptedValue = dbConn.connection.databaseserver.userpassword;
			} else {
				String emlConnPath = Utils.resolvePathAgainstPortableDir(
						"config/connections/" + connectionId + ".xml");
				if (new File(emlConnPath).exists()) {
					DocumentBursterConnectionEmailSettings emlConn = reportsService
							.loadSettingsConnectionEmail(emlConnPath);
					encryptedValue = emlConn.connection.emailserver.userpassword;
				} else if (configPath != null && !configPath.isEmpty()) {
					String fullPath = Utils.resolvePathAgainstPortableDir(configPath.replaceFirst("^/", ""));
					DocumentBursterSettings dbSettings = reportsService.loadSettings(fullPath);
					if (dbSettings.settings.emailserver != null) {
						encryptedValue = dbSettings.settings.emailserver.userpassword;
					}
				}
			}
		}

		if (encryptedValue == null || encryptedValue.isEmpty()) {
			return Mono.just(ResponseEntity.ok(Map.of("password", "")));
		}

		String decrypted = cipher.decrypt(encryptedValue);
		return Mono.just(ResponseEntity.ok(Map.of("password", decrypted)));
	}

	// ========== PRIVATE HELPERS ==========

	private static boolean isSampleConnectionCode(String connectionId) {
		if (connectionId == null) return false;
		String lower = connectionId.trim().toLowerCase();
		return lower.contains("rbt-sample-northwind-sqlite-4f2")
				|| lower.contains("rbt-sample-northwind-duckdb-4f2")
				|| lower.contains("rbt-sample-northwind-clickhouse-4f2")
				|| DatazeusDatasets.isDatazeusCode(lower); // the DataZeus datasets: read-only too
	}

	private String maskIfSecret(String value) {
		return com.flowkraft.security.SecretMask.of(value);
	}

	private void maskConnectionFileInfoPasswords(ConnectionFileInfo connFileInfo) {
		if (connFileInfo == null) return;
		if (connFileInfo.emailserver != null) {
			connFileInfo.emailserver.userpassword = maskIfSecret(connFileInfo.emailserver.userpassword);
		}
		if (connFileInfo.dbserver != null) {
			connFileInfo.dbserver.userpassword = maskIfSecret(connFileInfo.dbserver.userpassword);
		}
	}
}
