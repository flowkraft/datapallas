"use client";

import { useContext, type ReactNode } from "react";
import type { ColumnSchema, TableSchema } from "@/lib/explore-data/types";
import type { TableRef } from "@/lib/explore-data/table-ref";
import { kindOf, nextFilter, type Filter } from "@/lib/explore-data/question-steps";
import { useColumnValues } from "@/lib/explore-data/use-column-values";
import type { Bindings } from "@/lib/explore-data/use-bindings";
import { ConditionRow } from "./ConditionRow";
import { LinkingContext } from "./linking";
import { List, Step, type Option } from "./step-parts";

interface FilterStepProps {
  connectionId: string | null;
  table: TableSchema;
  /** Where the values of a column are read from. */
  source: TableRef;
  /** The columns of the table and the calculated ones. */
  columns: ColumnSchema[];
  filters: Filter[];
  bindings: Bindings;
  /** The checkboxes among the filters of the dashboard: each can switch a condition on or off. */
  switches: Option[];
  onChange: (filters: Filter[]) => void;
  /** What narrows the question besides, below its own conditions. */
  children?: ReactNode;
}

export function FilterStep({ connectionId, table, source, columns, filters, bindings, switches, onChange, children }: FilterStepProps) {
  const isOwn = (name: string) => table.columns.some((c) => c.columnName === name && kindOf(c) === "text");
  const linking = useContext(LinkingContext);
  const values = useColumnValues(connectionId, Object.fromEntries(filters.map((f) => f.column).filter(isOwn).map((name) => [name, linking?.placeOf(name) ?? { table: source, column: name }])));
  const update = (i: number, next: Filter) => onChange(filters.map((f, at) => (at === i ? next : f)));
  return (
    <Step label="Filter" add="Keep only some rows" addId="btnAddFilter" onAdd={() => onChange([...filters, nextFilter(filters, columns, table)])}>
      {filters.map((f, i) => (
        <div key={i} className="space-y-1">
          {i > 0 && (
            <button
              id={`btnFilterJoin-${i}`} type="button" onClick={() => update(i, { ...f, join: f.join === "or" ? "and" : "or" })}
              title={f.join === "or" ? "One of the two is enough. Click to ask for both." : "Both have to hold. Click for “or”."}
              className={`mx-auto block rounded-full border px-2 text-[11px] focus-visible:outline-2 focus-visible:outline-primary/60 ${
                f.join === "or" ? "border-primary/40 text-primary" : "border-base-300 text-base-content/60 hover:text-base-content"}`}
            >
              {f.join === "or" ? "or" : "and"}
            </button>
          )}
          <ConditionRow
            ids={{ column: `selectFilterCol-${i}`, operator: `selectFilterOp-${i}`, value: `inputFilterValue-${i}`, valueTo: `inputFilterValueTo-${i}`, remove: `btnRemoveFilter-${i}` }}
            condition={f} columns={columns} values={isOwn(f.column) ? values[f.column] : null} bindings={bindings} comparesColumns remove="Remove this filter"
            onChange={(next) => update(i, next)} onRemove={() => onChange(filters.filter((_, at) => at !== i))}
            below={switches.length > 0 && (
              <List id={`selectFilterSwitch-${i}`} label="When it applies" className="w-full" value={f.switchParam ? `${f.switchOn ?? "on"}:${f.switchParam}` : ""}
                options={[{ value: "", label: "always" }, ...switches.flatMap((s) => [
                  { value: `on:${s.value}`, label: `while “${s.label}” is ticked` }, { value: `off:${s.value}`, label: `while “${s.label}” is not ticked` }])]}
                onChange={(v) => {
                  const [on, ...param] = v.split(":");
                  update(i, { ...f, switchParam: v ? param.join(":") : undefined, switchOn: v ? (on as "on" | "off") : undefined });
                }} />
            )}
          />
        </div>
      ))}
      {children}
    </Step>
  );
}
