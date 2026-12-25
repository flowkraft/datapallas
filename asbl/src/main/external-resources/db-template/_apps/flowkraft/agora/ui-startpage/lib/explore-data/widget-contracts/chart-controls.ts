// The controls of a chart, with the reason for each, as every state that has it writes them.
import { FROM_DASHBOARD } from "./dashboard-controls";
import type { ContractControl, LeftOut } from "./form";

export const TYPE: ContractControl = { id: "btnChartType-*", label: "Chart type", why: "The first thing people try: the same numbers as rows, a pie or a line." };
export const TITLE: ContractControl = { id: "inputWidgetTitle", label: "Title", why: "It says what the bars are by itself, and an owner has better words for it." };
export const ORDER: ContractControl = { id: "selectChartOrder", label: "Order", why: "The largest first is what most people want, and it comes so by itself. Many sort the question instead, in the Data tab." };
export const TOP: ContractControl = { id: "inputChartTopN", label: "Show the top", why: "Names without end leave no room for any. The chart says itself that it shows the 20 largest of them, and this is where it can be another number." };
export const OTHER: ContractControl = { id: "chkChartOthers", label: "Add up the rest as Other", why: "With it the bars add up to the whole again." };
export const STACKED: ContractControl = { id: "btnChartStacked-*", label: "Stacked", why: "The parts on each other show the whole, side by side they are easy to compare, and as 100 % one sees the shares." };
export const FORMAT: ContractControl = { id: "selectChartFormat", label: "Number format", why: "Money should read as money, on the axis and on the bars." };
export const [CURRENCY, DECIMALS, SHORT] = [FROM_DASHBOARD.currency("Chart"), FROM_DASHBOARD.decimals("Chart"), FROM_DASHBOARD.short("Chart")];
export const COLORS: ContractControl = { id: "btnChartPalette-*", label: "Colors", why: "The dashboard has one set of colors for all its charts. One chart can stand out with another." };
/** The last ones: what the whole dashboard has said already. */
export const OF_MONEY = [CURRENCY, DECIMALS, SHORT, COLORS];
export const NUMBERS: ContractControl = { id: "chkChartLabels", label: "Write the numbers on the chart", why: "For a reader who wants the exact number, and for a picture in a report. The axis and the tooltips say enough for most." };

export const X_TITLE: ContractControl = { id: "inputChartXTitle", label: "X axis title", why: "Says what stands along it when the title does not." };
export const Y_TITLE: ContractControl = { id: "inputChartYTitle", label: "Y axis title", why: "Says what stands along it, and in which unit." };
export const AXIS_ENDS: ContractControl[] = [
  { id: "inputChartAxisMin", label: "Axis minimum", why: "Two charts side by side are compared on the same scale." },
  { id: "inputChartAxisMax", label: "Axis maximum", why: "Two charts side by side are compared on the same scale." },
];
export const GOAL: ContractControl = { id: "inputChartGoal", label: "Goal", why: "A line across the chart: one sees at a glance what reaches it." };
export const LEGEND: ContractControl = { id: "selectChartLegend", label: "Legend", why: "On the right it leaves more height, and a title may name the colors already." };
export const END: ContractControl[] = [
  { id: "chkChartClicksFilter", label: "Clicks filter the dashboard", why: "Lets a reader pick a bar and see the other widgets for it alone." },
  { id: "chkWidgetTitle", label: "Show the title", why: "A heading over the widget may say it already." },
  { id: "inputWidgetSubtitle", label: "Subtitle", why: "Room for the period or the source, under the title." },
  { id: "inputNoDataMessage", label: "When there is no data, say", why: "An empty chart can say why it is empty in the owner's own words." },
];
export const MORE = [X_TITLE, Y_TITLE, ...AXIS_ENDS, GOAL, ...END];
export const MORE_WITH_LEGEND = [X_TITLE, Y_TITLE, ...AXIS_ENDS, GOAL, LEGEND, ...END];

export const x = (label = "X axis"): ContractControl => ({ id: "selectChartXAxis-0", label, why: "Which of the two names stands along the axis is a choice: the other one gives the colors." });
export const SPLIT: ContractControl = { id: "selectChartXAxis-1", label: "Colors by", why: "Two names, two ways to read the same numbers. Picked here, the two change places." };
/** One of several numbers. `name`: what the legend calls it. */
export const number = (i: number, column: string, name: string, isCombo = false): ContractControl[] => [
  { id: `selectChartYAxis-${i}`, label: i === 0 ? "Y axis" : "and", why: "The first one stands on the left. Picked in the other place, the two change places." },
  ...(isCombo ? [{ id: `btnChartSeriesType-${i}-*`, label: "Drawn as", why: "What is bars and what is a line is the point of a combo chart." }] : []),
  { id: `btnRemoveChartYAxis-${i}`, label: `Take ${column} out`, why: "The question may have more numbers than one chart should." },
  { id: `inputChartSeriesLabel-${i}`, label: `Name of ${name}`, why: "The legend says it as the column is called, in plain words. With several numbers the legend is read first, and an owner often has a better word." },
];
/** The name of the only number: it stands in the tooltips, and the title says it already. */
export const nameOf = (name: string): ContractControl => (
  { id: "inputChartSeriesLabel-0", label: `Name of ${name}`, why: "The title and the tooltips call it as the column is called, in plain words. An owner may have a better name." });

export const ONE_COLUMN: LeftOut = { what: "X axis, Y axis", why: "There is one name and one number, and nothing to choose. They come with the second name or number.", code: "data.labelField, datasets[].field" };
export const NO_TOP: LeftOut = { what: "Show the top", why: "The few names there are fit all.", code: "topN" };
export const NO_LEGEND: LeftOut = { what: "Legend", why: "There is one color, and nothing to explain.", code: "options.plugins.legend" };
export const LEFT_OUT: LeftOut[] = [
  { what: "Grid lines", why: "The light ones it has are right for nearly everybody.", code: "options.scales.y.grid" },
  { what: "Rotated names", why: "The chart turns them by itself when they do not fit.", code: "options.scales.x.ticks" },
  { what: "The color of one bar or one line", why: "A set of colors fits together. One color by hand is a matter of taste, and rare.", code: "datasets[].backgroundColor" },
];

export const ORDERS = "dash_demo.orders";
export const REVENUE = { aggregation: "SUM", field: "total_amount" };
export const by = (labelField: string, ...fields: string[]) => ({ labelField, datasets: fields.map((field) => ({ field })) });
