package com.sourcekraft.documentburster.scripting;

import java.io.File;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Map;

import org.codehaus.groovy.control.CompilerConfiguration;
import org.codehaus.groovy.control.customizers.ImportCustomizer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
//import org.perf4j.aop.Profiled;

import com.sourcekraft.documentburster.context.BurstingContext;
import com.sourcekraft.documentburster.context.DataScriptRows;
import com.sourcekraft.documentburster.sender.model.AbstractMessage;
import com.sourcekraft.documentburster.utils.Utils;

import groovy.lang.Binding;
import groovy.util.GroovyScriptEngine;

public class Scripting {

	private static Logger log = LoggerFactory.getLogger(Scripting.class);

	/** The classes every data script has without an import line. */
	public static final List<String> DATA_SCRIPT_IMPORTS = Collections.unmodifiableList(Arrays.asList(
			"groovy.sql.Sql", "java.math.RoundingMode",
			"com.sourcekraft.documentburster.common.reportparameters.DateParameters",
			"com.sourcekraft.documentburster.common.reportparameters.ParameterTypes"));

	/** The packages every data script has without an import line. */
	public static final List<String> DATA_SCRIPT_STAR_IMPORTS = Collections
			.unmodifiableList(Arrays.asList("java.time", "java.time.format"));

	private String[] engineRoots = resolveDefaultRoots();

	private static String[] resolveDefaultRoots() {
		String baseDir = System.getProperty("PORTABLE_EXECUTABLE_DIR", "");
		if (baseDir.isEmpty()) {
			baseDir = System.getProperty("DOCUMENTBURSTER_HOME", "");
		}
		if (!baseDir.isEmpty() && !baseDir.endsWith("/") && !baseDir.endsWith("\\")) {
			baseDir = baseDir + "/";
		}
		return new String[] { baseDir + "scripts/burst", baseDir + "scripts/burst/internal" };
	}

	/**
	 * How a data script is compiled: on {@link DataScript} ({@code params}, {@code component},
	 * {@code query}), with the common imports. Whatever checks a data script before it is saved
	 * compiles it the same way.
	 */
	public static CompilerConfiguration dataScriptConfiguration() {
		CompilerConfiguration config = new CompilerConfiguration();
		config.setScriptBaseClass(DataScript.class.getName());
		ImportCustomizer imports = new ImportCustomizer();
		imports.addImports(DATA_SCRIPT_IMPORTS.toArray(new String[0]));
		imports.addStarImports(DATA_SCRIPT_STAR_IMPORTS.toArray(new String[0]));
		config.addCompilationCustomizers(imports);
		return config;
	}

	// @Profiled(tag = "executeBurstingLifeCycleScript_{$0}")
	public void executeBurstingLifeCycleScript(String scriptFileName, BurstingContext context) throws Exception {

		Binding binding = new Binding();
		binding.setVariable("ctx", context);
		executeScript(scriptFileName, binding, null);

	}

	// @Profiled(tag = "executeSenderScript_{$0}")
	public void executeSenderScript(String scriptFileName, AbstractMessage message) throws Exception {

		Binding binding = new Binding();
		binding.setVariable("message", message);
		executeScript(scriptFileName, binding, null);

	}

	/**
	 * Runs a report's data script with {@code ctx}, {@code log} and {@code params}, the report's
	 * parameters typed ({@link DataScript}); {@code paramRows} is the one row {@code params}.
	 */
	public void executeDataScript(String scriptFileName, BurstingContext context, Map<String, Object> params)
			throws Exception {
		executeDataScript(scriptFileName, context, params, Collections.singletonList(params));
	}

	/**
	 * The same, with the rows of values a {@code loop-multiple-rows} spec takes ({@code paramRows}), each
	 * typed like {@code params}.
	 */
	public void executeDataScript(String scriptFileName, BurstingContext context, Map<String, Object> params,
			List<Map<String, Object>> paramRows) throws Exception {

		Binding binding = new Binding();
		binding.setVariable("ctx", context);
		binding.setVariable(DataScript.PARAMS, Collections.unmodifiableMap(params));
		List<Map<String, Object>> rows = new ArrayList<>();
		for (Map<String, Object> row : paramRows)
			rows.add(Collections.unmodifiableMap(row));
		binding.setVariable(DataScript.PARAM_ROWS, rows);
		List<?> stored = context.reportData;
		Object last = executeScript(scriptFileName, binding, dataScriptConfiguration());

		// The shorter form: a script that stored no rows and ends with rows hands those over (DataScriptRows)
		if (context.reportData == stored && (stored == null || stored.isEmpty()) && DataScriptRows.areRows(last))
			context.setReportData((List<?>) last);

	}

	private Object executeScript(String scriptFileName, Binding binding, CompilerConfiguration config) throws Exception {

		String scriptFilePath = engineRoots[0] + "/" + scriptFileName;
		boolean scriptFound = false;

		for (int i = 0; i < engineRoots.length && !scriptFound; i++) {
			scriptFilePath = engineRoots[i] + "/" + scriptFileName;
			File scriptFile = new File(scriptFilePath);
			scriptFound = scriptFile.exists();
		}

		if (!Utils.isEmptyFile(scriptFilePath)) {

			// A data script extends DataScript, so it is compiled where that class is loaded.
			GroovyScriptEngine gse = config == null ? new GroovyScriptEngine(engineRoots)
					: new GroovyScriptEngine(engineRoots, Scripting.class.getClassLoader());
			if (config != null)
				gse.setConfig(config);

			binding.setVariable("log", log);

			return gse.run(scriptFileName, binding);

		}

		return null;

	}

	public void setRoots(String[] roots) {

		this.engineRoots = Arrays.copyOf(roots, roots.length);

	}

}
