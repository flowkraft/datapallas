"use client";

import { useContext, useState } from "react";
import type { ColumnSchema, TableSchema } from "@/lib/explore-data/types";
import type { TableRef } from "@/lib/explore-data/table-ref";
import type { TimeBucket, VisualQuery, WidgetType } from "@/lib/stores/canvas-store";
import { getConnectionType } from "@/lib/rb-api";
import { datesToSplit, groupColumns, hasEnoughGroups, isMeasure, partOf, stepFor, withPart, withSecondPart } from "@/lib/explore-data/question-steps";
import { guessTimeBucket, isTemporal, probeDateRange, probeNumericRange } from "@/lib/explore-data/smart-defaults";
import { ColumnPicker, nameOf } from "./ColumnPicker";
import { LinkingContext, namesOfLinked } from "./linking";
import { ShowName } from "./ShowName";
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
  const linking = useContext(LinkingContext), linkedTables = namesOfLinked(linking);
  const [asked, setAsked] = useState<string>();
  const { groupBy, groupByBuckets = {}, groupByNumericBuckets = {} } = query;
  const own = (name: string) => table.columns.find((c) => c.columnName === name);
  const free = groupColumns(columns.filter((c) => !groupBy.includes(c.columnName)), table, type, groupBy.length);
  // The hours of a weekday, the months of a year: a date grouped by one part is offered once more, in sight where a second part is what
  // people look for.
  const again = datesToSplit(query, table.columns), isPart = (c: ColumnSchema) => PARTS.some((p) => p.value === groupByBuckets[c.columnName]);
  const isAgain = (c: ColumnSchema) => again.some((one) => one.columnName === c.columnName);
  const first = hasEnoughGroups(type, groupBy.length) ? [] : [...free.first, ...again.filter(isPart)];
  const others = [...free.others, ...again.filter((c) => !first.includes(c))];
  // A date column without a time of the day has no hour. Oracle's DATE has one.
  const hasNoHour = (column: ColumnSchema) => /^date$/i.test(column.typeName) && getConnectionType(connectionId) !== "oracle";

  const add = (column: ColumnSchema) => {
    const name = column.columnName, isRead = own(name) !== undefined || column.linked !== undefined;
    if (isAgain(column)) return onChange(withSecondPart(query, column, table.columns));
    const isDate = isRead && isTemporal(column), place = linking?.placeOf(name) ?? { table: source, column: name };
    onChange({ groupBy: [...groupBy, name], ...(isDate ? { groupByBuckets: { ...groupByBuckets, [name]: "month" } } : {}) });
    if (!connectionId || !isRead) return;
    if (isDate) {
      // By month until the data says how many years or days there are.
      setAsked(name);
      void probeDateRange(connectionId, place.table, place.column).catch(() => null).then((range) => {
        setAsked((now) => (now === name ? undefined : now));
        const bucket = range && guessTimeBucket(range.min, range.max);
        if (bucket && bucket !== "month") {
          onGuess((now) => (now.groupBy.includes(name) && now.groupByBuckets?.[name] === "month" ? { groupByBuckets: { ...now.groupByBuckets, [name]: bucket } } : null));
        }
      });
    } else if (isMeasure(column, table)) {
      // Each price for itself is no group: a number with many values goes by steps.
      void probeNumericRange(connectionId, place.table, place.column).catch(() => null).then((range) => {
        const width = range && stepFor(range);
        if (width) {
          onGuess((now) => (now.groupBy.includes(name) && !now.groupByNumericBuckets?.[name]
            ? { groupByNumericBuckets: { ...now.groupByNumericBuckets, [name]: { width } } } : null));
        }
      });
    }
  };

  /** The column behind a second part, by the name of that part. */
  const dateOf = (name: string) => { const one = query.computed?.find((c) => c.name === name); return one ? partOf(query, one) : null; };
  const remove = (name: string) => onChange({
    groupBy: groupBy.filter((g) => g !== name), ...without({ groupByBuckets, groupByNumericBuckets }, name),
    ...(dateOf(name) ? { computed: query.computed!.filter((c) => c.name !== name) } : {}),
  });

  /** The name of what an id means, in its place; the order goes on by it. */
  const showName = (id: string, name: string) => onChange({
    groupBy: groupBy.map((g) => (g === id ? name : g)), sort: query.sort.map((s) => (s.column === id ? { ...s, column: name } : s)),
    ...without({ groupByBuckets, groupByNumericBuckets }, id),
  });

  return (
    <Step label="Group by">
      {groupBy.map((name) => {
        const second = dateOf(name), column = own(second ?? name), said = column ? nameOf(column) : second ?? name;
        // Two groups by the same part of one date would be one.
        const sibling = second ?? query.computed?.find((c) => partOf(query, c) === name)?.name;
        const isOffered = (p: Option) => (sibling === undefined || p.value !== groupByBuckets[sibling]) && !(second && p.value === "");
        return (
          <Row key={second ? `${second} again` : name} removeId={`btnRemoveGroupBy-${name}`} remove={`Do not group by ${said}`} onRemove={() => remove(name)}
            below={column && !second && <ShowName ids={[column]} there={groupBy} onPick={showName} />}>
            <span title={said} className={`${FIELD} flex-1 truncate border-transparent bg-transparent`}>{said}</span>
            {column && isTemporal(column) ? (
              <List id={`selectTimeBucket-${name}`} label="Which part of the date" isBusy={asked === name} value={groupByBuckets[name] ?? ""} options={LINE.filter(isOffered)} className="max-w-[60%]"
                others={PARTS.filter((p) => isOffered(p) && (p.value !== "hour-of-day" || !hasNoHour(column)))} othersLabel="One part of the date"
                onChange={(bucket) => onChange(second ? withPart(query, name, bucket as TimeBucket, table.columns)
                  : bucket ? { groupByBuckets: { ...groupByBuckets, [name]: bucket as TimeBucket } } : without({ groupByBuckets }, name))} />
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
        {first.map((c) => (
          <button key={c.columnName} id={`btnGroupBy-${c.columnName}`} type="button" title={`Group by ${nameOf(c)}`} onClick={() => add(c)}
            className="max-w-full truncate rounded-full border border-base-300 px-2 py-0.5 text-[11px] text-base-content/70 hover:border-base-content/40 hover:text-base-content focus-visible:outline-2 focus-visible:outline-primary/60">
            {nameOf(c)}
          </button>
        ))}
        {(others.length > 0 || (linking?.near.length ?? 0) > 0) && (
          <ColumnPicker ask="Group by which column?" own={others} beside={first} linked={(c) => !groupBy.includes(c.columnName) || isAgain(c)} onPick={add}>
            <button id="btnMoreGroupBy" type="button" className={`text-left ${LINK}`}>
              {first.length === 0 ? "another column" : others.length > 0 ? `${others.length} more` : "more"}{linkedTables && `, also of ${linkedTables}`}
            </button>
          </ColumnPicker>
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
