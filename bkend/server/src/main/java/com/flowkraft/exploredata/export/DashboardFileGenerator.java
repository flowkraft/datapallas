package com.flowkraft.exploredata.export;

import com.fasterxml.jackson.core.util.DefaultIndenter;
import com.fasterxml.jackson.core.util.DefaultPrettyPrinter;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.ObjectWriter;
import com.flowkraft.reporting.dsl.common.BlockFormEmitter;
import com.flowkraft.reporting.dsl.common.BlockFormRules;
import org.commonmark.Extension;
import org.commonmark.ext.gfm.tables.TablesExtension;
import org.commonmark.parser.Parser;
import org.commonmark.renderer.html.HtmlRenderer;

import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Generates all dashboard sidecar files (HTML template, Groovy DSL configs,
 * JSON sidecars) from canvas widget state. Mirrors the TypeScript
 * {@code exportGenerator.ts} so that file generation moves fully server-side
 * and the client no longer needs to send generated content over the wire.
 *
 * <p>See {@link com.flowkraft.reporting.dsl.common.DSLPrinciplesReadme#iAmImportantReadme()}
 * for the DSL architecture principles + GOOD/BAD examples. Static init below
 * compile-pins this class to that readme.
 *
 * <p>Every Groovy-DSL output here goes through {@link BlockFormEmitter} —
 * NEVER hand-rolled {@code sb.append}. Each widget's DSL is built from its
 * canonical Map at displayConfig.dslConfig (Principle 4 — same Map that flows
 * to the canvas widget render).
 */
@SuppressWarnings("unchecked")
public class DashboardFileGenerator {

    static { com.flowkraft.reporting.dsl.common.DSLPrinciplesReadme.iAmImportantReadme(); }

    private static final ObjectMapper JSON = new ObjectMapper();

    // The JSON sidecars, indented the default way but always broken with "\n". Jackson's default
    // pretty printer breaks lines with the OS separator, so on Windows the exporter wrote CRLF and
    // its files differed from the shipped ones.
    static final ObjectWriter PRETTY_JSON = JSON
            .writer(new DefaultPrettyPrinter().withObjectIndenter(new DefaultIndenter("  ", "\n")));

    // Markdown → HTML for text-block widgets. GFM tables extension mirrors the
    // `remark-gfm` plugin the editor uses (react-markdown side), so published
    // output matches the canvas preview. Parser/renderer are thread-safe per
    // commonmark-java docs, so one shared instance is enough.
    private static final List<Extension> MARKDOWN_EXTENSIONS = List.of(TablesExtension.create());
    private static final Parser MARKDOWN_PARSER = Parser.builder().extensions(MARKDOWN_EXTENSIONS).build();
    private static final HtmlRenderer MARKDOWN_RENDERER = HtmlRenderer.builder().extensions(MARKDOWN_EXTENSIONS).build();

    public record GeneratedFiles(
        String templateHtml,
        String chartConfigGroovy,
        String tabulatorConfigGroovy,
        String pivotConfigGroovy,
        String slicerConfigGroovy,
        String parametersSpecGroovy,
        String valueConfigJson,
        String mapConfigJson,
        String sankeyConfigJson,
        String gaugeConfigJson,
        String trendConfigJson,
        String progressConfigJson,
        String detailConfigJson,
        String cubeWidgetsJson,
        /** The HTML of the widgets that draw themselves with their own, by their component id. */
        Map<String, String> ownHtml
    ) {}

    public static GeneratedFiles generate(
            List<Map<String, Object>> widgets,
            List<Map<String, Object>> parametersList,
            String reportId,
            String apiBaseUrl,
            String connectionId) throws Exception {
        return generate(widgets, parametersList, reportId, apiBaseUrl, connectionId, Map.of());
    }

    /**
     * @param dashboardSettings what belongs to the whole dashboard rather than one widget, as the
     *                          canvas's dashboard settings dialog stores it; empty means every default
     */
    public static GeneratedFiles generate(
            List<Map<String, Object>> widgets,
            List<Map<String, Object>> parametersList,
            String reportId,
            String apiBaseUrl,
            String connectionId,
            Map<String, Object> dashboardSettings) throws Exception {

        // Single source of truth (Principle 4): parametersConfig.parameters Map.
        // Serialize to canonical DSL text for the published spec file.
        List<Map<String, Object>> safeParams = parametersList != null ? parametersList : List.of();
        String parametersSpec = "";
        if (!safeParams.isEmpty()) {
            Map<String, Object> opts = new LinkedHashMap<>();
            opts.put("parameters", safeParams);
            parametersSpec = BlockFormEmitter.emit("reportParameters", opts, BlockFormRules.REPORTPARAMETERS);
        }

        return new GeneratedFiles(
            generateTemplate(widgets, !safeParams.isEmpty(), reportId, apiBaseUrl, rootAttributesOf(dashboardSettings)),
            codeOfAll(byType(widgets, "chart")),
            codeOfAll(byType(widgets, "tabulator")),
            codeOfAll(byType(widgets, "pivot")),
            codeOfAll(byType(widgets, "slicer")),
            parametersSpec,
            generateValueConfig(byType(widgets, "value")),
            // A map and a sankey have no DSL of their own, so `clicksFilter` - whether a click selects what it lands on, like a
            // slicer pick (`slicer-filters.ts`) - is one of their settings and travels with the others.
            generateNumberSidecar(byType(widgets, "map"),    "mapType", "region", "regionField", "latitudeField", "longitudeField",
                "palette", "colorScale", "legend", "clicksFilter", "geoJsonUrl", "geoJsonKey", "tileUrl", "attribution", "zoom", "center", "fitBounds"),
            generateNumberSidecar(byType(widgets, "sankey"), "sourceField", "targetField", "palette", "valueLabels", "clicksFilter", "nodePadding", "nodeWidth"),
            generateTileSidecar(byType(widgets, "gauge"),    "min", "max", "maxField", "bands", "higherIsWorse"),
            generateTileSidecar(byType(widgets, "trend"),    "dateField", "higherIsWorse"),
            generateTileSidecar(byType(widgets, "progress"), "goal", "goalField", "color"),
            generateDetailConfig(byType(widgets, "detail")),
            // The live cubes this dashboard declares - the file the runtime reads its cube, its
            // cube name and its connection from, and never from a request.
            LiveCubeWidgets.json(widgets, DashboardFileGenerator::componentId, connectionId),
            byType(widgets, "html").stream().filter(w -> !LiveCubeWidgets.isLive(w))
                .collect(Collectors.toMap(DashboardFileGenerator::componentId, DashboardFileGenerator::htmlOf, (one, same) -> one, LinkedHashMap::new))
        );
    }

    // ── HTML Template ─────────────────────────────────────────────────────────

    /** The named colour sets a chart can be drawn in, the ones rb-chart knows (#31, D5). */
    static final Set<String> NAMED_PALETTES = Set.of("warm", "cool", "pastel", "mono");

    /**
     * What the settings of the dashboard put on the root of its page, where every web component reads them
     * (`dashboard-values.ts`): how often it asks all its data again (#22, rb-report), the currency, decimals and short
     * numbers of the widgets that say none themselves, the language its numbers and dates are written in, and the
     * colour set of its charts (#31). One that says nothing, or something nobody can read, is not written: then it is
     * as it comes, never, plain, in the reader's own language, in the house colours.
     */
    static String rootAttributesOf(Map<String, Object> dashboardSettings) {
        Map<String, Object> settings = dashboardSettings == null ? Map.of() : dashboardSettings;
        StringBuilder out = new StringBuilder();
        attribute(out, "data-auto-refresh", wholeNumber(settings.get("autoRefreshMinutes"), 1, 24 * 60));
        attribute(out, "data-currency", worded(settings.get("currency"), "[A-Za-z]{3}"));
        attribute(out, "data-decimals", wholeNumber(settings.get("decimals"), 0, 10));
        attribute(out, "data-compact", Boolean.TRUE.equals(settings.get("compact")) ? "true" : null);
        attribute(out, "data-locale", worded(settings.get("locale"), "[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*"));
        attribute(out, "data-palette", settings.get("palette") instanceof String name && NAMED_PALETTES.contains(name) ? name : null);
        return out.toString();
    }

    private static void attribute(StringBuilder out, String name, Object value) {
        if (value != null) out.append(' ').append(name).append("=\"").append(value).append('"');
    }

    private static Integer wholeNumber(Object value, int least, int most) {
        if (!(value instanceof Number number)) return null;
        double v = number.doubleValue();
        return v >= least && v <= most && v == Math.floor(v) ? (int) v : null;
    }

    private static String worded(Object value, String shape) {
        return value instanceof String word && word.matches(shape) ? word : null;
    }

    private static String generateTemplate(List<Map<String, Object>> widgets,
                                           boolean hasParameters, String reportId, String apiBaseUrl,
                                           String rootAttributes) {
        List<Map<String, Object>> sorted = widgets.stream()
            .sorted(Comparator.comparingInt((Map<String, Object> w) -> gridInt(w, "y"))
                              .thenComparingInt(w -> gridInt(w, "x")))
            .collect(Collectors.toList());

        StringBuilder components = new StringBuilder();
        for (Map<String, Object> w : sorted) {
            String html = widgetHtml(w, reportId, apiBaseUrl);
            if (html != null && !html.isBlank()) {
                components.append(html).append("\n");
            }
        }

        // D11: one database picker for the page, where a page has a cube tile to write SQL for.
        // It is the tiles that say what there is to choose from, so a dashboard whose cubes show no
        // SQL draws the element and it shows nothing at all.
        String vendorHtml = sorted.stream().noneMatch(LiveCubeWidgets::isLive) ? "" :
            "    <div class=\"rb-page-bar\" id=\"pageBar\">\n" +
            "      <rb-sql-vendor id=\"pageSqlVendor\"></rb-sql-vendor>\n" +
            "    </div>";

        String paramsHtml = !hasParameters ? "" :
            String.format("    <div id=\"parameterBarContainer\" class=\"params-bar\">\n" +
                          "      <rb-parameters report-id=\"%s\" api-base-url=\"%s\" show-reload=\"true\" layout=\"bar\"></rb-parameters>\n" +
                          "    </div>", reportId, apiBaseUrl);

        // Every colour below is a daisyUI variable with the colour it used to be as its fallback, so
        // one dashboard file serves both places it is opened: inside a DataPallas page, where <html>
        // names a theme and the palette comes from it, and on somebody else's site or straight off
        // disk, where nothing names a theme and the page looks exactly as it did (D10).
        return "<meta charset=\"utf-8\">\n" +
               "<div class=\"rb-dashboard-root\"" + rootAttributes + ">\n" +
               "  <style>\n" +
               "    .rb-dashboard-root {\n" +
               "      all: initial;\n" +
               "      /* `all: initial` resets every inherited property, and color-scheme is one of them: the\n" +
               "         colours below put the page back, but the browser was left painting NATIVE controls on\n" +
               "         the light canvas. In a dark theme a <select>'s dropdown list came out white while its\n" +
               "         options kept the page's near-white text, so the list read as empty. The scheme follows\n" +
               "         the page again -- the page's, whichever it is, never a colour named here. */\n" +
               "      color-scheme: inherit;\n" +
               "      display: block;\n" +
               "      font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;\n" +
               "      box-sizing: border-box;\n" +
               "      color: var(--color-base-content, #1e293b);\n" +
               "      background: var(--color-base-200, #f8fafc);\n" +
               "      padding: 24px;\n" +
               "    }\n" +
               "    .rb-dashboard-root *, .rb-dashboard-root *::before, .rb-dashboard-root *::after {\n" +
               "      box-sizing: inherit;\n" +
               "    }\n" +
               "    .rb-dashboard-root .dashboard-grid {\n" +
               "      display: grid;\n" +
               "      grid-template-columns: repeat(12, 1fr);\n" +
               "      gap: 16px;\n" +
               "      grid-auto-rows: minmax(80px, auto);\n" +
               "    }\n" +
               "    .rb-dashboard-root .grid-item {\n" +
               "      background: var(--color-base-100, #ffffff);\n" +
               "      border: 1px solid var(--color-base-300, #e2e8f0);\n" +
               "      border-radius: 8px;\n" +
               "      padding: 16px;\n" +
               "      overflow: hidden;\n" +
               "    }\n" +
               "    .rb-dashboard-root .rb-chart-tile, .rb-dashboard-root .rb-table-tile,\n" +
               "    .rb-dashboard-root .rb-map-tile, .rb-dashboard-root .rb-sankey-tile {\n" +
               "      display: flex;\n" +
               "      flex-direction: column;\n" +
               "    }\n" +
               "    .rb-dashboard-root .rb-chart-tile > rb-chart, .rb-dashboard-root .rb-table-tile > rb-tabulator,\n" +
               "    .rb-dashboard-root .rb-table-tile > rb-pivot-table,\n" +
               "    .rb-dashboard-root .rb-map-tile > rb-map, .rb-dashboard-root .rb-sankey-tile > rb-sankey {\n" +
               "      flex: 1 1 auto;\n" +
               "      min-height: 0;\n" +
               "      position: relative;\n" +
               "    }\n" +
               "    .rb-dashboard-root .value-card {\n" +
               "      container-type: inline-size;\n" +
               "      display: flex;\n" +
               "      flex-direction: column;\n" +
               "      align-items: flex-start;\n" +
               "      justify-content: center;\n" +
               "      background: var(--color-base-100, #ffffff);\n" +
               "      border: 1px solid var(--color-base-300, #e2e8f0);\n" +
               "      border-radius: 10px;\n" +
               "      padding: 20px 24px;\n" +
               "      box-shadow: 0 1px 3px rgba(0,0,0,0.06), 0 1px 2px rgba(0,0,0,0.04);\n" +
               "      position: relative;\n" +
               "      overflow: hidden;\n" +
               "    }\n" +
               "    .rb-dashboard-root .value-card::before,\n" +
               "    .rb-dashboard-root .kpi-card::before {\n" +
               "      content: '';\n" +
               "      position: absolute;\n" +
               "      top: 0; left: 0; right: 0;\n" +
               "      height: 3px;\n" +
               "      background: var(--color-primary, #0f766e);\n" +
               "    }\n" +
               "    .rb-dashboard-root .kpi-card {\n" +
               "      display: flex;\n" +
               "      flex-direction: column;\n" +
               "      justify-content: center;\n" +
               "      background: var(--color-base-100, #ffffff);\n" +
               "      border: 1px solid var(--color-base-300, #e2e8f0);\n" +
               "      border-radius: 10px;\n" +
               "      box-shadow: 0 1px 3px rgba(0,0,0,0.06), 0 1px 2px rgba(0,0,0,0.04);\n" +
               "      position: relative;\n" +
               "      overflow: hidden;\n" +
               "    }\n" +
               "    /* The number and what stands under it, together in the middle; a gauge and the line of a trend take all the room there is. */\n" +
               "    .rb-dashboard-root .kpi-card > rb-gauge,\n" +
               "    .rb-dashboard-root .kpi-card > rb-trend {\n" +
               "      flex: 1 1 auto;\n" +
               "      min-height: 0;\n" +
               "    }\n" +
               "    .rb-dashboard-root .value-label {\n" +
               "      font-size: 11px;\n" +
               "      font-weight: 600;\n" +
               "      text-transform: uppercase;\n" +
               "      letter-spacing: 0.6px;\n" +
               "      line-height: 1.375;\n" +
               "      color: color-mix(in oklab, currentColor 70%, transparent);\n" +
               "      margin: 0 0 6px 0;\n" +
               "    }\n" +
               "    .rb-dashboard-root .value-figure {\n" +
               "      font-weight: 800;\n" +
               "      color: var(--color-primary, #064e3b);\n" +
               "      margin: 0;\n" +
               "      line-height: 1.1;\n" +
               "    }\n" +
               "    /* The figure fills its card and never leaves it: larger in a wide one, smaller for a long number,\n" +
               "       whose length rb-value says. A smaller one takes the same room: the names of cards beside each other\n" +
               "       stand in one line. */\n" +
               "    .rb-dashboard-root .value-figure rb-value {\n" +
               "      display: grid;\n" +
               "      align-content: center;\n" +
               "      min-height: calc(1.1 * clamp(28px, 10cqw, 48px));\n" +
               "      font-size: 28px;\n" +
               "      font-size: clamp(16px, min(max(28px, 10cqw), 155cqw / var(--rb-value-length, 1)), 48px);\n" +
               "      overflow-wrap: anywhere;\n" +
               "    }\n" +
               "    .rb-dashboard-root .text-block {\n" +
               "      font-size: 14px;\n" +
               "      line-height: 1.6;\n" +
               "      color: var(--color-base-content, #334155);\n" +
               "    }\n" +
               "    .rb-dashboard-root .text-block h1 { font-size: 1.75em; font-weight: 700; margin: 0 0 0.5em; color: var(--color-base-content, #0f172a); }\n" +
               "    .rb-dashboard-root .text-block h2 { font-size: 1.4em; font-weight: 700; margin: 0 0 0.5em; color: var(--color-base-content, #0f172a); }\n" +
               "    .rb-dashboard-root .text-block h3 { font-size: 1.15em; font-weight: 600; margin: 0 0 0.4em; color: var(--color-base-content, #0f172a); }\n" +
               "    .rb-dashboard-root .text-block p { margin: 0 0 0.75em; }\n" +
               "    .rb-dashboard-root .text-block ul { list-style: disc; padding-left: 1.5em; margin: 0 0 0.75em; }\n" +
               "    .rb-dashboard-root .text-block ol { list-style: decimal; padding-left: 1.5em; margin: 0 0 0.75em; }\n" +
               "    .rb-dashboard-root .text-block li { margin-bottom: 0.25em; }\n" +
               "    .rb-dashboard-root .text-block a { color: var(--color-primary, #2563eb); text-decoration: underline; }\n" +
               "    .rb-dashboard-root .text-block strong { font-weight: 600; }\n" +
               "    .rb-dashboard-root .text-block em { font-style: italic; }\n" +
               "    .rb-dashboard-root .text-block code { background: var(--color-base-200, #f1f5f9); padding: 0.1em 0.35em; border-radius: 3px; font-size: 0.9em; }\n" +
               "    .rb-dashboard-root .text-block pre { background: var(--color-base-200, #f1f5f9); padding: 0.75em; border-radius: 4px; overflow: auto; margin: 0 0 0.75em; }\n" +
               "    .rb-dashboard-root .text-block pre code { background: transparent; padding: 0; }\n" +
               "    .rb-dashboard-root .text-block table { border-collapse: collapse; width: 100%; margin: 0 0 0.75em; }\n" +
               "    .rb-dashboard-root .text-block th { border: 1px solid var(--color-base-300, #e2e8f0); padding: 0.4em 0.6em; background: var(--color-base-200, #f8fafc); font-weight: 600; text-align: left; }\n" +
               "    .rb-dashboard-root .text-block td { border: 1px solid var(--color-base-300, #e2e8f0); padding: 0.4em 0.6em; }\n" +
               "    .rb-dashboard-root .text-block blockquote { border-left: 3px solid var(--color-base-300, #e2e8f0); padding-left: 0.75em; color: var(--color-base-content, #64748b); margin: 0 0 0.75em; }\n" +
               "    .rb-dashboard-root .divider {\n" +
               "      border: none;\n" +
               "      border-top: 1px solid var(--color-base-300, #e2e8f0);\n" +
               "      margin: 8px 0;\n" +
               "    }\n" +
               "    .rb-dashboard-root .params-bar {\n" +
               "      margin-bottom: 20px;\n" +
               "    }\n" +
               "    .rb-dashboard-root .rb-page-bar {\n" +
               "      display: flex;\n" +
               "      justify-content: flex-end;\n" +
               "      margin-bottom: 12px;\n" +
               "    }\n" +
               // On paper (#22): what the page shows, not how it is driven - the page is white, no tile
               // is cut in two, and the page bar's controls stay off it. The filters keep their values
               // and lose their buttons (rb-parameters' own print rule), and so do the tile menus.
               "    @media print {\n" +
               "      .rb-dashboard-root { background: #ffffff; color: #000000; padding: 0; }\n" +
               "      .rb-dashboard-root .rb-page-bar { display: none !important; }\n" +
               "      .rb-dashboard-root .grid-item { break-inside: avoid; box-shadow: none; }\n" +
               "    }\n" +
               // A phone: one column, every tile its full width, in the order the grid reads (the
               // tiles come sorted by row, then column). The tiles place themselves inline, hence !important.
               "    @media (max-width: 640px) {\n" +
               "      .rb-dashboard-root { padding: 12px; }\n" +
               "      .rb-dashboard-root .dashboard-grid { grid-template-columns: 1fr; }\n" +
               "      .rb-dashboard-root .dashboard-grid > .grid-item { grid-column: 1 / -1 !important; grid-row: auto !important; }\n" +
               "    }\n" +
               "  </style>\n\n" +
               (vendorHtml.isBlank() ? "" : vendorHtml + "\n") +
               (paramsHtml.isBlank() ? "" : paramsHtml + "\n") +
               "  <div class=\"dashboard-grid\">\n" +
               components +
               "  </div>\n" +
               "</div>\n";
    }

    /** The widgets a title and a subtitle can sit over (#23): every one but a text, a line and a slicer, which names its column itself. */
    private static final Set<String> HEADED_TYPES = Set.of(
        "chart", "tabulator", "pivot", "value", "map", "sankey", "gauge", "trend", "progress", "detail", "html", "iframe");

    /** One number and its name: they write their title themselves, and a subtitle stands under the number. */
    private static final Set<String> TILE_TYPES = Set.of("value", "gauge", "trend", "progress");

    /**
     * A data widget's title and subtitle (#23), set in its Display tab, as the first lines of its
     * tile: {@code tileTitle-<component id>} and {@code tileSubtitle-<component id>}. A widget with
     * neither is written as it always was.
     */
    private static String withHeading(Map<String, Object> w, String id, String html) {
        if (html.isEmpty() || !(HEADED_TYPES.contains(str(w, "type")) || LiveCubeWidgets.isLive(w))) return html;
        Map<String, Object> dc = displayConfig(w);
        boolean isTile  = TILE_TYPES.contains(str(w, "type")) && !LiveCubeWidgets.isLive(w);
        String title    = isTile ? "" : strOr(dc, "widgetTitle", "").trim();
        String subtitle = strOr(dc, "widgetSubtitle", "").trim();
        if (title.isEmpty() && subtitle.isEmpty()) return html;
        StringBuilder heading = new StringBuilder();
        if (!title.isEmpty())
            heading.append(String.format(
                "      <div class=\"rb-tile-title\" id=\"tileTitle-%s\" style=\"font-size: 14px; font-weight: 600; margin: 0 0 2px 0;\">%s</div>\n",
                id, escapeHtml(title)));
        if (!subtitle.isEmpty())
            heading.append(String.format(
                "      <div class=\"rb-tile-subtitle\" id=\"tileSubtitle-%s\" style=\"font-size: 12px; opacity: 0.7; margin: %s;\">%s</div>\n",
                id, !isTile ? "0 0 8px 0" : str(w, "type").equals("value") ? "6px 0 0 0" : "0 8px", escapeHtml(subtitle)));
        if (isTile) {
            int close = html.lastIndexOf("    </div>");
            return html.substring(0, close) + heading + html.substring(close);
        }
        int open = html.indexOf(">\n");
        return open < 0 ? html : html.substring(0, open + 2) + heading + html.substring(open + 2);
    }

    /**
     * The words a data widget's tile shows when its query answers no rows (#30), set in its Display
     * tab, on the tile itself ({@code data-no-data}); rb-report shows them in the widget's place.
     * A widget with none set is written as it always was.
     */
    private static String withNoDataMessage(Map<String, Object> w, String html) {
        if (html.isEmpty() || !(HEADED_TYPES.contains(str(w, "type")) || LiveCubeWidgets.isLive(w))) return html;
        String message = strOr(displayConfig(w), "noDataMessage", "").trim();
        if (message.isEmpty()) return html;
        return html.replaceFirst("<div class=\"(grid-item[^\"]*)\"",
            Matcher.quoteReplacement("<div class=\"") + "$1"
                + Matcher.quoteReplacement("\" data-no-data=\"" + escapeHtml(message) + "\""));
    }

    private static String widgetHtml(Map<String, Object> w, String reportId, String apiBaseUrl) {
        return withNoDataMessage(w, withHeading(w, componentId(w), tileHtml(w, reportId, apiBaseUrl)));
    }

    /** What a page inside the dashboard is called for who does not see it: the site it is on, when it has no title. As the Canvas calls it. */
    private static String siteOf(String url) {
        try {
            java.net.URI at = java.net.URI.create(url);
            if (at.getHost() == null) return url;
            return at.getPort() < 0 ? at.getHost() : at.getHost() + ":" + at.getPort();
        } catch (IllegalArgumentException e) {
            return url;
        }
    }

    private static String tileHtml(Map<String, Object> w, String reportId, String apiBaseUrl) {
        String type  = str(w, "type");
        String id    = componentId(w);
        int    x     = gridInt(w, "x");
        int    y     = gridInt(w, "y");
        int    col   = gridInt(w, "w");
        int    row   = gridInt(w, "h");
        String attrs = String.format("report-id=\"%s\" api-base-url=\"%s\" component-id=\"%s\"", reportId, apiBaseUrl, id);
        // CSS Grid is 1-indexed, react-grid-layout x/y are 0-indexed → +1.
        // Explicit start positions (not just span) so the canvas layout is
        // preserved instead of the browser auto-flowing items left-to-right.
        String style = String.format(
            "grid-column: %d / span %d; grid-row: %d / span %d;",
            x + 1, col, y + 1, row);

        // Charts (<rb-chart>) have no intrinsic content height — Chart.js sizes
        // its canvas from the parent, the parent's auto-row sizes to canvas →
        // circular dependency resolves at Chart.js's ~300px default, far less
        // than the h spans intended. Emit an explicit min-height proportional
        // to the row span (80px per row matches grid-auto-rows' minimum) so the
        // chart fills its allotted vertical real estate. The chart itself is told to fill the tile
        // (`fill-height`, under its title and subtitle), as it does in the canvas: keeping its own
        // shape, it stood in the top of a tile its neighbours made taller. A table fills its tile the
        // same way and scrolls in it, however many rows it has, and so does a pivot. A map and a Sankey are drawn to
        // the room their heading leaves them.
        String chartStyle = style + String.format(" min-height: %dpx;", row * 80);

        // Show In Dashboard: this widget is the cube, whatever type the widget picker says. The
        // type only decides how the result under the field tree is drawn, and that travels in the
        // `display` of its -cube-widgets.json entry, not in the markup. The field tree needs the
        // height a chart needs, for the same reason: nothing here has an intrinsic one.
        if (LiveCubeWidgets.isLive(w))
            return String.format(
                "    <div class=\"grid-item\" style=\"%s\">\n      <rb-cube-renderer %s></rb-cube-renderer>\n    </div>",
                chartStyle, attrs);

        return switch (type) {
            case "chart" ->
                String.format("    <div class=\"grid-item rb-chart-tile\" style=\"%s\">\n      <rb-chart fill-height %s%s%s></rb-chart>\n    </div>", chartStyle, attrs, rowLimitAttr(w), drillFieldsAttr(w));
            case "tabulator" ->
                String.format("    <div class=\"grid-item rb-table-tile\" style=\"%s\">\n      <rb-tabulator fill-height %s%s%s></rb-tabulator>\n    </div>", chartStyle, attrs, rowLimitAttr(w), drillFieldsAttr(w));
            case "pivot" ->
                // The widget's question has summed up the rows already: the browser arranges them, as it does on the Canvas.
                String.format("    <div class=\"grid-item rb-table-tile\" style=\"%s\">\n      <rb-pivot-table engine=\"browser\" %s%s></rb-pivot-table>\n    </div>", chartStyle, attrs, rowLimitAttr(w));
            case "value" -> {
                String title = tileTitle(w);
                yield String.format(
                    "    <div class=\"grid-item value-card\" style=\"%s\">\n" +
                    "      <p class=\"value-label\" id=\"tileTitle-%s\">%s</p>\n" +
                    "      <p class=\"value-figure\"><rb-value %s></rb-value></p>\n" +
                    "    </div>", style, id,
                    escapeHtml(title.isEmpty() ? ReaderNames.of(strOr(displayConfig(w), "field", "")) : title), attrs);
            }
            case "map" ->
                String.format("    <div class=\"grid-item rb-map-tile\" style=\"%s\">\n      <rb-map %s%s></rb-map>\n    </div>", chartStyle, attrs, rowLimitAttr(w));
            case "sankey" ->
                String.format("    <div class=\"grid-item rb-sankey-tile\" style=\"%s\">\n      <rb-sankey %s%s></rb-sankey>\n    </div>", chartStyle, attrs, rowLimitAttr(w));
            case "gauge" ->
                String.format("    <div class=\"grid-item kpi-card\" style=\"%s\">\n      <rb-gauge %s></rb-gauge>\n    </div>", style, attrs);
            case "trend" ->
                String.format("    <div class=\"grid-item kpi-card\" style=\"%s\">\n      <rb-trend %s></rb-trend>\n    </div>", style, attrs);
            case "progress" ->
                String.format("    <div class=\"grid-item kpi-card\" style=\"%s\">\n      <rb-progress %s></rb-progress>\n    </div>", style, attrs);
            case "detail" ->
                String.format("    <div class=\"grid-item\" style=\"%s\">\n      <rb-detail %s%s></rb-detail>\n    </div>", style, attrs, rowLimitAttr(w));
            // Drawn to the room its heading leaves it. The style stands here, so that a page without one is the page it always was.
            case "html" ->
                String.format("    <div class=\"grid-item\" style=\"%s display: flex; flex-direction: column;\">\n" +
                    "      <rb-html %s%s style=\"flex: 1 1 auto; min-height: 0;\"></rb-html>\n    </div>", chartStyle, attrs, rowLimitAttr(w));
            case "text" -> {
                Map<String, Object> dc = displayConfig(w);
                String markdown = strOr(dc, "textContent", "");
                String html = MARKDOWN_RENDERER.render(MARKDOWN_PARSER.parse(markdown));
                // A text block is a tile like the others: widgetText-<its component id>.
                yield String.format(
                    "    <div class=\"grid-item\" style=\"%s\">\n      <div class=\"text-block\" id=\"widgetText-%s\">%s</div>\n    </div>",
                    style, id, html);
            }
            case "slicer" -> {
                yield String.format(
                    "    <div class=\"grid-item\" style=\"%s\">\n      <rb-slicer %s field=\"%s\"></rb-slicer>\n    </div>",
                    style, attrs, escapeHtml(slicerField(w)));
            }
            // A divider is a line between tiles, not a tile: no card behind it (background, border,
            // padding), so it does not read as an empty one; the line runs across the middle of its row.
            case "divider" ->
                String.format(
                    "    <div class=\"grid-item rb-divider-tile\" style=\"%s background: transparent; border: none; padding: 0; display: flex; align-items: center;\">\n      <hr class=\"divider\" style=\"width: 100%%;\" />\n    </div>",
                    style);
            case "iframe" -> {
                Map<String, Object> dc = displayConfig(w);
                String url = strOr(dc, "iframeUrl", "").trim();
                if (url.isEmpty()) yield "";
                String title = strOr(dc, "widgetTitle", "").trim();
                // Without a title the page fills its tile to the edges; with one it takes the room under it.
                yield String.format(
                    "    <div class=\"grid-item\" style=\"%s %s\">\n" +
                    "      <iframe src=\"%s\" title=\"%s\" sandbox=\"%s\" referrerpolicy=\"no-referrer\" loading=\"lazy\" style=\"width:100%%; %s border:0; display:block;\"></iframe>\n" +
                    "    </div>", style, title.isEmpty() ? "padding: 0;" : "display: flex; flex-direction: column;", escapeHtml(url),
                    escapeHtml(title.isEmpty() ? siteOf(url) : title),
                    escapeHtml(strOr(dc, "iframeSandbox", "allow-scripts allow-same-origin allow-popups allow-forms")),
                    title.isEmpty() ? "height:100%;" : "flex: 1; min-height: 0;");
            }
            default -> "";
        };
    }

    // ── Chart Config (Groovy DSL) ─────────────────────────────────────────────

    /** The code of the charts, the tables, the pivots or the slicers of a dashboard, one block for each; "" when it has none. */
    private static String codeOfAll(List<Map<String, Object>> widgets) {
        return widgets.stream().map(DashboardFileGenerator::codeOf).filter(code -> !code.isEmpty()).collect(Collectors.joining("\n\n"));
    }

    /**
     * The code a chart, a table, a pivot or a slicer is published with, written from its one source of truth, {@code displayConfig.dslConfig}
     * (Principle 4 in DSLPrinciplesReadme.java); "" for a widget of another type and for a slicer of nothing yet, which have no code.
     */
    static String codeOf(Map<String, Object> widget) {
        String id = componentId(widget);
        boolean isSaid = displayConfig(widget).get("dslConfig") instanceof Map<?, ?>;
        return switch (str(widget, "type")) {
            // A chart that was never opened on the Canvas has no settings yet.
            case "chart" -> BlockFormEmitter.emitNamed("chart", id, isSaid ? chartAsDrawn(widget) : Map.of("type", "bar"), BlockFormRules.CHART);
            case "tabulator" -> BlockFormEmitter.emitNamed("tabulator", id, tableAsDrawn(widget), BlockFormRules.TABULATOR);
            case "pivot" -> BlockFormEmitter.emitNamed("pivotTable", id, pivotAsDrawn(widget), BlockFormRules.PIVOT);
            case "slicer" -> slicerField(widget).isEmpty() ? ""
                : BlockFormEmitter.emitNamed("slicer", id, asMap(displayConfig(widget).get("dslConfig")), BlockFormRules.SLICER);
            default -> "";
        };
    }

    /** What a person wrote for a widget that draws itself with their own HTML; "" when nothing is written. */
    static String htmlOf(Map<String, Object> widget) {
        return strOr(displayConfig(widget), "html", "");
    }

    /** What a person knows a widget by: its title, else what it is and what it is about ({@code nameOfWidget} in {@code publish-check.ts}). */
    static String nameOf(Map<String, Object> widget) {
        String title = tileTitle(widget);
        String field = strOr(displayConfig(widget), "field", "");
        if (title.isEmpty() && !field.isEmpty()) title = ReaderNames.of(field);
        if (!title.isEmpty()) return "\"" + title + "\"";
        String type = str(widget, "type");
        String table = visualQueryTable(widget);
        return "the " + switch (type) {
            case "tabulator" -> "table";
            case "iframe" -> "web page";
            case "text" -> "text block";
            case "html" -> "HTML widget";
            default -> type;
        } + (table.isEmpty() || table.equals("your_sql") ? "" : " about " + table);
    }

    /** The parts of a date that come round again: the data has a number for each. */
    private static final Set<String> PARTS_OF_A_DATE = Set.of("day-of-week", "hour-of-day", "month-of-year", "quarter-of-year");

    /**
     * The chart's own DSL (Principle 4 in DSLPrinciplesReadme.java), with the parts of a date its question groups by under their
     * names: Monday, not 1. The Canvas draws the same ({@code chartDrawnWith} in {@code chart-mapping.ts}).
     */
    private static Map<String, Object> chartAsDrawn(Map<String, Object> widget) {
        Map<String, Object> out = new LinkedHashMap<>(asMap(displayConfig(widget).get("dslConfig")));
        Map<String, Object> data = asMap(out.get("data"));
        Map<String, Object> formats = new LinkedHashMap<>();
        askedUnits(widget).forEach((field, unit) -> {
            boolean isNamed = field.equals(data.get("labelField")) || field.equals(data.get("seriesField"));
            if (isNamed && PARTS_OF_A_DATE.contains(unit)) formats.put(field, Map.of("dateUnit", unit));
        });
        formats.putAll(asMap(out.get("columnFormats")));
        if (!formats.isEmpty()) out.put("columnFormats", formats);
        return out;
    }

    // ── Tabulator Config (Groovy DSL) ─────────────────────────────────────────

    // ── What is said of a column ─────────────────────────────────────────────

    /** The title of a column in {@link #saidOfColumns}, beside its other settings. */
    private static final String COLUMN_TITLE = "columnTitle";

    /** Those of how its cells are written; a table's column has a highlight, a total and a width too. */
    private static final Set<String> CELL_SETTINGS = Set.of("format", "currency", "decimals", "compact", "prefix", "suffix", "dateUnit");

    /**
     * What the author, or the cube, says of the columns of a widget, by column: its title and how its cells
     * are written ({@code format}, {@code currency}, {@code decimals}, ...), over how fine the question groups its dates.
     * What nobody said is not here: {@code <rb-tabulator>} and {@code <rb-detail>} read it off the column, on the Canvas
     * as on the published page. The Canvas hands them the same ({@code saidOfColumns} in {@code column-settings.ts}).
     */
    private static Map<String, Map<String, Object>> saidOfColumns(Map<String, Object> widget) {
        Map<String, Map<String, Object>> out = new LinkedHashMap<>();
        askedUnits(widget).forEach((field, unit) -> saidOf(out, field).put("dateUnit", unit));
        asMap(displayConfig(widget).get("columnSettings")).forEach((field, settings) ->
            asMap(settings).forEach((key, value) -> {
                if (value != null && !value.toString().isEmpty()) saidOf(out, field).put(key, value);
            }));
        return out;
    }

    /** How fine the question groups its dates, by the column of its answer ({@code askedFormats} in {@code column-settings.ts}). */
    private static Map<String, Object> askedUnits(Map<String, Object> widget) {
        Map<String, Object> out = new LinkedHashMap<>();
        Map<String, Object> question = questionOf(widget);
        boolean isCube = "cube".equals(question.get("kind"));
        Map<String, Object> picked = asMap(question.get("cubeSelection"));
        List<String> groups = !isCube ? listOfStr(question, "groupBy")
            : listOfStr(picked, "dimensions").stream().map(dimension -> dimension.split("\\.")[0]).toList();
        asMap(isCube ? picked.get("granularities") : question.get("groupByBuckets")).forEach((field, unit) -> {
            if (unit != null && groups.contains(field)) out.put(shownAs(question, field), unit);
        });
        return out;
    }

    private static Map<String, Object> saidOf(Map<String, Map<String, Object>> columns, String field) {
        return columns.computeIfAbsent(field, f -> new LinkedHashMap<>());
    }

    /**
     * The table's own DSL (Principle 4 in DSLPrinciplesReadme.java) with what is said of its columns ({@link #saidOfColumns})
     * and the sort of its question written into it, so the published page needs nothing else to read it, and the author can
     * read it and change it in the file afterwards. The Canvas draws the same ({@code tableDrawnWith} in {@code tabulator-mapping.ts}).
     */
    private static Map<String, Object> tableAsDrawn(Map<String, Object> widget) {
        Map<String, Object> out = new LinkedHashMap<>(asMap(displayConfig(widget).get("dslConfig")));
        // A table that says nothing of its columns shows every column the data has.
        if (!out.containsKey("options") && !out.containsKey("columns")) {
            Map<String, Object> settings = new LinkedHashMap<>();
            settings.put("layout", "fitColumns");
            settings.put("autoColumns", true);
            out.put("options", settings);
        }
        Map<String, Object> settings = new LinkedHashMap<>(asMap(out.get("options")));
        List<Map<String, Object>> sort = sortOfQuestion(widget);
        if (!sort.isEmpty()) settings.putIfAbsent("initialSort", sort);

        Map<String, Map<String, Object>> columns = saidOfColumns(widget);
        if (out.get("columns") instanceof List<?> listed && !listed.isEmpty()) {
            // A column list the author wrote is their own choice of what the table shows: the columns they listed (headed by
            // their `label`) get their settings and no column is added.
            out.put("columns", listed.stream()
                .map(column -> withSaid(asMap(column), columns.get(str(asMap(column), "field")), "label")).toList());
        } else {
            // With no list, the columns are made from the data, and what is known of each stands in the options, in Tabulator's
            // own words (headed by `title`), listed or keyed by field.
            Object given = settings.remove("autoColumnsDefinitions");
            List<Map<String, Object>> definitions = new ArrayList<>();
            if (given instanceof List<?> listed) listed.forEach(definition -> definitions.add(asMap(definition)));
            else asMap(given).forEach((field, definition) -> definitions.add(withField(field, asMap(definition))));
            columns.keySet().forEach(field -> {
                if (definitions.stream().noneMatch(definition -> field.equals(definition.get("field")))) definitions.add(withField(field, Map.of()));
            });
            if (!definitions.isEmpty()) settings.put("autoColumnsDefinitions", definitions.stream()
                .map(definition -> withSaid(definition, columns.get(str(definition, "field")), "title")).toList());
        }
        if (!settings.isEmpty()) out.put("options", settings);
        return out;
    }

    private static Map<String, Object> withField(String field, Map<String, Object> definition) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("field", field);
        out.putAll(definition);
        return out;
    }

    /** The question a widget asks in the Visual tab; none for SQL, a script or a widget without data. */
    private static Map<String, Object> visualQuery(Map<String, Object> widget) {
        Map<String, Object> source = asMap(widget.get("dataSource"));
        return "visual".equals(source.get("mode")) ? asMap(source.get("visualQuery")) : Map.of();
    }

    /**
     * What a widget asks, as far as clicks can say it: the Canvas writes down which question the SQL or the script of its author is, and
     * draws it like that question ({@code questionOf} in {@code widget-data.ts}). None for SQL that does more.
     */
    private static Map<String, Object> questionOf(Map<String, Object> widget) {
        return "visual".equals(str(asMap(widget.get("dataSource")), "mode")) ? visualQuery(widget) : asMap(widget.get("asks"));
    }

    /** The name a column of the question comes back under ({@code columnShownAs} in {@code sql-builder.ts}). */
    private static String shownAs(Map<String, Object> question, String column) {
        return strOr(asMap(question.get("names")), column, column);
    }

    /**
     * How a question is sorted, as the arrows of its table show it, the first key last, as Tabulator takes it. Groups nobody
     * sorted come in their own order, and not in another one each time ({@code sortOfQuestion} in {@code tabulator-mapping.ts}).
     */
    private static List<Map<String, Object>> sortOfQuestion(Map<String, Object> widget) {
        Map<String, Object> question = questionOf(widget);
        if ("cube".equals(question.get("kind")) || sortsByWhatIsLeftOut(question)) return List.of();
        List<Map<String, Object>> sort = new ArrayList<>();
        if (question.get("sort") instanceof List<?> keys)
            for (Object key : keys) sort.add(sortKey(shownAs(question, str(asMap(key), "column")), str(asMap(key), "direction")));
        if (sort.isEmpty()) listOfStr(question, "groupBy").forEach(column -> sort.add(sortKey(shownAs(question, column), "ASC")));
        Collections.reverse(sort);
        return sort;
    }

    /** Rows in the order of a column that is left out come in it, and no arrow of the table can say so. */
    private static boolean sortsByWhatIsLeftOut(Map<String, Object> question) {
        if (!(question.get("columns") instanceof List<?>) || !(question.get("sort") instanceof List<?> keys)) return false;
        if (!listOfStr(question, "groupBy").isEmpty() || question.get("summarize") instanceof List<?> sums && !sums.isEmpty()) return false;
        Set<String> shown = new HashSet<>(listOfStr(question, "columns"));
        if (question.get("computed") instanceof List<?> computed) computed.forEach(column -> shown.add(str(asMap(column), "name")));
        return keys.stream().anyMatch(key -> !shown.contains(str(asMap(key), "column")));
    }

    private static Map<String, Object> sortKey(String column, String direction) {
        Map<String, Object> key = new LinkedHashMap<>();
        key.put("column", column);
        key.put("dir", "DESC".equals(direction) ? "desc" : "asc");
        return key;
    }

    /** Where the SQL of a question stops, as {@code limitClause} in {@code sql-dialects.ts} writes it. */
    private static final Pattern ROW_LIMIT = Pattern.compile("^\\s*SELECT (?:DISTINCT )?TOP (\\d+) |\\n(?:LIMIT|FETCH FIRST) (\\d+)(?: ROWS ONLY)?\\s*$");

    /** How many rows its question reads at most: one that got as many says that they are the first ones. */
    private static String rowLimitAttr(Map<String, Object> widget) {
        if (visualQuery(widget).isEmpty())
            return questionOf(widget).get("limit") instanceof Number limit && limit.intValue() > 0 ? String.format(" row-limit=\"%d\"", limit.intValue()) : "";
        Matcher limit = ROW_LIMIT.matcher(str(asMap(widget.get("dataSource")), "generatedSql"));
        return limit.find() ? String.format(" row-limit=\"%s\"", limit.group(limit.group(1) != null ? 1 : 2)) : "";
    }

    /** One column of a table with what is said of it, which wins over what the DSL says, as it does on the Canvas. */
    private static Map<String, Object> withSaid(Map<String, Object> definition, Map<String, Object> said, String titleKey) {
        if (said == null) return definition;
        Map<String, Object> out = new LinkedHashMap<>(definition);
        said.forEach((key, value) -> out.put(COLUMN_TITLE.equals(key) ? titleKey : key, value));
        return out;
    }

    private static Map<String, Object> asMap(Object value) {
        return value instanceof Map<?, ?> map ? (Map<String, Object>) map : Map.of();
    }

    // ── Pivot Config (Groovy DSL) ─────────────────────────────────────────────

    /**
     * The pivot's own DSL (Principle 4 in DSLPrinciplesReadme.java) with what is said of its fields written into it, as in
     * {@link #tableAsDrawn}. A dashboard shows the table alone; {@code fieldList true} lets its readers rearrange it. The
     * Canvas draws the same ({@code pivotDrawnWith} in {@code pivot-mapping.ts}).
     */
    private static Map<String, Object> pivotAsDrawn(Map<String, Object> widget) {
        Map<String, Object> out = new LinkedHashMap<>(asMap(displayConfig(widget).get("dslConfig")));
        out.putIfAbsent("fieldList", false);
        putTitlesAndFormats(widget, out);
        return out;
    }

    /**
     * What is said of the columns of a widget ({@link #saidOfColumns}) in the two words {@code <rb-detail>} and
     * {@code <rb-pivot-table>} take it in: {@code columnTitles} and {@code columnFormats}. What the widget says itself in
     * these words stays, field by field, where the panel says nothing.
     */
    private static void putTitlesAndFormats(Map<String, Object> widget, Map<String, Object> out) {
        Map<String, Object> formats = new LinkedHashMap<>(asMap(out.get("columnFormats")));
        Map<String, Object> titles = new LinkedHashMap<>(asMap(out.get("columnTitles")));
        saidOfColumns(widget).forEach((field, said) -> {
            Object title = said.get(COLUMN_TITLE);
            if (title != null) titles.put(field, title);
            said.keySet().retainAll(CELL_SETTINGS);
            if (!said.isEmpty()) formats.put(field, said);
        });
        if (!formats.isEmpty()) out.put("columnFormats", formats);
        if (!titles.isEmpty()) out.put("columnTitles", titles);
    }

    // ── Value Config (JSON) ──────────────────────────────────────────────────

    /**
     * What rb-value reads ({@code ValueOptions}): the field, how its number is written and what stands
     * around it. The title is the published card's, above the component ({@link #widgetHtml}).
     */
    private static String generateValueConfig(List<Map<String, Object>> values) throws Exception {
        return generateJsonSidecar(values, TILE_NUMBER);
    }

    /** What every tile reads of its one number. */
    private static final String[] TILE_NUMBER = { "field", "format", "currency", "decimals", "compact", "prefix", "suffix" };

    /** What is said of the column of its number, the cube's name for it or the author's, else "" for the column's own name. */
    private static String numberTitle(Map<String, Object> widget) {
        Map<String, Object> dc = displayConfig(widget);
        return strOr(asMap(asMap(dc.get("columnSettings")).get(strOr(dc, "field", ""))), COLUMN_TITLE, "").trim();
    }

    /** What a tile is called: the title its author gave it, else what its number is called. */
    private static String tileTitle(Map<String, Object> widget) {
        return strOr(displayConfig(widget), "widgetTitle", numberTitle(widget)).trim();
    }

    /** The settings of a tile that draws its title itself: its number, its {@code label}, and those it has for itself. */
    private static Map<String, Object> tileEntry(Map<String, Object> widget, String... own) {
        Map<String, Object> entry = new LinkedHashMap<>();
        forward(displayConfig(widget), entry, TILE_NUMBER);
        String title = tileTitle(widget);
        if (!title.isEmpty()) entry.put("label", title);
        forward(displayConfig(widget), entry, own);
        return entry;
    }

    private static String generateTileSidecar(List<Map<String, Object>> tiles, String... own) throws Exception {
        if (tiles.isEmpty()) return "";
        Map<String, Object> out = new LinkedHashMap<>();
        for (Map<String, Object> w : tiles) out.put(componentId(w), tileEntry(w, own));
        return PRETTY_JSON.writeValueAsString(out) + "\n";
    }

    /** The settings of a map or a sankey: its number and what that is called, for its legend and its tooltips, and those it has for itself. */
    private static String generateNumberSidecar(List<Map<String, Object>> widgets, String... own) throws Exception {
        if (widgets.isEmpty()) return "";
        Map<String, Object> out = new LinkedHashMap<>();
        for (Map<String, Object> w : widgets) {
            Map<String, Object> entry = new LinkedHashMap<>();
            forward(displayConfig(w), entry, TILE_NUMBER);
            String label = numberTitle(w);
            if (!label.isEmpty()) entry.put("label", label);
            forward(displayConfig(w), entry, own);
            out.put(componentId(w), entry);
        }
        return PRETTY_JSON.writeValueAsString(out) + "\n";
    }

    // ── Generic JSON Sidecar ──────────────────────────────────────────────────

    /**
     * The detail tile's sidecar: the columns it hides and their order, the row it opens on, and what is said of its columns
     * ({@link #saidOfColumns}): their titles and how their cells are written.
     */
    private static String generateDetailConfig(List<Map<String, Object>> details) throws Exception {
        if (details.isEmpty()) return "";
        Map<String, Object> out = new LinkedHashMap<>();
        for (Map<String, Object> w : details) {
            Map<String, Object> cfg = displayConfig(w);
            Map<String, Object> entry = new LinkedHashMap<>();
            forward(cfg, entry, "hiddenColumns", "columnOrder", "rowIndex", "currency");
            putTitlesAndFormats(w, entry);
            out.put(componentId(w), entry);
        }
        return PRETTY_JSON.writeValueAsString(out) + "\n";
    }

    /** The settings of these names that say something, as they are. */
    private static void forward(Map<String, Object> settings, Map<String, Object> entry, String... keys) {
        for (String key : keys) {
            Object value = settings.get(key);
            if (value != null && !value.toString().isEmpty()) entry.put(key, value);
        }
    }

    private static String generateJsonSidecar(List<Map<String, Object>> widgets, String... forwardKeys) throws Exception {
        if (widgets.isEmpty()) return "";
        Map<String, Object> out = new LinkedHashMap<>();
        for (Map<String, Object> w : widgets) {
            Map<String, Object> entry = new LinkedHashMap<>();
            forward(displayConfig(w), entry, forwardKeys);
            out.put(componentId(w), entry);
        }
        return PRETTY_JSON.writeValueAsString(out) + "\n";
    }

    // ── Internal helpers ──────────────────────────────────────────────────────

    private static List<Map<String, Object>> byType(List<Map<String, Object>> widgets, String type) {
        return widgets.stream()
            .filter(w -> type.equals(w.get("type")))
            .collect(Collectors.toList());
    }

    /** Must match {@code ScriptAssembler.componentId()} — semantic slug + short suffix when inferrable. */
    private static String componentId(Map<String, Object> widget) {
        String type    = str(widget, "type");
        String id      = str(widget, "id");
        String stripped = id.replaceFirst("^w-", "");
        String slug    = inferSemanticSlug(type, widget);
        if (slug.isEmpty()) return type + "_" + stripped;
        int lastDash = stripped.lastIndexOf('-');
        String suffix = lastDash >= 0 ? stripped.substring(lastDash + 1) : stripped;
        return type + "_" + slug + "_" + suffix;
    }

    /**
     * The field one slicer filters by, from the canonical DSL Map
     * ({@code displayConfig.dslConfig}, Principle 4 of DSLPrinciplesReadme), and its label the same way.
     *
     * <p>Mirrored in {@code ScriptAssembler} - the two have to name a slicer the same way, because one
     * writes the element and the other the block that fills it.
     */
    private static String slicerField(Map<String, Object> widget) {
        return displayConfig(widget).get("dslConfig") instanceof Map<?, ?> dsl && dsl.get("field") instanceof String said ? said.strip() : "";
    }

    /** The label one slicer shows, from the same Map; "" when the author left it to the field. */
    private static String slicerLabel(Map<String, Object> widget) {
        return displayConfig(widget).get("dslConfig") instanceof Map<?, ?> dsl && dsl.get("label") instanceof String said ? said.strip() : "";
    }

    private static String inferSemanticSlug(String type, Map<String, Object> widget) {
        Map<String, Object> dc = displayConfig(widget);
        // Primary: field/table name derived from data binding — most precise
        String raw = switch (type) {
            case "value"       -> strOr(dc, "field",        "");
            case "tabulator"   -> visualQueryTable(widget);
            case "slicer" -> slicerField(widget);
            case "gauge"       -> strOr(dc, "field",        "");
            case "trend"       -> strOr(dc, "dateField",    "");
            case "sankey"      -> strOr(dc, "sourceField",  "");
            default            -> "";
        };
        if (!raw.isBlank()) return slugify(raw);
        // Fallback: user-provided title/label — semantic because the user chose it
        String label = switch (type) {
            case "value"       -> strOr(dc, "widgetTitle",     "");
            case "slicer" -> slicerLabel(widget);
            case "gauge"       -> strOr(dc, "widgetTitle",     "");
            case "trend"       -> strOr(dc, "widgetTitle",     "");
            default            -> "";
        };
        return label.isBlank() ? "" : slugify(label);
    }

    private static String slugify(String s) {
        return s.toLowerCase().replaceAll("[^a-z0-9]+", "_").replaceAll("(^_+|_+$)", "");
    }

    private static String str(Map<String, Object> map, String key) {
        Object v = map.get(key);
        return v != null ? String.valueOf(v) : "";
    }

    private static String strOr(Map<String, Object> map, String key, String def) {
        Object v = map.get(key);
        if (v instanceof String s && !s.isBlank()) return s;
        return def;
    }

    private static Map<String, Object> displayConfig(Map<String, Object> widget) {
        Object dc = widget.get("displayConfig");
        return dc instanceof Map<?, ?> m ? (Map<String, Object>) m : Map.of();
    }

    private static int gridInt(Map<String, Object> widget, String field) {
        Object gp = widget.get("gridPosition");
        if (gp instanceof Map<?, ?> m) {
            Object v = m.get(field);
            if (v instanceof Number n) return n.intValue();
        }
        return 0;
    }

    private static List<String> listOfStr(Map<String, Object> map, String key) {
        Object v = map.get(key);
        if (v instanceof List<?> l) {
            return l.stream().filter(Objects::nonNull).map(Object::toString).collect(Collectors.toList());
        }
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

    /**
     * The group columns a click on this widget names, when the canvas kept the rows behind its bars
     * or rows (#21): {@code drill-fields="channel"}, which {@code drill-through.ts} reads to open them.
     * Nothing at all for every other widget, so a dashboard with none is written as it always was.
     */
    private static String drillFieldsAttr(Map<String, Object> widget) {
        if (!(widget.get("dataSource") instanceof Map<?, ?> source))
            return "";
        Object rowsSql = source.get("rowsSql");
        if (!"visual".equals(source.get("mode")) || !(rowsSql instanceof String sql) || sql.isBlank())
            return "";
        if (!(source.get("rowsFields") instanceof List<?> fields) || fields.isEmpty())
            return "";
        String names = fields.stream().map(String::valueOf).collect(Collectors.joining(","));
        return " drill-fields=\"" + escapeHtml(names) + "\"";
    }

    private static String escapeHtml(String s) {
        return s.replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;")
                .replace("\"", "&quot;")
                .replace("'", "&#39;");
    }
}
