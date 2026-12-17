package com.flowkraft.reports;

import java.io.File;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.stream.Stream;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import com.fasterxml.jackson.databind.ObjectMapper;

import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import com.flowkraft.common.ApiAreas;
import com.flowkraft.common.MimeTypeUtils;
import com.flowkraft.common.config.WebComponentsAddress;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;
import org.jsoup.nodes.Element;
import org.jsoup.select.Elements;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import jakarta.servlet.http.HttpServletRequest;

import com.flowkraft.common.AppPaths;
import com.flowkraft.common.Utils;
import com.flowkraft.embed.LockedParams;
import com.flowkraft.embed.ReservedParameterNameException;
import com.flowkraft.embed.UserVariables;
import com.flowkraft.cubes.CubeRuntimeService;
import com.flowkraft.cubes.CubeViewers;
import com.flowkraft.iam.dashboards.DashboardAccess;
import com.flowkraft.iam.limits.LimitsSandbox;
import com.flowkraft.iam.limits.LimitsService;
import com.flowkraft.iam.limits.ReportAccess;
import static com.sourcekraft.documentburster.utils.Utils.resolvePathAgainstPortableDir;
import com.flowkraft.reporting.dtos.ReportFullConfigDto;
import com.flowkraft.reporting.dsl.chart.ChartOptionsParser;
import com.flowkraft.reporting.dsl.slicer.SlicerOptionsParser;
import com.flowkraft.reporting.dsl.pivottable.PivotTableOptionsParser;
import com.flowkraft.reporting.services.ReportingService;
import com.flowkraft.exploredata.export.CanvasExportService;
import com.flowkraft.system.services.IOUtilsService;
import com.flowkraft.system.services.FileSystemService;
import com.sourcekraft.documentburster.common.db.ReportDataResult;
import com.sourcekraft.documentburster.common.reportparameters.ReportParameter;
import com.sourcekraft.documentburster.common.reportparameters.ReportParametersHelper;
import com.sourcekraft.documentburster.common.settings.Settings;
import com.sourcekraft.documentburster.common.settings.model.ConfigurationFileInfo;
import com.sourcekraft.documentburster.common.settings.model.ConnectionFileInfo;
import com.sourcekraft.documentburster.common.settings.model.DocumentBursterConnectionDatabaseSettings;
import com.sourcekraft.documentburster.common.settings.model.DocumentBursterConnectionEmailSettings;
import com.sourcekraft.documentburster.common.settings.model.DocumentBursterSettings;
import com.sourcekraft.documentburster.common.settings.model.DocumentBursterSettingsInternal;
import com.sourcekraft.documentburster.common.settings.model.ReportingSettings;
import com.sourcekraft.documentburster.utils.ReportSettingsFiles;

import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

@RestController
@RequestMapping(value = "/api/reports")
public class ReportsController {

	/** The report template's output type, as the report's settings name it. */
	private static final String OUTPUT_TYPE = "the output type: html, docx, fop2pdf, jasper, dashboard, ...";

	/** The report's Groovy scripts, by type. */
	private static final String SCRIPT_TYPE = "datasourceScript, paramsSpecScript, transformScript, "
			+ "tabulatorConfigScript, chartConfigScript or pivotTableConfigScript";

	private static final Logger log = LoggerFactory.getLogger(ReportsController.class);
	private static final String PASSWORD_MASK = "******";

	@Autowired
	ReportsService rbSettingsService;

	@Autowired
	ReportingService reportingService;

	@Autowired
	FileSystemService fileSystemService;

	@Autowired
	IOUtilsService ioUtilsService;

	@Autowired
	CanvasExportService canvasExportService;

	@Autowired
	LimitsService limitsService;

	/** Layer 1: a report whose connection this caller may not use is neither listed nor readable. */
	@Autowired
	ReportAccess reportAccess;

	@Autowired
	LimitsSandbox limitsSandbox;

	@Autowired
	DashboardAccess dashboardAccess;

	@Autowired
	CubeRuntimeService cubeRuntimeService;

	/** W5: whether this caller has an account to keep their own view of a live cube under. */
	@Autowired
	CubeViewers cubeViewers;

	/** Row 0 of the precedence table: who is asking, in the form a widget's SQL compares against. */
	@Autowired
	UserVariables userVariables;

	private final ObjectMapper objectMapper = new ObjectMapper();

	// ── Password masking helpers ──

	/**
	 * Replace all password/secret fields with PASSWORD_MASK before returning to
	 * the frontend.
	 */
	private void maskPasswords(DocumentBursterSettings dbSettings) {
		if (dbSettings == null || dbSettings.settings == null)
			return;

		if (dbSettings.settings.emailserver != null) {
			dbSettings.settings.emailserver.userpassword = maskIfSecret(dbSettings.settings.emailserver.userpassword);
		}
		if (dbSettings.settings.smssettings != null && dbSettings.settings.smssettings.twilio != null) {
			dbSettings.settings.smssettings.twilio.authtoken = maskIfSecret(dbSettings.settings.smssettings.twilio.authtoken);
			// accountsid is NOT a secret — displayed as normal text
		}
		if (dbSettings.settings.simplejavamail != null && dbSettings.settings.simplejavamail.proxy != null) {
			dbSettings.settings.simplejavamail.proxy.password = maskIfSecret(dbSettings.settings.simplejavamail.proxy.password);
		}
		if (dbSettings.settings.qualityassurance != null && dbSettings.settings.qualityassurance.emailserver != null) {
			dbSettings.settings.qualityassurance.emailserver.userpassword = maskIfSecret(dbSettings.settings.qualityassurance.emailserver.userpassword);
		}
	}

	/** See {@link com.flowkraft.security.SecretMask#of}. */
	private String maskIfSecret(String value) {
		return com.flowkraft.security.SecretMask.of(value);
	}

	/**
	 * When the frontend sends PASSWORD_MASK for a password field, load the
	 * existing encrypted value from disk so we never overwrite with the literal
	 * mask string.
	 */
	private void preserveExistingPasswords(DocumentBursterSettings incoming, String fullPath) throws Exception {
		// Only load existing settings if the incoming data actually contains masked passwords
		boolean hasMaskedPasswords = false;

		if (incoming.settings != null) {
			if (incoming.settings.emailserver != null
					&& PASSWORD_MASK.equals(incoming.settings.emailserver.userpassword)) {
				hasMaskedPasswords = true;
			}
			if (incoming.settings.smssettings != null && incoming.settings.smssettings.twilio != null
					&& PASSWORD_MASK.equals(incoming.settings.smssettings.twilio.authtoken)) {
				hasMaskedPasswords = true;
			}
			if (incoming.settings.simplejavamail != null && incoming.settings.simplejavamail.proxy != null
					&& PASSWORD_MASK.equals(incoming.settings.simplejavamail.proxy.password)) {
				hasMaskedPasswords = true;
			}
			if (incoming.settings.qualityassurance != null && incoming.settings.qualityassurance.emailserver != null
					&& PASSWORD_MASK.equals(incoming.settings.qualityassurance.emailserver.userpassword)) {
				hasMaskedPasswords = true;
			}
		}

		if (!hasMaskedPasswords) {
			return;
		}

		DocumentBursterSettings existing = rbSettingsService.loadSettings(fullPath);
		if (existing == null || existing.settings == null) {
			return;
		}

		if (incoming.settings.emailserver != null
				&& PASSWORD_MASK.equals(incoming.settings.emailserver.userpassword)
				&& existing.settings.emailserver != null) {
			incoming.settings.emailserver.userpassword = existing.settings.emailserver.userpassword;
		}

		if (incoming.settings.smssettings != null && incoming.settings.smssettings.twilio != null) {
			if (PASSWORD_MASK.equals(incoming.settings.smssettings.twilio.authtoken)
					&& existing.settings.smssettings != null
					&& existing.settings.smssettings.twilio != null) {
				incoming.settings.smssettings.twilio.authtoken = existing.settings.smssettings.twilio.authtoken;
			}
			// accountsid is NOT a secret — no preservation needed
		}

		if (incoming.settings.simplejavamail != null && incoming.settings.simplejavamail.proxy != null
				&& PASSWORD_MASK.equals(incoming.settings.simplejavamail.proxy.password)
				&& existing.settings.simplejavamail != null
				&& existing.settings.simplejavamail.proxy != null) {
			incoming.settings.simplejavamail.proxy.password = existing.settings.simplejavamail.proxy.password;
		}

		if (incoming.settings.qualityassurance != null && incoming.settings.qualityassurance.emailserver != null
				&& PASSWORD_MASK.equals(incoming.settings.qualityassurance.emailserver.userpassword)
				&& existing.settings.qualityassurance != null
				&& existing.settings.qualityassurance.emailserver != null) {
			incoming.settings.qualityassurance.emailserver.userpassword = existing.settings.qualityassurance.emailserver.userpassword;
		}
	}

	// Connection password masking moved to ConnectionsController

	// ── V4: Collection list (replaces /load-all, /load-all-minimal, /load-templates-all) ──

	/**
	 * {@code JOB_OPERATOR} — the list is how Processing offers a report to run, so an operator needs it.
	 * Reading a report's <em>contents</em> (templates, scripts, datasource) is {@code REPORT_AUTHOR}
	 * below: those are the files that can hold a query, a path or a credential.
	 */
	@PreAuthorize("hasRole('JOB_OPERATOR')")
	@Operation(summary = "The reports, or the report templates")
	@Tag(name = ApiAreas.REPORTS)
	@GetMapping(consumes = MediaType.ALL_VALUE)
	public Flux<ConfigurationFileInfo> listReports(
			@Parameter(description = "true answers each report's settings too") @RequestParam(required = false) Boolean withDetails,
			@Parameter(description = "templates answers the report templates instead of the reports") @RequestParam(required = false) String type) throws Exception {
		if ("templates".equals(type)) {
			return Flux.fromStream(rbSettingsService.loadRbTemplatesAll());
		}
		if (Boolean.TRUE.equals(withDetails)) {
			return Flux.fromStream(visibleToCaller(rbSettingsService.loadSettingsAll()));
		}
		return Flux.fromStream(visibleToCaller(rbSettingsService.loadSettingsAllMinimal()));
	}

	/**
	 * Offering a report that would be refused the moment it is submitted is a worse answer than not
	 * offering it, so the list asks the same question dispatch asks.
	 *
	 * <p>The connection codes come out of the scan that has already read every report — the filter
	 * costs no second pass over {@code config/reports} — and for an unlimited caller, which is every
	 * administrator and everybody in no limiting group, it costs one null check per report.
	 */
	private Stream<ConfigurationFileInfo> visibleToCaller(Stream<ConfigurationFileInfo> reports) {

		// Both questions are asked once here, not once per report: layer 2 is a single query for the
		// ids the caller's groups name, and layer 1 a single read of their limits.
		Set<String> grantedIds = reportAccess.reportIdsAllowedByGrants();
		boolean limited = reportAccess.isLimited();

		if (grantedIds == null && !limited)
			return reports;

		return reports.filter(report -> visibleToCaller(report, grantedIds, limited));
	}

	/**
	 * @param grantedIds the ids layer 2 restricts this caller to, or null when it restricts them to
	 *                   nothing at all — which is every report, the default decision 7 settled
	 */
	private boolean visibleToCaller(ConfigurationFileInfo report, Set<String> grantedIds, boolean limited) {

		if (reportAccess.isGrantedDashboard(report.folderName))
			return true;

		if (grantedIds != null && !grantedIds.contains(report.folderName))
			return false;

		if (!limited)
			return true;

		return reportAccess.allowsDeclaredConnections(
				Stream.of(report.dbConnCode, report.dbConnectionCode).filter(StringUtils::isNotBlank).toList());
	}

	// ── V4: Single report detail by ID (replaces /load-config-details?path=...) ──

	/**
	 * The same question the list asks, asked of one report.
	 *
	 * <p>This is where a report id is <em>typed</em> rather than picked: the screens reach it with an
	 * id they read out of the filtered list, but nothing stops a caller asking for an id that list
	 * never offered. A filtered list is a courtesy; this is the rule.
	 */
	@PreAuthorize("hasRole('JOB_OPERATOR')")
	@Operation(summary = "One report's details")
	@Tag(name = ApiAreas.REPORTS)
	@GetMapping(value = "/{reportId}", consumes = MediaType.ALL_VALUE)
	public Mono<ConfigurationFileInfo> getReportDetails(@PathVariable String reportId) throws Exception {
		reportAccess.assertReportRunnable(reportId);
		String path = resolveSettingsPath(reportId);
		ConfigurationFileInfo details = rbSettingsService.loadConfigDetails(path);
		return details != null ? Mono.just(details) : Mono.empty();
	}

	// ── V4.1: Report config for web component (moved from ReportingController) ──

	@Operation(summary = "The report's configuration as its components read it: paths resolved, defaults merged")
	@Tag(name = ApiAreas.REPORT_DATA)
	@GetMapping(value = "/{reportId}/config", consumes = MediaType.ALL_VALUE)
	public Mono<ReportFullConfigDto> getReportConfig(@PathVariable String reportId,
			HttpServletRequest httpRequest) throws Exception {

		// Reading a report's config is half of opening it, so a dashboard viewer may only ask for a
		// report their groups grant. A token request carries its own, narrower permission and is left
		// alone; every other role passes through unchanged.
		dashboardAccess.check(reportId, httpRequest);
		// Reading a report's config is the other half of opening it, and layer 1 applies to a
		// signed-in caller here exactly as it does at dispatch. A granted dashboard is the carve-out
		// and passes through ReportAccess untouched.
		reportAccess.assertReportReadable(reportId, httpRequest);

		ReportFullConfigDto config = reportingService.loadReportConfig(reportId);

		Map<String, Object> lockedParams = LockedParams.of(httpRequest);
		if (!lockedParams.isEmpty())
			config.lockedParams = lockedParams;

		return Mono.just(config);
	}

	// ── V4.1: Report data (moved from ReportingController) ──

	@Operation(summary = "The report's rows, a page at a time")
	@Tag(name = ApiAreas.REPORT_DATA)
	@GetMapping(value = "/{reportId}/data", consumes = MediaType.ALL_VALUE)
	public Mono<ReportDataResult> fetchReportData(
			@PathVariable String reportId,
			@RequestParam(required = false) Integer page,
			@RequestParam(required = false) Integer size,
			@Parameter(description = "true answers the report's sample rows; a locked view ignores it") @RequestParam(required = false, defaultValue = "false") Boolean testMode,
			@Parameter(description = "the widget of a dashboard whose rows are asked for") @RequestParam(required = false) String componentId,
			@RequestParam Map<String, String> parameters,
			HttpServletRequest httpRequest) throws Exception {

		dashboardAccess.check(reportId, httpRequest);
		// The data door. Reading C's rows here is the same act as running the report that reads C.
		reportAccess.assertReportReadable(reportId, httpRequest);

		// The report's parameters only: the keys that steer this request are its own arguments.
		parameters.remove("page");
		parameters.remove("size");
		parameters.remove("testMode");
		parameters.remove("componentId");

		// A share link or embed token that locks parameters wins over whatever the viewer put in the
		// query string — the value is read from the signed token, not from the request, so editing the
		// URL changes nothing. testMode goes with it: it serves sample rows from a different path, and
		// a locked view must not have a second, unlocked way to produce data.
		Map<String, Object> lockedParams = LockedParams.of(httpRequest);
		if (!lockedParams.isEmpty()) {
			lockedParams.forEach((name, value) -> parameters.put(name, LockedParams.asQueryValue(value)));
			testMode = Boolean.FALSE;
		}

		// Row 0 of the precedence table, and it comes last on purpose: whatever the query string said
		// about a dp_ name is overwritten here by what the session or the token actually says. A viewer
		// asking for ?dp_user_id=boss gets their own rows, not the boss's.
		parameters.putAll(userVariables.of(httpRequest));

		String sort = extractBracketParams(parameters, "sort");
		String filter = extractBracketParams(parameters, "filter");
		ReportDataResult result = reportingService.fetchReportData(reportId, parameters, componentId, testMode);
		result = reportingService.applyServerSideOperations(result, page, size, sort, filter);
		return Mono.just(result);
	}

	@Operation(summary = "The rows of a report whose parameters loop multiple rows, for the rows of values in the body (one per document): what Generate would make documents of, nothing generated")
	@Tag(name = ApiAreas.REPORT_DATA)
	@PostMapping(value = "/{reportId}/data", consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
	public Mono<ReportDataResult> fetchReportDataForRows(@PathVariable String reportId,
			@RequestBody Map<String, Object> request, HttpServletRequest httpRequest) throws Exception {

		// The same door as GET /data, with the values in the body: they are rows, too many for a URL.
		dashboardAccess.check(reportId, httpRequest);
		reportAccess.assertReportReadable(reportId, httpRequest);

		// A share link or embed token that locks parameters fixes the values the report runs with; rows the
		// caller writes would be a second, unlocked way to produce data.
		if (!LockedParams.of(httpRequest).isEmpty())
			throw new ResponseStatusException(HttpStatus.FORBIDDEN,
					"The parameters of this view are locked: it cannot run the report for other values.");

		List<Map<String, Object>> paramRows = castRows(request.get("paramRows"));
		if (paramRows.isEmpty())
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
					"paramRows is required: one object of parameter values per document.");

		return Mono.just(reportingService.fetchReportDataForRows(reportId, paramRows, userVariables.of(httpRequest)));
	}

	/** The body's {@code paramRows}, as rows: the JSON objects in it, nothing else. */
	@SuppressWarnings("unchecked")
	private static List<Map<String, Object>> castRows(Object paramRows) {
		List<Map<String, Object>> rows = new ArrayList<>();
		if (paramRows instanceof List)
			for (Object row : (List<Object>) paramRows)
				if (row instanceof Map)
					rows.add((Map<String, Object>) row);
		return rows;
	}

	// ── W2: the live cube of a published dashboard ──
	//
	// Five endpoints beside /data, because a live cube is a second kind of report data: the rows a
	// viewer's own selection asks for. They make the same two checks /data makes, in the same order,
	// and take the cube, its name and its connection from the dashboard's own
	// {reportId}-cube-widgets.json — never from the request. Everything else is CubeRuntimeService's.

	@Operation(summary = "The live cube behind one component of a dashboard, as much of it as a viewer may see")
	@Tag(name = ApiAreas.REPORT_DATA)
	@GetMapping(value = "/{reportId}/cube/{componentId}/meta", consumes = MediaType.ALL_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
	public Mono<Map<String, Object>> getLiveCubeMeta(@PathVariable String reportId,
			@PathVariable String componentId, HttpServletRequest httpRequest) throws Exception {

		dashboardAccess.check(reportId, httpRequest);
		// The field tree of a live cube is part of opening this dashboard, so it is the data door again.
		reportAccess.assertReportReadable(reportId, httpRequest);

		// W5: the answer carries this viewer's own view, so the first render is already theirs.
		Map<String, Object> meta = cubeRuntimeService.meta(reportId, componentId, cubeViewers.of(httpRequest));

		// R4: which of this card's parameters this link has already answered. The card draws them
		// as the page's own parameter bar does - the value shown, the control disabled, "Fixed by
		// this link" under it - and the value it draws is the signed one, read here and not from
		// the query string. What is drawn and what is filtered therefore cannot disagree: the
		// question below goes through the same override a few dozen lines down.
		Map<String, Object> locked = LockedParams.of(httpRequest);
		if (!locked.isEmpty() && meta.containsKey("parameters"))
			meta.put("lockedParams", locked);

		return Mono.just(meta);
	}

	@Operation(summary = "The rows one selection of a dashboard's live cube asks for")
	@Tag(name = ApiAreas.REPORT_DATA)
	@PostMapping(value = "/{reportId}/cube/{componentId}/query", consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
	public Mono<Map<String, Object>> queryLiveCube(@PathVariable String reportId,
			@PathVariable String componentId, @RequestBody(required = false) Map<String, Object> request,
			HttpServletRequest httpRequest) throws Exception {

		dashboardAccess.check(reportId, httpRequest);
		reportAccess.assertReportReadable(reportId, httpRequest);

		// Row 0 of the precedence table again, and the same call /data makes a few lines above: the
		// live cube learns who is asking from the session or the credential, never from the request.
		return Mono.just(cubeRuntimeService.query(reportId, componentId,
				withLockedParams(request, httpRequest), userVariables.of(httpRequest)));
	}

	@Operation(summary = "The SQL one selection of a dashboard's live cube would be answered by")
	@Tag(name = ApiAreas.REPORT_DATA)
	@PostMapping(value = "/{reportId}/cube/{componentId}/sql", consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
	public Mono<Map<String, Object>> liveCubeSql(@PathVariable String reportId,
			@PathVariable String componentId, @RequestBody(required = false) Map<String, Object> request,
			HttpServletRequest httpRequest) throws Exception {

		dashboardAccess.check(reportId, httpRequest);
		reportAccess.assertReportReadable(reportId, httpRequest);

		// The same two doors as the rows, although no row is read: what the SQL says about the
		// cube is as much this dashboard's as the numbers are. Whether this widget shows it at
		// all is the author's own showSql, and CubeRuntimeService answers 403 when it is off.
		return Mono.just(cubeRuntimeService.sql(reportId, componentId,
				withLockedParams(request, httpRequest)));
	}

	@Operation(summary = "The rows behind one number of a dashboard's live cube")
	@Tag(name = ApiAreas.REPORT_DATA)
	@PostMapping(value = "/{reportId}/cube/{componentId}/drill", consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
	public Mono<Map<String, Object>> drillLiveCube(@PathVariable String reportId,
			@PathVariable String componentId, @RequestBody(required = false) Map<String, Object> request,
			HttpServletRequest httpRequest) throws Exception {

		dashboardAccess.check(reportId, httpRequest);
		reportAccess.assertReportReadable(reportId, httpRequest);

		// The rows behind a number are rows, so they pass the same door and carry the same
		// accessFilter as the number did: a viewer drills into their own rows and nobody else's.
		return Mono.just(cubeRuntimeService.drill(reportId, componentId,
				withLockedParams(request, httpRequest), userVariables.of(httpRequest)));
	}

	@Operation(summary = "The values one dimension of a dashboard's live cube may be filtered by")
	@Tag(name = ApiAreas.REPORT_DATA)
	@PostMapping(value = "/{reportId}/cube/{componentId}/filter-options", consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
	public Mono<Map<String, Object>> liveCubeFilterOptions(@PathVariable String reportId,
			@PathVariable String componentId, @RequestBody(required = false) Map<String, Object> request,
			HttpServletRequest httpRequest) throws Exception {

		dashboardAccess.check(reportId, httpRequest);
		reportAccess.assertReportReadable(reportId, httpRequest);

		Map<String, Object> asked = request != null ? request : Map.of();
		String dimension = asked.get("dimension") != null ? asked.get("dimension").toString() : null;
		String search = asked.get("search") != null ? asked.get("search").toString() : null;
		// A cube whose conditions use the dashboard's parameters offers the values of the period
		// the viewer is looking at, so the popover sends the same params the table was asked
		// with (R1).
		Map<String, Object> params = lockedOver(asked.get("params") instanceof Map
				? castParams(asked.get("params")) : Map.of(), httpRequest);
		return Mono.just(cubeRuntimeService.filterOptions(reportId, componentId, dimension, search,
				userVariables.of(httpRequest), params));
	}

	@Operation(summary = "One filter's options for the values the viewer picked, when its SELECT names other filters")
	@Tag(name = ApiAreas.REPORT_DATA)
	@PostMapping(value = "/{reportId}/parameter-options", consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
	public Mono<Map<String, Object>> parameterOptions(@PathVariable String reportId,
			@RequestBody(required = false) Map<String, Object> request, HttpServletRequest httpRequest)
			throws Exception {

		// The options the config already answered, asked again for other values: the same two
		// checks /config makes, a share link's locks over the viewer's values, and the person's own
		// dp_ values over whatever the body says, as /data does.
		dashboardAccess.check(reportId, httpRequest);
		reportAccess.assertReportReadable(reportId, httpRequest);

		Map<String, Object> asked = request != null ? request : Map.of();
		String param = asked.get("param") != null ? asked.get("param").toString() : "";
		Map<String, Object> params = new LinkedHashMap<>(lockedOver(asked.get("params") instanceof Map
				? castParams(asked.get("params")) : Map.of(), httpRequest));
		params.putAll(userVariables.of(httpRequest));
		Map<String, Object> answer = new LinkedHashMap<>();
		answer.put("options", reportingService.parameterOptions(reportId, param, params));
		return Mono.just(answer);
	}

	/** The body's own {@code params} map, as a map — the request is JSON, so the keys are names. */
	@SuppressWarnings("unchecked")
	private static Map<String, Object> castParams(Object params) {
		return (Map<String, Object>) params;
	}

	/**
	 * The body a live cube is answered from, with a share link's or an embed token's locked
	 * parameters written over whatever it says (R4).
	 *
	 * <p>The same rule as {@code /data} a few dozen lines above, and the same reason: the value is
	 * read from the signed token and not from the request, so editing the page's JavaScript
	 * changes nothing. A dashboard shared with one country locked to Germany shows Germany on its
	 * frozen tiles and on its live cube alike — the two must not disagree, and the way to be sure
	 * they cannot is that both read the lock from the same place.
	 */
	private static Map<String, Object> withLockedParams(Map<String, Object> request,
			HttpServletRequest httpRequest) {

		Map<String, Object> locked = LockedParams.of(httpRequest);
		if (locked.isEmpty())
			return request;

		Map<String, Object> body = request != null ? new LinkedHashMap<>(request) : new LinkedHashMap<>();
		body.put("params", lockedOver(
				body.get("params") instanceof Map ? castParams(body.get("params")) : Map.of(), httpRequest));
		return body;
	}

	/** The viewer's answers with the locked ones over them; the map itself is never changed. */
	private static Map<String, Object> lockedOver(Map<String, Object> params,
			HttpServletRequest httpRequest) {

		Map<String, Object> locked = LockedParams.of(httpRequest);
		if (locked.isEmpty())
			return params;

		Map<String, Object> answered = new LinkedHashMap<>(params != null ? params : Map.of());
		locked.forEach((name, value) -> answered.put(name, LockedParams.asQueryValue(value)));
		return answered;
	}

	// ── W5: the viewer's own view of one live cube ──
	//
	// Three more endpoints beside W2's four, behind the same lock and the same two checks. They are
	// deliberately NOT among the report-scoped paths EmbedTokenAuthorizationManager opens: a share
	// link and an embed token name no person, so there is no account to keep a view under and such a
	// caller is refused here (401) and keeps its view in its own browser instead.

	@Operation(summary = "The view this viewer saved for one live cube of a dashboard")
	@Tag(name = ApiAreas.REPORT_DATA)
	@GetMapping(value = "/{reportId}/cube/{componentId}/my-view", consumes = MediaType.ALL_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
	public ResponseEntity<Map<String, Object>> getMyCubeView(@PathVariable String reportId,
			@PathVariable String componentId, HttpServletRequest httpRequest) throws Exception {

		dashboardAccess.check(reportId, httpRequest);
		reportAccess.assertReportReadable(reportId, httpRequest);

		Map<String, Object> view = cubeRuntimeService.myView(reportId, componentId, cubeViewers.of(httpRequest));
		return view == null ? ResponseEntity.noContent().build() : ResponseEntity.ok(view);
	}

	@Operation(summary = "Saves what this viewer is looking at, as their own view of one live cube")
	@Tag(name = ApiAreas.REPORT_DATA)
	@PutMapping(value = "/{reportId}/cube/{componentId}/my-view", consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
	public ResponseEntity<Map<String, Object>> saveMyCubeView(@PathVariable String reportId,
			@PathVariable String componentId, @RequestBody(required = false) Map<String, Object> request,
			HttpServletRequest httpRequest) throws Exception {

		dashboardAccess.check(reportId, httpRequest);
		reportAccess.assertReportReadable(reportId, httpRequest);

		return ResponseEntity
				.ok(cubeRuntimeService.saveMyView(reportId, componentId, request, cubeViewers.of(httpRequest)));
	}

	@Operation(summary = "Reset view: this viewer goes back to the one the dashboard's author published")
	@Tag(name = ApiAreas.REPORT_DATA)
	@DeleteMapping(value = "/{reportId}/cube/{componentId}/my-view", consumes = MediaType.ALL_VALUE)
	public ResponseEntity<Void> resetMyCubeView(@PathVariable String reportId,
			@PathVariable String componentId, HttpServletRequest httpRequest) throws Exception {

		dashboardAccess.check(reportId, httpRequest);
		reportAccess.assertReportReadable(reportId, httpRequest);

		cubeRuntimeService.deleteMyView(reportId, componentId, cubeViewers.of(httpRequest));
		return ResponseEntity.noContent().build();
	}

	private String extractBracketParams(Map<String, String> params, String prefix) throws Exception {
		TreeMap<Integer, Map<String, String>> indexed = new TreeMap<>();
		String pat = prefix + "[";
		Iterator<Map.Entry<String, String>> it = params.entrySet().iterator();
		while (it.hasNext()) {
			Map.Entry<String, String> e = it.next();
			if (e.getKey().startsWith(pat)) {
				String rest = e.getKey().substring(pat.length());
				int cb = rest.indexOf(']');
				int idx = Integer.parseInt(rest.substring(0, cb));
				String key = rest.substring(cb + 2, rest.length() - 1);
				indexed.computeIfAbsent(idx, k -> new LinkedHashMap<>()).put(key, e.getValue());
				it.remove();
			}
		}
		if (indexed.isEmpty()) return null;
		return objectMapper.writeValueAsString(new ArrayList<>(indexed.values()));
	}

	@PreAuthorize("hasRole('REPORT_AUTHOR')")
	@Operation(summary = "A file a report template uses: an image, a font, a stylesheet")
	@Tag(name = ApiAreas.REPORTS)
	@GetMapping(value = "/serve-asset", produces = MediaType.ALL_VALUE)
	public Mono<ResponseEntity<?>> serveAsset(@RequestParam String path) throws Exception {
		// System.out.println("========== SERVE ASSET ENDPOINT CALLED ==========");
		// System.out.println("Path requested: " + path);

		String fullPath = resolvePathAgainstPortableDir(
				URLDecoder.decode(path, StandardCharsets.UTF_8.toString()));

		// System.out.println("Full path: " + fullPath);

		// Determine content type based on file extension
		String contentType = MimeTypeUtils.determineContentType(fullPath);

		// Return 404 gracefully for missing assets — avoids a 500 stack trace in
		// errors.log when a report template references fonts/images that haven't been
		// copied yet (e.g. gallery assets used in a report template directory).
		if (!new File(fullPath).exists()) {
			return Mono.just(ResponseEntity.notFound().<Object>build());
		}

		// For images and binary files
		if (!contentType.startsWith("text/")) {
			return Mono.fromCallable(() -> {
				byte[] fileData = ioUtilsService.readBinaryFile(fullPath);
				return ResponseEntity.ok().header("Content-Type", contentType) // Set content type explicitly
						.header("Accept", "*/*") // Accept any content type
						.body(fileData);
			});
		}
		// For text files (CSS, JS, etc.)
		else {
			return Mono.fromCallable(() -> {
				String fileContent = fileSystemService.unixCliCat(fullPath);
				return ResponseEntity.ok().header("Content-Type", contentType) // Set content type explicitly
						.header("Accept", "*/*") // Accept any content type
						.body(fileContent);
			});
		}
	}

	@PreAuthorize("hasRole('REPORT_AUTHOR')")
	@Operation(summary = "A template file shown as an HTML page")
	@Tag(name = ApiAreas.REPORTS)
	@GetMapping(value = "/preview-template", produces = MediaType.TEXT_HTML_VALUE)
	public Mono<ResponseEntity<String>> viewTemplate(@RequestParam String path) throws Exception {
		String fullPath = resolvePathAgainstPortableDir(
				URLDecoder.decode(path, StandardCharsets.UTF_8.toString()));

		boolean isXml = path.toLowerCase().endsWith(".xml");

		return Mono.fromCallable(() -> {
			// Read the HTML content
			String htmlContent = StringUtils.EMPTY;

			if (isXml) {
				// Parse XML using Settings and get EmailSettings.html
				Settings settings = new Settings(fullPath);

				settings.loadSettings();
				htmlContent = settings.getEmailSettings().html;
				if (htmlContent == null) {
					htmlContent = "<!-- No HTML email content found in XML -->";
				}
			} else {
				// Read the HTML content as before
				htmlContent = fileSystemService.unixCliCat(fullPath);
			}

			// Get the base directory from the path
			String baseDir = path.substring(0, path.lastIndexOf('/') + 1);

			// Process the HTML to fix relative URLs
			Document doc = Jsoup.parse(htmlContent);

			// Fix image sources
			Elements images = doc.select("img[src]");
			for (Element img : images) {
				String src = img.attr("src");
				if (!src.startsWith("http") && !src.startsWith("data:") && !src.startsWith("/api/")) {
					// Remove ./ if present
					src = src.replaceFirst("^\\./", "");
					img.attr("src", "/api/reports/serve-asset?path=" + Utils.encodeURIComponent(baseDir + src));
				}
			}

			// Fix CSS links
			Elements links = doc.select("link[href]");
			for (Element link : links) {
				String href = link.attr("href");
				if (!href.startsWith("http") && !href.startsWith("data:") && !href.startsWith("/api/")) {
					// Remove ./ if present
					href = href.replaceFirst("^\\./", "");
					link.attr("href", "/api/reports/serve-asset?path=" + Utils.encodeURIComponent(baseDir + href));
				}
			}

			// Fix background images and font URLs in style elements
			Elements styles = doc.select("style");
			for (Element style : styles) {
				String css = style.html();

				// Fix background-image URLs
				Pattern bgPattern = Pattern
						.compile("background-image:\\s*url\\(['\"]((?!http|data:|/api)[^'\"]*)['\"]*\\)");
				Matcher bgMatcher = bgPattern.matcher(css);
				StringBuffer bgSb = new StringBuffer();
				while (bgMatcher.find()) {
					String path1 = bgMatcher.group(1).replaceFirst("^\\./", "");
					bgMatcher.appendReplacement(bgSb,
							"background-image: url('/api/reports/serve-asset?path=" + baseDir + path1 + "')");
				}
				bgMatcher.appendTail(bgSb);
				css = bgSb.toString();

				// Fix @font-face src URLs
				Pattern fontPattern = Pattern.compile("src:\\s*url\\(['\"]((?!http|data:|/api)[^'\"]*)['\"]*\\)");
				Matcher fontMatcher = fontPattern.matcher(css);
				StringBuffer fontSb = new StringBuffer();
				while (fontMatcher.find()) {
					String path1 = fontMatcher.group(1).replaceFirst("^\\./", "");
					fontMatcher.appendReplacement(fontSb,
							"src: url('/api/reports/serve-asset?path=" + baseDir + path1 + "')");
				}
				fontMatcher.appendTail(fontSb);
				css = fontSb.toString();

				style.html(css);
			}

			// Fix background images in style attributes
			Elements elementsWithStyle = doc.select("[style*=background-image]");
			for (Element el : elementsWithStyle) {
				String style = el.attr("style");
				Pattern pattern = Pattern
						.compile("background-image:\\s*url\\(['\"]((?!http|data:|/api)[^'\"]*)['\"]*\\)");
				Matcher matcher = pattern.matcher(style);
				StringBuffer sb = new StringBuffer();
				while (matcher.find()) {
					String path1 = matcher.group(1).replaceFirst("^\\./", "");
					matcher.appendReplacement(sb,
							"background-image: url('/api/reports/serve-asset?path=" + baseDir + path1 + "')");
				}
				matcher.appendTail(sb);
				el.attr("style", sb.toString());
			}

			// Inject web components bundle if dashboard components are present
			String rawHtml = doc.outerHtml();
			if (rawHtml.contains("<rb-tabulator") || rawHtml.contains("<rb-chart")
					|| rawHtml.contains("<rb-pivot-table") || rawHtml.contains("<rb-parameters")) {
				doc.body().appendElement("script")
						.attr("src", WebComponentsAddress.of("rb-webcomponents.umd.js"));
			}

			// Convert back to HTML string
			String processedHtml = doc.outerHtml();

			return ResponseEntity.ok().header("Content-Type", "text/html").body(processedHtml);
		});
	}


	// ── Phase 2: High-level atomic configuration endpoints ──

	@PreAuthorize("hasRole('REPORT_AUTHOR')")
	@Operation(summary = "Creates a report")
	@Tag(name = ApiAreas.REPORTS)
	@PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
	public Mono<ResponseEntity<ConfigurationFileInfo>> createConfiguration(@RequestBody Map<String, Object> request)
			throws Exception {

		String reportId = (String) request.get("reportId");
		String templateName = (String) request.get("templateName");
		boolean capReportDistribution = Boolean.TRUE.equals(request.get("capReportDistribution"));
		boolean capReportGenerationMailMerge = Boolean.TRUE.equals(request.get("capReportGenerationMailMerge"));
		String copyFromReportId = (String) request.get("copyFromReportId");

		ConfigurationFileInfo result = rbSettingsService.createConfiguration(reportId, templateName,
				capReportDistribution, capReportGenerationMailMerge, copyFromReportId);

		return Mono.just(ResponseEntity.status(HttpStatus.CREATED).body(result));
	}

	@PreAuthorize("hasRole('REPORT_AUTHOR')")
	@Operation(summary = "Copies a report under a new id")
	@Tag(name = ApiAreas.REPORTS)
	@PostMapping(value = "/{reportId}/duplicate", consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
	public Mono<ResponseEntity<ConfigurationFileInfo>> duplicateConfiguration(@PathVariable String reportId,
			@RequestBody Map<String, Object> request) throws Exception {

		String targetReportId = (String) request.get("targetReportId");
		String newTemplateName = (String) request.get("templateName");
		boolean capReportDistribution = Boolean.TRUE.equals(request.get("capReportDistribution"));
		boolean capReportGenerationMailMerge = Boolean.TRUE.equals(request.get("capReportGenerationMailMerge"));

		ConfigurationFileInfo result = rbSettingsService.duplicateConfiguration(reportId, targetReportId,
				newTemplateName, capReportDistribution, capReportGenerationMailMerge);

		return Mono.just(ResponseEntity.status(HttpStatus.CREATED).body(result));
	}

	@PreAuthorize("hasRole('REPORT_AUTHOR')")
	@Operation(summary = "Restores a report's default settings")
	@Tag(name = ApiAreas.REPORTS)
	@PostMapping(value = "/{reportId}/restore-defaults", consumes = MediaType.ALL_VALUE)
	public Mono<ResponseEntity<Void>> restoreDefaults(@PathVariable String reportId) throws Exception {
		rbSettingsService.restoreDefaults(reportId);
		return Mono.just(ResponseEntity.ok().build());
	}

	@PreAuthorize("hasRole('REPORT_AUTHOR')")
	@Operation(summary = "Deletes a report")
	@Tag(name = ApiAreas.REPORTS)
	@DeleteMapping(value = "/{reportId}")
	public Mono<ResponseEntity<Void>> deleteConfiguration(@PathVariable String reportId) throws Exception {
		rbSettingsService.deleteConfiguration(reportId);
		return Mono.just(ResponseEntity.ok().build());
	}

	// ── Phase 3: ID-based REST endpoints ──

	@Operation(summary = "Raw settings XML as stored on disk — the source of truth before path resolution or defaults are applied")
	@PreAuthorize("hasRole('JOB_OPERATOR')")
	@Tag(name = ApiAreas.REPORTS)
	@GetMapping(value = "/{reportId}/settings", consumes = MediaType.ALL_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
	public Mono<DocumentBursterSettings> loadReportSettings(@PathVariable String reportId) throws Exception {
		// The list already hides a report whose connection the caller may not use; this endpoint takes
		// the id straight from the caller and answers with the settings, connection code included, so
		// it asks the same question the list asked before it answers.
		//
		// `_defaults` is the exception because it is not a report: it is the product's own defaults
		// file, which every screen loads before any report is chosen, and which no report list ever
		// offered. Asking a report question about it would refuse it to everybody who is limited.
		if (!"_defaults".equals(reportId))
			reportAccess.assertReportRunnable(reportId);
		String fullPath = resolveSettingsPath(reportId);
		// System.out.println("[RB-DIAG] loadReportSettings reportId=" + reportId + " fullPath=" + fullPath);
		DocumentBursterSettings dbSettings = rbSettingsService.loadSettings(fullPath);
		// System.out.println("[RB-DIAG] loadReportSettings settings=" + (dbSettings.settings != null ? "OK version=" + dbSettings.settings.version : "NULL"));
		preserveExistingPasswords(dbSettings, fullPath);
		rbSettingsService.saveSettings(dbSettings, fullPath);
		maskPasswords(dbSettings);
		return Mono.just(dbSettings);
	}

	/**
	 * Load any settings.xml-shaped file by its path under PORTABLE_EXECUTABLE_DIR.
	 *
	 * Distinct from loadReportSettings(reportId), which always resolves to
	 * {reportId}/settings.xml. This endpoint is used by the configuration-load
	 * workflow (Configuration → reports list → Load) when the file under
	 * load is NOT the default settings.xml — e.g. migrated configs named
	 * {something}/15-settings-6.2-custom.xml.
	 */
	@PreAuthorize("hasRole('REPORT_AUTHOR')")
	@Operation(summary = "Loads a settings file by its path")
	@Tag(name = ApiAreas.REPORTS)
	@GetMapping(value = "/load-by-path", consumes = MediaType.ALL_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
	public Mono<DocumentBursterSettings> loadSettingsByPath(@RequestParam String path) throws Exception {
		String fullPath = resolvePathAgainstPortableDir(path);
		// System.out.println("[RB-DIAG] loadSettingsByPath path=" + path + " fullPath=" + fullPath);
		DocumentBursterSettings dbSettings = rbSettingsService.loadSettings(fullPath);
		// System.out.println("[RB-DIAG] loadSettingsByPath settings=" + (dbSettings.settings != null ? "OK version=" + dbSettings.settings.version : "NULL"));
		maskPasswords(dbSettings);
		return Mono.just(dbSettings);
	}

	@PreAuthorize("hasRole('REPORT_AUTHOR')")
	@Operation(summary = "Saves a report's settings")
	@Tag(name = ApiAreas.REPORTS)
	@PutMapping(value = "/{reportId}/settings")
	public void saveReportSettings(@PathVariable String reportId, @RequestBody DocumentBursterSettings settings)
			throws Exception {
		String fullPath = resolveSettingsPath(reportId);
		// System.out.println("[RB-DIAG] saveReportSettings reportId=" + reportId + " fullPath=" + fullPath);
		// System.out.println("[RB-DIAG] saveReportSettings settings=" + (settings.settings != null ? "OK burstfilename=" + settings.settings.burstfilename : "NULL"));
		preserveExistingPasswords(settings, fullPath);
		rbSettingsService.saveSettings(settings, fullPath);
	}

	@Operation(summary = "Data-source section from a separate datasource XML file on disk — distinct from the main settings.xml")
	@PreAuthorize("hasRole('REPORT_AUTHOR')")
	@Tag(name = ApiAreas.REPORTS)
	@GetMapping(value = "/{reportId}/datasource", consumes = MediaType.ALL_VALUE)
	public Mono<ReportingSettings> loadReportDataSource(@PathVariable String reportId) throws Exception {
		String fullPath = resolveSettingsPath(reportId);
		return Mono.just(rbSettingsService.loadSettingsReporting(fullPath));
	}

	@PreAuthorize("hasRole('REPORT_AUTHOR')")
	@Operation(summary = "Saves a report's data source")
	@Tag(name = ApiAreas.REPORTS)
	@PutMapping(value = "/{reportId}/datasource")
	public void saveReportDataSource(@PathVariable String reportId, @RequestBody ReportingSettings settings)
			throws Exception {
		assertDataSourceConnectionsAllowed(settings);
		String fullPath = resolveSettingsPath(reportId);
		rbSettingsService.saveSettingsReporting(settings, fullPath);
	}

	/**
	 * Refuses a datasource save that points the report at a database connection the caller may not
	 * use. Checked even when the connection is the one already saved: otherwise a limited author
	 * copies a report that is already on a blocked connection and gives it new SQL.
	 */
	private void assertDataSourceConnectionsAllowed(ReportingSettings settings) {

		if (settings == null || settings.report == null || settings.report.datasource == null)
			return;

		if (settings.report.datasource.sqloptions != null)
			limitsService.assertConnectionAllowed(settings.report.datasource.sqloptions.conncode);

		if (settings.report.datasource.scriptoptions != null)
			limitsService.assertConnectionAllowed(settings.report.datasource.scriptoptions.conncode);
	}

	@PreAuthorize("hasRole('REPORT_AUTHOR')")
	@Operation(summary = "The report's template for one output type")
	@Tag(name = ApiAreas.REPORTS)
	@GetMapping(value = "/{reportId}/template/{type}", produces = MediaType.TEXT_PLAIN_VALUE, consumes = MediaType.ALL_VALUE)
	public Mono<String> loadReportTemplate(@PathVariable String reportId,
			@Parameter(description = OUTPUT_TYPE) @PathVariable String type) throws Exception {
		String templatePath = resolveTemplatePath(reportId, type);
		String content = fileSystemService.unixCliCat(templatePath);
		return Mono.just(content != null ? content : "");
	}

	@PreAuthorize("hasRole('REPORT_AUTHOR')")
	@Operation(summary = "Saves the report's template for one output type")
	@Tag(name = ApiAreas.REPORTS)
	@PutMapping(value = "/{reportId}/template/{type}", consumes = "text/plain",
			produces = MediaType.APPLICATION_JSON_VALUE)
	public Mono<ResponseEntity<java.util.Map<String, String>>> saveReportTemplate(@PathVariable String reportId,
			@Parameter(description = OUTPUT_TYPE) @PathVariable String type, @RequestBody Optional<String> content,
			@Parameter(description = "a gallery template's folder, whose fonts and images are copied next to the template") @RequestParam(required = false) String assetSourceDir) throws Exception {
		String templatePath = resolveTemplatePath(reportId, type);
		assertTemplateSaveAllowed(templatePath);
		String relativeTemplatePath = resolveRelativeTemplatePath(reportId, type);
		return Mono.fromCallable(() -> {
			// Save template content
			fileSystemService.fsWriteStringToFile(templatePath, content);
			// Update ONLY documentpath in reporting.xml — do NOT overwrite other fields
			// (outputtype, conncode, etc.) which the frontend may have changed in memory.
			updateDocumentPathOnly(reportId, relativeTemplatePath);
			// Copy companion assets (fonts, images) from the gallery source directory into
			// the report template directory so that serve-asset can find them.
			// Uses StandardCopyOption.REPLACE_EXISTING — safe to call repeatedly (1st use
			// or 20th use); idempotent, never fails if files are already present.
			if (assetSourceDir != null && !assetSourceDir.isBlank()) {
				File srcDir = new File(resolvePathAgainstPortableDir(assetSourceDir));
				File dstDir = new File(templatePath).getParentFile();
				if (srcDir.isDirectory()) {
					for (File asset : srcDir.listFiles()) {
						String name = asset.getName().toLowerCase();
						if (asset.isFile() && !name.endsWith(".html") && !name.endsWith(".md")) {
							java.nio.file.Files.copy(asset.toPath(),
									new File(dstDir, asset.getName()).toPath(),
									java.nio.file.StandardCopyOption.REPLACE_EXISTING);
						}
					}
				}
			}
			// Return the new documentpath so the frontend can sync its in-memory copy
			return ResponseEntity.ok(java.util.Map.of("documentpath", relativeTemplatePath));
		});
	}

	// ── Simplified template endpoints (backend resolves path from config) ──

	/**
	 * GET /api/reports/{reportId}/preview — return the saved HTML dashboard template fragment.
	 */
	@PreAuthorize("hasRole('REPORT_AUTHOR')")
	@Operation(summary = "The saved HTML of a dashboard, for its preview")
	@Tag(name = ApiAreas.REPORTS)
	@GetMapping(value = "/{reportId}/preview", produces = MediaType.TEXT_HTML_VALUE, consumes = MediaType.ALL_VALUE)
	public ResponseEntity<String> getDashboardPreview(@PathVariable String reportId) throws Exception {
		String html = canvasExportService.getTemplateHtml(reportId);
		if (html == null) return ResponseEntity.notFound().build();
		return ResponseEntity.ok().contentType(MediaType.TEXT_HTML).body(html);
	}

	@PreAuthorize("hasRole('REPORT_AUTHOR')")
	@Operation(summary = "The report's template, for its configured output type")
	@Tag(name = ApiAreas.REPORTS)
	@GetMapping(value = "/{reportId}/template", produces = MediaType.TEXT_PLAIN_VALUE, consumes = MediaType.ALL_VALUE)
	public Mono<String> loadReportTemplateAuto(@PathVariable String reportId) throws Exception {
		String templatePath = resolveTemplatePathFromConfig(reportId);
		if (templatePath == null || templatePath.isEmpty()) {
			return Mono.just("");
		}
		// Skip binary template formats — they can't be displayed in a text editor
		if (templatePath.endsWith(".docx") || templatePath.endsWith(".xlsx")
				|| templatePath.endsWith(".pptx") || templatePath.endsWith(".odt")) {
			return Mono.just("");
		}
		String fullPath = resolvePathAgainstPortableDir(templatePath);
		String content = fileSystemService.unixCliCat(fullPath);
		return Mono.just(content != null ? content : "");
	}

	/**
	 * A report template is FreeMarker, so saving one is authoring executable content — not the same
	 * capability as viewing a report.
	 */
	@PreAuthorize("hasRole('REPORT_AUTHOR')")
	@Operation(summary = "Saves the report's template, for its configured output type")
	@Tag(name = ApiAreas.REPORTS)
	@PutMapping(value = "/{reportId}/template", consumes = "text/plain")
	public Mono<ResponseEntity<Void>> saveReportTemplateAuto(@PathVariable String reportId,
			@RequestBody Optional<String> content) throws Exception {
		String templatePath = resolveTemplatePathFromConfig(reportId);
		if (templatePath == null || templatePath.isEmpty()) {
			return Mono.just(new ResponseEntity<>(HttpStatus.NO_CONTENT));
		}
		assertTemplateSaveAllowed(templatePath);
		String fullPath = resolvePathAgainstPortableDir(templatePath);
		return Mono.fromCallable(() -> {
			fileSystemService.fsWriteStringToFile(fullPath, content);
			return new ResponseEntity<Void>(HttpStatus.OK);
		});
	}

	/**
	 * A Jasper template is code: its expressions compile and run inside the report. FreeMarker, HTML,
	 * XSL and DOCX stay allowed — FreeMarker is already hardened with SAFER_RESOLVER.
	 */
	private void assertTemplateSaveAllowed(String templatePath) {
		if (StringUtils.endsWithIgnoreCase(templatePath, ".jrxml"))
			limitsService.assertScriptsAllowed("save a Jasper template");
	}

	/**
	 * Load a Groovy DSL script for a report by type.
	 * Scripts live in the report's config folder: config/reports/{reportId}/{reportId}-{suffix}.groovy
	 */
	@PreAuthorize("hasRole('REPORT_AUTHOR')")
	@Operation(summary = "One of the report's Groovy scripts")
	@Tag(name = ApiAreas.REPORTS)
	@GetMapping(value = "/{reportId}/script/{scriptType}", produces = MediaType.TEXT_PLAIN_VALUE, consumes = MediaType.ALL_VALUE)
	public Mono<String> loadReportScript(@PathVariable String reportId,
			@Parameter(description = SCRIPT_TYPE) @PathVariable String scriptType)
			throws Exception {
		String suffix = resolveScriptSuffix(scriptType);
		if (suffix == null) {
			return Mono.just("");
		}
		String settingsPath = resolveSettingsPath(reportId);
		String configDir = new File(settingsPath).getParent();
		String scriptPath = configDir + "/" + reportId + "-" + suffix + ".groovy";
		File scriptFile = new File(scriptPath);
		if (!scriptFile.exists()) {
			return Mono.just("");
		}
		String content = fileSystemService.unixCliCat(scriptPath);
		return Mono.just(content != null ? content : "");
	}

	/**
	 * Save a Groovy DSL script for a report by type.
	 */
	@PreAuthorize("hasRole('REPORT_AUTHOR')")
	@Operation(summary = "Saves one of the report's Groovy scripts")
	@Tag(name = ApiAreas.REPORTS)
	@PutMapping(value = "/{reportId}/script/{scriptType}", consumes = "text/plain")
	public Mono<ResponseEntity<Void>> saveReportScript(@PathVariable String reportId,
			@Parameter(description = SCRIPT_TYPE) @PathVariable String scriptType, @RequestBody Optional<String> content) throws Exception {
		String suffix = resolveScriptSuffix(scriptType);
		if (suffix == null) {
			return Mono.just(new ResponseEntity<>(HttpStatus.BAD_REQUEST));
		}
		assertScriptSaveAllowed(suffix, content);
		assertNoReservedParameterNames(suffix, content);
		String settingsPath = resolveSettingsPath(reportId);
		String configDir = new File(settingsPath).getParent();
		String scriptPath = configDir + "/" + reportId + "-" + suffix + ".groovy";
		return Mono.fromCallable(() -> {
			fileSystemService.fsWriteStringToFile(scriptPath, content);
			return new ResponseEntity<Void>(HttpStatus.OK);
		});
	}

	/**
	 * Two of the six script types are programs the reporting engine runs as it bursts a report — the
	 * datasource script and the additional transformation — and a caller who may not run scripts may
	 * not save one. The other four are widget DSLs: the same authoring a chart needs, so they are
	 * sandbox-checked and saved, not refused.
	 */
	private void assertScriptSaveAllowed(String suffix, Optional<String> content) {

		if ("script".equals(suffix) || "additional-transformation".equals(suffix)) {
			limitsService.assertScriptsAllowed("save a Groovy script for a report");
			return;
		}

		limitsSandbox.check(content.orElse(""));
	}

	/**
	 * A dashboard may not declare a parameter named {@code dp_…}.
	 *
	 * <p>The prefix is the server's namespace, and a parameter sharing a name with a built-in variable
	 * is a parameter whose value is overwritten on every request — the author would see a control that
	 * does nothing. Refused here, where the parameters spec is saved, rather than explained later.
	 *
	 * <p>A spec that does not parse is left alone: saving a half-written DSL is how an author works,
	 * and refusing the save on a syntax error would be a new rule this is not the place for.
	 */
	private void assertNoReservedParameterNames(String suffix, Optional<String> content) {

		if (!"report-parameters-spec".equals(suffix))
			return;

		List<ReportParameter> parameters;
		try {
			parameters = ReportParametersHelper.parseGroovyParametersDslCode(content.orElse(""));
		} catch (Exception e) {
			return;
		}

		if (parameters == null)
			return;

		for (ReportParameter parameter : parameters)
			if (parameter != null && UserVariables.isBuiltinName(parameter.id))
				throw new ReservedParameterNameException(parameter.id);
	}

	private String resolveScriptSuffix(String scriptType) {
		switch (scriptType) {
			case "datasourceScript": return "script";
			case "paramsSpecScript": return "report-parameters-spec";
			case "transformScript": return "additional-transformation";
			case "tabulatorConfigScript": return "tabulator-config";
			case "chartConfigScript": return "chart-config";
			case "pivotTableConfigScript": return "pivot-config";
			default: return null;
		}
	}

	/**
	 * Resolve template file path by reading the report's reporting.xml config.
	 * The template path is stored in reporting.xml → report.template.documentpath
	 */
	private String resolveTemplatePathFromConfig(String reportId) throws Exception {
		String settingsPath = resolveSettingsPath(reportId);
		String configDir = new File(settingsPath).getParent();
		String reportingPath = configDir + "/reporting.xml";

		if (!new File(reportingPath).exists()) {
			return null;
		}

		ReportingSettings reporting = rbSettingsService.loadSettingsReporting(settingsPath);
		if (reporting != null && reporting.report != null && reporting.report.template != null) {
			return reporting.report.template.retrieveTemplateFilePath();
		}
		return null;
	}

	// ── Private helpers for ID-based path resolution ──

	private String resolveSettingsPath(String reportId) {
		String defaultsPath = resolvePathAgainstPortableDir("config/_defaults/settings.xml");
		if ("_defaults".equals(reportId) && new File(defaultsPath).exists())
			return defaultsPath;
		return ReportSettingsFiles.findOrNew(reportId);
	}

	private String resolveTemplatePath(String reportId, String type) {
		return resolvePathAgainstPortableDir(resolveRelativeTemplatePath(reportId, type));
	}

	/** Where the template editor keeps a report's template for one output type; a copy's template goes there too. */
	static String resolveRelativeTemplatePath(String reportId, String type) {
		// Docx uses a different naming convention: {reportId}-template.docx
		if ("docx".equals(type)) {
			return "templates/reports/" + reportId + "/" + reportId + "-template.docx";
		}

		String extension = type;
		if ("fop2pdf".equals(type))
			extension = "xsl";
		if ("jasper".equals(type))
			extension = "jrxml";
		if ("dashboard".equals(type))
			extension = "html";

		return "templates/reports/" + reportId + "/" + reportId + "-" + type + "." + extension;
	}

	/**
	 * Targeted update of ONLY the documentpath tag in reporting.xml.
	 * Uses string replacement instead of full JAXB unmarshal/marshal to avoid
	 * overwriting other fields (outputtype, conncode, etc.) that the frontend
	 * may have changed in memory but not yet saved.
	 */
	private void updateDocumentPathOnly(String reportId, String newDocumentPath) throws Exception {
		String settingsPath = resolveSettingsPath(reportId);
		if (settingsPath == null) return;
		String configDir = new java.io.File(settingsPath).getParent();
		java.io.File reportingFile = new java.io.File(configDir, "reporting.xml");
		if (!reportingFile.exists()) return;

		// Atomic load → mutate → save on the same monitor that saveSettingsReporting
		// uses. Without this outer lock, the unsynchronized load can read reporting.xml
		// in the brief window after FileOutputStream truncates it to 0 bytes but before
		// the JAXB marshaller has written any content — surfacing as a SAXParseException
		// "Premature end of file". Java's synchronized is reentrant, so the nested
		// saveSettingsReporting call from the same thread re-acquires safely.
		synchronized (rbSettingsService) {
			com.sourcekraft.documentburster.common.settings.model.ReportingSettings reporting =
					rbSettingsService.loadSettingsReporting(settingsPath);
			if (reporting != null && reporting.report != null && reporting.report.template != null) {
				reporting.report.template.documentpath = newDocumentPath;
				rbSettingsService.saveSettingsReporting(reporting, settingsPath);
			}
		}
	}
}
