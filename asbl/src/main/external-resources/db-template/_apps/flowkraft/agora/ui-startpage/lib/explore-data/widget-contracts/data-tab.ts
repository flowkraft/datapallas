// The Data tab, for each kind of widget: which steps of a question by clicks are in sight, which wait under "More options".
//
// The order is always the one in which a person asks: from where, which of it, how much, per what, in which order, how many. What
// differs is only how far down that list the kind of widget goes before the rest is folded away. The state named here is the one
// that shows it. A record asks as a list of rows does. A cube brings its own tree of fields (`RbCubeRenderer`).
import type { ContractControl, PanelContract, Trap } from "./form";

type Step = ContractControl[];

const FROM: Step = [{ id: "btnPickTableOrCube", label: "Table or cube", why: "What the question reads, and the way to another one." }];
/** What the table holds, by name. All states below but the first read the orders, which have 18, and lists of columns that go on in the tables they
 *  are linked with. */
const ITS_COLUMNS: Step = [
  { id: "btnShowColumns", label: "18 columns", why: "What the table holds. A click on a name groups by it or adds its sum, and a second one takes it out. Closed: the lists of the steps have the columns too." },
];
/** The products are linked with no other table. */
const COLUMNS: Step = [
  { id: "btnHintUseCube", label: "Use a cube", why: "Somebody who misses a column of another table learns here where it is." },
  { id: "btnOneColumn", label: "Only one", why: "With this many columns, two that are wanted are picked faster than nine others are left out." },
  { id: "btnColumn-*", label: "Raw data", why: "A list of rows shows the columns that are wanted: a click leaves one out, or brings it back." },
];
/** The orders are linked with their customers, their cities and their warehouses. */
const COLUMNS_AND_LINKED: Step = [
  ...COLUMNS.slice(1),
  { id: "btnAddLinkedColumn", label: "Raw data", why: "The name of the customer beside the order: one more column, picked from the tables this one is linked with." },
  { id: "btnShowName-*", label: "customer_id", why: "Nobody knows a customer by a number: one click shows the name in its place." },
];
const FILTER: Step = [{ id: "btnAddFilter", label: "Filter", why: "Which rows count: only what was completed, only this year." }];
const SUMMARIZE: Step = [{ id: "btnAddAggregation", label: "Summarize", why: "How much, how many: the number the widget is about." }];
const ONE_NUMBER: Step = [
  ...SUMMARIZE,
  { id: "selectAggFunc-*", label: "What to do", why: "A sum, an average, how many." },
  { id: "selectAggField-*", label: "Which column", why: "Of which number." },
  { id: "btnAggMore-*", label: "Summarize", why: "Only some of the rows, or shown as its share or its change: rare, behind one click." },
  { id: "btnRemoveAgg-*", label: "Summarize", why: "Takes the number away again." },
];
const OFFERED: ContractControl = { id: "btnGroupBy-*", label: "Group by", why: "Per what: the columns that suit, one click each." };
const OTHER_COLUMNS: ContractControl = { id: "btnMoreGroupBy", label: "Group by", why: "All the other columns, those of linked tables too, for whoever wants one of those." };
const GROUPED: ContractControl = { id: "btnRemoveGroupBy-*", label: "Group by", why: "What it is grouped by now, and how that goes away." };
const PART_OF_THE_DATE: ContractControl = { id: "selectTimeBucket-*", label: "Which part of the date", why: "By month or by week: the Canvas picks what suits the range." };
const GROUP: Step = [OFFERED, OTHER_COLUMNS];
const SORT: Step = [{ id: "btnAddSort", label: "Sort", why: "The largest first, or by name." }];
const LIMIT: Step = [{ id: "btnAddLimit", label: "Limit", why: "The first ten. Where the Canvas stops by itself is said on the button and under the table." }];
const CALCULATED: Step = [
  { id: "btnAddComputed", label: "Calculated columns", why: "One column times another: what the table does not hold. One question in eight needs it, and a line is all it takes." },
  { id: "btnAddFormula", label: "Calculated columns", why: "The same, for whoever would write it in a spreadsheet." },
];

const tab = (inSight: Step[], more: Step[], trap: Trap): PanelContract => ({ visible: inSight.flat(), moreOptions: more.flat(), traps: [trap] });
const NO_LIST: Trap = { what: "An order and a limit", why: "One number is no list: there is nothing to sort or to cut.", control: "btnAddSort" };

/** By the id of the state that shows it. */
export const DATA_TABS: Record<string, PanelContract> = {
  "table-raw-rows": tab([FROM, COLUMNS, FILTER, SUMMARIZE, GROUP, SORT, LIMIT, CALCULATED], [],
    { what: "The rows of a number", why: "Nothing is summed up yet: there is no number to say something about.", control: "selectAggFunc-*" }),
  "table-very-many-rows": tab([FROM, COLUMNS_AND_LINKED, FILTER, SUMMARIZE, GROUP, SORT, LIMIT, CALCULATED], [],
    { what: "Use a cube", why: "The columns of the other tables are right here: no cube is needed for them.", control: "btnHintUseCube" }),
  "bar-one-category-one-number": tab([FROM, ITS_COLUMNS, FILTER, ONE_NUMBER, [GROUPED, ...GROUP], SORT, LIMIT, CALCULATED], [],
    { what: "The columns as buttons", why: "The chart shows what is grouped and summed up. Leaving a column out would change nothing.", control: "btnColumn-*" }),
  "trend-over-months": tab([FROM, ITS_COLUMNS, FILTER, ONE_NUMBER, [PART_OF_THE_DATE, GROUPED, OTHER_COLUMNS], CALCULATED], [SORT, LIMIT],
    { what: "Another name to group by", why: "A trend compares two dates. A second name would draw another widget.", control: "btnGroupBy-*" }),
  "value-one-number": tab([FROM, ITS_COLUMNS, FILTER, ONE_NUMBER, GROUP, CALCULATED], [], NO_LIST),
  "gauge-one-number": tab([FROM, ITS_COLUMNS, FILTER, ONE_NUMBER, CALCULATED], [GROUP], NO_LIST),
  "progress-toward-a-goal": tab([FROM, ITS_COLUMNS, FILTER, ONE_NUMBER, CALCULATED], [GROUP], NO_LIST),
  "pivot-two-names": tab([FROM, ITS_COLUMNS, FILTER, ONE_NUMBER, [GROUPED, ...GROUP], CALCULATED], [SORT, LIMIT],
    { what: "The columns as buttons", why: "A pivot shows a number where groups meet, and no rows of the table.", control: "btnColumn-*" }),
  "map-countries": tab([FROM, ITS_COLUMNS, FILTER, ONE_NUMBER, [GROUPED, OTHER_COLUMNS], SORT, LIMIT, CALCULATED], [],
    { what: "Another name to group by", why: "A map is colored by one place.", control: "btnGroupBy-*" }),
  "sankey-of-averages": tab([FROM, ITS_COLUMNS, FILTER, ONE_NUMBER, [GROUPED, OTHER_COLUMNS], CALCULATED], [SORT, LIMIT],
    { what: "Another name to group by", why: "A flow goes from one name to another.", control: "btnGroupBy-*" }),
  "html-list-of-rows": tab([FROM, ITS_COLUMNS, FILTER, ONE_NUMBER, [GROUPED, ...GROUP], SORT, LIMIT, CALCULATED], [],
    { what: "The columns as buttons", why: "The question is grouped: its rows have the group and its sum, and no other column.", control: "btnColumn-*" }),
  "slicer-few-values": tab([[{ ...FROM[0], label: "Table" }]], [],
    { what: "The steps of a question", why: "A slicer lists the values of one column, and that column is picked right below.", control: "btnAddFilter" }),
};
