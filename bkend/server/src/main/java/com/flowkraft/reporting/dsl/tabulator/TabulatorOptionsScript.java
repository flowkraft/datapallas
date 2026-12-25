package com.flowkraft.reporting.dsl.tabulator;

import com.flowkraft.reporting.dsl.common.Takes;

import groovy.lang.Script;
import groovy.lang.Closure;

import java.util.*;

/**
 * <h2>TabulatorOptionsScript — tabulator DSL parser, block form only.</h2>
 *
 * <pre>
 * tabulator('orders') {
 *   height '400px'
 *   clicksFilter true
 *   currency 'EUR'
 *   totals true
 *   hiddenColumns 'id'
 *   columnOrder 'name', 'revenue'
 *   options {
 *     layout 'fitColumns'
 *     pagination true
 *     paginationSize 10
 *   }
 *   columns {
 *     column { field 'name'; label 'Name' }
 *     column { field 'revenue'; label 'Revenue'; format 'currency'; decimals 0 }
 *   }
 * }
 * </pre>
 *
 * <p>{@code options} holds Tabulator's own table settings (tabulator.info), verbatim, plus
 * {@code theme}, the table's look. A column is headed by its {@code label}, and its cells are
 * written as its {@code format}, {@code currency}, {@code decimals}, {@code compact}, {@code prefix},
 * {@code suffix} and {@code dateUnit} say; {@code highlight} colors its cells ({@code [kind: 'scale' | 'bars' |
 * 'above' | 'below', value, color]}) and {@code total} is {@code 'sum'}, {@code 'avg'} or {@code 'none'}; every other
 * column setting is Tabulator's own (sorter, hozAlign, a formatter of its own, ...). All of them are taken as they are
 * written. The output of {@link #getOptions()} is {@code { height, clicksFilter, currency, totals, hiddenColumns,
 * columnOrder, options, columns }}: {@code currency} is the one of the table's money that names none, {@code totals} puts
 * a row with the total of each column that adds up under the others, and the columns of {@code columnOrder} come first.
 *
 * <p>See {@link com.flowkraft.reporting.dsl.common.DSLPrinciplesReadme#iAmImportantReadme()}
 * for the DSL principles and tabulator GOOD/BAD examples. The static init below compile-pins
 * this class to that readme.
 */
public abstract class TabulatorOptionsScript extends Script {

    static { com.flowkraft.reporting.dsl.common.DSLPrinciplesReadme.iAmImportantReadme(); }

	// Both `tabulator { ... }` and `tabulator('id') { ... }` hand their body to one
	// NamedTabulatorDelegate, the one class that knows the table's keywords.

	/** Captures the unnamed default {@code tabulator { ... }} block, if present. */
	private NamedTabulatorDelegate unnamedDelegate;

	/** Named blocks: id → options map (populated by {@link #tabulator(String, Closure)}). */
	private final Map<String, Map<String, Object>> namedOptions = new LinkedHashMap<>();

	// DSL root — unnamed (default)
	@Takes(block = NamedTabulatorDelegate.class)
	public void tabulator(Closure<?> body) {
		NamedTabulatorDelegate delegate = new NamedTabulatorDelegate();
		runWith(body, delegate);
		this.unnamedDelegate = delegate;
	}

	// DSL root — named block, one per table of a report with several components
	public void tabulator(String id, Closure<?> body) {
		NamedTabulatorDelegate delegate = new NamedTabulatorDelegate();
		runWith(body, delegate);
		namedOptions.put(id, delegate.getOptions());
	}

	/** Return final options map for the unnamed form (empty if none was declared). */
	public Map<String, Object> getOptions() {
		return unnamedDelegate != null ? unnamedDelegate.getOptions() : new LinkedHashMap<>();
	}

	/** Return named options map (id → options), one per named table */
	public Map<String, Map<String, Object>> getNamedOptions() {
		return namedOptions;
	}

	@Override
	public Object run() {
		return null;
	}

	private static void runWith(Closure<?> body, Object delegate) {
		body.setDelegate(delegate);
		body.setResolveStrategy(Closure.DELEGATE_FIRST);
		body.call();
	}

	/** One value, the values of a varargs call as a list ({@code paginationSizeSelector 10, 25, 50}), a block as the map of its words. */
	private static Object valueOf(Object[] args) {
		if (args.length == 1 && args[0] instanceof Closure<?> body) {
			Map<String, Object> words = new LinkedHashMap<>();
			runWith(body, new NestedMapDelegate(words));
			return words;
		}
		return args.length == 1 ? args[0] : new ArrayList<>(Arrays.asList(args));
	}

	// ═══════════════════════════════════════════════════════════════════════════
	// Inner classes
	// ═══════════════════════════════════════════════════════════════════════════

	/** One column: the words of this DSL, and any Tabulator column setting under its own name. */
	private static class ColumnDelegate {
		private final Map<String, Object> map;
		ColumnDelegate(Map<String, Object> map) { this.map = map; }

		/** The column of the data it shows. */
		@Takes(columns = true)
		public void field(String name) { map.put("field", name); }
		/** What it is headed. */
		public void label(String text) { map.put("label", text); }

		public void methodMissing(String name, Object args) {
			Object[] arr = (Object[]) args;
			if (arr.length > 0) map.put(name, valueOf(arr));
		}
	}

	/** {@code columns { column { ... } column { ... } }}. */
	private static class ColumnsDelegate {
		private final List<Map<String, Object>> columns;
		ColumnsDelegate(List<Map<String, Object>> columns) { this.columns = columns; }

		@Takes(block = ColumnDelegate.class, listed = { "column", "table.column" }, instead = "title: label '…'")
		public void column(Closure<?> body) {
			Map<String, Object> column = new LinkedHashMap<>();
			runWith(body, new ColumnDelegate(column));
			columns.add(column);
		}
	}

	/** {@code options { ... }}: any Tabulator setting — a value, a list of values or a nested block. */
	private static class NestedMapDelegate {
		private final Map<String, Object> map;

		NestedMapDelegate(Map<String, Object> map) { this.map = map; }

		public Object methodMissing(String name, Object args) {
			Object[] arr = (Object[]) args;
			if (arr.length > 0) map.put(name, valueOf(arr));
			return null;
		}
	}

	/** The keywords of one tabulator block, named or not. */
	private static class NamedTabulatorDelegate {
		private Object height = null;
		private Boolean clicksFilter = null;
		private String currency = null;
		private Boolean totals = null;
		private List<String> hiddenColumns = null;
		private List<String> columnOrder = null;
		private final Map<String, Object> options = new LinkedHashMap<>();
		private final List<Map<String, Object>> columns = new ArrayList<>();

		@Takes("text number")
		public void height(Object height) { this.height = height; }
		public void clicksFilter(boolean on) { this.clicksFilter = on; }
		@Takes("currency")
		public void currency(String code) { this.currency = code; }
		public void totals(boolean on) { this.totals = on; }
		@Takes(columns = true, mayBeGone = true)
		public void hiddenColumns(String... fields) { this.hiddenColumns = List.of(fields); }
		@Takes(columns = true, mayBeGone = true)
		public void columnOrder(String... fields) { this.columnOrder = List.of(fields); }
		@Takes(listed = "table.options")
		public void options(Closure<?> body) { runWith(body, new NestedMapDelegate(options)); }
		@Takes(block = ColumnsDelegate.class)
		public void columns(Closure<?> body) { runWith(body, new ColumnsDelegate(columns)); }

		public Map<String, Object> getOptions() {
			Map<String, Object> out = new LinkedHashMap<>();
			if (height != null) out.put("height", height);
			if (clicksFilter != null) out.put("clicksFilter", clicksFilter);
			if (currency != null) out.put("currency", currency);
			if (totals != null) out.put("totals", totals);
			if (hiddenColumns != null) out.put("hiddenColumns", hiddenColumns);
			if (columnOrder != null) out.put("columnOrder", columnOrder);
			if (!options.isEmpty()) out.put("options", new LinkedHashMap<>(options));
			if (!columns.isEmpty()) out.put("columns", new ArrayList<>(columns));
			return out;
		}
	}
}
