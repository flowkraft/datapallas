package com.flowkraft.contracts.variables

import com.flowkraft.contracts.common.ContractFile
import com.flowkraft.contracts.scripts.ShippedScripts

import spock.lang.Shared
import spock.lang.Specification

/**
 * The variable names, against {@code variables/names.txt}, and their use: every {@code ${...}} in the shipped
 * settings files names a variable, and every user variable the shipped scripts, templates and samples write exists.
 * Needs no server.
 */
class VariablesSpec extends Specification {

	static final String STAY = ('The variable names stay as they are (open question 10): customers\' settings files, '
			+ 'templates and scripts use them.')

	@Shared
	ContractFile contract = ContractFile.of('variables/names.txt')

	@Shared
	List<String> declared = ShippedVariables.nameLines()

	def "a burst gives #line, and variables/names.txt writes it so"() {
		when: "the file is searched for the variable"
		boolean written = contract.has(line)

		then: "it is there, exactly"
		assert written, contract.differs(line, false, declared) + '\n' + STAY

		where:
		line << declared
	}

	def "#line, as variables/names.txt writes it, is a variable a burst gives"() {
		when: "the burst's variables are searched for it"
		boolean given = declared.contains(line)

		then: "a burst gives exactly that"
		assert given, contract.differs(line, true, declared) + '\n' + STAY

		where:
		line << contract.lines()
	}

	def 'every ${...} in the shipped settings file #file names a variable'() {
		when: "its \${...} are compared with variables/names.txt"
		Set<String> unknown = ShippedVariables.referencesIn(ShippedScripts.textOf(file)) -
				ShippedVariables.names(contract.lines())

		then: "each one is a variable"
		assert unknown.isEmpty(), "$file uses \${${unknown.join('}, ${')}}, which no burst gives.\n$STAY"

		where:
		file << ShippedVariables.settingsFiles()
	}

	def "the user variables #used in #file exist"() {
		when: "they are compared with variables/names.txt"
		Set<String> unknown = used - ShippedVariables.names(contract.lines())

		then: "each one is a variable"
		assert unknown.isEmpty(), "$file uses \${${unknown.join('}, ${')}}, which no burst gives.\n$STAY"

		where:
		[file, used] << ShippedVariables.userVariableReferences((['var'] + ShippedVariables.reportAliases()) as Set)
				.collect { String file, Set<String> used -> [file, used] }
	}
}
