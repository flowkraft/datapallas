"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useEscape } from "@/lib/hooks/use-escape";
import { asDerivedWrite, linksFor, useCanvasStore, type ParamChoice, type ParamMeta, type VisualQuery } from "@/lib/stores/canvas-store";
import { fetchDslExample } from "@/lib/explore-data/ai-prompt-builder";
import {
  asKind, entriesOf, filterOfKind, filterOnColumn, freeId, idOfLabel, kindOfFilter, rangeToIdOf, replaced, FILTER_KINDS, type FilterEntry, type FilterKind,
} from "@/lib/explore-data/filter-kinds";
import { columnIn, columnOf, isSameColumn, renamedBetween, renamedChoices, renamedIn, widgetsReading, widgetsToFilter, withColumn, withCondition, filtersAfter, withoutFilter, type FilterColumn } from "@/lib/explore-data/filter-uses";
import { cubeBindableMembers } from "@/lib/explore-data/cube-selection";
import { isProven } from "@/lib/explore-data/link-proof";
import { ask, askOfCube, follow as followInQuestion, NO_FIELDS } from "@/lib/explore-data/question-clicks";
import { tablesInUse } from "@/lib/explore-data/question-sides";
import { dialectFor } from "@/lib/explore-data/sql-dialects";
import { refForTable, tableKey } from "@/lib/explore-data/table-ref";
import { useConnectionSchema } from "@/lib/explore-data/use-connection-schema";
import { useConnectionType } from "@/lib/explore-data/use-connection-type";
import { useCubeFiles } from "@/lib/explore-data/use-cubes";
import { drawsData } from "@/lib/explore-data/widget-settings";
import { parseDsl, serializeDsl, type CodeProblem } from "@/lib/rb-api";
import { CodeEditor, CodeToggle } from "./CodeEditor";
import { ColumnFinder } from "./ColumnFinder";
import { SortableList } from "./SortableList";
import { DslHelpDialog } from "./DslHelpDialog";
import { DslExampleDialog } from "./DslExampleDialog";
import { FilterRow } from "./FilterRow";

/**
 * ============================================================================
 * 📖 LLM / AI ASSISTANTS — READ FIRST
 *
 *   bkend/server/src/main/java/com/flowkraft/reporting/dsl/common/
 *     DSLPrinciplesReadme.java
 *
 * Especially Principle 4: this panel mutates the canonical Map at
 * `CanvasState.parametersConfig` directly — no parallel local params state,
 * no debounced bidirectional sync. The DSL editor pane is a derived view:
 * /api/dsl/reportparameters/serialize on open, /parse on save → setParametersConfig.
 * ============================================================================
 */

/** What the bar shows of a filter: its choices, and what the database said when it could not name them. */
export type Drawn = Record<string, { choices: ParamChoice[]; problem?: string }>;

interface FilterBarConfigPanelProps {
  open: boolean;
  onClose: () => void;
  drawn: Drawn;
  /** The day relative dates count from. */
  today: string | undefined;
}

const namesOf = ({ param, to }: FilterEntry): string[] => [param.id, ...(to ? [to.id] : [])];

/** The filters of the dashboard: a list of them, one open at a time, and the same as code. */
export function FilterBarConfigPanel({ open, onClose, drawn, today }: FilterBarConfigPanelProps) {
  const parametersConfig    = useCanvasStore((s) => s.parametersConfig);
  const setParametersConfig = useCanvasStore((s) => s.setParametersConfig);
  const updateWidgetDataSource = useCanvasStore((s) => s.updateWidgetDataSource);
  const widgets             = useCanvasStore((s) => s.widgets);
  const connectionId        = useCanvasStore((s) => s.connectionId);
  const schema = useConnectionSchema();
  const { connectionType } = useConnectionType(connectionId);
  const dialect = dialectFor(connectionType);

  // What the fields of the cubes in use show: a filter about one of those columns narrows the cube too.
  const cubeFiles = useCubeFiles(open ? widgets.flatMap((w) => w.dataSource?.visualQuery?.cubeId ?? []) : []);
  const fieldsOf = ({ cubeId = "", cubeName }: VisualQuery) => cubeBindableMembers(cubeFiles[cubeId]?.config ?? null, cubeName || cubeFiles[cubeId]?.name || "");
  const linksNow = () => linksFor(useCanvasStore.getState());
  /** The widgets that could follow it, also by a link to the table that has the column. */
  const toFilter = (entry: FilterEntry, column: FilterColumn) => widgetsToFilter(entry, column, useCanvasStore.getState().widgets, fieldsOf, schema?.defaultSchema, linksNow())
    .filter((next) => !("reach" in next && next.reach) || isProven(connectionId, next.reach) !== false);

  const params = parametersConfig?.parameters ?? [];
  const entries = entriesOf(params);
  /** The filters from now on. `names`: the new name of each that got one. */
  const write = (parameters: ParamMeta[], names: Record<string, string> = {}) => setParametersConfig(filtersAfter(parametersConfig, parameters, names, schema, dialect));

  /** The filter that is open, by its place: its name changes while its label is typed. */
  const [openAt, setOpenAt] = useState<number | null>(null);
  useEffect(() => { if (open) setOpenAt(useCanvasStore.getState().parametersConfig?.parameters?.length === 1 ? 0 : null); }, [open]);

  /** Which line each filter is, once they were moved: it stays the same one in another place and under another name. */
  const [lines, setLines] = useState<number[]>([]);
  const lineOf = (i: number) => lines[i] ?? i;

  const [dslOpen,        setDslOpen]        = useState(false);
  const [dslText,        setDslText]        = useState<string>("");
  const [dslProblems,    setDslProblems]    = useState<CodeProblem[]>([]);
  const [aiOpen,         setAiOpen]         = useState(false);
  const [exampleOpen,    setExampleOpen]    = useState(false);
  const [example,        setExample]        = useState<string | null>(null);
  const [loadingExample, setLoadingExample] = useState(false);

  const handleShowExample = useCallback(async () => {
    if (example !== null) { setExampleOpen(true); return; }
    setLoadingExample(true);
    try {
      const text = await fetchDslExample("filter-bar");
      setExample(text || "// No example available");
    } catch (err) {
      setExample(`// Failed to load example: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setLoadingExample(false);
      setExampleOpen(true);
    }
  }, [example]);

  /** What was typed and not read yet, and the parameters the text on screen stands for. */
  const unread = useRef<string | null>(null);
  const textStandsFor = useRef<string | null>(null);
  const parseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The reading that is under way: "Done" pressed meanwhile waits for its answer. */
  const reading = useRef<{ text: string; isRight: Promise<boolean> } | null>(null);

  /** Whoever goes away has what they typed read, and the questions let go of the filters their code has no more: not before, for a line that
   *  is moved is gone for a moment. */
  const goneByCode = useRef(new Set<string>());
  const close = () => {
    void readDsl().then(() => {
      const has = new Set(useCanvasStore.getState().parametersConfig?.parameters.map((p) => p.id));
      const gone = [...goneByCode.current].filter((name) => !has.has(name));
      goneByCode.current.clear();
      if (gone.length > 0) forget(gone);
    });
    onClose();
  };
  useEscape(open, close);

  // The text is written from the parameters when it is opened, and again when they are changed in the form above.
  const paramsJson = JSON.stringify(params);
  useEffect(() => {
    if (!dslOpen || textStandsFor.current === paramsJson) return;
    let cancelled = false;
    serializeDsl("reportparameters", { parameters: JSON.parse(paramsJson) }).then(
      (dslCode) => { if (!cancelled) { textStandsFor.current = paramsJson; unread.current = null; setDslText(dslCode); setDslProblems([]); } },
      (e) => { if (!cancelled) setDslProblems([{ line: 0, word: "", message: `The code cannot be shown: ${e instanceof Error ? e.message : String(e)}` }]); },
    );
    return () => { cancelled = true; };
  }, [dslOpen, paramsJson]);

  /** Reads what was typed: the parameters, when it is right. Answers whether it is. */
  const readDsl = async (): Promise<boolean> => {
    if (parseTimer.current) clearTimeout(parseTimer.current);
    const text = unread.current;
    if (text === null) return dslProblems.length === 0;
    if (reading.current?.text !== text) reading.current = { text, isRight: read(text).finally(() => { reading.current = null; }) };
    return reading.current.isRight;
  };
  const read = async (text: string): Promise<boolean> => {
    const { parameters = [], problems } = await parseDsl("reportparameters", text);
    if (unread.current !== text) return false; // more was typed meanwhile
    unread.current = null;
    setDslProblems(problems);
    if (problems.length > 0) return false;
    textStandsFor.current = JSON.stringify(parameters);
    const names = renamedBetween(params, parameters);
    write(parameters, names);
    renameInQuestions(names);
    params.forEach((p) => { if (!names[p.id]) goneByCode.current.add(p.id); });
    return true;
  };

  const handleDslChange = (text: string) => {
    setDslText(text);
    unread.current = text;
    if (parseTimer.current) clearTimeout(parseTimer.current);
    parseTimer.current = setTimeout(() => void readDsl(), 750);
  };

  /** Who is done with wrong code still open is told so, instead of finding out on the dashboard. */
  const done = async () => { if (!dslOpen || await readDsl()) close(); };

  /* What a person does to a filter is one step, with what follows from it in the questions that read it. */

  /** What follows from it in one question. The server writes the SQL of a cube, so that one is there a moment later. */
  const askAfter = (id: string, { kind, cubeId }: VisualQuery, as: (now: VisualQuery) => Partial<VisualQuery>) => {
    if (kind === "cube") void askOfCube(id, (now) => ({ ...now, ...as(now) }), cubeFiles[cubeId ?? ""]?.config, false);
    else ask(id, as);
  };

  /** The questions by clicks that read these filters go on without them. SQL and scripts are a person's own words: they say what they miss. */
  const forget = (names: string[]) => asDerivedWrite(() => {
    for (const { id, dataSource } of widgetsReading(names, useCanvasStore.getState().widgets)) {
      if (dataSource?.mode !== "visual" || !dataSource.visualQuery) continue;
      askAfter(id, dataSource.visualQuery, (now) => withoutFilter(now, names));
    }
  });

  const change = (entry: FilterEntry, by: ParamMeta[]) => {
    const parameters = replaced(params, entry, by), name = entry.param.id;
    write(parameters);
    const inQuestions = (as: (now: VisualQuery) => Partial<VisualQuery>) => asDerivedWrite(() => {
      for (const { id, dataSource } of widgetsReading([name], widgets)) if (dataSource?.mode === "visual" && dataSource.visualQuery) askAfter(id, dataSource.visualQuery, as);
    });
    // One value is compared, several are looked up.
    const isMany = by[0].control === "multiselect";
    if (isMany !== (entry.param.control === "multiselect")) inQuestions((now) => withCondition(now, name, isMany));
    // The values of another column are looked for in that one, by every question that has it: as if the filter were new.
    const on = columnOf(entry, parametersConfig?.columns, schema, dialect), next = columnOf({ param: by[0] }, filtersAfter(parametersConfig, parameters, {}, schema, dialect).columns, schema, dialect);
    if (!on || !next || isSameColumn(on, next)) return;
    const after = { param: by[0], to: by[1] };
    inQuestions((now) => withColumn(now, after, on, next, fieldsOf(now), schema?.defaultSchema, linksNow()));
    follow(after, next);
  };

  const changeKind = (entry: FilterEntry, kind: FilterKind) => {
    if (kind === kindOfFilter(entry)) return;
    const others = params.filter((p) => p !== entry.param && p !== entry.to);
    const by = asKind(entry, kind).map((p) => ({ ...p, id: others.some((o) => o.id === p.id) ? freeId(p.id, others) : p.id }));
    write(replaced(params, entry, by), { [entry.param.id]: by[0].id });
    forget(namesOf(entry).filter((name) => !by.some((p) => p.id === name)));
  };

  /** Every question that reads a filter reads it by its new name, SQL and scripts too. */
  const renameInQuestions = (names: Record<string, string>) => asDerivedWrite(() => {
    for (const w of widgetsReading(Object.keys(names), widgets)) updateWidgetDataSource(w.id, renamedIn(w.dataSource!, names));
  });

  /** Another name in SQL: every question and every choice that reads the filter reads it by the new one. */
  const rename = (entry: FilterEntry, id: string): boolean => {
    const from = namesOf(entry);
    // Of a period the first day carries the name, and its last day follows.
    const start = entry.to ? (rangeToIdOf(id) ? id : `${id}_from`) : id;
    const now = [start, ...(entry.to ? [rangeToIdOf(start)!] : [])];
    if (params.some((p) => !from.includes(p.id) && now.some((n) => n.toLowerCase() === p.id.toLowerCase()))) return false;
    const names = Object.fromEntries(from.map((name, i) => [name, now[i]]));
    write(renamedChoices(params, names).map((p) => (names[p.id] ? { ...p, id: names[p.id] } : p)), names);
    renameInQuestions(names);
    return true;
  };

  /** The name in SQL follows the label for as long as nothing reads the filter and nobody gave it another one. */
  const relabel = (entry: FilterEntry, label: string) => {
    const { param, to } = entry;
    const others = params.filter((p) => p !== param && p !== to);
    const base = to ? param.id.replace(/(From|_from)$/, "") : param.id, follows = idOfLabel(param.label ?? "");
    const isAuto = (base === follows || new RegExp(`^${follows}_\\d+$`).test(base)) && widgetsReading(namesOf(entry), widgets).length === 0;
    const id = isAuto ? freeId(idOfLabel(label), others) : base;
    const named = !isAuto ? [param, ...(to ? [to] : [])] : to ? [{ ...param, id: `${id}_from` }, { ...to, id: `${id}_to` }] : [{ ...param, id }];
    write(replaced(params, entry, [{ ...named[0], label }, ...named.slice(1)]), { [param.id]: named[0].id });
  };

  const add = (added: ParamMeta[], column?: FilterColumn) => {
    const { parameters, columns } = filtersAfter(parametersConfig, [...params, ...added], {}, schema, dialect);
    const own = column && { [added[0].id]: { table: column.tables[0], column: column.column } };
    setParametersConfig({ parameters, ...(columns || own ? { columns: { ...columns, ...own } } : {}) });
    setOpenAt(entries.length);
    if (column) follow({ param: added[0], to: added[1] }, column);
  };

  /** The questions on this column ask for what the filter says. */
  const follow = (entry: FilterEntry, column: FilterColumn) => asDerivedWrite(() => {
    for (const next of toFilter(entry, column)) {
      if ("condition" in next) { followInQuestion(next); continue; }
      const query = widgets.find((w) => w.id === next.widgetId)!.dataSource!.visualQuery!;
      askAfter(next.widgetId, query, (now) => ({ cubeSelection: { ...(now.cubeSelection ?? NO_FIELDS), paramBindings: [...(now.cubeSelection?.paramBindings ?? []), next.binding] } }));
    }
  });

  /** Readers see the filters in this order. One that is open stays open. */
  const reorder = (ids: string[]) => {
    const inOrder = ids.map((id) => entries.find((entry) => entry.param.id === id)!);
    write(inOrder.flatMap(({ param, to }) => (to ? [param, to] : [param])));
    setLines(inOrder.map((entry) => lineOf(entries.indexOf(entry))));
    if (openAt !== null) setOpenAt(inOrder.indexOf(entries[openAt]));
  };

  const remove = (entry: FilterEntry) => {
    write(replaced(params, entry, []));
    forget(namesOf(entry));
    setOpenAt(null);
    setLines([]);
  };

  const withData = widgets.filter((w) => drawsData(w.type) && w.dataSource);
  const usesOf = (entry: FilterEntry) => {
    if (withData.length === 0) return null;
    const many = widgetsReading(namesOf(entry), withData).length;
    const column = columnOf(entry, parametersConfig?.columns, schema, dialect);
    const says = many === 0 ? "It filters no widget yet: a condition in a widget's Data tab can take its value from it." : `It filters ${many === withData.length ? (many === 1 ? "the widget" : `all ${many} widgets`) : `${many} of ${withData.length} widgets`}.`;
    return { says, more: column ? toFilter(entry, column).length : 0, onMore: () => { if (column) follow(entry, column); } };
  };
  const readTables = tablesInUse(widgets, schema, connectionType);

  if (!open) return null;

  return (
    <>
      {/* Backdrop */}
      <div id="overlayFilterBarConfig" className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px]" onClick={close} />

      {/* Modal */}
      {/* The wrapper lets clicks through to the backdrop; only the dialog itself takes them. */}
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
        <div
          id="dlgFilterBarConfig"
          role="dialog"
          aria-modal="true"
          aria-label="Dashboard filters"
          className="pointer-events-auto bg-base-100 border border-base-300 ring-1 ring-border/60 rounded-xl shadow-2xl w-full max-w-xl max-h-[85vh] flex flex-col"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-base-300 shrink-0">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-base-content">Dashboard filters</span>
            </div>
            <button id="btnCloseFilterConfig" onClick={close} className="p-1 rounded-md text-base-content/60 hover:bg-base-200 transition-colors">
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-4 h-4"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" /></svg>
            </button>
          </div>

          {/* Body — scrollable */}
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">

            <div className="space-y-1.5">
              <SortableList id="filterList" items={entries.map((entry) => entry.param.id)} onMove={reorder}>
                {entries.map((entry, i) => (
                  <FilterRow
                    key={lineOf(i)} entry={entry} params={params} schema={schema} dialect={dialect} tablesInUse={readTables} today={today}
                    drawn={drawn[entry.param.id]?.choices ?? []} problem={drawn[entry.param.id]?.problem}
                    isOpen={openAt === i} canMove={entries.length > 1} onToggle={() => setOpenAt(openAt === i ? null : i)}
                    onChange={(by) => change(entry, by)} onKind={(kind) => changeKind(entry, kind)} onLabel={(label) => relabel(entry, label)}
                    onRename={(id) => rename(entry, id)} onRemove={() => remove(entry)} uses={openAt === i ? usesOf(entry) : null}
                  />
                ))}
              </SortableList>
              <ColumnFinder schema={schema} inUse={readTables} ask="What do readers filter by?"
                onPick={(column, table) => add(filterOnColumn(column, table, schema!, dialect, params), columnIn(tableKey(refForTable(table, schema!)), column.columnName, schema))}
                below={(close) => (
                  <div className="flex flex-wrap items-center gap-1 text-[11px] text-base-content/60">
                    Or ask for
                    {FILTER_KINDS.filter((k) => k.value !== "moment").map((k) => (
                      <button key={k.value} id={`btnAddFilter-${k.value}`} type="button" onClick={() => { close(); add(filterOfKind(k.value, params)); }}
                        className="rounded border border-base-300 px-1.5 py-0.5 text-base-content/80 hover:bg-base-200 focus-visible:outline-2 focus-visible:outline-primary/60">{k.label}</button>
                    ))}
                  </div>
                )}>
                <button id="btnAddParameter" type="button" className="flex items-center gap-1.5 rounded px-1 py-1 text-xs text-base-content/70 transition-colors hover:text-base-content focus-visible:outline-2 focus-visible:outline-primary/60">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" aria-hidden="true" className="h-3.5 w-3.5"><path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" /></svg>
                  Add a filter
                </button>
              </ColumnFinder>
            </div>

            {/* The same filters as code. */}
            <div className="pt-2 border-t border-base-300/50 space-y-2">
              <div className="flex items-center justify-between">
                <CodeToggle id="btnFilterDslToggle" isOpen={dslOpen} onToggle={() => setDslOpen((v) => !v)} isWrong={dslProblems.length > 0}>Customize with DSL (Parameters)</CodeToggle>
                {dslOpen && (
                  <button
                    id="btnShowFilterDslExample"
                    onClick={handleShowExample}
                    disabled={loadingExample}
                    className="text-[10px] text-primary hover:underline disabled:opacity-50"
                  >
                    {loadingExample ? "Loading…" : "Show Example"}
                  </button>
                )}
              </div>

              {dslOpen && (
                <>
                  <div id="filterDslEditorContainer" className="space-y-2">
                    <CodeEditor id="filterDslEditorInput" problemsId="filterDslProblems" label="Parameters DSL" text={dslText} onChange={handleDslChange}
                      problems={dslProblems} meanwhile="Until this is right, the filters stay as they were." />
                  </div>

                  {/* Heroicon: sparkles */}
                  <button
                    id="btnAiHelpFilters"
                    onClick={() => setAiOpen(true)}
                    className="flex items-center gap-1.5 px-2 py-1.5 rounded-md text-xs font-medium border border-base-300 bg-base-100 hover:bg-base-200 text-base-content transition-colors w-full justify-center"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-3.5 h-3.5 text-violet-500"><path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09ZM18.259 8.715 18 9.75l-.259-1.035a3.375 3.375 0 0 0-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 0 1 2.455 2.456ZM16.5 20.25l-.259 1.035a3.375 3.375 0 0 1-2.455 2.456L12.75 24l1.036-.259a3.375 3.375 0 0 0 2.455-2.456l.259-1.035Z" /></svg>
                    Hey AI, Help Me…
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end px-5 py-3 border-t border-base-300 shrink-0">
            <button
              id="btnDoneFilters"
              onClick={done}
              className="px-4 py-1.5 rounded-md text-sm font-medium bg-primary text-primary-content hover:bg-primary/90 transition-colors"
            >
              Done
            </button>
          </div>
        </div>
      </div>

      <DslHelpDialog
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        componentType="filter-bar"
        currentDsl={dslText}
        columns={[]}
        sampleData={[]}
      />

      <DslExampleDialog
        open={exampleOpen}
        onClose={() => setExampleOpen(false)}
        componentType="filter-bar"
        example={example ?? ""}
      />
    </>
  );
}
