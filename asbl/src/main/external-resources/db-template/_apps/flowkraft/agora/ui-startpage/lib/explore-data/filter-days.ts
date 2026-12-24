/*
 * The day or the period a dashboard filter starts with, counted from today: "30 days ago", "this quarter". It is stored as a formula the
 * server reads too (`{dataToday:minus 30 days}`, `CubeDates.java`), and said in words: nobody has to know the formula.
 *
 * Pure: no React, no store.
 */
import { shiftDay, type DayUnit } from "./relative-dates";

const FORMULA = /\{dataToday(?::([^}]*))?\}/g;
const WHOLE = /^\{dataToday(?::([^}]*))?\}$/;
const UNITS: readonly DayUnit[] = ["day", "week", "month", "quarter", "year"];

const unitOf = (word: string | undefined) => UNITS.find((u) => u === word?.toLowerCase().replace(/s$/, ""));

interface Move { by: number; unit: DayUnit }
interface Edge { edge: "startOf" | "endOf"; unit: DayUnit }

/** The steps of a formula, in the order they are taken; null when one of them says nothing. */
function stepsOf(said: string | undefined): (Move | Edge)[] | null {
  const steps = (said ?? "").split(",").map((s) => s.trim()).filter(Boolean).map((step) => {
    const words = step.split(/\s+/), unit = unitOf(words[words.length - 1]), how = words[0].toLowerCase();
    if (!unit) return null;
    if (words.length === 2 && (how === "startof" || how === "endof")) return { edge: how === "startof" ? "startOf" as const : "endOf" as const, unit };
    if (words.length === 3 && (how === "minus" || how === "plus") && /^\d+$/.test(words[1])) return { by: Number(words[1]) * (how === "minus" ? -1 : 1), unit };
    return null;
  });
  return steps.every((s) => s !== null) ? steps as (Move | Edge)[] : null;
}

/** The same text with each formula as the day it is. One that nobody can read stays as it is written, and so does all of it while today is not known. */
export function withDays(text: string, today: string | undefined): string {
  if (!today) return text;
  return text.replace(FORMULA, (whole, said: string | undefined) => {
    const steps = stepsOf(said);
    return steps?.reduce((day, step) => ("edge" in step ? shiftDay(day, 0, step.unit, step.edge) : shiftDay(day, step.by, step.unit)), today) ?? whole;
  });
}

/** A default as the filter bar shows it: its formulas as days. */
export const startValue = <V>(value: V, today: string | undefined): V => (typeof value === "string" ? withDays(value, today) as V : value);

/* ---- one day ---- */

/** Which day of the period that long ago: the very day, or its first or last one. */
export type AtDay = "day" | "startOf" | "endOf";

export type StartDay =
  | { is: "none" }
  | { is: "today" }
  /** The first or the last day of the period today is in. */
  | { is: "this"; edge: "startOf" | "endOf"; unit: DayUnit }
  | { is: "ago"; many: number; unit: DayUnit; at: AtDay }
  | { is: "own"; day: string }
  /** A formula only the code view says. */
  | { is: "code"; text: string };

export function readDay(value: unknown): StartDay {
  const text = value === null || value === undefined ? "" : String(value).trim();
  if (!text) return { is: "none" };
  const formula = WHOLE.exec(text);
  if (!formula) return { is: "own", day: text };
  const steps = stepsOf(formula[1]);
  if (steps?.length === 0) return { is: "today" };
  const [first, second] = steps ?? [];
  if (steps?.length === 1 && "edge" in first && first.unit !== "day") return { is: "this", ...first };
  if (first && "by" in first && first.by <= 0) {
    if (steps?.length === 1) return { is: "ago", many: -first.by, unit: first.unit, at: "day" };
    if (steps?.length === 2 && "edge" in second && second.unit === first.unit) return { is: "ago", many: -first.by, unit: first.unit, at: second.edge };
  }
  return { is: "code", text };
}

export function writeDay(start: StartDay): string | undefined {
  if (start.is === "none") return undefined;
  if (start.is === "today") return "{dataToday}";
  if (start.is === "this") return `{dataToday:${start.edge} ${start.unit}}`;
  if (start.is === "own") return start.day || undefined;
  if (start.is === "code") return start.text;
  const { many, unit, at } = start;
  return `{dataToday:minus ${many} ${unit}${many === 1 ? "" : "s"}${at === "day" || unit === "day" ? "" : `, ${at} ${unit}`}}`;
}

/** The days a filter usually starts with, as the list offers them. */
export const USUAL_DAYS: readonly { value: string; label: string }[] = [
  { value: "{dataToday}", label: "Today" },
  ...(["month", "quarter", "year"] as const).map((unit) => ({ value: `{dataToday:startOf ${unit}}`, label: `First day of this ${unit}` })),
  ...(["month", "quarter", "year"] as const).map((unit) => ({ value: `{dataToday:endOf ${unit}}`, label: `Last day of this ${unit}` })),
];

/* ---- a period ---- */

/** The periods a filter with a first and a last day usually starts with. The bar's own list has the same names (`date-range.ts` in rb-webcomponents). */
export const USUAL_PERIODS: readonly { value: string; label: string; from: string; to: string }[] = [
  { value: "last_7_days", label: "Last 7 days", from: "{dataToday:minus 6 days}", to: "{dataToday}" },
  { value: "last_30_days", label: "Last 30 days", from: "{dataToday:minus 29 days}", to: "{dataToday}" },
  { value: "last_90_days", label: "Last 90 days", from: "{dataToday:minus 89 days}", to: "{dataToday}" },
  { value: "last_12_months", label: "Last 12 months", from: "{dataToday:minus 11 months, startOf month}", to: "{dataToday}" },
  { value: "this_month", label: "This month", from: "{dataToday:startOf month}", to: "{dataToday:endOf month}" },
  { value: "quarter_to_date", label: "Quarter to date", from: "{dataToday:startOf quarter}", to: "{dataToday}" },
  { value: "year_to_date", label: "Year to date", from: "{dataToday:startOf year}", to: "{dataToday}" },
  { value: "last_month", label: "Last month", from: "{dataToday:minus 1 month, startOf month}", to: "{dataToday:minus 1 month, endOf month}" },
  { value: "last_quarter", label: "Last quarter", from: "{dataToday:minus 1 quarter, startOf quarter}", to: "{dataToday:minus 1 quarter, endOf quarter}" },
  { value: "last_year", label: "Last year", from: "{dataToday:minus 1 year, startOf year}", to: "{dataToday:minus 1 year, endOf year}" },
];

/** Which of them two starting days are; "" for no days at all, "own" for any others. */
export function periodOf(from: unknown, to: unknown): string {
  const [first, last] = [from, to].map((d) => writeDay(readDay(d)));
  if (!first && !last) return "";
  return USUAL_PERIODS.find((p) => p.from === first && p.to === last)?.value ?? "own";
}

/* ---- in words ---- */

const many = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;

/** A starting day in a few words, for the line of a filter that is closed. */
export function dayInWords(value: unknown): string {
  const start = readDay(value);
  if (start.is === "none") return "";
  const usual = USUAL_DAYS.find((d) => d.value === writeDay(start));
  if (usual) return usual.label.toLowerCase();
  if (start.is !== "ago") return start.is === "own" ? start.day : String(value);
  const ago = `${many(start.many, start.unit)} ago`;
  return start.at === "day" || start.unit === "day" ? ago : `${start.at === "startOf" ? "first" : "last"} day of the ${start.unit} ${ago}`;
}
