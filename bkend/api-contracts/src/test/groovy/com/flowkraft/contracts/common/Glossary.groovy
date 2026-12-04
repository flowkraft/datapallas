package com.flowkraft.contracts.common

import groovy.json.JsonSlurper

/**
 * {@code common/glossary.json}: one name per concept in each layer, today's other names, the names a layer keeps on
 * purpose and the DSLs' shared keywords, as the rule specs read them.
 */
final class Glossary {

	private static final Map ALL = (Map) new JsonSlurper()
			.parse(ContractFile.CONTRACTS.resolve('common/glossary.json').toFile())

	private Glossary() {
	}

	static List<Map> concepts() {
		(List<Map>) ALL.concepts
	}

	/** Today's other Java and JSON names that are plain names, each with the glossary's name(s) in their place. */
	static Map<String, String> oldJavaNames() {
		Map<String, List<String>> instead = [:].withDefault { [] }
		concepts().each { Map concept ->
			((List<String>) ((Map) concept.otherNames).java ?: []).findAll { String name -> name ==~ /\w+/ }
					.each { String name -> instead[name] << ((List<String>) concept.java)[0] }
		}
		instead.collectEntries { String name, List<String> names -> [name, names.unique().join(' or ')] }
	}

	/** The names a layer keeps on purpose, by {@code <where> <name>}, with the reason. */
	static Map<String, String> exceptions(String layer) {
		(Map<String, String>) ((Map) ALL.exceptions)[layer] ?: [:]
	}

	/** The DSLs' shared keywords, each with today's other keywords for it. */
	static Map<String, List<String>> dslKeywords() {
		((Map) ALL.dslKeywords).findAll { key, value -> value instanceof List } as Map<String, List<String>>
	}
}
