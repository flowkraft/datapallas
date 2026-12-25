package com.flowkraft.connections;

import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;

import org.apache.commons.io.FileUtils;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Service;

import com.flowkraft.common.AppPaths;
import com.flowkraft.jobs.services.JobExecutionService;
import com.sourcekraft.documentburster.utils.Utils;
import com.flowkraft.reports.ReportsService;
import com.sourcekraft.documentburster.job.CliJob;
import com.sourcekraft.documentburster.common.db.DatazeusDatasets;
import com.sourcekraft.documentburster.common.settings.model.DocumentBursterConnectionDatabaseSettings;
import com.sourcekraft.documentburster.common.settings.model.DocumentBursterConnectionEmailSettings;

import jakarta.xml.bind.JAXBContext;
import jakarta.xml.bind.Marshaller;
import java.io.FileOutputStream;
import java.io.OutputStream;

/**
 * Service for managing database and email connections.
 * Handles CRUD operations, connection testing, and metadata file management.
 */
@Service
public class ConnectionsService {

	private static final Logger log = LoggerFactory.getLogger(ConnectionsService.class);

	@org.springframework.beans.factory.annotation.Autowired
	private JobExecutionService jobExecutionService;

	@org.springframework.beans.factory.annotation.Autowired
	private ReportsService reportsService;

	private String getConnectionsDir() {
		return Utils.resolvePathAgainstPortableDir("config/connections");
	}

	/**
	 * Returns true if the given connectionId is one of the synthesized
	 * in-memory sample connections (Northwind on SQLite/DuckDB/ClickHouse), or a DataZeus dataset
	 * (DatazeusDatasets: Mnemosyne's chat page lists them).
	 * Mirrors the same check in {@code ConnectionsController.isSampleConnectionCode}.
	 */
	private static boolean isSampleConnectionCode(String connectionId) {
		if (connectionId == null) return false;
		String lower = connectionId.trim().toLowerCase();
		return lower.contains("rbt-sample-northwind-sqlite-4f2")
				|| lower.contains("rbt-sample-northwind-duckdb-4f2")
				|| lower.contains("rbt-sample-northwind-clickhouse-4f2")
				|| DatazeusDatasets.isDatazeusCode(lower);
	}

	/**
	 * Lazily writes a sample connection's XML to its standard on-disk location
	 * if the file does not yet exist. Sample connections are synthesized
	 * in-memory by {@link ReportsService#synthesizeSampleConnections()} and
	 * have no XML on disk by default — but downstream backend operations
	 * (test connection, fetch schema, ER diagram, DGS, cubes) all expect
	 * a real file at {@code config/connections/{id}/{id}.xml}. This helper
	 * bridges the gap by materializing the file once on demand.
	 *
	 * <p>Behavior:
	 * <ul>
	 *   <li>No-op for non-sample connection IDs.</li>
	 *   <li>Answers the same whether "Show sample connections & cubes" is on or
	 *       off. That preference only decides whether the samples are listed in
	 *       the connections and cubes screens; the Samples screen, Try it and
	 *       the demo canvases use the sample connections either way.</li>
	 *   <li>Idempotent: if the XML already exists, returns immediately
	 *       without overwriting (samples are read-only).</li>
	 *   <li>One request at a time, and the XML appears whole: two requests for a
	 *       sample on a fresh installation come at once (the Agora's Chat2DB asks
	 *       GET /api/connections/{id} while the schema is fetched), and one that
	 *       found the file while the other was still writing it read half a file
	 *       ("Premature end of file").</li>
	 *   <li>Side effect: creates the parent directory and writes the XML
	 *       via the standard {@link ReportsService#saveSettingsConnectionDatabase}
	 *       path, beside its place first, then moved in. The materialized folder name starts with {@code rbt-sample-}
	 *       so it is invisible to {@link ReportsService#loadSettingsConnectionDatabaseAll()},
	 *       which only enumerates folders prefixed with {@code db-}. The
	 *       canonical entry in the connections list remains the synthesized
	 *       one (with {@code isSample=true}); the materialized file is
	 *       purely backend plumbing.</li>
	 * </ul>
	 */
	private synchronized void materializeSampleIfNeeded(String connectionId) throws Exception {
		if (!isSampleConnectionCode(connectionId)) {
			return;
		}
		String xmlPath = getConnectionFilePath(connectionId);
		if (new File(xmlPath).exists()) {
			return; // already materialized — idempotent
		}
		DocumentBursterConnectionDatabaseSettings dto = reportsService
				.getSampleConnectionAsDbSettings(connectionId);
		if (dto == null) {
			throw new IllegalStateException(
					"Unknown sample connection: " + connectionId);
		}
		Path target = Paths.get(xmlPath);
		Path partial = target.resolveSibling(target.getFileName() + ".part");
		reportsService.saveSettingsConnectionDatabase(dto, partial.toString());
		Files.move(partial, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
		log.info("Materialized sample connection {} → {}", connectionId, xmlPath);
	}

	private String getConnectionFilePath(String connectionId) {
		return getConnectionsDir() + "/" + connectionId + "/" + connectionId + ".xml";
	}

	/** Resolve file path for a database connection: config/connections/{id}/{id}.xml */
	public String resolveDbConnectionPath(String connectionId) {
		return getConnectionFilePath(connectionId);
	}

	/**
	 * Ensures the connection is available on disk (materializes sample connections
	 * if needed) and returns its XML file path. Safe to call for any connection type.
	 * Used by both testDatabaseConnection() and QueriesService.getSchema().
	 */
	public String prepareConnectionFilePath(String connectionId) throws Exception {
		materializeSampleIfNeeded(connectionId);
		return getConnectionFilePath(connectionId);
	}

	/** Resolve file path for an email connection: config/connections/{id}.xml */
	public String resolveEmailConnectionPath(String connectionId) {
		return getConnectionsDir() + "/" + connectionId + ".xml";
	}

	/**
	 * Test an email connection by sending a test message.
	 * Invokes CliJob.doCheckEmail() directly — the `connection test-email` CLI
	 * subcommand is now a thin stub that redirects to this REST endpoint, so
	 * the server must do the work itself (same pattern as testSms() below).
	 */
	public void testEmailConnection(String connectionId) throws Throwable {
		String connectionFilePath = resolveEmailConnectionPath(connectionId);
		log.info("Testing email connection: {}", connectionId);
		CliJob job = new CliJob(connectionFilePath);
		job.doCheckEmail();
		log.info("Email connection test completed for: {}", connectionId);
	}

	/**
	 * Test inline SMTP email settings from a report config (settings.xml).
	 * Used when useconn=false — the SMTP settings are in the report's own config,
	 * not in a separate connection file.
	 */
	public void testInlineEmailConnection(String reportId) throws Throwable {
		String settingsPath;
		if ("burst".equals(reportId)) {
			settingsPath = Utils.resolvePathAgainstPortableDir("config/burst/settings.xml");
		} else {
			settingsPath = Utils.resolvePathAgainstPortableDir("config/reports/" + reportId + "/settings.xml");
		}
		log.info("Testing inline email connection from report config: {}", settingsPath);
		CliJob job = new CliJob(settingsPath);
		job.doCheckEmail();
		log.info("Inline email connection test completed for report: {}", reportId);
	}

	/**
	 * Test a database connection, then fetch its schema: the CLI's
	 * `connection test-database` and `connection fetch-schema`, one after the other.
	 */
	public void testDatabaseConnection(String connectionId) throws Throwable {
		String connectionFilePath = prepareConnectionFilePath(connectionId);
		log.info("Testing database connection: {}", connectionId);
		CliJob job = new CliJob(connectionFilePath);
		job.doTestDatabase(connectionFilePath);
		job.doFetchDatabaseSchema(connectionFilePath);
		log.info("Database connection test and schema fetch completed for: {}", connectionId);
	}

	/**
	 * Test SMS via Twilio by sending a test message.
	 */
	public void testSms(@Nullable String fromNumber, @Nullable String toNumber, String settingsFilePath)
			throws Exception {
		log.info("Testing SMS: from={}, to={}", fromNumber, toNumber);

		CliJob job = new CliJob(settingsFilePath);
		job.doCheckTwilio(fromNumber, toNumber);

		log.info("SMS test completed");
	}

	/**
	 * Delete a connection — removes the folder (for database connections) or
	 * the single XML file (for email connections).
	 */
	public void deleteConnection(String connectionId) throws Exception {
		// Database connections live in a directory: config/connections/{connectionId}/
		File connectionDir = new File(getConnectionsDir() + "/" + connectionId);
		if (connectionDir.exists() && connectionDir.isDirectory()) {
			FileUtils.deleteDirectory(connectionDir);
			log.info("Deleted connection directory: {}", connectionId);
			return;
		}

		// Email connections live as a single file: config/connections/{connectionId}.xml
		File connectionFile = new File(getConnectionsDir() + "/" + connectionId + ".xml");
		if (connectionFile.exists() && connectionFile.isFile()) {
			connectionFile.delete();
			log.info("Deleted connection file: {}", connectionId);
		}
	}

	/**
	 * Read connection metadata file (domain-grouped-schema, er-diagram, ubiquitous-language, information-schema, linked-tables).
	 *
	 * @param connectionId the connection identifier
	 * @param type one of: "domain-grouped-schema", "er-diagram", "ubiquitous-language", "information-schema",
	 *        "linked-tables" (links between tables that a person told the Canvas, because nothing in the database says them)
	 * @return the file content, or null if file doesn't exist
	 */
	public String getMetadata(String connectionId, String type) throws Exception {
		String filePath = resolveMetadataPath(connectionId, type);
		File file = new File(filePath);
		if (!file.exists()) {
			return null;
		}
		return Files.readString(file.toPath());
	}

	/**
	 * Save connection metadata file.
	 * If content is empty/null, deletes the file.
	 */
	public void saveMetadata(String connectionId, String type, String content) throws Exception {
		String filePath = resolveMetadataPath(connectionId, type);

		if (StringUtils.isBlank(content)) {
			// Delete the file if content is empty
			File file = new File(filePath);
			if (file.exists()) {
				file.delete();
				log.info("Deleted metadata {}/{}", connectionId, type);
			}
		} else {
			Files.writeString(Path.of(filePath), content);
			log.info("Saved metadata {}/{} ({} chars)", connectionId, type, content.length());
		}
	}

	private String resolveMetadataPath(String connectionId, String type) {
		String baseDir = getConnectionsDir() + "/" + connectionId;
		switch (type) {
		case "domain-grouped-schema":
			return baseDir + "/" + connectionId + "-domain-grouped-schema.json";
		case "er-diagram":
			return baseDir + "/" + connectionId + "-er-diagram.puml";
		case "ubiquitous-language":
			return baseDir + "/" + connectionId + "-ubiquitous-language.md";
		case "information-schema":
			return baseDir + "/" + connectionId + "-information-schema.json";
		case "linked-tables":
			return baseDir + "/" + connectionId + "-linked-tables.json";
		case "table-names":
			return baseDir + "/" + connectionId + "-table-names.txt";
		default:
			throw new IllegalArgumentException("Unknown metadata type: " + type);
		}
	}
}
