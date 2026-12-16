// File: src/main/java/com/sourcekraft/documentburster/common/reportparameters/ReportParametersScript.java
package com.sourcekraft.documentburster.common.reportparameters;

import groovy.lang.Script;
import groovy.lang.Closure;

import java.util.*;

/**
 * <h2>ReportParametersScript — parameters DSL parser, block form only.</h2>
 *
 * <pre>
 * reportParameters {
 *   type 'loop-multiple-rows'   // optional: the values come as rows, one per document
 *   parameter('startDate') {
 *     type 'date'
 *     label 'Start Date'
 *     defaultValue '2024-01-01'
 *     required false
 *     min '2020-01-01'
 *     max endDate
 *     control 'date'
 *     format 'yyyy-MM-dd'
 *   }
 *   parameter('priority') {
 *     type 'string'
 *     control 'multiselect'
 *     choices {
 *       choice 'urgent', 'Urgent'
 *       choice 'high', 'High'
 *     }
 *   }
 * }
 * </pre>
 *
 * <p>{@code type} is a word ({@code string}, {@code integer}, {@code decimal}, {@code boolean},
 * {@code date}, {@code datetime}); so is {@code control}. {@code choices} is one SQL text, or a block
 * of {@code choice value, label} lines. A name that is not a keyword ({@code max endDate}) is another
 * parameter: it parses to a {@link ParamRef}.
 *
 * <p>See {@code com.flowkraft.reporting.dsl.common.DSLPrinciplesReadme#iAmImportantReadme()}
 * (in the {@code bkend/server} module) for the DSL principles. This file lives in
 * {@code bkend/common}, which cannot import from {@code bkend/server}, so the link is a Javadoc
 * reference rather than a compile pin. The matching emitter is {@code BlockFormEmitter} with
 * {@code BlockFormRules.REPORTPARAMETERS}.
 */
public abstract class ReportParametersScript extends Script {
    private final List<Map<String, Object>> paramsMetadataList = new ArrayList<>();

    /** How the values are asked for: none (one form), or {@code loop-multiple-rows}. */
    private String parametersType;

    /**
     * A name the script does not define ({@code endDate} in {@code max endDate}) is another
     * parameter: a ParamRef, resolved later against that parameter's value.
     */
    public Object propertyMissing(String name) {
        return new ParamRef(name);
    }

    /** Called by ReportParametersHelper to retrieve the final list */
    public List<Map<String, Object>> getParamsMetadataList() {
        return paramsMetadataList;
    }

    /** The {@code type} written at the {@code reportParameters} level; null when there is none. */
    public String getParametersType() {
        return parametersType;
    }

    /** DSL entry point */
    public void reportParameters(Closure<?> body) {
        runWith(body, this);
    }

    /**
     * {@code type 'loop-multiple-rows'} at the {@code reportParameters} level: the values come as rows
     * (a CSV, one row per document), not from one form. A parameter's own {@code type} is its
     * {@code ParameterDelegate}'s.
     */
    public void type(String word) {
        parametersType = word;
    }

    /** One parameter: {@code parameter('id') { type 'date'; label 'From'; ... }}. */
    public void parameter(String id, Closure<?> body) {
        ParameterDelegate delegate = new ParameterDelegate(id);
        runWith(body, delegate);
        paramsMetadataList.add(delegate.map);
    }

    /** run() is invoked by GroovyShell and can stay as-is */
    @Override
    public Object run() {
        return null;
    }

    private static void runWith(Closure<?> body, Object delegate) {
        body.setDelegate(delegate);
        body.setResolveStrategy(Closure.DELEGATE_FIRST);
        body.call();
    }

    /** The keywords of one parameter, in the order they are written. */
    private static final class ParameterDelegate {
        private final Map<String, Object> map = new LinkedHashMap<>();

        ParameterDelegate(String id) { map.put("id", id); }

        public void type(String word) { map.put("type", word); }
        public void label(String text) { map.put("label", text); }
        public void description(String text) { map.put("description", text); }
        public void defaultValue(Object value) { map.put("defaultValue", value); }
        public void required(boolean on) { map.put("required", on); }
        public void min(Object value) { map.put("min", value); }
        public void max(Object value) { map.put("max", value); }
        public void maxLength(int length) { map.put("maxLength", length); }
        public void pattern(String regex) { map.put("pattern", regex); }
        public void control(String word) { map.put("control", word); }
        public void format(String pattern) { map.put("format", pattern); }
        public void searchable(boolean on) { map.put("searchable", on); }

        /** The choices as one SQL text, answered by the server as rows. */
        public void choices(String sql) { map.put("choices", sql); }

        /** The choices as a block of {@code choice value, label} lines. */
        public void choices(Closure<?> body) {
            ChoicesDelegate choices = new ChoicesDelegate();
            runWith(body, choices);
            map.put("choices", choices.list);
        }
    }

    /** {@code choices { choice 'urgent', 'Urgent'; choice 'Revenue' }}. */
    private static final class ChoicesDelegate {
        private final List<Map<String, Object>> list = new ArrayList<>();

        /** A choice whose label is the value itself. */
        public void choice(Object value) { choice(value, String.valueOf(value)); }

        public void choice(Object value, String label) {
            Map<String, Object> one = new LinkedHashMap<>();
            one.put("value", value);
            one.put("label", label);
            list.add(one);
        }
    }
}
