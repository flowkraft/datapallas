package com.flowkraft.contracts.rest

import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse

import com.flowkraft.contracts.common.StartedServer
import com.flowkraft.jobs.services.JobStore
import com.flowkraft.security.ApiKeyManager

import groovy.json.JsonOutput
import groovy.json.JsonSlurper

/**
 * The calls people and systems outside DataPallas make, each sent to the started server as they send it, with its
 * answers parsed: what the website's REST page shows (jobs, input files, logs, system), the machine tokens and the
 * sign-in, what a portal mints, what a web component asks for on a customer's page (with an embed token), and what
 * the cube component asks for an author.
 *
 * <p>They run on a report and three cubes of this module's own ({@code src/test/resources/installation}), so that no
 * shipped sample decides what these answers look like: {@code contract-orders} has everything a cube's answer can hold,
 * {@code contract-bare} only what a cube needs, and so what an answer may come without is seen missing.
 * {@code contract-named} shares its file, and so it has a name there.
 */
final class OutsideCalls {

	static final String DASHBOARD = 'contract-dashboard'

	private static final String CONNECTION = 'rbt-sample-northwind-sqlite-4f2'

	/** The people who sign in here, one without an email, made with the installation's key; a dummy password. */
	private static final Map<String, String> PEOPLE =
			['contract-outside-author': 'author@example.com', 'contract-outside-no-email': null]

	private static final String PASSWORD = 'contract-tests-password-1'

	private static final Map<String, Object> SELECTION = [dimensions: ['City'], measures: ['Freight']]

	/** Everything a question to a cube can say, as the view a person saves says it. */
	private static final Map<String, Object> WHOLE_SELECTION = [
			dimensions: ['OrderDate', 'City'], measures: ['Freight'], segments: ['shipped'],
			granularities: [OrderDate: 'month'], filters: [[member: 'OrderId', operator: 'gt', values: [0]]],
			order: [[member: 'Freight', dir: 'desc']], limit: 100, totals: true]

	private static final HttpClient HTTP = HttpClient.newHttpClient()

	private final Map<String, String> machine =
			['X-API-Key': StartedServer.context().getBean(ApiKeyManager).apiKey]

	/** The answers by the endpoint they are of, and by the request that got them. */
	private final Map<String, Map<String, Object>> answers = [:].withDefault { [:] }

	private OutsideCalls() {
	}

	static Map<String, Map<String, Object>> answers() {
		OutsideCalls calls = new OutsideCalls()
		calls.jobs()
		calls.tokensAndSignIn()
		calls.portal()
		calls.customersPage()
		calls.cubesOfAnAuthor()
		calls.answers
	}

	private void jobs() {
		ask('GET /api/system/info')
		String jobId = ask('POST /api/jobs', [:], [type: 'burst', inputFile: 'no-such-file.pdf'])['jobId']
		// a job that waits, so the answers are of one that has ended and of one that has not
		JobStore store = StartedServer.context().getBean(JobStore)
		String waiting = store.create('burst', [:], 'contract-waiting').id
		awaitEnd(store, jobId)
		[jobId, waiting].each { String id -> ask('GET /api/jobs/{jobId}', [jobId: id]) }
		ask('GET /api/jobs')
		ask('GET /api/jobs/{jobId}/logs', [jobId: jobId])
		[jobId, waiting].each { String id -> ask('PATCH /api/jobs/{jobId}', [jobId: id], [action: 'pause']) }
		store.cancel(waiting)

		String boundary = 'contract-input-file'
		remember('POST /api/jobs/input-files', '/api/jobs/input-files', send('POST', '/api/jobs/input-files',
				machine + ['Content-Type': "multipart/form-data; boundary=$boundary".toString()],
				"--$boundary\r\nContent-Disposition: form-data; name=\"files\"; filename=\"contract.txt\"\r\n" +
						"Content-Type: text/plain\r\n\r\na file\r\n--$boundary--\r\n"))
		// with a Content-Type, as the product's own client sends it: without one it is taken for a job named "logs"
		ask('GET /api/jobs/logs', [:], null, machine + json())
	}

	private void tokensAndSignIn() {
		ask('POST /api/iam/tokens', [:], [name: 'contract-outside', role: 'EMBED_ISSUER'])
		ask('GET /api/iam/tokens')
		send('DELETE', '/api/iam/tokens/contract-outside', machine)

		ask('GET /api/auth/me')
		Map<String, String> pair = ['Cookie': 'XSRF-TOKEN=pair', 'X-XSRF-TOKEN': 'pair']
		PEOPLE.each { String name, String email ->
			send('POST', '/api/iam/users', machine + json(), JsonOutput.toJson(
					[username: name, password: PASSWORD, email: email, role: 'REPORT_AUTHOR']))
			HttpResponse<String> signedIn = send('POST', '/api/auth/login', pair + json(),
					JsonOutput.toJson([username: name, password: PASSWORD]))
			remember('POST /api/auth/login', "/api/auth/login as $name", signedIn)
			String session = signedIn.headers().allValues('Set-Cookie')*.split(';')*.getAt(0).join('; ')
			remember('GET /api/auth/me', "/api/auth/me as $name", send('GET', '/api/auth/me', [Cookie: session]))
		}
	}

	private void portal() {
		Map<String, Object> viewer = [reportId: DASHBOARD, lockedParams: [country: 'Germany'], attributes: [team: 'north']]
		ask('POST /api/embed/token', [:], viewer)
		ask('POST /api/embed/share-link', [:], viewer + [expiresInDays: 1])
		ask('POST /api/embed/share-link', [:], [reportId: DASHBOARD])
		ask('GET /api/embed/share-link', [reportId: DASHBOARD], null, machine, '?reportId={reportId}')
	}

	/** What the web components ask for on a page whose viewer has only an embed token. */
	private void customersPage() {
		Map<String, String> viewer = embedToken([:])
		Map<String, String> locked = embedToken([country: 'Germany'])
		Map<String, String> report = [reportId: DASHBOARD]
		Map<String, String> cube = report + [componentId: 'orders']
		Map<String, String> bare = report + [componentId: 'bare']
		[viewer, locked].each { Map<String, String> token ->
			ask('GET /api/reports/{reportId}/config', report, null, token)
			ask('GET /api/reports/{reportId}/data', report, null, token)
		}
		ask('POST /api/reports/{reportId}/parameter-options', report, [param: 'country', params: [:]], viewer)
		['duckdb', 'browser'].each { String engine ->
			ask('POST /api/reports/{reportId}/pivot', report,
					[engine: engine, rows: ['country'], values: ['freight'], aggregation: 'sum'], viewer)
		}
		[cube, bare].each { ask('GET /api/reports/{reportId}/cube/{componentId}/meta', it, null, viewer) }
		// the view a person saved travels with the cube's fields, so one is saved and the cube asked again
		[orders: WHOLE_SELECTION, bare: SELECTION].each { String component, Map<String, Object> selection ->
			send('PUT', "/api/reports/$DASHBOARD/cube/$component/my-view", machine + json(),
					JsonOutput.toJson([selection: selection, collapsed: false]))
			ask('GET /api/reports/{reportId}/cube/{componentId}/meta', report + [componentId: component])
		}
		ask('POST /api/reports/{reportId}/cube/{componentId}/query', cube, SELECTION, viewer)
		ask('POST /api/reports/{reportId}/cube/{componentId}/query', cube, SELECTION + [totals: true], viewer)
		ask('POST /api/reports/{reportId}/cube/{componentId}/filter-options', cube, [dimension: 'City'], viewer)
		ask('POST /api/reports/{reportId}/cube/{componentId}/drill', cube,
				SELECTION + [measure: 'Freight', cell: [City: 'Berlin']], viewer)
		[cube, report + [componentId: 'bare-with-sql']].each {
			ask('POST /api/reports/{reportId}/cube/{componentId}/sql', it, SELECTION, viewer)
		}
	}

	private void cubesOfAnAuthor() {
		Map<String, String> cube = [cubeId: 'contract-orders']
		Map dsl = [dslCode: ((Map) ask('GET /api/cubes/{cubeId}', cube)).dslCode]
		Map bareDsl = [dslCode: ((Map) ask('GET /api/cubes/{cubeId}', [cubeId: 'contract-bare'])).dslCode]
		ask('GET /api/cubes/{cubeId}', [cubeId: 'contract-named'])
		ask('POST /api/cubes/{cubeId}/query', cube, SELECTION)
		ask('POST /api/cubes/{cubeId}/query', cube, SELECTION + [totals: true])
		ask('POST /api/cubes/{cubeId}/filter-options', cube, [dimension: 'City'])
		ask('POST /api/cubes/{cubeId}/drill', cube, SELECTION + [measure: 'Freight', cell: [City: 'Berlin']])
		ask('POST /api/cubes/sql', [:], dsl + [connectionId: CONNECTION] + SELECTION)
		[dsl, bareDsl].each { ask('POST /api/cubes/parse-dsl', [:], it) }
	}

	private Map<String, String> embedToken(Map<String, Object> lockedParams) {
		Object minted = parsed(send('POST', '/api/embed/token', machine + json(),
				JsonOutput.toJson([reportId: DASHBOARD, lockedParams: lockedParams])))
		['X-Embed-Token': minted['token'].toString()]
	}

	private static void awaitEnd(JobStore store, String jobId) {
		long until = System.currentTimeMillis() + 60_000
		while (!store.find(jobId).get().ended) {
			if (System.currentTimeMillis() > until) {
				throw new IllegalStateException("The job $jobId, of a file that is not there, has not ended in a minute")
			}
			Thread.sleep(50)
		}
	}

	/** Asks an endpoint, written as rest/endpoints.txt writes it, and keeps its answer. */
	private Object ask(String endpoint, Map<String, String> variables = [:], Map body = null,
			Map<String, String> caller = machine, String query = '') {
		String verb = endpoint.substring(0, endpoint.indexOf(' '))
		String path = endpoint.substring(endpoint.indexOf(' ') + 1) + query
		variables.each { String name, String value -> path = path.replace("{$name}", value) }
		HttpResponse<String> response = body == null ? send(verb, path, caller)
				: send(verb, path, caller + json(), JsonOutput.toJson(body))
		remember(endpoint, body == null ? path : "$path ${JsonOutput.toJson(body)}".toString(), response)
	}

	private Object remember(String endpoint, String request, HttpResponse<String> response) {
		Object answer = parsed(response)
		answers[endpoint][request + (answers[endpoint].containsKey(request) ? ' (again)' : '')] = answer
		answer
	}

	private static HttpResponse<String> send(String verb, String path, Map<String, String> headers, String body = null) {
		HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(StartedServer.baseUrl() + path))
				.method(verb, body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body))
		headers.each { String name, String value -> request.header(name, value) }
		HTTP.send(request.build(), HttpResponse.BodyHandlers.ofString())
	}

	/** The JSON of an answer; of a stream of events, the list of what each one says. */
	private static Object parsed(HttpResponse<String> response) {
		if (response.statusCode() >= 300) {
			throw new IllegalStateException("${response.request().method()} ${response.uri().path} answered " +
					"${response.statusCode()}: ${response.body()}")
		}
		JsonSlurper json = new JsonSlurper()
		response.headers().firstValue('Content-Type').orElse('').startsWith('text/event-stream')
				? response.body().readLines().findAll { it.startsWith('data:') }.collect { json.parseText(it - 'data:') }
				: json.parseText(response.body())
	}

	private static Map<String, String> json() {
		['Content-Type': 'application/json']
	}
}
