"use client";

import type { WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import type { WidgetFacts } from "@/lib/explore-data/widget-data";
import { numbersOfTile, tileName } from "@/lib/explore-data/widget-settings";
import { FromDashboard, saidHere } from "./FromDashboard";
import { AROUND, AroundTheNumber, NumberFormatSetting, type Numbers } from "./NumberFormatSetting";
import { ColumnSetting } from "./parts";
import { MoreSettings, TitleSetting } from "./WidgetHeadingConfig";

interface ValueConfigProps {
  config: WidgetDisplayConfig;
  facts: WidgetFacts;
  onChange: (config: WidgetDisplayConfig) => void;
}

export function ValueConfig({ config, facts, onChange }: ValueConfigProps) {
  const field = config.field as string | undefined;
  // The answer of a query can be one text or one date: there is no number to write.
  const isNumber = facts.numbers.some((c) => c.columnName === field);
  const set = (patch: WidgetDisplayConfig) => onChange({ ...config, ...patch });
  const numbers: Numbers = { name: "Value", ...numbersOfTile(config), numbers: facts.rows.map((r) => r[field ?? ""]), onChange: set };
  return (
    <div id="configPanel-value" className="space-y-1.5">
      <ColumnSetting id="selectValueField" label="Value" value={field} columns={facts.numbers}
        others={facts.columns.filter((c) => !facts.numbers.includes(c))} onChange={(v) => set({ field: v })} />
      <TitleSetting config={config} onChange={onChange} placeholder={tileName(config)} />
      {isNumber && <NumberFormatSetting {...numbers} />}
      <MoreSettings config={config} onChange={onChange} parts={isNumber ? AROUND : []} changed={isNumber ? saidHere(numbers.how) : 0}
        fromDashboard={isNumber && <FromDashboard numbers={numbers} />}>
        {isNumber && <AroundTheNumber name="Value" how={config} onChange={set} />}
      </MoreSettings>
    </div>
  );
}
