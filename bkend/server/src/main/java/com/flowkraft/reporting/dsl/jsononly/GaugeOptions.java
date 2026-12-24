package com.flowkraft.reporting.dsl.jsononly;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Gauge widget options DTO — configuration for the rb-gauge web component.
 *
 * Mirrors the RbGauge.wc.svelte `options` prop shape.
 */
public class GaugeOptions {

    // Which numeric column of the (single) data row to show on the gauge
    private String field;

    // Where the scale starts (default: 0, or below the number when that is negative)
    private Double min;

    // Where the scale ends (default: a round number, about twice the number; 100% for a percentage)
    private Double max;

    // The column of the same row that says where the scale ends, instead of max
    private String maxField;

    // Colored bands along the arc, from the start of the scale to its end (default: none, the arc is filled up to the number)
    private List<Band> bands = new ArrayList<>();

    // A high number is bad news: the colors go the other way round (default: false)
    private Boolean higherIsWorse;

    // Display label above the gauge (default: the column's name, as a reader writes it)
    private String label;

    // How the number is written: 'number', 'currency', 'percent' (0.34 is 34%), 'percent100' (34 is 34%) or 'raw'
    // (as in the data); without one, what the field's name says
    private String format;

    // The currency of the 'currency' format, as an ISO code
    private String currency;

    // How many decimals (default: a currency's cents, any other number at most two)
    private Integer decimals;

    // 1.2K for 1,234
    private Boolean compact;

    // What stands immediately before and after the number, spaces included
    private String prefix;
    private String suffix;

    // Named blocks for multi-component reports
    private Map<String, GaugeOptions> namedOptions = new LinkedHashMap<>();

    public String getField() { return field; }
    public void setField(String field) { this.field = field; }

    public Double getMin() { return min; }
    public void setMin(Double min) { this.min = min; }

    public Double getMax() { return max; }
    public void setMax(Double max) { this.max = max; }

    public String getMaxField() { return maxField; }
    public void setMaxField(String maxField) { this.maxField = maxField; }

    public List<Band> getBands() { return bands; }
    public void setBands(List<Band> bands) { this.bands = bands; }

    public Boolean getHigherIsWorse() { return higherIsWorse; }
    public void setHigherIsWorse(Boolean higherIsWorse) { this.higherIsWorse = higherIsWorse; }

    public String getLabel() { return label; }
    public void setLabel(String label) { this.label = label; }

    public String getFormat() { return format; }
    public void setFormat(String format) { this.format = format; }

    public String getCurrency() { return currency; }
    public void setCurrency(String currency) { this.currency = currency; }

    public Integer getDecimals() { return decimals; }
    public void setDecimals(Integer decimals) { this.decimals = decimals; }

    public Boolean getCompact() { return compact; }
    public void setCompact(Boolean compact) { this.compact = compact; }

    public String getPrefix() { return prefix; }
    public void setPrefix(String prefix) { this.prefix = prefix; }

    public String getSuffix() { return suffix; }
    public void setSuffix(String suffix) { this.suffix = suffix; }

    public Map<String, GaugeOptions> getNamedOptions() { return namedOptions; }
    public void setNamedOptions(Map<String, GaugeOptions> namedOptions) { this.namedOptions = namedOptions; }

    /**
     * One colored band. Without {@code to} it shares the room between its neighbours evenly, and the last one always goes
     * to the end of the scale. Without {@code color} it has the one of its place: red first, green last, yellow between.
     */
    public static class Band {
        private Double to;
        private String color;

        public Double getTo() { return to; }
        public void setTo(Double to) { this.to = to; }

        public String getColor() { return color; }
        public void setColor(String color) { this.color = color; }
    }
}
