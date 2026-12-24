package com.flowkraft.reporting.dsl.common;

import java.util.List;

import org.springframework.lang.Nullable;

/**
 * The body of {@code POST /api/dsl/{type}/parse}: the DSL text, and for {@code reportparameters} the connection
 * whose {@code options: 'SELECT ...'} lists are resolved, for a widget the columns of its data.
 *
 * @param dslCode      the DSL text; absent reads as empty
 * @param connectionId the connection the parameters' SQL options run on; absent: they are not resolved
 * @param columns      the names of the columns the one widget of this code has: another name is answered as a problem; absent: the
 *                     code of a report, whose data is not known here
 */
public record DslParseRequest(@Nullable String dslCode, @Nullable String connectionId, @Nullable List<String> columns) {

	/** The DSL text, empty when absent. */
	public String text() {
		return dslCode == null ? "" : dslCode;
	}
}
