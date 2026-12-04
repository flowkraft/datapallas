package com.flowkraft.reporting.dtos;

import java.util.List;
import java.util.Map;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.databind.JsonNode;

import com.sourcekraft.documentburster.common.reportparameters.ReportParameter;

/**
 * Complete report configuration returned to web components.
 * Server is the single source of truth - client just displays.
 */
public class ReportFullConfigDto {
    
    /** Report folder name (e.g., "sales-summary") */
    public String reportId;
    
    /** Display name from settings.xml */
    public String reportName;
    
    /** Data source type (e.g., "ds-csvfile", "ds-database") */
    public String dsInputType;
    
    /** Relative path to settings.xml */
    public String configurationFilePath;
    
    /** Parameters parsed from {reportId}-report-parameters-spec.groovy */
    public List<ReportParameter> parameters;
    
    /** Tabulator options parsed from {reportId}-tabulator-config.groovy */
    public Map<String, Object> tabulatorOptions;
    
    /** Chart options parsed from {reportId}-chart-config.groovy */
    public Map<String, Object> chartOptions;
    
    /** Pivot table options parsed from {reportId}-pivot-config.groovy */
    public Map<String, Object> pivotTableOptions;

    /** Slicer options parsed from {reportId}-slicer-config.groovy */
    public Map<String, Object> slicerOptions;

    /** Map options parsed from {reportId}-map-config.json.
     *  Unlike the other widget configs this is plain JSON (no DSL) — map has
     *  no callback surface, so Groovy buys us nothing. Shape mirrors the
     *  `options` prop of <rb-map>: { mapType, region, dimension, metric,
     *  latField, lonField, colorScale, tileUrl, geoJsonUrl, zoom, center }. */
    public Map<String, Object> mapOptions;

    /** Sankey, gauge, trend, progress, detail options — same JSON-sidecar pattern
     *  as map. Each viz reads its own {reportId}-{viz}-config.json file.
     *  Single-block form: top-level keys are option names.
     *  Named-blocks form: top-level keys are componentIds, values are options. */
    public Map<String, Object> sankeyOptions;
    public Map<String, Object> gaugeOptions;
    public Map<String, Object> trendOptions;
    public Map<String, Object> progressOptions;
    public Map<String, Object> detailOptions;

    /** Raw DSL source code for display/copy */
    public String tabulatorDsl;
    public String chartDsl;
    public String pivotTableDsl;
    public String slicerDsl;
    public String parametersDsl;
    /** Raw JSON source for the map config — served to UI for Configuration tab. */
    public String mapConfigJson;
    /** Raw JSON sources for the new viz sidecars (Configuration tab). */
    public String sankeyConfigJson;
    public String gaugeConfigJson;
    public String trendConfigJson;
    public String progressConfigJson;
    public String detailConfigJson;

    /** Named options for aggregator reports (componentId → options) */
    public Map<String, Map<String, Object>> namedTabulatorOptions;
    public Map<String, Map<String, Object>> namedChartOptions;
    public Map<String, Map<String, Object>> namedPivotTableOptions;
    public Map<String, Map<String, Object>> namedSlicerOptions;
    public Map<String, Map<String, Object>> namedMapOptions;
    public Map<String, Map<String, Object>> namedSankeyOptions;
    public Map<String, Map<String, Object>> namedGaugeOptions;
    public Map<String, Map<String, Object>> namedTrendOptions;
    public Map<String, Map<String, Object>> namedProgressOptions;
    public Map<String, Map<String, Object>> namedDetailOptions;

    /** Value/Number widget options parsed from {reportId}-value-config.json.
     *  Same named-blocks shape as the other JSON sidecars:
     *  single-block: top-level keys are option names (field, format, label, …).
     *  Named-blocks: top-level keys are componentIds, values are options. */
    public Map<String, Object> valueOptions;
    public Map<String, Map<String, Object>> namedValueOptions;
    /** Raw JSON source for the value config — served to UI for Configuration tab. */
    public String valueConfigJson;

    /** Which visualizations are configured */
    public boolean hasTabulator;
    public boolean hasChart;
    public boolean hasPivotTable;
    public boolean hasSlicer;
    public boolean hasParameters;
    public boolean hasMap;
    public boolean hasSankey;
    public boolean hasGauge;
    public boolean hasTrend;
    public boolean hasProgress;
    public boolean hasDetail;
    public boolean hasValue;

    /**
     * Pivot engine mode: "browser" (download all data, aggregate client-side)
     * or "server" (aggregate server-side on DuckDB/ClickHouse, send only results).
     * Only relevant when hasPivotTable=true.
     */
    public String pivotEngineMode = "browser";  // default

    /**
     * The parameter values the link or token this config was fetched with forces, if any.
     * Present only for a request authorised by a locking share link or embed token, so that
     * &lt;rb-parameters&gt; can show a locked parameter as fixed instead of letting the viewer
     * change something the server is going to overwrite anyway. Null for a signed-in caller.
     * The server override on /data is the guard; this is only so the viewer is not misled.
     */
    public Map<String, Object> lockedParams;

    /** Output type from reporting.xml (e.g., "output.html", "output.dashboard") */
    public String outputType;

    /** Raw HTML template content for dashboard mode (only populated when outputType = "output.dashboard") */
    public String dashboardTemplate;

    /**
     * The questions this dashboard was written to answer, as its {@code <reportId>-stories.json}
     * holds them - {@code [{id, question, text, params, check}]} - read as it is and passed through.
     * A cube's hints travel with its metadata the same way.
     *
     * Absent, not null, when the report's folder holds no stories file: every dashboard that has
     * none answers exactly as it did before. &lt;rb-dashboard show-stories&gt; is the only reader.
     */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public JsonNode stories;

    /**
     * The day a date range's presets count from ("last 30 days", "year to date"): the data's today on
     * the report's connection, the day a {@code {dataToday}} default is read against. Absent unless a
     * parameter is drawn as a {@code date-range}, and when the connection has no such day - the
     * filter bar then counts from the browser's own date.
     */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public String dataToday;
}
