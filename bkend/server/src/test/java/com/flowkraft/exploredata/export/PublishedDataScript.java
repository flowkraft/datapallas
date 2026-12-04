package com.flowkraft.exploredata.export;

import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;
import java.sql.Connection;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import com.sourcekraft.documentburster.common.reportparameters.ReportParameter;
import com.sourcekraft.documentburster.common.reportparameters.ReportParametersHelper;
import com.sourcekraft.documentburster.context.BurstingContext;
import com.sourcekraft.documentburster.scripting.DataScript;
import com.sourcekraft.documentburster.scripting.Scripting;
import com.sourcekraft.documentburster.variables.Variables;

import groovy.lang.Binding;
import groovy.lang.GroovyShell;
import groovy.sql.Sql;

/**
 * A published dashboard's data script, run the way the server runs it
 * ({@code Scripting.executeDataScript}): compiled as a data script, {@code ctx} a real
 * {@link BurstingContext} whose {@code dbSql} is the given connection, the request's values as the
 * viewer's variables and, typed as the parameters are declared, as {@code params}.
 */
public final class PublishedDataScript {

	private PublishedDataScript() {
	}

	/** What each component reported, by id, on this connection (left open). */
	public static Map<String, List<Map<String, Object>>> run(String script, Connection connection,
			Map<String, ?> sent, List<Map<String, Object>> declared) {
		return run(script, new Sql(notClosing(connection)), sent, declared, null);
	}

	/**
	 * What each component reported, by id.
	 *
	 * @param dbSql       the report's connection
	 * @param sent        the request's values, as text
	 * @param declared    the dashboard's parameters, as the canvas declares them ({@code id},
	 *                    {@code type}, {@code control})
	 * @param componentId the one component asked for, or null for all of them
	 */
	public static Map<String, List<Map<String, Object>>> run(String script, Sql dbSql, Map<String, ?> sent,
			List<Map<String, Object>> declared, String componentId) {

		Map<String, List<Map<String, Object>>> reported = new LinkedHashMap<>();
		BurstingContext ctx = new BurstingContext() {
			@Override
			public void reportData(String id, List<?> rows) {
				List<Map<String, Object>> copied = new ArrayList<>();
				for (Object row : rows)
					if (row instanceof Map<?, ?> map) {
						Map<String, Object> one = new LinkedHashMap<>();
						map.forEach((column, value) -> one.put(String.valueOf(column), value));
						copied.add(one);
					}
				reported.put(id, copied);
			}
		};
		ctx.dbSql = dbSql;
		ctx.token = "";
		ctx.variables = new Variables("published", "en", "US", 0);
		ctx.variables.parseUserVariablesFromMap("", new LinkedHashMap<String, Object>(sent));
		if (componentId != null)
			ctx.variables.set("componentId", componentId);

		Binding binding = new Binding();
		binding.setVariable("ctx", ctx);
		binding.setVariable(DataScript.PARAMS, ReportParametersHelper.typedValues(parameters(declared), sent));
		new GroovyShell(PublishedDataScript.class.getClassLoader(), binding, Scripting.dataScriptConfiguration())
				.evaluate(script);
		return reported;
	}

	private static List<ReportParameter> parameters(List<Map<String, Object>> declared) {
		List<ReportParameter> parameters = new ArrayList<>();
		for (Map<String, Object> one : declared) {
			ReportParameter parameter = new ReportParameter();
			parameter.id = String.valueOf(one.get("id"));
			parameter.type = one.get("type") instanceof String type ? type : null;
			parameter.control = one.get("control") instanceof String control ? control : null;
			parameters.add(parameter);
		}
		return parameters;
	}

	/**
	 * Sql closes its connection when asked to; this is the one connection of a throwaway database,
	 * so it is handed over as a proxy that ignores close().
	 */
	private static Connection notClosing(Connection connection) {
		return (Connection) Proxy.newProxyInstance(PublishedDataScript.class.getClassLoader(),
				new Class<?>[] { Connection.class }, (proxy, method, arguments) -> {
					if ("close".equals(method.getName()))
						return null;
					try {
						return method.invoke(connection, arguments);
					} catch (InvocationTargetException wrapped) {
						throw wrapped.getCause();
					}
				});
	}
}
