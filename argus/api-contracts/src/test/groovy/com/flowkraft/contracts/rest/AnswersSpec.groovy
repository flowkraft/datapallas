package com.flowkraft.contracts.rest

import com.fasterxml.jackson.databind.ObjectMapper
import com.flowkraft.contracts.common.ContractFile
import com.flowkraft.contracts.common.StartedServerSpec

import spock.lang.Shared

/**
 * What a caller can count on in the started server's answers, nothing stubbed, against {@code rest/answers.txt}, one
 * line per field ({@link AnswerFields}). Every endpoint people and systems outside DataPallas call is asked as they ask
 * it ({@link OutsideCalls}), {@code /config} and {@code /data} also for every shipped frend-only sample
 * ({@link SampleAnswers}).
 *
 * <p>A field that goes, comes or changes its type is one red check, however many samples have it; a sample added to
 * the gallery is none.
 */
class AnswersSpec extends StartedServerSpec {

	@Shared
	ContractFile contract = ContractFile.of('rest/answers.txt')

	@Shared
	List<AnswerFields> endpoints = askedEndpoints()

	@Shared
	List<String> answered = endpoints*.lines().flatten()

	def "#field is in the server's answers as rest/answers.txt writes it"() {
		when: "its line is read from the file, and from the server's answers"
		String written = contract.lines().find { String line -> ContractFile.keyOf(line) == field }
		String given = answered.find { String line -> ContractFile.keyOf(line) == field }

		then: "they are the same: host pages, portals and the web components read this field"
		assert given == written, contract.differs(given ?: written, given == null, answered) + nullHint(given)

		where:
		field << (contract.lines() + answered).collect { String line -> ContractFile.keyOf(line) }.unique()
	}

	private List<AnswerFields> askedEndpoints() {
		Map<String, Map<String, Object>> answers = OutsideCalls.answers()
		Map<String, Object> configs = SampleAnswers.configs()
		answers['GET /api/reports/{reportId}/config'].putAll(configs)
		answers['GET /api/reports/{reportId}/data'].putAll(SampleAnswers.datas(configs))
		answers.collect { String endpoint, Map<String, Object> given -> fieldsOf(endpoint, given) }
	}

	private AnswerFields fieldsOf(String endpoint, Map<String, Object> answers) {
		RegisteredEndpoint registered = RegisteredEndpoint.ofDataPallas(server)
				.find { RegisteredEndpoint it -> it.key() == endpoint }
		assert registered != null, "$endpoint is not registered: rest/EndpointsSpec says more"
		new AnswerFields(registered, answers, server.getBean(ObjectMapper))
	}

	/** Where a null came from, for the field that is red because of one. */
	private String nullHint(String line) {
		String request = line ? endpoints.findResult { AnswerFields fields -> fields.nullIn(line) } : null
		request ? "\nAn answer that has it null: $request" : ''
	}
}
