"use client";

import type { WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import type { WidgetFacts } from "@/lib/explore-data/widget-data";
import { ColumnSetting, ListSetting, TextSetting } from "./parts";

const FORMATS = [
  { value: "number", label: "Number (1,234)" },
  { value: "currency", label: "Currency ($1,234)" },
  { value: "percent", label: "Percent (73%)" },
  { value: "raw", label: "Raw value" },
];

interface TrendConfigProps {
  config: WidgetDisplayConfig;
  facts: WidgetFacts;
  onChange: (config: WidgetDisplayConfig) => void;
}

export function TrendConfig({ config, facts, onChange }: TrendConfigProps) {
  const field = config.field as string | undefined;
  const isDate = new Set(facts.shape.dims.filter((d) => d.kind === "temporal").map((d) => d.name));
  const set = (patch: WidgetDisplayConfig) => onChange({ ...config, ...patch });
  return (
    <div id="configPanel-trend" className="space-y-1.5">
      <ColumnSetting id="selectTrendValue" label="Value" value={field} columns={facts.numbers} onChange={(v) => set({ field: v })} />
      <ColumnSetting id="selectTrendDate" label="Date" value={config.dateField as string | undefined}
        columns={facts.columns.filter((c) => isDate.has(c.columnName))} onChange={(v) => set({ dateField: v })} />
      <TextSetting id="inputTrendLabel" label="Label" value={(config.label as string) ?? ""} placeholder={field} onChange={(v) => set({ label: v })} />
      <ListSetting id="selectTrendFormat" label="Number format" value={(config.format as string) ?? "number"} options={FORMATS} onChange={(v) => set({ format: v })} />
    </div>
  );
}
