package com.flowkraft.contracts.dsl

import java.lang.reflect.Method
import java.lang.reflect.Modifier
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path

import com.sourcekraft.documentburster.context.BurstingContext
import com.sourcekraft.documentburster.scripting.DataScript
import com.sourcekraft.documentburster.scripting.Scripting

/**
 * What a data script has ready, as lines of {@code dsl/keywords.txt}:
 * <ul>
 * <li>{@code data script | binding | name | type}: the real {@link Scripting} runs a data script that writes down the
 * names and the types of its own binding;</li>
 * <li>{@code data script | top level | method(Types)}: the methods of {@link DataScript}, the class every data script
 * is compiled on (the forms that only refuse a {@code "...${value}..."} SQL are left out);</li>
 * <li>{@code data script | import | name}: the imports every data script has without writing them.</li>
 * </ul>
 */
final class DataScriptBindings {

	private static final String SCRIPT = 'write-bindings.groovy'

	private DataScriptBindings() {
	}

	static List<String> lines() {
		bindings() + methods() + imports()
	}

	private static List<String> bindings() {
		Path folder = Files.createTempDirectory('data-script-bindings')
		try {
			Files.writeString(folder.resolve(SCRIPT), '''
				ctx.reportColumnNames = binding.variables.collect { String name, Object value ->
					String type = value instanceof org.slf4j.Logger ? org.slf4j.Logger.name
							: value instanceof Map ? Map.name : value.getClass().name
					"data script | binding | $name | $type".toString()
				}
			'''.stripIndent(), StandardCharsets.UTF_8)
			Scripting scripting = new Scripting()
			scripting.setRoots([folder.toString()] as String[])
			BurstingContext ctx = new BurstingContext()
			scripting.executeDataScript(SCRIPT, ctx, [:])
			ctx.reportColumnNames.toList().sort()
		} finally {
			folder.toFile().deleteDir()
		}
	}

	private static List<String> methods() {
		DataScript.declaredMethods
				.findAll { Method method -> Modifier.isPublic(method.modifiers) && !method.synthetic }
				.findAll { Method method -> !method.parameterTypes.any { Class type -> GString.isAssignableFrom(type) } }
				.collect { Method method ->
					"data script | top level | ${method.name}(${method.parameterTypes*.simpleName.join(', ')})".toString()
				}
				.unique()
				.sort()
	}

	private static List<String> imports() {
		(Scripting.DATA_SCRIPT_IMPORTS + Scripting.DATA_SCRIPT_STAR_IMPORTS.collect { "${it}.*".toString() })
				.collect { "data script | import | $it".toString() }
				.sort()
	}
}
