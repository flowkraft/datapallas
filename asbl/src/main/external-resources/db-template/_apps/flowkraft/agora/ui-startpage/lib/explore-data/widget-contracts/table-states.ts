// The states of a table: its rows, its columns, and the settings of one column.
import { FROM_DASHBOARD, IN_DOLLARS, whichCurrency } from "./dashboard-controls";
import type { ContractControl, LeftOut, WidgetState } from "./form";

const HIDE_ALL: ContractControl = { id: "btnHideAllColumns", label: "Columns", why: "Hides all but one: of many columns a reader often needs three, and three clicks show them." };
export const COLUMNS: ContractControl[] = [
  { id: "dragColumn-*", label: "Columns", why: "The order people read in is the owner's, not the database's. Dragging a header does the same." },
  { id: "btnEditColumn-*", label: "Columns", why: "Opens a column: its title, its format. The name of the column is what a person clicks to change that column." },
];
/** The columns of an answer nobody asked for by clicks: SQL or a script. */
export const OWN_COLUMNS: ContractControl[] = [...COLUMNS, { id: "btnToggleColumn-*", label: "Columns", why: "The SQL is the owner's own, so a column that is not to be read is hidden here, one click each way." }];
export const FIND: ContractControl = { id: "inputFindColumn", label: "Find a column", why: "Nobody scrolls through so many names to find one." };
const TITLE: ContractControl = { id: "inputWidgetTitle", label: "Title", why: "What the table lists, in the owner's words." };
const CURRENCY = FROM_DASHBOARD.currency("Table");
const TOTALS: ContractControl = { id: "chkTableTotals", label: "Totals", why: "There is a column that adds up, and its sum is the next question." };

const PAGES: ContractControl = { id: "inputTabulatorPageSize", label: "Rows per page", why: "All rows scroll in the tile. Some readers would rather turn pages." };
const SEARCH: ContractControl = { id: "chkTableSearch", label: "Search in each column", why: "A reader of a long list looks for one row of it." };
const THEME: ContractControl = { id: "selectTabulatorTheme", label: "Theme", why: "The table looks as the dashboard does. Another look is a matter of taste." };
const FILTER: ContractControl = { id: "chkTableClicksFilter", label: "Clicks filter the dashboard", why: "Useful when other widgets show the same thing: only the owner knows." };
export const AROUND_THE_TILE: ContractControl[] = [
  { id: "inputWidgetSubtitle", label: "Subtitle", why: "Room for the period or the source, under the title." },
  { id: "inputNoDataMessage", label: "When there is no data, say", why: "An empty tile can say why it is empty in the owner's own words." },
];
/** What waits under "More options" while nobody knows yet how many rows there are. */
export const MORE_BEFORE_THE_ROWS = [SEARCH, THEME, FILTER, ...AROUND_THE_TILE];
const MORE = [PAGES, ...MORE_BEFORE_THE_ROWS];

const CHOSEN_IN_DATA: LeftOut = { what: "Which columns are shown", why: "They are clicked in the Data tab, where the table names them. Two places for one choice would each hide what the other shows." };
const LEFT_OUT: LeftOut[] = [
  { what: "How the columns share the width", why: "Each is as wide as what it holds and they fill the tile. A person drags the edge of a header where that is not enough.", code: "options { layout }" },
  { what: "Whether columns can be moved", why: "On the Canvas they always can. A reader who moves one on the published page moves it for themselves only.", code: "options { movableColumns }" },
  { what: "The order of the rows", why: "A click on a header sorts, and the question remembers it.", code: "options { initialSort }" },
  { what: "Row numbers", why: "The one thing they answer, how many rows there are, is answered by a count.", code: "options { rowHeader }" },
];

export const TABLE_STATES: WidgetState[] = [
  {
    id: "table-raw-rows",
    name: "Table: raw rows",
    widget: "tabulator",
    dashboard: IN_DOLLARS,
    question: { table: "dash_demo.products" },
    settings: { dslConfig: { options: { layout: "fitColumns", autoColumns: true } } },
    shows: "The products as they are stored: names a person reads, dates and amounts written as such, numbers on the right.",
    widgetSays: ["Launch date", "Unit cost", "$"],
    visible: [...COLUMNS, TITLE],
    moreOptions: [...MORE, CURRENCY],
    leftOut: [CHOSEN_IN_DATA, ...LEFT_OUT, { what: "Totals", why: "No column adds up: the sum of the prices of all products says nothing." }],
    traps: [
      { what: "Totals", why: "A total of prices or of ratings is a wrong number nobody asked for.", control: "chkTableTotals" },
      { what: "The names of the database", why: "A reader of the dashboard should not meet a name with a \"_\" in it.", widgetNeverSays: "launch_date" },
    ],
  },
  {
    id: "table-grouped-rows",
    name: "Table: grouped rows",
    widget: "tabulator",
    dashboard: IN_DOLLARS,
    question: {
      table: "dash_demo.orders",
      summarize: [{ aggregation: "COUNT", field: "*" }, { aggregation: "SUM", field: "total_amount" }],
      groupBy: ["channel", "status"],
    },
    settings: { dslConfig: { options: { layout: "fitColumns", autoColumns: true } } },
    shows: "One line for each channel and status, always in the same order, with the orders and their amount.",
    widgetSays: ["Channel", "Total amount", "$"],
    visible: [...COLUMNS, TITLE, TOTALS],
    moreOptions: [...MORE, CURRENCY],
    leftOut: [CHOSEN_IN_DATA, ...LEFT_OUT, { what: "Subtotals", why: "Channels against statuses is a Pivot, one click away under \"Visualize as\"." }],
    traps: [{ what: "An eye beside each column", why: "The question shows what it groups by and adds up. Who does not want one of them takes it out of the question.", control: "btnToggleColumn-*" }],
  },
  {
    id: "table-totals",
    name: "Table: grouped rows with totals",
    widget: "tabulator",
    dashboard: IN_DOLLARS,
    question: {
      table: "dash_demo.orders",
      summarize: [{ aggregation: "SUM", field: "total_amount" }, { aggregation: "AVG", field: "total_amount" }],
      groupBy: ["channel"],
    },
    settings: { dslConfig: { totals: true, options: { layout: "fitColumns", autoColumns: true } } },
    shows: "The total of the amounts under their column, and none under the averages: averages do not add up.",
    widgetSays: ["Total amount", "$66,080,882.34"],
    visible: [...COLUMNS, TITLE, TOTALS],
    moreOptions: [...MORE.filter((c) => c !== PAGES), CURRENCY],
    leftOut: [{ what: "Rows per page", why: "Five rows are seen without turning a page.", code: "options { paginationSize }" }, { what: "Another total for one column", why: "It is in the settings of the column: the sum, the average or none.", code: "autoColumnsDefinitions [ total: 'avg' ]" }, ...LEFT_OUT],
    traps: [{ what: "An eye beside each column", why: "The question shows what it groups by and adds up. Who does not want one of them takes it out of the question.", control: "btnToggleColumn-*" }],
  },
  {
    id: "table-one-row",
    name: "Table: one row",
    widget: "tabulator",
    question: { sql: "SELECT COUNT(*) AS orders, SUM(total_amount) AS revenue, MAX(order_ts) AS last_order FROM dash_demo.orders" },
    settings: { dslConfig: { options: { layout: "fitColumns", autoColumns: true } } },
    shows: "Its one row, and nothing around it that is for many.",
    widgetSays: ["Orders", "24,000", "Last order"],
    visible: [...OWN_COLUMNS, TITLE, whichCurrency("Table")],
    moreOptions: [THEME, FILTER, ...AROUND_THE_TILE],
    leftOut: LEFT_OUT.slice(0, 2),
    traps: [
      { what: "Totals", why: "The total of one row is that row.", control: "chkTableTotals" },
      { what: "Rows per page", why: "One row has one page.", control: "inputTabulatorPageSize" },
    ],
  },
  {
    id: "table-no-rows",
    name: "Table: no rows",
    widget: "tabulator",
    question: { table: "dash_demo.warehouses" },
    answer: "empty",
    settings: { dslConfig: { options: { layout: "fitColumns", autoColumns: true } } },
    shows: "That there is no row to show, and why.",
    widgetSays: ["No rows to show", "The table “warehouses” is empty."],
    visible: [...COLUMNS, TITLE],
    moreOptions: [SEARCH, THEME, FILTER, ...AROUND_THE_TILE],
    leftOut: LEFT_OUT,
    traps: [{ what: "Totals", why: "There is nothing to add up.", control: "chkTableTotals" }],
  },
  {
    id: "table-very-many-rows",
    name: "Table: very many rows",
    widget: "tabulator",
    dashboard: IN_DOLLARS,
    question: { table: "dash_demo.orders" },
    settings: { dslConfig: { options: { layout: "fitColumns", autoColumns: true } } },
    shows: "The first 500 of 24,000 orders, and that these are not all.",
    widgetSays: ["First 500 rows", "Raise the limit"],
    visible: [...COLUMNS, TITLE, TOTALS],
    moreOptions: [...MORE, CURRENCY],
    leftOut: [CHOSEN_IN_DATA, ...LEFT_OUT, { what: "How many rows are read", why: "That is a question for the data: \"Limit\" in the Data tab.", code: "none" }],
    traps: [{ what: "A box to find a column", why: "Eighteen names are seen at a glance.", control: "inputFindColumn" }],
  },
  {
    id: "table-very-many-columns",
    name: "Table: very many columns",
    widget: "tabulator",
    dashboard: IN_DOLLARS,
    question: { sql: "SELECT o.*, c.name AS customer, c.segment, c.signup_date, c.credit_limit, c.payment_terms_days FROM dash_demo.orders o JOIN dash_demo.customers c ON c.customer_id = o.customer_id ORDER BY o.order_id LIMIT 100" },
    settings: { dslConfig: { options: { layout: "fitColumns", autoColumns: true } } },
    shows: "Columns that keep a width a person can read and scroll sideways, instead of all squeezed into the tile.",
    widgetSays: ["Order ID", "Customer ID"],
    visible: [HIDE_ALL, FIND, ...OWN_COLUMNS, TITLE, TOTALS],
    moreOptions: [...MORE, CURRENCY],
    leftOut: [...LEFT_OUT, { what: "Columns that stay while the others scroll", why: "Only one of the products has it, and the first column to keep is a choice of its own.", code: "autoColumnsDefinitions [ frozen: true ]" }],
    traps: [{ what: "The names of the database", why: "So many names are hard enough to read as words.", widgetNeverSays: "payment_terms_days" }],
  },
];

// ── The settings of one column ──────────────────────────────────────────────

const BACK: ContractControl = { id: "btnCloseColumnSettings", label: "Back to all columns", why: "The way out is where the way in was." };
export const COLUMN_TITLE: ContractControl = { id: "txtColumnTitle", label: "Title", why: "The first thing a person changes: what the column is called. Empty, its name is written as words." };
const FORMAT: ContractControl = { id: "selectColumnFormat", label: "Number format", why: "Money should read as money and a share as a percentage. Each choice shows a number of this column." };
/** The last ones of a column of money. */
const OF_MONEY = [FROM_DASHBOARD.currency("Column"), FROM_DASHBOARD.decimals("Column"), FROM_DASHBOARD.short("Column")];
const HIGHLIGHT: ContractControl = { id: "selectColumnHighlight", label: "Highlight", why: "Which rows matter is seen, not read: a color scale, bars, or the numbers above or below one." };
const AROUND_A_NUMBER: ContractControl[] = [
  { id: "txtColumnPrefix", label: "Prefix", why: "For a sign no format writes." },
  { id: "txtColumnSuffix", label: "Suffix", why: "For a unit, as \" km\" or \" days\"." },
];
const WIDTH: ContractControl = { id: "inputColumnWidth", label: "Width", why: "Dragging the edge of the header does the same. A number makes two columns the same." };
const COLUMN_LEFT_OUT: LeftOut[] = [
  { what: "Left, middle or right", why: "Numbers stand on the right and words on the left: that is how both are read.", code: "autoColumnsDefinitions [ hozAlign: 'center' ]" },
];

export const TABLE_COLUMN_STATES: WidgetState[] = [
  {
    id: "table-column-number",
    name: "Table: the settings of a column of numbers",
    widget: "tabulator",
    dashboard: IN_DOLLARS,
    question: { table: "dash_demo.orders", summarize: [{ aggregation: "COUNT", field: "*" }, { aggregation: "SUM", field: "total_amount" }], groupBy: ["channel"] },
    settings: { dslConfig: { options: { layout: "fitColumns", autoColumns: true } } },
    column: "total_amount_sum",
    shows: "The table, and beside it everything about its amounts in one place.",
    widgetSays: ["Total amount", "$"],
    visible: [BACK, COLUMN_TITLE, FORMAT, HIGHLIGHT],
    moreOptions: [...AROUND_A_NUMBER, WIDTH, ...OF_MONEY],
    leftOut: [{ what: "Total", why: "It comes with the switch \"Totals\" of the table: the sum, the average or none." }, ...COLUMN_LEFT_OUT],
    traps: [
      { what: "Total", why: "The table has no totals.", control: "btnColumnTotal-*" },
      { what: "The color of a highlight", why: "There is no highlight yet.", control: "btnColumnHighlightColor-*" },
    ],
  },
  {
    id: "table-column-highlight",
    name: "Table: a column with its high numbers highlighted",
    widget: "tabulator",
    dashboard: IN_DOLLARS,
    question: { table: "dash_demo.orders", summarize: [{ aggregation: "SUM", field: "total_amount" }], groupBy: ["country_code"] },
    settings: {
      dslConfig: { totals: true, options: { layout: "fitColumns", autoColumns: true } },
      columnSettings: { total_amount_sum: { highlight: { kind: "above" } } },
    },
    column: "total_amount_sum",
    shows: "The countries that sell more than the average stand out, before anybody has typed a number.",
    widgetSays: ["Country code", "$"],
    visible: [
      BACK, { id: "btnResetColumnSettings", label: "Reset", why: "One click takes back all that was set for the column." }, COLUMN_TITLE, FORMAT, HIGHLIGHT,
      { id: "inputColumnHighlightValue", label: "Above", why: "The average is a good first line. The owner may know a better one." },
      { id: "btnColumnHighlightColor-*", label: "Color", why: "High can be good or bad: the color says which." },
      { id: "btnColumnTotal-*", label: "Total", why: "The table has totals, and this column can have its average instead." },
    ],
    moreOptions: [...AROUND_A_NUMBER, WIDTH, ...OF_MONEY],
    leftOut: [{ what: "Several rules for one column", why: "One line, one color is what a reader can keep in mind.", code: "autoColumnsDefinitions [ formatter ]" }, ...COLUMN_LEFT_OUT],
    traps: [{ what: "The name the query gave it", why: "A reader of the dashboard should not meet a name with a \"_\" in it.", widgetNeverSays: "total_amount_sum" }],
  },
  {
    id: "table-column-date",
    name: "Table: the settings of a column of dates",
    widget: "tabulator",
    question: { table: "dash_demo.products" },
    settings: { dslConfig: { options: { layout: "fitColumns", autoColumns: true } } },
    column: "launch_date",
    shows: "The table, and beside it the ways to write its dates, each as this very date would look.",
    widgetSays: ["Launch date"],
    visible: [BACK, COLUMN_TITLE, { id: "selectColumnFormat", label: "Date format", why: "The day, the month or only the year: as much as the reader needs." }],
    moreOptions: [WIDTH],
    leftOut: COLUMN_LEFT_OUT,
    traps: [{ what: "Decimals", why: "There is no number to write.", control: "inputColumnDecimals" }],
  },
  {
    id: "table-column-text",
    name: "Table: the settings of a column of words",
    widget: "tabulator",
    question: { table: "dash_demo.products" },
    settings: { dslConfig: { options: { layout: "fitColumns", autoColumns: true } } },
    column: "name",
    shows: "The table, and beside it the two things to say about words: what they are called and whether they are a link.",
    widgetSays: ["Name"],
    visible: [BACK, COLUMN_TITLE, { id: "selectColumnFormat", label: "Shown as", why: "A web address can be a link, an address of a picture the picture, a code the name of its country." }],
    moreOptions: [WIDTH],
    leftOut: COLUMN_LEFT_OUT,
    traps: [{ what: "Highlight", why: "A color scale of names means nothing.", control: "selectColumnHighlight" }],
  },
];
export const COLUMN_BACK = BACK;
export const COLUMN_FORMAT = FORMAT;
export const COLUMN_OF_MONEY = OF_MONEY;
export const COLUMN_AROUND = AROUND_A_NUMBER;
