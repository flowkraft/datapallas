"use client";

import { useContext, useState } from "react";
import type { ColumnSchema, TableSchema } from "@/lib/explore-data/types";
import type { TableRef } from "@/lib/explore-data/table-ref";
import type { VisualQuery } from "@/lib/stores/canvas-store";
import { HAVING_OPS, isPercentOfRows } from "@/lib/explore-data/aggregations";
import {
  aggregationsFor, fieldsOf, isOverTime, isMeasure, kindOf, nextMeasure, readingOf, readingsOf, rowsToTake, withAggregation, withReading, type Measure, type Reading,
} from "@/lib/explore-data/question-steps";
import { aggregateColumnName } from "@/lib/explore-data/sql-builder";
import { useColumnValues } from "@/lib/explore-data/use-column-values";
import { ConditionRow } from "./ConditionRow";
import { ColumnBox, nameOf } from "./ColumnPicker";
import { LinkingContext } from "./linking";
import { LINK, List, NotDrawn, Row, Step, TypedValue } from "./step-parts";

const ALL_ROWS = { id: "rows", options: [{ value: "*", label: "all rows" }] };

interface SummarizeStepProps {
  connectionId: string | null;
  table: TableSchema;
  source: TableRef;
  /** The columns of the table and the calculated ones. */
  columns: ColumnSchema[];
  query: VisualQuery;
  /** This database has a median. */
  hasMedian: boolean;
  /** The numbers that the widget does not draw. */
  notDrawn: readonly Measure[];
  onChange: (summarize: Measure[]) => void;
}

export function SummarizeStep({ connectionId, table, source, columns, query, hasMedian, notDrawn, onChange }: SummarizeStepProps) {
  const { summarize } = query;
  /** Its column, as it was clicked. What reads no column, or one that is read twice, goes by its name in the answer. */
  const said = (measure: Measure) => {
    const column = summarize.filter((m) => m.field === measure.field).length === 1 ? columns.find((c) => c.columnName === measure.field) : undefined;
    return column ? nameOf(column) : aggregateColumnName(query, measure);
  };
  const isGrouped = query.groupBy.length > 0;
  return (
    <Step label="Summarize" add="Count, sum, average or %" addId="btnAddAggregation" onAdd={() => onChange([...summarize, nextMeasure(summarize, columns, table)])}>
      {summarize.map((measure, i) => (
        <MeasureRow
          key={i} i={i} measure={measure} isGrouped={isGrouped} isOverTime={isOverTime(query)}
          {...{ connectionId, table, source, columns, hasMedian }}
          onChange={(next) => onChange(summarize.map((m, at) => (at === i ? next : m)))} onRemove={() => onChange(summarize.filter((_, at) => at !== i))}
        />
      ))}
      <NotDrawn id="numbersNotDrawn" names={notDrawn.map(said)} />
    </Step>
  );
}

function MeasureRow({ i, measure, isGrouped, isOverTime: overTime, connectionId, table, source, columns, hasMedian, onChange, onRemove }: Omit<SummarizeStepProps, "query" | "notDrawn" | "onChange"> & {
  i: number; measure: Measure; isGrouped: boolean; isOverTime: boolean; onChange: (measure: Measure) => void; onRemove: () => void;
}) {
  const { having } = measure, own = table.columns;
  // As the list says it; a canvas written by hand may hold "sum".
  const aggregation = measure.aggregation.toUpperCase();
  // A percentage of rows is one of the rows that meet a condition: it always has its condition, and never a column.
  const isPercent = isPercentOfRows(measure), where = measure.where ?? (isPercent ? rowsToTake(own, table) : undefined);
  const reading = readingOf(measure), readings = readingsOf(measure, isGrouped, overTime);
  const isMoreUsed = reading !== "plain" || (where !== undefined && !isPercent) || having !== undefined;
  const [isAsked, setAsked] = useState(false);
  const isOpen = isMoreUsed || isAsked;
  const hasMore = !isPercent || isGrouped;

  // A sum of quantities before a sum of whatever else is a number, as the number of an order.
  const fields = fieldsOf(aggregation, columns);
  const isUsual = (c: ColumnSchema) => isMeasure(c, table);
  const isSummed = fields.length > 0 && fields.every((c) => kindOf(c) === "number") && fields.some(isUsual);
  const [first, others] = isSummed ? [fields.filter(isUsual), fields.filter((c) => !isUsual(c))] : [fields, []];

  const isListed = where !== undefined && kindOf(own.find((c) => c.columnName === where.column)) === "text";
  const linking = useContext(LinkingContext);
  const values = useColumnValues(connectionId, isListed ? { [where.column]: linking?.placeOf(where.column) ?? { table: source, column: where.column } } : {});

  const conditionRow = where && (
    <div className="space-y-0.5">
      <span className="text-[11px] text-base-content/60">{isPercent ? "where" : "Only the rows where"}</span>
      <ConditionRow
        ids={{ column: `selectAggWhereCol-${i}`, operator: `selectAggWhereOp-${i}`, value: `inputAggWhereValue-${i}`, valueTo: `inputAggWhereValueTo-${i}`, remove: `btnRemoveAggWhere-${i}` }}
        condition={where} columns={own} values={isListed ? values[where.column] : null} comparesColumns remove="Take every row again"
        onChange={(next) => onChange({ ...measure, where: next })} onRemove={isPercent ? undefined : () => onChange({ ...measure, where: undefined })}
      />
    </div>
  );

  return (
    <Row removeId={`btnRemoveAgg-${i}`} remove="Remove this number" onRemove={onRemove} below={(isOpen || isPercent) && (
      <div className="space-y-1 pb-0.5 pl-1">
        {isPercent && conditionRow}
        {isOpen && readings.length > 1 && (
          <label className="flex items-center gap-1 text-[11px] text-base-content/60">
            <span className="w-16 shrink-0">Show as</span>
            <List id={`selectShowAs-${i}`} label="Show as" value={reading} options={readings} onChange={(r) => onChange(withReading(measure, r as Reading))} />
          </label>
        )}
        {isOpen && (isGrouped || having) && (
          <div className="flex items-start gap-1 text-[11px] text-base-content/60">
            <span className="w-16 shrink-0 pt-1.5">Keep only</span>
            <List id={`selectHavingOp-${i}`} label="Which groups stay" value={having?.operator ?? ""} options={[{ value: "", label: "every group" }, ...HAVING_OPS]}
              onChange={(operator) => onChange({ ...measure, having: operator ? { operator, value: having?.value ?? "" } : undefined })} />
            {having && <TypedValue id={`inputHavingValue-${i}`} label="This number" value={having.value} type="number" placeholder="number"
              onChange={(value) => onChange({ ...measure, having: { ...having, value } })} />}
          </div>
        )}
        {!isPercent && (conditionRow ?? (
          <button id={`btnAggWhere-${i}`} type="button" className={LINK} onClick={() => onChange({ ...measure, where: rowsToTake(own, table) })}>
            Only some rows
          </button>
        ))}
      </div>
    )}>
      <List id={`selectAggFunc-${i}`} label="What to do" value={aggregation} options={aggregationsFor(columns, hasMedian || aggregation === "MEDIAN")} className={isPercent ? "flex-1" : "w-24 shrink-0"}
        onChange={(fn) => onChange(withAggregation(measure, fn, columns, table))} />
      {!isPercent && (
        <>
          <span className="shrink-0 text-xs text-base-content/60">of</span>
          <ColumnBox id={`selectAggField-${i}`} label="Which column" value={measure.field} columns={columns} before={aggregation === "COUNT" ? [ALL_ROWS] : []} own={first} others={others}
            linked={(c) => fieldsOf(aggregation, [c]).length > 0} onPick={(c) => onChange({ ...measure, field: c.columnName })} onInstead={(field) => onChange({ ...measure, field })} />
        </>
      )}
      {hasMore && !isMoreUsed && (
        <button id={`btnAggMore-${i}`} type="button" title="More about this number" aria-label="More about this number" aria-expanded={isOpen} onClick={() => setAsked(!isAsked)}
          className="shrink-0 rounded p-1 text-base-content/50 hover:bg-base-200 hover:text-base-content focus-visible:outline-2 focus-visible:outline-primary/60">
          {/* Heroicon: ellipsis-horizontal */}
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden="true" className="h-3.5 w-3.5"><path strokeLinecap="round" strokeLinejoin="round" d="M6.75 12a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0ZM12.75 12a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0ZM18.75 12a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Z" /></svg>
        </button>
      )}
    </Row>
  );
}
