package com.flowkraft.analytics.controllers;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.flowkraft.analytics.services.ClickHouseAnalyticsService;
import com.flowkraft.analytics.services.DuckDBAnalyticsService;
import com.flowkraft.common.ApiAreas;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

/**
 * The analytics engines' upkeep, a helper of the area {@code system}: their health, and their query caches' stats
 * and clearing. The pivot tables and file queries these engines answer are in {@link AnalyticsController}.
 */
@RestController
@RequestMapping("/api/system/analytics")
@PreAuthorize("hasRole('REPORT_AUTHOR')")
@Tag(name = ApiAreas.SYSTEM)
public class AnalyticsEnginesController {

    @Operation(summary = "Whether the analytics engines answer")
    @GetMapping("/health")
    public ResponseEntity<Map<String, Object>> health() {
        DuckDBAnalyticsService duckDBService = new DuckDBAnalyticsService(null);
        ClickHouseAnalyticsService clickHouseService = new ClickHouseAnalyticsService(null);
        Map<String, Object> health = new HashMap<>();
        health.put("status", "UP");
        health.put("service", "Analytics (DuckDB + ClickHouse)");
        health.put("engines", Map.of(
            "duckdb", Map.of(
                "supportedAggregators", duckDBService.getSupportedAggregators().size(),
                "cache", duckDBService.getCacheStats()
            ),
            "clickhouse", Map.of(
                "supportedAggregators", clickHouseService.getSupportedAggregators().size(),
                "cache", clickHouseService.getCacheStats()
            )
        ));
        return ResponseEntity.ok(health);
    }

    @Operation(summary = "An analytics engine's query cache statistics")
    @GetMapping("/cache/stats")
    public ResponseEntity<Map<String, Object>> getCacheStats(
            @RequestParam(defaultValue = "duckdb") String engine) {
        Map<String, Object> stats;
        if ("clickhouse".equalsIgnoreCase(engine)) {
            stats = new ClickHouseAnalyticsService(null).getCacheStats();
        } else {
            stats = new DuckDBAnalyticsService(null).getCacheStats();
        }
        return ResponseEntity.ok(stats);
    }

    /** {@code ADMIN} — the cache is installation-wide, so clearing it slows the next query for everyone. */
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "Clears an analytics engine's query cache")
    @DeleteMapping("/cache")
    public ResponseEntity<Map<String, Object>> clearCache(
            @RequestParam(defaultValue = "duckdb") String engine) {
        Map<String, Object> response = new HashMap<>();
        if ("all".equalsIgnoreCase(engine)) {
            new DuckDBAnalyticsService(null).clearCache();
            new ClickHouseAnalyticsService(null).clearCache();
            response.put("message", "All caches cleared successfully");
            response.put("engines", List.of("duckdb", "clickhouse"));
        } else if ("clickhouse".equalsIgnoreCase(engine)) {
            new ClickHouseAnalyticsService(null).clearCache();
            response.put("message", "ClickHouse cache cleared successfully");
            response.put("engine", "clickhouse");
        } else {
            new DuckDBAnalyticsService(null).clearCache();
            response.put("message", "DuckDB cache cleared successfully");
            response.put("engine", "duckdb");
        }
        response.put("timestamp", System.currentTimeMillis());
        return ResponseEntity.ok(response);
    }
}
