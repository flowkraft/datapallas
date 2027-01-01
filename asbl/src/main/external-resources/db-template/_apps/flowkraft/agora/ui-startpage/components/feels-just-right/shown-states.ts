// Which states the page shows. Each tab has its own choice; the last one is there again when the page is opened anew.
import { useMemo, useSyncExternalStore } from "react";
import { SAMPLE_STATES, WIDGET_STATES, type WidgetState } from "@/lib/explore-data/widget-contracts";
import type { WidgetType } from "@/lib/stores/canvas-store";

/** The part of the page a state stands in: the filters of the dashboard, its widget, or "any" for what is the same for every widget. */
export type Part = WidgetType | "any" | "filter";
export const partOf = (state: WidgetState): Part => (state.filters ? "filter" : state.isShared ? "any" : state.widget);

/** The rows of the page: every state, and the filters of every sample dashboard. */
export const ROWS: WidgetState[] = [...WIDGET_STATES, ...SAMPLE_STATES];

/** The parts in the order of the page, each with its rows. */
export const PARTS: [Part, WidgetState[]][] = Array.from(ROWS.reduce(
  (parts, state) => parts.set(partOf(state), [...(parts.get(partOf(state)) ?? []), state]),
  new Map<Part, WidgetState[]>(),
));

/** All of it, or all of a part, is kept as such, not state by state: a state that is new tomorrow belongs to it too. */
const ALL = "*";
const allOf = (part: Part) => `${part}/*`;

function toKeep(shown: Set<string>): string {
  const words = PARTS.flatMap(([part, states]) => {
    const ids = states.map((s) => s.id).filter((id) => shown.has(id));
    return ids.length === states.length ? [allOf(part)] : ids;
  });
  return shown.size === ROWS.length ? ALL : words.join(" ");
}

function shownBy(kept: string): Set<string> {
  const words = new Set(kept.split(" "));
  return new Set(ROWS.filter((s) => words.has(ALL) || words.has(allOf(partOf(s))) || words.has(s.id)).map((s) => s.id));
}

const KEY = "feelsJustRight.shown";
let kept: string | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

function recall(): string {
  if (kept !== null) return kept;
  try { kept = localStorage.getItem(KEY) ?? ALL; } catch { kept = ALL; /* no storage */ }
  return kept;
}

/** Shows these states (or no longer), and leaves the others as they are. */
export function show(ids: string[], isShown = true) {
  const shown = shownBy(recall());
  ids.forEach((id) => (isShown ? shown.add(id) : shown.delete(id)));
  kept = toKeep(shown);
  try { localStorage.setItem(KEY, kept); } catch { /* no storage */ }
  listeners.forEach((listener) => listener());
}

/** Shows the part or the state of this name, when nothing of it is shown yet. False when nothing is called that. */
export function showNamed(name: string): boolean {
  const states = PARTS.find(([part]) => part === name)?.[1] ?? ROWS.filter((s) => s.id === name);
  const shown = shownBy(recall());
  if (!states.some((s) => shown.has(s.id))) show(states.map((s) => s.id));
  return states.length > 0;
}

/** The ids of the states that are shown. */
export function useShown(): Set<string> {
  const now = useSyncExternalStore(subscribe, recall, () => ALL);
  return useMemo(() => shownBy(now), [now]);
}
