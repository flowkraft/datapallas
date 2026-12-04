package com.flowkraft.reporting.dsl.cube;

import com.sourcekraft.documentburster.common.reportparameters.ParamRef;

import groovy.lang.Script;
import groovy.lang.Closure;

import java.util.*;

/**
 * Groovy DSL base for parsing cube definitions.
 *
 * DESIGN PRINCIPLES:
 * 1. Uses the general OLAP terms (dimensions, measures, joins, segments,
 *    hierarchies) where they are simply the clear words; DataPallas's own words
 *    everywhere else.
 * 2. Each dimension/measure/join/segment/hierarchy is named in parentheses, and its
 *    body keeps any keyword it is given (a catch-all), so that {@link CubeRules} can
 *    name a misspelt one instead of Groovy failing on it.
 * 3. The cube defines WHAT data means (semantic model). Downstream DSLs (tabulator,
 *    chart, pivotTable) define HOW to display it.
 * 4. ${table} stands for this cube's own table: it survives into the output and
 *    is replaced when the query is generated. That is why no member may be named table.
 *
 * Usage:
 *   cube {
 *     table 'public.orders'
 *     label 'Orders'
 *     dimension('Status') { sql '${table}.status'; type 'string' }
 *     measure('Orders') { type 'count' }
 *     join('customers') { on '${table}.customer_id = customers.id'; relationship 'manyToOne' }
 *   }
 */
public abstract class CubeOptionsScript extends Script {

    private final CubeBuilder builder = new CubeBuilder();

    // Named blocks: id → options map
    private final Map<String, Map<String, Object>> namedOptions = new LinkedHashMap<>();

    // DSL root — unnamed (default)
    public void cube(Closure<?> body) {
        runWith(body, builder);
    }

    // DSL root — named block for multi-cube reports
    public void cube(String id, Closure<?> body) {
        CubeBuilder named = new CubeBuilder();
        runWith(body, named);
        namedOptions.put(id, named.getOptions());
    }

    /** Return final options map */
    public Map<String, Object> getOptions() {
        return builder.getOptions();
    }

    /** Return named options map (id → options) for multi-cube reports */
    public Map<String, Map<String, Object>> getNamedOptions() {
        return namedOptions;
    }

    @Override
    public Object run() { return null; }

    private static void runWith(Closure<?> body, Object delegate) {
        body.setDelegate(delegate);
        body.setResolveStrategy(Closure.DELEGATE_FIRST);
        body.call();
    }

    /** The placeholder for the cube's own table, as {@code ${table}} in a double-quoted text gives it. */
    static final String TABLE_PLACEHOLDER = "${" + CubeRules.TABLE + "}";

    // ═══════════════════════════════════════════════════════════════════════════
    // CubeBuilder — shared by unnamed root and named blocks
    // ═══════════════════════════════════════════════════════════════════════════

    /**
     * Builds a single cube definition. Both the unnamed root cube and each named
     * cube block use an instance of this class.
     * Exposes {@code table} as a property, so ${table} in a GString resolves to the
     * literal placeholder "${table}"; {@code table 'x'} is the keyword.
     */
    static class CubeBuilder {
        private String fromTable;
        private String sql;
        private String alias;
        private String basedOn;
        private String label;
        private String description;
        private Boolean visible = null;
        private Map<String, Object> meta = null;
        private String accessFilter = null;
        private int accessFilters = 0;
        private String currency = null;
        private final List<Map<String, Object>> dimensions = new ArrayList<>();
        private final List<Map<String, Object>> measures = new ArrayList<>();
        private final List<Map<String, Object>> joins = new ArrayList<>();
        private final List<Map<String, Object>> segments = new ArrayList<>();
        private final List<Map<String, Object>> hierarchies = new ArrayList<>();
        private final List<Map<String, Object>> conditions = new ArrayList<>();

        // ${table} self-reference placeholder — survives into output
        public String getTable() { return TABLE_PLACEHOLDER; }

        // Data source
        public void table(String name) { this.fromTable = name; }
        public void sql(String query) { this.sql = query; }
        public void alias(String name) { this.alias = name; }
        public void basedOn(String cube) { this.basedOn = cube; }

        // Cube-level metadata
        public void label(String text) { this.label = text; }
        public void description(String text) { this.description = text; }
        public void visible(boolean on) { this.visible = on; }
        public void meta(Map<String, Object> m) { this.meta = m != null ? new LinkedHashMap<>(m) : null; }

        /** The money this cube's amounts are in, as an ISO 4217 code: {@code currency 'EUR'}. */
        public void currency(String code) { this.currency = code; }

        /**
         * The cube's row filter: one SQL condition every SELECT over this cube carries.
         *
         * <p>Written twice, the second call would replace the first — a row filter that quietly
         * stops hiding what it was written to hide. So every call is counted, the first condition
         * is the one kept, and {@code CubeRules} turns the count into an error telling the author
         * to write one condition with AND or OR.
         */
        public void accessFilter(String condition) {
            accessFilters++;
            if (accessFilter == null) accessFilter = condition;
        }

        /**
         * One condition on the rows this cube answers over, in two forms (R1).
         *
         * <p>A cube declares no parameters of its own: a dashboard declares them, in one place, its
         * {@code -report-parameters-spec.groovy}, and a cube only <i>uses</i> the names — the same
         * link an SQL widget has always had. The builtin {@code dp_} names come from the server.
         *
         * <p><b>Raw:</b> {@code condition '${table}.order_date >= ${fromDate}'} — any SQL a WHERE
         * allows. It may be written over several lines, and is read into one, because a parameter
         * with no value drops its own line out of the WHERE and leaves the rest of the question
         * standing ({@code SqlParameterLines}, and the published script's {@code has<P>} guard).
         *
         * <p><b>Native:</b> {@code condition 'OrderDate', 'between', fromDate, toDate} — a member
         * of this cube, one of the structured query's own operator names, and its values. A bare
         * name is a reference to a dashboard parameter or a builtin, exactly as {@code min
         * fromDate} is in the parameters DSL; it is kept as the {@code ${name}} the binder reads.
         * A value in quotes is a literal.
         *
         * <p><b>Which form to write.</b> The native one is added to the query exactly as the
         * viewer's own filter on that member is, so it knows what the member is: a condition on a
         * measure becomes a HAVING, and a range on a time dimension moves with a
         * {@code earlierBy} measure, which asks the same period that much earlier. The raw
         * one is SQL text and moves with nothing: written against a date column beside a
         * {@code earlierBy} measure, the earlier period is asked the very same dates. Write the
         * native form for anything a member can say, and the raw one for what it cannot.
         */
        public void condition(String sql) {
            Map<String, Object> condition = new LinkedHashMap<>();
            condition.put("sql", folded(sql));
            conditions.add(condition);
        }

        public void condition(String member, String operator, Object... values) {
            Map<String, Object> condition = new LinkedHashMap<>();
            condition.put("member", member);
            condition.put("operator", operator);
            List<Object> named = new ArrayList<>();
            if (values != null) {
                for (Object value : values) named.add(value instanceof ParamRef
                        ? "${" + ((ParamRef) value).name + "}"
                        : value);
            }
            condition.put("values", named);
            conditions.add(condition);
        }

        /**
         * A bare name inside the cube body — {@code fromDate}, {@code dp_user_email} — as a
         * reference to it, the way the parameters DSL reads {@code min fromDate}. Groovy asks the
         * delegate for it before it fails, which is what makes the native {@code condition} read
         * like the question it is.
         */
        public Object propertyMissing(String name) {
            return new ParamRef(name);
        }

        /**
         * The condition on one line: every run of whitespace, newlines included, becomes one space.
         *
         * <p>Written over several lines a condition reads better, and bound it has to be one line:
         * the empty-value rule works line by line. Folding here is the one place that happens, so
         * the text {@code CubeRules} checks and the text the generator writes are the same text.
         */
        private static String folded(String sql) {
            return sql == null ? null : sql.trim().replaceAll("\\s+", " ");
        }

        /** {@code dimension('Status') { ... }}: a field to group and filter by. */
        public void dimension(String name, Closure<?> body) { dimensions.add(member(name, body)); }

        /** {@code measure('Revenue') { ... }}: a number added up over the rows. */
        public void measure(String name, Closure<?> body) { measures.add(member(name, body)); }

        /** {@code join('dash_demo.customers') { on '...'; relationship 'manyToOne' }}: the table it joins. */
        public void join(String table, Closure<?> body) { joins.add(member(table, body)); }

        /** {@code segment('open') { where '...' }}: a named filter a viewer can switch on. */
        public void segment(String name, Closure<?> body) { segments.add(member(name, body)); }

        /** {@code hierarchy('Geography') { levels 'Country', 'City' }}: dimensions to drill down through. */
        public void hierarchy(String name, Closure<?> body) {
            Map<String, Object> h = new LinkedHashMap<>();
            h.put("name", name);
            runWith(body, new HierarchyDelegate(h));
            hierarchies.add(h);
        }

        private static Map<String, Object> member(String name, Closure<?> body) {
            Map<String, Object> map = new LinkedHashMap<>();
            map.put("name", name);
            runWith(body, new MemberDelegate(map));
            return map;
        }

        /** Return final options map */
        public Map<String, Object> getOptions() {
            Map<String, Object> out = new LinkedHashMap<>();
            if (fromTable != null) out.put("table", fromTable);
            if (sql != null) out.put("sql", sql);
            if (alias != null) out.put("alias", alias);
            if (basedOn != null) out.put("basedOn", basedOn);
            if (label != null) out.put("label", label);
            if (description != null) out.put("description", description);
            if (visible != null) out.put("visible", visible);
            if (meta != null) out.put("meta", new LinkedHashMap<>(meta));
            if (accessFilter != null) out.put("accessFilter", accessFilter);
            if (currency != null) out.put("currency", currency);
            if (accessFilters > 1) out.put("accessFilterCount", accessFilters);
            if (!dimensions.isEmpty()) out.put("dimensions", new ArrayList<>(dimensions));
            if (!measures.isEmpty()) out.put("measures", new ArrayList<>(measures));
            if (!joins.isEmpty()) out.put("joins", new ArrayList<>(joins));
            if (!segments.isEmpty()) out.put("segments", new ArrayList<>(segments));
            if (!hierarchies.isEmpty()) out.put("hierarchies", new ArrayList<>(hierarchies));
            if (!conditions.isEmpty()) out.put("conditions", new ArrayList<>(conditions));
            return out;
        }
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // Inner delegates
    // ═══════════════════════════════════════════════════════════════════════════

    /**
     * Delegate for dimension/measure/join/segment blocks — keeps any keyword
     * via methodMissing. Explicit methods handle the structured ones:
     * - drillDown (the fields a measure's drill shows)
     * - where (a condition; written more than once, they all apply)
     * - cases (when/otherwise labels)
     */
    static class MemberDelegate {
        private final Map<String, Object> map;
        MemberDelegate(Map<String, Object> map) { this.map = map; }

        // ${table} self-reference placeholder
        public String getTable() { return TABLE_PLACEHOLDER; }

        // drillDown 'OrderId', 'Status', 'CreatedAt' → List<String>
        public void drillDown(String... members) {
            if (members != null) map.put("drillDown", new ArrayList<>(Arrays.asList(members)));
        }
        public void drillDown(List<String> members) {
            if (members != null) map.put("drillDown", new ArrayList<>(members));
        }

        // where "${table}.status = 'completed'" → List<String>, one entry per line written
        public void where(String condition) {
            if (condition == null) return;
            Object kept = map.get("where");
            List<String> all = new ArrayList<>();
            if (kept instanceof List<?> earlier) for (Object one : earlier) all.add(String.valueOf(one));
            all.add(condition);
            map.put("where", all);
        }

        // cases { when '${table}.priority = 1', 'High'; otherwise 'Low' }
        public void cases(Closure<?> body) {
            CasesDelegate d = new CasesDelegate();
            runWith(body, d);
            map.put("cases", d.toMap());
        }

        // Catch-all for any other keyword; a closure is read into a map of its own
        public Object methodMissing(String name, Object args) {
            if (args instanceof Object[] arr) {
                if (arr.length == 1 && arr[0] instanceof Closure<?> body) {
                    Map<String, Object> subMap = new LinkedHashMap<>();
                    runWith(body, new MemberDelegate(subMap));
                    map.put(name, subMap);
                } else if (arr.length > 0) {
                    map.put(name, plain(arr[0]));
                }
            } else {
                map.put(name, plain(args));
            }
            return null;
        }
    }

    /** A GString as a String, so downstream Java code can cast safely. */
    private static Object plain(Object value) {
        return value instanceof CharSequence ? value.toString() : value;
    }

    /**
     * Delegate for a dimension's cases block — conditional value mapping:
     *   cases {
     *     when '${table}.priority = 1', 'High'
     *     otherwise 'Low'
     *   }
     */
    private static class CasesDelegate {
        private final List<Map<String, Object>> whens = new ArrayList<>();
        private String otherwise = null;

        // ${table} self-reference placeholder
        public String getTable() { return TABLE_PLACEHOLDER; }

        public void when(String sql, String label) {
            Map<String, Object> one = new LinkedHashMap<>();
            one.put("sql", sql);
            one.put("label", label);
            whens.add(one);
        }

        public void otherwise(String label) { this.otherwise = label; }

        public Map<String, Object> toMap() {
            Map<String, Object> out = new LinkedHashMap<>();
            if (!whens.isEmpty()) out.put("when", new ArrayList<>(whens));
            if (otherwise != null) out.put("otherwise", otherwise);
            return out;
        }
    }

    /**
     * Delegate for hierarchy blocks — handles 'levels' as a varargs list.
     */
    private static class HierarchyDelegate {
        private final Map<String, Object> map;
        HierarchyDelegate(Map<String, Object> map) { this.map = map; }

        public void levels(String... dims) {
            if (dims != null) map.put("levels", new ArrayList<>(Arrays.asList(dims)));
        }
        public void levels(List<String> dims) {
            if (dims != null) map.put("levels", new ArrayList<>(dims));
        }

        public Object methodMissing(String name, Object args) {
            if (args instanceof Object[] arr) {
                if (arr.length > 0) map.put(name, plain(arr[0]));
            } else {
                map.put(name, plain(args));
            }
            return null;
        }
    }
}
