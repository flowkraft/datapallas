package com.flowkraft.scripts;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import com.flowkraft.queries.WidgetLimits;
import com.flowkraft.queries.WidgetTimer;
import com.flowkraft.queries.services.QueriesService;
import com.sourcekraft.documentburster.common.reportparameters.ReportParameter;
import com.sourcekraft.documentburster.common.reportparameters.ReportParametersHelper;
import com.sourcekraft.documentburster.context.DataScriptRows;
import com.sourcekraft.documentburster.scripting.DataScript;
import com.sourcekraft.documentburster.scripting.Scripting;

import groovy.lang.Binding;
import groovy.lang.GroovyShell;

/**
 * Executes inline Groovy scripts for the data canvas Script mode: the body of a widget's
 * {@code component('id') { }} block in the data script the dashboard is published with, so it runs
 * with what that script has: {@code ctx.dbSql} (here wired to the connection), {@code params} (the
 * filter values typed as declared), {@code query(sql)} and the common imports
 * ({@link Scripting#dataScriptConfiguration()}). It stores its rows, {@code ctx.reportData = rows}, or
 * (the shorter form) ends with them: a List of Maps ({@link DataScriptRows}).
 *
 * Example script:
 *   ctx.reportData = query('SELECT ShipCountry, SUM(Freight) AS total FROM Orders WHERE ShipCountry = :country GROUP BY ShipCountry')
 */
@Service
public class ScriptsService {

    private static final Logger log = LoggerFactory.getLogger(ScriptsService.class);

    @Autowired
    private QueriesService queriesService;

    @Autowired
    private WidgetTimer widgetTimer;

    @Autowired
    private WidgetLimits widgetLimits = WidgetLimits.NONE;

    @SuppressWarnings("unchecked")
    public List<Map<String, Object>> executeScript(String connectionId, String script,
            Map<String, Object> filterValues, List<ReportParameter> declared) throws Exception {
        DbSqlProxy dbSqlProxy = new DbSqlProxy(connectionId, queriesService);

        Binding binding = new Binding();
        ScriptContext ctx = new ScriptContext(dbSqlProxy);
        binding.setVariable("ctx", ctx);
        binding.setVariable("log", LoggerFactory.getLogger("ScriptExecution"));
        // A date filter the canvas holds at its written default ({dataToday:...}) is the day it names
        // before a script reads it, as it is before a query binds it. Then each value is typed as
        // its parameter is declared, as a published data script's params are.
        filterValues = queriesService.withRelativeDays(connectionId, filterValues);
        binding.setVariable(DataScript.PARAMS, Collections.unmodifiableMap(ReportParametersHelper
                .typedValues(declared == null ? new ArrayList<>() : declared, filterValues)));

        GroovyShell shell = new GroovyShell(ScriptsService.class.getClassLoader(), binding,
                Scripting.dataScriptConfiguration());

        log.debug("Executing inline script on connection '{}': {}",
                connectionId,
                script.length() > 120 ? script.substring(0, 120) + "..." : script);

        Object result = widgetTimer.run("Script", () -> shell.evaluate(script));

        // The rows it stored win; a script that stored none hands over the rows it ends with
        Object rows = ctx.reportData != null ? ctx.reportData : result;
        if (DataScriptRows.areRows(rows)) {
            return widgetLimits.held((List<Map<String, Object>>) rows);
        }

        log.debug("Script returned non-List result ({}); returning empty", result == null ? "null" : result.getClass().getName());
        return Collections.emptyList();
    }
}
