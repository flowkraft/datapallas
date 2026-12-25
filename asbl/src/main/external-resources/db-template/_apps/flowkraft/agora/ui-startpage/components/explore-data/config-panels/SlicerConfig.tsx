"use client";

import { useState } from "react";
import type { WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import { useCanvasStore } from "@/lib/stores/canvas-store";
import type { WidgetFacts } from "@/lib/explore-data/widget-data";
import { writerOfPicks } from "@/lib/explore-data/cell-format";
import { nameForReader } from "@/lib/explore-data/column-titles";
import { SLICER_MAX_VALUES, type SlicerDslOptions } from "@/lib/explore-data/dsl-sync/slicer-mapping";
import { listing } from "@/lib/explore-data/slicer-filters";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { BOX, ColumnSetting, ListSetting, MoreOptions, NumberSetting, Setting, SwitchSetting, TextSetting } from "./parts";

/**
 * ============================================================================
 * 📖 LLM / AI ASSISTANTS — READ FIRST
 *
 *   bkend/server/src/main/java/com/flowkraft/reporting/dsl/common/
 *     DSLPrinciplesReadme.java
 *
 * Especially Principle 4: every UI gesture in this Display tab panel mutates
 * the canonical DSL Map at displayConfig.dslConfig.
 * ============================================================================
 */

type Kind = "text" | "date" | "number";

/** So many are picked from one by one, also when they are days or numbers: the months of a year, the scores from 1 to 5. */
const FEW = 12;

const ORDERS: Record<Kind, [up: string, down: string]> = { text: ["A to Z", "Z to A"], date: ["Oldest first", "Newest first"], number: ["Smallest first", "Largest first"] };

interface SlicerConfigProps {
  config: WidgetDisplayConfig;
  facts: WidgetFacts;
  /** The tables this slicer reads, for the one line that says what it filters. */
  tables: string[];
  onChange: (config: WidgetDisplayConfig) => void;
}

export function SlicerConfig({ config, facts, tables, onChange }: SlicerConfigProps) {
  const map = (config.dslConfig as SlicerDslOptions | undefined) ?? {};
  const set = (patch: Partial<SlicerDslOptions>) =>
    onChange({ ...config, dslConfig: Object.fromEntries(Object.entries({ ...map, ...patch }).filter(([, v]) => v !== undefined)) });

  const { field } = map;
  const dates = new Set(facts.shape.dims.filter((d) => d.kind === "temporal").map((d) => d.name));
  const numbers = new Set(facts.numbers.map((c) => c.columnName));
  const kind: Kind = field && dates.has(field) ? "date" : field && numbers.has(field) ? "number" : "text";
  // What has few values and names something comes first. A slicer without its column is none: the line is always there.
  const names = facts.dims.filter((c) => !dates.has(c.columnName));
  const [columns, others] = names.length > 1 ? [names, facts.columns.filter((c) => !names.includes(c))] : [facts.columns, []];

  const values = field ? Array.from(new Set(facts.rows.map((r) => r[field]).filter((v) => v !== null && v !== undefined).map(String))) : [];
  const isSingle = map.control === "select";
  const start = ([map.defaultValue ?? []].flat() as unknown[]).map(String).slice(0, isSingle ? 1 : undefined);
  const [up, down] = ORDERS[kind];
  const changed = [map.sort, map.showCount || undefined, map.maxValues].filter((v) => v !== undefined).length;

  return (
    <div id="configPanel-slicer" className="space-y-1.5">
      <ColumnSetting id="selectSlicerField" label="Column" value={field} columns={columns} others={others} onChange={(v) => onChange(listing(config, v))} />
      {field && kind !== "text" && values.length > FEW && <SingleValues kind={kind} />}
      {field && (
        <>
          <TextSetting id="inputSlicerLabel" label="Title" value={map.label ?? ""} placeholder={nameForReader(field)} onChange={(v) => set({ label: v || undefined })} />
          <SwitchSetting id="chkSlicerMultiSelect" label="Several values at once" value={!isSingle}
            onChange={(on) => set({ control: on ? undefined : "select", ...(!on && start.length > 1 ? { defaultValue: start.slice(0, 1) } : {}) })} />
          <StartValues picked={start} values={values} isSingle={isSingle} isCut={values.length >= (map.maxValues ?? SLICER_MAX_VALUES)} write={writerOfPicks(field, values)}
            onChange={(v) => set({ defaultValue: v.length > 0 ? v : undefined })} />
          <p id="txtSlicerRole" className="text-[11px] text-base-content/60">Filters every widget built on {tables.join(" or ") || "the same table"}, or on a table that is linked with it.</p>
          <MoreOptions changed={changed}>
            <ListSetting id="selectSlicerSort" label="Order" value={map.sort ?? "asc"} onChange={(v) => set({ sort: v === "asc" ? undefined : v })}
              options={[{ value: "asc", label: up }, { value: "desc", label: down }, { value: "count_desc", label: "Most rows first" }, { value: "none", label: "As the data comes" }]} />
            <SwitchSetting id="chkSlicerShowCount" label="Number of rows beside each value" value={map.showCount === true} onChange={(on) => set({ showCount: on || undefined })} />
            <NumberSetting id="inputSlicerMaxValues" label="Values at most" value={map.maxValues} placeholder={String(SLICER_MAX_VALUES)}
              rules={{ whole: true, atLeast: 1 }} onChange={(v) => set({ maxValues: v })} />
          </MoreOptions>
        </>
      )}
    </div>
  );
}

/** A date or a number is seldom picked value by value: the filter bar has what a person looks for. */
function SingleValues({ kind }: { kind: "date" | "number" }) {
  return (
    <p id="txtSlicerSingleValues" className="rounded-md bg-base-200/60 px-2 py-1.5 text-[11px] text-base-content/70">
      A slicer lists every {kind} by itself. To pick a range, from … to …,{" "}
      <button id="btnSlicerUseFilterBar" type="button" onClick={() => useCanvasStore.getState().setFilterSettingsOpen(true)}
        className="rounded underline decoration-base-content/30 underline-offset-2 hover:text-base-content focus-visible:outline-2 focus-visible:outline-primary/60">use the filter bar</button>.
    </p>
  );
}

/** What is picked when the dashboard opens, chosen from the values the column has. */
function StartValues({ picked, values, isSingle, isCut, write, onChange }: {
  picked: string[]; values: string[]; isSingle: boolean;
  /** True when the column may have more values than are listed. */
  isCut: boolean;
  write: (value: string) => string; onChange: (picked: string[]) => void;
}) {
  const [isOpen, setOpen] = useState(false);
  // One the data does not have any more stays in the list, or nobody could take it out.
  const gone = picked.filter((v) => !values.includes(v));
  const toggle = (value: string) => {
    if (isSingle) setOpen(false);
    onChange(picked.includes(value) ? picked.filter((v) => v !== value) : isSingle ? [value] : [...values, ...gone].filter((v) => v === value || picked.includes(v)));
  };
  return (
    <Setting id="btnSlicerStart" label="Starts with" problem={gone.length > 0 && !isCut && values.length > 0 ? `${gone.map(write).join(", ")}: not in the data any more` : undefined}>
      <Popover open={isOpen} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button id="btnSlicerStart" type="button" role="combobox" aria-expanded={isOpen} disabled={values.length === 0 && picked.length === 0}
            title={picked.length > 0 ? picked.map(write).join(", ") : "What is picked when the dashboard opens"} className={`${BOX} flex items-center gap-1 text-left`}>
            <span className={`min-w-0 flex-1 truncate ${picked.length > 0 ? "" : "text-base-content/60"}`}>{picked.length > 0 ? picked.map(write).join(", ") : "Nothing picked"}</span>
            {/* Heroicon: chevron-down */}
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" aria-hidden="true" className="h-3 w-3 shrink-0 text-base-content/50"><path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" /></svg>
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-60 p-0" align="end">
          <Command>
            {values.length > 10 && <CommandInput placeholder="Search" />}
            <CommandList>
              <CommandEmpty>No such value.</CommandEmpty>
              {[...gone, ...values].map((v) => (
                <CommandItem key={v} value={v} keywords={[write(v)]} onSelect={() => toggle(v)} aria-current={picked.includes(v) || undefined} className="flex items-center gap-2">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden="true" className={`h-4 w-4 shrink-0 ${picked.includes(v) ? "" : "invisible"}`}><path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" /></svg>
                  <span id={`itemSlicerStart-${v}`} className={`min-w-0 flex-1 break-words ${values.includes(v) ? "" : "text-base-content/50 line-through"}`}>{write(v)}</span>
                </CommandItem>
              ))}
            </CommandList>
          </Command>
          {isCut && <p className="border-t border-base-300 px-2 py-1 text-[11px] text-base-content/60">The first {values.length} values of the column.</p>}
        </PopoverContent>
      </Popover>
    </Setting>
  );
}
