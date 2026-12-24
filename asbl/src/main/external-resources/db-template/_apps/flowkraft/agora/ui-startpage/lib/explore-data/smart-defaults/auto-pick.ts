// What a widget starts with, picked from its data: a first question, the column of a slicer.

import type { TableSchema } from "../types";
import type { VisualQuery, WidgetType } from "@/lib/stores/canvas-store";
import type { WidgetFacts } from "../widget-data";
import { classifyColumn, flowEnds, isCountry, isState, type CardinalityMap } from "./classification";
import { datesOf, endsOf, groupable, type ChartKind } from "./what-fits";
import { probeCardinality, probeDateRange } from "./probes";
import { refForQuery } from "../table-ref";
import { columnShownBy } from "../sql-builder";
import { guessTimeBucket } from "./buckets";

/**
 * A first question for a widget that still lists the rows of a table: how many there are, by what its type needs to group by
 * (`needsQuestion`, and `whatItLacks` is null, so the columns are there). A date is grouped by the step that suits how far it
 * reaches, and of the names those with the fewest different values are taken. A combo chart gets a second number to draw, and a
 * pivot a second name, or the date, for its other side.
 */
export async function firstQuestion(
  type: WidgetType, connectionId: string, query: VisualQuery, facts: WidgetFacts, chartType?: ChartKind,
): Promise<VisualQuery> {
  const count = { aggregation: "count", field: "*" };
  const asked = (name: string) => columnShownBy(query, name);
  const second = type === "chart" && chartType === "combo" ? [{ aggregation: "sum", field: asked(facts.numbers[0].columnName) }] : [];
  const base: VisualQuery = { ...query, summarize: [count, ...second], groupBy: [], sort: [] };
  if (type === "value" || type === "gauge" || type === "progress") return base;

  if (type === "map") return { ...base, groupBy: [asked((facts.columns.find(isState) ?? facts.columns.find(isCountry))!.columnName)] };

  const [isFlow, isPivot] = [type === "sankey", type === "pivot"];
  const dates = isFlow ? [] : datesOf(facts).map(asked);
  const names = (isFlow ? endsOf(facts) : groupable(facts)).map((c) => asked(c.columnName)).filter((n) => !dates.includes(n));
  const [date] = dates;
  if (date && !(isPivot && names.length > 1)) {
    const range = await probeDateRange(connectionId, refForQuery(query), date);
    return {
      ...base, groupBy: isPivot ? [date, ...names] : [date], groupByBuckets: { [date]: range ? guessTimeBucket(range.min, range.max) : "month" },
      sort: [{ column: date, direction: "ASC" }],
    };
  }

  if (!isFlow || flowEnds(facts.dims) === null) {
    const different = await probeCardinality(connectionId, refForQuery(query), names);
    // A column with one value in all its rows tells nothing apart, and neither does one that could not be counted. A pivot of
    // yes and no by yes and no is four numbers.
    const least = isPivot ? 3 : 2;
    const rank = (n: string) => (different[n] >= least ? different[n] : different[n] === 2 ? 1000 : Number.MAX_SAFE_INTEGER);
    names.sort((a, b) => rank(a) - rank(b));
  }
  return { ...base, groupBy: names.slice(0, isFlow || isPivot ? 2 : 1) };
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
