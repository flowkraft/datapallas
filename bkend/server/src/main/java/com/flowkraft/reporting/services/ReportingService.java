package com.flowkraft.reporting.services;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import com.flowkraft.samples.SamplesFrendOnlyService;

import com.flowkraft.reports.ReportsService;
import com.flowkraft.common.AppPaths;
import com.flowkraft.cubes.CubeDataToday;
import com.flowkraft.cubes.CubeDates;
import com.flowkraft.cubes.DashboardParameters;
import com.flowkraft.queries.ConnectionFactory;
import com.flowkraft.queries.SqlOptionRows;
import com.flowkraft.queries.WidgetHtml;
import com.flowkraft.queries.WidgetLimits;
import com.flowkraft.queries.services.QueriesService;
import com.flowkraft.reporting.dtos.ReportFullConfigDto;
import com.flowkraft.reporting.dsl.chart.ChartOptionsParser;
import com.sourcekraft.documentburster.common.db.DatabaseConnectionManager;
import com.sourcekraft.documentburster.common.db.ReportDataResult;
import com.sourcekraft.documentburster.common.db.SqlExecutor;
import com.flowkraft.reporting.dsl.pivottable.PivotTableOptionsParser;
import com.flowkraft.reporting.dsl.slicer.SlicerOptionsParser;
import com.sourcekraft.documentburster.common.reportparameters.BuiltinVariables;
import com.sourcekraft.documentburster.common.reportparameters.ReportParameter;
import com.sourcekraft.documentburster.common.reportparameters.ReportParametersHelper;
import com.flowkraft.jobs.services.ParamRowsCsv;
import com.sourcekraft.documentburster.common.settings.Settings;
import com.sourcekraft.documentburster.common.settings.model.ConfigurationFileInfo;
import com.flowkraft.reporting.dsl.tabulator.TabulatorOptionsParser;
import com.sourcekraft.documentburster.job.CliJob;
import com.sourcekraft.documentburster.utils.CsvUtils;
import com.sourcekraft.documentburster.utils.FreemarkerRenderingUtils;

@Service
public class ReportingService {

	private static final Logger log = LoggerFactory.getLogger(ReportingService.class);

	@Autowired
	ReportsService settingsService;

	@Autowired
	SamplesFrendOnlyService samplesFrendOnlyService;

	@Autowired
	private WidgetLimits widgetLimits = WidgetLimits.NONE;

	@Autowired
	WidgetHtml widgetHtml;

	/** The data's today, read from the data. Held as a field so a test can pin the day. */
	private CubeDataToday cubeDataToday = new CubeDataToday();

	/** The test seam of {@link CubeDataToday}: a pinned day, so the checks' numbers stay true. */
	void useDataToday(CubeDataToday dataToday) {
		this.cubeDataToday = dataToday;
	}

	public ReportDataResult fetchData(String configurationFilePath, Map<String, String> parameters, boolean testMode)
			throws Exception {
		return fetchData(configurationFilePath, parameters, testMode, 0);
	}

	/** The same, holding every statement the report runs to {@code timeoutSeconds}; 0 lets them run. */
	public ReportDataResult fetchData(String configurationFilePath, Map<String, String> parameters, boolean testMode,
			int timeoutSeconds) throws Exception {
		CliJob cliJob = new CliJob(configurationFilePath);

		parameters = withRequiredValues(parameters, specBeside(configurationFilePath));
		if (parameters != null && parameters.values().stream().anyMatch(CubeDates::mentions))
			parameters = withRelativeDays(parameters, connectionCodeOf(configurationFilePath));
		return cliJob.doFetchData(parameters, testMode, timeoutSeconds);
	}

	/**
	 * The filter values a report runs with, each relative date among them ({@code {dataToday:minus 2
	 * months, endOf month}}) turned into the day it names on the report's connection.
	 *
	 * <p>A link or a story may carry such a token: the filter bar takes it from the URL as a date
	 * default would hold it and leaves expanding it to the server. A default is expanded before the
	 * dashboard is served ({@link #resolveRelativeParameterDefaults}) and the Canvas expands a value
	 * before it binds it; a published report's script reads the values the request carries, so it is
	 * done here - for {@code /data} and for a pivot of a report alike - or the script reads the token
	 * itself and every tile fails. Values without a token, and a report with no connection, go on as
	 * they came.
	 */
	public Map<String, String> withRelativeDays(Map<String, String> parameters, String connectionCode) {

		if (parameters == null || connectionCode == null || connectionCode.isEmpty()
				|| parameters.values().stream().noneMatch(CubeDates::mentions))
			return parameters;

		LocalDate dataToday = cubeDataToday.ofDashboards(connectionCode);
		Map<String, String> resolved = new LinkedHashMap<>(parameters);
		resolved.replaceAll((name, value) -> CubeDates.resolve(value, dataToday));
		return resolved;
	}

	/**
	 * The filter values a report runs with, each required filter the request left out or empty
	 * given the default its spec declares.
	 *
	 * <p>A required filter always has a value: the filter bar does not apply without one, and the
	 * published script writes a required filter's lines with no "off" version, because such a line
	 * need not be a whole condition (ScriptAssembler). A request can still come without the value: a
	 * tile asking before the filter bar has set it, a link, another program calling {@code /data}. Its
	 * default is what such a request means - the value the filter bar opens on - so it is filled in
	 * here, before the relative days are resolved ({@code {dataToday:startOf year}} is a default like
	 * any other). A required filter with no value and no default is a question the report cannot
	 * answer: refused, naming the filter, with a 400.
	 *
	 * <p>Only required filters. An optional filter with no value is off, which is what the request
	 * says, so it goes on as it came. A report with no spec, or a spec with no required filter, gets
	 * the parameters back unchanged.
	 */
	public Map<String, String> withRequiredValues(Map<String, String> parameters, Path spec) {

		List<RequiredFilter> required = specOf(spec).required();
		if (required.isEmpty())
			return parameters;

		Map<String, String> filled = null;
		for (RequiredFilter filter : required) {
			String value = parameters == null ? null : parameters.get(filter.id());
			if (value != null && !value.isEmpty())
				continue;
			if (filter.defaultValue() == null || filter.defaultValue().isEmpty())
				throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The filter '" + filter.label()
						+ "' is required and has no value. Give it one: it has no default to fall back on.");
			if (filled == null)
				filled = parameters == null ? new LinkedHashMap<>() : new LinkedHashMap<>(parameters);
			filled.put(filter.id(), filter.defaultValue());
		}
		return filled != null ? filled : parameters;
	}

	/** The parameters spec beside a report's settings.xml: named after its folder, which is the report's code. */
	Path specBeside(String configurationFilePath) {
		Path folder = Paths.get(configurationFilePath).toAbsolutePath().getParent();
		return folder == null || folder.getFileName() == null ? null
				: folder.resolve(folder.getFileName() + "-report-parameters-spec.groovy");
	}

	/** The same, for a report named by its code: the spec in its folder, wherever that is. */
	public Map<String, String> withRequiredValues(String reportCode, Map<String, String> parameters) {

		if (reportCode == null || reportCode.isBlank())
			return parameters;
		Path config = Paths.get(AppPaths.PORTABLE_EXECUTABLE_DIR_PATH, "config").normalize();
		for (String parent : new String[] { "reports", "samples", "samples/" + SamplesFrendOnlyService.FREND_SAMPLES_SUBFOLDER }) {
			Path folder = config.resolve(parent);
			Path candidate = folder.resolve(reportCode).normalize();
			if (!candidate.equals(folder) && candidate.startsWith(folder) && Files.isDirectory(candidate))
				return withRequiredValues(parameters, candidate.resolve(reportCode + "-report-parameters-spec.groovy"));
		}
		return parameters;
	}

	/** A required filter of a report: its id, the name the viewer knows it by, and its default (null when none). */
	record RequiredFilter(String id, String label, String defaultValue) {
	}

	/** What one read of a spec found, and the file's state when it was read. {@code parameters} are shared: nobody changes them. */
	private record Spec(java.nio.file.attribute.FileTime modified, long size, List<ReportParameter> parameters, List<RequiredFilter> required) {

		static final Spec NONE = new Spec(null, 0, List.of(), List.of());
	}

	/**
	 * The specs read so far, by path. Every tile of a dashboard asks for its data on its own, so a
	 * page of ten tiles would parse the same spec ten times; it is read again only when the file
	 * changes.
	 */
	private final Map<Path, Spec> specs = new ConcurrentHashMap<>();

	/** The filters a spec declares, in its order; none when there is no spec or it cannot be read. */
	private Spec specOf(Path spec) {

		if (spec == null || !Files.isRegularFile(spec))
			return Spec.NONE;
		try {
			java.nio.file.attribute.FileTime modified = Files.getLastModifiedTime(spec);
			long size = Files.size(spec);
			Spec known = specs.get(spec);
			if (known != null && known.modified().equals(modified) && known.size() == size)
				return known;

			List<RequiredFilter> filters = new ArrayList<>();
			List<ReportParameter> parameters = ReportParametersHelper.parseGroovyParametersDslCode(Files.readString(spec));
			for (ReportParameter parameter : parameters) {
				if (parameter.id == null || !Boolean.TRUE.equals(parameter.required))
					continue;
				String label = parameter.label != null && !parameter.label.isBlank() ? parameter.label : parameter.id;
				filters.add(new RequiredFilter(parameter.id, label, parameter.defaultValue));
			}
			Spec read = new Spec(modified, size, List.copyOf(parameters), List.copyOf(filters));
			specs.put(spec, read);
			return read;
		} catch (Exception unreadable) {
			// The same spec is read by /config, which says so to the viewer; the data is not held
			// back for it here.
			log.warn("Could not read the filters of " + spec + ": " + unreadable.getMessage());
			return Spec.NONE;
		}
	}

	/** The connection a report reads, from the reporting.xml beside its settings.xml; null when none. */
	String connectionCodeOf(String configurationFilePath) throws Exception {
		Path reportingPath = Paths.get(configurationFilePath).resolveSibling("reporting.xml");
		return Files.exists(reportingPath) ? extractXmlValue(Files.readString(reportingPath), "conncode") : null;
	}

	/**
	 * Is there a report folder for this code? The lookup {@link #loadReportConfig} makes, asked
	 * without loading anything: config/reports/{code}, config/samples/{code}, then the frend-only
	 * samples under config/samples/_frend/{code}. A code that points out of those folders is no report.
	 */
	public boolean reportExists(String reportCode) {

		if (reportCode == null || reportCode.isBlank())
			return false;

		Path config = Paths.get(AppPaths.PORTABLE_EXECUTABLE_DIR_PATH, "config").normalize();

		for (String parent : new String[] { "reports", "samples", "samples/" + SamplesFrendOnlyService.FREND_SAMPLES_SUBFOLDER }) {
			Path folder = config.resolve(parent);
			Path candidate = folder.resolve(reportCode).normalize();
			if (!candidate.equals(folder) && candidate.startsWith(folder) && Files.isDirectory(candidate))
				return true;
		}

		return false;
	}

	/**
	 * Load full report configuration by report code.
	 * Looks in both config/reports/{code} and config/samples/{code}.
	 */
	public ReportFullConfigDto loadReportConfig(String reportCode) throws Exception {
		log.debug("ReportingService.loadReportConfig(" + reportCode + ") - START");
		log.debug("PORTABLE_EXECUTABLE_DIR_PATH = " + AppPaths.PORTABLE_EXECUTABLE_DIR_PATH);
		
		ReportFullConfigDto config = new ReportFullConfigDto();
		config.reportId = reportCode;
		
		// Try config/reports first, then config/samples
		Path reportsDir = Paths.get(AppPaths.PORTABLE_EXECUTABLE_DIR_PATH, "config", "reports", reportCode);
		Path samplesDir = Paths.get(AppPaths.PORTABLE_EXECUTABLE_DIR_PATH, "config", "samples", reportCode);
		
		log.debug("Checking reportsDir: " + reportsDir + " exists=" + Files.exists(reportsDir));
		log.debug("Checking samplesDir: " + samplesDir + " exists=" + Files.exists(samplesDir));
		
		Path itemDir;
		String configType;
		if (Files.exists(reportsDir)) {
			itemDir = reportsDir;
			configType = "config-reports";
		} else if (Files.exists(samplesDir)) {
			itemDir = samplesDir;
			configType = "config-samples";
		} else {
			// Try frend-only samples under config/samples/_frend/{reportCode}
			Path frendSamplesDir = Paths.get(AppPaths.PORTABLE_EXECUTABLE_DIR_PATH, "config", "samples", SamplesFrendOnlyService.FREND_SAMPLES_SUBFOLDER, reportCode);
			log.debug("Checking frendSamplesDir: " + frendSamplesDir + " exists=" + Files.exists(frendSamplesDir));
			if (Files.exists(frendSamplesDir)) {
				log.debug("Found _frend sample folder: " + reportCode + " - ensuring settings.xml/reporting.xml exist...");
				samplesFrendOnlyService.getOrProvisionFrendSample(reportCode);
				itemDir = frendSamplesDir;
				configType = "config-samples-frend"; // use distinct type for _frend path resolution
				log.debug("Using _frend sample directory: " + itemDir);
			} else {
				log.debug("Report not found: " + reportCode);
				throw new RuntimeException("Report not found: " + reportCode);
			}
		}
		
		log.debug("Using itemDir: " + itemDir);
		
		// Set configuration file path
		if ("config-reports".equals(configType)) {
			config.configurationFilePath = "./config/reports/" + reportCode + "/settings.xml";
		} else if ("config-samples-frend".equals(configType)) {
			config.configurationFilePath = "./config/samples/_frend/" + reportCode + "/settings.xml";
		} else {
			config.configurationFilePath = "./config/samples/" + reportCode + "/settings.xml";
		}
		
		// Load settings.xml for report name and dsInputType
		Path settingsPath = itemDir.resolve("settings.xml");
		if (Files.exists(settingsPath)) {
			String content = Files.readString(settingsPath);
			config.reportName = extractXmlValue(content, "template");
			config.dsInputType = extractReportingDsInputType(itemDir);
		}

		// Read output type and dashboard template from reporting.xml
		Path reportingPath = itemDir.resolve("reporting.xml");
		String reportingConnCode = null;
		if (Files.exists(reportingPath)) {
			String reportingContent = Files.readString(reportingPath);
			config.outputType = extractXmlValue(reportingContent, "outputtype");
			reportingConnCode = extractXmlValue(reportingContent, "conncode");

			// For dashboard output type, load the HTML template content
			if ("output.dashboard".equals(config.outputType)) {
				String documentPath = extractXmlValue(reportingContent, "documentpath");
				if (documentPath != null && !documentPath.isEmpty()) {
					// Strip leading slash so path resolves relative on all platforms
					String relDocPath = documentPath.startsWith("/") ? documentPath.substring(1) : documentPath;
					Path templatePath = itemDir.resolve(relDocPath);
					// Also try relative to PORTABLE_EXECUTABLE_DIR_PATH
					if (!Files.exists(templatePath)) {
						templatePath = Paths.get(AppPaths.PORTABLE_EXECUTABLE_DIR_PATH, relDocPath);
					}
					if (Files.exists(templatePath)) {
						config.dashboardTemplate = Files.readString(templatePath);
					}
				}
			}
		}

		// The questions this dashboard was written to answer, read as the file holds them: the
		// component shows each story's question and text, and sets its params through the same
		// validation a reader's own typing goes through. No file - no field, and the answer is the
		// one this report gave before.
		Path storiesPath = itemDir.resolve(reportCode + "-stories.json");
		if (Files.exists(storiesPath)) {
			try {
				config.stories = new ObjectMapper().readTree(Files.readString(storiesPath));
			} catch (Exception e) {
				// A stories file nobody can parse is not a reason to refuse the dashboard: it opens
				// without its stories, exactly as a dashboard that ships none does.
				log.warn("Could not read stories file " + storiesPath + ": " + e.getMessage());
			}

			// Show Me sets a story's values in the filter bar through the same check a reader's
			// own pick goes through, and a select refuses a value that is not one of its options:
			// a story that says "last year" as a token would do nothing at all. So its dates are
			// turned into days here, exactly as the parameters' defaults are.
			if (config.stories != null && reportingConnCode != null && !reportingConnCode.isEmpty())
				resolveRelativeStoryParams(config.stories, reportingConnCode);
		}

		// Load parameters DSL
		Path paramsPath = itemDir.resolve(reportCode + "-report-parameters-spec.groovy");
		log.debug("Parameters DSL path: " + paramsPath + " exists=" + Files.exists(paramsPath));
		if (Files.exists(paramsPath)) {
			String dslContent = Files.readString(paramsPath);
			config.parametersDsl = dslContent;
			log.debug("Parameters DSL content (first 200 chars): " + dslContent.substring(0, Math.min(200, dslContent.length())));
			config.parameters = ReportParametersHelper.parseGroovyParametersDslCode(dslContent);
			config.hasParameters = config.parameters != null && !config.parameters.isEmpty();
			log.debug("Parameters DSL parsed, hasParameters=" + config.hasParameters);

			// Resolve SQL-based parameter options (e.g., options: "SELECT DISTINCT ...")
			if (config.hasParameters && reportingConnCode != null && !reportingConnCode.isEmpty()) {
				resolveRelativeParameterDefaults(config.parameters, reportingConnCode);
				resolveParameterSqlOptions(config.parameters, reportingConnCode);
				config.dataToday = dataTodayForRanges(config.parameters, reportingConnCode);
			}
		}
		
		// Load Tabulator DSL
		Path tabulatorPath = itemDir.resolve(reportCode + "-tabulator-config.groovy");
		log.debug("Tabulator DSL path: " + tabulatorPath + " exists=" + Files.exists(tabulatorPath));
		if (Files.exists(tabulatorPath)) {
			String dslContent = Files.readString(tabulatorPath);
			config.tabulatorDsl = dslContent;
			log.debug("Tabulator DSL content (first 200 chars): " + dslContent.substring(0, Math.min(200, dslContent.length())));
			var opts = TabulatorOptionsParser.parseGroovyTabulatorDslCode(dslContent);
			log.debug("Tabulator DSL parsed successfully, opts=" + (opts != null ? "not null" : "null"));
			if (opts != null) {
				config.tabulatorOptions = new HashMap<>(opts.getOptions());
				if (opts.getNamedOptions() != null && !opts.getNamedOptions().isEmpty()) {
					config.namedTabulatorOptions = opts.getNamedOptions();
				}
				config.hasTabulator = !opts.getOptions().isEmpty()
						|| (config.namedTabulatorOptions != null);
			}
		}
		
		// Load Chart DSL
		Path chartPath = itemDir.resolve(reportCode + "-chart-config.groovy");
		log.debug("Chart DSL path: " + chartPath + " exists=" + Files.exists(chartPath));
		if (Files.exists(chartPath)) {
			String dslContent = Files.readString(chartPath);
			config.chartDsl = dslContent;
			log.debug("Chart DSL content (first 200 chars): " + dslContent.substring(0, Math.min(200, dslContent.length())));
			var opts = ChartOptionsParser.parseGroovyChartDslCode(dslContent);
			log.debug("Chart DSL parsed successfully, opts=" + (opts != null ? "not null" : "null"));
			if (opts != null) {
				config.chartOptions = opts.toConfigMap();
				// Extract named blocks for aggregator reports
				if (opts.getNamedOptions() != null && !opts.getNamedOptions().isEmpty()) {
					config.namedChartOptions = new HashMap<>();
					opts.getNamedOptions().forEach((id, chart) -> config.namedChartOptions.put(id, chart.toConfigMap()));
				}
				// hasChart is true when unnamed options or named blocks exist
				config.hasChart = !config.chartOptions.isEmpty()
						|| (config.namedChartOptions != null);
			}
		}

		// Load Pivot DSL
		Path pivotPath = itemDir.resolve(reportCode + "-pivot-config.groovy");
		log.debug("Pivot DSL path: " + pivotPath + " exists=" + Files.exists(pivotPath));
		if (Files.exists(pivotPath)) {
			String dslContent = Files.readString(pivotPath);
			config.pivotTableDsl = dslContent;
			log.debug("Pivot DSL loaded, content length=" + dslContent.length() + ", first 200 chars: " + dslContent.substring(0, Math.min(200, dslContent.length())));
			var opts = PivotTableOptionsParser.parseGroovyPivotTableDslCode(dslContent);
			log.debug("Pivot DSL parsed successfully, opts=" + (opts != null ? "not null" : "null"));
			if (opts != null) {
				config.pivotTableOptions = new HashMap<>(opts.toConfigMap());
				// Named blocks: one per pivot of a report with several components
				if (opts.getNamedOptions() != null && !opts.getNamedOptions().isEmpty()) {
					config.namedPivotTableOptions = new HashMap<>();
					for (Map.Entry<String, com.flowkraft.reporting.dsl.pivottable.PivotTableOptions> entry : opts.getNamedOptions().entrySet()) {
						config.namedPivotTableOptions.put(entry.getKey(), entry.getValue().toConfigMap());
					}
				}
				// hasPivotTable is true when unnamed options or named blocks exist
				config.hasPivotTable = !config.pivotTableOptions.isEmpty()
						|| (config.namedPivotTableOptions != null);
				log.debug("Pivot config set: hasPivotTable=" + config.hasPivotTable + ", pivotTableDsl length=" + config.pivotTableDsl.length());
			}

			// Detect pivot engine mode from datasource type
			if (config.hasPivotTable) {
				String engineMode = detectPivotEngineMode(itemDir);
				config.pivotEngineMode = engineMode;
				log.debug("Detected pivotEngineMode=" + engineMode + " for report " + reportCode);
			}
		} else {
			log.debug("No pivot DSL file found at: " + pivotPath);
		}

		// Load Slicer DSL
		Path slicerPath = itemDir.resolve(reportCode + "-slicer-config.groovy");
		if (Files.exists(slicerPath)) {
			String dslContent = Files.readString(slicerPath);
			config.slicerDsl = dslContent;
			var opts = SlicerOptionsParser.parseGroovySlicerDslCode(dslContent);
			if (opts != null) {
				config.slicerOptions = new HashMap<>();
				if (opts.getField() != null) config.slicerOptions.put("field", opts.getField());
				if (opts.getLabel() != null) config.slicerOptions.put("label", opts.getLabel());
				config.slicerOptions.put("sort", opts.getSort());
				config.slicerOptions.put("maxValues", opts.getMaxValues());
				if (opts.getShowSearch() != null) config.slicerOptions.put("showSearch", opts.getShowSearch());
				config.slicerOptions.put("showCount", opts.isShowCount());
				// The slicer's own words, which are a parameter's words (owner decision 19); the
				// component translates them to its props in one place (`RbSlicer`).
				if (opts.getDefaultValue() != null && !opts.getDefaultValue().isEmpty()) {
					config.slicerOptions.put("defaultValue", opts.getDefaultValue());
				}
				config.slicerOptions.put("control", opts.getControl());
				config.slicerOptions.put("height", opts.getHeight());

				// Named blocks
				if (opts.getNamedOptions() != null && !opts.getNamedOptions().isEmpty()) {
					config.namedSlicerOptions = new HashMap<>();
					for (Map.Entry<String, com.flowkraft.reporting.dsl.slicer.SlicerOptions> entry : opts.getNamedOptions().entrySet()) {
						Map<String, Object> m = new HashMap<>();
						var fo = entry.getValue();
						if (fo.getField() != null) m.put("field", fo.getField());
						if (fo.getLabel() != null) m.put("label", fo.getLabel());
						m.put("sort", fo.getSort());
						m.put("maxValues", fo.getMaxValues());
						if (fo.getShowSearch() != null) m.put("showSearch", fo.getShowSearch());
						m.put("showCount", fo.isShowCount());
						if (fo.getDefaultValue() != null && !fo.getDefaultValue().isEmpty()) m.put("defaultValue", fo.getDefaultValue());
						m.put("control", fo.getControl());
						m.put("height", fo.getHeight());
						config.namedSlicerOptions.put(entry.getKey(), m);
					}
				}
				config.hasSlicer = (opts.getField() != null) || (config.namedSlicerOptions != null);
			}
		}

		// Load Map config (plain JSON sidecar — no DSL).
		//
		// Two shapes supported in {reportCode}-map-config.json:
		//   a) single-map report:  { "mapType": "...", "regionField": "...", ... }
		//   b) multi-map report:   { "<componentId>": { ... }, "<componentId2>": { ... } }
		//
		// We detect (b) by testing whether every top-level value is itself an
		// object — if so, treat each entry as a named block (mirrors
		// namedChartOptions). Otherwise the whole document is the unnamed map.
		Path mapPath = itemDir.resolve(reportCode + "-map-config.json");
		if (Files.exists(mapPath)) {
			String json = Files.readString(mapPath);
			config.mapConfigJson = json;
			ObjectMapper mapMapper = new ObjectMapper();
			Map<String, Object> parsed = mapMapper.readValue(json,
				new TypeReference<Map<String, Object>>() {});
			boolean allValuesAreMaps = !parsed.isEmpty()
				&& parsed.values().stream().allMatch(v -> v instanceof Map);
			if (allValuesAreMaps) {
				Map<String, Map<String, Object>> named = new HashMap<>();
				for (Map.Entry<String, Object> e : parsed.entrySet()) {
					@SuppressWarnings("unchecked")
					Map<String, Object> inner = (Map<String, Object>) e.getValue();
					named.put(e.getKey(), inner);
				}
				config.namedMapOptions = named;
				config.hasMap = !named.isEmpty();
			} else {
				config.mapOptions = parsed;
				config.hasMap = !parsed.isEmpty();
			}
		}

		// Same JSON-sidecar pattern for the new viz types added in the data-canvas:
		// sankey, gauge, trend, progress, detail. Each uses {reportCode}-{viz}-config.json
		// and supports both single-block and named-blocks shapes (see map block above).
		loadJsonSidecar(itemDir, reportCode, "sankey",   "sankeyOptions",   "namedSankeyOptions",   "sankeyConfigJson",   "hasSankey",   config);
		loadJsonSidecar(itemDir, reportCode, "gauge",    "gaugeOptions",    "namedGaugeOptions",    "gaugeConfigJson",    "hasGauge",    config);
		loadJsonSidecar(itemDir, reportCode, "trend",    "trendOptions",    "namedTrendOptions",    "trendConfigJson",    "hasTrend",    config);
		loadJsonSidecar(itemDir, reportCode, "progress", "progressOptions", "namedProgressOptions", "progressConfigJson", "hasProgress", config);
		loadJsonSidecar(itemDir, reportCode, "detail",   "detailOptions",   "namedDetailOptions",   "detailConfigJson",   "hasDetail",   config);
		loadJsonSidecar(itemDir, reportCode, "value",   "valueOptions",    "namedValueOptions",    "valueConfigJson",    "hasValue",    config);

		return config;
	}

	/**
	 * Generic loader for the JSON-sidecar widget configs (sankey / gauge / trend /
	 * progress / detail). Auto-detects single-block vs named-blocks shape and writes
	 * to the right DTO fields via reflection. Mirrors the inlined map block above.
	 */
	@SuppressWarnings("unchecked")
	private void loadJsonSidecar(Path itemDir, String reportCode, String vizName,
			String optionsFieldName, String namedFieldName,
			String rawJsonFieldName, String hasFieldName,
			ReportFullConfigDto config) throws Exception {
		Path p = itemDir.resolve(reportCode + "-" + vizName + "-config.json");
		if (!Files.exists(p)) return;
		String json = Files.readString(p);
		ReportFullConfigDto.class.getField(rawJsonFieldName).set(config, json);
		ObjectMapper m = new ObjectMapper();
		Map<String, Object> parsed = m.readValue(json, new TypeReference<Map<String, Object>>() {});
		boolean allValuesAreMaps = !parsed.isEmpty()
			&& parsed.values().stream().allMatch(v -> v instanceof Map);
		if (allValuesAreMaps) {
			Map<String, Map<String, Object>> named = new HashMap<>();
			for (Map.Entry<String, Object> e : parsed.entrySet()) {
				named.put(e.getKey(), (Map<String, Object>) e.getValue());
			}
			ReportFullConfigDto.class.getField(namedFieldName).set(config, named);
			ReportFullConfigDto.class.getField(hasFieldName).setBoolean(config, !named.isEmpty());
		} else {
			ReportFullConfigDto.class.getField(optionsFieldName).set(config, parsed);
			ReportFullConfigDto.class.getField(hasFieldName).setBoolean(config, !parsed.isEmpty());
		}
	}

	/**
	 * Detect whether this report should use browser-side or server-side pivot aggregation
	 * by examining the datasource connection file.
	 * Uses JAXB unmarshalling for proper XML parsing.
	 */
	private String detectPivotEngineMode(Path reportDir) throws Exception {
		Path reportingXml = reportDir.resolve("reporting.xml");
		if (!Files.exists(reportingXml)) {
			return "browser";  // no reporting.xml = fallback to browser mode
		}

		jakarta.xml.bind.JAXBContext jaxbContext = jakarta.xml.bind.JAXBContext.newInstance(
			com.sourcekraft.documentburster.common.settings.model.ReportingSettings.class
		);
		jakarta.xml.bind.Unmarshaller unmarshaller = jaxbContext.createUnmarshaller();

		com.sourcekraft.documentburster.common.settings.model.ReportingSettings reportingSettings;
		try (java.io.FileInputStream fis = new java.io.FileInputStream(reportingXml.toFile())) {
			reportingSettings = (com.sourcekraft.documentburster.common.settings.model.ReportingSettings) unmarshaller.unmarshal(fis);
		}

		if (reportingSettings == null || reportingSettings.report == null || reportingSettings.report.datasource == null) {
			return "browser";
		}

		com.sourcekraft.documentburster.common.settings.model.ReportSettings.DataSource ds = reportingSettings.report.datasource;
		String dsType = ds.type;
		log.debug("detectPivotEngineMode - datasource type: " + dsType);

		String connectionCode = null;

		if ("ds.sqlquery".equals(dsType)) {
			if (ds.sqloptions != null) connectionCode = ds.sqloptions.conncode;
		} else if ("ds.scriptfile".equals(dsType) || "ds.dashboard".equals(dsType)) {
			if (ds.scriptoptions != null) connectionCode = ds.scriptoptions.conncode;
		}

		log.debug("detectPivotEngineMode - extracted connectionCode: " + connectionCode);

		if (connectionCode == null || connectionCode.isEmpty()) {
			return "browser";  // no connection = browser mode
		}

		String codeLower = connectionCode.toLowerCase();
		if (codeLower.contains("duckdb")) return "duckdb";
		if (codeLower.contains("clickhouse")) return "clickhouse";
		return "browser";
	}
	
	/**
	 * Fetch report data using report code and parameters.
	 * If entityCode parameter is provided, also renders the HTML template for that entity.
	 * 
	 * When entityCode is present, it's expected that the SQL query or Groovy script
	 * uses :entityCode as a parameter binding, guaranteeing a single row result.
	 *
	 * @param componentId the widget whose rows are asked for, or null for the whole report's rows; the data
	 *                    script reads it as the variable {@code componentId}
	 */
	public ReportDataResult fetchReportData(String reportCode, Map<String, String> parameters,
			@Nullable String componentId, boolean testMode) throws Exception {
		log.debug("fetchReportData - START, reportCode=" + reportCode + ", parameters=" + parameters);
		
		String cfgFilePath = settingsPathOf(reportCode);
		Path itemDir = Paths.get(cfgFilePath).getParent();
		
		// Fetch the report data (entityCode flows through as a parameter to SQL/Script)
		log.debug("fetchReportData - about to call fetchData with cfgFilePath=" + cfgFilePath);
		// One widget's own data (a dashboard asks per component) is held to what a widget may show;
		// a whole report's rows, read for a viewer or a job, are not a widget's answer.
		boolean widget = componentId != null;
		Map<String, String> scriptVariables = new LinkedHashMap<>(parameters != null ? parameters : Map.of());
		if (widget)
			scriptVariables.put("componentId", componentId);
		ReportDataResult result = fetchData(cfgFilePath, scriptVariables, testMode,
				widget ? widgetLimits.timeoutSeconds() : 0);
		if (widget && widgetLimits.over(result.data)) {
			result.data = widgetLimits.overRow();
			result.reportColumnNames = new ArrayList<>(ERROR);
			result.totalRows = 0;
		}
		log.debug("fetchReportData - fetchData returned, reportData size=" + (result.data != null ? result.data.size() : "null"));
		
		// Check if entityCode was provided for single-entity HTML rendering
		String entityCode = parameters != null ? parameters.get("entityCode") : null;
		log.debug("fetchReportData - entityCode=" + entityCode);
		if (entityCode != null && !entityCode.isEmpty()) {
			result.entityCode = entityCode;
			
			try {
				// Load settings to get template configuration
				Settings settings = new Settings(cfgFilePath);
				settings.loadSettings();
				
				String outputType = settings.getReportTemplate().outputtype;
				log.debug("fetchReportData - outputType=" + outputType);
				
				// Only render if output type is HTML-based
				if (FreemarkerRenderingUtils.isHtmlBasedOutputType(outputType)) {
					String templatePath = settings.getReportTemplate().retrieveTemplateFilePath();
					log.debug("fetchReportData - templatePath=" + templatePath);
					
					// Make template path absolute if relative
					Path absoluteTemplatePath = itemDir.resolve(templatePath);
					log.debug("fetchReportData - absoluteTemplatePath=" + absoluteTemplatePath + ", exists=" + Files.exists(absoluteTemplatePath));
					if (!Files.exists(absoluteTemplatePath)) {
						// Try from PORTABLE_EXECUTABLE_DIR_PATH
						absoluteTemplatePath = Paths.get(AppPaths.PORTABLE_EXECUTABLE_DIR_PATH, templatePath);
						log.debug("fetchReportData - trying PORTABLE path: " + absoluteTemplatePath + ", exists=" + Files.exists(absoluteTemplatePath));
					}
					
					if (Files.exists(absoluteTemplatePath)) {
						// When entityCode is used, the SQL/Script is expected to return exactly one row
						// via :entityCode parameter binding (e.g., WHERE customer_id = :entityCode)
						if (result.data != null && !result.data.isEmpty()) {
							LinkedHashMap<String, Object> entityRow = result.data.get(0);
							log.debug("fetchReportData - entityRow keys=" + entityRow.keySet());
							
							// Build user variables from the entity row
							Map<String, Object> userVariables = new HashMap<>(entityRow);
							
							// Render the template
							result.renderedHtml = FreemarkerRenderingUtils.renderTemplate(
									absoluteTemplatePath.toString(), userVariables);
							log.debug("fetchReportData - renderedHtml length=" + (result.renderedHtml != null ? result.renderedHtml.length() : "null"));
							
							log.info("Rendered HTML for entity '{}' from template '{}'", 
									entityCode, absoluteTemplatePath);
						} else {
							log.debug("fetchReportData - No data returned for entityCode: " + entityCode);
							log.warn("No data returned for entityCode: {}", entityCode);
						}
					} else {
						log.debug("fetchReportData - Template file not found: " + absoluteTemplatePath);
						log.warn("Template file not found: {}", absoluteTemplatePath);
					}
				} else {
					log.debug("fetchReportData - Output type is not HTML-based: " + outputType);
					log.debug("Output type '{}' is not HTML-based, skipping template rendering", outputType);
				}
			} catch (Exception e) {
				log.error("Failed to render HTML for entity '{}' — data is returned without HTML", entityCode, e);
				// Don't fail the entire request — data is still returned, HTML rendering is optional
			}
		}
		if (widget)
			fillHtml(Paths.get(cfgFilePath), componentId, parameters, result);

		log.debug("fetchReportData - END, returning result with renderedHtml=" + (result.renderedHtml != null ? result.renderedHtml.length() + " chars" : "null"));
		return result;
	}

	/** The HTML of a widget that draws itself with its own ("Your own HTML"), beside the settings of its dashboard. */
	public static String htmlFileOf(String reportCode, String componentId) {
		return reportCode + "-" + componentId + "-widget.html";
	}

	/**
	 * A widget with its own HTML gets it with its rows, filled with them and with the filters. It is the HTML the dashboard was
	 * published with: what a request says of HTML is not read by anyone. When it does not work the widget says so in place of its rows,
	 * as with every other failure.
	 */
	void fillHtml(Path settings, String componentId, Map<String, String> parameters, ReportDataResult result) throws Exception {

		// A name of a widget and nothing else: never a path. Without rows the dashboard shows the widget's words for that, as the Canvas does.
		if (!componentId.matches("[A-Za-z0-9_-]+") || result.data == null || result.data.isEmpty() || ERROR.equals(result.reportColumnNames))
			return;
		Path folder = settings.toAbsolutePath().getParent();
		Path html = folder.resolve(htmlFileOf(folder.getFileName().toString(), componentId));
		if (!Files.isRegularFile(html))
			return;

		for (Map<String, Object> row : result.data)
			row.replaceAll((name, value) -> value instanceof String text ? timeAsInTheCanvas(text) : value);

		Path spec = specBeside(settings.toString());
		Map<String, String> sent = withRequiredValues(parameters, spec);
		if (sent != null && sent.values().stream().anyMatch(CubeDates::mentions))
			sent = withRelativeDays(sent, connectionCodeOf(settings.toString()));
		try {
			WidgetHtml.Filled filled = widgetHtml.fill(Files.readString(html), result.data,
					ReportParametersHelper.typedValues(specOf(spec).parameters(), sent));
			result.renderedHtml = filled.renderedHtml();
			result.params = filled.params();
		} catch (Exception e) {
			log.warn("The HTML of the widget '{}' in {} does not work: {}", componentId, html.getFileName(), e.getMessage());
			LinkedHashMap<String, Object> row = new LinkedHashMap<>();
			row.put(ERROR.get(0), "The HTML of this widget does not work. " + e.getMessage());
			result.data = new ArrayList<>(List.of(row));
			result.reportColumnNames = new ArrayList<>(ERROR);
			result.totalRows = 0;
		}
	}

	private static final Pattern TIME = Pattern.compile("(\\d{4}-\\d\\d-\\d\\d) (\\d\\d:\\d\\d:\\d\\d)(?:\\.0|(\\.\\d{1,9}))");

	/**
	 * A time comes out of a report's script as {@code 2026-09-24 00:04:57.0}, and in the Canvas as {@code 2026-09-24T00:04:57}
	 * ({@link com.flowkraft.queries.DatabaseTimeSerializer}). A person's own HTML was made with the second, and a script in it reads the text.
	 */
	private static String timeAsInTheCanvas(String text) {
		Matcher time = TIME.matcher(text);
		return time.matches() ? time.group(1) + "T" + time.group(2) + (time.group(3) == null ? "" : time.group(3)) : text;
	}

	/** The one column of an answer that says what went wrong instead of its rows. */
	private static final List<String> ERROR = List.of("ERROR_MESSAGE");

	/**
	 * The settings.xml of a report named by its code: in config/reports, else config/samples, else a frend-only
	 * sample (provisioned on first use).
	 *
	 * @throws RuntimeException when there is no such report
	 */
	private String settingsPathOf(String reportCode) throws Exception {
		Path reportsDir = Paths.get(AppPaths.PORTABLE_EXECUTABLE_DIR_PATH, "config", "reports", reportCode);
		Path samplesDir = Paths.get(AppPaths.PORTABLE_EXECUTABLE_DIR_PATH, "config", "samples", reportCode);

		log.debug("fetchReportData - reportsDir=" + reportsDir + ", exists=" + Files.exists(reportsDir));
		log.debug("fetchReportData - samplesDir=" + samplesDir + ", exists=" + Files.exists(samplesDir));

		if (Files.exists(reportsDir))
			return reportsDir.resolve("settings.xml").toString();
		if (Files.exists(samplesDir))
			return samplesDir.resolve("settings.xml").toString();

		// Try frend-only samples under config/samples/_frend/{reportCode}
		Path frendSamplesDir = Paths.get(AppPaths.PORTABLE_EXECUTABLE_DIR_PATH, "config", "samples", SamplesFrendOnlyService.FREND_SAMPLES_SUBFOLDER, reportCode);
		log.debug("Checking frendSamplesDir (data fetch): " + frendSamplesDir + " exists=" + Files.exists(frendSamplesDir));
		if (Files.exists(frendSamplesDir)) {
			samplesFrendOnlyService.getOrProvisionFrendSample(reportCode);
			return frendSamplesDir.resolve("settings.xml").toString();
		}
		throw new RuntimeException("Report not found: " + reportCode);
	}

	/**
	 * The rows of a report whose parameters loop multiple rows, for the rows of values given (one object of
	 * parameter values per document, as {@code POST /api/reports/{reportId}/data} takes them): the rows Generate would
	 * make documents of, made by the same data script, nothing generated. {@code parameters} are the server's own
	 * values (the signed-in user's dp_ names).
	 *
	 * @throws ResponseStatusException 400 when the report's parameters do not loop multiple rows
	 */
	public ReportDataResult fetchReportDataForRows(String reportCode, List<Map<String, Object>> paramRows,
			Map<String, String> parameters) throws Exception {

		String cfgFilePath = settingsPathOf(reportCode);
		Path spec = specBeside(cfgFilePath);
		if (spec == null || !Files.isRegularFile(spec) || !ReportParametersHelper
				.parseGroovyParametersDsl(Files.readString(spec, StandardCharsets.UTF_8)).loopsMultipleRows())
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The report '" + reportCode
					+ "' does not loop multiple rows: its parameters take one value each (GET /api/reports/"
					+ reportCode + "/data).");

		Path rows = ParamRowsCsv.newTempFile();
		try {
			Files.createDirectories(rows.getParent());
			Files.writeString(rows, ParamRowsCsv.of(paramRows), StandardCharsets.UTF_8);
			CliJob cliJob = new CliJob(cfgFilePath);
			cliJob.setParamRowsFile(rows.toFile());
			return cliJob.doFetchData(parameters, false, 0);
		} finally {
			Files.deleteIfExists(rows);
		}
	}
	
	/**
	 * Apply server-side filtering, sorting, and pagination to report data in-memory.
	 * Order: filter → sort → count → paginate.
	 *
	 * @param result    The full report data result from fetchData()
	 * @param page      1-based page number (Tabulator convention)
	 * @param size      Page size (rows per page)
	 * @param sortJson  JSON array: [{"field":"name","dir":"asc"}]
	 * @param filterJson JSON array: [{"field":"age","type":">","value":"30"}]
	 * @return Modified result with sliced data, totalRows, and lastPage set
	 */
	public ReportDataResult applyServerSideOperations(ReportDataResult result,
			Integer page, Integer size, String sortJson, String filterJson) throws Exception {
		if (result.data == null) return result;

		List<LinkedHashMap<String, Object>> rows = result.data;
		ObjectMapper mapper = new ObjectMapper();

		// 1. Apply filters
		if (filterJson != null && !filterJson.isBlank()) {
			List<Map<String, String>> filters = mapper.readValue(filterJson,
					new TypeReference<List<Map<String, String>>>() {});
			for (Map<String, String> f : filters) {
				String field = f.get("field");
				String type = f.get("type");
				String value = f.get("value");
				if (field == null || type == null) continue;
				rows = new ArrayList<>(rows.stream().filter(row -> {
					Object cellVal = row.get(field);
					if (cellVal == null) return "!=".equals(type);
					String cellStr = String.valueOf(cellVal);
					switch (type) {
						case "=": return cellStr.equals(value);
						case "!=": return !cellStr.equals(value);
						case "like": return cellStr.toLowerCase().contains(
								value != null ? value.toLowerCase() : "");
						case "starts": return cellStr.toLowerCase().startsWith(
								value != null ? value.toLowerCase() : "");
						case "ends": return cellStr.toLowerCase().endsWith(
								value != null ? value.toLowerCase() : "");
						case "<": return compareValues(cellVal, value) < 0;
						case ">": return compareValues(cellVal, value) > 0;
						case "<=": return compareValues(cellVal, value) <= 0;
						case ">=": return compareValues(cellVal, value) >= 0;
						default: return true;
					}
				}).toList());
			}
		}

		// 2. Apply sorting
		if (sortJson != null && !sortJson.isBlank()) {
			List<Map<String, String>> sorters = mapper.readValue(sortJson,
					new TypeReference<List<Map<String, String>>>() {});
			if (!sorters.isEmpty()) {
				Comparator<LinkedHashMap<String, Object>> comparator = null;
				for (Map<String, String> s : sorters) {
					String field = s.get("field");
					String dir = s.getOrDefault("dir", "asc");
					if (field == null) continue;
					Comparator<LinkedHashMap<String, Object>> c = (a, b) -> {
						Object va = a.get(field);
						Object vb = b.get(field);
						return compareValues(va, vb);
					};
					if ("desc".equalsIgnoreCase(dir)) c = c.reversed();
					comparator = (comparator == null) ? c : comparator.thenComparing(c);
				}
				if (comparator != null) {
					rows = new ArrayList<>(rows);
					Collections.sort(rows, comparator);
				}
			}
		}

		// 3. Set totalRows AFTER filtering but BEFORE pagination
		result.totalRows = rows.size();

		// 4. Apply pagination
		if (page != null && size != null && size > 0) {
			result.lastPage = Math.max(1, (int) Math.ceil((double) rows.size() / size));
			int from = Math.min((page - 1) * size, rows.size());
			int to = Math.min(from + size, rows.size());
			rows = new ArrayList<>(rows.subList(from, to));
		} else {
			result.lastPage = 1;
		}

		result.data = new ArrayList<>(rows);
		return result;
	}

	/** Compare two values — tries numeric first, falls back to string */
	private static int compareValues(Object a, Object b) {
		if (a == null && b == null) return 0;
		if (a == null) return -1;
		if (b == null) return 1;
		try {
			double da = (a instanceof Number) ? ((Number) a).doubleValue() : Double.parseDouble(String.valueOf(a));
			double db = (b instanceof Number) ? ((Number) b).doubleValue() : Double.parseDouble(String.valueOf(b));
			return Double.compare(da, db);
		} catch (NumberFormatException e) {
			return String.valueOf(a).compareToIgnoreCase(String.valueOf(b));
		}
	}

	/**
	 * The samples' relative date defaults, turned into days before the dashboard is served.
	 *
	 * <p>A default written as {@code {dataToday:startOf year}} means the day the data on this
	 * connection calls today, not the day this machine's clock calls today, so that a dashboard
	 * opens on a window its data is actually in however long ago the data was seeded. The live-cube
	 * endpoints already resolve those tokens; a dashboard's configuration is served from here, and
	 * without this the reader would be shown the token itself as the value of a date field.
	 *
	 * <p>A report whose defaults hold no token reads nothing: the marker table is only looked for
	 * when a token asks for it, so an ordinary report on a customer's connection is untouched. When
	 * one does ask and the day cannot be read, {@link CubeDataToday} refuses, with the message that
	 * says which connection and what to do — a date field quietly showing {@code {dataToday}} would
	 * be the worse answer.
	 */
	void resolveRelativeParameterDefaults(List<ReportParameter> parameters, String connectionCode) {

		boolean anyRelative = false;
		for (ReportParameter param : parameters)
			anyRelative = anyRelative || CubeDates.mentions(param.defaultValue);

		if (!anyRelative)
			return;

		LocalDate dataToday = cubeDataToday.ofDashboards(connectionCode);
		for (ReportParameter param : parameters)
			param.defaultValue = CubeDates.resolve(param.defaultValue, dataToday);
	}

	/**
	 * The day a date range's presets count from, for the filter bar to hold (#16): the data's today
	 * on this connection, so "last 30 days" means the days a {@code {dataToday:minus 29 days}}
	 * default means. Read only when a parameter asks for a {@code dateRange} control; null when the
	 * connection does not say, and then the browser's date stands, as it does for the Visual tab.
	 */
	String dataTodayForRanges(List<ReportParameter> parameters, String connectionCode) {

		boolean anyRange = false;
		for (ReportParameter param : parameters) {
			anyRange = anyRange || "dateRange".equals(param.control);
		}
		if (!anyRange)
			return null;

		try {
			LocalDate dataToday = cubeDataToday.ofDashboards(connectionCode);
			return dataToday == null ? null : dataToday.toString();
		} catch (IllegalArgumentException notSaid) {
			return null;
		}
	}

	/**
	 * The relative dates in the filter values the stories set ({@code {dataToday:minus 1 year,
	 * startOf year}}), turned into days against the data's today, the way
	 * {@link #resolveRelativeParameterDefaults} does for a default, so that Show Me sets a day the
	 * filter bar can hold. A story whose values hold no token reads nothing.
	 */
	void resolveRelativeStoryParams(JsonNode stories, String connectionCode) {

		if (stories == null || !stories.isArray())
			return;

		LocalDate dataToday = null;
		for (JsonNode story : stories) {
			if (!(story.get("params") instanceof ObjectNode))
				continue;
			ObjectNode values = (ObjectNode) story.get("params");
			List<String> names = new ArrayList<>();
			values.fieldNames().forEachRemaining(names::add);
			for (String name : names) {
				JsonNode value = values.get(name);
				if (!value.isTextual() || !CubeDates.mentions(value.asText()))
					continue;
				if (dataToday == null)
					dataToday = cubeDataToday.ofDashboards(connectionCode);
				values.put(name, CubeDates.resolve(value.asText(), dataToday));
			}
		}
	}

	public void resolveParameterSqlOptions(List<ReportParameter> parameters, String connectionCode) throws Exception {
		for (ReportParameter param : parameters) {
			String sql = optionsSqlOf(param);
			if (sql == null)
				continue;
			// A SELECT that names other filters (`WHERE country = ${country}`) is answered for their
			// defaults here, and again for the viewer's own values each time one of them changes:
			// the filter bar learns which ones from `choicesDependOn` (#17).
			List<String> uses = optionsUses(sql, parameters, param.id);
			List<Object> resolved = optionsFor(sql, parameters, Map.of(), connectionCode);
			param.choices = resolved;
			if (!uses.isEmpty())
				param.choicesDependOn = uses;
			log.debug("Resolved SQL options for param '" + param.id + "': " + resolved.size() + " values");
		}
	}

	/** The SELECT a parameter takes its choices from, or null when its choices are a list of its own. */
	static String optionsSqlOf(ReportParameter param) {
		if (!(param.choices instanceof String))
			return null;
		String sql = ((String) param.choices).trim();
		return sql.toUpperCase().startsWith("SELECT") ? sql : null;
	}

	/**
	 * The other filters an options SELECT names as {@code ${id}}, in the dashboard's order: the
	 * ones whose change asks the SELECT again. A name the dashboard does not declare (a built-in
	 * {@code dp_} variable) and the parameter's own id are not among them.
	 */
	static List<String> optionsUses(String sql, List<ReportParameter> declared, String ownId) {
		List<String> uses = new ArrayList<>();
		for (ReportParameter p : declared) {
			if (p.id == null || p.id.equals(ownId) || uses.contains(p.id))
				continue;
			if (sql.contains("${" + p.id + "}"))
				uses.add(p.id);
		}
		return uses;
	}

	/**
	 * The options an options SELECT answers. Where it names other filters, their values are bound
	 * the way a widget's query binds them ({@link QueriesService#prepare}): the viewer's answer, or
	 * the filter's default, typed as declared; a filter with no value takes its line out, so a
	 * city list with no country picked lists every city. A built-in {@code dp_} value is bound as
	 * the request carries it. A SELECT that names nothing runs as written, as it always has.
	 *
	 * <p>1-col SQL gives a flat list, 2+-col SQL {@code [value, label]} pairs - the shapes
	 * {@code <rb-parameters>} and {@code FilterBar.tsx} read ({@link SqlOptionRows}, which a cube
	 * dimension's choices reads too).
	 */
	List<Object> optionsFor(String sql, List<ReportParameter> declared, Map<String, ?> answered,
			String connectionCode) throws Exception {

		String toRun = sql;
		Map<String, Object> bound = null;
		if (sql.contains("${")) {
			Map<String, Object> values = new LinkedHashMap<>();
			for (ReportParameter p : declared) {
				if (p.id == null)
					continue;
				Object value = answered.containsKey(p.id) ? answered.get(p.id) : p.defaultValue;
				values.put(p.id, asText(value));
			}
			answered.forEach((name, value) -> {
				if (BuiltinVariables.isBuiltinName(name))
					values.put(name, asText(value));
			});
			QueriesService.PreparedSql prepared = QueriesService.prepare(sql, values, DashboardParameters.types(declared));
			if (prepared.sql() == null || prepared.sql().isBlank())
				return new ArrayList<>();
			toRun = prepared.sql();
			bound = prepared.params();
		}
		try (DatabaseConnectionManager dbManager = ConnectionFactory.newConnectionManager()) {
			return SqlOptionRows.options(new SqlExecutor(dbManager).queryOn(connectionCode, toRun, bound));
		}
	}

	/** A value as the text a filter holds it: a list as its comma-separated values, nothing as empty. */
	private static String asText(Object value) {
		if (value == null)
			return "";
		if (value instanceof List<?> list) {
			List<String> parts = new ArrayList<>();
			for (Object one : list)
				parts.add(String.valueOf(one));
			return String.join(",", parts);
		}
		return String.valueOf(value);
	}

	/**
	 * One filter's options for the values the viewer has picked (#17): what {@code /config} answered
	 * for the defaults, asked again when a filter its SELECT names changes. The SQL, the connection
	 * and the declared types are the report's own, read from its folder as {@link #loadReportConfig}
	 * reads them - never from the request, which only carries values.
	 */
	public List<Object> parameterOptions(String reportCode, String paramId, Map<String, ?> answered)
			throws Exception {

		Path itemDir = null;
		for (Path dir : List.of(Paths.get(AppPaths.PORTABLE_EXECUTABLE_DIR_PATH, "config", "reports", reportCode),
				Paths.get(AppPaths.PORTABLE_EXECUTABLE_DIR_PATH, "config", "samples", reportCode),
				Paths.get(AppPaths.PORTABLE_EXECUTABLE_DIR_PATH, "config", "samples",
						SamplesFrendOnlyService.FREND_SAMPLES_SUBFOLDER, reportCode))) {
			if (Files.exists(dir)) {
				itemDir = dir;
				break;
			}
		}
		if (itemDir == null)
			throw new IllegalArgumentException("Report not found: " + reportCode);

		Path paramsPath = itemDir.resolve(reportCode + "-report-parameters-spec.groovy");
		Path reportingPath = itemDir.resolve("reporting.xml");
		String connectionCode = Files.exists(reportingPath)
				? extractXmlValue(Files.readString(reportingPath), "conncode") : "";
		if (!Files.exists(paramsPath) || connectionCode.isEmpty())
			throw new IllegalArgumentException("Report " + reportCode + " has no filters that read a connection");

		List<ReportParameter> declared = ReportParametersHelper.parseGroovyParametersDslCode(Files.readString(paramsPath));
		resolveRelativeParameterDefaults(declared, connectionCode);
		ReportParameter param = null;
		for (ReportParameter p : declared) {
			if (p.id != null && p.id.equals(paramId))
				param = p;
		}
		String sql = param == null ? null : optionsSqlOf(param);
		if (sql == null)
			throw new IllegalArgumentException("Report " + reportCode + " has no filter '" + paramId
					+ "' whose options come from a SELECT");
		return optionsFor(sql, declared, answered == null ? Map.of() : answered, connectionCode);
	}

	private String extractXmlValue(String content, String tag) {
		int startPos = content.indexOf("<" + tag + ">") + tag.length() + 2;
		int endPos = content.indexOf("</" + tag + ">");
		if (startPos > tag.length() + 1 && endPos > startPos) {
			return content.substring(startPos, endPos).trim();
		}
		return "";
	}
	
	private String extractReportingDsInputType(Path itemDir) throws Exception {
		Path reportingPath = itemDir.resolve("reporting.xml");
		if (Files.exists(reportingPath)) {
			String content = Files.readString(reportingPath);
			return extractXmlValue(content, "type");
		}
		return "";
	}
}
