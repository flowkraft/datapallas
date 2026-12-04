package com.flowkraft.contracts.rest

import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path
import java.util.regex.Matcher

import com.flowkraft.contracts.common.Glossary
import com.flowkraft.contracts.common.KnownDepartures
import com.flowkraft.contracts.common.StartedServer

import spock.lang.Shared
import spock.lang.Specification

/**
 * The server's names on the wire use the glossary's names (common/glossary.json): its path variables and request
 * parameters, the fields of its request and answer classes ({@code *Request}, {@code *Response}, {@code *Dto},
 * {@code *Result}) and the JSON keys its controllers read or write, read from the Java sources as text. A glossary old
 * name there is a departure, listed in common/known-departures.json as {@code <file>:<line> <name>} with the
 * glossary's name and its reason; {@code id} counts only as a path variable or request parameter (an entity's own
 * {@code id} field is its id). Needs no server.
 */
class GlossaryNamesSpec extends Specification {

	static final String TEST = 'rest/GlossaryNamesSpec'

	private static final Path BACKEND = StartedServer.REPO.resolve('bkend')

	private static final String PARAMETER = /@(PathVariable|RequestParam)(\s*\(([^)]*)\))?\s+(?:final\s+)?(?:@\w+\s+)*[\w.<>, ?\[\]]+?\s+(\w+)\s*[,)]/

	private static final String FIELD = /(?m)^\s*(?:private|public|protected)\s+(?!static)(?:final\s+)?[\w.<>, ?\[\]]+\s+(\w+)\s*(?:=[^;]*)?;/

	@Shared
	Map<String, String> oldNames = Glossary.oldJavaNames()

	@Shared
	List<String> departing = wireNames().findAll { Map name -> departs(name) }
			.collect { Map name -> "${name.file}:${name.line} ${name.name}".toString() }.unique().sort()

	def "the server's names on the wire are the glossary's, but for the departures listed"() {
		given: "the departures common/known-departures.json lists"
		List<String> listed = KnownDepartures.of(TEST).sort()

		expect: "the old names found are exactly those"
		assert departing == listed, """The server's names on the wire and the departures listed differ.
Found, not listed (use the glossary's name, or list it with its reason): ${(departing - listed).collect { String item -> "\n  $item (glossary: ${oldNames[item.split(' ')[1]]})" }.join('')}
Listed, no longer found (remove the entry): ${(listed - departing).collect { "\n  $it" }.join('')}"""
	}

	def "every departure listed names the glossary's name and a reason"() {
		expect:
		KnownDepartures.of(TEST).findAll { String item -> !KnownDepartures.reasonFor(TEST, item)?.contains('glossary') }.toList() == []
	}

	private boolean departs(Map name) {
		String className = ((String) name.file).tokenize('/').last() - '.java'
		oldNames.containsKey(name.name) && !Glossary.exceptions('java').containsKey("$className ${name.name}".toString())
				&& (name.name != 'id' || name.kind == 'parameter')
	}

	/** Every name the server's sources put on the wire, with its file, line and kind. */
	static List<Map> wireNames() {
		Files.walk(BACKEND).withCloseable { stream ->
			stream.filter { Path file -> file.toString().endsWith('.java') && file.toString().contains('/src/main/java/') }
					.toList().sort(false).collectMany { Path file -> namesIn(file) }
		}
	}

	private static List<Map> namesIn(Path file) {
		String text = Files.readString(file, StandardCharsets.UTF_8)
		String path = StartedServer.REPO.relativize(file).toString()
		List<Map> names = []
		Closure note = { String name, int at, String kind ->
			String line = text.substring(text.lastIndexOf('\n', at) + 1, text.indexOf('\n', at) < 0 ? text.length() : text.indexOf('\n', at)).trim()
			if (!line.startsWith('//') && !line.startsWith('*')) {
				names << [file: path, line: text.substring(0, at).count('\n') + 1, name: name, kind: kind]
			}
		}
		Matcher parameters = text =~ PARAMETER
		while (parameters.find()) {
			Matcher named = (parameters.group(3) ?: '').trim() =~ /(?:^|(?:value|name)\s*=\s*)"(\w+)"/
			note(named.find() ? named.group(1) : parameters.group(4), parameters.start(), 'parameter')
		}
		if (file.fileName.toString() ==~ /.*(Request|Response|Dto|DTO|Result)\.java/) {
			Matcher fields = text =~ FIELD
			while (fields.find()) {
				note(fields.group(1), fields.start(1), 'field')
			}
		}
		if (file.fileName.toString().endsWith('Controller.java')) {
			Matcher keys = text =~ /"(\w+)"/
			while (keys.find()) {
				note(keys.group(1), keys.start(), 'key')
			}
		}
		names
	}
}
