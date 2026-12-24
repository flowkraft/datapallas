package com.flowkraft.reporting.dsl.chart;

import com.flowkraft.reporting.dsl.common.DslCheck;
import com.flowkraft.reporting.dsl.common.Takes;

import groovy.lang.Script;
import groovy.lang.Closure;

import java.util.*;

/**
 * Groovy DSL base for parsing Chart.js options.
 *
 * DESIGN PRINCIPLES:
 * 1. This DSL is the MINIMUM POSSIBLE wrapper over the EXACT SAME Chart.js API.
 *    Every keyword (type, data, datasets, options, plugins, scales, responsive,
 *    maintainAspectRatio, backgroundColor, borderColor, tension, fill, etc.) maps
 *    1:1 to chartjs.org — no invented concepts, no renamed properties, no wrapper objects.
 * 2. Only where provably necessary do we deviate from Chart.js's JSON structure:
 *    - 'labelField' on the data block (DSL-specific: maps a reportData column to labels,
 *      since Chart.js has no concept of column binding)
 *    - 'field' on each dataset (DSL-specific: maps a reportData column to dataset values,
 *      since Chart.js has no concept of column binding)
 *    - Groovy closures for nested structures like options { plugins { title { ... } } }
 *    Such deviations are kept to the absolute minimum.
 * 3. Both chart-level and dataset-level use methodMissing catch-alls so that ANY current
 *    or future Chart.js property works automatically without code changes here.
 * 4. The output of getOptions() is a Map shaped 1:1 like Chart.js's constructor
 *    config object — {@code { type, data: { labelField, seriesField, datasets },
 *    options }}. Single source of truth: see
 *    {@link #buildOptionsMap}.
 *
 * Usage:
 *   chart {
 *     type 'bar'
 *     data {
 *       labelField 'month'
 *       datasets {
 *         dataset { field 'revenue'; label 'Revenue'; backgroundColor '#4e79a7' }
 *       }
 *     }
 *     sort 'largest'; topN 10; others true            // its order, how many of them, the rest as one
 *     format 'currency'; currency 'EUR'; decimals 0   // on the axes, in the tooltips and in the labels
 *     options { plugins { title { display true; text 'Report' } } }
 *   }
 */
/**
 * <h2>ChartOptionsScript — chart DSL parser, block form only.</h2>
 *
 * <p>See {@link com.flowkraft.reporting.dsl.common.DSLPrinciplesReadme#iAmImportantReadme()}
 * for full DSL architecture principles + chart-specific GOOD/BAD examples.
 * Static init below compile-pins this class to that readme.
 *
 * <p><b>Important:</b> {@code labelField}, {@code seriesField}, and
 * {@code datasets { dataset { ... } }} live only inside the {@code data { }} block.
 *
 * <h2>Unknown chart-level keys are kept, and said out loud</h2>
 *
 * <p>Principle 3 above is why a chart-level name the DSL does not know still works: it goes into
 * {@code options}, where a future Chart.js property belongs. The cost showed up as a defect (D3):
 * {@code chart('x') { type 'bar'; title '...'; xField 'Channel'; yFields 'Orders' }} parsed without
 * complaint, produced no dataset at all, and drew an empty axis - every one of those three names is
 * a Chart.js option that Chart.js itself ignores. Nothing told the author.
 *
 * <p>So each such name is also recorded in {@link #getWarnings()}, with what the DSL wanted instead
 * where the mistake is a known one. They are warnings and never errors: the key is still put where
 * it was put before, so nothing that parses today parses differently, and a property Chart.js gains
 * tomorrow still works with no change here - it just says so.
 */
public abstract class ChartOptionsScript extends Script {

    static { com.flowkraft.reporting.dsl.common.DSLPrinciplesReadme.iAmImportantReadme(); }

	// ── Single source of truth for parsing chart DSL ──
	// Both the unnamed `chart { ... }` and named `chart('id') { ... }` forms
	// dispatch their closure body to a NamedChartDelegate — the ONE class that
	// owns all setters, methodMissing, and the data{}/options{} sub-delegates.
	// Per DSLPrinciplesReadme Principle 2 (DRY): no parallel parser surfaces.

	/** Captures the unnamed default {@code chart { ... }} block, if present. */
	private NamedChartDelegate unnamedDelegate;

	/** Named blocks: id → options map (populated by {@link #chart(String, Closure)}). */
	private final Map<String, Map<String, Object>> namedOptions = new LinkedHashMap<>();

	/** Named blocks: id → the chart-level names that block used and the DSL does not know. */
	private final Map<String, List<Map<String, Object>>> namedWarnings = new LinkedHashMap<>();

	// DSL root — unnamed (default)
	@Takes(block = NamedChartDelegate.class, instead = { "title: options { plugins { title { display true; text '…' } } }", "xField: data { labelField '…' }", "yField: data { datasets { dataset { field '…' } } }",
			"yFields: data { datasets { dataset { field '…' } } }" })
	public void chart(Closure<?> body) {
		NamedChartDelegate delegate = new NamedChartDelegate();
		body.setDelegate(delegate);
		body.setResolveStrategy(Closure.DELEGATE_FIRST);
		body.call();
		this.unnamedDelegate = delegate;
	}

	// DSL root — named block for aggregator reports
	public void chart(String id, Closure<?> body) {
		NamedChartDelegate delegate = new NamedChartDelegate();
		body.setDelegate(delegate);
		body.setResolveStrategy(Closure.DELEGATE_FIRST);
		body.call();
		namedOptions.put(id, delegate.getOptions());
		namedWarnings.put(id, delegate.warningsFor(id));
	}

	/** Return final options map for the unnamed form (empty if none was declared). */
	public Map<String, Object> getOptions() {
		return unnamedDelegate != null ? unnamedDelegate.getOptions() : new LinkedHashMap<>();
	}

	/**
	 * What the unnamed {@code chart { ... }} block wrote that this DSL does not know, each
	 * {@code {chart, block, key, level, message}} - the same shape the cube DSL's warnings have, so
	 * whatever shows one can show the other.
	 *
	 * <p>Deliberately not part of {@link #getOptions()}: that map is emitted back as DSL code and
	 * has to round-trip byte for byte, and a warning is something said about the code, not part of
	 * it.
	 */
	public List<Map<String, Object>> getWarnings() {
		return unnamedDelegate != null ? unnamedDelegate.warningsFor("") : new ArrayList<>();
	}

	/** The same, per named {@code chart('id') { ... }} block. */
	public Map<String, List<Map<String, Object>>> getNamedWarnings() {
		return namedWarnings;
	}

	/**
	 * Build the canonical chart Map from a delegate's parsed state. SINGLE
	 * SOURCE OF TRUTH per DSLPrinciplesReadme Principle 2 (DRY): both the
	 * top-level {@code chart { ... }} form and the named
	 * {@code chart('id') { ... }} form route through this helper so the
	 * emitted shape cannot drift.
	 *
	 * <p>Canonical shape per the README (Chart section):
	 * {@code { type, sort, format, ..., options, data: { labelField, seriesField, datasets } }}.
	 * labelField/seriesField/datasets live inside the nested {@code data { }}
	 * block (Chart.js shape), never at the top level.
	 */
	private static Map<String, Object> buildOptionsMap(
			String type, String labelField, String seriesField,
			Map<String, Object> options, List<Map<String, Object>> datasets,
			Map<String, Object> settings) {
		Map<String, Object> out = new LinkedHashMap<>();
		if (type != null) out.put("type", type);
		out.putAll(settings);
		if (!options.isEmpty()) out.put("options", new LinkedHashMap<>(options));
		if (labelField != null || seriesField != null || !datasets.isEmpty()) {
			Map<String, Object> data = new LinkedHashMap<>();
			if (labelField != null) data.put("labelField", labelField);
			if (seriesField != null) data.put("seriesField", seriesField);
			if (!datasets.isEmpty()) data.put("datasets", new ArrayList<>(datasets));
			out.put("data", data);
		}
		return out;
	}

	/** Return named options map (id → options) for aggregator reports */
	public Map<String, Map<String, Object>> getNamedOptions() {
		return namedOptions;
	}

	/**
	 * What to say about one chart-level name the DSL does not know.
	 *
	 * <p>The three named here are the ones that were actually written (D3, the Country Sales Dashboard sample's "Orders by
	 * Channel" chart, which drew an empty axis): each of them has a place in this DSL, and the
	 * message is that place rather than a complaint. Anything else gets the general sentence, which
	 * is still enough to see that a key is doing nothing.
	 */
	static String unknownKeyMessage(String key) {
		switch (key) {
		case "title":
			return "title is not a chart-level key: a chart's title is "
					+ "options { plugins { title { display true; text '...' } } }. It was kept as a "
					+ "Chart.js option, where Chart.js ignores it, so the chart has no title.";
		case "xField":
			return "xField is not a chart-level key: the column the labels come from is "
					+ "data { labelField '...' }. It was kept as a Chart.js option, where Chart.js "
					+ "ignores it.";
		case "yField":
		case "yFields":
			return key + " is not a chart-level key: the columns a chart plots are "
					+ "data { datasets { dataset { field '...' } } }. It was kept as a Chart.js "
					+ "option, where Chart.js ignores it, so this chart plots nothing.";
		default:
			return key + " is not a chart-level key of this DSL. It was kept as a Chart.js option, "
					+ "which is right for a Chart.js property and does nothing at all for a name "
					+ "Chart.js has not got either.";
		}
	}

	@Override
	public Object run() { return null; }

	// ═══════════════════════════════════════════════════════════════════════════
	// Inner classes
	// ═══════════════════════════════════════════════════════════════════════════

	/**
	 * Chart.js data { } block delegate: the column the labels come from, the column that splits
	 * rows into series, and the datasets.
	 */
	private static class DataDelegate {
		String labelField;
		String seriesField;
		final List<Map<String, Object>> datasets = new ArrayList<>();

		@Takes(columns = true)
		public void labelField(String f) { this.labelField = f; }
		@Takes(columns = true)
		public void seriesField(String f) { this.seriesField = f; }

		@Takes(block = DatasetsContainer.class)
		public void datasets(Closure<?> body) {
			DatasetsContainer dc = new DatasetsContainer();
			body.setDelegate(dc);
			body.setResolveStrategy(Closure.DELEGATE_FIRST);
			body.call();
			datasets.addAll(dc.getDatasets());
		}
	}

	/**
	 * Container for multiple dataset definitions.
	 * Mirrors Chart.js datasets: [ {}, {}, ... ]
	 * Like columns { column { } } in the Tabulator DSL.
	 */
	private static class DatasetsContainer {
		private final List<Map<String, Object>> datasets = new ArrayList<>();

		@Takes(block = DatasetDelegate.class, listed = "chart.dataset")
		public void dataset(Closure<?> body) {
			Map<String, Object> ds = new LinkedHashMap<>();
			DatasetDelegate d = new DatasetDelegate(ds);
			body.setDelegate(d);
			body.setResolveStrategy(Closure.DELEGATE_FIRST);
			body.call();
			datasets.add(ds);
		}

		List<Map<String, Object>> getDatasets() { return datasets; }
	}

	/**
	 * Dataset delegate — thin wrapper over Chart.js dataset properties.
	 * Only 'field' is DSL-specific (maps a reportData column to dataset values).
	 * Every other property (label, backgroundColor, borderColor, type, yAxisID,
	 * borderWidth, fill, tension, pointRadius, etc.) passes through to Chart.js
	 * via methodMissing — no explicit methods, no invented abstractions.
	 */
	private static class DatasetDelegate {
		private final Map<String, Object> map;

		DatasetDelegate(Map<String, Object> map) { this.map = map; }

		// The one DSL-specific property: which reportData column to plot
		@Takes(columns = true)
		public void field(String f) { map.put("field", f); }

		// Catch-all: any Chart.js dataset property works automatically
		public void methodMissing(String name, Object args) {
			map.put(name, valueOf(args));
		}
	}

	/** What stands after a word: one value, or several as a list ({@code borderDash 6, 4}). */
	private static Object valueOf(Object args) {
		Object[] all = (Object[]) args;
		return all.length == 1 ? all[0] : new ArrayList<>(Arrays.asList(all));
	}

	/**
	 * Nested map delegate that handles closures recursively for deep options like:
	 * options { plugins { title { display true } } }
	 */
	private static class NestedMapDelegate {
		private final Map<String, Object> map;

		NestedMapDelegate(Map<String, Object> map) { this.map = map; }

		public Object methodMissing(String name, Object args) {
			Object value = valueOf(args);
			if (value instanceof Closure<?> body) {
				Map<String, Object> subMap = new LinkedHashMap<>();
				body.setDelegate(new NestedMapDelegate(subMap));
				body.setResolveStrategy(Closure.DELEGATE_FIRST);
				body.call();
				map.put(name, subMap);
			} else {
				map.put(name, value);
			}
			return null;
		}
	}

	/**
	 * Delegate for named chart blocks — captures options independently
	 * so multiple named blocks don't interfere with each other or the unnamed default.
	 */
	private static class NamedChartDelegate {
		/** What this block wrote that does nothing: the keyword and the sentence that says so, as written. */
		private final List<String[]> complaints = new ArrayList<>();
		private String type = null;
		private String labelField = null;
		private String seriesField = null;
		/**
		 * The chart's own settings by their keywords, in the order they are written: what a chart of a
		 * report's rows needs and Chart.js, which is given a finished picture, has no word for.
		 */
		private final Map<String, Object> settings = new LinkedHashMap<>();
		private Map<String, Object> options = new LinkedHashMap<>();
		private final List<Map<String, Object>> datasets = new ArrayList<>();

		@Takes(listed = "chart.type")
		public void type(String t) { this.type = t; }

		/** A click on a bar selects what its label stands for, as a pick in a slicer does. */
		public void clicksFilter(boolean on) { settings.put("clicksFilter", on); }
		/** One of the named color sets. */
		@Takes(listed = "chart.palette")
		public void palette(String id) { settings.put("palette", id); }

		@Takes(listed = "chart.format")
		public void format(String name) { settings.put("format", name); }
		@Takes("currency")
		public void currency(String code) { settings.put("currency", code); }
		@Takes("0..10")
		public void decimals(int count) { settings.put("decimals", count); }
		public void compact(boolean on) { settings.put("compact", on); }

		/** The order along the axis; left out, it is the order of the rows. */
		@Takes("'largest' 'smallest' 'name'")
		public void sort(String order) { oneOf("sort", order); }
		/** How many of them are drawn, the first ones in that order. */
		@Takes("1..")
		public void topN(int count) { settings.put("topN", count); }
		/** Adds the ones after {@code topN} up and draws them as one more, "Other". */
		public void others(boolean on) { settings.put("others", on); }

		/** The series stand on each other instead of side by side. */
		public void stacked(boolean on) { settings.put("stacked", on); }
		/** {@code stacked 'percent'}: on each other, each as its share of the whole. */
		@Takes("'percent'")
		public void stacked(String how) { oneOf("stacked", how); }

		/** Writes the numbers on the chart itself, and the names on the points of a scatter or a bubble chart. */
		public void valueLabels(boolean on) { settings.put("valueLabels", on); }
		/** What is written on the slices of a pie and on the steps of a funnel. */
		@Takes("'number' 'percent' 'both'")
		public void valueLabels(String what) { oneOf("valueLabels", what); }

		/** The bar at the end of a waterfall where all its steps end: it is there unless this is false. */
		public void total(boolean on) { settings.put("total", on); }
		/** What that bar is called. */
		public void total(String name) { settings.put("total", name); }

		/** A straight line through the points of a scatter or a bubble chart. */
		public void trendLine(boolean on) { settings.put("trendLine", on); }

		/** The number to reach, drawn as a line across the chart. */
		public void goal(Number number) { settings.put("goal", number); }
		/** The column with the number to reach, one for each label. */
		@Takes(columns = true)
		public void goalField(String column) { settings.put("goalField", column); }
		/** What the goal is called in the legend and in the tooltips. */
		public void goalLabel(String text) { settings.put("goalLabel", text); }

		/** The column that says how large each bubble of a bubble chart is. */
		@Takes(columns = true)
		public void bubbleSizeField(String column) { settings.put("bubbleSizeField", column); }

		/** How the values that name the bars or the series are written, by column: {@code order_ts { dateUnit 'day-of-week' }} is Monday
		 *  for a 1. */
		@Takes(listed = "cell", columns = true)
		public void columnFormats(Closure<?> body) {
			Map<String, Object> formats = new LinkedHashMap<>();
			body.setDelegate(new NestedMapDelegate(formats));
			body.setResolveStrategy(Closure.DELEGATE_FIRST);
			body.call();
			columnFormats(formats);
		}
		public void columnFormats(Map<String, Object> formats) { settings.put("columnFormats", formats); }

		/** Keeps a setting that is one of a few words; another word is left out, and said. */
		private void oneOf(String key, String word) {
			Set<String> words = DslCheck.wordsOf(NamedChartDelegate.class, key);
			if (words.contains(word))
				settings.put(key, word);
			else
				complaints.add(new String[] { key, key + " '" + word + "' is left out: it is one of '"
						+ String.join("', '", words) + "'." });
		}

		@Takes(listed = "chart.options")
		public void options(Closure<?> body) {
			NestedMapDelegate d = new NestedMapDelegate(options);
			body.setDelegate(d);
			body.setResolveStrategy(Closure.DELEGATE_FIRST);
			body.call();
		}

		// data block (Chart.js aligned)
		@Takes(block = DataDelegate.class)
		public void data(Closure<?> body) {
			DataDelegate dd = new DataDelegate();
			body.setDelegate(dd);
			body.setResolveStrategy(Closure.DELEGATE_FIRST);
			body.call();
			if (dd.labelField != null) this.labelField = dd.labelField;
			if (dd.seriesField != null) this.seriesField = dd.seriesField;
			this.datasets.addAll(dd.datasets);
		}

		public Object methodMissing(String name, Object args) {
			// Kept exactly where it was kept before - a Chart.js property this DSL has never heard of
			// is still a Chart.js property. What is new is that the author is told (see the class
			// javadoc, "Unknown chart-level keys are kept, and said out loud").
			this.options.put(name, valueOf(args));
			this.complaints.add(new String[] { name, unknownKeyMessage(name) });
			return null;
		}

		/** One warning per chart-level name the DSL does not know and per word it does not take. */
		List<Map<String, Object>> warningsFor(String chartId) {
			List<Map<String, Object>> out = new ArrayList<>();
			for (String[] complaint : complaints) {
				Map<String, Object> warning = new LinkedHashMap<>();
				warning.put("chart", chartId == null ? "" : chartId);
				warning.put("block", "chart");
				warning.put("key", complaint[0]);
				warning.put("level", "warning");
				warning.put("message", complaint[1]);
				out.add(warning);
			}
			return out;
		}

		public Map<String, Object> getOptions() {
			// Routes through the same canonical-shape builder as the top-level
			// `chart { ... }` form — see ChartOptionsScript.buildOptionsMap.
			return buildOptionsMap(type, labelField, seriesField, options, datasets, settings);
		}
	}
}
