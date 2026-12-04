package com.flowkraft.scripts;

import java.util.List;

/**
 * Minimal ctx object exposed to inline Groovy scripts in the data canvas.
 * Scripts access ctx.dbSql.rows(sql) to query the database, and hand over their rows
 * as the widget's block does in the published data script: ctx.reportData = rows.
 */
public class ScriptContext {

    public DbSqlProxy dbSql;

    /** The rows the script stored: {@code ctx.reportData = rows}. */
    public List<?> reportData;

    /**
     * {@code ctx.reportData('id', rows)}, as in a published data script. The canvas runs one widget, so
     * the rows are its rows; the published script checks the id against the widget's block.
     */
    public void reportData(String id, List<?> rows) {
        this.reportData = rows;
    }

    public ScriptContext(DbSqlProxy dbSqlProxy) {
        this.dbSql = dbSqlProxy;
    }
}
