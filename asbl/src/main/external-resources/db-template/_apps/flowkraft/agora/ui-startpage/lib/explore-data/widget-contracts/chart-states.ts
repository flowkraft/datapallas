// The states of a chart: names along one axis and numbers along the other. The first one is the example the others follow:
// every control has its reason, and the order is the order on the screen, what is drawn first and how it looks after it.
import type { ContractControl, LeftOut, WidgetState } from "./form";

const TYPE: ContractControl = { id: "btnChartType-*", label: "Chart type", why: "The first thing people try: the same numbers as rows, a pie or a line." };
const TITLE: ContractControl = { id: "inputWidgetTitle", label: "Title", why: "It says what the bars are by itself, and an owner has better words for it." };
const ORDER: ContractControl = { id: "selectChartOrder", label: "Order", why: "The largest first is what most people want. By name, one finds a name." };
const TOP: ContractControl = { id: "inputChartTopN", label: "Show the top", why: "Names without end leave no room for any: the 20 largest are what people look for, and it says of how many." };
const OTHER: ContractControl = { id: "chkChartOthers", label: "Add up the rest as Other", why: "With it the bars add up to the whole again." };
const STACKED: ContractControl = { id: "btnChartStacked-*", label: "Stacked", why: "The parts on each other show the whole, side by side they are easy to compare, and as 100 % one sees the shares." };
const FORMAT: ContractControl = { id: "selectChartFormat", label: "Number format", why: "Money should read as money, on the axis and on the bars." };
const CURRENCY: ContractControl = { id: "selectChartCurrency", label: "Currency", why: "The amounts are money, and nothing in the data says whose." };
const DECIMALS: ContractControl = { id: "inputChartDecimals", label: "Decimals", why: "Cents or no cents, on the bars and in the tooltips." };
const SHORT: ContractControl = { id: "chkChartCompact", label: "Short numbers (1.2K)", why: "Leaves room for the bars when the numbers are long." };
const COLORS: ContractControl = { id: "btnChartPalette-*", label: "Colors", why: "To match the company's colors or the other widgets." };
const NUMBERS: ContractControl = { id: "chkChartLabels", label: "Write the numbers on the chart", why: "For a reader who wants the exact number, and for a picture in a report." };
const LOOK = [FORMAT, CURRENCY, DECIMALS, SHORT, COLORS, NUMBERS];

const X_TITLE: ContractControl = { id: "inputChartXTitle", label: "X axis title", why: "Says what stands along it when the title does not." };
const Y_TITLE: ContractControl = { id: "inputChartYTitle", label: "Y axis title", why: "Says what stands along it, and in which unit." };
const ENDS: ContractControl[] = [
  { id: "inputChartAxisMin", label: "Axis minimum", why: "Two charts side by side are compared on the same scale." },
  { id: "inputChartAxisMax", label: "Axis maximum", why: "Two charts side by side are compared on the same scale." },
];
const GOAL: ContractControl = { id: "inputChartGoal", label: "Goal", why: "A line across the chart: one sees at a glance what reaches it." };
const LEGEND: ContractControl = { id: "selectChartLegend", label: "Legend", why: "On the right it leaves more height, and a title may name the colors already." };
const END: ContractControl[] = [
  { id: "chkChartClicksFilter", label: "Clicks filter the dashboard", why: "Lets a reader pick a bar and see the other widgets for it alone." },
  { id: "chkWidgetTitle", label: "Show the title", why: "A heading over the widget may say it already." },
  { id: "inputWidgetSubtitle", label: "Subtitle", why: "Room for the period or the source, under the title." },
  { id: "inputNoDataMessage", label: "When there is no data, say", why: "An empty chart can say why it is empty in the owner's own words." },
];
const MORE = [X_TITLE, Y_TITLE, ...ENDS, GOAL, ...END];
const MORE_WITH_LEGEND = [X_TITLE, Y_TITLE, ...ENDS, GOAL, LEGEND, ...END];

const x = (label = "X axis"): ContractControl => ({ id: "selectChartXAxis-0", label, why: "Which of the two names stands along the axis is a choice: the other one gives the colors." });
const SPLIT: ContractControl = { id: "selectChartXAxis-1", label: "Colors by", why: "Two names, two ways to read the same numbers. Picked here, the two change places." };
/** One of several numbers. */
const number = (i: number, column: string, isCombo = false): ContractControl[] => [
  { id: `selectChartYAxis-${i}`, label: i === 0 ? "Y axis" : "and", why: "The first one stands on the left. Picked in the other place, the two change places." },
  ...(isCombo ? [{ id: `btnChartSeriesType-${i}-*`, label: "Drawn as", why: "What is bars and what is a line is the point of a combo chart." }] : []),
  { id: `btnRemoveChartYAxis-${i}`, label: `Take ${column} out`, why: "The question may have more numbers than one chart should." },
];
const names = (...of: string[]): ContractControl[] => of.map((name, i) => (
  { id: `inputChartSeriesLabel-${i}`, label: `Name of ${name}`, why: `The ${of.length > 1 ? "legend" : "title"} and the tooltips call it as the column is called, in plain words. An owner may have a better name.` }));

const ONE_COLUMN: LeftOut = { what: "X axis, Y axis", why: "There is one name and one number, and nothing to choose. They come with the second name or number.", code: "data.labelField, datasets[].field" };
const NO_TOP: LeftOut = { what: "Show the top", why: "The few names there are fit all.", code: "topN" };
const NO_LEGEND: LeftOut = { what: "Legend", why: "There is one color, and nothing to explain.", code: "options.plugins.legend" };
const LEFT_OUT: LeftOut[] = [
  { what: "Grid lines", why: "The light ones it has are right for nearly everybody.", code: "options.scales.y.grid" },
  { what: "Rotated names", why: "The chart turns them by itself when they do not fit.", code: "options.scales.x.ticks" },
  { what: "The color of one bar or one line", why: "A set of colors fits together. One color by hand is a matter of taste, and rare.", code: "datasets[].backgroundColor" },
];

const ORDERS = "dash_demo.orders";
const REVENUE = { aggregation: "sum", field: "total_amount" };
const by = (labelField: string, ...fields: string[]) => ({ labelField, datasets: fields.map((field) => ({ field })) });

export const CHART_STATES: WidgetState[] = [
  {
    id: "bar-one-category-one-number",
    name: "Bar chart: one category, one number",
    widget: "chart",
    question: { table: ORDERS, summarize: [REVENUE], groupBy: ["channel"] },
    settings: { dslConfig: { type: "bar", data: by("channel", "total_amount_sum"), sort: "largest" } },
    shows: "One bar per channel, the largest first, with the total amount of its orders. The title says so by itself.",
    widgetSays: ["Total amount by channel"],
    visible: [TYPE, TITLE, ORDER, ...LOOK],
    moreOptions: [...names("Total amount"), ...MORE],
    leftOut: [ONE_COLUMN, NO_TOP, NO_LEGEND, ...LEFT_OUT, { what: "A second title, inside the chart", why: "Two titles say the same thing twice.", code: "options.plugins.title" }],
    traps: [{ what: "Stacked", why: "There is one bar per channel and nothing to put on top of it: the switch would do nothing.", control: "btnChartStacked-*" }],
  },
  {
    id: "bar-one-category-two-numbers",
    name: "Bar chart: one category, two numbers",
    widget: "chart",
    question: { sql: "SELECT channel, SUM(total_amount) AS revenue, SUM(total_amount) * 0.6 AS cost FROM dash_demo.orders GROUP BY 1" },
    settings: { dslConfig: { type: "bar", data: by("channel", "revenue", "cost"), sort: "largest" } },
    shows: "Two bars side by side per channel, each in its color, with a legend.",
    widgetSays: ["Revenue and cost by channel"],
    visible: [TYPE, ...number(0, "revenue"), ...number(1, "cost"),
      { id: "chkChartSeriesRightAxis-1", label: "On its own axis, right", why: "For a number of another kind. These two are money, and share one." },
      TITLE, ORDER, ...LOOK],
    moreOptions: [...names("Revenue", "Cost"), { ...STACKED, why: "Revenue and cost add up to nothing, two kinds of revenue would: only the owner knows." }, ...MORE_WITH_LEGEND],
    leftOut: [{ what: "Colors by", why: "The colors tell the two numbers apart. With one of them taken out, a second name could give them.", code: "data.seriesField" }, NO_TOP, ...LEFT_OUT],
    traps: [{ what: "Another number", why: "Both numbers there are in the data are drawn already.", control: "btnAddChartYAxis" }],
  },
  {
    id: "bar-two-categories",
    name: "Bar chart: two categories, one number",
    widget: "chart",
    question: { table: ORDERS, summarize: [REVENUE], groupBy: ["channel", "status"] },
    settings: { dslConfig: { type: "bar", data: { ...by("channel", "total_amount_sum"), seriesField: "status" }, sort: "largest", stacked: true } },
    shows: "One bar per channel, the largest first, made of its statuses on each other. The channel with the most money is on the left, whatever its parts.",
    widgetSays: ["Total amount by channel and status"],
    visible: [TYPE, x(), SPLIT, TITLE, ORDER, STACKED, ...LOOK],
    moreOptions: MORE_WITH_LEGEND,
    leftOut: [NO_TOP, { what: "Another number", why: "The colors say the status already, and cannot say a second number too." }, ...LEFT_OUT],
    traps: [{ what: "On its own axis", why: "The parts of one bar stand on one scale.", control: "chkChartSeriesRightAxis-*" }],
  },
  {
    id: "bar-many-categories",
    name: "Bar chart: hundreds of categories",
    widget: "chart",
    question: { sql: "SELECT c.name AS customer, SUM(o.total_amount) AS revenue FROM dash_demo.orders o JOIN dash_demo.customers c ON c.customer_id = o.customer_id GROUP BY 1" },
    settings: { dslConfig: { type: "bar", data: by("customer", "revenue"), sort: "largest", topN: 20 } },
    shows: "The 20 largest customers, and under them that there are more.",
    widgetSays: ["Revenue by customer", "The 20 largest of"],
    visible: [TYPE, TITLE, ORDER, TOP, OTHER, ...LOOK],
    moreOptions: [...names("Revenue"), ...MORE],
    leftOut: [ONE_COLUMN, NO_LEGEND, ...LEFT_OUT, { what: "\"Other\" by itself", why: "The rest of thousands is one huge bar, and beside it the others are flat.", code: "others true" }],
    traps: [{ what: "Twenty of them, and nobody says so", why: "A reader would take them for all there is.", widgetNeverSays: "Other" }],
  },
  {
    id: "line-over-months",
    name: "Line chart: a date and a number",
    widget: "chart",
    question: { table: ORDERS, summarize: [REVENUE], groupBy: ["order_ts"], groupByBuckets: { order_ts: "month" } },
    settings: { dslConfig: { type: "line", data: by("order_ts", "total_amount_sum"), sort: "name" } },
    shows: "One line from the first month to the last. The axis writes the months in words.",
    widgetSays: ["Total amount per month"],
    visible: [TYPE, TITLE, ...LOOK],
    moreOptions: [...names("Total amount"), ...MORE],
    leftOut: [ONE_COLUMN, NO_LEGEND, { what: "Show the top", why: "Nobody asks for the ten largest months of a line: it would have holes.", code: "topN" },
      { what: "Points, curves, thickness", why: "Points stand where there are few, and a straight line invents nothing between two months.", code: "datasets[].pointRadius, tension, borderWidth" }, ...LEFT_OUT],
    traps: [{ what: "Order", why: "Time has one order.", control: "selectChartOrder" }],
  },
  {
    id: "combo-two-sizes",
    name: "Combo chart: two numbers of very different size",
    widget: "chart",
    question: { sql: "SELECT channel, SUM(total_amount) AS revenue, COUNT(*) AS orders FROM dash_demo.orders GROUP BY 1" },
    settings: { dslConfig: { type: "combo", data: { labelField: "channel", datasets: [{ field: "revenue" }, { field: "orders", yAxisID: "y1" }] }, sort: "largest" } },
    shows: "The money as bars, the orders as a line over them, each by its own axis, which says whose it is in its color.",
    widgetSays: ["Revenue and orders by channel"],
    visible: [TYPE, ...number(0, "revenue", true), ...number(1, "orders", true),
      { id: "chkChartSeriesRightAxis-1", label: "On its own axis, right", why: "On one axis with the money the orders are flat on the floor. Off, one sees that." },
      TITLE, ORDER, ...LOOK],
    moreOptions: [...names("Revenue", "Orders"), X_TITLE, { ...Y_TITLE, why: "It says whose numbers they are by itself, with two axes." },
      { id: "inputChartRightTitle", label: "Right axis title", why: "It says whose numbers they are by itself, with two axes." },
      { ...ENDS[0], why: "Of the left one: from where to where the money goes." }, { ...ENDS[1], why: "Of the left one: from where to where the money goes." }, GOAL, LEGEND, ...END],
    leftOut: [NO_TOP, { what: "The ends of the right axis", why: "Rare, and one more pair of boxes for everybody.", code: "options.scales.y1.min" }, ...LEFT_OUT],
    traps: [{ what: "Stacked", why: "Money and a number of orders on each other are a height that means nothing.", control: "btnChartStacked-*" }],
  },
  {
    id: "bar-below-zero",
    name: "Bar chart: numbers below zero",
    widget: "chart",
    question: { sql: "SELECT * FROM (VALUES ('North', 12500), ('South', -4200), ('East', 800), ('West', -900)) AS t(region, profit)" },
    settings: { dslConfig: { type: "bar", data: by("region", "profit"), sort: "largest" } },
    shows: "Gains stand up from the zero and losses hang down from it, and the zero line stands out.",
    widgetSays: ["Profit by region"],
    visible: [TYPE, TITLE, ORDER, ...LOOK],
    moreOptions: [...names("Profit"), ...MORE],
    leftOut: [ONE_COLUMN, NO_TOP, NO_LEGEND, ...LEFT_OUT, { what: "Red for a loss", why: "Below the line is loud enough, and in a set of colors red is one of them.", code: "datasets[].backgroundColor" }],
    traps: [{ what: "Stacked", why: "A loss cannot stand on a gain.", control: "btnChartStacked-*" }],
  },
  {
    id: "row-long-names",
    name: "Row chart: long names",
    widget: "chart",
    question: { sql: "SELECT category, SUM(sold) AS units_sold FROM (VALUES ('Conference and meeting room equipment', 412), ('Headsets, microphones and speakers', 1290), ('Cables, adapters and docking stations', 2210), ('Desks and height-adjustable frames', 305), ('Office chairs', 640)) AS t(category, sold) GROUP BY 1" },
    settings: { dslConfig: { type: "row", data: by("category", "units_sold"), sort: "largest" } },
    shows: "The names lie flat, so a long one can be read. The largest is on top.",
    widgetSays: ["Units sold by category"],
    visible: [TYPE, TITLE, ORDER, FORMAT, DECIMALS, SHORT, COLORS, NUMBERS],
    moreOptions: [...names("Units sold"), { ...X_TITLE, why: "The numbers stand along X here, and may need their unit." }, { ...Y_TITLE, why: "The names stand along Y here, and seldom need a word." }, ...ENDS, GOAL, ...END],
    leftOut: [ONE_COLUMN, NO_TOP, NO_LEGEND, { what: "Currency", why: "Units are no money. It comes with the money format." }, ...LEFT_OUT],
    traps: [{ what: "Currency", why: "Nobody pays in units.", control: "selectChartCurrency" }],
  },
  {
    id: "area-over-months",
    name: "Area chart: a date, a category and a number",
    widget: "chart",
    question: { table: ORDERS, summarize: [REVENUE], groupBy: ["order_ts", "channel"], groupByBuckets: { order_ts: "month" } },
    settings: { dslConfig: { type: "area", data: { ...by("order_ts", "total_amount_sum"), seriesField: "channel" }, sort: "name" } },
    shows: "The channels on each other, month by month: the upper edge is the whole.",
    widgetSays: ["Total amount per month by channel"],
    visible: [TYPE, x(), SPLIT, TITLE, STACKED, ...LOOK],
    moreOptions: MORE_WITH_LEGEND,
    leftOut: [{ what: "Order, Show the top", why: "Time has one order, and a line without some months has holes.", code: "sort, topN" }, ...LEFT_OUT],
    traps: [{ what: "Order", why: "Time has one order.", control: "selectChartOrder" }],
  },
  {
    id: "bar-goal-from-the-data",
    name: "Bar chart: a goal in the data",
    widget: "chart",
    question: { sql: "SELECT * FROM (VALUES ('Anna', 48000, 50000), ('Ben', 61000, 50000), ('Chris', 35500, 40000), ('Dora', 52000, 45000)) AS t(seller, revenue, target)" },
    settings: { dslConfig: { type: "bar", data: by("seller", "revenue"), sort: "largest", goalField: "target" } },
    shows: "One bar per seller, and a mark over each one at that seller's own target. The target is no bar of its own.",
    widgetSays: ["Revenue by seller"],
    visible: [TYPE, { id: "selectChartYAxis-0", label: "Y axis", why: "There are two numbers. The other one is the goal, and it may be the one to draw." },
      { id: "btnAddChartYAxis", label: "+ Another number", why: "Somebody may want the target as a bar beside the revenue." }, TITLE, ORDER, ...LOOK],
    moreOptions: [...names("Revenue"), X_TITLE, Y_TITLE, ...ENDS, { id: "selectChartGoalField", label: "Goal from", why: "The column of the goal, or a number typed by hand, or none." }, LEGEND, ...END],
    leftOut: [NO_TOP, { what: "Goal", why: "The column has it. The box comes with \"A number I type\".", code: "goal" }, ...LEFT_OUT],
    traps: [{ what: "Goal", why: "Two goals at once would be one too many.", control: "inputChartGoal" }],
  },
];
