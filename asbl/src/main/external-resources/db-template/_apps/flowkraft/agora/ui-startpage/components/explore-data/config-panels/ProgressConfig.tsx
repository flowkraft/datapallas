"use client";

import type { WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import type { WidgetFacts } from "@/lib/explore-data/widget-data";
import { ColumnSetting, ListSetting, NumberSetting, TextSetting } from "./parts";

const FORMATS = [
  { value: "number", label: "Number (1,234)" },
  { value: "currency", label: "Currency ($1,234)" },
  { value: "percent", label: "Percent (73%)" },
];

interface ProgressConfigProps {
  config: WidgetDisplayConfig;
  facts: WidgetFacts;
  onChange: (config: WidgetDisplayConfig) => void;
}

export function ProgressConfig({ config, facts, onChange }: ProgressConfigProps) {
  const field = config.field as string | undefined;
  const set = (patch: WidgetDisplayConfig) => onChange({ ...config, ...patch });
  return (
    <div id="configPanel-progress" className="space-y-1.5">
      <ColumnSetting id="selectProgressField" label="Value" value={field} columns={facts.numbers} onChange={(v) => set({ field: v })} />
      <NumberSetting id="inputProgressGoal" label="Goal" value={config.goal as number | undefined} placeholder="How much is 100 %?"
        rules={{ above: { value: 0 } }} onChange={(v) => set({ goal: v })} />
      <TextSetting id="inputProgressLabel" label="Label" value={(config.label as string) ?? ""} placeholder={field} onChange={(v) => set({ label: v })} />
      <ListSetting id="selectProgressFormat" label="Number format" value={(config.format as string) ?? "number"} options={FORMATS} onChange={(v) => set({ format: v })} />
    </div>
  );
}
