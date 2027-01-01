"use client";

// One state of the Dashboard Filter: the same filters in their four forms. On the left Live, the bar as a reader has it with a widget that
// asks with it, and under it the Values as they were sent. On the right Design, the real settings, with the Code open.
import { useEffect, useRef, useState } from "react";
import { EditorView } from "@codemirror/view";
import { Canvas } from "@/components/explore-data/Canvas";
import { FilterBar } from "@/components/explore-data/FilterBar";
import { parseDsl } from "@/lib/rb-api";
import { withDays } from "@/lib/explore-data/filter-days";
import { choicesOf, entriesOf, kindOfFilter } from "@/lib/explore-data/filter-kinds";
import { isIdColumn } from "@/lib/explore-data/smart-defaults";
import { dialectFor, type SqlDialect } from "@/lib/explore-data/sql-dialects";
import { findTable } from "@/lib/explore-data/table-ref";
import type { SchemaInfo } from "@/lib/explore-data/types";
import { useConnectionSchema } from "@/lib/explore-data/use-connection-schema";
import { useConnectionType } from "@/lib/explore-data/use-connection-type";
import { useDataToday } from "@/lib/explore-data/use-data-today";
import {
  codeDifferences, controlsOnScreen, filterArea, filtersInTheBar, stateById, wordsOf, FILTERS_AREA, MORE_FILTER_OPTIONS, WIDGET_STATES, type WidgetState,
} from "@/lib/explore-data/widget-contracts";
import { useCanvasStore, type ParamMeta } from "@/lib/stores/canvas-store";
import { useCanvasHistory } from "@/lib/stores/use-canvas-history";
import { useCanvasShortcuts } from "@/lib/stores/use-canvas-shortcuts";
import { tellThePage, type WidgetRows } from "./frame-report";
import { opened, useLook } from "./use-look";

/** What the widgets were asked with: as the dashboard opened, and last. */
export interface Asked { opened: Record<string, string> | null; last: Record<string, string> | null }

/** Reads the values out of each question of a widget, from now on. The questions for the choices of a filter are not among them. */
export function listenToTheQuestions(asked: Asked) {
  const real = window.fetch;
  window.fetch = (input, init) => {
    if (typeof input === "string" && /\/queries\/run-(sql|script)$/.test(input) && typeof init?.body === "string") {
      const { sql, params } = JSON.parse(init.body) as { sql?: string; params?: Record<string, string> };
      const isForChoices = !!sql && useCanvasStore.getState().parametersConfig?.parameters.some((p) => p.choices === sql);
      if (params && !isForChoices) Object.assign(asked, { opened: asked.opened ?? params, last: params });
    }
    return real(input, init);
  };
  return () => { window.fetch = real; Object.assign(asked, { opened: null, last: null }); };
}

/** So much of the dialog is in sight on a page 740 px high: it takes 85 % of that, less its head and its foot. */
const ON_A_LAPTOP = 520;
/** So often the frame looks before it says what is on the screen without the code: the server writes that. */
const PATIENCE = 20;

export function LiveFilter({ stateId, messages, asked }: { stateId: string; messages: string[]; asked: Asked }) {
  const history = useCanvasHistory();
  useCanvasShortcuts({ onUndo: history.undo, onRedo: history.redo });
  const connectionId = useCanvasStore((s) => s.connectionId);
  const parameters = useCanvasStore((s) => s.parametersConfig?.parameters) ?? [];
  const schema = useConnectionSchema();
  const { connectionType } = useConnectionType(connectionId);
  const { today } = useDataToday(connectionId);
  const [design, setDesign] = useState<HTMLElement | null>(null);
  const [shown, setShown] = useState<{ sent: Record<string, string> | null; rows: WidgetRows[] }>({ sent: null, rows: [] });

  const isOpened = useRef(false);
  const looks = useRef(0);
  const firstRows = useRef<Record<string, string>>({});
  const startedWith = useRef<ParamMeta[] | null>(null);
  const code = useRef<{ text: string; says: ParamMeta[] | null; isRead: boolean }>({ text: "", says: null, isRead: false });

  /** The code on the screen, read by the server; null while it is wrong, or not there. */
  const readCode = (): ParamMeta[] | null | "reading" => {
    const box = document.getElementById("filterDslEditorInput");
    const text = (box && EditorView.findFromDOM(box)?.state.doc.toString()) ?? "";
    if (!text.trim()) return null;
    if (text !== code.current.text) {
      const mine = code.current = { text, says: null, isRead: false } as typeof code.current;
      parseDsl("reportparameters", text).then(({ parameters: says = [], problems }) => { mine.says = problems.length > 0 ? null : says; }, () => undefined).finally(() => { mine.isRead = true; });
    }
    return code.current.isRead ? code.current.says : "reading";
  };

  // A sample also ships its filters as code: what that says is compared with what the dialog writes.
  const file = useRef<ParamMeta[] | null>(null);
  useEffect(() => {
    const { sample } = stateById(stateId);
    if (sample) void parseDsl("reportparameters", sample.code).then(({ parameters: says = [], problems }) => { if (problems.length === 0) file.current = says; });
  }, [stateId]);

  useLook((isTouched) => {
    const state = stateById(stateId), filters = state.filters!;
    const toggle = document.getElementById("btnFilterDslToggle");
    if (!toggle) return true;
    if (!isOpened.current) {
      isOpened.current = true;
      const first = state.sample ? useCanvasStore.getState().parametersConfig?.parameters[0]?.id : filters.open;
      [toggle, first && document.getElementById(`btnOpenFilter-${first}`)].forEach((button) => { if (button && button.getAttribute("aria-expanded") === "false") button.click(); });
      return true;
    }
    const { widgets, queryResults, parametersConfig, filterValues } = useCanvasStore.getState();
    const now = parametersConfig?.parameters ?? [];
    const says = readCode();
    const isWaiting = says === "reading" || widgets.some((w) => queryResults[w.id]?.loading ?? true);
    if (isWaiting || (says === null && !isTouched && now.length > 0 && looks.current < PATIENCE)) { looks.current++; if (looks.current < PATIENCE) return true; }

    const rows = widgets.map(({ id, displayConfig }): WidgetRows => {
      const data = queryResults[id]?.result?.data, text = JSON.stringify(data);
      if (data && JSON.stringify(asked.last) === JSON.stringify(asked.opened)) firstRows.current[id] ??= text;
      const first = firstRows.current[id];
      return { title: String(displayConfig.widgetTitle ?? ""), before: first && (JSON.parse(first) as unknown[]).length, now: data?.length, error: queryResults[id]?.error ?? undefined, isSame: text === first } as WidgetRows;
    });
    setShown((was) => { const is = { sent: asked.last, rows }; return JSON.stringify(is) === JSON.stringify(was) ? was : is; });

    const open = openFilter(now);
    startedWith.current ??= now;
    const isAnother = isTouched && (codeDifferences(startedWith.current, now).length > 0 || (!state.sample && open !== filters.open));
    // Who sets up a filter wants to see all of its settings at once; the other filters and the code may be further down.
    const settings = document.getElementById(filterArea(open)) ?? document.getElementById(FILTERS_AREA)!, codeBox = document.getElementById("filterDslEditorContainer");
    tellThePage({
      stateId,
      seen: now.length > 0 && !open ? null : controlsOnScreen([filterArea(open), MORE_FILTER_OPTIONS]),
      widget: { type: widgets[0]?.type ?? "", dataSource: widgets[0]?.dataSource ?? null, displayConfig: widgets[0]?.displayConfig ?? {} },
      now: isAnother ? state.sample ? null : filterNow(state, now, open, schema, dialectFor(connectionType)) : undefined,
      words: widgets.map((w) => wordsOf(`widgetDragHandle-${w.id}`)).join(" "),
      panel: { shown: ON_A_LAPTOP, needed: (open ? settings.offsetHeight : heightOf(settings) - (codeBox?.offsetHeight ?? 0)) - opened(settings, MORE_FILTER_OPTIONS) },
      messages: [...messages],
      filters: {
        parameters: now, drawn: filtersInTheBar(now.map((p) => p.id)), picked: filterValues, opened: asked.opened, sent: asked.last, code: says === "reading" ? null : says,
        file: state.sample && file.current, isCodeOpen: codeBox !== null, dialog: wordsOf(FILTERS_AREA), rows, today,
      },
    });
    return isWaiting;
  });

  return (
    <div id="canvasWorkArea" className="flex flex-1 overflow-hidden">
      <section aria-label="Live" className="flex min-w-0 flex-1 flex-col">
        <FormName>Live</FormName>
        {design && <FilterBar settingsIn={design} />}
        <div className="flex min-h-0 flex-1 overflow-hidden"><Canvas /></div>
        <Values parameters={parameters} sent={shown.sent} rows={shown.rows} today={today} />
      </section>
      <section aria-label="Design and Code" className="flex w-[420px] shrink-0 flex-col border-l border-base-300">
        <FormName>Design and Code</FormName>
        <div ref={setDesign} className="min-h-0 flex-1" />
      </section>
    </div>
  );
}

const FormName = ({ children }: { children: string }) => (
  <p className="shrink-0 border-b border-base-300 bg-base-200/40 px-4 py-1 text-[11px] font-medium text-base-content/60">{children}</p>
);

const heightOf = (body: HTMLElement) => Array.from(body.children).reduce((height, part) => height + (part as HTMLElement).offsetHeight, 0);

/** The filter whose settings are open. */
const openFilter = (parameters: ParamMeta[]): string | undefined => parameters.find((p) => document.getElementById(filterArea(p.id)))?.id;

/** The state these filters are in now, after a person changed them: the one whose filter asks for the same and has its choices from the
 *  same place. Null when no list is written for it. */
function filterNow(ofRow: WidgetState, parameters: ParamMeta[], open: string | undefined, schema: SchemaInfo | null | undefined, dialect: SqlDialect): string | null {
  const shapeOf = (list: ParamMeta[], id: string | undefined): string => {
    const entry = entriesOf(list).find((e) => e.param.id === id);
    if (!entry) return "none";
    const kind = kindOfFilter(entry), choices = choicesOf(entry.param.choices, schema, dialect);
    if (kind !== "list") return kind;
    const table = choices.from === "column" && schema ? findTable(schema, choices.pick.table) : undefined;
    const hasNames = choices.from === "column" && (choices.pick.shown !== undefined || (table !== undefined && isIdColumn(choices.pick.column, table)));
    return [kind, entry.param.control === "multiselect" ? "several" : "one", choices.from === "nothing" ? "column" : choices.from, hasNames].join(" ");
  };
  const now = shapeOf(parameters, open);
  // Where the choices come from was picked, and none are there yet: on the way from one state to another.
  const from = document.querySelector(`[id^="btnParamChoices-${open}-"][aria-pressed=true]`)?.id.split("-").pop();
  if (from && !now.includes(` ${from} `)) return null;
  return [ofRow, ...WIDGET_STATES].find(({ filters }) => filters && shapeOf(filters.parameters, filters.open) === now)?.id ?? null;
}

/** What the reader entered, as the question of the widget got it, and what came back. */
function Values({ parameters, sent, rows, today }: { parameters: ParamMeta[]; sent: Record<string, string> | null; rows: WidgetRows[]; today: string | undefined }) {
  const cell = "py-0.5 pr-4 text-left align-top font-normal";
  return (
    <section aria-label="Values" className="max-h-[40%] shrink-0 overflow-y-auto border-t border-base-300">
      <FormName>Values</FormName>
      <div className="px-4 py-2 text-xs">
        {parameters.length > 0 && (
          <table id="filterValues" className="w-full">
            <thead className="text-base-content/50"><tr>{["Name", "Type", "Sent"].map((name) => <th key={name} className={cell}>{name}</th>)}</tr></thead>
            <tbody>
              {parameters.map(({ id, type }) => {
                const value = sent?.[id], day = withDays(value ?? "", today);
                return (
                  <tr key={id} data-filter={id}>
                    <td className={`${cell} font-mono`}>{id}</td>
                    <td className={`${cell} text-base-content/60`}>{type}</td>
                    <td className={`${cell} break-words`}>
                      {value === undefined ? <span className="text-base-content/50">not asked yet</span> : value === "" ? <span className="text-base-content/50">nothing</span> : <code data-value>{value}</code>}
                      {value && day !== value && <span className="text-base-content/60"> is {day}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {rows.map(({ title, before, now, error }, i) => (
          <p key={i} data-rows={i} className="pt-1 text-base-content/60">
            {title && `${title}: `}{error ? `no rows, ${error}` : now === undefined ? "no rows yet" : `${many(now)} now, ${many(before ?? 0)} when it opened`}
          </p>
        ))}
      </div>
    </section>
  );
}
const many = (n: number) => `${n} ${n === 1 ? "row" : "rows"}`;
