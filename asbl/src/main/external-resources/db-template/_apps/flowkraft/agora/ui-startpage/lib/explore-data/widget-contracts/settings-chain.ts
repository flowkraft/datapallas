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
  // The same four in every widget that writes numbers and in a column of a table: `selectGaugeFormat`, rb-gauge format.
  { label: "Number format", control: "selectChartFormat", option: "rb-chart format", dsl: "format", backend: "ChartOptions.format" },
  { label: "Currency", control: "selectChartCurrency", option: "rb-chart currency", dsl: "currency", backend: "ChartOptions.currency" },
  { label: "Decimals", control: "inputChartDecimals", option: "rb-chart decimals", dsl: "decimals", backend: "ChartOptions.decimals" },
  { label: "Short numbers (1.2K)", control: "chkChartCompact", option: "rb-chart compact", dsl: "compact", backend: "ChartOptions.compact" },
  // Around the number of a tile only: `inputGaugeSuffix`, rb-gauge suffix.
  { label: "Prefix", control: "inputValuePrefix", option: "rb-value prefix", dsl: "prefix", backend: "ValueOptions.prefix" },
  { label: "Suffix", control: "inputValueSuffix", option: "rb-value suffix", dsl: "suffix", backend: "ValueOptions.suffix" },
  { label: "Minimum", control: "inputGaugeMin", option: "rb-gauge min", dsl: "min", backend: "GaugeOptions.min" },
  { label: "Maximum", control: "inputGaugeMax", option: "rb-gauge max", dsl: "max", backend: "GaugeOptions.max" },
  { label: "Maximum from", control: "selectGaugeMaxField", option: "rb-gauge maxField", dsl: "maxField", backend: "GaugeOptions.maxField" },
  { label: "Colored ranges", control: "btnGaugeBands-*", option: "rb-gauge bands", dsl: "bands", backend: "GaugeOptions.bands" },
  { label: "Higher is worse", control: "chkGaugeHigherIsWorse", option: "rb-gauge higherIsWorse", dsl: "higherIsWorse", backend: "GaugeOptions.higherIsWorse" },
  { label: "Higher is worse", control: "chkTrendHigherIsWorse", option: "rb-trend higherIsWorse", dsl: "higherIsWorse", backend: "TrendOptions.higherIsWorse" },
  { label: "Goal", control: "inputProgressGoal", option: "rb-progress goal", dsl: "goal", backend: "ProgressOptions.goal" },
  { label: "Goal from", control: "selectProgressGoalField", option: "rb-progress goalField", dsl: "goalField", backend: "ProgressOptions.goalField" },
  { label: "Colors", control: "btnChartPalette-*", option: "rb-chart palette", dsl: "palette", backend: "ChartOptions.palette" },
  { label: "Show the top", control: "inputChartTopN", option: "rb-chart options.rbTopN", dsl: "options { rbTopN }", backend: "ChartOptions.options" },
  { label: "Data labels", control: "chkChartLabels", option: "rb-chart options.plugins.rbValueLabels", dsl: "options { plugins { rbValueLabels } }", backend: "ChartOptions.options" },
];
