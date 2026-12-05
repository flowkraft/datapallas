package com.flowkraft.contracts.rest

import java.lang.reflect.Method

import org.springframework.context.ApplicationContext
import org.springframework.web.method.HandlerMethod
import org.springframework.web.servlet.mvc.method.RequestMappingInfo
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping

/**
 * One endpoint the started server registered: an HTTP method, a path and the controller method that answers them,
 * read from Spring's own request mappings (the handler mapping the server routes with, not the annotations read by
 * hand). A mapping with several methods or paths is one endpoint per method and path; one with no method is
 * {@code ANY}.
 */
record RegisteredEndpoint(String verb, String path, HandlerMethod handler) {

	/** Every endpoint the server registered, ordered by method and path. */
	static List<RegisteredEndpoint> allOf(ApplicationContext server) {
		RequestMappingHandlerMapping mappings =
				server.getBean('requestMappingHandlerMapping', RequestMappingHandlerMapping)
		List<RegisteredEndpoint> found = []
		mappings.handlerMethods.each { RequestMappingInfo info, HandlerMethod handler ->
			List<String> verbs = info.methodsCondition.methods*.name().sort() ?: ['ANY']
			info.patternValues.sort().each { String path ->
				verbs.each { String verb -> found << new RegisteredEndpoint(verb, path, handler) }
			}
		}
		found.sort { RegisteredEndpoint endpoint -> endpoint.key() }
	}

	/** The endpoints of DataPallas's own controllers (Spring Boot's error endpoint is not one of them). */
	static List<RegisteredEndpoint> ofDataPallas(ApplicationContext server) {
		allOf(server).findAll { RegisteredEndpoint endpoint -> endpoint.controller().name.startsWith('com.flowkraft.') }
	}

	String key() {
		"$verb $path"
	}

	Method method() {
		handler.method
	}

	Class<?> controller() {
		handler.beanType
	}
}
