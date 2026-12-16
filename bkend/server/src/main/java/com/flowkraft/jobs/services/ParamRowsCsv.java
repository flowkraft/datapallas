package com.flowkraft.jobs.services;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

import com.sourcekraft.documentburster.utils.Utils;

/**
 * The rows of values of a report whose parameters loop multiple rows, as the API takes them ({@code paramRows}: one
 * JSON object of parameter values per document, like {@code params}), written as the CSV the engine reads
 * ({@code generate --param-rows}): a header of the ids the rows name, in the order they first appear, then one line
 * per row, every cell quoted (RFC 4180). A value a row leaves out is empty.
 */
public final class ParamRowsCsv {

	private ParamRowsCsv() {
	}

	public static String of(List<Map<String, Object>> rows) {
		LinkedHashSet<String> ids = new LinkedHashSet<>();
		for (Map<String, Object> row : rows)
			if (row != null)
				ids.addAll(row.keySet());

		StringBuilder csv = new StringBuilder();
		line(csv, ids);
		for (Map<String, Object> row : rows) {
			List<String> cells = new ArrayList<>();
			for (String id : ids) {
				Object value = row == null ? null : row.get(id);
				cells.add(value == null ? "" : value.toString());
			}
			line(csv, cells);
		}
		return csv.toString();
	}

	/** A new file name under the installation's temp folder, for one run's rows; whoever writes it deletes it. */
	public static Path newTempFile() {
		return Path.of(Utils.resolvePathAgainstPortableDir("temp/param-rows-" + UUID.randomUUID() + ".csv"));
	}

	private static void line(StringBuilder csv, Collection<String> cells) {
		csv.append(cells.stream().map(cell -> "\"" + cell.replace("\"", "\"\"") + "\"").collect(Collectors.joining(",")))
				.append('\n');
	}
}
