package com.flowkraft.exploredata;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.flowkraft.common.ApiAreas;
import com.flowkraft.common.ErrorAnswer;
import com.flowkraft.exploredata.export.CanvasExportException;
import com.flowkraft.exploredata.export.CanvasExportService;
import com.flowkraft.iam.limits.LimitsService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.lang.Nullable;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.Objects;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;

/**
 * REST controller for the Explore Data canvas feature.
 *
 * <p>Canvas CRUD and export follow the project exception-handling philosophy:
 * controllers NEVER catch — every {@code Throwable} propagates to
 * {@link com.flowkraft.common.GlobalExceptionHandler}.
 *
 * <p>Ad-hoc execute/schema endpoints deliberately catch and return
 * {@code {error: "..."}} with HTTP 200 — exploration errors are expected
 * and the UI renders them inline (keeps errors.log clean).
 */
@RestController
@RequestMapping("/api/canvases")
@PreAuthorize("hasRole('REPORT_AUTHOR')")
@Tag(name = ApiAreas.CANVASES)
public class ExploreDataController {

    private static final Logger log = LoggerFactory.getLogger(ExploreDataController.class);

    @Autowired
    private ExploreDataService service;

    @Autowired
    private CanvasExportService exportService;

    @Autowired
    private LimitsService limitsService;

    private final ObjectMapper objectMapper = new ObjectMapper();

    // ── Canvas CRUD ───────────────────────────────────────────────────────────

    /** GET /api/canvases — list all canvases, newest-first. */
    @Operation(summary = "The canvases, newest first")
    @GetMapping
    public List<Map<String, Object>> listCanvases() throws Exception {
        return service.listCanvases();
    }

    /** POST /api/canvases — create a new canvas. */
    @Operation(summary = "Creates a canvas")
    @PostMapping
    public ResponseEntity<Map<String, Object>> createCanvas(@RequestBody CanvasRequest body)
            throws Exception {
        assertWidgetsAllowed(body.state());
        return ResponseEntity.status(201).body(service.createCanvas(body.given()));
    }

    /** GET /api/canvases/demos — the canvases the dashboard demos ship, to start one from (#36). */
    @Operation(summary = "The demo canvases to start one from")
    @GetMapping("/demos")
    public List<Map<String, Object>> listDemoCanvases() throws Exception {
        return service.listDemoCanvases();
    }

    /** POST /api/canvases/demos/{demoId} — a new canvas, a copy of that demo's (#36). */
    @Operation(summary = "Creates a canvas from a demo")
    @PostMapping("/demos/{demoId}")
    public ResponseEntity<Map<String, Object>> createCanvasFromDemo(@PathVariable String demoId)
            throws Exception {
        var demo = service.demoCanvas(demoId);
        if (demo.isEmpty())
            return ResponseEntity.notFound().build();
        assertWidgetsAllowed(demo.get().get("state"));
        return ResponseEntity.status(201).body(service.createCanvasFromDemo(demo.get()));
    }

    /** GET /api/canvases/{canvasId} — get one canvas by ID. */
    @Operation(summary = "One canvas")
    @GetMapping("/{canvasId}")
    public ResponseEntity<Map<String, Object>> getCanvas(@PathVariable String canvasId) throws Exception {
        return service.getCanvas(canvasId)
                .map(ResponseEntity::ok)
                .orElse(ResponseEntity.notFound().build());
    }

    /** PUT /api/canvases/{canvasId} — update name / description / connectionId / state. */
    @Operation(summary = "Saves a canvas: its name, description, connection and state")
    @PutMapping("/{canvasId}")
    public ResponseEntity<Map<String, Object>> updateCanvas(
            @PathVariable String canvasId, @RequestBody CanvasRequest body) throws Exception {
        assertWidgetsAllowed(body.state());
        return service.updateCanvas(canvasId, body.given())
                .map(ResponseEntity::ok)
                .orElse(ResponseEntity.notFound().build());
    }

    /**
     * DELETE /api/canvases/{canvasId} — delete a canvas, and with it the dashboard it published.
     *
     * <p>{@code keepPublished=true} leaves that dashboard and its share links answering: the
     * delete dialog offers it, and says either way what goes (D2).
     */
    @Operation(summary = "Deletes a canvas and the dashboard it published")
    @DeleteMapping("/{canvasId}")
    public ResponseEntity<Map<String, Object>> deleteCanvas(@PathVariable String canvasId,
            @Parameter(description = "true leaves the published dashboard and its share links answering")
            @RequestParam(name = "keepPublished", defaultValue = "false") boolean keepPublished)
            throws Exception {
        service.deleteCanvas(canvasId, keepPublished);
        return ResponseEntity.ok(Map.of("ok", true));
    }

    /**
     * DELETE /api/canvases/{canvasId}/export — unpublish: the dashboard goes, the canvas stays.
     *
     * <p>The mirror of {@code POST /{canvasId}/export}, under the same path for the same reason: what it
     * takes away is what that call made. The answer says what went, so the Canvas can tell the
     * person exactly that.
     */
    @Operation(summary = "Unpublishes the canvas's dashboard; the canvas stays")
    @DeleteMapping("/{canvasId}/export")
    public ResponseEntity<Map<String, Object>> unpublishCanvas(@PathVariable String canvasId) throws Exception {
        return ResponseEntity.ok(service.unpublish(canvasId));
    }

    /**
     * A script-mode widget is Groovy that the server runs, both in the canvas and in the dashboard
     * it is exported to, so for an author who may not run scripts, saving one is running one.
     */
    private void assertWidgetsAllowed(@Nullable Object state) {
        if (ScriptModeWidgets.presentIn(state, objectMapper))
            limitsService.assertScriptsAllowed("save a canvas widget that runs a script");
    }

    // ── Export ────────────────────────────────────────────────────────────────

    /**
     * POST /api/canvases/{canvasId}/export — export the canvas to a DataPallas
     * dashboard report.  No request body required: all canvas data (name,
     * connectionId, widgets, parametersConfig) is read from SQLite. The dashboard
     * slug is derived server-side from {@code exportedReportCode} (re-export)
     * or by slugifying the canvas name (first export).
     */
    @Operation(summary = "Publishes the canvas as a dashboard")
    @PostMapping("/{canvasId}/export")
    public ResponseEntity<Map<String, Object>> exportCanvas(@PathVariable String canvasId) throws Exception {
        return ResponseEntity.ok(exportService.export(canvasId));
    }

    /** The canvas has something to put right first: what is wrong, and the widget to open for it. Nobody's failure, so no 500 and no stack. */
    @ExceptionHandler(CanvasExportException.class)
    public ResponseEntity<Map<String, Object>> handleNotPublished(CanvasExportException refused) {
        log.info("Canvas not published: {}", refused.getMessage());
        ResponseEntity<Map<String, Object>> answer = ErrorAnswer.of(HttpStatus.UNPROCESSABLE_ENTITY, refused.getMessage());
        Map<String, Object> said = Objects.requireNonNull(answer.getBody());
        said.put("widgetId", refused.widgetId);
        said.put("at", refused.at);
        return answer;
    }

}
