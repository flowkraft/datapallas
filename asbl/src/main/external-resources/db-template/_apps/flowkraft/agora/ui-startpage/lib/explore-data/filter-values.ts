import type { ParamMeta } from "@/lib/stores/canvas-store";
import { startValue } from "./filter-days";

/**
 * What a dashboard filter's new value means for the canvas.
 *
 * <rb-parameters> reports every value through one `valueChange` event, and it fires that event
 * twice for two different reasons: once when it seeds itself from the declared defaults, and again
 * whenever a person types, picks or clears something. An empty value means opposite things in the
 * two cases - a seeded empty must not write over a value the canvas already holds, while a person
 * clearing a box is saying "no filter", which the canvas has to hear. The event says which it is
 * (`rbInit`), and this is the rule that reads it.
 */
export function filterValueApplies(
  next: string,
  current: string | undefined,
  fromInit: boolean,
): boolean {
  // Something was entered: always the newest thing the user did.
  if (next !== "") return true;
  // Nothing was entered, by a person: the filter is cleared, and an empty filter is not applied.
  if (!fromInit) return true;
  // Nothing was entered, by the component seeding itself: it may not shadow a value already there.
  return !current;
}

type Filter = Pick<ParamMeta, "id" | "type" | "control" | "defaultValue">;
const isDay = (type: string | undefined) => type === "date" || type === "datetime";

/** What a filter starts with, as the text a query is sent: a list as its values with commas between them (a comma inside one is `\,`),
 *  a box nobody ticked as no, "" for nothing: a yes/no in a list starts with "All" too. A day counted from today stays the formula: the server reads it. */
export function startText({ type, control, defaultValue }: { type?: string; control?: string; defaultValue?: unknown }): string {
  if (Array.isArray(defaultValue)) return defaultValue.map((v) => String(v).replace(/[\\,]/g, "\\$&")).join(",");
  if (defaultValue === undefined || defaultValue === null) return type === "boolean" && (!control || control === "checkbox") ? "false" : "";
  return String(defaultValue);
}

/** The values of the filters of a dashboard that was just opened. */
export const startTexts = (filters: readonly Filter[]): Record<string, string> => Object.fromEntries(filters.map((p) => [p.id, startText(p)]));

/**
 * The values once the filters are `next`: what a reader picked stays, under the filter's new name too. A filter that starts with something
 * else now, or asks for something else, has that at once. The same object when nothing changed.
 */
export function valuesFor(next: readonly Filter[], before: readonly Filter[], values: Record<string, string>): Record<string, string> {
  const has = (list: readonly Filter[], id: string) => list.some((p) => p.id === id);
  const then = Object.fromEntries(next.map((p, i) => {
    const renamed = next.length === before.length && !has(before, p.id) && !has(next, before[i].id) ? before[i] : undefined;
    const was = before.find((q) => q.id === p.id) ?? renamed;
    const asksTheSame = was && (was.type === p.type || (isDay(was.type) && isDay(p.type))) && (was.control === "multiselect") === (p.control === "multiselect");
    return [p.id, was && asksTheSame && startText(was) === startText(p) ? asDayOrMoment(p.type, values[was.id] ?? startText(p)) : startText(p)];
  }));
  const isSame = Object.keys(values).length === next.length && next.every((p) => values[p.id] === then[p.id]);
  return isSame ? values : then;
}

/** The value of a filter as the bar shows it: a day counted from today as the day it is, and nothing until it is known which day that is. */
export function shownValue({ type }: Pick<Filter, "type">, value: string, today: string | undefined): string {
  const shown = startValue(value, today);
  return isDay(type) && shown.includes("{dataToday") ? "" : asDayOrMoment(type, shown);
}

/** The value of a filter when it becomes a day or a moment: a day begins at midnight, and a moment is on its day. */
export function asDayOrMoment(type: string | undefined, value: string): string {
  if (type === "datetime" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return `${value}T00:00`;
  return type === "date" ? value.replace(/^(\d{4}-\d{2}-\d{2})[T ]\d.*$/, "$1") : value;
}

/**
 * The other filters an options SELECT names as `${id}`, in the bar's order: the ones whose change
 * asks it again (#17). The same rule as the server's `ReportingService.optionsUses`, which the
 * published dashboard's config reads.
 */
export function optionsUses(sql: string, params: { id: string }[], ownId: string): string[] {
  const uses: string[] = [];
  for (const p of params) {
    if (p.id && p.id !== ownId && !uses.includes(p.id) && sql.includes("${" + p.id + "}")) uses.push(p.id);
  }
  return uses;
}
