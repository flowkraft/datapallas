package com.flowkraft.contracts.rest

import com.flowkraft.contracts.common.ContractFile
import com.flowkraft.contracts.common.SourceText
import com.flowkraft.contracts.common.StartedServerSpec
import com.flowkraft.embed.EmbedTokenAuthorizationManager
import com.flowkraft.iam.AuthController
import com.flowkraft.iam.Role

import spock.lang.Shared

/**
 * Who may call each endpoint: the role each one's {@code @PreAuthorize} grants (metadata: the endpoints the started
 * server registered) against the decision in {@code rest/roles.txt}, and then, executed by the real authorization
 * manager ({@link DoorKeeper}), that each door opens for exactly the roles the decision gives it.
 *
 * <p>Why: a role locked out of an endpoint it needs fails no other test (it becomes a support ticket), and the
 * server's own tests call controllers directly, past method security. The matrix is derived, never written by hand,
 * so a new endpoint whose role nobody decided, or an annotation lost in a refactor, fails here.
 */
class RolesSpec extends StartedServerSpec {

	static final String SECURITY_CONFIG = 'bkend/server/src/main/java/com/flowkraft/security/SecurityConfig.java'

	@Shared
	ContractFile roles = ContractFile.of('rest/roles.txt')

	@Shared
	List<RegisteredEndpoint> endpoints = RegisteredEndpoint.ofDataPallas(server)

	@Shared
	List<String> derived = endpoints.collect { RegisteredEndpoint endpoint -> DoorKeeper.line(endpoint) }.sort()

	@Shared
	String securityConfig = SourceText.of(SECURITY_CONFIG)

	// the matrix

	def "the code grants #line, and rest/roles.txt decided it"() {
		when: "the decision is searched for the line the annotations give"
		boolean decided = roles.has(line)

		then: "it is there, exactly"
		assert decided, roles.differs(line, false, derived)

		where:
		line << derived
	}

	def "#line, as rest/roles.txt decides it, is what the code grants"() {
		when: "the lines the annotations give are searched for it"
		boolean granted = derived.contains(line)

		then: "the annotations give exactly that"
		assert granted, roles.differs(line, true, derived)

		where:
		line << roles.lines()
	}

	def "the open door #line says in rest/roles.txt why it is open"() {
		when: "the decision is read on the line above it"
		String reason = roles.reasonAbove(line)

		then: "a comment there gives the reason"
		assert reason != null,
				("$line carries no @PreAuthorize and no reason in contracts/rest/roles.txt. Give it a role, or write "
						+ 'down on the line above it why it is open.')

		where:
		line << derived.findAll { String line -> line.endsWith(" -> ${DoorKeeper.NO_ANNOTATION}") }
	}

	// the doors open for exactly the roles decided

	def "#door opens for exactly #required and the roles above it"() {
		given: "the roles the decision opens the door for, read from rest/roles.txt rather than from the annotation"
		List<Role> decided = DoorKeeper.SIGN_IN_ROLES.findAll { Role who -> who.includes(required) }

		when: "each sign-in role asks the real authorization manager"
		List<Role> admitted = DoorKeeper.admittedTo(endpoint)

		then: "exactly those are admitted: nobody locked out of their own work, nobody weaker let in"
		admitted == decided

		where:
		[door, required, endpoint] << decidedDoors()
	}

	def "the conditional pivot door admits #who with the reportId #reportId: #admitted"() {
		given: "the one endpoint whose rule is not a plain role: an author always, anybody else only for a report"
		RegisteredEndpoint pivot = endpoints.find { RegisteredEndpoint endpoint ->
			DoorKeeper.expressionOf(endpoint)?.contains('#reportId')
		}
		assert pivot != null: 'the conditional /pivot door is gone; if that was meant, delete this test'

		when: "the authorization manager is asked with reportId in its real parameter slot"
		boolean opened = DoorKeeper.admits(pivot, who, DoorKeeper.withReportId(pivot, reportId))

		then:
		opened == admitted

		where:
		who                   | reportId      || admitted
		Role.REPORT_AUTHOR    | null          || true  // an author authors a pivot over nothing
		Role.DASHBOARD_VIEWER | null          || false // a viewer without a report is authoring
		Role.DASHBOARD_VIEWER | 'some-report' || true  // a viewer with a report is reading a dashboard
		Role.DASHBOARD_VIEWER | '   '         || false // a blank reportId is not a report (isBlank())
	}

	// the paths SecurityConfig decides before method security

	def "the paths SecurityConfig opens to everybody are the ones decided"() {
		given: "the matcher groups decided, spelled as SecurityConfig spells them"
		List<String> decided = [
				// the whole server, and only with security switched off: the desktop's own chain
				'anyRequest',
				// sign-in, the identity probe, first-run bootstrap: nobody can be signed in yet
				'"/api/auth/login", "/api/auth/me", "/api/auth/first-run", "/api/auth/bootstrap-admin", '
						+ '"/api/auth/providers"',
				// leaving for the identity provider and coming back
				'FederatedLoginConfig.OIDC_LOGIN_PATH, FederatedLoginConfig.OIDC_CALLBACK_PATH',
				// licensing answers everybody; argued above this line in SecurityConfig
				'"/api/system/license/**"',
				// static bundles loaded by other sites' pages, which carry no session; the data they fetch is
				// still authorized
				'"/rb-webcomponents/**", "/geojson/**"',
				'"/", "/index.html", "/favicon.ico", "/assets/**", "/lib/frend/**"',
				'SecurityConfig::isStaticAsset']

		when: "the groups ending in permitAll are read from SecurityConfig"
		List<String> open = matchersEndingIn(securityConfig, '.permitAll()')

		then: "they are those, both ways: an extra group is an extra door"
		assert open == decided, ('The paths this server opens to everybody changed. That is a decision: make it here '
				+ 'as well as in SecurityConfig, with the reason, and say what is now reachable without a credential.')
	}

	def "the paths an embed token opens are the ten decided"() {
		when: "the groups ending in access( are read from SecurityConfig"
		List<String> tokenPaths = matchersEndingIn(securityConfig, '.access(')

		then: "they are the paths a web component on somebody else's page needs, and no others"
		assert tokenPaths == ['"/api/reports/*/config", "/api/reports/*/data", "/dashboard/*", '
				+ '"/api/analytics/pivot", "/api/reports/*/cube/*/meta", "/api/reports/*/cube/*/query", '
				+ '"/api/reports/*/cube/*/filter-options", "/api/reports/*/cube/*/drill", "/api/reports/*/cube/*/sql", '
				+ '"/api/reports/*/parameter-options"'],
				('The token-authorised paths changed. Each was decided because a web component on somebody else\'s '
						+ 'page needs it (the cube reads: a published dashboard\'s live cube is read as its rows are); '
						+ 'another one needs the same argument made.')
	}

	def "SecurityConfig sends the live-cube read #path to the embed token, as the token's manager answers for it"() {
		expect: "the chain names the path the manager matches, or a share link is refused on it"
		securityConfig.contains("\"$path\"")

		where:
		path << EmbedTokenAuthorizationManager.CUBE_PATHS.toList()
	}

	def "SecurityConfig opens as many live-cube reads as EmbedTokenAuthorizationManager answers for"() {
		when:
		int inTheChain = matchersEndingIn(securityConfig, '.access(')[0].split('/cube/\\*/', -1).length - 1

		then: "one more on either side would refuse a viewer the other lets in"
		inTheChain == EmbedTokenAuthorizationManager.CUBE_PATHS.length
	}

	def "SecurityConfig refuses by default what nobody listed"() {
		expect: "the real chain ends in anyRequest().authenticated(), the rule everything above relies on"
		securityConfig.contains('.anyRequest().authenticated())')
	}

	// the capability table the frontend draws its screens from

	def "#who's capability #capability promises what the #tier doors do for them"() {
		when: "the server's own capability table is asked for someone holding the role"
		Map<String, Boolean> capabilities = new AuthController().capabilitiesOf(DoorKeeper.heldBy(who))

		then: "it says yes exactly when the doors of that tier admit them"
		capabilities[capability] == who.includes(tier)

		where:
		[who, capability] << [DoorKeeper.SIGN_IN_ROLES, TIER_OF.keySet().toList()].combinations()
		tier = TIER_OF[capability]
	}

	def "every capability is backed by a tier of doors, or says why it is not"() {
		when:
		Set<String> capabilities = new AuthController().capabilitiesOf(DoorKeeper.heldBy(Role.ADMIN)).keySet()

		then: "a capability added or renamed gets its tier in TIER_OF, or its reason in NO_DOOR"
		capabilities == (TIER_OF.keySet() + NO_DOOR) as Set
	}

	def "dashboardsOnly is #expected for #who"() {
		expect: "it says this person has their dashboards and nothing else"
		new AuthController().capabilitiesOf(DoorKeeper.heldBy(who)).dashboardsOnly == expected

		where:
		who                   || expected
		Role.DASHBOARD_VIEWER || true
		Role.JOB_OPERATOR     || false
	}

	/** The tier of doors each capability promises; a yes over a tier that refuses the role is a screen that fails. */
	static final Map<String, Role> TIER_OF = [
			manageUsers      : Role.ADMIN,
			manageConnections: Role.ADMIN,
			revealSecrets    : Role.ADMIN,
			manageSystem     : Role.ADMIN,
			manageApps       : Role.REPORT_AUTHOR,
			authorScripts    : Role.REPORT_AUTHOR,
			editReports      : Role.REPORT_AUTHOR,
			viewConfiguration: Role.REPORT_AUTHOR,
			runJobs          : Role.JOB_OPERATOR]

	/**
	 * Capabilities with no DataPallas door: dashboardsOnly is the absence of the others, useAi opens the Agora's own AI
	 * routes (its middleware reads it).
	 */
	static final List<String> NO_DOOR = ['dashboardsOnly', 'useAi']

	/** [line, role decided, endpoint] for every registered door rest/roles.txt gives a plain role. */
	private List<List> decidedDoors() {
		Map<String, RegisteredEndpoint> byKey = endpoints.collectEntries { RegisteredEndpoint endpoint ->
			[(endpoint.key()): endpoint]
		}
		roles.lines().collect { String line ->
			String key = ContractFile.keyOf(line)
			Role required = Role.values().find { Role role -> line.endsWith(" -> ${role.name()}") }
			required != null && byKey[key] != null ? [line, required, byKey[key]] : null
		}.findAll()
	}

	/**
	 * The matcher groups ending in {@code terminal}, in source order, as SecurityConfig spells them with whitespace
	 * collapsed; {@code anyRequest} for the chain that matches everything. Text: the alternative, asking a filter
	 * chain, needs the security-off chain's context too, and text this strict cannot pass by accident.
	 */
	private static List<String> matchersEndingIn(String config, String terminal) {
		String opener = '.requestMatchers('
		List<String> groups = []
		for (int at = config.indexOf(terminal); at >= 0; at = config.indexOf(terminal, at + 1)) {
			int matchers = config.lastIndexOf(opener, at)
			if (config.lastIndexOf('.anyRequest()', at) > matchers) {
				groups << 'anyRequest'
				continue
			}
			if (matchers < 0) {
				continue
			}
			int open = matchers + opener.length()
			int depth = 1
			int i = open
			while (i < config.length() && depth > 0) {
				char c = config.charAt(i++)
				depth += c == '(' as char ? 1 : c == ')' as char ? -1 : 0
			}
			assert depth == 0: "SecurityConfig has an unbalanced requestMatchers( near character $matchers"
			groups << config.substring(open, i - 1).replaceAll('\\s+', ' ').trim()
		}
		groups
	}
}
