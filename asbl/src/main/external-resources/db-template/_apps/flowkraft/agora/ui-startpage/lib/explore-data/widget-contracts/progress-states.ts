// The states of a progress bar: one number against its goal.
import type { ContractControl, LeftOut, WidgetState } from "./form";

const TITLE: ContractControl = { id: "inputWidgetTitle", label: "Title", why: "What the number is, in the owner's words. Empty, the column says it." };
const GOAL: ContractControl = { id: "inputProgressGoal", label: "Goal", why: "How much is 100%: without it there is no progress to show." };
const FORMAT: ContractControl = { id: "selectProgressFormat", label: "Number format", why: "The number and its goal are written in it." };
const CURRENCY: ContractControl = { id: "selectProgressCurrency", label: "Currency", why: "The amount is money, and nothing in the data says whose." };
const DECIMALS: ContractControl = { id: "inputProgressDecimals", label: "Decimals", why: "Nobody needs the cents of a large amount." };
const SHORT: ContractControl = { id: "chkProgressCompact", label: "Short numbers (1.2K)", why: "Two long numbers side by side are hard to compare." };
const MORE: ContractControl[] = [
  { id: "inputProgressPrefix", label: "Prefix", why: "For a sign no format writes." },
  { id: "inputProgressSuffix", label: "Suffix", why: "For a unit, as \" km\" or \" days\"." },
  { id: "inputWidgetSubtitle", label: "Subtitle", why: "Room for the period or the source, under the bar." },
  { id: "inputNoDataMessage", label: "When there is no data, say", why: "An empty tile can say why it is empty in the owner's own words." },
];
const ONE_COLUMN: LeftOut = { what: "Which column", why: "There is one, and nothing to choose.", code: "field" };
const LEFT_OUT: LeftOut[] = [
  { what: "The color of the bar", why: "It has the main color of the page, as every tile.", code: "color" },
  { what: "Red, yellow and green", why: "Half of the goal is bad news in December and good news in June: the bar does not judge. A Gauge has ranges for it." },
];
const COUNT = { table: "dash_demo.orders", summarize: [{ aggregation: "count", field: "*" }] };
const RATE = { sql: "SELECT AVG(CASE WHEN status = 'completed' THEN 1.0 ELSE 0.0 END) AS completed_rate FROM dash_demo.orders" };

export const PROGRESS_STATES: WidgetState[] = [
  {
    id: "progress-no-goal-yet",
    name: "Progress: no goal yet",
    widget: "progress",
    question: COUNT,
    settings: { field: "count", format: "number" },
    shows: "A question instead of a bar: a goal that was made up would tell a story that is not true.",
    widgetSays: ["How much is 100%?"],
    visible: [TITLE, GOAL, FORMAT, DECIMALS, SHORT],
    moreOptions: MORE,
    leftOut: [ONE_COLUMN, ...LEFT_OUT],
    traps: [{ what: "A percentage", why: "Of what? Nobody said yet.", widgetNeverSays: " of " }],
  },
  {
    id: "progress-toward-a-goal",
    name: "Progress: on the way to a goal",
    widget: "progress",
    question: { table: "dash_demo.orders", summarize: [{ aggregation: "sum", field: "total_amount" }] },
    settings: { field: "total_amount_sum", format: "currency", currency: "USD", decimals: 0, goal: 5000000 },
    shows: "The total, its goal beside it, how much of it that is, and a bar in one color.",
    widgetSays: ["Total amount", "of $5,000,000", "%"],
    visible: [TITLE, GOAL, FORMAT, CURRENCY, DECIMALS, SHORT],
    moreOptions: MORE,
    leftOut: [ONE_COLUMN, ...LEFT_OUT],
    traps: [{ what: "The name the query gave it", why: "A reader should not meet a name with a \"_\" in it.", widgetNeverSays: "total_amount_sum" }],
  },
  {
    id: "progress-above-the-goal",
    name: "Progress: above the goal",
    widget: "progress",
    question: COUNT,
    settings: { field: "count", format: "number", goal: 20000 },
    shows: "A full bar with a mark where the goal was, and a percentage above 100.",
    widgetSays: ["Count", "of 20,000", "120%"],
    visible: [TITLE, GOAL, FORMAT, DECIMALS, SHORT],
    moreOptions: MORE,
    leftOut: [ONE_COLUMN, ...LEFT_OUT, { what: "\"Exceeded\"", why: "120% says it, in every language." }],
    traps: [{ what: "100%", why: "A bar that stops at its goal hides the best news of the page.", widgetNeverSays: "exceeded" }],
  },
  {
    id: "progress-percentage",
    name: "Progress: a percentage",
    widget: "progress",
    question: RATE,
    settings: { field: "completed_rate", format: "percent" },
    shows: "The percentage and a bar filled that far. All of a share is 100%: nobody has to type it.",
    widgetSays: ["Completed rate", "%"],
    visible: [TITLE, GOAL, FORMAT, DECIMALS],
    moreOptions: MORE,
    leftOut: [ONE_COLUMN, ...LEFT_OUT],
    traps: [{ what: "\"of 100%\"", why: "It is what a percentage means.", widgetNeverSays: "of 100%" }],
  },
  {
    id: "progress-percentage-with-a-goal",
    name: "Progress: a percentage with a goal",
    widget: "progress",
    question: RATE,
    settings: { field: "completed_rate", format: "percent", goal: 0.95 },
    shows: "The bar still ends at 100%, and a mark stands at the goal, 95%.",
    widgetSays: ["Completed rate", "goal 95%"],
    visible: [TITLE, GOAL, FORMAT, DECIMALS],
    moreOptions: MORE,
    leftOut: [ONE_COLUMN, ...LEFT_OUT],
    traps: [{ what: "A percentage of a percentage", why: "\"92% of 95%\" is 87%, and that is not what is meant.", widgetNeverSays: "of 95%" }],
  },
  {
    id: "progress-below-zero",
    name: "Progress: below zero",
    widget: "progress",
    question: { sql: "SELECT -1250 AS profit" },
    settings: { field: "profit", format: "currency", currency: "USD", decimals: 0, goal: 10000 },
    shows: "The loss, its goal beside it, and an empty bar.",
    widgetSays: ["Profit", "-$1,250", "of $10,000"],
    visible: [TITLE, GOAL, FORMAT, CURRENCY, DECIMALS, SHORT],
    moreOptions: MORE,
    leftOut: [ONE_COLUMN, ...LEFT_OUT],
    traps: [{ what: "A percentage below zero", why: "Nobody is minus 13% on the way.", widgetNeverSays: "-13%" }],
  },
  {
    id: "progress-goal-from-a-column",
    name: "Progress: the goal is a column",
    widget: "progress",
    question: { sql: "SELECT 73000 AS sales, 90000 AS sales_target" },
    settings: { field: "sales", goalField: "sales_target", format: "currency", currency: "USD", decimals: 0 },
    shows: "The sales against the target of the same row.",
    widgetSays: ["Sales", "$73,000", "of $90,000", "81%"],
    visible: [
      { id: "selectProgressField", label: "Value", why: "There are two numbers, and one of them is shown." }, TITLE,
      { id: "selectProgressGoalField", label: "Goal from", why: "The data has the number: nobody has to type it, or type it again when it changes." },
      FORMAT, CURRENCY, DECIMALS, SHORT,
    ],
    moreOptions: MORE,
    leftOut: LEFT_OUT,
    traps: [{ what: "The goal to type", why: "It comes from the column, and two places to set it would contradict each other.", control: "inputProgressGoal" }],
  },
];
