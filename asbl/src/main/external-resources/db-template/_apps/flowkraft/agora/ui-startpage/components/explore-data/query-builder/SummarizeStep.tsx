"use client";

import { useState, useEffect } from "react";
import type { ColumnSchema } from "@/lib/explore-data/types";
import type { NumericBucket, TimeBucket, VisualQuery } from "@/lib/stores/canvas-store";
import { getFieldKind } from "@/lib/explore-data/field-utils";
import { asTableRef } from "@/lib/explore-data/table-ref";
import { dialectFor, hasMedian } from "@/lib/explore-data/sql-dialects";
import { getConnectionType } from "@/lib/rb-api";
import {
  AGGREGATIONS, HAVING_OPS, SHARE_LABEL, RUNNING_TOTAL_LABEL,
  RUNNING_TOTAL_AGGREGATIONS, WHERE_LABEL, QUICK_CALCS, QUICK_CALC_AGGREGATIONS, MOVING_AVERAGE_LABEL,
  type AggregateCondition, type AggregateWhere, type QuickCalc,
} from "@/lib/explore-data/aggregations";
import { NO_VALUE_OPS } from "@/lib/explore-data/filter-operators";
import { getOperatorsForColumn } from "./FilterStep";
import {
  nicerBinWidth, probeNumericRange, probeDateRange,
  guessTimeBucket, isTemporal,
} from "@/lib/explore-data/smart-defaults";

interface AggItem {
  aggregation: string;
  field: string;
  /** Keep only the groups whose aggregate passes this (F2). */
  having?: AggregateCondition;
  /** Read this aggregate as the share it holds of the whole result (F9). */
  share?: boolean;
  /** Read this aggregate as the total accumulated up to this bucket (F10). */
  runningTotal?: boolean;
  /** Count or sum only the rows that pass this ("Count where", "Sum where", #9). */
  where?: AggregateWhere;
  /** Read as its change from the bucket before, or as its rank (#11). */
  quickCalc?: QuickCalc;
}

/** Numeric binning presets — 4 fixed targets + Off. `numBins === null` =
 *  "don't bin" (group by raw value). */
const NUMERIC_BIN_OPTIONS: { label: string; numBins: number | null }[] = [
  { label: "Don't bin", numBins: null },
  { label: "Auto",      numBins: 8 },  // sensible default target count
  { label: "10 bins",   numBins: 10 },
  { label: "25 bins",   numBins: 25 },
  { label: "100 bins",  numBins: 100 },
];

/** Temporal bucket picker presets. "auto" means use `guessTimeBucket` against
 *  the probed data range; "none" means emit the raw timestamp. Truncation
 *  buckets preserve timeline continuity; extraction buckets produce discrete
 *  categories (day-of-week, etc.) — good for seasonality analysis. */
type TemporalBucketChoice = "auto" | "none" | TimeBucket;
const TEMPORAL_BUCKET_OPTIONS: { label: string; value: TemporalBucketChoice; group: "auto" | "truncation" | "extraction" }[] = [
  { label: "Auto",            value: "auto",           group: "auto" },
  { label: "Raw timestamp",   value: "none",           group: "auto" },
  { label: "Day",             value: "day",            group: "truncation" },
  { label: "Week",            value: "week",           group: "truncation" },
  { label: "Month",           value: "month",          group: "truncation" },
  { label: "Quarter",         value: "quarter",        group: "truncation" },
  { label: "Year",            value: "year",           group: "truncation" },
  { label: "Day of week",     value: "day-of-week",    group: "extraction" },
  { label: "Hour of day",     value: "hour-of-day",    group: "extraction" },
  { label: "Month of year",   value: "month-of-year",  group: "extraction" },
  { label: "Quarter of year", value: "quarter-of-year", group: "extraction" },
];

interface SummarizeStepProps {
  columns: ColumnSchema[];
  /** What an aggregate may be taken over: the table's columns plus the query's
   *  computed ones (F6). Group by offers them too (#35): a formula such as
   *  CASE(...) or BIN(...) is a band to group by. The bucket pickers stay on the
   *  table's own columns, whose ranges they probe. Absent means the columns
   *  themselves, which is what every caller had. */
  aggregateColumns?: ColumnSchema[];
  summarize: AggItem[];
  groupBy: string[];
  groupByNumericBuckets?: Record<string, NumericBucket>;
  groupByBuckets?: Record<string, TimeBucket>;
  onChange: (
    summarize: AggItem[],
    groupBy: string[],
    groupByNumericBuckets?: Record<string, NumericBucket>,
    groupByBuckets?: Record<string, TimeBucket>,
  ) => void;
  /** A change that had to wait for what the data says. It is worked out from the query as it is by then, and dropped (null)
   *  when it no longer makes sense. `isGuess`: nobody asked for it, so it is no step of its own for undo. */
  onLater: (change: (now: VisualQuery) => Partial<VisualQuery> | null, isGuess: boolean) => void;
  /** For the numeric-range + date-range probes. When absent, the pickers
   *  still render — numeric picks fall back to width 1, temporal picks fall
   *  back to "month" instead of data-range-aware `guessTimeBucket`. */
  connectionId?: string | null;
  tableName?: string | null;
  /** The table's schema when it is not the connection's default one; the probes must name it. */
  tableSchema?: string | null;
}

export function SummarizeStep({
  columns, aggregateColumns, summarize, groupBy,
  groupByNumericBuckets = {},
  groupByBuckets = {},
  onChange, onLater, connectionId, tableName, tableSchema,
}: SummarizeStepProps) {
  // Columns keyed by name — avoid repeated finds.
  const colByName = Object.fromEntries(columns.map((c) => [c.columnName, c]));
  const aggFields = aggregateColumns ?? columns;

  // Probe caches — filled on demand / lazily on group-by add. Keyed per-column
  // so each column is probed at most once per query edit session (the probe
  // helpers themselves add a 5-min TTL cache on top).
  const [numRangeByCol, setNumRangeByCol] = useState<Record<string, { min: number; max: number } | null>>({});
  const [dateRangeByCol, setDateRangeByCol] = useState<Record<string, { min: string; max: string } | null>>({});
  const [probingCol, setProbingCol] = useState<string | null>(null);

  const isNumericGroupByColumn = (colName: string): boolean => {
    const c = colByName[colName];
    return !!c && getFieldKind(c) === "measure";
  };
  const isTemporalGroupByColumn = (colName: string): boolean => {
    const c = colByName[colName];
    return !!c && isTemporal(c);
  };

  const addAgg = () => {
    onChange(
      [...summarize, { aggregation: "COUNT", field: columns[0]?.columnName || "" }],
      groupBy,
      groupByNumericBuckets,
      groupByBuckets,
    );
  };

  const updateAgg = (i: number, patch: Partial<AggItem>) => {
    const updated = summarize.map((a, idx) => (idx === i ? { ...a, ...patch } : a));
    onChange(updated, groupBy, groupByNumericBuckets, groupByBuckets);
  };

  /** True while the query is one series over time: grouped by exactly one
   *  column, and that column bucketed by day, week, month, quarter or year.
   *  That is the only shape a running total has an order to accumulate in, and
   *  it is the same rule `runsAsRunningTotal` applies to the SQL. */
  const groupsByOneTimeBucket = groupBy.length === 1 && Boolean(groupByBuckets[groupBy[0]]);

  /** Whether this connection's database has a median (#33): offered only where it does. */
  const medianOffered = hasMedian(dialectFor(getConnectionType(connectionId ?? null)));

  /** A fresh condition on `column`: its first operator, an empty value - which the SQL leaves out
   *  until it is typed, the way an empty filter value box is. */
  const whereOn = (column: string): AggregateWhere => ({
    column,
    operator: getOperatorsForColumn(colByName[column])[0]?.value ?? "equals",
    value: "",
  });

  const removeAgg = (i: number) => {
    onChange(summarize.filter((_, idx) => idx !== i), groupBy, groupByNumericBuckets, groupByBuckets);
  };

  // Add a column to group-by. When the column is temporal, auto-populate a
  // bucket using `guessTimeBucket` against the probed date range — silent
  // and background (no loading spinner) so the user isn't blocked while the
  // min/max query runs.
  const addToGroupBy = async (col: string) => {
    const next = [...groupBy, col];
    const nextBuckets = { ...groupByBuckets };

    const c = colByName[col];
    if (c && isTemporal(c) && !nextBuckets[col]) {
      // Optimistic: set "month" immediately so the user sees *some* bucket,
      // then refine from the probe.
      nextBuckets[col] = "month";
    }

    // Commit the toggle first so the user isn't waiting on the probe.
    onChange(summarize, next, groupByNumericBuckets, nextBuckets);

    if (c && isTemporal(c) && connectionId && tableName) {
      const existing = dateRangeByCol[col];
      let range = existing;
      if (!range) {
        try {
          range = await probeDateRange(connectionId, asTableRef(tableName as string, tableSchema), col);
        } catch { range = null; }
        setDateRangeByCol((prev) => ({ ...prev, [col]: range ?? null }));
      }
      if (range) {
        const bucket = guessTimeBucket(range.min, range.max);
        // Still the month it started with, so nobody chose anything else meanwhile.
        if (bucket !== "month") {
          onLater((now) => (now.groupBy.includes(col) && now.groupByBuckets?.[col] === "month"
            ? { groupByBuckets: { ...now.groupByBuckets, [col]: bucket } } : null), true);
        }
      }
    }
  };

  const removeFromGroupBy = (col: string) => {
    const next = groupBy.filter((g) => g !== col);
    // Drop bucket entries when the column leaves group-by.
    onChange(summarize, next, without(groupByNumericBuckets, col), without(groupByBuckets, col));
  };

  const toggleGroupBy = (col: string) => {
    if (groupBy.includes(col)) removeFromGroupBy(col);
    else void addToGroupBy(col);
  };

  const setNumericBucket = async (col: string, numBins: number | null) => {
    // "Don't bin" → drop from the map entirely so the SQL builder emits the raw column.
    if (numBins == null) {
      onChange(summarize, groupBy, without(groupByNumericBuckets, col), groupByBuckets);
      return;
    }
    // Ensure we have a min/max range for this column. Probe on demand.
    let range = numRangeByCol[col];
    if (!range && connectionId && tableName) {
      setProbingCol(col);
      try {
        range = await probeNumericRange(connectionId, asTableRef(tableName as string, tableSchema), col);
      } finally {
        setProbingCol(null);
      }
      setNumRangeByCol((prev) => ({ ...prev, [col]: range ?? null }));
    }
    const width = range
      ? nicerBinWidth(range.min, range.max, numBins)
      : 1;  // fallback when probe unavailable
    onLater((now) => (now.groupBy.includes(col)
      ? { groupByNumericBuckets: { ...now.groupByNumericBuckets, [col]: { width, numBins } } } : null), false);
  };

  const setTemporalBucket = async (col: string, choice: TemporalBucketChoice) => {
    // "Raw timestamp" → drop the entry so SQL builder emits the raw column.
    if (choice === "none") {
      onChange(summarize, groupBy, groupByNumericBuckets, without(groupByBuckets, col));
      return;
    }
    // Explicit bucket — use as-is.
    if (choice !== "auto") {
      onChange(summarize, groupBy, groupByNumericBuckets, { ...groupByBuckets, [col]: choice });
      return;
    }
    // "Auto" → probe (if needed) and use guessTimeBucket.
    let range = dateRangeByCol[col];
    if (!range && connectionId && tableName) {
      setProbingCol(col);
      try {
        range = await probeDateRange(connectionId, asTableRef(tableName as string, tableSchema), col);
      } finally {
        setProbingCol(null);
      }
      setDateRangeByCol((prev) => ({ ...prev, [col]: range ?? null }));
    }
    const bucket = range ? guessTimeBucket(range.min, range.max) : "month";
    onLater((now) => (now.groupBy.includes(col) ? { groupByBuckets: { ...now.groupByBuckets, [col]: bucket } } : null), false);
  };

  // Pre-load ranges for numeric + temporal group-by columns that don't have a
  // cached range yet. Runs quietly in the background so the picker dropdowns
  // are responsive when the user interacts with them.
  useEffect(() => {
    if (!connectionId || !tableName) return;
    let cancelled = false;
    (async () => {
      for (const col of groupBy) {
        if (isNumericGroupByColumn(col) && !(col in numRangeByCol)) {
          const range = await probeNumericRange(connectionId, asTableRef(tableName as string, tableSchema), col).catch(() => null);
          if (cancelled) return;
          setNumRangeByCol((prev) => ({ ...prev, [col]: range ?? null }));
        }
        if (isTemporalGroupByColumn(col) && !(col in dateRangeByCol)) {
          const range = await probeDateRange(connectionId, asTableRef(tableName as string, tableSchema), col).catch(() => null);
          if (cancelled) return;
          setDateRangeByCol((prev) => ({ ...prev, [col]: range ?? null }));
        }
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectionId, tableName, tableSchema, groupBy.join("\u0000")]);

  const selectedGroupBy = groupBy.map((col) => ({ col, schema: colByName[col] }));
  const unselectedColumns = aggFields.filter((c) => !groupBy.includes(c.columnName));

  return (
    <div className="space-y-1.5">
      {/* Aggregations */}
      <div className="flex items-center gap-2">
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-4 h-4 text-blue-500 shrink-0"><path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 0 1 3 19.875v-6.75ZM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V8.625ZM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V4.125Z" /></svg>
        <span className="text-xs text-base-content/60">Summarize</span>
        <button id="btnAddAggregation" onClick={addAgg} className="p-0.5 rounded hover:bg-base-200 text-base-content/60 hover:text-base-content">
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-3.5 h-3.5"><path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" /></svg>
        </button>
      </div>

      {summarize.map((a, i) => (
        <div key={i} className="flex items-center gap-1.5 ml-6 flex-wrap">
          <select
            id={`selectAggFunc-${i}`}
            value={a.aggregation}
            onChange={(e) => updateAgg(i, {
              aggregation: e.target.value,
              // "Count of rows" means something for COUNT only; any other function needs a column.
              ...(e.target.value.toUpperCase() !== "COUNT" && a.field === "*"
                ? { field: columns[0]?.columnName || "" } : {}),
            })}
            className="text-xs bg-base-100 border border-base-300 rounded px-1.5 py-1 text-base-content w-28"
          >
            {AGGREGATIONS.filter((agg) => agg.value !== "MEDIAN" || medianOffered || a.aggregation === "MEDIAN").map((agg) => (
              <option key={agg.value} value={agg.value}>{agg.label}</option>
            ))}
          </select>
          <span className="text-xs text-base-content/60">of</span>
          <select
            id={`selectAggField-${i}`}
            value={a.field}
            onChange={(e) => updateAgg(i, { field: e.target.value })}
            className="text-xs bg-base-100 border border-base-300 rounded px-1.5 py-1 text-base-content min-w-0 flex-1"
          >
            {/* COUNT can count the rows themselves, with no column: the SQL's COUNT(*), whose
                column is named `count`. Counting a column would skip its NULLs. */}
            {a.aggregation.toUpperCase() === "COUNT" && (
              <option value="*">Count of rows</option>
            )}
            {aggFields.map((c) => (
              <option key={c.columnName} value={c.columnName}>{c.columnName}</option>
            ))}
          </select>
          {/* "Count where" / "Sum where" (#9): this aggregate counts or sums only the rows
              that pass a condition of its own - a filter row with the Filter step's
              operators, which leaves the other aggregates of the query alone. */}
          {a.where ? (
            <>
              <span className="text-xs text-base-content/60">{WHERE_LABEL}</span>
              <select
                id={`selectAggWhereCol-${i}`}
                value={a.where.column}
                onChange={(e) => updateAgg(i, { where: whereOn(e.target.value) })}
                className="text-xs bg-base-100 border border-base-300 rounded px-1.5 py-1 text-base-content min-w-0"
              >
                {columns.map((c) => (
                  <option key={c.columnName} value={c.columnName}>{c.columnName}</option>
                ))}
              </select>
              <select
                id={`selectAggWhereOp-${i}`}
                value={a.where.operator}
                onChange={(e) => updateAgg(i, { where: { ...a.where!, operator: e.target.value } })}
                className="text-xs bg-base-100 border border-base-300 rounded px-1.5 py-1 text-base-content"
              >
                {getOperatorsForColumn(colByName[a.where.column]).map((op) => (
                  <option key={op.value} value={op.value}>{op.label}</option>
                ))}
              </select>
              {!NO_VALUE_OPS.includes(a.where.operator) && (
                <input
                  id={`inputAggWhereValue-${i}`}
                  type="text"
                  value={a.where.value}
                  placeholder="value"
                  onChange={(e) => updateAgg(i, { where: { ...a.where!, value: e.target.value } })}
                  className="w-24 text-xs bg-base-100 border border-base-300 rounded px-1.5 py-1 text-base-content"
                />
              )}
              {a.where.operator === "between" && (
                <input
                  id={`inputAggWhereValueTo-${i}`}
                  type="text"
                  value={a.where.valueTo ?? ""}
                  placeholder="to"
                  onChange={(e) => updateAgg(i, { where: { ...a.where!, valueTo: e.target.value } })}
                  className="w-24 text-xs bg-base-100 border border-base-300 rounded px-1.5 py-1 text-base-content"
                />
              )}
              <button
                id={`btnRemoveAggWhere-${i}`}
                onClick={() => updateAgg(i, { where: undefined })}
                title="Count or sum every row again"
                className="p-0.5 rounded hover:bg-base-200 text-base-content/60 hover:text-base-content"
              >
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-3 h-3"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" /></svg>
              </button>
            </>
          ) : (
            <button
              id={`btnAggWhere-${i}`}
              onClick={() => updateAgg(i, { where: whereOn(columns[0]?.columnName || "") })}
              title="Count or sum only the rows that pass a condition"
              className="text-xs text-base-content/60 hover:text-base-content underline"
            >
              + {WHERE_LABEL}
            </button>
          )}
          {/* The condition on this aggregate: "of more than 150 deals". The
              value box appears only once a comparison is picked, and both are
              needed before the query says anything different (F2). */}
          <select
            id={`selectHavingOp-${i}`}
            value={a.having?.operator ?? ""}
            onChange={(e) => updateAgg(i, {
              having: e.target.value
                ? { operator: e.target.value, value: a.having?.value ?? "" }
                : undefined,
            })}
            className="text-xs bg-base-100 border border-base-300 rounded px-1.5 py-1 text-base-content w-20"
          >
            <option value="">any</option>
            {HAVING_OPS.map((op) => (
              <option key={op.value} value={op.value}>{op.label}</option>
            ))}
          </select>
          {a.having && (
            <input
              id={`inputHavingValue-${i}`}
              type="number"
              step="any"
              value={a.having.value}
              placeholder="0"
              onChange={(e) => updateAgg(i, { having: { operator: a.having!.operator, value: e.target.value } })}
              className="w-20 text-xs bg-base-100 border border-base-300 rounded px-1.5 py-1 text-base-content"
            />
          )}
          {/* "% of total": the same aggregate, read as a share (F9). The
              column it writes is `<alias>_pct`, so a chart or a grid can show
              both the number and the share side by side. */}
          <label className="flex items-center gap-1 text-xs text-base-content/60 whitespace-nowrap">
            <input
              id={`checkShare-${i}`}
              type="checkbox"
              checked={a.share ?? false}
              onChange={(e) => updateAgg(i, e.target.checked ? { share: true, quickCalc: undefined } : { share: undefined })}
              className="checkbox checkbox-xs"
            />
            {SHARE_LABEL}
          </label>
          {/* "Running total": the same aggregate, accumulated over the time
              bucket (F10). Offered only while the query is one series over
              time and the aggregate is one that adds up - the same rule the
              SQL follows, so what the step offers is what the query can
              answer. The column it writes is `<alias>_running`. */}
          {groupsByOneTimeBucket && RUNNING_TOTAL_AGGREGATIONS.includes(a.aggregation) && (
            <label className="flex items-center gap-1 text-xs text-base-content/60 whitespace-nowrap">
              <input
                id={`checkRunningTotal-${i}`}
                type="checkbox"
                checked={a.runningTotal ?? false}
                onChange={(e) => updateAgg(i, e.target.checked ? { runningTotal: true, quickCalc: undefined } : { runningTotal: undefined })}
                className="checkbox checkbox-xs"
              />
              {RUNNING_TOTAL_LABEL}
            </label>
          )}
          {/* "Moving average" (#33): the same aggregate averaged over this bucket and the two before
              it, under the running total's rule (one series over time). One reading at a time: it
              clears the share, the running total and a quick calc. The column is `<alias>_moving`. */}
          {groupsByOneTimeBucket && QUICK_CALC_AGGREGATIONS.includes(a.aggregation) && (
            <label className="flex items-center gap-1 text-xs text-base-content/60 whitespace-nowrap">
              <input
                id={`checkMovingAverage-${i}`}
                type="checkbox"
                checked={a.quickCalc === "moving"}
                onChange={(e) => updateAgg(i, e.target.checked
                  ? { quickCalc: "moving", share: undefined, runningTotal: undefined }
                  : { quickCalc: undefined })}
                className="checkbox checkbox-xs"
              />
              {MOVING_AVERAGE_LABEL}
            </label>
          )}
          {/* Quick calcs (#11): the same aggregate read as its change from the bucket before (a
              series over one time bucket only, as a running total) or as its rank among the
              groups. One reading at a time: picking one clears the share and the running total.
              The column it writes is `<alias>_change` / `<alias>_rank`. */}
          {groupBy.length > 0 && QUICK_CALC_AGGREGATIONS.includes(a.aggregation) && (
            <select
              id={`selectQuickCalc-${i}`}
              value={a.quickCalc === "moving" ? "" : (a.quickCalc ?? "")}
              title="Read this aggregate as its change from the bucket before, or as its rank"
              onChange={(e) => updateAgg(i, e.target.value
                ? { quickCalc: e.target.value as QuickCalc, share: undefined, runningTotal: undefined }
                : { quickCalc: undefined })}
              className="text-xs bg-base-100 border border-base-300 rounded px-1 py-1 text-base-content/80"
            >
              <option value="">as is</option>
              {QUICK_CALCS.filter((c) => c.value !== "change" || groupsByOneTimeBucket).map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          )}

          <button id={`btnRemoveAgg-${i}`} onClick={() => removeAgg(i)} className="p-0.5 rounded hover:bg-error/10 text-base-content/60 hover:text-error">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-3 h-3"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" /></svg>
          </button>
        </div>
      ))}

      {/* Group By — always offered: with an aggregate it is a GROUP BY, with none it is the
          distinct combinations of the grouped columns (SELECT DISTINCT), which the SQL builder writes. */}
      {(
        <div className="ml-6 space-y-1">
          <span className="text-xs text-base-content/60">Group by:</span>

          {/* Selected group-by rows. Each row = col name + (bucket picker for numerics) + × */}
          {selectedGroupBy.length > 0 && (
            <div className="space-y-1">
              {selectedGroupBy.map(({ col, schema }) => {
                const isNumeric = schema ? getFieldKind(schema) === "measure" : false;
                const isDateCol = schema ? isTemporal(schema) : false;
                const currentNumBucket = groupByNumericBuckets[col];
                const currentNumBins = currentNumBucket?.numBins ?? null;
                const numRange = numRangeByCol[col];
                const currentTimeBucket = groupByBuckets[col];
                const dateRange = dateRangeByCol[col];
                const isProbing = probingCol === col;
                return (
                  <div key={col} className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`text-[11px] px-2 py-0.5 rounded-full border bg-primary/10 border-primary/30 text-primary`}
                    >
                      {col}
                    </span>
                    {isNumeric && (
                      <>
                        <span className="text-[10px] text-base-content/60">bin:</span>
                        <select
                          id={`selectNumericBin-${col}`}
                          value={currentNumBins == null ? "none" : String(currentNumBins)}
                          onChange={(e) => {
                            const v = e.target.value;
                            setNumericBucket(col, v === "none" ? null : Number(v));
                          }}
                          disabled={isProbing}
                          className="text-[11px] bg-base-100 border border-base-300 rounded px-1.5 py-0.5 text-base-content"
                          title={numRange
                            ? `Column range: ${numRange.min} – ${numRange.max}${currentNumBucket ? ` (width ${currentNumBucket.width})` : ""}`
                            : "Range not yet probed"}
                        >
                          {NUMERIC_BIN_OPTIONS.map((opt) => (
                            <option
                              key={opt.label}
                              value={opt.numBins == null ? "none" : String(opt.numBins)}
                            >
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </>
                    )}
                    {isDateCol && (
                      <>
                        <span className="text-[10px] text-base-content/60">bucket:</span>
                        <select
                          id={`selectTimeBucket-${col}`}
                          value={currentTimeBucket ?? "none"}
                          onChange={(e) => setTemporalBucket(col, e.target.value as TemporalBucketChoice)}
                          disabled={isProbing}
                          className="text-[11px] bg-base-100 border border-base-300 rounded px-1.5 py-0.5 text-base-content"
                          title={dateRange
                            ? `Column range: ${dateRange.min} – ${dateRange.max}${currentTimeBucket ? ` (using ${currentTimeBucket})` : ""}`
                            : "Range not yet probed — pick a bucket to override"}
                        >
                          <optgroup label="Auto">
                            {TEMPORAL_BUCKET_OPTIONS.filter((o) => o.group === "auto").map((o) => (
                              <option key={o.label} value={o.value}>{o.label}</option>
                            ))}
                          </optgroup>
                          <optgroup label="Truncation (timeline)">
                            {TEMPORAL_BUCKET_OPTIONS.filter((o) => o.group === "truncation").map((o) => (
                              <option key={o.label} value={o.value}>{o.label}</option>
                            ))}
                          </optgroup>
                          <optgroup label="Extraction (discrete)">
                            {TEMPORAL_BUCKET_OPTIONS.filter((o) => o.group === "extraction").map((o) => (
                              <option key={o.label} value={o.value}>{o.label}</option>
                            ))}
                          </optgroup>
                        </select>
                      </>
                    )}
                    {isProbing && <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-3 h-3 animate-spin text-base-content/60"><path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99" /></svg>}
                    <button
                      id={`btnRemoveGroupBy-${col}`}
                      onClick={() => toggleGroupBy(col)}
                      className="p-0.5 rounded hover:bg-error/10 text-base-content/60 hover:text-error"
                      aria-label={`Remove ${col} from group-by`}
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-3 h-3"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" /></svg>
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Unselected-column pills — click to add */}
          {unselectedColumns.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-1">
              {unselectedColumns.map((c) => (
                <button
                  key={c.columnName}
                  id={`btnGroupBy-${c.columnName}`}
                  onClick={() => toggleGroupBy(c.columnName)}
                  className="text-[11px] px-2 py-0.5 rounded-full border border-base-300 text-base-content/60 hover:border-foreground/30"
                >
                  {c.columnName}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** A copy of the map without the column's entry. */
function without<V>(map: Record<string, V>, col: string): Record<string, V> {
  const rest = { ...map };
  delete rest[col];
  return rest;
}
