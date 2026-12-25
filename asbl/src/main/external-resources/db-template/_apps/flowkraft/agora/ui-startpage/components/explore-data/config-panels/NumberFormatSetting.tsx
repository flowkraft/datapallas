"use client";

// How a widget writes its numbers: the same settings, with the same names and in the same place, for a tile, a chart and a
// column of a table. Every choice shows a number of the widget's own data as it would read.
import type { ReactNode } from "react";
import { writeCellText } from "@/lib/explore-data/cell-format";
import { CURRENCIES } from "@/lib/explore-data/currencies";
import { withDashboard } from "@/lib/explore-data/dashboard-settings";
import { inDashboard, numberIn, type NumberFormat } from "@/lib/explore-data/number-format";
import type { Limit } from "@/lib/explore-data/number-box";
import { type DashboardSettings, useCanvasStore } from "@/lib/stores/canvas-store";
import { ListSetting, NumberSetting, TextSetting } from "./parts";

/** 0.34 as 34 %, and 34 as 34 %: what the number becomes says which of the two it is. */
const FORMATS = [
  { value: "number", label: "Number" },
  { value: "currency", label: "Currency" },
  { value: "percent", label: "Percent" },
  { value: "percent100", label: "Percent" },
  { value: "raw", label: "As in the data" },
];

export type NumberSettings = Pick<NumberFormat, "format" | "currency" | "decimals" | "compact">;

/** How a widget, or one column of it, writes its numbers. */
export interface Numbers {
  /** The widget, in the ids of the controls: `select<name>Format`, `select<name>Currency`, `input<name>Decimals`, `chk<name>Compact`. */
  name: string;
  label?: string;
  /** What is said here, and nowhere else. */
  how: NumberSettings;
  /** What its data says: the currency in the name of a column or of a cube, the decimals that suit its number. */
  said?: Pick<NumberFormat, "currency" | "decimals">;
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

/** The dashboard's currency, decimals and short numbers, beside what one widget says and what its data does. */
export function useNumbers({ how, said, numbers, automatic }: Pick<Numbers, "how" | "said" | "numbers" | "automatic">) {
  const dashboard = useCanvasStore((s) => s.dashboardSettings);
  const format = how.format ?? automatic?.format ?? "number";
  /** What holds as long as nothing is said here. */
  const base = { currency: said?.currency ?? automatic?.currency ?? dashboard.currency, decimals: dashboard.decimals, compact: dashboard.compact === true };
  return { dashboard, format, base, largest: largestOf(numbers), currency: how.currency ?? base.currency, isShort: how.compact ?? base.compact };
}

/** The money of a table, a record or a pivot whose columns do not say whose it is: one currency for all of it. */
export function moneyIn(name: string, columns: string[], own: string | undefined, onChange: (currency: string | undefined) => void): Numbers | undefined {
  if (columns.length === 0) return undefined;
  return { name, how: { currency: own }, automatic: { format: "currency" }, numbers: [], onChange: ({ currency }) => onChange(currency) };
}

/** Which currency: the best known ones, and the one that is set. `none`: what none at all is called, where there can be none. */
export function CurrencySetting({ id, value, none, onChange }: { id: string; value: string | undefined; none?: string; onChange: (code: string) => void }) {
  const options = CURRENCIES.map((c) => ({ value: c.code, label: `${c.code} ${c.name}` }));
  if (value && !options.some((o) => o.value === value)) options.unshift({ value, label: value });
  if (none) options.unshift({ value: "", label: none });
  return <ListSetting id={id} label="Currency" value={value ?? ""} options={options} onChange={onChange} />;
}

/** Money, and nobody said whose: only then it is asked. The first answer, on whichever widget, is the one of the whole dashboard. */
export function WhichCurrency(props: Numbers) {
  const { name } = props;
  const { format, currency } = useNumbers(props);
  if (format !== "currency" || currency) return null;
  return <CurrencySetting id={`select${name}Currency`} value={undefined} none="Which one?" onChange={(currency) => sayForDashboard({ currency })} />;
}

/** Changes the settings of the whole dashboard. */
export function sayForDashboard(change: DashboardSettings): void {
  const { dashboardSettings, setDashboardSettings } = useCanvasStore.getState();
  setDashboardSettings(withDashboard(dashboardSettings, change));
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
      <TextSetting id={`input${name}Suffix`} label="Suffix" value={how.suffix ?? ""} placeholder="as in 12 km" onChange={(v) => onChange({ suffix: v })} />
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

/** In front of every widget that writes a number. The other settings of one are the dashboard's: they are the last ones (`FromDashboard`). */
export function NumberFormatSetting(props: Numbers) {
  const { name, label = "Number format", how, said, automatic, isMixed, others = [], onChange } = props;
  const { dashboard, format: inForce, largest, currency } = useNumbers(props);
  const isOpen = !how.format && automatic !== undefined;
  /** The largest number of the widget in this format. */
  const as = (format: string | undefined) => {
    const [value, decimals] = [largest ?? 1234.5, format === inForce ? how.decimals ?? (dashboard.decimals === undefined ? said?.decimals : undefined) : undefined];
    return ` (${writeCellText(value, inDashboard({ format, currency, decimals, compact: how.compact }, "", [value], dashboard))})`;
  };

  const isFraction = largest !== undefined && Math.abs(largest) <= 1;
  const [number, money, percent, percent100, raw] = FORMATS;
  const options = [
    ...(automatic ? [{ value: "", label: `Automatic${isMixed ? "" : as(automatic.format)}` }] : []),
    ...[number, money, ...(isFraction ? [percent, percent100] : [percent100, percent]), raw].map((f) => ({ value: f.value, label: f.label + as(f.value) })),
    ...others,
  ];
  // What was written in the code view has its place in the lists too.
  if (how.format && !options.some((o) => o.value === how.format)) options.push({ value: how.format, label: how.format });
  return (
    <>
      <ListSetting id={`select${name}Format`} label={label} value={how.format ?? (isOpen ? "" : "number")} options={options}
        onChange={(v) => onChange({ format: v || undefined })} />
      <WhichCurrency {...props} />
    </>
  );
}
