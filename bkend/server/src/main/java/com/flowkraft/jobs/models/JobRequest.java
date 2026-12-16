package com.flowkraft.jobs.models;

import java.util.List;
import java.util.Map;

/**
 * The body of {@code POST /api/jobs}: a job of one {@code type} and the fields that type reads.
 * <ul>
 * <li>{@code burst}: {@code inputFile}, {@code reportId}? (the burst settings when absent)</li>
 * <li>{@code generate}: {@code reportId}, {@code input}? (a file or a value; the reportId when absent),
 * {@code params}? (the report's parameters, a {@code -p name=value} each), {@code paramRows}? (the values of a
 * report whose parameters loop multiple rows: one object of parameter values per document, each like {@code params})</li>
 * <li>{@code merge}: {@code files} (the files to merge, in order), {@code outputName}?, {@code burst}? (burst the
 * merged file), {@code reportId}? (the report a burst runs; the burst settings when absent)</li>
 * </ul>
 * burst and generate also take one of {@code testAll}, {@code testList} (tokens, comma separated) and
 * {@code testRandom} (how many random tokens): quality assurance runs.
 */
public record JobRequest(String type, String inputFile, String reportId, String input, Map<String, Object> params,
		List<Map<String, Object>> paramRows, List<String> files, String outputName, Boolean burst, Boolean testAll, String testList,
		Integer testRandom) {
}
