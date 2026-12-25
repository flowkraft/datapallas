package com.flowkraft.reporting.dsl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import com.flowkraft.reporting.dsl.common.BlockFormEmitter;
import com.flowkraft.reporting.dsl.common.BlockFormRules;
import com.flowkraft.reporting.dsl.common.WidgetCode;

/**
 * What the code view of a chart, a table, a pivot and a slicer says of each mistake a person makes: the line, and what can stand there.
 * It says nothing of code that is right.
 */
class DslCheckTest {

	private static final List<String> COLUMNS = List.of("country", "revenue", "orders", "order_ts");

	/** The code of one widget, a line for each {@code /}; what is said of it, as {@code line: message}. */
	private static List<String> said(String type, String code) {
		return WidgetCode.read(type, code.replace(" / ", "\n"), COLUMNS).problems().stream().map(p -> p.line() + ": " + p.message()).toList();
	}

	@ParameterizedTest(name = "{0}: {1}")
	@DisplayName("a mistake is named with its line and what can stand there")
	@CsvSource(delimiter = '|', quoteCharacter = '`', textBlock = """
		# a word that does not exist
		chart     | chart { / palete 'warm' / }                                | 2: palete is not a word of chart { }. Did you mean palette?
		tabulator | tabulator { / colums { } / }                               | 2: colums is not a word of tabulator { }. Did you mean columns?
		pivot     | pivotTable { / agregation 'sum' / }                        | 2: agregation is not a word of pivotTable { }. Did you mean aggregation?
		slicer    | slicer { / multiSelect true / }                            | 2: multiSelect is not a word of slicer { }. It takes control, defaultValue, field, height, label, maxValues, showCount, showSearch, sort.
		chart     | chart { / options { scales { y { / beginAtZeros true / } } } / } | 3: beginAtZeros is not a word of y { }. Did you mean beginAtZero?
		tabulator | tabulator { / columns { column { field 'country'; hozAlgn 'left' } } / } | 2: hozAlgn is not a word of column { }. Did you mean hozAlign?
		tabulator | tabulator { / columns { column { field 'country'; blinks true } } / } | 2: blinks is not a word of column { }. The words of Tabulator are on tabulator.info.
		# a word that stands somewhere else
		chart     | chart { / labelField 'country' / }                         | 2: labelField is not a word of chart { }. labelField stands in data { labelField … }.
		chart     | chart { / indexAxis 'y' / }                                | 2: indexAxis is not a word of chart { }. indexAxis stands in options { indexAxis … }.
		chart     | chart { / data { type 'bar' } / }                          | 2: type is not a word of data { }. type stands right in chart { }.
		chart     | chart { / title 'Orders' / }                               | 2: title is not a word of chart { }: write options { plugins { title { display true; text '…' } } }.
		chart     | chart { / data { datasets { series { field 'revenue' } } } / } | 2: series is not a word of datasets { }. It takes dataset.
		tabulator | tabulator { / paginationSize 10 / }                        | 2: paginationSize is not a word of tabulator { }. paginationSize stands in options { paginationSize … }.
		tabulator | tabulator { / columns { column { field 'country'; title 'Country' } } / } | 2: title is not a word of column { }: write label '…'.
		# a value it does not take
		chart     | chart { / type 'baar' / }                                  | 2: type does not take 'baar'. Did you mean 'bar'?
		chart     | chart { / sort 'biggest' / }                               | 2: sort takes 'largest', 'smallest' or 'name', not 'biggest'.
		chart     | chart { / stacked 'full' / }                               | 2: stacked takes true, false or 'percent', not 'full'.
		chart     | chart { / topN 0 / }                                       | 2: topN takes a whole number from 1 up, not 0.
		chart     | chart { / topN '10' / }                                    | 2: Write topN 10, without quotes.
		chart     | chart { / decimals 2.5 / }                                 | 2: decimals takes a whole number from 0 to 10, not 2.5.
		chart     | chart { / currency 'Euro' / }                              | 2: currency takes the three letters of a currency, as 'EUR', not 'Euro'.
		chart     | chart { / options { plugins { legend { position 'topp' } } } / } | 2: position does not take 'topp'. Did you mean 'top'?
		chart     | chart { / type { } / }                                     | 2: type takes 'area', 'bar', 'boxplot', 'bubble', 'combo', 'doughnut', 'funnel', 'line', 'pie', 'polarArea', 'radar', 'row', 'scatter' or 'waterfall', not a block.
		tabulator | tabulator { / totals 'yes' / }                             | 2: totals takes true or false, not 'yes'.
		tabulator | tabulator { / options { layout 'fitColums' } / }           | 2: layout does not take 'fitColums'. Did you mean 'fitColumns'?
		tabulator | tabulator { / columns { column { field 'revenue'; format 'dollar'; highlight([kind: 'scales']) } } / } | 2: format takes 'boolean', 'coordinate', 'country', 'currency', 'date', 'duration', 'email', 'image', 'number', 'percent', 'percent100', 'raw' or 'url', not 'dollar'.
		pivot     | pivotTable { / aggregation 'Sum' / }                       | 2: aggregation does not take 'Sum'. Did you mean 'sum'?
		pivot     | pivotTable { / rowOrder 'asc' / }                          | 2: rowOrder takes 'as_in_data', 'key_a_to_z', 'key_z_to_a', 'value_a_to_z' or 'value_z_to_a', not 'asc'.
		pivot     | pivotTable { / options { menuLimit '5' } / }               | 2: Write menuLimit 5, without quotes.
		slicer    | slicer { / sort 'ascending' / }                            | 2: sort takes 'asc', 'desc', 'count_desc' or 'none', not 'ascending'.
		slicer    | slicer { / maxValues -5 / }                                | 2: maxValues takes a whole number from 1 up, not -5.
		slicer    | slicer { / showCount 'true' / }                            | 2: Write showCount true, without quotes.
		slicer    | slicer { / control 'dropdown' / }                          | 2: control takes 'multiselect' or 'select', not 'dropdown'.
		# an axis that ends before it starts
		chart     | chart { / options { scales { y { / min 100 / max 10 / } } } / } | 4: min (100) has to be below max (10).
		chart     | chart { / options { scales { x { suggestedMax 5; suggestedMin 6 } } } / } | 2: suggestedMin (6) has to be below suggestedMax (5).
		tabulator | tabulator { / columns { column { field 'country'; minWidth 200; maxWidth 100 } } / } | 2: minWidth (200) has to be below maxWidth (100).
		# a column the data does not have
		chart     | chart { / data { / labelField 'countri' / } / }            | 3: The data has no column countri. Did you mean country?
		chart     | chart { / data { datasets { dataset { field 'profit' } } } / } | 2: The data has no column profit. It has country, order_ts, orders, revenue.
		tabulator | tabulator { / hiddenColumns 'orders', 'ordrs' / }          | 2: The data has no column ordrs. Did you mean orders?
		pivot     | pivotTable { / rows 'country', 'contry' / }                | 2: The data has no column contry. Did you mean country?
		pivot     | pivotTable { / columnTitles { contry 'Country' } / }       | 2: The data has no column contry. Did you mean country?
		slicer    | slicer { / field 'contry' / }                              | 2: The data has no column contry. Did you mean country?
		# not written as this language is
		chart     | chart { / sort = 'largest' / }                             | 2: Write sort 'largest', without the =.
		chart     | chart { / sort: 'largest' / }                              | 2: Write sort 'largest', without the colon.
		chart     | chart { / type: 'bar', topN: 5 / }                         | 2: Write type 'bar', without the colon.
		chart     | chart { / sort largest / }                                 | 2: Put largest in quotes: sort 'largest'.
		chart     | chart { / others / }                                       | 2: others takes true or false: nothing stands after it.
		chart     | chart { / type 'bar', / topN 5 / }                         | 2: type takes one value, with no comma after it.
		chart     | chart { / sort 'largest' topN 10 / }                       | 2: topN stands on a line of its own.
		chart     | chart { / options.plugins.legend.display false / }         | 2: Write it as blocks: options { plugins { legend { display false } } }.
		chart     | chart { / goal -5 / }                                      | 2: A number below zero stands in brackets: goal(-5).
		tabulator | tabulator { / hiddenColumns(['orders']) / }                | 2: hiddenColumns takes the names of columns, not a list: the names follow each other, as hiddenColumns 'a', 'b'.
		# code that cannot be read
		chart     | chart { / type 'bar' / data { / labelField 'country' / }   | 1: The { of this line is never closed: a } is missing.
		tabulator | tabulator { / height '400px / }                            | 2: The text that begins here has no end: a ' is missing.
		pivot     | pivotTable { / rows 'country' / } / }                      | 4: There is one } too many: nothing is open here.
		slicer    | slicer { / field 'country') / }                            | 2: The { of line 1 is still open: a } is missing before this ).
		# not in its block
		chart     | type 'bar'                                                 | 1: type stands inside chart { }.
		pivot     | aggregation 'sum'                                          | 1: aggregation stands inside pivotTable { }.
		tabulator | chart { type 'bar' }                                       | 1: The code begins with tabulator { , not with chart.
		slicer    | // nothing yet                                             | 1: The code begins with slicer { and ends with }.
		chart     | chart { type 'bar' } / chart { type 'pie' }                | 2: There is one chart { } in the code of a widget: this is one more.
		# what only a run can tell
		chart     | chart { / topN Integer.parseInt('x') / }                   | 2: For input string: "x"
		chart     | chart { / sort order.of('x') / }                           | 2: There is no order here: nothing in this code makes it.
		slicer    | slicer { / sort 'x' + 'y' / }                              | 2: sort is one of 'asc', 'desc', 'count_desc', 'none', not 'xy'.
		""")
	void aMistakeIsNamed(String type, String code, String wanted) {
		List<String> said = said(type, code);
		assertFalse(said.isEmpty(), "nothing is said of " + code);
		assertEquals(wanted, said.get(0));
	}

	@Test
	@DisplayName("every mistake is named, in the order of the lines")
	void allOfThem() {
		assertEquals(List.of(2, 3, 5), WidgetCode.read("chart", "chart {\n  type 'baar'\n  sort 'x'\n  topN 5\n  others 'y'\n}", COLUMNS)
				.problems().stream().map(problem -> problem.line()).toList());
	}

	@ParameterizedTest(name = "{0}: {1}")
	@DisplayName("nothing is said of code that is right")
	@CsvSource(delimiter = '|', quoteCharacter = '`', textBlock = """
		chart     | chart { }
		chart     | chart('sales') { type 'bar' }
		chart     | chart / { / type 'bar' / }
		chart     | def money = 'EUR' / chart { currency money; stacked true; stacked 'percent'; total 'All'; goal(-5) }
		chart     | chart { if (true) { type 'line' } else { type 'bar' } }
		chart     | chart { data { labelField 'country'; datasets { ['revenue', 'orders'].each { c -> dataset { field c } } } } }
		chart     | chart { data { labelField 'country'; datasets { dataset { field 'revenue'; yAxisID 'y2'; borderDash 6, 4; pointRadius 0; fill false } } } }
		chart     | chart { options { scales { y { min(-10); max 10; ticks { stepSize 5 } }; y2 { position 'right'; grid { drawOnChartArea false } } } } }
		chart     | chart { options([scales: [y: [min: 0, max: 5]], cutout: '70%', animation: false]) }
		chart     | chart { columnFormats { order_ts { dateUnit 'day-of-week' }; country([suffix: '!']) } }
		tabulator | tabulator { height 400; totals true; hiddenColumns 'orders'; options { layout 'fitColumns'; initialSort([[column: 'revenue', dir: 'desc']]) } }
		tabulator | tabulator { columns { column { field 'country'; label 'Country'; headerFilter 'list'; width 120 }; column { field 'revenue'; format 'currency'; total 'avg'; highlight([kind: 'above', value: 5]) } } }
		tabulator | tabulator { columns { column { label 'Where'; columns([[field: 'country']]) } } }
		pivot     | pivotTable { rows 'country', 'year'; values 'revenue'; exclude { country 'Peru', 'Chile' }; options { derivedAttributes { year 'record.order_ts' } } }
		slicer    | slicer('country')
		slicer    | slicer { field 'country'; defaultValue 'Peru', 'Chile'; showSearch false }
		slicer    | slicer { field 'country'; defaultValue(['Peru']) }
		""")
	void nothingIsSaidOfWhatIsRight(String type, String code) {
		assertEquals(List.of(), said(type, code));
	}

	@ParameterizedTest(name = "{0}: {1}")
	@DisplayName("what the panel of the Canvas leaves out has its place in the code")
	@CsvSource(delimiter = '|', quoteCharacter = '`', textBlock = """
		chart     | chart { topN 5; others false; sort 'smallest'; goal 50000; total 'Gross profit'; clicksFilter false }
		chart     | chart { data { labelField 'country'; seriesField 'order_ts'; datasets { dataset { field 'revenue'; backgroundColor '#c00', '#0a0'; pointRadius 4; pointStyle 'rect'; tension 0.4; borderWidth 3 } } } }
		chart     | chart { options { plugins { legend { position 'bottom' }; title { display true; text 'Sales' } }; scales { x { ticks { maxRotation 90 } }; y { grid { display false } }; y1 { min 0 } } } }
		chart     | chart { type 'doughnut'; options { cutout '70%'; rotation 90 } }
		chart     | chart { type 'boxplot'; options { coef 0 }; data { datasets { dataset { data([[1, 2, 3, 4, 5]]) } } } }
		tabulator | tabulator { options { initialSort([[column: 'revenue', dir: 'desc']]); layout 'fitData'; movableColumns false; paginationSize 20; rowHeader([formatter: 'rownum']) } }
		tabulator | tabulator { options { autoColumnsDefinitions([[field: 'revenue', frozen: true, hozAlign: 'center', total: 'avg', formatter: 'progress', formatterParams: [min: 0, max: 9]]]) } }
		tabulator | tabulator { columns { column { field 'revenue'; frozen true; hozAlign 'center'; total 'avg'; formatter 'progress'; formatterParams([min: 0, max: 9]) } } }
		pivot     | pivotTable { rows 'country'; values 'revenue'; aggregation 'average'; type 'heatmap' }
		slicer    | slicer { field 'country'; height 200; showSearch true }
		""")
	void whatThePanelLeavesOut(String type, String code) {
		assertEquals(List.of(), said(type, code));
	}

	@Test
	@DisplayName("a report has a block for each widget, and its columns are not known here")
	void theCodeOfAReport() {
		assertEquals(List.of(), WidgetCode.read("chart", "chart('a') { data { labelField 'x' } }\nchart('b') { type 'pie' }", null).problems());
	}

	@Test
	@DisplayName("a block with a name is the widget's code too")
	void aBlockWithAName() {
		assertEquals(Map.of("type", "pie"), WidgetCode.read("chart", "chart('sales') { type 'pie' }", COLUMNS).options());
		assertNull(WidgetCode.read("chart", "chart {", COLUMNS).options());
	}

	@Test
	@DisplayName("a column that is gone is no mistake of the page where it changes nothing")
	void onThePage() {
		String table = "tabulator('t') {\n  hiddenColumns 'gone'\n  columnOrder 'gone'\n}";
		assertEquals(2, WidgetCode.problemsIn("tabulator", table, COLUMNS).size());
		assertEquals(List.of(), WidgetCode.problemsToPublish("tabulator", table, COLUMNS));
		assertEquals(List.of(), WidgetCode.problemsToPublish("pivot", "pivotTable('p') {\n  rows 'country'\n  columnTitles {\n    gone 'Gone'\n  }\n}", COLUMNS));
		assertEquals(1, WidgetCode.problemsToPublish("pivot", "pivotTable('p') {\n  rows 'gone'\n}", COLUMNS).size());
	}

	@Test
	@DisplayName("a block is read as its words, also under a word this language does not have")
	void aBlockIsReadAsItsWords() {
		assertEquals(Map.of("options", Map.of("legend", Map.of("display", true, "labels", Map.of("padding", 4)))),
				WidgetCode.read("chart", "chart { legend { display true; labels { padding 4 } } }", COLUMNS).options());
		assertEquals(Map.of("data", Map.of("datasets", List.of(Map.of("field", "revenue", "datalabels", Map.of("display", true))))),
				WidgetCode.read("chart", "chart { data { datasets { dataset { field 'revenue'; datalabels { display true } } } } }", COLUMNS).options());
		assertEquals(Map.of("columns", List.of(Map.of("field", "revenue", "formatterParams", Map.of("min", 0, "max", 9)))),
				WidgetCode.read("tabulator", "tabulator { columns { column { field 'revenue'; formatterParams { min 0; max 9 } } } }", COLUMNS).options());
	}

	@Test
	@DisplayName("a number below zero is written so that it reads back")
	void numbersBelowZero() {
		Map<String, Object> options = Map.of("goal", -5, "options", Map.of("scales", Map.of("y", Map.of("min", -10.5, "max", 3)), "elements",
				Map.of("line", Map.of("borderDash", List.of(-1, 2)))));
		WidgetCode.Read read = WidgetCode.read("chart", BlockFormEmitter.emit("chart", options, BlockFormRules.CHART), COLUMNS);
		assertEquals(List.of(), read.problems());
		assertEquals(-5, read.options().get("goal"));
		assertEquals(-10.5, ((Number) at(read.options(), "options", "scales", "y", "min")).doubleValue());
		assertEquals(List.of(-1, 2), at(read.options(), "options", "elements", "line", "borderDash"));
	}

	private static Object at(Object from, String... way) {
		for (String step : way)
			from = ((Map<?, ?>) from).get(step);
		return from;
	}

	@Test
	@DisplayName("nothing is said of the code DataPallas ships")
	void whatShips() throws IOException {
		Map<String, String> types = Map.of("-chart-config.groovy", "chart", "-tabulator-config.groovy", "tabulator", "-pivot-config.groovy", "pivot",
				"-slicer-config.groovy", "slicer");
		List<String> said = new ArrayList<>();
		int files = 0;
		try (Stream<Path> all = Files.walk(Paths.get("../../asbl/src/main/external-resources/db-template/config/samples"))) {
			for (Path file : all.toList())
				for (Map.Entry<String, String> type : types.entrySet())
					if (file.toString().endsWith(type.getKey())) {
						files++;
						WidgetCode.problemsIn(type.getValue(), Files.readString(file), null).forEach(problem -> said.add(file.getFileName() + " " + problem));
					}
		}
		assertFalse(files < 50, files + " files");
		assertEquals(List.of(), said);
	}
}
