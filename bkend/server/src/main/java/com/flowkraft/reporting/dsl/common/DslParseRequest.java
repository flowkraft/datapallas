package com.flowkraft.reporting.dsl.common;

import org.springframework.lang.Nullable;

/**
 * The body of {@code POST /api/dsl/{type}/parse}: the DSL text, and for {@code reportparameters} the connection
 * whose {@code options: 'SELECT ...'} lists are resolved.
 *
 * @param dslCode      the DSL text; absent reads as empty
 * @param connectionId the connection the parameters' SQL options run on; absent: they are not resolved
 */
public record DslParseRequest(@Nullable String dslCode, @Nullable String connectionId) {

	/** The DSL text, empty when absent. */
	public String text() {
		return dslCode == null ? "" : dslCode;
	}
}
