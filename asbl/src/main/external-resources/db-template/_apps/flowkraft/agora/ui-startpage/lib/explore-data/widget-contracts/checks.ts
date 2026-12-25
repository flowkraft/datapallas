// The questions the page and the spec ask of every state, answered once, here:
//  - do the controls on the screen follow the contract (all there, in order, no other, no trap)?
//  - does the widget say what it should, and nothing it must not?
//  - are the widget's settings the state's settings?
// Plain TypeScript, no React, no Playwright: the page calls it on its own panel, the spec on what it read in the browser.
import type { DataSource } from "@/lib/stores/canvas-store";
import { dataSourceOf, type ContractControl, type PanelContract, type WidgetState } from "./form";

// ── The controls ────────────────────────────────────────────────────────────

/** A control as it stands on the screen. */
export interface SeenControl {
  id: string;
  /** Its accessible name; "" when it has none. */
  label: string;
  underMoreOptions: boolean;
}

/** The settings under Display, without "Visualize as": what the contract of a state speaks about. */
export const SETTINGS_AREA = "widgetSettings";
/** The question by clicks under Data: what `DATA_TABS` speaks about. */
export const QUESTION_AREA = "widgetQuestion";
/** The closed part of either. */
export const MORE_OPTIONS = "moreOptions";

/**
 * The controls of an area, from top to bottom, those of a closed "More options" included. It stands alone (no
 * import, no outer name), so the spec can also run it inside the browser: `page.evaluate(controlsOnScreen, [SETTINGS_AREA, MORE_OPTIONS])`.
 */
export function controlsOnScreen([areaId, moreOptionsId]: [string, string]): SeenControl[] {
  const area = document.getElementById(areaId);
  if (!area) return [];
  const words = (e: Element | null | undefined) => (e?.textContent ?? "").replace(/\s+/g, " ").trim();
  const nameOf = (e: Element): string => {
    // One setting made of buttons has a name of its own, and so has a list that opens with a button; a part of the panel is named by its heading, and its settings by themselves.
    const group = e.closest("[role=group][aria-label]");
    const named = e.matches("button:not([role=combobox])") && group && area.contains(group) ? group : e;
    const by = named.getAttribute("aria-labelledby");
    if (by) return words(document.getElementById(by));
    const own = named.getAttribute("aria-label");
    if (own) return own;
    if (named.id) {
      const label = area.querySelector(`label[for="${named.id}"]`);
      if (label) return words(label);
    }
    return named.matches("button") ? words(named) : words(named.closest("label"));
  };
  const seen: SeenControl[] = [];
  // Code is written in a box that is none of the browser's own.
  area.querySelectorAll("button[id],input[id],select[id],textarea[id],[contenteditable=true][id]").forEach((e) => {
    const more = e.closest(`#${moreOptionsId}`);
    const closed = more !== null && !(more as HTMLDetailsElement).open;
    if (!closed && (e as HTMLElement).getClientRects().length === 0) return; // not on the screen
    seen.push({ id: e.id, label: nameOf(e), underMoreOptions: more !== null });
  });
  return seen;
}

/** `btnChartType-*` is `btnChartType-bar`; anything else is itself. */
export function sameControl(contractId: string, seenId: string): boolean {
  return contractId.endsWith("*") ? seenId.startsWith(contractId.slice(0, -1)) : contractId === seenId;
}

/** One line of a contract, and what the screen says about it. */
export interface ControlVerdict {
  control: ContractControl;
  /** Empty: as it should be. */
  problem: string;
}

const PLACE = { visible: "in sight", more: "under More options" };

/** For each control of the contract, whether the screen has it: there, in its place, in order, under its own words. */
export function controlVerdicts(state: PanelContract, seen: SeenControl[]): ControlVerdict[] {
  const at = (c: ContractControl) => seen.findIndex((s) => sameControl(c.id, s.id));
  const check = (list: ContractControl[], more: boolean): ControlVerdict[] => {
    let last = -1;
    return list.map((control) => {
      const i = at(control);
      if (i < 0) return { control, problem: `"${control.label}" is missing` };
      const before = last;
      last = Math.max(last, i);
      if (seen[i].underMoreOptions !== more) {
        return { control, problem: `"${control.label}" is ${more ? PLACE.visible : PLACE.more}, it belongs ${more ? PLACE.more : PLACE.visible}` };
      }
      if (i < before) return { control, problem: `"${control.label}" stands too low, it comes before what is above it` };
      if (seen[i].label !== control.label) return { control, problem: `"${control.label}" is called "${seen[i].label}" on the screen` };
      return { control, problem: "" };
    });
  };
  return [...check(state.visible, false), ...check(state.moreOptions, true)];
}

/** Everything on the screen that differs from the contract, each in a sentence. Empty: just right. */
export function controlDifferences(state: PanelContract, seen: SeenControl[]): string[] {
  const contract = [...state.visible, ...state.moreOptions];
  const out = controlVerdicts(state, seen).map((v) => v.problem).filter(Boolean);
  for (const s of seen) {
    if (contract.some((c) => sameControl(c.id, s.id))) continue;
    const trap = state.traps.find((t) => t.control && sameControl(t.control, s.id));
    out.push(trap ? `the trap "${trap.what}" is there (${s.id})` : `${s.label ? `"${s.label}"` : "a control"} is too much (${s.id})`);
  }
  return out;
}

// ── The words on the widget ─────────────────────────────────────────────────

/** All words an element shows, those inside the web components too. It stands alone, as `controlsOnScreen` does. */
export function wordsOf(id: string): string {
  const read = (n: Node): string => {
    if (n.nodeType === Node.TEXT_NODE) return n.textContent ?? "";
    if (n instanceof Element && (n.matches("style,script") || n.getClientRects().length === 0 && n.childElementCount === 0)) return "";
    const inside = n instanceof Element && n.shadowRoot ? n.shadowRoot : n;
    return Array.from(inside.childNodes).map(read).join(" ");
  };
  const e = document.getElementById(id);
  return e ? read(e).replace(/\s+/g, " ").trim() : "";
}

/** What the widget should say and does not, and what it must never say and does. */
export function wordDifferences(state: WidgetState, words: string): string[] {
  const has = (text: string) => words.toLowerCase().includes(text.toLowerCase());
  return [
    ...(state.widgetSays ?? []).filter((t) => !has(t)).map((t) => `the widget does not say "${t}"`),
    ...state.traps.filter((t) => t.widgetNeverSays && has(t.widgetNeverSays)).map((t) => `the trap "${t.what}": the widget says "${t.widgetNeverSays}"`),
  ];
}

// ── The settings ────────────────────────────────────────────────────────────

/** What a widget says, as the Canvas saves it. */
export interface WidgetSettings {
  type: string;
  dataSource: DataSource | null;
  displayConfig: Record<string, unknown>;
}

/** What differs from run to run or is worked out from the question, and says nothing about the state. By name, nothing else. */
const NOT_COMPARED = new Set([
  "id", "gridPosition", // who it is and where it stands
  "executeVersion", // how often Run was pressed
  "draft", "kept", // what was typed and is not the question
  "generatedSql", "sql", "slicerSql", "slicerValuesSql", "rowsSql", "rowsFields", "tables", // written from the question (a question in SQL is compared, see below)
]);
const notCompared = (name: string) => NOT_COMPARED.has(name) || name.startsWith("_auto_"); // _auto_<setting>: the Canvas picked it

/** Each setting of the widget that is not the state's, by its path: `chart type: "bar" expected, it is "line"`. Empty: the same. */
export function settingDifferences(state: WidgetState, widget: WidgetSettings): string[] {
  const out: string[] = [];
  const say = (v: unknown) => (v === undefined ? "nothing" : JSON.stringify(v));
  const empty = (v: unknown) => v === undefined || v === null || v === "" || v === false
    || (Array.isArray(v) && v.length === 0) || (typeof v === "object" && v !== null && Object.keys(v).length === 0);
  const walk = (path: string, want: unknown, is: unknown): void => {
    if (empty(want) && empty(is)) return;
    if (want && is && typeof want === "object" && typeof is === "object" && Array.isArray(want) === Array.isArray(is)) {
      const [w, i] = [want as Record<string, unknown>, is as Record<string, unknown>];
      for (const key of Array.from(new Set(Object.keys(w).concat(Object.keys(i))))) {
        // A setting the Canvas picked from the data and the contract does not name: the end of a scale, a goal of 100%.
        const isPicked = w[key] === undefined && i[`_auto_${key}`] === true;
        if (!notCompared(key) && !isPicked) walk(path ? `${path}.${key}` : key, w[key], i[key]);
      }
      return;
    }
    if (want !== is) out.push(`${path}: ${say(want)} expected, it is ${say(is)}`);
  };
  const question = dataSourceOf(state.question);
  walk("widget type", state.widget, widget.type);
  walk("data", question, widget.dataSource);
  if (question?.mode === "sql") walk("data.sql", question.sql, widget.dataSource?.sql);
  walk("settings", state.settings, widget.displayConfig);
  return out;
}
