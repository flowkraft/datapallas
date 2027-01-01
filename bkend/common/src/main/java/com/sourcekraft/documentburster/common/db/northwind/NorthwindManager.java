package com.sourcekraft.documentburster.common.db.northwind;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.zeroturnaround.exec.ProcessExecutor;
import org.zeroturnaround.exec.ProcessResult;
import com.sourcekraft.documentburster.common.ServicesManager;
import com.sourcekraft.documentburster.common.StartProgress;
import com.sourcekraft.documentburster.common.db.AcademyDatasetsSeeder;
import com.sourcekraft.documentburster.common.db.ContainerAddresses;
import com.sourcekraft.documentburster.common.db.SeedScriptRunner;
import com.sourcekraft.documentburster.utils.Utils;

import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityManagerFactory;
import jakarta.persistence.Persistence;
import net.jodah.failsafe.Failsafe;
import net.jodah.failsafe.RetryPolicy;
import com.sourcekraft.documentburster.common.settings.model.ServerDatabaseSettings;

/**
 * Manages database containers for the Northwind sample database using a
 * docker-compose file. Supports PostgreSQL, MySQL, SQLite, SQL Server, Oracle,
 * MariaDB, and IBM DB2. Data is persisted in external volumes. Initialization
 * occurs only if data is not present.
 */
public class NorthwindManager implements AutoCloseable {

	private static final Logger log = LoggerFactory.getLogger(NorthwindManager.class);

	private static final String DOCKER_COMPOSE_FILENAME = "docker-compose.yml";
	private static final String MARKER_FILENAME = ".northwind_initialized";
	// PostgreSQL's marker names the volume it was written for (db/docker-compose.yml, postgres17_data). A new major
	// version starts on a new, empty volume, and the old volume's marker must not skip loading Northwind into it.
	private static final String POSTGRES_MARKER_FILENAME = MARKER_FILENAME + "_postgres17_data";

	static String markerFileName(DatabaseVendor vendor) {
		return vendor == DatabaseVendor.POSTGRES ? POSTGRES_MARKER_FILENAME : MARKER_FILENAME;
	}

	// State-tracking maps
	private final Map<DatabaseVendor, Boolean> runningDatabases = new HashMap<>();
	private final Map<DatabaseVendor, Path> activeDataPaths = new HashMap<>();
	private final Map<DatabaseVendor, Integer> activeHostPorts = new HashMap<>();

	/** Databases this manager did not start, and where they are. See {@link #setJdbcOverride}. */
	private final Map<DatabaseVendor, String[]> jdbcOverrides = new HashMap<>();

	private final String baseDataPath;
	private final String dockerComposeFilePath;
	private File sqliteDbFile;

	/**
	 * Defines the supported database vendors with their default connection
	 * properties.
	 */
	public enum DatabaseVendor {
		POSTGRES(5432, "postgres", "postgres", "Northwind", Duration.ofMinutes(30)),
		MYSQL(3306, "root", "password", "Northwind", Duration.ofMinutes(30)),
		MARIADB(3307, "root", "password", "Northwind", Duration.ofMinutes(30)), // Use 3307 to avoid conflict
		SQLITE(0, null, null, "Northwind", Duration.ofMinutes(10)),
		DUCKDB(0, null, null, "northwind.duckdb", Duration.ofMinutes(10)),
		SQLSERVER(1433, "sa", "Password123!", "Northwind", Duration.ofMinutes(60)),
		ORACLE(1521, "oracle", "oracle", "XEPDB1", Duration.ofMinutes(60)), // DB name is XE for Oracle XE
		DB2(50000, "db2inst1", "password", "NORTHWND", Duration.ofMinutes(60)),
		CLICKHOUSE(8123, "default", "clickhouse", "northwind", Duration.ofMinutes(30)), // HTTP interface port
		SUPABASE(5435, "supabase_admin", "postgres", "Northwind", Duration.ofMinutes(30)); // Supabase PostgreSQL BaaS

		private final int containerPort;
		private final String defaultUser;
		private final String defaultPassword;
		private final String defaultDbName;
		private final Duration defaultTimeout;

		DatabaseVendor(int containerPort, String defaultUser, String defaultPassword, String defaultDbName,
				Duration defaultTimeout) {
			this.containerPort = containerPort;
			this.defaultUser = defaultUser;
			this.defaultPassword = defaultPassword;
			this.defaultDbName = defaultDbName;
			this.defaultTimeout = defaultTimeout;
		}

		public int getContainerPort() {
			return containerPort;
		}

		public String getDefaultUser() {
			return defaultUser;
		}

		public String getDefaultPassword() {
			return defaultPassword;
		}

		public String getDefaultDbName() {
			return defaultDbName;
		}

		public Duration getDefaultTimeout() {
			return defaultTimeout;
		}

		public String getDockerComposeServiceName() {
			if (this == SQLSERVER) {
				return "sqlserver"; // docker-compose service names cannot contain uppercase
			}
			if (this == SUPABASE) {
				return "supabase-db"; // Supabase uses its own compose file with this service name
			}
			return this.name().toLowerCase();
		}
	}

	/**
	 * Initializes the manager, locates the docker-compose file, and sets up the
	 * base data path.
	 */
	public NorthwindManager() throws Exception {
		this.baseDataPath = Utils.getDbFolderPath();
		Path dbTemplatePath = Paths.get(baseDataPath);
		this.dockerComposeFilePath = dbTemplatePath.resolve(DOCKER_COMPOSE_FILENAME).toString();

		for (DatabaseVendor vendor : DatabaseVendor.values()) {
			runningDatabases.put(vendor, false);
		}
	}

	/**
	 * Returns the docker-compose file path for the given vendor.
	 * Supabase uses its own compose file in a subdirectory.
	 */
	private String getDockerComposeFilePathForVendor(DatabaseVendor vendor) {
		if (vendor == DatabaseVendor.SUPABASE) {
			return Paths.get(baseDataPath, "supabase", DOCKER_COMPOSE_FILENAME).toString();
		}
		return this.dockerComposeFilePath;
	}

	/**
	 * Starts a database service using Docker Compose, then initializes it with data
	 * if it's the first run.
	 */
	public void startDatabase(DatabaseVendor vendor, String customHostPath, Integer customHostPort) throws Exception {
		// --- Path and Port Determination ---
		Path hostDataPath = (customHostPath != null && !customHostPath.trim().isEmpty())
				? Paths.get(customHostPath).toAbsolutePath()
				: getDefaultHostDataPath(vendor);

		Integer hostPortToUse = (customHostPort != null) ? customHostPort : getDefaultHostPort(vendor);

		log.info("[" + vendor + "] Starting database: vendor={}, hostPort={}, hostDataPath={}",
				vendor, hostPortToUse, hostDataPath);

		// --- Initialization Check ---
		boolean needsInitialization;
		if (vendor == DatabaseVendor.SQLITE) {
			sqliteDbFile = hostDataPath.resolve("northwind.db").toFile();
			needsInitialization = !sqliteDbFile.exists() || sqliteDbFile.length() == 0;
		} else if (vendor == DatabaseVendor.DUCKDB) {
			sqliteDbFile = hostDataPath.resolve("northwind.duckdb").toFile();
			needsInitialization = !sqliteDbFile.exists() || sqliteDbFile.length() == 0;
		} else {
			Path markerFile = hostDataPath.resolve(markerFileName(vendor));
			needsInitialization = !Files.exists(markerFile);
			// Marker absent but DB may already have data (persistent container, deleted marker, CI wipe).
			if (needsInitialization) {
				try {
					if (northwindExistsInDatabase(vendor)) {
						log.info("[{}] Northwind tables already in DB; recreating marker, skipping init", vendor);
						Files.createDirectories(hostDataPath);
						if (!Files.exists(markerFile)) Files.createFile(markerFile);
						needsInitialization = false;
					}
				} catch (Exception e) {
					log.warn("[{}] Could not check DB for existing Northwind data: {}", vendor, e.getMessage());
					// fall through — attempt init as normal
				}
			}
		}

		activeDataPaths.put(vendor, hostDataPath);
		if (hostPortToUse != null) {
			activeHostPorts.put(vendor, hostPortToUse);
		}

		// --- Start Service ---
		if (vendor == DatabaseVendor.SQLITE) {
			setupSQLite(hostDataPath);
		} else if (vendor == DatabaseVendor.DUCKDB) {
			setupDuckDB(hostDataPath);
		} else {
			startDatabaseWithDockerCompose(vendor, hostPortToUse);
		}

		// --- Update State ---
		runningDatabases.put(vendor, true);

		// --- Initialize Data (if needed) ---
		if (needsInitialization) {
			StartProgress.say("Loading the Northwind sample data");
			initializeDatabaseWithGenerator(vendor, hostDataPath);
		}

		// The academy datasets are checked on every PostgreSQL start, not only the first: a
		// container that already held Northwind gets them too, and a load a stop cut short is
		// finished. A dataset already loaded is left alone.
		if (vendor == DatabaseVendor.POSTGRES) {
			StartProgress.say("Loading the academy datasets");
			seedAcademyDatasets(vendor, hostDataPath);
		}

		log.info("Northwind DB Started: {} | Data Path: {} | JDBC URL: {}", vendor, getActualDataPath(vendor),
				getJdbcUrl(vendor));
	}

	public void startDatabase(DatabaseVendor vendor, String customHostPath) throws Exception {
		startDatabase(vendor, customHostPath, null);
	}

	/**
	 * Executes `docker-compose up` for a specific service.
	 */
	private void startDatabaseWithDockerCompose(DatabaseVendor vendor, Integer hostPort) throws Exception {
		String serviceName = vendor.getDockerComposeServiceName();
		String composeFilePath = getDockerComposeFilePathForVendor(vendor);
		Path workingDir = Paths.get(composeFilePath).getParent();

		List<String> command = new ArrayList<>();
		command.add("docker");
		command.add("compose");
		// In the Docker server, relative bind mounts (Supabase's ./volumes/...) must resolve on the host, not
		// as /app/... paths the host daemon would create as empty folders. No-op everywhere else.
		ServicesManager.addHostProjectDirectory(command, workingDir);
		command.add("-f");
		command.add(DOCKER_COMPOSE_FILENAME);

		command.add("up");
		command.add("-d");
		command.add("--remove-orphans"); // Clean up any old containers

		// Supabase has its own compose file — start all services (official behavior).
		// Other vendors share one compose file — start only the named service.
		if (vendor != DatabaseVendor.SUPABASE) {
			command.add(serviceName);
		}

		ProcessExecutor executor = new ProcessExecutor().command(command).directory(workingDir.toFile())
				// .redirectOutput(Slf4jStream.of(getClass()).asInfo())
				// .redirectError(Slf4jStream.of(getClass()).asError())
				.readOutput(true)
				.redirectOutput(StartProgress.lines(null)) // stderr is merged in: Compose progress for the Start button
				.timeout(vendor.getDefaultTimeout().toSeconds(), TimeUnit.SECONDS);

		// If a custom port is provided, set it as an environment variable for the
		// process
		if (hostPort != null) {
			Map<String, String> environment = new HashMap<>(System.getenv());
			String portEnvVar = vendor.name();
			portEnvVar += "_PORT";
			environment.put(portEnvVar, hostPort.toString());
			executor.environment(environment);
		}

		log.debug("Executing: {}", String.join(" ", command));

		log.info("[" + vendor + "] Executing docker-compose command: {}", String.join(" ", command));
		log.info("[" + vendor + "] Working directory: {}", workingDir);
		if (hostPort != null) {
			log.info("[" + vendor + "] Environment variable {}={}", vendor.name() + "_PORT", hostPort);
		}

		ProcessResult result = executor.execute();

		log.info("[" + vendor + "] Docker compose exit code: {}, output: {}",
				result.getExitValue(), result.outputUTF8());

		if (result.getExitValue() != 0) {
			StartProgress.fail("Failed to start the database (exit code " + result.getExitValue() + ")");
			throw new IOException("Docker Compose command failed with exit code " + result.getExitValue()
					+ " for service " + serviceName);
		}

		StartProgress.say("Waiting for the database to accept connections");
		waitForDatabaseToBeReady(vendor, hostPort);
	}

	/**
	 * Stops a specific database service using `docker-compose stop`.
	 */
	public void stopDatabase(DatabaseVendor vendor) throws Exception {
		if (vendor == DatabaseVendor.SQLITE || vendor == DatabaseVendor.DUCKDB) {
			sqliteDbFile = null; // Just clear the reference
		} else {
			String serviceName = vendor.getDockerComposeServiceName();
			String composeFilePath = getDockerComposeFilePathForVendor(vendor);
			Path workingDir = Paths.get(composeFilePath).getParent();

			List<String> command = new ArrayList<>();
			command.add("docker");
			command.add("compose");
			ServicesManager.addHostProjectDirectory(command, workingDir);
			command.add("-f");
			command.add(DOCKER_COMPOSE_FILENAME);

			command.add("stop");

			// Supabase has its own compose file — omit service name to stop all 13 services.
			// Other vendors share one compose file — specify service name to stop only that vendor.
			if (vendor != DatabaseVendor.SUPABASE) {
				command.add(serviceName);
			}

			ProcessResult result = new ProcessExecutor().command(command).directory(workingDir.toFile())
					.readOutput(true).timeout(5, TimeUnit.MINUTES).execute();
			if (result.getExitValue() != 0) {
				throw new IOException("Docker Compose stop failed with exit code " + result.getExitValue()
						+ " for service " + serviceName + ": " + result.outputUTF8());
			}

			if (vendor != DatabaseVendor.SUPABASE) {
				Integer hostPort = activeHostPorts.getOrDefault(vendor, getDefaultHostPort(vendor));
				stopSamePackFromAnotherInstall(vendor, hostPort);
			}
		}

		// --- Update State ---
		runningDatabases.put(vendor, false);
		activeDataPaths.remove(vendor);
		activeHostPorts.remove(vendor);
		log.info("Service {} stopped.", vendor);
	}

	/**
	 * `docker compose stop` only reaches this installation's compose project. The same sample database
	 * started by another DataPallas installation (another version's folder, or the rb-* containers of
	 * older installs) belongs to a different project, so compose leaves it running while the Starter Packs
	 * card - which recognises any {prefix}-northwind-{service} container - keeps showing it as this pack.
	 * Such a container is stopped by name, but only when it also publishes this pack's host port, so an
	 * unrelated container is never touched.
	 */
	private void stopSamePackFromAnotherInstall(DatabaseVendor vendor, Integer hostPort) throws Exception {
		if (hostPort == null)
			return;

		ProcessResult ps = new ProcessExecutor().command("docker", "ps", "--format", "{{.Names}}\t{{.Ports}}")
				.readOutput(true).timeout(20, TimeUnit.SECONDS).execute();
		if (ps.getExitValue() != 0) {
			throw new IOException("docker ps failed with exit code " + ps.getExitValue() + ": " + ps.outputUTF8());
		}

		for (String name : samePackContainers(ps.outputUTF8(), vendor.getDockerComposeServiceName(), hostPort)) {
			log.info("[{}] {} publishes port {} but belongs to another installation - stopping it by name",
					vendor, name, hostPort);
			ProcessResult stop = new ProcessExecutor().command("docker", "stop", name).readOutput(true)
					.timeout(5, TimeUnit.MINUTES).execute();
			if (stop.getExitValue() != 0) {
				throw new IOException("docker stop " + name + " failed with exit code " + stop.getExitValue() + ": "
						+ stop.outputUTF8());
			}
		}
	}

	/**
	 * Names, from `docker ps --format "{{.Names}}\t{{.Ports}}"`, of the running containers named
	 * {prefix}-northwind-{service} that publish hostPort. A ports column looks like
	 * "0.0.0.0:5432-&gt;5432/tcp, [::]:5432-&gt;5432/tcp".
	 */
	static List<String> samePackContainers(String dockerPsOutput, String serviceName, int hostPort) {
		List<String> names = new ArrayList<>();
		if (dockerPsOutput == null)
			return names;
		String suffix = "-northwind-" + serviceName.toLowerCase();
		for (String line : dockerPsOutput.split("\\R")) {
			String[] columns = line.split("\t");
			if (columns.length < 2)
				continue;
			String name = columns[0].trim();
			if (!name.toLowerCase().endsWith(suffix))
				continue;
			for (String mapping : columns[1].split(",")) {
				String m = mapping.trim();
				int arrow = m.indexOf("->");
				if (arrow < 0)
					continue;
				String left = m.substring(0, arrow);
				if (left.substring(left.lastIndexOf(':') + 1).equals(String.valueOf(hostPort))) {
					names.add(name);
					break;
				}
			}
		}
		return names;
	}

	/**
	 * Waits for a database to become available by checking its port and attempting
	 * a JDBC connection.
	 */
	private void waitForDatabaseToBeReady(DatabaseVendor vendor, Integer hostPort) throws Exception {
		final int hostPortToUse = (hostPort != null) ? hostPort : getDefaultHostPort(vendor);

		log.info("[" + vendor + "] waitForDatabaseToBeReady: vendor={}, published port={}", vendor, hostPortToUse);

		// Failsafe retry policy for the connection attempt
		RetryPolicy<Object> retryPolicy = new RetryPolicy<>().handle(Throwable.class) // Handle any exception
				.withDelay(Duration.ofSeconds(5)).withMaxDuration(vendor.getDefaultTimeout()).withMaxRetries(-1)
				.onRetry(e -> log.debug("Connection to {} on port {} failed, retrying...", vendor, hostPortToUse))
				.onFailure(e -> log.error("Failed to connect to {} after multiple retries.", vendor));

		Failsafe.with(retryPolicy).run(() -> {

			// In the Docker server the pack is a sibling container on the shared network, so it is reached by
			// name and its own port; everywhere else this is localhost and the published port (plan §4 F2n).
			// Asked on every attempt: the answer given before the container was up ("nobody publishes it",
			// cached for 2 s by the marker check just before `compose up`) held the whole wait on the host
			// gateway, which a host firewall blocks - 16.6.1's SQL Server pack waited its full 60 minutes.
			String[] reachable = ContainerAddresses.resolve("localhost", String.valueOf(hostPortToUse));
			String host = reachable[0];
			int port = Integer.parseInt(reachable[1]);

			log.info("[" + vendor + "] Retry attempt starting for {}:{} ({})", vendor, port, host);

			// First, check if the port is open to avoid immediate JDBC timeout
			if (!Utils.isPortOpen(host, port, 2000)) {
				throw new IOException("Port " + port + " is not open.");
			}

			log.info("[" + vendor + "] Port {} is open, attempting JDBC connection", port);

			// Print classpath for debugging
			// String classpath = System.getProperty("java.class.path");
			// log.info("Current Java classpath: {}", classpath);

			// Print JDBC URL for debugging
			String jdbcUrl = getJdbcUrl(vendor);
			log.info("Attempting JDBC connection with URL: {}", jdbcUrl);

			log.info("[" + vendor + "] DriverManager.getConnection(url={}, user={}, pass=***)",
					jdbcUrl, getUsername(vendor));

			DriverManager.setLoginTimeout(5);

			// Attempt a full JDBC connection
			try (Connection connection = connect(jdbcUrl, getUsername(vendor),
					getPassword(vendor))) {

				log.info("[" + vendor + "] Connection established, checking validity");

				if (!connection.isValid(5)) {
					log.info("[" + vendor + "] Connection is NOT valid");
					throw new IOException("JDBC connection is not valid.");
				}

				log.info("[" + vendor + "] Connection is valid, database is ready");

			}
		});

		log.info("[" + vendor + "] waitForDatabaseToBeReady completed successfully");
	}

	/**
	 * Returns a direct JDBC connection to the specified database. The caller is
	 * responsible for closing the connection.
	 */
	public Connection getConnection(DatabaseVendor vendor) throws Exception {
		return connect(getJdbcUrl(vendor), getUsername(vendor), getPassword(vendor));
	}

	/**
	 * Constructs the JDBC URL for a given database vendor.
	 * Uses Utils.getEffectiveHost() to handle Docker environment detection,
	 * automatically converting localhost to host.docker.internal when running in Docker.
	 */
	/**
	 * Says where a database already is, instead of where this manager would have started one.
	 *
	 * <p>Everything here reaches a database through {@link #getJdbcUrl}, which builds
	 * {@code localhost:<published port>} - true for the databases this manager starts itself. A
	 * caller that has its own container (a test loop on a Docker network, reaching it by service
	 * name and publishing no port) hands that address over here, and then loads Northwind through
	 * the very same methods a customer's install uses, rather than a second loader.
	 */
	public void setJdbcOverride(DatabaseVendor vendor, String jdbcUrl, String user, String password) {
		jdbcOverrides.put(vendor, new String[] { jdbcUrl, user, password });
	}

	/** DriverManager's connection; a driver downloaded at its first use (Db2) is loaded first (JdbcDrivers). */
	private static Connection connect(String url, String user, String password) throws SQLException {
		com.sourcekraft.documentburster.common.db.JdbcDrivers.loadForUrl(url);
		return DriverManager.getConnection(url, user, password);
	}

	public String getJdbcUrl(DatabaseVendor vendor) {

		String[] given = jdbcOverrides.get(vendor);
		if (given != null)
			return given[0];

		int hostPort = activeHostPorts.getOrDefault(vendor, getDefaultHostPort(vendor));
		String dbName = vendor.getDefaultDbName();
		String[] reachable = ContainerAddresses.resolve("localhost", String.valueOf(hostPort));
		String host = reachable[0];
		int port = Integer.parseInt(reachable[1]);

		switch (vendor) {
			case POSTGRES:
				return "jdbc:postgresql://" + host + ":" + port + "/" + dbName;
			case MYSQL:
				// The MariaDB driver serves MySQL too (ServerDatabaseSettings.ensureDriverAndUrl says how)
				return "jdbc:mysql://" + host + ":" + port + "/" + dbName
						+ "?permitMysqlScheme&sslMode=disable&allowPublicKeyRetrieval=true";
			case MARIADB:
				return "jdbc:mariadb://" + host + ":" + port + "/" + dbName + "?useSSL=false&allowPublicKeyRetrieval=true";
			case SQLITE:
				return "jdbc:sqlite:" + getActualDataPath(vendor).resolve("northwind.db").toString();
			case DUCKDB:
				return "jdbc:duckdb:" + getActualDataPath(vendor).resolve("northwind.duckdb").toString();
			case SQLSERVER:
				String url = "jdbc:sqlserver://" + host + ":" + port + ";databaseName=" + dbName + ";encrypt=false";
				log.info("[" + vendor + "] Constructed SQL Server URL: {}", url);
				return url;
			case ORACLE:
				return "jdbc:oracle:thin:@//" + host + ":" + port + "/" + dbName;
			case DB2:
				return "jdbc:db2://" + host + ":" + port + "/" + dbName;
			case CLICKHOUSE:
				return "jdbc:clickhouse://" + host + ":" + port + "/" + dbName
						+ ServerDatabaseSettings.CLICKHOUSE_CONNECT_OPTIONS;
			case SUPABASE:
				return "jdbc:postgresql://" + host + ":" + port + "/" + dbName + "?currentSchema=public";
			default:
				throw new IllegalArgumentException("Unsupported database vendor: " + vendor);
		}
	}

	// --- Helper, State, and Initialization Methods (Largely Unchanged) ---

	private void setupSQLite(Path hostDataPath) throws IOException {
		this.sqliteDbFile = hostDataPath.resolve("northwind.db").toFile();
		Files.createDirectories(this.sqliteDbFile.getParentFile().toPath());
	}

	private void setupDuckDB(Path hostDataPath) throws IOException {
		this.sqliteDbFile = hostDataPath.resolve("northwind.duckdb").toFile();
		Files.createDirectories(this.sqliteDbFile.getParentFile().toPath());
	}

	/**
	 * What to ask the demo seed scripts for: {@code today} (the day the data should end on, as
	 * {@code yyyy-MM-dd}) and {@code wipe}. A package build and an installed product leave this
	 * null, so the sample is current on the day it was made and an existing one is left alone; a
	 * test sets both, so a truth about the data stays a truth and a reused file never keeps stale
	 * rows. Every script gets the same two, and its own {@code dataDir}.
	 */
	private Map<String, String> demoSeedParams;

	public void setDemoSeedParams(Map<String, String> params) {
		this.demoSeedParams = params;
	}

	/**
	 * Loads the demo data into the DuckDB sample, with the scripts that ship next to the sample
	 * databases: every {@code *-demo-data.groovy} in the scripts folder, in name order, so
	 * cube-demo-data.groovy runs before dashboards-demo-data.groovy. Each one reads its rows from
	 * the folder named after it ({@code cube-demo-data/}, {@code dashboards-demo-data/}). A data
	 * folder with no scripts/ sibling, or one holding no such script, is not an error: Northwind
	 * is built as before, without the demo schemas. A seed that fails is thrown, like a warehouse
	 * error, so a package build or a test fails loudly instead of shipping half the data.
	 */
	private void seedDemoData(Path hostDataPath, String duckdbPath) throws Exception {

		Path scripts = hostDataPath.getParent().resolve("scripts");
		List<Path> demoScripts = new ArrayList<>();
		if (Files.isDirectory(scripts)) {
			try (java.util.stream.Stream<Path> files = Files.list(scripts)) {
				for (Path file : files.collect(java.util.stream.Collectors.toList())) {
					if (file.getFileName().toString().endsWith("-demo-data.groovy")) {
						demoScripts.add(file);
					}
				}
			}
		}
		if (demoScripts.isEmpty()) {
			log.warn("No *-demo-data.groovy seed script in {} - the DuckDB sample is built without "
					+ "the demo data", scripts.toAbsolutePath());
			return;
		}
		demoScripts.sort((left, right) -> left.getFileName().toString().compareTo(right.getFileName().toString()));

		try (Connection duckConn = DriverManager.getConnection("jdbc:duckdb:" + duckdbPath)) {
			for (Path script : demoScripts) {

				// A script reads its rows from the installation unless it is told otherwise, and at
				// build time there is no installation: the rows are in the folder being packaged,
				// named after the script, next to it.
				String rows = script.getFileName().toString().replace(".groovy", "");
				Map<String, String> params = new LinkedHashMap<>();
				if (demoSeedParams != null) {
					params.putAll(demoSeedParams);
				}
				params.put("dataDir", scripts.resolve(rows).toAbsolutePath().toString());

				log.info("Loading the demo data of {} into {}", script.getFileName(), duckdbPath);
				SeedScriptRunner.run(duckConn, DatabaseVendor.DUCKDB.name(), script, params);
				log.info("{} loaded", script.getFileName());
			}
		}
	}

	/**
	 * The database the academy datasets live in, next to Northwind and never inside it: the
	 * database {@code northwind_co} in the same PostgreSQL server. Northwind's own catalog then lists
	 * only Northwind, which the lessons that query the catalog rely on. It is built on PostgreSQL
	 * only: for DuckDB the package already carries DataZeus's own
	 * {@code db/datazeus/datasets/northwind-co/northwind_co.duckdb}.
	 */
	private static final String ACADEMY_DATABASE = "northwind_co";

	/**
	 * The schema the lessons' bare table names resolve to on PostgreSQL: Northwind Company at scale S.
	 * It is set as the academy database's default search_path, so a query like {@code SELECT * FROM
	 * "Products"} works without a {@code SET search_path} first.
	 */
	private static final String ACADEMY_DEFAULT_SCHEMA = "northwind_co_s";

	/**
	 * Loads the DataZeus academy datasets at scale S (Northwind Company, its warehouse and its
	 * change log) into the academy database beside the PostgreSQL sample, with the install scripts
	 * that ship with the DataZeus content in db/datazeus. PostgreSQL only: DataZeus commits no
	 * PostgreSQL data, while on DuckDB the package already carries its
	 * {@code db/datazeus/datasets/northwind-co/northwind_co.duckdb}. A data folder with no
	 * db/datazeus sibling is not an error: Northwind is there as before, without the academy
	 * datasets. A load that fails is thrown, like the cube_demo seed.
	 */
	private void seedAcademyDatasets(DatabaseVendor vendor, Path hostDataPath) throws Exception {

		Path scripts = hostDataPath.getParent().resolve("datazeus").resolve("datasets").resolve("scripts");
		if (!Files.isDirectory(scripts)) {
			log.warn("No DataZeus dataset scripts at {} - the {} sample is built without the academy datasets",
					scripts.toAbsolutePath(), vendor);
			return;
		}

		try (Connection connection = openAcademyPostgresDatabase(vendor)) {
			AcademyDatasetsSeeder.seed(connection, vendor.name(), scripts);
		}
	}

	/**
	 * Connects to the academy database on the PostgreSQL server, creating it first when it is not
	 * there. Two starts at once may both try to create it; the one that loses finds it created.
	 */
	private Connection openAcademyPostgresDatabase(DatabaseVendor vendor) throws SQLException {

		String northwindUrl = getJdbcUrl(vendor);
		try (Connection northwind = connect(northwindUrl, getUsername(vendor),
				getPassword(vendor)); Statement st = northwind.createStatement()) {
			boolean exists;
			try (ResultSet rs = st.executeQuery(
					"SELECT 1 FROM pg_database WHERE datname = '" + ACADEMY_DATABASE + "'")) {
				exists = rs.next();
			}
			if (!exists) {
				try {
					st.execute("CREATE DATABASE " + ACADEMY_DATABASE);
					log.info("Created the PostgreSQL database {} for the academy datasets", ACADEMY_DATABASE);
				} catch (SQLException e) {
					if (!"42P04".equals(e.getSQLState())) { // 42P04: duplicate_database
						throw e;
					}
				}
			}

			// Stored on the database, so every new session starts with it; an open session keeps
			// its old path until it reconnects. The schema need not exist yet: the install script
			// creates it, and a path that names a missing schema is skipped. Run on every start, so
			// a database created before this setting existed gets it too.
			st.execute("ALTER DATABASE " + ACADEMY_DATABASE + " SET search_path = " + ACADEMY_DEFAULT_SCHEMA
					+ ", public");
		}

		// Same server and options as Northwind's URL, another database: .../Northwind?x -> .../northwind_co?x
		int query = northwindUrl.indexOf('?');
		String path = (query < 0) ? northwindUrl : northwindUrl.substring(0, query);
		String academyUrl = path.substring(0, path.lastIndexOf('/') + 1) + ACADEMY_DATABASE
				+ ((query < 0) ? "" : northwindUrl.substring(query));
		return connect(academyUrl, getUsername(vendor), getPassword(vendor));
	}

	public void initializeDatabaseWithGenerator(DatabaseVendor vendor, Path hostDataPath) throws Exception {

        // DuckDB uses a specialized data warehouse creator (dimensional model, not OLTP)
        // REASON: DuckDB is for analytics/OLAP, so we create a Star Schema warehouse
        //         instead of using JPA to create OLTP tables like other vendors
        if (vendor == DatabaseVendor.DUCKDB) {
            log.info("Initializing DuckDB data warehouse (Star Schema)...");
            String duckdbPath = hostDataPath.resolve("northwind.duckdb").toAbsolutePath().toString();
            
            // SQLite path - SQLite and DuckDB are sibling folders under the same parent (db/)
            // Use hostDataPath.getParent() to get the common db/ folder, then resolve SQLite sibling
            // This works for both:
            //   - Build time: target/package/db-noexe/DataPallas/db/ (no PORTABLE_EXECUTABLE_DIR)
            //   - Runtime: {PORTABLE_EXECUTABLE_DIR}/db/ (when running as packaged app)
            Path sqliteDbPath = hostDataPath.getParent().resolve("sample-northwind-sqlite").resolve("northwind.db");
            String sqlitePath = sqliteDbPath.toAbsolutePath().toString();
            log.info("DuckDB target: {}, SQLite source: {}", duckdbPath, sqlitePath);

            // Call static method to create data warehouse using pure SQL
            // This bypasses JPA entirely - DuckDB warehouse is created via:
            // 1. ATTACH SQLite OLTP database
            // 2. Copy OLTP tables (for e2e test compatibility)
            // 3. Transform into Star Schema (fact_sales + 5 dimensions)
            // 4. Create analytical views (vw_sales_detail for instant pivots)
            DuckDBDataWarehouseCreator.createDataWarehouse(duckdbPath, sqlitePath);

            log.info("DuckDB data warehouse created successfully");

            // The demo data (schemas cube_demo and dash_demo) is loaded by the shipped seed
            // scripts from the shipped rows, so the sample database a user gets is built the same
            // way wherever it is built: by the packager or by the tests' fixture. The scripts sit in
            // the db/ folder's scripts/ sibling, the same parent this branch already uses to find
            // the SQLite sample.
            seedDemoData(hostDataPath, duckdbPath);

            return; // Skip JPA initialization below - already created via SQL
        }

        // ClickHouse uses a specialized data warehouse creator (columnar OLAP, not OLTP)
        // REASON: ClickHouse is for analytics/OLAP with columnar storage (MergeTree engine),
        //         JPA/Hibernate doesn't support ClickHouse DDL properly
        // CRITICAL: Data is imported from SQLite (same source as DuckDB) to ensure
        //           IDENTICAL data in both OLAP databases for pivot table consistency
        if (vendor == DatabaseVendor.CLICKHOUSE) {
            log.info("Initializing ClickHouse data warehouse (Star Schema)...");
            
            // Where ClickHouse is. getJdbcUrl builds exactly this, and also honours an address
            // given by setJdbcOverride, so a caller with its own container is not rebuilt around.
            String jdbcUrl = getJdbcUrl(vendor);
            
            // SQLite path - SQLite and ClickHouse marker folders are siblings under the same parent (db/)
            // Use hostDataPath.getParent() for consistency with DuckDB approach
            // At runtime, PORTABLE_EXECUTABLE_DIR is set, so this resolves to:
            //   {PORTABLE_EXECUTABLE_DIR}/db/sample-northwind-sqlite/northwind.db
            Path sqliteDbPath = hostDataPath.getParent().resolve("sample-northwind-sqlite").resolve("northwind.db");
            String sqlitePath = sqliteDbPath.toAbsolutePath().toString();
            log.info("SQLite source path (for ETL): {}", sqlitePath);
            
            // Call ClickHouse creator with connection details and SQLite path
            ClickHouseDataWarehouseCreator.createDataWarehouse(jdbcUrl, getUsername(vendor), getPassword(vendor), sqlitePath);
            
            log.info("ClickHouse data warehouse created successfully");
            
            // Create marker file to prevent re-initialization
            Path markerFilePath = hostDataPath.resolve(markerFileName(vendor));
            Files.createDirectories(hostDataPath);
            if (!Files.exists(markerFilePath)) {
                Files.createFile(markerFilePath);
            }
            log.info("ClickHouse marker file ensured: {}", markerFilePath);
            
            return; // Skip JPA initialization below - already created via SQL
        }

        log.info("[" + vendor + "] Starting JPA initialization for {}", vendor);
        log.info("[" + vendor + "] Persistence unit: northwind-{}", vendor.name().toLowerCase());

        EntityManagerFactory emf = null;
        EntityManager em = null;
        String persistenceUnitName = "northwind-" + vendor.name().toLowerCase();

        try {
            Map<String, String> props = getJpaProperties(vendor, true);
            // Db2's driver is downloaded at its first use and loaded apart, so persistence.xml names no driver for
            // Db2 and Hibernate reaches it by the URL, through DriverManager.
            com.sourcekraft.documentburster.common.db.JdbcDrivers.loadForUrl(props.get("jakarta.persistence.jdbc.url"));

            // For DB2, set default schema explicitly (optional but safer)
            if (vendor == DatabaseVendor.DB2) {
                props.putIfAbsent("hibernate.default_schema", "DB2INST1");
            }

            // For Supabase, constrain Hibernate to public schema only.
            // supabase_admin sees auth/storage/vault schemas — without this,
            // Hibernate may interfere with Supabase internal objects.
            if (vendor == DatabaseVendor.SUPABASE) {
                props.putIfAbsent("hibernate.default_schema", "public");
            }

            log.info("[" + vendor + "] JPA properties: url={}, user={}",
                    props.get("jakarta.persistence.jdbc.url"),
                    props.get("jakarta.persistence.jdbc.user"));

            log.info("[" + vendor + "] Creating EntityManagerFactory");

            // Retry EMF creation to ride over transient DB2 readiness (-4499) issues
            RetryPolicy<EntityManagerFactory> emfRetry = new RetryPolicy<EntityManagerFactory>()
                    .handle(Throwable.class)
                    .withDelay(Duration.ofSeconds(5))
                    .withMaxRetries(5)
                    .onFailedAttempt(ev -> {
                        Throwable t = ev.getLastFailure();
                        log.warn("EMF creation failed (attempt {} of {}): {}",
                                ev.getAttemptCount(), 5, t != null ? t.getMessage() : "unknown");
                    });

            emf = Failsafe.with(emfRetry).get(() ->
                    Persistence.createEntityManagerFactory(persistenceUnitName, props)
            );

            log.info("[" + vendor + "] Creating EntityManager");
            em = emf.createEntityManager();

            log.info("[" + vendor + "] Running NorthwindDataGenerator");

            NorthwindDataGenerator generator = new NorthwindDataGenerator(em);
            generator.generateAll();

            log.info("[" + vendor + "] Data generation complete, creating marker file");

            if (vendor != DatabaseVendor.SQLITE) {
                Path markerFilePath = hostDataPath.resolve(markerFileName(vendor));
                Files.createDirectories(hostDataPath);
                if (!Files.exists(markerFilePath)) {
                    Files.createFile(markerFilePath);
                }
                log.info("[" + vendor + "] Marker file ensured: {}", markerFilePath);
            }
        } finally {
            if (em != null && em.isOpen()) {
                em.close();
            }
            if (emf != null && emf.isOpen()) {
                emf.close();
            }
        }
    }
	
	private boolean northwindExistsInDatabase(DatabaseVendor vendor) {
		try (Connection conn = connect(
				getJdbcUrl(vendor), getUsername(vendor), getPassword(vendor))) {
			try (ResultSet rs = conn.getMetaData().getTables(
					null, null, "Customers", new String[]{"TABLE"})) {
				return rs.next();
			}
		} catch (Exception e) {
			log.debug("[{}] northwindExistsInDatabase check failed: {}", vendor, e.getMessage());
			return false;
		}
	}

	public Map<String, String> getJpaProperties(DatabaseVendor vendor, boolean forDdl) {
		Map<String, String> properties = new HashMap<>();
		properties.put("jakarta.persistence.jdbc.url", getJdbcUrl(vendor));
		properties.put("jakarta.persistence.jdbc.user", getUsername(vendor));
		properties.put("jakarta.persistence.jdbc.password", getPassword(vendor));

		if (forDdl) {
			// All server vendors use drop-and-create for idempotent re-seeding:
			// Hibernate drops and recreates only the tables mapped to @Entity
			// classes, scoped via hibernate.default_schema (see setupDatabase
			// where Supabase gets default_schema=public). Auth/storage/vault
			// schemas on Supabase are outside that scope and never touched.
			// Without drop-and-create the Docker volume holds whatever was
			// first seeded, forever — so a generator code change never reaches
			// the test database.
			properties.put("jakarta.persistence.schema-generation.database.action", "drop-and-create");
			properties.put("hibernate.hbm2ddl.auto", "create");
		}

		return properties;
	}

	public String getUsername(DatabaseVendor vendor) {
		String[] given = jdbcOverrides.get(vendor);
		return given != null ? given[1] : vendor.getDefaultUser();
	}

	public String getPassword(DatabaseVendor vendor) {
		String[] given = jdbcOverrides.get(vendor);
		return given != null ? given[2] : vendor.getDefaultPassword();
	}

	public boolean isRunning(DatabaseVendor vendor) {
		return runningDatabases.getOrDefault(vendor, false);
	}

	public Path getActualDataPath(DatabaseVendor vendor) {
		return activeDataPaths.get(vendor);
	}

	public Integer getActualHostPort(DatabaseVendor vendor) {
		return activeHostPorts.get(vendor);
	}

	private Path getDefaultHostDataPath(DatabaseVendor vendor) {
		String subDirName = "sample-northwind-" + vendor.name().toLowerCase().replace("_", "-");
		return Paths.get(this.baseDataPath, subDirName).toAbsolutePath();
	}

	private Integer getDefaultHostPort(DatabaseVendor vendor) {
		return vendor.getContainerPort();
	}

	@Override
	public void close() throws Exception {
		for (DatabaseVendor vendor : DatabaseVendor.values()) {
			if (isRunning(vendor)) {
				stopDatabase(vendor);
			}
		}
	}

	public String getDatabaseVersion(DatabaseVendor vendor) throws Exception {
		try (Connection conn = connect(getJdbcUrl(vendor), getUsername(vendor),
				getPassword(vendor))) {
			return conn.getMetaData().getDatabaseProductVersion();
		}
	}

	public boolean testDatabaseConnection(DatabaseVendor vendor) throws Exception {

		try (Connection conn = connect(getJdbcUrl(vendor), getUsername(vendor),
				getPassword(vendor))) {
			return conn.isValid(2); // Timeout in seconds
		}
	}

	public List<String> getTableNames(DatabaseVendor vendor) throws Exception {
		List<String> tableNames = new ArrayList<>();

		try (Connection conn = connect(getJdbcUrl(vendor), getUsername(vendor),
				getPassword(vendor))) {
			try (ResultSet rs = conn.getMetaData().getTables(null, null, "%", new String[] { "TABLE" })) {
				while (rs.next()) {
					tableNames.add(rs.getString("TABLE_NAME"));
				}
			}
		}
		return tableNames;
	}

	public int getTableCount(DatabaseVendor vendor, String tableName) throws Exception {

		try (Connection conn = connect(getJdbcUrl(vendor), getUsername(vendor),
				getPassword(vendor))) {
			try (Statement stmt = conn.createStatement();
					ResultSet rs = stmt.executeQuery("SELECT COUNT(*) FROM \"" + tableName + "\"")) {
				if (rs.next()) {
					return rs.getInt(1);
				}
			}
		}
		return 0;
	}
}
