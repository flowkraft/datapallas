// ═══════════════════════════════════════════════════════════════════════════════
// canvas-parity.ts
// Is the canvas somebody built the canvas that ships? (section 9.4)
//
// The canvases that ship (`g-<id>.canvas.json`) are what the Canvas saved when the demo was built by its recipe. So a rebuilt one is
// compared as it was saved, whole: the filters, what all widgets share, and of every widget its place, its question, its SQL, its settings, and which of them the
// Canvas picked by itself. Only the ids of the widgets are new each time: the Nth widget of one is the Nth widget of the other.
// The one thing left out is the mark of a widget started from "Custom widget" (`isCustom`): it says how a widget was started, not what it
// shows, and in a demo that ships it would only offer "Your own HTML" where nobody wants it.
//
// When this fails after a change in the Canvas that is meant to be, the canvases that ship are behind it: the same spec with
// E2E_DD_WRITE_CANVASES=1 makes them again (`canvasToShip`), and the demos are published again from them. When nobody changed the Canvas on
// purpose, it is the Canvas that is wrong.
// ═══════════════════════════════════════════════════════════════════════════════

import { isDeepStrictEqual } from 'util';

import { expect } from '@playwright/test';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;

/** The state of a canvas, whichever way it comes: `{state: {...}}`, `{state: "…json…"}` or the state itself. */
export function stateOf(canvas: Json): Json {
  const s = canvas.state ?? canvas;
  return typeof s === 'string' ? JSON.parse(s) : s;
}

/** The widgets of a canvas under the ids of another one's, without the mark of a custom widget: the first is the first, and so on. */
function widgetsUnder(ids: string[], canvas: Json): Json[] {
  const { widgets = [] } = stateOf(canvas);
  const text = (widgets as Json[]).reduce((all, w, i) => (ids[i] ? all.split(w.id).join(ids[i]) : all), JSON.stringify(widgets));
  return (JSON.parse(text) as Json[]).map(({ isCustom: _mark, ...widget }) => widget);
}

/** A demo's canvas as it ships, with what the Canvas has saved now: its name and its description stay, and so do the ids of its widgets. */
export const canvasToShip = (rebuilt: Json, shipped: Json, ids: string[]): Json => ({ ...shipped, state: { ...stateOf(rebuilt), widgets: widgetsUnder(ids, rebuilt) } });

/** Every difference between two values as `path: shipped ≠ rebuilt`. */
function diffs(a: unknown, b: unknown, at: string, out: string[]): void {
  if (isDeepStrictEqual(a, b)) return;
  const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
  if (isObject(a) && isObject(b)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diffs(a[k], b[k], `${at}.${k}`, out);
  } else if (Array.isArray(a) && Array.isArray(b) && a.length === b.length) {
    a.forEach((v, i) => diffs(v, b[i], `${at}[${i}]`, out));
  } else {
    out.push(`${at}: shipped ${JSON.stringify(a)} ≠ rebuilt ${JSON.stringify(b)}`);
  }
}

/** What two canvases have to compare: the filters, what all widgets share, and the widgets one by one. A widget too many is a difference, and ends it. */
function compared(rebuilt: Json, shipped: Json, out: string[], each: (shipped: Json, rebuilt: Json, at: string) => void): string[] {
  const theirs: Json[] = stateOf(shipped).widgets ?? [];
  const ours = widgetsUnder(theirs.map((w) => w.id), rebuilt);
  diffs(stateOf(shipped).parametersConfig, stateOf(rebuilt).parametersConfig, 'filters', out);
  diffs(stateOf(shipped).dashboardSettings, stateOf(rebuilt).dashboardSettings, 'settings of the dashboard', out);
  if (theirs.length !== ours.length) {
    const said = (widgets: Json[]) => `${widgets.length} (${widgets.map((w) => w.type).join(', ')})`;
    out.push(`widgets: shipped ${said(theirs)} ≠ rebuilt ${said(ours)}`);
  } else {
    theirs.forEach((w, i) => each(w, ours[i], `widget ${i + 1} (${w.id})`));
  }
  return out;
}

/** The differences between the shipped canvas and the rebuilt one, in the order the Canvas shows them. */
export const canvasDifferences = (rebuilt: Json, shipped: Json): string[] => {
  const out: string[] = [];
  return compared(rebuilt, shipped, out, (theirs, ours, at) => diffs(theirs, ours, at, out));
};

/** True when two widgets ask the same question in the same way. */
export const asksTheSame = (one: Json, other: Json): boolean => isDeepStrictEqual(one.dataSource, other.dataSource);

/**
 * The differences between a "(low-code)" twin and its original: the same filters, and the same widgets in the same places. A widget that
 * asks the same has the same settings too. One that asks otherwise (a cube for SQL) looks the same: its columns have other names, matched
 * by their place in the answer, and what the cube says of them by itself (their titles, the title made of those) is the cube's.
 */
export const twinDifferences = (twin: Json, original: Json): string[] => {
  const out: string[] = [];
  return compared(twin, original, out, (theirs, ours, at) => {
    if (asksTheSame(theirs, ours)) { diffs(theirs, ours, at, out); return; }
    const names = new Map<unknown, string>((ours.columns ?? []).map((c: Json, i: number) => [c.columnName, theirs.columns?.[i]?.columnName ?? c.columnName]));
    diffs({ type: theirs.type, place: theirs.gridPosition, look: lookOf(theirs, new Map()) }, { type: ours.type, place: ours.gridPosition, look: lookOf(ours, names) }, at, out);
  });
};

/** The settings of a widget under other names of its columns, without what they are called and who picked them. */
function lookOf({ displayConfig }: Json, names: Map<unknown, string>): unknown {
  const { columnSettings: _columns, widgetTitle: _title, ...settings } = displayConfig ?? {};
  return JSON.parse(JSON.stringify(settings, (key, value) => (key.startsWith('_auto_') ? undefined : names.get(value) ?? value)));
}

/** Fail with the list of differences, or pass when the rebuilt canvas is the shipped one. */
export function assertSameCanvas(rebuilt: Json, shipped: Json): void {
  assertNone(canvasDifferences(rebuilt, shipped), 'the rebuilt canvas differs from the shipped one');
}

/** Fail with the list of differences, or pass when a twin is its original, asked with less code. */
export function assertTwin(twin: Json, original: Json): void {
  assertNone(twinDifferences(twin, original), 'the twin differs from its original');
}

const assertNone = (found: string[], what: string) => expect(found, `${what}:\n  ${found.join('\n  ')}\n`).toEqual([]);
