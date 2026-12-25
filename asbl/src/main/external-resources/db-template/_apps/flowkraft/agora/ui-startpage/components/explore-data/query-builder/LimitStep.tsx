"use client";

import type { VisualQuery } from "@/lib/stores/canvas-store";
import type { Bindable } from "@/lib/explore-data/question-steps";
import { paramRefOf, ROWS_READ } from "@/lib/explore-data/sql-builder";
import { Against } from "./ConditionRow";
import { Step, TypedValue } from "./step-parts";

/** How many rows at most: a number, or the filter of the dashboard that says how many. Nothing in the box is what the placeholder says. */
export function LimitStep({ query, automatic, counts, onChange }: {
  query: VisualQuery;
  /** How many there are when nobody says so. */
  automatic: number;
  /** The filters of the dashboard that hold a whole number. */
  counts: Bindable[];
  onChange: (change: Pick<VisualQuery, "limit" | "limitParam">) => void;
}) {
  // SQL without a limit asks for all rows, which is kept as 0.
  const most = query.limit ?? automatic;
  return (
    <Step label="Limit">
      <div className="flex items-start gap-1.5 rounded-md bg-base-200/60 p-1 text-[11px] text-base-content/60">
        <span className="shrink-0 pl-1 pt-1.5">At most</span>
        <Against id="inputLimit" value={query.limitParam ? paramRefOf(query.limitParam) : ""} bindings={{ filters: counts, server: [] }}
          onFilter={(filter) => onChange({ limitParam: filter.value })} onFree={() => onChange({ limitParam: undefined })}>
          <TypedValue id="inputLimit" label="How many rows at most" value={query.limit ? String(query.limit) : ""} type="number" unit="rows"
            rules={{ whole: true, atLeast: 1, atMost: ROWS_READ }} placeholder={most > 0 ? most.toLocaleString("en-US") : "all"}
            onChange={(limit) => onChange({ limit: limit === "" ? undefined : Number(limit) })} />
        </Against>
      </div>
    </Step>
  );
}
