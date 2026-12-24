// The states of a chart. The first one is the example the others follow: every control has its reason, and the order is
// the order on the screen, the most often changed first.
import type { WidgetState } from "./form";

export const CHART_STATES: WidgetState[] = [
  {
    id: "bar-one-category-one-number",
    name: "Bar chart: one category, one number",
    widget: "chart",
    question: {
      table: "dash_demo.orders",
      summarize: [{ aggregation: "sum", field: "total_amount" }],
      groupBy: ["channel"],
    },
    settings: {
      dslConfig: {
        type: "bar",
        data: { labelField: "channel", datasets: [{ field: "total_amount_sum", label: "total_amount_sum" }] },
      },
    },
    shows: "One bar per channel, the longest first, with the total amount of its orders.",
    visible: [
      { id: "btnChartType-*", label: "Chart type", why: "The first thing people try: the same numbers as rows, a pie or a line." },
      { id: "inputWidgetTitle", label: "Title", why: "A reader of the dashboard needs to know what the bars are." },
      { id: "selectChartFormat", label: "Number format", why: "Money should read as money, on the axis and on the bars." },
      { id: "selectChartCurrency", label: "Currency", why: "The amounts are money, and nothing in the data says whose." },
      { id: "inputChartDecimals", label: "Decimals", why: "Cents or no cents, on the bars and in the tooltips." },
      { id: "chkChartCompact", label: "Short numbers (1.2K)", why: "Leaves room for the bars when the numbers are long." },
      { id: "btnChartPalette-*", label: "Colors", why: "To match the company's colors or the other widgets." },
    ],
    moreOptions: [
      { id: "inputChartTopN", label: "Show the top", why: "Keeps the bars that matter when there are many, the rest becomes \"Other\"." },
      { id: "chkChartLabels", label: "Data labels", why: "Writes each number on its bar, for a reader who wants the exact one." },
      { id: "inputChartAxisMin", label: "Axis minimum", why: "Needed to give two charts side by side the same scale." },
      { id: "inputChartAxisMax", label: "Axis maximum", why: "Needed to give two charts side by side the same scale." },
      { id: "inputChartTarget", label: "Target line", why: "Shows at a glance which bars reach the goal.", missingToday: true },
      { id: "inputChartXTitle", label: "X axis title", why: "Says what the names are when the title does not.", missingToday: true },
      { id: "inputChartYTitle", label: "Y axis title", why: "Says what the numbers are, and their unit.", missingToday: true },
      { id: "chkChartClicksFilter", label: "A click filters the dashboard", why: "Lets a reader pick a bar and see the other widgets for it alone." },
      { id: "inputWidgetSubtitle", label: "Subtitle", why: "Room for the period or the source, under the title." },
      { id: "inputNoDataMessage", label: "When there is no data, say", why: "An empty chart can say why it is empty in the owner's own words." },
    ],
    leftOut: [
      { what: "X axis, Y axis", why: "There is one name and one number, and nothing to choose. They come with the second name or number.", code: "data.labelField, datasets[].field" },
      { what: "Grid lines", why: "The light ones it has are right for nearly everybody.", code: "options.scales.y.grid" },
      { what: "Rotated names", why: "The chart turns them by itself when they do not fit.", code: "options.scales.x.ticks" },
      { what: "Legend", why: "There is one color, and nothing to explain." },
      { what: "A second title, inside the chart", why: "Two titles say the same thing twice.", code: "options.plugins.title" },
    ],
    traps: [
      {
        what: "Stacked",
        why: "There is one bar per channel and nothing to put on top of it: the switch would do nothing.",
        control: "btnChartStacked-*",
      },
    ],
  },
];
