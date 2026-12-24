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

    // Gauge minimum value (default: 0, or below the number when that is negative)
    private Double min;

    // Gauge maximum value (default: 100, or a round number above it when the number is higher)
    private Double max;

    // Colored bands along the arc, defined as { to, color } stops, each after the one before (default: three equal ones)
    private List<Band> bands = new ArrayList<>();

    // Display label under the gauge (default: the column's name, as a reader writes it)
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

    public List<Band> getBands() { return bands; }
    public void setBands(List<Band> bands) { this.bands = bands; }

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

    /** Single colored band along the gauge arc. */
    public static class Band {
        private Double to;
        private String color;

        public Double getTo() { return to; }
        public void setTo(Double to) { this.to = to; }

        public String getColor() { return color; }
        public void setColor(String color) { this.color = color; }
    }
}
