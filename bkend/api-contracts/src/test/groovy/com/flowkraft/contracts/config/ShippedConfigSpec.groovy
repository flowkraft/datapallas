package com.flowkraft.contracts.config

import com.flowkraft.contracts.common.KnownDepartures
import com.flowkraft.contracts.scripts.ShippedScripts

import spock.lang.Specification

/**
 * Every shipped XML file outside {@code config/_internal} loads with its real loader and has no element its loader
 * does not read. The settings files are customers' own (protected area 2, the section "NO BACKWARD COMPATIBILITY"):
 * an element the code stops reading fails with the updater rule a meant change needs. Needs no server.
 */
class ShippedConfigSpec extends Specification {

	static final String TEST = 'config/ShippedConfigSpec'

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
}
