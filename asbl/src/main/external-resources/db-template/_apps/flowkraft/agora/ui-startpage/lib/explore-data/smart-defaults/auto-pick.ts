// What a widget starts with, picked from its data: a first question, the layout of a pivot, the column of a slicer.

import type { TableSchema } from "../types";
import type { VisualQuery, WidgetType } from "@/lib/stores/canvas-store";
import type { WidgetFacts } from "../widget-data";
import { classifyColumn, flowEnds, isCountry, isIdColumn, isState, CATEGORY_LOW_MAX, type CardinalityMap } from "./classification";
import { datesOf, endsOf, groupable, type ChartKind } from "./what-fits";
import { probeCardinality, probeDateRange } from "./probes";
import { refForQuery } from "../table-ref";
import { guessTimeBucket } from "./buckets";

/**
 * A first question for a widget that still lists the rows of a table: how many there are, by what its type needs to group by
 * (`needsQuestion`, and `whatItLacks` is null, so the columns are there). A date is grouped by the step that suits how far it
 * reaches, and of the names those with the fewest different values are taken. A combo chart gets a second number to draw.
 */
export async function firstQuestion(
  type: WidgetType, connectionId: string, query: VisualQuery, facts: WidgetFacts, chartType?: ChartKind,
): Promise<VisualQuery> {
  const count = { aggregation: "count", field: "*" };
  const second = type === "chart" && chartType === "combo" ? [{ aggregation: "sum", field: facts.numbers[0].columnName }] : [];
  const base: VisualQuery = { ...query, summarize: [count, ...second], groupBy: [], sort: [] };
  if (type === "value" || type === "gauge" || type === "progress") return base;

  if (type === "map") return { ...base, groupBy: [(facts.columns.find(isState) ?? facts.columns.find(isCountry))!.columnName] };

  const date = type === "sankey" ? undefined : datesOf(facts)[0];
  if (date) {
    const range = await probeDateRange(connectionId, refForQuery(query), date);
    return {
      ...base, groupBy: [date], groupByBuckets: { [date]: range ? guessTimeBucket(range.min, range.max) : "month" },
      sort: [{ column: date, direction: "ASC" }],
    };
  }

  const names = (type === "sankey" ? endsOf(facts) : groupable(facts)).map((c) => c.columnName);
  const isFlow = type === "sankey" && flowEnds(facts.dims) !== null;
  if (!isFlow) {
    const different = await probeCardinality(connectionId, refForQuery(query), names);
    // A column with one value in all its rows tells nothing apart, and neither does one that could not be counted.
    const rank = (n: string) => (different[n] > 1 ? different[n] : Number.MAX_SAFE_INTEGER);
    names.sort((a, b) => rank(a) - rank(b));
  }
  return { ...base, groupBy: names.slice(0, type === "sankey" ? 2 : 1) };
}

/**
 * Slicer field auto-pick. Uses cardinality when available to avoid
 * picking a 200-value column that would be unusable as a filter.
 */
export function autoSlicerField(
  table: TableSchema,
  cardinality?: CardinalityMap,
): string | null {
  const candidates = table.columns
    .map((c) => ({ col: c, kind: classifyColumn(c, table, cardinality) }))
    .filter((x) => x.kind === "category-low" || x.kind === "boolean")
    // Skip columns with only 1 distinct value — a 1-value dropdown is useless.
    // A "remove-unqualified" pass drops anything with distinct-count < 2.
    .filter((x) => {
      if (!cardinality) return true;
      const n = cardinality[x.col.columnName];
      return typeof n !== "number" || n >= 2;
    });

  candidates.sort((a, b) => {
    const av = cardinality?.[a.col.columnName] ?? Number.MAX_SAFE_INTEGER;
    const bv = cardinality?.[b.col.columnName] ?? Number.MAX_SAFE_INTEGER;
    return av - bv;
  });

  return candidates[0]?.col.columnName ?? null;
}

/** The most cells a pivot is asked to draw; `PivotWidget` shows "Pivot too large" beyond it. */
export const MAX_PIVOT_CELLS = 20000;

/** What a dimension is assumed to hold when its distinct count has not been probed. */
const UNPROBED_DISTINCT = 20;

export interface PivotLayout {
  rows: string[];
  cols: string[];
  values: string[];
  /** The pivot DSL's word for how the values are summed up: 'sum', or 'count' with no measure. */
  aggregation: string;
}

export function autoPivotLayout(
  table: TableSchema,
  cardinality?: CardinalityMap,
): PivotLayout {
  // Candidate dims: low-card categories, booleans, temporals. Sort by distinct
  // count ascending — the LOWEST-cardinality dim gets promoted to columns so
  // the pivot grid stays horizontally compact. Higher-card dims go to rows
  // (users can scroll vertically much more comfortably than horizontally).
  //
  // Also include low-cardinality numeric columns that are NOT IDs — e.g. a
  // "year" INTEGER with 5 distinct values makes a much better pivot column
  // header than a genuine measure. Treat year/quarter integers as breakout
  // dimensions rather than aggregation fields.
  const classified = table.columns.map((c) => ({ col: c, kind: classifyColumn(c, table, cardinality) }));
  const few = classified
    .filter((x) =>
      x.kind === "category-low" || x.kind === "boolean" || x.kind === "temporal" ||
      (x.kind === "measure" &&
        !isIdColumn(x.col.columnName, table) &&
        cardinality !== undefined &&
        typeof cardinality[x.col.columnName] === "number" &&
        cardinality[x.col.columnName] < CATEGORY_LOW_MAX),
    );
  // A long list of names is better than nothing to group by.
  const dims = (few.length > 0 ? few : classified.filter((x) => x.kind === "category-high").slice(0, 1))
    .sort((a, b) => {
      const av = cardinality?.[a.col.columnName] ?? Number.MAX_SAFE_INTEGER;
      const bv = cardinality?.[b.col.columnName] ?? Number.MAX_SAFE_INTEGER;
      return av - bv;
    });

  // Exclude columns already used as dims from the measures list so they don't
  // appear in both roles (e.g. low-card "year" should be a pivot column, not a value).
  const dimColNames = new Set(dims.map((d) => d.col.columnName));
  const measures = table.columns.filter(
    (c) => classifyColumn(c, table) === "measure" && !dimColNames.has(c.columnName),
  );

  const layout: PivotLayout = {
    rows: [],
    cols: [],
    values: [],
    aggregation: measures.length > 0 ? "sum" : "count",
  };

  const dimNames = dims.map((d) => d.col.columnName);

  // Branching on dim count:
  //   < 2 dims : everything goes to rows (nothing to cross-tab)
  //   2-3 dims : lowest-card → columns (1), the rest → rows
  //   ≥ 4 dims : two lowest-card → columns (1+2), the rest → rows
  if (dims.length >= 4) {
    layout.cols = [dimNames[0], dimNames[1]];
    layout.rows = dimNames.slice(2);
    layout.values = measures.length >= 1 ? [measures[0].columnName] : [];
  } else if (dims.length >= 2) {
    layout.cols = [dimNames[0]];
    layout.rows = dimNames.slice(1);
    layout.values = measures.length >= 1 ? [measures[0].columnName] : [];
  } else if (dims.length === 1) {
    layout.rows = [dimNames[0]];
    layout.values = measures.length >= 1
      ? measures.slice(0, 4).map((m) => m.columnName)
      : [];
  } else {
    layout.values = measures.length >= 1 ? [measures[0].columnName] : [];
  }

  // An auto-picked pivot has to be drawable: the cross-tab has one cell per row key times column
  // key, so the dimensions with the most values (the last ones) are dropped until it fits.
  const distinct = (c: string) => Math.max(1, cardinality?.[c] || UNPROBED_DISTINCT);
  const cells = () =>
    layout.rows.reduce((n, c) => n * distinct(c), 1) * layout.cols.reduce((n, c) => n * distinct(c), 1);
  while (cells() > MAX_PIVOT_CELLS && layout.rows.length > 1) layout.rows.pop();
  while (cells() > MAX_PIVOT_CELLS && layout.cols.length > 1) layout.cols.pop();

  return layout;
}
