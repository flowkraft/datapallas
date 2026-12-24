"use client";

import type { WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import type { WidgetFacts } from "@/lib/explore-data/widget-data";
import { ColumnSetting, ListSetting, TextSetting } from "./parts";

const FORMATS = [
  { value: "number", label: "Number (1,234)" },
  { value: "currency", label: "Currency ($1,234)" },
  { value: "percent", label: "Percent (73.1%)" },
  { value: "compact", label: "Compact (1.2K)" },
  { value: "raw", label: "Raw value" },
];

interface ValueConfigProps {
  config: WidgetDisplayConfig;
  facts: WidgetFacts;
  onChange: (config: WidgetDisplayConfig) => void;
}

export function ValueConfig({ config, facts, onChange }: ValueConfigProps) {
  const field = config.field as string | undefined;
  const set = (patch: WidgetDisplayConfig) => onChange({ ...config, ...patch });
  return (
    <div id="configPanel-value" className="space-y-1.5">
      <ColumnSetting id="selectValueField" label="Value" value={field} columns={facts.numbers}
        others={facts.columns.filter((c) => !facts.numbers.includes(c))} onChange={(v) => set({ field: v })} />
      <TextSetting id="inputValueLabel" label="Label" value={(config.label as string) ?? ""} placeholder={field} onChange={(v) => set({ label: v })} />
      <ListSetting id="selectValueFormat" label="Number format" value={(config.format as string) ?? "number"} options={FORMATS} onChange={(v) => set({ format: v })} />
      {/* What goes around the value: the currency sign of a column no format covers, a unit, a percent sign of a number that
          is already a percentage. Written as typed, spaces and all. */}
      <TextSetting id="inputValuePrefix" label="Prefix" value={(config.prefix as string) ?? ""} placeholder="€ " onChange={(v) => set({ prefix: v })} />
      <TextSetting id="inputValueSuffix" label="Suffix" value={(config.suffix as string) ?? ""} placeholder=" %" onChange={(v) => set({ suffix: v })} />
    </div>
  );
}
