"use client";

import {
  cellFormatOf, formatOfCells, inCurrency, namesTime, writeCellText, writeDate, writeDuration, type CellFormat, type DateUnit,
} from "@/lib/explore-data/cell-format";
import type { ColumnSettings } from "@/lib/explore-data/column-settings";
import { numberIn } from "@/lib/explore-data/number-format";
import { NumberFormatSetting } from "./config-panels/NumberFormatSetting";
import { ListSetting, TextSetting } from "./config-panels/parts";

const TEXTS = [
  { value: "raw", label: "As in the data" },
  { value: "url", label: "Link" },
  { value: "email", label: "E-mail address" },
  { value: "image", label: "Image" },
  { value: "country", label: "Country" },
  { value: "state", label: "State" },
];
const DATE_UNITS: DateUnit[] = ["day", "month", "quarter", "year", "minute"];
const A_DATE = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}|$)/;

interface ColumnSettingsDialogProps {
  /** The column that is open, or null. */
  field: string | null;
  rows: Record<string, unknown>[];
  settings: ColumnSettings | undefined;
  /** How the column is written without them: how fine the question groups its dates. */
  asked?: CellFormat;
  /** The currency of the table's or the record's money that names none. */
  currency?: string;
  /** The new settings; `undefined` when none are left. */
  onChange: (next: ColumnSettings | undefined) => void;
  onClose: () => void;
}

/** The settings of one column of a table or a record: its title and how its cells are written, each choice shown with a value of the column. */
export function ColumnSettingsDialog({ field, rows, settings, asked = {}, currency, onChange, onClose }: ColumnSettingsDialogProps) {
  if (!field) return null;

  const own = settings ?? {};
  const values = rows.map((r) => r[field]).filter((v) => v !== null && v !== undefined && v !== "");
  const sample = values[0];
  const automatic = inCurrency(cellFormatOf(field, values, asked), currency);
  const inForce = inCurrency(cellFormatOf(field, values, { ...asked, ...own }), currency);
  const as = (how: CellFormat) => writeCellText(sample, how, field) || "—";
  const set = (change: ColumnSettings) => {
    const next = Object.fromEntries(Object.entries({ ...own, ...change }).filter(([, v]) => v !== undefined && v !== "" && v !== false));
    onChange(Object.keys(next).length > 0 ? next : undefined);
  };

  const isNumber = values.length > 0 && values.every((v) => typeof v !== "boolean" && numberIn(v) !== null) && !asked.dateUnit;
  const isDate = values.length > 0 && values.every((v) => A_DATE.test(String(v)));
  const isYesNo = formatOfCells(field, values).format === "boolean";
  const shownAs = `Automatic (${as(automatic)})`;
  // A day of the week or a month of the year is a number that has a name, and is nothing else.
  const texts = asked.dateUnit ? [TEXTS[0]] : isYesNo ? [{ value: "boolean", label: "Yes / —" }, TEXTS[0]] : TEXTS;
  const others = [
    ...(namesTime(field) ? [{ value: "duration", label: `Time (${writeDuration(sample, field)})` }] : []),
    ...(isYesNo ? [{ value: "boolean", label: "Yes / —" }] : []),
  ];

  return (
    <>
      <div id="overlayColumnSettings" className="fixed inset-0 z-50 bg-black/40" onClick={onClose} />
      <div id="panelColumnSettings" className="fixed right-0 top-0 z-50 flex h-full w-80 flex-col border-l border-base-300 bg-base-100 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-base-300 px-4 py-3">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-base-content">Column settings</h2>
            <p className="truncate font-mono text-[11px] text-base-content/60">{field}</p>
          </div>
          <button id="btnCloseColumnSettings" type="button" aria-label="Close" onClick={onClose} className="shrink-0 rounded-md p-1 text-base-content/60 hover:bg-base-200">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="h-4 w-4"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" /></svg>
          </button>
        </div>

        <div className="flex-1 space-y-1.5 overflow-y-auto px-4 py-3">
          <p id="columnSettingsPreview" className="mb-2 break-all rounded-md bg-base-200/60 px-3 py-2 text-sm font-medium text-base-content">{as(inForce)}</p>
          <TextSetting id="txtColumnTitle" label="Title" value={own.columnTitle ?? ""} placeholder={field} onChange={(v) => set({ columnTitle: v })} />
          {isNumber ? (
            <>
              <NumberFormatSetting name="Column" label="Shown as" how={own} numbers={values} automatic={automatic} others={others} onChange={set} />
              <TextSetting id="txtColumnPrefix" label="Prefix" value={own.prefix ?? ""} onChange={(v) => set({ prefix: v })} />
              <TextSetting id="txtColumnSuffix" label="Suffix" value={own.suffix ?? ""} placeholder=" km" onChange={(v) => set({ suffix: v })} />
            </>
          ) : isDate ? (
            <ListSetting id="selectColumnFormat" label="Shown as" value={own.format === "raw" ? "raw" : own.dateUnit ?? (own.format ? "day" : "")}
              options={[
                { value: "", label: shownAs },
                ...DATE_UNITS.map((unit) => ({ value: unit, label: writeDate(sample, unit) })),
                { value: "raw", label: `As in the data (${String(sample)})` },
              ]}
              onChange={(v) => set(v === "" || v === "raw" ? { format: v, dateUnit: undefined } : { format: "date", dateUnit: v as DateUnit })} />
          ) : (
            <ListSetting id="selectColumnFormat" label="Shown as" value={own.format ?? ""}
              options={[{ value: "", label: shownAs }, ...texts]}
              onChange={(v) => set({ format: v })} />
          )}
        </div>

        <div className="flex items-center justify-between border-t border-base-300 px-4 py-3">
          <button
            id="btnResetColumnSettings" type="button" onClick={() => onChange(undefined)} disabled={!settings}
            className="rounded-md px-2 py-1 text-xs text-base-content/60 transition-colors hover:bg-base-200 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Reset
          </button>
          <button id="btnDoneColumnSettings" type="button" onClick={onClose} className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-content transition-colors hover:bg-primary/90">
            Done
          </button>
        </div>
      </div>
    </>
  );
}
