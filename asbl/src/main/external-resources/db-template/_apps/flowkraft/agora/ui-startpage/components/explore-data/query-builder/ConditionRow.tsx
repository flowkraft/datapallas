"use client";

// One condition: a column, how it is compared, and with what. The value is picked from the column's own values where there are few of
// them, a day from the calendar, a number is checked as it is typed. Instead of a value a condition can take a filter of the dashboard or
// another column: the small button beside the value offers them, where there are any.
import { useContext, useState, type ReactNode } from "react";
import type { ColumnSchema } from "@/lib/explore-data/types";
import { isParamRef, paramRefOf } from "@/lib/explore-data/sql-builder";
import type { Bindings } from "@/lib/explore-data/use-bindings";
import { asList, COLUMN_COMPARISON_OPS, listedValues, NO_VALUE_OPS, PARAM_BINDABLE_OPS, RELATIVE_DATE_N_OPS } from "@/lib/explore-data/filter-operators";
import { changed, comparableWith, kindOf, operatorsFor, takingFilter, thatFit, type Bindable, type Filter } from "@/lib/explore-data/question-steps";
import { IconXMark } from "@/components/shared/Icons";
import { ColumnBox, ColumnPicker, nameOf } from "./ColumnPicker";
import { LinkingContext } from "./linking";
import { FIELD, List, Row, TypedValue, type Option } from "./step-parts";

export type Condition = Pick<Filter, "column" | "operator" | "value" | "valueTo" | "valueColumn">;

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const YES_NO: Option[] = [{ value: "true", label: "yes" }, { value: "false", label: "no" }];
const UNITS: Record<string, string> = { last_n_days: "days", last_n_weeks: "weeks", last_n_months: "months" };

export function ConditionRow<C extends Condition>({ ids, condition, columns, values, bindings, comparesColumns, remove, below, onChange, onRemove }: {
  ids: { column: string; operator: string; value: string; valueTo: string; remove: string };
  condition: C;
  columns: ColumnSchema[];
  /** The values of its column, to pick from: null when there are too many, nothing while they are read. */
  values: string[] | null | undefined;
  bindings?: Bindings;
  comparesColumns?: boolean;
  /** What the cross does, in words. */
  remove: string;
  below?: ReactNode;
  onChange: (condition: C) => void;
  /** Without it the condition stays. */
  onRemove?: () => void;
}) {
  const { column, operator, value } = condition;
  // One that was just picked from a linked table is not among them yet.
  const change = (patch: Partial<Condition>, picked?: ColumnSchema) => onChange(changed(condition, patch as Partial<C>, picked ? [...columns, picked] : columns));
  const kind = kindOf(columns.find((c) => c.columnName === column));
  const isCompared = comparesColumns && COLUMN_COMPARISON_OPS.has(operator);
  const others = isCompared ? comparableWith(column, columns) : [];
  const bound = bindings && PARAM_BINDABLE_OPS.has(operator) ? { filters: thatFit(bindings.filters, kind), server: thatFit(bindings.server, kind) } : undefined;

  const boxFor = (part: "value" | "valueTo", label: string) => {
    const id = ids[part], now = condition[part] ?? "";
    return (
      <Against id={id} column={part === "value" ? columnNamed(columns, condition.valueColumn) : undefined} others={part === "value" ? others : []}
        linked={part === "value" && isCompared ? (c) => c.columnName !== column && kindOf(c) === kind : null} bindings={bound} value={now}
        onColumn={(c) => change({ valueColumn: c, value: c ? "" : value })} onFree={() => change({ [part]: "" })} onFilter={(f) => onChange(takingFilter(condition, part, f, columns))}>
        <ValueBox id={id} label={label} kind={kind} operator={operator} value={now} values={values} onChange={(v) => change({ [part]: v })} />
      </Against>
    );
  };

  return (
    <Row removeId={ids.remove} remove={remove} onRemove={onRemove} below={(
      <>
        {!NO_VALUE_OPS.includes(operator) && (
          <div className="flex items-start gap-1">
            {boxFor("value", operator === "between" ? "from" : "value")}
            {operator === "between" && <><span className="shrink-0 self-center text-[11px] text-base-content/60">to</span>{boxFor("valueTo", "to")}</>}
          </div>
        )}
        {below}
      </>
    )}>
      <ColumnBox id={ids.column} label="Column" value={column} columns={columns} own={columns} onPick={(c) => change({ column: c.columnName }, c)} />
      <List id={ids.operator} label="How it is compared" value={operator} options={operatorsFor(columns.find((c) => c.columnName === column))}
        onChange={(o) => change({ operator: o })} className="max-w-[45%]" />
    </Row>
  );
}

/** The column of this name, also one the table does not have any more. */
const columnNamed = (columns: ColumnSchema[], name: string | undefined): ColumnSchema | undefined =>
  (name ? columns.find((c) => c.columnName === name) ?? { columnName: name, typeName: "", isNullable: true } : undefined);

/** The value, or what stands instead of it, and the button that changes the one for the other. */
export function Against({ id, value, column, others = [], linked = null, bindings, onFilter, onFree, onColumn, children }: {
  id: string; value: string; column?: ColumnSchema; others?: ColumnSchema[];
  /** Which columns of linked tables it can be compared with. */
  linked?: ((column: ColumnSchema) => boolean) | null;
  bindings: Bindings | undefined;
  onFilter: (filter: Bindable) => void; onFree: () => void; onColumn?: (column: string | undefined) => void; children: ReactNode;
}) {
  const hasLinked = (useContext(LinkingContext)?.near.length ?? 0) > 0 && linked !== null;
  const offers = [...(bindings?.filters ?? []), ...(bindings?.server ?? [])];
  const isBound = isParamRef(value);
  const name = isBound ? offers.find((o) => paramRefOf(o.value) === value)?.label ?? value : column && nameOf(column);
  return (
    <span className="flex min-w-0 flex-1 items-start gap-1">
      {name === undefined ? children : (
        <span title={isBound ? `The value of ${value}` : `The value of the column ${name}`}
          className="flex min-w-0 flex-1 items-center gap-1 rounded-md border border-primary/20 bg-primary/10 px-1.5 py-1 text-xs text-primary">
          <span id={`${id}-against`} className="min-w-0 flex-1 truncate">{name}</span>
          <button id={`${id}-free`} type="button" title="Type a value instead" aria-label="Type a value instead" onClick={() => (isBound ? onFree() : onColumn?.(undefined))}
            className="shrink-0 rounded text-primary/60 hover:text-primary focus-visible:outline-2 focus-visible:outline-primary/60">
            <IconXMark className="h-3 w-3" />
          </button>
        </span>
      )}
      {name === undefined && (offers.length > 0 || others.length > 0 || hasLinked) && (
        <ColumnPicker ask={offers.length > 0 ? "Search filters and columns" : "Search columns"} own={others} linked={linked}
          before={[{ id: "filter", heading: "A filter of this dashboard", options: bindings?.filters ?? [] }]}
          after={[{ id: "server", heading: "Set by the server for whoever looks", options: bindings?.server ?? [] }]}
          onPick={(c) => onColumn?.(c.columnName)} onInstead={(picked) => onFilter(offers.find((o) => o.value === picked)!)}>
          <button id={`${id}-with`} type="button" title="Take the value from a filter or a column" aria-label="Take the value from a filter or a column"
            className="shrink-0 rounded p-1 text-base-content/50 hover:bg-base-200 hover:text-base-content focus-visible:outline-2 focus-visible:outline-primary/60">
            {/* Heroicon: link */}
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" aria-hidden="true" className="h-3.5 w-3.5"><path strokeLinecap="round" strokeLinejoin="round" d="M13.19 8.688a4.5 4.5 0 0 1 1.242 7.244l-4.5 4.5a4.5 4.5 0 0 1-6.364-6.364l1.757-1.757m13.35-.622 1.757-1.757a4.5 4.5 0 0 0-6.364-6.364l-4.5 4.5a4.5 4.5 0 0 0 1.242 7.244" /></svg>
          </button>
        </ColumnPicker>
      )}
    </span>
  );
}

function ValueBox({ id, label, kind, operator, value, values, onChange }: {
  id: string; label: string; kind: ReturnType<typeof kindOf>; operator: string; value: string; values: string[] | null | undefined; onChange: (value: string) => void;
}) {
  // The values came while a person was typing: the box stays a box until they are done.
  const [isTyping, setTyping] = useState(false);
  if (kind === "boolean") return <List id={id} label={label} value={value} options={YES_NO} onChange={onChange} />;
  if (RELATIVE_DATE_N_OPS.includes(operator)) {
    return <TypedValue id={id} label={label} value={value} type="number" rules={{ whole: true, atLeast: 1 }} unit={UNITS[operator]} placeholder="30" onChange={onChange} />;
  }
  const isList = operator === "in" || operator === "not_in";
  if (kind === "text" && values && !isTyping) {
    if (isList) return <Checklist id={id} value={value} values={values} onChange={onChange} />;
    if (operator === "equals" || operator === "not_equals") {
      const others = value && !values.includes(value) ? [{ value, label: `${value} (not in the data)` }] : [];
      return <List id={id} label={label} value={value} options={[...others, ...values.map((v) => ({ value: v, label: v }))]} onChange={onChange} />;
    }
  }
  const type = kind === "date" && (value === "" || ISO_DAY.test(value)) ? "date" : kind === "number" && !isList ? "number" : "text";
  return (
    <span className="min-w-0 flex-1" onFocus={() => setTyping(true)} onBlur={() => setTyping(false)}>
      <TypedValue id={id} label={label} value={value} type={type} placeholder={isList ? "one, another" : label} onChange={onChange} />
    </span>
  );
}

/** The values to tick. Those that are ticked and not in the data any more stay in the list, or nobody could take them out. */
function Checklist({ id, value, values, onChange }: { id: string; value: string; values: string[]; onChange: (value: string) => void }) {
  const picked = listedValues(value);
  const all = [...picked.filter((v) => !values.includes(v)), ...values];
  return (
    <span id={id} role="group" aria-label="Values" className={`${FIELD} block max-h-36 flex-1 overflow-y-auto`}>
      {all.map((v) => (
        <label key={v} className="flex cursor-pointer items-center gap-1.5 py-0.5">
          <input id={`${id}-${v}`} type="checkbox" checked={picked.includes(v)} className="checkbox checkbox-xs"
            onChange={(e) => onChange(asList(e.target.checked ? all.filter((one) => one === v || picked.includes(one)) : picked.filter((one) => one !== v)))} />
          <span className={`truncate ${values.includes(v) ? "" : "text-base-content/50 line-through"}`} title={v}>{v}</span>
        </label>
      ))}
    </span>
  );
}
