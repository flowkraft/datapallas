package com.flowkraft.contracts.dsl

import com.flowkraft.contracts.common.ContractFile

import spock.lang.Shared
import spock.lang.Specification

/** The SQL every member of every shipped sample cube generates, against {@code dsl/cube-sql.txt}. Needs no server. */
class CubeSqlSpec extends Specification {

	@Shared
	ContractFile contract = ContractFile.of('dsl/cube-sql.txt')

	@Shared
	List<String> generated = SampleCubes.sqlLines()

	def "the sample cubes generate #line, and dsl/cube-sql.txt writes it so"() {
		when: "the file is searched for the line the generator gives"
		boolean written = contract.has(line)

		then: "it is there, exactly"
		assert written, contract.differs(line, false, generated)

		where:
		line << generated
	}

	def "#line, as dsl/cube-sql.txt writes it, is what the sample cubes generate"() {
		when: "the generated lines are searched for it"
		boolean isGenerated = generated.contains(line)

		then: "the generator gives exactly that"
		assert isGenerated, contract.differs(line, true, generated)

		where:
		line << contract.lines()
	}
}
