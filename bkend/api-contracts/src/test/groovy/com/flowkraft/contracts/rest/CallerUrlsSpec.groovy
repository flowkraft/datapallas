package com.flowkraft.contracts.rest

import com.flowkraft.contracts.common.ContractFile
import com.flowkraft.contracts.common.KnownDepartures

import spock.lang.Shared
import spock.lang.Specification

/**
 * Every call the clients make (the Angular app, the Agora, the playgrounds, the portal examples; read by
 * {@link CallerUrls}) asks an endpoint {@code rest/endpoints.txt} has. Needs no server.
 */
class CallerUrlsSpec extends Specification {

	static final String TEST = 'rest/CallerUrlsSpec'

	@Shared
	List<String> endpoints = ContractFile.of('rest/endpoints.txt').lines().collect { String line -> ContractFile.keyOf(line) }

	def "#call, as #callers.size() caller(s) ask it, is an endpoint of rest/endpoints.txt"() {
		when: "rest/endpoints.txt is searched for an endpoint that answers it"
		String endpoint = endpoints.find { String candidate -> answers(candidate, call) }
		String departure = KnownDepartures.reasonFor(TEST, call)

		then: "one answers, or the call departs as common/known-departures.json says"
		if (departure == null) {
			assert endpoint != null, ("No endpoint of rest/endpoints.txt answers $call, which these callers ask:\n  "
					+ callers.join('\n  ') + '\nIf the endpoint was renamed or removed, update every caller listed in '
					+ 'the same commit.')
		} else {
			assert endpoint == null, "$call is answered now: remove its entry from contracts/common/known-departures.json."
		}

		where:
		[call, callers] << CallerUrls.all().groupBy { CallerUrls.Call call -> call.key() }
				.collect { String key, List<CallerUrls.Call> calls -> [key, calls*.where] }
	}

	/**
	 * Whether an endpoint ({@code METHOD /api/x/{id}}) answers a call ({@code METHOD /api/x/{}}): the same method, and
	 * segment by segment the same text, a path variable taking any one segment and {@code **} the rest.
	 */
	static boolean answers(String endpoint, String call) {
		List<String> asked = call.split(' ', 2).toList()
		List<String> answered = endpoint.split(' ', 2).toList()
		if (asked[0] != answered[0]) {
			return false
		}
		List<String> callSegments = asked[1].split('/', -1).toList()
		List<String> endpointSegments = answered[1].split('/', -1).toList()
		for (int i = 0; i < endpointSegments.size(); i++) {
			String segment = endpointSegments[i]
			if (segment == '**' || segment ==~ /\{\*\w+\}/) {
				return true
			}
			if (i >= callSegments.size()) {
				return false
			}
			boolean variable = segment ==~ /\{[^}]+\}/
			if (!(variable ? !callSegments[i].isEmpty() : callSegments[i] == segment)) {
				return false
			}
		}
		callSegments.size() == endpointSegments.size()
	}
}
