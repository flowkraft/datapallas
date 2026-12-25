package com.flowkraft.reporting.dsl.common;

import groovy.lang.Closure;

/**
 * The words of {@code reportParameters { }}, the filters of a dashboard as code, for {@link DslCheck}. The class its code runs on,
 * {@code ReportParametersScript}, is in {@code bkend/common}, which does not know {@link Takes}: a test holds the two together.
 */
interface ReportParametersWords {

	@Takes(block = Parameters.class)
	void reportParameters(Closure<?> body);

	interface Parameters {
		@Takes("'loop-multiple-rows'")
		void type(String word);

		@Takes(block = Parameter.class, instead = { "options: choices '…'", "title: label '…'" })
		void parameter(String name, Closure<?> body);
	}

	interface Parameter {
		@Takes("'string' 'integer' 'decimal' 'boolean' 'date' 'datetime'")
		void type(String word);

		void label(String text);

		void description(String text);

		void defaultValue(Object value);

		void required(boolean on);

		void min(Object value);

		void max(Object value);

		@Takes("1..")
		void maxLength(int length);

		void pattern(String regex);

		/** The controls the filter bar draws: {@code parameter-controls.ts} of the web components. */
		@Takes("'text' 'date' 'datetime' 'select' 'multiselect' 'radio' 'checkbox' 'dateRange'")
		void control(String word);

		void format(String pattern);

		void searchable(boolean on);

		void choices(String sql);

		@Takes(block = Choices.class)
		void choices(Closure<?> body);
	}

	interface Choices {
		void choice(Object... valueAndLabel);
	}
}
