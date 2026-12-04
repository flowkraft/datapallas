package com.flowkraft.analytics.engine.dto;

/**
 * Supported aggregator types for OLAP pivot tables.
 * Supports 20 aggregators compatible with DuckDB SQL.
 */
public enum AggregatorType {
    // Basic aggregators
    SUM("sum", "Sum", "SUM({0})"),
    COUNT("count", "Count", "COUNT(*)"),
    COUNT_UNIQUE("countUnique", "Count Unique Values", "COUNT(DISTINCT {0})"),
    AVERAGE("average", "Average", "AVG({0})"),
    MAX("maximum", "Maximum", "MAX({0})"),
    MIN("minimum", "Minimum", "MIN({0})"),

    // Statistical aggregators
    MEDIAN("median", "Median", "MEDIAN({0})"),
    MODE("mode", "Mode", "MODE({0})"),
    STDDEV("standardDeviation", "Standard Deviation", "STDDEV({0})"),
    VARIANCE("variance", "Variance", "VARIANCE({0})"),
    SAMPLE_VARIANCE("sampleVariance", "Sample Variance", "VAR_SAMP({0})"),
    SAMPLE_STDDEV("sampleStandardDeviation", "Sample Standard Deviation", "STDDEV_SAMP({0})"),

    // Percentile aggregators
    PERCENTILE_25("percentile25", "25th Percentile (Q1)", "PERCENTILE_CONT(0.25) WITHIN GROUP (ORDER BY {0})"),
    PERCENTILE_75("percentile75", "75th Percentile (Q3)", "PERCENTILE_CONT(0.75) WITHIN GROUP (ORDER BY {0})"),
    PERCENTILE_80_LOWER("lowerBound80", "80% Lower Bound", "PERCENTILE_CONT(0.10) WITHIN GROUP (ORDER BY {0})"),
    PERCENTILE_80_UPPER("upperBound80", "80% Upper Bound", "PERCENTILE_CONT(0.90) WITHIN GROUP (ORDER BY {0})"),
    PERCENTILE_90("percentile90", "90th Percentile", "PERCENTILE_CONT(0.90) WITHIN GROUP (ORDER BY {0})"),
    PERCENTILE_95("percentile95", "95th Percentile", "PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY {0})"),
    PERCENTILE_99("percentile99", "99th Percentile", "PERCENTILE_CONT(0.99) WITHIN GROUP (ORDER BY {0})"),

    // Positional aggregators
    FIRST("first", "First", "FIRST({0})"),
    LAST("last", "Last", "LAST({0})"),

    // List aggregators
    LIST_UNIQUE("listUnique", "List Unique Values", "STRING_AGG(DISTINCT CAST({0} AS VARCHAR), '', '')"),
    STRING_CONCAT("concatenate", "Concatenate", "STRING_AGG(CAST({0} AS VARCHAR), ', ')"),

    // Integer aggregators
    INTEGER_SUM("integerSum", "Integer Sum", "CAST(SUM({0}) AS BIGINT)"),

    // Boolean aggregators
    BOOL_AND("allTrue", "All True", "BOOL_AND({0})"),
    BOOL_OR("anyTrue", "Any True", "BOOL_OR({0})"),

    // Date aggregators
    MIN_DATE("earliestDate", "Earliest Date", "MIN({0})"),
    MAX_DATE("latestDate", "Latest Date", "MAX({0})"),
    DATE_RANGE_DAYS("dateRangeDays", "Date Range (Days)", "DATE_DIFF('day', MIN({0}), MAX({0}))"),

    // Fraction aggregators (computed post-query)
    SUM_FRACTION_TOTAL("sumAsFractionOfTotal", "Sum as Fraction of Total", "SUM({0})"),
    SUM_FRACTION_ROWS("sumAsFractionOfRows", "Sum as Fraction of Rows", "SUM({0})"),
    SUM_FRACTION_COLS("sumAsFractionOfColumns", "Sum as Fraction of Columns", "SUM({0})"),
    COUNT_FRACTION_TOTAL("countAsFractionOfTotal", "Count as Fraction of Total", "COUNT(*)");

    /** The word a pivot's {@code aggregation} names it by: {@code sum}, {@code countUnique}, ... */
    private final String word;
    private final String displayName;
    private final String sqlTemplate;

    AggregatorType(String word, String displayName, String sqlTemplate) {
        this.word = word;
        this.displayName = displayName;
        this.sqlTemplate = sqlTemplate;
    }

    public String getWord() {
        return word;
    }

    public String getDisplayName() {
        return displayName;
    }

    public String getSqlTemplate() {
        return sqlTemplate;
    }

    /**
     * Generate SQL for this aggregator with the given column name.
     */
    public String generateSQL(String columnName) {
        return sqlTemplate.replace("{0}", columnName);
    }

    /**
     * Check if this aggregator requires post-processing (fraction calculations).
     */
    public boolean requiresPostProcessing() {
        return this == SUM_FRACTION_TOTAL
            || this == SUM_FRACTION_ROWS
            || this == SUM_FRACTION_COLS
            || this == COUNT_FRACTION_TOTAL;
    }

    /** The aggregator a pivot's {@code aggregation} word names; {@code count} when it names none. */
    public static AggregatorType fromString(String word) {
        for (AggregatorType type : values()) {
            if (type.word.equals(word)) {
                return type;
            }
        }
        return COUNT;
    }
}
