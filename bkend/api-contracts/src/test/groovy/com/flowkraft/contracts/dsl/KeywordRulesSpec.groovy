package com.flowkraft.contracts.dsl

import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path
import java.util.regex.Matcher

import com.flowkraft.contracts.common.ContractFile
import com.flowkraft.contracts.common.Glossary
import com.flowkraft.contracts.common.KnownDepartures
import com.flowkraft.contracts.common.StartedServer
import com.flowkraft.contracts.config.JsonOnlyOptions

import spock.lang.Shared
import spock.lang.Specification

/**
 * The DSLs' keywords (dsl/keywords.txt, which KeywordsSpec checks against the DSL classes) follow the conventions:
 * camelCase words, no underscore (a Groovy word is never dodged with a trailing one), and the glossary's keyword for a
 * concept the DSLs share (common/glossary.json, dslKeywords). Today's departures are listed in
 * common/known-departures.json as {@code <file>:<line> <dsl> <keyword>}, the file and line where the keyword is
 * declared, with the glossary's name and the reason. The JSON-only widgets' options (config/json-only-options.txt)
 * follow the same two rules, with no departures. Needs no server.
 */
class KeywordRulesSpec extends Specification {

	static final String TEST = 'dsl/KeywordRulesSpec'

	private static final Path DSL_SOURCES = StartedServer.REPO.resolve('bkend/server/src/main/java/com/flowkraft/reporting/dsl')

	@Shared
	Map<String, String> otherKeywords = Glossary.dslKeywords()
			.collectMany { String keyword, List<String> others -> others.collect { String other -> [other, keyword] } }
			.collectEntries()

	@Shared
	List<String> departing = keywords().findAll { Map keyword -> departs((String) keyword.keyword) }
			.collect { Map keyword -> "${declaredAt((String) keyword.block, (String) keyword.keyword)} ${keyword.dsl} ${keyword.keyword}".toString() }
			.unique().sort()

	def "the DSLs' keywords are camelCase words and the glossary's for a shared concept, but for the departures listed"() {
		given: "the departures common/known-departures.json lists"
		List<String> listed = KnownDepartures.of(TEST).sort()

		expect: "the keywords found departing are exactly those"
		assert departing == listed, """The DSLs' keywords and the departures listed differ.
Found, not listed (a camelCase word, the glossary's keyword; or list it with its reason): ${(departing - listed).collect { "\n  $it" }.join('')}
Listed, no longer found (remove the entry): ${(listed - departing).collect { "\n  $it" }.join('')}"""
	}

	def "the JSON-only widgets' options are camelCase words and the glossary's for a shared concept"() {
		given: "each widget's options, as its dsl/jsononly class declares them"
		List<String> options = JsonOnlyOptions.lines().collect { String line -> line.split(' \\| ') }
				.collect { String[] parts -> "${parts[0]} ${parts[1]}".toString() }

		expect: "there are options to check, and none of them departs"
		!options.isEmpty()
		options.findAll { String option -> departs(option.split(' ')[1]) } == []
	}

	def "every departure listed names the glossary's name and a reason"() {
		expect:
		KnownDepartures.of(TEST).findAll { String item -> !KnownDepartures.reasonFor(TEST, item)?.contains('glossary') }.toList() == []
	}

	private boolean departs(String keyword) {
		!(keyword ==~ /[a-z][a-zA-Z0-9]*/) || otherKeywords.containsKey(keyword)
	}

	/**
	 * Each keyword of dsl/keywords.txt: its DSL, its block and its name (a data script's bindings and imports, and
	 * "any other name", left out).
	 */
	static List<Map> keywords() {
		ContractFile.of('dsl/keywords.txt').lines().collect { String line -> line.split(' \\| ') }
				.findAll { String[] parts -> parts.length == 3 && parts[1] != 'import' && !parts[2].startsWith('*') }
				.collect { String[] parts -> [dsl: parts[0], block: parts[1], keyword: parts[2].takeWhile { it != '(' }] }
	}

	/** Where a block's method of this name is declared: {@code <file>:<line>} from the repo root. */
	static String declaredAt(String block, String keyword) {
		List<Path> sources = Files.walk(DSL_SOURCES).withCloseable { stream ->
			stream.filter { Path file -> file.toString() ==~ /.*\.(java|groovy)/ }.toList().sort(false)
		}
		Path file = sources.find { Path one -> Files.readString(one, StandardCharsets.UTF_8) =~ /\bclass ${block}\b/ }
		if (file == null) {
			return "(no class $block)"
		}
		String text = Files.readString(file, StandardCharsets.UTF_8)
		Matcher declared = text =~ /(?m)^\s*(?:public\s+|protected\s+)?(?:static\s+)?(?:final\s+)?[\w<>\[\], ?]+\s+${keyword}\s*\(/
		String path = StartedServer.REPO.relativize(file).toString()
		declared.find() ? "$path:${text.substring(0, declared.start()).count('\n') + 1}" : path
	}
}
