package com.flowkraft.reporting.dsl.cube;

import java.util.List;
import java.util.Map;

import org.codehaus.groovy.control.CompilerConfiguration;

import groovy.lang.Binding;
import groovy.lang.GroovyShell;

/**
 * Parses Cube Groovy DSL and produces CubeOptions DTO.
 *
 * The cube DSL defines a semantic model over a database table or SQL query:
 * dimensions (categorical/time attributes), measures (aggregations), and
 * joins (relationships to other cubes). This is standard OLAP/BI terminology.
 *
 * Usage:
 *   String dsl = "cube { table 'orders'; dimension('status') { sql 'status'; type 'string' }; measure('count') { type 'count' } }";
 *   CubeOptions opts = CubeOptionsParser.parseGroovyCubeDslCode(dsl);
 */
public class CubeOptionsParser {

    @SuppressWarnings("unchecked")
    public static CubeOptions parseGroovyCubeDslCode(String groovyDslCode) throws Exception {
        if (groovyDslCode == null || groovyDslCode.trim().isEmpty()) {
            return new CubeOptions();
        }

        Binding binding = new Binding();

        CompilerConfiguration config = new CompilerConfiguration();
        config.setScriptBaseClass(CubeOptionsScript.class.getName());

        // Pass the script base class's classloader as parent. Without this, under Spring Boot
        // DevTools the compiled Script1 extends a CubeOptionsScript loaded by GroovyShell's
        // classloader while the cast target is loaded by RestartClassLoader → ClassCastException.
        GroovyShell shell = new GroovyShell(CubeOptionsScript.class.getClassLoader(), binding, config);
        CubeOptionsScript script = (CubeOptionsScript) shell.parse(groovyDslCode);
        script.setBinding(binding);
        script.run();

        CubeOptions opts = mapToCubeOptions(script.getOptions());

        // Extract named blocks for multi-cube reports
        Map<String, Map<String, Object>> namedRaw = script.getNamedOptions();
        if (namedRaw != null && !namedRaw.isEmpty()) {
            Map<String, CubeOptions> named = new java.util.LinkedHashMap<>();
            for (Map.Entry<String, Map<String, Object>> entry : namedRaw.entrySet()) {
                named.put(entry.getKey(), mapToCubeOptions(entry.getValue()));
            }
            opts.setNamedOptions(named);
        }

        // One rule for the whole file: which folder each dimension is in, and every problem the
        // author can fix. Programs read both from parse-dsl, and the generator refuses the errors.
        opts.setDimensionTables(CubeRules.dimensionTables(opts));
        for (CubeOptions named : opts.getNamedOptions().values()) {
            named.setDimensionTables(CubeRules.dimensionTables(named));
        }
        opts.setWarnings(CubeRules.warnings(opts));

        return opts;
    }

    /** Maps a raw options map to a CubeOptions DTO — shared by unnamed and named blocks */
    @SuppressWarnings("unchecked")
    private static CubeOptions mapToCubeOptions(Map<String, Object> map) {
        CubeOptions opts = new CubeOptions();
        // Data source
        if (map.containsKey("table")) opts.setTable(String.valueOf(map.get("table")));
        if (map.containsKey("sql")) opts.setSql(String.valueOf(map.get("sql")));
        if (map.containsKey("alias")) opts.setAlias(String.valueOf(map.get("alias")));
        if (map.containsKey("basedOn")) opts.setBasedOn(String.valueOf(map.get("basedOn")));
        // Cube-level metadata
        if (map.containsKey("label")) opts.setLabel(String.valueOf(map.get("label")));
        if (map.containsKey("description")) opts.setDescription(String.valueOf(map.get("description")));
        if (map.get("visible") instanceof Boolean visible) opts.setVisible(visible);
        if (map.containsKey("meta")) opts.setMeta((Map<String, Object>) map.get("meta"));
        // The row filter, and how many were written: one is the cube's, a second is an error
        // CubeRules reports, because the second would replace the first.
        if (map.containsKey("accessFilter")) opts.setAccessFilter(String.valueOf(map.get("accessFilter")));
        if (map.get("accessFilterCount") instanceof Number count) opts.setAccessFilterCount(count.intValue());
        else if (map.containsKey("accessFilter")) opts.setAccessFilterCount(1);
        if (map.containsKey("currency")) opts.setCurrency(String.valueOf(map.get("currency")));
        // Semantic members
        if (map.containsKey("dimensions")) opts.setDimensions((List<Map<String, Object>>) map.get("dimensions"));
        if (map.containsKey("measures")) opts.setMeasures((List<Map<String, Object>>) map.get("measures"));
        if (map.containsKey("joins")) opts.setJoins((List<Map<String, Object>>) map.get("joins"));
        if (map.containsKey("segments")) opts.setSegments((List<Map<String, Object>>) map.get("segments"));
        if (map.containsKey("hierarchies")) opts.setHierarchies((List<Map<String, Object>>) map.get("hierarchies"));
        // The cube's own conditions, raw and native (R1)
        if (map.containsKey("conditions")) opts.setConditions((List<Map<String, Object>>) map.get("conditions"));
        return opts;
    }
}
