package com.flowkraft.exploredata.export;

import com.flowkraft.embed.UserVariables;
import com.sourcekraft.documentburster.common.reportparameters.DateParameters;
import com.sourcekraft.documentburster.common.reportparameters.SqlParameterLines;

import com.sourcekraft.documentburster.scripting.Scripting;

import groovy.lang.GroovyShell;
import org.codehaus.groovy.control.CompilationFailedException;

import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Assembles the {@code {reportCode}-script.groovy} data script from a list of
 * canvas widgets and the filter-bar DSL.
 *
 * <p>Design goals:
 * <ul>
 *   <li>Same input → same output bytes (canonical widget ordering, TreeSet
 *       import dedup, parameters in definition order).</li>
 *   <li>Readable by a person, as if written by hand: one {@code component('id') { }}
 *       block per widget, and in it {@code ctx.reportData = query(...)} with the
 *       widget's SQL as the author wrote it, with
 *       {@code :name} where a value goes. What a filter with no value does is
 *       {@code query()}'s ({@code DataScript}): the rule the canvas asks the database
 *       with, so the dashboard and the canvas it came from ask the same question.</li>
 *   <li>Scope isolation for user Groovy — each script-mode widget's body is the
 *       closure of its component block, so every {@code def} inside is block-local.</li>
 *   <li>Import hoisting — {@code import} lines are regex-extracted from user
 *       Groovy bodies, deduplicated via {@link TreeSet}, and emitted at the
 *       top of the compilation unit (the only valid location for imports in
 *       Groovy).</li>
 *   <li>Atomic safety net — the assembled text is parsed (not executed) via
 *       {@code GroovyShell.parse()} before being returned; on
 *       {@link CompilationFailedException} a line-to-widget blame map is
 *       consulted and a {@link CanvasExportException} naming the responsible
 *       widget is thrown.  Nothing is written to disk until the check
 *       passes.</li>
 * </ul>
 */
public class ScriptAssembler {

    // ── Constants ─────────────────────────────────────────────────────────────

    /** Widget types that produce rows and therefore need a script block. */
    private static final Set<String> DATA_TYPES = Set.of(
            "chart", "tabulator", "pivot", "value", "map",
            "sankey", "gauge", "trend", "progress", "detail",
            // A slicer produces rows too: the values of its field, which is what it lists for
            // the reader to pick from. Its block runs the very query the canvas ran for it
            // (`slicerValuesSql`), so the published slicer lists the values the author saw.
            "slicer"
    );

    /**
     * The prefix of a slicer's own parameter, {@code __slicer_<field>}.
     *
     * <p>LOGIC-MIRROR of {@code SLICER_PARAM_PREFIX} in
     * {@code ui-startpage/lib/explore-data/slicer-filters.ts}: the canvas writes the condition
     * {@code AND "channel" IN (${__slicer_channel})} into the widget's SQL, and the dashboard this
     * script belongs to runs that same SQL. A slicer parameter is not declared on the parameters tab -
     * it is the slicer's, not the author's - so the assembler finds it in the SQL itself.
     */
    private static final String SLICER_PARAM_PREFIX = "__slicer_";

    /** A slicer parameter as it stands in the SQL the canvas wrote. */
    private static final Pattern SLICER_TOKEN = Pattern.compile(
            "\\$\\{(" + SLICER_PARAM_PREFIX + "[A-Za-z0-9_]+)\\}");

    /**
     * The prefix of a clicked group value's parameter, {@code __drill_<column>} (#21).
     *
     * <p>LOGIC-MIRROR of {@code DRILL_PARAM_PREFIX} in
     * {@code ui-startpage/lib/explore-data/drill-rows.ts}, which writes {@code AND "channel" = ${__drill_channel}}
     * into a widget's rows query, and in {@code rb-webcomponents/src/shared/drill-through.ts}, which
     * sends the value clicked. Like a slicer's, no one declared it: the assembler finds it in the SQL.
     */
    private static final String DRILL_PARAM_PREFIX = "__drill_";

    /** A clicked group value's parameter as it stands in a rows query. */
    private static final Pattern DRILL_TOKEN = Pattern.compile(
            "\\$\\{(" + DRILL_PARAM_PREFIX + "[A-Za-z0-9_]+)\\}");

    /**
     * The component a widget's rows behind a click are served as: {@code <component id>__rows}.
     * LOGIC-MIRROR of {@code ROWS_COMPONENT_SUFFIX} in {@code drill-through.ts}.
     */
    static final String ROWS_COMPONENT_SUFFIX = "__rows";

    /** On a widget's rows block: the component id of the widget whose rows it serves. */
    private static final String ROWS_OF = "__rowsOf";

    /** Matches a full import statement on its own line. */
    private static final Pattern IMPORT_PATTERN = Pattern.compile(
            "^\\s*import\\s+[\\w.*]+(\\s+as\\s+\\w+)?\\s*(;\\s*)?$",
            Pattern.MULTILINE
    );

    /** Matches "@ line N" in Groovy compilation error messages. */
    private static final Pattern ERROR_LINE_PATTERN = Pattern.compile("@ line (\\d+)");

    // ── Public record ─────────────────────────────────────────────────────────

    /**
     * Result returned by {@link #assemble}.
     *
     * @param text           the fully assembled, compile-verified Groovy text
     * @param lineToWidgetId 1-based line number → original widget {@code id}
     *                       (used to blame-map compiler errors back to widgets)
     */
    public record AssembledScript(String text, Map<Integer, String> lineToWidgetId) {}

    // ── Public entry point ────────────────────────────────────────────────────

    /**
     * Assembles and compile-checks the dispatcher script.
     *
     * @param allWidgets   all canvas widgets (non-data widgets are ignored)
     * @param parametersList canonical Map list of dashboard parameter definitions
     *                       (from {@code parametersConfig.parameters}); may be empty
     * @return assembled script + blame map
     * @throws CanvasExportException if the assembled script fails to compile;
     *         {@link CanvasExportException#widgetId} names the responsible widget
     *         when the error line can be traced back to one
     */
    public static AssembledScript assemble(List<Map<String, Object>> allWidgets,
                                           List<Map<String, Object>> parametersList) throws CanvasExportException {

        // 1. Filter to data widgets and sort canonically: (y, x, id)
        List<Map<String, Object>> widgets = withRowsBlocks(allWidgets.stream()
                .filter(w -> DATA_TYPES.contains(str(w, "type")))
                // A widget published as the cube itself has no SQL in the dashboard at all: the
                // viewer's questions are answered live, against the cube file, through the runtime
                // endpoints. It is left out here rather than further down so that nothing of it
                // reaches the data script - no block, no parameter binding, no builtin variable.
                // Unticked cube widgets are untouched: their SQL is frozen, as before.
                .filter(w -> !LiveCubeWidgets.isLive(w))
                .sorted(Comparator.comparingInt((Map<String, Object> w) -> gridInt(w, "y"))
                        .thenComparingInt(w -> gridInt(w, "x"))
                        .thenComparing(w -> str(w, "id")))
                .toList());

        // 2. Hoist imports from script-mode widgets (dedup + sort via TreeSet)
        TreeSet<String> hoistedImports = new TreeSet<>();
        for (Map<String, Object> w : widgets) {
            if ("script".equals(dsField(w, "mode"))) {
                String body = dsField(w, "script");
                if (!body.isBlank()) extractImports(body).forEach(hoistedImports::add);
            }
        }

        // 3. Read parameter IDs straight from the canonical Map — no DSL parse needed.
        List<Map<String, Object>> declaredParams =
                parametersList == null ? List.<Map<String, Object>>of() : parametersList;
        List<String> paramNames = declaredParams.stream()
                .map(p -> {
                    Object id = p.get("id");
                    return id instanceof String s ? s : null;
                })
                .filter(s -> s != null && !s.isBlank())
                // A dp_ name is the server's, never a dashboard's. It is refused when the parameters
                // spec is saved, so one can only reach here in a hand-edited file; dropping it keeps
                // the name once in the list, and the server's value still wins: query() reads a dp_
                // name from the viewer's variables, never from params.
                .filter(name -> !UserVariables.isBuiltinName(name))
                .toList();

        // The type each parameter was declared with on the canvas ("date", "integer", …): a Date
        // parameter's day after (below) is read from it. The values themselves reach the script
        // typed (`params`, from the parameters spec the same export writes).
        Map<String, String> paramTypes = new LinkedHashMap<>();
        for (Map<String, Object> declared : declaredParams) {
            Object id = declared.get("id");
            Object type = declared.get("type");
            if (id instanceof String name && !name.isBlank() && type instanceof String t && !t.isBlank())
                paramTypes.put(name, t);
        }

        // The filters declared required. A required filter always has a value: the filter bar does
        // not apply without one, and the server fills in its declared default when a request comes
        // without it (ReportingService.withRequiredValues). So a line whose filters are all required
        // is written as it is, with no "off" version, and the line need not be a whole condition: a
        // CASE branch or a column of the SELECT may use a required filter. The day after a required
        // date is required with it.
        Set<String> requiredParams = new HashSet<>();
        for (Map<String, Object> declared : declaredParams) {
            if (declared.get("id") instanceof String name && isRequired(declared))
                requiredParams.add(name);
        }

        // A date range of whole days ends at midnight after the last day, and the SQL the canvas
        // generated names that day as a parameter of its own (`${to__next_day}`). It is declared
        // beside the parameter it derives from, with the same declared type, and from there on it is
        // a parameter like any other: the bind and the "no value, no filter" rule both read it as
        // one. The value itself comes from DateParameters - the conversion the canvas path
        // derives it with too, so a published dashboard and the canvas it came from ask the same
        // question.
        // Every query this dashboard runs, whichever way the author wrote it: a widget built on the
        // canvas asks its question through the SQL the builder generated for it, so a date range
        // drawn in the builder names its own day-after there and nowhere else. Read through
        // resolveSql, the one place that knows where a widget's SQL is - reading `sql` alone left a
        // visual date range with `${to__next_day}` standing in the statement.
        StringBuilder everyQuery = new StringBuilder();
        for (Map<String, Object> w : widgets) {
            String query = resolveSql(w);
            everyQuery.append(query != null ? query : "").append('\n')
                      .append(dsField(w, "script")).append('\n');
        }
        List<String> withDerived = new ArrayList<>(paramNames);
        for (String name : paramNames) {
            if (!DateParameters.isDayType(paramTypes.get(name)))
                continue;
            String derived = DateParameters.nextDayName(name);
            if (withDerived.contains(derived))
                continue;
            // Only what a widget actually asks for: a Date parameter used plainly - or given a list of
            // days for an IN - has no day after it, and nothing is written for it.
            if (!DateParameters.mentions(everyQuery.toString(), derived))
                continue;
            withDerived.add(derived);
            paramTypes.put(derived, paramTypes.get(name));
        }
        paramNames = withDerived;

        // ── The builtin variables ─────────────────────────────────────────────
        // ${dp_…} needs no declaration: whatever a widget's SQL names, the server sets on every
        // request (UserVariables), and query() binds it like any other value. Sorted, so the same
        // widgets always assemble to the same bytes.
        Set<String> builtinsUsed = new TreeSet<>();
        for (Map<String, Object> w : widgets) {
            String sqlOf = resolveSql(w);
            findBuiltinTokens(sqlOf, builtinsUsed);
            findBuiltinTokens(dsField(w, "script"), builtinsUsed);
        }
        if (!builtinsUsed.isEmpty()) {
            List<String> withBuiltins = new ArrayList<>(paramNames);
            for (String builtin : builtinsUsed) {
                if (!withBuiltins.contains(builtin))
                    withBuiltins.add(builtin);
            }
            paramNames = withBuiltins;
        }

        // ── The slicers' parameters ─────────────────────────────────────────────
        // A slicer's values ride in a parameter of the slicer's own (`__slicer_<field>`), which no one
        // declared on the parameters tab: the canvas wrote it into the widget's SQL and the page
        // sends its value with the request. Each one found is a name of the query like any other
        // filter value, so the line it sits on follows the same "no value, no filter" rule - which is
        // what makes a slicer with nothing picked mean every row. Sorted, so the same canvas assembles to the same
        // bytes.
        Set<String> slicerParamsUsed = new TreeSet<>();
        Matcher slicerToken = SLICER_TOKEN.matcher(everyQuery.toString());
        while (slicerToken.find())
            slicerParamsUsed.add(slicerToken.group(1));
        if (!slicerParamsUsed.isEmpty()) {
            List<String> withSlicers = new ArrayList<>(paramNames);
            for (String slicerParam : slicerParamsUsed)
                if (!withSlicers.contains(slicerParam))
                    withSlicers.add(slicerParam);
            paramNames = withSlicers;
        }

        // ── The clicked group values' parameters (#21) ─────────────────────────
        // The rows behind a click (`<component id>__rows`) are narrowed to the group clicked, each
        // group column's value in a parameter of its own (`__drill_<column>`) that the page sends with
        // the request. Declared the way a slicer's is, from the SQL itself. Sorted, so the same canvas
        // assembles to the same bytes.
        Set<String> drillParamsUsed = new TreeSet<>();
        Matcher drillToken = DRILL_TOKEN.matcher(everyQuery.toString());
        while (drillToken.find())
            drillParamsUsed.add(drillToken.group(1));
        if (!drillParamsUsed.isEmpty()) {
            List<String> withDrills = new ArrayList<>(paramNames);
            for (String drillParam : drillParamsUsed)
                if (!withDrills.contains(drillParam))
                    withDrills.add(drillParam);
            paramNames = withDrills;
        }

        // 4. Build script text + line-to-widget blame map
        //
        // The script is written for a person to read, as if by hand: one component block per
        // widget, and in it the widget's SQL as the author wrote it, with `:name` where a value
        // goes. A filter with no value turns its line off at run time (query(), by the rule the
        // canvas asks the database with); a line that cannot be switched off is refused here, so a
        // dashboard whose query would break when a filter is left empty is never saved.
        StringBuilder sb          = new StringBuilder();
        Map<Integer, String> blame = new LinkedHashMap<>();

        // A user's import of what every data script has already is left out.
        hoistedImports.removeIf(ScriptAssembler::implicit);

        // ── Header ────────────────────────────────────────────────────────────
        sb.append("// AUTO-GENERATED by CanvasExportService. DO NOT EDIT MANUALLY.\n");
        sb.append("// Regenerated on every Save-to-DataPallas.\n");
        sb.append("//\n");
        sb.append("// Fetches the data of the dashboard's widgets, one component block per widget. A filter\n");
        sb.append("// with no value turns its line off, and every value reaches the database as a ? parameter,\n");
        sb.append("// never pasted into the SQL text.\n\n");
        if (!hoistedImports.isEmpty()) {
            for (String imp : hoistedImports) sb.append(imp.trim()).append("\n");
            sb.append("\n");
        }

        Pattern tokens = SqlParameterLines.scalarTokenPattern(paramNames);

        // ── Per-widget blocks ─────────────────────────────────────────────────
        for (Map<String, Object> w : widgets) {
            int blockStart   = lineCount(sb);
            String compId    = componentId(w);
            String origId    = str(w, "id");
            String mode      = dsField(w, "mode");
            String wtype     = str(w, "type");

            if ("script".equals(mode)) {
                // Strip import lines that were hoisted to the top
                String body = IMPORT_PATTERN.matcher(dsField(w, "script")).replaceAll("").trim();

                sb.append("// ─── Widget: ").append(compId)
                  .append(" (type=").append(wtype).append(", dataSource=script) ───\n");
                sb.append("component('").append(compId).append("') {\n");
                for (String line : body.split("\n", -1)) {
                    sb.append(line.isBlank() ? "" : "    " + line).append("\n");
                }
                sb.append("}\n");

            } else {
                // SQL mode: visual → generatedSql; ai-sql / sql → sql field
                String sqlOf = resolveSql(w);

                if (sqlOf == null || sqlOf.isBlank()) {
                    sb.append("// ─── Widget: ").append(compId)
                      .append(" (type=").append(wtype).append(") — no data source configured ───\n");
                } else {
                    refuseLinesThatCannotBeSwitchedOff(compId, origId.isBlank() ? compId : origId, sqlOf,
                            paramNames, requiredParams);
                    sb.append("// ─── Widget: ").append(compId)
                      .append(" (type=").append(wtype)
                      .append(", dataSource=").append(mode).append(") ───\n");
                    sb.append("component('").append(compId).append("') {\n");
                    sb.append("    ctx.reportData = query('''\n");
                    sb.append(escapeForTripleQuoted(named(sqlOf.stripTrailing(), tokens))).append("\n");
                    sb.append("''')\n");
                    sb.append("}\n");
                }
            }

            // Record line range for blame mapping
            int blockEnd = lineCount(sb);
            for (int line = blockStart; line < blockEnd; line++) {
                blame.put(line, origId.isBlank() ? compId : origId);
            }
            sb.append("\n");
        }

        // 5. Pre-write compile check — nothing is written until this passes
        String scriptText = sb.toString();
        compileCheck(scriptText, blame);

        return new AssembledScript(scriptText, blame);
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    /**
     * Component ID formula — must match {@code DashboardFileGenerator.componentId()} and
     * the TypeScript {@code getCanvasComponentIds()} helper.
     * When a semantic slug can be inferred from widget data (field name, table name, etc.)
     * the format is {@code type_slug_suffix}; otherwise falls back to {@code type_strippedId}.
     *
     * <p>Package-private rather than private so a test in this package can name a widget the way
     * the dashboard names it: the Dashboard Demos' claims are written against widget ids, and the
     * rows a published dashboard reports are keyed by this.
     */
    /**
     * The data widgets with, after each Visual-tab widget that keeps one, the block that serves the
     * rows behind a click on it (#21): the query the canvas wrote without the aggregation
     * ({@code dataSource.rowsSql}), as a component of its own. A canvas with no such widget - every
     * canvas saved before this existed - assembles to exactly the script it always did.
     */
    private static List<Map<String, Object>> withRowsBlocks(List<Map<String, Object>> widgets) {
        List<Map<String, Object>> withRows = new ArrayList<>();
        for (Map<String, Object> widget : widgets) {
            withRows.add(widget);
            Map<String, Object> rows = rowsBlockOf(widget);
            if (rows != null)
                withRows.add(rows);
        }
        return withRows;
    }

    /** The rows block of one widget, or null when it keeps no rows query. */
    @SuppressWarnings("unchecked")
    private static Map<String, Object> rowsBlockOf(Map<String, Object> widget) {
        if (!"visual".equals(dsField(widget, "mode")))
            return null;
        String rowsSql = dsField(widget, "rowsSql");
        if (rowsSql.isBlank() || !(widget.get("dataSource") instanceof Map<?, ?> source))
            return null;
        Map<String, Object> dataSource = new LinkedHashMap<>((Map<String, Object>) source);
        dataSource.put("mode", "sql");
        dataSource.put("sql", rowsSql);
        dataSource.remove("slicerSql");
        dataSource.remove("generatedSql");
        dataSource.remove("rowsSql");
        Map<String, Object> rows = new LinkedHashMap<>(widget);
        rows.put("dataSource", dataSource);
        rows.put(ROWS_OF, componentId(widget));
        return rows;
    }

    static String componentId(Map<String, Object> widget) {
        // A widget's rows behind a click are served under the widget's own id, and a suffix (#21).
        if (widget.get(ROWS_OF) instanceof String rowsOf && !rowsOf.isBlank())
            return rowsOf + ROWS_COMPONENT_SUFFIX;
        String type    = str(widget, "type");
        String id      = str(widget, "id");
        String stripped = id.replaceFirst("^w-", "");
        String slug    = inferSemanticSlug(type, widget);
        if (slug.isEmpty()) return type + "_" + stripped;
        int lastDash = stripped.lastIndexOf('-');
        String suffix = lastDash >= 0 ? stripped.substring(lastDash + 1) : stripped;
        return type + "_" + slug + "_" + suffix;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> displayConfig(Map<String, Object> widget) {
        Object dc = widget.get("displayConfig");
        return dc instanceof Map<?, ?> m ? (Map<String, Object>) m : Map.of();
    }

    @SuppressWarnings("unchecked")
    private static List<String> listOfStr(Map<String, Object> map, String key) {
        Object v = map.get(key);
        if (v instanceof List<?> l)
            return l.stream().filter(Objects::nonNull).map(Object::toString).collect(Collectors.toList());
        return List.of();
    }

    private static String visualQueryTable(Map<String, Object> widget) {
        Object ds = widget.get("dataSource");
        if (ds instanceof Map<?, ?> dsMap) {
            Object vq = dsMap.get("visualQuery");
            if (vq instanceof Map<?, ?> vqMap) {
                Object t = vqMap.get("table");
                return t != null ? String.valueOf(t) : "";
            }
        }
        return "";
    }

    private static String strOr(Map<String, Object> map, String key, String def) {
        Object v = map.get(key);
        if (v instanceof String s && !s.isBlank()) return s;
        return def;
    }

    /**
     * The field one slicer filters by, from the canonical DSL Map
     * ({@code displayConfig.dslConfig}, Principle 4 of DSLPrinciplesReadme), and its label the same
     * way. The structured {@code filterField} / {@code slicerLabel} this used to read were
     * removed from the canvas, so every slicer published since then named no field at all.
     *
     * <p>Mirrored in {@code DashboardFileGenerator} - the two have to name a slicer the same way, because one
     * writes the element and the other the block that fills it.
     */
    private static String slicerField(Map<String, Object> widget) {
        Map<String, Object> dc = displayConfig(widget);
        Object dsl = dc.get("dslConfig");
        if (dsl instanceof Map<?, ?> map) {
            Object field = map.get("field");
            if (field instanceof String s && !s.isBlank()) return s;
        }
        return strOr(dc, "filterField", "");
    }

    /** The label one slicer shows, from the same Map; "" when the author left it to the field. */
    private static String slicerLabel(Map<String, Object> widget) {
        Map<String, Object> dc = displayConfig(widget);
        Object dsl = dc.get("dslConfig");
        if (dsl instanceof Map<?, ?> map) {
            Object label = map.get("label");
            if (label instanceof String s && !s.isBlank()) return s;
        }
        return strOr(dc, "slicerLabel", "");
    }

    private static String inferSemanticSlug(String type, Map<String, Object> widget) {
        Map<String, Object> dc = displayConfig(widget);
        // Primary: field/table name derived from data binding — most precise
        String raw = switch (type) {
            case "value"       -> strOr(dc, "field",        "");
            case "chart"       -> { List<String> f = listOfStr(dc, "xFields");   yield f.isEmpty() ? "" : f.get(0); }
            case "tabulator"   -> visualQueryTable(widget);
            case "pivot"       -> { List<String> r = listOfStr(dc, "pivotRows"); yield r.isEmpty() ? "" : r.get(0); }
            case "slicer" -> slicerField(widget);
            case "gauge"       -> strOr(dc, "field",        "");
            case "trend"       -> strOr(dc, "dateField",    "");
            case "sankey"      -> strOr(dc, "sourceField",  "");
            default            -> "";
        };
        if (!raw.isBlank()) return slugify(raw);
        // Fallback: user-provided title/label — semantic because the user chose it
        String label = switch (type) {
            case "value"       -> strOr(dc, "label",           "");
            case "chart"       -> strOr(dc, "chartTitle",      "");
            case "slicer" -> slicerLabel(widget);
            case "gauge"       -> strOr(dc, "label",           "");
            case "trend"       -> strOr(dc, "label",           "");
            default            -> "";
        };
        return label.isBlank() ? "" : slugify(label);
    }

    private static String slugify(String s) {
        return s.toLowerCase().replaceAll("[^a-z0-9]+", "_").replaceAll("(^_+|_+$)", "");
    }

    /**
     * Sanitizes a component ID into a valid Groovy variable name prefix.
     * Replaces non-alphanumeric/underscore chars; prepends {@code w_} if the
     * first char is a digit.
     */
    private static String varPrefix(String componentId) {
        String safe = componentId.replaceAll("[^a-zA-Z0-9_]", "_");
        return (safe.isEmpty() || Character.isDigit(safe.charAt(0))) ? "w_" + safe : safe;
    }

    private static String str(Map<String, Object> map, String key) {
        Object v = map.get(key);
        return v != null ? String.valueOf(v) : "";
    }

    @SuppressWarnings("unchecked")
    private static int gridInt(Map<String, Object> widget, String field) {
        Object gp = widget.get("gridPosition");
        if (gp instanceof Map<?, ?> m) {
            Object v = m.get(field);
            if (v instanceof Number n) return n.intValue();
            if (v instanceof String s) { try { return Integer.parseInt(s); } catch (NumberFormatException ignored) {} }
        }
        return 0;
    }

    @SuppressWarnings("unchecked")
    private static String dsField(Map<String, Object> widget, String field) {
        Object ds = widget.get("dataSource");
        if (ds instanceof Map<?, ?> m) {
            Object v = m.get(field);
            return v != null ? String.valueOf(v) : "";
        }
        return "";
    }

    private static String resolveSql(Map<String, Object> widget) {
        // A slicer asks one question only: which values its field has. That query is the
        // canvas's own (`buildDistinctValuesSql`, vendor-safe), kept on the widget so the published
        // slicer lists exactly what the author picked from.
        if ("slicer".equals(str(widget, "type"))) {
            String values = dsField(widget, "slicerValuesSql");
            return values.isBlank() ? null : values;
        }
        // The query this widget runs while a slicer of its canvas reaches it: its own, with one
        // `IN (${__slicer_<field>})` per slicer field (`slicer-filters.ts`). It is written only while a
        // slicer is there, so a dashboard with no slicer publishes exactly the SQL it always did.
        String underSlicers = dsField(widget, "slicerSql");
        if (!underSlicers.isBlank()) return underSlicers;
        String mode = dsField(widget, "mode");
        if ("sql".equals(mode) || "ai-sql".equals(mode)) {
            String sql = dsField(widget, "sql");
            if (!sql.isBlank()) return sql;
        }
        // visual mode: use the pre-compiled generatedSql
        String gen = dsField(widget, "generatedSql");
        return gen.isBlank() ? null : gen;
    }

    /** Matches one {@code ${dp_…}} token — the reserved namespace, whatever the name after it. */
    private static final Pattern BUILTIN_TOKEN = Pattern.compile("\\$\\{(" + UserVariables.PREFIX + "[a-z0-9_]+)\\}");

    /** Collects every builtin variable a piece of SQL (or user Groovy) names. */
    private static void findBuiltinTokens(String text, Set<String> into) {
        if (text == null || text.isBlank()) return;
        Matcher m = BUILTIN_TOKEN.matcher(text);
        while (m.find()) into.add(m.group(1));
    }

    /**
     * Refuses a line whose filter may be empty but which cannot be switched off (see
     * {@link SqlParameterLines#offForm}): a line that uses a builtin is always applied, and so is
     * one whose filters are all required.
     */
    private static void refuseLinesThatCannotBeSwitchedOff(String compId, String widgetId, String sql,
            List<String> paramNames, Set<String> requiredParams) throws CanvasExportException {
        for (SqlParameterLines.Line line : SqlParameterLines.split(sql, paramNames)) {
            List<String> used = line.used();
            if (used.isEmpty() || SqlParameterLines.usesBuiltin(used)) continue;
            List<String> optional = used.stream().distinct()
                    .filter(name -> !required(requiredParams, name)).toList();
            if (!optional.isEmpty() && SqlParameterLines.offForm(line.text()) == null)
                throw new CanvasExportException(cannotSwitchOff(compId, optional, line.text()), widgetId);
        }
    }

    /** The SQL with each parameter as {@code :name}, the form {@code query()} reads. */
    private static String named(String sql, Pattern tokens) {
        if (tokens == null) return sql;
        Matcher m = tokens.matcher(sql);
        StringBuilder out = new StringBuilder();
        while (m.find()) {
            String name = m.group(1) != null ? m.group(1) : m.group(2) != null ? m.group(2) : m.group(3);
            m.appendReplacement(out, Matcher.quoteReplacement(":" + name));
        }
        m.appendTail(out);
        return out.toString();
    }

    /** An import every data script has without writing it ({@link Scripting#dataScriptConfiguration()}). */
    private static boolean implicit(String importLine) {
        String name = importLine.trim().replaceFirst("^import\\s+", "").replaceFirst("\\s*;\\s*$", "");
        if (Scripting.DATA_SCRIPT_IMPORTS.contains(name)) return true;
        int dot = name.lastIndexOf('.');
        return dot > 0 && Scripting.DATA_SCRIPT_STAR_IMPORTS.contains(name.substring(0, dot));
    }

    /** True when the filter is declared required on the canvas ({@code required}). */
    private static boolean isRequired(Map<String, Object> declared) {
        return Boolean.TRUE.equals(declared.get("required"));
    }

    /** True when the name is a required filter, or the day after one. */
    private static boolean required(Set<String> requiredParams, String name) {
        if (name == null) return false;
        return requiredParams.contains(DateParameters.isNextDayName(name) ? DateParameters.baseName(name) : name);
    }

    /** Why a line with a filter that may be empty cannot be saved, in words. */
    private static String cannotSwitchOff(String compId, List<String> optional, String line) {
        String names = optional.stream().map(n -> "'" + n + "'").collect(Collectors.joining(" and "));
        boolean one = optional.size() == 1;
        return "Widget '" + compId + "': the filter " + names + (one ? " is" : " are") + " not required, so "
                + (one ? "it" : "they") + " may be left empty, and then this line has to be switched off: `"
                + line.strip() + "`. It cannot be, because it is not one whole condition (a line that opens"
                + " with WHERE, AND, OR or HAVING and closes every bracket it opens) nor a LIMIT on its own."
                + " Write the filter as a condition on a line of its own, such as `AND country = ${country}`,"
                + " or make the filter required.";
    }

    /**
     * Escapes SQL for a Groovy {@code '''...'''} string: a backslash is written twice, and three
     * quotes in a row (never in SQL, but possible) are kept from ending the string.
     */
    private static String escapeForTripleQuoted(String s) {
        return s.replace("\\", "\\\\").replace("'''", "''\\'");
    }

    private static List<String> extractImports(String groovyBody) {
        List<String> imports = new ArrayList<>();
        Matcher m = IMPORT_PATTERN.matcher(groovyBody);
        while (m.find()) {
            String line = m.group().trim();
            if (!line.isBlank()) imports.add(line);
        }
        return imports;
    }

/** Returns 1-based line count of the current StringBuilder content. */
    private static int lineCount(StringBuilder sb) {
        int count = 1;
        for (int i = 0; i < sb.length(); i++) {
            if (sb.charAt(i) == '\n') count++;
        }
        return count;
    }

    /**
     * Parses (but does not execute) the assembled script with {@link GroovyShell}, compiled
     * the way a data script runs.
     * On failure, looks up the error line in the blame map and throws
     * {@link CanvasExportException} naming the responsible widget.
     * Nothing has been written to disk at this point, so the previous export
     * state is preserved intact.
     */
    private static void compileCheck(String scriptText, Map<Integer, String> blame)
            throws CanvasExportException {
        try {
            ClassLoader cl = ScriptAssembler.class.getClassLoader();
            new GroovyShell(cl, Scripting.dataScriptConfiguration()).parse(scriptText);
        } catch (CompilationFailedException e) {
            String errMsg   = e.getMessage();
            int    errLine  = extractErrorLine(errMsg);
            String widgetId = errLine > 0 ? blame.get(errLine) : null;

            String blame2 = widgetId != null
                    ? "Widget '" + widgetId + "' has a Groovy compile error: " + errMsg
                    : "Script assembly compile error: " + errMsg;

            throw new CanvasExportException(blame2, widgetId);
        }
    }

    private static int extractErrorLine(String errorMessage) {
        if (errorMessage == null) return -1;
        Matcher m = ERROR_LINE_PATTERN.matcher(errorMessage);
        return m.find() ? Integer.parseInt(m.group(1)) : -1;
    }
}
