"use client";

// One filter of the dashboard: a line that says what it is, and when it is open what a person decides about it. What is asked first is what
// most people decide; the name it has in SQL and what only some need stand under More options.
import { useState } from "react";
import type { ParamChoice, ParamMeta } from "@/lib/stores/canvas-store";
import type { SchemaInfo } from "@/lib/explore-data/types";
import { isIdColumn } from "@/lib/explore-data/smart-defaults";
import type { SqlDialect } from "@/lib/explore-data/sql-dialects";
import { findTable, tableKey } from "@/lib/explore-data/table-ref";
import { optionsUses } from "@/lib/explore-data/filter-values";
import {
  asId, choiceAs, choicesOf, choicesOfColumn, columnChoicesSql, FILTER_KINDS, filterInWords, isSelect, kindOfFilter, readList, writeList, type Choices, type ColumnChoices, type FilterEntry, type FilterKind,
} from "@/lib/explore-data/filter-kinds";
import { BOX, ButtonsSetting, ColumnSetting, ListSetting, MoreOptions, Setting, SwitchSetting, TextSetting, useTypedBox } from "./parts";
import { ColumnFinder } from "./ColumnFinder";
import { FilterStart } from "./FilterStart";
import { MoveHandle, SortableLine } from "./SortableList";

export interface FilterRowProps {
  entry: FilterEntry;
  params: ParamMeta[];
  schema: SchemaInfo | null | undefined;
  dialect: SqlDialect;
  tablesInUse: string[];
  today: string | undefined;
  /** Its choices as the bar shows them, and why there are none. */
  drawn: ParamChoice[];
  problem?: string;
  isOpen: boolean;
  /** Readers see the filters in the order they have here. */
  canMove: boolean;
  onToggle: () => void;
  onChange: (by: ParamMeta[]) => void;
  onKind: (kind: FilterKind) => void;
  onLabel: (label: string) => void;
  /** Its new name in SQL; false when another filter has it. */
  onRename: (id: string) => boolean;
  onRemove: () => void;
  /** Which widgets it filters, in words, and what can be done about the others. */
  uses: { says: string; more: number; onMore: () => void } | null;
}

export function FilterRow(props: FilterRowProps) {
  const { entry, schema, dialect, drawn, isOpen, canMove, onToggle, onRemove } = props;
  const { param } = entry;
  const choices = choicesOf(param.choices, schema, dialect);
  return (
    <SortableLine item={param.id} canMove={canMove} handleId={`dragFilter-${param.id}`} name={param.label || param.id} id={`filterRow-${param.id}`} className="rounded-lg border border-base-300 bg-base-200/20">
      <div className={`flex items-center ${canMove ? "pl-1.5" : ""}`}>
        <MoveHandle />
        <button id={`btnOpenFilter-${param.id}`} type="button" aria-expanded={isOpen} onClick={onToggle}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs focus-visible:outline-2 focus-visible:outline-primary/60">
          {/* Heroicon: chevron-right */}
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden="true" className={`h-3 w-3 shrink-0 text-base-content/50 transition-transform ${isOpen ? "rotate-90" : ""}`}><path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" /></svg>
          <span className="shrink-0 font-medium text-base-content">{param.label || param.id}</span>
          {!isOpen && <span className="min-w-0 truncate text-base-content/60">{filterInWords(entry, choices, drawn)}</span>}
        </button>
        <button id={`btnRemoveParam-${param.id}`} type="button" title="Take this filter away" aria-label={`Take ${param.label || param.id} away`} onClick={onRemove}
          className="mr-1.5 shrink-0 rounded p-1.5 text-base-content/50 transition-colors hover:bg-error/10 hover:text-error focus-visible:outline-2 focus-visible:outline-primary/60">
          {/* Heroicon: trash */}
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" aria-hidden="true" className="h-3.5 w-3.5"><path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" /></svg>
        </button>
      </div>
      {isOpen && <FilterSettings {...props} choices={choices} />}
    </SortableLine>
  );
}

function FilterSettings({ entry, params, schema, dialect, tablesInUse, today, drawn, problem, onChange, onKind, onLabel, onRename, uses, choices }: FilterRowProps & { choices: Choices }) {
  const { param, to } = entry, { id } = param, kind = kindOfFilter(entry);
  const set = (patch: Partial<ParamMeta>) => onChange([{ ...param, ...patch }, ...(to ? [to] : [])]);
  const isOne = kind === "list" && param.control !== "multiselect";

  const pickMany = (control: string) => {
    if (control === param.control) return;
    const now = param.defaultValue, one = Array.isArray(now) ? now[0] : now;
    set({ control, required: control === "multiselect" ? undefined : param.required, defaultValue: control !== "multiselect" ? one : one === undefined || one === "" ? [] : [one] });
  };
  const mustHave = (required: boolean) => onChange([
    // Where one of the choices is needed, the first of them is there until another one is picked.
    { ...param, required, ...(required && isOne && (param.defaultValue === undefined || param.defaultValue === "") && drawn.length > 0 ? { defaultValue: choiceAs(param.type, drawn[0].value) } : {}) },
    ...(to ? [{ ...to, required }] : []),
  ]);

  return (
    <div id={`filterSettings-${id}`} className="space-y-1.5 px-2.5 pb-2.5">
      <TextSetting id={`inputParamLabel-${id}`} label="Label" value={param.label ?? ""} placeholder={id} onChange={onLabel} />
      <ListSetting id={`selectParamKind-${id}`} label="Asks for" value={kind} options={FILTER_KINDS} onChange={(k) => onKind(k as FilterKind)} />
      {param.control === "dateRange" && !to && (
        <p id={`paramRangeHint-${id}`} className="ml-26 text-[11px] text-warning">Its code asks for two days and there is only one: pick “Dates, from – to”.</p>
      )}
      {kind === "list" && <ListChoices {...{ param, params, schema, dialect, tablesInUse, choices, drawn, problem }} onChange={set} />}
      {kind === "list" && (
        <ButtonsSetting id={`btnParamPick-${id}`} label="Readers pick" value={param.control ?? "select"} onChange={pickMany}
          options={[{ value: "select", label: "One" }, { value: "radio", label: "One, as buttons" }, { value: "multiselect", label: "Several" }]} />
      )}
      <FilterStart key={`${kind}-${param.control}`} entry={entry} drawn={drawn} today={today} onChange={onChange} />
      {uses && (
        <p id={`filterUses-${id}`} className="pt-1 text-[11px] text-base-content/60">
          {uses.says}
          {uses.more > 0 && <>{" "}<button id={`btnFilterMore-${id}`} type="button" onClick={uses.onMore} className="rounded text-primary underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-primary/60">Filter {uses.more} more</button></>}
        </p>
      )}
      <MoreOptions id="moreFilterOptions" changed={param.required ? 1 : 0}>
        <NameSetting id={id} onRename={onRename} />
        {kind !== "yesno" && param.control !== "multiselect" && <SwitchSetting id={`inputParamRequired-${id}`} label={isOne ? "One has to be picked (no “All”)" : "Has to be filled in"} value={param.required === true} onChange={mustHave} />}
        {kind === "number" && (
          <SwitchSetting id={`chkParamWhole-${id}`} label="Whole numbers only" value={param.type === "integer"}
            onChange={(whole) => set({ type: whole ? "integer" : "decimal", ...(whole && typeof param.defaultValue === "number" ? { defaultValue: Math.round(param.defaultValue) } : {}) })} />
        )}
        {kind === "list" && choices.from === "sql" && (
          <ListSetting id={`selectParamType-${id}`} label="The values are" value={param.type} onChange={(type) => set({ type })}
            options={[{ value: "string", label: "Text" }, { value: "integer", label: "Whole numbers" }, { value: "decimal", label: "Numbers" }, { value: "date", label: "Days" }, { value: "boolean", label: "Yes or no" }]} />
        )}
      </MoreOptions>
    </div>
  );
}

/** How SQL names it: `${country}`. */
function NameSetting({ id, onRename }: { id: string; onRename: (id: string) => boolean }) {
  const [isTaken, setTaken] = useState("");
  const { box, problem } = useTypedBox<string>(id, id, (text) => {
    const name = asId(text.trim());
    return !text.trim() ? { is: "unfinished" } : name !== text.trim() ? { is: "wrong", why: "Letters, digits and _, and a letter first" } : { is: "value", value: name };
  }, (name) => setTaken(name === id || onRename(name) ? "" : name));
  return (
    <Setting id={`inputParamId-${id}`} label="Name in SQL" problem={problem || (isTaken ? `“${isTaken}” is another filter already` : undefined)}>
      <span aria-hidden="true" className="text-xs text-base-content/50">{"${"}</span>
      <input id={`inputParamId-${id}`} type="text" spellCheck={false} {...box} className={`${BOX} font-mono`} />
      <span aria-hidden="true" className="text-xs text-base-content/50">{"}"}</span>
    </Setting>
  );
}

const FROM: { value: "column" | "own" | "sql"; label: string }[] = [{ value: "column", label: "A column" }, { value: "own", label: "My own" }, { value: "sql", label: "SQL" }];

/** What there is to pick from: the values of a column, a list of one's own, or what SQL answers. */
function ListChoices({ param, params, schema, dialect, tablesInUse, choices, drawn, problem, onChange }: {
  param: ParamMeta; params: ParamMeta[]; schema: SchemaInfo | null | undefined; dialect: SqlDialect; tablesInUse: string[]; choices: Choices; drawn: ParamChoice[]; problem?: string;
  onChange: (patch: Partial<ParamMeta>) => void;
}) {
  const { id } = param;
  const [asked, setAsked] = useState<"column" | "own" | "sql" | null>(null);
  const from = asked ?? (choices.from === "nothing" ? (schema?.tables.length ? "column" : "own") : choices.from);
  const none = param.control === "multiselect" ? [] : undefined;
  const pickFrom = (next: "column" | "own" | "sql") => {
    if (next === from) return;
    setAsked(next);
    // What the bar offers now is what a list of one's own begins with.
    if (next === "own" && choices.from !== "own" && drawn.length > 0 && drawn.length <= 50) onChange({ choices: drawn.filter((c) => String(c.value ?? "") !== "") });
  };
  const own = (text: string) => {
    const list = readList(text);
    const kept = (v: unknown) => list.choices.find((c) => String(c.value) === String(v ?? ""))?.value;
    onChange({ choices: list.choices.length > 0 ? list.choices : undefined, type: list.type,
      defaultValue: Array.isArray(param.defaultValue) ? param.defaultValue.map(kept).filter((v) => v !== undefined) : kept(param.defaultValue) });
  };
  const column = (pick: ColumnChoices, type?: string) => onChange({ choices: columnChoicesSql(pick, dialect), ...(type ? { type, defaultValue: none } : {}) });
  const pick = choices.from === "column" ? choices.pick : undefined;
  const table = pick && schema ? findTable(schema, pick.table) : undefined;
  const reads = isSelect(param.choices) ? optionsUses(param.choices, params, id) : [];

  return (
    <>
      <ButtonsSetting id={`btnParamChoices-${id}`} label="Choices from" value={from} options={FROM} onChange={pickFrom} />
      {from === "column" && (
        <Setting id={`btnParamColumn-${id}`} label="Column">
          <ColumnFinder schema={schema} inUse={tablesInUse} ask="Find a column by its name" onPick={(c, t) => {
            setAsked(null);
            const { pick: next, type } = choicesOfColumn(c, t, schema!);
            column(next, type);
          }}>
            <button id={`btnParamColumn-${id}`} type="button" role="combobox" aria-expanded={false} className={`${BOX} flex items-center gap-1 text-left`}>
              <span className={`min-w-0 flex-1 truncate ${pick ? "" : "text-base-content/60"}`}>{pick ? `${tableKey(pick.table)}.${pick.column}` : "Pick a column"}</span>
              {/* Heroicon: chevron-up-down */}
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-base-content/50"><path strokeLinecap="round" strokeLinejoin="round" d="M8.25 15 12 18.75 15.75 15m-7.5-6L12 5.25 15.75 9" /></svg>
            </button>
          </ColumnFinder>
        </Setting>
      )}
      {from === "column" && pick && table && (pick.shown || isIdColumn(pick.column, table)) && (
        <ColumnSetting id={`selectParamShown-${id}`} label="Shown as" value={pick.shown} none={`The ${pick.column} itself`} columns={table.columns.filter((c) => c.columnName !== pick.column)}
          onChange={(shown) => column({ ...pick, shown })} />
      )}
      {from === "own" && <OwnList id={`inputParamOptions-${id}`} value={Array.isArray(param.choices) ? writeList(param.choices) : ""} onChange={own} />}
      {from === "sql" && <SqlChoices id={`inputParamOptions-${id}`} value={typeof param.choices === "string" ? param.choices : ""} problem={problem} onChange={(sql) => onChange({ choices: sql.trim() ? sql : undefined })} />}
      {reads.length > 0 && (
        <p id={`paramOptionsUses-${id}`} className="ml-26 text-[11px] text-base-content/60">
          Asked again when {reads.map((r) => params.find((p) => p.id === r)?.label || r).join(", ")} changes. Give each condition with a filter a line of its own: it is left out while that filter is empty.
        </p>
      )}
    </>
  );
}

function OwnList({ id, value, onChange }: { id: string; value: string; onChange: (text: string) => void }) {
  const { box } = useTypedBox(value, value, (text) => ({ is: "value", value: writeList(readList(text).choices) }), onChange);
  return (
    <>
      <Setting id={id} label="Choices"><input id={id} type="text" placeholder="Low, Normal, High" {...box} className={BOX} /></Setting>
      <p className="ml-26 text-[11px] text-base-content/60">Commas between them. DE=Germany shows Germany and asks for DE.</p>
    </>
  );
}

function SqlChoices({ id, value, problem, onChange }: { id: string; value: string; problem?: string; onChange: (sql: string) => void }) {
  const [text, setText] = useState(value);
  const [last, setLast] = useState(value);
  if (last !== value) { setLast(value); setText(value); }
  const done = () => { if (text !== value) onChange(text); };
  return (
    <Setting id={id} label="SQL" problem={problem}>
      <textarea id={id} rows={3} aria-invalid={problem ? true : undefined} spellCheck={false} value={text} placeholder={"SELECT customer_id, name\nFROM customers\nORDER BY name"} title="The first column is the value, a second one the words its reader sees."
        onChange={(e) => setText(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) done(); }} className={`${BOX} font-mono ${problem ? "border-error" : ""}`} />
    </Setting>
  );
}
