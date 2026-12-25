package com.flowkraft.ai.prompts;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.junit.jupiter.api.Test;
import org.springframework.http.converter.json.Jackson2ObjectMapperBuilder;

import com.fasterxml.jackson.databind.SerializationFeature;
import com.flowkraft.queries.WidgetHtml;
import com.flowkraft.queries.WidgetTimer;

/** The prompts the "Hey AI, Help Me…" buttons fill, and Athena reads. What the page writes into them: {@code own-html.tests.ts}, {@code sql-generation.tests.ts}. */
class AiPromptRegistryTest {

	private static String promptOf(String id) {
		List<PromptDefinition> found = AiPromptRegistry.all().stream().filter(prompt -> prompt.id().equals(id)).toList();
		assertEquals(1, found.size(), id);
		return found.get(0).promptText();
	}

	@Test
	void eachPromptIsThereOnce() {
		List<String> ids = AiPromptRegistry.all().stream().map(PromptDefinition::id).toList();
		assertEquals(ids.stream().distinct().toList(), ids);
	}

	@Test
	void whatHoldsForFiltersInSqlIsSaidInEachPromptThatWritesSql() {
		for (String id : List.of("SQL_FROM_NATURAL_LANGUAGE", "SQL_FROM_CUBE_DSL", "WIDGET_OWN_HTML")) {
			String prompt = promptOf(id);
			assertTrue(prompt.contains("\n**DASHBOARD FILTER PARAMETERS (canvas widget SQL only):**\n") && prompt.contains("\nWHERE \"Country\" IN (${country})\n"), id);
		}
	}

	@Test
	void theExampleOfYourOwnHtmlIsDrawnWithAndWithoutTheFilterItSpeaksOf() throws Exception {
		Matcher example = Pattern.compile("<EXAMPLE_DSL>\\n(.*)\\n</EXAMPLE_DSL>", Pattern.DOTALL).matcher(promptOf("WIDGET_OWN_HTML"));
		assertTrue(example.find());
		WidgetHtml widgetHtml = new WidgetHtml(Jackson2ObjectMapperBuilder.json().featuresToDisable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS).build(), new WidgetTimer(60));
		Map<String, Object> late = new LinkedHashMap<>(Map.of("customer", "Tom & Jerry", "ordered", LocalDate.of(2025, 11, 3), "status", "late", "total", 1234.5));
		Map<String, Object> empty = new LinkedHashMap<>();
		late.keySet().forEach(column -> empty.put(column, null));

		String drawn = widgetHtml.fill(example.group(1), List.of(late, empty), Map.of("country", "France")).renderedHtml();
		assertTrue(drawn.contains("<p>2 orders in France</p>"), drawn);
		assertTrue(drawn.replaceAll("\\s+", "").contains("<td>Tom&amp;Jerry</td><td>3Nov2025</td><tdclass=\"late\">late</td><tdclass=\"number\">1,234.50</td>"), drawn);
		assertTrue(drawn.replaceAll("\\s+", "").contains("<td></td><td></td><td></td><tdclass=\"number\"></td>"), drawn);
		assertTrue(drawn.contains("bar.style.width = `${(100 * (rows[i].total ?? 0)) / most}%`;"), drawn);
		assertTrue(widgetHtml.fill(example.group(1), List.of(late), Map.of()).renderedHtml().contains("<p>1 orders</p>"));
	}
}
