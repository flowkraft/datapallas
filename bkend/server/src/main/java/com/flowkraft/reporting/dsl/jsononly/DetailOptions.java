package com.flowkraft.reporting.dsl.jsononly;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Detail widget options DTO — configuration for the rb-detail web component.
 *
 * Mirrors the RbDetail.wc.svelte `options` prop shape.
 */
public class DetailOptions {

    // Columns to hide from the per-row readout
    private List<String> hiddenColumns = new ArrayList<>();

    // Which row of the result set to display (default: 0)
    private Integer rowIndex;

    // How the cells of a column are written, by column name, where its name
    // and its values do not say it. The columns of a table take the same words.
    private Map<String, ColumnFormat> columnFormats = new LinkedHashMap<>();

    // The currency of its money that names none, as an ISO code
    private String currency;

    // Per-column header label overrides
    private Map<String, String> columnTitles = new LinkedHashMap<>();

    // When true, renders a small gear button next to each key; clicking it
    // bubbles a `.rb-col-settings` click that the React wrapper catches.
    private boolean interactive = false;

    // Named blocks for multi-component reports
    private Map<String, DetailOptions> namedOptions = new LinkedHashMap<>();

    public List<String> getHiddenColumns() { return hiddenColumns; }
    public void setHiddenColumns(List<String> hiddenColumns) { this.hiddenColumns = hiddenColumns; }

    public Integer getRowIndex() { return rowIndex; }
    public void setRowIndex(Integer rowIndex) { this.rowIndex = rowIndex; }

    public Map<String, ColumnFormat> getColumnFormats() { return columnFormats; }
    public void setColumnFormats(Map<String, ColumnFormat> columnFormats) { this.columnFormats = columnFormats; }

    public String getCurrency() { return currency; }
    public void setCurrency(String currency) { this.currency = currency; }

    public Map<String, String> getColumnTitles() { return columnTitles; }
    public void setColumnTitles(Map<String, String> columnTitles) { this.columnTitles = columnTitles; }

    public boolean isInteractive() { return interactive; }
    public void setInteractive(boolean interactive) { this.interactive = interactive; }

    public Map<String, DetailOptions> getNamedOptions() { return namedOptions; }
    public void setNamedOptions(Map<String, DetailOptions> namedOptions) { this.namedOptions = namedOptions; }

    /** How the cells of one column are written. */
    public static class ColumnFormat {
        // 'number', 'currency', 'percent' (0.34 is 34%), 'percent100' (34 is 34%), 'date', 'duration', 'coordinate',
        // 'boolean', 'url', 'email', 'image', 'country', 'state' or 'raw' (as in the data)
        private String format;

        // The currency of the 'currency' format, as an ISO code
        private String currency;

        // How many decimals
        private Integer decimals;

        // 1.2K for 1,234
        private Boolean compact;

        // What stands before and after the text
        private String prefix;
        private String suffix;

        // How fine a date is written: 'year', 'quarter', 'month', 'week', 'day', 'hour', 'minute', 'day-of-week', ...
        private String dateUnit;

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

        public String getDateUnit() { return dateUnit; }
        public void setDateUnit(String dateUnit) { this.dateUnit = dateUnit; }
    }
}
