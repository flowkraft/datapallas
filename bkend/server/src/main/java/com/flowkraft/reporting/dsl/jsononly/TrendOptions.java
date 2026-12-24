package com.flowkraft.reporting.dsl.jsononly;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Trend widget options DTO — configuration for the rb-trend web component.
 *
 * Mirrors the RbTrend.wc.svelte `options` prop shape.
 */
public class TrendOptions {

    // Temporal column for the X axis
    private String dateField;

    // Numeric column for the sparkline / latest-value KPI
    private String field;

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

    // Display label (default: the column's name, as a reader writes it)
    private String label;

    // Named blocks for multi-component reports
    private Map<String, TrendOptions> namedOptions = new LinkedHashMap<>();

    public String getDateField() { return dateField; }
    public void setDateField(String dateField) { this.dateField = dateField; }

    public String getField() { return field; }
    public void setField(String field) { this.field = field; }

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

    public String getLabel() { return label; }
    public void setLabel(String label) { this.label = label; }

    public Map<String, TrendOptions> getNamedOptions() { return namedOptions; }
    public void setNamedOptions(Map<String, TrendOptions> namedOptions) { this.namedOptions = namedOptions; }
}
