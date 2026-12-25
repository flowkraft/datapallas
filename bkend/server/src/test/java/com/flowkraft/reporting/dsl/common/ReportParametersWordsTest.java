package com.flowkraft.reporting.dsl.common;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import com.sourcekraft.documentburster.common.reportparameters.ReportParametersScript;

/** What the code view of the filters says of each mistake: the line, and what can stand there. It says nothing of code that is right. */
class ReportParametersWordsTest {

	/** A line for each {@code /}; what is said, as {@code line: message}. */
	private static List<String> said(String code) {
		return DslCheck.problemsIn(ReportParametersWords.class, code.replace(" / ", "\n"), null).stream().map(p -> p.line() + ": " + p.message()).toList();
	}

	@ParameterizedTest(name = "{0}")
	@DisplayName("a mistake is named with its line and what can stand there")
	@CsvSource(delimiter = '|', quoteCharacter = '`', textBlock = """
		reportParameters { / param('country') { label 'x' } / }                 | 2: param is not a word of reportParameters { }. Did you mean parameter?
		reportParameters { / parameter('x') { / lable 'x' / } / }               | 3: lable is not a word of parameter { }. Did you mean label?
		reportParameters { / parameter('x') { / options 'SELECT 1' / } / }      | 3: options is not a word of parameter { }: write choices '…'.
		reportParameters { / parameter('x') { / type 'Strin' / } / }            | 3: type does not take 'Strin'. Did you mean 'string'?
		reportParameters { / parameter('x') { / control 'dropdown' / } / }      | 3: control takes 'text', 'date', 'datetime', 'select', 'multiselect', 'radio', 'checkbox' or 'dateRange', not 'dropdown'.
		reportParameters { / parameter('x') { / required 'yes' / } / }          | 3: required takes true or false, not 'yes'.
		reportParameters { / parameter('x') { / choices 5 / } / }               | 3: Put 5 in quotes: choices '5'.
		reportParameters { / parameter('x') { choices { / chioce 'a', 'A' / } } / } | 3: chioce is not a word of choices { }. Did you mean choice?
		reportParameters { / parameter('a b') { label 'x' } / }                 | 2: 'a b' cannot be a name: it has letters, digits and _ only, and begins with a letter.
		reportParameters { / parameter('x') { } / parameter('X') { } / }        | 3: There is a parameter 'X' already: each has a name of its own.
		reportParameters { / parameter(x) { } / }                               | 2: Put x in quotes: parameter('x').
		reportParameters { / parameter { label 'x' } / }                        | 2: parameter takes a name and a block: parameter('country') { … }.
		reportParameters { / parameter 'x' / }                                  | 2: parameter takes a name and a block: parameter('country') { … }.
		reportParameters { / parameter('x') { label 'x' / }                     | 1: The { of this line is never closed: a } is missing.
		parameter('x') { label 'x' }                                            | 1: parameter stands inside reportParameters { }.
		""")
	void aMistakeIsNamed(String code, String wanted) {
		List<String> said = said(code);
		assertFalse(said.isEmpty(), "nothing is said of " + code);
		assertEquals(wanted, said.get(0));
	}

	@ParameterizedTest(name = "{0}")
	@DisplayName("nothing is said of code that is right")
	@CsvSource(delimiter = '|', quoteCharacter = '`', textBlock = """
		reportParameters { }
		reportParameters { type 'loop-multiple-rows' / parameter('invoice') { type 'integer'; required true; min 1; maxLength 12; pattern '[0-9]+' } }
		reportParameters { parameter('from') { type 'date'; control 'dateRange'; defaultValue '2026-01-01'; max to; format 'yyyy-MM-dd' }; parameter('to') { type 'date' } }
		reportParameters { parameter('tier') { control 'multiselect'; defaultValue(['gold']); searchable false; choices { choice 'gold', 'Gold'; choice 'silver' } } }
		def names = ['a', 'b'] / reportParameters { names.each { name -> parameter(name) { label name; choices "SELECT ${name} FROM t" } } }
		""")
	void nothingIsSaidOfWhatIsRight(String code) {
		assertEquals(List.of(), said(code));
	}

	@Test
	@DisplayName("the words are those of the class the code runs on")
	void theWordsOfTheScript() {
		Class<?> script = ReportParametersScript.class;
		assertEquals(wordsOf(script).stream().filter(word -> !word.equals("reportParameters")).collect(Collectors.toSet()), wordsOf(ReportParametersWords.Parameters.class));
		for (Class<?> inner : script.getDeclaredClasses()) {
			Class<?> words = inner.getSimpleName().startsWith("Parameter") ? ReportParametersWords.Parameter.class : ReportParametersWords.Choices.class;
			assertEquals(wordsOf(inner), wordsOf(words), inner.getSimpleName());
		}
	}

	private static Set<String> wordsOf(Class<?> type) {
		return Stream.of(type.getDeclaredMethods())
				.filter(m -> Modifier.isPublic(m.getModifiers()) && !m.isSynthetic() && m.getParameterCount() > 0 && !m.getName().equals("propertyMissing"))
				.map(Method::getName).collect(Collectors.toCollection(TreeSet::new));
	}
}
