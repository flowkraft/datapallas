// The settings of the Canvas on their way from the panel to the published page: one line each, so a person, a developer
// and the code view meet the same thing under names that fit together. The label is plain language, the others are words
// for a developer, and one can be guessed from the other.
// `widget-contracts.tests.ts` keeps the labels and the ids true: they are the ones the contracts use.

export interface SettingNames {
  label: string;
  control: string;
  /** Where the web component reads it. */
  option: string;
  /** The word of the code view. */
  dsl: string;
  /** Where the backend reads or writes it. */
  backend: string;
}

export const SETTINGS_CHAIN: SettingNames[] = [
  { label: "Title", control: "inputWidgetTitle", option: "the label of a tile with one number; over the others the Canvas and the page write it", dsl: "label, in the settings of a tile; the others have none", backend: "displayConfig.widgetTitle" },
  { label: "Subtitle", control: "inputWidgetSubtitle", option: "none: the Canvas and the page write it", dsl: "none: it belongs to the widget", backend: "displayConfig.widgetSubtitle" },
  { label: "When there is no data, say", control: "inputNoDataMessage", option: "none: the Canvas and the page write it", dsl: "none: it belongs to the widget", backend: "displayConfig.noDataMessage" },
  { label: "Text", control: "txtWidgetTextContent", option: "none: the Canvas and the page write it", dsl: "none: it belongs to the widget", backend: "displayConfig.textContent" },
  { label: "HTML", control: "htmlEditorInput", option: "rb-html renderedHtml, filled with the rows by the server", dsl: "none: it is code itself", backend: "displayConfig.html" },
  { label: "Address", control: "txtIframeUrl", option: "none: the Canvas and the page write it", dsl: "none: it belongs to the widget", backend: "displayConfig.iframeUrl" },
  { label: "Show the title", control: "chkWidgetTitle", option: "none: the Canvas and the page write it", dsl: "none: it belongs to the widget", backend: "displayConfig.widgetTitle" },
  // The one number of a tile, a map or a flow: `selectGaugeField`, rb-gauge field.
  { label: "Value", control: "selectValueField", option: "rb-value field", dsl: "field", backend: "ValueOptions.field" },
  // The same four in every widget that writes numbers and in a column of a table: `selectGaugeFormat`, rb-gauge format. Without a word
  // of its own a widget takes the last three, and a chart its colors, from the dashboard: `selectDashboardCurrency`, the attributes
  // data-currency, data-decimals, data-compact and data-palette around the widgets, `dashboardSettings` in the backend.
  { label: "Number format", control: "selectChartFormat", option: "rb-chart format", dsl: "format", backend: "ChartOptions.settings.format" },
  { label: "Currency", control: "selectChartCurrency", option: "rb-chart currency", dsl: "currency", backend: "ChartOptions.settings.currency" },
  { label: "Decimals", control: "inputChartDecimals", option: "rb-chart decimals", dsl: "decimals", backend: "ChartOptions.settings.decimals" },
  { label: "Short numbers (1.2K)", control: "chkChartCompact", option: "rb-chart compact", dsl: "compact", backend: "ChartOptions.settings.compact" },
  // Around the number of a tile only: `inputGaugeSuffix`, rb-gauge suffix.
  { label: "Prefix", control: "inputValuePrefix", option: "rb-value prefix", dsl: "prefix", backend: "ValueOptions.prefix" },
  { label: "Suffix", control: "inputValueSuffix", option: "rb-value suffix", dsl: "suffix", backend: "ValueOptions.suffix" },
  // Of a table and a record. A setting of one column is a word of its entry in `autoColumnsDefinitions`, the same as rb-tabulator reads.
  { label: "Columns", control: "btnToggleColumn-*", option: "rb-tabulator, rb-detail hiddenColumns", dsl: "hiddenColumns", backend: "TabulatorOptions.hiddenColumns, DetailOptions.hiddenColumns" },
  { label: "Columns", control: "dragColumn-*", option: "rb-tabulator, rb-detail columnOrder", dsl: "columnOrder", backend: "TabulatorOptions.columnOrder, DetailOptions.columnOrder" },
  { label: "Totals", control: "chkTableTotals", option: "rb-tabulator totals", dsl: "totals", backend: "TabulatorOptions.totals" },
  { label: "Rows per page", control: "inputTablePageSize", option: "rb-tabulator options.paginationSize", dsl: "options { paginationSize }", backend: "TabulatorOptions.options" },
  { label: "Search in each column", control: "chkTableSearch", option: "rb-tabulator options.columnDefaults.headerFilter", dsl: "options { columnDefaults { headerFilter } }", backend: "TabulatorOptions.options" },
  { label: "Title", control: "inputColumnTitle", option: "a column's title; rb-detail columnTitle; rb-pivot-table columnTitles", dsl: "autoColumnsDefinitions [ title ]; columnTitles of a pivot", backend: "columnSettings.columnTitle" },
  { label: "Highlight", control: "selectColumnHighlight", option: "a column's highlight.kind", dsl: "autoColumnsDefinitions [ highlight: [ kind, value, color ] ]", backend: "columnSettings.highlight" },
  { label: "Total", control: "btnColumnTotal-*", option: "a column's total", dsl: "autoColumnsDefinitions [ total: 'sum' | 'avg' | 'none' ]", backend: "columnSettings.total" },
  { label: "Width", control: "inputColumnWidth", option: "a column's width", dsl: "autoColumnsDefinitions [ width ]", backend: "columnSettings.width" },
  // Of a pivot.
  { label: "Rows", control: "btnDragPivotField-*", option: "rb-pivot-table rows, cols, values", dsl: "rows, cols, values", backend: "PivotTableOptions.rows, cols, values" },
  { label: "Summarize by", control: "selectPivotAggregation", option: "rb-pivot-table aggregation", dsl: "aggregation", backend: "PivotTableOptions.aggregation" },
  { label: "Heat map", control: "chkPivotHeatmap", option: "rb-pivot-table type", dsl: "type 'heatmap'", backend: "PivotTableOptions.type" },
  { label: "Heat within", control: "btnPivotHeat-*", option: "rb-pivot-table type", dsl: "type 'rowHeatmap' | 'columnHeatmap'", backend: "PivotTableOptions.type" },
  { label: "Row totals", control: "chkPivotRowTotals", option: "rb-pivot-table rowTotals", dsl: "rowTotals", backend: "PivotTableOptions.rowTotals" },
  { label: "Column totals", control: "chkPivotColTotals", option: "rb-pivot-table colTotals", dsl: "colTotals", backend: "PivotTableOptions.colTotals" },
  { label: "Subtotals", control: "chkPivotSubtotals", option: "rb-pivot-table subtotals", dsl: "subtotals", backend: "PivotTableOptions.subtotals" },
  { label: "Row order", control: "selectPivotRowOrder", option: "rb-pivot-table rowOrder", dsl: "rowOrder", backend: "PivotTableOptions.rowOrder" },
  { label: "Column order", control: "selectPivotColOrder", option: "rb-pivot-table colOrder", dsl: "colOrder", backend: "PivotTableOptions.colOrder" },
  { label: "Readers can rearrange it", control: "chkPivotFieldList", option: "rb-pivot-table fieldList", dsl: "fieldList", backend: "PivotTableOptions.fieldList" },
  { label: "Minimum", control: "inputGaugeMin", option: "rb-gauge min", dsl: "min", backend: "GaugeOptions.min" },
  { label: "Maximum", control: "inputGaugeMax", option: "rb-gauge max", dsl: "max", backend: "GaugeOptions.max" },
  { label: "Maximum from", control: "selectGaugeMaxField", option: "rb-gauge maxField", dsl: "maxField", backend: "GaugeOptions.maxField" },
  { label: "Colored ranges", control: "btnGaugeBands-*", option: "rb-gauge bands", dsl: "bands", backend: "GaugeOptions.bands" },
  { label: "Higher is worse", control: "chkGaugeHigherIsWorse", option: "rb-gauge higherIsWorse", dsl: "higherIsWorse", backend: "GaugeOptions.higherIsWorse" },
  { label: "Higher is worse", control: "chkTrendHigherIsWorse", option: "rb-trend higherIsWorse", dsl: "higherIsWorse", backend: "TrendOptions.higherIsWorse" },
  { label: "Goal", control: "inputProgressGoal", option: "rb-progress goal", dsl: "goal", backend: "ProgressOptions.goal" },
  { label: "Goal from", control: "selectProgressGoalField", option: "rb-progress goalField", dsl: "goalField", backend: "ProgressOptions.goalField" },
  { label: "Chart type", control: "btnChartType-*", option: "rb-chart type", dsl: "type", backend: "ChartOptions.type" },
  { label: "X axis", control: "selectChartXAxis-0", option: "rb-chart data.labelField", dsl: "data { labelField }", backend: "ChartOptions.labelField" },
  { label: "Colors by", control: "selectChartXAxis-1", option: "rb-chart data.seriesField", dsl: "data { seriesField }", backend: "ChartOptions.seriesField" },
  { label: "Y axis", control: "selectChartYAxis-0", option: "rb-chart data.datasets[].field", dsl: "data { datasets { field } }", backend: "ChartOptions.datasets" },
  { label: "Drawn as", control: "btnChartSeriesType-0-*", option: "rb-chart data.datasets[].type", dsl: "data { datasets { type } }", backend: "ChartOptions.datasets" },
  { label: "On its own axis, right", control: "chkChartSeriesRightAxis-1", option: "rb-chart data.datasets[].yAxisID", dsl: "data { datasets { yAxisID 'y1' } }", backend: "ChartOptions.datasets" },
  { label: "Colors", control: "btnChartPalette-*", option: "rb-chart palette", dsl: "palette", backend: "ChartOptions.settings.palette" },
  // Everything a chart has beside Chart.js's own options goes through one map in the backend, under the same word.
  { label: "Order", control: "selectChartOrder", option: "rb-chart sort", dsl: "sort", backend: "ChartOptions.settings.sort" },
  { label: "Show the top", control: "inputChartTopN", option: "rb-chart topN", dsl: "topN", backend: "ChartOptions.settings.topN" },
  { label: "Add up the rest as Other", control: "chkChartOthers", option: "rb-chart others", dsl: "others", backend: "ChartOptions.settings.others" },
  { label: "Stacked", control: "btnChartStacked-*", option: "rb-chart stacked", dsl: "stacked", backend: "ChartOptions.settings.stacked" },
  { label: "Write the numbers on the chart", control: "chkChartLabels", option: "rb-chart valueLabels", dsl: "valueLabels", backend: "ChartOptions.settings.valueLabels" },
  { label: "On the slices", control: "btnChartLabels-*", option: "rb-chart valueLabels", dsl: "valueLabels 'percent' | 'both'", backend: "ChartOptions.settings.valueLabels" },
  { label: "Bubble size", control: "selectChartBubbleSize", option: "rb-chart bubbleSizeField", dsl: "bubbleSizeField", backend: "ChartOptions.settings.bubbleSizeField" },
  { label: "A bar for the total at the end", control: "chkChartTotal", option: "rb-chart total", dsl: "total", backend: "ChartOptions.settings.total" },
  { label: "A line for the trend", control: "chkChartTrend", option: "rb-chart trendLine", dsl: "trendLine", backend: "ChartOptions.settings.trendLine" },
  { label: "Goal", control: "inputChartGoal", option: "rb-chart goal", dsl: "goal", backend: "ChartOptions.settings.goal" },
  { label: "Goal from", control: "selectChartGoalField", option: "rb-chart goalField", dsl: "goalField", backend: "ChartOptions.settings.goalField" },
  // What Chart.js has a word for keeps it.
  { label: "X axis title", control: "inputChartXTitle", option: "rb-chart options.scales.x.title", dsl: "options { scales { x { title { text } } } }", backend: "ChartOptions.options" },
  { label: "Axis minimum", control: "inputChartAxisMin", option: "rb-chart options.scales.y.min", dsl: "options { scales { y { min } } }", backend: "ChartOptions.options" },
  { label: "Legend", control: "selectChartLegend", option: "rb-chart options.plugins.legend", dsl: "options { plugins { legend { position } } }", backend: "ChartOptions.options" },
  // Of a map and a flow.
  { label: "Show", control: "btnMapType-*", option: "rb-map mapType", dsl: "none: it belongs to the widget", backend: "MapOptions.mapType" },
  { label: "Place", control: "selectMapPlace", option: "rb-map regionField", dsl: "none: it belongs to the widget", backend: "MapOptions.regionField" },
  { label: "Map of", control: "selectMapRegion", option: "rb-map region", dsl: "none: it belongs to the widget", backend: "MapOptions.region" },
  { label: "Legend", control: "chkMapLegend", option: "rb-map legend", dsl: "none: it belongs to the widget", backend: "MapOptions.legend" },
  { label: "From", control: "selectSankeySource", option: "rb-sankey sourceField", dsl: "none: it belongs to the widget", backend: "SankeyOptions.sourceField" },
  { label: "To", control: "selectSankeyTarget", option: "rb-sankey targetField", dsl: "none: it belongs to the widget", backend: "SankeyOptions.targetField" },
  // Of a slicer. Its `control` and `defaultValue` are the words of a filter of the filter bar.
  { label: "Column", control: "selectSlicerField", option: "rb-slicer field", dsl: "field", backend: "SlicerOptions.field" },
  { label: "Title", control: "inputSlicerLabel", option: "rb-slicer label", dsl: "label", backend: "SlicerOptions.label" },
  { label: "Several values at once", control: "chkSlicerMultiSelect", option: "rb-slicer control", dsl: "control 'multiselect' | 'select'", backend: "SlicerOptions.control" },
  { label: "Starts with", control: "btnSlicerStart", option: "rb-slicer defaultValue", dsl: "defaultValue", backend: "SlicerOptions.defaultValue" },
  { label: "Order", control: "selectSlicerSort", option: "rb-slicer sort", dsl: "sort", backend: "SlicerOptions.sort" },
  { label: "Number of rows beside each value", control: "chkSlicerShowCount", option: "rb-slicer showCount", dsl: "showCount", backend: "SlicerOptions.showCount" },
  { label: "Values at most", control: "inputSlicerMaxValues", option: "rb-slicer maxValues", dsl: "maxValues", backend: "SlicerOptions.maxValues" },
  // Of all that a reader can click.
  { label: "Clicks filter the dashboard", control: "chkChartClicksFilter", option: "rb-chart clicksFilter", dsl: "clicksFilter", backend: "ChartOptions.settings.clicksFilter" },
];
