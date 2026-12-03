package com.flowkraft.contracts.common

import groovy.json.JsonSlurper

/**
 * {@code common/known-departures.json}: what today's code may still do although a contract says otherwise, each with
 * its reason, so a test passes while the code is not yet aligned. Keyed by the test, then by the item (a file, a
 * name):
 * <pre>
 * { "dsl/ShippedDslFilesSpec": { "asbl/.../x-chart-config.groovy": "why it may still depart" } }
 * </pre>
 * The TODO that aligns an item removes its entry; a test that finds a listed item no longer departing says so, so the
 * list never keeps an entry nobody needs.
 */
final class KnownDepartures {

	private static final Map<String, Map<String, String>> ALL = (Map) new JsonSlurper()
			.parse(ContractFile.CONTRACTS.resolve('common/known-departures.json').toFile())

	private KnownDepartures() {
	}

	/** The reason {@code item} may depart from what {@code test} checks, or null when it may not. */
	static String reasonFor(String test, String item) {
		ALL[test]?.get(item)
	}

	/** The items {@code test} lets depart. */
	static Set<String> of(String test) {
		(ALL[test] ?: [:]).keySet()
	}
}
