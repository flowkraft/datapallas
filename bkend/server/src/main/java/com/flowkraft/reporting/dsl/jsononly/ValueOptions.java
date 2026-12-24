package com.flowkraft.reporting.dsl.jsononly;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Value widget options DTO — configuration for the rb-value web component.
 *
 * Mirrors the RbValue.wc.svelte prop shape. Unlike the other JSON-only widgets,
 * RbValue has these as props of its own rather than inside an `options` object, so
 * a value can also be written in the text of a page: an attribute of the element
 * wins over this file. The label is the published card's own, above the component.
 */
public class ValueOptions {

    // Which column of the first data row to read the scalar value from
    private String field;

    // How the number is written: 'number', 'currency', 'percent' (0.34 is 34%), 'percent100' (34 is 34%), 'date' or 'raw'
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
    private Map<String, ValueOptions> namedOptions = new LinkedHashMap<>();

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

    public Map<String, ValueOptions> getNamedOptions() { return namedOptions; }
    public void setNamedOptions(Map<String, ValueOptions> namedOptions) { this.namedOptions = namedOptions; }
}
