package com.flowkraft.contracts.cli

import com.flowkraft.contracts.common.ContractFile

import spock.lang.Shared
import spock.lang.Specification

/**
 * The CLI's commands, options and parameters, as picocli builds the tree from {@code MainProgram} (metadata), against
 * {@code cli/commands.txt} ({@link CliTree}). Needs no server.
 */
class CommandsSpec extends Specification {

	@Shared
	ContractFile contract = ContractFile.of('cli/commands.txt')

	@Shared
	List<String> declared = CliTree.lines()

	def "the CLI declares #line, and cli/commands.txt writes it so"() {
		when: "the file is searched for the line the picocli tree gives"
		boolean written = contract.has(line)

		then: "it is there, exactly"
		assert written, contract.differs(line, false, declared)

		where:
		line << declared
	}

	def "#line, as cli/commands.txt writes it, is declared by the CLI"() {
		when: "the tree's lines are searched for it"
		boolean isDeclared = declared.contains(line)

		then: "the CLI declares exactly that"
		assert isDeclared, contract.differs(line, true, declared)

		where:
		line << contract.lines()
	}
}
