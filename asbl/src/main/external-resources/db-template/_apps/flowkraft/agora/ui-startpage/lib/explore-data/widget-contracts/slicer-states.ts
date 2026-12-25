// The states of a slicer: the values of one column, to pick from.
import type { ContractControl, LeftOut, WidgetState } from "./form";

const COLUMN: ContractControl = { id: "selectSlicerField", label: "Column", why: "What people pick from. It is the one thing a slicer needs to know." };
const TITLE: ContractControl = { id: "inputSlicerLabel", label: "Title", why: "The column's name is written as words by itself, and an owner may have a better one." };
const SEVERAL: ContractControl = { id: "chkSlicerMultiSelect", label: "Several values at once", why: "Two countries side by side, or always one at a time: both are common." };
const START: ContractControl = { id: "btnSlicerStart", label: "Starts with", why: "The dashboard can open on this year, or on the owner's own country. The values are picked from the list, never typed." };
const RANGE: ContractControl = { id: "btnSlicerUseFilterBar", label: "use the filter bar", why: "Days and amounts are picked from one to another. The filter bar has that, one click away." };
const SHOWN = [COLUMN, TITLE, SEVERAL, START];

const ORDER: ContractControl = { id: "selectSlicerSort", label: "Order", why: "From A to Z is where a person looks first. By the number of rows the usual ones come first." };
const COUNT: ContractControl = { id: "chkSlicerShowCount", label: "Number of rows beside each value", why: "Says which value matters before it is picked. Most readers do not need it." };
const MOST: ContractControl = { id: "inputSlicerMaxValues", label: "Values at most", why: "Only a column with more than 500 values needs another number." };
const MORE = [ORDER, COUNT, MOST];

const LEFT_OUT: LeftOut[] = [
  { what: "The box to search", why: "It is there from the eleventh value on, and gone below.", code: "showSearch" },
  { what: "The height of the list", why: "It takes as much room as its values need, and scrolls in its tile.", code: "height" },
  { what: "Which widgets it filters", why: "All that are built on its table and have the column, and those on a linked table. The panel says so, and each of these widgets has it in its Filter list." },
];
const NO_QUESTION = { what: "The clicks of a question", why: "A slicer lists one column. Group by, a sum or a limit mean nothing for it.", control: "btnGroupBy-*" };

export const SLICER_STATES: WidgetState[] = [
  {
    id: "slicer-just-added",
    name: "Slicer: no table picked yet",
    widget: "slicer",
    settings: {},
    shows: "That a table and a column are to be picked, and where.",
    widgetSays: ["Pick a table and a column in the panel on the right"],
    visible: [],
    moreOptions: [],
    leftOut: [{ what: "Title, order and the rest", why: "They are about a list nobody has seen yet. One thing is asked at a time: the table, then the column." }],
    traps: [{ what: "Title", why: "The column gives it its title.", control: "inputSlicerLabel" }],
  },
  {
    id: "slicer-few-values",
    name: "Slicer: a column with few values",
    widget: "slicer",
    question: { table: "dash_demo.orders" },
    settings: { dslConfig: { field: "channel" } },
    shows: "The four channels, each with a box to tick, and nothing ticked: the dashboard shows all of them.",
    widgetSays: ["Channel", "marketplace", "web"],
    visible: SHOWN,
    moreOptions: MORE,
    leftOut: LEFT_OUT,
    traps: [
      { what: "The way to the filter bar", why: "Four names are picked one by one, there is no range.", control: "btnSlicerUseFilterBar" },
      { what: "A search box", why: "Four values are seen at a glance.", widgetNeverSays: "Search" },
    ],
  },
  {
    id: "slicer-many-values",
    name: "Slicer: a column with many values",
    widget: "slicer",
    question: { table: "dash_demo.products" },
    settings: { dslConfig: { field: "name" } },
    shows: "All products from A to Z, in a list that scrolls, with a box to search in it.",
    widgetSays: ["Name"],
    visible: SHOWN,
    moreOptions: MORE,
    leftOut: LEFT_OUT,
    traps: [{ what: "The way to the filter bar", why: "Names have no range.", control: "btnSlicerUseFilterBar" }],
  },
  {
    id: "slicer-starts-with-a-value",
    name: "Slicer: opens with a value picked",
    widget: "slicer",
    question: { table: "dash_demo.orders" },
    settings: { dslConfig: { field: "channel", label: "Where it was sold", defaultValue: ["web"] } },
    shows: "The channels with \"web\" ticked, as a reader finds them when the dashboard opens.",
    widgetSays: ["Where it was sold", "web"],
    visible: SHOWN,
    moreOptions: MORE,
    leftOut: LEFT_OUT,
    traps: [{ what: "The name of the column", why: "The owner gave it a title: only that one is read.", widgetNeverSays: "Channel" }],
  },
  {
    id: "slicer-dates",
    name: "Slicer: a column of dates",
    widget: "slicer",
    question: { table: "dash_demo.products" },
    settings: { dslConfig: { field: "launch_date" } },
    shows: "Every day there is, one by one, written as days. The panel says where a range of days is picked.",
    widgetSays: ["Launch date"],
    visible: [COLUMN, RANGE, TITLE, SEVERAL, START],
    moreOptions: MORE,
    leftOut: [{ what: "From … to …", why: "It is a filter of the whole dashboard, and the filter bar has it with a calendar." }, ...LEFT_OUT],
    traps: [{ what: "The time of a day", why: "A day has none: nobody reads \"00:00\".", widgetNeverSays: "00:00" }],
  },
  {
    id: "slicer-numbers",
    name: "Slicer: a column of numbers",
    widget: "slicer",
    question: { table: "dash_demo.products" },
    settings: { dslConfig: { field: "unit_cost" } },
    shows: "Every amount there is, from the smallest to the largest. The panel says where a range is picked.",
    widgetSays: ["Unit cost"],
    visible: [COLUMN, RANGE, TITLE, SEVERAL, START],
    moreOptions: MORE,
    leftOut: LEFT_OUT,
    traps: [NO_QUESTION],
  },
  {
    id: "slicer-yes-or-no",
    name: "Slicer: yes or no",
    widget: "slicer",
    question: { table: "dash_demo.products" },
    settings: { dslConfig: { field: "discontinued" } },
    shows: "Yes and No, in words.",
    widgetSays: ["Discontinued", "Yes", "No"],
    visible: SHOWN,
    moreOptions: MORE,
    leftOut: LEFT_OUT,
    traps: [{ what: "The words of the database", why: "A reader picks yes or no, not true or false.", widgetNeverSays: "false" }],
  },
  {
    id: "slicer-own-sql",
    name: "Slicer: the values of your own SQL",
    widget: "slicer",
    question: { sql: "SELECT DISTINCT region FROM dash_demo.geo_cities ORDER BY region" },
    settings: { dslConfig: { field: "region" } },
    shows: "The regions the SQL lists: a slicer can ask for exactly the values an owner wants to offer.",
    widgetSays: ["Region"],
    visible: [TITLE, SEVERAL, START],
    moreOptions: MORE,
    leftOut: [{ what: "Column", why: "The SQL returns one column, and there is nothing to choose." }, ...LEFT_OUT],
    traps: [NO_QUESTION],
  },
];
