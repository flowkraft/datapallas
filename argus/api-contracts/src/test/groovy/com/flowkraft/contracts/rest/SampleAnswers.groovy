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
 * The started server's answers to {@code /config} and {@code /data} for every shipped frend-only sample that runs on
 * the sample SQLite database: many real reports, asked the way a host page asks. The samples are the gallery's, so
 * what is theirs (a column's name, a widget's id) is in no contract ({@link AnswerFields}).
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

	/** Every sample's config, by the request that got it. */
	static Map<String, Object> configs() {
		samples().collectEntries { String sample -> asked("/api/reports/$sample/config") }
	}

	/**
	 * Every sample's data, by the request that got it: per component its config names (the way its widgets ask), or
	 * once for the whole report when it names none.
	 */
	static Map<String, Object> datas(Map<String, Object> configs) {
		configs.collectEntries { String request, Object config ->
			String data = request.replaceFirst('/config$', '/data')
			List<String> components = ((Map) config)
					.findAll { key, value -> key.toString().startsWith('named') && value instanceof Map }
					.collectMany { key, Map value -> value.keySet().toList() }
					.unique()
			(components ? components.collect { String id -> "$data?componentId=$id".toString() } : [data])
					.collectEntries { String path -> asked(path) }
		}
	}

	private static Map<String, Object> asked(String path) {
		[(path): answer(path)]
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

	private static boolean isForOtherEngine(Path folder) {
		OTHER_ENGINES.any { String engine -> folder.fileName.toString().contains(engine) }
	}
}
