package com.sourcekraft.documentburster.common;

import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardOpenOption;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Collections;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.zeroturnaround.exec.ProcessExecutor;
import org.zeroturnaround.exec.ProcessResult;
import org.zeroturnaround.exec.stop.DestroyProcessStopper;
import org.zeroturnaround.exec.stream.slf4j.Slf4jStream;
import org.apache.commons.lang3.StringUtils;

import com.sourcekraft.documentburster.utils.Utils;

import com.sourcekraft.documentburster.common.db.northwind.NorthwindManager;
import com.sourcekraft.documentburster.common.db.northwind.NorthwindManager.DatabaseVendor;

/**
 * Command-line interface for managing different families of "services".
 * Currently supports the 'database' family using NorthwindManager.
 */
public class ServicesManager {

	private static final Logger log = LoggerFactory.getLogger(ServicesManager.class);

	// Keep direct manager for now, assuming 'database' family uses NorthwindManager
	private static final NorthwindManager dbManager;
	static {
		try {
			dbManager = new NorthwindManager();
		} catch (Exception e) {
			throw new RuntimeException("Failed to initialize NorthwindManager", e);
		}
	}

	// Define the family name this CLI currently handles primarily
	private static final String DB_FAMILY = "database";
	private static final String APP_FAMILY = "app";
	private static final String NORTHWIND_PACK = "northwind"; // Specific pack name within the database family
	private static final String CACHE_PACK = "cache"; // Cache services (Redis) — no Northwind provisioning
	private static final String TIMESERIES_PACK = "timeseries"; // Time-series DBs (TimescaleDB) — no Northwind provisioning

	// Command constants
	private static final String CMD_START = "start";
	private static final String CMD_STOP = "stop";
	private static final String CMD_RESTART = "restart";
	private static final String CMD_LIST = "list";
	private static final String CMD_INFO = "info";
	private static final String CMD_QUERY = "query"; // Keep Northwind query capability

	// Programmatic API: Result and execute() entrypoint
	public static class Result {
		public final String status;
		public final String output;

		public Result(String status, String output) {
			this.status = status;
			this.output = output;
		}
	}

	/**
	 * The answer for a command or name this class does not know. A start whose command box has a mistyped pack or
	 * family ends here without an exception, so it says so beside its Starting button too.
	 */
	private static Result unknown(String text) {
		StartProgress.fail("Failed: " + text);
		return new Result("error", text);
	}

	/**
	 * The services of this installation that run, each with its name and Docker's word on it, "Up 2 hours (healthy)".
	 */
	public static List<Map<String, Object>> running() throws Exception {
		ProcessResult result = new ProcessExecutor()
				.command("docker", "ps", "--format",
						"{{.Names}}|{{.Status}}|{{.Label `com.docker.compose.project.config_files`}}")
				.readOutput(true).timeout(30, TimeUnit.SECONDS).execute();
		String containers = result.getOutput().getUTF8();
		if (result.getExitValue() != 0)
			throw new IllegalStateException(containers.trim());
		return startedFrom(Paths.get(Utils.resolvePathAgainstPortableDir("config")).toAbsolutePath().normalize().getParent()
				.toString(), containers);
	}

	/** Of the containers {@code docker ps} lists, those Compose started from a file in the installation's folder. */
	static List<Map<String, Object>> startedFrom(String installationDir, String containers) {
		String folder = installationDir.replace("\\", "/").toLowerCase() + "/";
		List<Map<String, Object>> services = new ArrayList<>();
		for (String container : containers.split("\\R")) {
			String[] parts = container.split("\\|", 3);
			if (parts.length < 3 || !parts[2].replace("\\", "/").toLowerCase().startsWith(folder))
				continue;
			Map<String, Object> service = new LinkedHashMap<>();
			service.put("name", parts[0]);
			service.put("status", parts[1]);
			services.add(service);
		}
		return services;
	}

	/**
	 * Unified command executor used by both main() and external callers. Supports
	 * global commands (help, exit) and database family commands (start, stop, list,
	 * info, query, help).
	 */
	public static Result execute(String commandLine) throws Exception {
        String[] tokens = commandLine.trim().split("\\s+");

        // Family: database
        if (tokens[0].equalsIgnoreCase(DB_FAMILY)) {
			String subCmd = tokens[1].toLowerCase();

			String packName = tokens[2].toLowerCase();
			String managerArgsString = tokens.length > 3
					? String.join(" ", java.util.Arrays.copyOfRange(tokens, 3, tokens.length))
					: "";

			if (packName.equals(NORTHWIND_PACK)) {
				switch (subCmd) {
					case CMD_START: {
						String out = oneAtATime(packName, managerArgsString,
								() -> captureOutput(() -> handleNorthwindStart(managerArgsString)));
						String status = (out.contains("✓ Northwind") || out.contains("database is running")) ? "running"
								: (out.contains("✗") ? "error" : "running");
						return new Result(status, out);
					}
					case CMD_STOP: {
						String out = oneAtATime(packName, managerArgsString,
								() -> captureOutput(() -> handleNorthwindStop(managerArgsString)));
						return new Result("stopped", out);
					}
					case CMD_LIST: {
						String out = captureOutput(() -> handleNorthwindList());
						return new Result("ok", out);
					}
					case CMD_INFO: {
						String out = captureOutput(() -> handleNorthwindInfo(managerArgsString));
						String status = out.contains("Status:    RUNNING") ? "running"
								: (out.contains("is not running") ? "stopped" : "ok");
						return new Result(status, out);
					}
					case CMD_QUERY: {
						String out = captureOutput(() -> handleNorthwindQuery(managerArgsString));
						String status = out.toLowerCase().contains("error") ? "error" : "ok";
						return new Result(status, out);
					}
					default:
						return unknown("Unknown database command: " + subCmd);
				}
			} else if (packName.equals(CACHE_PACK)) {
				// Cache services (e.g. Redis): just docker compose, skip Northwind provisioning
				switch (subCmd) {
					case CMD_START: {
						String out = oneAtATime(packName, managerArgsString,
								() -> captureOutput(() -> handleCacheStart(managerArgsString)));
						String status = out.contains("✓") ? "running" : (out.contains("✗") ? "error" : "running");
						return new Result(status, out);
					}
					case CMD_STOP: {
						String out = oneAtATime(packName, managerArgsString,
								() -> captureOutput(() -> handleCacheStop(managerArgsString)));
						return new Result("stopped", out);
					}
					default:
						return unknown("Unknown cache command: " + subCmd);
				}
			} else if (packName.equals(TIMESERIES_PACK)) {
				// Time-series DBs (e.g. TimescaleDB): just docker compose, skip Northwind provisioning
				switch (subCmd) {
					case CMD_START: {
						String out = oneAtATime(packName, managerArgsString,
								() -> captureOutput(() -> handleTimeseriesStart(managerArgsString)));
						String status = out.contains("✓") ? "running" : (out.contains("✗") ? "error" : "running");
						return new Result(status, out);
					}
					case CMD_STOP: {
						String out = oneAtATime(packName, managerArgsString,
								() -> captureOutput(() -> handleTimeseriesStop(managerArgsString)));
						return new Result("stopped", out);
					}
					default:
						return unknown("Unknown timeseries command: " + subCmd);
				}
			} else {
				return unknown("Unknown pack name '" + packName + "' in family '" + DB_FAMILY + "'.");
			}
		}

		// Family: app
		else if (tokens[0].equalsIgnoreCase(APP_FAMILY)) {
			String subCmd = tokens[1].toLowerCase();

			String serviceName = tokens[2];
			String args = tokens.length > 3
					? String.join(" ", java.util.Arrays.copyOfRange(tokens, 3, tokens.length))
					: "";

			switch (subCmd) {
				case CMD_START: {
					String out = captureOutput(() -> handleAppStart(serviceName, args));
					String status = out.contains("✓") ? "running" : (out.contains("✗") ? "error" : "running");
					return new Result(status, out);
				}
				case CMD_STOP: {
					String out = captureOutput(() -> handleAppStop(serviceName, args));
					return new Result(out.contains("✗") ? "error" : "stopped", out);
				}
				case CMD_RESTART: {
					String out = captureOutput(() -> handleAppRestart(serviceName, args));
					String status = out.contains("✓") ? "running" : (out.contains("✗") ? "error" : "running");
					return new Result(status, out);
				}
				default:
					return unknown("Unknown app command: " + subCmd);
			}
		}

		return unknown("Unknown family or command: " + tokens[0]);
	}

	@FunctionalInterface
	private interface ThrowableRunnable {
		void run() throws Exception;
	}

	/** The capture of the command running on this thread; unset outside {@link #captureOutput}. */
	private static final ThreadLocal<PrintStream> CAPTURE = new ThreadLocal<>();

	/** Where this class prints: the capture of the command running on this thread, else the console. */
	private static PrintStream out() {
		PrintStream capture = CAPTURE.get();
		return capture != null ? capture : System.out;
	}

	/**
	 * Runs a handler and returns what it printed through {@link #out()}. The capture belongs to the
	 * calling thread only, so commands running at the same time (a start of one pack, a stop of
	 * another) never see each other's lines, and System.out stays the console for everyone else.
	 */
	private static String captureOutput(ThrowableRunnable action) throws Exception {
		ByteArrayOutputStream baos = new ByteArrayOutputStream();
		PrintStream before = CAPTURE.get();
		try (PrintStream ps = new PrintStream(baos, true, StandardCharsets.UTF_8)) {
			CAPTURE.set(ps);
			action.run();
		} finally {
			if (before == null) {
				CAPTURE.remove();
			} else {
				CAPTURE.set(before);
			}
		}
		return baos.toString(StandardCharsets.UTF_8);
	}

	/**
	 * One start or stop at a time per database, as {@link #APP_LOCKS} does for the apps. A start does
	 * more than {@code docker compose up}: it waits for the database to answer and loads the sample
	 * data, which can take minutes after Docker already reports the container running. A stop that
	 * arrives meanwhile waits for the start to end, then stops a database that is whole, instead of
	 * removing the container from under the load.
	 */
	private static final java.util.concurrent.ConcurrentHashMap<String, java.util.concurrent.locks.ReentrantLock> DB_LOCKS =
			new java.util.concurrent.ConcurrentHashMap<>();

	private static String oneAtATime(String packName, String managerArgsString,
			java.util.concurrent.Callable<String> action) throws Exception {
		String target = managerArgsString.trim().split("\\s+")[0].toLowerCase();
		java.util.concurrent.locks.ReentrantLock lock = DB_LOCKS.computeIfAbsent(packName + "/" + target,
				k -> new java.util.concurrent.locks.ReentrantLock());
		lock.lock();
		try {
			return action.call();
		} finally {
			lock.unlock();
		}
	}

	/**
	 * Handle the 'database start northwind' command. Parses managerArgsString for
	 * vendor, path, port.
	 */
	private static void handleNorthwindStart(String managerArgsString) throws Exception {

		// Parse vendor, path, port from args
		String[] parts = managerArgsString.split("\\s+");
		String vendorName = parts[0].toUpperCase();
		String customPath = null;
		Integer customPort = null;

		// Determine path and port based on number of arguments (same logic as before)
		if (parts.length > 1) {
			// If second argument is numeric, treat as port; otherwise as path
			boolean isNumeric = parts[1].matches("\\d+");
			if (isNumeric) {
				customPort = Integer.parseInt(parts[1]);
			} else {
				customPath = parts[1];
				if (parts.length > 2) {
					customPort = Integer.parseInt(parts[2]);
				}
			}
		}

		DatabaseVendor vendor = DatabaseVendor.valueOf(vendorName);
		dbManager.startDatabase(vendor, customPath, customPort);
	}

	/**
	 * Handle 'database stop northwind <vendor>'
	 * 
	 * @throws Exception
	 */
	private static void handleNorthwindStop(String managerArgsString) throws Exception {

		String vendorName = managerArgsString.split("\\s+")[0].toUpperCase();
		DatabaseVendor vendor = DatabaseVendor.valueOf(vendorName);
		dbManager.stopDatabase(vendor); // Call manager
	}

	/**
	 * Handle 'database start cache <service> [port]'.
	 * Runs docker compose in the db/ folder — no data provisioning needed.
	 */
	private static void handleCacheStart(String managerArgsString) throws Exception {
		String[] parts = managerArgsString.split("\\s+");
		String serviceName = parts[0].toLowerCase();
		Integer customPort = parts.length > 1 ? Integer.parseInt(parts[1]) : null;

		String dbFolderPath = Utils.getDbFolderPath();
		Path workingDir = Paths.get(dbFolderPath);

		List<String> command = new ArrayList<>();
		command.add("docker");
		command.add("compose");
		command.add("-f");
		command.add("docker-compose.yml");
		command.add("up");
		command.add("-d");
		command.add("--remove-orphans");
		command.add(serviceName);

		ProcessExecutor executor = new ProcessExecutor()
				.command(command)
				.directory(workingDir.toFile())
				.readOutput(true)
				.redirectOutput(StartProgress.lines(null))
				.timeout(300, TimeUnit.SECONDS).stopper(DestroyProcessStopper.INSTANCE);

		if (customPort != null) {
			Map<String, String> env = new HashMap<>(System.getenv());
			env.put("REDIS_PORT", customPort.toString());
			executor.environment(env);
		}

		log.info("[CACHE] Executing: {} in {}", String.join(" ", command), workingDir);
		ProcessResult result = executor.execute();

		if (result.getExitValue() == 0) {
			out().println("✓ Cache service '" + serviceName + "' started successfully.");
			StartProgress.say("Container is up, waiting for it to answer");
		} else {
			out().println("✗ Failed to start cache service '" + serviceName + "'. Exit code: " + result.getExitValue());
			StartProgress.fail("Failed to start (exit code " + result.getExitValue() + ")");
		}
	}

	/**
	 * The HOST path of a folder inside this installation, or null when DataPallas does not run inside the
	 * shipped Docker server. There the compose commands below run in here while the daemon is the host's,
	 * so an app's relative bind mounts ("./config/synapse") would be resolved against /app/... — a path
	 * that exists only in this container. Docker then creates empty folders and the app starts broken
	 * (Agora's matrix-synapse: "homeserver.yaml does not exist").
	 *
	 * The mapping comes from this container's own mounts (its id is /etc/hostname), so it is the path in
	 * the daemon's own form and needs nothing from the user. DATAPALLAS_HOST_DIR is an optional override
	 * for anyone who mounts the installation differently.
	 *
	 * That host path is then made to exist in here too, as a symlink to the folder it stands for, because compose
	 * reads .env, env_file and the build context itself, all relative to the project directory (matomo and
	 * cms-webportal-playground have env_file entries — without the symlink compose stops with "env file
	 * ... not found"). With the symlink one path works for both sides: the client reads the files through
	 * it, and the daemon gets a string that is real on the host.
	 *
	 * On Docker Desktop for Windows a mount's Source comes back in the host's own form (C:\\...), which is
	 * not an absolute path for this Linux JVM: it is rewritten first to the daemon's /host_mnt/c/... form
	 * (see daemonPathOf), and from there everything works as on Linux.
	 *
	 * The other three environments never get here at all: Electron, and a Server started directly on the
	 * host JVM on Windows or Linux, run compose exactly as before, because only the Docker server image
	 * exports RUNNING_IN_DOCKER. Nothing below runs, no docker process is spawned, on a host without
	 * Docker installed included.
	 */
	private static String hostPathOf(Path folder) {
		if (!Utils.isRunningInDocker())
			return null;

		Path wanted = folder.toAbsolutePath().normalize();

		String[] roots = rootsFor(wanted);
		if (roots == null) {
			warnOnceAboutHostPath("none of this container's mounts says where " + wanted + " is on the host");
			return null;
		}

		Path inHere = Paths.get(roots[0]), onHost = Paths.get(daemonPathOf(roots[1]));
		if (!onHost.isAbsolute() || !makeVisibleInHere(onHost, inHere)) {
			warnOnceAboutHostPath("the host path " + onHost + " cannot be made visible inside this container");
			return null;
		}

		return onHost.resolve(inHere.relativize(wanted)).toString();
	}

	/**
	 * { the path in this container, the path on the host } of the closest thing that covers this folder,
	 * or null if nothing does. DATAPALLAS_HOST_DIR wins when it is set; otherwise the answer comes from
	 * this container's own mounts. The shipped bundle mounts its 13 data folders one by one and not the
	 * installation itself, so the match has to be per folder: /app/_apps is a mount, /app is not, and
	 * /app/tools (which the image ships and the host does not have) is deliberately no match at all.
	 */
	private static String[] rootsFor(Path wanted) {
		Path installation = Paths.get(Utils.getPortableExecutableDir()).toAbsolutePath().normalize();

		String configured = System.getenv("DATAPALLAS_HOST_DIR");
		if (configured != null && !configured.isEmpty() && wanted.startsWith(installation))
			return new String[] { installation.toString(), configured };

		try {
			Path hostname = Paths.get("/etc/hostname");
			if (!Files.exists(hostname))
				return null;
			String containerId = new String(Files.readAllBytes(hostname)).trim();
			if (containerId.isEmpty())
				return null;

			ProcessResult inspect = new ProcessExecutor()
					.command("docker", "inspect", containerId, "--format",
							"{{range .Mounts}}{{.Destination}}\t{{.Source}}\n{{end}}")
					.readOutput(true).execute();
			if (inspect.getExitValue() != 0) {
				log.warn("docker inspect {} failed (exit code {}): {}", containerId, inspect.getExitValue(),
						inspect.getOutput().getString().trim());
				return null;
			}

			String bestDestination = null, bestSource = null;
			for (String line : inspect.getOutput().getString().split("\\R")) {
				String[] parts = line.split("\t");
				if (parts.length != 2 || parts[0].isEmpty() || parts[1].isEmpty())
					continue;
				if (wanted.startsWith(Paths.get(parts[0]))
						&& (bestDestination == null || parts[0].length() > bestDestination.length())) {
					bestDestination = parts[0];
					bestSource = parts[1];
				}
			}
			if (bestDestination == null)
				return null;

			return new String[] { bestDestination, bestSource };
		} catch (Exception e) {
			log.warn("Could not read this container's mounts: {}", e.getMessage());
			return null;
		}
	}

	/**
	 * A Windows host path (C:\\Projects\\DataPallas\\_apps, how Docker Desktop for Windows reports the
	 * Source of a mount, and how a Windows user writes DATAPALLAS_HOST_DIR) in the form Docker Desktop's
	 * daemon also takes, /host_mnt/c/Projects/DataPallas/_apps: absolute for this JVM and for compose, so the
	 * symlink and --project-directory work as on Linux. Anything else is returned as it is.
	 *
	 * Checked on Docker Desktop for Windows (WSL 2 engine, 2026-10-26): from inside a container, compose with
	 * --project-directory /host_mnt/c/... and a symlink of it to the mounted folder bound ./conf to the
	 * real Windows folder (so did /run/desktop/mnt/host/c/... and /c/...). /host_mnt is the drives' own
	 * path under the Hyper-V engine. Without it, Agora's matrix-synapse started on an empty folder.
	 */
	private static String daemonPathOf(String source) {
		if (source.length() < 3 || !Character.isLetter(source.charAt(0)) || source.charAt(1) != ':'
				|| (source.charAt(2) != '\\' && source.charAt(2) != '/'))
			return source;
		return "/host_mnt/" + Character.toLowerCase(source.charAt(0)) + "/"
				+ source.substring(3).replace('\\', '/').replaceAll("/+$", "");
	}

	/**
	 * Makes the host path resolve in here as well, by pointing it at the folder it stands for. Nothing
	 * that is already there is ever replaced: when the two are the same folder already (the bundle sits
	 * at the same path on both sides) there is nothing to do, and when something else occupies the path
	 * the caller falls back rather than write over it.
	 */
	private static boolean makeVisibleInHere(Path onHost, Path inHere) {
		try {
			if (Files.exists(onHost, LinkOption.NOFOLLOW_LINKS)) {
				if (Files.isSymbolicLink(onHost) && !Files.readSymbolicLink(onHost).equals(inHere))
					Files.delete(onHost); // ours, from an installation that has moved since
				else
					return Files.isSameFile(onHost, inHere);
			}
			Files.createDirectories(onHost.getParent());
			Files.createSymbolicLink(onHost, inHere);
			log.info("{} is {} on the host; linked it in here so compose reads the same files", inHere, onHost);
			return true;
		} catch (Exception e) {
			log.warn("Could not link {} to {} in this container: {}", onHost, inHere, e.getMessage());
			return false;
		}
	}

	private static boolean hostPathWarned = false;

	private static void warnOnceAboutHostPath(String because) {
		if (hostPathWarned)
			return;
		hostPathWarned = true;
		log.warn("Apps will be started with their bind mounts resolved against this container instead of the "
				+ "host, which leaves them empty and can break the app: {}. Set DATAPALLAS_HOST_DIR to the "
				+ "folder this installation is in on the host to fix it.", because);
	}

	/**
	 * Tells compose where the app folder is on the host, so relative bind mounts land on the real files.
	 * The same path resolves in here too (see hostPathOf), so .env, env_file and build contexts keep
	 * working. Also used by NorthwindManager for the database starter packs.
	 */
	public static void addHostProjectDirectory(List<String> command, Path workingDir) {
		String onHost = hostPathOf(workingDir);
		if (onHost == null)
			return;
		command.add("--project-directory");
		command.add(onHost);
		log.info("Compose project directory on the host: {}", onHost);
	}

	/**
	 * Handle 'database stop cache <service>'.
	 */
	private static void handleCacheStop(String managerArgsString) throws Exception {
		String serviceName = managerArgsString.split("\\s+")[0].toLowerCase();

		String dbFolderPath = Utils.getDbFolderPath();
		Path workingDir = Paths.get(dbFolderPath);

		List<String> command = new ArrayList<>();
		command.add("docker");
		command.add("compose");
		command.add("-f");
		command.add("docker-compose.yml");
		command.add("stop");
		command.add(serviceName);

		log.info("[CACHE] Executing: {} in {}", String.join(" ", command), workingDir);
		new ProcessExecutor()
				.command(command)
				.directory(workingDir.toFile())
				.timeout(120, TimeUnit.SECONDS).stopper(DestroyProcessStopper.INSTANCE)
				.execute();

		out().println("✓ Cache service '" + serviceName + "' stopped.");
	}

	/**
	 * Handle 'database start timeseries <service> [port]'.
	 * Runs docker compose in the db/ folder — no data provisioning needed.
	 */
	private static void handleTimeseriesStart(String managerArgsString) throws Exception {
		String[] parts = managerArgsString.split("\\s+");
		String serviceName = parts[0].toLowerCase();
		Integer customPort = parts.length > 1 ? Integer.parseInt(parts[1]) : null;

		String dbFolderPath = Utils.getDbFolderPath();
		Path workingDir = Paths.get(dbFolderPath);

		List<String> command = new ArrayList<>();
		command.add("docker");
		command.add("compose");
		command.add("-f");
		command.add("docker-compose.yml");
		command.add("up");
		command.add("-d");
		command.add("--remove-orphans");
		command.add(serviceName);

		ProcessExecutor executor = new ProcessExecutor()
				.command(command)
				.directory(workingDir.toFile())
				.readOutput(true)
				.redirectOutput(StartProgress.lines(null))
				.timeout(300, TimeUnit.SECONDS).stopper(DestroyProcessStopper.INSTANCE);

		if (customPort != null) {
			Map<String, String> env = new HashMap<>(System.getenv());
			env.put("TIMESCALE_PORT", customPort.toString());
			executor.environment(env);
		}

		log.info("[TIMESERIES] Executing: {} in {}", String.join(" ", command), workingDir);
		ProcessResult result = executor.execute();

		if (result.getExitValue() == 0) {
			out().println("✓ Time-series DB '" + serviceName + "' started successfully.");
			StartProgress.say("Container is up, waiting for it to answer");
		} else {
			out().println("✗ Failed to start time-series DB '" + serviceName + "'. Exit code: " + result.getExitValue());
			StartProgress.fail("Failed to start (exit code " + result.getExitValue() + ")");
		}
	}

	/**
	 * Handle 'database stop timeseries <service>'.
	 */
	private static void handleTimeseriesStop(String managerArgsString) throws Exception {
		String serviceName = managerArgsString.split("\\s+")[0].toLowerCase();

		String dbFolderPath = Utils.getDbFolderPath();
		Path workingDir = Paths.get(dbFolderPath);

		List<String> command = new ArrayList<>();
		command.add("docker");
		command.add("compose");
		command.add("-f");
		command.add("docker-compose.yml");
		command.add("stop");
		command.add(serviceName);

		log.info("[TIMESERIES] Executing: {} in {}", String.join(" ", command), workingDir);
		new ProcessExecutor()
				.command(command)
				.directory(workingDir.toFile())
				.timeout(120, TimeUnit.SECONDS).stopper(DestroyProcessStopper.INSTANCE)
				.execute();

		out().println("✓ Time-series DB '" + serviceName + "' stopped.");
	}

	/**
	 * Handle 'database list northwind'
	 * 
	 * @throws Exception
	 */
	private static void handleNorthwindList() throws Exception {
		// Specific header
		for (DatabaseVendor vendor : DatabaseVendor.values()) {
			boolean running = dbManager.isRunning(vendor);
			if (running) {
				dbManager.getDatabaseVersion(vendor); // Use dbManager method for consistency
			}
		}
	}

	/** Handle 'database info northwind <vendor>' */
	private static void handleNorthwindInfo(String managerArgsString) throws Exception {

		String vendorName = managerArgsString.split("\\s+")[0].toUpperCase();
		DatabaseVendor vendor = DatabaseVendor.valueOf(vendorName);
		if (!dbManager.isRunning(vendor)) {
			return;
		}

		dbManager.getActualDataPath(vendor);
		dbManager.getActualHostPort(vendor);
		dbManager.getJdbcUrl(vendor);
		dbManager.getUsername(vendor);
		dbManager.getPassword(vendor);
		dbManager.getDatabaseVersion(vendor);
		Map<String, String> jpaProps = dbManager.getJpaProperties(vendor, false);
		for (Map.Entry<String, String> entry : jpaProps.entrySet()) {
			if (entry.getKey().startsWith("jakarta.persistence.jdbc")
					|| entry.getKey().startsWith("hibernate.dialect")) {
				// Process entry but don't print
			}
		}
		// Print table count (using existing helper)
		try (Connection conn = dbManager.getConnection(vendor)) {
			if (conn != null) {
				try (Statement stmt = conn.createStatement()) {
					printDatabaseStats(vendor, conn, stmt); // Keep helper
				}
			}
		}
	}

	/** Handle 'database query northwind <vendor> <sql>' */
	private static void handleNorthwindQuery(String managerArgsString) throws Exception {
		String[] parts = managerArgsString.split("\\s+", 2); // Split vendor from SQL

		String vendorName = parts[0].toUpperCase();
		String sql = parts[1].trim();

		DatabaseVendor vendor = DatabaseVendor.valueOf(vendorName);
		if (!dbManager.isRunning(vendor)) {
			return;
		}

		try (Connection conn = dbManager.getConnection(vendor)) {
			if (conn == null)
				return;
			try (Statement stmt = conn.createStatement()) {
				boolean isQuery = stmt.execute(sql);
				if (isQuery) {
					try (ResultSet rs = stmt.getResultSet()) {
						printResultSet(rs); // Keep helper
					}
				} else {
					stmt.getUpdateCount();
				}
			}
		}
	}

	/** Print database statistics (Keep for Northwind info) */
	private static void printDatabaseStats(DatabaseVendor vendor, Connection conn, Statement stmt) throws Exception {
		String tableQuery = null;
		// (Keep the switch statement for different vendor queries as before)
		switch (vendor) {
			case ORACLE:
				tableQuery = "SELECT table_name, num_rows FROM user_tables ORDER BY table_name";
				break;
			case SQLSERVER:
				tableQuery = "SELECT t.name AS table_name, p.rows AS num_rows FROM sys.tables t JOIN sys.schemas s ON t.schema_id = s.schema_id JOIN sys.partitions p ON t.object_id = p.object_id WHERE p.index_id IN (0, 1) AND s.name = SCHEMA_NAME() ORDER BY t.name";
				break;
			case DB2:
				tableQuery = "SELECT tabname AS table_name, card AS num_rows FROM syscat.tables WHERE tabschema = CURRENT SCHEMA ORDER BY tabname";
				break;
			case POSTGRES:
			case SUPABASE:
				tableQuery = "SELECT tablename AS table_name, COALESCE(n_live_tup, 0) AS num_rows FROM pg_stat_user_tables WHERE schemaname = current_schema() ORDER BY tablename";
				break;
			case MYSQL:
			case MARIADB:
				tableQuery = "SELECT table_name, table_rows AS num_rows FROM information_schema.tables WHERE table_schema = DATABASE() ORDER BY table_name";
				break;
			case SQLITE:
				try (ResultSet rs = stmt.executeQuery(
						"SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")) {
					while (rs.next()) {
						String tableName = rs.getString(1);
						try (Statement countStmt = conn.createStatement();
								ResultSet countRs = countStmt
										.executeQuery("SELECT COUNT(*) FROM \"" + tableName + "\"")) {
							if (countRs.next())
								countRs.getLong(1);
						}
					}
				}
				return; // Exit after handling SQLite
			default:
				return;
		}
		// Execute query for other databases
		try (ResultSet rs = stmt.executeQuery(tableQuery)) {
			while (rs.next()) {
				rs.getString("table_name");
				rs.getLong("num_rows");
				if (rs.wasNull()) {
					// Handle null case
				}
			}
		}
	}

	/** Print result set (Keep for Northwind query) */
	private static void printResultSet(ResultSet rs) throws Exception {
		ResultSetMetaData metaData = rs.getMetaData();
		int columnCount = metaData.getColumnCount();
		int[] columnWidths = new int[columnCount];
		for (int i = 1; i <= columnCount; i++)
			columnWidths[i - 1] = metaData.getColumnLabel(i).length();
		List<String[]> rows = new java.util.ArrayList<>();
		while (rs.next()) {
			String[] row = new String[columnCount];
			for (int i = 1; i <= columnCount; i++) {
				String value = rs.getString(i);
				value = value == null ? "NULL" : value;
				row[i - 1] = value;
				columnWidths[i - 1] = Math.max(columnWidths[i - 1], value.length());
			}
			rows.add(row);
		}
		final int MAX_COL_WIDTH = 40;
		for (int i = 0; i < columnWidths.length; i++)
			columnWidths[i] = Math.min(columnWidths[i], MAX_COL_WIDTH);
		for (int i = 1; i <= columnCount; i++) {
			// Process column headers but don't print
		}
		if (rows.isEmpty()) {
			// Process empty result but don't print
		} else {
			for (String[] row : rows) {
				for (int i = 0; i < columnCount; i++) {
					String value = row[i];
					if (value.length() > columnWidths[i])
						value = value.substring(0, columnWidths[i] - 3) + "...";
				}
			}
		}
	}

	/**
	 * One start or stop at a time per compose project. The commands arrive on separate threads, and a
	 * start that begins while the previous stop is still running {@code docker compose down} finds
	 * containers it depends on removed under it ("No such container"): it fails, the app stays
	 * stopped, and nothing starts it again. Start and stop of the same compose file take turns.
	 */
	private static final java.util.concurrent.ConcurrentHashMap<String, java.util.concurrent.locks.ReentrantLock> APP_LOCKS =
			new java.util.concurrent.ConcurrentHashMap<>();

	private static java.util.concurrent.locks.ReentrantLock appLock(String serviceName) throws Exception {
		return APP_LOCKS.computeIfAbsent(getComposePath(serviceName), k -> new java.util.concurrent.locks.ReentrantLock());
	}

	/** Handle 'app start <serviceName> [args]' */
	private static void handleAppStart(String serviceName, String args) throws Exception {
		java.util.concurrent.locks.ReentrantLock lock = appLock(serviceName);
		lock.lock();
		try {
			doAppStart(serviceName, args);
		} finally {
			lock.unlock();
		}
	}

	private static void doAppStart(String serviceName, String args) throws Exception {
		// Ensure portable apps config marker exists and .env files are updated when missing
		ensurePortableAppsConfig();
		// System.out.println("Starting app '" + serviceName + "'...");

		String composePath = getComposePath(serviceName);

		// Small, non-intrusive diagnostics to help determine where PORTABLE_EXECUTABLE_DIR comes from
		log.info("PORTABLE_EXECUTABLE_DIR (system property)='{}', env='{}', Utils.getPortableExecutableDir='{}'",
				System.getProperty("PORTABLE_EXECUTABLE_DIR"), System.getenv("PORTABLE_EXECUTABLE_DIR"), Utils.getPortableExecutableDir());

		// Log the compose file path and the JVM process current directory for diagnostics
		log.info("handleAppStart: composePath='{}' | process.cwd='{}'", composePath, Paths.get(".").toAbsolutePath().normalize().toString());

		// Extra diagnostics: resolve the intended working directory absolutely and report file existence
		Path composeFilePathCheck = Paths.get(composePath);
		Path workingDirCheck = composeFilePathCheck.getParent();
		Path absWorkingDir = workingDirCheck.isAbsolute() ? workingDirCheck : Paths.get(".").toAbsolutePath().resolve(workingDirCheck).normalize();
		boolean composeExists = Files.exists(absWorkingDir.resolve(composeFilePathCheck.getFileName()));
		log.info("Resolved workingDir absolute='{}' | compose file exists='{}'", absWorkingDir.toString(), composeExists);

		// Check common testground location presence for quick diagnosis
		boolean testgroundE2eAppsExists = Files.exists(Paths.get(".").toAbsolutePath().resolve("testground").resolve("e2e").resolve("_apps"));
		boolean testgroundAppsExists = Files.exists(Paths.get(".").toAbsolutePath().resolve("testground").resolve("_apps"));
		log.info("testground/e2e/_apps exists='{}' | testground/_apps exists='{}'", testgroundE2eAppsExists, testgroundAppsExists);

		// Set working directory to the compose file's parent (like NorthwindManager)
		Path composeFilePath = Paths.get(composePath);
		Path workingDir = composeFilePath.getParent();
		String composeFileName = composeFilePath.getFileName().toString();

		// The Agora starts alone and the rest of its services follow in the background (AgoraBackgroundSetup says why)
		boolean startsTheAgora = AgoraBackgroundSetup.AGORA_SERVICE.equals(serviceName == null ? "" : serviceName.trim());
		if (startsTheAgora) {
			// The setup an earlier start began, if still going, ends before anything else: a --full's down or a build
			// never runs beside it, and none of its services comes up after them
			AgoraBackgroundSetup.stop(workingDir);
		}

		// Parse flags and port from args
		String customPort = null;
		boolean shouldBuild = false;
		boolean noCache = false;
		boolean enableLiquibase = false;
		boolean enableFull = false;
        
		boolean forceRecreate = false;
		boolean reprovision = false;

		if (args != null && !args.trim().isEmpty()) {
			String[] argParts = args.trim().split("\\s+");
			for (String part : argParts) {
				if (part.matches("\\d+")) {
					customPort = part;
				} else if (part.equalsIgnoreCase("--build")) {
					shouldBuild = true;
				} else if (part.equalsIgnoreCase("--no-cache")) {
					noCache = true;
				} else if (part.equalsIgnoreCase("--liquibase")) {
					enableLiquibase = true;
				} else if (part.equalsIgnoreCase("--full")) {
					// Full = remove local images and use no-cache (heaviest option)
					enableFull = true;
					noCache = true;
				} else if (part.equalsIgnoreCase("--force-recreate")) {
					forceRecreate = true;
				} else if (part.equalsIgnoreCase("--rebuild-theme") || part.equalsIgnoreCase("--theme-rebuild")
						|| part.equalsIgnoreCase("--reprovision")) {
					reprovision = true;
				}
			}
		}

		// Prepare environment variables map (shared between build and up commands)
		java.util.Map<String, String> env = new java.util.HashMap<>(System.getenv());
		if (customPort != null) {
			env.put("HOST_PORT", customPort);
			log.info("Using custom HOST_PORT={}", customPort);
		}
		if (enableLiquibase) {
			env.put("ENABLE_LIQUIBASE_GROOVY_MIGRATIONS", "true");
			env.put("DB_CREATE", "none"); // Disable GORM auto-schema when Liquibase manages migrations (Grails)
			env.put("DDL_AUTO", "none"); // Disable Hibernate ddl-auto when Liquibase manages migrations (Spring Boot)
			log.info(
					"Enabling Liquibase Groovy migrations: ENABLE_LIQUIBASE_GROOVY_MIGRATIONS=true, DB_CREATE=none, DDL_AUTO=none");
		}

		List<String> command = upCommand(workingDir, composeFileName, shouldBuild, startsTheAgora);

		// A start that first downloads or builds images (a build asked for, or images missing: the first start, an
		// upgrade) takes minutes: the page says so while it starts
		String startedService = "cms-webportal-playground".equals(serviceName == null ? "" : serviceName.trim()) ? null
				: serviceName;
		if (shouldBuild || noCache || (startsTheAgora
				? missesOwnImages(workingDir, composeFileName, List.of(AgoraBackgroundSetup.AGORA_SERVICE), env)
				: missesImages(workingDir, composeFileName, startedService, env))) {
			StartProgress.downloadsOrBuildsImages();
		}

		if (reprovision) {
			log.info("Reprovision requested for {} in {}", serviceName, workingDir);

			env.put("FORCE_BUILD", "true");
			
			List<String> helperCmd = new ArrayList<>();
			helperCmd.add("docker");
			helperCmd.add("compose");
			helperCmd.add("-f");
			helperCmd.add(composeFileName);
			helperCmd.add("run");
			helperCmd.add("--rm");
			helperCmd.add("cms-webportal-playground-cli");

			// Run reprovision cleanup:
			// 1. Remove provisioning marker file
			// 2. Remove WordPress provisioning option
			helperCmd.add("sh");
			helperCmd.add("-c");
			helperCmd.add(
				"rm -f /var/www/html/.provisioned || true && " +
				"wp option delete reportburster_demo_data_provisioned --allow-root || true"
			);

			try {
				log.info("Running cms-webportal-playground-cli for reprovision cleanup: {}", helperCmd);

				ProcessResult helperResult = new ProcessExecutor()
					.command(helperCmd)
					.directory(workingDir.toFile())
					.redirectOutput(StartProgress.lines(log))
					.redirectError(StartProgress.lines(log))
					.timeout(600, TimeUnit.SECONDS).stopper(DestroyProcessStopper.INSTANCE)
					.environment(env)
					.execute();

				log.info("Reprovision cleanup exit code: {}", helperResult.getExitValue());
			} catch (Exception e) {
				log.warn("Failed to run reprovision cleanup: {}", e.getMessage());
			}
		}

		// For cms-webportal-playground, default behavior is to start the entire compose
		// file
		// instead of a single declared service. This allows docker-compose to
		// orchestrate
		// service dependencies like the CLI and theme-builder, avoiding hardcoded
		// start/stop calls from the UI.
		// Normalize serviceName (trim to avoid whitespace issues) and log decision
		String normalizedServiceName = serviceName == null ? "" : serviceName.trim();
		log.info("handleAppStart: serviceName='{}' | normalized='{}'", serviceName, normalizedServiceName);
		if (!normalizedServiceName.equals("cms-webportal-playground")) {
			// Start the requested service only; docker-compose will bring up declared
			// dependencies automatically for most apps. For cms-webportal-playground
			// avoid specifying the service so all services declared in the compose
			// file are started and their inter-service dependencies handled by
			// docker-compose.
			command.add(serviceName);
		} else {
			log.info("Starting full compose for cms-webportal-playground (letting compose orchestrate all dependent services)");
		}

		// If --full is requested, run docker compose down --remove-orphans --rmi local
		// first
		if (enableFull) {
			log.info("Running docker compose down --remove-orphans --rmi local first (full mode)");
			List<String> downCmd = new ArrayList<>();
			downCmd.add("docker");
			downCmd.add("compose");
			downCmd.add("-f");
			downCmd.add(composeFileName);
			downCmd.add("down");
			downCmd.add("--remove-orphans");
			downCmd.add("--rmi");
			downCmd.add("local");
			
			ProcessExecutor downExecutor = new ProcessExecutor().command(downCmd).directory(workingDir.toFile())
					.redirectOutput(StartProgress.lines(log))
					.redirectError(StartProgress.lines(log))
					.timeout(300, TimeUnit.SECONDS).stopper(DestroyProcessStopper.INSTANCE)
					.environment(env);
			log.info("Executing down command (full mode): {} in directory: {}", downCmd, workingDir);
			ProcessResult downResult = downExecutor.execute();
			log.info("Down command exit code: {}", downResult.getExitValue());
			if (downResult.getExitValue() != 0) {
				out().println(
						"✗ Failed to run docker compose down for full mode. Exit code: " + downResult.getExitValue());
			}
			removeImagesBuiltUnderTheirOwnName(workingDir, composeFileName, env);
		}

		// If --no-cache is requested, run docker compose build --no-cache first
		if (noCache) {
			log.info("Running docker compose build --no-cache first");
			List<String> buildCommand = new ArrayList<>();
			buildCommand.add("docker");
			buildCommand.add("compose");
			buildCommand.add("-f");
			buildCommand.add(composeFileName);
			buildCommand.add("build");
			buildCommand.add("--no-cache");
			// The requested service and those it depends on that are built: an image a service names (the Agora's
			// prebuilt ones) would otherwise be downloaded by the up below, not built from these sources
			// The Agora's start builds only the Agora: each of its other services is built by its own group, in the
			// background (AgoraBackgroundSetup)
			buildCommand.addAll(startsTheAgora ? List.of(AgoraBackgroundSetup.AGORA_SERVICE)
					: servicesToBuild(workingDir, composeFileName, startedService, serviceName, env));

			ProcessExecutor buildExecutor = new ProcessExecutor().command(buildCommand).directory(workingDir.toFile())
					.redirectOutput(StartProgress.lines(log))
					.redirectError(StartProgress.lines(log))
					.timeout(7200, TimeUnit.SECONDS).stopper(DestroyProcessStopper.INSTANCE)
					.environment(env);

			log.info("Executing build command: {} in directory: {}", buildCommand, workingDir);
			ProcessResult buildResult = buildExecutor.execute();
			if (buildResult.getExitValue() != 0) {
				StartProgress.fail("Failed to build (exit code " + buildResult.getExitValue() + ")");
				out().println("✗ Failed to build app '" + serviceName + "' with --no-cache. Exit code: "
						+ buildResult.getExitValue());
				return;
			}
		}

		log.info("Executing command: {} in directory: {}", command, workingDir);

		// Use ProcessExecutor like NorthwindManager for better output handling
		ProcessExecutor executor = new ProcessExecutor().command(command).directory(workingDir.toFile())
				.redirectOutput(StartProgress.lines(log)) // Capture stdout to log (and the line next to the Start button)
				.redirectError(StartProgress.lines(log)) // Capture stderr to log (Compose writes its progress here)
				.timeout(7200, TimeUnit.SECONDS).stopper(DestroyProcessStopper.INSTANCE) // Add timeout to prevent hanging
				.environment(env); // Pass environment variables including HOST_PORT and
									// ENABLE_LIQUIBASE_GROOVY_MIGRATIONS

		ProcessResult result = executor.execute();

		log.info("Command exit code: {}", result.getExitValue());
		if (result.getExitValue() == 0) {
			out().println("✓ App '" + serviceName + "' started successfully.");
			StartProgress.say("Containers are up, waiting for the app to answer");
			if (startsTheAgora) {
				// The same switches reach every group: each builds its own services as this start asked
				setUpTheAgorasOtherServicesInTheBackground(workingDir, composeFileName, env,
						new AgoraBackgroundSetup.Switches(shouldBuild, noCache), List.of());
			}
		} else {
			// Confirmed failure: escalate to ERROR with context so it surfaces in errors.log
			// and the Errors/Warnings indicator. The Docker output itself already streamed to
			// the INFO log above; we only raise severity here, on a known non-zero exit — stderr
			// stays at INFO so normal progress/warning chatter (npm, browserslist, ...) never cries wolf.
			log.error("Failed to start app '{}' (exit code {}). Compose: {}, workingDir: {}", serviceName,
					result.getExitValue(), composePath, workingDir);
			out().println("✗ Failed to start app '" + serviceName + "'. Exit code: " + result.getExitValue());
			StartProgress.fail("Failed to start (exit code " + result.getExitValue() + ")");
		}
	}

	/**
	 * The start's {@code docker compose ... up}, without the service: {@code --build} when asked for, and for the Agora
	 * {@code --no-deps} (it starts alone; AgoraBackgroundSetup starts the rest after it and says why).
	 */
	static List<String> upCommand(Path workingDir, String composeFileName, boolean shouldBuild, boolean startsTheAgora) {
		List<String> command = new ArrayList<>();
		command.add("docker");
		command.add("compose");
		addHostProjectDirectory(command, workingDir);
		command.add("-f");
		command.add(composeFileName); // Relative to workingDir
		command.add("up");

		// Add --build flag if requested (rebuilds image from Dockerfile)
		if (shouldBuild) {
			command.add("--build");
			log.info("Using --build flag to rebuild image");
		}

		// Add --no-cache flag if requested (requires --build, forces fresh build
		// without cache)
		// Note: --no-cache is a docker build flag, for compose we need to use docker
		// compose build --no-cache first
		// Actually for docker compose up, we can pass --build, but --no-cache needs
		// docker compose build

		command.add("-d");
		command.add("--remove-orphans");
		//if (forceRecreate || shouldBuild || noCache || reprovision) {
		command.add("--force-recreate");
		//}
		if (startsTheAgora) {
			// Only the Agora's own container: its depends_on (Letta Code, Chat2DB, voice...) would make the user wait for
			// all of their downloads before the Agora opens. AgoraBackgroundSetup starts them right after it.
			command.add("--no-deps");
		}
		return command;
	}

	/**
	 * The Agora is up: its other services are set up in the background, one group after the other
	 * (AgoraBackgroundSetup, which says why), each group's images made as the start's switches ask: built again with
	 * --build, built without cache with --no-cache or --full, downloaded when missing with none.
	 * runningServices: those that run already (a server restarted during a setup); a start passes none, so every group
	 * is started again, as a start always recreated every container.
	 */
	private static void setUpTheAgorasOtherServicesInTheBackground(Path workingDir, String composeFileName,
			Map<String, String> env, AgoraBackgroundSetup.Switches switches, List<String> runningServices) {
		List<String> compose = new ArrayList<>(List.of("docker", "compose"));
		addHostProjectDirectory(compose, workingDir);
		compose.addAll(List.of("-f", composeFileName));
		String config = null;
		try {
			config = composeConfig(workingDir, composeFileName, env);
		} catch (Exception e) {
			if (e instanceof InterruptedException) {
				Thread.currentThread().interrupt();
			}
			log.warn("Could not read the services of {}: {}", composeFileName, e.toString());
		}
		boolean buildsEveryGroup = switches.build() || switches.noCache();
		List<AgoraBackgroundSetup.GroupStart> groups = new ArrayList<>();
		List<AgoraBackgroundSetup.Group> notRunning = AgoraBackgroundSetup.groupsNotRunning(runningServices);
		for (AgoraBackgroundSetup.Group group : AgoraBackgroundSetup.Group.values()) {
			boolean running = !notRunning.contains(group);
			boolean downloadsOrBuildsImages = !running
					&& (buildsEveryGroup || missesOwnImages(workingDir, composeFileName, group.services, env));
			groups.add(new AgoraBackgroundSetup.GroupStart(group, builtOf(config, group.services), switches,
					downloadsOrBuildsImages, running));
		}
		log.info("Setting up the Agora's other services in the background ({}): {}", switches, groups);
		AgoraBackgroundSetup.start(workingDir, compose, env, switches, groups);
	}

	/**
	 * Those of the services that Compose builds (ComposeImages.builtOf); when the file cannot be read, all of them
	 * (a {@code build} of a service that only names an image builds nothing).
	 */
	private static List<String> builtOf(String config, List<String> services) {
		try {
			return config == null ? services : ComposeImages.builtOf(config, services);
		} catch (Exception e) {
			log.warn("Could not read which of {} are built: {}", services, e.toString());
			return services;
		}
	}

	/**
	 * The DataPallas server has just started: when the Agora runs without some of its other services, they are set up
	 * again in the background, as the Agora's start does, with that start's switches (kept in the setup's state file):
	 * a group it asked to build is built, never downloaded instead. A setup belongs to the server that started it, so a
	 * server closed while a group was still being downloaded or built left it unfinished, and nothing else would finish
	 * it before the Agora's next start: the agents, Code Server or calls would wait until then. Nothing happens when
	 * the Agora is not running, nor when Docker cannot tell; it never throws.
	 */
	public static void finishTheAgorasBackgroundSetupAfterAServerRestart() {
		try {
			Path composeFile = Paths.get(getComposePath(AgoraBackgroundSetup.AGORA_SERVICE));
			if (!Files.isRegularFile(composeFile)) {
				return;
			}
			Path workingDir = composeFile.getParent();
			String composeFileName = composeFile.getFileName().toString();
			Map<String, String> env = new HashMap<>(System.getenv());
			List<String> runningServices = runningServices(workingDir, composeFileName, env);
			if (runningServices == null) {
				log.info("Could not tell whether the Agora runs without some of its services");
				return;
			}
			if (AgoraBackgroundSetup.agoraRuns(runningServices)
					&& !AgoraBackgroundSetup.groupsNotRunning(runningServices).isEmpty()) {
				log.info("The Agora runs without {}: setting them up again",
						AgoraBackgroundSetup.groupsNotRunning(runningServices));
				setUpTheAgorasOtherServicesInTheBackground(workingDir, composeFileName, env,
						AgoraBackgroundSetup.switchesOfTheLastStart(workingDir), runningServices);
			}
		} catch (Exception e) {
			if (e instanceof InterruptedException) {
				Thread.currentThread().interrupt();
			}
			log.info("Could not tell whether the Agora runs without some of its services: {}", e.toString());
		}
	}

	/**
	 * The services of the compose file that run now: the lines of {@code docker compose ps --status running --services}
	 * (Compose's warnings may come with them), or null when Docker cannot tell (its exit code is logged).
	 */
	private static List<String> runningServices(Path workingDir, String composeFileName, Map<String, String> env)
			throws Exception {
		List<String> ps = new ArrayList<>(List.of("docker", "compose"));
		addHostProjectDirectory(ps, workingDir);
		ps.addAll(List.of("-f", composeFileName, "ps", "--status", "running", "--services"));
		ProcessResult running = new ProcessExecutor().command(ps).directory(workingDir.toFile()).environment(env)
				.readOutput(true).timeout(60, TimeUnit.SECONDS).stopper(DestroyProcessStopper.INSTANCE).execute();
		if (running.getExitValue() != 0) {
			log.info("docker compose ps in {} ended with exit code {}", workingDir, running.getExitValue());
			return null;
		}
		return running.getOutput().getLinesAsUTF8();
	}

	/**
	 * Whether {@code up <service>} would first have to build or download an image: one of the images of the service
	 * and of all it depends on ({@link ComposeImages}) is not on this Docker. False when Docker cannot tell: the start
	 * then goes on as before and its own output says what is wrong.
	 */
	static boolean missesImages(Path workingDir, String composeFileName, String service, Map<String, String> env) {
		try {
			String config = composeConfig(workingDir, composeFileName, env);
			if (config == null) {
				return false;
			}
			return imagesMissing(workingDir, env, ComposeImages.of(config, service), service == null ? composeFileName : service);
		} catch (Exception e) {
			if (e instanceof InterruptedException) {
				Thread.currentThread().interrupt();
			}
			log.warn("Could not check the images of {}: {}", composeFileName, e.toString());
			return false;
		}
	}

	/**
	 * Whether {@code up --no-deps <services>} would first have to build or download an image: the images of exactly
	 * these services, not of those they depend on (the Agora's start and its background groups). False when Docker
	 * cannot tell.
	 */
	static boolean missesOwnImages(Path workingDir, String composeFileName, List<String> services, Map<String, String> env) {
		try {
			String config = composeConfig(workingDir, composeFileName, env);
			return config != null && imagesMissing(workingDir, env, ComposeImages.ownImagesOf(config, services), services.toString());
		} catch (Exception e) {
			if (e instanceof InterruptedException) {
				Thread.currentThread().interrupt();
			}
			log.warn("Could not check the images of {}: {}", services, e.toString());
			return false;
		}
	}

	/** Whether one of these images is not on this Docker; false when there is none to check. */
	private static boolean imagesMissing(Path workingDir, Map<String, String> env, List<String> images, String whose)
			throws Exception {
		if (images.isEmpty()) {
			return false;
		}
		List<String> inspect = new ArrayList<>(List.of("docker", "image", "inspect", "--format", "{{.Id}}"));
		inspect.addAll(images);
		ProcessResult found = new ProcessExecutor().command(inspect).directory(workingDir.toFile()).environment(env)
				.readOutput(true).timeout(60, TimeUnit.SECONDS).stopper(DestroyProcessStopper.INSTANCE).execute();
		boolean missing = found.getExitValue() != 0;
		log.info("Images of {} {}: {}", whose, missing ? "not all here, the start builds or downloads first" : "all here", images);
		return missing;
	}

	/**
	 * What a start with --no-cache builds: the started service and those it depends on that are built. The service
	 * alone when it is not one of the file (the whole file is started) or when the file cannot be read.
	 */
	private static List<String> servicesToBuild(Path workingDir, String composeFileName, String startedService,
			String serviceName, Map<String, String> env) throws InterruptedException {
		try {
			String config = startedService == null ? null : composeConfig(workingDir, composeFileName, env);
			List<String> built = config == null ? List.of() : ComposeImages.builtServices(config, startedService);
			return built.isEmpty() ? List.of(serviceName) : built;
		} catch (InterruptedException e) {
			throw e;
		} catch (Exception e) {
			log.warn("Could not read the services of {}: {}", composeFileName, e.toString());
			return List.of(serviceName);
		}
	}

	/**
	 * A start with --full builds everything again from the sources: after {@code down --rmi local}, which removes the
	 * images a service names only when compose built them here, it removes those of them it builds (the Agora's prebuilt
	 * flowkraft/datapallas-agora:&lt;version&gt;-&lt;service&gt;), so the build below makes them and none is downloaded.
	 */
	private static void removeImagesBuiltUnderTheirOwnName(Path workingDir, String composeFileName,
			Map<String, String> env) throws InterruptedException {
		try {
			String config = composeConfig(workingDir, composeFileName, env);
			List<String> images = config == null ? List.of() : ComposeImages.builtUnderTheirOwnName(config);
			for (String image : images) {
				ProcessResult removed = new ProcessExecutor().command("docker", "image", "rm", image)
						.directory(workingDir.toFile()).environment(env).redirectOutput(Slf4jStream.of(log).asInfo())
						.redirectError(Slf4jStream.of(log).asInfo()).timeout(120, TimeUnit.SECONDS)
						.stopper(DestroyProcessStopper.INSTANCE).execute();
				log.info("Full mode: image {} {}", image, removed.getExitValue() == 0 ? "removed" : "not removed (not here)");
			}
		} catch (InterruptedException e) {
			throw e;
		} catch (Exception e) {
			log.warn("Could not remove the images of {}: {}", composeFileName, e.toString());
		}
	}

	/** What {@code docker compose config --format json} prints for the file, or null when it cannot be read. */
	private static String composeConfig(Path workingDir, String composeFileName, Map<String, String> env)
			throws Exception {
		List<String> config = new ArrayList<>(List.of("docker", "compose"));
		addHostProjectDirectory(config, workingDir);
		config.addAll(List.of("-f", composeFileName, "config", "--format", "json"));
		ProcessResult read = new ProcessExecutor().command(config).directory(workingDir.toFile()).environment(env)
				.readOutput(true).redirectError(Slf4jStream.of(log).asDebug())
				.timeout(60, TimeUnit.SECONDS).stopper(DestroyProcessStopper.INSTANCE).execute();
		if (read.getExitValue() != 0) {
			log.warn("Could not read {} (exit code {})", composeFileName, read.getExitValue());
			return null;
		}
		return read.outputUTF8();
	}

	/**
	 * Ensure portable apps config marker exists and update .env files if missing.
	 * Minimal behavior: if PORTABLE_EXECUTABLE_DIR/config/_internal/.pedp-apps does not exist,
	 * update two .env files to contain PORTABLE_EXECUTABLE_DIR_PATH=<portableDir> and
	 * create the .pedp-apps marker file.
	 */
	private static void ensurePortableAppsConfig() throws Exception {
		String portableDir = Utils.getPortableExecutableDir();
		if (StringUtils.isBlank(portableDir)) return;

		Path pedpPath = Paths.get(portableDir).resolve("config").resolve("_internal").resolve(".pedp-apps");
		if (Files.exists(pedpPath)) return;

		// Files to update (relative to repo)
		Path appsDir = Paths.get(portableDir).resolve("_apps");
		Path flowkraftEnv = appsDir.resolve("flowkraft").resolve(".env");
		Path cmsEnv = appsDir.resolve("cms-webportal-playground").resolve(".env");

		String newLine = "PORTABLE_EXECUTABLE_DIR_PATH=" + portableDir;

		Consumer<Path> updateEnv = (path) -> {
			try {
				List<String> lines = new ArrayList<>();
				if (Files.exists(path)) {
					lines = Files.readAllLines(path);
					boolean replaced = false;
					for (int i = 0; i < lines.size(); i++) {
						String l = lines.get(i);
						if (l.startsWith("PORTABLE_EXECUTABLE_DIR_PATH=")) {
							lines.set(i, newLine);
							replaced = true;
							break;
						}
					}
					if (!replaced) {
						lines.add(newLine);
					}
				} else {
					// create parent directories if needed
					Files.createDirectories(path.getParent());
					lines.add(newLine);
				}
				Files.write(path, lines, StandardOpenOption.CREATE, StandardOpenOption.TRUNCATE_EXISTING);
			} catch (Exception e) {
				System.err.println("Failed to update env file " + path + " : " + e.getMessage());
			}
		};

		updateEnv.accept(flowkraftEnv);
		updateEnv.accept(cmsEnv);

		try {
			Files.createDirectories(pedpPath.getParent());
			Files.write(pedpPath, Collections.singletonList(""), StandardOpenOption.CREATE);
		} catch (Exception e) {
			System.err.println("Failed to create .pedp-apps marker: " + e.getMessage());
		}
	}

	/** Handle 'app stop <serviceName> [args]' */
	private static void handleAppStop(String serviceName, String args) throws Exception {
		java.util.concurrent.locks.ReentrantLock lock = appLock(serviceName);
		lock.lock();
		try {
			doAppStop(serviceName, args);
		} finally {
			lock.unlock();
		}
	}

	private static void doAppStop(String serviceName, String args) throws Exception {
		// System.out.println("Stopping app '" + serviceName + "'...");

		String composePath = getComposePath(serviceName);

		// Log the compose file path and JVM working directory for diagnostics
		log.info("handleAppStop: composePath='{}' | jvm.cwd='{}'", composePath, System.getProperty("user.dir"));

		// Set working directory to the compose file's parent (like NorthwindManager)
		Path composeFilePath = Paths.get(composePath);
		Path workingDir = composeFilePath.getParent();
		String composeFileName = composeFilePath.getFileName().toString();

		// Parse args for --volumes flag to remove volumes
		boolean removeVolumes = false;
		if (args != null && !args.trim().isEmpty()) {
			String[] parts = args.trim().split("\\s+");
			for (String p : parts) {
				if (p.equalsIgnoreCase("--volumes") || p.equalsIgnoreCase("-v")
						|| p.equalsIgnoreCase("--remove-volumes")) {
					removeVolumes = true;
					break;
				}
			}
		}

		// The Agora's background setup, if still going, ends first: none of its services comes up after the down below
		if (AgoraBackgroundSetup.AGORA_SERVICE.equals(serviceName == null ? "" : serviceName.trim())) {
			AgoraBackgroundSetup.stop(workingDir);
		}

		// Use 'docker compose down' to stop ALL containers in the compose file
		// This prevents orphaned containers (e.g., matomo-fpm, matomo-db when stopping
		// matomo)
		List<String> command = new ArrayList<>();
		command.add("docker");
		command.add("compose");
		addHostProjectDirectory(command, workingDir);
		command.add("-f");
		command.add(composeFileName);
		command.add("down");
		command.add("--remove-orphans");
		if (removeVolumes) {
			command.add("--volumes");
		}
		// Note: Not using -v to preserve volumes/data between restarts
		// Add --volumes flag in args if user wants to purge data

		ProcessExecutor executor = new ProcessExecutor().command(command).directory(workingDir.toFile())
				.redirectOutput(Slf4jStream.of(log).asInfo()).redirectError(Slf4jStream.of(log).asInfo())
				.timeout(300, TimeUnit.SECONDS).stopper(DestroyProcessStopper.INSTANCE);

		ProcessResult result = executor.execute();

		log.info("Command exit code: {}", result.getExitValue());
		if (result.getExitValue() == 0) {
			out().println("✓ App '" + serviceName + "' stopped successfully.");
		} else {
			// Confirmed failure: escalate to ERROR with context (see handleAppStart for rationale).
			log.error("Failed to stop app '{}' (exit code {}). Compose: {}, workingDir: {}", serviceName,
					result.getExitValue(), composePath, workingDir);
			out().println("✗ Failed to stop app '" + serviceName + "'. Exit code: " + result.getExitValue());
		}
	}

	/**
	 * Handle 'app restart <serviceName> [moreServices...]' — recreate one or more compose
	 * services so they pick up a freshly written .env. 'docker compose restart' reuses the
	 * existing container (stale env); 'up -d --force-recreate <services>' replaces them and
	 * re-reads .env.
	 *
	 * We deliberately do NOT pass --no-deps: docker compose then honors depends_on, so a
	 * dependent is only (re)started AFTER its dependencies are up again — exactly like a manual
	 * whole-app restart. --force-recreate replaces ONLY the listed containers; already running
	 * dependencies are left running because we do not pass --always-recreate-deps. So the Agora's
	 * UI (datapallas-agora-fe) keeps running — only the named services cycle, in dependency order.
	 *
	 * Used by the Agora's AI Providers as 'app restart datapallas-agora-lc' when connecting Letta Code
	 * again after a model change did not work.
	 *
	 * While the Agora's background setup still sets up the services' group (AgoraBackgroundSetup), the restart is
	 * the setup's: it recreates them right after their group's up, so the new .env applies and no second docker
	 * compose runs beside the setup's (two at once on the same services would race each other).
	 *
	 * It takes the app's lock, as start and Stop do, so it never runs beside a Stop's {@code docker compose down}; one
	 * that waited for a Stop of the Agora finds it stopped and starts nothing, or its services would run on alone.
	 */
	private static void handleAppRestart(String serviceName, String args) throws Exception {
		java.util.concurrent.locks.ReentrantLock lock = appLock(serviceName);
		lock.lock();
		try {
			doAppRestart(serviceName, args);
		} finally {
			lock.unlock();
		}
	}

	private static void doAppRestart(String serviceName, String args) throws Exception {
		String composePath = getComposePath(serviceName);
		log.info("handleAppRestart: composePath='{}' | jvm.cwd='{}'", composePath, System.getProperty("user.dir"));

		Path composeFilePath = Paths.get(composePath);
		Path workingDir = composeFilePath.getParent();
		String composeFileName = composeFilePath.getFileName().toString();

		// Services to recreate: the primary one + any extra names in args (e.g. 'datapallas-agora-lc datapallas-agora-kp').
		List<String> services = new ArrayList<>();
		services.add(serviceName);
		if (args != null && !args.isBlank()) {
			for (String extra : args.trim().split("\\s+")) {
				if (!extra.isBlank() && !extra.startsWith("-")) services.add(extra);
			}
		}

		String svcList = String.join(", ", services);
		if (AgoraBackgroundSetup.restartAfterItsGroupIsUp(workingDir, services)) {
			log.info("handleAppRestart: '{}' are still being set up in the background: recreated once they are up", svcList);
			out().println("✓ Service(s) '" + svcList + "' still being set up: recreated once up (re-read .env).");
			return;
		}

		// A stopped Agora stays stopped: a restart that reached DataPallas while Stop ran waited for Stop's lock (above), and
		// would otherwise start these services again after Stop's down, alone, with nothing to use them
		if (composePath.equals(getComposePath(AgoraBackgroundSetup.AGORA_SERVICE))) {
			List<String> running = null;
			try {
				running = runningServices(workingDir, composeFileName, new HashMap<>(System.getenv()));
			} catch (InterruptedException e) {
				Thread.currentThread().interrupt();
				throw e;
			} catch (Exception e) {
				log.info("handleAppRestart: could not tell whether the Agora runs: {}", e.toString());
			}
			if (AgoraBackgroundSetup.restartWouldStartAStoppedAgora(running)) {
				log.info("handleAppRestart: the Agora is stopped: '{}' not started again", svcList);
				out().println("✓ The Agora is stopped: '" + svcList + "' not started again (its next start reads .env).");
				return;
			}
		}

		List<String> command = new ArrayList<>();
		command.add("docker");
		command.add("compose");
		addHostProjectDirectory(command, workingDir);
		command.add("-f");
		command.add(composeFileName);
		command.add("up");
		command.add("-d");
		command.add("--force-recreate");
		command.addAll(services);

		ProcessResult result = new ProcessExecutor().command(command).directory(workingDir.toFile())
				.redirectOutput(Slf4jStream.of(log).asInfo()).redirectError(Slf4jStream.of(log).asInfo())
				.timeout(300, TimeUnit.SECONDS).stopper(DestroyProcessStopper.INSTANCE).execute();

		log.info("handleAppRestart exit code: {}", result.getExitValue());
		if (result.getExitValue() == 0) {
			out().println("✓ Service(s) '" + svcList + "' recreated (re-read .env, depends_on order honored).");
		} else {
			// Confirmed failure: escalate to ERROR with context (see handleAppStart for rationale).
			log.error("Failed to recreate service(s) '{}' (exit code {}). Compose: {}, workingDir: {}", svcList,
					result.getExitValue(), composePath, workingDir);
			out().println("✗ Failed to recreate service(s) '" + svcList + "'. Exit code: " + result.getExitValue());
		}
	}

	/** Get the docker-compose.yml path for the service */
	private static String getComposePath(String serviceName) {
		String appsFolderPath = Utils.getAppsFolderPath();
		// Boot Groovy playground lives in flowkraft subdirectory
		if ("bkend-boot-groovy-playground".equals(serviceName)) {
			return appsFolderPath + "flowkraft/bkend-boot-groovy-playground/docker-compose.yml";
		}
		// Grails unified app lives in flowkraft subdirectory
		if ("grails-playground".equals(serviceName)) {
			return appsFolderPath + "flowkraft/grails-playground/docker-compose.yml";
		}
		// Next.js app lives in flowkraft subdirectory
		if ("next-playground".equals(serviceName)) {
			return appsFolderPath + "flowkraft/next-playground/docker-compose.yml";
		}
		// Agora frontend lives in flowkraft/agora subdirectory
		if ("datapallas-agora-fe".equals(serviceName)) {
			return appsFolderPath + "flowkraft/agora/docker-compose.yml";
		}
		// Agora internal services (datapallas-agora-lc, -kp, -ch2db) share the agora
		// compose — used by AI Providers' 'app restart datapallas-agora-lc'.
		if ("datapallas-agora-lc".equals(serviceName) || "datapallas-agora-kp".equals(serviceName)
				|| "datapallas-agora-ch2db".equals(serviceName)) {
			return appsFolderPath + "flowkraft/agora/docker-compose.yml";
		}
		// Built-in apps (matomo, rundeck, metabase, cloudbeaver, docuseal, cms-webportal-playground, ...)
		// live directly under _apps/. That's where they've always lived, so probe it first.
		String builtin = appsFolderPath + serviceName + "/docker-compose.yml";
		if (java.nio.file.Files.isRegularFile(java.nio.file.Paths.get(builtin)))
			return builtin;
		// Custom apps live under a single home, _apps/flowkraft/xx-custom/: a user's own apps directly
		// under it, the FlowKraft-shipped examples one level deeper in _examples/. Checked in that order
		// — the same two roots Utils.getCustomAppDirs() discovers, so an app's compose is resolvable
		// wherever it was found.
		String custom = appsFolderPath + "flowkraft/xx-custom/" + serviceName + "/docker-compose.yml";
		if (java.nio.file.Files.isRegularFile(java.nio.file.Paths.get(custom)))
			return custom;
		String example = appsFolderPath + "flowkraft/xx-custom/_examples/" + serviceName + "/docker-compose.yml";
		if (java.nio.file.Files.isRegularFile(java.nio.file.Paths.get(example)))
			return example;
		// Nothing matched — return the built-in location so the error/log names the
		// place these apps actually live.
		return builtin;
	}
	

}