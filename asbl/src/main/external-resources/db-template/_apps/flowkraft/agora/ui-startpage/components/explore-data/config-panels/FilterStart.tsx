"use client";

// What a filter starts with, before its reader touches it. A day and a period are counted from today, so the dashboard is as fresh next month.
import { useState } from "react";
import type { ParamChoice, ParamMeta } from "@/lib/stores/canvas-store";
import { choiceAs, kindOfFilter, type FilterEntry } from "@/lib/explore-data/filter-kinds";
import { periodOf, readDay, USUAL_DAYS, USUAL_PERIODS, withDays, writeDay, type AtDay, type StartDay } from "@/lib/explore-data/filter-days";
import type { DayUnit } from "@/lib/explore-data/relative-dates";
import { BOX, Setting, SwitchSetting, useTypedBox } from "./parts";
import { List, TypedValue } from "../query-builder/step-parts";

const LABEL = "Starts with";
const UNITS: readonly DayUnit[] = ["day", "week", "month", "quarter", "year"];
const NEEDED = "Readers have to fill it in before they see anything.";

export function FilterStart({ entry, drawn, today, onChange }: {
  entry: FilterEntry;
  /** The choices as the bar shows them. */
  drawn: ParamChoice[];
  today: string | undefined;
  onChange: (by: ParamMeta[]) => void;
}) {
  const { param, to } = entry, kind = kindOfFilter(entry), id = `inputParamDefault-${param.id}`;
  const start = (defaultValue: unknown) => onChange([{ ...param, defaultValue }, ...(to ? [to] : [])]);
  const isMissing = param.required === true && (param.defaultValue === undefined || param.defaultValue === "") ? NEEDED : undefined;

  if (kind === "period" && to) return <StartPeriod entry={{ param, to }} today={today} onChange={onChange} />;
  if (kind === "day") return <StartDaySetting id={id} value={param.defaultValue} none={param.required ? undefined : "No day"} problem={isMissing} onChange={start} />;
  if (kind === "list") {
    return param.control === "multiselect"
      ? <StartMany id={id} value={param.defaultValue} drawn={drawn} onChange={(values) => start(values.map((v) => choiceAs(param.type, v)))} />
      : <StartOne id={id} param={param} drawn={drawn} onChange={start} />;
  }
  if (kind === "yesno") return <SwitchSetting id={id} label="Starts switched on" value={param.defaultValue === true} onChange={start} />;
  return (
    <Setting id={id} label={LABEL} problem={isMissing}>
      {kind === "moment"
        ? <input id={id} type="datetime-local" value={String(param.defaultValue ?? "")} onChange={(e) => start(e.target.value || undefined)} className={BOX} />
        : <StartText key={kind} id={id} kind={kind === "number" ? "number" : "text"} param={param} onChange={start} />}
    </Setting>
  );
}

function StartText({ id, kind, param, onChange }: { id: string; kind: "number" | "text"; param: ParamMeta; onChange: (value: unknown) => void }) {
  const value = String(param.defaultValue ?? "");
  return <TypedValue id={id} label={LABEL} value={value} type={kind} rules={{ whole: param.type === "integer" }} placeholder="nothing"
    onChange={(v) => onChange(v === "" ? undefined : kind === "number" ? Number(v) : v)} />;
}

function StartOne({ id, param, drawn, onChange }: { id: string; param: ParamMeta; drawn: ParamChoice[]; onChange: (value: unknown) => void }) {
  const value = String(param.defaultValue ?? "");
  const offers = drawn.map((c) => ({ value: String(c.value ?? ""), label: c.label }));
  const isAllOffered = offers.some((o) => o.value === "");
  const options = [...(param.required || isAllOffered ? [] : [{ value: "", label: "All" }]), ...offers];
  // A list of dates can start with the one of now: this month, this year.
  const counted = param.type === "date" ? USUAL_DAYS.filter((d) => /^\{dataToday(:startOf .*)?\}$/.test(d.value)) : [];
  const stored = (v: string) => { const own = drawn.find((c) => String(c.value ?? "") === v); return v === "" ? undefined : choiceAs(param.type, own ? own.value : v); };
  return (
    <Setting id={id} label={LABEL} problem={param.required && !value ? "Pick what readers see first." : undefined}>
      <List id={id} label={LABEL} value={value} options={options} others={counted} othersLabel="Counted from today" onChange={(v) => onChange(stored(v))} className="w-full" />
    </Setting>
  );
}

/** So many can be ticked one by one; of more, the values are typed. */
const TICKED = 200;

function StartMany({ id, value, drawn, onChange }: { id: string; value: unknown; drawn: ParamChoice[]; onChange: (value: unknown[]) => void }) {
  const picked = (Array.isArray(value) ? value : value === undefined || value === "" ? [] : [value]).map(String);
  const [isSome, setSome] = useState(picked.length > 0);
  const choices = [...picked.filter((v) => !drawn.some((c) => String(c.value) === v)).map((v) => ({ value: v as unknown, label: `${v} (not in the data)` })), ...drawn];
  return (
    <>
      <Setting id={id} label={LABEL}>
        <List id={id} label={LABEL} value={isSome || picked.length > 0 ? "some" : ""} options={[{ value: "", label: "All" }, { value: "some", label: "Some of them" }]} className="w-full"
          onChange={(v) => { setSome(v === "some"); if (v === "") onChange([]); }} />
      </Setting>
      {(isSome || picked.length > 0) && (choices.length <= TICKED
        ? (
          <div id={`${id}-choices`} role="group" aria-label="Picked at first" className="ml-26 max-h-32 overflow-y-auto rounded border border-base-300 px-2 py-1 text-xs">
            {choices.map((c) => {
              const v = String(c.value);
              return (
                <label key={v} className="flex cursor-pointer items-center gap-1.5 py-0.5">
                  <input id={`${id}-${v}`} type="checkbox" checked={picked.includes(v)} className="checkbox checkbox-xs"
                    onChange={(e) => onChange(choices.filter((one) => (one === c ? e.target.checked : picked.includes(String(one.value)))).map((one) => one.value))} />
                  <span className="truncate" title={c.label}>{c.label}</span>
                </label>
              );
            })}
          </div>
        )
        : <span className="ml-26 flex"><TypedValue id={`${id}-choices`} label="Picked at first" value={picked.join(", ")} placeholder="one, another" onChange={(text) => onChange(text.split(",").map((s) => s.trim()).filter(Boolean))} /></span>)}
    </>
  );
}

/** A day: one counted from today, or one of the calendar. */
function StartDaySetting({ id, value, none, problem, onChange }: { id: string; value: unknown; none?: string; problem?: string; onChange: (value: string | undefined) => void }) {
  const start = readDay(value);
  const [isOwn, setOwn] = useState(false);
  const chosen = isOwn && start.is === "none" ? "own" : start.is === "ago" || start.is === "own" || start.is === "none" ? start.is : writeDay(start)!;
  const pick = (v: string) => {
    setOwn(v === "own");
    if (v === "own") { if (start.is !== "own") onChange(undefined); } else onChange(writeDay(v === "none" ? { is: "none" } : v === "ago" ? { is: "ago", many: 30, unit: "day", at: "day" } : readDay(v)));
  };
  return (
    <>
      <Setting id={id} label={LABEL} problem={chosen === "own" && start.is === "none" ? undefined : problem}>
        <List id={id} label={LABEL} value={chosen} onChange={pick} className="w-full"
          options={[
            ...(none ? [{ value: "none", label: none }] : []), USUAL_DAYS[0], { value: "ago", label: "Some time ago" }, ...USUAL_DAYS.slice(1),
            { value: "own", label: "A day of the calendar" },
            ...(start.is === "code" ? [{ value: chosen, label: start.text }] : []),
          ]} />
      </Setting>
      {chosen === "own" && <span className="ml-26 flex"><input id={`${id}-day`} type="date" aria-label="The day" value={start.is === "own" ? start.day : ""} onChange={(e) => { if (e.target.value) onChange(e.target.value); }} className={BOX} /></span>}
      {start.is === "ago" && <Ago id={id} start={start} onChange={(next) => onChange(writeDay(next))} />}
    </>
  );
}

function Ago({ id, start, onChange }: { id: string; start: Extract<StartDay, { is: "ago" }>; onChange: (start: StartDay) => void }) {
  const { many, unit, at } = start;
  const at_: { value: AtDay; label: string }[] = [
    { value: "day", label: "that day" }, { value: "startOf", label: `first day of that ${unit}` }, { value: "endOf", label: `last day of that ${unit}` },
  ];
  return (
    <span className="ml-26 flex items-center gap-1">
      <span className="w-12 shrink-0"><Many id={`${id}-many`} value={many} onChange={(n) => onChange({ ...start, many: n })} /></span>
      <List id={`${id}-unit`} label="What is counted" value={unit} className="flex-1" options={UNITS.map((u) => ({ value: u, label: `${u}s ago` }))} onChange={(u) => onChange({ ...start, unit: u as DayUnit, at: u === "day" ? "day" : at })} />
      {unit !== "day" && <List id={`${id}-at`} label="Which day of it" value={at} className="flex-1" options={at_} onChange={(a) => onChange({ ...start, at: a as AtDay })} />}
    </span>
  );
}

function Many({ id, value, onChange }: { id: string; value: number; onChange: (value: number) => void }) {
  const { box, problem } = useTypedBox(value, String(value), (text) => (/^\s*\d{1,4}\s*$/.test(text) ? { is: "value", value: Number(text) } : text.trim() ? { is: "wrong", why: "A whole number" } : { is: "unfinished" }), onChange);
  return <input id={id} type="text" inputMode="numeric" aria-label="How many" title={problem || undefined} aria-invalid={problem !== "" || undefined} {...box} className={`${BOX} text-right tabular-nums ${problem ? "border-error" : ""}`} />;
}

/** A period: one counted from today, or two days of the calendar. */
function StartPeriod({ entry: { param, to }, today, onChange }: { entry: { param: ParamMeta; to: ParamMeta }; today: string | undefined; onChange: (by: ParamMeta[]) => void }) {
  const id = `inputParamDefault-${param.id}`;
  const [isOwn, setOwn] = useState(false);
  const now = periodOf(param.defaultValue, to.defaultValue), chosen = isOwn ? "own" : now;
  const write = (first: unknown, last: unknown) => onChange([{ ...param, defaultValue: first || undefined }, { ...to, defaultValue: last || undefined }]);
  const asDay = (value: unknown) => withDays(String(value ?? ""), today);
  const day = (name: string, value: unknown, put: (day: string) => void) => (
    <input id={name} type="date" aria-label={name.endsWith("-to") ? "The last day" : "The first day"} value={asDay(value)} onChange={(e) => put(e.target.value)} className={BOX} />
  );
  return (
    <>
      <Setting id={id} label={LABEL} problem={param.required && chosen === "" ? NEEDED : undefined}>
        <List id={id} label={LABEL} value={chosen} className="w-full"
          options={[...(param.required && chosen !== "" ? [] : [{ value: "", label: "All days" }]), ...USUAL_PERIODS, { value: "own", label: "Days of the calendar" }]}
          onChange={(v) => {
            setOwn(v === "own");
            // The days of the calendar begin with the ones it showed.
            if (v === "own") write(asDay(param.defaultValue), asDay(to.defaultValue));
            else { const usual = USUAL_PERIODS.find((p) => p.value === v); write(usual?.from, usual?.to); }
          }} />
      </Setting>
      {chosen === "own" && (
        <span className="ml-26 flex items-center gap-1">
          {day(`${id}-from`, param.defaultValue, (v) => write(v, to.defaultValue))}
          <span className="text-[11px] text-base-content/60">to</span>
          {day(`${id}-to`, to.defaultValue, (v) => write(param.defaultValue, v))}
        </span>
      )}
    </>
  );
}
