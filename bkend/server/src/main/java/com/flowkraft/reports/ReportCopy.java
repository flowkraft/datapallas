package com.flowkraft.reports;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.FileAlreadyExistsException;
import java.nio.file.Files;
import java.nio.file.InvalidPathException;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * A new report made as a full copy of an existing one: a report, a sample or a front end sample, a single
 * settings file or a dashboard with scripts, configs and a canvas. Nothing here knows one sample from another:
 * whatever the source's folder holds is copied, so a sample that gains a new kind of file is copied whole
 * without a change here.
 *
 * <ul>
 * <li>Every file of the source's folder goes to {@code config/reports/<new id>/}. A file named after the source
 * ({@code <source id>-script.groovy}, {@code <source id>.canvas.json}) is named after the copy.</li>
 * <li>The source's own template folder ({@code templates/reports/<source id>/}), when it has one, is copied whole
 * to the copy's.</li>
 * <li>The output template (reporting.xml's {@code documentpath}) becomes the copy's own, so changing the copy's
 * template never changes the source's or another sample's. A template outside the source's own template folder
 * (in the source's folder, or shared by samples under {@code samples/reports/}) goes where the template editor
 * keeps a report's template ({@code templates/reports/<new id>/<new id>-<type>.<ext>}), with the files beside it
 * that it names (images, fonts, sub-reports).</li>
 * <li>In the copied text files, what names the source is changed to name the copy: the paths of its folders, the
 * names of its renamed files, and a quoted value that is exactly the source's id (a dashboard widget's
 * {@code report-id="..."}, a canvas's {@code "id"}), so the copy shows its own data, not the source's. Other text
 * stays as it is: a report id can be a plain word ("invoices") that the report's SQL uses too.</li>
 * <li>All or nothing: the folder is built aside and moved into {@code config/reports/} last.</li>
 * </ul>
 *
 * Connections, data files and whatever else the copy only reads stay shared with the source.
 */
final class ReportCopy {

	private static final Pattern DOCUMENT_PATH = Pattern.compile("(<documentpath>)[^<]*(</documentpath>)");

	private ReportCopy() {
	}

	/**
	 * Copies the report whose settings.xml is in {@code sourceFolder} to {@code config/reports/<targetId>/}.
	 *
	 * @param installation the folder every relative path of the installation starts from
	 * @return the new report's folder
	 * @throws FileAlreadyExistsException when {@code config/reports/<targetId>} is already there
	 */
	static Path copy(Path installation, Path sourceFolder, String targetId) throws IOException {

		Path home = installation.toAbsolutePath().normalize();
		Path source = sourceFolder.toAbsolutePath().normalize();
		String sourceId = source.getFileName().toString();

		Path target = home.resolve("config").resolve("reports").resolve(targetId);
		if (Files.exists(target))
			throw new FileAlreadyExistsException(target.toString());

		Path ownTemplates = home.resolve("templates").resolve("reports").resolve(sourceId);
		Path targetTemplates = home.resolve("templates").resolve("reports").resolve(targetId);

		Path reportingXml = source.resolve("reporting.xml");
		String reporting = Files.isRegularFile(reportingXml) ? textOf(Files.readAllBytes(reportingXml)) : null;
		Path template = reporting == null ? null : templateOf(home, source, tagValue(reporting, "documentpath"));

		Path staging = Files.createTempDirectory(home.resolve("config"), ".copy-" + targetId + "-");

		// what is copied where, and the renames applied to the text of every copied file
		Map<Path, Path> copies = new LinkedHashMap<>();
		Map<String, String> folderPaths = new LinkedHashMap<>();
		Map<String, String> fileNames = new LinkedHashMap<>();

		String sourcePath = unix(home.relativize(source)) + "/";
		folderPaths.put(sourcePath, "config/reports/" + targetId + "/");
		folderPaths.put(sourcePath.replace('/', '\\'), ("config/reports/" + targetId + "/").replace('/', '\\'));

		for (Path file : filesIn(source)) {
			if (file.equals(template))
				continue;
			copies.put(file, staging.resolve(renamed(source.relativize(file), sourceId, targetId, fileNames)));
		}

		if (Files.isDirectory(ownTemplates)) {
			folderPaths.put("templates/reports/" + sourceId + "/", "templates/reports/" + targetId + "/");
			for (Path file : filesIn(ownTemplates))
				copies.put(file, targetTemplates.resolve(renamed(ownTemplates.relativize(file), sourceId, targetId, fileNames)));
		}

		String documentPath = null;
		if (template != null && template.startsWith(ownTemplates)) {
			documentPath = unix(home.relativize(copies.get(template)));
		} else if (template != null) {
			String type = tagValue(reporting, "outputtype").replaceFirst("^output\\.", "");
			if (type.startsWith("jasper"))
				type = "jasper";
			Path templateCopy = type.isEmpty() || "none".equals(type)
					? targetTemplates.resolve(renamed(template.getFileName(), sourceId, targetId, new LinkedHashMap<>()))
					: home.resolve(ReportsController.resolveRelativeTemplatePath(targetId, type));
			copies.put(template, templateCopy);
			String templateText = textOf(Files.readAllBytes(template));
			if (templateText != null)
				for (Path sibling : siblingsNamedIn(template, templateText))
					copies.put(sibling, templateCopy.resolveSibling(sibling.getFileName().toString()));
			documentPath = unix(home.relativize(templateCopy));
		}

		boolean targetTemplatesWasThere = Files.exists(targetTemplates);
		List<Path> written = new ArrayList<>();
		try {
			for (Map.Entry<Path, Path> copy : copies.entrySet()) {
				byte[] bytes = Files.readAllBytes(copy.getKey());
				String text = textOf(bytes);
				if (text != null) {
					String renamedText = renameIn(text, folderPaths, fileNames, sourceId, targetId);
					if (copy.getKey().equals(reportingXml) && documentPath != null)
						renamedText = DOCUMENT_PATH.matcher(renamedText)
								.replaceFirst("$1" + Matcher.quoteReplacement(documentPath) + "$2");
					if (!renamedText.equals(text))
						bytes = renamedText.getBytes(StandardCharsets.UTF_8);
				}
				Files.createDirectories(copy.getValue().getParent());
				Files.write(copy.getValue(), bytes);
				written.add(copy.getValue());
			}
			Files.createDirectories(target.getParent());
			try {
				Files.move(staging, target, StandardCopyOption.ATOMIC_MOVE);
			} catch (AtomicMoveNotSupportedException e) {
				Files.move(staging, target);
			}
			return target;
		} catch (IOException | RuntimeException e) {
			deleteQuietly(staging);
			if (!targetTemplatesWasThere)
				deleteQuietly(targetTemplates);
			else
				for (Path file : written)
					if (file.startsWith(targetTemplates))
						Files.deleteIfExists(file);
			throw e;
		}
	}

	/**
	 * The text with what names the source changed to name the copy: its folders' paths, its renamed files' names
	 * (as whole names) and a quoted value that is exactly its id.
	 */
	static String renameIn(String text, Map<String, String> folderPaths, Map<String, String> fileNames,
			String sourceId, String targetId) {

		String result = text;
		for (Map.Entry<String, String> path : folderPaths.entrySet())
			result = result.replace(path.getKey(), path.getValue());

		List<String> names = fileNames.keySet().stream().sorted(Comparator.comparingInt(String::length).reversed())
				.collect(Collectors.toList());
		for (String name : names)
			result = result.replaceAll("(?<![A-Za-z0-9_.-])" + Pattern.quote(name) + "(?![A-Za-z0-9_-])",
					Matcher.quoteReplacement(fileNames.get(name)));

		return result.replace("\"" + sourceId + "\"", "\"" + targetId + "\"")
				.replace("'" + sourceId + "'", "'" + targetId + "'");
	}

	/**
	 * The relative path with every name that is the source's id, or starts with it followed by {@code -}, {@code .}
	 * or {@code _}, named after the copy; the file name's rename is added to {@code fileNames}.
	 */
	private static Path renamed(Path relative, String sourceId, String targetId, Map<String, String> fileNames) {
		Path result = null;
		for (Path part : relative) {
			String name = part.toString();
			String newName = name;
			if (name.equals(sourceId))
				newName = targetId;
			else if (name.startsWith(sourceId) && "-._".indexOf(name.charAt(sourceId.length())) >= 0)
				newName = targetId + name.substring(sourceId.length());
			if (!newName.equals(name))
				fileNames.put(name, newName);
			result = result == null ? Paths.get(newName) : result.resolve(newName);
		}
		return result;
	}

	/** The output template's file, found the ways a report finds it, or null when there is none. */
	private static Path templateOf(Path home, Path source, String documentPath) {
		if (documentPath.isEmpty())
			return null;
		try {
			List<Path> candidates = new ArrayList<>();
			Path asGiven = Paths.get(documentPath);
			if (asGiven.isAbsolute())
				candidates.add(asGiven);
			String relative = documentPath.replaceFirst("^[/\\\\]+", "");
			candidates.add(home.resolve(relative));
			candidates.add(source.resolve(relative));
			for (Path candidate : candidates)
				if (Files.isRegularFile(candidate))
					return candidate.toAbsolutePath().normalize();
		} catch (InvalidPathException e) {
			return null;
		}
		return null;
	}

	/** The files beside the template that its text names: its images, fonts and sub-reports. */
	private static List<Path> siblingsNamedIn(Path template, String templateText) throws IOException {
		try (Stream<Path> siblings = Files.list(template.getParent())) {
			return siblings.filter(Files::isRegularFile).filter(sibling -> !sibling.equals(template))
					.filter(sibling -> Pattern.compile("(?<![A-Za-z0-9_.-])"
							+ Pattern.quote(sibling.getFileName().toString()) + "(?![A-Za-z0-9_-])")
							.matcher(templateText).find())
					.sorted().collect(Collectors.toList());
		}
	}

	private static List<Path> filesIn(Path folder) throws IOException {
		try (Stream<Path> files = Files.walk(folder)) {
			return files.filter(Files::isRegularFile).map(file -> file.toAbsolutePath().normalize()).sorted()
					.collect(Collectors.toList());
		}
	}

	/** The bytes as text when they are UTF-8 text, or null (a .docx, an image, a font). */
	private static String textOf(byte[] bytes) {
		try {
			String text = StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
					.onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes)).toString();
			return text.indexOf('\0') >= 0 ? null : text;
		} catch (CharacterCodingException e) {
			return null;
		}
	}

	private static String tagValue(String xml, String tag) {
		Matcher matcher = Pattern.compile("<" + tag + ">([^<]*)</" + tag + ">").matcher(xml);
		return matcher.find() ? matcher.group(1).trim().replace("&amp;", "&") : "";
	}

	private static String unix(Path path) {
		return path.toString().replace('\\', '/');
	}

	private static void deleteQuietly(Path folder) {
		if (!Files.exists(folder))
			return;
		try (Stream<Path> paths = Files.walk(folder)) {
			paths.sorted(Comparator.reverseOrder()).forEach(path -> path.toFile().delete());
		} catch (IOException e) {
			// what is left is a hidden folder of a copy that did not happen
		}
	}
}
