"use client";

import { useContext } from "react";
import type { ColumnSchema, TableSchema } from "@/lib/explore-data/types";
import type { TimeBucket, VisualQuery, WidgetType } from "@/lib/stores/canvas-store";
import { getConnectionType } from "@/lib/rb-api";
import { datesToSplit, groupColumns, hasEnoughGroups, isMeasure, partOf, withoutGroup, withoutParts, withPart, withSecondPart } from "@/lib/explore-data/question-steps";
import { isTemporal } from "@/lib/explore-data/smart-defaults";
import { ColumnPicker, nameOf } from "./ColumnPicker";
import { LinkingContext, namesOfLinked } from "./linking";
import { KeepApart, ShowName } from "./ShowName";
import { FIELD, LINK, List, NotDrawn, Row, Step, TypedValue, type Option } from "./step-parts";

const LINE: Option[] = [
  { value: "day", label: "by day" }, { value: "week", label: "by week" }, { value: "month", label: "by month" }, { value: "quarter", label: "by quarter" },
  { value: "year", label: "by year" }, { value: "", label: "as it is" },
];
const PARTS: Option[] = [
  { value: "day-of-week", label: "by day of the week" }, { value: "month-of-year", label: "by month of the year" },
  { value: "quarter-of-year", label: "by quarter of the year" }, { value: "hour-of-day", label: "by hour of the day" },
];

interface GroupByStepProps {
  connectionId: string | null;
  type: WidgetType;
  table: TableSchema;
  /** The columns of the table and the calculated ones. */
  columns: ColumnSchema[];
  query: VisualQuery;
  onChange: (change: Partial<VisualQuery>) => void;
  /** One more column (`use-group-click.ts`). */
  onAdd: (column: ColumnSchema) => void;
  /** The date whose range the data is asked for. */
  asked?: string;
  /** The groups that the widget does not draw. */
  notDrawn: readonly string[];
}

export function GroupByStep({ connectionId, type, table, columns, query, onChange, onAdd, asked, notDrawn }: GroupByStepProps) {
  const linking = useContext(LinkingContext), linkedTables = namesOfLinked(linking);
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

  const add = (column: ColumnSchema) => (isAgain(column) ? onChange(withSecondPart(query, column, table.columns)) : onAdd(column));

  /** The column behind a second part, by the name of that part. */
  const dateOf = (name: string) => { const one = query.computed?.find((c) => c.name === name); return one ? partOf(query, one) : null; };
  const remove = (name: string) => onChange(withoutGroup(query, name));

  /** The name of what an id means, in its place; the order goes on by it. The id stays behind a name that several rows have: they are not one. */
  const showName = (id: string, name: string, isShared: boolean) => onChange({
    groupBy: groupBy.flatMap((g) => (g !== id ? [g] : isShared ? [name, id] : [name])), sort: query.sort.map((s) => (s.column === id ? { ...s, column: name } : s)),
    ...withoutParts({ groupByBuckets, groupByNumericBuckets }, id),
  });
  const keepApart = (name: string, id: string) => onChange({ groupBy: groupBy.flatMap((g) => (g === name ? [name, id] : [g])) });

  return (
    <Step label="Group by">
      {groupBy.map((name) => {
        const second = dateOf(name), column = own(second ?? name), said = column ? nameOf(column) : second ?? name;
        // Two groups by the same part of one date would be one.
        const sibling = second ?? query.computed?.find((c) => partOf(query, c) === name)?.name;
        const isOffered = (p: Option) => (sibling === undefined || p.value !== groupByBuckets[sibling]) && !(second && p.value === "");
        return (
          <Row key={second ? `${second} again` : name} removeId={`btnRemoveGroupBy-${name}`} remove={`Do not group by ${said}`} onRemove={() => remove(name)}
            below={column && !second && (column.linked ? <><ShowName ids={[column]} there={groupBy} isGrouped onPick={showName} /><KeepApart name={column} there={groupBy} onPick={(id) => keepApart(name, id)} /></>
              : <ShowName ids={[column]} there={groupBy} isGrouped onPick={showName} />)}>
            <span title={said} className={`${FIELD} flex-1 truncate border-transparent bg-transparent`}>{said}</span>
            {column && isTemporal(column) ? (
              <List id={`selectTimeBucket-${name}`} label="Which part of the date" isBusy={asked === name} value={groupByBuckets[name] ?? ""} options={LINE.filter(isOffered)} className="max-w-[60%]"
                others={PARTS.filter((p) => isOffered(p) && (p.value !== "hour-of-day" || !hasNoHour(column)))} othersLabel="One part of the date"
                onChange={(bucket) => onChange(second ? withPart(query, name, bucket as TimeBucket, table.columns)
                  : bucket ? { groupByBuckets: { ...groupByBuckets, [name]: bucket as TimeBucket } } : withoutParts({ groupByBuckets }, name))} />
            ) : column && isMeasure(column, table) ? (
              <>
                <span className="shrink-0 text-[11px] text-base-content/60">in steps of</span>
                <span className="w-16 shrink-0">
                  <TypedValue id={`inputGroupStep-${name}`} label="In steps of" value={groupByNumericBuckets[name] ? String(groupByNumericBuckets[name].width) : ""} type="number"
                    rules={{ above: { value: 0 } }} placeholder="none"
                    onChange={(width) => onChange(width ? { groupByNumericBuckets: { ...groupByNumericBuckets, [name]: { width: Number(width) } } } : withoutParts({ groupByNumericBuckets }, name))} />
                </span>
              </>
            ) : null}
          </Row>
        );
      })}
      <NotDrawn id="groupsNotDrawn" names={notDrawn.map((name) => { const column = own(dateOf(name) ?? name); return column ? nameOf(column) : name; })} />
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
