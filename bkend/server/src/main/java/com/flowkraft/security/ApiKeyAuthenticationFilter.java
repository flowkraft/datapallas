package com.flowkraft.security;

import java.io.IOException;
import java.util.List;
import java.util.Optional;

import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

import com.flowkraft.common.Constants;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * Signs in a machine caller by the X-API-Key it sends: the installation key (the desktop shell, which reads
 * config/_internal/api-key.txt), or a named machine token an administrator issued ({@link MachineTokens}), with
 * exactly that token's role.
 *
 * <p>This is used alongside Spring Security's standard session-based auth: a person signs in with a session and the
 * CSRF token; a machine with its key (this filter).
 *
 * <p>For WebSocket endpoints, the key may come as the access_token query parameter instead (SockJS pattern). With no
 * key, or one that is neither, the request continues to standard session-based authentication.
 */
public class ApiKeyAuthenticationFilter extends OncePerRequestFilter {
    
    private static final String API_KEY_HEADER = "X-API-Key";
    private static final String ACCESS_TOKEN_PARAM = "access_token";
    
    private final ApiKeyManager apiKeyManager;

    private final MachineTokens machineTokens;

    public ApiKeyAuthenticationFilter(ApiKeyManager apiKeyManager, MachineTokens machineTokens) {
        this.apiKeyManager = apiKeyManager;
        this.machineTokens = machineTokens;
    }
    
    /**
     * {@code /api/ws} and the paths SockJS adds under it ({@code /info},
     * {@code /{server}/{session}/{transport}}), which carry the query string of the endpoint URL.
     */
    static boolean isWebSocketEndpoint(String path) {
        return path != null && (path.equals(Constants.WS_ENDPOINT) || path.startsWith(Constants.WS_ENDPOINT + "/"));
    }

    /** The static files the desktop app loads, which carry no key and need no caller. */
    private static final List<String> STATIC_FOLDERS = List.of("/lib/frend/", "/assets/");

    private static final List<String> STATIC_EXTENSIONS = List.of(".js", ".css", ".map", ".png", ".svg", ".woff",
            ".woff2", ".eot", ".ttf");

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                    HttpServletResponse response,
                                    FilterChain filterChain)
            throws ServletException, IOException {

        String path = request.getRequestURI();

        // 1) Fast-pass for frontend static assets (important: add all needed patterns)
        if (isStaticFile(path)) {
            filterChain.doFilter(request, response);
            return;
        }

        try {
            // An absent or invalid key is not an error here — the request simply continues
            // unauthenticated and the filter chain refuses it if the endpoint needs a principal.
            callerOf(keyOf(request, path)).ifPresent(SecurityContextHolder.getContext()::setAuthentication);
            filterChain.doFilter(request, response);
        } catch (Exception ex) {
            logger.error("API key authentication failed for request " + path, ex);
            response.sendError(HttpServletResponse.SC_INTERNAL_SERVER_ERROR);
        }
    }

    private static boolean isStaticFile(String path) {
        return STATIC_FOLDERS.stream().anyMatch(path::startsWith) || STATIC_EXTENSIONS.stream().anyMatch(path::endsWith);
    }

    /** The key the request sends, or empty. */
    private static String keyOf(HttpServletRequest request, String path) {
        String apiKey = request.getHeader(API_KEY_HEADER);

        // SockJS cannot set headers on its handshake, so the WebSocket endpoint accepts the key as
        // a query parameter instead - that endpoint only, never elsewhere, where a key in a URL
        // would end up in logs and browser history for nothing.
        if ((apiKey == null || apiKey.isEmpty()) && isWebSocketEndpoint(path)) {
            apiKey = request.getParameter(ACCESS_TOKEN_PARAM);
        }
        return apiKey == null ? "" : apiKey;
    }

    /** The caller a key signs in: the installation key's machine caller, a machine token's, or nobody. */
    private Optional<Authentication> callerOf(String apiKey) {
        if (apiKey.isEmpty()) {
            return Optional.empty();
        }
        if (apiKeyManager.isValidApiKey(apiKey)) {
            // A valid installation key identifies a machine caller, not a person. It is granted
            // ADMIN because that is what the callers holding it need — the Agora proxy and
            // the embedding apps read and write configuration. A machine token is the finer-grained
            // alternative, below.
            return Optional.of(new UsernamePasswordAuthenticationToken("api-key-user", null,
                    List.of(new SimpleGrantedAuthority("ROLE_ADMIN"),
                            new SimpleGrantedAuthority("ROLE_REPORT_AUTHOR"),
                            new SimpleGrantedAuthority("ROLE_JOB_OPERATOR"))));
        }
        // A machine token: its caller, by name, with the authorities of its one role and no more.
        return machineTokens.accept(apiKey).map(MachineTokens.Caller::new);
    }
}
