package com.flowkraft.exploredata.export;

import java.util.Arrays;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * What a column is called in front of a reader when nobody gave it a name: {@code total_amount_sum} is "Total amount",
 * {@code rating_avg} "Average rating", {@code order_id_count} "Order count". The web components and the Canvas say the same ({@code column-titles.ts}); this one
 * is for the words the exporter writes into the page itself.
 */
final class ReaderNames {

    private ReaderNames() {}

    /** Lower case, digits and {@code _}: the way a query names a column. */
    private static final Pattern QUERY_NAME = Pattern.compile("[a-z][a-z0-9]*(_[a-z0-9]+)*");

    /** Words a reader writes otherwise. */
    private static final Map<String, String> WORDS =
        Map.of("pct", "%", "id", "ID", "sku", "SKU", "csat", "CSAT", "sla", "SLA", "kpi", "KPI", "ts", "time");

    /** A column a query summarized: {@code <column>_<summary>}, and how the summary is read. */
    private static final Pattern SUMMARIZED =
        Pattern.compile("(.+)_(sum|avg|min|max|median|count|count distinct)(?:_(pct|running|change|rank|moving))?");
    private static final Map<String, String> SUMMARIES = Map.of(
        "sum", "%s", "avg", "average %s", "min", "minimum %s", "max", "maximum %s", "median", "median %s",
        "count", "%s count", "count distinct", "distinct %s count");
    /** The largest of these is the latest one. */
    private static final Pattern TIME = Pattern.compile("(?i)(.*_)?(ts|time|date|at|day|month|year)");
    private static final Map<String, String> TIMES = Map.of("min", "first %s", "max", "latest %s");
    private static final Map<String, String> READINGS = Map.of(
        "pct", " %", "running", " running total", "change", " change", "rank", " rank", "moving", " moving average");

    static String of(String field) {
        Matcher summarized = SUMMARIZED.matcher(field);
        boolean isSummary = summarized.matches();
        String name = isSummary ? summarized.group(1) : field;
        boolean isQueryName = QUERY_NAME.matcher(name).matches();
        if (!isQueryName && !isSummary) return field;
        // Who counts ids counts what they stand for.
        String counted = isSummary && summarized.group(2).startsWith("count") ? name.replaceFirst("_id$", "") : name;
        String title = !isQueryName ? name
            : Arrays.stream(counted.split("_")).map(word -> WORDS.getOrDefault(word, word)).collect(Collectors.joining(" "));
        if (isSummary) {
            String summary = summarized.group(2);
            boolean isTime = TIMES.containsKey(summary) && TIME.matcher(name).matches();
            title = (isTime ? TIMES : SUMMARIES).get(summary).replace("%s", title);
            if (summarized.group(3) != null) title += READINGS.get(summarized.group(3));
        }
        return Character.toUpperCase(title.charAt(0)) + title.substring(1);
    }
}
