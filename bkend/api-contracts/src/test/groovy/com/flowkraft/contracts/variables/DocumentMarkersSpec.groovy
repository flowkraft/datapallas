package com.flowkraft.contracts.variables

import com.flowkraft.contracts.common.ContractFile

import spock.lang.Shared
import spock.lang.Specification

/**
 * The markers in customers' own documents, against {@code variables/markers.txt}: the shipped delimiters, the user
 * variable and skip markers, and what the real burster reads from documents that use them (distribution off, output
 * in a temporary folder). Needs no server.
 */
class DocumentMarkersSpec extends Specification {

	static final String NEVER = ('The markers live in customers\' own documents: never changed (protected area 3, the '
			+ 'section "NO BACKWARD COMPATIBILITY").')

	@Shared
	ContractFile contract = ContractFile.of('variables/markers.txt')

	@Shared
	List<String> read = DocumentMarkers.lines()

	def "the burster reads #line, and variables/markers.txt writes it so"() {
		when: "the file is searched for the line"
		boolean written = contract.has(line)

		then: "it is there, exactly"
		assert written, contract.differs(line, false, read) + '\n' + NEVER

		where:
		line << read
	}

	def "#line, as variables/markers.txt writes it, is what the burster reads"() {
		when: "the burster's lines are searched for it"
		boolean isRead = read.contains(line)

		then: "the burster reads exactly that"
		assert isRead, contract.differs(line, true, read) + '\n' + NEVER

		where:
		line << contract.lines()
	}
}
