package com.sourcekraft.documentburster.common.reportparameters;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * The SQL a data script's {@code query(sql)} takes: {@code :name} where a value goes.
 *
 * <ul>
 * <li>Every value reaches the database as a {@code ?}, never as text in the SQL.</li>
 * <li>A list goes one {@code ?} per item: {@code AND region IN (:regions)}.</li>
 * <li>A line naming a filter with no value - nothing, or {@code *} for a list - is off, by the rule
 * the canvas asks the database with ({@link SqlParameterLines}): a whole condition becomes
 * {@code AND 1=1}, a {@code LIMIT :n} line is left out, and any other line with an empty filter on it
 * is refused in words.</li>
 * <li>A built-in ({@code :dp_user_email}) is never off: empty, it matches no row.</li>
 * </ul>
 *
 * <p>A {@code :} inside a quoted text, a quoted name or a comment is not a parameter, nor is the
 * cast {@code ::date}, nor one written right after a letter or a digit ({@code arr[1:n]}).
 */
public final class NamedParameterSql {

	private NamedParameterSql() {
	}

	/**
	 * The SQL to run, with a {@code ?} for each value, and the values in order. The SQL is blank
	 * when every line was a filter that is off: there is nothing to ask.
	 */
	public static final class Bound {

		private final String sql;
		private final List<Object> values;

		public Bound(String sql, List<Object> values) {
			this.sql = sql;
			this.values = values;
		}

		public String sql() {
			return sql;
		}

		public List<Object> values() {
			return values;
		}
	}

	/** The names this SQL takes a value for, each once, in the order they first appear. */
	public static List<String> names(String sql) {
		Set<String> names = new LinkedHashSet<>();
		scan(sql, names, null);
		return new ArrayList<>(names);
	}

	/**
	 * The SQL ready to run.
	 *
	 * @param sql    the SQL with {@code :name} where a value goes
	 * @param values each name's value: a typed value, a text, or a list; null or missing is no value
	 * @param types  the declared type of a name whose value may come as text (see
	 *               {@link ParameterTypes#typed}); a list item with no type is sent as a whole number,
	 *               a decimal or text, whichever it reads as
	 * @throws SqlParameterLines.FilterLineException when a filter with no value is on a line that
	 *                                               cannot be switched off
	 */
	public static Bound bind(String sql, Map<String, ?> values, Map<String, String> types) {

		List<String> names = names(sql);
		if (names.isEmpty())
			return new Bound(sql, new ArrayList<>());

		StringBuilder placeholders = new StringBuilder();
		scan(sql, null, placeholders);

		List<String> kept = new ArrayList<>();
		List<Object> bound = new ArrayList<>();
		for (SqlParameterLines.Line line : SqlParameterLines.split(placeholders.toString(), names)) {
			boolean builtin = SqlParameterLines.usesBuiltin(line.used());
			List<String> empty = new ArrayList<>();
			if (!builtin) {
				for (String name : line.params()) {
					if (isEmpty(values.get(name)) && !empty.contains(name))
						empty.add(name);
				}
				String list = line.inListParam();
				if (list != null && items(list, values.get(list), types.get(list)).isEmpty() && !empty.contains(list))
					empty.add(list);
			}
			if (!empty.isEmpty()) {
				SqlParameterLines.Off off = SqlParameterLines.offForm(line.text());
				if (off == null)
					throw new SqlParameterLines.FilterLineException(empty, asWritten(line.text()));
				if (off.text() != null)
					kept.add(off.text());
				continue;
			}
			for (String name : line.params())
				bound.add(scalar(name, values.get(name), types.get(name)));
			if (line.inListParam() == null) {
				kept.add(line.jdbcText());
				continue;
			}
			List<Object> items = items(line.inListParam(), values.get(line.inListParam()), types.get(line.inListParam()));
			// Only a built-in gets here with no items: one empty item, which matches no row.
			if (items.isEmpty())
				items.add("");
			kept.add(line.jdbcText() + " (" + String.join(", ", Collections.nCopies(items.size(), "?")) + ")");
			bound.addAll(items);
		}
		boolean anyAsked = kept.stream().anyMatch(text -> !text.isBlank());
		return new Bound(anyAsked ? String.join("\n", kept) : "", bound);
	}

	/** No value: nothing, an empty text or an empty list. Whitespace is a value. */
	private static boolean isEmpty(Object value) {
		if (value instanceof Collection<?>)
			return ((Collection<?>) value).isEmpty();
		return SqlParameterLines.notApplied(value);
	}

	/** One value as it is bound: a text through its declared type, anything else as it is. */
	private static Object scalar(String name, Object value, String type) {
		if (value instanceof Collection<?>) {
			Collection<?> list = (Collection<?>) value;
			if (list.size() != 1)
				throw new IllegalArgumentException("The parameter '" + name + "' has " + list.size()
						+ " values, and the line names it as one; a list is written as `IN (:" + name + ")`.");
			value = list.iterator().next();
		}
		return value instanceof CharSequence ? ParameterTypes.typed(name, type, value.toString()) : value;
	}

	/**
	 * The items of a list: a list's own, or a text's comma-separated ones. None for {@code *}
	 * (every value: the filter is off), except for a built-in, where {@code *} is a value like any
	 * other.
	 */
	private static List<Object> items(String name, Object value, String type) {
		List<Object> items = new ArrayList<>();
		if (value == null)
			return items;
		boolean builtin = BuiltinVariables.isBuiltinName(name);
		Collection<?> written = value instanceof Collection<?> ? (Collection<?>) value
				: value instanceof CharSequence ? Arrays.asList(value.toString().split(",")) : Collections.singletonList(value);
		for (Object item : written) {
			if (item == null)
				continue;
			if (!(item instanceof CharSequence)) {
				items.add(item);
				continue;
			}
			String text = item.toString().trim();
			if (text.isEmpty())
				continue;
			items.add(type != null && !type.isBlank() ? ParameterTypes.typed(name, type, text) : numberOrText(text));
		}
		if (!builtin && items.size() == 1 && "*".equals(items.get(0)))
			items.clear();
		return items;
	}

	/** A list item with no declared type: a whole number, a decimal or text, whichever it reads as. */
	private static Object numberOrText(String item) {
		try {
			return Long.parseLong(item);
		} catch (NumberFormatException notWhole) {
			try {
				return Double.parseDouble(item);
			} catch (NumberFormatException notANumber) {
				return item;
			}
		}
	}

	/** A line of the placeholder form back as the author wrote it, for a message. */
	private static String asWritten(String line) {
		return line.replaceAll("\\$\\{([A-Za-z_][A-Za-z0-9_]*)\\}", ":$1");
	}

	/**
	 * Reads the SQL once: each {@code :name} outside quotes and comments goes into {@code names},
	 * and the SQL with each of them as {@code ${name}} (the form {@link SqlParameterLines} reads) into
	 * {@code out}. Either may be null.
	 */
	private static void scan(String sql, Set<String> names, StringBuilder out) {
		if (sql == null)
			return;
		int i = 0;
		int n = sql.length();
		while (i < n) {
			char c = sql.charAt(i);
			int end = i + 1;
			if (c == '\'' || c == '"') {
				end = sql.indexOf(c, i + 1);
				end = end < 0 ? n : end + 1;
			} else if (c == '-' && i + 1 < n && sql.charAt(i + 1) == '-') {
				end = sql.indexOf('\n', i);
				end = end < 0 ? n : end;
			} else if (c == '/' && i + 1 < n && sql.charAt(i + 1) == '*') {
				end = sql.indexOf("*/", i + 2);
				end = end < 0 ? n : end + 2;
			} else if (c == ':' && i + 1 < n && sql.charAt(i + 1) == ':') {
				end = i + 2;
			} else if (c == ':' && i + 1 < n && startsName(sql.charAt(i + 1))
					&& (i == 0 || !followsName(sql.charAt(i - 1)))) {
				end = i + 2;
				while (end < n && partOfName(sql.charAt(end)))
					end++;
				String name = sql.substring(i + 1, end);
				if (names != null)
					names.add(name);
				if (out != null)
					out.append("${").append(name).append('}');
				i = end;
				continue;
			}
			if (out != null)
				out.append(sql, i, end);
			i = end;
		}
	}

	private static boolean startsName(char c) {
		return Character.isLetter(c) || c == '_';
	}

	private static boolean partOfName(char c) {
		return Character.isLetterOrDigit(c) || c == '_';
	}

	/** A {@code :} right after one of these is not a parameter: {@code arr[1:n]}, {@code arr[:n]}. */
	private static boolean followsName(char c) {
		return partOfName(c) || c == '[' || c == ']';
	}
}
