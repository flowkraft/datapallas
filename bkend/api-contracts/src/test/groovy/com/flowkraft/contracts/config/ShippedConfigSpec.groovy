package com.flowkraft.contracts.config

import com.flowkraft.contracts.common.ContractFile
import com.flowkraft.contracts.common.KnownDepartures
import com.flowkraft.contracts.scripts.ShippedScripts

import spock.lang.Shared
import spock.lang.Specification

/**
 * Every shipped XML file outside {@code config/_internal} loads with its real loader and has no element its loader
 * does not read. The settings files are customers' own (protected area 2, the section "NO BACKWARD COMPATIBILITY"):
 * an element the code stops reading fails with the updater rule a meant change needs. The JSON-only widgets' options
 * against {@code config/json-only-options.txt}, and every shipped {@code *-<widget>-config.json} loaded into its
 * options class. Needs no server.
 */
class ShippedConfigSpec extends Specification {

	static final String TEST = 'config/ShippedConfigSpec'

	@Shared
	ContractFile jsonOnly = ContractFile.of('config/json-only-options.txt')

	@Shared
	List<String> jsonOnlyDeclared = JsonOnlyOptions.lines()

	def "the settings file #file loads with its real loader and has only elements #type.simpleName reads"() {
		when: "Settings loads it, and JAXB reads it again reporting the elements it skips"
		Object loaded = ShippedSettings.load(file)
		List<String> unknown = ShippedSettings.unknownElementsIn(file)
		String departure = KnownDepartures.reasonFor(TEST, file)

		then: "it loads, and reads cleanly or departs as common/known-departures.json says"
		loaded != null
		if (departure == null) {
			assert unknown.isEmpty(), ("$file has elements ${type.simpleName} does not read:\n  ${unknown.join('\n  ')}\n"
					+ 'Customers keep their settings files across versions. If the change is meant, add the rule to '
					+ "migrateSettingsFile in ${ShippedScripts.UPDATER}, update the shipped file in the same commit; "
					+ 'otherwise undo the change.')
		} else {
			assert !unknown.isEmpty(), "$file reads cleanly now: remove its entry from contracts/common/known-departures.json."
		}

		where:
		file << ShippedSettings.files().findAll { String file -> !ShippedSettings.isCubeMetadata(file) }
		type = ShippedSettings.settingsTypeOf(file)
	}

	def "the cube metadata #file loads with CubeFiles and has only elements the cube code reads"() {
		when: "CubeFiles scans its folder, and its elements are compared with the tags the cube code reads"
		List<String> cubes = ShippedSettings.cubesOf(file)*.id
		Set<String> unknown = ShippedSettings.unknownCubeElementsIn(file)

		then: "it describes at least one cube, each with its DSL file, and has no element nobody reads"
		!cubes.isEmpty()
		ShippedSettings.cubesOf(file).every { cube -> cube.dslFile.isFile() }
		assert unknown.isEmpty(), ("$file has <${unknown.join('>, <')}>, which no cube code reads "
				+ "(it reads ${ShippedSettings.cubeTagsRead().sort()}). Remove it or read it in the same commit.")

		where:
		file << ShippedSettings.files().findAll { String file -> ShippedSettings.isCubeMetadata(file) }
	}

	def "the JSON-only option #line is in config/json-only-options.txt"() {
		when: "the file is searched for the option"
		boolean written = jsonOnly.has(line)

		then: "it is there, exactly"
		assert written, jsonOnly.differs(line, false, jsonOnlyDeclared)

		where:
		line << jsonOnlyDeclared
	}

	def "#line, as config/json-only-options.txt writes it, is an option of its class"() {
		when: "the classes' options are searched for it"
		boolean declared = jsonOnlyDeclared.contains(line)

		then: "the class declares exactly that"
		assert declared, jsonOnly.differs(line, true, jsonOnlyDeclared)

		where:
		line << jsonOnly.lines()
	}

	def "the shipped JSON-only config #file loads into its options class with no unknown key"() {
		when: "Jackson loads each of its blocks into the class, noting the keys no class reads"
		Set<String> unknown = JsonOnlyOptions.unknownKeysIn(file)
		Set<String> unlisted = unknown.findAll { String key -> KnownDepartures.reasonFor(TEST, key) == null } as Set

		then: "every key is an option, or departs as common/known-departures.json says"
		assert unlisted.isEmpty(), ("$file has keys its widget's options class does not read: ${unlisted.join(', ')}. "
				+ 'Rename them in the file, or add the option to the class (and config/json-only-options.txt) in the '
				+ 'same commit. '
				+ 'AI agents: stop here and show the owner this message; '
				+ 'change the contract or its test only once the owner says OK (the owner, 2026-12-04).')

		where:
		file << JsonOnlyOptions.shippedFiles()
	}

	def "every JSON-only departure listed still departs in a shipped config"() {
		when: "the shipped configs are loaded, noting the keys no class reads"
		Set<String> found = JsonOnlyOptions.shippedFiles()
				.collectMany { String file -> JsonOnlyOptions.unknownKeysIn(file) } as Set
		List<String> gone = KnownDepartures.of(TEST)
				.findAll { String item -> item ==~ /[A-Z]\w*\.\w+/ && !(item in found) }.toList()

		then: "each one listed is still in some file (none listed is fine)"
		assert gone.isEmpty(), "No shipped config has ${gone.join(', ')} any more: remove it from contracts/common/known-departures.json."
	}
}
