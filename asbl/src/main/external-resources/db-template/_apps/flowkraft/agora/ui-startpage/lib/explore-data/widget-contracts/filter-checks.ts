// What the page and the spec ask of a state of the Dashboard Filter, besides the settings in the dialog (`checks.ts`): is it the same filter
// in its other three forms?
//  - Live: does the bar draw it as what it asks for?
//  - Values: is what is sent what it starts with, and then what the reader picked?
//  - Code: does the code say what the dialog says?
// Plain TypeScript, no React, no Playwright.
import type { ParamMeta } from "@/lib/stores/canvas-store";
import { withDays } from "@/lib/explore-data/filter-days";
import { startText } from "@/lib/explore-data/filter-values";
import type { FilterCase, FilterControl } from "./form";

/** The dialog without its head and its foot, and in it the settings of the filter that is open: what the contract of a state speaks about. */
export const FILTERS_AREA = "filterSettings";
export const filterArea = (open: string | undefined): string => (open ? `${FILTERS_AREA}-${open}` : FILTERS_AREA);
/** The closed part of a filter's settings. */
export const MORE_FILTER_OPTIONS = "moreFilterOptions";

const BY_TYPE: Record<string, FilterControl> = { string: "text", integer: "number", decimal: "number", boolean: "checkbox", date: "date", datetime: "datetime" };
/** What the bar has to draw a filter as: what it says, or what its type says. */
export const controlOf = ({ control, type }: ParamMeta): FilterControl => (control as FilterControl | undefined) ?? BY_TYPE[type];

/** How the bar draws these filters; one it does not draw is not in the answer. It stands alone (no import, no outer name), so the spec can
 *  also run it inside the browser. */
export function filtersInTheBar(ids: string[]): Record<string, string> {
  const bar = document.querySelector("#parameterBarContainer rb-parameters")?.shadowRoot;
  const drawn: Record<string, string> = {};
  for (const id of ids) {
    const e = bar?.getElementById(id);
    if (!e) continue;
    if (e instanceof HTMLInputElement) drawn[id] = bar!.getElementById(`${id}_range`) ? "dateRange" : e.type === "datetime-local" ? "datetime" : e.type;
    else drawn[id] = e instanceof HTMLSelectElement ? "select" : e instanceof HTMLButtonElement ? "multiselect" : "radio";
  }
  return drawn;
}

const BOXES: Record<FilterControl, string> = {
  select: "a list", multiselect: "a list to tick in", radio: "buttons", date: "a day", dateRange: "a period", datetime: "a day and a time", number: "a number", text: "a text", checkbox: "a box to tick",
};
const boxOf = (control: string | undefined) => BOXES[control as FilterControl] ?? "nothing";
const labelOf = (parameters: readonly ParamMeta[], id: string) => parameters.find((p) => p.id === id)?.label ?? id;
/** What the bar has, in words: a list for "Channel". */
export const drawnInWords = ({ parameters, draws }: FilterCase): string[] => Object.entries(draws).map(([id, control]) => `${boxOf(control)} for "${labelOf(parameters, id)}"`);

/** Each filter the bar draws as something else. */
export const barDifferences = ({ parameters, draws }: FilterCase, drawn: Record<string, string>): string[] =>
  Object.entries(draws).filter(([id, control]) => drawn[id] !== control)
    .map(([id, control]) => `the bar should have ${boxOf(control)} for "${labelOf(parameters, id)}", it has ${boxOf(drawn[id])}`);

/** The text of a value, whatever order several were ticked in. */
const asOne = (value: string | undefined, param: ParamMeta) => (param.control === "multiselect" ? (value ?? "").split(",").sort().join(",") : value ?? "");

/** Each value that is not sent as it should be. `wanted`: a filter it does not name is sent as nothing. */
export const valueDifferences = (parameters: readonly ParamMeta[], wanted: Record<string, string>, sent: Record<string, string>): string[] =>
  parameters.filter((p) => asOne(wanted[p.id], p) !== asOne(sent[p.id], p))
    .map((p) => `${p.id} should be sent as ${JSON.stringify(wanted[p.id] ?? "")}, it is ${JSON.stringify(sent[p.id] ?? "")}`);

/** What a reader picks, as it is sent: a day as the day it is. */
export const picksOf = ({ picks }: FilterCase, today: string | undefined): Record<string, string> =>
  Object.fromEntries(Object.entries(picks).map(([id, value]) => [id, withDays(value, today)]));

/** What a reader picks, in the words they see. */
export const picksInWords = (filters: FilterCase, today: string | undefined): string[] =>
  Object.entries({ ...picksOf(filters, today), ...filters.picksSay }).filter(([, words]) => words).map(([id, words]) => `${labelOf(filters.parameters, id)}: ${words}`);

/** What is wrong once the reader picked what the state says; null while that is not picked. `isSame`: the widget has the rows it opened with. */
export function pickDifferences(filters: FilterCase, sent: Record<string, string>, words: string, isSame: boolean, today: string | undefined): string[] | null {
  const picks = picksOf(filters, today), picked = filters.parameters.filter((p) => p.id in picks);
  if (picked.length === 0 || valueDifferences(picked, picks, sent).length > 0) return null;
  const has = (text: string) => words.toLowerCase().includes(text.toLowerCase());
  return [
    ...(isSame ? ["the widget has the same rows as before"] : []),
    ...(filters.thenSays ?? []).filter((t) => !has(t)).map((t) => `the widget does not say "${t}"`),
    ...(filters.thenNeverSays ?? []).filter(has).map((t) => `the widget still says "${t}"`),
  ];
}

/** What the code says of a filter, as text that can be compared: spaces, comments and the order of the words mean nothing in it. */
function said(param: ParamMeta): Record<string, string> {
  const isNothing = (v: unknown) => v === undefined || v === null || v === "" || v === false || (Array.isArray(v) && v.length === 0);
  const text = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : Array.isArray(v) ? `[${v.map(text).join(", ")}]` : v && typeof v === "object" ? `{${Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, one]) => `${k}: ${text(one)}`).join(", ")}}` : String(v));
  // Which filters the choices follow is read from their SQL, by who needs it. A box to tick that says nothing is not ticked.
  const all = { ...param, ...(param.type === "boolean" ? { defaultValue: startText(param) } : {}) };
  return Object.fromEntries(Object.entries(all).filter(([name, value]) => name !== "choicesDependOn" && !isNothing(value)).map(([name, value]) => [name, text(value)]));
}

/** Each word in which these two lists of filters differ: the code of one, read back, and the other. */
export function codeDifferences(wanted: readonly ParamMeta[], is: readonly ParamMeta[]): string[] {
  const names = (list: readonly ParamMeta[]) => list.map((p) => p.id).join(", ") || "none";
  if (names(wanted) !== names(is)) return [`the code has the filters ${names(is)}, and not ${names(wanted)}`];
  return wanted.flatMap((param, i) => {
    const [should, does] = [said(param), said(is[i])];
    return Array.from(new Set([...Object.keys(should), ...Object.keys(does)])).filter((word) => should[word] !== does[word])
      .map((word) => `${param.id}, ${word}: ${should[word] ?? "nothing"} expected, the code says ${does[word] ?? "nothing"}`);
  });
}
