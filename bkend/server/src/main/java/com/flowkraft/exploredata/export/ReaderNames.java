package com.flowkraft.exploredata.export;

import java.util.Arrays;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * What a column is called in front of a reader when nobody gave it a name: {@code total_amount_sum} is "Total amount",
 * {@code rating_avg} "Average rating", {@code order_id_count} "Order count", {@code ShipCountry} "Ship country". The web components and the
 * Canvas say the same ({@code column-titles.ts}); this one is for the words the exporter writes into the page itself. A percentage of rows
 * is named by its condition: {@code pct_of_rows_returned} is "% returned", and a sum of some of the rows by its own:
 * {@code amount_sum_where_status_paid} is "Amount where status paid".
 */
final class ReaderNames {

    private ReaderNames() {}

    /** Lower case, digits and {@code _}: the way a query names a column. */
    private static final Pattern QUERY_NAME = Pattern.compile("[a-z][a-z0-9]*(_[a-z0-9]+)*");

    /** The other ways a database names one: {@code ShipCountry}, {@code orderDate}, {@code Unit_Price}, and all capitals with {@code _}. */
    private static final Pattern DATABASE_NAME = Pattern.compile("(?=.*[a-z0-9][A-Z]|.*[A-Z]{2}[a-z]{2}|.*_)[A-Za-z][A-Za-z0-9]*(_[A-Za-z0-9]+)*");

    /** Words a reader writes otherwise. */
    private static final Map<String, String> WORDS =
        Map.of("pct", "%", "id", "ID", "ids", "IDs", "sku", "SKU", "csat", "CSAT", "sla", "SLA", "kpi", "KPI", "ts", "date");

    /** A column a query summarized: {@code <column>_<summary>}, and how the summary is read. */
    private static final Pattern SUMMARIZED =
        Pattern.compile("(.+)_(sum|avg|min|max|median|count|count distinct)(?:_(pct|running|change|rank|moving))?");
    private static final Map<String, String> SUMMARIES = Map.of(
        "sum", "%s", "avg", "average %s", "min", "minimum %s", "max", "maximum %s", "median", "median %s",
        "count", "%s count", "count distinct", "distinct %s count");
    /** The rows of a condition, of a hundred. */
    private static final Pattern PERCENT = Pattern.compile("pct_of_rows(?:_(.+))?");
    /** A summary of the rows of a condition: {@code count_where_status_returned}. */
    private static final Pattern CONDITION = Pattern.compile(
        "(count|.+_(?:sum|avg|min|max|median|count|count distinct))_where_(.+?)(?:_(pct|running|change|rank|moving))?");
    /** The largest of these is the latest one. */
    private static final Pattern TIME = Pattern.compile("(?i)(.*_)?(ts|time|date|at|day|month|year)");
    private static final Map<String, String> TIMES = Map.of("min", "first %s", "max", "latest %s");
    private static final Map<String, String> READINGS = Map.of(
        "pct", " %", "running", " running total", "change", " change", "rank", " rank", "moving", " moving average");

    static String of(String field) {
        Matcher percent = PERCENT.matcher(field);
        if (percent.matches()) return "% " + conditionInWords(percent.group(1) != null ? percent.group(1) : "of_rows");
        Matcher some = CONDITION.matcher(field);
        if (some.matches()) {
            return of(some.group(1)) + " where " + conditionInWords(some.group(2)) + (some.group(3) != null ? READINGS.get(some.group(3)) : "");
        }
        Matcher summarized = SUMMARIZED.matcher(field);
        boolean isSummary = summarized.matches();
        String written = isSummary ? summarized.group(1) : field, asked = asQueryName(written), name = asked != null ? asked : written;
        boolean isQueryName = asked != null;
        if (!isQueryName && !isSummary) return field;
        // Who counts ids counts what they stand for.
        String counted = isSummary && summarized.group(2).startsWith("count") ? name.replaceFirst("_id$", "") : name;
        String title = !isQueryName ? name
            : inWords(counted);
        if (isSummary) {
            String summary = summarized.group(2);
            boolean isTime = TIMES.containsKey(summary) && TIME.matcher(name).matches();
            title = (isTime ? TIMES : SUMMARIES).get(summary).replace("%s", title);
            if (summarized.group(3) != null) title += READINGS.get(summarized.group(3));
        }
        return Character.toUpperCase(title.charAt(0)) + title.substring(1);
    }

    /** A name as a query writes it: {@code ShipCountry} is {@code ship_country}. null: it is one for the reader. Letters that stand for
     *  words keep their capitals: {@code TotalUSD} is {@code total_USD}. */
    private static String asQueryName(String name) {
        if (QUERY_NAME.matcher(name).matches()) return name;
        if (!DATABASE_NAME.matcher(name).matches()) return null;
        boolean isAllCapitals = name.chars().noneMatch(c -> c >= 'a' && c <= 'z');
        String apart = name.replaceAll("([a-z0-9])([A-Z])", "$1_$2").replaceAll("([A-Z])([A-Z][a-z]{2})", "$1_$2");
        return Arrays.stream(apart.split("_")).map(word -> {
            String small = word.toLowerCase(Locale.ROOT);
            return !isAllCapitals && word.matches("[A-Z][A-Z0-9]+") && !WORDS.containsKey(small) ? word : small;
        }).collect(Collectors.joining("_"));
    }

    /** A condition in a name. A name has no point and no dash in it: "over 99 5" is over 99.5, and "after 2026 01 31" is after that day. */
    private static String conditionInWords(String name) {
        return inWords(name).replaceAll("\\b(\\d{4}) (\\d\\d) (\\d\\d)\\b", "$1-$2-$3")
            .replaceFirst("\\b(over|under|least|up to|than|equal) ((?:minus )?)(\\d+) (\\d+)$", "$1 $2$3.$4").replaceAll("\\bminus (?=\\d)", "-");
    }

    private static String inWords(String name) {
        return Arrays.stream(name.split("_")).map(word -> WORDS.getOrDefault(word, word)).collect(Collectors.joining(" "));
    }
}
