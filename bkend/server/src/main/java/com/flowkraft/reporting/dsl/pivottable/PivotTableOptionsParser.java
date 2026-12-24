package com.flowkraft.reporting.dsl.pivottable;

import java.util.List;
import java.util.Map;

import org.codehaus.groovy.control.CompilerConfiguration;

import groovy.lang.Binding;
import groovy.lang.GroovyShell;

/**
 * Parses the pivotTable DSL into PivotTableOptions.
 */
public class PivotTableOptionsParser {

	@SuppressWarnings("unchecked")
	public static PivotTableOptions parseGroovyPivotTableDslCode(String groovyDslCode) throws Exception {
		// Early return for empty/null input
		if (groovyDslCode == null || groovyDslCode.trim().isEmpty()) {
			return new PivotTableOptions();
		}

		Binding binding = new Binding();

		CompilerConfiguration config = new CompilerConfiguration();
		config.setScriptBaseClass(PivotTableOptionsScript.class.getName());

		// Pass the script base class's classloader as parent — see TabulatorOptionsParser comment.
		GroovyShell shell = new GroovyShell(PivotTableOptionsScript.class.getClassLoader(), binding, config);
		PivotTableOptionsScript script = (PivotTableOptionsScript) shell.parse(groovyDslCode);
		script.setBinding(binding);
		script.run();

		PivotTableOptions opts = mapToPivotTableOptions(script.getOptions());

		// Named blocks: one per pivot of a report with several components
		Map<String, Map<String, Object>> namedRaw = script.getNamedOptions();
		if (namedRaw != null && !namedRaw.isEmpty()) {
			Map<String, PivotTableOptions> named = new java.util.LinkedHashMap<>();
			for (Map.Entry<String, Map<String, Object>> entry : namedRaw.entrySet()) {
				named.put(entry.getKey(), mapToPivotTableOptions(entry.getValue()));
			}
			opts.setNamedOptions(named);
		}

		return opts;
	}

	/** Maps a raw options map to a PivotTableOptions DTO — shared by unnamed and named blocks */
	@SuppressWarnings("unchecked")
	private static PivotTableOptions mapToPivotTableOptions(Map<String, Object> map) {
		PivotTableOptions opts = new PivotTableOptions();
		if (map.containsKey("rows")) opts.setRows((List<String>) map.get("rows"));
		if (map.containsKey("cols")) opts.setCols((List<String>) map.get("cols"));
		if (map.containsKey("values")) opts.setValues((List<String>) map.get("values"));
		if (map.containsKey("aggregation")) opts.setAggregation(String.valueOf(map.get("aggregation")));
		if (map.containsKey("type")) opts.setType(String.valueOf(map.get("type")));
		if (map.containsKey("rowOrder")) opts.setRowOrder(String.valueOf(map.get("rowOrder")));
		if (map.containsKey("colOrder")) opts.setColOrder(String.valueOf(map.get("colOrder")));
		if (map.containsKey("rowTotals")) opts.setRowTotals((Boolean) map.get("rowTotals"));
		if (map.containsKey("colTotals")) opts.setColTotals((Boolean) map.get("colTotals"));
		if (map.containsKey("subtotals")) opts.setSubtotals((Boolean) map.get("subtotals"));
		if (map.containsKey("fieldList")) opts.setFieldList((Boolean) map.get("fieldList"));
		if (map.containsKey("columnTitles")) opts.setColumnTitles((Map<String, Object>) map.get("columnTitles"));
		if (map.containsKey("columnFormats")) opts.setColumnFormats((Map<String, Object>) map.get("columnFormats"));
		if (map.containsKey("currency")) opts.setCurrency(String.valueOf(map.get("currency")));
		if (map.containsKey("exclude")) opts.setExclude((Map<String, List<String>>) map.get("exclude"));
		if (map.containsKey("table")) opts.setTable(String.valueOf(map.get("table")));
		if (map.containsKey("options")) opts.setOptions((Map<String, Object>) map.get("options"));
		return opts;
	}
}
