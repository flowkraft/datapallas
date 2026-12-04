package com.flowkraft.analytics.controllers;

import com.flowkraft.common.ApiAreas;
import com.flowkraft.common.AppPaths;
import com.flowkraft.embed.LockedParams;
import com.flowkraft.embed.UserVariables;
import com.flowkraft.iam.dashboards.DashboardAccess;
import com.flowkraft.iam.limits.ReportAccess;
import com.flowkraft.iam.limits.LimitsService;
import com.flowkraft.analytics.services.ClickHouseAnalyticsService;
import com.flowkraft.analytics.services.DuckDBAnalyticsService;
import com.flowkraft.reporting.services.ReportingService;
import com.flowkraft.analytics.engine.dto.PivotRequest;
import com.flowkraft.analytics.engine.dto.PivotResponse;
import com.flowkraft.analytics.engine.duckdb.DuckDBFileHandler;
import com.flowkraft.analytics.engine.duckdb.DuckDBPivotProcessor;
import com.flowkraft.analytics.engine.clickhouse.ClickHousePivotProcessor;
import com.flowkraft.queries.ConnectionFactory;
import com.sourcekraft.documentburster.common.db.DatabaseConnectionManager;
import com.sourcekraft.documentburster.common.settings.model.ServerDatabaseSettings;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import jakarta.servlet.http.HttpServletRequest;

import java.nio.file.Paths;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

/**
 * The analytics engines' endpoints: the server-side pivot (DuckDB or ClickHouse) of a report, a
 * viewer's read ({@code POST /api/reports/{reportId}/pivot}), and the author's queries the engines
 * answer: a pivot of a table, the pivot's aggregators, and querying a file ({@code /api/queries/...}).
 * Each author endpoint answers to {@code REPORT_AUTHOR}; the report's pivot to whoever may read the
 * report, as its data does.
 * 
 * Engine routing:
 * - engine="duckdb": Uses DuckDB for OLAP processing
 * - engine="clickhouse": Uses ClickHouse for OLAP processing
 * - engine not specified: Auto-detects from connection database type
 *   - duckdb connection → duckdb engine
 *   - clickhouse connection → clickhouse engine
 *   - other connections → browser (client-side processing)
 */
@RestController
@RequestMapping("/api")
public class AnalyticsController {

    private static final Logger log = LoggerFactory.getLogger(AnalyticsController.class);

    @Autowired
    private DashboardAccess dashboardAccess;

    @Autowired
    private ReportAccess reportAccess;

    @Autowired
    private LimitsService limitsService;

    @Autowired
    private ReportingService reportingService;

    /** Who is asking, in the form a report's script compares against (row 0 of the precedence table). */
    @Autowired
    private UserVariables userVariables;


    /**
     * Resolve connectionId and tableName from a reportCode by reading reporting.xml.
     * Populates the PivotRequest with the resolved values.
     *
     * @param request The pivot request with reportCode set
     * @throws RuntimeException if reporting.xml not found or invalid
     */
    private void resolveConnectionFromReportCode(PivotRequest request, DatabaseConnectionManager cm) throws Exception {
        String reportCode = request.getReportId();

        // Find the report directory (same logic as ReportingService)
        java.nio.file.Path reportsDir = java.nio.file.Paths.get(AppPaths.PORTABLE_EXECUTABLE_DIR_PATH, "config", "reports", reportCode);
        java.nio.file.Path samplesDir = java.nio.file.Paths.get(AppPaths.PORTABLE_EXECUTABLE_DIR_PATH, "config", "samples", reportCode);
        java.nio.file.Path frendSamplesDir = java.nio.file.Paths.get(AppPaths.PORTABLE_EXECUTABLE_DIR_PATH, "config", "samples", "_frend", reportCode);

        java.nio.file.Path reportDir = null;
        if (java.nio.file.Files.exists(reportsDir)) {
            reportDir = reportsDir;
        } else if (java.nio.file.Files.exists(samplesDir)) {
            reportDir = samplesDir;
        } else if (java.nio.file.Files.exists(frendSamplesDir)) {
            reportDir = frendSamplesDir;
        } else {
            throw new RuntimeException("Report not found: " + reportCode);
        }

        // Read reporting.xml using JAXB (same as Settings.java)
        java.nio.file.Path reportingXml = reportDir.resolve("reporting.xml");
        if (!java.nio.file.Files.exists(reportingXml)) {
            throw new RuntimeException("reporting.xml not found for report: " + reportCode);
        }

        // Use JAXB to properly parse the XML (same pattern as Settings.java)
        jakarta.xml.bind.JAXBContext jaxbContext = jakarta.xml.bind.JAXBContext.newInstance(
            com.sourcekraft.documentburster.common.settings.model.ReportingSettings.class
        );
        jakarta.xml.bind.Unmarshaller unmarshaller = jaxbContext.createUnmarshaller();

        com.sourcekraft.documentburster.common.settings.model.ReportingSettings reportingSettings;
        try (java.io.FileInputStream fis = new java.io.FileInputStream(reportingXml.toFile())) {
            reportingSettings = (com.sourcekraft.documentburster.common.settings.model.ReportingSettings) unmarshaller.unmarshal(fis);
        }

        if (reportingSettings == null || reportingSettings.report == null || reportingSettings.report.datasource == null) {
            throw new RuntimeException("Invalid reporting.xml structure for report: " + reportCode);
        }

        com.sourcekraft.documentburster.common.settings.model.ReportSettings.DataSource ds = reportingSettings.report.datasource;
        String dsType = ds.type;
        log.debug("resolveConnectionFromReportCode - datasource type: {}", dsType);

        String connectionId = null;

        // Extract connection code from the appropriate section
        if ("ds.sqlquery".equals(dsType) && ds.sqloptions != null) {
            connectionId = ds.sqloptions.conncode;
        } else if (("ds.scriptfile".equals(dsType) || "ds.dashboard".equals(dsType)) && ds.scriptoptions != null) {
            connectionId = ds.scriptoptions.conncode;
        }

        log.debug("resolveConnectionFromReportCode - extracted connectionId: {}", connectionId);

        if (connectionId == null || connectionId.isEmpty()) {
            throw new RuntimeException("No connection code found in reporting.xml for report: " + reportCode);
        }

        // Load optional tableName from pivot DSL — let parse errors propagate (malformed DSL = bug to fix)
        String tableName = null;
        java.nio.file.Path pivotConfigPath = reportDir.resolve(reportCode + "-pivot-config.groovy");
        if (java.nio.file.Files.exists(pivotConfigPath)) {
            String pivotDsl = java.nio.file.Files.readString(pivotConfigPath);
            com.flowkraft.reporting.dsl.pivottable.PivotTableOptions pivotOpts =
                com.flowkraft.reporting.dsl.pivottable.PivotTableOptionsParser.parseGroovyPivotTableDslCode(pivotDsl);
            tableName = pivotOpts.getTableName();
            if (tableName != null && !tableName.isEmpty()) {
                log.info("Using explicit tableName from pivot DSL: '{}'", tableName);
            }
        }

        // If no explicit tableName, use auto-plumbing sentinel
        if (tableName == null || tableName.isEmpty()) {
            tableName = "__SCRIPT_DATA__";
            log.info("No explicit tableName in pivot DSL - will auto-plumb script data for report '{}'", reportCode);
        }

        // Populate the request
        request.setConnectionId(connectionId);
        request.setTableName(tableName);

        // Smart auto-substitution: if client explicitly requests DuckDB but report has non-DuckDB connection,
        // auto-configure virtual DuckDB connection (only if not already DuckDB)
        String clientEngine = request.getEngine();
        if ("duckdb".equalsIgnoreCase(clientEngine)) {
            String detectedEngine = detectEngineFromConnection(connectionId, cm);
            if (!"duckdb".equalsIgnoreCase(detectedEngine)) {
                log.info("Client requested DuckDB engine but report uses '{}' connection - auto-configuring virtual DuckDB",
                        connectionId);
                request.setConnectionId("rbt-sample-northwind-duckdb-4f2");
            }
        }

        log.info("Resolved reportCode '{}' to connectionId='{}', tableName='{}'",
                reportCode, connectionId, tableName);
    }

    /**
     * Auto-detect the appropriate OLAP engine from the database connection type.
     *
     * @param connectionId The connection to look up
     * @return The detected engine: "duckdb", "clickhouse", or "browser"
     */
    private String detectEngineFromConnection(String connectionId, DatabaseConnectionManager cm) throws Exception {
        ServerDatabaseSettings dbSettings = cm.getServerDatabaseSettings(connectionId);
        String dbType = dbSettings.type != null ? dbSettings.type.toLowerCase() : "";

        switch (dbType) {
            case "duckdb":
                log.debug("Auto-detected engine 'duckdb' from connection type '{}'", dbType);
                return "duckdb";
            case "clickhouse":
                log.debug("Auto-detected engine 'clickhouse' from connection type '{}'", dbType);
                return "clickhouse";
            default:
                log.debug("Connection type '{}' is not an OLAP database, falling back to 'browser' engine", dbType);
                return "browser";
        }
    }

    /**
     * The server-side pivot of a report: {@code POST /api/reports/{reportId}/pivot}, the report's
     * configured source aggregated by its engine. Pivoting a report is reading it, so it answers to
     * whoever may read the report, like its config and data, and to an embed token for it.
     *
     * Request body example:
     * {
     *   "rows": ["country", "city"],
     *   "cols": ["product_category"],
     *   "vals": ["revenue"],
     *   "aggregatorName": "Sum",
     *   "valueFilter": { "year": { "2022": true } },
     *   "params": { "region": "EU" }
     * }
     *
     * {@code valueFilter} is the browser engine's: each attribute's values left out ({@code true}),
     * so a pivot gives the same rows whichever engine runs it. {@code params} are the filters the
     * reader set, which a report of script data runs its script with.
     */
    @Operation(summary = "The pivot of a report's rows, aggregated on the server")
    @Tag(name = ApiAreas.REPORT_DATA)
    @PostMapping("/reports/{reportId}/pivot")
    public ResponseEntity<?> pivotOfReport(@PathVariable String reportId, @RequestBody PivotRequest request,
            HttpServletRequest httpRequest) throws Exception {
        request.setReportId(reportId);
        return pivot(request, httpRequest);
    }

    /**
     * The server-side pivot of a table, the author's: {@code POST /api/queries/pivot} with
     * {@code connectionId} and {@code tableName} (and {@code engine}, or the connection's).
     */
    @Operation(summary = "The pivot of a table on a connection, aggregated on the server")
    @Tag(name = ApiAreas.QUERIES)
    @PostMapping("/queries/pivot")
    @PreAuthorize("hasRole('REPORT_AUTHOR')")
    public ResponseEntity<?> pivotOfTable(@RequestBody PivotRequest request, HttpServletRequest httpRequest)
            throws Exception {
        if (request.getReportId() != null && !request.getReportId().isBlank())
            return ResponseEntity.badRequest().body(createErrorResponse(
                    "A report is pivoted by POST /api/reports/{reportId}/pivot"));
        return pivot(request, httpRequest);
    }

    private ResponseEntity<?> pivot(PivotRequest request, HttpServletRequest httpRequest) throws Exception {

        // A server-side pivot reads the report's source table and aggregates it; it never goes through
        // the report's query, so the report parameters — and therefore the locks — play no part in what
        // it returns. Running it for a locked view would hand back every row the lock exists to hide, so
        // there is nothing to narrow here and nothing to do but refuse. The browser pivot, which reads
        // /data, is locked where the data is.
        if (!LockedParams.of(httpRequest).isEmpty())
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(createErrorResponse("This shared view does not support server-side pivoting"));

        // Pivoting a report is reading it, so a dashboard viewer may only pivot a dashboard their
        // groups grant. Pivoting a table by name is report-author work and never reaches this with a
        // viewer's session, so a request without a report is left to the annotation above.
        if (request.getReportId() != null && !request.getReportId().isBlank()) {
            dashboardAccess.check(request.getReportId(), httpRequest);
            // A server-side pivot of a report is a way of reading that report's data, so it answers
            // to layer 1 like /data does. Inside the braces with the check above, and not beside it:
            // without them this ran for a pivot named by table too, which asks layer 1 about a report
            // id that is not there — and a limited author, whose report the check cannot read because
            // there is no report, was refused their own pivot.
            reportAccess.assertReportReadable(request.getReportId(), httpRequest);
            // A pivot of script data runs the report's script, so it runs it as /data does: with the
            // reader's filters, and with what the session says about every dp_ name written over them,
            // last, so a reader asking for ?dp_user_id=boss still gets their own rows.
            request.getParams().putAll(userVariables.of(httpRequest));
        }

        // A pivot named by table reads that table out of the connection the caller chose, so it
        // is that caller's own query and the connection limit applies to it. A pivot named by
        // report is a report somebody already authored: opening and running one stays allowed
        // for a limited author, here as everywhere else. Refused before anything is opened, as
        // the other analytics endpoints refuse.
        if (request.getReportId() == null || request.getReportId().isBlank())
            limitsService.assertConnectionAllowed(request.getConnectionId());

        try (DatabaseConnectionManager cm = ConnectionFactory.newConnectionManager()) {
            DuckDBAnalyticsService duckDBService = new DuckDBAnalyticsService(cm);
            ClickHouseAnalyticsService clickHouseService = new ClickHouseAnalyticsService(cm);

            if (request.getReportId() != null && !request.getReportId().isEmpty()) {
                log.info("Received pivot request for reportCode: {}", request.getReportId());
                resolveConnectionFromReportCode(request, cm);
                // The report's script reads these values: a required filter the request left empty is its
                // default, and a relative date - a link's or a default's - is a day.
                request.setParams(reportingService.withRequiredValues(request.getReportId(), request.getParams()));
                request.setParams(reportingService.withRelativeDays(request.getParams(), request.getConnectionId()));
            } else {
                log.info("Received pivot request for table: {}, engine: {}",
                        request.getTableName(), request.getEngine());
            }

            if (request.getConnectionId() == null || request.getConnectionId().isEmpty()) {
                return ResponseEntity.badRequest()
                        .body(createErrorResponse("connectionId is required"));
            }
            if (request.getTableName() == null || request.getTableName().isEmpty()) {
                return ResponseEntity.badRequest()
                        .body(createErrorResponse("tableName is required"));
            }

            String engine;
            if (request.getEngine() != null && !request.getEngine().isEmpty()) {
                engine = request.getEngine().toLowerCase();
                log.debug("Using explicitly provided engine: {}", engine);
            } else {
                engine = detectEngineFromConnection(request.getConnectionId(), cm);
                log.info("Auto-detected engine '{}' from connection '{}'", engine, request.getConnectionId());
            }

            if ("browser".equals(engine)) {
                log.debug("Engine is 'browser', returning indication for client-side processing");
                Map<String, Object> browserResponse = new HashMap<>();
                browserResponse.put("engine", "browser");
                browserResponse.put("message", "Connection type requires client-side (browser) pivot processing");
                return ResponseEntity.ok(browserResponse);
            }

            PivotResponse response;
            switch (engine) {
                case "clickhouse":
                    log.debug("Routing to ClickHouse analytics service");
                    response = clickHouseService.executePivot(request);
                    break;
                case "duckdb":
                default:
                    log.debug("Routing to DuckDB analytics service");
                    response = duckDBService.executePivot(request);
                    break;
            }

            // The service may already have populated availableColumns (e.g. the DuckDB script-data
            // path, whose scratch table lives only in a throwaway in-memory connection). Only query
            // them separately when it hasn't — that requires a real, persistent table to read from.
            if (response.getMetadata().getAvailableColumns() == null
                    || response.getMetadata().getAvailableColumns().isEmpty()) {
                java.util.List<String> availableColumns = "clickhouse".equals(engine)
                        ? clickHouseService.getTableColumns(request.getConnectionId(), request.getTableName())
                        : duckDBService.getTableColumns(request.getConnectionId(), request.getTableName());
                if (availableColumns != null) {
                    response.getMetadata().setAvailableColumns(availableColumns);
                }
            }

            return ResponseEntity.ok(response);
        }
    }

    /**
     * The pivot's aggregators on an engine, next to the author's pivot of a table.
     *
     * GET /api/queries/pivot/aggregators
     * GET /api/queries/pivot/aggregators?engine=clickhouse
     *
     * @param engine Optional engine parameter (duckdb or clickhouse)
     * @return List of aggregator names
     */
    @Operation(summary = "The pivot's aggregators on an engine")
    @Tag(name = ApiAreas.QUERIES)
    @GetMapping("/queries/pivot/aggregators")
    @PreAuthorize("hasRole('REPORT_AUTHOR')")
    public ResponseEntity<List<String>> getSupportedAggregators(
            @RequestParam(defaultValue = "duckdb") String engine) {
        List<String> aggregators;
        if ("clickhouse".equalsIgnoreCase(engine)) {
            aggregators = new ClickHousePivotProcessor().getSupportedAggregators();
        } else {
            aggregators = new DuckDBPivotProcessor().getSupportedAggregators();
        }
        return ResponseEntity.ok(aggregators);
    }

    /** The aggregators' display names: GET /api/queries/pivot/aggregators/display-names. */
    @Operation(summary = "The display names of the pivot's aggregators")
    @Tag(name = ApiAreas.QUERIES)
    @GetMapping("/queries/pivot/aggregators/display-names")
    @PreAuthorize("hasRole('REPORT_AUTHOR')")
    public ResponseEntity<Map<String, String>> getAggregatorDisplayNames() {
        return ResponseEntity.ok(DuckDBAnalyticsService.getAggregatorDisplayNames());
    }

    /**
     * Query a file directly (CSV, Parquet, JSON).
     *
     * POST /api/queries/query-file
     *
     * Request body example:
     * {
     *   "connectionId": "my-connection",
     *   "filePath": "/path/to/data.csv",
     *   "format": "CSV",
     *   "query": "SELECT * FROM data WHERE amount > 100",
     *   "options": {
     *     "delimiter": ",",
     *     "header": "true"
     *   }
     * }
     *
     * @param request The file query configuration
     * @return Query results
     */
    @Operation(summary = "Runs SQL on a CSV, Parquet or JSON file")
    @Tag(name = ApiAreas.QUERIES)
    @PostMapping("/queries/query-file")
    @PreAuthorize("hasRole('REPORT_AUTHOR')")
    public ResponseEntity<?> queryFile(@RequestBody Map<String, Object> request) throws Exception {
        log.info("Received file query request");

        String connectionId = (String) request.get("connectionId");
        String filePath = (String) request.get("filePath");
        String format = (String) request.get("format");
        String query = (String) request.get("query");

        if (connectionId == null || connectionId.isEmpty()) {
            return ResponseEntity.badRequest()
                    .body(createErrorResponse("connectionId is required"));
        }
        // The connection supplies the DuckDB session the file is read through, so reading a
        // file here is reading it through that connection, limit and all.
        limitsService.assertConnectionAllowed(connectionId);
        if (filePath == null || filePath.isEmpty()) {
            return ResponseEntity.badRequest()
                    .body(createErrorResponse("filePath is required"));
        }
        if (query == null || query.isEmpty()) {
            return ResponseEntity.badRequest()
                    .body(createErrorResponse("query is required"));
        }

        // Detect format if not provided
        DuckDBFileHandler.FileFormat fileFormat;
        if (format == null || format.isEmpty()) {
            fileFormat = DuckDBFileHandler.detectFormat(filePath);
            if (fileFormat == null) {
                return ResponseEntity.badRequest()
                        .body(createErrorResponse("Could not detect file format. Please specify format (CSV, PARQUET, or JSON)"));
            }
        } else {
            fileFormat = DuckDBFileHandler.FileFormat.valueOf(format.toUpperCase());
        }

        // Get options if provided
        @SuppressWarnings("unchecked")
        Map<String, String> options = (Map<String, String>) request.getOrDefault("options", new HashMap<>());

        DuckDBFileHandler.FileQueryConfig config = new DuckDBFileHandler.FileQueryConfig(filePath, fileFormat, options);
        try (DatabaseConnectionManager cm = ConnectionFactory.newConnectionManager()) {
            List<Map<String, Object>> results = new DuckDBAnalyticsService(cm).queryFile(connectionId, config, query);
            Map<String, Object> response = new HashMap<>();
            response.put("data", results);
            response.put("totalRows", results.size());
            response.put("filePath", filePath);
            response.put("format", fileFormat.name());
            return ResponseEntity.ok(response);
        }
    }

    /**
     * Get schema information from a file.
     *
     * POST /api/queries/file-schema
     *
     * Request body example:
     * {
     *   "connectionId": "my-connection",
     *   "filePath": "/path/to/data.csv",
     *   "format": "CSV"
     * }
     *
     * @param request The file schema request
     * @return File schema
     */
    @Operation(summary = "The columns of a CSV, Parquet or JSON file")
    @Tag(name = ApiAreas.QUERIES)
    @PostMapping("/queries/file-schema")
    @PreAuthorize("hasRole('REPORT_AUTHOR')")
    public ResponseEntity<?> getFileSchema(@RequestBody Map<String, Object> request) throws Exception {
        log.info("Received file schema request");

        String connectionId = (String) request.get("connectionId");
        String filePath = (String) request.get("filePath");
        String format = (String) request.get("format");

        if (connectionId == null || connectionId.isEmpty()) {
            return ResponseEntity.badRequest()
                    .body(createErrorResponse("connectionId is required"));
        }
        // The connection supplies the DuckDB session the file is read through, so reading a
        // file here is reading it through that connection, limit and all.
        limitsService.assertConnectionAllowed(connectionId);
        if (filePath == null || filePath.isEmpty()) {
            return ResponseEntity.badRequest()
                    .body(createErrorResponse("filePath is required"));
        }

        // Detect format if not provided
        DuckDBFileHandler.FileFormat fileFormat;
        if (format == null || format.isEmpty()) {
            fileFormat = DuckDBFileHandler.detectFormat(filePath);
            if (fileFormat == null) {
                return ResponseEntity.badRequest()
                        .body(createErrorResponse("Could not detect file format"));
            }
        } else {
            fileFormat = DuckDBFileHandler.FileFormat.valueOf(format.toUpperCase());
        }

        DuckDBFileHandler.FileQueryConfig config = new DuckDBFileHandler.FileQueryConfig(filePath, fileFormat);
        try (DatabaseConnectionManager cm = ConnectionFactory.newConnectionManager()) {
            List<Map<String, String>> schema = new DuckDBAnalyticsService(cm).getFileSchema(connectionId, config);
            Map<String, Object> response = new HashMap<>();
            response.put("schema", schema);
            response.put("filePath", filePath);
            response.put("format", fileFormat.name());
            return ResponseEntity.ok(response);
        }
    }

    /**
     * Get sample data from a file.
     *
     * POST /api/queries/file-sample
     *
     * Request body example:
     * {
     *   "connectionId": "my-connection",
     *   "filePath": "/path/to/data.csv",
     *   "format": "CSV",
     *   "limit": 10
     * }
     *
     * @param request The file sample request
     * @return Sample data
     */
    @Operation(summary = "The first rows of a CSV, Parquet or JSON file")
    @Tag(name = ApiAreas.QUERIES)
    @PostMapping("/queries/file-sample")
    @PreAuthorize("hasRole('REPORT_AUTHOR')")
    public ResponseEntity<?> getFileSample(@RequestBody Map<String, Object> request) throws Exception {
        log.info("Received file sample request");

        String connectionId = (String) request.get("connectionId");
        String filePath = (String) request.get("filePath");
        String format = (String) request.get("format");
        Integer limit = request.containsKey("limit") ? (Integer) request.get("limit") : 10;

        if (connectionId == null || connectionId.isEmpty()) {
            return ResponseEntity.badRequest()
                    .body(createErrorResponse("connectionId is required"));
        }
        // The connection supplies the DuckDB session the file is read through, so reading a
        // file here is reading it through that connection, limit and all.
        limitsService.assertConnectionAllowed(connectionId);
        if (filePath == null || filePath.isEmpty()) {
            return ResponseEntity.badRequest()
                    .body(createErrorResponse("filePath is required"));
        }

        // Detect format if not provided
        DuckDBFileHandler.FileFormat fileFormat;
        if (format == null || format.isEmpty()) {
            fileFormat = DuckDBFileHandler.detectFormat(filePath);
            if (fileFormat == null) {
                return ResponseEntity.badRequest()
                        .body(createErrorResponse("Could not detect file format"));
            }
        } else {
            fileFormat = DuckDBFileHandler.FileFormat.valueOf(format.toUpperCase());
        }

        DuckDBFileHandler.FileQueryConfig config = new DuckDBFileHandler.FileQueryConfig(filePath, fileFormat);
        try (DatabaseConnectionManager cm = ConnectionFactory.newConnectionManager()) {
            List<Map<String, Object>> sample = new DuckDBAnalyticsService(cm).getFileSample(connectionId, config, limit);
            Map<String, Object> response = new HashMap<>();
            response.put("data", sample);
            response.put("totalRows", sample.size());
            response.put("filePath", filePath);
            response.put("format", fileFormat.name());
            return ResponseEntity.ok(response);
        }
    }

    private boolean hasCause(Throwable e, String className) {
        Throwable t = e;
        while (t != null) {
            if (t.getClass().getName().equals(className)) return true;
            t = t.getCause();
        }
        return false;
    }

    private Map<String, Object> createErrorResponse(String message) {
        Map<String, Object> error = new HashMap<>();
        error.put("error", message);
        error.put("timestamp", System.currentTimeMillis());
        return error;
    }
}
