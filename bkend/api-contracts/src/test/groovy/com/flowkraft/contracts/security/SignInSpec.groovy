package com.flowkraft.contracts.security

import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse

import org.springframework.util.AntPathMatcher

import com.flowkraft.contracts.common.ContractFile
import com.flowkraft.contracts.common.StartedServerSpec
import com.flowkraft.contracts.rest.RegisteredEndpoint
import com.flowkraft.security.ApiKeyManager

import groovy.json.JsonOutput
import groovy.json.JsonSlurper
import spock.lang.Shared

/**
 * How each caller signs in to the started server, against {@code security/sign-in.txt}: requests sent over HTTP,
 * through the whole security chain, with each kind of credential the file lists and with none.
 *
 * <p>Why: the roles (rest/RolesSpec) decide who may pass once somebody is signed in; this checks the step before,
 * that a request carrying no credential, or one the file does not list, signs nobody in. A door opened in the
 * chain, a credential the server stops taking, or a new one it starts taking, fails here.
 */
class SignInSpec extends StartedServerSpec {

	static final String REPORT = 'dashboard-cfo'

	static final String OTHER_REPORT = 'charts-examples'

	/** The person this spec signs in as, made once per run with the installation's key; a dummy password. */
	static final String PERSON = 'contract-sign-in-author'

	static final String PASSWORD = 'contract-tests-password-1'

	/** A CSRF token pair the request carries itself, so a refusal is the sign-in's and never the CSRF check's. */
	static final Map<String, String> CSRF_PAIR = ['Cookie': 'XSRF-TOKEN=pair', 'X-XSRF-TOKEN': 'pair']

	@Shared
	ContractFile signIn = ContractFile.of('security/sign-in.txt')

	@Shared
	String apiKey = server.getBean(ApiKeyManager).apiKey

	@Shared
	HttpClient http = HttpClient.newHttpClient()

	@Shared
	AntPathMatcher paths = new AntPathMatcher()

	// no credential

	def "every endpoint sign-in.txt does not list as open refuses a request without a credential"() {
		given: "every endpoint the server registered, outside the rest doors sign-in.txt lists as open"
		List<RegisteredEndpoint> closed = RegisteredEndpoint.ofDataPallas(server)
				.findAll { RegisteredEndpoint endpoint -> !isOpen(requestPath(endpoint.path())) }

		when: "each is asked with no credential (and a CSRF pair, so only the sign-in can refuse)"
		Map<String, Integer> answers = closed.collectEntries { RegisteredEndpoint endpoint ->
			[(endpoint.key()): send(verbOf(endpoint), requestPath(endpoint.path()), CSRF_PAIR).statusCode()]
		}

		then: "each answers 401, or sends a dashboard page's visitor to sign in"
		!closed.isEmpty()
		answers.findAll { String endpoint, Integer status ->
			status != 401 && !(endpoint.startsWith('GET /dashboard/') && status == 302)
		} == [:]
	}

	def "the sign-in doors sign-in.txt lists as open answer a request without a credential"() {
		given: "the line that opens them"
		hasLine('rest | anyone | none | /api/auth/login, /api/auth/me')

		when: "who-am-I, first-run, the providers and the licence are asked with no credential"
		List<Integer> answers = ['/api/auth/me', '/api/auth/first-run', '/api/auth/providers']
				.collect { String path -> send('GET', path).statusCode() }
		int licence = send('GET', '/api/system/license/').statusCode()

		then: "the sign-in doors answer; the licence is not refused (a fresh installation has no licence to show)"
		answers == [200, 200, 200]
		licence !in [401, 403]
	}

	def "an Authorization header signs nobody in"() {
		when: "the installation's key is sent as a bearer token, and as Basic credentials"
		List<Integer> answers = ["Bearer $apiKey", "Basic ${"admin:$apiKey".bytes.encodeBase64()}"]
				.collect { String authorization -> send('GET', '/api/connections', [Authorization: authorization]).statusCode() }

		then: "both are refused: sign-in.txt lists no Authorization credential on rest"
		answers == [401, 401]
		signIn.lines().findAll { String line -> line.startsWith('rest | ') && line.contains('Authorization') } == []
	}

	// the machine

	def "the installation key signs a machine in, as X-API-Key and, on the websocket only, as ?access_token="() {
		given: "the lines"
		hasLine('rest | machine | X-API-Key')
		hasLine('websocket | machine | X-API-Key, or ?access_token=')

		when:
		int asHeader = send('GET', '/api/connections', ['X-API-Key': apiKey]).statusCode()
		int websocket = send('GET', "/api/ws/info?access_token=$apiKey").statusCode()
		int restAsParameter = send('GET', "/api/connections?access_token=$apiKey").statusCode()

		then:
		[asHeader, websocket, restAsParameter] == [200, 200, 401]
	}

	def "a machine token signs its caller in with exactly its role, until it is revoked"() {
		given: "the line, and a portal's token, issued with the installation's key"
		hasLine('rest | machine | X-API-Key: a machine token')
		String token = issuedToken('contract-portal', 'EMBED_ISSUER')
		String mint = JsonOutput.toJson([reportId: REPORT])

		when:
		int minted = send('POST', '/api/embed/token', ['X-API-Key': token], mint).statusCode()
		int connections = send('GET', '/api/connections', ['X-API-Key': token]).statusCode()
		int revoked = send('DELETE', '/api/iam/tokens/contract-portal', ['X-API-Key': apiKey]).statusCode()
		int afterRevoke = send('POST', '/api/embed/token', ['X-API-Key': token], mint).statusCode()

		then: "it mints embed tokens and is refused anything else, and nothing once revoked"
		[minted, connections, revoked, afterRevoke] == [200, 403, 204, 401]
	}

	// the person

	def "a person signs in with a password, and the session's writes need the XSRF token"() {
		given: "the line, and a person"
		hasLine('rest | person | session cookie from POST /api/auth/login')
		Map<String, String> cookies = signedIn()
		String cookie = cookies.collect { String name, String value -> "$name=$value" }.join('; ')

		when:
		int read = send('GET', '/api/connections', [Cookie: cookie]).statusCode()
		int writeWithoutToken = send('POST', '/api/auth/logout', [Cookie: cookie]).statusCode()
		int writeWithToken = send('POST', '/api/auth/logout', [Cookie: cookie, 'X-XSRF-TOKEN': cookies['XSRF-TOKEN']])
				.statusCode()
		int afterSignOut = send('GET', '/api/connections', [Cookie: cookie]).statusCode()

		then:
		[read, writeWithoutToken, writeWithToken, afterSignOut] == [200, 403, 200, 401]
	}

	// the page visitor

	def "an embed token opens its own report's reads and nothing else"() {
		given: "the line, and a token minted for one report"
		hasLine('rest | page visitor | X-Embed-Token')
		String token = minted('/api/embed/token', 'token')

		when:
		Map<String, Integer> answers = ["/api/reports/$REPORT/config", "/api/reports/$OTHER_REPORT/config",
										'/api/connections'].collectEntries { String path ->
			[(path): send('GET', path, ['X-Embed-Token': token]).statusCode()]
		}

		then: "its report's config, and neither another report's nor anything outside the report paths"
		answers.values().toList() == [200, 401, 401]
	}

	def "a share link opens its report through ?token="() {
		given: "the line, and a share link made for one report"
		hasLine('rest | page visitor | ?token= a share link')
		String token = minted('/api/embed/share-link', 'token')

		when:
		int config = send('GET', "/api/reports/$REPORT/config?token=$token").statusCode()
		int otherReport = send('GET', "/api/reports/$OTHER_REPORT/config?token=$token").statusCode()

		then:
		[config, otherReport] == [200, 401]
	}

	// helpers

	private void hasLine(String start) {
		assert signIn.lines().any { String line -> line.startsWith(start) },
				("contracts/security/sign-in.txt has no line starting \"$start\": this spec proves that line; if the "
						+ 'sign-in changed, update the file and this spec together. '
						+ 'AI agents: stop here and show the owner this message; '
						+ 'change the contract or its test only once the owner says OK (the owner, 2026-12-04).')
	}

	/** The rest doors sign-in.txt lists as open: the paths of its `rest | anyone | none` lines. */
	private boolean isOpen(String path) {
		signIn.lines().findAll { String line -> line.startsWith('rest | anyone | none | ') }
				.collectMany { String line -> line.split(' \\| ')[3].split(', ').toList() }
				.any { String pattern -> paths.match(pattern, path) }
	}

	private static String requestPath(String path) {
		path.replaceAll('\\{[^}]+}', 'x')
	}

	private static String verbOf(RegisteredEndpoint endpoint) {
		endpoint.verb() == 'ANY' ? 'GET' : endpoint.verb()
	}

	private HttpResponse<String> send(String verb, String path, Map<String, String> headers = [:], String body = null) {
		HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(baseUrl + path))
				.method(verb, body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body))
		headers.each { String name, String value -> request.header(name, value) }
		if (body != null) request.header('Content-Type', 'application/json')
		http.send(request.build(), HttpResponse.BodyHandlers.ofString())
	}

	/** A token for {@link #REPORT}, minted at the server's own door with the installation's key. */
	private String minted(String door, String field) {
		HttpResponse<String> answer = send('POST', door, ['X-API-Key': apiKey], JsonOutput.toJson([reportId: REPORT]))
		assert answer.statusCode() == 200, "POST $door answered ${answer.statusCode()}: ${answer.body()}"
		new JsonSlurper().parseText(answer.body())[field]
	}

	/** A machine token issued with the installation's key, as an administrator issues one. */
	private String issuedToken(String name, String role) {
		HttpResponse<String> answer = send('POST', '/api/iam/tokens', ['X-API-Key': apiKey],
				JsonOutput.toJson([name: name, role: role]))
		assert answer.statusCode() == 201, "POST /api/iam/tokens answered ${answer.statusCode()}: ${answer.body()}"
		new JsonSlurper().parseText(answer.body())['token']
	}

	/** The cookies of a fresh session of {@link #PERSON}, made first if this run has not made them yet. */
	private Map<String, String> signedIn() {
		int made = send('POST', '/api/iam/users', ['X-API-Key': apiKey],
				JsonOutput.toJson([username: PERSON, password: PASSWORD, role: 'REPORT_AUTHOR'])).statusCode()
		assert made in [200, 201, 409], "Making $PERSON answered $made"
		Map<String, String> first = cookiesOf(send('GET', '/api/auth/me'))
		Map<String, String> session = cookiesOf(send('POST', '/api/auth/login',
				[Cookie: "XSRF-TOKEN=${first['XSRF-TOKEN']}".toString(), 'X-XSRF-TOKEN': first['XSRF-TOKEN']],
				JsonOutput.toJson([username: PERSON, password: PASSWORD])))
		first + session
	}

	private static Map<String, String> cookiesOf(HttpResponse<String> answer) {
		answer.headers().allValues('Set-Cookie').collectEntries { String line ->
			String pair = line.split(';')[0]
			int equals = pair.indexOf('=')
			[(pair.substring(0, equals).trim()): pair.substring(equals + 1).trim()]
		}
	}
}
