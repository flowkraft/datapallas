// The states of a value: one number, or one text or date, and its name.
import type { ContractControl, LeftOut, WidgetState } from "./form";

const TITLE: ContractControl = { id: "inputWidgetTitle", label: "Title", why: "What the number is, in the owner's words. Empty, the column says it: \"Total amount\"." };
const HOW: ContractControl[] = [
  { id: "selectValueFormat", label: "Number format", why: "Money should read as money and a share as a percentage. Each choice shows this very number." },
  { id: "selectValueCurrency", label: "Currency", why: "The amount is money, and nothing in the data says whose." },
  { id: "inputValueDecimals", label: "Decimals", why: "Nobody needs the cents of a large amount; for a small one they matter." },
  { id: "chkValueCompact", label: "Short numbers (1.2K)", why: "A number read from far away is better short." },
];
const AROUND: ContractControl[] = [
  { id: "inputValuePrefix", label: "Prefix", why: "For a sign no format writes." },
  { id: "inputValueSuffix", label: "Suffix", why: "For a unit, as \" km\" or \" days\"." },
];
const AROUND_THE_TILE: ContractControl[] = [
  { id: "inputWidgetSubtitle", label: "Subtitle", why: "Room for the period or the source, under the number." },
  { id: "inputNoDataMessage", label: "When there is no data, say", why: "An empty tile can say why it is empty in the owner's own words." },
];
const LEFT_OUT: LeftOut[] = [
  { what: "The size of the number", why: "It fills its tile and gets smaller when it is long: make the tile larger and the number is larger." },
  { what: "The change from the period before", why: "That is a Trend, one click away under \"Visualize as\"." },
];

export const VALUE_STATES: WidgetState[] = [
  {
    id: "value-one-number",
    name: "Value: one number",
    widget: "value",
    question: { table: "dash_demo.orders", summarize: [{ aggregation: "sum", field: "total_amount" }] },
    settings: { field: "total_amount_sum", format: "currency", currency: "USD", decimals: 0 },
    shows: "The total amount of all orders, large, with its name above it.",
    widgetSays: ["Total amount", "$"],
    visible: [TITLE, ...HOW],
    moreOptions: [...AROUND, ...AROUND_THE_TILE],
    leftOut: [{ what: "Which column", why: "There is one, and nothing to choose.", code: "field" }, ...LEFT_OUT],
    traps: [
      { what: "The column to show", why: "A list of one is a question without a choice.", control: "selectValueField" },
      { what: "The name the query gave it", why: "A reader of the dashboard should not meet a name with a \"_\" in it.", widgetNeverSays: "total_amount_sum" },
    ],
  },
  {
    id: "value-one-row-several-numbers",
    name: "Value: one row, several numbers",
    widget: "value",
    question: {
      table: "dash_demo.orders",
      summarize: [{ aggregation: "sum", field: "total_amount" }, { aggregation: "avg", field: "total_amount" }],
    },
    settings: { field: "total_amount_sum", format: "currency", currency: "USD", decimals: 0 },
    shows: "The first of the numbers. The other ones wait in the list, one click away.",
    widgetSays: ["Total amount", "$"],
    visible: [{ id: "selectValueField", label: "Value", why: "There are two numbers, and one of them is shown." }, TITLE, ...HOW],
    moreOptions: [...AROUND, ...AROUND_THE_TILE],
    leftOut: [{ what: "Two numbers in one tile", why: "Two tiles side by side read better, and each can be moved. \"Duplicate\" is in the widget's menu." }, ...LEFT_OUT],
    traps: [{ what: "The name of the other number", why: "The title must follow the number that is shown.", widgetNeverSays: "Average total amount" }],
  },
  {
    id: "value-one-date",
    name: "Value: one date",
    widget: "value",
    question: { table: "dash_demo.orders", summarize: [{ aggregation: "max", field: "order_ts" }] },
    settings: { field: "order_ts_max", format: "date" },
    shows: "The day of the last order, written as a date.",
    widgetSays: ["Latest order time"],
    visible: [TITLE],
    moreOptions: AROUND_THE_TILE,
    leftOut: [{ what: "How the date is written", why: "It is written as every date of the dashboard is.", code: "format" }, LEFT_OUT[0]],
    traps: [{ what: "Number format", why: "There is no number to write.", control: "selectValueFormat" }],
  },
  {
    id: "value-one-text",
    name: "Value: one text",
    widget: "value",
    question: { sql: "SELECT channel AS busiest_channel FROM dash_demo.orders GROUP BY channel ORDER BY COUNT(*) DESC, channel LIMIT 1" },
    settings: { field: "busiest_channel", format: "raw" },
    shows: "The channel with the most orders, as large as a number would be.",
    widgetSays: ["Busiest channel"],
    visible: [TITLE],
    moreOptions: AROUND_THE_TILE,
    leftOut: [LEFT_OUT[0]],
    traps: [{ what: "Decimals", why: "There is no number to write.", control: "inputValueDecimals" }],
  },
  {
    id: "value-many-rows",
    name: "Value: many rows",
    widget: "value",
    question: { table: "dash_demo.orders", summarize: [{ aggregation: "sum", field: "total_amount" }], groupBy: ["channel"] },
    settings: { field: "total_amount_sum", format: "currency", currency: "USD", decimals: 0 },
    shows: "No number: one of several rows would look like the whole. It says so, and offers what shows them all.",
    widgetSays: ["A value needs one number", "Show it as a"],
    visible: [{ id: "inputWidgetTitle", label: "Title", why: "It stays with the widget, whatever shows the data in the end." }],
    moreOptions: [],
    leftOut: [{ what: "The first, the last or the sum of the rows", why: "The question says which number it is: without \"Group by\" there is one, and it is the sum." }],
    traps: [{ what: "Number format", why: "There is nothing to write a number for yet.", control: "selectValueFormat" }],
  },
  {
    id: "value-nothing-returned",
    name: "Value: no rows",
    widget: "value",
    question: { table: "dash_demo.orders", summarize: [{ aggregation: "sum", field: "total_amount" }] },
    settings: { field: "total_amount_sum", format: "currency", currency: "USD", decimals: 0 },
    answer: "empty",
    shows: "Its name, and that there are no rows.",
    widgetSays: ["Total amount", "No rows to show"],
    visible: [TITLE, ...HOW.slice(0, 3)],
    moreOptions: [...AROUND, ...AROUND_THE_TILE],
    leftOut: LEFT_OUT,
    traps: [{ what: "Zero", why: "No rows is not the number zero.", widgetNeverSays: "$0" }],
  },
];
