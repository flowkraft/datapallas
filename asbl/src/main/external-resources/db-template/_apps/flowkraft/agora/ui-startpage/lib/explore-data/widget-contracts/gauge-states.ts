// The states of a gauge: one number between the two ends of its scale.
import type { ContractControl, LeftOut, WidgetState } from "./form";

const TITLE: ContractControl = { id: "inputWidgetTitle", label: "Title", why: "What the number is, in the owner's words. Empty, the column says it." };
const MINIMUM: ContractControl = { id: "inputGaugeMin", label: "Minimum", why: "A scale that starts at zero says little of a number that is never below 80%." };
const MAXIMUM: ContractControl = { id: "inputGaugeMax", label: "Maximum", why: "What \"full\" is, only the owner knows. Until it is typed there is room for twice the number." };
const FORMAT: ContractControl = { id: "selectGaugeFormat", label: "Number format", why: "The number in the middle and the two ends are written in it." };
const CURRENCY: ContractControl = { id: "selectGaugeCurrency", label: "Currency", why: "The amount is money, and nothing in the data says whose." };
const DECIMALS: ContractControl = { id: "inputGaugeDecimals", label: "Decimals", why: "Nobody needs the cents of a large amount." };
const SHORT: ContractControl = { id: "chkGaugeCompact", label: "Short numbers (1.2K)", why: "The middle of a small gauge has room for few digits." };
const RANGES: ContractControl = { id: "btnGaugeBands-*", label: "Colored ranges", why: "Whether a number is good or bad is the owner's to say: no colors until they ask for them." };
const MORE: ContractControl[] = [
  { id: "inputGaugePrefix", label: "Prefix", why: "For a sign no format writes." },
  { id: "inputGaugeSuffix", label: "Suffix", why: "For a unit, as \" km\" or \" days\"." },
  { id: "inputWidgetSubtitle", label: "Subtitle", why: "Room for the period or the source, under the gauge." },
  { id: "inputNoDataMessage", label: "When there is no data, say", why: "An empty tile can say why it is empty in the owner's own words." },
];
const ONE_COLUMN: LeftOut = { what: "Which column", why: "There is one, and nothing to choose.", code: "field" };
const LEFT_OUT: LeftOut[] = [
  { what: "The colors of the ranges", why: "Red, yellow and green are read without a legend. Others are for the published file.", code: "bands { color }" },
  { what: "A mark for the goal", why: "That is a Progress, one click away under \"Visualize as\"." },
];
const TOTAL = { table: "dash_demo.orders", summarize: [{ aggregation: "SUM", field: "total_amount" }] };
const AS_MONEY = { field: "total_amount_sum", format: "currency", currency: "USD", decimals: 0 };
const NO_JUDGEMENT = { what: "Higher is worse", why: "Without colors there is nothing it would change.", control: "chkGaugeHigherIsWorse" };

export const GAUGE_STATES: WidgetState[] = [
  {
    id: "gauge-one-number",
    name: "Gauge: one number",
    widget: "gauge",
    question: TOTAL,
    settings: AS_MONEY,
    shows: "The total in the middle, the arc filled up to it in one color, and the two ends of the scale. No end was typed: there is room to grow.",
    widgetSays: ["Total amount", "$"],
    visible: [TITLE, MINIMUM, MAXIMUM, FORMAT, CURRENCY, DECIMALS, SHORT, RANGES],
    moreOptions: MORE,
    leftOut: [ONE_COLUMN, ...LEFT_OUT],
    traps: [NO_JUDGEMENT, { what: "The name the query gave it", why: "A reader should not meet a name with a \"_\" in it.", widgetNeverSays: "total_amount_sum" }],
  },
  {
    id: "gauge-percentage",
    name: "Gauge: a percentage",
    widget: "gauge",
    question: { sql: "SELECT AVG(CASE WHEN status = 'completed' THEN 1.0 ELSE 0.0 END) AS completed_rate FROM dash_demo.orders" },
    settings: { field: "completed_rate", format: "percent" },
    shows: "The share of completed orders on a scale from 0% to 100%.",
    widgetSays: ["Completed rate", "%", "0%", "100%"],
    visible: [TITLE, MINIMUM, MAXIMUM, FORMAT, DECIMALS, RANGES],
    moreOptions: MORE,
    leftOut: [ONE_COLUMN, ...LEFT_OUT],
    traps: [{ what: "Short numbers", why: "A percentage has no short form.", control: "chkGaugeCompact" }],
  },
  {
    id: "gauge-colored-ranges",
    name: "Gauge: colored ranges",
    widget: "gauge",
    question: { sql: "SELECT AVG(CASE WHEN status = 'completed' THEN 1.0 ELSE 0.0 END) AS completed_rate FROM dash_demo.orders" },
    settings: { field: "completed_rate", format: "percent", bands: [{ to: 0.5 }, { to: 0.8 }, {}] },
    shows: "The scale in red, yellow and green, and a mark where the number is.",
    widgetSays: ["Completed rate", "%"],
    visible: [
      TITLE, MINIMUM, MAXIMUM, FORMAT, DECIMALS, RANGES,
      { id: "inputGaugeBand-0", label: "up to", why: "Where red ends. Empty, the ranges share the scale evenly, and the box says where that is." },
      { id: "inputGaugeBand-1", label: "up to", why: "Where yellow ends. The last range always goes to the maximum, and has no box." },
      { id: "chkGaugeHigherIsWorse", label: "Higher is worse", why: "Late deliveries, returns, debts: the colors go the other way round." },
    ],
    moreOptions: MORE,
    leftOut: [ONE_COLUMN, ...LEFT_OUT],
    traps: [{ what: "The end of the last range", why: "It is the maximum, and a second box for it could only contradict the first.", control: "inputGaugeBand-2" }],
  },
  {
    id: "gauge-above-the-maximum",
    name: "Gauge: above the maximum",
    widget: "gauge",
    question: { table: "dash_demo.orders", summarize: [{ aggregation: "COUNT", field: "*" }] },
    settings: { field: "count", format: "number", max: 20000 },
    shows: "A full arc, the number as it is in the middle, and 20,000 at the end of the scale.",
    widgetSays: ["Count", "24,000", "20K"],
    visible: [TITLE, MINIMUM, MAXIMUM, FORMAT, DECIMALS, SHORT, RANGES],
    moreOptions: MORE,
    leftOut: [ONE_COLUMN, ...LEFT_OUT, { what: "A warning", why: "The number and the end of the scale stand next to each other and say it." }],
    traps: [NO_JUDGEMENT],
  },
  {
    id: "gauge-below-zero",
    name: "Gauge: below zero",
    widget: "gauge",
    question: { sql: "SELECT -1250 AS balance" },
    settings: { field: "balance", format: "currency", currency: "USD", decimals: 0 },
    shows: "Zero at the top of the arc, and the arc filled from there to the left.",
    widgetSays: ["Balance", "-$1,250"],
    visible: [TITLE, MINIMUM, MAXIMUM, FORMAT, CURRENCY, DECIMALS, SHORT, RANGES],
    moreOptions: MORE,
    leftOut: [ONE_COLUMN, ...LEFT_OUT],
    traps: [NO_JUDGEMENT],
  },
  {
    id: "gauge-maximum-from-a-column",
    name: "Gauge: the maximum is a column",
    widget: "gauge",
    question: { sql: "SELECT 412 AS seats_taken, 550 AS capacity" },
    settings: { field: "seats_taken", maxField: "capacity", format: "number" },
    shows: "The seats taken out of the capacity, which the data says itself.",
    widgetSays: ["Seats taken", "412", "550"],
    visible: [
      { id: "selectGaugeField", label: "Value", why: "There are two numbers, and one of them is shown." }, TITLE, MINIMUM,
      { id: "selectGaugeMaxField", label: "Maximum from", why: "The data has the number: nobody has to type it, or type it again when it changes." },
      FORMAT, DECIMALS, RANGES,
    ],
    moreOptions: MORE,
    leftOut: LEFT_OUT,
    traps: [{ what: "The maximum to type", why: "It comes from the column, and two places to set it would contradict each other.", control: "inputGaugeMax" }],
  },
];
