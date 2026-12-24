"use client";

import type { WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import type { WidgetFacts } from "@/lib/explore-data/widget-data";
import { NumberFormatSetting } from "./NumberFormatSetting";
import { ColumnSetting, TextSetting } from "./parts";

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
      {/* The answer of a query can be one text or one date: there is no number to write. */}
      {facts.numbers.some((c) => c.columnName === field) && (
        <NumberFormatSetting name="Value" how={config} numbers={facts.rows.map((r) => r[field!])} onChange={set} />
      )}
      {/* What goes around the value, a unit as " km". Written as typed, spaces and all. */}
      <TextSetting id="inputValuePrefix" label="Prefix" value={(config.prefix as string) ?? ""} onChange={(v) => set({ prefix: v })} />
      <TextSetting id="inputValueSuffix" label="Suffix" value={(config.suffix as string) ?? ""} placeholder=" km" onChange={(v) => set({ suffix: v })} />
    </div>
  );
}
