"use client";

import type { WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import type { WidgetFacts } from "@/lib/explore-data/widget-data";
import { isPickedFromData, limitOf, numbersOfTile, tileName, withNone } from "@/lib/explore-data/widget-settings";
import { FromDashboard, saidHere } from "./FromDashboard";
import { AROUND, AmountSetting, AroundTheNumber, NumberFormatSetting, type Numbers } from "./NumberFormatSetting";
import { ColumnSetting } from "./parts";
import { MoreSettings, TitleSetting } from "./WidgetHeadingConfig";

interface ProgressConfigProps {
  config: WidgetDisplayConfig;
  facts: WidgetFacts;
  onChange: (config: WidgetDisplayConfig) => void;
}

export function ProgressConfig({ config, facts, onChange }: ProgressConfigProps) {
  const field = config.field as string | undefined;
  const set = (patch: WidgetDisplayConfig) => onChange({ ...config, ...patch });
  const numbers: Numbers = { name: "Progress", ...numbersOfTile(config), numbers: facts.rows.map((r) => r[field ?? ""]), onChange: set };
  const goal = limitOf("goal", config, facts);
  const isAutomatic = isPickedFromData(config, "goal");
  const others = facts.numbers.filter((c) => c.columnName !== field);
  return (
    <div id="configPanel-progress" className="space-y-1.5">
      <ColumnSetting id="selectProgressField" label="Value" value={field} columns={facts.numbers} onChange={(v) => set({ field: v })} />
      <TitleSetting config={config} onChange={onChange} placeholder={tileName(config)} />
      {others.length > 0 && (
        <ColumnSetting id="selectProgressGoalField" label="Goal from" value={config.goalField as string | undefined} columns={others} none="A number I type"
          onChange={(v) => (v ? set({ goalField: v }) : onChange({ ...withNone(config, "goalField"), goal: goal !== undefined && goal > 0 ? goal : undefined }))} />
      )}
      {!config.goalField && (
        <AmountSetting id="inputProgressGoal" label="Goal" format={config.format} value={isAutomatic ? undefined : goal}
          automatic={isAutomatic ? goal : undefined} placeholder="How much is 100%?" above={{ value: 0 }} onChange={(v) => set({ goal: v })} />
      )}
      <NumberFormatSetting {...numbers} />
      <MoreSettings config={config} onChange={onChange} parts={AROUND} changed={saidHere(numbers.how)} fromDashboard={<FromDashboard numbers={numbers} />}>
        <AroundTheNumber name="Progress" how={config} onChange={set} />
      </MoreSettings>
    </div>
  );
}
