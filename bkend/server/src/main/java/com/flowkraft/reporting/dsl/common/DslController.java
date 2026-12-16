package com.flowkraft.reporting.dsl.common;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.codehaus.groovy.control.CompilerConfiguration;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.flowkraft.common.ApiAreas;
import com.flowkraft.iam.limits.LimitsSandbox;
import com.flowkraft.iam.limits.LimitsService;
import com.flowkraft.reporting.services.ReportingService;

import com.flowkraft.reporting.dsl.chart.ChartOptionsScript;
import com.flowkraft.reporting.dsl.cube.CubeOptionsScript;
import com.flowkraft.reporting.dsl.slicer.SlicerOptionsScript;
import com.flowkraft.reporting.dsl.pivottable.PivotTableOptionsScript;
import com.flowkraft.reporting.dsl.tabulator.TabulatorOptionsScript;
import com.sourcekraft.documentburster.common.reportparameters.ReportParameter;
import com.sourcekraft.documentburster.common.reportparameters.ReportParametersHelper;

import groovy.lang.Binding;
import groovy.lang.GroovyShell;
import groovy.lang.Script;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;

/**
 * <h2>DslController — single bidirectional DSL round-trip endpoint.</h2>
 *
 * <p>See {@link DSLPrinciplesReadme#iAmImportantReadme()} for full DSL
 * architecture principles + GOOD/BAD examples (single canonical syntax, DRY,
 * round-trip contract). Static init below compile-pins this class to that
 * readme.
 *
 * <p>Bidirectional DSL round-trip endpoints for data-canvas widgets.
 *
 *   POST /api/dsl/{type}/parse       body: { dslCode }            → { options }
 *   POST /api/dsl/{type}/serialize   body: { options }            → { dslCode }
 *
 * {type} ∈ {chart, tabulator, pivot, slicer, cube, reportparameters}
 *
 * Parse bypasses the typed DTOs and returns the raw {@code script.getOptions()}
 * Map directly. This matches the pattern in ReportingService and avoids three
 * classes of Jackson issues:
 *   - Tabulator DTO round-trip through Jackson can snag internal Groovy refs.
 *   - Chart fields in the DTO don't round-trip to/from nested DSL blocks.
 *   - Cube DTO uses camelCase while the DSL uses snake_case keywords.
 * The raw map always carries the correct DSL-key-shaped structure that the
 * emitter can re-emit unchanged.
 *
 * Serialize receives the options map back from the UI and emits Groovy DSL
 * via {@link BlockFormEmitter} with widget-specific {@link BlockFormRules}.
 * Output is canonical block form across ALL DSL types (chart, tabulator, pivot,
 * slicer, cube, reportparameters) — single quotes, command-chain syntax,
 * builder blocks for list-of-maps where applicable. The parsers already
 * capture unknown keys via methodMissing (chart/tabulator/cube) and the strict
 * schemas (slicer/pivot) expose every accepted key via the UI, so the options
 * alone are enough to emit the text again.
 */
@RestController
@RequestMapping(value = "/api/dsl", produces = MediaType.APPLICATION_JSON_VALUE)
@PreAuthorize("hasRole('REPORT_AUTHOR')")
@Tag(name = ApiAreas.DSL)
public class DslController {

    /** The widgets whose options have a DSL. */
    private static final String WIDGET_TYPE = "slicer, chart, tabulator, pivot or cube";

    static { DSLPrinciplesReadme.iAmImportantReadme(); }

    private static final Logger log = LoggerFactory.getLogger(DslController.class);

    @Autowired
    private ReportingService reportingService;

    @Autowired
    private LimitsSandbox limitsSandbox;

    @Autowired
    private LimitsService limitsService;

    /**
     * Parses a widget DSL — which means compiling and RUNNING the supplied Groovy. A script base class
     * constrains nothing, so "parse" here is indistinguishable from arbitrary code execution and is
     * gated as an authoring capability, exactly like {@code /api/queries/run-script}.
     */
    @PreAuthorize("hasRole('REPORT_AUTHOR')")
    @Operation(summary = "Reads a widget's DSL text into its options (runs the Groovy)")
    @PostMapping(value = "/{type}/parse", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> parse(
            @Parameter(description = WIDGET_TYPE) @PathVariable String type,
            @RequestBody DslParseRequest body) {
        String dslCode = body.text();
        String connectionId = body.connectionId();

        // Before the try: a refusal is 403, not the 400 that a DSL the parser dislikes gets.
        limitsSandbox.check(dslCode);

        // Same place, same reason. A parameters DSL may carry `options: 'SELECT ...'`, and
        // resolving it runs that SELECT on this connection (ReportingService#resolveParameterSqlOptions),
        // which makes this endpoint a way to query a database — so which database the caller may
        // reach is answered here, before anything is parsed, exactly as run-sql answers it.
        // Checked in the controller and not in the resolver: the resolver also serves
        // GET /api/reports/{reportId}/config, where opening a report someone else pointed at a
        // connection stays allowed for everyone, limited or not.
        if (connectionId != null)
            limitsService.assertConnectionAllowed(connectionId);

        try {
            // reportparameters uses a dedicated parser and returns { type?, parameters: [...] }
            // (flat list) rather than the { options: {...} } envelope used by DSL widgets.
            if ("reportparameters".equals(type)) {
                ReportParametersHelper.Spec spec = dslCode.isBlank()
                        ? null
                        : ReportParametersHelper.parseGroovyParametersDsl(dslCode);
                List<ReportParameter> params = spec == null ? List.of() : spec.parameters;
                if (connectionId != null && !connectionId.isEmpty()) {
                    reportingService.resolveParameterSqlOptions(params, connectionId);
                }
                List<Map<String, Object>> paramMaps = params.stream()
                        .map(DslController::reportParameterToMap)
                        .toList();
                Map<String, Object> out = new LinkedHashMap<>();
                if (spec != null && spec.type != null)
                    out.put("type", spec.type);
                out.put("parameters", paramMaps);
                return ResponseEntity.ok(out);
            }

            Map<String, Object> options = parseToOptionsMap(type, dslCode);
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("options", stripEmpties(options));
            return ResponseEntity.ok(out);
        } catch (Exception e) {
            log.warn("DSL parse failed for type={} — {}", type, e.getMessage());
            Map<String, Object> err = new LinkedHashMap<>();
            err.put("error", e.getMessage());
            return ResponseEntity.badRequest().body(err);
        }
    }

    @Operation(summary = "Writes a widget's options as DSL text")
    @PostMapping(value = "/{type}/serialize", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> serialize(
            @Parameter(description = WIDGET_TYPE) @PathVariable String type,
            @RequestBody DslSerializeRequest body) {
        try {
            Map<String, Object> options = body.options();
            if (options == null) {
                Map<String, Object> err = new LinkedHashMap<>();
                err.put("error", "Request body must include an 'options' object.");
                return ResponseEntity.badRequest().body(err);
            }
            String rootKeyword = rootKeywordFor(type);
            // Single canonical block-form output for ALL DSL types (chart, tabulator,
            // pivot, slicer, cube, reportparameters): command-chain syntax for
            // scalars, builder blocks for list-of-maps where applicable, single-quoted
            // strings, 2-space indent. Per-type plural-key rules in BlockFormRules.
            String dslCode = BlockFormEmitter.emit(
                rootKeyword,
                options,
                BlockFormRules.forType(type));
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("dslCode", dslCode);
            return ResponseEntity.ok(out);
        } catch (Exception e) {
            log.warn("DSL serialize failed for type={} — {}", type, e.getMessage());
            Map<String, Object> err = new LinkedHashMap<>();
            err.put("error", e.getMessage());
            return ResponseEntity.badRequest().body(err);
        }
    }

    /**
     * Parse DSL and return the raw options map straight from the Groovy script.
     * Bypasses the typed DTOs (no Jackson convertValue), so the returned keys
     * match the DSL keywords exactly — which is what the emitter expects.
     */
    private Map<String, Object> parseToOptionsMap(String type, String dslCode) throws Exception {
        if (dslCode == null || dslCode.trim().isEmpty()) {
            return new LinkedHashMap<>();
        }
        Class<? extends Script> base = scriptBaseFor(type);

        CompilerConfiguration config = new CompilerConfiguration();
        config.setScriptBaseClass(base.getName());

        // Use the base class's classloader as parent — avoids Spring DevTools
        // ClassCastException with RestartClassLoader (see TabulatorOptionsParser
        // comment for the full rationale).
        GroovyShell shell = new GroovyShell(base.getClassLoader(), new Binding(), config);
        Script script = shell.parse(dslCode);
        script.run();

        return invokeGetOptions(script);
    }

    private static Class<? extends Script> scriptBaseFor(String type) {
        return switch (type) {
            case "slicer" -> SlicerOptionsScript.class;
            case "chart"      -> ChartOptionsScript.class;
            case "tabulator"  -> TabulatorOptionsScript.class;
            case "pivot"      -> PivotTableOptionsScript.class;
            case "cube"       -> CubeOptionsScript.class;
            default -> throw new IllegalArgumentException("Unknown DSL type: " + type);
        };
    }

    private static String rootKeywordFor(String type) {
        return switch (type) {
            case "slicer"        -> "slicer";
            case "chart"             -> "chart";
            case "tabulator"         -> "tabulator";
            case "pivot"             -> "pivotTable";
            case "cube"              -> "cube";
            case "reportparameters"  -> "reportParameters";
            default -> throw new IllegalArgumentException("Unknown DSL type: " + type);
        };
    }

    /**
     * Calls the script's {@code getOptions()} method reflectively. Every DSL
     * base class we support defines it with the same signature returning the
     * unnamed-block options map.
     */
    @SuppressWarnings("unchecked")
    private static Map<String, Object> invokeGetOptions(Script script) throws Exception {
        Object res = script.getClass().getMethod("getOptions").invoke(script);
        return res instanceof Map ? (Map<String, Object>) res : new LinkedHashMap<>();
    }

    /**
     * A {@link ReportParameter} as a plain map with the keys the DSL writes, in its order (id, type,
     * label, description, defaultValue, required, min, max, maxLength, pattern, control, format,
     * choices, searchable); keys with no value are left out.
     */
    private static Map<String, Object> reportParameterToMap(ReportParameter rp) {
        Map<String, Object> m = new LinkedHashMap<>();
        putIfSet(m, "id", rp.id);
        putIfSet(m, "type", rp.type);
        putIfSet(m, "label", rp.label);
        putIfSet(m, "description", rp.description);
        putIfSet(m, "defaultValue", rp.defaultValue);
        putIfSet(m, "required", rp.required);
        putIfSet(m, "min", rp.min);
        putIfSet(m, "max", rp.max);
        putIfSet(m, "maxLength", rp.maxLength);
        putIfSet(m, "pattern", rp.pattern);
        putIfSet(m, "control", rp.control);
        putIfSet(m, "format", rp.format);
        putIfSet(m, "choices", rp.choices);
        putIfSet(m, "searchable", rp.searchable);
        return m;
    }

    private static void putIfSet(Map<String, Object> m, String key, Object value) {
        if (value != null) m.put(key, value);
    }

    /** Drops null, empty maps, and empty lists — keeps the emitted DSL clean. */
    @SuppressWarnings("unchecked")
    private static Map<String, Object> stripEmpties(Map<String, Object> in) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (Map.Entry<String, Object> e : in.entrySet()) {
            Object v = e.getValue();
            if (v == null) continue;
            if (v instanceof Map<?, ?> nested) {
                Map<String, Object> cleaned = stripEmpties((Map<String, Object>) nested);
                if (!cleaned.isEmpty()) out.put(e.getKey(), cleaned);
            } else if (v instanceof java.util.Collection<?> coll) {
                if (!coll.isEmpty()) out.put(e.getKey(), v);
            } else {
                out.put(e.getKey(), v);
            }
        }
        return out;
    }
}
