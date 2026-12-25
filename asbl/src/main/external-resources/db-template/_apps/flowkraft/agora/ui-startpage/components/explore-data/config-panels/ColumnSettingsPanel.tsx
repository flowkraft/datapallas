"use client";

// The settings of one column of a table, a record or a pivot, in the panel, in the place of those of its widget.
import {
  cellFormatOf, formatOfCells, hasTotal, inCurrency, namesTime, writeCellText, writeDate, writeDuration, type CellFormat, type DateUnit,
} from "@/lib/explore-data/cell-format";
import { askedFormats, withColumnSettings, type ColumnSettings, type ColumnSettingsMap, type HighlightKind } from "@/lib/explore-data/column-settings";
import { nameForReader } from "@/lib/explore-data/column-titles";
import { pivotOf } from "@/lib/explore-data/dsl-sync/pivot-mapping";
import { tableOf } from "@/lib/explore-data/dsl-sync/tabulator-mapping";
import { numberIn } from "@/lib/explore-data/number-format";
import type { WidgetFacts } from "@/lib/explore-data/widget-data";
import type { VisualQuery, WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import { FromDashboard, saidHere } from "./FromDashboard";
import { AmountSetting, NumberFormatSetting, type Numbers } from "./NumberFormatSetting";
import { ButtonsSetting, ListSetting, MoreOptions, NumberSetting, SwatchesSetting, TextSetting } from "./parts";

const TEXTS = [
  { value: "raw", label: "As in the data" },
  { value: "url", label: "Link" },
  { value: "email", label: "E-mail address" },
  { value: "image", label: "Image" },
  { value: "country", label: "Country name" },
];
const DATE_UNITS: DateUnit[] = ["day", "month", "quarter", "year", "minute"];
const A_DATE = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}|$)/;

const HIGHLIGHTS = [
  { value: "", label: "None" },
  { value: "scale", label: "Color scale" },
  { value: "bars", label: "Bars" },
  { value: "above", label: "Numbers above" },
  { value: "below", label: "Numbers below" },
];
/** By the names `table-columns.ts` knows them. */
const HIGHLIGHT_COLORS = [
  { id: "red", label: "Red", colors: ["#dc2626", "#dc2626"] },
  { id: "green", label: "Green", colors: ["#16a34a", "#16a34a"] },
  { id: "amber", label: "Amber", colors: ["#d97706", "#d97706"] },
  { id: "blue", label: "Blue", colors: ["#509ee3", "#509ee3"] },
];
const TOTALS = [{ value: "sum", label: "Sum" }, { value: "avg", label: "Average" }, { value: "none", label: "None" }] as const;

interface ColumnSettingsPanelProps {
  type: "tabulator" | "detail" | "pivot";
  field: string;
  config: WidgetDisplayConfig;
  facts: WidgetFacts;
  query: VisualQuery | undefined;
  onChange: (config: WidgetDisplayConfig) => void;
  onBack: () => void;
}

export function ColumnSettingsPanel({ type, field, config, facts, query, onChange, onBack }: ColumnSettingsPanelProps) {
  const isTable = type === "tabulator";
  const table = tableOf(config);
  const own = (config.columnSettings as ColumnSettingsMap | undefined)?.[field] ?? {};
  /** How the column is written without them: how fine the question groups its dates. */
  const asked: CellFormat = askedFormats(query)[field] ?? {};
  const currency = type === "detail" ? (config.currency as string | undefined) : pivotOf(config).currency;
  const values = facts.rows.map((r) => r[field]).filter((v) => v !== null && v !== undefined && v !== "");
  const sample = values[0];
  const automatic = inCurrency(cellFormatOf(field, values, asked), currency);
  const inForce = cellFormatOf(field, values, { ...asked, ...own });
  const set = (change: ColumnSettings) => onChange(withColumnSettings(config, field, change));

  const isNumber = values.length > 0 && values.every((v) => typeof v !== "boolean" && numberIn(v) !== null) && !asked.dateUnit;
  const isDate = values.length > 0 && values.every((v) => A_DATE.test(String(v)));
  const isYesNo = formatOfCells(field, values).format === "boolean";
  // A day of the week or a month of the year is a number that has a name, and is nothing else. The names of a pivot are words for a
  // reader, "Mobile app", and nothing to click on.
  const isName = type === "pivot" && !isNumber && !isDate && !isYesNo;
  const shownAs = isName ? "Automatic" : `Automatic (${writeCellText(sample, automatic, field) || "—"})`;
  const texts = asked.dateUnit ? [TEXTS[0]] : isYesNo ? [{ value: "boolean", label: "Yes / No" }, TEXTS[0]] : isName ? [TEXTS[0], TEXTS[4]] : TEXTS;
  const others = [
    ...(namesTime(field) ? [{ value: "duration", label: `Time (${writeDuration(sample, field)})` }] : []),
    ...(isYesNo ? [{ value: "boolean", label: "Yes / No" }] : []),
  ];

  const writing: Numbers = { name: "Column", how: own, numbers: values, automatic, others, onChange: set };

  // Nobody adds up a number that several rows share, so there is nothing to choose or to reset (`settleTotals`).
  const isShared = facts.repeated.has(field), isSaid = Object.keys(own).some((key) => !(isShared && key === "total"));

  const { highlight } = own;
  const isLimit = highlight?.kind === "above" || highlight?.kind === "below";
  const numbers = isTable && isNumber && isLimit ? (values.map(numberIn) as number[]) : [];
  const average = numbers.reduce((a, b) => a + b, 0) / (numbers.length || 1);
  const back = type === "pivot" ? "Back to the pivot" : "Back to all columns";
  const around = isNumber ? ["prefix", "suffix"] as const : [];
  return (
    <div id="panelColumnSettings" className="space-y-1.5">
      <div className="flex items-center gap-1 border-b border-base-300/60 pb-1.5">
        <button id="btnCloseColumnSettings" type="button" onClick={onBack} title={back} aria-label={back}
          className="shrink-0 rounded p-1 text-base-content/60 hover:bg-base-200 hover:text-base-content focus-visible:outline-2 focus-visible:outline-primary/60">
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden="true" className="h-4 w-4"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" /></svg>
        </button>
        <div role="heading" aria-level={2} className="min-w-0 flex-1 truncate text-sm font-semibold text-base-content" title={field}>{own.columnTitle || nameForReader(field)}</div>
        {isSaid && (
          <button id="btnResetColumnSettings" type="button" onClick={() => onChange(withColumnSettings(config, field, undefined))} title="As it comes, without a setting of its own"
            className="shrink-0 rounded px-1 text-[11px] text-base-content/60 hover:text-base-content focus-visible:outline-2 focus-visible:outline-primary/60">
            Reset
          </button>
        )}
      </div>

      <TextSetting id="inputColumnTitle" label="Title" value={own.columnTitle ?? ""} placeholder={nameForReader(field)} onChange={(v) => set({ columnTitle: v })} />
      {isNumber ? (
        <NumberFormatSetting {...writing} />
      ) : isDate ? (
        <ListSetting id="selectColumnFormat" label="Date format" value={own.format === "raw" ? "raw" : own.dateUnit ?? (own.format ? "day" : "")}
          options={[
            { value: "", label: shownAs },
            ...DATE_UNITS.map((unit) => ({ value: unit, label: writeDate(sample, unit) })),
            { value: "raw", label: `As in the data (${String(sample)})` },
          ]}
          onChange={(v) => set(v === "" || v === "raw" ? { format: v, dateUnit: undefined } : { format: "date", dateUnit: v as DateUnit })} />
      ) : (
        <ListSetting id="selectColumnFormat" label={asked.dateUnit ? "Date format" : "Shown as"} value={own.format ?? ""} options={[{ value: "", label: shownAs }, ...texts]} onChange={(v) => set({ format: v })} />
      )}

      {isTable && isNumber && (
        <>
          <ListSetting id="selectColumnHighlight" label="Highlight" value={highlight?.kind ?? ""} options={HIGHLIGHTS}
            onChange={(v) => set({ highlight: v ? { ...(v === "above" || v === "below" ? { value: highlight?.value } : {}), color: highlight?.color, kind: v as HighlightKind } : undefined })} />
          {isLimit && (
            <AmountSetting id="inputColumnHighlightValue" label={highlight.kind === "above" ? "Above" : "Below"} format={inForce.format} value={highlight.value}
              placeholder={`the average (${writeCellText(average, inForce, field)})`} onChange={(value) => set({ highlight: { ...highlight, value } })} />
          )}
          {highlight && (
            <SwatchesSetting id="btnColumnHighlightColor" label="Color" value={highlight.color ?? (isLimit ? "red" : "blue")} sets={HIGHLIGHT_COLORS}
              onChange={(color) => set({ highlight: { ...highlight, color } })} />
          )}
          {table.totals && !isShared && (
            <ButtonsSetting id="btnColumnTotal" label="Total" value={own.total ?? (hasTotal(field, inForce) ? "sum" : "none")} options={TOTALS} onChange={(total) => set({ total })} />
          )}
        </>
      )}
      {(isTable || isNumber) && (
        <MoreOptions changed={[...around, ...(isTable ? ["width"] as const : [])].filter((part) => own[part] !== undefined).length + (isNumber ? saidHere(own) : 0)}>
          {isNumber && (
            <>
              <TextSetting id="inputColumnPrefix" label="Prefix" value={own.prefix ?? ""} onChange={(v) => set({ prefix: v })} />
              <TextSetting id="inputColumnSuffix" label="Suffix" value={own.suffix ?? ""} placeholder="as in 12 km" onChange={(v) => set({ suffix: v })} />
            </>
          )}
          {isTable && <NumberSetting id="inputColumnWidth" label="Width" unit="px" value={own.width} rules={{ whole: true, atLeast: 40, atMost: 1000 }} onChange={(width) => set({ width })} />}
          {isNumber && <FromDashboard numbers={writing} />}
        </MoreOptions>
      )}
    </div>
  );
}
