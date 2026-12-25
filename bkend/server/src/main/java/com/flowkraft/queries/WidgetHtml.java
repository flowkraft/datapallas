package com.flowkraft.queries;

import java.io.IOException;
import java.io.StringReader;
import java.io.StringWriter;
import java.io.Writer;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TimeZone;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;

import freemarker.core.Environment;
import freemarker.core.HTMLOutputFormat;
import freemarker.core.InvalidReferenceException;
import freemarker.core.ParseException;
import freemarker.core.TemplateClassResolver;
import freemarker.core._CoreAPI;
import freemarker.template.Configuration;
import freemarker.template.SimpleHash;
import freemarker.template.SimpleObjectWrapper;
import freemarker.template.Template;
import freemarker.template.TemplateDateModel;
import freemarker.template.TemplateException;
import freemarker.template.TemplateModel;
import freemarker.template.TemplateModelException;
import freemarker.template.TemplateScalarModel;

/**
 * Fills the HTML a person wrote for a widget ("Your own HTML") with the widget's rows and the dashboard's filters. The one place
 * that does it, for the Canvas and for a published dashboard.
 *
 * <p>It is Freemarker, as in the report templates: {@code rows} is the data, {@code params} the filters, typed as a data script gets
 * them. Where a widget needs it to be kinder than a report template, it is:
 * <ul>
 * <li>an empty value shows nothing, also with a format behind it; a name that is not there is still said;</li>
 * <li>text of the data is text: HTML code in it is shown and never runs;</li>
 * <li>what stands in a {@code <script>} is JavaScript and stays as it is, {@code ${...}} included;</li>
 * <li>only {@code ${...}} counts: {@code #{...}} stands in style sheets by chance.</li>
 * </ul>
 *
 * <p>Both callers hand over the rows as the browser has them, so a value is written the same on the Canvas and published.
 *
 * <p>The HTML cannot reach the server: it makes no Java object, reads no file and no other template, and ends when its time is over.
 */
@Component
public class WidgetHtml {

	private static final Logger log = LoggerFactory.getLogger(WidgetHtml.class);

	/** A list of 10,000 rows takes a part of a second. */
	private static final int MOST_SECONDS = 10;

	/** What a browser still shows without a long wait. */
	private static final int MOST_CHARACTERS = 20_000_000;

	private static final Configuration SETTINGS = settings();

	/** The finished HTML, and the filters as a script in it gets them. The rows are not in it: who asked has them. */
	public record Filled(String renderedHtml, Map<String, Object> params) {
	}

	/** What is wrong with the HTML, for the person who wrote it: {@code Line 3: The rows have no column "custmer". ...} */
	public static final class Mistake extends RuntimeException {

		private static final long serialVersionUID = 1L;

		Mistake(Integer line, String says) {
			super(line == null || line < 1 ? says : "Line " + line + ": " + says);
		}
	}

	private final ObjectMapper json;

	private final int mostSeconds;

	@Autowired
	public WidgetHtml(ObjectMapper json) {
		this(json, MOST_SECONDS);
	}

	WidgetHtml(ObjectMapper json, int mostSeconds) {
		this.json = json;
		this.mostSeconds = mostSeconds;
	}

	/** @throws Mistake when the HTML does not work */
	public Filled fill(String html, List<? extends Map<String, ?>> rows, Map<String, ?> params) throws InterruptedException {
		List<Map<String, Object>> asked = json.convertValue(rows, new TypeReference<>() {
		});
		Map<String, Object> filters = json.convertValue(params, new TypeReference<>() {
		});
		FutureTask<String> filling = new FutureTask<>(() -> filled(html, asked, filters));
		Thread worker = new Thread(filling, "widget-html");
		worker.setDaemon(true);
		worker.start();
		try {
			return new Filled(filling.get(mostSeconds, TimeUnit.SECONDS), filters);
		} catch (TimeoutException e) {
			throw new Mistake(null, "It was not ready after " + mostSeconds + " seconds. Is there a <#list> without an end?");
		} catch (ExecutionException e) {
			throw asMistake(e.getCause());
		} finally {
			end(worker);
		}
	}

	/**
	 * Freemarker looks for the interruption between two of its tags. One expression can go on for hours without a tag, over a list
	 * without an end or a search pattern that tries everything: then the thread is ended. It holds nothing that others wait for.
	 */
	@SuppressWarnings({ "deprecation", "removal" })
	private static void end(Thread worker) throws InterruptedException {
		if (!worker.isAlive())
			return;
		worker.interrupt();
		worker.join(1000);
		if (!worker.isAlive())
			return;
		try {
			worker.stop();
		} catch (UnsupportedOperationException laterJava) {
			log.warn("The HTML of a widget goes on without an end and cannot be stopped");
		}
	}

	private static RuntimeException asMistake(Throwable problem) {
		if (problem instanceof Mistake mistake)
			return mistake;
		if (problem instanceof StackOverflowError)
			return new Mistake(null, "A macro calls itself without an end.");
		if (problem instanceof OutOfMemoryError)
			return new Mistake(null, "It gets too long.");
		return problem instanceof RuntimeException other ? other : new IllegalStateException(problem);
	}

	// ── Freemarker ─────────────────────────────────────────────────────────────

	private static Configuration settings() {
		Configuration settings = new Configuration(Configuration.VERSION_2_3_30);
		settings.setOutputFormat(HTMLOutputFormat.INSTANCE);
		settings.setInterpolationSyntax(Configuration.DOLLAR_INTERPOLATION_SYNTAX);
		settings.setTagSyntax(Configuration.ANGLE_BRACKET_TAG_SYNTAX);
		// Rows and filters are made of plain values, and nothing else gets in.
		settings.setObjectWrapper(new SimpleObjectWrapper(Configuration.VERSION_2_3_30));
		settings.setNewBuiltinClassResolver(TemplateClassResolver.ALLOWS_NOTHING_RESOLVER);
		settings.setTemplateLoader(null);
		settings.setLogTemplateExceptions(false);
		settings.setAttemptExceptionReporter((problem, environment) -> {
		});
		// The way the report templates write a value nobody gave a format, and a date that a script and a comparison understand.
		settings.setLocale(Locale.US);
		settings.setNumberFormat("0.######");
		settings.setBooleanFormat("c");
		settings.setTimeZone(TimeZone.getTimeZone("UTC"));
		settings.setDateFormat("yyyy-MM-dd");
		settings.setDateTimeFormat("yyyy-MM-dd HH:mm:ss");
		return settings;
	}

	private static String filled(String html, List<Map<String, Object>> rows, Map<String, Object> params) throws IOException {
		Names names = new Names(html);
		Map<String, Object> given = Map.of("rows", names.rows(rows), "params", names.params(params));
		Page page = new Page();
		try {
			Template template = new Template("html", new StringReader(withScriptsAsTheyAre(html)), SETTINGS);
			_CoreAPI.addThreadInterruptedChecks(template);
			Environment environment = template.createProcessingEnvironment(given, page);
			environment.setTemplateExceptionHandler(names::handle);
			environment.process();
		} catch (ParseException e) {
			throw new Mistake(e.getLineNumber(), shortened(e.getEditorMessage()));
		} catch (TemplateException e) {
			throw new Mistake(e.getLineNumber(), names.wordsOf(e));
		}
		return page.toString();
	}

	/** What is written, up to the length a browser can bear. */
	private static final class Page extends StringWriter {

		@Override
		public void write(char[] text, int from, int length) {
			super.write(text, from, length);
			held();
		}

		@Override
		public void write(String text) {
			super.write(text);
			held();
		}

		@Override
		public void write(String text, int from, int length) {
			super.write(text, from, length);
			held();
		}

		private void held() {
			if (getBuffer().length() > MOST_CHARACTERS)
				throw new Mistake(null, "It gets too long. Show fewer rows.");
		}
	}

	private static final Pattern SCRIPT = Pattern.compile("(<script\\b[^>]*>)(.*?)(?=</script|\\z)", Pattern.CASE_INSENSITIVE | Pattern.DOTALL);
	private static final String END = "</#noparse>";

	/** Freemarker leaves a script alone. No line is added, so the lines of a mistake are those of the person. */
	private static String withScriptsAsTheyAre(String html) {
		return SCRIPT.matcher(html).replaceAll(script -> Matcher.quoteReplacement(
				script.group(1) + "<#noparse>" + script.group(2).replace(END, END + "${r\"" + END + "\"?no_esc}<#noparse>") + END));
	}

	/** Freemarker's own words, without its lists of all that would be right, its hints and the names of its classes. */
	private static String shortened(String says) {
		return says.strip().replaceFirst("(?s)\\. Help \\(latest version\\).*", ".")
				.replaceFirst("(?s)^Encountered (.+?), but was expecting.*", "$1 does not belong here.")
				.replaceFirst("(?s)\\R.*", "").replaceAll(" \\([^()]*(?:wrapped into|wrapper:)[^()]*\\)", "").replaceFirst(":$", ".");
	}

	// ── The names a person can write, and what stands behind them ──────────────

	/** The names that were looked up last: which of them are there and empty, and which are not there at all. */
	private static final class Names {

		private final String html;

		private final Map<String, Named> missed = new LinkedHashMap<>();

		private String last;

		private final Set<String> columns = new LinkedHashSet<>();

		private Set<String> filters = Set.of();

		Names(String html) {
			this.html = html;
		}

		List<Named> rows(List<Map<String, Object>> rows) {
			rows.forEach(row -> columns.addAll(row.keySet()));
			Set<String> ofDates = new LinkedHashSet<>();
			for (String column : columns)
				if (Moment.isIn(column, rows.stream().map(row -> row.get(column)).toList()))
					ofDates.add(column);
			List<Named> all = new ArrayList<>(rows.size());
			for (Map<String, Object> row : rows)
				all.add(new Named(row, ofDates, "column", this));
			return all;
		}

		Named params(Map<String, Object> params) {
			filters = params.keySet();
			Set<String> ofDates = new LinkedHashSet<>();
			params.forEach((name, value) -> {
				if (Moment.isIn(name, value instanceof Collection<?> several ? several : value == null ? List.of() : List.of(value)))
					ofDates.add(name);
			});
			return new Named(params, ofDates, "filter", this);
		}

		void miss(String name, Named where) {
			missed.put(name, where);
			last = name;
		}

		/** An empty value shows nothing, and neither does a number divided by zero, as in a calculated column. A name that is not there is
		 *  a mistake, and so is what cannot go on without the value. */
		void handle(TemplateException problem, Environment environment, Writer out) throws TemplateException {
			boolean isEmpty = problem instanceof InvalidReferenceException ? isEmpty(problem, environment) : problem.getCause() instanceof ArithmeticException;
			if (!(isEmpty && isOnlyShown(problem)))
				throw problem;
		}

		/** True for {@code ${r.total}} and {@code ${r.total?string["0.00"]}}. A text put together of several values would lose the others,
		 *  and a tag has to know what to do. */
		private static boolean isOnlyShown(TemplateException problem) {
			for (StackTraceElement step : problem.getStackTrace()) {
				String at = step.getClassName().replace("freemarker.core.", "");
				if (at.equals("AddConcatExpression") || at.equals("StringLiteral"))
					return false;
				if (at.equals("DollarVariable") && step.getMethodName().equals("accept"))
					return true;
			}
			return false;
		}

		private boolean isEmpty(TemplateException problem, Environment environment) {
			String name = nameIn(problem);
			if (missed.containsKey(name))
				return missed.get(name).containsKey(name);
			// A loop over values: <#list r?values as value>, and <#list r as name, value>, whose second name Freemarker does not list.
			try {
				return environment.getKnownVariableNames().contains(name)
						|| Pattern.compile("\\bas\\s+[^\\s,>]+\\s*,\\s*" + Pattern.quote(name) + "\\b").matcher(html).find();
			} catch (TemplateModelException e) {
				return false;
			}
		}

		private static final Pattern LAST_NAME = Pattern.compile("(?:.*\\.)?([^.\\[\\]()?!\\s]+)", Pattern.DOTALL);

		/** {@code total} of {@code r.total}; for {@code r[name]} what was looked up last. */
		private String nameIn(TemplateException problem) {
			String blamed = String.valueOf(problem.getBlamedExpressionString());
			Matcher name = LAST_NAME.matcher(blamed);
			return name.matches() ? name.group(1).replace("\\", "") : last != null ? last : blamed;
		}

		String wordsOf(TemplateException problem) {
			String blamed = problem.getBlamedExpressionString();
			if (problem instanceof InvalidReferenceException) {
				String name = nameIn(problem);
				Named where = missed.get(name);
				if (where != null && where.containsKey(name))
					return "\"" + name + "\" can be empty. Say what stands there then: (" + blamed + "!\"\") for a text, (" + blamed + "!0) for a number.";
				if (where != null)
					return where.hasNo(name);
				if (filters.contains(blamed))
					return "\"" + blamed + "\" is a filter. Write params." + blamed + ".";
				if (columns.contains(blamed))
					return "\"" + blamed + "\" is a column of the rows. Write <#list rows as r> ${r." + blamed + "} </#list>.";
				return "There is no \"" + blamed + "\". The data is rows, and a filter is params.name.";
			}
			String says = shortened(problem.getMessageWithoutStackTop());
			if ("rows".equals(blamed))
				return "rows is a list. Go through it: <#list rows as r> ... </#list>";
			if (blamed != null && says.contains("evaluated to a sequence"))
				return blamed + " is a list. Write ${" + blamed + "?join(\", \")}.";
			if (blamed != null && says.startsWith("For \"${...}\"") && says.contains("evaluated to an extended_hash"))
				return blamed + " is a whole row. Show one of its columns: ${" + blamed + "." + columns.stream().findFirst().orElse("name") + "}.";
			if (blamed != null && blamed.endsWith("?string") && says.contains("evaluated to a string"))
				return blamed.replace("?string", "") + " is a text, so it takes no format of a number or a date.";
			if (says.startsWith("Template inclusion failed") || says.startsWith("Template importing failed"))
				return "<#include> and <#import> do not work here.";
			if (says.startsWith("Instantiating "))
				return "?new does not work here.";
			if (says.startsWith("Can't use ?api"))
				return "?api does not work here.";
			return blamed == null ? says : says.replace("this has evaluated to", blamed + " is");
		}
	}

	/** A row, or the filters. */
	private static final class Named extends SimpleHash {

		private static final long serialVersionUID = 1L;

		private static final int MOST_NAMES = 15;

		private final transient Names names;

		private final String what;

		private final List<String> all;

		Named(Map<String, Object> values, Set<String> ofDates, String what, Names names) {
			super(withDates(values, ofDates), SETTINGS.getObjectWrapper());
			this.names = names;
			this.what = what;
			this.all = List.copyOf(values.keySet());
		}

		private static Map<String, Object> withDates(Map<String, Object> values, Set<String> ofDates) {
			if (ofDates.isEmpty())
				return values;
			Map<String, Object> with = new LinkedHashMap<>(values);
			for (String name : ofDates)
				with.computeIfPresent(name, (n, value) -> value instanceof Collection<?> several ? several.stream().map(Moment::of).toList() : Moment.of(value));
			return with;
		}

		@Override
		public TemplateModel get(String name) throws TemplateModelException {
			TemplateModel value = super.get(name);
			if (value == null)
				names.miss(name, this);
			return value;
		}

		String hasNo(String name) {
			String there = String.join(", ", all.subList(0, Math.min(MOST_NAMES, all.size()))) + (all.size() > MOST_NAMES ? ", ..." : "");
			boolean isColumn = what.equals("column");
			return (isColumn ? "The rows have" : "The dashboard has") + " no " + what + " \"" + name + "\"."
					+ (there.isEmpty() ? "" : (isColumn ? " They have: " : " It has: ") + there + ".");
		}
	}

	/**
	 * A day or a moment of the data: a date for {@code ?string["d MMM yyyy"]}, and a text for a comparison with one. What is one is told
	 * as the other widgets tell it ({@code cell-format.ts}): by the way it is written, or by the name of a column of large numbers, since
	 * some databases keep a date as the milliseconds since 1970. The clock is the one of the data, wherever the reader is.
	 */
	private record Moment(Date at, boolean isDay) implements TemplateDateModel, TemplateScalarModel {

		private static final Pattern WRITTEN = Pattern.compile("(\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01]))(?:[T ](\\d{2}:\\d{2})(:\\d{2})?.*)?");
		private static final Pattern NAMES_ONE = Pattern.compile("(?i).*(date|time|stamp)|(.*[^a-z0-9])?(datetime|timestamp|date|ts|at|on)([^a-z0-9].*)?");

		static boolean isIn(String name, Collection<?> values) {
			List<?> held = values.stream().filter(value -> !isEmpty(value)).toList();
			if (held.isEmpty() || held.stream().anyMatch(value -> millisIn(value) == null))
				return false;
			return held.stream().allMatch(String.class::isInstance) || NAMES_ONE.matcher(name.replaceAll("([a-z0-9])([A-Z])", "$1_$2")).matches();
		}

		static Object of(Object value) {
			Long millis = isEmpty(value) ? null : millisIn(value);
			return millis == null ? null : new Moment(new Date(millis), millis % 86_400_000 == 0);
		}

		private static boolean isEmpty(Object value) {
			return value == null || "".equals(value);
		}

		/** Since 1970; null when the value is no date. A number counts milliseconds or seconds, from 1986 to 2099. */
		private static Long millisIn(Object value) {
			if (value instanceof Integer || value instanceof Long) {
				long n = ((Number) value).longValue();
				return n >= 500_000_000L && n < 4_100_000_000L ? Long.valueOf(n * 1000) : n >= 500_000_000_000L && n < 4_100_000_000_000L ? Long.valueOf(n) : null;
			}
			Matcher written = WRITTEN.matcher(value instanceof String text ? text : "");
			if (!written.matches())
				return null;
			String time = written.group(2) == null ? "00:00:00" : written.group(2) + (written.group(3) == null ? ":00" : written.group(3));
			try {
				return LocalDateTime.parse(written.group(1) + "T" + time).toInstant(ZoneOffset.UTC).toEpochMilli();
			} catch (DateTimeParseException noDay) {
				return null;
			}
		}

		@Override
		public Date getAsDate() {
			return at;
		}

		@Override
		public int getDateType() {
			return isDay ? DATE : DATETIME;
		}

		@Override
		public String getAsString() {
			return at.toInstant().toString().replace('T', ' ').substring(0, isDay ? 10 : 19);
		}
	}
}
