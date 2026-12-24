package com.flowkraft.reporting.dsl.common;

import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.codehaus.groovy.control.CompilerConfiguration;
import org.codehaus.groovy.control.MultipleCompilationErrorsException;

import com.flowkraft.reporting.dsl.chart.ChartOptionsScript;
import com.flowkraft.reporting.dsl.common.DslCheck.Problem;
import com.flowkraft.reporting.dsl.cube.CubeOptionsScript;
import com.flowkraft.reporting.dsl.pivottable.PivotTableOptionsScript;
import com.flowkraft.reporting.dsl.slicer.SlicerOptionsScript;
import com.flowkraft.reporting.dsl.tabulator.TabulatorOptionsScript;

import groovy.lang.Binding;
import groovy.lang.GroovyShell;
import groovy.lang.Script;

/** The DSL code of a widget, read into its options. */
public final class WidgetCode {

	static {
		DSLPrinciplesReadme.iAmImportantReadme();
	}

	private WidgetCode() {
	}

	/**
	 * @param options  what the code says, as the emitter writes it back; null when the code cannot be read or run
	 * @param problems what is wrong with it, by line
	 */
	public record Read(Map<String, Object> options, List<Problem> problems) {
	}

	/** Runs the code: whoever calls this has checked that the caller may. {@code columns} is as in {@link DslCheck#problemsIn}. */
	public static Read read(String type, String code, Collection<String> columns) {
		if (code.isBlank())
			return new Read(new LinkedHashMap<>(), List.of());
		Class<? extends Script> base = scriptOf(type);
		CompilerConfiguration config = new CompilerConfiguration();
		config.setScriptBaseClass(base.getName());
		try {
			// The class loader of the base class is the parent, so that Spring DevTools does not load it twice.
			Script script = new GroovyShell(base.getClassLoader(), new Binding(), config).parse(code, DslErrors.FILE);
			List<Problem> problems = DslCheck.problemsIn(base, code, columns);
			try {
				script.run();
				return new Read(optionsOf(script), problems);
			} catch (Exception | LinkageError | AssertionError failed) {
				return new Read(null, problems.isEmpty() ? List.of(DslErrors.problemOf(failed)) : problems);
			}
		} catch (MultipleCompilationErrorsException e) {
			return new Read(null, List.of(DslErrors.problemOf(e, code)));
		}
	}

	/** What is wrong with code that is not run ({@link DslCheck#problemsIn}). */
	public static List<Problem> problemsIn(String type, String code, Collection<String> columns) {
		return DslCheck.problemsIn(scriptOf(type), code, columns);
	}

	/** What is wrong with the code the Canvas wrote for the page of a dashboard. */
	public static List<Problem> problemsToPublish(String type, String code, Collection<String> columns) {
		return DslCheck.problemsToPublish(scriptOf(type), code, columns);
	}

	/** {@code Line 4: sort takes …}, one under the other. */
	public static String said(List<Problem> problems) {
		return String.join("\n", problems.stream().map(problem -> (problem.line() > 0 ? "Line " + problem.line() + ": " : "") + problem.message()).toList());
	}

	/** The options of the block without a name, and where the only block has one, of that one. */
	@SuppressWarnings("unchecked")
	private static Map<String, Object> optionsOf(Script script) throws ReflectiveOperationException {
		Map<String, Object> options = (Map<String, Object>) script.getClass().getMethod("getOptions").invoke(script);
		if (!options.isEmpty() || script instanceof CubeOptionsScript)
			return options;
		Map<String, Map<String, Object>> named = (Map<String, Map<String, Object>>) script.getClass().getMethod("getNamedOptions").invoke(script);
		return named.size() == 1 ? named.values().iterator().next() : options;
	}

	private static Class<? extends Script> scriptOf(String type) {
		return switch (type) {
			case "slicer" -> SlicerOptionsScript.class;
			case "chart" -> ChartOptionsScript.class;
			case "tabulator" -> TabulatorOptionsScript.class;
			case "pivot" -> PivotTableOptionsScript.class;
			case "cube" -> CubeOptionsScript.class;
			default -> throw new IllegalArgumentException("Unknown DSL type: " + type);
		};
	}
}
