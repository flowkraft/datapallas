package com.flowkraft.contracts.rest

import com.fasterxml.jackson.databind.JavaType
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper

import org.springframework.beans.BeanUtils
import org.springframework.core.DefaultParameterNameDiscoverer
import org.springframework.core.MethodParameter
import org.springframework.core.ResolvableType
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RequestPart
import org.springframework.web.bind.annotation.ValueConstants
import org.springframework.web.multipart.MultipartFile

/**
 * An endpoint as one line of {@code rest/endpoints.txt}:
 * {@code METHOD path | path: <variables> | params: <name, optional?, name (header)> | body: <Type {properties}>
 * | answer: <Type>}.
 *
 * <p>Read from what Spring resolved for the controller method (its parameters as the handler adapter binds them) and,
 * for a body's properties, from the server's own Jackson mapper: the JSON names a caller sends. {@code -} is none,
 * {@code *} a map of every parameter or variable, {@code Map} an untyped body.
 */
final class EndpointLine {

	private static final DefaultParameterNameDiscoverer NAMES = new DefaultParameterNameDiscoverer()

	/** Request arguments Spring fills from the request itself, the session or the security context: not the API. */
	private static final List<String> FRAMEWORK_PACKAGES = ['jakarta.', 'java.security.', 'java.io.',
			'org.springframework.', 'java.util.Locale', 'java.util.TimeZone']

	/** Arguments Spring fills from the signed-in user, the request's attributes or the session. */
	private static final List<String> FILLED_BY_SPRING = ['AuthenticationPrincipal', 'CurrentSecurityContext',
			'RequestAttribute', 'SessionAttribute']

	private EndpointLine() {
	}

	static String of(RegisteredEndpoint endpoint, ObjectMapper json) {
		List<String> variables = []
		List<String> params = []
		List<String> body = []
		endpoint.handler().methodParameters.each { MethodParameter parameter ->
			parameter.initParameterNameDiscovery(NAMES)
			PathVariable variable = parameter.getParameterAnnotation(PathVariable)
			RequestParam param = parameter.getParameterAnnotation(RequestParam)
			RequestPart part = parameter.getParameterAnnotation(RequestPart)
			RequestBody requestBody = parameter.getParameterAnnotation(RequestBody)
			RequestHeader header = parameter.getParameterAnnotation(RequestHeader)
			if (variable != null) {
				variables << (isMap(parameter) && !named(variable) ? '*' : nameOf(variable, parameter))
			} else if (param != null) {
				params << (isMap(parameter) && !named(param) ? '*'
						: optional(nameOf(param, parameter), required(param), parameter))
			} else if (part != null) {
				params << optional(nameOf(part, parameter), part.required(), parameter) + ' (part)'
			} else if (requestBody != null) {
				body << typeOf(parameter.nestedGenericParameterType, json) + (requestBody.required() ? '' : '?')
			} else if (header != null) {
				params << optional(nameOf(header, parameter), required(header), parameter) + ' (header)'
			} else if (isFilledBySpring(parameter)) {
				// from the request, the session or the signed-in user: nothing a caller sends by name
			} else if (isImplicitParam(parameter)) {
				params << optional(parameter.parameterName, false, parameter)
			} else {
				params << "model ${typeOf(parameter.nestedGenericParameterType, json)}"
			}
		}
		[endpoint.key(), "path: ${listed(variables)}", "params: ${listed(params)}", "body: ${listed(body)}",
				"answer: ${answerOf(endpoint)}"].join(' | ')
	}

	/** The name an annotation gives, by its {@code name} or its alias {@code value}. */
	private static String named(annotation) {
		annotation.name() ?: annotation.value()
	}

	private static String nameOf(annotation, MethodParameter parameter) {
		named(annotation) ?: parameter.parameterName
	}

	/** Required unless it says otherwise or has a default, as Spring binds it. */
	private static boolean required(annotation) {
		annotation.required() && annotation.defaultValue() == ValueConstants.DEFAULT_NONE
	}

	private static boolean isFilledBySpring(MethodParameter parameter) {
		isFramework(parameter.parameterType) ||
				parameter.parameterAnnotations.any { it.annotationType().simpleName in FILLED_BY_SPRING }
	}

	private static String listed(List<String> names) {
		names ? names.join(', ') : '-'
	}

	private static String optional(String name, boolean required, MethodParameter parameter) {
		required && !parameter.optional ? name : name + '?'
	}

	private static boolean isMap(MethodParameter parameter) {
		Map.isAssignableFrom(parameter.parameterType)
	}

	/** Spring binds an unannotated simple argument (or a file) as an optional request parameter of its name. */
	private static boolean isImplicitParam(MethodParameter parameter) {
		Class<?> type = parameter.nestedParameterType
		BeanUtils.isSimpleProperty(type) || MultipartFile.isAssignableFrom(type)
	}

	private static boolean isFramework(Class<?> type) {
		FRAMEWORK_PACKAGES.any { String prefix -> type.name.startsWith(prefix) }
	}

	private static String answerOf(RegisteredEndpoint endpoint) {
		nameOf(ResolvableType.forMethodReturnType(endpoint.method()))
	}

	/** A body's type: its name with the JSON properties a caller sends, {@code Map} when it takes any JSON. */
	private static String typeOf(java.lang.reflect.Type type, ObjectMapper json) {
		ResolvableType resolved = ResolvableType.forType(type)
		Class<?> raw = resolved.resolve(Object)
		if (Map.isAssignableFrom(raw) || JsonNode.isAssignableFrom(raw) || raw == Object) {
			return 'Map'
		}
		if (Collection.isAssignableFrom(raw) || raw.isArray()) {
			ResolvableType element = raw.isArray() ? resolved.componentType : resolved.asCollection().getGeneric(0)
			return "${raw.isArray() ? 'Array' : raw.simpleName}<${typeOf(element.type, json)}>"
		}
		if (BeanUtils.isSimpleProperty(raw) || isFramework(raw)) {
			return raw.simpleName
		}
		JavaType javaType = json.constructType(type)
		List<String> properties = json.deserializationConfig.introspect(javaType).findProperties()
				.findAll { it.couldDeserialize() }*.name.sort()
		"${raw.simpleName} {${properties.join(', ')}}"
	}

	/** A type as its simple names, generics included: {@code ResponseEntity<Map<String, Object>>}. */
	private static String nameOf(ResolvableType type) {
		Class<?> raw = type.resolve()
		if (raw == null) {
			return '?'
		}
		if (raw.isArray()) {
			return nameOf(type.componentType) + '[]'
		}
		ResolvableType[] generics = type.generics
		generics ? "${raw.simpleName}<${generics.collect { ResolvableType generic -> nameOf(generic) }.join(', ')}>"
				: raw.simpleName
	}
}
