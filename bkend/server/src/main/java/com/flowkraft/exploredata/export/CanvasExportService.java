package com.flowkraft.exploredata.export;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.flowkraft.exploredata.ExploreDataService;
import com.flowkraft.exploredata.ScriptModeWidgets;
import com.flowkraft.cubes.CubeParamBindings;
import com.flowkraft.cubes.CubeSqlGenerator;
import com.flowkraft.cubes.CubeWidgets;
import com.flowkraft.cubes.CubesService;
import com.flowkraft.cubes.DashboardParameters;
import com.flowkraft.embed.ReservedParameterNameException;
import com.flowkraft.embed.UserVariables;
import com.flowkraft.iam.limits.LimitsService;
import com.flowkraft.queries.WidgetHtml;
import com.flowkraft.reporting.services.ReportingService;
import com.flowkraft.reports.ReportsService;
import com.sourcekraft.documentburster.common.settings.model.DocumentBursterSettings;
import com.sourcekraft.documentburster.common.settings.model.ReportingSettings;
import com.flowkraft.reporting.dsl.common.DslCheck;
import com.flowkraft.reporting.dsl.common.WidgetCode;
import com.flowkraft.reporting.dsl.cube.CubeOptions;
import com.sourcekraft.documentburster.utils.Utils;
import jakarta.xml.bind.JAXBContext;
import jakarta.xml.bind.Marshaller;
import jakarta.xml.bind.Unmarshaller;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;

/**
 * Orchestrates the full "Save to DataPallas" export pipeline for a canvas.
 *
 * <p>Flow:
 * <ol>
 *   <li>Assemble + compile-check {@code {reportId}-script.groovy} via
 *       {@link ScriptAssembler} — atomic fail-fast: nothing is written to disk
 *       until this passes.</li>
 *   <li>Delete any existing report with the same {@code reportId} (idempotent —
 *       this is the "clean-sweep": all stale widget configs are removed because
 *       the entire folder is deleted and recreated from scratch).</li>
 *   <li>Create report folder + {@code settings.xml} via
 *       {@link ReportsService#createConfiguration}.</li>
 *   <li>Set {@code burstfilename = "dashboard.html"} in the generated settings.xml.</li>
 *   <li>Overwrite {@code reporting.xml} with the dashboard-specific version
 *       (datasource type {@code ds.dashboard}, connection code, script path).</li>
 *   <li>Write the ScriptAssembler-generated dispatcher script.</li>
 *   <li>Generate and write all sidecar files (HTML template, chart/table/pivot
 *       DSL configs, JSON sidecars) server-side via {@link DashboardFileGenerator}.</li>
 *   <li>Update {@code exportedReportCode} in the canvas DB record (best-effort —
 *       files are already written, so a DB failure does not abort the export).</li>
 * </ol>
 */
@Service
public class CanvasExportService {

    private static final Logger log = LoggerFactory.getLogger(CanvasExportService.class);

    @Autowired
    private ReportsService reportsService;

    @Autowired
    private ExploreDataService dataCanvasService;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private LimitsService limitsService;

    @Autowired
    private CubesService cubesService;

    @Value("${rb.api.base-url:http://localhost:9090/api}")
    private String rbApiBaseUrl;

    /**
     * Every name a published live cube's conditions use is a name this dashboard declares, or a
     * builtin the server fills in (R1).
     *
     * <p>The cube file's own checks can only see the form of a condition; which dashboard answers
     * its names is knowable only where the two meet, which is here and at runtime
     * ({@code CubeRuntimeService}). Both call the same check, so the author is told the same
     * thing whether they publish the dashboard or open it.
     */
    @SuppressWarnings("unchecked")
    private void assertCubeConditionsAreDeclared(List<Map<String, Object>> widgets,
            List<Map<String, Object>> parametersList, String reportId) throws Exception {

        Set<String> declaredNames = new LinkedHashSet<>();
        for (Map<String, Object> parameter : parametersList) {
            Object id = parameter == null ? null : parameter.get("id");
            if (id instanceof String name)
                declaredNames.add(name);
        }

        for (Map<String, Object> widget : widgets) {
            if (!LiveCubeWidgets.isLive(widget))
                continue;

            Map<String, Object> visualQuery = LiveCubeWidgets.visualQuery(widget);
            String cubeId = Objects.toString(visualQuery.get("cubeId"), "");
            if (cubeId.isEmpty())
                continue;

            Map<String, Object> cubeData = cubesService.load(cubeId);
            String dslCode = Objects.toString(cubeData.get("dslCode"), "");
            if (dslCode.isBlank())
                continue;

            String written = Objects.toString(visualQuery.get("cubeName"), "");
            String cubeName = written.isEmpty() ? Objects.toString(cubeData.get("cubeName"), null) : written;
            CubeOptions cube = CubeSqlGenerator.pickCube(cubesService.parseDsl(dslCode), cubeName);
            DashboardParameters.mustDeclare(reportId, cube, declaredNames);
            // And the same question about the bindings the author drew on the chip (R8): they are
            // names too, of a parameter on one side and of a member on the other.
            assertBindingsAreSound(LiveCubeWidgets.bindingsOf(visualQuery), cube, declaredNames,
                    Objects.toString(widget.get("id"), null));
        }
    }

    /**
     * Every parameter binding of a live cube widget names a parameter this dashboard declares and
     * a member this cube offers, compared in a way that member's type allows (R8).
     *
     * <p>Refused at export rather than at run time, and refused rather than dropped: a binding
     * that silently did nothing would leave a dashboard where the filter bar moves every tile but
     * one, which is the one thing the author cannot see by looking at it.
     */
    private void assertBindingsAreSound(List<Map<String, Object>> bindings, CubeOptions cube,
            Set<String> declaredNames, String widgetId) throws CanvasExportException {

        for (Map<String, Object> binding : bindings) {

            String param = Objects.toString(binding.get("param"), "");
            String member = Objects.toString(binding.get("member"), "");
            String operator = Objects.toString(binding.get("operator"), "");

            Map<String, Object> found = offeredMember(cube, member);
            if (found == null) {
                throw new CanvasExportException("The dashboard parameter '" + param + "' is bound to '"
                        + member + "', which this cube does not offer. Its dimensions are: "
                        + offeredNames(cube.getDimensions()) + ". Its measures are: "
                        + offeredNames(cube.getMeasures()) + ".", widgetId);
            }

            for (String name : paramsOf(binding)) {
                if (!declaredNames.contains(name) && !UserVariables.isBuiltinName(name)) {
                    throw new CanvasExportException("The binding on '" + member + "' answers to '" + name
                            + "', which this dashboard does not declare. Its parameters are: "
                            + String.join(", ", declaredNames) + ".", widgetId);
                }
            }

            String queryOperator;
            try {
                queryOperator = CubeParamBindings.queryOperator(operator);
            } catch (IllegalArgumentException refused) {
                throw new CanvasExportException("The binding of '" + param + "' on '" + member + "' "
                        + refused.getMessage(), widgetId);
            }
            boolean measure = named(cube.getMeasures(), member) != null;
            List<String> allowed = CubeParamBindings.bindableFor(
                    Objects.toString(found.get("type"), ""), measure);
            if (!allowed.contains(queryOperator)) {
                throw new CanvasExportException("The binding of '" + param + "' asks for '" + operator
                        + "' on '" + member + "', which is a " + (measure ? "measure"
                        : Objects.toString(found.get("type"), "string")) + ". It may be compared with: "
                        + String.join(", ", allowed) + ".", widgetId);
            }
            if ("between".equals(queryOperator) && Objects.toString(binding.get("paramTo"), "").isEmpty()) {
                throw new CanvasExportException("The binding of '" + param + "' on '" + member
                        + "' asks for 'between', which needs a second parameter for its other end.",
                        widgetId);
            }
        }
    }

    /** The parameters one binding answers to: its own, and the other end of a {@code between}. */
    private static List<String> paramsOf(Map<String, Object> binding) {

        List<String> names = new ArrayList<>();
        for (String key : List.of("param", "paramTo")) {
            String name = Objects.toString(binding.get(key), "").trim();
            if (!name.isEmpty()) names.add(name);
        }
        return names;
    }

    /** A dimension or a measure this cube offers under that name, or null - {@code public false}
     *  hides one from a viewer, and a dashboard's filter bar is a viewer's. */
    private static Map<String, Object> offeredMember(CubeOptions cube, String name) {

        Map<String, Object> dimension = named(cube.getDimensions(), name);
        return dimension != null ? dimension : named(cube.getMeasures(), name);
    }

    private static Map<String, Object> named(List<Map<String, Object>> members, String name) {

        for (Map<String, Object> member : members != null ? members : List.<Map<String, Object>>of()) {
            if (!Boolean.FALSE.equals(member.get("public"))
                    && name.equals(Objects.toString(member.get("name"), ""))) {
                return member;
            }
        }
        return null;
    }

    private static String offeredNames(List<Map<String, Object>> members) {

        List<String> names = new ArrayList<>();
        for (Map<String, Object> member : members != null ? members : List.<Map<String, Object>>of()) {
            if (!Boolean.FALSE.equals(member.get("public")))
                names.add(Objects.toString(member.get("name"), ""));
        }
        return String.join(", ", names);
    }

    /** The code view a widget has, by the type of the widget. */
    private static final Set<String> WITH_CODE = Set.of("chart", "tabulator", "pivot", "slicer");

    /**
     * The code of every chart, table, pivot and slicer takes the words, the values and the columns its DSL and its data have, in what
     * its page is written with and in what somebody still has open in its code view. A page with another one draws nothing, or
     * something else than was asked for, in front of people who cannot do anything about it.
     */
    static void assertCodeIsRight(List<Map<String, Object>> widgets) {
        for (Map<String, Object> widget : widgets) {
            String type = Objects.toString(widget.get("type"), "");
            if (!WITH_CODE.contains(type)) continue;
            List<String> columns = columnsOf(widget);
            String typed = widget.get("code") instanceof Map<?, ?> code ? Objects.toString(code.get("draft"), "") : "";
            String question = Objects.toString(widget.get("dataSource"), "");
            List<DslCheck.Problem> problems = typed.isBlank() ? List.of() : problemsOf(known -> WidgetCode.problemsIn(type, typed, known), columns, question);
            boolean isTyped = !problems.isEmpty();
            String written = DashboardFileGenerator.codeOf(widget);
            if (!isTyped && !written.isEmpty()) problems = problemsOf(known -> WidgetCode.problemsToPublish(type, written, known), columns, question);
            if (problems.isEmpty()) continue;
            // The lines of what is written here are nobody's.
            DslCheck.Problem first = problems.get(0);
            throw new CanvasExportException("The code of " + DashboardFileGenerator.nameOf(widget) + " does not work: "
                    + (isTyped && first.line() > 0 ? "line " + first.line() + ": " : "") + first.message(), Objects.toString(widget.get("id"), null), CanvasExportException.At.code);
        }
    }

    /** A widget with its own HTML has some, and Freemarker can read it. What the rows make of it is only known with them. */
    static void assertHtmlIsRight(List<Map<String, Object>> widgets) {
        for (Map<String, Object> widget : widgets) {
            if (!"html".equals(widget.get("type")) || LiveCubeWidgets.isLive(widget)) continue;
            String html = DashboardFileGenerator.htmlOf(widget), name = DashboardFileGenerator.nameOf(widget);
            String says = html.isEmpty() ? name.substring(0, 1).toUpperCase() + name.substring(1) + " has no HTML yet." : null;
            try {
                if (says == null) WidgetHtml.mustBeReadable(html);
            } catch (WidgetHtml.Mistake mistake) {
                says = "The HTML of " + name + " does not work: " + mistake.getMessage();
            }
            if (says != null) throw new CanvasExportException(says, Objects.toString(widget.get("id"), null), CanvasExportException.At.code);
        }
    }

    /**
     * What is wrong with code, by the columns of the last answer somebody saw. Where the question was changed since, it names the
     * others itself: a column that stands in it is not said to be missing.
     */
    private static List<DslCheck.Problem> problemsOf(Function<List<String>, List<DslCheck.Problem>> check, List<String> columns, String question) {
        List<DslCheck.Problem> problems = check.apply(columns);
        if (columns == null || problems.isEmpty()) return problems;
        List<DslCheck.Problem> anyway = check.apply(null);
        return problems.stream().filter(problem -> anyway.contains(problem) || !question.contains(problem.word())).toList();
    }

    /** The names of the columns of a widget's data, null when nobody has seen the data yet. */
    private static List<String> columnsOf(Map<String, Object> widget) {
        if (!(widget.get("columns") instanceof List<?> columns) || columns.isEmpty()) return null;
        return columns.stream().map(column -> column instanceof Map<?, ?> said ? Objects.toString(said.get("columnName"), "") : "").toList();
    }

    // ── Public entry point ────────────────────────────────────────────────────

    /**
     * Exports the canvas identified by {@code canvasId} to a DataPallas
     * dashboard.  All data is read from SQLite — no request body is needed.
     *
     * <p>The dashboard slug ({@code reportId}) is derived server-side:
     * <ul>
     *   <li>If the canvas has an {@code exportedReportCode} from a prior export,
     *       that slug is reused — guaranteeing the same folder is overwritten.</li>
     *   <li>Otherwise the canvas {@code name} is slugified (lower-case, hyphens)
     *       to produce the slug for the first export.</li>
     * </ul>
     *
     * @param canvasId  the canvas ID (path variable)
     * @return {@code { success: true, reportId, dashboardUrl }} on success
     * @throws Exception for any I/O, configuration, or Groovy compile error
     */
    @SuppressWarnings("unchecked")
    public Map<String, Object> export(String canvasId) throws Exception {

        // ── Load everything from SQLite (auto-saved bulletproof by the client) ─
        // generatedSql for visual-mode widgets is written to the store (and
        // therefore to SQLite) every time the user edits a visual query in
        // VisualQueryBuilder — it is NOT transient.  No need to re-derive it.
        Map<String, Object> canvas = dataCanvasService.getCanvas(canvasId)
                .orElseThrow(() -> new IllegalArgumentException("Canvas not found: " + canvasId));

        String canvasName   = (String) canvas.getOrDefault("name", "untitled");
        String connectionId = (String) canvas.getOrDefault("connectionId", "");
        if (connectionId == null) connectionId = "";

        // A limited author may not publish a canvas that reads from a connection their groups do not
        // allow: the exported dashboard would query it on every view. Before Step 1, so a refusal
        // leaves the existing report and the canvas record exactly as they were.
        limitsService.assertConnectionAllowed(connectionId);

        // Reuse the prior slug on re-export; slugify the name on first export.
        String exportedCode = (String) canvas.get("exportedReportCode");
        String reportId = (exportedCode != null && !exportedCode.isBlank())
                ? exportedCode
                : slugify(canvasName);

        String stateJson = (String) canvas.getOrDefault("state", "{}");
        Map<String, Object> stateMap = objectMapper.readValue(stateJson, Map.class);

        List<Map<String, Object>> widgets =
                (List<Map<String, Object>>) stateMap.getOrDefault("widgets", List.of());
        // Single source of truth: parametersConfig Map. The DSL text is
        // serialized server-side at publish time via DashboardFileGenerator.
        Map<String, Object> parametersConfig = (Map<String, Object>)
                stateMap.getOrDefault("parametersConfig", Map.of("parameters", List.of()));
        List<Map<String, Object>> parametersList = (List<Map<String, Object>>)
                parametersConfig.getOrDefault("parameters", List.of());
        // What belongs to the whole dashboard rather than to one widget (the canvas's dashboard
        // settings dialog). Absent on every canvas saved before it existed.
        Map<String, Object> dashboardSettings = stateMap.get("dashboardSettings") instanceof Map<?, ?> settings
                ? (Map<String, Object>) settings : Map.of();

        // dp_ belongs to the server's builtin variables, which are set on every request: a dashboard
        // parameter with such a name would be a control whose value is thrown away. Refused here as
        // well as where the parameters spec is saved, because publishing is the other way a canvas's
        // parameters become a dashboard's.
        for (Map<String, Object> parameter : parametersList) {
            Object id = parameter == null ? null : parameter.get("id");
            if (id instanceof String name && UserVariables.isBuiltinName(name))
                throw new ReservedParameterNameException(name);
        }

        // A cube only uses names (R1): the dashboard has to declare every name its live cubes'
        // conditions use, or the condition is silently dropped on the published dashboard and the
        // viewer sees rows it was written to leave out. Checked here, before anything is written,
        // so a dashboard that could not answer its own cube is never published.
        assertCubeConditionsAreDeclared(widgets, parametersList, reportId);

        // A dashboard built from a script-mode widget runs that Groovy on every view of it, so
        // publishing one is the same act as running it.
        if (ScriptModeWidgets.presentIn(stateMap))
            limitsService.assertScriptsAllowed("publish a canvas that runs a script");

        // ── Step 1: Compile check (before touching disk) ──────────────────────
        ScriptAssembler.AssembledScript assembled = ScriptAssembler.assemble(widgets, parametersList);

        assertCodeIsRight(widgets);
        assertHtmlIsRight(widgets);

        // ── Step 2: Delete existing report (clean-sweep + idempotent) ─────────
        try { reportsService.deleteConfiguration(reportId); } catch (Exception ignored) {}

        // ── Define paths (used from Step 3 onwards) ───────────────────────────
        String configDir   = Utils.resolvePathAgainstPortableDir("config/reports/"   + reportId);
        String templateDir = Utils.resolvePathAgainstPortableDir("templates/reports/" + reportId);

        // ── Step 3: Create report folder + settings.xml + default reporting.xml ─
        reportsService.createConfiguration(reportId, canvasName, false, true, null);

        // ── Step 3.1: Set burstfilename = "dashboard.html" in settings.xml ────
        String settingsPath = configDir + "/settings.xml";
        DocumentBursterSettings docSettings = reportsService.loadSettings(settingsPath);
        docSettings.settings.burstfilename = "dashboard.html";
        reportsService.saveSettings(docSettings, settingsPath);

        // ── Step 4: Overwrite reporting.xml with dashboard-specific version ────
        generateDashboardReportingXml(configDir + "/reporting.xml", reportId, connectionId);

        // ── Step 5: Write the ScriptAssembler-generated dispatcher script ──────
        writeFile(configDir + "/" + reportId + "-script.groovy", assembled.text());

        // ── Step 6: Generate + write all sidecar files server-side ────────────
        DashboardFileGenerator.GeneratedFiles files = DashboardFileGenerator.generate(
                widgets, parametersList, reportId, rbApiBaseUrl, connectionId, dashboardSettings);

        writeIfPresent(templateDir, reportId + "-template.html",                 files.templateHtml());
        writeIfPresent(configDir,   reportId + "-chart-config.groovy",           files.chartConfigGroovy());
        writeIfPresent(configDir,   reportId + "-tabulator-config.groovy",       files.tabulatorConfigGroovy());
        writeIfPresent(configDir,   reportId + "-pivot-config.groovy",           files.pivotConfigGroovy());
        writeIfPresent(configDir,   reportId + "-slicer-config.groovy",      files.slicerConfigGroovy());
        writeIfPresent(configDir,   reportId + "-report-parameters-spec.groovy", files.parametersSpecGroovy());
        writeIfPresent(configDir,   reportId + "-value-config.json",             files.valueConfigJson());
        writeIfPresent(configDir,   reportId + "-map-config.json",               files.mapConfigJson());
        writeIfPresent(configDir,   reportId + "-sankey-config.json",            files.sankeyConfigJson());
        writeIfPresent(configDir,   reportId + "-gauge-config.json",             files.gaugeConfigJson());
        writeIfPresent(configDir,   reportId + "-trend-config.json",             files.trendConfigJson());
        writeIfPresent(configDir,   reportId + "-progress-config.json",          files.progressConfigJson());
        writeIfPresent(configDir,   reportId + "-detail-config.json",            files.detailConfigJson());
        // The live cubes of this dashboard, beside its settings.xml - where CubeWidgets looks for
        // them. A canvas that shows no cube writes no file, as with every other sidecar.
        writeIfPresent(configDir,   reportId + CubeWidgets.SUFFIX,                files.cubeWidgetsJson());
        // Your own HTML: a file for each, as its author wrote it.
        for (Map.Entry<String, String> own : files.ownHtml().entrySet())
            writeIfPresent(configDir, ReportingService.htmlFileOf(reportId, own.getKey()), own.getValue());

        // ── Step 7: Update exportedReportCode in DB (best-effort) ─────────────
        try {
            dataCanvasService.updateCanvas(canvasId, Map.of("exportedReportCode", reportId));
        } catch (Exception e) {
            log.warn("Could not update exportedReportCode for canvas {}: {}", canvasId, e.getMessage());
        }

        // Absolute URL so the frontend link (and e2e tests) open the Java-served
        // dashboard page on port 9090 — not the Next.js app on 8440 which would 404.
        String host = rbApiBaseUrl.replaceFirst("/api/?$", "");
        return Map.of(
                "success",      true,
                "reportId",     reportId,
                "dashboardUrl", host + "/dashboard/" + reportId
        );
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    /**
     * Generates a dashboard-specific {@code reporting.xml} by loading the
     * {@code _defaults/reporting.xml} via JAXB, overriding only the fields
     * that differ for dashboards, then saving to the target path.
     */
    private static void generateDashboardReportingXml(String targetPath,
                                                      String reportId,
                                                      String connectionId) throws Exception {
        String defaultsDir = Utils.resolvePathAgainstPortableDir("config/_defaults");
        JAXBContext jc = JAXBContext.newInstance(ReportingSettings.class);
        Unmarshaller unmarshaller = jc.createUnmarshaller();
        ReportingSettings settings = (ReportingSettings) unmarshaller.unmarshal(
                new File(defaultsDir, "reporting.xml"));

        var ds = settings.report.datasource;
        ds.type = "ds.dashboard";
        ds.scriptoptions.conncode = connectionId;
        ds.scriptoptions.scriptname = reportId + "-script.groovy";
        ds.sqloptions.conncode = connectionId;
        ds.sqloptions.scriptname = reportId + "-script.groovy";

        var tmpl = settings.report.template;
        tmpl.outputtype = "output.dashboard";
        tmpl.documentpath = "templates/reports/" + reportId + "/" + reportId + "-template.html";

        Marshaller marshaller = jc.createMarshaller();
        marshaller.setProperty(Marshaller.JAXB_FORMATTED_OUTPUT, true);
        try (OutputStream os = new FileOutputStream(targetPath)) {
            marshaller.marshal(settings, os);
        }
    }

    /**
     * Returns the HTML template content for a dashboard.
     *
     * @param reportId the dashboard slug
     * @return template HTML string, or {@code null} if not found
     */
    public String getTemplateHtml(String reportId) throws IOException {
        Path path = Paths.get(
            Utils.resolvePathAgainstPortableDir("templates/reports/" + reportId + "/" + reportId + "-template.html")
        );
        if (!Files.exists(path)) return null;
        return Files.readString(path, StandardCharsets.UTF_8);
    }

    private static void writeFile(String filePath, String content) throws IOException {
        Path path = Paths.get(filePath);
        Files.createDirectories(path.getParent());
        Files.writeString(path, content, StandardCharsets.UTF_8);
    }

    private static void writeIfPresent(String dir, String filename, String content) throws IOException {
        if (content != null && !content.isBlank()) {
            writeFile(dir + "/" + filename, content);
        }
    }

    /** Mirrors the TypeScript slugify() in ExportDialog.tsx. */
    private static String slugify(String text) {
        String s = text.toLowerCase()
                       .replaceAll("[^a-z0-9]+", "-")
                       .replaceAll("^-|-$", "");
        return s.substring(0, Math.min(50, s.length()));
    }
}
