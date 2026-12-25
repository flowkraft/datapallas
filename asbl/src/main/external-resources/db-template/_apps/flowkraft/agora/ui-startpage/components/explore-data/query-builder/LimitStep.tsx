"use client";

import { useRef, useState } from "react";
import type { VisualQuery } from "@/lib/stores/canvas-store";
import type { Bindable } from "@/lib/explore-data/question-steps";
import { paramRefOf, ROWS_READ } from "@/lib/explore-data/sql-builder";
import { Against } from "./ConditionRow";
import { Row, Step, TypedValue } from "./step-parts";

/** How many rows at most: a number, or the filter of the dashboard that says how many. One line until somebody wants fewer rows. */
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
  // The box is open without a number while somebody is about to type one. Undo takes the number away, and the box with it.
  const [isWanted, setWanted] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const isSet = query.limitParam !== undefined || query.limit !== undefined;
  if (!isSet && !isWanted) {
    const add = () => { setWanted(true); requestAnimationFrame(() => box.current?.querySelector("input")?.focus()); };
    return <Step label="Limit" addId="btnAddLimit" add={`Say how many rows at most. Now it is ${automatic.toLocaleString("en-US")}.`} onAdd={add} />;
  }
  return (
    <Step label="Limit">
      <div ref={box}>
      <Row removeId="btnRemoveLimit" remove="Remove the limit" onRemove={() => { setWanted(false); onChange({ limit: undefined, limitParam: undefined }); }}>
        <span className="shrink-0 pl-1 text-[11px] text-base-content/60">At most</span>
        <Against id="inputLimit" value={query.limitParam ? paramRefOf(query.limitParam) : ""} bindings={{ filters: counts, server: [] }}
          onFilter={(filter) => onChange({ limitParam: filter.value })} onFree={() => { setWanted(true); onChange({ limitParam: undefined }); }}>
          <TypedValue id="inputLimit" label="How many rows at most" value={query.limit ? String(query.limit) : ""} type="number" unit="rows"
            rules={{ whole: true, atLeast: 1, atMost: ROWS_READ }} placeholder={most > 0 ? most.toLocaleString("en-US") : "all"}
            onChange={(limit) => { setWanted(limit === ""); onChange({ limit: limit === "" ? undefined : Number(limit) }); }} />
        </Against>
      </Row>
      </div>
    </Step>
  );
}
