package com.flowkraft.reporting.dsl.tabulator;

import java.util.Map;
import java.util.LinkedHashMap;

/**
 * Parsed Tabulator DSL result: per table, {@code { height, clicksFilter, currency, totals, hiddenColumns, columnOrder,
 * options, columns }} — {@code options} being Tabulator's own table settings and each column headed by its {@code label}.
 */
public class TabulatorOptions {
    private Map<String, Object> options = new LinkedHashMap<>();
    private Map<String, Map<String, Object>> namedOptions = new LinkedHashMap<>();

    public Map<String, Object> getOptions() {
        return options;
    }

    public void setOptions(Map<String, Object> options) {
        this.options = options;
    }

    public Map<String, Map<String, Object>> getNamedOptions() {
        return namedOptions;
    }

    public void setNamedOptions(Map<String, Map<String, Object>> namedOptions) {
        this.namedOptions = namedOptions;
    }
}
