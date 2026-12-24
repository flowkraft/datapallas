"use client";

import type { WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import { datesOf } from "@/lib/explore-data/smart-defaults";
import type { WidgetFacts } from "@/lib/explore-data/widget-data";
import { NumberFormatSetting } from "./NumberFormatSetting";
import { ColumnSetting, TextSetting } from "./parts";

interface TrendConfigProps {
  config: WidgetDisplayConfig;
  facts: WidgetFacts;
  onChange: (config: WidgetDisplayConfig) => void;
}

export function TrendConfig({ config, facts, onChange }: TrendConfigProps) {
  const field = config.field as string | undefined;
  const dates = datesOf(facts);
  const set = (patch: WidgetDisplayConfig) => onChange({ ...config, ...patch });
  return (
    <div id="configPanel-trend" className="space-y-1.5">
      <ColumnSetting id="selectTrendValue" label="Value" value={field} columns={facts.numbers} onChange={(v) => set({ field: v })} />
      <ColumnSetting id="selectTrendDate" label="Date" value={config.dateField as string | undefined}
        columns={facts.columns.filter((c) => dates.includes(c.columnName))} onChange={(v) => set({ dateField: v })} />
      <TextSetting id="inputTrendLabel" label="Label" value={(config.label as string) ?? ""} placeholder={field} onChange={(v) => set({ label: v })} />
      <NumberFormatSetting name="Trend" how={config} numbers={facts.rows.map((r) => r[field ?? ""])} onChange={set} />
    </div>
  );
}
