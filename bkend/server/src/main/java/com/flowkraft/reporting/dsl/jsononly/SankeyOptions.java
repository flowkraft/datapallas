package com.flowkraft.reporting.dsl.jsononly;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Sankey widget options DTO — configuration for the rb-sankey web component.
 *
 * Mirrors the RbSankey.wc.svelte `options` prop shape.
 */
public class SankeyOptions {

    // Source node column
    private String sourceField;

    // Target node column
    private String targetField;

    // The number: how wide each flow is. Without one the rows are counted
    private String field;

    // Vertical spacing between nodes (default: 12)
    private Double nodePadding;

    // Node rectangle width in px (default: 14)
    private Double nodeWidth;

    // Name of a color set: 'default', 'warm', 'cool', 'pastel', 'mono'
    private String palette;

    // What the number is called in the legend and the tooltips; its column says it otherwise
    private String label;

    // How the number is written, as in ValueOptions
    private String format;

    // ISO 4217 code, for the format 'currency'
    private String currency;

    // Decimals of the number
    private Integer decimals;

    // Large numbers short: 1.2K
    private Boolean compact;

    // Text before the number
    private String prefix;

    // Text after the number
    private String suffix;

    // The number of each name beside it; shown unless false
    private Boolean valueLabels;

    // When true, a click on a name selects it, as a slicer pick does
    private Boolean clicksFilter;

    // Named blocks for multi-component reports
    private Map<String, SankeyOptions> namedOptions = new LinkedHashMap<>();

    public String getSourceField() { return sourceField; }
    public void setSourceField(String sourceField) { this.sourceField = sourceField; }

    public String getTargetField() { return targetField; }
    public void setTargetField(String targetField) { this.targetField = targetField; }

    public String getField() { return field; }
    public void setField(String field) { this.field = field; }

    public Double getNodePadding() { return nodePadding; }
    public void setNodePadding(Double nodePadding) { this.nodePadding = nodePadding; }

    public Double getNodeWidth() { return nodeWidth; }
    public void setNodeWidth(Double nodeWidth) { this.nodeWidth = nodeWidth; }

    public String getPalette() { return palette; }
    public void setPalette(String palette) { this.palette = palette; }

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

    public Boolean getValueLabels() { return valueLabels; }
    public void setValueLabels(Boolean valueLabels) { this.valueLabels = valueLabels; }

    public Boolean getClicksFilter() { return clicksFilter; }
    public void setClicksFilter(Boolean clicksFilter) { this.clicksFilter = clicksFilter; }

    public Map<String, SankeyOptions> getNamedOptions() { return namedOptions; }
    public void setNamedOptions(Map<String, SankeyOptions> namedOptions) { this.namedOptions = namedOptions; }
}
