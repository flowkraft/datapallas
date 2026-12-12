package com.sourcekraft.documentburster.common.db;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.net.URLClassLoader;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.Connection;
import java.sql.Driver;
import java.sql.DriverManager;
import java.sql.DriverPropertyInfo;
import java.sql.SQLException;
import java.sql.SQLFeatureNotSupportedException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Properties;
import java.util.Set;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import com.sourcekraft.documentburster.utils.Utils;

/**
 * Loads the JDBC driver a connection needs. The drivers DataPallas ships are on its classpath and load as they always
 * did. IBM's Db2 driver is not shipped (IBM's licence): at the first Db2 use it is downloaded from Maven Central,
 * checked against Maven Central's SHA-1, kept in the installation's db/jdbc-drivers folder (the Docker server keeps
 * db/ outside the container, so a recreated container keeps it too) and loaded from there. Every later use, offline
 * too, loads the saved file. A file put there by hand is used the same way, and so are IBM's licence jars
 * (db2jcc_license*.jar) beside it. Offline or blocked, the connection fails with a message that names the file, where
 * to download it and the folder to put it in.
 *
 * <p>
 * A driver loaded from a class loader of its own reaches DriverManager through a {@link Shim}, a class of DataPallas's:
 * DriverManager gives a caller only the drivers its class loader can see. So code that hands a driver's class name to
 * someone else (Hikari, Groovy's Sql) hands it only when {@link #load} says the class is on the classpath, and connects
 * by the URL otherwise.
 */
public final class JdbcDrivers {

	private static final Logger log = LoggerFactory.getLogger(JdbcDrivers.class);

	static final String MAVEN_CENTRAL = "https://repo1.maven.org/maven2/";

	/** Where downloaded drivers are kept, in the installation. */
	static final String FOLDER = "db/jdbc-drivers";

	/** A driver downloaded at its first use: its class, its URLs' prefix, its file on Maven Central. */
	static final class Download {
		final String driverClass;
		final String urlPrefix;
		final String name;
		final String mavenPath;
		final String file;
		final String companionJarsPrefix;

		Download(String driverClass, String urlPrefix, String name, String mavenPath, String companionJarsPrefix) {
			this.driverClass = driverClass;
			this.urlPrefix = urlPrefix;
			this.name = name;
			this.mavenPath = mavenPath;
			this.file = mavenPath.substring(mavenPath.lastIndexOf('/') + 1);
			this.companionJarsPrefix = companionJarsPrefix;
		}
	}

	/** IBM Db2's driver, at the version DataPallas shipped until 16.7.3. */
	static final Download DB2 = new Download("com.ibm.db2.jcc.DB2Driver", "jdbc:db2:", "IBM Db2's JDBC driver",
			"com/ibm/db2/jcc/12.1.2.0/jcc-12.1.2.0.jar", "db2jcc_license");

	private static final List<Download> DOWNLOADS = List.of(DB2);

	/** The drivers already registered from the folder (by class name); guarded by the class's lock. */
	private static final Set<String> registered = new HashSet<>();

	private JdbcDrivers() {
	}

	/**
	 * Loads the driver class: from the classpath, or else, for a driver downloaded at its first use, from the drivers
	 * folder (downloading it the first time). True when the class is on DataPallas's classpath, so its name can be
	 * handed to others; false when it was registered from the folder, to be reached by the URL through DriverManager.
	 *
	 * @throws ClassNotFoundException a driver neither on the classpath nor downloaded at its first use
	 * @throws SQLException           the downloaded driver could not be had: the message says what to do
	 */
	public static boolean load(String driverClass) throws ClassNotFoundException, SQLException {
		try {
			Class.forName(driverClass);
			return true;
		} catch (ClassNotFoundException notOnClasspath) {
			Download download = DOWNLOADS.stream().filter(d -> d.driverClass.equals(driverClass)).findFirst().orElse(null);
			if (download == null)
				throw notOnClasspath;
			register(download, folder(), MAVEN_CENTRAL);
			return false;
		}
	}

	/** For code that connects by the URL alone: the driver of a URL downloaded at its first use is loaded first. */
	public static void loadForUrl(String jdbcUrl) throws SQLException {
		if (jdbcUrl == null)
			return;
		for (Download download : DOWNLOADS) {
			if (!jdbcUrl.regionMatches(true, 0, download.urlPrefix, 0, download.urlPrefix.length()))
				continue;
			try {
				Class.forName(download.driverClass);
			} catch (ClassNotFoundException notOnClasspath) {
				register(download, folder(), MAVEN_CENTRAL);
			}
		}
	}

	static Path folder() {
		return Paths.get(Utils.resolvePathAgainstPortableDir(FOLDER)).toAbsolutePath();
	}

	/** Registers the driver from the folder, downloading it into the folder first when it is not there. */
	static synchronized void register(Download download, Path folder, String repository) throws SQLException {
		if (registered.contains(download.driverClass))
			return;
		Path jar = folder.resolve(download.file);
		if (!Files.isRegularFile(jar))
			download(download, folder, repository);
		try {
			List<URL> jars = new ArrayList<>();
			jars.add(jar.toUri().toURL());
			try (DirectoryStream<Path> companions = Files.newDirectoryStream(folder, download.companionJarsPrefix + "*.jar")) {
				for (Path companion : companions)
					jars.add(companion.toUri().toURL());
			}
			URLClassLoader loader = new URLClassLoader(jars.toArray(new URL[0]), JdbcDrivers.class.getClassLoader());
			Driver driver = (Driver) Class.forName(download.driverClass, true, loader).getDeclaredConstructor().newInstance();
			DriverManager.registerDriver(new Shim(driver));
			registered.add(download.driverClass);
			log.info("{} {}.{} loaded from {}", download.name, driver.getMajorVersion(), driver.getMinorVersion(), jar);
		} catch (Exception | LinkageError e) {
			throw new SQLException(download.name + " in " + jar + " could not be loaded (" + describe(e) + "). Replace it with "
					+ repository + download.mavenPath + ".", e);
		}
	}

	/** Downloads the driver into the folder, checked against the repository's SHA-1; nothing is kept when that fails. */
	static void download(Download download, Path folder, String repository) throws SQLException {
		String url = repository + download.mavenPath;
		Path part = folder.resolve(download.file + ".part");
		try {
			Files.createDirectories(folder);
			String expected = new String(read(url + ".sha1"), StandardCharsets.US_ASCII).trim().split("\\s+")[0].toLowerCase();
			if (!expected.matches("[0-9a-f]{40}"))
				throw new IOException(url + ".sha1 holds no SHA-1");
			MessageDigest sha1 = MessageDigest.getInstance("SHA-1");
			try (InputStream in = open(url); OutputStream out = Files.newOutputStream(part)) {
				byte[] buffer = new byte[1 << 16];
				for (int n; (n = in.read(buffer)) > 0;) {
					sha1.update(buffer, 0, n);
					out.write(buffer, 0, n);
				}
			}
			String actual = hex(sha1.digest());
			if (!actual.equals(expected))
				throw new IOException("the downloaded file's SHA-1 is " + actual + ", Maven Central's checksum says " + expected);
			try {
				Files.move(part, folder.resolve(download.file), StandardCopyOption.ATOMIC_MOVE);
			} catch (AtomicMoveNotSupportedException e) {
				Files.move(part, folder.resolve(download.file), StandardCopyOption.REPLACE_EXISTING);
			}
			log.info("{} downloaded from {} into {} (its SHA-1 checked)", download.name, url, folder);
		} catch (IOException | NoSuchAlgorithmException e) {
			try {
				Files.deleteIfExists(part);
			} catch (IOException ignored) {
				// the message below says what to do either way
			}
			throw new SQLException(download.name + " is not shipped with DataPallas: it is downloaded at the first use, and that"
					+ " failed (" + describe(e) + "). Download " + url + " and put " + download.file + " in " + folder
					+ "; DataPallas then uses it from there, offline too.", e);
		}
	}

	private static InputStream open(String url) throws IOException {
		HttpURLConnection connection = (HttpURLConnection) URI.create(url).toURL().openConnection();
		connection.setConnectTimeout(15_000);
		connection.setReadTimeout(60_000);
		int status = connection.getResponseCode();
		if (status != HttpURLConnection.HTTP_OK) {
			connection.disconnect();
			throw new IOException("HTTP " + status + " for " + url);
		}
		return connection.getInputStream();
	}

	private static byte[] read(String url) throws IOException {
		try (InputStream in = open(url)) {
			return in.readAllBytes();
		}
	}

	private static String hex(byte[] bytes) {
		StringBuilder s = new StringBuilder(bytes.length * 2);
		for (byte b : bytes)
			s.append(Character.forDigit((b >> 4) & 0xF, 16)).append(Character.forDigit(b & 0xF, 16));
		return s.toString();
	}

	private static String describe(Throwable e) {
		return e.getMessage() == null ? e.getClass().getSimpleName() : e.getClass().getSimpleName() + ": " + e.getMessage();
	}

	/** A driver from another class loader, as DriverManager hands drivers out: by DataPallas's own class. */
	static final class Shim implements Driver {
		private final Driver driver;

		Shim(Driver driver) {
			this.driver = driver;
		}

		@Override
		public Connection connect(String url, Properties info) throws SQLException {
			return driver.connect(url, info);
		}

		@Override
		public boolean acceptsURL(String url) throws SQLException {
			return driver.acceptsURL(url);
		}

		@Override
		public DriverPropertyInfo[] getPropertyInfo(String url, Properties info) throws SQLException {
			return driver.getPropertyInfo(url, info);
		}

		@Override
		public int getMajorVersion() {
			return driver.getMajorVersion();
		}

		@Override
		public int getMinorVersion() {
			return driver.getMinorVersion();
		}

		@Override
		public boolean jdbcCompliant() {
			return driver.jdbcCompliant();
		}

		@Override
		public java.util.logging.Logger getParentLogger() throws SQLFeatureNotSupportedException {
			return driver.getParentLogger();
		}
	}
}
