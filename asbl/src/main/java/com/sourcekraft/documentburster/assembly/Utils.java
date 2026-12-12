package com.sourcekraft.documentburster.assembly;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileFilter;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.FileReader;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import org.apache.commons.io.FileUtils;
import org.apache.commons.io.FilenameUtils;
import org.apache.commons.io.IOCase;
import org.apache.commons.io.IOUtils;
import org.apache.commons.io.filefilter.DirectoryFileFilter;
import org.apache.commons.io.filefilter.NameFileFilter;
import org.apache.commons.io.filefilter.NotFileFilter;
import org.apache.commons.io.filefilter.TrueFileFilter;
import org.apache.commons.io.filefilter.WildcardFileFilter;
import org.apache.commons.lang3.SystemUtils;
import org.apache.maven.model.Model;
import org.apache.maven.model.io.xpp3.MavenXpp3Reader;
import org.zeroturnaround.exec.ProcessExecutor;
import org.zeroturnaround.exec.stream.LogOutputStream;

public class Utils {

	private static String PRODUCT_NAME = "DataPallas";

	/**
	 * Unzip {@code zipFile} into {@code destDir}, stripping the single top-level
	 * wrapper directory that GitHub "archive" zips add (e.g. {@code datazeus-main/}),
	 * so the repo contents land directly under {@code destDir}. Includes a zip-slip
	 * guard. Used at package time to bundle the self-contained DataZeus koans.
	 */
	public static void unzipFlatten(File zipFile, String destDir) throws IOException {
		File dest = new File(destDir);
		FileUtils.forceMkdir(dest);
		Path destPath = dest.toPath().toAbsolutePath().normalize();
		try (ZipInputStream zis = new ZipInputStream(new BufferedInputStream(new FileInputStream(zipFile)))) {
			ZipEntry entry;
			while ((entry = zis.getNextEntry()) != null) {
				String name = entry.getName();
				int slash = name.indexOf('/');
				if (slash < 0) {
					// a top-level entry with no wrapper segment — skip bare dirs, keep files as-is
					if (entry.isDirectory())
						continue;
				} else {
					name = name.substring(slash + 1); // strip "datazeus-main/"
				}
				if (name.isEmpty())
					continue;
				File out = new File(dest, name);
				Path outPath = out.toPath().toAbsolutePath().normalize();
				if (!outPath.startsWith(destPath))
					throw new IOException("Refusing to extract outside target dir: " + entry.getName());
				if (entry.isDirectory()) {
					FileUtils.forceMkdir(out);
				} else {
					FileUtils.forceMkdir(out.getParentFile());
					try (OutputStream os = new BufferedOutputStream(new FileOutputStream(out))) {
						byte[] buf = new byte[8192];
						int n;
						while ((n = zis.read(buf)) > 0)
							os.write(buf, 0, n);
					}
				}
			}
		}
	}

	/**
	 * Seed {@code .internal-donttouch/} inside the bundled DataZeus folder with a pristine
	 * snapshot of every editable workspace — any folder carrying a {@code .zeus-keep}
	 * marker (koans today, katas tomorrow). This is the reference {@code zeus update}
	 * compares against, so a user's FIRST update can already distinguish exercises they
	 * edited (preserve) from ones they never touched (refresh). Marker-driven, so new
	 * exercise types need no change here. No-op when there are no markers.
	 */
	public static void seedZeusBaseline(File datazeusDir) throws IOException {
		File baseline = new File(datazeusDir, ".internal-donttouch");
		Collection<File> markers = FileUtils.listFiles(datazeusDir, new NameFileFilter(".zeus-keep"),
				TrueFileFilter.TRUE);
		for (File marker : markers) {
			File workspace = marker.getParentFile();
			// idempotent: never snapshot the baseline into itself
			if (workspace.toPath().toAbsolutePath().startsWith(baseline.toPath().toAbsolutePath()))
				continue;
			String rel = datazeusDir.toPath().relativize(workspace.toPath()).toString();
			FileUtils.copyDirectory(workspace, new File(baseline, rel));
		}
	}

	public static boolean dir1ContainsAllDir2Files(File dir1, File dir2) throws Exception {
		return dir1ContainsAllDir2Files(dir1, dir2, null);
	}

	public static boolean dir1ContainsAllDir2Files(File dir1, File dir2, FileFilter filter) throws Exception {
		// Gather files from dir2, applying the filter if provided
		Collection<File> dir2Files;
		if (filter != null) {
			dir2Files = new ArrayList<>();
			collectFilesWithFilter(dir2, filter, dir2Files);
		} else {
			dir2Files = FileUtils.listFilesAndDirs(dir2, TrueFileFilter.TRUE, TrueFileFilter.TRUE);
		}
		return dir1ContainsAllNames(dir1, dir2, dir2Files);
	}

	/**
	 * The package check for a template folder: the same list the packer copied
	 * ({@link #trackedTemplateFiles}), not whatever sits in the folder on disk.
	 */
	public static boolean dir1ContainsAllTrackedFiles(File dir1, File templateDir, FileFilter filter)
			throws Exception {
		Collection<File> dir2Files = new ArrayList<>();
		for (String relativePath : trackedTemplateFiles(templateDir, filter))
			dir2Files.add(new File(templateDir, relativePath));
		return dir1ContainsAllNames(dir1, templateDir, dir2Files);
	}

	/**
	 * Copies the files git tracks under {@code templateDir} into {@code destDir}, at the same relative
	 * paths and with their bytes as they are on disk (a modified file goes as it is now). Untracked and
	 * ignored files stay behind: whatever a test, a container or a developer left in the checkout - a
	 * {@code .master-key}, build output, a playground's plugins - is not part of the product.
	 */
	public static int copyTrackedTemplateFiles(File templateDir, File destDir, FileFilter filter) throws Exception {
		List<String> relativePaths = trackedTemplateFiles(templateDir, filter);
		for (String relativePath : relativePaths)
			FileUtils.copyFile(new File(templateDir, relativePath), new File(destDir, relativePath));
		System.out.println("Copied " + relativePaths.size() + " tracked files of " + templateDir.getPath() + " to "
				+ destDir.getPath());
		return relativePaths.size();
	}

	/**
	 * The relative paths ('/'-separated) of the files git tracks under {@code templateDir} that are on
	 * disk, less those {@code filter} (may be null) rejects. As with
	 * {@link FileUtils#copyDirectory(File, File, FileFilter)}, the filter sees each file and each folder
	 * above it. A tracked file deleted from the disk is left out. A folder git does not know fails the
	 * packing: the packages are built from a git checkout.
	 */
	public static List<String> trackedTemplateFiles(File templateDir, FileFilter filter) throws Exception {
		List<String> relativePaths = new ArrayList<>();
		for (String relativePath : gitLsFiles(templateDir)) {
			File file = new File(templateDir, relativePath);
			if (file.isFile() && (filter == null || acceptedWithItsFolders(file, templateDir, filter)))
				relativePaths.add(relativePath);
		}
		if (relativePaths.isEmpty())
			throw new IllegalStateException("git tracks no files in " + templateDir.getAbsolutePath());
		return relativePaths;
	}

	/** The files under {@code dir} that git does not track, ignored ones included ('/'-separated, relative). */
	public static List<String> filesGitDoesNotTrack(File dir) throws Exception {
		return gitLsFiles(dir, "--others");
	}

	private static List<String> gitLsFiles(File dir, String... options) throws Exception {
		List<String> command = new ArrayList<>(Arrays.asList("git", "ls-files", "-z"));
		command.addAll(Arrays.asList(options));
		command.addAll(Arrays.asList("--", "."));
		Process git = new ProcessBuilder(command).directory(dir).redirectError(ProcessBuilder.Redirect.INHERIT)
				.start();
		byte[] listing = IOUtils.toByteArray(git.getInputStream());
		if (git.waitFor() != 0)
			throw new IllegalStateException(String.join(" ", command) + " failed in " + dir.getAbsolutePath()
					+ " - the packages are built from a git checkout");
		List<String> relativePaths = new ArrayList<>();
		for (String relativePath : new String(listing, StandardCharsets.UTF_8).split("\0"))
			if (!relativePath.isEmpty())
				relativePaths.add(relativePath);
		return relativePaths;
	}

	private static boolean acceptedWithItsFolders(File file, File templateDir, FileFilter filter) {
		for (File f = file; f != null && !f.equals(templateDir); f = f.getParentFile())
			if (!filter.accept(f))
				return false;
		return true;
	}

	private static boolean dir1ContainsAllNames(File dir1, File dir2, Collection<File> dir2Files) throws Exception {
		Set<String> ignores = new HashSet<String>();
		ignores.add(Utils.getInstallationTopFolderName());
		ignores.add("dependencies");
		ignores.add("db-template");
		ignores.add("db-server-template");
		ignores.add("template");

		Set<String> dir1FileNames = new HashSet<String>();
		Collection<File> dir1Files = FileUtils.listFilesAndDirs(dir1, TrueFileFilter.TRUE, TrueFileFilter.TRUE);
		for (File dir1File : dir1Files) {
			dir1FileNames.add(FilenameUtils.getName(dir1File.getCanonicalPath()));
		}

		Set<String> dir2FileNames = new HashSet<String>();
		for (File dir2File : dir2Files) {
			String fileName = FilenameUtils.getName(dir2File.getCanonicalPath());

			// Skip these files as they are renamed afterwards
			if (!fileName.startsWith("ant-launcher") && !fileName.startsWith("schedules.groovy")) {
				dir2FileNames.add(fileName);
			}
		}

		dir2FileNames.removeAll(dir1FileNames);
		dir2FileNames.removeAll(ignores);

		if (dir2FileNames.size() > 0)
			throw new Exception("Following files were found in '" + dir2.getAbsolutePath() + "' and were not found in '"
					+ dir1.getAbsolutePath() + "' : " + dir2FileNames.toString());

		return true;
	}

	// Helper method to recursively collect files applying the filter
	private static void collectFilesWithFilter(File directory, FileFilter filter, Collection<File> results) {
		File[] files = directory.listFiles();
		if (files != null) {
			for (File file : files) {
				// Only include files that match the filter
				if (filter.accept(file)) {
					results.add(file);

					// Recurse into directories
					if (file.isDirectory()) {
						collectFilesWithFilter(file, filter, results);
					}
				}
			}
		}
	}

	public static String getTopProjectFolderPath() throws Exception {

		String topProjectFolderPath = (new File("..")).getCanonicalPath();

		return topProjectFolderPath;

	}

	/**
	 * The command line handed to the operating system's command interpreter. This is the one place the build
	 * has to know the OS: npm and mvn are .cmd files on Windows, which only cmd can start, and there is no cmd
	 * anywhere else.
	 */
	public static String[] shellCommand(String commandLine) {
		return SystemUtils.IS_OS_WINDOWS ? new String[] { "cmd", "/c", commandLine }
				: new String[] { "bash", "-c", commandLine };
	}

	/**
	 * Which javac the build compiles with. The system property `javac.compiler.path`, or the environment
	 * variable JAVAC_COMPILER_PATH, names it explicitly: a CI machine keeps its JDK outside Program Files so
	 * that the UAT, which installs and uninstalls Java on purpose, cannot delete the compiler the build needs.
	 * Unset, an Adoptium JDK 17 under Program Files is pinned, exactly as before. Where there is neither,
	 * nothing is pinned and the JDK on the PATH compiles - which is what Linux and macOS have always done.
	 */
	private static String javacCompilerPath() throws Exception {

		String configured = System.getProperty("javac.compiler.path");

		if ((configured == null) || configured.trim().isEmpty())
			configured = System.getenv("JAVAC_COMPILER_PATH");

		if ((configured != null) && !configured.trim().isEmpty()) {

			Path javac = Paths.get(configured.trim());

			if (!Files.isRegularFile(javac))
				throw new RuntimeException("javac.compiler.path does not point at a javac executable: " + javac);

			return javac.toString();

		}

		String rootPath = "C:/Program Files";

		if (!Files.isDirectory(Paths.get(rootPath)))
			return null;

		String pattern = ".*Eclipse Adoptium\\\\jdk-17.*-hotspot.*";

		try (Stream<Path> paths = Files.walk(Paths.get(rootPath))) {
			return paths.filter(Files::isDirectory).map(Path::toString)
				.filter(Pattern.compile(pattern).asPredicate()).findFirst()
				.map(folder -> folder + "/bin/javac.exe").orElse(null);
		}

	}

	/**
	 * The Maven command that runs the API contracts (argus/api-contracts) in a pack, for the selection its caller
	 * passes in the environment variable DATAPALLAS_API_CONTRACTS. Unset or "all": the full suite, the gate of the
	 * pack, as the Linux build runs it. "shipped-files": only the specs that read the shipped files (Shipped*Spec: no
	 * server, no TypeScript or Python lane, so no C++ compiler), as the Windows pack's scripts set it. Any other value
	 * fails the pack, so a typo never skips the gate.
	 */
	public static String apiContractsMavenCommand(String selection) {

		String chosen = (selection == null) ? "" : selection.trim();

		if (chosen.isEmpty() || chosen.equals("all"))
			return "mvn clean install";

		if (chosen.equals("shipped-files"))
			return "mvn clean install -Dtest=Shipped*Spec";

		throw new IllegalArgumentException(
				"DATAPALLAS_API_CONTRACTS=" + selection + ": use all (the full suite, the default) or shipped-files");

	}

	public static void runMaven(String pomXmlFolderPath, String mavenCommand) throws Exception {

		if (!mavenCommand.contains("-Djavac.compiler.path")) {

			String compilerPath = javacCompilerPath();

			if (compilerPath != null) {

				System.out.println("Compiler path: " + compilerPath); // Debug output

				mavenCommand += " -Djavac.compiler.path=\"" + compilerPath + "\"";

				System.out.println("Maven command: " + mavenCommand); // Debug output

			}
		}

		int exitCode = new ProcessExecutor().directory(new File(pomXmlFolderPath)).command(shellCommand(mavenCommand))
				.redirectOutput(new LogOutputStream() {
					@Override
					protected void processLine(String line) {
						System.out.println(line);
					}
				}).execute().getExitValue();

		if (exitCode != 0) {
			throw new RuntimeException("Maven command failed (exit " + exitCode + "): " + mavenCommand);
		}

	}

	public static void removeVersionFromAntLauncherFileName(String folderPath) throws Exception {

		Collection<File> files = FileUtils.listFiles(new File(folderPath),
				new WildcardFileFilter("ant-launcher*.jar", IOCase.INSENSITIVE),
				new NotFileFilter(DirectoryFileFilter.DIRECTORY));

		if ((files == null) || (files.size() != 1))
			throw new Exception("ant-launcher*.jar WAS NOT FOUND IN " + folderPath + " directory");

		FileUtils.moveFile(files.iterator().next(), new File(folderPath + "/" + "ant-launcher.jar"));

	}

	public static String getInstallationTopFolderName() throws Exception {

		// return PRODUCT_NAME + "-" + Utils.getProductVersion();
		return PRODUCT_NAME;

	}

	public static String getProductVersion() throws Exception {

		return Utils.getMavenProperty("revision");

	}

	public static String getMavenProperty(String property) throws Exception {

		MavenXpp3Reader reader = new MavenXpp3Reader();
		Model model = reader.read(new FileReader("../pom.xml"));

		return model.getProperties().getProperty(property);

	}

}
