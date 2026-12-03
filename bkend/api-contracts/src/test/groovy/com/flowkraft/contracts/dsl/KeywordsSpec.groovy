package com.flowkraft.contracts.dsl

import com.flowkraft.contracts.common.ContractFile

import spock.lang.Shared
import spock.lang.Specification

/**
 * Every DSL's keywords, read by reflection from its {@code *Script} class and the classes of its blocks (metadata),
 * and the bindings a data script gets, against {@code dsl/keywords.txt}. Needs no server.
 */
class KeywordsSpec extends Specification {

	@Shared
	ContractFile contract = ContractFile.of('dsl/keywords.txt')

	@Shared
	List<String> declared = Dsls.values().collectMany { Dsls dsl -> dsl.keywordLines() } + DataScriptBindings.lines()

	def "the DSLs declare #line, and dsl/keywords.txt writes it so"() {
		when: "the file is searched for the line the classes give"
		boolean written = contract.has(line)

		then: "it is there, exactly"
		assert written, contract.differs(line, false, declared)

		where:
		line << declared
	}

	def "#line, as dsl/keywords.txt writes it, is declared by the DSLs"() {
		when: "the classes' lines are searched for it"
		boolean isDeclared = declared.contains(line)

		then: "the DSLs declare exactly that"
		assert isDeclared, contract.differs(line, true, declared)

		where:
		line << contract.lines()
	}
}
