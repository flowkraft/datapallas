// The states of a trend: the last number of a time line, and how it moved.
import type { ContractControl, LeftOut, WidgetState } from "./form";

const TITLE: ContractControl = { id: "inputWidgetTitle", label: "Title", why: "What the number is, in the owner's words. Empty, the column says it." };
const FORMAT: ContractControl = { id: "selectTrendFormat", label: "Number format", why: "The number is written in it, and a percentage moves by points." };
const CURRENCY: ContractControl = { id: "selectTrendCurrency", label: "Currency", why: "The amount is money, and nothing in the data says whose." };
const DECIMALS: ContractControl = { id: "inputTrendDecimals", label: "Decimals", why: "Nobody needs the cents of a large amount." };
const SHORT: ContractControl = { id: "chkTrendCompact", label: "Short numbers (1.2K)", why: "A long number is hard to take in at a glance." };
const WORSE: ContractControl = { id: "chkTrendHigherIsWorse", label: "Higher is worse", why: "Costs that rise are bad news: the colors turn, the arrow stays." };
const MORE: ContractControl[] = [
  { id: "inputTrendPrefix", label: "Prefix", why: "For a sign no format writes." },
  { id: "inputTrendSuffix", label: "Suffix", why: "For a unit, as \" km\" or \" days\"." },
  { id: "inputWidgetSubtitle", label: "Subtitle", why: "Room for the source, or a word on the period." },
  { id: "inputNoDataMessage", label: "When there is no data, say", why: "An empty tile can say why it is empty in the owner's own words." },
];
const ONE_COLUMN: LeftOut = { what: "Which column, which date", why: "There is one of each, and nothing to choose.", code: "field, dateField" };
const LEFT_OUT: LeftOut[] = [
  { what: "Compare with last year", why: "One tile, one comparison: with the date before. Grouped by year it is last year." },
  { what: "The line on or off, its color", why: "The line is what makes it a trend, and its color says the same as the change. A number alone is a Value." },
];
const MONEY = { field: "total_amount_sum", dateField: "order_ts", format: "currency", currency: "USD", decimals: 0 };

/** Three months of SQL, the last one `last` months from now. */
const months = (last: number, column: string, [a, b, c]: number[]) => ({
  sql: `SELECT strftime(CURRENT_DATE - to_months(n), '%Y-%m') AS month, v AS ${column} `
    + `FROM (VALUES (${last + 2}, ${a}), (${last + 1}, ${b}), (${last}, ${c})) AS t(n, v)`,
});

export const TREND_STATES: WidgetState[] = [
  {
    id: "trend-over-months",
    name: "Trend: over many months",
    widget: "trend",
    question: { table: "dash_demo.orders", summarize: [{ aggregation: "sum", field: "total_amount" }], groupBy: ["order_ts"], groupByBuckets: { order_ts: "month" } },
    settings: MONEY,
    shows: "The last month's total, how far it moved and from which month, and the line of all months in the color of the change.",
    widgetSays: ["Total amount", "$2,394,065", "85.2% vs Aug 2026"],
    visible: [TITLE, FORMAT, CURRENCY, DECIMALS, SHORT, WORSE],
    moreOptions: MORE,
    leftOut: [ONE_COLUMN, ...LEFT_OUT],
    traps: [{ what: "\"vs prior\"", why: "Prior what? The dates know which month it was.", widgetNeverSays: "prior" }],
  },
  {
    id: "trend-costs-that-rise",
    name: "Trend: costs that rise",
    widget: "trend",
    question: months(1, "shipping_cost", [400, 410, 520]),
    settings: { field: "shipping_cost", dateField: "month", format: "currency", currency: "USD", higherIsWorse: true },
    shows: "The arrow goes up and is red, and so is the line. A column of costs turns the switch on by itself.",
    widgetSays: ["Shipping cost", "$520", "26.8% vs"],
    visible: [TITLE, FORMAT, CURRENCY, DECIMALS, WORSE],
    moreOptions: MORE,
    leftOut: [ONE_COLUMN, ...LEFT_OUT, { what: "Short numbers", why: "None of them is long." }],
    traps: [{ what: "An arrow that turns", why: "The costs did go up. Only whether that is good is another matter.", widgetNeverSays: "▼" }],
  },
  {
    id: "trend-unfinished-month",
    name: "Trend: the last month is not over",
    widget: "trend",
    question: months(0, "orders", [700, 720, 310]),
    settings: { field: "orders", dateField: "month", format: "number" },
    shows: "The number says that it is the month so far. The change is grey, and the last piece of the line is dashed.",
    widgetSays: ["Orders", "310", "so far", "vs"],
    visible: [TITLE, FORMAT, DECIMALS, WORSE],
    moreOptions: MORE,
    leftOut: [ONE_COLUMN, ...LEFT_OUT, { what: "Leave the unfinished month out", why: "It is the newest number there is. A filter on the date takes it away." }],
    traps: [{ what: "A red fall", why: "Half of a month is always less than a whole one, and nobody did anything wrong.", widgetNeverSays: "null" }],
  },
  {
    id: "trend-two-dates",
    name: "Trend: two dates",
    widget: "trend",
    question: { sql: "SELECT * FROM (VALUES (2025, 1310000), (2024, 1250000)) AS t(year, revenue)" },
    settings: { field: "revenue", dateField: "year", format: "currency", currency: "USD", decimals: 0 },
    shows: "This year against last year, and a line of two points. The rows came in the other order.",
    widgetSays: ["Revenue", "$1,310,000", "4.8% vs 2024"],
    visible: [TITLE, FORMAT, CURRENCY, DECIMALS, SHORT, WORSE],
    moreOptions: MORE,
    leftOut: [ONE_COLUMN, ...LEFT_OUT],
    traps: [{ what: "The number of the last row", why: "The rows come in any order, and 2024 is not the latest year.", widgetNeverSays: "$1,250,000" }],
  },
  {
    id: "trend-one-date",
    name: "Trend: one date",
    widget: "trend",
    question: { sql: "SELECT '2025-11' AS month, 1310 AS orders" },
    settings: { field: "orders", dateField: "month", format: "number" },
    shows: "Only the number: there is nothing to compare it with yet.",
    widgetSays: ["Orders", "1,310"],
    visible: [TITLE, FORMAT, DECIMALS, SHORT],
    moreOptions: MORE,
    leftOut: [ONE_COLUMN, { what: "Higher is worse", why: "Nothing moved, so nothing has a color.", code: "higherIsWorse" }],
    traps: [{ what: "A change of 0%", why: "It would say that nothing changed. Nobody knows that.", widgetNeverSays: "%" }],
  },
  {
    id: "trend-from-zero",
    name: "Trend: the month before was zero",
    widget: "trend",
    question: months(1, "new_customers", [12, 0, 30]),
    settings: { field: "new_customers", dateField: "month", format: "number" },
    shows: "How many more there are, in the number's own unit.",
    widgetSays: ["New customers", "30", "▲ 30 vs"],
    visible: [TITLE, FORMAT, DECIMALS, WORSE],
    moreOptions: MORE,
    leftOut: [ONE_COLUMN, ...LEFT_OUT],
    traps: [{ what: "A percentage", why: "30 is no percentage of nothing: it would be endless.", widgetNeverSays: "%" }],
  },
  {
    id: "trend-percentage",
    name: "Trend: a percentage",
    widget: "trend",
    question: months(1, "on_time_rate", [0.91, 0.9, 0.93]),
    settings: { field: "on_time_rate", dateField: "month", format: "percent" },
    shows: "The percentage, and how many points it moved.",
    widgetSays: ["On time rate", "93%", "3.0 points vs"],
    visible: [TITLE, FORMAT, DECIMALS, WORSE],
    moreOptions: MORE,
    leftOut: [ONE_COLUMN, ...LEFT_OUT],
    traps: [{ what: "A percentage of a percentage", why: "From 90% to 93% it grew by 3.3%, and everybody would read three points.", widgetNeverSays: "3.3%" }],
  },
  {
    id: "trend-no-date",
    name: "Trend: no date in the data",
    widget: "trend",
    question: { table: "dash_demo.orders", summarize: [{ aggregation: "sum", field: "total_amount" }], groupBy: ["channel"] },
    settings: { field: "total_amount_sum", format: "currency", currency: "USD", decimals: 0 },
    shows: "No number: channels do not follow one another. It says what it lacks, and offers what shows them.",
    widgetSays: ["A trend needs a date and a number", "Show it as a"],
    visible: [{ id: "inputWidgetTitle", label: "Title", why: "It stays with the widget, whatever shows the data in the end." }],
    moreOptions: [],
    leftOut: [{ what: "A change from one channel to the next", why: "It would depend on the order of the rows." }],
    traps: [{ what: "Higher is worse", why: "There is no change to color.", control: "chkTrendHigherIsWorse" }],
  },
];
