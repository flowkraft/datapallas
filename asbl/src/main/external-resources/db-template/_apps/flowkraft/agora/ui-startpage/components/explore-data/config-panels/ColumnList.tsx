"use client";

// The columns of a table or a record: their order, and the way to the settings of each. Which ones there are is chosen in the Data tab;
// the answer of SQL or a script is shown and hidden here (`shown-columns.ts`).
import { useState } from "react";
import { IconEye, IconEyeSlash } from "@/components/shared/Icons";
import { titleOfColumn, type ColumnSettingsMap } from "@/lib/explore-data/column-settings";
import { shownColumns, withColumnOrder, withHidden, type ShownColumn } from "@/lib/explore-data/shown-columns";
import type { WidgetFacts } from "@/lib/explore-data/widget-data";
import { useCanvasStore, type WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import { MoveHandle, SortableLine, SortableList } from "./SortableList";

/** So many are hidden one by one, and from `MANY` on a person looks for a column rather than at all of them. */
const FEW = 8;
const MANY = 20;
const SMALL_BUTTON = "rounded px-1 text-[11px] text-base-content/60 hover:text-base-content focus-visible:outline-2 focus-visible:outline-primary/60";

interface ColumnListProps {
  type: "tabulator" | "detail";
  config: WidgetDisplayConfig;
  facts: WidgetFacts;
  onChange: (config: WidgetDisplayConfig) => void;
}

export function ColumnList({ type, config, facts, onChange }: ColumnListProps) {
  const [asked, setAsked] = useState("");
  const { isOwnQuery } = facts;
  // A list of rows chooses its columns in the Data tab.
  const columns = shownColumns(type, config, facts.columns.map((c) => c.columnName)).filter((c) => isOwnQuery || facts.isAggregated || !c.isHidden);
  const fields = columns.map((c) => c.field);
  const hidden = columns.filter((c) => c.isHidden).map((c) => c.field);
  const title = (field: string) => titleOfColumn(field, config.columnSettings as ColumnSettingsMap | undefined);

  const hide = (next: string[]) => onChange(withHidden(type, config, next));
  const open = (field: string) => {
    const { selectedWidgetId, openColumnSettings } = useCanvasStore.getState();
    if (selectedWidgetId) openColumnSettings(selectedWidgetId, field);
  };

  const isAsked = ({ field }: ShownColumn) => `${title(field)} ${field}`.toLowerCase().includes(asked.trim().toLowerCase());
  const listed = columns.length > MANY ? columns.filter(isAsked) : columns;
  return (
    <div role="group" aria-label="Columns">
      <div className="flex min-h-7 items-center justify-between text-xs text-base-content/70">
        Columns
        {isOwnQuery && (columns.length > FEW || hidden.length > 1) && (hidden.length > 0
          ? <button id="btnShowAllColumns" type="button" onClick={() => hide([])} className={SMALL_BUTTON}>Show all</button>
          // A table without a column is none: the first one stays.
          : <button id="btnHideAllColumns" type="button" onClick={() => hide(fields.slice(1))} className={SMALL_BUTTON}>Hide all</button>)}
      </div>
      {columns.length > MANY && (
        <input id="inputFindColumn" type="search" value={asked} onChange={(e) => setAsked(e.target.value)} placeholder="Find a column" aria-label="Find a column"
          className="mb-1 w-full rounded-md border border-base-300 bg-base-100 px-2 py-1 text-xs text-base-content placeholder:text-base-content/40 focus-visible:outline-2 focus-visible:outline-primary/60" />
      )}
      <SortableList id="columnList" items={listed.map((c) => c.field)} onMove={(order) => onChange(withColumnOrder(type, config, order))}>
        <ul id="columnList" className="max-h-64 overflow-y-auto rounded-md border border-base-300 bg-base-100 p-0.5">
          {listed.map((column) => (
            <Column
              key={column.field} {...column} title={title(column.field)} canMove={columns.length > 1 && listed.length === columns.length}
              canHide={isOwnQuery && columns.length - hidden.length > 1} hasEye={isOwnQuery || column.isHidden} onOpen={() => open(column.field)}
              onToggle={() => hide(column.isHidden ? hidden.filter((f) => f !== column.field) : [...hidden, column.field])}
            />
          ))}
          {listed.length === 0 && <li className="px-2 py-1 text-xs text-base-content/60">No column has “{asked.trim()}” in its name.</li>}
        </ul>
      </SortableList>
    </div>
  );
}

function Column({ field, title, isHidden, canMove, canHide, hasEye, onOpen, onToggle }: ShownColumn & {
  title: string; canMove: boolean; canHide: boolean; hasEye: boolean; onOpen: () => void; onToggle: () => void;
}) {
  const Eye = isHidden ? IconEyeSlash : IconEye;
  const isLast = !isHidden && !canHide;
  return (
    <SortableLine as="li" item={field} canMove={canMove} handleId={`dragColumn-${field}`} name={title} className="group flex items-center rounded text-xs hover:bg-base-200">
      <MoveHandle />
      <button
        id={`btnEditColumn-${field}`} type="button" onClick={onOpen} title={`Title, format and more of ${field}`}
        className={`flex min-w-0 flex-1 items-center gap-1 rounded px-1 py-1 text-left focus-visible:outline-2 focus-visible:outline-primary/60 ${
          isHidden ? "text-base-content/40" : "text-base-content"}`}
      >
        <span className="truncate">{title}</span>
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden="true" className="ml-auto h-3 w-3 shrink-0 text-base-content/40 group-hover:text-base-content">
          <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
        </svg>
      </button>
      {hasEye && <button
        id={`btnToggleColumn-${field}`} type="button" aria-pressed={!isHidden} aria-disabled={isLast || undefined} onClick={() => { if (!isLast) onToggle(); }}
        title={isLast ? "The last column in sight stays" : isHidden ? "Show" : "Hide"} aria-label={`Show ${title}`}
        className={`shrink-0 rounded p-1 focus-visible:outline-2 focus-visible:outline-primary/60 ${
          isLast ? "cursor-not-allowed text-base-content/20" : "text-base-content/50 hover:text-base-content"}`}
      >
        <Eye className="h-3.5 w-3.5" />
      </button>}
    </SortableLine>
  );
}
