// How the fields of a pivot stand when nobody said: which names go down the rows and which one stands on top, in which order they
// come, what each list offers to who arranges it by hand, and what keeps a pivot from being true or from being read, with the way
// out of it. `widget-settings.ts` writes it on the widget, the panel and the widget show it.
//
// Pure: no React, no store, no request.
import type { WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import { actualNumbers, isInOrder } from "./chart-settings";
import { titleOfColumn, type ColumnSettingsMap } from "./column-settings";
import { listsOf, pivotOf, type PivotDslOptions, type PivotLists, type PivotOrder } from "./dsl-sync/pivot-mapping";
import { hasTrueTotal, isOnePerCell, keysOf, summaryOf, tooMuch } from "./pivot-fields";
import { addsUpIn, CATEGORY_LOW_MAX, groupable, isIdColumn } from "./smart-defaults";
import type { WidgetFacts } from "./widget-data";

/** So many columns of numbers are read side by side; with more, the names go down the rows. */
const SIDE_BY_SIDE = 12;
/** A query that lists its rows, and does not say what it groups them by, has more names and numbers than a pivot takes in. */
const MANY = 3;

const namesIn = (facts: WidgetFacts) => facts.dims.map((c) => c.columnName);
const numbersIn = (facts: WidgetFacts) => facts.numbers.map((c) => c.columnName);
/** Those a cell can add up or average: no number of a linked table that several rows share. */
const amountsIn = (facts: WidgetFacts) => numbersIn(facts).filter((name) => !facts.repeated.has(name));
const heldBy = (facts: WidgetFacts, field: string) => facts.rows.map((row) => row[field]);

// The same rows are asked the same thing by the panel, by the widget and with every setting.
const COUNTED = new WeakMap<Record<string, unknown>[], Map<string, unknown[][]>>();
/** The different names these fields have together. */
export function keysIn(facts: WidgetFacts, fields: string[]): unknown[][] {
  let counted = COUNTED.get(facts.rows);
  if (!counted) COUNTED.set(facts.rows, (counted = new Map()));
  const id = JSON.stringify(fields);
  let keys = counted.get(id);
  if (!keys) counted.set(id, (keys = keysOf(facts.rows, fields)));
  return keys;
}

// ── Where the fields stand ──────────────────────────────────────────────────

/** What a pivot shows of its data when nobody said. All that a question asked for, and of the rows of a query in SQL what makes
 *  a pivot of them: the two names with the fewest values that tell rows apart, and an amount. */
function fieldsOf(facts: WidgetFacts): { names: string[]; numbers: string[] } {
  const [names, numbers] = [namesIn(facts), amountsIn(facts)];
  if (facts.isAggregated !== undefined) return { names, numbers };
  const different = (name: string) => facts.cardinality[name] ?? 0;
  const isListed = names.length > MANY || (names.length > 1 && names.some((n) => different(n) === facts.rowCount));
  const shared = groupable(facts).map((c) => c.columnName).filter((n) => different(n) > 1 && different(n) < (facts.rowCount ?? 0));
  // Two values say less than three: yes and no come after the names of things.
  const rank = (name: string) => (different(name) === 2 ? SIDE_BY_SIDE : different(name));
  return {
    names: !isListed || shared.length === 0 ? names : shared.length > MANY ? [...shared].sort((a, b) => rank(a) - rank(b)).slice(0, 2) : shared,
    numbers: numbers.length > MANY ? [numbers.find((name) => addsUpIn(facts, name)) ?? numbers[0]] : numbers,
  };
}

const manyOf = (facts: WidgetFacts, name: string) => keysIn(facts, [name]).length;
/** Does it stand inside one of these names, or one of them in it, as the cities of a country? Side by side they leave most cells empty. */
const isInside = (facts: WidgetFacts, name: string, others: string[]) => others.some((other) => other !== name && manyOf(facts, other) > 1
  && keysIn(facts, [name, other]).length === Math.max(manyOf(facts, name), manyOf(facts, other)));

const columnsOf = (facts: WidgetFacts, { cols, values }: PivotLists) => (cols.length > 0 ? keysIn(facts, cols).length * Math.max(1, values.length) : 0);

/**
 * The layout nobody has to touch: every number in the cells, the names down the rows from the few to the many, and the one with
 * the fewest values on top, while it fits. Names that stand inside each other, as the cities of a country, stay together.
 */
export function suggestedLayout(facts: WidgetFacts): PivotLists {
  const { names, numbers: values } = fieldsOf(facts);
  const different = (name: string) => facts.cardinality[name] || Number.MAX_SAFE_INTEGER;
  const rows = [...names].sort((a, b) => different(a) - different(b));
  const top = rows.length < 2 ? undefined
    : rows.find((name) => different(name) > 1 && different(name) * Math.max(1, values.length) <= SIDE_BY_SIDE && !isInside(facts, name, rows));
  return top === undefined ? { rows, cols: [], values } : { rows: rows.filter((name) => name !== top), cols: [top], values };
}

const all = ({ rows, cols, values }: PivotLists) => [...rows, ...cols, ...values];

/** A layout the data picked, for the data as it is now: the same while it shows the same fields and still fits, whatever a filter
 *  leaves of their values. */
export function keptLayout(now: PivotLists, facts: WidgetFacts, isNew: (column: string) => boolean): PivotLists {
  // Before its rows are there nothing is known of how many values a name has. A question without any has a layout all the same: the
  // published pivot will have rows one day.
  if (!facts.rowCount) {
    const isKnown = all(now).length > 0 && all(now).every((n) => facts.columns.some((c) => c.columnName === n));
    return isKnown ? now : { rows: facts.rowCount === 0 ? namesIn(facts) : [], cols: [], values: facts.rowCount === 0 ? numbersIn(facts) : [] };
  }
  const offered = [...namesIn(facts), ...numbersIn(facts)];
  const isSame = facts.isAggregated === undefined ? !offered.some(isNew) : offered.length === all(now).length;
  const isKept = all(now).length > 0 && isSame && all(now).every((n) => offered.includes(n)) && columnsOf(facts, now) <= SIDE_BY_SIDE;
  return isKept ? now : suggestedLayout(facts);
}

/** The same layout with one more name, where a person would put it: on top while that is free and it fits there, else down the rows. */
function withName(lists: PivotLists, facts: WidgetFacts, name: string): PivotLists {
  const onTop = { ...lists, cols: [name] };
  const fits = lists.cols.length === 0 && lists.rows.length > 0 && manyOf(facts, name) > 1 && columnsOf(facts, onTop) <= SIDE_BY_SIDE
    && !isInside(facts, name, lists.rows);
  return fits ? onTop : { ...lists, rows: [...lists.rows, name] };
}

/** A layout a person made, for the data as it is now: a renamed sum keeps its place, a field that is gone is taken out, and a new
 *  one goes where it belongs. Null when nothing is left of it. What a person took out stays out. */
export function repairedLayout(own: PivotLists, facts: WidgetFacts, isNew: (column: string) => boolean): PivotLists | null {
  const has = (name: string) => facts.columns.some((c) => c.columnName === name);
  const fresh = (columns: string[]) => columns.filter((n) => isNew(n) && !all(own).includes(n));
  const next: PivotLists = { rows: [...own.rows], cols: [...own.cols], values: [...own.values] };
  /** What is left of these lists, and the new fields nobody took the place of. */
  const keep = (lists: ("rows" | "cols" | "values")[], added: string[]): string[] => {
    const lost = lists.flatMap((list) => own[list]).filter((n) => !has(n));
    const heir = lost.length === 1 && added.length === 1 ? added[0] : undefined;
    for (const list of lists) next[list] = next[list].flatMap((n) => (has(n) ? [n] : heir ? [heir] : []));
    return heir === undefined ? added : [];
  };
  const names = keep(["rows", "cols"], fresh(namesIn(facts)));
  const numbers = keep(["values"], fresh(amountsIn(facts)));
  const placed = names.reduce((now, name) => withName(now, facts, name), { ...next, values: [...next.values, ...numbers] });
  return all(placed).length > 0 || all(own).length === 0 ? placed : null;
}

/** The order of the rows or of the columns: as the question sorts them, dates and months by time, and else the largest first. */
export function suggestedOrder(facts: WidgetFacts, fields: string[]): PivotOrder | undefined {
  if (fields.length === 0) return undefined;
  const byName = facts.sort.find((s) => fields.includes(s.column));
  if (byName) return byName.isDown ? "key_z_to_a" : "key_a_to_z";
  if (fields.some((name) => isInOrder(facts, name))) return "key_a_to_z";
  const byNumber = facts.sort.find((s) => numbersIn(facts).includes(s.column));
  if (byNumber && !byNumber.isDown) return "value_a_to_z";
  return facts.isSorted && facts.sort.length === 0 ? "as_in_data" : "value_z_to_a";
}

// ── What each list offers ───────────────────────────────────────────────────

/** How many columns stand side by side, where they are more than a reader sees at once. */
export function wideColumns(lists: PivotLists, facts: WidgetFacts): number | undefined {
  const many = columnsOf(facts, lists);
  return many > SIDE_BY_SIDE ? many : undefined;
}

/** A field that is not in the pivot yet, as the list of fields to add shows it. */
export interface Offer {
  field: string;
  /** What the pivot becomes with it: "3 columns", "4 rows". Nothing for a number, which just goes into the cells. */
  makes?: string;
  /** Nobody could read that pivot: it is shown with the reason, and cannot be picked. */
  isTooMuch?: boolean;
}

/** Can rows or columns be named after it? A name can, and so can a number many rows share, as a rating from 1 to 5: an amount
 *  would give nearly every row a heading of its own. */
function namesGroups(facts: WidgetFacts, field: string): boolean {
  if (!numbersIn(facts).includes(field)) return true;
  const many = manyOf(facts, field);
  return facts.isAggregated !== true && many <= CATEGORY_LOW_MAX && many * 2 <= facts.rows.length;
}

/** The fields that are not in the pivot and make sense in this list, as they stand in the data. Each has at least one list. */
export function fieldsFor(zone: keyof PivotLists, lists: PivotLists, facts: WidgetFacts): string[] {
  const unused = facts.columns.map((c) => c.columnName).filter((name) => !all(lists).includes(name));
  if (zone !== "values") return unused.filter((name) => namesGroups(facts, name));
  // Of the rows of a query in SQL a key can be counted: how many customers.
  const isCounted = (name: string) => facts.isAggregated === undefined && isIdColumn(name);
  return unused.filter((name) => numbersIn(facts).includes(name) || isCounted(name));
}

/** The same fields, the ones that make the best pivot of it first, each with what the pivot would become. */
export function offersFor(zone: keyof PivotLists, lists: PivotLists, facts: WidgetFacts): Offer[] {
  const fields = fieldsFor(zone, lists, facts);
  if (zone === "values") {
    const rank = (name: string) => (numbersIn(facts).includes(name) ? (addsUpIn(facts, name) ? 0 : 1) : 2);
    return [...fields].sort((a, b) => rank(a) - rank(b)).map((field) => ({ field, ...(rank(field) === 2 ? { makes: "counted" } : {}) }));
  }
  const belongs = suggestedLayout(facts)[zone];
  return fields.map((field) => {
    const next = { ...lists, [zone]: [...lists[zone], field] };
    const many = zone === "cols" ? columnsOf(facts, next) : keysIn(facts, next.rows).length;
    const isTooMuch = tooMuch(keysIn(facts, next.rows).length, keysIn(facts, next.cols), next.values.length) !== null;
    const isPoor = manyOf(facts, field) < 2 || (zone === "cols" ? many > SIDE_BY_SIDE || isInside(facts, field, lists.rows) : facts.isAggregated === undefined && manyOf(facts, field) === facts.rows.length);
    const makes = many === 0 ? undefined : `${many.toLocaleString("en-US")} ${zone === "cols" ? "column" : "row"}${many === 1 ? "" : "s"}${isTooMuch ? ", too many" : ""}`;
    return { field, makes, isTooMuch, many, rank: isTooMuch ? 3 : isPoor ? 2 : belongs.includes(field) ? 0 : 1 };
  }).sort((a, b) => a.rank - b.rank || a.many - b.many).map(({ field, makes, isTooMuch }) => ({ field, ...(makes ? { makes } : {}), ...(isTooMuch ? { isTooMuch } : {}) }));
}

// ── What the panel offers ───────────────────────────────────────────────────

/** Is there more than one way to sum its cells up? Only where a cell holds several rows, and nobody summed them up yet. */
export function canSummarize(pivot: PivotDslOptions, facts: WidgetFacts): boolean {
  const { rows, cols, values } = listsOf(pivot);
  if (pivot.aggregation) return true;
  return facts.isAggregated === undefined && values.length > 0 && keysIn(facts, [...rows, ...cols]).length < facts.rows.length;
}

/** Has the pivot a total that is true, as `<rb-pivot-table>` writes them? */
export function hasTotals(pivot: PivotDslOptions, facts: WidgetFacts): boolean {
  const { rows, cols, values } = listsOf(pivot);
  if (pivot.aggregation || values.length === 0) return true;
  const isOne = keysIn(facts, [...rows, ...cols]).length === facts.rows.length;
  return values.some((field) => hasTrueTotal(field, heldBy(facts, field), isOne));
}

// ── What is wrong with it ───────────────────────────────────────────────────

/** What is wrong, and the pivot that is not, one click away. */
export interface PivotProblem { says: string; fix?: { called: string; pivot: PivotDslOptions | "suggested" }; asTable?: true }

const LAID_OUT = { called: "Lay it out for me", pivot: "suggested" } as const;

/** Why a pivot is not drawn as it stands: it is empty, its numbers would not be true, or nobody could read it. One click puts all
 *  of it right, however much was dropped in the wrong place, or lays it out anew where nothing of it can be kept. */
export function pivotProblem(config: WidgetDisplayConfig, facts: WidgetFacts): PivotProblem | null {
  const problem = firstProblem(config, facts);
  let fix = problem?.fix;
  for (let steps = 1; problem && fix && fix.pivot !== "suggested" && steps <= facts.columns.length; steps++) {
    const next = firstProblem({ ...config, dslConfig: fix.pivot }, facts);
    if (next === null) return { ...problem, fix: { called: steps > 1 ? "Put it right" : fix.called, pivot: fix.pivot } };
    fix = next.fix;
  }
  if (!problem || problem.fix?.pivot === "suggested") return problem;
  const isGood = firstProblem({ ...config, dslConfig: { ...pivotOf(config), ...suggestedLayout(facts) } }, facts) === null;
  return isGood ? { says: problem.says, fix: LAID_OUT } : { ...problem, fix: undefined, asTable: true };
}

function firstProblem(config: WidgetDisplayConfig, facts: WidgetFacts): PivotProblem | null {
  const pivot = pivotOf(config);
  const lists = listsOf(pivot);
  const { rows, cols, values } = lists;
  const title = (field: string) => titleOfColumn(field, config.columnSettings as ColumnSettingsMap | undefined);
  const listed = (fields: string[]) => fields.map((f) => `“${title(f)}”`).join(" and ");
  if (all(lists).length === 0) {
    return { says: "This pivot is empty. Put fields into Rows, Columns and Values in the panel on the right.", fix: LAID_OUT };
  }

  // Every field can be dragged anywhere: a number is no heading, and a name is no number.
  const number = [...rows, ...cols].find((f) => !namesGroups(facts, f) && (cols.includes(f) || keysIn(facts, rows).length > keysIn(facts, rows.filter((r) => r !== f)).length));
  if (number !== undefined) {
    const each = cols.includes(number) ? "column" : "row";
    const [rest, isOne] = [(list: string[]) => list.filter((f) => f !== number), manyOf(facts, number) < 2];
    return {
      says: `${listed([number])} is a number.${isOne ? "" : ` Each of its ${manyOf(facts, number).toLocaleString("en-US")} values would get a ${each} of its own.`}`,
      fix: { called: `Put ${listed([number])} in the values`, pivot: { ...pivot, rows: rest(rows), cols: rest(cols), values: [...rest(values), number] } },
    };
  }
  const name = facts.isAggregated === true && !pivot.aggregation ? values.find((f) => namesIn(facts).includes(f)) : undefined;
  if (name !== undefined) {
    const next = withName({ rows, cols, values: values.filter((f) => f !== name) }, facts, name);
    return {
      says: `${listed([name])} is a name, and the cells of a pivot hold numbers.`,
      fix: { called: `Put ${listed([name])} in the ${next.cols.includes(name) ? "columns" : "rows"}`, pivot: { ...pivot, ...next } },
    };
  }

  const names = [...rows, ...cols];
  const shared = pivot.aggregation ? undefined : values.find((f) => facts.repeated.has(f) && ["sum", "average"].includes(summaryOf(f, heldBy(facts, f), false)));
  if (shared !== undefined) {
    return {
      says: `Several rows share ${listed([shared])}, a number of a linked table, and a pivot would count it again for each of them.`,
      fix: { called: `Take ${listed([shared])} out`, pivot: { ...pivot, values: values.filter((f) => f !== shared) } },
    };
  }
  const amounts = actualNumbers(facts).filter((n) => !facts.repeated.has(n));
  const first = amounts.find((n) => !names.includes(n)) ?? amounts[0];
  if (values.length === 0 && first !== undefined && !pivot.aggregation && (facts.isAggregated === true || isOnePerCell(facts.rows, names))) {
    return { says: "This pivot has no number in its cells.", fix: {
      called: names.includes(first) ? `Put ${listed([first])} in the values` : `Add ${listed([first])}`,
      pivot: { ...pivot, rows: rows.filter((f) => f !== first), cols: cols.filter((f) => f !== first), values: [first] },
    }  };
  }

  // An average of averages, or a sum of counts of different people, is a number nobody should read.
  const leftOut = pivot.aggregation ? [] : namesIn(facts).filter((n) => !names.includes(n));
  const untrue = leftOut.length === 0 ? undefined : values.find((field) => {
    const held = heldBy(facts, field);
    return summaryOf(field, held, false) === "average" && (facts.isAggregated === true || !hasTrueTotal(field, held, false));
  });
  if (untrue !== undefined) {
    return {
      says: `${listed([untrue])} does not add up: without ${listed(leftOut)} its numbers would not be true. `
        + `Take ${leftOut.length > 1 ? "them" : "it"} out in the Data tab too, or add ${leftOut.length > 1 ? "them" : "it"} here.`,
      fix: { called: `Add ${listed(leftOut)}`, pivot: { ...pivot, ...leftOut.reduce((now, name) => withName(now, facts, name), lists) } },
    };
  }

  const [down, across] = [keysIn(facts, rows).length, keysIn(facts, cols)];
  const much = tooMuch(down, across, values.length);
  if (!much) return null;
  const wide = cols[much.widest];
  if (wide === undefined) return { says: `${down.toLocaleString("en-US")} rows are more than a pivot can show. Filter the data, or take a field out of the rows.`, asTable: true };
  const without = { ...pivot, rows: [...rows, wide], cols: cols.filter((f) => f !== wide) };
  const isBetter = tooMuch(keysIn(facts, without.rows).length, keysIn(facts, without.cols), values.length) === null;
  return {
    says: `${listed([wide])} has ${keysIn(facts, [wide]).length.toLocaleString("en-US")} values, too many to stand side by side.${isBetter ? "" : " Filter the data, or take a field out of the pivot."}`,
    ...(isBetter ? { fix: { called: `Put ${listed([wide])} in the rows`, pivot: without } } : { asTable: true }),
  };
}
