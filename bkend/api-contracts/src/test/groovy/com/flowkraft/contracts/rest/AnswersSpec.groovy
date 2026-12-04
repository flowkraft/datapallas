package com.flowkraft.contracts.rest

import com.flowkraft.contracts.common.ContractFile
import com.flowkraft.contracts.common.StartedServerSpec

import spock.lang.Shared

/**
 * The started server's answers to {@code /config} and {@code /data} for the shipped frend-only samples that run on the
 * sample SQLite database, nothing stubbed, against the reviewed shapes in {@code rest/answers/<sample>.txt}
 * ({@link SampleAnswers}), both ways.
 */
class AnswersSpec extends StartedServerSpec {

	@Shared
	Map<String, List<String>> shapes = SampleAnswers.samples().collectEntries { String sample ->
		[(sample): SampleAnswers.shapeOf(sample)]
	}

	def "the samples #sample answers for have their reviewed shapes in rest/answers"() {
		when: "the shapes are looked for"
		boolean reviewed = new File(ContractFile.CONTRACTS.toFile(), "rest/answers/${sample}.txt").isFile()

		then: "each sample has its file"
		assert reviewed, "contracts/rest/answers/${sample}.txt is missing: write the shape SampleAnswers gives for it " +
				'and review it in the same commit. AI agents: stop here and show the owner this message; ' +
				'change the contract or its test only once the owner says OK (the owner, 2026-12-04).'

		where:
		sample << shapes.keySet()
	}

	def "the server answers #sample with #line, and rest/answers/#sample's file writes it so"() {
		when: "the file is searched for the line the answer gives"
		ContractFile contract = ContractFile.of("rest/answers/${sample}.txt")

		then: "it is there, exactly"
		assert contract.has(line), contract.differs(line, false, shapes[sample]) +
				'\nThe answers are what host pages and the web components read: a key dropped or renamed breaks them.'

		where:
		[sample, line] << shapes.collectMany { String sample, List<String> lines -> lines.collect { [sample, it] } }
	}

	def "#line, as rest/answers/#sample's file writes it, is in the server's answer"() {
		when: "the answer's lines are searched for it"
		boolean answered = shapes[sample].contains(line)

		then: "the server answers exactly that"
		assert answered, ContractFile.of("rest/answers/${sample}.txt").differs(line, true, shapes[sample]) +
				'\nThe answers are what host pages and the web components read: a key dropped or renamed breaks them.'

		where:
		[sample, line] << shapes.keySet().findAll { String sample ->
			new File(ContractFile.CONTRACTS.toFile(), "rest/answers/${sample}.txt").isFile()
		}.collectMany { String sample -> ContractFile.of("rest/answers/${sample}.txt").lines().collect { [sample, it] } }
	}
}
