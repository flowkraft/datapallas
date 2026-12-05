package com.flowkraft.contracts.scripts

import java.beans.Introspector
import java.lang.reflect.Field
import java.lang.reflect.Method
import java.lang.reflect.Modifier
import java.lang.reflect.Type
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path

import com.flowkraft.contracts.common.ShippedFiles
import com.flowkraft.contracts.common.StartedServer
import com.flowkraft.contracts.dsl.Dsls
import com.sourcekraft.documentburster.context.BurstingContext
import com.sourcekraft.documentburster.utils.Scripts

/**
 * The scripts customers have and change: the shipped Groovy scripts (data scripts, lifecycle scripts, the samples'),
 * the {@code ctx} they get ({@link BurstingContext}) and the lifecycle script names ({@link Scripts}); and the AI
 * prompts that teach the {@code ctx} names.
 */
final class ShippedScripts {

	/** The updater rules that carry customers' scripts and settings files into a new version. */
	static final String UPDATER = 'frend/reporting/src/app/areas/electron-nodejs/updater.ts'

	/** Where the lifecycle scripts ship. */
	static final Path BURST_SCRIPTS = StartedServer.REPO
			.resolve('bkend/reporting/src/main/external-resources/template/scripts/burst')

	/** The texts that show {@code ctx} to a model or a user: prompts, the configuration screen's help, the skills. */
	private static final List<String> PROMPT_FOLDERS = ['bkend/server/src/main/java/com/flowkraft/ai/prompts',
		'asbl/src/main/external-resources/db-template/_apps/flowkraft/_ai-hub/.skills',
		'asbl/src/main/external-resources/db-template/_apps/flowkraft/_ai-hub/ui-startpage/src/agents-lc']
	private static final List<String> PROMPT_FILES = ['frend/reporting/src/app/areas/_configuration/configuration.component.ts']
	private static final List<String> PROMPT_ENDINGS = ['.java', '.md']

	private ShippedScripts() {
	}

	/** Every shipped Groovy script, by its path from the repo root; the DSL files are {@code ShippedDslFilesSpec}'s. */
	static List<String> scripts() {
		ShippedFiles.endingWith('.groovy').findAll { String file -> !Dsls.values().any { Dsls dsl -> file.endsWith(dsl.suffix) } }
	}

	/**
	 * A report's data script: {@code <report>-script.groovy} in the report's own folder under config. The server
	 * runs it on {@code DataScript}, with the common imports ({@code Scripting.dataScriptConfiguration()}).
	 */
	static boolean isDataScript(String file) {
		List<String> parts = file.split('/') as List<String>
		file.contains('/db-template/config/') && parts.size() > 1 && parts[-1] == parts[-2] + '-script.groovy'
	}

	/** The prompt texts that name a {@code ctx} member. */
	static List<String> prompts() {
		List<String> inFolders = PROMPT_FOLDERS.collectMany { String folder ->
			Files.walk(StartedServer.REPO.resolve(folder)).withCloseable { stream ->
				stream.filter { Path file -> PROMPT_ENDINGS.any { String ending -> file.fileName.toString().endsWith(ending) } }
						.collect { Path file -> StartedServer.REPO.relativize(file).toString().replace('\\', '/') }
			}
		}
		(inFolders + PROMPT_FILES).findAll { String file -> !ctxNamesIn(file).isEmpty() }.sort()
	}

	static String textOf(String file) {
		Files.readString(StartedServer.REPO.resolve(file), StandardCharsets.UTF_8)
	}

	/** The names a file reaches through {@code ctx.}. */
	static Set<String> ctxNamesIn(String file) {
		(textOf(file) =~ /\bctx\.([A-Za-z_]\w*)/).collect { List<String> match -> match[1] } as TreeSet
	}

	/** Every name a script can reach on {@code ctx}: its public fields, methods and Groovy properties. */
	static Set<String> ctxNames() {
		Set<String> names = new TreeSet<>(BurstingContext.fields.findAll { Field field -> isInstance(field) }*.name)
		ctxMethods().each { Method method ->
			names << method.name
			if (method.parameterCount == 0 && method.name ==~ /(get|is)[A-Z]\w*/) {
				names << Introspector.decapitalize(method.name.replaceFirst(/^(get|is)/, ''))
			}
		}
		names
	}

	/** {@code ctx}'s public members as the lines of {@code scripts/ctx.txt}: {@code name | field|method | type}. */
	static List<String> ctxLines() {
		List<String> fields = BurstingContext.fields.findAll { Field field -> isInstance(field) }
				.collect { Field field -> "${field.name} | field | ${typeName(field.genericType)}".toString() }
		List<String> methods = ctxMethods().collect { Method method ->
			"${method.name}(${method.genericParameterTypes.collect { Type type -> typeName(type) }.join(', ')}) | method | ${typeName(method.genericReturnType)}".toString()
		}
		(fields + methods).unique().sort()
	}

	/**
	 * The lifecycle scripts as the lines of {@code scripts/lifecycle.txt}: {@code setting | file name}, the settings
	 * of {@link Scripts} with their defaults, and the scripts that always run under their constant's name.
	 */
	static List<String> lifecycleLines() {
		Scripts defaults = new Scripts()
		List<Field> strings = Scripts.fields.findAll { Field field -> field.type == String }
		List<String> settings = strings.findAll { Field field -> isInstance(field) }
				.collect { Field field -> "${field.name} | ${field.get(defaults)}".toString() }
		Set<String> named = settings.collect { String line -> line.split(/ \| /)[1] } as Set
		List<String> always = strings.findAll { Field field -> !isInstance(field) && !(field.get(null) in named) }
				.collect { Field field -> "${field.name} | ${field.get(null)}".toString() }
		(settings + always).sort()
	}

	/** Where a lifecycle script ships: {@code scripts/burst} or its {@code internal} folder; null when it does not. */
	static String shippedFileOf(String scriptName) {
		[BURST_SCRIPTS, BURST_SCRIPTS.resolve('internal')].collect { Path folder -> folder.resolve(scriptName) }
				.find { Path file -> Files.isRegularFile(file) }
				?.with { Path file -> StartedServer.REPO.relativize(file).toString().replace('\\', '/') }
	}

	private static List<Method> ctxMethods() {
		BurstingContext.methods.findAll { Method method ->
			method.declaringClass != Object && !Modifier.isStatic(method.modifiers) && !method.synthetic && !method.bridge
		}
	}

	private static boolean isInstance(Field field) {
		!Modifier.isStatic(field.modifiers)
	}

	private static String typeName(Type type) {
		type.typeName.replaceAll(/\b(?:[a-z_]\w*\.)+/, '')
	}
}
