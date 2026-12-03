package com.flowkraft.contracts.rest

import com.fasterxml.jackson.databind.ObjectMapper
import com.flowkraft.contracts.common.ContractFile
import com.flowkraft.contracts.common.StartedServerSpec

import spock.lang.Shared

/**
 * The REST API's endpoints, as the started server registered them (metadata: Spring's own request mappings), against
 * {@code rest/endpoints.txt}: a line per endpoint, its method, path, path variables, request parameters, body and
 * answer type ({@link EndpointLine}).
 */
class EndpointsSpec extends StartedServerSpec {

	@Shared
	ContractFile contract = ContractFile.of('rest/endpoints.txt')

	/** The server's own mapper: a body's properties are the JSON names it reads. */
	@Shared
	ObjectMapper json = server.getBean(ObjectMapper)

	@Shared
	List<String> registered = RegisteredEndpoint.allOf(server)
			.collect { RegisteredEndpoint endpoint -> EndpointLine.of(endpoint, json) }

	def "the server registered #line, and rest/endpoints.txt writes it so"() {
		when: "the file is searched for the line the server's mapping gives"
		boolean written = contract.has(line)

		then: "it is there, exactly"
		assert written, contract.differs(line, false, registered)

		where:
		line << registered
	}

	def "#line, as rest/endpoints.txt writes it, is an endpoint the server registered"() {
		when: "the server's lines are searched for it"
		boolean isRegistered = registered.contains(line)

		then: "the server registered exactly that"
		assert isRegistered, contract.differs(line, true, registered)

		where:
		line << contract.lines()
	}
}
