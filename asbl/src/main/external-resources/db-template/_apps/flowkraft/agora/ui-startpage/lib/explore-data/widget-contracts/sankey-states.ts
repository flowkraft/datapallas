// The states of a Sankey: how much goes from one group to another.
import type { ContractControl, LeftOut, WidgetState } from "./form";

const FROM: ContractControl = { id: "selectSankeySource", label: "From", why: "Either name can stand on the left. Picked in the other place, the two change places." };
const TO: ContractControl = { id: "selectSankeyTarget", label: "To", why: "Either name can stand on the right. Picked in the other place, the two change places." };
const TITLE: ContractControl = { id: "inputWidgetTitle", label: "Title", why: "It says what flows from where to where by itself, and an owner has better words for it." };
const FORMAT: ContractControl = { id: "selectSankeyFormat", label: "Number format", why: "The number beside each name and in the tooltips is written in it." };
const CURRENCY: ContractControl = { id: "selectSankeyCurrency", label: "Currency", why: "The amounts are money, and nothing in the data says whose." };
const DECIMALS: ContractControl = { id: "inputSankeyDecimals", label: "Decimals", why: "Nobody needs the cents of a large amount." };
const SHORT: ContractControl = { id: "chkSankeyCompact", label: "Short numbers (1.2K)", why: "Leaves room for the flows when the numbers are long." };
const COLORS: ContractControl = { id: "btnSankeyPalette-*", label: "Colors", why: "To match the company's colors or the other widgets." };
const NUMBERS: ContractControl = { id: "chkSankeyLabels", label: "Write the numbers on the chart", why: "Beside each name. Without them the names alone say what matters on a small one." };
const MORE: ContractControl[] = [
  { id: "chkSankeyClicksFilter", label: "Clicks filter the dashboard", why: "Lets a reader pick a name and see the other widgets for it alone." },
  { id: "chkWidgetTitle", label: "Show the title", why: "A heading over the widget may say it already." },
  { id: "inputWidgetSubtitle", label: "Subtitle", why: "Room for the period or the source, under the title." },
  { id: "inputNoDataMessage", label: "When there is no data, say", why: "An empty one can say why it is empty in the owner's own words." },
];

const ONE_NUMBER: LeftOut = { what: "Value", why: "There is one number, and nothing to choose.", code: "field" };
const LEFT_OUT: LeftOut[] = [
  { what: "The space between the names, the width of the bars", why: "They fit by themselves, and nobody comes to a dashboard for that.", code: "nodePadding, nodeWidth" },
  { what: "Colors by where a flow ends", why: "A flow has the color of where it starts, and the pointer says both ends." },
];
const NO_LOOP = { what: "The same column on both sides", why: "Nothing flows from a column into itself: picked twice, the two change places.", control: "selectSankeyValue" };
const VISITS = { sourceField: "source", targetField: "target", field: "visits", format: "number" };

export const SANKEY_STATES: WidgetState[] = [
  {
    id: "sankey-two-names",
    name: "Sankey: two names and a number",
    widget: "sankey",
    question: { cube: "dd-sales", dimensions: ["Channel", "Category"], measures: ["Revenue"] },
    settings: { sourceField: "Channel", targetField: "Category", field: "Revenue", format: "currency", currency: "EUR", decimals: 0, columnSettings: { Revenue: { format: "currency", currency: "EUR" } } },
    shows: "How the revenue of each channel divides over the categories, the largest on top, with each name's own number beside it.",
    widgetSays: ["Revenue from channel to category", "€"],
    visible: [FROM, TO, TITLE, FORMAT, CURRENCY, DECIMALS, SHORT, COLORS, NUMBERS],
    moreOptions: MORE,
    leftOut: [ONE_NUMBER, ...LEFT_OUT],
    traps: [NO_LOOP],
  },
  {
    id: "sankey-several-steps",
    name: "Sankey: several steps",
    widget: "sankey",
    question: { sql: "SELECT * FROM (VALUES ('Search', 'Home', 900), ('Ads', 'Home', 400), ('Ads', 'Offer', 500), ('Home', 'Offer', 600), ('Offer', 'Basket', 450), ('Basket', 'Order', 200)) AS t(source, target, visits)" },
    settings: VISITS,
    shows: "A visit on its way: what one row ends at, another one starts from, so the steps stand one behind the other.",
    widgetSays: ["Visits", "Search", "Order"],
    visible: [FROM, TO, TITLE, FORMAT, DECIMALS, COLORS, NUMBERS],
    moreOptions: MORE,
    leftOut: [ONE_NUMBER, ...LEFT_OUT],
    traps: [NO_LOOP],
  },
  {
    id: "sankey-in-circles",
    name: "Sankey: flows that go back",
    widget: "sankey",
    question: { sql: "SELECT * FROM (VALUES ('Home', 'Offer', 900), ('Offer', 'Home', 300), ('Offer', 'Basket', 500), ('Basket', 'Basket', 40)) AS t(source, target, visits)" },
    settings: VISITS,
    shows: "Where they start on the left and where they end on the right. A name that is both stands on both sides, in the same color, and nothing is left out.",
    widgetSays: ["Visits", "Home", "Basket"],
    visible: [FROM, TO, TITLE, FORMAT, DECIMALS, COLORS, NUMBERS],
    moreOptions: MORE,
    leftOut: [ONE_NUMBER, ...LEFT_OUT],
    traps: [{ what: "An error about a circle", why: "People do go back to the page they came from. It is no mistake in the data.", widgetNeverSays: "circular" }],
  },
  {
    id: "sankey-many-names",
    name: "Sankey: more names than there is room for",
    widget: "sankey",
    question: { sql: "SELECT channel, 'Product ' || (order_id % 60) AS product, SUM(total_amount) AS revenue FROM dash_demo.orders GROUP BY 1, 2" },
    settings: { sourceField: "channel", targetField: "product", field: "revenue", format: "currency", currency: "USD", decimals: 0 },
    shows: "The largest products by name, and the rest as one, so that the flows still add up.",
    widgetSays: ["Revenue from channel to product", "Other ("],
    visible: [FROM, TO, TITLE, FORMAT, CURRENCY, DECIMALS, SHORT, COLORS, NUMBERS],
    moreOptions: MORE,
    leftOut: [ONE_NUMBER, { what: "How many names", why: "As many as can be read one under the other. A larger widget shows more." }, ...LEFT_OUT],
    traps: [NO_LOOP],
  },
  {
    id: "sankey-below-zero",
    name: "Sankey: a number below zero and a name that is missing",
    widget: "sankey",
    question: { sql: "SELECT * FROM (VALUES ('web', 'Toys', 900), ('web', 'Books', -300), ('store', 'Toys', 500), ('store', NULL, 40)) AS t(channel, category, revenue)" },
    settings: { sourceField: "channel", targetField: "category", field: "revenue", format: "currency", currency: "USD" },
    shows: "What flows, \"(none)\" for the name that is missing, and a line that says which flow is below zero and not drawn.",
    widgetSays: ["Revenue from channel to category", "(none)", "Below zero and not drawn: web → Books (-$300.00)"],
    visible: [FROM, TO, TITLE, FORMAT, CURRENCY, DECIMALS, COLORS, NUMBERS],
    moreOptions: MORE,
    leftOut: [ONE_NUMBER, ...LEFT_OUT],
    traps: [NO_LOOP],
  },
  {
    id: "sankey-of-averages",
    name: "Sankey: a number that does not add up",
    widget: "sankey",
    question: { table: "dash_demo.orders", summarize: [{ aggregation: "AVG", field: "total_amount" }], groupBy: ["channel", "status"] },
    settings: { sourceField: "status", targetField: "channel", field: "total_amount_avg", format: "currency", currency: "USD", decimals: 0 },
    shows: "Why there is no Sankey of averages, and one click that shows them in a chart that can.",
    widgetSays: ["A sankey needs sums or counts, not averages.", "Show it as a bar chart"],
    visible: [TITLE],
    moreOptions: [],
    leftOut: [{ what: "Everything but the title", why: "Nothing is drawn that it would change." }],
    traps: [{ what: "From, To", why: "Averages of averages are true in no order.", control: "selectSankeySource" }],
  },
];
