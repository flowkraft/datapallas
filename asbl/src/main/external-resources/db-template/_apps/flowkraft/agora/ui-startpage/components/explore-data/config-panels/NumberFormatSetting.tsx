"use client";

// How a widget writes its numbers: the same settings, with the same names and in the same place, for a tile, a chart and a
// column of a table. Every choice shows a number of the widget's own data as it would read.
import type { ReactNode } from "react";
import { writeCellText } from "@/lib/explore-data/cell-format";
import { CURRENCIES } from "@/lib/explore-data/currencies";
import { DEFAULT_CURRENCY, numberIn, type NumberFormat } from "@/lib/explore-data/number-format";
import type { Limit } from "@/lib/explore-data/number-box";
import { ListSetting, NumberSetting, SwitchSetting, TextSetting } from "./parts";

/** 0.34 as 34 %, and 34 as 34 %: what the number becomes says which of the two it is. */
const FORMATS = [
  { value: "number", label: "Number" },
  { value: "currency", label: "Currency" },
  { value: "percent", label: "Percent" },
  { value: "percent100", label: "Percent" },
  { value: "raw", label: "As in the data" },
];

type NumberSettings = Pick<NumberFormat, "format" | "currency" | "decimals" | "compact">;

interface NumberFormatSettingProps {
  /** The widget, in the ids of the controls: `select<name>Format`, `select<name>Currency`, `input<name>Decimals`, `chk<name>Compact`. */
  name: string;
  label?: string;
  /** What is set. */
  how: NumberSettings;
  /** The numbers of the widget. */
  numbers: unknown[];
  /** How they are written as long as no format is chosen, for a widget that can leave it open. */
  automatic?: NumberFormat;
  /** Several numbers, not all of them written like `automatic`. */
  isMixed?: boolean;
  /** Formats only this one has. */
  others?: { value: string; label: string }[];
  onChange: (change: NumberSettings) => void;
}

/** Which currency: the best known ones, and the one that is set. */
export function CurrencySetting({ name, value, onChange }: { name: string; value: string; onChange: (code: string) => void }) {
  const options = CURRENCIES.map((c) => ({ value: c.code, label: `${c.code} ${c.name}` }));
  if (!options.some((o) => o.value === value)) options.unshift({ value, label: value });
  return <ListSetting id={`select${name}Currency`} label="Currency" value={value} options={options} onChange={onChange} />;
}

/** A number on the scale of the widget's own, as its goal or the end of its gauge. A percentage is typed as it is read: 80 for 0.8. */
export function AmountSetting({ format, value, automatic, placeholder, above, below, onChange, ...box }: {
  id: string; label: ReactNode; format: unknown; value: number | undefined;
  /** The number in force while none is typed: the empty box shows it. */
  automatic?: number; placeholder?: string; above?: Limit; below?: Limit;
  onChange: (value: number | undefined) => void;
}) {
  const times = format === "percent" ? 100 : 1;
  const shown = (n: number | undefined) => (n === undefined ? undefined : Number((n * times).toPrecision(12)));
  const limit = (to: Limit | undefined) => to && { ...to, value: shown(to.value) };
  return (
    <NumberSetting
      {...box} value={shown(value)} unit={format === "percent" || format === "percent100" ? "%" : undefined}
      placeholder={shown(automatic)?.toLocaleString("en-US", { maximumFractionDigits: 10 }) ?? placeholder}
      rules={{ above: limit(above), below: limit(below) }}
      onChange={(v) => onChange(v === undefined ? undefined : Number((v / times).toPrecision(12)))}
    />
  );
}

/** What stands around the one number of a tile, by their names in the settings. */
export const AROUND = ["prefix", "suffix"];

/** A unit as " km", written as typed, spaces and all. Few numbers need one once they have a currency: it is under More options. */
export function AroundTheNumber({ name, how, onChange }: {
  name: string; how: Pick<NumberFormat, "prefix" | "suffix">; onChange: (change: Pick<NumberFormat, "prefix" | "suffix">) => void;
}) {
  return (
    <>
      <TextSetting id={`input${name}Prefix`} label="Prefix" value={how.prefix ?? ""} onChange={(v) => onChange({ prefix: v })} />
      <TextSetting id={`input${name}Suffix`} label="Suffix" value={how.suffix ?? ""} placeholder=" km" onChange={(v) => onChange({ suffix: v })} />
    </>
  );
}

/** The number that shows a format best: the largest one. */
function largestOf(values: unknown[]): number | undefined {
  let largest: number | undefined;
  for (const value of values) {
    const n = numberIn(value);
    if (n !== null && (largest === undefined || Math.abs(n) > Math.abs(largest))) largest = n;
  }
  return largest;
}

export function NumberFormatSetting({ name, label = "Number format", how, numbers, automatic, isMixed, others = [], onChange }: NumberFormatSettingProps) {
  const largest = largestOf(numbers);
  const isOpen = !how.format && automatic !== undefined;
  const inForce: NumberFormat = { ...(isOpen ? automatic : { format: "number" }), ...how, format: how.format ?? automatic?.format ?? "number" };
  const currency = how.currency ?? automatic?.currency ?? DEFAULT_CURRENCY;
  const isShort = how.compact === true;
  /** The largest number of the widget in this format. */
  const as = (format: string | undefined) => ` (${writeCellText(largest ?? 1234.5, {
    format, currency, compact: isShort, decimals: format === inForce.format ? how.decimals : undefined,
  })})`;

  const isFraction = largest !== undefined && Math.abs(largest) <= 1;
  const [number, money, percent, percent100, raw] = FORMATS;
  const options = [
    ...(automatic ? [{ value: "", label: `Automatic${isMixed ? "" : as(automatic.format)}` }] : []),
    ...[number, money, ...(isFraction ? [percent, percent100] : [percent100, percent]), raw].map((f) => ({ value: f.value, label: f.label + as(f.value) })),
    ...others,
  ];
  // What was written in the code view has its place in the lists too.
  if (how.format && !options.some((o) => o.value === how.format)) options.push({ value: how.format, label: how.format });

  const canBeShort = inForce.format === "number" || inForce.format === "currency";
  const hasDecimals = canBeShort || inForce.format === "percent" || inForce.format === "percent100";
  return (
    <>
      <ListSetting id={`select${name}Format`} label={label} value={how.format ?? (isOpen ? "" : "number")} options={options}
        onChange={(v) => onChange({ format: v || undefined })} />
      {inForce.format === "currency" && (
        <CurrencySetting name={name} value={currency} onChange={(v) => onChange({ currency: v })} />
      )}
      {hasDecimals && (
        <NumberSetting id={`input${name}Decimals`} label="Decimals" value={how.decimals} rules={{ whole: true, atLeast: 0, atMost: 10 }}
          onChange={(v) => onChange({ decimals: v })} />
      )}
      {canBeShort && (isShort || Math.abs(largest ?? 0) >= 1000) && (
        <SwitchSetting id={`chk${name}Compact`} label="Short numbers (1.2K)" value={isShort} onChange={(on) => onChange({ compact: on })} />
      )}
    </>
  );
}
