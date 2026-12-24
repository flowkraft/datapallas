package com.flowkraft.reporting.dsl.jsononly;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Progress widget options DTO — configuration for the rb-progress web component.
 *
 * Mirrors the RbProgress.wc.svelte `options` prop shape.
 */
public class ProgressOptions {

    // Which numeric column of the (single) data row to show
    private String field;

    // How much is 100% (none: the number is shown without a bar)
    private Double goal;

    // The column of the same row with the goal in it, instead of goal
    private String goalField;

    // Display label (default: the column's name, as a reader writes it)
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

    // Bar color (default: the main color of the page)
    private String color;

    // Named blocks for multi-component reports
    private Map<String, ProgressOptions> namedOptions = new LinkedHashMap<>();

    public String getField() { return field; }
    public void setField(String field) { this.field = field; }

    public Double getGoal() { return goal; }
    public void setGoal(Double goal) { this.goal = goal; }

    public String getGoalField() { return goalField; }
    public void setGoalField(String goalField) { this.goalField = goalField; }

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

    public String getColor() { return color; }
    public void setColor(String color) { this.color = color; }

    public Map<String, ProgressOptions> getNamedOptions() { return namedOptions; }
    public void setNamedOptions(Map<String, ProgressOptions> namedOptions) { this.namedOptions = namedOptions; }
}
