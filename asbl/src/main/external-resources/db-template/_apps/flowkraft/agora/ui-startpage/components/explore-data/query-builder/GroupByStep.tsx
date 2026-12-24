"use client";

import { useState } from "react";
import type { ColumnSchema, TableSchema } from "@/lib/explore-data/types";
import type { TableRef } from "@/lib/explore-data/table-ref";
import type { TimeBucket, VisualQuery, WidgetType } from "@/lib/stores/canvas-store";
import { getConnectionType } from "@/lib/rb-api";
import { groupColumns, isMeasure, stepFor } from "@/lib/explore-data/question-steps";
import { guessTimeBucket, isTemporal, probeDateRange, probeNumericRange } from "@/lib/explore-data/smart-defaults";
import { FIELD, LINK, List, Row, Step, TypedValue, type Option } from "./step-parts";

const LINE: Option[] = [
  { value: "day", label: "by day" }, { value: "week", label: "by week" }, { value: "month", label: "by month" }, { value: "quarter", label: "by quarter" },
  { value: "year", label: "by year" }, { value: "", label: "as it is" },
];
const PARTS: Option[] = [
  { value: "day-of-week", label: "by day of the week" }, { value: "month-of-year", label: "by month of the year" },
  { value: "quarter-of-year", label: "by quarter of the year" }, { value: "hour-of-day", label: "by hour of the day" },
];

type Grouping = Pick<VisualQuery, "groupBy" | "groupByBuckets" | "groupByNumericBuckets">;

interface GroupByStepProps {
  connectionId: string | null;
  type: WidgetType;
  table: TableSchema;
  source: TableRef;
  /** The columns of the table and the calculated ones. */
  columns: ColumnSchema[];
  query: VisualQuery;
  onChange: (change: Partial<VisualQuery>) => void;
  /** A better step or part of the date, once the data has said what it spans: worked out from the question as it is by then. */
  onGuess: (change: (now: VisualQuery) => Partial<VisualQuery> | null) => void;
}

export function GroupByStep({ connectionId, type, table, source, columns, query, onChange, onGuess }: GroupByStepProps) {
  const [showsAll, setShowsAll] = useState(false);
  const { groupBy, groupByBuckets = {}, groupByNumericBuckets = {} } = query;
  const own = (name: string) => table.columns.find((c) => c.columnName === name);
  const { first, others } = groupColumns(columns.filter((c) => !groupBy.includes(c.columnName)), table, type, groupBy.length);
  // A date column without a time of the day has no hour. Oracle's DATE has one.
  const hasNoHour = (column: ColumnSchema) => /^date$/i.test(column.typeName) && getConnectionType(connectionId) !== "oracle";

  const add = (column: ColumnSchema) => {
    const name = column.columnName;
    const isDate = own(name) !== undefined && isTemporal(column);
    onChange({ groupBy: [...groupBy, name], ...(isDate ? { groupByBuckets: { ...groupByBuckets, [name]: "month" } } : {}) });
    if (!connectionId || !own(name)) return;
    if (isDate) {
      // By month until the data says how many years or days there are.
      void probeDateRange(connectionId, source, name).catch(() => null).then((range) => {
        const bucket = range && guessTimeBucket(range.min, range.max);
        if (bucket && bucket !== "month") {
          onGuess((now) => (now.groupBy.includes(name) && now.groupByBuckets?.[name] === "month" ? { groupByBuckets: { ...now.groupByBuckets, [name]: bucket } } : null));
        }
      });
    } else if (isMeasure(column, table)) {
      // Each price for itself is no group: a number with many values goes by steps.
      void probeNumericRange(connectionId, source, name).catch(() => null).then((range) => {
        const width = range && stepFor(range);
        if (width) {
          onGuess((now) => (now.groupBy.includes(name) && !now.groupByNumericBuckets?.[name]
            ? { groupByNumericBuckets: { ...now.groupByNumericBuckets, [name]: { width } } } : null));
        }
      });
    }
  };

  const remove = (name: string) => onChange({ groupBy: groupBy.filter((g) => g !== name), ...without({ groupByBuckets, groupByNumericBuckets }, name) });

  return (
    <Step label="Group by">
      {groupBy.map((name) => {
        const column = own(name);
        return (
          <Row key={name} removeId={`btnRemoveGroupBy-${name}`} remove={`Do not group by ${name}`} onRemove={() => remove(name)}>
            <span title={name} className={`${FIELD} flex-1 truncate border-transparent bg-transparent`}>{name}</span>
            {column && isTemporal(column) ? (
              <List id={`selectTimeBucket-${name}`} label="Which part of the date" value={groupByBuckets[name] ?? ""} options={LINE} className="max-w-[60%]"
                others={PARTS.filter((p) => p.value !== "hour-of-day" || !hasNoHour(column))} othersLabel="One part of the date"
                onChange={(bucket) => onChange(bucket ? { groupByBuckets: { ...groupByBuckets, [name]: bucket as TimeBucket } } : without({ groupByBuckets }, name))} />
            ) : column && isMeasure(column, table) ? (
              <>
                <span className="shrink-0 text-[11px] text-base-content/60">in steps of</span>
                <span className="w-16 shrink-0">
                  <TypedValue id={`inputGroupStep-${name}`} label="In steps of" value={groupByNumericBuckets[name] ? String(groupByNumericBuckets[name].width) : ""} type="number"
                    rules={{ above: { value: 0 } }} placeholder="none"
                    onChange={(width) => onChange(width ? { groupByNumericBuckets: { ...groupByNumericBuckets, [name]: { width: Number(width) } } } : without({ groupByNumericBuckets }, name))} />
                </span>
              </>
            ) : null}
          </Row>
        );
      })}
      <div className="flex flex-wrap items-center gap-1">
        {[...first, ...(showsAll ? others : [])].map((c) => (
          <button key={c.columnName} id={`btnGroupBy-${c.columnName}`} type="button" title={`Group by ${c.columnName}`} onClick={() => add(c)}
            className="max-w-full truncate rounded-full border border-base-300 px-2 py-0.5 text-[11px] text-base-content/70 hover:border-base-content/40 hover:text-base-content focus-visible:outline-2 focus-visible:outline-primary/60">
            {c.columnName}
          </button>
        ))}
        {others.length > 0 && (
          <button id="btnMoreGroupBy" type="button" aria-expanded={showsAll} onClick={() => setShowsAll(!showsAll)} className={LINK}>
            {showsAll ? "fewer" : first.length > 0 ? `${others.length} more` : "another column"}
          </button>
        )}
      </div>
    </Step>
  );
}

/** The groupings without what they say of a column. */
function without<G extends Partial<Grouping>>(grouping: G, name: string): G {
  return Object.fromEntries(Object.entries(grouping).map(([key, map]) => {
    const { [name]: _, ...rest } = map as Record<string, unknown>;
    return [key, Object.keys(rest).length > 0 ? rest : undefined];
  })) as unknown as G;
}
