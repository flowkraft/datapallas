package com.flowkraft.reporting.dsl;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

import org.codehaus.groovy.control.CompilerConfiguration;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.flowkraft.reporting.dsl.chart.ChartOptions;
import com.flowkraft.reporting.dsl.chart.ChartOptionsParser;
import com.flowkraft.reporting.dsl.chart.ChartOptionsScript;
import com.flowkraft.reporting.dsl.common.BlockFormEmitter;
import com.flowkraft.reporting.dsl.common.BlockFormRules;
import com.flowkraft.reporting.dsl.slicer.SlicerOptionsScript;
import com.flowkraft.reporting.dsl.pivottable.PivotTableOptionsScript;
import com.flowkraft.reporting.dsl.tabulator.TabulatorOptions;
import com.flowkraft.reporting.dsl.tabulator.TabulatorOptionsParser;
import com.sourcekraft.documentburster.common.reportparameters.ParamRef;
import com.sourcekraft.documentburster.common.reportparameters.ReportParameter;
import com.sourcekraft.documentburster.common.reportparameters.ReportParametersHelper;

import groovy.lang.Binding;
import groovy.lang.GroovyShell;

/**
 * Full round-trip tests for the DataPallas DSL emitter across all 5 widget types.
 *
 * <h2>Why these tests exist</h2>
 * <p>The parser tests ({@link TabulatorOptionsParserTest}, {@link ChartOptionsParserTest}, etc.)
 * cover only one direction: hand-crafted DSL text → Map. Nothing tested the emitter direction.
 * The D21 Playwright test caught the {@code formatterParams} bug because it exercised the
 * complete lifecycle: canvas author → publish → GET /config → Jackson serialize. A JUnit could
 * have caught it earlier if it tested emit → re-parse → compare.
 *
 * <h2>Coverage strategy (most bang for the test)</h2>
 * <p>For each widget type there are two tests:
 * <ol>
 *   <li><b>D21 simulation</b> — the g-dashboard sample, and beside it the DSL that exposes real production scenarios:
 *       money-formatted tabulator columns, chart color arrays, pivot sorting, full slicer
 *       surface, parameters with SQL-driven select. These are the scenarios where bugs hurt first.</li>
 *   <li><b>Parameterized over the canonical showcase file</b> — the shipped {@code *-examples-*.groovy}
 *       files that cover the full API surface of each underlying library (tabulator.info, Chart.js,
 *       react-pivottable). Catches any future emitter regression for any property combination in
 *       one parameterized sweep. No property names are enumerated — coverage comes from the example
 *       files, which grow as the API grows.</li>
 * </ol>
 *
 * <h2>What a passing test proves</h2>
 * <p>Each test asserts:
 * <ul>
 *   <li>Map equality: emit → re-parse produces the <em>same</em> options Map.</li>
 *   <li>Jackson-serializability: no Closure or delegate leaks through to the serialized DTO.</li>
 * </ul>
 * A Closure leak (the D21 bug class) fails both assertions loudly.
 *
 * @see com.flowkraft.reporting.dsl.common.DSLPrinciplesReadme#iAmImportantReadme()
 */
public class DslFullRoundTripTest {

    static { com.flowkraft.reporting.dsl.common.DSLPrinciplesReadme.iAmImportantReadme(); }

    // Maven sets user.dir to the module directory (bkend/server) during test runs.
    private static Path sampleFile(String relativePath) {
        return Paths.get(System.getProperty("user.dir"))
            .resolve("../../asbl/src/main/external-resources/db-template/config/samples/" + relativePath)
            .normalize();
    }

    // ═════════════════════════════════════════════════════════════════════════════
    // TABULATOR
    // ═════════════════════════════════════════════════════════════════════════════

    /** A table whose author says everything by hand, the money formatter with its {@code formatterParams} among it:
     *  what exposed the Closure leak. */
    private static final String G_DASHBOARD_TABULATOR_DSL =
        "tabulator('topCustomers') {\n" +
        "  options {\n" +
        "    layout \"fitColumns\"\n" +
        "  }\n" +
        "  columns {\n" +
        "    column { label \"Company\"; field \"company\"; headerFilter \"input\"; widthGrow 2 }\n" +
        "    column { label \"Country\"; field \"country\"; headerFilter \"list\" }\n" +
        "    column { label \"Contact\"; field \"contact\" }\n" +
        "    column { label \"Orders\"; field \"orders\"; hozAlign \"right\"; sorter \"number\" }\n" +
        "    column { label \"Revenue\"; field \"revenue\"; hozAlign \"right\"; sorter \"number\"; formatter \"money\"; formatterParams([thousand: ',', symbol: '$', precision: 2]) }\n" +
        "  }\n" +
        "}";

    /**
     * The tabulator DSL that exposed the Closure leak.
     *
     * <p>Before the fix, {@code formatterParams([...])} was emitted as a closure block.
     * Re-parse then stored a {@code Closure} instead of a {@code Map} in the
     * {@code ColumnDelegate}, causing Jackson to explode with "No serializer found
     * for {@code ColumnDelegate}" on the {@code GET /config} response.
     *
     * <p>This test proves the fix: {@code formatterParams} must survive as a
     * {@code Map}, not morph into a {@code Closure}, across the full
     * parse → emit → re-parse → serialize lifecycle.
     */
    @Test
    public void roundTrip_gDashboardTopCustomers() throws Exception {

        TabulatorOptions parsed1 = TabulatorOptionsParser.parseGroovyTabulatorDslCode(G_DASHBOARD_TABULATOR_DSL);
        @SuppressWarnings("unchecked")
        Map<String, Object> opts = parsed1.getNamedOptions().get("topCustomers");
        assertNotNull(opts, "namedOptions must contain 'topCustomers'");

        String emitted = BlockFormEmitter.emitNamed("tabulator", "topCustomers", opts,
                                                     BlockFormRules.TABULATOR);

        TabulatorOptions parsed2 = TabulatorOptionsParser.parseGroovyTabulatorDslCode(emitted);
        @SuppressWarnings("unchecked")
        Map<String, Object> opts2 = parsed2.getNamedOptions().get("topCustomers");
        assertNotNull(opts2, "re-parsed namedOptions must contain 'topCustomers'");

        assertEquals(opts, opts2, "Options map must be identical after round-trip");

        @SuppressWarnings("unchecked")
        List<Map<String, Object>> cols = (List<Map<String, Object>>) opts2.get("columns");
        assertEquals(5, cols.size());
        Object fp = cols.get(4).get("formatterParams");
        assertInstanceOf(Map.class, fp,
            "formatterParams must be a Map after round-trip — a Closure means the emitter wrote a closure block");
        assertEquals(Map.of("thousand", ",", "symbol", "$", "precision", 2), fp);

        assertDoesNotThrow(() -> new ObjectMapper().writeValueAsString(opts2),
            "Round-tripped options must be Jackson-serializable — Closure delegates cause depth-limit explosions");
    }

    /**
     * Parameterized round-trip over every named block in the canonical tabulator showcase file.
     *
     * <p>The showcase covers all tabulator.info column and table properties used in real
     * dashboards: formatters, editors, validators, sorters, responsive layout, header filters,
     * etc. Because {@code ColumnDelegate} uses only {@code methodMissing}, these properties
     * all flow through the same generic path — one failing example names the broken property
     * combination precisely. Any new tabulator.info API surface added to the showcase file
     * is automatically covered by this test without code changes here.
     */
    @ParameterizedTest(name = "tabulator — {0}")
    @MethodSource("allTabExamples")
    @SuppressWarnings("unchecked")
    public void roundTrip_allTabExamples(String name, Map<String, Object> opts) throws Exception {

        String emitted = BlockFormEmitter.emitNamed("tabulator", name, opts,
                                                     BlockFormRules.TABULATOR);

        TabulatorOptions reparsed = TabulatorOptionsParser.parseGroovyTabulatorDslCode(emitted);
        Map<String, Object> opts2 = reparsed.getNamedOptions().get(name);
        assertNotNull(opts2, "Re-parsed namedOptions must contain '" + name + "'");

        assertEquals(opts, opts2, "Round-trip failed for tabulator example '" + name + "'");

        assertDoesNotThrow(() -> new ObjectMapper().writeValueAsString(opts2),
            "Jackson serialization failed for tabulator example '" + name + "'");
    }

    static Stream<Arguments> allTabExamples() {
        Path file = sampleFile("_frend/tab-examples/tab-examples-tabulator-config.groovy");
        try {
            String code = Files.readString(file);
            TabulatorOptions all = TabulatorOptionsParser.parseGroovyTabulatorDslCode(code);
            return all.getNamedOptions().entrySet().stream()
                .map(e -> Arguments.of(e.getKey(), e.getValue()));
        } catch (Exception e) {
            throw new RuntimeException("Failed to load tab-examples fixture: " + file, e);
        }
    }

    // ═════════════════════════════════════════════════════════════════════════════
    // CHART
    // ═════════════════════════════════════════════════════════════════════════════

    /**
     * D21 chart simulation — the two charts from the g-dashboard sample, and the four of the CFO dashboard.
     *
     * <p>{@code arAging} of the CFO dashboard is a chart with a multi-element {@code backgroundColor}
     * list. Before the {@code BuilderBlock("dataset", true)} fix, this list was emitted as
     * {@code backgroundColor '#a', '#b', ...} (varargs). {@code DatasetDelegate.methodMissing}
     * then stored only {@code args[0]}, silently truncating the colour array.
     * After the fix, it is emitted as {@code backgroundColor(['#a', '#b', ...])} and the full
     * list survives.
     */
    @Test
    public void roundTrip_gDashboardCharts() throws Exception {
        Map<String, Map<String, Object>> namedOpts = new LinkedHashMap<>(parseChartRawNamed(
            Files.readString(sampleFile("g-dashboard/g-dashboard-chart-config.groovy"))));
        Map<String, Map<String, Object>> cfo = parseChartRawNamed(
            Files.readString(sampleFile("_frend/dashboard-cfo/dashboard-cfo-chart-config.groovy")));
        cfo.forEach((name, opts) -> namedOpts.put("cfo " + name, opts));

        for (Map.Entry<String, Map<String, Object>> e : namedOpts.entrySet()) {
            String name = e.getKey();
            Map<String, Object> opts = e.getValue();

            String emitted = BlockFormEmitter.emitNamed("chart", name, opts, BlockFormRules.CHART);
            Map<String, Map<String, Object>> reparsed = parseChartRawNamed(emitted);
            Map<String, Object> opts2 = reparsed.get(name);
            assertNotNull(opts2, "Re-parsed chart must contain '" + name + "'");

            assertEquals(opts, opts2,
                "Round-trip failed for chart '" + name + "'");
            assertDoesNotThrow(() -> new ObjectMapper().writeValueAsString(opts2),
                "Jackson serialization failed for chart '" + name + "'");
        }

        // Targeted check: the 4 colors of the CFO dashboard's receivables must survive intact.
        // datasets lives inside the nested data { } block (Chart.js canonical shape).
        @SuppressWarnings("unchecked")
        Map<String, Object> dataBlock =
            (Map<String, Object>) namedOpts.get("cfo arAging").get("data");
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> datasets = (List<Map<String, Object>>) dataBlock.get("datasets");
        @SuppressWarnings("unchecked")
        List<String> colors = (List<String>) datasets.get(0).get("backgroundColor");
        assertEquals(4, colors.size(),
            "All 4 backgroundColor colors must survive round-trip — varargs would truncate to 1");
    }

    /**
     * Parameterized round-trip over every named block in the canonical Chart.js showcase file.
     *
     * <p>The showcase covers 11 chart types and their Chart.js configuration options: line, bar,
     * grouped bar, stacked bar, pie, doughnut, horizontal bar, area, bubble, polar area, radar.
     * Because {@code DatasetDelegate} uses only {@code methodMissing} for all Chart.js dataset
     * properties, any new Chart.js API surface added to the showcase is automatically covered
     * without hardcoding property names here.
     */
    @ParameterizedTest(name = "chart — {0}")
    @MethodSource("allChartExamples")
    public void roundTrip_allChartExamples(String name, Map<String, Object> opts) throws Exception {

        String emitted = BlockFormEmitter.emitNamed("chart", name, opts, BlockFormRules.CHART);
        Map<String, Map<String, Object>> reparsed = parseChartRawNamed(emitted);
        Map<String, Object> opts2 = reparsed.get(name);
        assertNotNull(opts2, "Re-parsed chart must contain '" + name + "'");

        assertEquals(opts, opts2,
            "Round-trip failed for chart example '" + name + "'");
        assertDoesNotThrow(() -> new ObjectMapper().writeValueAsString(opts2),
            "Jackson serialization failed for chart example '" + name + "'");
    }

    static Stream<Arguments> allChartExamples() {
        Path file = sampleFile("_frend/charts-examples/charts-examples-chart-config.groovy");
        try {
            Map<String, Map<String, Object>> named = parseChartRawNamed(Files.readString(file));
            return named.entrySet().stream().map(e -> Arguments.of(e.getKey(), e.getValue()));
        } catch (Exception e) {
            throw new RuntimeException("Failed to load chart-examples fixture: " + file, e);
        }
    }

    /**
     * "Clicks filter the dashboard" survives the trip through the DSL text.
     *
     * <p>A chart, a table and a map each carry one tick that says a click on them selects the value
     * it stands for. The tick is a setting of the widget, kept in the widget's own DSL, so the
     * Display tab has to hand it back unchanged - otherwise a dashboard stops cross-filtering the
     * moment its author opens the editor and saves.
     *
     * <p>A chart and a table both have {@code clicksFilter} as a keyword of their own. A map's
     * configuration is JSON and has no DSL text to lose it in.
     */
    @Test
    public void roundTrip_clicksFilter() throws Exception {
        Map<String, Object> chart = parseChartRawNamed(
            "chart('ordersByChannel') {\n" +
            "  type 'bar'\n" +
            "  clicksFilter true\n" +
            "  data { labelField 'channel'; datasets { dataset { field 'orders' } } }\n" +
            "}").get("ordersByChannel");
        assertEquals(Boolean.TRUE, chart.get("clicksFilter"), "the chart's tick is parsed");

        String emittedChart = BlockFormEmitter.emitNamed("chart", "ordersByChannel", chart,
                                                          BlockFormRules.CHART);
        assertEquals(chart, parseChartRawNamed(emittedChart).get("ordersByChannel"),
            "a chart's `clicksFilter` survives the round trip");

        Map<String, Object> table = TabulatorOptionsParser.parseGroovyTabulatorDslCode(
            "tabulator('orders') {\n" +
            "  clicksFilter true\n" +
            "  columns { column { field 'channel'; label 'Channel' } }\n" +
            "}").getNamedOptions().get("orders");
        assertEquals(Boolean.TRUE, table.get("clicksFilter"), "the table's tick is parsed");

        String emittedTable = BlockFormEmitter.emitNamed("tabulator", "orders", table,
                                                          BlockFormRules.TABULATOR);
        assertEquals(table, TabulatorOptionsParser.parseGroovyTabulatorDslCode(emittedTable)
                .getNamedOptions().get("orders"),
            "a table's `clicksFilter` survives the round trip");
    }

    /** The colour set an author picks for one chart travels in that chart's own DSL. */
    @Test
    public void roundTrip_chartPalette() throws Exception {
        Map<String, Object> chart = parseChartRawNamed(
            "chart('ordersByChannel') {\n" +
            "  type 'bar'\n" +
            "  palette 'warm'\n" +
            "  data { labelField 'channel'; datasets { dataset { field 'orders' } } }\n" +
            "}").get("ordersByChannel");
        assertEquals("warm", chart.get("palette"), "the chart's colour set is parsed");

        String emitted = BlockFormEmitter.emitNamed("chart", "ordersByChannel", chart,
                                                     BlockFormRules.CHART);
        assertEquals(chart, parseChartRawNamed(emitted).get("ordersByChannel"),
            "a chart's `palette` survives the round trip");

        ChartOptions read = ChartOptionsParser.parseGroovyChartDslCode(
            "chart('ordersByChannel') {\n" +
            "  type 'bar'\n" +
            "  palette 'warm'\n" +
            "  data { labelField 'channel'; datasets { dataset { field 'orders' } } }\n" +
            "}");
        assertEquals("warm", read.getNamedOptions().get("ordersByChannel").toConfigMap().get("palette"),
            "and the chart the page is given carries it");
    }

    /** How a chart writes its numbers, and the currency of a table's money, travel in their own DSL. */
    @Test
    public void roundTrip_numberFormat() throws Exception {
        String written = "chart('revenueByMonth') {\n" +
            "  type 'bar'\n" +
            "  format 'currency'\n" +
            "  currency 'EUR'\n" +
            "  decimals 0\n" +
            "  compact true\n" +
            "  data { labelField 'month'; datasets { dataset { field 'revenue' } } }\n" +
            "}";
        Map<String, Object> chart = parseChartRawNamed(written).get("revenueByMonth");
        assertEquals(chart, parseChartRawNamed(BlockFormEmitter.emitNamed("chart", "revenueByMonth", chart,
                BlockFormRules.CHART)).get("revenueByMonth"), "a chart's number format survives the round trip");

        ChartOptions read = ChartOptionsParser.parseGroovyChartDslCode(written).getNamedOptions().get("revenueByMonth");
        assertEquals(Map.of("format", "currency", "currency", "EUR", "decimals", 0, "compact", true), read.getSettings());

        Map<String, Object> table = TabulatorOptionsParser.parseGroovyTabulatorDslCode(
            "tabulator('orders') {\n" +
            "  currency 'EUR'\n" +
            "  columns { column { field 'total'; format 'currency'; decimals 0 } }\n" +
            "}").getNamedOptions().get("orders");
        assertEquals("EUR", table.get("currency"), "the table's currency is parsed");
        assertEquals(table, TabulatorOptionsParser.parseGroovyTabulatorDslCode(
                BlockFormEmitter.emitNamed("tabulator", "orders", table, BlockFormRules.TABULATOR))
                .getNamedOptions().get("orders"), "a table's currency survives the round trip");
    }

    /** A table's totals, its search, the columns it hides, their order and their highlights survive the trip. */
    @Test
    public void roundTrip_tableTotalsColumnsSearchAndHighlights() throws Exception {
        // The Map the Canvas's Display tab writes, as it hands it to the emitter.
        Map<String, Object> settings = new java.util.LinkedHashMap<>();
        settings.put("columnDefaults", Map.of("headerFilter", "input"));
        settings.put("autoColumns", true);
        settings.put("initialSort", List.of(Map.of("column", "total", "dir", "desc")));
        settings.put("autoColumnsDefinitions", List.of(Map.of("field", "total", "highlight", Map.of("kind", "bars"), "total", "avg"),
                Map.of("field", "n", "highlight", Map.of("kind", "above", "value", 100, "color", "green"), "width", 120)));
        Map<String, Object> table = Map.of("totals", true, "hiddenColumns", List.of("id"), "columnOrder", List.of("n", "total"),
                "options", settings);

        String emitted = BlockFormEmitter.emitNamed("tabulator", "orders", table, BlockFormRules.TABULATOR);
        Map<String, Object> back = TabulatorOptionsParser.parseGroovyTabulatorDslCode(emitted).getNamedOptions().get("orders");
        assertEquals(table, back, "the table's own keys survive the round trip:\n" + emitted);
        assertDoesNotThrow(() -> new ObjectMapper().writeValueAsString(back));
    }

    /**
     * What a chart of a report's rows needs and Chart.js has no word for: its order, how many of them, the goal, the
     * numbers on the bars. They stand beside `type`, and `<rb-chart>` is handed them under the same names.
     */
    @Test
    public void roundTrip_chartSettings() throws Exception {
        String dsl =
            "chart('ordersByChannel') {\n" +
            "  type 'bar'\n" +
            "  sort 'largest'\n" +
            "  topN 10\n" +
            "  others true\n" +
            "  stacked true\n" +
            "  valueLabels true\n" +
            "  goal 1500.5\n" +
            "  goalLabel 'Plan 2026'\n" +
            "  data { labelField 'channel'; datasets { dataset { field 'orders' } } }\n" +
            "}";
        Map<String, Object> chart = parseChartRawNamed(dsl).get("ordersByChannel");
        String emitted = BlockFormEmitter.emitNamed("chart", "ordersByChannel", chart, BlockFormRules.CHART);
        assertEquals(chart, parseChartRawNamed(emitted).get("ordersByChannel"),
            "the chart's own settings survive the round trip:\n" + emitted);

        Map<String, Object> read = ChartOptionsParser.parseGroovyChartDslCode(dsl)
            .getNamedOptions().get("ordersByChannel").toConfigMap();
        assertEquals(List.of("type", "labelField", "sort", "topN", "others", "stacked", "valueLabels", "goal",
            "goalLabel", "datasets"), List.copyOf(read.keySet()), "and the chart the page is given carries them");
        assertEquals("largest", read.get("sort"));
        assertEquals(10, read.get("topN"));
        assertEquals(0, new java.math.BigDecimal("1500.5").compareTo((java.math.BigDecimal) read.get("goal")));
    }

    /** The settings that name a column of the rows, and the stack drawn as shares of the whole. */
    @Test
    public void roundTrip_chartSettingsThatNameAColumn() throws Exception {
        String dsl =
            "chart('budget') {\n" +
            "  type 'bubble'\n" +
            "  stacked 'percent'\n" +
            "  goalField 'budget'\n" +
            "  bubbleSizeField 'orders'\n" +
            "  valueLabels 'percent'\n" +
            "  total 'Net change'\n" +
            "  trendLine true\n" +
            "  data { labelField 'month'; datasets { dataset { field 'actual' } } }\n" +
            "}";
        Map<String, Object> chart = parseChartRawNamed(dsl).get("budget");
        assertEquals("percent", chart.get("stacked"));
        assertEquals("budget", chart.get("goalField"));
        assertEquals("orders", chart.get("bubbleSizeField"));
        assertEquals("percent", chart.get("valueLabels"));
        assertEquals("Net change", chart.get("total"));
        assertEquals(true, chart.get("trendLine"));
        String emitted = BlockFormEmitter.emitNamed("chart", "budget", chart, BlockFormRules.CHART);
        assertEquals(chart, parseChartRawNamed(emitted).get("budget"));
    }

    // ═════════════════════════════════════════════════════════════════════════════
    // PIVOT TABLE
    // ═════════════════════════════════════════════════════════════════════════════

    /**
     * D21 pivot simulation — the {@code orderExplorer} pivot from the g-dashboard sample.
     *
     * <p>Exercises: {@code rows}, {@code cols}, {@code values}, the aggregation and type words,
     * row ordering. Simple but real — the exact config shipped with DataPallas.
     */
    @Test
    public void roundTrip_gDashboardPivot() throws Exception {
        Path file = sampleFile("g-dashboard/g-dashboard-pivot-config.groovy");
        String dsl = Files.readString(file);
        Map<String, Map<String, Object>> namedOpts = parsePivotRawNamed(dsl);

        for (Map.Entry<String, Map<String, Object>> e : namedOpts.entrySet()) {
            String name = e.getKey();
            Map<String, Object> opts = e.getValue();

            String emitted = BlockFormEmitter.emitNamed("pivotTable", name, opts,
                                                         BlockFormRules.PIVOT);
            Map<String, Map<String, Object>> reparsed = parsePivotRawNamed(emitted);
            Map<String, Object> opts2 = reparsed.get(name);
            assertNotNull(opts2, "Re-parsed pivot must contain '" + name + "'");

            assertEquals(opts, opts2,
                "Round-trip failed for g-dashboard pivot '" + name + "'");
            assertDoesNotThrow(() -> new ObjectMapper().writeValueAsString(opts2),
                "Jackson serialization failed for pivot '" + name + "'");
        }
    }

    /**
     * Parameterized round-trip over every named block in the canonical pivot showcase file.
     *
     * <p>The showcase covers every pivot keyword: multi-dimension rows/cols, the aggregations
     * ({@code sum}, {@code average}, {@code countUnique}, {@code sumOverSum}, ...), the types
     * ({@code table}, {@code heatmap}, {@code groupedBarChart}, {@code lineChart}, ...),
     * {@code exclude}, and the {@code options} block with sorters, derived attributes and
     * hidden fields — the emitter writes {@code exclude { }} and {@code options { }} as blocks.
     */
    @ParameterizedTest(name = "pivot — {0}")
    @MethodSource("allPivotExamples")
    public void roundTrip_allPivotExamples(String name, Map<String, Object> opts) throws Exception {

        String emitted = BlockFormEmitter.emitNamed("pivotTable", name, opts,
                                                     BlockFormRules.PIVOT);
        Map<String, Map<String, Object>> reparsed = parsePivotRawNamed(emitted);
        Map<String, Object> opts2 = reparsed.get(name);
        assertNotNull(opts2, "Re-parsed pivot must contain '" + name + "'");

        assertEquals(opts, opts2,
            "Round-trip failed for pivot example '" + name + "'");
        assertDoesNotThrow(() -> new ObjectMapper().writeValueAsString(opts2),
            "Jackson serialization failed for pivot example '" + name + "'");
    }

    /** A column of the data may be called anything: a phrase, a word of Groovy, a name with a quote in it. */
    @Test
    public void roundTrip_columnsOfAnyName() throws Exception {
        Map<String, Object> opts = Map.of(
            "columnTitles", Map.of("Total amount", "Revenue", "class", "Class", "amount", "It's the amount"),
            "columnFormats", Map.of("owner", Map.of("format", "currency", "decimals", 0)),
            "exclude", Map.of("Order's status", List.of("Cancelled", "Returned")));
        String emitted = BlockFormEmitter.emitNamed("pivotTable", "p1", opts, BlockFormRules.PIVOT);
        assertEquals(opts, parsePivotRawNamed(emitted).get("p1"), emitted);
    }

    static Stream<Arguments> allPivotExamples() {
        Path file = sampleFile("_frend/piv-examples/piv-examples-pivot-config.groovy");
        try {
            Map<String, Map<String, Object>> named = parsePivotRawNamed(Files.readString(file));
            return named.entrySet().stream().map(e -> Arguments.of(e.getKey(), e.getValue()));
        } catch (Exception e) {
            throw new RuntimeException("Failed to load piv-examples fixture: " + file, e);
        }
    }

    // ═════════════════════════════════════════════════════════════════════════════
    // SLICER
    // ═════════════════════════════════════════════════════════════════════════════

    /**
     * Slicer full-surface round-trip — exercises all 9 properties in one shot.
     *
     * <p>Slicer has a strict, fixed API (no {@code methodMissing}) — every property has an
     * explicit setter. The key round-trip risk is the {@code defaultValue} list: the emitter
     * must emit it as varargs ({@code defaultValue 'Germany', 'France'}) so the
     * {@code defaultValue(String...)} parser method accepts it. This test verifies every
     * property survives, with particular focus on {@code defaultValue} preserving all elements.
     *
     * <p>DSL mirrors the canonical slicer usage from the docs and the D21 g-dashboard
     * country parameter.
     */
    @Test
    public void roundTrip_slicerFullSurface() throws Exception {
        String dsl =
            "slicer('countryFilter') {\n" +
            "  field 'ShipCountry'\n" +
            "  label 'Country'\n" +
            "  sort 'asc'\n" +
            "  maxValues 500\n" +
            "  showSearch true\n" +
            "  showCount true\n" +
            "  defaultValue 'Germany', 'France', 'Spain'\n" +
            "  control 'multiselect'\n" +
            "  height '300px'\n" +
            "}";

        Map<String, Map<String, Object>> namedOpts = parseSlicerRawNamed(dsl);
        Map<String, Object> opts = namedOpts.get("countryFilter");
        assertNotNull(opts, "namedOptions must contain 'countryFilter'");
        assertEquals(3, ((List<?>) opts.get("defaultValue")).size(),
            "All 3 defaultValue values must be present after first parse");

        String emitted = BlockFormEmitter.emitNamed("slicer", "countryFilter", opts,
                                                     BlockFormRules.SLICER);

        Map<String, Map<String, Object>> reparsed = parseSlicerRawNamed(emitted);
        Map<String, Object> opts2 = reparsed.get("countryFilter");
        assertNotNull(opts2, "Re-parsed slicer must contain 'countryFilter'");

        assertEquals(opts, opts2, "All 9 slicer properties must survive round-trip");
        assertDoesNotThrow(() -> new ObjectMapper().writeValueAsString(opts2),
            "Jackson serialization failed for slicer");
    }

    /**
     * The other two shapes a slicer is written in, round-tripped (owner decisions 19 and 20):
     * the name alone, where the name IS the field, and {@code control 'select'} for a slicer that
     * holds one value at a time.
     *
     * <p>Both matter to the Display tab: the panel hands the canonical Map to {@code /serialize},
     * the author edits the text, {@code /parse} hands a Map back, and a property that did not
     * survive that trip is a setting the author loses by opening the editor.
     */
    @Test
    public void roundTrip_slicerNameIsTheFieldAndSingleSelect() throws Exception {
        // The name alone: no `field` line at all.
        Map<String, Object> bare = parseSlicerRawNamed("slicer('channel')").get("channel");
        assertNotNull(bare, "`slicer('channel')` alone is a slicer");
        assertEquals("channel", bare.get("field"), "the name is the field");

        String emittedBare = BlockFormEmitter.emitNamed("slicer", "channel", bare,
                                                         BlockFormRules.SLICER);
        assertEquals(bare, parseSlicerRawNamed(emittedBare).get("channel"),
            "a name-only slicer survives the round trip");

        // One value at a time, and a default to start on.
        String dsl =
            "slicer('stage') {\n" +
            "  control 'select'\n" +
            "  defaultValue 'Negotiation'\n" +
            "}";
        Map<String, Object> opts = parseSlicerRawNamed(dsl).get("stage");
        assertEquals("select", opts.get("control"));
        assertEquals(List.of("Negotiation"), opts.get("defaultValue"));
        assertEquals("stage", opts.get("field"));

        String emitted = BlockFormEmitter.emitNamed("slicer", "stage", opts, BlockFormRules.SLICER);
        assertEquals(opts, parseSlicerRawNamed(emitted).get("stage"),
            "`control` and a one-value `defaultValue` survive the round trip");
    }

    // ═════════════════════════════════════════════════════════════════════════════
    // REPORT PARAMETERS
    // ═════════════════════════════════════════════════════════════════════════════

    /**
     * Parameters round-trip: the {@link BlockFormRules#REPORTPARAMETERS} rule writes one
     * {@code parameter('id') { }} block per parameter, one keyword per line; a {@code {name: x}}
     * bound as the bare {@code x}; fixed choices as a {@code choices { choice v, 'label' }} block.
     * The parameters parser reads it back to the same values.
     */
    @Test
    public void roundTrip_gDashboardParameters() throws Exception {
        // given the canvas's parameters, flat, in the order the DSL writes them
        Map<String, Object> from = new LinkedHashMap<>();
        from.put("id", "dateFrom");
        from.put("type", "date");
        from.put("label", "From");
        from.put("defaultValue", "{dataToday:minus 90 days}");
        from.put("required", true);
        from.put("max", Map.of("name", "dateTo"));
        from.put("control", "date");
        Map<String, Object> to = new LinkedHashMap<>();
        to.put("id", "dateTo");
        to.put("type", "date");
        to.put("description", "");
        to.put("min", Map.of("name", "dateFrom"));
        Map<String, Object> topN = new LinkedHashMap<>();
        topN.put("id", "topN");
        topN.put("type", "integer");
        topN.put("label", "Top N");
        topN.put("defaultValue", "10");
        topN.put("control", "select");
        topN.put("choices", List.of(Map.of("value", 5, "label", "5"), Map.of("value", 10, "label", "Ten")));
        Map<String, Object> country = new LinkedHashMap<>();
        country.put("id", "country");
        country.put("type", "string");
        country.put("control", "select");
        country.put("choices", "SELECT '-- All --' AS value UNION ALL SELECT DISTINCT ShipCountry FROM Orders");
        country.put("searchable", true);
        Map<String, Object> opts = Map.of("parameters", List.of(from, to, topN, country));

        // when it is written as DSL
        String emitted = BlockFormEmitter.emit("reportParameters", opts, BlockFormRules.REPORTPARAMETERS);

        // then it is the block form, empty values left out
        assertEquals(String.join("\n",
            "reportParameters {",
            "  parameter('dateFrom') {",
            "    type 'date'",
            "    label 'From'",
            "    defaultValue '{dataToday:minus 90 days}'",
            "    required true",
            "    max dateTo",
            "    control 'date'",
            "  }",
            "  parameter('dateTo') {",
            "    type 'date'",
            "    min dateFrom",
            "  }",
            "  parameter('topN') {",
            "    type 'integer'",
            "    label 'Top N'",
            "    defaultValue '10'",
            "    control 'select'",
            "    choices {",
            "      choice 5",
            "      choice 10, 'Ten'",
            "    }",
            "  }",
            "  parameter('country') {",
            "    type 'string'",
            "    control 'select'",
            "    choices 'SELECT \\'-- All --\\' AS value UNION ALL SELECT DISTINCT ShipCountry FROM Orders'",
            "    searchable true",
            "  }",
            "}",
            ""), emitted);

        // and it parses back to the same values
        List<ReportParameter> params = ReportParametersHelper.parseGroovyParametersDslCode(emitted);
        assertEquals(4, params.size());
        ReportParameter p = params.get(0);
        assertEquals("dateFrom", p.id);
        assertEquals("date", p.type);
        assertEquals("{dataToday:minus 90 days}", p.defaultValue);
        assertEquals(Boolean.TRUE, p.required);
        assertEquals("dateTo", ((ParamRef) p.max).name);
        assertEquals("dateFrom", ((ParamRef) params.get(1).min).name);
        assertEquals(List.of(Map.of("value", 5, "label", "5"), Map.of("value", 10, "label", "Ten")), params.get(2).choices);
        assertEquals(country.get("choices"), params.get(3).choices);
        assertEquals(Boolean.TRUE, params.get(3).searchable);
    }

    // ═════════════════════════════════════════════════════════════════════════════
    // Private parse helpers — call DSL scripts directly to get raw Maps
    // (bypassing the parser DTOs so emitter input and output shapes are comparable)
    // ═════════════════════════════════════════════════════════════════════════════

    private static Map<String, Map<String, Object>> parseChartRawNamed(String dslCode) throws Exception {
        Binding b = new Binding();
        CompilerConfiguration cfg = new CompilerConfiguration();
        cfg.setScriptBaseClass(ChartOptionsScript.class.getName());
        GroovyShell shell = new GroovyShell(ChartOptionsScript.class.getClassLoader(), b, cfg);
        ChartOptionsScript script = (ChartOptionsScript) shell.parse(dslCode);
        script.setBinding(b);
        script.run();
        return script.getNamedOptions();
    }

    private static Map<String, Map<String, Object>> parsePivotRawNamed(String dslCode) throws Exception {
        Binding b = new Binding();
        CompilerConfiguration cfg = new CompilerConfiguration();
        cfg.setScriptBaseClass(PivotTableOptionsScript.class.getName());
        GroovyShell shell = new GroovyShell(PivotTableOptionsScript.class.getClassLoader(), b, cfg);
        PivotTableOptionsScript script = (PivotTableOptionsScript) shell.parse(dslCode);
        script.setBinding(b);
        script.run();
        return script.getNamedOptions();
    }

    private static Map<String, Map<String, Object>> parseSlicerRawNamed(String dslCode) throws Exception {
        Binding b = new Binding();
        CompilerConfiguration cfg = new CompilerConfiguration();
        cfg.setScriptBaseClass(SlicerOptionsScript.class.getName());
        GroovyShell shell = new GroovyShell(SlicerOptionsScript.class.getClassLoader(), b, cfg);
        SlicerOptionsScript script = (SlicerOptionsScript) shell.parse(dslCode);
        script.setBinding(b);
        script.run();
        return script.getNamedOptions();
    }
}
