package flowkraft.frend

import grails.util.Holders

/**
 * Simple helper class with static utility methods for DataPallas.
 *
 * Usage in GSP:
 *   <%@ page import="flowkraft.frend.RbUtils" %>
 *
 *   <rb-tabulator
 *       api-base-url="${RbUtils.apiBaseUrl}"
 *       embed-token="${RbUtils.embedToken('tab-examples')}"
 *   ></rb-tabulator>
 */
@groovy.util.logging.Slf4j
class RbUtils {

    /** reportId -> the token last minted for it, reused until shortly before it expires. */
    private static final Map<String, CachedToken> tokenCache = new java.util.concurrent.ConcurrentHashMap<>()

    /**
     * Where the browser asks for DataPallas data: this app's own address, whatever that is.
     * DatapallasController passes the calls on. Web components append /reports/{reportId}/config,
     * /reports/{reportId}/data and so on.
     */
    static String getApiBaseUrl() {
        return '/api/dp'
    }

    /** The DataPallas address that last answered, so later calls go straight to it. */
    private static volatile String answeringServer = null

    /**
     * Where this app's server finds DataPallas, most likely first: by container name when DataPallas runs in
     * Docker on the shared {@code datapallas} network, otherwise the host through {@code host.docker.internal}
     * (docker-compose maps it), or {@code localhost} when this app runs outside Docker. RB_SERVER_API_BASE_URL
     * (e.g. {@code http://reports.acme.com:9090/api}) wins when set.
     */
    private static List<String> serverCandidates() {
        return [answeringServer,
                System.getenv('RB_SERVER_API_BASE_URL')?.replaceAll('/api/?$', ''),
                'http://datapallas-server:9090',
                'http://host.docker.internal:9090',
                'http://localhost:9090'].findAll { it }.unique()
    }

    /**
     * Asks the first DataPallas address that answers for {@code path} ({@code /api/...}); throws only when none
     * does. No time limit on the answer by default: a report's data takes as long as its query.
     */
    static HttpURLConnection askDataPallas(String method, String path, Map<String, String> headers,
                                           byte[] body = null, int readTimeoutMillis = 0) {
        IOException unreachable = null
        for (String server : serverCandidates()) {
            try {
                HttpURLConnection connection = (HttpURLConnection) new URL(server + path).openConnection()
                connection.requestMethod = method
                connection.connectTimeout = 3000
                connection.readTimeout = readTimeoutMillis
                headers.each { String name, String value -> if (value) connection.setRequestProperty(name, value) }
                if (body != null) {
                    connection.doOutput = true
                    connection.outputStream.withCloseable { it.write(body) }
                }
                connection.responseCode // answered: this is where DataPallas is
                answeringServer = server
                return connection
            } catch (IOException e) {
                // Nothing listening at this address (or it does not resolve): try the next one.
                unreachable = e
            }
        }
        throw unreachable
    }

    /**
     * This application's own credential for talking to DataPallas: a machine token that can only
     * mint embed tokens (role EMBED_ISSUER), from the DATAPALLAS_TOKEN setting. An administrator
     * issues it once: {@code datapallas.sh system token issue --name grails-playground --role EMBED_ISSUER --json}.
     *
     * <p><b>Server-side only.</b> It must never reach a rendered page — use
     * {@link #embedToken(String)} in markup instead.
     */
    static String getDatapallasToken() {
        String token = System.getenv('DATAPALLAS_TOKEN')?.trim()
        if (!token) {
            log.warn("No DATAPALLAS_TOKEN set: calling DataPallas without a token, which a DataPallas " +
                     "Server refuses, so every embedded component renders empty.")
        }
        return token ?: null
    }

    /**
     * Returns a short-lived token that lets the embedded components on this page read ONE report.
     *
     * <p>This is what belongs in the markup — never {@link #getDatapallasToken()}. That token is this
     * application's own long-lived credential and can mint for every report; anything placed
     * in a page is visible in view-source to every visitor. The token minted here expires within the
     * hour and unlocks exactly the report the page is already displaying, so finding it in view-source
     * gains an attacker nothing.
     *
     * <p>The visitor authenticates with nothing and never sees a login — this app signs on their
     * behalf, which is the whole point of signed embedding and why the demo portals stay
     * friction-free even against a secured DataPallas Server.
     *
     * <p>Tokens are cached per report until shortly before they expire, so this costs one extra HTTP
     * call roughly every fifty minutes across all visitors, not one per page render.
     *
     * Usage in GSP:
     *   &lt;rb-chart report-id="charts-examples"
     *             api-base-url="${RbUtils.apiBaseUrl}"
     *             embed-token="${RbUtils.embedToken('charts-examples')}"&gt;&lt;/rb-chart&gt;
     */
    static String embedToken(String reportId) {

        if (!reportId) return ''

        // This app's token can mint for every report: mint only for the ones this app's pages show.
        if (!embeddableReports.contains(reportId)) {
            log.warn("Not minting an embed token for '${reportId}': it is not in datapallas.embed.reports")
            return ''
        }

        CachedToken cached = tokenCache[reportId]
        if (cached != null && cached.expiresAtMillis > System.currentTimeMillis()) {
            return cached.token
        }

        try {
            HttpURLConnection connection = askDataPallas('POST', '/api/embed/token',
                    ['Content-Type': 'application/json', 'X-API-Key': getDatapallasToken()],
                    "{\"reportId\":\"${reportId}\"}".getBytes('UTF-8'), 5000)

            if (connection.responseCode != 200) {
                log.warn("Could not mint an embed token for '${reportId}': HTTP ${connection.responseCode}")
                return ''
            }

            def body = new groovy.json.JsonSlurper().parse(connection.inputStream, 'UTF-8')
            String token = body?.token
            if (!token) return ''

            // Re-mint a few minutes early so a visitor never receives a token that is about to die.
            long ttlSeconds = (body?.expiresInSeconds ?: 3600) as long
            tokenCache[reportId] = new CachedToken(
                    token: token,
                    expiresAtMillis: System.currentTimeMillis() + Math.max(ttlSeconds - 300, 60) * 1000)

            return token

        } catch (Exception e) {
            // A DataPallas that is down or unsecured must not break the page: the components simply
            // send no token, which is exactly right on DataPallas Desktop where none is needed.
            log.warn("Could not mint an embed token for '${reportId}': ${e.message}")
            return ''
        }
    }

    /**
     * The reports this app's pages show, from {@code datapallas.embed.reports} in application.yml
     * (comma-separated): the only ones {@link #embedToken(String)} mints a token for. Empty when the
     * setting is missing, so an app that shows no report mints nothing.
     */
    static List<String> getEmbeddableReports() {
        def config = Holders.grailsApplication?.config
        String reports = config?.getProperty('datapallas.embed.reports', String, '') ?: ''
        return reports.split(',')*.trim().findAll { it }
    }

    private static class CachedToken {
        String token
        long expiresAtMillis
    }
}
