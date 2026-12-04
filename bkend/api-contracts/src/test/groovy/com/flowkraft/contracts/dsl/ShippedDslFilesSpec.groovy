package com.flowkraft.contracts.dsl

import java.nio.charset.StandardCharsets
import java.nio.file.Files

import com.flowkraft.contracts.common.KnownDepartures
import com.flowkraft.contracts.common.StartedServer

import spock.lang.Specification

/**
 * Every shipped DSL file (the sample reports' and sample cubes') run by its DSL's real parser (executed: the parser
 * evaluates the file only to build the widget's options), with no name its DSL does not know. Needs no server.
 */
class ShippedDslFilesSpec extends Specification {

	static final String TEST = 'dsl/ShippedDslFilesSpec'

	def "the shipped #dsl file #file parses with its real parser and uses no unknown keyword"() {
		given: "the file as shipped"
		String code = Files.readString(StartedServer.REPO.resolve(file), StandardCharsets.UTF_8)

		when: "the DSL's parser reads it"
		List<String> unknown = dsl.unknownKeywordsIn(dsl.parse(code))
		String departure = KnownDepartures.reasonFor(TEST, file)

		then: "it uses only names the DSL knows, or departs as common/known-departures.json says"
		if (departure == null) {
			assert unknown.isEmpty(), ("$file uses names the $dsl DSL does not know:\n  ${unknown.join('\n  ')}\n"
					+ 'Fix the file, or teach the DSL the name in the same commit.')
		} else {
			assert !unknown.isEmpty(), ("$file no longer departs: remove its entry from "
					+ 'contracts/common/known-departures.json in the same commit. '
					+ 'AI agents: stop here and show the owner this message; '
					+ 'change the contract or its test only once the owner says OK (the owner, 2026-12-04).')
		}

		where:
		[dsl, file] << Dsls.values().collectMany { Dsls dsl -> dsl.shippedFiles().collect { String file -> [dsl, file] } }
	}
}
