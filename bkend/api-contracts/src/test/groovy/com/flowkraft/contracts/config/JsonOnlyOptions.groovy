package com.flowkraft.contracts.config

import java.nio.charset.StandardCharsets
import java.nio.file.Files

import com.fasterxml.jackson.core.JsonParser
import com.fasterxml.jackson.databind.BeanDescription
import com.fasterxml.jackson.databind.DeserializationContext
import com.fasterxml.jackson.databind.JavaType
import com.fasterxml.jackson.databind.JsonDeserializer
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.deser.DeserializationProblemHandler
import com.fasterxml.jackson.databind.introspect.BeanPropertyDefinition
import com.flowkraft.contracts.common.ShippedFiles
import com.flowkraft.contracts.common.StartedServer

/**
 * The JSON-only widgets (no DSL: value, detail, gauge, progress, sankey, trend, map): their options as the
 * {@code dsl/jsononly/*Options} classes declare them, and the shipped {@code *-<widget>-config.json} files loaded into
 * those classes. A file holds one widget's options, or one block per widget of the page, by component id.
 */
final class JsonOnlyOptions {

	static final String PACKAGE = 'com.flowkraft.reporting.dsl.jsononly'

	static final List<String> WIDGETS = ['detail', 'gauge', 'map', 'progress', 'sankey', 'trend', 'value']

	/** How the classes hold a file of several blocks; not an option. */
	private static final String NAMED = 'namedOptions'

	private static final ObjectMapper MAPPER = new ObjectMapper()

	private JsonOnlyOptions() {
	}

	static Class<?> optionsOf(String widget) {
		Class.forName("$PACKAGE.${widget.capitalize()}Options")
	}

	/** The options as the lines of {@code config/json-only-options.txt}: {@code widget | option | type}. */
	static List<String> lines() {
		WIDGETS.collectMany { String widget ->
			propertiesOf(optionsOf(widget)).findAll { BeanPropertyDefinition property -> property.name != NAMED }
					.collect { BeanPropertyDefinition property ->
						"$widget | ${property.name} | ${typeName(property.primaryType)}".toString()
					}.sort()
		}
	}

	/** The shipped JSON-only configs, by their path from the repo root. */
	static List<String> shippedFiles() {
		ShippedFiles.endingWith('-config.json').findAll { String file -> widgetOf(file) != null }
	}

	static String widgetOf(String file) {
		WIDGETS.find { String widget -> file.endsWith("-$widget-config.json") }
	}

	/**
	 * Loads a shipped config into its class (each block of a file of several), as Jackson reads it; the keys no class
	 * reads, as {@code Class.key}, nested classes included.
	 */
	static Set<String> unknownKeysIn(String file) {
		Class<?> options = optionsOf(widgetOf(file))
		Map<String, Object> json = MAPPER.readValue(Files.readString(StartedServer.REPO.resolve(file),
				StandardCharsets.UTF_8), Map)
		boolean blocks = !json.isEmpty() && json.values().every { Object value -> value instanceof Map }
		Set<String> unknown = new TreeSet<>()
		ObjectMapper reader = MAPPER.copy().addHandler(new DeserializationProblemHandler() {

			@Override
			boolean handleUnknownProperty(DeserializationContext context, JsonParser parser,
					JsonDeserializer<?> deserializer, Object beanOrClass, String property) {
				Class<?> owner = beanOrClass instanceof Class ? (Class<?>) beanOrClass : beanOrClass.getClass()
				unknown << "${owner.simpleName}.$property".toString()
				parser.skipChildren()
				true
			}
		})
		(blocks ? json.values() : [json]).each { Object block -> reader.convertValue(block, options) }
		unknown
	}

	private static List<BeanPropertyDefinition> propertiesOf(Class<?> type) {
		BeanDescription description = MAPPER.deserializationConfig.introspect(MAPPER.constructType(type))
		description.findProperties()
	}

	private static String typeName(JavaType type) {
		type.toCanonical().replaceAll(/\b(?:[a-z_]\w*\.)+/, '').replace('$', '.')
	}
}
