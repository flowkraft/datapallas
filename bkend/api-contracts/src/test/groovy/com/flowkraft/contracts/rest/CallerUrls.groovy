package com.flowkraft.contracts.rest

import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path
import java.util.regex.Matcher
import java.util.regex.Pattern

import com.flowkraft.contracts.common.StartedServer

/**
 * The calls the clients make to the server's REST API, read from their sources as text: each one as
 * {@code METHOD /api/path} with every part the caller fills in written {@code {}}, and where it is.
 *
 * <p>The Angular app calls through {@code apiService.get|post|put|patch|delete(path)} ({@code /api} in front). The
 * Agora, the playgrounds and the portal examples call {@code fetch} or {@code HttpURLConnection} with a URL that
 * starts with their base for the server ({@link #BASES}); the method is the {@code method:} or {@code requestMethod}
 * that follows the URL, GET when none does.
 */
final class CallerUrls {

	/** One call: where it is, and what it asks. */
	static final class Call {
		final String method
		final String path
		final String where

		Call(String method, String path, String where) {
			this.method = method
			this.path = path
			this.where = where
		}

		String key() {
			"$method $path".toString()
		}

		@Override
		String toString() {
			"${key()} ($where)"
		}
	}

	static final String AGORA = 'asbl/src/main/external-resources/db-template/_apps/flowkraft/_ai-hub/ui-startpage'
	static final String APPS = 'asbl/src/main/external-resources/db-template/_apps/flowkraft'

	/** The Angular app: every service and component. */
	static final String ANGULAR = 'frend/reporting/src/app'

	/** The web components' one client: every request a widget sends is named there. */
	static final String WEB_COMPONENTS_CLIENT = 'frend/rb-webcomponents/src/shared/rb-client.ts'

	/** The other callers: files, and folders read whole. */
	static final List<String> OTHER_CALLERS = [
		WEB_COMPONENTS_CLIENT,
		"$AGORA/lib/explore-data/rb-api.ts",
		"$AGORA/lib/explore-data/share-api.ts",
		"$AGORA/lib/chat2db-access.ts",
		"$AGORA/components/explore-data/export/rbApiClient.ts",
		"$AGORA/lib/hooks/use-dsl-config.ts",
		"$AGORA/components/explore-data/FilterBar.tsx",
		"$APPS/grails-playground/src/main/groovy/flowkraft/frend/RbUtils.groovy",
		"$APPS/next-playground",
		"$APPS/xx-custom/_examples/billing-portal-grails",
		"$APPS/xx-custom/_examples/billing-portal-next",
	]*.toString()

	/**
	 * The callers' bases for the server, and the server path each stands for: the Agora's {@code RB_BASE} is its own
	 * proxy ({@code /api/dp/x} is the server's {@code /api/x}), the others end at the server's {@code /api}.
	 */
	static final Map<String, String> BASES = ['RB_BASE': '/api', 'DP_TARGET': '/api', 'rbConfig.apiBaseUrl': '/api',
		'RbUtils.apiBaseUrl': '/api', 'apiBaseUrl': '/api', 'baseUrl': '/api']

	private static final List<String> SOURCE_ENDINGS = ['.ts', '.tsx', '.groovy', '.gsp', '.js']

	private static final Pattern ANGULAR_CALL = ~/apiService\s*\.\s*(get|post|put|patch|delete)\s*\(\s*/

	private static final Pattern BASED_URL = Pattern.compile('(?<!\\\\)[`"]\\$\\{(' +
			BASES.keySet().sort { -it.length() }.collect { Pattern.quote(it) }.join('|') +
			')\\}(/(?:[^`"$\\\\]|\\$\\{[^}]*\\})*)[`"]')

	private static final String QUOTES = '\'"`'

	private static final Pattern METHOD_AFTER = ~/(?:method\s*:\s*|requestMethod\s*=\s*)["'](\w+)["']/

	private CallerUrls() {
	}

	/** Every call the clients make, in file order. */
	static List<Call> all() {
		List<Call> calls = []
		sourcesUnder(ANGULAR).each { String file -> calls.addAll(angularCallsIn(file)) }
		OTHER_CALLERS.collectMany { String caller -> sourcesUnder(caller) }.each { String file ->
			calls.addAll(basedCallsIn(file))
		}
		calls
	}

	/** The source files of a caller: the file, or every source under the folder (no dependencies, no tests). */
	static List<String> sourcesUnder(String caller) {
		Path at = StartedServer.REPO.resolve(caller)
		if (Files.isRegularFile(at)) {
			return [caller]
		}
		Files.walk(at).withCloseable { stream ->
			stream.filter { Path file ->
				String path = file.toString().replace('\\', '/')
				Files.isRegularFile(file) && SOURCE_ENDINGS.any { String ending -> path.endsWith(ending) } &&
						!path.contains('/node_modules/') && !path.endsWith('.spec.ts') && !path.endsWith('.test.ts')
			}.collect { Path file -> StartedServer.REPO.relativize(file).toString().replace('\\', '/') }.sort()
		}
	}

	static List<Call> angularCallsIn(String file) {
		String text = textOf(file)
		List<Call> calls = []
		Matcher call = ANGULAR_CALL.matcher(text)
		while (call.find()) {
			List<String> paths = pathsAt(text, call.end())
			(paths ?: ['?']).each { String path ->
				calls << new Call(call.group(1).toUpperCase(Locale.ROOT), path == '?' ? path : normalised('/api' + path),
						"$file:${lineOf(text, call.start())}")
			}
		}
		calls
	}

	static List<Call> basedCallsIn(String file) {
		String text = textOf(file)
		List<Call> calls = []
		Matcher url = BASED_URL.matcher(text)
		while (url.find()) {
			String after = text.substring(url.end(), Math.min(text.length(), url.end() + 300))
			int next = [after.indexOf('fetch('), after.indexOf('new URL(')].findAll { int at -> at >= 0 }.min() ?: after.length()
			Matcher method = METHOD_AFTER.matcher(after.substring(0, next))
			String verb = method.find() ? method.group(1).toUpperCase(Locale.ROOT) : 'GET'
			String path = url.group(2).replaceAll(/\$\{[^}]*\}/, '{}')
			if (path != '/api') {
				calls << new Call(verb, normalised(BASES[url.group(1)] + path), "$file:${lineOf(text, url.start())}")
			}
		}
		calls
	}

	/**
	 * The paths an Angular call asks: its first argument, a string or template literal (one that starts with a name,
	 * {@code `${this.endpoint}/file-tree`}, with the name's value in front), with a {@code + expression} after it; or a
	 * name, looked up as its last assignment before the call (both sides of a {@code ? :}); none when the argument is
	 * neither.
	 */
	private static List<String> pathsAt(String text, int at) {
		String literal = literalAt(text, at)
		if (literal != null) {
			Matcher named = text.substring(at) =~ /^`\$\{(?:this\.)?([A-Za-z_$][\w$]*)\}/
			if (named.find()) {
				return valuesOf(text, named.group(1), at).collect { String value -> value + literal.substring(2) }
			}
			return [literal]
		}
		Matcher name = text.substring(at) =~ /^(?:this\.)?([A-Za-z_$][\w$]*)\s*[,)]/
		name.find() ? valuesOf(text, name.group(1), at) : []
	}

	/** The path literals a name is given: its last assignment before {@code at}, or else its first anywhere. */
	private static List<String> valuesOf(String text, String name, int at) {
		Matcher assigned = text =~ /(?:\b(?:const|let|var|private|public|protected|readonly)\s+|this\.)${Pattern.quote(name)}\s*(?::[^=;\n]+)?=\s*/
		Integer chosen = null
		while (assigned.find()) {
			if (chosen == null || assigned.start() < at) {
				chosen = assigned.end()
			}
		}
		if (chosen == null) {
			return []
		}
		String expression = text.substring(chosen).split(/[;\n]/)[0]
		List<String> values = []
		for (int i = 0; i < expression.length(); i++) {
			if (QUOTES.indexOf((int) expression.charAt(i)) >= 0) {
				String value = literalAt(expression, i)
				if (value?.startsWith('/')) {
					values << value
				}
				i = expression.indexOf(expression.charAt(i) as String, i + 1)
				if (i < 0) {
					break
				}
			}
		}
		values
	}

	/** The literal starting at {@code at} (quotes or backticks), with a following {@code + ...} written {@code {}}. */
	private static String literalAt(String text, int at) {
		if (at >= text.length() || QUOTES.indexOf((int) text.charAt(at)) < 0) {
			return null
		}
		char quote = text.charAt(at)
		StringBuilder literal = new StringBuilder()
		int i = at + 1
		while (i < text.length() && text.charAt(i) != quote) {
			if (quote == ('`' as char) && text.startsWith('${', i)) {
				int depth = 0
				int j = i + 1
				while (j < text.length()) {
					char c = text.charAt(j)
					if (c == ('{' as char)) {
						depth++
					} else if (c == ('}' as char) && --depth == 0) {
						break
					}
					j++
				}
				literal.append('{}')
				i = j + 1
			} else {
				literal.append(text.charAt(i))
				i++
			}
		}
		String rest = text.substring(Math.min(text.length(), i + 1))
		(rest =~ /^\s*\+/).find() ? literal.append('{}').toString() : literal.toString()
	}

	/** {@code {}} for every filled-in part, the query string and the fragment left out. */
	static String normalised(String path) {
		path.replaceAll(/[?#].*$/, '').replaceAll(/(\{\})+/, '{}')
	}

	private static String textOf(String file) {
		Files.readString(StartedServer.REPO.resolve(file), StandardCharsets.UTF_8)
	}

	private static int lineOf(String text, int at) {
		text.substring(0, at).count('\n') + 1
	}
}
