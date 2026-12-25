package com.flowkraft.exploredata.export;

import static org.junit.jupiter.api.Assertions.*;

import java.sql.Connection;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import groovy.sql.GroovyRowResult;
import groovy.sql.Sql;

/**
 * The data script ScriptAssembler writes for a canvas: one {@code component('id') { }} block per
 * widget, an SQL widget's block asking its SQL through {@code query()} with {@code :name} where the
 * canvas wrote {@code ${name}}.
 *
 * <p>The runs compile the script as the server does (a data script, {@code params} typed as
 * declared) and record what reaches JDBC: the SQL with one {@code ?} per value, and the values in
 * the order of the placeholders, whatever order the parameters were declared in.
 */
class ScriptAssemblerTest {

    // ── Generated text ────────────────────────────────────────────────────────

    @Test
    @DisplayName("An SQL widget is one component block that asks its SQL, a value written :name")
    void anSqlWidgetIsOneComponentBlock() throws Exception {
        String s = assemble("SELECT *\nFROM t\nWHERE x = ${a}", "a");
        assertTrue(s.contains(
              "component('tabulator_a') {\n"
            + "    ctx.reportData = query('''\n"
            + "SELECT *\n"
            + "FROM t\n"
            + "WHERE x = :a\n"
            + "''')\n"
            + "}\n"), s);
        assertFalse(s.contains("userVars"), s);
        assertFalse(s.contains("if ("), s);
    }

    @Test
    @DisplayName("Quoted and backslash forms of a parameter are all written :name")
    void quotedAndBackslashForms() throws Exception {
        String s = assemble("WHERE a = '${p}' AND b = \"${q}\" AND c = \\${p} AND d = '\\${q}' AND e = \"\\${p}\"",
            "q", "p");
        assertTrue(s.contains("WHERE a = :p AND b = :q AND c = :p AND d = :q AND e = :p\n"), s);
    }

    @Test
    @DisplayName("A parameter whose name starts another's is not confused with it")
    void prefixNames() throws Exception {
        String s = assemble("WHERE a = ${pp} AND b = ${p}", "p", "pp");
        assertTrue(s.contains("WHERE a = :pp AND b = :p\n"), s);
    }

    @Test
    @DisplayName("A value the server sets is a name of the query too, with nothing around it")
    void builtinsAreNamesOfTheQuery() throws Exception {
        String s = assemble("SELECT *\nFROM t\nWHERE customer_id = ${dp_attr_customer_id}\nAND g IN (${dp_user_groups})");
        assertTrue(s.contains("WHERE customer_id = :dp_attr_customer_id\nAND g IN (:dp_user_groups)\n"), s);
    }

    @Test
    @DisplayName("A Script widget's body is its component block; what every data script has is not imported")
    void aScriptWidgetIsItsComponentBlock() throws Exception {
        Map<String, Object> ds = new LinkedHashMap<>();
        ds.put("mode", "script");
        ds.put("script", "import java.time.LocalDate\nimport java.util.concurrent.TimeUnit\n"
            + "def days = TimeUnit.DAYS.toDays(1)\nquery('SELECT 1')");
        String s = ScriptAssembler.assemble(List.of(widget("w-a", ds)), List.of()).text();
        assertTrue(s.contains("import java.util.concurrent.TimeUnit\n"), s);
        assertFalse(s.contains("import java.time.LocalDate"), s);
        assertTrue(s.contains(
              "component('tabulator_a') {\n"
            + "    def days = TimeUnit.DAYS.toDays(1)\n"
            + "    query('SELECT 1')\n"
            + "}\n"), s);
    }

    // ── What reaches JDBC ─────────────────────────────────────────────────────

    @Test
    @DisplayName("Run: BETWEEN :to AND :from sends to's value first")
    void runBetween() throws Exception {
        List<List<Object>> calls = run(assemble("SELECT *\nFROM t\nWHERE d BETWEEN ${to} AND ${from}", "from", "to"),
            Map.of("from", "2024-01-01", "to", "2024-12-31"), declare("from", "to"));
        assertEquals(List.of(List.of("SELECT *\nFROM t\nWHERE d BETWEEN ? AND ?",
            List.of("2024-12-31", "2024-01-01"))), calls);
    }

    @Test
    @DisplayName("Run: one value per placeholder, across lines, IN lists included")
    void runMixed() throws Exception {
        String sql = "SELECT *\nFROM t\nWHERE (a = ${p} OR b = ${p})\nAND c = '${q}'\nAND id IN (${ids})";
        List<List<Object>> calls = run(assemble(sql, "ids", "q", "p"),
            Map.of("p", "x", "q", "y", "ids", "1, 2"), declare("ids", "q", "p"));
        assertEquals(List.of(List.of(
            "SELECT *\nFROM t\nWHERE (a = ? OR b = ?)\nAND c = ?\nAND id IN (?, ?)",
            List.of("x", "x", "y", 1L, 2L))), calls);
    }

    @Test
    @DisplayName("Run: a line whose parameter has no value is off - it asks 1=1, and sends no value")
    void runMissingParam() throws Exception {
        // The filter is not applied, but the line stays as something always true, so the question
        // is still whole - a line that simply vanished would leave the next one opening with AND,
        // and the database would refuse the whole query.
        List<List<Object>> calls = run(assemble("SELECT *\nFROM t\nWHERE a = ${p} OR b = ${p}", "p"), Map.of(),
            declare("p"));
        assertEquals(List.of(Arrays.asList("SELECT *\nFROM t\nWHERE 1=1", null)), calls);
    }

    @Test
    @DisplayName("Run: a value earlier on an IN line is sent before the list's items")
    void runInListWithScalarPrefix() throws Exception {
        String sql = "SELECT *\nFROM t\nWHERE y = ${b} AND id IN (${ids})\nAND z = ${c}";
        List<List<Object>> calls = run(assemble(sql, "ids", "c", "b"),
            Map.of("b", "x", "ids", "3, 4", "c", "z"), declare("ids", "c", "b"));
        assertEquals(List.of(List.of(
            "SELECT *\nFROM t\nWHERE y = ? AND id IN (?, ?)\nAND z = ?",
            List.of("x", 3L, 4L, "z"))), calls);
    }

    @Test
    @DisplayName("Run: an IN list of '*' leaves the whole line out, its other value too, and asks 1=1 instead")
    void runInListWildcardDropsScalar() throws Exception {
        String sql = "SELECT *\nFROM t\nWHERE 1 = 1\nAND y = ${b} AND id IN (${ids})";
        List<List<Object>> calls = run(assemble(sql, "ids", "b"), Map.of("b", "x", "ids", "*"), declare("ids", "b"));
        assertEquals(List.of(Arrays.asList("SELECT *\nFROM t\nWHERE 1 = 1\nAND 1=1", null)), calls);
    }

    @Test
    @DisplayName("Run: a declared type is sent as its type - a date a date, an integer a number, not their text")
    void runTypedParams() throws Exception {
        List<Map<String, Object>> declared = List.of(Map.of("id", "to", "type", "date"),
            Map.of("id", "min", "type", "integer"));
        List<List<Object>> calls = run(assembleWith("SELECT *\nFROM t\nWHERE d <= ${to} AND n > ${min}", declared),
            Map.of("to", "2026-01-31", "min", "32000"), declared);
        assertEquals(List.of(List.of("SELECT *\nFROM t\nWHERE d <= ? AND n > ?",
            List.of(LocalDate.of(2026, 1, 31), 32000L))), calls);
    }

    @Test
    @DisplayName("Run: every item of a typed multiselect is sent typed, not only the first")
    void runTypedInList() throws Exception {
        List<Map<String, Object>> declared = List.of(Map.of("id", "days", "type", "date", "control", "multiselect"));
        List<List<Object>> calls = run(assembleWith("SELECT *\nFROM t\nWHERE d IN (${days})", declared),
            Map.of("days", "2026-01-05, 2026-01-31"), declared);
        assertEquals(List.of(List.of("SELECT *\nFROM t\nWHERE d IN (?, ?)",
            List.of(LocalDate.of(2026, 1, 5), LocalDate.of(2026, 1, 31)))), calls);
    }

    @Test
    @DisplayName("Run: the day after a date is the next day, sent as a date")
    void runTheDayAfterADate() throws Exception {
        List<Map<String, Object>> declared = List.of(Map.of("id", "to", "type", "date"));
        List<List<Object>> calls = run(assembleWith("SELECT *\nFROM t\nWHERE d < ${to__next_day}", declared),
            Map.of("to", "2026-01-31"), declared);
        assertEquals(List.of(List.of("SELECT *\nFROM t\nWHERE d < ?", List.of(LocalDate.of(2026, 2, 1)))), calls);
    }

    @Test
    @DisplayName("Run: a value the declared type refuses names the parameter and the form it wanted")
    void runTypedParamRefusesABadValue() throws Exception {
        List<Map<String, Object>> declared = List.of(Map.of("id", "to", "type", "date"));
        String script = assembleWith("SELECT *\nFROM t\nWHERE d <= ${to}", declared);
        Exception thrown = assertThrows(Exception.class, () -> run(script, Map.of("to", "31/01/2026"), declared));
        assertTrue(thrown.getMessage().contains("'to'") && thrown.getMessage().contains("yyyy-MM-dd"),
            thrown.getMessage());
    }

    @Test
    @DisplayName("Run: an empty server value matches no row, and a '*' in a server list is a name, not all")
    void runBuiltinList() throws Exception {
        String script = assemble("SELECT *\nFROM t\nWHERE customer_id = ${dp_attr_customer_id}\nAND g IN (${dp_user_groups})");
        assertEquals(List.of(List.of("SELECT *\nFROM t\nWHERE customer_id = ?\nAND g IN (?)", List.of("", ""))),
            run(script, Map.of("dp_attr_customer_id", "", "dp_user_groups", ""), List.of()));
        assertEquals(List.of(List.of("SELECT *\nFROM t\nWHERE customer_id = ?\nAND g IN (?)", List.of("7", "*"))),
            run(script, Map.of("dp_attr_customer_id", "7", "dp_user_groups", "*"), List.of()));
    }

    @Test
    @DisplayName("Run: parameters named like the script's own words are values like any other")
    void runParametersNamedLikeTheScriptsWords() throws Exception {
        String sql = "SELECT *\nFROM t\nWHERE a = ${ctx} AND b = ${params} AND c = ${query}\n"
            + "AND d = ${component} AND e = ${log} AND f = ${value}\nAND g IN (${items})\nAND h = ${sql}";
        List<Map<String, Object>> declared = new ArrayList<>();
        for (String id : List.of("ctx", "params", "query", "component", "log", "sql"))
            declared.add(Map.of("id", id));
        declared.add(Map.of("id", "value", "type", "integer"));
        declared.add(Map.of("id", "items", "type", "integer", "control", "multiselect"));
        Map<String, String> values = new LinkedHashMap<>();
        for (String id : List.of("ctx", "params", "query", "component", "log", "sql")) values.put(id, id);
        values.put("value", "5");
        values.put("items", "1, 2");
        assertEquals(List.of(List.of(
            "SELECT *\nFROM t\nWHERE a = ? AND b = ? AND c = ?\nAND d = ? AND e = ? AND f = ?\nAND g IN (?, ?)\nAND h = ?",
            List.of("ctx", "params", "query", "component", "log", 5L, 1L, 2L, "sql"))),
            run(assembleWith(sql, declared), values, declared));
    }

    @Test
    @DisplayName("Run: a filter the bind chip bound to a builtin is the viewer's, declared by nobody")
    void runAFilterTheChipBoundToABuiltin() throws Exception {
        // What the canvas writes once the chip offers the server's own names: the widget's SQL
        // carries ${dp_user_email} and the groups as a list, and the dashboard declares neither -
        // the server sets them for whoever is looking, so the line is always applied.
        String script = assemble("SELECT *\nFROM support_tickets\nWHERE agent_email = ${dp_user_email}"
            + "\nAND team IN (${dp_user_groups})");
        String chiara = "chiara.muller@support.cube-demo.example";
        assertEquals(List.of(List.of(
            "SELECT *\nFROM support_tickets\nWHERE agent_email = ?\nAND team IN (?, ?)",
            List.of(chiara, "Billing", "Tier 2"))),
            run(script, Map.of("dp_user_email", chiara, "dp_user_groups", "Billing, Tier 2"), List.of()));
    }

    @Test
    @DisplayName("Run: quotes and backslashes in the SQL reach the database as written")
    void runQuotesAndBackslashes() throws Exception {
        String sql = "SELECT '''' AS q, 'a\\b' AS s\nFROM t";
        assertEquals(List.of(Arrays.asList(sql, null)), run(assemble(sql), Map.of(), List.of()));
    }

    @Test
    @DisplayName("Run: asked for one component, only its block asks the database")
    void runOnlyTheComponentAskedFor() throws Exception {
        Map<String, Object> first = new LinkedHashMap<>();
        first.put("mode", "sql");
        first.put("sql", "SELECT 1 AS a");
        Map<String, Object> second = new LinkedHashMap<>();
        second.put("mode", "sql");
        second.put("sql", "SELECT 2 AS b");
        String script = ScriptAssembler.assemble(List.of(widget("w-a", first), widget("w-b", second)), List.of())
            .text();
        assertEquals(List.of(Arrays.asList("SELECT 2 AS b", null)), run(script, Map.of(), List.of(), "tabulator_b"));
        assertEquals(2, run(script, Map.of(), List.of()).size());
    }

    /** As the Canvas saves bars by product and status, two columns of tables linked to the lines, with a filter and a slicer on them. */
    @Test
    @DisplayName("Run: columns of linked tables are read in the published dashboard as on the canvas, also for the rows behind a click")
    void runColumnsOfLinkedTables() throws Exception {
        String joined = "FROM \"lines\"\n"
            + "LEFT JOIN \"shop\".\"orders\" \"order\" ON \"lines\".\"order_id\" = \"order\".\"order_id\"\n"
            + "LEFT JOIN \"shop\".\"products\" \"product\" ON \"lines\".\"product_id\" = \"product\".\"product_id\"\n"
            + "WHERE \"product\".\"category\" = %s\n";
        String bars = "SELECT \"product\".\"name\" AS \"product_name\", SUM(\"lines\".\"qty\") AS \"qty_sum\"\n" + joined;
        String rows = "SELECT \"lines\".\"line_no\" AS \"line_no\", \"lines\".\"qty\" AS \"qty\"\n" + joined;
        String grouped = "GROUP BY \"product\".\"name\"\nLIMIT 10000";
        Map<String, Object> ds = new LinkedHashMap<>();
        ds.put("mode", "visual");
        ds.put("generatedSql", bars.formatted("${category}") + grouped);
        ds.put("slicerSql", bars.formatted("${category}") + "  AND \"order\".\"status\" IN (${__slicer_order_status})\n" + grouped);
        ds.put("rowsSql", rows.formatted("${category}") + "  AND \"product\".\"name\" = ${__drill_product_name}\nLIMIT 500");
        ds.put("rowsFields", List.of("product_name"));
        String script = ScriptAssembler.assemble(List.of(widget("w-a", ds)), declare("category")).text();

        String ofBars = bars.formatted("?") + "AND \"order\".\"status\" IN (?, ?)\n" + grouped;
        assertEquals(List.of(List.of(ofBars, List.of("Toys", "paid", "late"))),
            run(script, Map.of("category", "Toys", "__slicer_order_status", "paid,late"), declare("category"), "tabulator_a"));
        assertEquals(List.of(List.of(rows.formatted("?") + "  AND \"product\".\"name\" = ?\nLIMIT 500", List.of("Toys", "Kite"))),
            run(script, Map.of("category", "Toys", "__drill_product_name", "Kite"), declare("category"), "tabulator_a__rows"));
        // Nothing filtered and nothing picked: the joins stay, the lines with the conditions do not.
        assertEquals(List.of(Arrays.asList(bars.replace("\"product\".\"category\" = %s", "1=1") + "  AND 1=1\n" + grouped, null)),
            run(script, Map.of(), declare("category"), "tabulator_a"));
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private static Map<String, Object> widget(String id, Map<String, Object> dataSource) {
        Map<String, Object> w = new LinkedHashMap<>();
        w.put("id", id);
        w.put("type", "tabulator");
        w.put("dataSource", dataSource);
        return w;
    }

    /** The parameters, declared with an id only. */
    private static List<Map<String, Object>> declare(String... ids) {
        List<Map<String, Object>> declared = new ArrayList<>();
        for (String id : ids) declared.add(Map.of("id", id));
        return declared;
    }

    private static String assemble(String sql, String... paramIds) throws Exception {
        return assembleWith(sql, declare(paramIds));
    }

    /** One SQL widget, with the parameter definitions given as they are. */
    private static String assembleWith(String sql, List<Map<String, Object>> params) throws Exception {
        Map<String, Object> ds = new LinkedHashMap<>();
        ds.put("mode", "sql");
        ds.put("sql", sql);
        return ScriptAssembler.assemble(List.of(widget("w-a", ds)), params).text();
    }

    private static List<List<Object>> run(String script, Map<String, String> sent,
            List<Map<String, Object>> declared) {
        return run(script, sent, declared, null);
    }

    /**
     * Runs the script as the server runs a data script ({@link PublishedDataScript}), its
     * {@code ctx.dbSql} recording each call as [sql, values] (values null when none is sent).
     */
    private static List<List<Object>> run(String script, Map<String, String> sent,
            List<Map<String, Object>> declared, String componentId) {
        List<List<Object>> calls = new ArrayList<>();
        PublishedDataScript.run(script, new RecordingSql(calls), sent, declared, componentId);
        return calls;
    }

    /** A connection that answers no row and keeps what it was asked. */
    private static final class RecordingSql extends Sql {

        private final List<List<Object>> calls;

        RecordingSql(List<List<Object>> calls) {
            super(unused());
            this.calls = calls;
        }

        @Override
        public List<GroovyRowResult> rows(String sql) {
            calls.add(Arrays.asList(sql, null));
            return new ArrayList<>();
        }

        @Override
        public List<GroovyRowResult> rows(String sql, List<Object> params) {
            calls.add(Arrays.asList(sql, new ArrayList<Object>(params)));
            return new ArrayList<>();
        }

        private static Connection unused() {
            return (Connection) java.lang.reflect.Proxy.newProxyInstance(ScriptAssemblerTest.class.getClassLoader(),
                new Class<?>[] { Connection.class }, (proxy, method, arguments) -> {
                    throw new UnsupportedOperationException("the recording connection runs nothing");
                });
        }
    }
}
