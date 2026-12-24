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
  { label: "Title", control: "inputWidgetTitle", option: "none: the Canvas and the page write it over the widget", dsl: "none: it belongs to the widget, not to the chart", backend: "displayConfig.widgetTitle" },
  // The same four in every widget that writes numbers and in a column of a table: `selectGaugeFormat`, rb-gauge format.
  { label: "Number format", control: "selectChartFormat", option: "rb-chart format", dsl: "format", backend: "ChartOptions.format" },
  { label: "Currency", control: "selectChartCurrency", option: "rb-chart currency", dsl: "currency", backend: "ChartOptions.currency" },
  { label: "Decimals", control: "inputChartDecimals", option: "rb-chart decimals", dsl: "decimals", backend: "ChartOptions.decimals" },
  { label: "Short numbers (1.2K)", control: "chkChartCompact", option: "rb-chart compact", dsl: "compact", backend: "ChartOptions.compact" },
  { label: "Colors", control: "btnChartPalette-*", option: "rb-chart palette", dsl: "palette", backend: "ChartOptions.palette" },
  { label: "Show the top", control: "inputChartTopN", option: "rb-chart options.rbTopN", dsl: "options { rbTopN }", backend: "ChartOptions.options" },
  { label: "Data labels", control: "chkChartLabels", option: "rb-chart options.plugins.rbValueLabels", dsl: "options { plugins { rbValueLabels } }", backend: "ChartOptions.options" },
];
