// The states of the charts that are no bars and no lines: the parts of a whole (pie, donut), steps (waterfall, funnel), points
// (scatter, bubble) and boxes. What they share with a bar chart is the same control in the same place.
import {
  AXIS_ENDS, by, COLORS, CURRENCY, DECIMALS, END, FORMAT, LEFT_OUT, LEGEND, LOOK, names, ORDER, ORDERS, REVENUE, SHORT, TITLE, TOP, TYPE, X_TITLE, Y_TITLE,
} from "./chart-controls";
import type { ContractControl, LeftOut, WidgetState } from "./form";

const PIE_LABELS: ContractControl = { id: "btnChartLabels-*", label: "On the slices", why: "A pie is read by its shares, so they stand on it. Some want the amounts too, or a clean picture." };
/** The amounts of a pie are in its tooltips, until somebody writes them on the slices: then these settings stand under it. */
const [TIP_FORMAT, TIP_CURRENCY, TIP_DECIMALS] = [FORMAT, CURRENCY, DECIMALS].map((c): ContractControl => ({ ...c, why: "The tooltips say the amounts. Written on the slices, they bring this up." }));
const FUNNEL_LABELS: ContractControl = { id: "btnChartLabels-*", label: "On the steps", why: "A funnel has no axis: the number and what is left of the first step are read from the steps themselves." };
const PIE_ORDER: ContractControl = { ...ORDER, why: "The largest first is the easiest to read. By name keeps a slice where it was last month." };
const NUMBER: LeftOut = { what: "Slices, Number", why: "There is one name and one number, and nothing to choose. They come with the second name or number.", code: "data.labelField, datasets[].field" };
const NO_RINGS: LeftOut = { what: "Colors by, + Another number", why: "A pie shows the parts of one number. Two rings are read by nobody.", code: "datasets[]" };
const THREE_D: LeftOut = { what: "Thickness of the ring, start angle, a slice pulled out", why: "Taste, and rare. The best ring is the one nobody thinks about.", code: "options.cutout, options.rotation" };
const POINT_NAMES: ContractControl = { id: "chkChartLabels", label: "Write the names on the chart", why: "A point alone is anonymous. Its name is in the tooltip; written on the chart it is there for a report too." };
const BY_KIND = (why: string): ContractControl => ({ id: "selectChartXAxis-1", label: "Colors by", why });
const TREND: ContractControl = { id: "chkChartTrend", label: "A line for the trend", why: "Do the two go together? The line says it at a glance." };
const NO_AXIS: LeftOut = { what: "Axis titles, minimum and maximum", why: "There is no axis.", code: "" };

export const CHART_KIND_STATES: WidgetState[] = [
  {
    id: "pie-few-slices",
    name: "Pie chart: a few names and an amount",
    widget: "chart",
    question: { table: ORDERS, summarize: [REVENUE], groupBy: ["channel"] },
    settings: { dslConfig: { type: "pie", data: by("channel", "total_amount_sum"), sort: "largest" } },
    shows: "One slice per channel, the largest first, each with its share on it. The legend names them.",
    widgetSays: ["Total amount by channel"],
    visible: [TYPE, TITLE, PIE_ORDER, COLORS, PIE_LABELS],
    moreOptions: [TIP_FORMAT, TIP_CURRENCY, TIP_DECIMALS, SHORT, LEGEND, ...END],
    leftOut: [NUMBER, { what: "Show the top", why: "The few names there are fit all.", code: "topN" }, NO_RINGS, NO_AXIS, THREE_D],
    traps: [{ what: "Goal", why: "A line across a pie means nothing.", control: "inputChartGoal" }, { what: "Stacked", why: "A pie is a whole already.", control: "btnChartStacked-*" }],
  },
  {
    id: "donut-many-names",
    name: "Donut chart: more names than slices",
    widget: "chart",
    question: { table: "dash_demo.products", summarize: [{ aggregation: "count", field: "*" }], groupBy: ["subcategory"] },
    settings: { dslConfig: { type: "doughnut", data: by("subcategory", "count"), sort: "largest", topN: 7 } },
    shows: "The seven largest, and all the others as one grey slice: the ring is still the whole.",
    widgetSays: ["Count by subcategory"],
    visible: [TYPE, TITLE, PIE_ORDER, { ...TOP, why: "More slices than this are thin ones nobody tells apart. The rest is always there, as Other." }, COLORS, PIE_LABELS],
    moreOptions: [TIP_FORMAT, TIP_DECIMALS, LEGEND, ...END],
    leftOut: [NUMBER, { what: "Add up the rest as Other", why: "A pie without the rest is no whole, so it always has it.", code: "others false" }, NO_RINGS, NO_AXIS, THREE_D],
    traps: [{ what: "Add up the rest as Other", why: "Switched off, the shares would be those of nothing.", control: "chkChartOthers" }],
  },
  {
    id: "pie-below-zero",
    name: "Pie chart: a number below zero",
    widget: "chart",
    question: { sql: "SELECT * FROM (VALUES ('Laptops', 41200), ('Monitors', 18900), ('Repairs', -7300), ('Accessories', 6100)) AS t(category, profit)" },
    settings: { dslConfig: { type: "pie", data: by("category", "profit"), sort: "largest" } },
    shows: "No pie. It says what a pie needs, and offers the chart that shows these numbers.",
    widgetSays: ["A pie chart needs numbers of zero and more.", "Show it as a bar chart"],
    visible: [TYPE, TITLE],
    moreOptions: [],
    leftOut: [{ what: "Everything about how it looks", why: "There is no pie to change. It comes back with numbers a pie can show." }],
    traps: [{ what: "On the slices", why: "There are no slices.", control: "btnChartLabels-*" }, { what: "A slice for the loss", why: "Drawn as if it were a gain, it would be a lie.", widgetNeverSays: "Repairs" }],
  },
  {
    id: "waterfall-steps",
    name: "Waterfall chart: from one amount to the next",
    widget: "chart",
    question: { sql: "SELECT step, amount FROM (VALUES (1, 'List price', 47600), (2, 'Discounts', -4300), (3, 'Returns', -2100), (4, 'Cost of goods', -27800)) AS t(n, step, amount) ORDER BY n" },
    settings: { dslConfig: { type: "waterfall", data: by("step", "amount") } },
    shows: "Each step starts where the last one ended, up in green and down in red, and the last bar is what is left.",
    widgetSays: ["Amount by step"],
    visible: [TYPE, TITLE, { ...ORDER, why: "The steps come in the order of the question. The order is the story here, so it can be changed." }, FORMAT, CURRENCY, DECIMALS, SHORT,
      { id: "chkChartLabels", label: "Write the numbers on the chart", why: "On from the start: a step in the air is hard to read off the axis." }],
    moreOptions: [X_TITLE, Y_TITLE, ...AXIS_ENDS, { id: "chkChartTotal", label: "A bar for the total at the end", why: "Some questions have the total as their last row already: then one of the two goes." }, ...END],
    leftOut: [{ what: "X axis, Y axis", why: "There is one name and one number, and nothing to choose.", code: "data.labelField, datasets[].field" },
      { what: "Colors", why: "Green and red say up and down. Other colors would say nothing." }, { what: "The name of the total", why: "\"Total\" is right for most, and another word is one line of code.", code: "total \"Gross profit\"" }, ...LEFT_OUT.slice(0, 2)],
    traps: [{ what: "Colors", why: "A set of colors has no up and down.", control: "btnChartPalette-*" }, { what: "Goal", why: "No single step has to reach it.", control: "inputChartGoal" }],
  },
  {
    id: "funnel-steps",
    name: "Funnel: how many are left at each step",
    widget: "chart",
    question: { sql: "SELECT step, sessions FROM (VALUES (1, 'Visit', 14200), (2, 'Product', 9100), (3, 'Cart', 3900), (4, 'Checkout', 2300), (5, 'Paid', 1700)) AS t(n, step, sessions) ORDER BY n" },
    settings: { dslConfig: { type: "funnel", data: by("step", "sessions") } },
    shows: "The steps from top to bottom in the order of the question, each with its number and how much of the first one is left. The tooltip says how much of the step before.",
    widgetSays: ["Sessions by step"],
    visible: [TYPE, TITLE, { ...ORDER, why: "The steps come in the order of the question. When it has none, the largest is on top." }, COLORS, FUNNEL_LABELS, FORMAT, DECIMALS, SHORT],
    moreOptions: END,
    leftOut: [{ what: "Steps, Number", why: "There is one name and one number, and nothing to choose.", code: "data.labelField, datasets[].field" }, NO_AXIS,
      { what: "Smallest first", why: "What is left gets less at each step." }, { what: "Legend", why: "Each step has its name beside it." }],
    traps: [{ what: "Axis titles", why: "The steps stand in the middle: there is no axis to name.", control: "inputChartXTitle" }],
  },
  {
    id: "scatter-rows-of-a-table",
    name: "Scatter chart: the rows of a table",
    widget: "chart",
    question: { table: "dash_demo.products" },
    settings: { dslConfig: { type: "scatter", data: by("unit_cost", "list_price") } },
    shows: "One point per product, at its two numbers. Both axes say which one they have, and a point says its name.",
    widgetSays: ["List price against unit cost"],
    visible: [TYPE, { id: "selectChartXAxis-0", label: "X axis", why: "Which two numbers are held against each other is the whole question." }, { id: "selectChartYAxis-0", label: "Y axis", why: "Which two numbers are held against each other is the whole question." },
      BY_KIND("Do they go together in the same way for every kind? One color for each shows it."), TITLE, FORMAT, CURRENCY, DECIMALS, SHORT, COLORS, POINT_NAMES],
    moreOptions: [...names("List price"), X_TITLE, Y_TITLE, ...AXIS_ENDS, TREND, ...END.slice(1)],
    leftOut: [{ what: "Order, Show the top", why: "A point stands where its numbers say." }, { what: "Clicks filter the dashboard", why: "A point is one row, and a dashboard filtered to one row says nothing.", code: "clicksFilter" },
      { what: "Shape and size of the points", why: "Taste, and rare. Another number as the size is a bubble chart.", code: "datasets[].pointStyle, pointRadius" }],
    traps: [{ what: "Order", why: "Points have none.", control: "selectChartOrder" }, { what: "Goal", why: "Rare on a scatter, and a line in the way of the trend.", control: "inputChartGoal" }],
  },
  {
    id: "bubble-three-numbers",
    name: "Bubble chart: a name and three numbers",
    widget: "chart",
    question: { sql: "SELECT category, AVG(list_price) AS average_price, AVG(rating) AS average_rating, COUNT(*) AS products FROM dash_demo.products GROUP BY 1" },
    settings: { dslConfig: { type: "bubble", data: by("average_price", "average_rating"), bubbleSizeField: "products", valueLabels: true } },
    shows: "One bubble per category with its name, at its two averages, as large as its number of products. It is the area that counts.",
    widgetSays: ["Average rating against average price"],
    visible: [TYPE, { id: "selectChartXAxis-0", label: "X axis", why: "Which number goes where is the whole question." }, { id: "selectChartYAxis-0", label: "Y axis", why: "Which number goes where is the whole question." },
      { id: "selectChartBubbleSize", label: "Bubble size", why: "The third number, and what makes it a bubble chart." }, BY_KIND("One color for each name, when the names are few."),
      TITLE, FORMAT, { ...CURRENCY, why: "Of every money there is on it, along the bottom and as the size too." }, DECIMALS, SHORT, COLORS, POINT_NAMES],
    moreOptions: [...names("Average rating"), X_TITLE, Y_TITLE, ...AXIS_ENDS, TREND, ...END.slice(1)],
    leftOut: [{ what: "The smallest and the largest bubble", why: "The largest is as large as it can be without hiding the others, and the smallest can still be pointed at." }, { what: "Order, Show the top", why: "A bubble stands where its numbers say." }],
    traps: [{ what: "Order", why: "Bubbles have none.", control: "selectChartOrder" }],
  },
  {
    id: "box-plot-rows-of-a-table",
    name: "Box plot: many numbers per name",
    widget: "chart",
    question: { table: "dash_demo.products" },
    settings: { dslConfig: { type: "boxplot", data: by("category", "list_price"), sort: "largest" } },
    shows: "One box per category with half of its products in it, the line at the one in the middle, and a point for each that is far away from all others.",
    widgetSays: ["List price by category"],
    visible: [TYPE, { id: "selectChartXAxis-0", label: "X axis", why: "Which name has the boxes: only those with rows enough for one are there." }, { id: "selectChartYAxis-0", label: "Y axis", why: "The number the boxes are made of." },
      TITLE, { ...ORDER, why: "By the middle of each box, or by name." }, TOP, FORMAT, CURRENCY, DECIMALS, SHORT, COLORS],
    moreOptions: [...names("List price"), X_TITLE, Y_TITLE, ...AXIS_ENDS, ...END],
    leftOut: [{ what: "How far the whiskers go", why: "As far as one and a half times the height of the box, as nearly everywhere. What is further away is a point.", code: "options.coef" },
      { what: "Write the numbers on the chart", why: "Five numbers at each box are a table. The tooltip has them." }, { what: "Boxes of five numbers worked out before", why: "Rare. The single rows are what a person has.", code: "datasets[].data" }],
    traps: [{ what: "Write the numbers on the chart", why: "There is no one number of a box.", control: "chkChartLabels" }],
  },
];
