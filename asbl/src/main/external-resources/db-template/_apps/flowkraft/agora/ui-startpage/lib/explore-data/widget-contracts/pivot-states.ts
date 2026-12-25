// The states of a pivot: a number where two groups meet, asked of a table, of SQL and of a cube.
import { FROM_DASHBOARD, IN_DOLLARS, whichCurrency } from "./dashboard-controls";
import type { ContractControl, LeftOut, WidgetState } from "./form";
import { AROUND_THE_TILE, COLUMN_AROUND, COLUMN_BACK, COLUMN_FORMAT, COLUMN_OF_MONEY, COLUMN_TITLE } from "./table-states";

const USED: ContractControl[] = [
  { id: "btnDragPivotField-*", label: "Rows", why: "What stands where is the pivot. A field is dragged between Rows, Columns and Values, or within its own list." },
  { id: "btnEditColumn-*", label: "Rows", why: "Opens a field: its title, its format. The name of the field is what a person clicks to change it." },
  { id: "btnRemovePivotField-*", label: "Rows", why: "Takes a field out of the pivot in one click. \"+ Add a field\" has it then." },
];
const SWAP: ContractControl = { id: "btnSwapPivotAxes", label: "Columns", why: "The other way round is often the one that reads better, and it takes two drags by hand." };
const FIELDS = [...USED, SWAP];
const ADD: ContractControl = { id: "btnAddPivotField-*", label: "Rows", why: "One click puts a field in, and nobody has to know which: each list offers what makes sense there, the best first, and says how many rows or columns it makes." };
const BACK: ContractControl = { ...COLUMN_BACK, label: "Back to the pivot" };
const SOME_LEFT_OUT = [...USED, ADD, SWAP];
const TITLE: ContractControl = { id: "inputWidgetTitle", label: "Title", why: "What is counted by what, in the owner's words." };
const CURRENCY = FROM_DASHBOARD.currency("Pivot");
const HEAT: ContractControl = { id: "chkPivotHeatmap", label: "Heat map", why: "Colors the cells by their number, so the high ones are seen before one is read." };
const ROW_TOTALS: ContractControl = { id: "chkPivotRowTotals", label: "Row totals", why: "Each line summed at its end. A narrow tile may do without." };
const COL_TOTALS: ContractControl = { id: "chkPivotColTotals", label: "Column totals", why: "Each column summed at its foot, where a table has its totals too." };

const SUBTOTALS: ContractControl = { id: "chkPivotSubtotals", label: "Subtotals", why: "With two names down the rows, the sum of each group of the first one." };
const ROW_ORDER: ContractControl = { id: "selectPivotRowOrder", label: "Row order", why: "The largest first answers most questions. A list a reader looks something up in goes by name." };
const COL_ORDER: ContractControl = { id: "selectPivotColOrder", label: "Column order", why: "The same for what stands side by side." };
const HEAT_WITHIN: ContractControl = { id: "btnPivotHeat-*", label: "Heat within", why: "With one very large row every other one is pale. Each row on its own shows its own high and low." };
const REARRANGE: ContractControl = { id: "chkPivotFieldList", label: "Readers can rearrange it", why: "A reader who explores may move the fields on the published page. Most only read." };

const LEFT_OUT: LeftOut[] = [
  { what: "Charts inside the pivot", why: "The Chart widget draws them better, one click away under \"Visualize as\".", code: "type" },
  { what: "How each number is summed", why: "The question in the Data tab says it, once for every number. The pivot keeps to it, and leaves the total of an average empty.", code: "aggregation" },
  { what: "Folding a group away", why: "A dashboard is read at a glance: what is folded is not seen. For a list to open and close there is \"Readers can rearrange it\"." },
];

const BY_CHANNEL_AND_STATUS = { table: "dash_demo.orders", summarize: [{ aggregation: "SUM", field: "total_amount" }], groupBy: ["channel", "status"] };
const GROUPED = { rows: ["channel"], cols: ["status"], values: ["total_amount_sum"], rowOrder: "value_z_to_a", colOrder: "value_z_to_a" };
/** The same with the status taken out: nothing stands across any more, so nothing is sorted there. */
const LEFT_WITH_CHANNELS = { rows: ["channel"], cols: [], values: ["total_amount_sum"], rowOrder: "value_z_to_a" };

export const PIVOT_STATES: WidgetState[] = [
  {
    id: "pivot-raw-rows",
    name: "Pivot: rows nobody has summarized",
    widget: "pivot",
    question: { table: "dash_demo.orders" },
    settings: {},
    shows: "What a pivot is for, and a button that asks a first question about the orders.",
    widgetSays: ["orders is not summarized yet", "Summarize it for me"],
    visible: [TITLE],
    moreOptions: [],
    leftOut: [{ what: "Rows, columns and values", why: "24,000 orders are no pivot yet. They come with the first question." }],
    traps: [{ what: "The fields", why: "Eighteen columns of raw orders are not what a pivot is made of.", control: "btnDragPivotField-*" }],
  },
  {
    id: "pivot-two-names",
    name: "Pivot: two names and one number",
    widget: "pivot",
    dashboard: IN_DOLLARS,
    question: BY_CHANNEL_AND_STATUS,
    settings: { dslConfig: GROUPED },
    shows: "Channels down, statuses across, the largest first, and the totals of both that add up to all orders.",
    widgetSays: ["Channel", "Web", "Totals", "$66,080,882.34"],
    visible: [...FIELDS, TITLE, HEAT, ROW_TOTALS, COL_TOTALS],
    moreOptions: [ROW_ORDER, COL_ORDER, REARRANGE, ...AROUND_THE_TILE, CURRENCY],
    leftOut: LEFT_OUT,
    traps: [
      { what: "Summarize by", why: "Each cell is one number of the answer: there is nothing left to summarize.", control: "selectPivotAggregation" },
      { what: "The names of the database", why: "A reader of the dashboard should not meet a name with a \"_\" in it.", widgetNeverSays: "total_amount_sum" },
    ],
  },
  {
    id: "pivot-one-name",
    name: "Pivot: one name",
    widget: "pivot",
    dashboard: IN_DOLLARS,
    question: { table: "dash_demo.orders", summarize: [{ aggregation: "COUNT", field: "*" }, { aggregation: "SUM", field: "total_amount" }], groupBy: ["channel"] },
    settings: { dslConfig: { rows: ["channel"], cols: [], values: ["count", "total_amount_sum"], rowOrder: "value_z_to_a" } },
    shows: "A line for each channel with its orders and their amount, and the totals below.",
    widgetSays: ["Channel", "24,000", "$66,080,882.34"],
    visible: [...FIELDS, TITLE, HEAT, COL_TOTALS],
    moreOptions: [ROW_ORDER, REARRANGE, ...AROUND_THE_TILE, CURRENCY],
    leftOut: LEFT_OUT,
    traps: [
      { what: "Row totals", why: "Nothing stands side by side that could be added up: orders and dollars make no sum.", control: "chkPivotRowTotals" },
      { what: "Column order", why: "There is one column for each number.", control: "selectPivotColOrder" },
    ],
  },
  {
    id: "pivot-average",
    name: "Pivot: a sum and an average",
    widget: "pivot",
    dashboard: IN_DOLLARS,
    question: { table: "dash_demo.orders", summarize: [{ aggregation: "SUM", field: "total_amount" }, { aggregation: "AVG", field: "total_amount" }], groupBy: ["channel", "status"] },
    settings: { dslConfig: { ...GROUPED, values: ["total_amount_sum", "total_amount_avg"] } },
    shows: "Both numbers in each cell, the totals of the amounts, and none for the averages: averages do not add up.",
    widgetSays: ["Total amount", "Average total amount", "$66,080,882.34"],
    visible: [...FIELDS, TITLE, HEAT, ROW_TOTALS, COL_TOTALS],
    moreOptions: [ROW_ORDER, COL_ORDER, REARRANGE, ...AROUND_THE_TILE, CURRENCY],
    leftOut: LEFT_OUT,
    traps: [{ what: "A total of averages", why: "$38,298.32 is the sum of twelve averages, a number that means nothing.", widgetNeverSays: "38,298" }],
  },
  {
    id: "pivot-dates",
    name: "Pivot: months down the rows",
    widget: "pivot",
    dashboard: IN_DOLLARS,
    question: { table: "dash_demo.orders", summarize: [{ aggregation: "SUM", field: "total_amount" }], groupBy: ["order_ts", "channel"], groupByBuckets: { order_ts: "month" } },
    settings: { dslConfig: { rows: ["order_ts"], cols: ["channel"], values: ["total_amount_sum"], rowOrder: "key_a_to_z", colOrder: "value_z_to_a" } },
    shows: "The months under each other in the order of the calendar, the channels across.",
    widgetSays: ["Order date", "Marketplace", "$"],
    visible: [...FIELDS, TITLE, HEAT, ROW_TOTALS, COL_TOTALS],
    moreOptions: [ROW_ORDER, COL_ORDER, REARRANGE, ...AROUND_THE_TILE, CURRENCY],
    leftOut: LEFT_OUT,
    traps: [{ what: "The date of the database", why: "A month is a month, and not midnight of its first day.", widgetNeverSays: "00:00" }],
  },
  {
    id: "pivot-two-names-down",
    name: "Pivot: two names down the rows, with subtotals",
    widget: "pivot",
    dashboard: IN_DOLLARS,
    question: {
      table: "dash_demo.orders", summarize: [{ aggregation: "SUM", field: "total_amount" }], groupBy: ["channel", "order_ts", "status"], groupByBuckets: { order_ts: "year" },
    },
    settings: { dslConfig: { rows: ["status", "channel"], cols: ["order_ts"], values: ["total_amount_sum"], rowOrder: "value_z_to_a", colOrder: "key_a_to_z", subtotals: true } },
    shows: "The channels of each status under it, the years beside each other, and a line that sums each status.",
    widgetSays: ["Status", "Channel", "2025", "$66,080,882.34"],
    visible: [...FIELDS, TITLE, HEAT, ROW_TOTALS, COL_TOTALS],
    moreOptions: [SUBTOTALS, ROW_ORDER, COL_ORDER, REARRANGE, ...AROUND_THE_TILE, CURRENCY],
    leftOut: [{ what: "Subtotals of the columns", why: "Two names across are wide enough without a sum after each group. They are better read down the rows." }, ...LEFT_OUT],
    traps: [{ what: "Summarize by", why: "Each cell is one number of the answer.", control: "selectPivotAggregation" }],
  },
  {
    id: "pivot-heat-map",
    name: "Pivot: a heat map",
    widget: "pivot",
    question: { ...BY_CHANNEL_AND_STATUS, summarize: [{ aggregation: "COUNT", field: "*" }], groupBy: ["country_code", "channel"] },
    settings: { dslConfig: { rows: ["country_code"], cols: ["channel"], values: ["count"], type: "heatmap", rowOrder: "value_z_to_a", colOrder: "value_z_to_a" } },
    shows: "Where the many orders are, seen as color, with the numbers still there to read.",
    widgetSays: ["Country code", "24,000"],
    visible: [...FIELDS, TITLE, HEAT, ROW_TOTALS, COL_TOTALS],
    moreOptions: [ROW_ORDER, COL_ORDER, HEAT_WITHIN, REARRANGE, ...AROUND_THE_TILE],
    leftOut: [{ what: "The colors of the heat", why: "One scale that reads on a light and on a dark page, the same as in a table." }, ...LEFT_OUT],
    traps: [{ what: "Currency", why: "Orders are counted, there is no money here.", control: "selectPivotCurrency" }],
  },
  {
    id: "pivot-field-left-out",
    name: "Pivot: a field taken out",
    widget: "pivot",
    dashboard: IN_DOLLARS,
    question: BY_CHANNEL_AND_STATUS,
    settings: { dslConfig: LEFT_WITH_CHANNELS },
    shows: "The amount of each channel over all its statuses, still true: amounts add up.",
    widgetSays: ["Channel", "$36,379,909.08", "$66,080,882.34"],
    visible: [...SOME_LEFT_OUT, TITLE, HEAT, COL_TOTALS],
    moreOptions: [ROW_ORDER, REARRANGE, ...AROUND_THE_TILE, CURRENCY],
    leftOut: LEFT_OUT,
    traps: [
      { what: "Row totals", why: "Nothing stands side by side that could be added up.", control: "chkPivotRowTotals" },
      { what: "Summarize by", why: "The question has summed the orders. An average of its sums would be a number nobody understands.", control: "selectPivotAggregation" },
    ],
  },
  {
    id: "pivot-average-of-averages",
    name: "Pivot: an average without one of its names",
    widget: "pivot",
    dashboard: IN_DOLLARS,
    question: { ...BY_CHANNEL_AND_STATUS, summarize: [{ aggregation: "AVG", field: "total_amount" }] },
    settings: { dslConfig: { ...LEFT_WITH_CHANNELS, values: ["total_amount_avg"] } },
    shows: "That averages do not add up, so there is no true number to show, and a button that puts the status back.",
    widgetSays: ["does not add up", "Add “Status”"],
    visible: [...SOME_LEFT_OUT, TITLE, HEAT],
    moreOptions: [ROW_ORDER, REARRANGE, ...AROUND_THE_TILE, CURRENCY],
    leftOut: LEFT_OUT,
    traps: [{ what: "Column totals", why: "An average has no total.", control: "chkPivotColTotals" }],
  },
  {
    id: "pivot-sql-rows",
    name: "Pivot: SQL that sums nothing",
    widget: "pivot",
    question: { sql: "SELECT channel, status, total_amount FROM dash_demo.orders WHERE country_code = 'DE'" },
    settings: { dslConfig: { rows: ["channel"], cols: ["status"], values: ["total_amount"], rowOrder: "value_z_to_a", colOrder: "value_z_to_a" } },
    shows: "The orders of Germany, summed by the pivot itself, and what else it could do with them.",
    widgetSays: ["Channel", "Totals"],
    visible: [...FIELDS, TITLE, whichCurrency("Pivot"), { id: "selectPivotAggregation", label: "Summarize by", why: "Many orders meet in one cell. Automatic adds up what adds up; an average or a count is one choice away." }, HEAT, ROW_TOTALS, COL_TOTALS],
    moreOptions: [ROW_ORDER, COL_ORDER, REARRANGE, ...AROUND_THE_TILE],
    leftOut: LEFT_OUT.filter((l) => l.code !== "aggregation"),
    traps: [{ what: "The names of the database", why: "A reader of the dashboard should not meet a name with a \"_\" in it.", widgetNeverSays: "total_amount" }],
  },
  {
    id: "pivot-many-columns",
    name: "Pivot: too many columns",
    widget: "pivot",
    dashboard: IN_DOLLARS,
    question: { sql: "SELECT customer_id, channel, SUM(total_amount) AS revenue FROM dash_demo.orders GROUP BY 1, 2" },
    settings: { dslConfig: { rows: ["channel"], cols: ["customer_id"], values: ["revenue"], rowOrder: "value_z_to_a", colOrder: "value_z_to_a" } },
    shows: "That thousands of customers cannot stand side by side, and a button that puts them in the rows.",
    widgetSays: ["too many to stand side by side", "in the rows"],
    visible: [...FIELDS, TITLE, HEAT, ROW_TOTALS, COL_TOTALS],
    moreOptions: [ROW_ORDER, COL_ORDER, REARRANGE, ...AROUND_THE_TILE, CURRENCY],
    leftOut: LEFT_OUT,
    traps: [{ what: "Subtotals", why: "One name stands down the rows: it has no groups to sum.", control: "chkPivotSubtotals" }],
  },
  {
    id: "pivot-nothing-in-it",
    name: "Pivot: every field taken out",
    widget: "pivot",
    question: BY_CHANNEL_AND_STATUS,
    settings: { dslConfig: { rows: [], cols: [], values: [] } },
    shows: "That it is empty and where the fields go, with a button that lays them out.",
    widgetSays: ["This pivot is empty", "Lay it out for me"],
    visible: [ADD, TITLE],
    moreOptions: [REARRANGE, ...AROUND_THE_TILE],
    leftOut: [{ what: "Totals, order and heat map", why: "They come back with the fields they are about." }],
    traps: [{ what: "Swap rows and columns", why: "Two empty lists the other way round are two empty lists.", control: "btnSwapPivotAxes" }],
  },
  {
    id: "pivot-cube-just-added",
    name: "Pivot: a cube nobody has picked fields of",
    widget: "pivot",
    question: { cube: "dd-sales", dimensions: [], measures: [] },
    settings: {},
    shows: "Where the fields of the cube are picked.",
    widgetSays: ["Pick"],
    visible: [TITLE],
    moreOptions: [],
    leftOut: [{ what: "Rows, columns and values", why: "The fields are picked first. Then the pivot lays them out." }],
    traps: [{ what: "The fields", why: "An empty list asks a question nobody can answer.", control: "btnDragPivotField-*" }],
  },
  {
    id: "pivot-cube",
    name: "Pivot: a cube",
    widget: "pivot",
    question: { cube: "dd-sales", dimensions: ["Channel", "OrderStatus"], measures: ["Revenue", "MarginPct"] },
    settings: {
      dslConfig: { rows: ["Channel"], cols: ["OrderStatus"], values: ["Revenue", "MarginPct"], rowOrder: "value_z_to_a", colOrder: "value_z_to_a" },
      columnSettings: { OrderStatus: { columnTitle: "Order Status" }, Revenue: { format: "currency", currency: "EUR" }, MarginPct: { columnTitle: "Margin %", format: "percent" } },
    },
    shows: "The two dimensions against each other, the revenue with its totals, and the margin without: a share does not add up.",
    widgetSays: ["Channel", "Revenue", "Totals", "€"],
    visible: [...FIELDS, TITLE, HEAT, ROW_TOTALS, COL_TOTALS],
    moreOptions: [ROW_ORDER, COL_ORDER, REARRANGE, ...AROUND_THE_TILE],
    leftOut: [{ what: "Currency", why: "The cube says it. For one of its numbers it is in the settings of that field." }, ...LEFT_OUT],
    traps: [
      { what: "Currency", why: "Asking again what the cube has said would make a second answer possible.", control: "selectPivotCurrency" },
      { what: "The names inside the cube", why: "Who ticks \"Margin %\" looks for \"Margin %\" in the pivot.", widgetNeverSays: "MarginPct" },
    ],
  },
  {
    id: "pivot-value-settings",
    name: "Pivot: the settings of a number",
    widget: "pivot",
    dashboard: IN_DOLLARS,
    question: BY_CHANNEL_AND_STATUS,
    settings: { dslConfig: GROUPED },
    column: "total_amount_sum",
    shows: "The pivot, and beside it what its number is called and how it is written.",
    widgetSays: ["Channel", "$66,080,882.34"],
    visible: [BACK, COLUMN_TITLE, COLUMN_FORMAT],
    moreOptions: [...COLUMN_AROUND, ...COLUMN_OF_MONEY],
    leftOut: [
      { what: "Highlight", why: "In a pivot that is the heat map." },
      { what: "Width", why: "The cells are as wide as their numbers and scroll sideways where they do not fit." },
    ],
    traps: [{ what: "Highlight", why: "The heat map colors all cells by one rule, a rule for each number would fight it.", control: "selectColumnHighlight" }],
  },
  {
    id: "pivot-name-settings",
    name: "Pivot: the settings of a date",
    widget: "pivot",
    question: { table: "dash_demo.orders", summarize: [{ aggregation: "SUM", field: "total_amount" }], groupBy: ["order_ts", "channel"], groupByBuckets: { order_ts: "month" } },
    settings: { dslConfig: { rows: ["order_ts"], cols: ["channel"], values: ["total_amount_sum"], rowOrder: "key_a_to_z", colOrder: "value_z_to_a" } },
    column: "order_ts",
    shows: "The pivot, and beside it what its months are called and how they are written.",
    widgetSays: ["Order date"],
    visible: [BACK, COLUMN_TITLE, { id: "selectColumnFormat", label: "Date format", why: "\"Mar 2026\", or \"2026-03\" for who looks it up in the database." }],
    moreOptions: [],
    leftOut: [
      { what: "Only the year, or the quarter", why: "Twelve months written \"2026\" are twelve rows of the same name. How fine the dates are is a question for the Data tab." },
      { what: "Width", why: "The cells are as wide as what they hold." },
    ],
    traps: [{ what: "Decimals", why: "There is no number to write.", control: "inputColumnDecimals" }],
  },
  {
    id: "pivot-no-rows",
    name: "Pivot: no rows",
    widget: "pivot",
    dashboard: IN_DOLLARS,
    question: BY_CHANNEL_AND_STATUS,
    answer: "empty",
    settings: { dslConfig: GROUPED },
    shows: "That there is no row to show, instead of an empty frame.",
    widgetSays: ["No rows to show"],
    visible: [...FIELDS, TITLE, HEAT, ROW_TOTALS, COL_TOTALS],
    moreOptions: [ROW_ORDER, COL_ORDER, REARRANGE, ...AROUND_THE_TILE, CURRENCY],
    leftOut: LEFT_OUT,
    traps: [{ what: "Summarize by", why: "Without a row nobody can tell whether numbers meet in a cell.", control: "selectPivotAggregation" }],
  },
];
