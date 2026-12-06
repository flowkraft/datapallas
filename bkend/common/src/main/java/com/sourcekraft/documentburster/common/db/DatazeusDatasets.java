package com.sourcekraft.documentburster.common.db;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.FileAlreadyExistsException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Properties;

import com.sourcekraft.documentburster.common.settings.model.ConnectionDatabaseSettings;
import com.sourcekraft.documentburster.common.settings.model.DocumentBursterConnectionDatabaseSettings;
import com.sourcekraft.documentburster.common.settings.model.ServerDatabaseSettings;
import com.sourcekraft.documentburster.utils.Utils;

/**
 * The DataZeus datasets DataPallas ships in db/datazeus (the courses' Northwind data, fetched from the DataZeus repository at
 * package time). Mnemosyne's chat page (/chat2mnemo) always lists them, whatever "Show sample connections" says, so a learner can
 * talk with her about them and run SQL on them in its SQL panel; no other screen lists them. Like the Northwind samples they are
 * virtual connections: no file in config/connections until the first use writes one (ConnectionsService), never saved nor
 * deleted. The server opens each one as the learner's working copy in {@link #WORKING_COPIES_FOLDER}, made from the shipped
 * file the first time, so lessons can create views and tables and change rows while the shipped file stays as it came (the
 * koans open copies of their own, so they never collide).
 */
public final class DatazeusDatasets {

	/** Northwind, Tiny: 79 orders, Learn SQL Series 1. */
	public static final String NORTHWIND_TINY = "rbt-datazeus-northwind-tiny-duckdb";

	/** Northwind Company, Small (scale S): 10,000 orders, Series 2 onwards; its tables are in schema northwind_co_s. */
	public static final String NORTHWIND_CO_SMALL = "rbt-datazeus-northwind-co-small-duckdb";

	/** code → { name, file relative to the installation, schema of its tables (null: DuckDB's own, main) } */
	private static final Map<String, String[]> DATASETS = new LinkedHashMap<>();
	static {
		DATASETS.put(NORTHWIND_TINY, new String[] { "DataZeus Northwind, Tiny (79 orders)",
				"db/datazeus/datasets/northwind/northwind.duckdb", null });
		DATASETS.put(NORTHWIND_CO_SMALL, new String[] { "DataZeus Northwind Co, Small (10,000 orders)",
				"db/datazeus/datasets/northwind-co/northwind_co.duckdb", "northwind_co_s" });
	}

	/** The shipped datasets' folder, relative to the installation (DataZeus's own content: an update replaces it). */
	private static final String SHIPPED_FOLDER = "db/datazeus/datasets/";

	/**
	 * The learner's working copies, relative to the installation: one per dataset, at its path under
	 * {@link #SHIPPED_FOLDER}. Beside db/datazeus, never in it: an update replaces db/datazeus, and the shipped files stay
	 * as they came. In db/, the folder of the installation's databases, which the Docker server mounts from the host
	 * like the rest of its data.
	 */
	public static final String WORKING_COPIES_FOLDER = "db/datazeus-working-copies/";

	/** Does this process open the working copies? See {@link #useWorkingCopies}. */
	private static volatile boolean workingCopies;

	private DatazeusDatasets() {
	}

	/**
	 * From now on, in this process, a DataZeus dataset is the learner's working copy (made from the shipped file the first
	 * time), not the shipped file. The server that serves the web UI turns this on (ServerApplication): it is the one
	 * process that writes the copies, as DuckDB lets a file be held read-write by one process only. Every other process
	 * (the command line, a job run) keeps the shipped file, read-only, so it never meets the server's lock.
	 */
	public static void useWorkingCopies(boolean on) {
		workingCopies = on;
	}

	/** Does this process open the working copies (see {@link #useWorkingCopies})? */
	public static boolean usesWorkingCopies() {
		return workingCopies;
	}

	/** The dataset's working copy, relative to the installation; null for another code. */
	public static String workingCopyOf(String code) {
		String file = fileOf(code);
		return file == null ? null : WORKING_COPIES_FOLDER + file.substring(SHIPPED_FOLDER.length());
	}

	/**
	 * The working copy, made from the shipped file if it is not there yet; an existing copy is kept as it is (the learner's
	 * views, tables and changed rows). The copy is written under a temporary name in the same folder and then renamed, so no
	 * opener ever finds half a file; two first opens at once (one lock for the process, the only one that writes copies)
	 * make it once. Beside it, {@link #ORIGIN_SUFFIX} records which shipped file it was made from. Without the shipped file
	 * nothing is made and null comes back.
	 */
	public static synchronized Path ensureWorkingCopy(Path shipped, Path copy) throws IOException {
		if (Files.isRegularFile(copy))
			return copy;
		if (!Files.isRegularFile(shipped))
			return null;
		Files.createDirectories(copy.getParent());
		Path partial = Files.createTempFile(copy.getParent(), copy.getFileName() + ".", ".partial");
		try {
			Files.copy(shipped, partial, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
			String origin = sha256Of(partial);
			try {
				// a rename in one folder, and refused when the copy is there (never replaced: it may be open already)
				Files.move(partial, copy);
				Files.writeString(originOf(copy), origin);
			} catch (FileAlreadyExistsException e) {
				// made meanwhile: that one is kept
			}
		} finally {
			Files.deleteIfExists(partial);
		}
		return copy;
	}

	/** Beside a working copy: the SHA-256 of the shipped file it was made from. */
	public static final String ORIGIN_SUFFIX = ".shipped-sha256";

	private static Path originOf(Path copy) {
		return copy.resolveSibling(copy.getFileName() + ORIGIN_SUFFIX);
	}

	/**
	 * Is the shipped file now another than the one the working copy was made from (an update brought a new one)? The copy
	 * is kept all the same: it is the learner's work, and only the learner's reset ({@link #resetWorkingCopy}) replaces it.
	 * False when there is no copy, no shipped file, or no record of the copy's origin.
	 */
	public static boolean shippedChangedSince(Path shipped, Path copy) throws IOException {
		Path origin = originOf(copy);
		if (!Files.isRegularFile(copy) || !Files.isRegularFile(shipped) || !Files.isRegularFile(origin))
			return false;
		return !Files.readString(origin).trim().equals(sha256Of(shipped));
	}

	/**
	 * Puts the dataset back as it shipped: the working copy (with DuckDB's write-ahead log beside it) is deleted and made
	 * again from the shipped file. Whoever holds the copy open must have let go of it first (DatazeusSessions.reset);
	 * Windows refuses to delete an open file, and then this fails and the copy stays. Fails too without a shipped file:
	 * a dataset is never left without its copy.
	 */
	public static synchronized Path resetWorkingCopy(Path shipped, Path copy) throws IOException {
		if (!Files.isRegularFile(shipped))
			throw new java.io.FileNotFoundException("The shipped dataset is missing, so its copy is kept: " + shipped);
		Files.deleteIfExists(copy.resolveSibling(copy.getFileName() + ".wal"));
		Files.deleteIfExists(copy);
		Files.deleteIfExists(originOf(copy));
		return ensureWorkingCopy(shipped, copy);
	}

	private static String sha256Of(Path file) throws IOException {
		try (java.io.InputStream in = Files.newInputStream(file)) {
			java.security.MessageDigest digest = java.security.MessageDigest.getInstance("SHA-256");
			byte[] buffer = new byte[1 << 16];
			for (int n; (n = in.read(buffer)) > 0;)
				digest.update(buffer, 0, n);
			return java.util.HexFormat.of().formatHex(digest.digest());
		} catch (java.security.NoSuchAlgorithmException e) {
			throw new IllegalStateException(e);
		}
	}

	/** The dataset's shipped file in this installation, absolute; null for another code. */
	public static Path shippedPathOf(String code) {
		String shipped = fileOf(code);
		return shipped == null ? null : Paths.get(Utils.resolvePathAgainstPortableDir(shipped)).toAbsolutePath();
	}

	/** The dataset's working copy in this installation, absolute (made or not); null for another code. */
	public static Path workingCopyPathOf(String code) {
		String copy = workingCopyOf(code);
		return copy == null ? null : Paths.get(Utils.resolvePathAgainstPortableDir(copy)).toAbsolutePath();
	}

	/**
	 * The file this process opens for the dataset, absolute: the working copy when this process uses them (made now if
	 * needed), else, or when the installation has no shipped file to copy, the shipped file; null for another code.
	 */
	public static String openedFileOf(String code) {
		Path shippedPath = shippedPathOf(code);
		if (shippedPath == null)
			return null;
		if (!workingCopies)
			return shippedPath.toString();
		try {
			Path copy = ensureWorkingCopy(shippedPath, workingCopyPathOf(code));
			return (copy == null ? shippedPath : copy).toString();
		} catch (IOException e) {
			throw new UncheckedIOException("Could not make the working copy of " + fileOf(code), e);
		}
	}

	private static String key(String code) {
		return code == null ? "" : code.trim().toLowerCase();
	}

	/** Is this the code of a DataZeus dataset? */
	public static boolean isDatazeusCode(String code) {
		return DATASETS.containsKey(key(code));
	}

	/** The dataset's file, relative to the installation; null for another code. */
	public static String fileOf(String code) {
		String[] d = DATASETS.get(key(code));
		return d == null ? null : d[1];
	}

	/** Is this the JDBC URL of a learner's working copy (DuckDB, in {@link #WORKING_COPIES_FOLDER})? */
	public static boolean isWorkingCopyUrl(String url) {
		return url != null && url.toLowerCase().startsWith("jdbc:duckdb:")
				&& url.replace('\\', '/').contains("/" + WORKING_COPIES_FOLDER.substring("db/".length()));
	}

	/**
	 * What DataPallas gives DuckDB when it opens a file: read-only, except a learner's working copy, which the server holds
	 * read-write; the user and password only when set. Every opener in the process uses this one set, because DuckDB
	 * refuses a second connection to a file open in the process with another configuration ("different configuration
	 * than existing connections"): the query pool, the manager's own connection, the schema fetcher, the scripted
	 * reporter, the connection test. Read-only keeps DuckDB's file lock shared, so other processes (chat2db) open the same
	 * file read-only beside it.
	 */
	public static Properties duckDbProperties(String url, String user, String password) {
		Properties properties = new Properties();
		if (user != null && !user.isBlank())
			properties.setProperty("user", user);
		if (password != null && !password.isBlank())
			properties.setProperty("password", password);
		if (!isWorkingCopyUrl(url))
			properties.setProperty("duckdb.read_only", "true");
		return properties;
	}

	/**
	 * The SQL that lets a connection to this dataset find its tables by their plain names, as every lesson writes them
	 * ({@code FROM "Customers"}); null when nothing is needed, as for Tiny, whose tables are in DuckDB's main. Northwind
	 * Co keeps its tables in schema northwind_co_s, beside northwind_co_dw_s and northwind_co_changes_s: without this every
	 * Series 2 query failed in Mnemosyne's SQL panel ("Table with name Customers does not exist!") while it ran on
	 * DataPallas's PostgreSQL, whose northwind_co database has the same search_path (NorthwindManager). A session setting,
	 * run once the connection is open: a property at open time would change the file's DuckDB configuration, which every
	 * opener of the file must share (see DatabaseConnectionManager.getDataSource).
	 */
	public static String sessionSqlOf(String code) {
		String[] d = DATASETS.get(key(code));
		return d == null || d[2] == null ? null : "SET search_path = '" + d[2] + "'";
	}

	/**
	 * A connection just opened, given {@link #sessionSqlOf} when its code is a DataZeus dataset's, else as it is. If the
	 * setting fails, the connection is closed and the error thrown.
	 */
	public static Connection prepare(String code, Connection connection) throws SQLException {
		String sql = sessionSqlOf(code);
		if (sql == null)
			return connection;
		try (Statement statement = connection.createStatement()) {
			statement.execute(sql);
		} catch (SQLException e) {
			connection.close();
			throw e;
		}
		return connection;
	}

	/**
	 * The connection of a DataZeus dataset: DuckDB on the file this process opens for it ({@link #openedFileOf}: the
	 * learner's working copy in the server, the shipped file elsewhere); null for another code.
	 */
	public static DocumentBursterConnectionDatabaseSettings settingsOf(String code) {
		String[] d = DATASETS.get(key(code));
		if (d == null)
			return null;
		String file = openedFileOf(code);
		ServerDatabaseSettings server = new ServerDatabaseSettings();
		server.type = "duckdb";
		server.driver = "org.duckdb.DuckDBDriver";
		server.url = "jdbc:duckdb:" + file;
		server.database = file;
		server.userid = "";
		server.userpassword = "";
		ConnectionDatabaseSettings connection = new ConnectionDatabaseSettings();
		connection.code = key(code);
		connection.name = d[0];
		connection.databaseserver = server;
		DocumentBursterConnectionDatabaseSettings settings = new DocumentBursterConnectionDatabaseSettings();
		settings.connection = connection;
		return settings;
	}
}
