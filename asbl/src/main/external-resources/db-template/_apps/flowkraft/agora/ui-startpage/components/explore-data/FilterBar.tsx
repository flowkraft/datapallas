"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useCanvasStore, type ParamChoice, type ParamMeta } from "@/lib/stores/canvas-store";
import { useRbElementReady } from "@/components/explore-data/widgets/useRbElementReady";
import { executeQuery } from "@/lib/rb-api";
import { extractParamTypes } from "@/lib/explore-data/sql-builder";
import { isSelect } from "@/lib/explore-data/filter-kinds";
import { filterValueApplies, optionsUses, shownValue, startText } from "@/lib/explore-data/filter-values";
import { whatIsWrong } from "@/lib/explore-data/question-error";
import { useDataToday } from "@/lib/explore-data/use-data-today";
import { FilterBarConfigPanel, type Drawn } from "@/components/explore-data/config-panels/FilterBarConfigPanel";

// Re-export for callers (legacy import path).
export type { ParamMeta };

/**
 * ============================================================================
 * 📖 LLM / AI ASSISTANTS — READ FIRST
 *
 *   bkend/server/src/main/java/com/flowkraft/reporting/dsl/common/
 *     DSLPrinciplesReadme.java
 *
 * Especially Principle 4: this component renders FROM the canonical Map at
 * `CanvasState.parametersConfig.parameters`. The DSL text is a derived view
 * (see FilterBarConfigPanel for the on-demand serialize/parse). The same Map
 * flows to the canvas <rb-parameters> AND to the publisher (no drift).
 * ============================================================================
 *
 * FilterBar — dashboard-wide filters backed by the Report-Parameters DSL Map.
 *
 * Param value changes are reported via a `valueChange` CustomEvent on the host
 * element; we forward each (paramName, value) pair to `setFilterValue` in the
 * canvas store, which bumps `filterVersion` and triggers widget re-fetches
 * through the existing `${paramName}` substitution in `useWidgetData.ts`.
 *
 * SQL choices resolution: any parameter whose `choices` is a SELECT
 * SQL string is executed against the canvas connection and replaced with the
 * resolved choices before the `<rb-parameters>` component receives it.
 */
/** The choices a SELECT's rows give: the first column is the value, the second (when there is one) the label. */
function choicesOfRows(rows: Record<string, unknown>[]): ParamChoice[] {
  if (!rows.length) return [];
  const keys = Object.keys(rows[0]);
  return rows.map((r) => {
    const value = String(r[keys[0]]);
    return { value, label: keys.length >= 2 ? String(r[keys[1]]) : value };
  });
}

/** The SELECT a filter takes its choices from, or null when its choices are a list of its own. */
const choicesSqlOf = (p: ParamMeta | undefined): string | null => (isSelect(p?.choices) ? p.choices : null);

/** A filter with its choices answered, and what the database said when it could not name them. */
interface Answered { param: ParamMeta; problem?: string }

/** The choices of a list as the dialog reads them: a value alone is its own words. */
const asChoices = (choices: ParamMeta["choices"]): ParamChoice[] =>
  (Array.isArray(choices) ? choices as unknown[] : []).map((c) => (c && typeof c === "object" && "value" in c ? { value: c.value, label: String("label" in c ? c.label : c.value) } : { value: c, label: String(c) }));

/** The `<rb-parameters>` element, as far as the filter bar writes to it. */
interface RbParametersElement extends HTMLElement {
  parameters?: ParamMeta[];
  dataToday?: string;
  setDependentOptions?: (id: string, choices: ParamChoice[]) => void;
}

/** The boxes a value is typed into, letter by letter. */
const TYPED_IN = new Set(["text", "number", "date", "datetime-local"]);

/** A filter's value as the text a query is sent: a list as its comma-separated values. */
function valueText(value: unknown): string {
  if (Array.isArray(value)) return value.map(String).join(",");
  return value == null ? "" : String(value);
}

/** `settingsIn`: where the settings of the filters stand, always open, instead of in a dialog over the page. */
export function FilterBar({ settingsIn }: { settingsIn?: HTMLElement }) {
  const parametersConfig = useCanvasStore((s) => s.parametersConfig);
  const editMode         = useCanvasStore((s) => s.editMode);
  const connectionId     = useCanvasStore((s) => s.connectionId);
  const setFilterValue   = useCanvasStore((s) => s.setFilterValue);
  // A date range's presets count from the day the Visual tab's relative dates count from.
  const { today: dataToday } = useDataToday(connectionId);

  const baseParameters = parametersConfig?.parameters ?? [];

  const [answered, setAnswered] = useState<Answered[]>(() => baseParameters.map((param) => ({ param })));
  const parameters = useMemo(() => answered.map((a) => a.param), [answered]);
  const drawn: Drawn = useMemo(() => Object.fromEntries(answered.map(({ param, problem }) => [param.id, { choices: asChoices(param.choices), problem }])), [answered]);
  const configOpen = useCanvasStore((s) => s.filterSettingsOpen);
  const setConfigOpen = useCanvasStore((s) => s.setFilterSettingsOpen);

  const elRef = useRef<HTMLElement | null>(null);
  const ready = useRbElementReady("rb-parameters");

  // Resolve any `choices` SQL strings → executed choices. The resolved
  // choices (or the unchanged param if no SQL) drive <rb-parameters>.
  // Stringify the source params for the dep — array identity flips on every
  // store read, but we only want to re-resolve when the actual data changes.
  const baseKey = JSON.stringify(baseParameters);
  /** The choices each SELECT was answered with: a filter that gets another label does not ask the database again. */
  const answers = useRef(new Map<string, ParamChoice[]>());
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const resolved = await Promise.all(
        baseParameters.map(async (param): Promise<Answered> => {
          const choicesSql = choicesSqlOf(param);
          if (choicesSql === null || !connectionId) return { param };
          // A SELECT that names other filters is answered for the values they have here, and asked again
          // by <rb-parameters> (an `optionsChange` event, below) each time one of them changes.
          const uses = optionsUses(choicesSql, baseParameters, param.id);
          const held = useCanvasStore.getState().filterValues;
          const values = Object.fromEntries(baseParameters.map((q) => [q.id, held[q.id] ?? startText(q)]));
          const asked = JSON.stringify([connectionId, choicesSql, uses.map((id) => values[id])]);
          try {
            const choices = answers.current.get(asked)
              ?? choicesOfRows((await (uses.length === 0 ? executeQuery(connectionId, choicesSql) : executeQuery(connectionId, choicesSql, values, extractParamTypes(baseParameters)))).data ?? []);
            answers.current.set(asked, choices);
            return { param: { ...param, choices, ...(uses.length > 0 ? { choicesDependOn: uses } : {}) } };
          } catch (e) {
            const said = e instanceof Error ? e.message : String(e);
            return { param: { ...param, choices: [] }, problem: whatIsWrong(said, { language: "sql", text: choicesSql }, baseParameters) };
          }
        }),
      );
      if (!cancelled) setAnswered(resolved);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseKey, connectionId]);

  useEffect(() => {
    const el: RbParametersElement | null = elRef.current;
    if (!el) return;
    let pause: ReturnType<typeof setTimeout> | undefined;
    const handler = (e: Event) => {
      const values = (e as CustomEvent<Record<string, unknown>>).detail ?? {};
      // <rb-parameters> echoes valueChange when it seeds itself as well as when a
      // person changes a filter, and says which through `rbInit` (not part of the
      // values: it is non-enumerable, so every other consumer sees what it always
      // saw). A seeded empty may not shadow a default; a cleared one must go
      // through - an empty filter is not a filter, and the widgets have to hear it.
      // setFilterValue is idempotent, so same-value echoes are no-ops.
      const fromInit = (values as { rbInit?: boolean }).rbInit === true;
      const use = () => {
        const currentFV = useCanvasStore.getState().filterValues;
        const typeOf = extractParamTypes(parameters);
        for (const [paramName, value] of Object.entries(values)) {
          const next = value == null ? "" : String(value);
          if (!filterValueApplies(next, currentFV[paramName], fromInit)) continue;
          // The day it shows for one counted from today: nobody picked anything.
          if (currentFV[paramName] !== undefined && next === shownValue({ type: typeOf[paramName] }, currentFV[paramName], dataToday)) continue;
          setFilterValue(paramName, next);
        }
      };
      // While somebody types, half a word is no question for every widget of the canvas: a pause is.
      const box = el.shadowRoot?.activeElement;
      const isTyping = !fromInit && box instanceof HTMLInputElement && TYPED_IN.has(box.type);
      clearTimeout(pause);
      if (isTyping) pause = setTimeout(use, 400);
      else use();
    };
    el.addEventListener("valueChange", handler);
    // A filter whose choices SELECT names another asks for its choices again when that one changes:
    // run here, against the canvas connection with the values the bar holds, as a widget's query is.
    const onOptionsChange = async (e: Event) => {
      const asked = (e as CustomEvent<{ id: string; values: Record<string, unknown> }>).detail;
      const declared = useCanvasStore.getState().parametersConfig?.parameters ?? [];
      const sql = choicesSqlOf(declared.find((q) => q.id === asked?.id));
      if (!asked || sql === null || !connectionId) return;
      try {
        const values = Object.fromEntries(Object.entries(asked.values ?? {}).map(([k, v]) => [k, valueText(v)]));
        const qr = await executeQuery(connectionId, sql, values, extractParamTypes(declared));
        el.setDependentOptions?.(asked.id, choicesOfRows(qr.data ?? []));
      } catch {
        // The list stays as it was; the widgets' own queries say what is wrong with the connection.
      }
    };
    el.addEventListener("optionsChange", onOptionsChange);
    // It opens on what the canvas asks with now: a filter somebody works on in the dialog leaves what is picked in the others.
    const now = useCanvasStore.getState().filterValues;
    el.parameters = parameters.map((p) => ({ ...p, defaultValue: shownValue(p, now[p.id] ?? startText(p), dataToday) }));
    el.dataToday = dataToday ?? "";
    return () => {
      clearTimeout(pause);
      el.removeEventListener("valueChange", handler);
      el.removeEventListener("optionsChange", onOptionsChange);
    };
  }, [parameters, ready, setFilterValue, dataToday, connectionId]);

  const hasFilters = parameters.length > 0;
  if (!hasFilters && !editMode) return null;

  return (
    <>
      <div id="parameterBarContainer" className="shrink-0 border-b border-base-300 bg-base-200/20 px-4 py-2">
        <div className="flex min-h-[32px] items-start gap-3">
          {hasFilters && ready && React.createElement("rb-parameters", {
            ref: elRef,
            layout: "bar",
            style: { display: "block", flex: "1 1 0", minWidth: 0 },
          })}
          {!hasFilters && editMode && (
            <div
              id="btnConfigureFilterBar"
              onClick={() => setConfigOpen(true)}
              className="flex items-center gap-2 self-center text-xs font-bold text-base-content cursor-pointer hover:text-primary transition-colors select-none"
            >
              {/* Heroicon: funnel */}
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor" className="w-3.5 h-3.5"><path strokeLinecap="round" strokeLinejoin="round" d="M12 3c2.755 0 5.455.232 8.083.678.533.09.917.556.917 1.096v1.044a2.25 2.25 0 0 1-.659 1.591l-5.432 5.432a2.25 2.25 0 0 0-.659 1.591v2.927a2.25 2.25 0 0 1-1.244 2.013L9.75 21v-6.568a2.25 2.25 0 0 0-.659-1.591L3.659 7.409A2.25 2.25 0 0 1 3 5.818V4.774c0-.54.384-1.006.917-1.096A48.32 48.32 0 0 1 12 3Z" /></svg>
              <span>No dashboard filters. Click to configure.</span>
            </div>
          )}

          {editMode && !settingsIn && (
            <button
              id="btnConfigureFilters"
              onClick={() => setConfigOpen(true)}
              className={`ml-auto shrink-0 p-1 rounded-md transition-colors text-base-content hover:bg-base-200 ${hasFilters ? "" : "self-center"}`}
              title="Configure dashboard filters"
            >
              {/* Heroicon: adjustments-vertical */}
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor" className="w-3.5 h-3.5"><path strokeLinecap="round" strokeLinejoin="round" d="M6 13.5V3.75m0 9.75a1.5 1.5 0 0 1 0 3m0-3a1.5 1.5 0 0 0 0 3m0 3.75V16.5m12-3V3.75m0 9.75a1.5 1.5 0 0 1 0 3m0-3a1.5 1.5 0 0 0 0 3m0 3.75V16.5m-6-9V3.75m0 3.75a1.5 1.5 0 0 1 0 3m0-3a1.5 1.5 0 0 0 0 3m0 9.75V10.5" /></svg>
            </button>
          )}
        </div>
      </div>

      {editMode && (settingsIn
        ? createPortal(<FilterBarConfigPanel open isBeside onClose={() => undefined} drawn={drawn} today={dataToday} />, settingsIn)
        : <FilterBarConfigPanel open={configOpen} onClose={() => setConfigOpen(false)} drawn={drawn} today={dataToday} />)}
    </>
  );
}
