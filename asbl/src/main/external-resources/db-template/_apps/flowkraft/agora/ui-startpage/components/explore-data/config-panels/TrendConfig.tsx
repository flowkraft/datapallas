"use client";

import type { WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import { datesOf } from "@/lib/explore-data/smart-defaults";
import type { WidgetFacts } from "@/lib/explore-data/widget-data";
import { tileName } from "@/lib/explore-data/widget-settings";
import { AROUND, AroundTheNumber, NumberFormatSetting } from "./NumberFormatSetting";
import { ColumnSetting, SwitchSetting } from "./parts";
import { MoreSettings, TitleSetting } from "./WidgetHeadingConfig";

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
      <TitleSetting config={config} onChange={onChange} placeholder={tileName(config)} />
      <NumberFormatSetting name="Trend" how={config} numbers={facts.rows.map((r) => r[field ?? ""])} onChange={set} />
      {facts.rows.length > 1 && (
        <SwitchSetting id="chkTrendHigherIsWorse" label="Higher is worse" value={config.higherIsWorse === true} onChange={(v) => set({ higherIsWorse: v })} />
      )}
      <MoreSettings config={config} onChange={onChange} parts={AROUND}>
        <AroundTheNumber name="Trend" how={config} onChange={set} />
      </MoreSettings>
    </div>
  );
}
