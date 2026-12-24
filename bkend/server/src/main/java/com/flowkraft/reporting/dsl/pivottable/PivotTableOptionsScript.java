package com.flowkraft.reporting.dsl.pivottable;

import com.flowkraft.reporting.dsl.common.Takes;

import groovy.lang.Script;
import groovy.lang.Closure;

import java.util.*;

/**
 * <h2>PivotTableOptionsScript — pivot DSL parser, block form only.</h2>
 *
 * <pre>
 * pivotTable('salesByRegion') {
 *   rows 'region', 'country'
 *   cols 'year'
 *   values 'revenue'
 *   aggregation 'sum'
 *   type 'heatmap'
 *   rowOrder 'key_a_to_z'
 *   colOrder 'key_a_to_z'
 *   rowTotals false
 *   colTotals false
 *   subtotals true
 *   fieldList false
 *   columnTitles {
 *     revenue 'Revenue, all channels'
 *   }
 *   columnFormats {
 *     revenue { format 'currency'; decimals 0 }
 *   }
 *   currency 'EUR'
 *   exclude {
 *     status 'Inactive', 'Pending'
 *   }
 *   table 'sales_view'
 *   options {
 *     hiddenAttributes 'internal_id'
 *     menuLimit 500
 *     sorters { quarter 'Q1', 'Q2', 'Q3', 'Q4' }
 *   }
 * }
 * </pre>
 *
 * <p>{@code aggregation} and {@code type} take words ({@code 'sum'}, {@code 'countUnique'};
 * {@code 'table'}, {@code 'heatmap'}, {@code 'groupedColumnChart'}). Without an {@code aggregation} each value is
 * summed up the way that tells the truth about it. {@code fieldList false} shows the table alone, without the lists of
 * fields a reader rearranges it with. {@code columnTitles} and {@code columnFormats} say, per field, what it is called
 * and how it is written, in the words of a table's column. {@code exclude} names, per
 * field, the values left out. Fields whose names are more than one word are written as a map:
 * {@code columnTitles(['Total amount': 'Revenue'])}. {@code options} holds the pivot's own tuning (hidden fields, menu limit,
 * sort orders, derived fields).
 *
 * <p>See {@link com.flowkraft.reporting.dsl.common.DSLPrinciplesReadme#iAmImportantReadme()}
 * for the DSL principles and pivot GOOD/BAD examples. The static init below compile-pins this
 * class to that readme.
 */
public abstract class PivotTableOptionsScript extends Script {

    static { com.flowkraft.reporting.dsl.common.DSLPrinciplesReadme.iAmImportantReadme(); }

	// Both `pivotTable { ... }` and `pivotTable('id') { ... }` hand their body to one
	// NamedPivotTableDelegate, the one class that knows the pivot's keywords.

	/** Captures the unnamed default {@code pivotTable { ... }} block, if present. */
	private NamedPivotTableDelegate unnamedDelegate;

	/** Named blocks: id → options map (populated by {@link #pivotTable(String, Closure)}). */
	private final Map<String, Map<String, Object>> namedOptions = new LinkedHashMap<>();

	// DSL root — unnamed (default)
	@Takes(block = NamedPivotTableDelegate.class)
	public void pivotTable(Closure<?> body) {
		NamedPivotTableDelegate delegate = new NamedPivotTableDelegate();
		runWith(body, delegate);
		this.unnamedDelegate = delegate;
	}

	// DSL root — named block, one per pivot of a report with several components
	public void pivotTable(String id, Closure<?> body) {
		NamedPivotTableDelegate delegate = new NamedPivotTableDelegate();
		runWith(body, delegate);
		namedOptions.put(id, delegate.getOptions());
	}

	/** Return final options map for the unnamed form (empty if none was declared). */
	public Map<String, Object> getOptions() {
		return unnamedDelegate != null ? unnamedDelegate.getOptions() : new LinkedHashMap<>();
	}

	/** Return named options map (id → options), one per named pivot */
	public Map<String, Map<String, Object>> getNamedOptions() {
		return namedOptions;
	}

	@Override
	public Object run() { return null; }

	private static void runWith(Closure<?> body, Object delegate) {
		body.setDelegate(delegate);
		body.setResolveStrategy(Closure.DELEGATE_FIRST);
		body.call();
	}

	/** One value, or the values of a varargs call as a list ({@code sorters { q 'Q1', 'Q2' } }). */
	private static Object valueOf(Object[] args) {
		return args.length == 1 ? args[0] : new ArrayList<>(Arrays.asList(args));
	}

	// ═══════════════════════════════════════════════════════════════════════════
	// Inner classes
	// ═══════════════════════════════════════════════════════════════════════════

	/**
	 * {@code exclude { status 'Inactive', 'Pending' }}: each line names a field, then the values
	 * of it left out of the pivot.
	 */
	private static class ExcludeDelegate {
		private final Map<String, List<String>> exclude;

		ExcludeDelegate(Map<String, List<String>> exclude) { this.exclude = exclude; }

		public Object methodMissing(String field, Object args) {
			List<String> values = exclude.computeIfAbsent(field, f -> new ArrayList<>());
			for (Object arg : (Object[]) args) {
				if (arg instanceof Collection<?> many) {
					many.forEach(value -> values.add(String.valueOf(value)));
				} else {
					values.add(String.valueOf(arg));
				}
			}
			return null;
		}
	}

	/** {@code options { ... }}: any name, a value, a list of values or a nested block. */
	private static class NestedMapDelegate {
		private final Map<String, Object> map;

		NestedMapDelegate(Map<String, Object> map) { this.map = map; }

		public Object methodMissing(String name, Object args) {
			Object[] arr = (Object[]) args;
			if (arr.length == 1 && arr[0] instanceof Closure<?> body) {
				Map<String, Object> subMap = new LinkedHashMap<>();
				runWith(body, new NestedMapDelegate(subMap));
				map.put(name, subMap);
			} else if (arr.length > 0) {
				map.put(name, valueOf(arr));
			}
			return null;
		}
	}

	/** The keywords of one pivot block, named or not. */
	private static class NamedPivotTableDelegate {
		private final List<String> rows = new ArrayList<>();
		private final List<String> cols = new ArrayList<>();
		private final List<String> values = new ArrayList<>();
		private String aggregation = null;
		private String type = null;
		private String rowOrder = null;
		private String colOrder = null;
		private Boolean rowTotals = null;
		private Boolean colTotals = null;
		private Boolean subtotals = null;
		private Boolean fieldList = null;
		private final Map<String, Object> columnTitles = new LinkedHashMap<>();
		private final Map<String, Object> columnFormats = new LinkedHashMap<>();
		private String currency = null;
		private final Map<String, List<String>> exclude = new LinkedHashMap<>();
		private String table = null;
		private final Map<String, Object> options = new LinkedHashMap<>();

		@Takes(columns = true)
		public void rows(String... fields) { rows.addAll(Arrays.asList(fields)); }
		@Takes(columns = true)
		public void cols(String... fields) { cols.addAll(Arrays.asList(fields)); }
		@Takes(columns = true)
		public void values(String... fields) { values.addAll(Arrays.asList(fields)); }
		@Takes(listed = "pivot.aggregation")
		public void aggregation(String word) { this.aggregation = word; }
		@Takes(listed = "pivot.type")
		public void type(String word) { this.type = word; }
		@Takes(listed = "pivot.order")
		public void rowOrder(String order) { this.rowOrder = order; }
		@Takes(listed = "pivot.order")
		public void colOrder(String order) { this.colOrder = order; }
		public void rowTotals(boolean show) { this.rowTotals = show; }
		public void colTotals(boolean show) { this.colTotals = show; }
		public void subtotals(boolean show) { this.subtotals = show; }
		public void fieldList(boolean show) { this.fieldList = show; }
		@Takes(listed = "pivot.columnTitle", columns = true)
		public void columnTitles(Closure<?> body) { runWith(body, new NestedMapDelegate(columnTitles)); }
		public void columnTitles(Map<String, Object> titles) { columnTitles.putAll(titles); }
		@Takes(listed = "cell", columns = true)
		public void columnFormats(Closure<?> body) { runWith(body, new NestedMapDelegate(columnFormats)); }
		public void columnFormats(Map<String, Object> formats) { columnFormats.putAll(formats); }
		@Takes("currency")
		public void currency(String code) { this.currency = code; }
		@Takes(listed = "pivot.excluded", columns = true)
		public void exclude(Closure<?> body) { runWith(body, new ExcludeDelegate(exclude)); }
		public void exclude(Map<String, List<String>> values) { exclude.putAll(values); }
		public void table(String name) { this.table = name; }
		@Takes(listed = "pivot.options")
		public void options(Closure<?> body) { runWith(body, new NestedMapDelegate(options)); }

		public Map<String, Object> getOptions() {
			Map<String, Object> out = new LinkedHashMap<>();
			if (!rows.isEmpty()) out.put("rows", new ArrayList<>(rows));
			if (!cols.isEmpty()) out.put("cols", new ArrayList<>(cols));
			if (!values.isEmpty()) out.put("values", new ArrayList<>(values));
			if (aggregation != null) out.put("aggregation", aggregation);
			if (type != null) out.put("type", type);
			if (rowOrder != null) out.put("rowOrder", rowOrder);
			if (colOrder != null) out.put("colOrder", colOrder);
			if (rowTotals != null) out.put("rowTotals", rowTotals);
			if (colTotals != null) out.put("colTotals", colTotals);
			if (subtotals != null) out.put("subtotals", subtotals);
			if (fieldList != null) out.put("fieldList", fieldList);
			if (!columnTitles.isEmpty()) out.put("columnTitles", new LinkedHashMap<>(columnTitles));
			if (!columnFormats.isEmpty()) out.put("columnFormats", new LinkedHashMap<>(columnFormats));
			if (currency != null) out.put("currency", currency);
			if (!exclude.isEmpty()) out.put("exclude", new LinkedHashMap<>(exclude));
			if (table != null) out.put("table", table);
			if (!options.isEmpty()) out.put("options", new LinkedHashMap<>(options));
			return out;
		}
	}
}
