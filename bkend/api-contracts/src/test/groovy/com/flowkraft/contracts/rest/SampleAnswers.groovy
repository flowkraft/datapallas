package com.flowkraft.contracts.rest

import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.nio.file.Files
import java.nio.file.Path

import com.flowkraft.contracts.common.StartedServer
import com.flowkraft.security.ApiKeyManager

import groovy.json.JsonSlurper

/**
 * The started server's answers to {@code /config} and {@code /data} for the shipped frend-only samples, and their
 * shapes: the lines of {@code rest/answers/<sample>.txt}.
 *
 * <p>A shape line is {@code <request> <key> | <type>}: every key of the answer, and the keys one level in (an object's
 * keys, or the keys of an array's objects as {@code key[].inner}), each with the JSON type of its values ({@code string},
 * {@code number}, {@code boolean}, {@code object}, {@code array}, {@code null}; several joined by {@code " or "}).
 * Deeper levels are the DSLs' options and the rows' values, which other contracts check.
 */
final class SampleAnswers {

	static final Path FREND_SAMPLES = StartedServer.REPO
			.resolve('asbl/src/main/external-resources/db-template/config/samples/_frend')

	/** Engines other than the sample SQLite database: a sample named for one (its pivot runs there) needs it. */
	private static final List<String> OTHER_ENGINES = ['duckdb', 'clickhouse']

	private static final HttpClient HTTP = HttpClient.newHttpClient()

	private SampleAnswers() {
	}

	/** The shipped frend-only samples that run on the sample SQLite database (or on rows of their own). */
	static List<String> samples() {
		Files.list(FREND_SAMPLES).withCloseable { stream ->
			stream.filter { Path folder -> Files.isDirectory(folder) && !isForOtherEngine(folder) }
					.collect { Path folder -> folder.fileName.toString() }
					.sort()
		}
	}

	/**
	 * The requests a host page sends for a sample: its config, then its data per component its config names (the way
	 * its widgets ask), or once for the whole report when it names none.
	 */
	static List<String> requestsOf(String sample) {
		Map config = (Map) answer("/api/reports/$sample/config")
		List<String> components = config.findAll { key, value -> key.toString().startsWith('named') && value instanceof Map }
				.collectMany { key, Map value -> value.keySet().toList() }
				.collect { it.toString() }
				.unique()
				.sort()
		['config'] + (components ? components.collect { String id -> "data?componentId=$id".toString() } : ['data'])
	}

	/** The shape lines of every answer a host page gets for a sample. */
	static List<String> shapeOf(String sample) {
		requestsOf(sample).collectMany { String request -> linesOf(request, answer("/api/reports/$sample/$request")) }
	}

	/** The server's answer to a GET, asked with the installation's key as a host application asks, parsed. */
	static Object answer(String path) {
		HttpRequest request = HttpRequest.newBuilder(URI.create(StartedServer.baseUrl() + path))
				.header('X-API-Key', StartedServer.context().getBean(ApiKeyManager).apiKey)
				.GET()
				.build()
		HttpResponse<String> response = HTTP.send(request, HttpResponse.BodyHandlers.ofString())
		if (response.statusCode() != 200) {
			throw new IllegalStateException("GET $path answered ${response.statusCode()}: ${response.body()}")
		}
		new JsonSlurper().parseText(response.body())
	}

	static List<String> linesOf(String request, Object answer) {
		if (!(answer instanceof Map)) {
			return ["$request (the answer) | ${typeOf([answer])}".toString()]
		}
		((Map) answer).collectMany { key, value ->
			["$request $key | ${typeOf([value])}".toString()] + innerLines("$request $key", value)
		}.sort()
	}

	private static List<String> innerLines(String prefix, Object value) {
		if (value instanceof Map) {
			return ((Map) value).collect { key, inner -> "$prefix.$key | ${typeOf([inner])}".toString() }
		}
		if (value instanceof List) {
			List<Map> objects = ((List) value).findAll { it instanceof Map }
			Set<String> keys = objects.collectMany { Map it -> it.keySet()*.toString() } as Set
			return keys.collect { String key ->
				List<Map> having = objects.findAll { Map it -> it.containsKey(key) }
				String some = having.size() < objects.size() ? ' (in some)' : ''
				"$prefix[].$key | ${typeOf(having.collect { Map it -> it[key] })}$some".toString()
			}
		}
		[]
	}

	private static String typeOf(List values) {
		values.collect { Object value ->
			switch (value) {
				case null: return 'null'
				case String: return 'string'
				case Number: return 'number'
				case Boolean: return 'boolean'
				case Map: return 'object'
				case List: return 'array'
				default: return value.getClass().simpleName
			}
		}.unique().sort().join(' or ')
	}

	private static boolean isForOtherEngine(Path folder) {
		OTHER_ENGINES.any { String engine -> folder.fileName.toString().contains(engine) }
	}
}
