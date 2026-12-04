package com.flowkraft.connections;

import java.util.List;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import reactor.core.publisher.Mono;

import com.flowkraft.common.ApiAreas;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

/**
 * REST endpoints for the Seed Data tab in the Connection Details modal.
 *
 * POST /api/connections/{connectionId}/run-seed     — execute a Groovy seed script (a job: GET /api/jobs/{jobId})
 * GET  /api/connections/{connectionId}/seed-status  — check seed_inv_* table state
 * GET  /api/connections/seed-templates                — list bundled .groovy templates
 *
 * <p>{@code ADMIN} throughout. The tab lives inside the Connection Details modal, which is an
 * administrator's screen, and every endpoint here either runs Groovy against a connection or reports
 * on the data it wrote.
 */
@RestController
@RequestMapping(produces = MediaType.APPLICATION_JSON_VALUE)
@PreAuthorize("hasRole('ADMIN')")
@Tag(name = ApiAreas.CONNECTIONS)
public class ConnectionSeedController {

    private static final Logger log = LoggerFactory.getLogger(ConnectionSeedController.class);

    private final GenericSeedExecutor seedExecutor;

    public ConnectionSeedController(GenericSeedExecutor seedExecutor) {
        this.seedExecutor = seedExecutor;
    }

    /**
     * Execute a Groovy seed script against the named connection.
     *
     * Body: { "script": "...", "params": { "N": 10000, ... } }
     * Response: { "ok": true, "submitted": true, "jobId": string } at once (the script runs in the
     * background, a job GET /api/jobs/{jobId} follows), or { "ok": false, "durationMs": 0, "error": string }
     * when there is no script.
     */
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "Runs a seed script on a database connection, as a job")
    @PostMapping(value = "/api/connections/{connectionId}/run-seed",
                 consumes = MediaType.APPLICATION_JSON_VALUE)
    public Mono<Map<String, Object>> runCustomSeed(
            @PathVariable String connectionId,
            @RequestBody Map<String, Object> body) {

        return Mono.fromCallable(() -> {
            String script = (String) body.get("script");
            if (script == null || script.isBlank()) {
                return Map.of("ok", false, "durationMs", 0L,
                        "error", "Request body must contain a non-empty 'script' field");
            }
            @SuppressWarnings("unchecked")
            Map<String, Object> params = (Map<String, Object>) body.get("params");
            log.info("run-custom-seed: connectionId={}, scriptLen={}", connectionId, script.length());
            return seedExecutor.execute(connectionId, script, params);
        });
    }

    /**
     * Check whether seed_inv_* tables exist and contain data.
     *
     * Response: { "hasSeedData": bool, "tables": [{ "name": string, "count": long }] }
     */
    @Operation(summary = "Whether the connection holds the seed tables, and their row counts")
    @GetMapping(value = "/api/connections/{connectionId}/seed-status",
                consumes = MediaType.ALL_VALUE)
    public Mono<Map<String, Object>> seedStatus(@PathVariable String connectionId) {
        return Mono.fromCallable(() -> {
            log.debug("seed-status: connectionId={}", connectionId);
            return seedExecutor.checkSeedStatus(connectionId);
        });
    }

    /**
     * List bundled Groovy seed templates from db/scripts/.
     *
     * Response: [{ "id": string, "displayName": string, "description": string, "source": string }]
     */
    @Operation(summary = "The seed scripts DataPallas ships")
    @GetMapping(value = "/api/connections/seed-templates", consumes = MediaType.ALL_VALUE)
    public Mono<List<Map<String, Object>>> listSeedTemplates() {
        return Mono.fromCallable(() -> {
            log.debug("list-seed-templates");
            return seedExecutor.listTemplates();
        });
    }
}
