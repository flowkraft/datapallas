package com.flowkraft.reporting.dsl.common;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.flowkraft.cubes.CubeSqlGenerator;
import com.flowkraft.embed.CallerAttributes;
import com.flowkraft.embed.UserVariables;
import com.flowkraft.exploredata.export.PublishedDataScript;
import com.flowkraft.iam.Role;
import com.flowkraft.reporting.dsl.chart.ChartOptionsParser;
import com.flowkraft.reporting.dsl.chart.ChartOptionsScript;
import com.flowkraft.reporting.dsl.common.DslCheck.Problem;
import com.flowkraft.reporting.dsl.common.DslWords.Block;
import com.flowkraft.reporting.dsl.common.DslWords.Taken;
import com.flowkraft.reporting.dsl.cube.CubeOptions;
import com.flowkraft.reporting.dsl.cube.CubeOptionsParser;
import com.flowkraft.reporting.dsl.cube.CubeRules;
import com.flowkraft.reporting.dsl.pivottable.PivotTableOptionsParser;
import com.flowkraft.reporting.dsl.pivottable.PivotTableOptionsScript;
import com.flowkraft.reporting.dsl.tabulator.TabulatorOptionsParser;
import com.flowkraft.reporting.dsl.tabulator.TabulatorOptionsScript;
import com.sourcekraft.documentburster.common.db.northwind.NorthwindFixture;
import com.sourcekraft.documentburster.scripting.Scripting;

import groovy.lang.GroovyShell;

/**
 * The docs on the website say what this product does. The pages are read anew each time, so there is nothing here to keep up to date.
 *
 * <p>The website is a repository of its own: {@code DOCS_SITE} is its folder. Where it is not said, on a computer that has only this
 * repository, these tests are skipped; where it is said, a page that is not there is a failure. A release says it
 * ({@code asbl/ci/dp-ci.sh}).
 *
 * <p>The live examples of three pages draw from a file with what the server reads in their texts. After a text has changed,
 * {@code DOCS_WRITE=1} writes these files instead of comparing them.
 */
@EnabledIfEnvironmentVariable(named = "DOCS_SITE", matches = ".+", disabledReason = "DOCS_SITE does not say where the website is")
class DocsPagesTest {

	private static final String SITE = System.getenv("DOCS_SITE");
	private static final boolean WRITES = "1".equals(System.getenv("DOCS_WRITE"));
	private static final String FRONTEND = "../../frend/reporting/src";
	private static final String SAMPLES = "../../asbl/src/main/external-resources/db-template/config/samples/_frend/";
	private static final ObjectMapper JSON = new ObjectMapper();

	/** A page with live examples: its name, the word their texts begin with, the files they are in on the website and here. */
	private enum Live {
		CHARTS("charts", "chart", "charts", "charts-examples/charts-examples-chart-config.groovy"),
		TABLES("datatables", "tabulator", "tab", "tab-examples/tab-examples-tabulator-config.groovy"),
		PIVOTS("pivottables", "pivotTable", "piv", "piv-examples/piv-examples-pivot-config.groovy");

		final String page;
		final String root;
		final Path texts;
		final Path options;
		final Path sample;

		Live(String page, String root, String files, String sample) {
			this.page = page;
			this.root = root;
			this.texts = Path.of(SITE, "lib/mock-reporting", files + "-examples.ts");
			this.options = Path.of(SITE, "lib/mock-reporting", files + "-options.json");
			this.sample = Path.of(SAMPLES + sample);
		}

		/** What the server answers for a text, as its component gets it. */
		Object optionsOf(String text) throws Exception {
			return switch (this) {
				case CHARTS -> ChartOptionsParser.parseGroovyChartDslCode(text).toConfigMap();
				case TABLES -> TabulatorOptionsParser.parseGroovyTabulatorDslCode(text).getOptions();
				case PIVOTS -> PivotTableOptionsParser.parseGroovyPivotTableDslCode(text).toConfigMap();
			};
		}
	}

	/** A text of the docs, and where its first line is. */
	private record Example(Path file, int line, String text) {
	}

	// ── 1. The examples ──────────────────────────────────────────────────────

	@Test
	@DisplayName("every example on every docs page is right")
	void everyExampleIsRight() throws Exception {
		List<Example> examples = examplesInThePages();
		for (Live live : Live.values())
			examples.addAll(examplesOf(live).values());

		List<String> wrong = new ArrayList<>();
		for (Example example : examples)
			for (Problem problem : problemsIn(example.text))
				wrong.add(at(example.file, example.line + Math.max(problem.line(), 1) - 1) + problem.message());
		assertNothing(wrong);
	}

	private static final Pattern ROOT = Pattern.compile("^\\s*(chart|tabulator|pivotTable|slicer|cube|reportParameters|parameter)\\b[^\\n]*\\{", Pattern.MULTILINE);

	private static List<Problem> problemsIn(String text) {
		Matcher root = ROOT.matcher(text);
		root.find();
		return switch (root.group(1)) {
			case "pivotTable" -> WidgetCode.problemsIn("pivot", text, null);
			case "reportParameters" -> DslCheck.problemsIn(ReportParametersWords.class, text, null);
			case "parameter" -> DslCheck.problemsIn(ReportParametersWords.class, "reportParameters { " + text + "\n}", null);
			default -> WidgetCode.problemsIn(root.group(1), text, null);
		};
	}

	/** The groovy blocks of all docs pages that begin like one of the DSLs: the others are scripts. */
	private static List<Example> examplesInThePages() throws IOException {
		List<Example> examples = new ArrayList<>();
		for (Path page : pages()) {
			String text = Files.readString(page);
			Matcher block = Pattern.compile("^ *```groovy[^\\n]*\\n(.*?)^ *```", Pattern.MULTILINE | Pattern.DOTALL).matcher(text);
			while (block.find())
				if (ROOT.matcher(block.group(1)).find())
					examples.add(new Example(page, lineAt(text, block.start(1)), block.group(1)));
		}
		return examples;
	}

	/** The texts of a page's live examples by their names. */
	private static Map<String, Example> examplesOf(Live live) throws IOException {
		String file = Files.readString(live.texts);
		Map<String, Example> examples = new LinkedHashMap<>();
		Matcher example = Pattern.compile("^  (\\w+): `(" + live.root + " [^`]*)`", Pattern.MULTILINE).matcher(file);
		while (example.find())
			examples.put(example.group(1), new Example(live.texts, lineAt(file, example.start(2)), example.group(2)));
		return examples;
	}

	// ── 2. The words ─────────────────────────────────────────────────────────

	/** Their words are a library's own, and the library's docs explain them. */
	private static final Set<String> OF_A_LIBRARY = Set.of("chart.options", "chart.dataset", "table.options", "table.column");

	/** A line of a table: {@code | `topN` | a whole number from 1 up | How many of them are drawn |}. */
	private record Row(int line, String takes) {
	}

	@Test
	@DisplayName("the tables of the four pages have every word and what it takes, and no word there is not")
	void theTablesHaveTheWords() throws Exception {
		List<String> wrong = new ArrayList<>();
		compare("charts", DslWords.rootOf(ChartOptionsScript.class), wrong);
		compare("datatables", DslWords.rootOf(TabulatorOptionsScript.class), wrong);
		compare("pivottables", DslWords.rootOf(PivotTableOptionsScript.class), wrong);
		compare("parameters", DslWords.rootOf(ReportParametersWords.class), wrong);
		assertNothing(wrong);
	}

	private static void compare(String page, Block block, List<String> wrong) throws IOException {
		Map<String, Map<String, Row>> tables = tablesOf(page);
		Map<String, Row> rows = tables.getOrDefault(block.name(), Map.of());

		for (String word : wordsOf(block)) {
			Taken taken = block.takenBy(word);
			Row row = rows.get(word);
			if (row == null)
				wrong.add(at(pageOf(page), 0) + word + " of " + block.name() + " { } is missing. It takes " + (taken.takesAnything() ? "any value" : taken.said()) + ".");
			if (taken.block != null && taken.block.each() == null)
				compare(page, taken.block, wrong);
			else if (taken.block != null && taken.block.each().block != null)
				compareWithAColumn(page, taken.block.each().block, wrong);
			else if (row != null && row.takes.contains("](#"))
				compareValues(page, word, taken.words, tables.getOrDefault(word, Map.of()).keySet(), wrong);
			else if (row != null && taken.block == null && !taken.takesAnything() && !row.takes.equals(taken.said()))
				wrong.add(at(pageOf(page), row.line) + word + " takes " + taken.said() + ". The page says: " + row.takes + ".");
		}
		rows.forEach((word, row) -> {
			if (block.takenBy(word) == null)
				wrong.add(at(pageOf(page), row.line) + word + " is not a word of " + block.name() + " { }.");
		});
	}

	/** How the cells of a column are written has the same words everywhere, and the page of the tables explains them. */
	private static void compareWithAColumn(String page, Block cell, List<String> wrong) throws IOException {
		Set<String> missing = new TreeSet<>(wordsOf(cell));
		missing.removeAll(tablesOf("datatables").getOrDefault("column", Map.of()).keySet());
		if (!missing.isEmpty())
			wrong.add(at(pageOf(page), 0) + cell.name() + " { } takes " + missing + " too, which column { } of the page datatables does not explain.");
	}

	private static void compareValues(String page, String word, Set<String> taken, Set<String> listed, List<String> wrong) {
		Set<String> missing = new TreeSet<>(taken);
		missing.removeAll(listed);
		if (!missing.isEmpty())
			wrong.add(at(pageOf(page), 0) + "the table of " + word + " lacks " + missing + ".");
		Set<String> gone = new TreeSet<>(listed);
		gone.removeAll(taken);
		if (!gone.isEmpty())
			wrong.add(at(pageOf(page), 0) + "the table of " + word + " has " + gone + ", which it does not take.");
	}

	private static Set<String> wordsOf(Block block) {
		List<String> ours = block.places().stream().filter(place -> !OF_A_LIBRARY.contains(place)).toList();
		Set<String> words = new Block(block.name(), block.setters(), ours, null, Map.of()).words();
		words.remove("*"); // any name
		return words;
	}

	/**
	 * The tables of a page. Each stands under a heading in code: {@code `data { }`} is followed by the words of that block, {@code `type`}
	 * by the values of that word. A first cell can go into the next block at once: {@code `datasets { dataset { } }`}.
	 */
	private static Map<String, Map<String, Row>> tablesOf(String page) throws IOException {
		Map<String, Map<String, Row>> tables = new LinkedHashMap<>();
		String under = null;
		int line = 0;
		for (String text : Files.readAllLines(pageOf(page))) {
			line++;
			Matcher heading = Pattern.compile("#+ (?:`(\\w+).*)?").matcher(text);
			Matcher row = Pattern.compile("\\| *`([^`]*)` *\\|([^|]*)\\|.*").matcher(text);
			if (heading.lookingAt()) {
				under = heading.group(1);
			} else if (under != null && row.matches()) {
				String first = row.group(1);
				String takes = row.group(2).replace("`", "").strip();
				String block = under;
				if (first.matches("'[^']*'"))
					tables.computeIfAbsent(block, b -> new LinkedHashMap<>()).put(first.replace("'", ""), new Row(line, takes));
				else
					for (String word : first.replaceAll("'[^']*'|[(){}…,]", " ").strip().split("\\s+")) {
						tables.computeIfAbsent(block, b -> new LinkedHashMap<>()).put(word, new Row(line, takes));
						block = word;
					}
			}
		}
		return tables;
	}

	// ── 3. The components ────────────────────────────────────────────────────

	private static final String COMPONENTS = "../../frend/rb-webcomponents/src/wc";
	private static final String OVERVIEW = "bi-analytics/web-components/index.mdx";

	/** The pages with a table of a component's attributes. */
	private static final Map<String, String> ATTRIBUTES_ON = Map.of(
			"rb-report", "bi-analytics/web-components/reports.mdx",
			"rb-tabulator", "bi-analytics/web-components/datatables.mdx",
			"rb-chart", "bi-analytics/web-components/charts.mdx",
			"rb-pivot-table", "bi-analytics/web-components/pivottables.mdx",
			"rb-parameters", "bi-analytics/web-components/parameters.mdx",
			"rb-value", "bi-analytics/web-components/values.mdx",
			"rb-cube-renderer", "semantic-layer/embedding.mdx");

	/** What only the product itself sets on a component: the docs do not show it. */
	private static final Map<String, Set<String>> INTERNAL = Map.of(
			"rb-tabulator", Set.of("interactive", "row-limit", "test-mode"),
			"rb-chart", Set.of("cross-filter-field", "height", "loading", "responsive", "row-limit", "test-mode", "width"),
			"rb-pivot-table", Set.of("aggregation", "currency", "interactive", "row-limit", "subtotals", "test-mode", "type"),
			"rb-value", Set.of("test-mode"),
			"rb-cube-renderer", Set.of("local-state", "show-hidden"));

	/** HTML's own, which every tag takes. */
	private static final Pattern OF_HTML = Pattern.compile("id|class|style|slot|title|hidden|data-.*|on.*");

	@Test
	@DisplayName("every component in the docs is there, with the attributes it has")
	void everyTagIsRight() throws Exception {
		Map<String, Set<String>> components = attributesOfComponents();
		List<String> wrong = new ArrayList<>();
		for (Path page : pages()) {
			String text = Files.readString(page);
			Matcher tag = Pattern.compile("<(rb-[a-z-]+)((?:\"[^\"]*\"|'[^']*'|[^<>\"'])*)>").matcher(text);
			while (tag.find()) {
				Set<String> attributes = components.get(tag.group(1));
				if (attributes == null) {
					wrong.add(at(page, lineAt(text, tag.start())) + "there is no <" + tag.group(1) + ">.");
					continue;
				}
				for (String name : tag.group(2).replaceAll("=\\s*(\"[^\"]*\"|'[^']*'|[^\\s\"']+)", " ").replace("/", " ").strip().split("\\s+"))
					if (!name.isEmpty() && !OF_HTML.matcher(name).matches())
						checkAttribute(name, tag.group(1), attributes, at(page, lineAt(text, tag.start())), wrong);
			}
		}
		assertNothing(wrong);
	}

	@Test
	@DisplayName("the tables of attributes have every one, and none that is not")
	void theTablesHaveTheAttributes() throws Exception {
		Map<String, Set<String>> components = attributesOfComponents();
		List<String> wrong = new ArrayList<>();
		for (String tag : new TreeSet<>(ATTRIBUTES_ON.keySet())) {
			Path page = docs(ATTRIBUTES_ON.get(tag));
			Map<String, Integer> listed = firstCells(page, "Attributes", "`([a-z-]+)`");
			for (String name : components.get(tag))
				if (!listed.containsKey(name) && !INTERNAL.getOrDefault(tag, Set.of()).contains(name))
					wrong.add(at(page, 0) + "the attribute " + name + " of <" + tag + "> is missing. (If only the product itself sets it, add it to INTERNAL in this test.)");
			listed.forEach((name, line) -> checkAttribute(name, tag, components.get(tag), at(page, line), wrong));
		}

		// The overview: every component that shows something of a report, and the attributes that all of them have.
		Path overview = docs(OVERVIEW);
		Set<String> listed = firstCells(overview, "Available Components", "<(rb-[a-z-]+)>").keySet();
		components.forEach((tag, attributes) -> {
			if (attributes.contains("report-id") && !listed.contains(tag))
				wrong.add(at(overview, 0) + "<" + tag + "> is missing.");
		});
		firstCells(overview, "Available Components", "`([a-z-]+)`").forEach((name, line) -> {
			for (String tag : listed)
				if (components.containsKey(tag))
					checkAttribute(name, tag, components.get(tag), at(overview, line), wrong);
		});
		assertNothing(wrong);
	}

	/** The pages of the two menus, "Semantic Layer" and "Dashboards & Analytics". */
	private static List<Path> pagesOfTheMenus() throws IOException {
		return pages().stream().filter(page -> page.startsWith(docs("semantic-layer")) || page.startsWith(docs("bi-analytics"))).toList();
	}

	@Test
	@DisplayName("what a page of one's own takes besides the tags is there: the script, the attributes it sets, the REST addresses")
	void whatAPageOfYourOwnTakesIsThere() throws Exception {
		Map<String, Set<String>> components = attributesOfComponents();
		String usage = Files.readString(Path.of(FRONTEND, "app/areas/_configuration/templates/tab-reporting-usage.ts"));
		Set<String> addresses = restAddresses();
		List<String> wrong = new ArrayList<>();
		for (Path page : pagesOfTheMenus()) {
			for (Example html : blocksOf(page, "html")) {
				for (String script : all("<script src=\"([^\"]+)\"", html.text))
					if (!usage.contains("src=\"" + script.replace("http://localhost:9090/rb-webcomponents", "{{ getWebComponentsBaseUrl() }}") + "\""))
						wrong.add(at(page, html.line) + "the Usage tab has no script " + script + ".");
				for (String attribute : all("setAttribute\\('([\\w-]+)'", html.text))
					if (all("<(rb-[a-z-]+)", html.text).stream().noneMatch(tag -> components.get(tag).contains(attribute)))
						wrong.add(at(page, html.line) + "no component here has an attribute " + attribute + ".");
			}
			for (String address : all("((?:GET|POST|PUT|DELETE) /api/[\\w/{}-]+)", Files.readString(page)))
				if (!addresses.contains(address))
					wrong.add(at(page, 0) + "the server has no " + address + ".");
		}
		assertNothing(wrong);
	}

	/** What the controllers of the server answer to: {@code POST /api/embed/token}. */
	private static Set<String> restAddresses() throws IOException {
		Set<String> addresses = new TreeSet<>();
		try (Stream<Path> files = Files.walk(Path.of("src/main/java"))) {
			for (Path file : files.filter(one -> one.toString().endsWith("Controller.java")).toList()) {
				String source = Files.readString(file);
				String base = all("@RequestMapping\\((?:value = )?\"([^\"]+)\"", source).stream().findFirst().orElse("");
				Pattern.compile("@(Get|Post|Put|Delete)Mapping(?:\\((?:value = )?\"([^\"]*)\")?").matcher(source).results()
						.forEach(one -> addresses.add(one.group(1).toUpperCase() + " " + base + (one.group(2) == null ? "" : one.group(2))));
			}
		}
		return addresses;
	}

	private static void checkAttribute(String name, String tag, Set<String> attributes, String at, List<String> wrong) {
		if (!attributes.contains(name))
			wrong.add(at + "<" + tag + "> has no attribute " + name + ".");
		else if (INTERNAL.getOrDefault(tag, Set.of()).contains(name))
			wrong.add(at + name + " of <" + tag + "> is internal: only the product itself sets it. The docs do not show it.");
	}

	/**
	 * The attributes of each component, from its source: of what a host can set ({@code export let}), what the component reads from its
	 * tag, and what has a name of one word and a plain value, which a tag sets by itself.
	 */
	private static Map<String, Set<String>> attributesOfComponents() throws IOException {
		Map<String, Set<String>> components = new TreeMap<>();
		try (Stream<Path> files = Files.list(Path.of(COMPONENTS))) {
			for (Path file : files.filter(one -> one.toString().endsWith(".svelte")).toList()) {
				String source = Files.readString(file);
				Matcher tag = Pattern.compile("<svelte:options[^>]*?\"(rb-[a-z-]+)\"").matcher(source);
				assertTrue(tag.find(), "no tag in " + file);
				Set<String> attributes = new TreeSet<>();
				Matcher set = Pattern.compile("^  export let (\\w+)(?:: ([^=;\\n]+))?", Pattern.MULTILINE).matcher(source);
				while (set.find()) {
					String name = set.group(1).replaceAll("([A-Z])", "-$1").toLowerCase();
					boolean isPlain = set.group(2) == null || set.group(2).matches("((string|number|boolean|undefined|'[^']*')[ |]*)+");
					if (source.matches("(?s).*(get|has)Attribute\\(['\"]" + name + "['\"]\\).*") || isPlain && !name.contains("-"))
						attributes.add(name);
				}
				components.put(tag.group(1), attributes);
			}
		}
		assertTrue(components.keySet().containsAll(ATTRIBUTES_ON.keySet()), "a component is gone: " + components.keySet());
		return components;
	}

	/** What the first cells of the tables right under a heading name, and in which line. */
	private static Map<String, Integer> firstCells(Path page, String heading, String name) throws IOException {
		Map<String, Integer> found = new LinkedHashMap<>();
		boolean isUnder = false;
		int line = 0;
		for (String text : Files.readAllLines(page)) {
			line++;
			if (text.matches("#+ .*"))
				isUnder = text.replaceFirst("#+ ", "").equals(heading);
			Matcher cell = Pattern.compile(name).matcher(isUnder && text.startsWith("|") ? text.split("\\|")[1] : "");
			while (cell.find())
				found.put(cell.group(1), line);
		}
		assertFalse(found.isEmpty(), "no table right under " + heading + " in " + page);
		return found;
	}

	// ── 4. The live examples ─────────────────────────────────────────────────

	@Test
	@DisplayName("a live example draws what its text says")
	void aLiveExampleDrawsItsText() throws Exception {
		List<String> wrong = new ArrayList<>();
		for (Live live : Live.values()) {
			Map<String, Example> examples = examplesOf(live);
			assertFalse(examples.isEmpty(), "no examples in " + live.texts);

			Matcher shown = Pattern.compile("componentId=\"(\\w+)\"[^>]* dsl=\\{\\w+_DSL\\.(\\w+)").matcher(Files.readString(pageOf(live.page)));
			while (shown.find())
				if (!shown.group(1).equals(shown.group(2)) || !examples.containsKey(shown.group(1)))
					wrong.add(at(pageOf(live.page), 0) + "the example " + shown.group(1) + " shows the text of " + shown.group(2) + ".");

			Map<String, JsonNode> drawn = new LinkedHashMap<>();
			for (Map.Entry<String, Example> example : examples.entrySet())
				drawn.put(example.getKey(), JSON.readTree(JSON.writeValueAsString(live.optionsOf(example.getValue().text))));
			if (WRITES)
				Files.writeString(live.options, drawn.entrySet().stream().map(one -> "  \"" + one.getKey() + "\": " + one.getValue())
						.collect(Collectors.joining(",\n", "{\n", "\n}\n")));

			JsonNode options = JSON.readTree(live.options.toFile());
			drawn.forEach((name, wanted) -> {
				if (!wanted.equals(options.get(name)))
					wrong.add(at(live.options, 0) + name + " is not what its text says. Run this test with DOCS_WRITE=1.");
			});
		}
		assertNothing(wrong);
	}

	@Test
	@DisplayName("an example the product ships too is the same as there")
	void anExampleIsTheSampleOfThatName() throws Exception {
		List<String> wrong = new ArrayList<>();
		for (Live live : Live.values()) {
			Map<String, Example> examples = examplesOf(live);
			Matcher sample = Pattern.compile("^" + live.root + "\\('(\\w+)'\\) (\\{\\n.*?^\\})", Pattern.MULTILINE | Pattern.DOTALL).matcher(Files.readString(live.sample));
			Set<String> inSample = new TreeSet<>();
			while (sample.find()) {
				inSample.add(sample.group(1));
				Example example = examples.get(sample.group(1));
				String text = live.root + " " + sample.group(2).lines().filter(line -> !line.strip().startsWith("//")).collect(Collectors.joining("\n"));
				if (example != null && !example.text.equals(text))
					wrong.add(at(example.file, example.line) + sample.group(1) + " is written otherwise in " + live.sample.getFileName() + ".");
			}
			// The samples are what the galleries of the two example apps show, and there every one is opened in a browser before a release.
			examples.forEach((name, example) -> {
				if (!inSample.contains(name))
					wrong.add(at(example.file, example.line) + name + " is not in " + live.sample.getFileName() + ", so no release opens it in a browser.");
			});
		}
		assertNothing(wrong);
	}

	// ── 5. The semantic layer ────────────────────────────────────────────────

	private static final String REFERENCE = "semantic-layer/dsl-reference.mdx";
	private static final String QUICKSTART = "semantic-layer/quickstart.mdx";
	private static final String CUBES = "semantic-layer/index.mdx";
	private static final Path CUBE_EXAMPLES = Path.of(SAMPLES).resolveSibling("g-cube-stories/g-cube-stories-template.html");

	/** What a cube may say, under the headings of the reference that have a table of it. */
	private static final Map<String, Set<String>> KEYS_UNDER = Map.of(
			"The Cube Block", CubeRules.CUBE_KEYS.keySet(),
			"Dimensions", CubeRules.DIMENSION_KEYS.keySet(),
			"Measures", CubeRules.MEASURE_KEYS.keySet(),
			"Joins", CubeRules.JOIN_KEYS.keySet(),
			"Segments", CubeRules.SEGMENT_KEYS.keySet(),
			"Drill Paths", CubeRules.HIERARCHY_KEYS.keySet());

	private static final Pattern CUBE = Pattern.compile("^cube\\b[^\\n]*\\{", Pattern.MULTILINE);
	private static final Pattern PART_OF_A_CUBE = Pattern.compile("\\A\\s*(dimension|measure|join|segment|hierarchy|condition|accessFilter)\\b");

	@Test
	@DisplayName("every cube in the docs is right")
	void everyCubeIsRight() throws Exception {
		List<String> wrong = new ArrayList<>();
		for (Path page : pages())
			if (!page.equals(docs(REFERENCE))) // its examples run, below
				for (Example example : blocksOf(page, "groovy")) {
					boolean isPart = PART_OF_A_CUBE.matcher(example.text).find();
					if (isPart || CUBE.matcher(example.text).find())
						for (Map<String, Object> problem : CubeOptionsParser.parseGroovyCubeDslCode(isPart ? "cube {\n" + example.text + "\n}" : example.text).getWarnings())
							wrong.add(at(page, example.line) + problem.get("message"));
				}
		assertNothing(wrong);
	}

	@Test
	@DisplayName("every example of the reference answers on the sample database, added to the cube of the first steps")
	void everyExampleOfTheReferenceAnswers() throws Exception {
		List<Example> examples = blocksOf(docs(REFERENCE), "groovy");
		String cube = blocksOf(docs(QUICKSTART), "groovy").get(0).text;
		assertTrue(examples.stream().anyMatch(example -> example.text.equals(cube)), "the reference has the cube of the first steps");

		List<String> wrong = new ArrayList<>();
		try (Connection database = NorthwindFixture.readOnly()) {
			for (Example example : examples) {
				boolean isPart = PART_OF_A_CUBE.matcher(example.text).find();
				CubeOptions file = CubeOptionsParser.parseGroovyCubeDslCode(isPart ? cube.substring(0, cube.lastIndexOf('}')) + example.text + "}" : example.text);
				for (Map<String, Object> problem : file.getWarnings())
					wrong.add(at(example.file, example.line) + problem.get("message"));
				for (String question : file.getNamedOptions().isEmpty() ? questionsTo(file) : file.getNamedOptions().values().stream().flatMap(one -> questionsTo(one).stream()).toList())
					try (Statement statement = database.createStatement(); ResultSet rows = statement.executeQuery(question)) {
						if (!rows.next() && !question.contains("NULL"))
							wrong.add(at(example.file, example.line) + "no rows for " + question);
					} catch (SQLException refused) {
						wrong.add(at(example.file, example.line) + refused.getMessage() + " in " + question);
					}
			}
		}
		assertNothing(wrong);
	}

	/** Each field of a cube on its own: a dimension with the first measure, a measure day by day, a segment, a list for a filter. */
	private static List<String> questionsTo(CubeOptions cube) {
		List<String> measures = namesOf(cube.getMeasures());
		List<String> questions = new ArrayList<>();
		for (Map<String, Object> dimension : cube.getDimensions()) {
			if (!Boolean.FALSE.equals(dimension.get("visible")))
				questions.add(CubeSqlGenerator.generateSql(cube, List.of((String) dimension.get("name")), measures.subList(0, 1), "duckdb"));
			if (dimension.get("choices") != null)
				questions.add((String) dimension.get("choices"));
		}
		List<String> days = cube.getDimensions().stream().filter(one -> "time".equals(one.get("type"))).map(one -> one.get("name") + ".day").limit(1).toList();
		for (String measure : measures)
			questions.add(CubeSqlGenerator.generateSql(cube, days, List.of(measure), "duckdb"));
		for (String segment : namesOf(cube.getSegments()))
			questions.add(CubeSqlGenerator.generateSql(cube, days, measures, List.of(segment), "duckdb"));
		// Who asks, and what the dashboard says, is not known here.
		return questions.stream().map(question -> question.replaceAll("\\$\\{\\w+\\}", "NULL")).toList();
	}

	private static List<String> namesOf(List<Map<String, Object>> members) {
		return members.stream().map(one -> (String) one.get("name")).toList();
	}

	@Test
	@DisplayName("the reference has every key of a cube and every value it takes, and none that is not")
	void theReferenceHasTheKeys() throws Exception {
		Path page = docs(REFERENCE);
		List<String> wrong = new ArrayList<>();
		for (String heading : new TreeSet<>(KEYS_UNDER.keySet())) {
			Set<String> keys = new TreeSet<>(KEYS_UNDER.get(heading));
			keys.remove("name"); // it is in the parentheses
			compareNames(page, heading, keys, firstCells(page, heading, "`(\\w+)`").keySet(), wrong);
		}

		compareNames(page, "type of a dimension", CubeRules.DIMENSION_TYPES, codesIn(cell(page, "Dimensions", "type", 2)), wrong);
		compareNames(page, "order of a dimension", CubeRules.ORDERS, codesIn(cell(page, "Dimensions", "order", 2)), wrong);
		compareNames(page, "type of a measure", CubeRules.MEASURE_TYPES, codesIn(cell(page, "Measures", "type", 2)), wrong);
		compareNames(page, "format of a measure", CubeRules.FORMATS, codesIn(cell(page, "Measures", "format", 2)), wrong);
		compareNames(page, "relationship of a join", CubeRules.RELATIONSHIPS, codesIn(cell(page, "Joins", "relationship", 2)), wrong);
		String periods = "Shares, Running Totals and Earlier Periods";
		compareNames(page, "runningTotal", CubeRules.RUNNING_TOTALS, firstCells(page, periods, "runningTotal '(\\w+)'").keySet(), wrong);
		compareNames(page, "earlierBy", CubeRules.TIME_UNITS, codesIn(cell(page, periods, "earlierBy", 2)), wrong);
		compareNames(page, "operators of a condition", CubeRules.QUERY_OPERATORS, firstCells(page, "Dashboard Parameters", "`(\\w+)`").keySet(), wrong);

		Set<String> variables = new TreeSet<>(UserVariables.FIXED_NAMES);
		variables.add(CallerAttributes.PREFIX);
		compareNames(page, "variables", variables, firstCells(page, "Who Sees Which Rows", "`\\$\\{(dp_\\w+)").keySet(), wrong);
		compareNames(page, "values of dp_user_role", Stream.of(Role.values()).map(UserVariables::slugOf).toList(), codesIn(cell(page, "Who Sees Which Rows", "${dp_user_role}", 2)), wrong);

		Set<String> names = new TreeSet<>();
		JSON.valueToTree(new CubeOptions()).fieldNames().forEachRemaining(names::add);
		compareNames(page, "parse-dsl", names, firstCells(page, "For Developers: What parse-dsl Returns", "`(\\w+)`").keySet(), wrong);
		assertNothing(wrong);
	}

	@Test
	@DisplayName("the examples of a common task are sample cubes that use its keyword")
	void theExamplesOfATaskUseItsKeyword() throws Exception {
		Map<String, String> cubes = sampleCubes();
		String cards = Files.readString(CUBE_EXAMPLES);
		Path page = docs(REFERENCE);
		List<String> lines = Files.readAllLines(page);
		List<String> wrong = new ArrayList<>();
		int examples = 0;
		for (int line = lines.indexOf("# Common Tasks") + 1; !lines.get(line).startsWith("# "); line++) {
			Matcher example = Pattern.compile("<SampleCube id=\"([^\"]+)\">([^<]+)<").matcher(lines.get(line));
			while (example.find()) {
				examples++;
				if (!cards.contains("id=\"cube-" + example.group(1) + "-title\">" + example.group(2) + "<"))
					wrong.add(at(page, line + 1) + "no cube on the page of the examples is called " + example.group(2) + ".");
				for (String keyword : codesIn(lines.get(line).split("\\|")[2]))
					if (!Pattern.compile("(?m)(^|[;{])\\s*" + keyword + "\\b").matcher(cubes.getOrDefault(example.group(1), "")).find())
						wrong.add(at(page, line + 1) + example.group(2) + " does not use " + keyword + ".");
			}
		}
		assertFalse(examples == 0, "no examples under Common Tasks");
		assertNothing(wrong);
	}

	/** The text of each cube that ships as a sample, without its comments. A cube with no name of its own has the name of its file. */
	private static Map<String, String> sampleCubes() throws IOException {
		Map<String, String> cubes = new TreeMap<>();
		try (Stream<Path> files = Files.walk(Path.of(PRODUCT + "config/samples-cubes"))) {
			for (Path file : files.filter(one -> one.toString().endsWith("-cube-config.groovy")).toList())
				for (String cube : Files.readString(file).split("(?m)^(?=cube\\b)")) {
					Matcher name = Pattern.compile("\\Acube\\('([^']+)'\\)").matcher(cube);
					cubes.put(name.find() ? name.group(1) : file.getFileName().toString().replace("-cube-config.groovy", ""), cube.replaceAll("(?m)^\\s*//.*", ""));
				}
		}
		return cubes;
	}

	@Test
	@DisplayName("the first steps show the SQL that the product writes")
	void theFirstStepsShowTheSql() throws Exception {
		CubeOptions cube = CubeOptionsParser.parseGroovyCubeDslCode(blocksOf(docs(QUICKSTART), "groovy").get(0).text);
		assertEquals(CubeSqlGenerator.generateSql(cube, List.of("Country"), List.of("Revenue"), "duckdb").strip(), blocksOf(docs(QUICKSTART), "sql").get(0).text.strip());
	}

	/** What the first steps lead through, and the name of the sample database. */
	private static final List<String> SCREENS = List.of(
			FRONTEND + "/app/areas/top-menu-header/top-menu-header.template.html",
			FRONTEND + "/app/components/more-settings/more-settings.template.html",
			FRONTEND + "/app/areas/_configuration-crud/templates/_left-menu.ts",
			FRONTEND + "/app/areas/_configuration-crud/templates/cubes/tab-cube-definitions.ts",
			"src/main/java/com/flowkraft/reports/ReportsService.java");

	@Test
	@DisplayName("what the overview and the first steps click on is on the screen")
	void whatIsClickedIsOnTheScreen() throws Exception {
		Set<String> labels = labelsOn(SCREENS, "heading=\"([^\"]+)\"|connection\\.name = \"([^\"]+)\"|>([^<>{}]+)<");
		addAll(labels, "label '([^']+)'", blocksOf(docs(QUICKSTART), "groovy").get(0).text);

		// In the first steps all that is bold is on the screen; the overview has other bold words too.
		List<String> wrong = new ArrayList<>();
		compareLabels(QUICKSTART, BOLD, labels, wrong);
		compareLabels(QUICKSTART, "Database Connection\\*\\* \\| `([^`]+)`", labels, wrong);
		compareLabels(CUBES, "(?:[Cc]lick|[Oo]pen|[Tt]ick|built-in) " + BOLD, labels, wrong);
		assertNothing(wrong);
	}

	private static final String BOLD = "\\*\\*([^*]+)\\*\\*";

	private static void compareLabels(String name, String bold, Set<String> labels, List<String> wrong) throws IOException {
		Path page = docs(name);
		String text = Files.readString(page);
		Pattern.compile(bold).matcher(text).results().forEach(found -> {
			for (String label : found.group(1).split(" → "))
				if (!labels.contains(plain(label)))
					wrong.add(at(page, lineAt(text, found.start())) + "there is no \"" + label + "\" on the screen.");
		});
	}

	/** What these files and folders write on the screen: of a text that is translated, its English. */
	private static Set<String> labelsOn(List<String> screens, String... written) throws IOException {
		JsonNode texts = JSON.readTree(Path.of(FRONTEND, "assets/i18n/en.json").toFile());
		Set<String> labels = new TreeSet<>();
		for (String screen : screens)
			try (Stream<Path> files = Files.walk(Path.of(screen))) {
				for (Path file : files.filter(one -> one.toString().matches(".*\\.(html|java|groovy|svelte|tsx?)") && !one.toString().contains(".test.")).toList()) {
					String text = Pattern.compile("'([A-Z][A-Z0-9_-]*(?:\\.[A-Z0-9_-]+)+)'(?: \\| translate)?").matcher(Files.readString(file).replaceAll("<span class=\"badge[^>]*>[^<]*</span>", ""))
							.replaceAll(key -> Matcher.quoteReplacement("}}>" + texts.at("/" + key.group(1).replace('.', '/')).asText() + "<{{"));
					for (String label : written)
						addAll(labels, label, text);
				}
			}
		return labels;
	}

	private static void addAll(Set<String> labels, String label, String text) {
		Pattern.compile(label).matcher(text).results().forEach(found -> {
			for (int group = 1; group <= found.groupCount(); group++)
				if (found.group(group) != null)
					labels.add(plain(found.group(group)));
		});
	}

	private static String plain(String label) {
		return label.replace("&amp;", "&").replaceAll("(…|\\.\\.\\.|▾|&nbsp;)\\s*$", "").strip();
	}

	private static List<Example> blocksOf(Path page, String language) throws IOException {
		String text = Files.readString(page);
		return Pattern.compile("^ *```" + language + "\\b[^\\n]*\\n(.*?)^ *```", Pattern.MULTILINE | Pattern.DOTALL).matcher(text).results()
				.map(block -> new Example(page, lineAt(text, block.start(1)), block.group(1))).toList();
	}

	private static void compareNames(Path page, String what, Collection<String> wanted, Collection<String> listed, List<String> wrong) {
		Set<String> missing = new TreeSet<>(wanted);
		missing.removeAll(listed);
		if (!missing.isEmpty())
			wrong.add(at(page, 0) + what + ": " + missing + " is missing.");
		Set<String> gone = new TreeSet<>(listed);
		gone.removeAll(wanted);
		if (!gone.isEmpty())
			wrong.add(at(page, 0) + what + ": there is no " + gone + ".");
	}

	private static Set<String> codesIn(String text) {
		return Pattern.compile("`([\\w-]+)`").matcher(text).results().map(code -> code.group(1)).collect(Collectors.toCollection(TreeSet::new));
	}

	/** A cell of the row that begins with this word, in a table right under a heading. */
	private static String cell(Path page, String heading, String word, int column) throws IOException {
		boolean isUnder = false;
		for (String line : Files.readAllLines(page)) {
			if (line.matches("#+ .*"))
				isUnder = line.replaceFirst("#+ ", "").equals(heading);
			if (isUnder && line.matches("\\| *`" + Pattern.quote(word) + "[ `].*"))
				return line.split("\\|")[column];
		}
		throw new AssertionError("no row of " + word + " under " + heading + " in " + page);
	}

	// ── 6. The dashboards ────────────────────────────────────────────────────

	private static final String DASHBOARDS = "bi-analytics/dashboards.mdx";
	private static final String PERFORMANCE = "bi-analytics/performance-real-time.mdx";
	private static final String VALUES = "bi-analytics/web-components/values.mdx";
	private static final String WAREHOUSE = "bi-analytics/data-warehouse-olap.mdx";
	private static final String APPS = "bi-analytics/grails-next-apps.mdx";

	private static final String PRODUCT = "../../asbl/src/main/external-resources/db-template/";
	private static final String CANVAS = PRODUCT + "_apps/flowkraft/agora/ui-startpage/";
	private static final String ONLINE_SALES = PRODUCT + "config/samples-cubes/retail-ecommerce/online-sales-cube-config.groovy";
	private static final Path SALES_DASHBOARD = Path.of(PRODUCT + "config/samples/g-dashboard");
	private static final String E2E = "../../frend/reporting/e2e/";

	/** What the pages of the dashboards lead through. */
	private static final List<String> DASHBOARD_SCREENS = List.of(
			FRONTEND + "/app/areas/top-menu-header", FRONTEND + "/app/components/more-settings",
			FRONTEND + "/app/areas/_configuration", FRONTEND + "/app/areas/_configuration-crud/templates", FRONTEND + "/app/areas/_processing",
			FRONTEND + "/app/components/apps-manager", FRONTEND + "/app/components/starter-packs", FRONTEND + "/app/providers/samples.service.ts",
			CANVAS + "app/explore-data", CANVAS + "components/explore-data", CANVAS + "lib/explore-data",
			COMPONENTS + "/RbCubeRenderer.wc.svelte", COMPONENTS + "/RbParameters.wc.svelte", ONLINE_SALES);

	@Test
	@DisplayName("what is bold on the pages of the dashboards is on the screen")
	void whatIsBoldOnTheDashboardPagesIsOnTheScreen() throws Exception {
		Set<String> labels = labelsOn(DASHBOARD_SCREENS, "\"([A-Z][^\"\\n]*)\"", "'([A-Z][^'\\n]*)'", "`([A-Z][^`$(\\n]*)", "'\\d+\\. ([^'(\\n]+)", "[>}]([^<>{}]+)[<{]");
		List<String> wrong = new ArrayList<>();
		for (String page : List.of(DASHBOARDS, PERFORMANCE, VALUES))
			compareLabels(page, BOLD, labels, wrong);
		for (String page : List.of("bi-analytics/index.mdx", OVERVIEW, APPS)) { // they have other bold words too
			compareLabels(page, "(?i:click|open|tick|select|the) " + BOLD, labels, wrong);
			compareLabels(page, BOLD + " tab", labels, wrong);
		}
		assertNothing(wrong);
	}

	@Test
	@DisplayName("the page of the dashboards has every widget, chart and filter, and none that is not")
	void theDashboardPageHasEveryKind() throws Exception {
		Path page = docs(DASHBOARDS);
		String text = Files.readString(page);
		List<String> wrong = new ArrayList<>();
		String panels = "components/explore-data/config-panels/";
		compareNames(page, "widgets", listIn(panels + "VisualizeAs.tsx", "const TYPES", "label: \"([^\"]+)\""), firstCells(page, "Choose How to Show It", BOLD).keySet(), wrong);
		compareNames(page, "charts", listIn(panels + "ChartConfig.tsx", "const CHART_TYPES", "label: \"([^\"]+)\""), all(BOLD, lineWith(text, "A chart can be ").replaceFirst("\\. You pick.*", "")), wrong);
		compareNames(page, "filters", listIn("lib/explore-data/filter-kinds.ts", "const FILTER_KINDS", "label: \"([^\"]+)\""), firstCells(page, "Filters", BOLD).keySet(), wrong);

		String names = Files.readString(Path.of(CANVAS, "components/explore-data/widget-names.ts"));
		Set<String> elements = listIn("components/explore-data/SchemaBrowser.tsx", "activeTab === \"elements\" && (", "type: \"(\\w+)\"").stream()
				.map(type -> all("\\b" + type + ": \"([^\"]+)\"", names).iterator().next()).collect(Collectors.toCollection(TreeSet::new));
		compareNames(page, "UI elements", elements, all(BOLD, lineWith(text, "Four more are under ").split(" on the left: ")[1]), wrong);
		assertNothing(wrong);
	}

	@Test
	@DisplayName("the data patterns are the dashboards that are one, by their names")
	void theDataPatternsAreTheDashboardsThatAreOne() throws Exception {
		Set<String> patterns = new TreeSet<>();
		for (JsonNode demo : JSON.readTree(Path.of(PRODUCT + "config/samples/dashboard-demos.json").toFile()).findParents("pattern"))
			patterns.add(demo.get("id").asText() + " " + demo.get("title").asText());
		List<String> wrong = new ArrayList<>();
		// The same table stands on three pages.
		Set<String> tables = new TreeSet<>();
		for (Path page : List.of(docs(DASHBOARDS), docs("bi-analytics/index.mdx"), docs("bi-analytics/dashboard-examples/index.mdx"))) {
			String text = Files.readString(page);
			Set<String> listed = Pattern.compile("<SampleDashboard id=\"([^\"]+)\">([^<]+)<").matcher(text).results()
					.map(link -> "dd-" + link.group(1) + " " + link.group(2)).collect(Collectors.toCollection(TreeSet::new));
			compareNames(page, "data patterns", patterns, listed, wrong);
			tables.add(String.join("\n", text.lines().filter(line -> line.startsWith("| Data Pattern |") || line.contains("<SampleDashboard ")).toList()));
		}
		if (tables.size() > 1)
			wrong.add("The table of the data patterns is not the same on its three pages.");
		assertNothing(wrong);
	}

	/** The names in a list of the canvas' source, which begins with these words. */
	private static Set<String> listIn(String file, String from, String name) throws IOException {
		Matcher list = Pattern.compile(Pattern.quote(from) + ".*?\\n\\s*[\\]}](?:;| as)", Pattern.DOTALL).matcher(Files.readString(Path.of(CANVAS, file)));
		assertTrue(list.find(), "no " + from + " in " + file);
		return all(name, list.group());
	}

	@Test
	@DisplayName("the first dashboard is the sample Country Sales, which an e2e test builds the same way")
	void theFirstDashboardIsCountrySales() throws Exception {
		String text = Files.readString(docs(DASHBOARDS));
		int from = text.indexOf("\n## Your First Dashboard\n");
		String steps = text.substring(from, text.indexOf("\n## ", from + 1));
		String recipe = Files.readString(Path.of(E2E, "dashboard-demos/recipes/cube-country-sales.recipe.ts"));
		String cube = Files.readString(Path.of(ONLINE_SALES));

		// The page has the pictures of the tour, and the tour the words of what is clicked in them: all of its parts, in their order.
		JsonNode tour = new ObjectMapper().readTree(docs("../../public/images/docs/dashboard-demos/cube-country-sales/tour.json").toFile());
		List<String> parts = new ArrayList<>(), words = new ArrayList<>();
		for (JsonNode chapter : tour.get("chapters"))
			for (JsonNode shot : chapter.get("shots")) {
				String title = chapter.get("title").asText();
				if (!parts.contains(title))
					parts.add(title);
				shot.get("clicks").forEach(click -> words.add(click.asText().replaceAll("[*`]", "")));
			}
		List<String> wrong = new ArrayList<>();
		List<String> shown = Pattern.compile("<Shots of=\"([^\"]+)\" />").matcher(steps).results().map(found -> found.group(1)).toList();
		if (!shown.equals(parts))
			wrong.add(at(docs(DASHBOARDS), 0) + "the first dashboard shows " + shown + ", and its tour has " + parts + ".");

		List<String> said = new ArrayList<>();
		for (String member : all("(?:dimensions: \\[|measures: \\[|member: )'(\\w+)'", recipe))
			said.add(all("(?s)\\('" + member + "'\\) \\{\\s*label '([^']+)'", cube).iterator().next());
		for (String value : all("values: \\[([^\\]]+)\\]", recipe))
			said.addAll(List.of(value.replace("'", "").split(", ")));
		said.addAll(all("(?:currency|title): '([^']+)'", recipe));
		for (String column : all("column: '([^']+)'", recipe))
			said.add(column.substring(column.lastIndexOf('.') + 1) + " (under " + column.substring(0, column.lastIndexOf('.')) + ")");
		for (String one : said)
			if (words.stream().noneMatch(click -> click.contains(one)))
				wrong.add(at(docs(DASHBOARDS), 0) + "no picture of the first dashboard is about " + one + ", which the sample Country Sales has.");

		// Its numbers are the ones that test sees on the published dashboard.
		String test = Files.readString(Path.of(E2E, "specs/features/canvas-dashboard-demos.spec.ts"));
		for (String number : all("(€?\\d+(?:,\\d{3})+(?:\\.\\d+)?|€\\d[\\d,.]*\\d)", steps))
			if (!test.contains("'" + number + "'"))
				wrong.add(at(docs(DASHBOARDS), 0) + "no test sees " + number + " on Country Sales.");
		assertNothing(wrong);
	}

	@Test
	@DisplayName("what the pages show of the sample Sales Dashboard is in its files")
	void whatIsShownOfTheSampleIsInItsFiles() throws Exception {
		StringBuilder sample = new StringBuilder();
		try (Stream<Path> files = Files.list(SALES_DASHBOARD)) {
			for (Path file : files.sorted().toList())
				sample.append(Files.readString(file)).append('\n');
		}
		List<String> wrong = new ArrayList<>();
		for (Example code : blocksOf(docs(VALUES), "groovy"))
			if (!sample.toString().contains("\n" + code.text))
				wrong.add(at(code.file, code.line) + "this is not in the files of the sample.");
		for (Example html : blocksOf(docs(VALUES), "html"))
			for (String shown : all("(component-id=\"\\w+\"(?: field=\"\\w+\")?)", html.text))
				if (!sample.toString().contains(shown))
					wrong.add(at(html.file, html.line) + "the sample has no " + shown + ".");

		// The dashboard to paste is the sample's files, whole, for the report the page has the reader make. An e2e test
		// (reporting-dashboards.spec.ts) pastes the same files into the same tabs, and looks at the dashboard they give.
		int from = Files.readAllLines(docs(DASHBOARDS)).indexOf("## Fully Configure Every Aspect of the Dashboards");
		assertTrue(from > 0, "the section");
		List<String> pasted = new ArrayList<>();
		for (String language : List.of("groovy", "html"))
			for (Example code : blocksOf(docs(DASHBOARDS), language))
				if (code.line > from)
					pasted.add(code.text.strip());
		assertEquals(6, pasted.size(), "the script, the filters, the template and the looks of three components");
		for (String file : List.of("script.groovy", "report-parameters-spec.groovy", "tabulator-config.groovy", "chart-config.groovy", "pivot-config.groovy", "template.html"))
			if (!pasted.contains(Files.readString(SALES_DASHBOARD.resolve("g-dashboard-" + file)).replace("g-dashboard", "northwind-sales-dashboard").strip()))
				wrong.add(at(docs(DASHBOARDS), 0) + "no code of the Northwind Sales Dashboard is the whole g-dashboard-" + file + ".");
		assertNothing(wrong);
	}

	@Test
	@DisplayName("a value is written as the page of the values says")
	void aValueIsWrittenAsThePageSays() throws Exception {
		// How it is written is the components' own code, and their unit tests see each of these.
		String tests = Files.readString(Path.of(COMPONENTS, "../shared/number-format.test.ts")) + Files.readString(Path.of(COMPONENTS, "../shared/cell-format.test.ts"));
		List<String> wrong = new ArrayList<>();
		for (String attribute : List.of("format", "currency", "compact")) {
			String[] codes = lineWith(Files.readString(docs(VALUES)), "| `" + attribute + "` |").split("`");
			for (int i = 1; i < codes.length; i += 2)
				if (codes[i].matches(".*\\d.*") && !codes[i].equals("percent100") && !tests.contains("'" + codes[i] + "'"))
					wrong.add(at(docs(VALUES), 0) + attribute + ": no unit test of the components sees " + codes[i] + ".");
		}
		assertNothing(wrong);
	}

	/** What the page says of a table of the sample warehouse, asked from the one that ships. */
	private static final Map<String, String> COUNTED = Map.of(
			"fact_sales", "SELECT CAST(round(count(*), -3) AS INTEGER) FROM fact_sales",
			"dim_customer", "SELECT count(*), count(DISTINCT country) FROM dim_customer",
			"dim_product", "SELECT count(*), count(DISTINCT category_name) FROM dim_product",
			"dim_time", "SELECT count(*), min(year), max(year) FROM dim_time",
			"dim_employee", "SELECT count(*) FROM dim_employee");

	@Test
	@DisplayName("the sample warehouse, its files and its services are what the page of the warehouse says")
	void theWarehouseIsWhatThePageSays() throws Exception {
		Path page = docs(WAREHOUSE);
		String text = Files.readString(page);
		List<String> wrong = new ArrayList<>();
		try (Connection database = NorthwindFixture.readOnly(); Statement statement = database.createStatement()) {
			for (String table : all("`((?:dim|fact|vw)_\\w+)`", text))
				try (ResultSet row = statement.executeQuery(COUNTED.getOrDefault(table, "SELECT count(*) FROM " + table))) {
					row.next();
					Set<String> counted = new TreeSet<>();
					for (int column = 1; column <= row.getMetaData().getColumnCount(); column++)
						counted.add(row.getString(column));
					if (COUNTED.containsKey(table))
						compareNames(page, table, counted, all("(\\d+)", lineWith(text, "- `" + table + "` — ").replace(",", "")), wrong);
					if (!Files.exists(Path.of(PRODUCT, "db/dbt/models/marts", table + ".sql")))
						wrong.add(at(page, 0) + "dbt makes no " + table + ".");
				} catch (SQLException refused) {
					wrong.add(at(page, 0) + refused.getMessage());
				}
			// The SQL that is only shown, not run: it can be read.
			for (Example sql : blocksOf(pageOf("pivottables"), "sql"))
				try (ResultSet read = statement.executeQuery("SELECT json_serialize_sql('" + sql.text.replace("'", "''") + "')")) {
					read.next();
					if (JSON.readTree(read.getString(1)).get("error").asBoolean())
						wrong.add(at(sql.file, sql.line) + JSON.readTree(read.getString(1)).get("error_message").asText());
				}
		}
		for (String file : all("`(db/[\\w./-]+)`", text))
			if (!Files.exists(Path.of(PRODUCT, file)))
				wrong.add(at(page, 0) + "DataPallas ships no " + file + ".");

		String services = Files.readString(Path.of(PRODUCT, "db/docker-compose.yml"));
		for (String service : all("docker compose (?:run(?: --build)?|up -d) ([a-z-]+)", text)) {
			boolean isOff = services.contains("\n  # " + service + ":");
			if (!isOff && !services.contains("\n  " + service + ":"))
				wrong.add(at(page, 0) + "there is no service " + service + ".");
			else if (isOff != text.contains("off by default"))
				wrong.add(at(page, 0) + service + " is " + (isOff ? "off" : "on") + " by default.");
		}
		assertNothing(wrong);
	}

	/** The script of a widget, on the page about the canvas: the rest there is of the sample. */
	private static String ownScript() throws IOException {
		return blocksOf(docs(DASHBOARDS), "groovy").get(0).text;
	}

	@Test
	@DisplayName("the queries of the dashboard pages answer on the sample databases")
	void theQueriesOfTheDashboardPagesAnswer() throws Exception {
		List<Map<String, Object>> country = List.of(Map.of("id", "country", "type", "String"));
		List<Example> scripts = blocksOf(docs(PERFORMANCE), "groovy").stream().filter(example -> !ROOT.matcher(example.text).find()).toList();
		assertEquals(3, scripts.size(), "components, two databases, Redis");

		try (Connection duckDb = NorthwindFixture.readOnly(); Connection sqlite = DriverManager.getConnection("jdbc:sqlite:" + NorthwindFixture.sqliteFile())) {
			// In a widget a filter is ${country}, in a script :country. Nothing picked, its line is left out.
			List<Example> queries = blocksOf(docs(DASHBOARDS), "sql");
			String widget = "component('one') { ctx.reportData = query('''\n" + queries.get(1).text.replace("${country}", ":country") + "''') }";
			int[] places = new int[2];
			for (String picked : List.of("", "Germany")) {
				List<Map<String, Object>> rows = PublishedDataScript.run(widget, duckDb, Map.of("country", picked), country).get("one");
				assertEquals(List.of("category", "product", "units"), rows.isEmpty() ? List.of() : List.copyOf(rows.get(0).keySet()));
				places[picked.isEmpty() ? 0 : 1] = rows.stream().mapToInt(row -> ((Number) row.get("units")).intValue()).sum();
			}
			assertTrue(places[1] < places[0], "Germany sells less than all of them");

			// The Gantt chart: its HTML reads the columns of its query, and three of the orders are late.
			String html = blocksOf(docs(DASHBOARDS), "html").get(0).text;
			List<Map<String, Object>> orders = PublishedDataScript.run("component('orders') { ctx.reportData = query('''\n" + queries.get(0).text + "''') }", duckDb, Map.of(), List.of()).get("orders");
			assertEquals(12, orders.size());
			assertEquals(new TreeSet<>(orders.get(0).keySet()), new TreeSet<>(all("\\bo\\.(\\w+)", html)), "what the HTML reads");
			assertEquals(3, orders.stream().filter(order -> order.get("delivered_ts").toString().compareTo(order.get("due_ts").toString()) > 0).count(), "late");

			// The forecast: twelve months as they were, and three to come.
			Matcher script = Pattern.compile("(?s)((?:import [^\\n]+\\n)+)(.+)").matcher(ownScript());
			assertTrue(script.matches());
			List<Map<String, Object>> months = PublishedDataScript.run(script.group(1) + "component('months') { ctx.reportData = ({ ->\n" + script.group(2) + "\n})() }", duckDb, Map.of(), List.of()).get("months");
			assertEquals(15, months.size());
			for (int i = 0; i < 15; i++)
				assertTrue(((Number) months.get(i).get(i < 12 ? "revenue" : "forecast")).doubleValue() > 0, months.get(i).toString());

			// Every component answers, with the columns its chart or its table shows.
			Map<String, List<Map<String, Object>>> rows = PublishedDataScript.run(scripts.get(0).text, sqlite, Map.of(), List.of());
			List<String> wrong = new ArrayList<>();
			for (Example look : blocksOf(docs(PERFORMANCE), "groovy"))
				if (ROOT.matcher(look.text).find()) {
					String component = all("^\\w+\\('(\\w+)'\\)", look.text).iterator().next();
					Set<String> columns = rows.getOrDefault(component, List.of()).stream().flatMap(row -> row.keySet().stream()).collect(Collectors.toSet());
					for (String field : all("(?:field|labelField) ['\"](\\w+)['\"]", look.text))
						if (!columns.contains(field))
							wrong.add(at(look.file, look.line) + component + " has no column " + field + ": " + columns);
				}
			assertNothing(wrong);

			String another = "ctx.getConnection('rbt-sample-northwind-duckdb-4f2')";
			assertTrue(scripts.get(1).text.contains(another), "the other database is the sample");
			PublishedDataScript.run(scripts.get(1).text.replace(another + ", ", ""), duckDb, Map.of(), List.of())
					.forEach((component, answer) -> assertTrue(((Number) answer.get(0).get(component)).intValue() > 0, component));
		}
	}

	@Test
	@DisplayName("Redis is where the page says, and the script for it compiles")
	void redisIsWhereThePageSays() throws Exception {
		String page = Files.readString(docs(PERFORMANCE));
		String script = blocksOf(docs(PERFORMANCE), "groovy").stream().map(Example::text).filter(text -> text.contains("RedisClient")).findFirst().orElseThrow();
		new GroovyShell(getClass().getClassLoader(), Scripting.dataScriptConfiguration()).parse(script);

		String pack = Files.readString(Path.of(PRODUCT, "db/docker-compose.yml"));
		String port = all("\\$\\{REDIS_PORT:-(\\d+)}", pack).iterator().next();
		assertTrue(script.contains("redis://:" + all("requirepass \\$\\{REDIS_PASSWORD:-(\\w+)}", pack).iterator().next() + "@localhost:" + port + "'"), "the address in the script");
		assertTrue(page.contains("`" + all("(?s)\n  redis:\n.*?container_name: (\\S+)", pack).iterator().next() + ":" + port + "`"), "the address in Docker");
		assertTrue(Files.readString(Path.of(COMPONENTS, "../shared/auto-refresh.ts")).contains(all("(data-[a-z-]+)=", blocksOf(docs(PERFORMANCE), "html").get(0).text).iterator().next()), "the attribute that refreshes");
	}

	/** Every place where a text has this, by its first group. */
	private static Set<String> all(String pattern, String text) {
		return Pattern.compile(pattern).matcher(text).results().map(found -> found.group(1)).collect(Collectors.toCollection(TreeSet::new));
	}

	private static String lineWith(String text, String words) {
		return text.lines().filter(line -> line.contains(words)).findFirst().orElseThrow(() -> new AssertionError("no \"" + words + "\""));
	}

	// ── 7. Links, pictures and live demos ────────────────────────────────────

	@Test
	@DisplayName("every link, picture and live demo in the docs is there")
	void everyLinkLeadsSomewhere() throws Exception {
		List<String> wrong = new ArrayList<>();
		for (Path page : pages()) {
			String text = withoutCode(page);
			Matcher link = Pattern.compile("(?:\\]\\(|(?:href|src)=[\"'])((?:/docs|/images|#)[^)\"'\\s]*)").matcher(text);
			while (link.find()) {
				String[] address = link.group(1).split("#", 2);
				String path = address[0].replaceFirst("\\?.*", "");
				Path target = path.isEmpty() ? page : fileAt(path);
				if (target == null || address.length > 1 && !anchorsOf(target).contains(address[1]))
					wrong.add(at(page, lineAt(text, link.start())) + link.group(1) + " leads nowhere.");
			}
			// A demo that is not there shows nothing at all on the page, not even an error.
			Matcher demo = Pattern.compile("<DemoFrame\\s+id=\"([^\"]+)\"").matcher(text);
			while (demo.find())
				if (!Files.isDirectory(Path.of(SAMPLES).resolveSibling(demo.group(1))))
					wrong.add(at(page, lineAt(text, demo.start())) + "DataPallas ships no " + demo.group(1) + ".");
		}
		assertNothing(wrong);
	}

	@Test
	@DisplayName("every picture of the tours is there, and there is none that no tour shows")
	void theToursHaveTheirPictures() throws Exception {
		Path tours = Path.of(SITE, "public/images/docs/dashboard-demos");
		Set<String> shown = new TreeSet<>(), there = new TreeSet<>();
		try (Stream<Path> files = Files.walk(tours)) {
			for (Path file : files.filter(Files::isRegularFile).toList())
				if (file.endsWith("tour.json"))
					shown.addAll(all("\"(/images/[^\"]+)\"", Files.readString(file)));
				else
					there.add("/images/docs/dashboard-demos/" + tours.relativize(file).toString().replace('\\', '/'));
		}
		List<String> wrong = new ArrayList<>();
		compareNames(tours, "pictures", shown, there, wrong);
		assertNothing(wrong);
	}

	@Test
	@DisplayName("every link from the product to the docs leads somewhere")
	void everyLinkOfTheProductLeadsSomewhere() throws Exception {
		List<String> wrong = new ArrayList<>();
		for (String folder : List.of("../../README.md", "src/main", FRONTEND, PRODUCT))
			try (Stream<Path> files = Files.walk(Path.of(folder))) {
				for (Path file : files.filter(one -> one.toString().matches(".*\\.(md|java|groovy|html|json|tsx?)") && !one.toString().contains("node_modules")).toList()) {
					String text = Files.readString(file, StandardCharsets.ISO_8859_1);
					Matcher link = Pattern.compile("datapallas\\.com(/docs/[\\w/.-]*\\w)(?:#([\\w-]+))?").matcher(text);
					while (link.find()) {
						Path target = fileAt(link.group(1));
						// The pages of some demos have new names, and a redirect from the old ones.
						if (!link.group(1).contains("/dashboard-examples/") && (target == null || link.group(2) != null && !anchorsOf(target).contains(link.group(2))))
							wrong.add(file.normalize() + ":" + lineAt(text, link.start()) + ": " + link.group() + " leads nowhere.");
					}
				}
			}
		assertTrue(wrong.isEmpty(), () -> "Put this right in the product:\n" + String.join("\n", wrong) + "\n");
	}

	/** The page or the file at an address of the website, or null. */
	private static Path fileAt(String path) {
		return Stream.of("content" + path + ".mdx", "content" + path + "/index.mdx", "public" + path)
				.map(one -> Path.of(SITE, one)).filter(Files::isRegularFile).findFirst().orElse(null);
	}

	/** Where a link to a part of this page may lead: its headings, by the names the website gives them, and what has a name of its own. */
	private static Set<String> anchorsOf(Path page) throws IOException {
		Set<String> anchors = new TreeSet<>(Set.of("")); // "#" alone is the top of the page
		String text = withoutCode(page);
		Pattern.compile("^#{1,6} +(.+?) *$", Pattern.MULTILINE).matcher(text).results().forEach(heading -> {
			String anchor = heading.group(1).replaceAll("\\[([^\\]]*)]\\([^)]*\\)", "$1").toLowerCase().replaceAll("[^\\p{L}\\p{N}_ -]", "").replace(' ', '-');
			String first = anchor;
			for (int again = 1; !anchors.add(anchor); again++)
				anchor = first + "-" + again;
		});
		addAll(anchors, "\\b(?:id|anchor)=\"([^\"]+)\"", text);
		return anchors;
	}

	/** The text of a page with blanks for its code, so that every line is where it was. */
	private static String withoutCode(Path page) throws IOException {
		return Pattern.compile("^ *```.*?^ *```", Pattern.MULTILINE | Pattern.DOTALL).matcher(Files.readString(page)).replaceAll(code -> code.group().replaceAll("[^\\n]", " "));
	}

	// ─────────────────────────────────────────────────────────────────────────

	private static Path docs(String page) {
		return Path.of(SITE, "content/docs", page);
	}

	private static List<Path> pages() throws IOException {
		try (Stream<Path> files = Files.walk(docs(""))) {
			return files.filter(file -> file.toString().endsWith(".mdx")).sorted().toList();
		}
	}

	private static Path pageOf(String page) {
		return docs("bi-analytics/web-components/" + page + ".mdx");
	}

	private static int lineAt(String text, int place) {
		return 1 + (int) text.substring(0, place).chars().filter(c -> c == '\n').count();
	}

	private static String at(Path file, int line) {
		return Path.of(SITE).relativize(file) + (line > 0 ? ":" + line : "") + ": ";
	}

	/** All that is wrong at once, a line each. */
	private static void assertNothing(List<String> wrong) {
		assertTrue(wrong.isEmpty(), () -> "Put this right on the website:\n" + String.join("\n", wrong) + "\n");
	}
}
