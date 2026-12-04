package com.sourcekraft.documentburster.scripting;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.After;
import org.junit.Before;
import org.junit.Test;

import com.sourcekraft.documentburster.context.BurstingContext;
import com.sourcekraft.documentburster.variables.Variables;

/**
 * How a data script hands over its rows, both ways: explicitly ({@code ctx.reportData = rows},
 * {@code ctx.reportData('id', rows)}), and the shorter form, where the script or the block ends with
 * its rows. Each script runs through the real {@link Scripting#executeDataScript}, as ScriptedReporter
 * runs it (ctx.reportData an empty list before the script).
 */
public class DataScriptRowsTest {

	private static final String SCRIPT = "rows-script.groovy";

	private static final String TWO_COMPONENTS_EXPLICIT = String.join("\n",
			"component('sales') {",
			"    def rows = [[region: 'North', total: 10], [region: 'South', total: 7]]",
			"    ctx.reportData = rows",
			"}",
			"component('costs') {",
			"    def rows = [[region: 'North', cost: 3]]",
			"    ctx.reportData = rows",
			"}");

	private Path folder;

	@Before
	public void makeFolder() throws Exception {
		folder = Files.createTempDirectory("data-script-rows");
	}

	@After
	public void removeFolder() {
		File[] files = folder.toFile().listFiles();
		if (files != null)
			for (File file : files)
				file.delete();
		folder.toFile().delete();
	}

	// --- no components: explicit, the default ---

	@Test
	public void noComponentsExplicitRowsAreTheReportsRows() throws Exception {
		BurstingContext ctx = run(String.join("\n",
				"def rows = [new groovy.sql.GroovyRowResult([region: 'North', total: 10, day: LocalDate.of(2024, 1, 2)]),",
				"            [region: 'South', total: 7, day: LocalDate.of(2024, 1, 3)]]",
				"ctx.reportData = rows"));

		assertEquals(2, ctx.reportData.size());
		// query() gives GroovyRowResult rows: taken as they are, each one a LinkedHashMap, values untouched
		assertTrue(ctx.reportData.get(0) instanceof LinkedHashMap);
		assertEquals("North", ctx.reportData.get(0).get("region"));
		assertEquals(LocalDate.of(2024, 1, 2), ctx.reportData.get(0).get("day"));
		assertEquals(7, ctx.reportData.get(1).get("total"));
	}

	@Test
	public void noComponentsExplicitRowsFollowedByOtherLinesStay() throws Exception {
		BurstingContext ctx = run(String.join("\n",
				"ctx.reportData = [[region: 'North', total: 10]]",
				"log.info('rows ready')"));

		assertEquals(regions("North"), column(ctx.reportData, "region"));
	}

	@Test
	public void noComponentsRowsThatAreNotMapsAreRefused() throws Exception {
		try {
			run("ctx.reportData = ['North', 'South']");
			fail("rows that are not maps were taken");
		} catch (Exception e) {
			assertTrue(messages(e), messages(e).contains("ctx.reportData takes rows"));
		}
	}

	// --- no components: the shorter form ---

	@Test
	public void noComponentsScriptEndingWithRowsHandsThemOver() throws Exception {
		BurstingContext ctx = run(String.join("\n",
				"def rows = [[region: 'North', total: 10], [region: 'South', total: 7]]",
				"rows"));

		assertEquals(regions("North", "South"), column(ctx.reportData, "region"));
	}

	@Test
	public void noComponentsStoredRowsWinOverTheLastValue() throws Exception {
		BurstingContext ctx = run(String.join("\n",
				"ctx.reportData = [[region: 'North']]",
				"[[region: 'South']]"));

		assertEquals(regions("North"), column(ctx.reportData, "region"));
	}

	@Test
	public void noComponentsLastValueThatIsNotRowsHandsOverNothing() throws Exception {
		BurstingContext columns = run(String.join("\n",
				"def rows = [[region: 'North']]",
				"ctx.reportColumnNames = ['region']"));
		assertTrue(columns.reportData.isEmpty());
		assertEquals(Collections.singletonList("region"), columns.reportColumnNames);

		BurstingContext logged = run(String.join("\n",
				"def rows = [[region: 'North']]",
				"log.info('no rows handed over')"));
		assertTrue(logged.reportData.isEmpty());
	}

	// --- components: explicit, the default ---

	@Test
	public void componentsExplicitRowsAreTheAskedComponentsRows() throws Exception {
		BurstingContext sales = run(TWO_COMPONENTS_EXPLICIT, "sales");
		assertEquals(regions("North", "South"), column(sales.reportData, "region"));
		assertEquals(10, sales.reportData.get(0).get("total"));

		BurstingContext costs = run(TWO_COMPONENTS_EXPLICIT, "costs");
		assertEquals(1, costs.reportData.size());
		assertEquals(3, costs.reportData.get(0).get("cost"));
	}

	@Test
	public void componentsExplicitRowsWithTheBlocksIdAreTheComponentsRows() throws Exception {
		String script = String.join("\n",
				"component('sales') {",
				"    ctx.reportData('sales', [[region: 'North', total: 10]])",
				"}",
				"component('costs') {",
				"    ctx.reportData('costs', [[region: 'North', cost: 3]])",
				"}");

		assertEquals(10, run(script, "sales").reportData.get(0).get("total"));
		assertEquals(3, run(script, "costs").reportData.get(0).get("cost"));
	}

	@Test
	public void componentsExplicitRowsWithAnotherIdThanTheBlocksStopNamingBoth() throws Exception {
		try {
			run(String.join("\n",
					"component('sales') {",
					"    ctx.reportData('sale', [[region: 'North']])",
					"}"), "sales");
			fail("ctx.reportData('sale', rows) inside component('sales') was taken");
		} catch (Exception e) {
			assertTrue(messages(e), messages(e).contains("ctx.reportData('sale', rows) is inside component('sales')"));
		}
	}

	@Test
	public void componentsBlockNotAskedForDoesNotRun() throws Exception {
		BurstingContext ctx = run(String.join("\n",
				"component('sales') {",
				"    ctx.reportData = [[region: 'North']]",
				"}",
				"component('costs') {",
				"    throw new IllegalStateException('costs ran although sales was asked for')",
				"}"), "sales");

		assertEquals(regions("North"), column(ctx.reportData, "region"));
	}

	@Test
	public void componentIdOutsideABlockStillChoosesTheRows() throws Exception {
		String script = "ctx.reportData('sales', [[region: 'North']])";

		assertEquals(regions("North"), column(run(script, "sales").reportData, "region"));
		assertTrue(run(script, "costs").reportData.isEmpty());
	}

	// --- components: the shorter form ---

	@Test
	public void componentsBlockEndingWithRowsHandsThemOver() throws Exception {
		String script = String.join("\n",
				"component('sales') {",
				"    [[region: 'North', total: 10]]",
				"}",
				"component('costs') {",
				"    [[region: 'North', cost: 3]]",
				"}");

		assertEquals(10, run(script, "sales").reportData.get(0).get("total"));
		assertEquals(3, run(script, "costs").reportData.get(0).get("cost"));
	}

	@Test
	public void componentsStoredRowsWinOverTheBlocksLastValue() throws Exception {
		BurstingContext ctx = run(String.join("\n",
				"component('sales') {",
				"    ctx.reportData = [[region: 'North']]",
				"    [[region: 'South']]",
				"}"), "sales");

		assertEquals(regions("North"), column(ctx.reportData, "region"));
	}

	@Test
	public void componentsBlockEndingWithSomethingElseHandsOverNothing() throws Exception {
		BurstingContext ctx = run(String.join("\n",
				"component('sales') {",
				"    def rows = [[region: 'North']]",
				"    log.info('no rows handed over')",
				"}"), "sales");

		assertTrue(ctx.reportData.isEmpty());
	}

	// --- helpers ---

	/** Runs the script with no component asked for. */
	private BurstingContext run(String script) throws Exception {
		return execute(script, new Variables("rows", "en", "US", 0));
	}

	/** Runs the script for one component, as a web component asks for its rows. */
	private BurstingContext run(String script, String componentId) throws Exception {
		Variables variables = new Variables("rows", "en", "US", 0);
		variables.set("componentId", componentId);
		return execute(script, variables);
	}

	private BurstingContext execute(String script, Variables variables) throws Exception {
		Files.writeString(folder.resolve(SCRIPT), script, StandardCharsets.UTF_8);
		Scripting scripting = new Scripting();
		scripting.setRoots(new String[] { folder.toString() });

		BurstingContext ctx = new BurstingContext();
		ctx.variables = variables;
		ctx.reportData = new ArrayList<>();
		ctx.reportColumnNames = new ArrayList<>();

		scripting.executeDataScript(SCRIPT, ctx, Collections.<String, Object>emptyMap());
		return ctx;
	}

	private static List<Object> column(List<? extends Map<String, Object>> rows, String name) {
		List<Object> values = new ArrayList<>();
		for (Map<String, Object> row : rows)
			values.add(row.get(name));
		return values;
	}

	private static List<Object> regions(String... names) {
		return new ArrayList<Object>(List.of((Object[]) names));
	}

	private static String messages(Throwable e) {
		StringBuilder all = new StringBuilder();
		for (Throwable t = e; t != null; t = t.getCause())
			all.append(t.getMessage()).append(" | ");
		return all.toString();
	}

}
