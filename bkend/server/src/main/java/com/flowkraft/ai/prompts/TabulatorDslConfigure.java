package com.flowkraft.ai.prompts;

import java.util.List;

public final class TabulatorDslConfigure {

    private TabulatorDslConfigure() {}

    public static PromptDefinition create() {
        return new PromptDefinition(
            "TABULATOR_DSL_CONFIGURE",
            "Configure Tabulator Table",
            "Generates a complete Tabulator DSL configuration script based on user requirements.",
            List.of("dsl", "tabulator", "configuration", "data-table"),
            "DSL Configuration",
            """
You are an expert at configuring Tabulator data tables using the Groovy DSL for DataPallas. The table's Tabulator settings go in options { } and each column's in its column { }, as tabulator.info names them; a column's heading is its label.

<REQUIREMENT>
[INSERT USER'S NATURAL LANGUAGE DESCRIPTION OF THE TABLE HERE]
</REQUIREMENT>

<EXAMPLE_DSL>
/*
 Tabulator Groovy DSL
 options { } and column { } take tabulator.info's settings, as tabulator.info names them.
 Docs: https://tabulator.info/docs/6.3
 Data comes from ctx.reportData by default — no need to specify it.
*/

tabulator {
  height "400px"              // table height (px, %, or number)
  // clicksFilter true         // a click on a cell filters the dashboard by that value
  // currency "EUR"            // of the money that names no currency of its own
  // totals true               // a row with the total of each column that adds up
  // hiddenColumns "id"        // the columns not to show, when columns { } does not list them
  // columnOrder "name", "amount"  // the columns that come first, in this order

  // ─────────────────────────────────────────────────────────────────────────────
  // TABLE SETTINGS — any tabulator.info table option, as tabulator.info names it
  // ─────────────────────────────────────────────────────────────────────────────
  options {
    layout "fitColumns"       // fitData|fitDataFill|fitDataStretch|fitDataTable|fitColumns
    autoColumns false         // true = auto-generate columns from data
    renderVertical "virtual"  // virtual|basic - virtual DOM rendering
    renderHorizontal "basic"  // virtual|basic - horizontal rendering
    layoutColumnsOnNewData true  // recalc column widths on new data
    // theme "modern"          // the table's look: modern, simple, midnight, bootstrap5, ...

    // Pagination (all tabulator.info pagination options supported)
    // pagination true
    // paginationSize 20
    // paginationMode "local"  // "local" (default) or "remote" for server-side

    // Server-side options (when working with large datasets)
    // filterMode "local"      // "local" (default) or "remote" for server-side filtering
    // sortMode "local"        // "local" (default) or "remote" for server-side sorting
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // COLUMNS — label is the heading; any other tabulator.info column setting works here
  // ─────────────────────────────────────────────────────────────────────────────
  columns {
    // Full-featured column example
    column {
      // Required
      field "name"
      label "Name"

      // Alignment: hozAlign (left|center|right), vertAlign (top|middle|bottom)
      hozAlign "left"
      vertAlign "middle"
      headerHozAlign "center"  // header text alignment

      // Width: width, minWidth, maxWidth (px or number)
      width 200
      minWidth 100
      maxWidth 400
      widthGrow 1              // flex grow factor
      widthShrink 1            // flex shrink factor

      // Visibility & Layout
      visible true             // false to hide column
      frozen false             // true to freeze column (left/right)
      responsive 0             // responsive priority (lower = hidden first)
      resizable true           // user can resize column

      // Sorting: sorter (string|number|alphanum|boolean|exists|date|time|datetime|array)
      sorter "string"
      sorterParams([])         // sorter-specific params
      headerSort true          // enable header click sorting

      // Filtering
      headerFilter "input"     // input|number|list|textarea|tick|star|select|autocomplete
      headerFilterParams([values: ["A", "B", "C"]])  // filter-specific params
      headerFilterPlaceholder "Search..."

      // How its cells are written; what is left out, the column's name and values say
      format "currency"        // number|currency|percent (0.73 is 73%)|percent100 (73 is 73%)|date|boolean|url|email|image|raw
      currency "EUR"           // ISO code, for the currency format
      decimals 0
      compact false            // true: 1.2K for 1,234
      prefix ""                // before the text
      suffix ""                // after the text
      dateUnit "month"         // for the date format: year|quarter|month|week|day|hour
      highlight([kind: "above", value: 1000, color: "green"])  // scale|bars|above|below; without a value: the average. red|green|amber|blue
      total "avg"              // in the row of totals: sum|avg|none

      // Or one of tabulator.info's formatters, which then draws the cell: textarea|html|tickCross|star|progress|etc
      // formatter "progress"
      // formatterParams([min: 0, max: 100])
      cssClass "my-class"      // custom CSS class
      tooltip true             // show cell tooltip

      // Editing: editor (input|textarea|number|range|tick|star|select|autocomplete|date|time|datetime)
      editor "input"
      editorParams([:])        // editor-specific params
      editable true            // cell is editable
      validator "required"     // required|unique|integer|float|numeric|string|min|max|etc

      // Header customization
      headerTooltip "Column description"
      headerVertical false     // rotate header text
    }

    // Compact shorthand examples
    column { field "age"; label "Age"; hozAlign "right"; sorter "number" }
    column { field "status"; label "Status"; headerFilter "list"; headerFilterParams([values: ["Active", "Pending"]]) }
    column { field "amount"; label "Amount"; format "currency"; width 120 }
  }
}
</EXAMPLE_DSL>

Generate a Tabulator DSL configuration script based on the requirement above. Use the example DSL as a reference for syntax.

IMPORTANT — be minimalistic:
- Tabulator's default configuration is already good. Your job is to add ONLY the minimum extra configuration needed to match the user's specific requirement — nothing more.
- Do not set options that repeat the default behavior (e.g. do not set layout, height, renderVertical, etc. unless the user specifically asked for non-default values).
- Only define columns the user asked for. Only add formatters, filters, sorters, or editors that the user explicitly needs.
- Do not add options "just in case" or for completeness.

For more details and examples read: https://datapallas.com/docs/bi-analytics/web-components/datatables

"""
            + AiPromptConstants.MULTI_COMPONENT_NOTE
            + """

Available data columns:
[INSERT COLUMN NAMES HERE]

Sample data (first rows):
[INSERT SAMPLE DATA HERE]

Script which generated the data:
[INSERT SCRIPT HERE]

Return only the DSL script — no explanations."""
        );
    }
}
