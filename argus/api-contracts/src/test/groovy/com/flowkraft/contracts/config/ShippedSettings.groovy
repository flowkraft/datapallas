package com.flowkraft.contracts.config

import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path
import java.util.regex.Matcher

import com.flowkraft.contracts.common.ShippedFiles
import com.flowkraft.contracts.common.StartedServer
import com.flowkraft.cubes.CubeFiles
import com.sourcekraft.documentburster.common.settings.Settings
import com.sourcekraft.documentburster.common.settings.model.DocumentBursterConnectionEmailSettings
import com.sourcekraft.documentburster.common.settings.model.DocumentBursterSettings
import com.sourcekraft.documentburster.common.settings.model.ReportingSettings

import jakarta.xml.bind.JAXBContext
import jakarta.xml.bind.Unmarshaller
import jakarta.xml.bind.ValidationEvent
import jakarta.xml.bind.ValidationEventHandler

/**
 * The shipped XML files and their real loaders: the settings files ({@code <documentburster>}, read by
 * {@link Settings} through JAXB) and the sample cubes' metadata ({@code <cube>}/{@code <cubes>}, read by
 * {@link CubeFiles} as text).
 */
final class ShippedSettings {

	/** Shipped XML files that are not settings, with what they are. */
	static final Map<String, String> NOT_SETTINGS = [
		'Payslips.xml': 'the payslips sample\'s input data, read as data by XmlReporter',
		'rbsj.xml': 'the Windows service wrapper\'s (WinSW) own file',
		'pom.xml': 'a Maven build file of the Jasper legacy tool',
	]

	/** The cube metadata elements the cube code reads (CubeFiles and CubesService), besides the roots. */
	static final Set<String> CUBE_ROOTS = ['cube', 'cubes'] as Set

	private ShippedSettings() {
	}

	/** The shipped settings files and cube metadata, by their path from the repo root. */
	static List<String> files() {
		ShippedFiles.endingWith('.xml').findAll { String file -> !(Path.of(file).fileName.toString() in NOT_SETTINGS.keySet()) }
	}

	static boolean isCubeMetadata(String file) {
		rootOf(file) in CUBE_ROOTS
	}

	/** The JAXB class that reads a settings file, by its place: what {@link Settings} loads it as. */
	static Class<?> settingsTypeOf(String file) {
		String name = Path.of(file).fileName.toString()
		if (name == 'settings.xml') {
			return DocumentBursterSettings
		}
		if (name == 'reporting.xml') {
			return ReportingSettings
		}
		if (file.contains('/connections/') && name.startsWith('eml-')) {
			return DocumentBursterConnectionEmailSettings
		}
		throw new IllegalStateException("$file: teach ShippedSettings which Settings loader reads it")
	}

	/** Loads a settings file with its real loader, as an installation holding it would. */
	static Object load(String file) {
		Path path = StartedServer.REPO.resolve(file)
		Path installation = installationOf(path)
		String before = Settings.PORTABLE_EXECUTABLE_DIR_PATH
		try {
			Settings settings = new Settings(path.toString())
			Settings.PORTABLE_EXECUTABLE_DIR_PATH = installation.toString().replace('\\', '/')
			switch (settingsTypeOf(file)) {
				case DocumentBursterSettings: return settings.loadSettings()
				case ReportingSettings: return settings.loadSettingsReportingWithPath(path.toString())
				default: return settings.loadSettingsConnectionEmail(installation.relativize(path).toString())
			}
		} finally {
			Settings.PORTABLE_EXECUTABLE_DIR_PATH = before
		}
	}

	/**
	 * The elements of a settings file its class does not read, as JAXB reports them while it reads the file
	 * ({@code line N: <name>}). Empty values JAXB cannot convert are not counted: {@link Settings} fills them with
	 * their defaults on purpose.
	 */
	static List<String> unknownElementsIn(String file) {
		List<String> unknown = []
		Unmarshaller unmarshaller = JAXBContext.newInstance(settingsTypeOf(file)).createUnmarshaller()
		unmarshaller.eventHandler = { ValidationEvent event ->
			Matcher element = String.valueOf(event.message) =~ /unexpected element \(uri:"[^"]*", local:"([^"]+)"\)/
			if (element.find()) {
				unknown << "line ${event.locator?.lineNumber}: <${element.group(1)}>".toString()
			}
			true
		} as ValidationEventHandler
		unmarshaller.unmarshal(StartedServer.REPO.resolve(file).toFile())
		unknown
	}

	/** The cubes CubeFiles finds in the folder of a cube metadata file and that this file describes. */
	static List<CubeFiles> cubesOf(String file) {
		File metadata = StartedServer.REPO.resolve(file).toFile()
		CubeFiles.scan(metadata.parentFile.parentFile).findAll { CubeFiles cube -> cube.metadataFile == metadata }
	}

	/** The elements a cube metadata file has that the cube code does not read. */
	static Set<String> unknownCubeElementsIn(String file) {
		elementsOf(file) - CUBE_ROOTS - cubeTagsRead()
	}

	/** The tags the cube code reads from metadata: every {@code xmlValue}/{@code metadata} call with a literal tag. */
	static Set<String> cubeTagsRead() {
		Path cubes = StartedServer.REPO.resolve('bkend/server/src/main/java/com/flowkraft/cubes')
		Files.list(cubes).withCloseable { stream ->
			stream.filter { Path source -> source.fileName.toString().endsWith('.java') }
					.collect { Path source -> Files.readString(source, StandardCharsets.UTF_8) }
					.collectMany { String code ->
						(code =~ /(?:xmlValue|XmlValue|metadata)\([^)"]*"([A-Za-z]+)"/).collect { List<String> match -> match[1] }
					}
		} as Set
	}

	private static Set<String> elementsOf(String file) {
		(text(file) =~ /<([A-Za-z_][\w.-]*)[\s>\/]/).collect { List<String> match -> match[1] } as Set
	}

	private static String rootOf(String file) {
		Matcher root = text(file).replaceAll(/(?s)<\?.*?\?>|<!--.*?-->/, '') =~ /<([A-Za-z_][\w.-]*)/
		root.find() ? root.group(1) : ''
	}

	private static String text(String file) {
		Files.readString(StartedServer.REPO.resolve(file), StandardCharsets.UTF_8)
	}

	/** The installation folder a shipped file sits in: the folder that holds its {@code config}. */
	private static Path installationOf(Path file) {
		Path at = file.parent
		while (at != null && at.fileName?.toString() != 'config') {
			at = at.parent
		}
		if (at == null) {
			throw new IllegalStateException("$file is not under a config folder")
		}
		at.parent
	}
}
