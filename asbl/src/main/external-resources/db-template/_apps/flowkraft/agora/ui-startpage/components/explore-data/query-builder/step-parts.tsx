"use client";

// What the steps of a question by clicks are made of: a line with the name of the step and a plus, and under it one row for each thing
// that was added. A row has its lists on one line, with the cross that takes it away, and what belongs to them on the next.
import type { ReactNode } from "react";
import { IconXMark } from "@/components/shared/Icons";
import { useTypedBox, type ReadText } from "../config-panels/parts";
import { readNumber, type NumberRules } from "@/lib/explore-data/number-box";

export const FIELD = "min-w-0 text-ellipsis rounded-md border border-base-300 bg-base-100 px-1.5 py-1 text-xs text-base-content placeholder:text-base-content/40 "
  + "focus-visible:outline-2 focus-visible:outline-primary/60";
export const LINK = "rounded text-[11px] text-base-content/60 underline decoration-base-content/30 underline-offset-2 hover:text-base-content "
  + "focus-visible:outline-2 focus-visible:outline-primary/60";
/** A small button that is a sign only. */
export const ICON_BUTTON = "shrink-0 rounded p-1 text-base-content/50 transition-colors focus-visible:outline-2 focus-visible:outline-primary/60";

/* A list of columns: one row of it, how high it gets, and how many rows are drawn at once. A table can have a thousand columns, and nobody reads them. */
export const LIST_ROW = "flex items-center gap-2 py-1 text-xs";
export const LIST_SIZE = "max-h-[min(28rem,calc(var(--radix-popover-content-available-height)-3rem))]";
export const DRAWN = 200;

export function Step({ label, add, addId, onAdd, aside, children }: {
  label: string;
  /** What the plus does, in words. */
  add?: string; addId?: string; onAdd?: () => void;
  /** Another way to do it, at the end of the line. */
  aside?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div role="group" aria-label={label} className="space-y-1.5">
      <div className="flex min-h-6 items-center gap-1 text-xs font-medium text-base-content/70">
        {label}
        {onAdd && (
          <button id={addId} type="button" title={add} aria-label={add} onClick={onAdd} className={`${ICON_BUTTON} hover:bg-base-200 hover:text-base-content`}>
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden="true" className="h-3.5 w-3.5"><path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" /></svg>
          </button>
        )}
        {aside && <span className="ml-auto font-normal">{aside}</span>}
      </div>
      {children}
    </div>
  );
}

export function Row({ children, removeId, remove, onRemove, below }: {
  children: ReactNode; removeId: string; remove: string;
  /** Without it the row stays. */
  onRemove?: () => void;
  below?: ReactNode;
}) {
  return (
    <div className="space-y-1 rounded-md bg-base-200/60 p-1">
      <div className="flex items-center gap-1">
        {children}
        {onRemove && (
          <button id={removeId} type="button" title={remove} aria-label={remove} onClick={onRemove} className={`${ICON_BUTTON} hover:bg-error/10 hover:text-error`}>
            <IconXMark className="h-3 w-3" />
          </button>
        )}
      </div>
      {below}
    </div>
  );
}

/** What was added to the question and stands nowhere in the drawing: whoever put it there would look for it. */
export function NotDrawn({ id, names }: { id: string; names: readonly string[] }) {
  if (names.length === 0) return null;
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return <p id={id} className="text-[11px] text-base-content/60">{list} {names.length > 1 ? "are" : "is"} not drawn here.</p>;
}

export interface Option { value: string; label: string }

export function List({ id, label, value, options, others, othersLabel = "Other columns", isBusy, onChange, className = "flex-1" }: {
  id: string; label: string; value: string; options: readonly Option[]; others?: readonly Option[]; othersLabel?: string;
  /** The data is still asked what fits best here. */
  isBusy?: boolean;
  onChange: (value: string) => void; className?: string;
}) {
  const option = (o: Option) => <option key={o.value} value={o.value}>{o.label}</option>;
  // What is chosen and not on offer any more is still said.
  const isKnown = [...options, ...(others ?? [])].some((o) => o.value === value);
  return (
    <select id={id} aria-label={label} title={label} aria-busy={isBusy || undefined} value={value} onChange={(e) => onChange(e.target.value)} className={`${FIELD} ${className}`}>
      {!isKnown && option({ value, label: value || "Pick one" })}
      {options.map(option)}
      {others && others.length > 0 && <optgroup id={`${id}-others`} label={othersLabel}>{others.map(option)}</optgroup>}
    </select>
  );
}

/** A value typed by hand: a text, a number, or a day from the calendar. */
export function TypedValue({ id, label, value, type = "text", rules, unit, placeholder, isCode, wrong, onChange }: {
  id: string; label: string; value: string; type?: "text" | "number" | "date"; rules?: NumberRules; unit?: string; placeholder?: string; isCode?: boolean;
  /** Why a text cannot be used; it is not, until it can. */
  wrong?: (text: string) => string | undefined;
  onChange: (value: string) => void;
}) {
  const asText: ReadText<string> = (text) => { const why = wrong?.(text); return why ? { is: "wrong", why } : { is: "value", value: text }; };
  const asNumber: ReadText<string> = (text) => {
    const typed = readNumber(text, rules);
    return typed.is === "number" ? { is: "value", value: String(typed.value) } : typed.is === "empty" ? { is: "value", value: "" } : typed;
  };
  const { box, problem } = useTypedBox(value, value, type === "number" ? asNumber : asText, onChange);
  return (
    <span className="min-w-0 flex-1">
      <span className="flex items-center gap-1">
        <input
          id={id} type={type === "date" ? "date" : "text"} inputMode={type === "number" ? "decimal" : undefined} aria-label={label} placeholder={placeholder} {...box}
          aria-invalid={problem !== "" || undefined} spellCheck={isCode ? false : undefined}
          className={`${FIELD} w-full ${isCode ? "font-mono" : ""} ${problem ? "border-error" : ""}`}
        />
        {unit && <span className="shrink-0 text-xs text-base-content/50">{unit}</span>}
      </span>
      {problem && <span role="status" className="block text-[11px] text-error">{problem}</span>}
    </span>
  );
}
