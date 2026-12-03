package com.flowkraft.contracts.dsl

import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path

import com.sourcekraft.documentburster.context.BurstingContext
import com.sourcekraft.documentburster.scripting.Scripting

/**
 * The bindings a data script gets, as lines of {@code dsl/keywords.txt}: {@code data script | binding | name | type}.
 * The real {@link Scripting} (the runner of every data script and lifecycle script) runs a script that writes down
 * the names and the types of its own binding.
 */
final class DataScriptBindings {

	private static final String SCRIPT = 'write-bindings.groovy'

	private DataScriptBindings() {
	}

	static List<String> lines() {
		Path folder = Files.createTempDirectory('data-script-bindings')
		try {
			Files.writeString(folder.resolve(SCRIPT), '''
				ctx.reportColumnNames = binding.variables.collect { String name, Object value ->
					String type = value instanceof org.slf4j.Logger ? org.slf4j.Logger.name : value.getClass().name
					"data script | binding | $name | $type".toString()
				}
			'''.stripIndent(), StandardCharsets.UTF_8)
			Scripting scripting = new Scripting()
			scripting.setRoots([folder.toString()] as String[])
			BurstingContext ctx = new BurstingContext()
			scripting.executeBurstingLifeCycleScript(SCRIPT, ctx)
			ctx.reportColumnNames.toList().sort()
		} finally {
			folder.toFile().deleteDir()
		}
	}
}
