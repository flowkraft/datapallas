"use client";

import type { WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import type { WidgetFacts } from "@/lib/explore-data/widget-data";
import { tileName } from "@/lib/explore-data/widget-settings";
import { AROUND, AroundTheNumber, NumberFormatSetting } from "./NumberFormatSetting";
import { ColumnSetting, NumberSetting } from "./parts";
import { MoreSettings, TitleSetting } from "./WidgetHeadingConfig";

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
      <TitleSetting config={config} onChange={onChange} placeholder={tileName(config)} />
      <NumberSetting id="inputProgressGoal" label="Goal" value={config.goal as number | undefined} placeholder="How much is 100 %?"
        rules={{ above: { value: 0 } }} onChange={(v) => set({ goal: v })} />
      <NumberFormatSetting name="Progress" how={config} numbers={facts.rows.map((r) => r[field ?? ""])} onChange={set} />
      <MoreSettings config={config} onChange={onChange} parts={AROUND}>
        <AroundTheNumber name="Progress" how={config} onChange={set} />
      </MoreSettings>
    </div>
  );
}
