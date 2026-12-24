"use client";

// The parts every panel of the Canvas is made of, so the same setting looks and works the same in every widget: its name on
// the left, its control on the right, one line. A switch for on and off, a few buttons for 2 to 4 choices, a list for many,
// a number box that takes only what is allowed, a grid of choices that says why one of them does not fit.
import { useEffect, useId, useRef, useState, type ChangeEvent, type ComponentType, type KeyboardEvent, type ReactNode } from "react";
import { MORE_OPTIONS } from "@/lib/explore-data/widget-contracts/checks";
import { readNumber, type NumberRules } from "@/lib/explore-data/number-box";
import type { ColumnSchema } from "@/lib/explore-data/types";

export const BOX = "w-full text-ellipsis rounded-md border border-base-300 bg-base-100 px-2 py-1 text-xs text-base-content placeholder:text-base-content/40 "
  + "focus-visible:outline-2 focus-visible:outline-primary/60";

/** One setting: its name, its control, and what is wrong with it, if anything. */
export function Setting({ id, label, problem, children }: { id: string; label: ReactNode; problem?: string; children: ReactNode }) {
  return (
    <div>
      <div className="flex min-h-7 items-center gap-2">
        <label htmlFor={id} className="w-24 shrink-0 text-xs text-base-content/70">{label}</label>
        <div className="flex min-w-0 flex-1 items-center gap-1">{children}</div>
      </div>
      <p id={`${id}-problem`} role="status" className="ml-26 whitespace-pre-line break-words text-[11px] text-error">{problem}</p>
    </div>
  );
}

export function TextSetting({ id, label, value, placeholder, onChange }: {
  id: string; label: string; value: string; placeholder?: string; onChange: (value: string) => void;
}) {
  return (
    <Setting id={id} label={label}>
      <input id={id} type="text" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className={BOX} />
    </Setting>
  );
}

export function ListSetting({ id, label, value, options, onChange, children }: {
  id: string; label: string; value: string; options: readonly { value: string; label: string }[]; onChange: (value: string) => void;
  /** Something small after the list, as the button that takes this line away. */
  children?: ReactNode;
}) {
  return (
    <Setting id={id} label={label}>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={BOX}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {children}
    </Setting>
  );
}

/**
 * Which column. Where there is one to choose and it is chosen there is nothing to decide, and nothing is shown. A column the
 * data does not have any more stays in the list, said as such, until another one is picked.
 */
export function ColumnSetting({ id, label, value, columns, others = [], none, onChange, children }: {
  id: string; label: string; value: string | undefined;
  columns: ColumnSchema[];
  /** Columns that can be chosen too and are seldom the right ones: they come after the others, and are no reason to ask. */
  others?: ColumnSchema[];
  /** What no column at all means, for a setting that can do without. */
  none?: string;
  onChange: (column: string | undefined) => void; children?: ReactNode;
}) {
  const all = [...columns, ...others].map((c) => c.columnName);
  const isGone = !!value && !all.includes(value);
  const isOnlyOne = columns.length > 0 ? columns.length === 1 && value === columns[0].columnName : all.length === 1 && value === all[0];
  if (!children && none === undefined && (value ? isOnlyOne : all.length === 0)) return null;
  const option = (name: string) => <option key={name} value={name}>{name}</option>;
  return (
    <Setting id={id} label={label} problem={isGone ? "Not in the data any more" : undefined}>
      <select id={id} value={value ?? ""} onChange={(e) => onChange(e.target.value || undefined)} className={BOX}>
        {none !== undefined ? <option value="">{none}</option> : !value && <option value="">Pick a column</option>}
        {isGone && option(value)}
        {columns.map((c) => option(c.columnName))}
        {columns.length > 0 && others.length > 0
          ? <optgroup label="Other columns">{others.map((c) => option(c.columnName))}</optgroup>
          : others.map((c) => option(c.columnName))}
      </select>
      {children}
    </Setting>
  );
}

/** A set of colors, shown as its colors. Each button is `<id>-<value>`. */
export function SwatchesSetting({ id, label, value, sets, onChange }: {
  id: string; label: string; value: string; sets: readonly { id: string; label: string; colors: readonly string[] }[];
  onChange: (value: string) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex min-h-7 items-center gap-2">
      <span aria-hidden="true" className="w-24 shrink-0 text-xs text-base-content/70">{label}</span>
      <div className="flex min-w-0 flex-1 justify-between gap-1">
        {sets.map((s) => (
          <button
            key={s.id} id={`${id}-${s.id}`} type="button" title={s.label} aria-label={s.label} aria-pressed={value === s.id}
            onClick={() => onChange(s.id)}
            className={`flex overflow-hidden rounded border p-0.5 focus-visible:outline-2 focus-visible:outline-primary/60 ${
              value === s.id ? "border-primary bg-primary/10" : "border-base-300 hover:border-base-content/30"}`}
          >
            {s.colors.slice(0, 4).map((c, i) => <span key={i} style={{ backgroundColor: c }} className="h-4 w-1.5" />)}
          </button>
        ))}
      </div>
    </div>
  );
}

export function SwitchSetting({ id, label, value, onChange }: { id: string; label: string; value: boolean; onChange: (value: boolean) => void }) {
  return (
    <label htmlFor={id} className="flex min-h-7 cursor-pointer items-center justify-between gap-2 text-xs text-base-content/70">
      {label}
      <input id={id} type="checkbox" role="switch" checked={value} onChange={(e) => onChange(e.target.checked)} className="toggle toggle-xs" />
    </label>
  );
}

/** Two to four choices side by side. Each button is `<id>-<value>`. */
export function ButtonsSetting<V extends string>({ id, label, value, options, onChange }: {
  id: string; label: string; value: V; options: readonly { value: V; label: string }[]; onChange: (value: V) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex min-h-7 items-center gap-2">
      <span aria-hidden="true" className="w-24 shrink-0 text-xs text-base-content/70">{label}</span>
      <div className="flex min-w-0 flex-1 rounded-md bg-base-200 p-0.5">
        {options.map((o) => (
          <button
            key={o.value} id={`${id}-${o.value}`} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}
            className={`flex-1 whitespace-nowrap rounded px-1 py-0.5 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-primary/60 ${
              value === o.value ? "bg-base-100 font-medium text-base-content shadow-sm" : "text-base-content/60 hover:text-base-content"}`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Two or three choices as small pictures, inside the line of another setting. Each button is `<id>-<value>`. */
export function IconButtons({ id, label, value, options, onChange }: {
  id: string; label: string; value: string; options: readonly { value: string; label: string; Icon: ComponentType<{ className?: string }> }[]; onChange: (value: string) => void;
}) {
  return (
    <div role="group" aria-label={label} title={label} className="flex shrink-0 rounded-md bg-base-200 p-0.5">
      {options.map(({ value: v, label: name, Icon }) => (
        <button
          key={v} id={`${id}-${v}`} type="button" title={name} aria-label={name} aria-pressed={value === v} onClick={() => onChange(v)}
          className={`rounded p-1 transition-colors focus-visible:outline-2 focus-visible:outline-primary/60 ${
            value === v ? "bg-base-100 text-base-content shadow-sm" : "text-base-content/40 hover:text-base-content"}`}
        >
          <Icon className="h-3.5 w-3.5" />
        </button>
      ))}
    </div>
  );
}

/** What stands in a box: the value it means, nothing to go by yet, or what is wrong with it. */
export type ReadText<V> = (text: string) => { is: "value"; value: V } | { is: "unfinished" } | { is: "wrong"; why: string };

/**
 * A box a person types into. The text stays as it is typed; the widget gets the value once the person pauses, leaves the box or presses
 * Enter, and only if it is allowed; then the box says it as it is used: an address without the code it was pasted in, 1200 for "1,200". What is not allowed stays in the box with what is wrong with it, and is used as soon as it becomes
 * allowed (the other end of the range moved). Escape goes back to the value in use.
 */
export function useTypedBox<V>(value: V, asText: string, read: ReadText<V>, onChange: (value: V) => void) {
  const [text, setText] = useState(asText);
  const [typing, setTyping] = useState(false);
  const typed = read(text);
  const next = typed.is === "value" ? typed.value : value;

  // The value in use changed elsewhere (undo, the code view): the box follows, unless it says the same thing already ("1.0" and 1).
  const used = useRef(value);
  useEffect(() => {
    if (used.current === value) return;
    used.current = value;
    setText((t) => { const now = read(t); return now.is === "value" && now.value === value ? t : asText; });
  }, [value, asText, read]);

  const [isDone, setIsDone] = useState(false);
  useEffect(() => {
    if (!isDone || typed.is !== "value" || typed.value !== value) return;
    setIsDone(false);
    setText(asText);
  }, [isDone, typed, value, asText]);

  const commit = () => {
    setTyping(false);
    if (next === value) return;
    used.current = next;
    onChange(next);
  };
  const latest = useRef(commit);
  useEffect(() => { latest.current = commit; });
  useEffect(() => {
    if (next === value) return;
    const pause = setTimeout(() => latest.current(), 500);
    return () => clearTimeout(pause);
  }, [next, value, text]);

  // A pause in the typing is when a person looks up: only then does the box say what is wrong.
  useEffect(() => {
    if (!typing) return;
    const pause = setTimeout(() => setTyping(false), 900);
    return () => clearTimeout(pause);
  }, [typing, text]);

  return {
    problem: typed.is === "wrong" && !typing ? typed.why : "",
    box: {
      value: text,
      onChange: (e: ChangeEvent<HTMLInputElement>) => { setText(e.target.value); setTyping(true); setIsDone(false); },
      onBlur: () => { commit(); setIsDone(true); },
      onKeyDown: (e: KeyboardEvent) => {
        if (e.key === "Enter") { commit(); setIsDone(true); }
        if (e.key === "Escape") { setText(asText); setTyping(false); }
      },
    },
  };
}

/** A number, or nothing. */
export function NumberSetting({ id, label, value, placeholder = "automatic", unit, rules = {}, onChange }: {
  id: string; label: ReactNode; value: number | undefined; placeholder?: string; unit?: string; rules?: NumberRules;
  onChange: (value: number | undefined) => void;
}) {
  const read: ReadText<number | undefined> = (text) => {
    const typed = readNumber(unit && text.trimEnd().endsWith(unit) ? text.trimEnd().slice(0, -unit.length) : text, rules);
    return typed.is === "number" ? { is: "value", value: typed.value } : typed.is === "empty" ? { is: "value", value: undefined } : typed;
  };
  const { box, problem } = useTypedBox(value, value === undefined ? "" : String(value), read, onChange);
  return (
    <Setting id={id} label={label} problem={problem}>
      <input
        id={id} type="text" inputMode="decimal" placeholder={placeholder} {...box}
        aria-invalid={problem !== "" || undefined} aria-describedby={problem ? `${id}-problem` : undefined}
        className={`${BOX} text-right tabular-nums ${problem ? "border-error" : ""}`}
      />
      {unit && <span className="shrink-0 text-xs text-base-content/50">{unit}</span>}
    </Setting>
  );
}

export interface Choice {
  value: string;
  label: string;
  Icon: ComponentType<{ className?: string }>;
  /** What this choice needs and the data has not: "a date and a number". It is shown, and cannot be picked. */
  needs?: string;
  /** The one that fits the data best. */
  best?: boolean;
}

/** A grid of pictures to choose from. The line under it is always there, so nothing jumps when it speaks: of the choice
 *  that is pointed at, else of the one that is picked and does not fit. */
export function ChoiceGrid({ id, label, value, choices, columns, onPick }: {
  /** The start of each button's id: `<id>-<value>`. */
  id: string; label: string; value: string; choices: Choice[]; columns: 5 | 6; onPick: (value: string) => void;
}) {
  const [asked, setAsked] = useState("");
  const line = useId();
  const at = choices.find((c) => c.value === (asked || value));
  const says = at?.needs ? `${at.label} needs ${at.needs}` : asked && at?.best ? `${at.label} fits this data best` : "";
  return (
    <div role="group" aria-label={label}>
      <div className={`grid gap-0.5 ${columns === 5 ? "grid-cols-5 text-[11px]" : "grid-cols-6 text-[10px]"}`} onMouseLeave={() => setAsked("")}>
        {choices.map(({ value: v, label: name, Icon, needs, best }) => {
          const picked = v === value;
          return (
            <button
              key={v} id={`${id}-${v}`} type="button" aria-pressed={picked} aria-disabled={needs && !picked ? true : undefined}
              aria-describedby={needs || best ? `${line}-${v}` : undefined}
              onMouseEnter={() => setAsked(v)} onFocus={() => setAsked(v)} onBlur={() => setAsked("")}
              onClick={() => { if (!needs) onPick(v); else setAsked(v); }}
              className={`relative flex flex-col items-center gap-0.5 rounded-md border py-1.5 leading-tight transition-colors focus-visible:outline-2 focus-visible:outline-primary/60 ${
                picked ? "border-primary/30 bg-primary/10 text-primary"
                  : needs ? "cursor-not-allowed border-transparent text-base-content/30"
                    : "border-transparent text-base-content/70 hover:bg-base-200 hover:text-base-content"}`}
            >
              {best && <span aria-hidden="true" className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-amber-500" />}
              <Icon className="h-4 w-4" />
              {name}
              {(needs || best) && <span id={`${line}-${v}`} className="sr-only">{needs ? ` needs ${needs}` : " fits this data best"}</span>}
            </button>
          );
        })}
      </div>
      <p aria-hidden="true" className="-mb-2 h-4 truncate px-1 text-[11px] text-base-content/60">{says}</p>
    </div>
  );
}

/** What most people do not need for this widget, closed at first. It says how many of its settings are not as they come. */
export function MoreOptions({ id = MORE_OPTIONS, changed, isOpen, children }: {
  /** Of the settings that are not the ones of the widget; its button is `btn<Id>` then. */
  id?: string; changed: number; /** At first, for what has to be seen. */ isOpen?: boolean; children: ReactNode;
}) {
  const [startsOpen] = useState(isOpen);
  return (
    <details id={id} open={startsOpen} className="group border-t border-base-300/60 pt-1">
      <summary
        id={id === MORE_OPTIONS ? "btnMoreOptions" : `btn${id[0].toUpperCase()}${id.slice(1)}`}
        className="flex cursor-pointer select-none list-none items-center gap-1.5 rounded py-1.5 text-xs font-medium text-base-content/70 hover:text-base-content focus-visible:outline-2 focus-visible:outline-primary/60 [&::-webkit-details-marker]:hidden"
      >
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden="true" className="h-3 w-3 transition-transform group-open:rotate-90"><path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" /></svg>
        More options
        {changed > 0 && <span id={`${id}Changed`} className="rounded-full bg-primary/10 px-1.5 text-[11px] font-normal text-primary">{changed} changed</span>}
      </summary>
      <div className="space-y-1.5 pt-1">{children}</div>
    </details>
  );
}
