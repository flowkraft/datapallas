// The states of a detail: one row as a record, a line for each column.
import { FROM_DASHBOARD } from "./dashboard-controls";
import type { ContractControl, LeftOut, WidgetState } from "./form";
import { AROUND_THE_TILE, COLUMN_AROUND, COLUMN_BACK, COLUMN_FORMAT, COLUMN_TITLE, OWN_COLUMNS } from "./table-states";

const TITLE: ContractControl = { id: "inputWidgetTitle", label: "Title", why: "Whose record it is, in the owner's words." };
const SHOW_ALL: ContractControl = { id: "btnShowAllColumns", label: "Columns", why: "The ids are hidden, a record is read and not joined. One click brings them back." };
const LEFT_OUT: LeftOut[] = [
  { what: "Two columns of lines", why: "Lines under each other are read in one go, and a long record scrolls in its tile." },
  { what: "Buttons for the next and the previous row", why: "A record is of the one a dashboard is filtered to. For all rows there is a Table." },
];

export const DETAIL_STATES: WidgetState[] = [
  {
    id: "detail-one-record",
    name: "Detail: one record",
    widget: "detail",
    question: { sql: "SELECT * FROM dash_demo.customers WHERE customer_id = 1051" },
    settings: { hiddenColumns: ["customer_id", "city_id", "account_manager_id"] },
    shows: "One customer, a line for each thing known about them, without the ids.",
    widgetSays: ["Signup date", "Segment"],
    visible: [SHOW_ALL, ...OWN_COLUMNS, TITLE],
    moreOptions: AROUND_THE_TILE,
    leftOut: LEFT_OUT,
    traps: [{ what: "The names of the database", why: "A reader of the dashboard should not meet a name with a \"_\" in it.", widgetNeverSays: "signup_date" }],
  },
  {
    id: "detail-many-rows",
    name: "Detail: many rows",
    widget: "detail",
    question: { sql: "SELECT name, segment, signup_date, credit_limit FROM dash_demo.customers WHERE credit_limit > 0 ORDER BY customer_id LIMIT 100" },
    settings: {},
    shows: "The first row, and that there are more: one of many must not look like the only one.",
    widgetSays: ["Row 1 of 100", "Filter or sort"],
    visible: [...OWN_COLUMNS, TITLE],
    moreOptions: AROUND_THE_TILE,
    leftOut: LEFT_OUT,
    traps: [{ what: "Hide all", why: "Four columns are hidden faster one by one.", control: "btnHideAllColumns" }],
  },
  {
    id: "detail-no-rows",
    name: "Detail: no rows",
    widget: "detail",
    question: { sql: "SELECT name, segment FROM dash_demo.customers WHERE credit_limit > (SELECT MAX(credit_limit) FROM dash_demo.customers)" },
    answer: "empty",
    settings: {},
    shows: "That there is no row to show, and why.",
    widgetSays: ["No rows to show"],
    visible: [TITLE],
    moreOptions: AROUND_THE_TILE,
    leftOut: [{ what: "The columns", why: "Without a row there is no telling what they hold. They are back with the first row." }],
    traps: [{ what: "Columns", why: "A list with nothing in it asks a question nobody can answer.", control: "btnToggleColumn-*" }],
  },
  {
    id: "detail-column-number",
    name: "Detail: the settings of a number",
    widget: "detail",
    question: { sql: "SELECT name, segment, signup_date, credit_limit FROM dash_demo.customers WHERE credit_limit > 0 ORDER BY customer_id LIMIT 1" },
    settings: {},
    column: "credit_limit",
    shows: "The record, and beside it how this one number is written.",
    widgetSays: ["Credit limit"],
    visible: [COLUMN_BACK, COLUMN_TITLE, COLUMN_FORMAT],
    moreOptions: [...COLUMN_AROUND, FROM_DASHBOARD.short("Column")],
    leftOut: [{ what: "The currency", why: "The credit limit is a number until somebody says it is money: then it asks whose.", code: "currency" }, { what: "The width of the lines", why: "They share the tile. There is nothing to set." }],
    traps: [{ what: "Highlight", why: "One number is not higher or lower than others.", control: "selectColumnHighlight" }],
  },
];
