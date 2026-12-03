package com.flowkraft.contracts.variables

import java.lang.reflect.Field
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.util.regex.Matcher

import com.flowkraft.contracts.common.ShippedFiles
import com.flowkraft.contracts.common.SourceText
import com.flowkraft.contracts.common.StartedServer
import com.flowkraft.contracts.config.ShippedSettings
import com.flowkraft.contracts.scripts.ShippedScripts
import com.sourcekraft.documentburster.common.settings.model.DocumentBursterSettings
import com.sourcekraft.documentburster.variables.Variables

/**
 * The variables customers write as {@code ${name}} in their settings, templates and scripts: every name the real
 * {@link Variables} gives a burst, with the shipped number of user variables and the reports' alias for them, and the
 * markers customers put in their documents.
 */
final class ShippedVariables {

	/** The shipped burst settings: the delimiters and the number of user variables come from there. */
	static final String SETTINGS = 'bkend/reporting/src/main/external-resources/template/config/burst/settings.xml'

	/** Where the reports give the user variables their second name ({@code col0} beside {@code var0}). */
	static final String REPORTER = 'bkend/reporting/src/main/java/com/sourcekraft/documentburster/engine/AbstractReporter.java'

	/** The kinds of shipped text files that can hold a {@code ${...}} a burst fills. */
	private static final List<String> TEXT_FILES = ['.groovy', '.html', '.ftl', '.md', '.txt', '.xml', '.json', '.xsl']

	private ShippedVariables() {
	}

	static DocumentBursterSettings shippedSettings() {
		(DocumentBursterSettings) ShippedSettings.load(SETTINGS)
	}

	/** The reports' names for the user variables, as {@code AbstractReporter} sets them. */
	static List<String> reportAliases() {
		Matcher aliases = SourceText.of(REPORTER) =~ /setVarAliases\(Arrays\.asList\(([^)]*)\)\)/
		assert aliases.find(), "$REPORTER no longer sets the reports' variable aliases: update ShippedVariables"
		(aliases.group(1) =~ /"([^"]+)"/).collect { List<String> match -> match[1] }
	}

	/** Every variable name a burst gives, as the lines of {@code variables/names.txt}: {@code name | kind}. */
	static List<String> nameLines() {
		int users = shippedSettings().settings.numberofuservariables
		List<String> aliases = reportAliases()
		Variables variables = new Variables('document.pdf', '', '', users)
		variables.varAliases = aliases
		variables.getUserVariables('token').keySet().collect { String name -> "$name | ${kindOf(name, aliases)}".toString() }
				.sort()
	}

	static Set<String> names(List<String> lines) {
		lines.collect { String line -> line.split(/ \| /)[0] } as Set
	}

	/** The names a text uses as {@code ${name...}}, the expression's first name (FreeMarker's built-ins follow it). */
	static Set<String> referencesIn(String text) {
		(text =~ /\$\{\s*([A-Za-z_]\w*)/).collect { List<String> match -> match[1] } as TreeSet
	}

	/** The shipped settings files: every {@code ${...}} in them is a burst variable. */
	static List<String> settingsFiles() {
		ShippedSettings.files().findAll { String file -> !ShippedSettings.isCubeMetadata(file) }
	}

	/** The shipped scripts, templates and samples that write a user variable ({@code ${var0}}, {@code ${col3}}). */
	static Map<String, Set<String>> userVariableReferences(Set<String> prefixes) {
		List<String> files = TEXT_FILES.collectMany { String ending -> ShippedFiles.endingWith(ending) }.sort()
		files.collectEntries { String file ->
			Set<String> used = referencesIn(asciiOf(file))
					.findAll { String name -> prefixes.any { String prefix -> name ==~ /${prefix}\d+/ } } as TreeSet
			[(file): used]
		}.findAll { String file, Set<String> used -> !used.isEmpty() } as Map<String, Set<String>>
	}

	/** The skip markers, as {@link Variables} reads them. */
	static List<String> skipMarkers() {
		['SKIP_START_SHORT', 'SKIP_END_SHORT', 'SKIP_START_LONG', 'SKIP_END_LONG'].collect { String constant ->
			Field field = Variables.getDeclaredField(constant)
			field.accessible = true
			(String) field.get(null)
		}
	}

	/** A file's text for matching ASCII names: every byte a character, whatever the file's encoding. */
	private static String asciiOf(String file) {
		new String(Files.readAllBytes(StartedServer.REPO.resolve(file)), StandardCharsets.ISO_8859_1)
	}

	private static String kindOf(String name, List<String> aliases) {
		if (name ==~ /var\d+/) {
			return 'user variable'
		}
		String alias = aliases.find { String prefix -> name ==~ /${prefix}\d+/ }
		if (alias != null) {
			return "user variable, the reports' name for var${name - alias}"
		}
		name == Variables.SKIP ? 'the skip marker\'s value' : 'built-in'
	}
}
