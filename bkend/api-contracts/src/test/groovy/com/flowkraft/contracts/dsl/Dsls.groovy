package com.flowkraft.contracts.dsl

import java.lang.reflect.Method
import java.lang.reflect.Modifier
import java.nio.file.Files
import java.nio.file.Path

import com.flowkraft.contracts.common.StartedServer
import com.flowkraft.reporting.dsl.chart.ChartOptionsParser
import com.flowkraft.reporting.dsl.chart.ChartOptionsScript
import com.flowkraft.reporting.dsl.cube.CubeOptionsParser
import com.flowkraft.reporting.dsl.cube.CubeOptionsScript
import com.flowkraft.reporting.dsl.pivottable.PivotTableOptionsParser
import com.flowkraft.reporting.dsl.pivottable.PivotTableOptionsScript
import com.flowkraft.reporting.dsl.slicer.SlicerOptionsParser
import com.flowkraft.reporting.dsl.slicer.SlicerOptionsScript
import com.flowkraft.reporting.dsl.tabulator.TabulatorOptionsParser
import com.flowkraft.reporting.dsl.tabulator.TabulatorOptionsScript
import com.sourcekraft.documentburster.common.reportparameters.ReportParametersHelper
import com.sourcekraft.documentburster.common.reportparameters.ReportParametersScript

/**
 * The DSLs: each one's {@code *Script} class (its keywords, by reflection), the suffix of its shipped files and its
 * real parser.
 */
enum Dsls {

	chart(ChartOptionsScript, '-chart-config.groovy'),
	tabulator(TabulatorOptionsScript, '-tabulator-config.groovy'),
	pivotTable(PivotTableOptionsScript, '-pivot-config.groovy'),
	slicer(SlicerOptionsScript, '-slicer-config.groovy'),
	cube(CubeOptionsScript, '-cube-config.groovy'),
	reportParameters(ReportParametersScript, '-report-parameters-spec.groovy')

	/** Where every shipped DSL file is: the sample reports and the sample cubes of the installation template. */
	static final Path SHIPPED = StartedServer.REPO.resolve('asbl/src/main/external-resources/db-template/config')

	/** Methods of a {@code *Script} class or its blocks that are not keywords: what the parser reads back. */
	private static final List<String> NOT_KEYWORDS = ['run', 'main', 'methodMissing', 'propertyMissing']

	final Class<?> script
	final String suffix

	Dsls(Class<?> script, String suffix) {
		this.script = script
		this.suffix = suffix
	}

	/**
	 * Every keyword as a line of {@code dsl/keywords.txt}: {@code dsl | block | keyword(argument types)}, the block
	 * being the class whose methods a closure of that block calls ({@code top level} for the script itself); a block
	 * that takes any other name says so with {@code *}.
	 */
	List<String> keywordLines() {
		([script] + script.declaredClasses.toList().sort { Class<?> block -> block.simpleName }).collectMany { Class<?> block ->
			String blockName = block == script ? 'top level' : block.simpleName
			List<String> lines = block.declaredMethods.findAll { Method method -> isKeyword(method) }
					.collect { Method method -> "${name()} | $blockName | ${method.name}(${argumentsOf(method)})".toString() }
					.unique().sort()
			if (block.declaredMethods.any { Method method -> method.name in ['methodMissing', 'propertyMissing'] }) {
				lines << "${name()} | $blockName | * (any other name)".toString()
			}
			lines
		}
	}

	/** The shipped files of this DSL, by their path from the repo root. */
	List<String> shippedFiles() {
		Files.walk(SHIPPED).withCloseable { stream ->
			stream.filter { Path file -> file.fileName.toString().endsWith(suffix) && !isInternal(file) }
					.collect { Path file -> StartedServer.REPO.relativize(file).toString().replace('\\', '/') }
					.sort()
		}
	}

	/** Runs the real parser on a file's code; what it gives back. */
	Object parse(String code) {
		switch (this) {
			case chart: return ChartOptionsParser.parseGroovyChartDslCode(code)
			case tabulator: return TabulatorOptionsParser.parseGroovyTabulatorDslCode(code)
			case pivotTable: return PivotTableOptionsParser.parseGroovyPivotTableDslCode(code)
			case slicer: return SlicerOptionsParser.parseGroovySlicerDslCode(code)
			case cube: return CubeOptionsParser.parseGroovyCubeDslCode(code)
			default: return ReportParametersHelper.parseGroovyParametersDslCode(code)
		}
	}

	/**
	 * The names a parsed file used that its DSL does not know, as the parser reports them: the chart's warnings (all of
	 * them are about unknown chart-level keys) and the cube's "unknown key" warnings. The other DSLs report none: their
	 * strict blocks throw on an unknown name, and their open blocks (a Tabulator column, a nested map) pass any name
	 * to the widget by design.
	 */
	List<String> unknownKeywordsIn(Object options) {
		switch (this) {
			case chart:
				List<Map> warnings = (options.warnings ?: []) + (options.namedOptions ?: [:]).values()
						.collectMany { named -> named.warnings ?: [] }
				return warnings.collect { Map warning -> String.valueOf(warning.message) }
			case cube:
				return (options.warnings ?: []).collect { Map warning -> String.valueOf(warning.message) }
						.findAll { String message -> message.contains('unknown key') }
			default:
				return []
		}
	}

	private static boolean isKeyword(Method method) {
		Modifier.isPublic(method.modifiers) && !method.synthetic && !method.bridge && !(method.name in NOT_KEYWORDS) &&
				!Modifier.isStatic(method.modifiers) && !(method.name.startsWith('get') && method.parameterCount == 0) &&
				!method.name.startsWith('$') && !(method.name.startsWith('set') && method.name in ['setBinding', 'setProperty'])
	}

	private static String argumentsOf(Method method) {
		List<String> types = method.parameterTypes*.simpleName
		if (method.varArgs) {
			types[-1] = types[-1].replace('[]', '...')
		}
		types.join(', ')
	}

	private static boolean isInternal(Path file) {
		file.toString().replace('\\', '/').contains('/_internal/')
	}
}
