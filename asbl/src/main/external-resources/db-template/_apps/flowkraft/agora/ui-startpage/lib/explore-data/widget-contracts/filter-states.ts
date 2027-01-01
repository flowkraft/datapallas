// The states of the Dashboard Filter: what a reader is asked for, where the choices come from, what it starts with.
//
// The contract of each is about the settings of the filter that is open in the dialog. `filters` says the rest: what the bar draws, what is
// sent as the dashboard opens, and what a reader picks. The day a reader picks is a formula, for the sample data moves on with the days.
import type { ParamMeta } from "@/lib/stores/canvas-store";
import type { ContractControl, FilterCase, LeftOut, Question, WidgetState } from "./form";

const LABEL: ContractControl = { id: "inputParamLabel-*", label: "Label", why: "The words a reader sees over the filter. The column gives the first ones." };
const KIND: ContractControl = { id: "selectParamKind-*", label: "Asks for", why: "A list, days, a number, a text or yes / no: everything below follows from it." };
const FROM: ContractControl = { id: "btnParamChoices-*", label: "Choices from", why: "A column, one's own words or SQL: most lists are the values of a column." };
const COLUMN: ContractControl = { id: "btnParamColumn-*", label: "Column", why: "Whose values are offered. Found by its name, never typed." };
const SHOWN_AS: ContractControl = { id: "selectParamShown-*", label: "Shown as", why: "Nobody knows a warehouse by its number: the reader picks its name, the query gets the number." };
const OWN: ContractControl = { id: "inputParamOptions-*", label: "Choices", why: "One's own choices in one line, each with other words for the reader where the value is a code." };
const SQL: ContractControl = { id: "inputParamOptions-*", label: "SQL", why: "For choices no single column has. What the database says against it stands right here." };
const PICKS: ContractControl = { id: "btnParamPick-*", label: "Readers pick", why: "One, one of a few buttons, or several at once: three different boxes in the bar." };
const START: ContractControl = { id: "inputParamDefault-*", label: "Starts with", why: "What the dashboard shows before anybody touched the filter. Picked from what the bar offers." };
const START_ON: ContractControl = { ...START, label: "Starts switched on", why: "A box is ticked or not when the dashboard opens: there is no third start." };

const NAME: ContractControl = { id: "inputParamId-*", label: "Name in SQL", why: "How a query of one's own asks for it. It follows the label, so few ever open it." };
const MUST_PICK: ContractControl = { id: "inputParamRequired-*", label: "One has to be picked (no “All”)", why: "Some dashboards mean nothing for all of them together: one customer, one year." };
const MUST_FILL: ContractControl = { id: "inputParamRequired-*", label: "Has to be filled in", why: "A dashboard over no days or without a limit could be too much to read, or to ask for." };
const WHOLE: ContractControl = { id: "chkParamWhole-*", label: "Whole numbers only", why: "Half a seat cannot be asked for, half a euro can." };
const VALUES_ARE: ContractControl = { id: "selectParamType-*", label: "The values are", why: "Only SQL of one's own does not say it: a number is compared as a number, a day as a day." };

const LIST = [LABEL, KIND, FROM, COLUMN, PICKS, START], ONE_OF = [NAME, MUST_PICK], TYPED = [LABEL, KIND, START], FILLED = [NAME, MUST_FILL];

const LEFT_OUT: LeftOut[] = [
  { what: "The smallest and the largest value", why: "Few filters need a limit, and a number out of it only shows no rows.", code: "min, max" },
  { what: "Which widgets it filters", why: "All that are asked by clicks and have the column, by themselves. A line says how many, and one click brings the others along." },
];
/** The trap of every filter that is used: the others are offered only when there are some. */
const ALL_FOLLOW = { what: "Filter more", why: "The widget follows it already, so there is no other one to filter.", control: "btnFilterMore-*" };
const NO_TYPE = { what: "The values are", why: "The column says it. A second place to say it could only be wrong.", control: "selectParamType-*" };
const NO_CHOICES = { what: "Choices", why: "It is typed, not picked: a list would mean nothing here.", control: "btnParamChoices-*" };

/** What was sold, by one column of the orders. */
const sales = (by: string, filters: FilterCondition[], bucket?: "month" | "day"): Question => ({
  table: "dash_demo.orders", summarize: [{ aggregation: "SUM", field: "total_amount" }], groupBy: [by], filters, ...(bucket ? { groupByBuckets: { [by]: bucket } } : {}),
});
/** How many products there are of each kind. */
const products = (filters: FilterCondition[]): Question => ({ table: "dash_demo.products", summarize: [{ aggregation: "COUNT", field: "product_id" }], groupBy: ["category"], filters });
type FilterCondition = NonNullable<Extract<Question, { table: string }>["filters"]>[number];
const is = (column: string, filter: string, operator = "equals"): FilterCondition => ({ column, operator, value: `\${${filter}}` });

/** The products whose name has what was typed: all while nothing is, for the line with an empty filter is left out. */
const NAME_HAS: Question = { sql: "SELECT name, list_price\nFROM dash_demo.products\nWHERE 1 = 1\n  AND LOWER(name) LIKE LOWER('%' || ${name_has} || '%')\nORDER BY name" };

/** The values of a column as the dialog asks for them. */
const valuesOf = (table: string, column: string, shown?: string) =>
  `SELECT DISTINCT "${column}"${shown ? `, "${shown}"` : ""} FROM "dash_demo"."${table}" WHERE "${column}" IS NOT NULL ORDER BY "${shown ?? column}"`;
/** A filter with the column it was made from. */
const on = (table: string, column: string, param: ParamMeta): Pick<FilterCase, "parameters" | "columns" | "open"> =>
  ({ parameters: [param], columns: { [param.id]: { table: `dash_demo.${table}`, column } }, open: param.id });

const state = (own: Omit<WidgetState, "widget" | "settings" | "leftOut"> & { filters: FilterCase; settings?: WidgetState["settings"]; leftOut?: LeftOut[] }): WidgetState =>
  ({ widget: "tabulator", settings: { dslConfig: { options: { layout: "fitColumns", autoColumns: true } } }, leftOut: LEFT_OUT, ...own });

export const FILTER_STATES: WidgetState[] = [
  state({
    id: "filter-none-yet",
    name: "Filter: none yet",
    shows: "All that was sold, by channel. The bar says that there is no filter, and the dialog how one is made.",
    question: sales("channel", []),
    widgetSays: ["marketplace", "web"],
    filters: { parameters: [], draws: {}, picks: {} },
    visible: [
      { id: "btnAddParameter", label: "Add a filter", why: "The one thing there is to do. A click asks what readers filter by." },
      { id: "btnFilterDslToggle", label: "Customize with DSL (Parameters)", why: "The same filters as code, for who would rather write or paste them." },
      { id: "btnShowFilterDslExample", label: "Show Example", why: "Nobody starts from an empty page: an example is one click away while the code is open." },
      { id: "filterDslEditorInput", label: "Parameters DSL", why: "The code itself. It is read while it is typed, and a mistake is told beside its line." },
      { id: "btnAiHelpFilters", label: "Hey AI, Help Me…", why: "A filter can be asked for in plain words, too." },
    ],
    moreOptions: [],
    leftOut: [{ what: "The settings of a filter", why: "There is none yet. What is asked first is the column, and the rest follows from it." }],
    traps: [{ what: "A filter nobody asked for", why: "A dashboard without filters is a finished dashboard.", control: "btnOpenFilter-*" }],
  }),
  state({
    id: "filter-one-of-a-column",
    name: "Filter: a list, the values of a column",
    shows: "Nothing is picked as it opens, so every channel is there. A reader picks one, and only that one is left.",
    question: sales("channel", [is("channel", "channel")]),
    widgetSays: ["marketplace", "web"],
    filters: {
      ...on("orders", "channel", { id: "channel", label: "Channel", type: "string", control: "select", choices: valuesOf("orders", "channel") }),
      draws: { channel: "select" }, picks: { channel: "web" }, thenSays: ["web"], thenNeverSays: ["marketplace"],
    },
    visible: LIST,
    moreOptions: ONE_OF,
    traps: [NO_TYPE, ALL_FOLLOW],
  }),
  state({
    id: "filter-several-of-a-column",
    name: "Filter: several values at once",
    shows: "A reader ticks some of the values, and the widget has exactly these.",
    question: sales("status", [is("status", "status", "in")]),
    widgetSays: ["completed", "returned"],
    filters: {
      ...on("orders", "status", { id: "status", label: "Status", type: "string", control: "multiselect", choices: valuesOf("orders", "status"), defaultValue: [] }),
      draws: { status: "multiselect" }, picks: { status: "cancelled,returned" }, thenSays: ["cancelled", "returned"], thenNeverSays: ["completed"],
    },
    visible: LIST,
    moreOptions: [NAME],
    traps: [{ what: "One has to be picked", why: "Nothing ticked is all of them: with several there is no other way to say it.", control: "inputParamRequired-*" }, ALL_FOLLOW],
  }),
  state({
    id: "filter-one-as-buttons",
    name: "Filter: a few choices of your own, as buttons",
    shows: "Four choices in the owner's words, all in sight, with one picked as the dashboard opens: there is no \"All\".",
    question: sales("channel", [is("channel", "sold_by")]),
    widgetSays: ["web"],
    filters: {
      ...on("orders", "channel", {
        id: "sold_by", label: "Sold by", type: "string", control: "radio", required: true, defaultValue: "web",
        choices: [{ value: "web", label: "Web shop" }, { value: "mobile_app", label: "App" }, { value: "sales_rep", label: "Our people" }, { value: "marketplace", label: "Marketplaces" }],
      }),
      draws: { sold_by: "radio" }, opensWith: { sold_by: "web" }, picks: { sold_by: "sales_rep" }, picksSay: { sold_by: "Our people" }, thenSays: ["Sales rep"], thenNeverSays: ["web"],
    },
    visible: [LABEL, KIND, FROM, OWN, PICKS, START],
    moreOptions: ONE_OF,
    traps: [{ what: "Column", why: "The choices are one's own: no column is asked for them.", control: "btnParamColumn-*" }, NO_TYPE],
  }),
  state({
    id: "filter-name-for-a-number",
    name: "Filter: a name to pick, a number to ask with",
    shows: "The reader picks a warehouse by its name, and the query gets its number.",
    question: { table: "dash_demo.warehouses", filters: [is("warehouse_id", "warehouse")] },
    widgetSays: ["Rotterdam DC", "Tokyo DC"],
    filters: {
      ...on("warehouses", "warehouse_id", { id: "warehouse", label: "Warehouse", type: "integer", control: "select", choices: valuesOf("warehouses", "warehouse_id", "name") }),
      draws: { warehouse: "select" }, picks: { warehouse: "4" }, picksSay: { warehouse: "Tokyo DC" }, thenSays: ["Tokyo DC"], thenNeverSays: ["Rotterdam DC"],
    },
    visible: [LABEL, KIND, FROM, COLUMN, SHOWN_AS, PICKS, START],
    moreOptions: ONE_OF,
    traps: [NO_TYPE, ALL_FOLLOW],
  }),
  state({
    id: "filter-many-choices",
    name: "Filter: a list with many choices",
    shows: "Two hundred products: the bar has a box to search in, over the list.",
    question: { table: "dash_demo.products", summarize: [{ aggregation: "SUM", field: "list_price" }], groupBy: ["name"], filters: [is("name", "product")] },
    widgetSays: ["Aerolux 24 Plus 582"],
    filters: {
      ...on("products", "name", { id: "product", label: "Product", type: "string", control: "select", choices: valuesOf("products", "name") }),
      draws: { product: "select" }, picks: { product: "AeroDesk Pro" }, thenSays: ["AeroDesk Pro"], thenNeverSays: ["Aerolux 24 Plus 582"],
    },
    visible: LIST,
    moreOptions: ONE_OF,
    traps: [NO_TYPE, ALL_FOLLOW],
  }),
  state({
    id: "filter-choices-from-sql",
    name: "Filter: choices from your own SQL",
    shows: "The countries of one region only, in words, where the query is asked with their code.",
    question: { table: "dash_demo.geo_cities", filters: [is("country_code", "country")] },
    widgetSays: ["Berlin", "Chicago"],
    filters: {
      ...on("geo_cities", "country_code", {
        id: "country", label: "Country", type: "string", control: "select",
        choices: "SELECT country_code, country\nFROM dash_demo.geo_cities\nWHERE region = 'EMEA'\nGROUP BY country_code, country\nORDER BY country",
      }),
      draws: { country: "select" }, picks: { country: "DE" }, picksSay: { country: "Germany" }, thenSays: ["Berlin"], thenNeverSays: ["Chicago"],
    },
    visible: [LABEL, KIND, FROM, SQL, PICKS, START],
    moreOptions: [NAME, MUST_PICK, VALUES_ARE],
    traps: [{ what: "Column", why: "SQL says it all: a column beside it would be a second answer.", control: "btnParamColumn-*" }, ALL_FOLLOW],
  }),
  state({
    id: "filter-choices-follow-another",
    name: "Filter: choices that follow another filter",
    shows: "The cities of every country, and only those of one once a country is picked. The dialog says which filter they follow.",
    question: { table: "dash_demo.geo_cities", filters: [is("country", "country"), is("city", "city")] },
    widgetSays: ["Berlin", "Chicago"],
    filters: {
      parameters: [
        { id: "country", label: "Country", type: "string", control: "select", choices: valuesOf("geo_cities", "country") },
        { id: "city", label: "City", type: "string", control: "select", choices: "SELECT city\nFROM dash_demo.geo_cities\nWHERE city IS NOT NULL\n  AND country = ${country}\nORDER BY city" },
      ],
      columns: { country: { table: "dash_demo.geo_cities", column: "country" }, city: { table: "dash_demo.geo_cities", column: "city" } },
      open: "city",
      dialogSays: ["Asked again when Country changes"],
      draws: { country: "select", city: "select" }, picks: { country: "Germany", city: "Hamburg" }, thenSays: ["Hamburg"], thenNeverSays: ["Berlin"],
    },
    visible: [LABEL, KIND, FROM, SQL, PICKS, START],
    moreOptions: [NAME, MUST_PICK, VALUES_ARE],
    traps: [ALL_FOLLOW],
  }),
  state({
    id: "filter-choices-not-readable",
    name: "Filter: choices the database cannot answer",
    shows: "The SQL names a column that is not there: the dialog says so beside it, the bar offers \"All\", and the widget has its rows.",
    question: sales("channel", [is("channel", "channel")]),
    widgetSays: ["marketplace", "web"],
    filters: {
      ...on("orders", "channel", { id: "channel", label: "Channel", type: "string", control: "select", choices: "SELECT DISTINCT sold_where\nFROM dash_demo.orders" }),
      dialogSays: ["sold_where"],
      draws: { channel: "select" }, picks: {},
    },
    visible: [LABEL, KIND, FROM, SQL, PICKS, START],
    moreOptions: [NAME, MUST_PICK, VALUES_ARE],
    traps: [ALL_FOLLOW],
  }),
  state({
    id: "filter-list-of-yes-and-no",
    name: "Filter: yes, no or both",
    shows: "A column that is true or false as a list: a reader can also leave it at all of them, which a box to tick cannot say.",
    question: products([is("discontinued", "discontinued")]),
    widgetSays: ["Monitors", "Printers"],
    filters: {
      ...on("products", "discontinued", { id: "discontinued", label: "Discontinued", type: "boolean", control: "select", choices: [{ value: true, label: "Yes" }, { value: false, label: "No" }] }),
      draws: { discontinued: "select" }, picks: { discontinued: "true" }, picksSay: { discontinued: "Yes" }, thenSays: ["Printers"], thenNeverSays: ["Monitors"],
    },
    visible: [LABEL, KIND, FROM, OWN, PICKS, START],
    moreOptions: ONE_OF,
    traps: [NO_TYPE, ALL_FOLLOW],
  }),
  state({
    id: "filter-dates-from-to",
    name: "Filter: dates from … to, counted from today",
    shows: "The last 90 days as it opens, next month too. The bar has the usual periods in a list, and two days beside it.",
    question: sales("order_ts", [{ column: "order_ts", operator: "between", value: "${ordered_from}", valueTo: "${ordered_to}" }], "month"),
    filters: {
      parameters: [
        { id: "ordered_from", label: "Ordered", type: "date", control: "dateRange", required: true, defaultValue: "{dataToday:minus 89 days}" },
        { id: "ordered_to", label: "To", type: "date", required: true, defaultValue: "{dataToday}" },
      ],
      columns: { ordered_from: { table: "dash_demo.orders", column: "order_ts" } },
      open: "ordered_from",
      draws: { ordered_from: "dateRange" }, opensWith: { ordered_from: "{dataToday:minus 89 days}", ordered_to: "{dataToday}" },
      picks: { ordered_from: "{dataToday:minus 1 year, startOf year}", ordered_to: "{dataToday:minus 1 year, endOf year}" }, picksSay: { ordered_from: "Last year", ordered_to: "" },
    },
    visible: TYPED,
    moreOptions: FILLED,
    traps: [NO_CHOICES, ALL_FOLLOW],
  }),
  state({
    id: "filter-one-day",
    name: "Filter: one day",
    shows: "Nothing is picked as it opens: every product. A reader picks a day, and the products that came after it are left.",
    question: products([is("launch_date", "launched_since", "greater_or_equal")]),
    widgetSays: ["Monitors"],
    filters: {
      ...on("products", "launch_date", { id: "launched_since", label: "Launched since", type: "date" }),
      draws: { launched_since: "date" }, picks: { launched_since: "{dataToday:minus 2 years}" },
    },
    visible: TYPED,
    moreOptions: FILLED,
    traps: [NO_CHOICES, ALL_FOLLOW],
  }),
  state({
    id: "filter-day-and-time",
    name: "Filter: a day and a time",
    shows: "Everything that was sold, and what was sold since that very hour once a reader picks one.",
    question: sales("channel", [is("order_ts", "ordered_since", "greater_or_equal")]),
    widgetSays: ["marketplace", "web"],
    filters: {
      ...on("orders", "order_ts", { id: "ordered_since", label: "Ordered since", type: "datetime" }),
      draws: { ordered_since: "datetime" }, picks: { ordered_since: "{dataToday:minus 7 days}T08:30" },
    },
    visible: TYPED,
    moreOptions: FILLED,
    traps: [NO_CHOICES, ALL_FOLLOW],
  }),
  state({
    id: "filter-amount",
    name: "Filter: an amount, with a start",
    shows: "The products from 100 on as it opens. A reader types another amount.",
    question: products([is("list_price", "price_from", "greater_or_equal")]),
    widgetSays: ["Monitors"],
    filters: {
      ...on("products", "list_price", { id: "price_from", label: "Price from", type: "decimal", defaultValue: 100 }),
      draws: { price_from: "number" }, opensWith: { price_from: "100" }, picks: { price_from: "1499.5" },
    },
    visible: TYPED,
    moreOptions: [NAME, MUST_FILL, WHOLE],
    traps: [NO_CHOICES, ALL_FOLLOW],
  }),
  state({
    id: "filter-has-to-be-filled-in",
    name: "Filter: a whole number that has to be filled in",
    shows: "Nothing stands in it yet: the dialog says that readers have to fill it in first. Once there is a number, the widget follows.",
    question: { table: "dash_demo.subscriptions", summarize: [{ aggregation: "COUNT", field: "subscription_id" }], groupBy: ["plan"], filters: [is("seats", "seats_from", "greater_or_equal")] },
    filters: {
      ...on("subscriptions", "seats", { id: "seats_from", label: "Seats from", type: "integer", required: true }),
      dialogSays: ["Readers have to fill it in before they see anything."],
      draws: { seats_from: "number" }, picks: { seats_from: "5" },
    },
    visible: TYPED,
    moreOptions: [NAME, MUST_FILL, WHOLE],
    traps: [NO_CHOICES, ALL_FOLLOW],
  }),
  state({
    id: "filter-text",
    name: "Filter: a text",
    shows: "All products, and those with the typed letters in their name once a reader types some. Searching in a text is SQL of one's own: by clicks it has to be the whole value.",
    question: NAME_HAS,
    widgetSays: ["Aerolux 24 Plus 582"],
    filters: {
      ...on("products", "name", { id: "name_has", label: "Name has", type: "string" }),
      draws: { name_has: "text" }, picks: { name_has: "desk" }, thenSays: ["AeroDesk Pro"], thenNeverSays: ["Aerolux 24 Plus 582"],
    },
    visible: TYPED,
    moreOptions: FILLED,
    traps: [NO_CHOICES, ALL_FOLLOW],
  }),
  state({
    id: "filter-leaves-no-row",
    name: "Filter: a value that leaves no row",
    shows: "It opens with a name no product has. The widget says that there are no rows, and has them again with another name.",
    question: NAME_HAS,
    settings: {}, // a table with no rows has no columns to lay out yet
    widgetSays: ["No rows"],
    filters: {
      ...on("products", "name", { id: "name_has", label: "Name has", type: "string", defaultValue: "no such product" }),
      draws: { name_has: "text" }, opensWith: { name_has: "no such product" }, picks: { name_has: "desk" }, thenSays: ["AeroDesk Pro"], thenNeverSays: ["No rows"],
    },
    visible: TYPED,
    moreOptions: FILLED,
    traps: [NO_CHOICES, ALL_FOLLOW],
  }),
  state({
    id: "filter-yes-or-no",
    name: "Filter: a box to tick",
    shows: "The products that are still sold, and the three that are not once the box is ticked.",
    question: products([is("discontinued", "gone")]),
    widgetSays: ["Monitors", "Printers"],
    filters: {
      ...on("products", "discontinued", { id: "gone", label: "Not sold any more", type: "boolean", defaultValue: false }),
      draws: { gone: "checkbox" }, opensWith: { gone: "false" }, picks: { gone: "true" }, picksSay: { gone: "ticked" }, thenSays: ["Printers"], thenNeverSays: ["Monitors"],
    },
    visible: [LABEL, KIND, START_ON],
    moreOptions: [NAME],
    traps: [{ what: "Has to be filled in", why: "A box is always filled in: with yes or with no.", control: "inputParamRequired-*" }, NO_CHOICES],
  }),
  state({
    id: "filter-several-in-code",
    name: "Filter: several together, each with its box named in the code",
    shows: "Four filters side by side, as code says them: a text, a day, a day with a time and a box to tick. A widget follows all of them.",
    question: {
      table: "dash_demo.support_tickets", summarize: [{ aggregation: "COUNT", field: "ticket_id" }], groupBy: ["priority"],
      filters: [is("category", "about"), is("resolved_ts", "solved_since", "greater_or_equal"), is("opened_ts", "opened_since", "greater_or_equal"), is("sla_breached", "too_late")],
    },
    filters: {
      parameters: [
        { id: "about", label: "About", type: "string", control: "text" },
        { id: "solved_since", label: "Solved since", type: "date", control: "date", defaultValue: "{dataToday:minus 1 year}" },
        { id: "opened_since", label: "Opened since", type: "datetime", control: "datetime" },
        { id: "too_late", label: "Answered too late", type: "boolean", control: "checkbox", defaultValue: false },
      ],
      open: "solved_since",
      draws: { about: "text", solved_since: "date", opened_since: "datetime", too_late: "checkbox" },
      opensWith: { solved_since: "{dataToday:minus 1 year}", too_late: "false" },
      picksSay: { too_late: "ticked" }, picks: { about: "billing", solved_since: "{dataToday:minus 3 months}", opened_since: "{dataToday:minus 6 months}T00:00", too_late: "true" },
    },
    visible: TYPED,
    moreOptions: FILLED,
    traps: [NO_CHOICES],
  }),
];
