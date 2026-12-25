package com.flowkraft.queries;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.converter.json.Jackson2ObjectMapperBuilder;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;

/**
 * "Your own HTML": what a person writes, filled with the rows of the widget and the filters of the dashboard; what is said when it does not
 * work; and that it reaches nothing of the server.
 */
class WidgetHtmlTest {

	/** As the server writes its answers. */
	private static final ObjectMapper JSON = Jackson2ObjectMapperBuilder.json().featuresToDisable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS).build();

	private final WidgetHtml widgetHtml = new WidgetHtml(JSON, 2);

	private static Map<String, Object> row(Object... namesAndValues) {
		Map<String, Object> row = new LinkedHashMap<>();
		for (int i = 0; i < namesAndValues.length; i += 2)
			row.put((String) namesAndValues[i], namesAndValues[i + 1]);
		return row;
	}

	private static final List<Map<String, Object>> ORDERS = List.of(
			row("customer", "Alfreds", "total", new BigDecimal("12345.50"), "paid", true, "shipped", LocalDate.of(2026, 3, 5), "OrderDate", 1772668800000L, "Ship city", "Berlin"),
			row("customer", "Tom & <b>Jerry</b>", "total", null, "paid", false, "shipped", null, "OrderDate", null, "Ship city", null));

	private static final Map<String, Object> FILTERS = row("country", "Germany", "from", LocalDate.of(2026, 1, 31), "status", List.of("open", "paid"), "until", null);

	private String filled(String html) throws Exception {
		return widgetHtml.fill(html, ORDERS, FILTERS).renderedHtml();
	}

	private String saidOf(String html) {
		return assertThrows(WidgetHtml.Mistake.class, () -> filled(html)).getMessage();
	}

	// ── What it shows ──────────────────────────────────────────────────────

	@Test
	void aListShowsEachRowAndTheFilters() throws Exception {
		assertEquals("<h3>Orders in Germany</h3><li>1: Alfreds, 12345.5, $12,345.50, true, Berlin</li>",
				filled("<h3>Orders in ${params.country}</h3><#list rows?filter(r -> r.paid) as r><li>${r?counter}: ${r.customer}, ${r.total}, "
						+ "${r.total?string[\"$#,##0.00\"]}, ${r.paid}, ${r[\"Ship city\"]}</li></#list>"));
	}

	@Test
	void htmlWithoutPlaceholdersStaysAsItIs() throws Exception {
		String page = "<style>a { color: #{x}; } b::after { content: '[#if x] [=y]' }</style>\n<p>100 % &amp; $5 {a} </p>\n";
		assertEquals(page, filled(page));
	}

	@Test
	void aDateIsWrittenTheSameWhateverTheDatabaseKeepsItAs() throws Exception {
		assertEquals("2026-03-05 5 Mar 2026 | 2026-03-05 5 Mar 2026 | 2026-01-31 Jan 2026",
				filled("<#assign r = rows[0]>${r.shipped} ${r.shipped?string[\"d MMM yyyy\"]} | ${r.OrderDate} ${r.OrderDate?string[\"d MMM yyyy\"]}"
						+ " | ${params.from} ${params.from?string[\"MMM yyyy\"]}"));
		// The clock is the one of the data. A text that only looks like a day, a number of another column and a month stay what they are.
		List<Map<String, Object>> rows = List.of(row("at", Timestamp.valueOf("2026-03-05 14:30:00"), "text", "2026-02-31", "views", 1772668800000L, "month", "2026-03"));
		assertEquals("2026-03-05 14:30:00 14.30 | 2026-02-31 | 1772668800000 | 2026-03",
				widgetHtml.fill("<#assign r = rows[0]>${r.at} ${r.at?string[\"HH.mm\"]} | ${r.text} | ${r.views} | ${r.month}", rows, Map.of()).renderedHtml());
	}

	@Test
	void aDateIsComparedWithADateAndWithAText() throws Exception {
		assertEquals("later same", filled("<#if rows[0].shipped gt params.from>later</#if> <#if rows[0].shipped == \"2026-03-05\">same</#if>"));
	}

	@Test
	void theRowsOfTheCanvasAndOfThePublishedPageAreWrittenTheSame() throws Exception {
		String html = "<#list rows as r><#list r as name, value>${name}=${value};</#list></#list>${params.from}";
		// The Canvas sends back what the browser got: the same rows, once through JSON.
		@SuppressWarnings("unchecked")
		List<Map<String, Object>> fromBrowser = JSON.readValue(JSON.writeValueAsString(ORDERS), List.class);
		assertEquals(filled(html), widgetHtml.fill(html, fromBrowser, FILTERS).renderedHtml());
		assertEquals("customer=Alfreds;total=12345.5;paid=true;shipped=2026-03-05;OrderDate=2026-03-05;Ship city=Berlin;"
				+ "customer=Tom &amp; &lt;b&gt;Jerry&lt;/b&gt;;total=;paid=false;shipped=;OrderDate=;Ship city=;2026-01-31", filled(html));
	}

	@Test
	void aScriptGetsTheFiltersWithTheTypesOfADataScript() throws Exception {
		assertEquals("{\"country\":\"Germany\",\"from\":\"2026-01-31\",\"status\":[\"open\",\"paid\"],\"until\":null}",
				JSON.writeValueAsString(widgetHtml.fill("", List.of(), FILTERS).params()));
	}

	// ── Empty values and wrong names ───────────────────────────────────────

	@ParameterizedTest
	@ValueSource(strings = { "${r.total}", "${r.total?string[\"0.00\"]}", "${r.shipped?string[\"d MMM\"]}", "${r[\"Ship city\"]}", "${r[column]}", "${params.until}", "${r.total * 2}", "${1 / 0}" })
	void anEmptyValueShowsNothing(String placeholder) throws Exception {
		assertEquals("[]", filled("<#assign r = rows[1], column = \"total\">[" + placeholder + "]"));
	}

	@Test
	void whatStandsForAnEmptyValueIsTakenAndItsTestSaysNo() throws Exception {
		assertEquals("- no", filled("${rows[1].total!'-'} <#if rows[1].total??>yes<#else>no</#if>"));
	}

	@ParameterizedTest
	@CsvSource(delimiter = '|', value = {
			"${r.custmer}                      | Line 3: The rows have no column \"custmer\". They have: customer, total, paid, shipped, OrderDate, Ship city.",
			"${r.custmer?upper_case}           | Line 3: The rows have no column \"custmer\". They have: customer, total, paid, shipped, OrderDate, Ship city.",
			"${params.contry}                  | Line 3: The dashboard has no filter \"contry\". It has: country, from, status, until.",
			"${country}                        | Line 3: \"country\" is a filter. Write params.country.",
			"${customer}                       | Line 3: \"customer\" is a column of the rows. Write <#list rows as r> ${r.customer} </#list>.",
			"${nothing}                        | Line 3: There is no \"nothing\". The data is rows, and a filter is params.name.",
			"${r.customer + \" \" + r.total}   | Line 3: \"total\" can be empty. Say what stands there then: (r.total!\"\") for a text, (r.total!0) for a number.",
			"${\"Total ${r.total}\"}           | Line 3: \"total\" can be empty. Say what stands there then: (r.total!\"\") for a text, (r.total!0) for a number.",
			"<#if r.total gt 5>a</#if>         | Line 3: \"total\" can be empty. Say what stands there then: (r.total!\"\") for a text, (r.total!0) for a number.",
			"${rows}                           | Line 3: rows is a list. Go through it: <#list rows as r> ... </#list>",
			"${rows.customer}                  | Line 3: rows is a list. Go through it: <#list rows as r> ... </#list>",
			"${r}                              | Line 3: r is a whole row. Show one of its columns: ${r.customer}.",
			"${params.status}                  | Line 3: params.status is a list. Write ${params.status?join(\", \")}.",
			"${r.customer?string[\"0.00\"]}    | Line 3: r.customer is a text, so it takes no format of a number or a date.",
			"${r.customer * 2}                 | Line 3: For \"*\" left-hand operand: Expected a number, but r.customer is a string.",
			"${r.customer?uper_case}           | Line 3: Unknown built-in: \"uper_case\".",
			"${r.}                             | Line 3: \"}\" does not belong here.",
			"</#list>                          | Line 3: \"</#list>\" does not belong here.",
			"</#if>                            | Line 3: Unexpected directive, \"</#if>\". Check if you have a valid #if-#elseif-#else structure.",
			"<#lst rows as r>                  | Line 3: Unknown directive: #lst.",
			"<#if r.paid>                      | Line 3: Unexpected end of file reached. You have an unclosed #if.",
	})
	void aMistakeIsSaidInWordsWithItsLine(String wrong, String said) {
		assertEquals(said, saidOf("<script>\n  a()</script>\n<#assign r = rows[1]>" + wrong));
	}

	// ── Text is text, a script is a script ─────────────────────────────────

	@Test
	void htmlInAValueIsShownAndNotRun() throws Exception {
		assertEquals("<b title=\"Tom &amp; &lt;b&gt;Jerry&lt;/b&gt;\">Tom &amp; &lt;b&gt;Jerry&lt;/b&gt;</b> Tom & <b>Jerry</b>",
				filled("<b title=\"${rows[1].customer}\">${rows[1].customer}</b> ${rows[1].customer?no_esc}"));
	}

	@ParameterizedTest
	@ValueSource(strings = {
			"<script>\nconst a = `${rows.length} <#list x>`; if (a < 1 && b) { c('</#noparse>${d}') }\n</script>",
			"<SCRIPT type=\"module\">${a}</SCRIPT ><script src=\"https://x.org/y.js\"></script><script>${b}</script>",
			"<script>${neverClosed}" })
	void aScriptStaysAsItIs(String script) throws Exception {
		assertEquals("Germany" + script, filled("${params.country}" + script));
	}

	@Test
	void theAddressOfAScriptCanBeFilled() throws Exception {
		assertEquals("<script src=\"/Germany.js\"></script>Germany", filled("<script src=\"/${params.country}.js\"></script>${params.country}"));
	}

	// ── It reaches nothing ─────────────────────────────────────────────────

	@ParameterizedTest
	@CsvSource(delimiter = '|', value = {
			"${\"freemarker.template.utility.Execute\"?new()(\"id\")}           | Line 1: ?new does not work here.",
			"<#assign x = \"freemarker.template.utility.ObjectConstructor\"?new()> | Line 1: ?new does not work here.",
			"<#include \"/etc/hostname\">                                       | Line 1: <#include> and <#import> do not work here.",
			"<#include \"file:///etc/hostname\" parse=false>                    | Line 1: <#include> and <#import> do not work here.",
			"<#import \"/x.ftl\" as x>                                          | Line 1: <#include> and <#import> do not work here.",
			"${rows?api.class}                                                  | Line 1: ?api does not work here.",
	})
	void theServerStaysOutOfReach(String wrong, String said) {
		assertEquals(said, saidOf(wrong));
	}

	@ParameterizedTest
	@ValueSource(strings = { "${rows[0].class}", "${rows[0].customer.class}", "${params.from.time}", "${rows[0].getClass()}", "${params.class.name}" })
	void aValueIsNoJavaObject(String wrong) {
		assertThrows(WidgetHtml.Mistake.class, () -> filled(wrong));
	}

	@ParameterizedTest
	@ValueSource(strings = {
			"<#list 1.. as i></#list>",
			"<#list 1.. as i><#attempt>${x}<#recover></#attempt></#list>",
			"<#assign t = \"<#list 1.. as i></#list>\"?interpret><@t/>",
			"<#list (1..)?filter(x -> false) as i></#list>",
			"${('a'?right_pad(60, 'a') + 'b')?matches('(a+)+\\\\1c')?string}" })
	void whatHasNoEndIsStopped(String endless) {
		String said = assertTimeoutPreemptively(Duration.ofSeconds(8), () -> saidOf(endless));
		assertEquals("It was not ready after 2 seconds. Is there a <#list> without an end?", said);
		assertTimeoutPreemptively(Duration.ofSeconds(8), () -> {
			while (Thread.getAllStackTraces().keySet().stream().anyMatch(thread -> thread.getName().equals("widget-html")))
				Thread.sleep(20);
		}, "nothing goes on in the background");
	}

	@Test
	void whatGrowsWithoutAnEndIsStoppedToo() {
		assertEquals("It gets too long. Show fewer rows.", saidOf("<#list 1.. as i>" + "x".repeat(1000) + "</#list>"));
		assertEquals("A macro calls itself without an end.", saidOf("<#macro m><@m/></#macro><@m/>"));
	}

	@Test
	void tenThousandRowsAreReadyInTime() throws Exception {
		List<Map<String, Object>> rows = new java.util.ArrayList<>();
		for (int i = 0; i < 10_000; i++)
			rows.add(row("id", i, "at", LocalDate.of(2026, 1, 1).plusDays(i % 300), "total", i * 1.5, "note", i % 7 == 0 ? null : "n" + i));
		String page = widgetHtml.fill("<#list rows as r><tr><td>${r.id}</td><td>${r.at}</td><td>${r.total?string[\"0.00\"]}</td><td>${r.note}</td></tr></#list>", rows, Map.of()).renderedHtml();
		assertEquals(10_000, page.split("<tr>").length - 1);
		assertTrue(page.endsWith("<tr><td>9999</td><td>2026-04-10</td><td>14998.50</td><td>n9999</td></tr>"), page.substring(page.length() - 100));
	}

	@Test
	void eachPersonGetsTheirOwnRowsAtTheSameTime() throws Exception {
		List<String> pages = Arrays.asList("a", "b", "c", "d", "e", "f").parallelStream().map(name -> {
			try {
				return widgetHtml.fill("<#list rows as r>${r.x}${r.gone}</#list>", java.util.Collections.nCopies(500, row("x", name, "gone", null)), Map.of()).renderedHtml();
			} catch (InterruptedException e) {
				throw new IllegalStateException(e);
			}
		}).toList();
		assertEquals(List.of("a", "b", "c", "d", "e", "f"), pages.stream().map(page -> page.substring(0, 1)).toList());
		assertTrue(pages.stream().allMatch(page -> page.equals(page.substring(0, 1).repeat(500))));
	}
}
