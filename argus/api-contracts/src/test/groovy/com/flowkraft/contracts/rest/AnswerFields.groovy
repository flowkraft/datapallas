package com.flowkraft.contracts.rest

import java.lang.reflect.Method

import com.fasterxml.jackson.databind.JavaType
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.ser.PropertyWriter

/**
 * What a caller can count on in an endpoint's answers, as the lines of {@code rest/answers.txt}:
 * {@code METHOD path field | type}, with {@code " or null"} when an answer had it null, and {@code ", may be left out"}
 * when an answer may come without it.
 *
 * <p>A field's type is the one its Java answer type declares, read with the server's own Jackson mapper, so a field
 * that is null in every sample still has its real type. An answer the controller only declares as a map has the types
 * the started server answered with. A field that holds an object or objects is followed ({@code user.email},
 * {@code parameters[].id}) as long as the product names the fields inside; what a report, a cube or the caller names
 * (rows, a widget's options, locked values) is its content, and is not.
 */
final class AnswerFields {

	/**
	 * Fields of an answer declared as a map that are not followed: a report, a cube or the caller names what is inside.
	 * The capabilities are the product's own names, and {@code RolesSpec} writes down each of them.
	 */
	private static final List<String> CONTENT = ['data', 'totals', 'aggregatedData', 'params', 'lockedParams', 'attributes',
			'memberships', 'granularities', 'capabilities']

	private static final String ANYTHING = 'anything'

	private final Map<String, Field> fields = new TreeMap<>()

	/** How many objects the answers had at each place ({@code ''}, {@code 'user.'}, {@code 'parameters[].'}). */
	private final Map<String, Integer> objectsAt = [:].withDefault { 0 }

	private final String endpoint

	private final ObjectMapper json

	private static final class Field {

		final Set<String> types = new TreeSet<>()
		boolean declared
		boolean content
		boolean mayBeLeftOut
		String nullIn
		int seen
	}

	/**
	 * @param answers the started server's answers, parsed, each by the request that got it
	 */
	AnswerFields(RegisteredEndpoint endpoint, Map<String, Object> answers, ObjectMapper json) {
		this.endpoint = endpoint.key()
		this.json = json
		declare(answerType(endpoint.method()), '')
		answers.each { String request, Object answer -> read(answer, '', request) }
	}

	List<String> lines() {
		fields.collect { String name, Field field -> "$endpoint $name | ${written(name, field)}".toString() }
	}

	/** The request whose answer had this line's field null first, or null when none had. */
	String nullIn(String line) {
		fields.find { String name, Field field -> "$endpoint $name" == keyOf(line) }?.value?.nullIn
	}

	private static String keyOf(String line) {
		line.substring(0, line.indexOf(' | '))
	}

	private String written(String name, Field field) {
		String place = name.substring(0, Math.max(name.lastIndexOf('.') + 1, 0))
		boolean leftOut = field.mayBeLeftOut || field.seen < objectsAt[place]
		List<String> types = field.types.toList() + (field.nullIn != null ? ['null'] : [])
		types.join(' or ') + (leftOut ? ', may be left out' : '')
	}

	// what the Java answer type declares

	private JavaType answerType(Method method) {
		JavaType type = json.constructType(method.genericReturnType)
		while (type.rawClass.simpleName in ['Mono', 'ResponseEntity']) {
			type = type.containedTypeOrUnknown(0)
		}
		type
	}

	private void declare(JavaType type, String place) {
		if (holdsMany(type)) {
			declare(elementOf(type), "$place[].")
		} else if (isBean(type)) {
			json.serializerProviderInstance.findValueSerializer(type).properties().each { PropertyWriter property ->
				Field field = fieldAt("$place${property.name}")
				field.declared = true
				field.types << typeOf(property.type)
				field.mayBeLeftOut = property.willSuppressNulls()
				JavaType inside = holdsMany(property.type) ? elementOf(property.type) : property.type
				field.content = !isBean(inside)
				if (!field.content) {
					declare(inside, "$place${property.name}${holdsMany(property.type) ? '[]' : ''}.")
				}
			}
		}
	}

	private static boolean holdsMany(JavaType type) {
		type.collectionLikeType || type.arrayType || type.rawClass.simpleName == 'Flux'
	}

	private static JavaType elementOf(JavaType type) {
		type.contentType ?: type.containedTypeOrUnknown(0)
	}

	private static boolean isBean(JavaType type) {
		type.rawClass.name.startsWith('com.') && !type.enumType && !JsonNode.isAssignableFrom(type.rawClass)
	}

	private static String typeOf(JavaType type) {
		Class<?> raw = type.rawClass
		if (raw == Object || JsonNode.isAssignableFrom(raw)) {
			return ANYTHING
		}
		if (raw in [boolean, Boolean]) {
			return 'boolean'
		}
		if (raw.primitive || Number.isAssignableFrom(raw)) {
			return 'number'
		}
		if (raw == String || type.enumType) {
			return 'string'
		}
		if (holdsMany(type)) {
			return 'array'
		}
		if (type.mapLikeType || isBean(type)) {
			return 'object'
		}
		throw new IllegalStateException("$raw in an answer: teach AnswerFields what it is in JSON")
	}

	// what the started server answered

	private void read(Object answer, String place, String request) {
		if (answer instanceof List) {
			((List) answer).findAll { it instanceof Map }.each { read(it, place ? place : '[].', request) }
			return
		}
		if (!(answer instanceof Map)) {
			return
		}
		objectsAt[place]++
		((Map) answer).each { Object key, Object value ->
			Field field = fieldAt("$place$key")
			field.seen++
			if (value == null) {
				field.nullIn = field.nullIn ?: request
				return
			}
			if (!(ANYTHING in field.types)) {
				field.types << typeOf(value)
			}
			if (!field.content && !(key in CONTENT)) {
				read(value, "$place$key${value instanceof List ? '[]' : ''}.", request)
			}
		}
	}

	private static String typeOf(Object value) {
		switch (value) {
			case String: return 'string'
			case Number: return 'number'
			case Boolean: return 'boolean'
			case List: return 'array'
			default: return 'object'
		}
	}

	private Field fieldAt(String name) {
		fields.computeIfAbsent(name) { new Field() }
	}
}
