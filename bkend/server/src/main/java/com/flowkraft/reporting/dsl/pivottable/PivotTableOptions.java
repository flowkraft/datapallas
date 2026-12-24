package com.flowkraft.reporting.dsl.pivottable;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * A pivot's settings as its DSL writes them: the fields on rows, columns and in the cells, the
 * aggregation and display type as words, the values left out, and the pivot's own tuning.
 */
public class PivotTableOptions {
	private List<String> rows = new ArrayList<>();
	private List<String> cols = new ArrayList<>();
	private List<String> values = new ArrayList<>();

	/**
	 * How the values of a cell are summed up: {@code sum}, {@code count}, {@code average}, ... Null leaves it to the
	 * pivot, value by value: amounts are added up, an average is averaged, and without a value the rows are counted.
	 */
	private String aggregation = null;

	/** How the pivot is shown: {@code table}, {@code heatmap}, {@code groupedColumnChart}, ... */
	private String type = "table";

	private String rowOrder = "key_a_to_z";
	private String colOrder = "key_a_to_z";

	// Totals: null leaves the renderer's own default (shown)
	private Boolean rowTotals = null;
	private Boolean colTotals = null;

	/** A total under each group of rows, where there are groups in groups: null leaves the renderer's own default (none). */
	private Boolean subtotals = null;

	/** Whether the reader gets the lists of fields and rearranges the pivot: null leaves the renderer's own default (they do). */
	private Boolean fieldList = null;

	/** What a field is called, by field: {@code { total_amount: 'Revenue' }}. */
	private Map<String, Object> columnTitles = new LinkedHashMap<>();

	/** How a field is written, by field: {@code { total_amount: { format: currency, decimals: 0 } }}. */
	private Map<String, Object> columnFormats = new LinkedHashMap<>();

	/** The currency of the amounts that name none. */
	private String currency = null;

	/** The values left out, per field: {@code { status: [Inactive, Pending] }}. */
	private Map<String, List<String>> exclude = new LinkedHashMap<>();

	/** The table or view the server aggregates, for the server engines. */
	private String table = null;

	/** The pivot's own tuning: hidden fields, menu limit, sort orders, derived fields. */
	private Map<String, Object> options = new LinkedHashMap<>();

	/** One block per pivot of a report with several components. */
	private Map<String, PivotTableOptions> namedOptions = new LinkedHashMap<>();

	public List<String> getRows() { return rows; }
	public void setRows(List<String> rows) { this.rows = rows; }

	public List<String> getCols() { return cols; }
	public void setCols(List<String> cols) { this.cols = cols; }

	public List<String> getValues() { return values; }
	public void setValues(List<String> values) { this.values = values; }

	public String getAggregation() { return aggregation; }
	public void setAggregation(String aggregation) { this.aggregation = aggregation; }

	public String getType() { return type; }
	public void setType(String type) { this.type = type; }

	public String getRowOrder() { return rowOrder; }
	public void setRowOrder(String rowOrder) { this.rowOrder = rowOrder; }

	public String getColOrder() { return colOrder; }
	public void setColOrder(String colOrder) { this.colOrder = colOrder; }

	public Boolean getRowTotals() { return rowTotals; }
	public void setRowTotals(Boolean rowTotals) { this.rowTotals = rowTotals; }

	public Boolean getColTotals() { return colTotals; }
	public void setColTotals(Boolean colTotals) { this.colTotals = colTotals; }

	public Boolean getSubtotals() { return subtotals; }
	public void setSubtotals(Boolean subtotals) { this.subtotals = subtotals; }

	public Boolean getFieldList() { return fieldList; }
	public void setFieldList(Boolean fieldList) { this.fieldList = fieldList; }

	public Map<String, Object> getColumnTitles() { return columnTitles; }
	public void setColumnTitles(Map<String, Object> columnTitles) { this.columnTitles = columnTitles; }

	public Map<String, Object> getColumnFormats() { return columnFormats; }
	public void setColumnFormats(Map<String, Object> columnFormats) { this.columnFormats = columnFormats; }

	public String getCurrency() { return currency; }
	public void setCurrency(String currency) { this.currency = currency; }

	public Map<String, List<String>> getExclude() { return exclude; }
	public void setExclude(Map<String, List<String>> exclude) { this.exclude = exclude; }

	public String getTable() { return table; }
	public void setTable(String table) { this.table = table; }

	public Map<String, Object> getOptions() { return options; }
	public void setOptions(Map<String, Object> options) { this.options = options; }

	/** These settings as {@code /config} answers them: what the DSL set, in the DSL's words. */
	public Map<String, Object> toConfigMap() {
		Map<String, Object> out = new LinkedHashMap<>();
		if (rows != null && !rows.isEmpty()) out.put("rows", rows);
		if (cols != null && !cols.isEmpty()) out.put("cols", cols);
		if (values != null && !values.isEmpty()) out.put("values", values);
		if (aggregation != null) out.put("aggregation", aggregation);
		if (type != null) out.put("type", type);
		if (rowOrder != null) out.put("rowOrder", rowOrder);
		if (colOrder != null) out.put("colOrder", colOrder);
		if (rowTotals != null) out.put("rowTotals", rowTotals);
		if (colTotals != null) out.put("colTotals", colTotals);
		if (subtotals != null) out.put("subtotals", subtotals);
		if (fieldList != null) out.put("fieldList", fieldList);
		if (columnTitles != null && !columnTitles.isEmpty()) out.put("columnTitles", columnTitles);
		if (columnFormats != null && !columnFormats.isEmpty()) out.put("columnFormats", columnFormats);
		if (currency != null) out.put("currency", currency);
		if (exclude != null && !exclude.isEmpty()) out.put("exclude", exclude);
		if (table != null) out.put("table", table);
		if (options != null && !options.isEmpty()) out.put("options", options);
		return out;
	}

	public Map<String, PivotTableOptions> getNamedOptions() { return namedOptions; }
	public void setNamedOptions(Map<String, PivotTableOptions> namedOptions) { this.namedOptions = namedOptions; }
}
