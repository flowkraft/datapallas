package com.flowkraft.reporting.dsl.common;

import java.util.Map;

import org.springframework.lang.Nullable;

/**
 * The body of {@code POST /api/dsl/{type}/serialize}: the options to write as DSL text, keyed by the DSL's own
 * keywords (what {@code parse} answers).
 *
 * @param options the options; required
 */
public record DslSerializeRequest(@Nullable Map<String, Object> options) {
}
