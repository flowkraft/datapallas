package com.flowkraft.queries.controllers;

import com.flowkraft.common.ApiAreas;
import com.flowkraft.common.ErrorAnswer;
import com.flowkraft.iam.limits.ConnectionNotAllowedException;
import com.flowkraft.iam.limits.LimitsService;
import com.flowkraft.queries.WidgetHtml;
import com.flowkraft.queries.services.QueriesService;
import com.flowkraft.scripts.ScriptsService;
import com.sourcekraft.documentburster.common.reportparameters.ReportParameter;
import com.sourcekraft.documentburster.common.reportparameters.ReportParametersHelper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import reactor.core.publisher.Mono;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

/**
 * REST controller for ad-hoc SQL and script execution.
 *
 * <p>A query or a script that fails answers 400 with the error shape {@code {error, message}}; the
 * message is the database's or the script's own, which the UI shows beside the SQL. A refusal (the
 * connection, the plan) answers 403.
 *
 * <p>{@code REPORT_AUTHOR} for the whole controller: running arbitrary SQL through someone else's
 * stored connection is an authoring capability whichever endpoint it arrives at, and a
 * {@code JOB_OPERATOR} — who may run reports but never write them — has no business here.
 */
@RestController
@RequestMapping("/api/queries")
@PreAuthorize("hasRole('REPORT_AUTHOR')")
@Tag(name = ApiAreas.QUERIES)
public class QueriesController {

    private static final Logger log = LoggerFactory.getLogger(QueriesController.class);

    @Autowired
    private QueriesService queriesService;

    @Autowired
    private ScriptsService scriptsService;

    @Autowired
    private LimitsService limitsService;

    @Autowired
    private WidgetHtml widgetHtml;

    /** POST /api/queries/run-sql — execute an ad-hoc SQL query. */
    @Operation(summary = "Runs ad-hoc SQL on a connection")
    @PostMapping("/run-sql")
    public Mono<ResponseEntity<Map<String, Object>>> executeQuery(@RequestBody Map<String, Object> request) {
        String connectionId = (String) request.get("connectionId");
        String sql = (String) request.get("sql");

        @SuppressWarnings("unchecked")
        Map<String, Object> params = (Map<String, Object>) request.get("params");

        // The type each parameter was declared with on the dashboard, e.g. {to: "date"}. Values
        // arrive as text on every path, so this is what tells the bind a date from a string.
        @SuppressWarnings("unchecked")
        Map<String, String> paramTypes = (Map<String, String>) request.get("paramTypes");

        log.info("Executing ad-hoc query on connection '{}': {}", connectionId,
                sql != null && sql.length() > 100 ? sql.substring(0, 100) + "..." : sql);

        long started = System.currentTimeMillis();
        try {
            List<Map<String, Object>> rows = queriesService.executeAdHocQuery(connectionId, sql, params, paramTypes);
            return Mono.just(ResponseEntity.ok(rowsOf(rows, started)));
        } catch (ConnectionNotAllowedException refused) {
            // A refusal is not a failed query: it reaches the caller as 403.
            throw refused;
        } catch (Exception e) {
            log.debug("Ad-hoc query failed on '{}': {}", connectionId, e.getMessage());
            return Mono.just(failed(e));
        }
    }

    /**
     * GET /api/queries/data-today/{connectionId} — the day the data on this connection calls today,
     * {@code {today: "2026-09-30"}}: the day demo data was moved to, and the day it is for any other.
     * {@code {today: null}} when the connection does not say.
     */
    @Operation(summary = "The day the data on a connection calls today")
    @GetMapping(value = "/data-today/{connectionId}", consumes = MediaType.ALL_VALUE)
    public Mono<Map<String, Object>> getDataToday(@PathVariable String connectionId) throws Exception {
        java.time.LocalDate today = queriesService.dataTodayOrNull(connectionId);
        Map<String, Object> out = new java.util.HashMap<>();
        out.put("today", today == null ? null : today.toString());
        return Mono.just(out);
    }

    /**
     * POST /api/queries/run-script — execute an inline Groovy script.
     *
     * <p>Reaching this endpoint IS code execution: the body is handed to a GroovyShell. It is therefore
     * an authoring capability, not a reading one — a JOB_OPERATOR must never get here. Stated on the
     * method as well as the class because this is the one endpoint where relaxing the class-level rule
     * would hand out a shell.
     */
    @PreAuthorize("hasRole('REPORT_AUTHOR')")
    @Operation(summary = "Runs a Groovy data script")
    @PostMapping("/run-script")
    public Mono<ResponseEntity<Map<String, Object>>> executeScript(@RequestBody Map<String, Object> request) {
        String connectionId = (String) request.get("connectionId");
        String script = (String) request.get("script");

        @SuppressWarnings("unchecked")
        Map<String, Object> params = (Map<String, Object>) request.get("params");
        List<ReportParameter> declared = declaredParameters(request.get("parameters"));

        log.info("Executing inline script on connection '{}'", connectionId);

        // Outside the try, so the refusals leave as 403 rather than as a failed script.
        limitsService.assertConnectionAllowed(connectionId);
        limitsService.assertScriptsAllowed("run a script");

        long started = System.currentTimeMillis();
        try {
            List<Map<String, Object>> rows = scriptsService.executeScript(connectionId, script, params, declared);
            return Mono.just(ResponseEntity.ok(rowsOf(rows, started)));
        } catch (Exception e) {
            log.debug("Inline script failed on '{}': {}", connectionId, e.getMessage());
            return Mono.just(failed(e));
        }
    }

    /**
     * POST /api/queries/render-html — the HTML an author is writing for a widget of a canvas, filled with the rows the widget has
     * ({@code data}, as run-sql and run-script answered them) and with the dashboard's filters. A mistake in it answers 400, with its line.
     *
     * <p>Only who builds dashboards has HTML of their own drawn. A published dashboard draws the HTML it was published with.
     */
    @Operation(summary = "Fills the HTML an author writes for a widget with its rows and the filters")
    @PostMapping("/render-html")
    public Mono<ResponseEntity<?>> renderHtml(@RequestBody Map<String, Object> request) throws Exception {
        String connectionId = (String) request.get("connectionId");
        String html = (String) request.get("html");

        @SuppressWarnings("unchecked")
        List<Map<String, Object>> rows = (List<Map<String, Object>>) request.get("data");
        @SuppressWarnings("unchecked")
        Map<String, Object> params = (Map<String, Object>) request.get("params");

        limitsService.assertConnectionAllowed(connectionId);

        try {
            return Mono.just(ResponseEntity.ok(widgetHtml.fill(html != null ? html : "", rows != null ? rows : List.of(), ReportParametersHelper
                    .typedValues(declaredParameters(request.get("parameters")), queriesService.withRelativeDays(connectionId, params)))));
        } catch (WidgetHtml.Mistake mistake) {
            return Mono.just(failed(mistake));
        }
    }

    /**
     * The parameters a script's values are typed by: each one's {@code id}, {@code type} and
     * {@code control}, as the canvas declares them. None when the request sends none.
     */
    private static List<ReportParameter> declaredParameters(Object sent) {
        List<ReportParameter> declared = new ArrayList<>();
        if (!(sent instanceof List<?> list))
            return declared;
        for (Object one : list) {
            if (!(one instanceof Map<?, ?> map) || !(map.get("id") instanceof String id) || id.isBlank())
                continue;
            ReportParameter parameter = new ReportParameter();
            parameter.id = id;
            parameter.type = map.get("type") instanceof String type ? type : null;
            parameter.control = map.get("control") instanceof String control ? control : null;
            declared.add(parameter);
        }
        return declared;
    }

    /**
     * The rows shape: {@code data}, {@code totalRows}, {@code executionTimeMs} and {@code truncated}, which is
     * false here: an ad-hoc query or script answers every row it returns.
     */
    private static Map<String, Object> rowsOf(List<Map<String, Object>> rows, long started) {
        Map<String, Object> answer = new LinkedHashMap<>();
        answer.put("data", rows);
        answer.put("totalRows", rows.size());
        answer.put("executionTimeMs", System.currentTimeMillis() - started);
        answer.put("truncated", false);
        return answer;
    }

    /** A query or script that failed: 400, with the database's or the script's own words. */
    private static ResponseEntity<Map<String, Object>> failed(Exception e) {
        return ErrorAnswer.of(HttpStatus.BAD_REQUEST, e.getMessage() != null ? e.getMessage() : e.toString());
    }
}
