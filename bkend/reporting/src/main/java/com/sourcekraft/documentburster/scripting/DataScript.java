package com.sourcekraft.documentburster.scripting;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import com.sourcekraft.documentburster.common.reportparameters.BuiltinVariables;
import com.sourcekraft.documentburster.common.reportparameters.DateParameters;
import com.sourcekraft.documentburster.common.reportparameters.NamedParameterSql;
import com.sourcekraft.documentburster.context.BurstingContext;
import com.sourcekraft.documentburster.context.DataScriptRows;

import org.codehaus.groovy.runtime.InvokerHelper;

import groovy.lang.Closure;
import groovy.lang.GString;
import groovy.lang.Script;

/**
 * What a data script ({@code <report>-script.groovy}) has ready, besides {@code ctx} and
 * {@code log}:
 *
 * <ul>
 * <li>{@code params}: the report's parameters, typed as declared - a {@code date} a
 * {@code LocalDate}, a multiselect a list, no value {@code null};</li>
 * <li>{@code paramRows}: the rows of values, each a map typed like {@code params}: the CSV rows of a
 * {@code loop-multiple-rows} spec, one per document; otherwise one row, {@code params};</li>
 * <li>{@code component('id') { ... }}: a block that answers one component. It runs when that
 * component is asked for, or when none is; {@code ctx.reportData = rows} in it stores that
 * component's rows (or, shorter, the block ends with them: {@link DataScriptRows});</li>
 * <li>{@code query(sql)}: the rows of an SQL text whose {@code :name}s take the parameters' values,
 * as {@link NamedParameterSql} binds them; {@code query(sql, [name: value])} gives some of them
 * itself.</li>
 * </ul>
 *
 * <p>The common imports ({@code groovy.sql.Sql}, {@code java.time}, ...) are there without an
 * import line: {@link Scripting#dataScriptConfiguration()}.
 */
public abstract class DataScript extends Script {

	/** The name of the binding that holds the typed parameters. */
	public static final String PARAMS = "params";

	/** The name of the binding that holds the rows of typed values. */
	public static final String PARAM_ROWS = "paramRows";

	/** Where a canvas-internal value's name begins: a slicer's picks, a clicked group's value. */
	private static final String CANVAS_VALUE = "__";

	/**
	 * Runs the block when this component is asked for, or when none is. In it,
	 * {@code ctx.reportData = rows} stores the component's rows ({@code ctx.reportData(id, rows)}). A
	 * block that stores none and ends with rows hands those over ({@link DataScriptRows}).
	 */
	public Object component(String id, Closure<?> block) {
		BurstingContext report = report();
		Object asked = report == null || report.variables == null ? null : report.variables.get("componentId");
		if (asked != null && !asked.toString().isEmpty() && !asked.toString().equals(id))
			return null;
		if (report == null)
			return block.call();
		List<?> stored = report.reportData;
		String outer = DataScriptRows.enterComponent(report, id);
		Object last;
		try {
			last = block.call();
		} finally {
			DataScriptRows.leaveComponent(report, outer);
		}
		if (report.reportData == stored && DataScriptRows.areRows(last))
			report.reportData(id, (List<?>) last);
		return last;
	}

	/** The rows of this SQL, on the report's connection ({@code ctx.dbSql}). */
	public List<?> query(String sql) {
		return query(reportConnection(), sql, Collections.<String, Object>emptyMap());
	}

	/**
	 * The same, with these values for some of its {@code :name}s; each comes before the parameter of
	 * that name. A null value is no value, so the line it is on is off.
	 */
	public List<?> query(String sql, Map<String, ?> values) {
		return query(reportConnection(), sql, values);
	}

	/**
	 * The rows of this SQL on another connection, e.g. {@code ctx.getConnection('code')}: anything
	 * that answers {@code rows(sql)} and {@code rows(sql, values)} as {@code groovy.sql.Sql} does.
	 * The SQL may start and end on a line of its own ({@code query('''}, newline, SQL, newline,
	 * {@code ''')}); the blank ends are not sent.
	 */
	public List<?> query(Object connection, String sql) {
		return query(connection, sql, Collections.<String, Object>emptyMap());
	}

	/** The rows of this SQL on another connection, with these values for some of its {@code :name}s. */
	public List<?> query(Object connection, String sql, Map<String, ?> given) {

		String asked = sql == null ? "" : sql.trim();
		Map<String, Object> values = new HashMap<>();
		Map<String, String> types = new HashMap<>();
		for (String name : NamedParameterSql.names(asked)) {
			if (given != null && given.containsKey(name))
				values.put(name, given.get(name));
			else
				valueOf(name, values, types);
		}

		NamedParameterSql.Bound bound = NamedParameterSql.bind(asked, values, types);
		if (bound.sql().trim().isEmpty())
			return new ArrayList<>();
		if (connection == null)
			throw new IllegalStateException("query() reads the report's connection, and this report has none: "
					+ "give its data source a connection, or pass one, query(ctx.getConnection('code'), sql).");
		Object rows = bound.values().isEmpty() ? InvokerHelper.invokeMethod(connection, "rows", bound.sql())
				: InvokerHelper.invokeMethod(connection, "rows", new Object[] { bound.sql(), bound.values() });
		return (List<?>) rows;
	}

	/** SQL with values pasted into its text is refused: a value goes in as {@code :name}. */
	public List<?> query(GString sql) {
		throw pasted();
	}

	/** The same, on another connection. */
	public List<?> query(Object connection, GString sql) {
		throw pasted();
	}

	/** The same, with values. */
	public List<?> query(GString sql, Map<String, ?> values) {
		throw pasted();
	}

	/** The same, on another connection, with values. */
	public List<?> query(Object connection, GString sql, Map<String, ?> values) {
		throw pasted();
	}

	private Object reportConnection() {
		return InvokerHelper.getProperty(getBinding().getVariable("ctx"), "dbSql");
	}

	private static IllegalArgumentException pasted() {
		return new IllegalArgumentException("query() takes SQL in single quotes, with :name where a value goes "
				+ "(WHERE region = :region); a \"...${value}...\" string would paste the value into the SQL text.");
	}

	/** A name's value and type: a parameter's, the day after a date parameter, or the request's own. */
	private void valueOf(String name, Map<String, Object> values, Map<String, String> types) {

		Map<String, Object> params = params();
		if (params.containsKey(name)) {
			values.put(name, params.get(name));
			return;
		}
		String base = DateParameters.baseName(name);
		if (DateParameters.isNextDayName(name) && params.containsKey(base)) {
			Object day = params.get(base);
			values.put(name, day == null ? null : DateParameters.nextDay(base, "date", day.toString()));
			types.put(name, "date");
			return;
		}
		Map<String, Object> sent = sent();
		if (!BuiltinVariables.isBuiltinName(name) && !name.startsWith(CANVAS_VALUE) && !sent.containsKey(name))
			throw new IllegalArgumentException("The query names :" + name + ", which is no parameter of this report."
					+ (params.isEmpty() ? "" : " Its parameters are: " + String.join(", ", params.keySet()) + "."));
		values.put(name, sent.get(name));
		String type = BuiltinVariables.typeOf(name);
		if (type != null)
			types.put(name, type);
	}

	private Map<String, Object> params() {
		Object bound = getBinding().hasVariable(PARAMS) ? getBinding().getVariable(PARAMS) : null;
		Map<String, Object> params = new HashMap<>();
		if (bound instanceof Map)
			for (Map.Entry<?, ?> entry : ((Map<?, ?>) bound).entrySet())
				params.put(String.valueOf(entry.getKey()), entry.getValue());
		return params;
	}

	/**
	 * Every value of the request, as text, and the ones the server sets for the viewer; none where
	 * the script runs outside a report (the canvas's Run, which sends its values as {@code params}).
	 */
	private Map<String, Object> sent() {
		BurstingContext report = report();
		return report == null || report.variables == null ? Collections.<String, Object>emptyMap()
				: report.variables.getUserVariables(report.token == null ? "" : report.token);
	}

	/** The report this script runs for, or null outside a report. */
	private BurstingContext report() {
		Object ctx = getBinding().hasVariable("ctx") ? getBinding().getVariable("ctx") : null;
		return ctx instanceof BurstingContext ? (BurstingContext) ctx : null;
	}
}
