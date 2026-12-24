package com.flowkraft.reporting.dsl.chart;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Chart options DTO used for frontend preview.
 * Contains configuration for Chart.js rendering.
 * 
 * Data defaults to reportData (passed separately via API response).
 * If DSL specifies data override, it's included here.
 */
public class ChartOptions {
	private String type;
	private String labelField; // Which column to use for X-axis labels
	private String seriesField; // Optional pivot column — frontend splits rows into one dataset per distinct value
	private Map<String, Object> options = new LinkedHashMap<>();
	private List<Map<String,Object>> datasets = new ArrayList<>(); // Series/dataset configurations
	/**
	 * The chart's own settings by their keywords in the DSL ({@code sort}, {@code topN}, {@code stacked},
	 * {@code goal}, {@code format}, {@code palette}, {@code clicksFilter}, ...), as far as they are written:
	 * {@code <rb-chart>} reads them by the same names.
	 */
	private Map<String, Object> settings = new LinkedHashMap<>();

	private Map<String, ChartOptions> namedOptions = new LinkedHashMap<>(); // Named blocks for aggregator reports
	/**
	 * What the parser did not recognise at chart level, each {@code {chart, block, key, level,
	 * message}} - the cube DSL's warning shape. Empty for every chart written the way the DSL asks,
	 * which is every shipped one.
	 */
	private List<Map<String,Object>> warnings = new ArrayList<>();

	public String getType() { return type; }
	public void setType(String type) { this.type = type; }

	public String getLabelField() { return labelField; }
	public void setLabelField(String labelField) { this.labelField = labelField; }

	public String getSeriesField() { return seriesField; }
	public void setSeriesField(String seriesField) { this.seriesField = seriesField; }

	public Map<String, Object> getOptions() { return options; }
	public void setOptions(Map<String, Object> options) { this.options = options; }

	public List<Map<String, Object>> getDatasets() { return datasets; }
	public void setDatasets(List<Map<String, Object>> datasets) { this.datasets = datasets; }

	public Map<String, Object> getSettings() { return settings; }
	public void setSettings(Map<String, Object> settings) { this.settings = settings; }

	public Map<String, ChartOptions> getNamedOptions() { return namedOptions; }
	public void setNamedOptions(Map<String, ChartOptions> namedOptions) { this.namedOptions = namedOptions; }

	public List<Map<String, Object>> getWarnings() { return warnings; }
	public void setWarnings(List<Map<String, Object>> warnings) { this.warnings = warnings; }

	/** The chart as {@code <rb-chart>} reads it: what its DSL says, and nothing for what it leaves out. */
	public Map<String, Object> toConfigMap() {
		Map<String, Object> out = new LinkedHashMap<>();
		if (type != null) out.put("type", type);
		if (labelField != null) out.put("labelField", labelField);
		if (seriesField != null) out.put("seriesField", seriesField);
		out.putAll(settings);
		if (options != null && !options.isEmpty()) out.put("options", options);
		if (datasets != null && !datasets.isEmpty()) out.put("datasets", datasets);
		return out;
	}
}
