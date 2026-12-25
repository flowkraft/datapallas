"use client";

import type { WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import { dateIn } from "@/lib/explore-data/cell-format";
import { numberIn } from "@/lib/explore-data/number-format";
import { datesOf } from "@/lib/explore-data/smart-defaults";
import type { WidgetFacts } from "@/lib/explore-data/widget-data";
import { isPickedFromData, numbersOfTile, tileName } from "@/lib/explore-data/widget-settings";
import { FromDashboard, saidHere } from "./FromDashboard";
import { AROUND, AroundTheNumber, NumberFormatSetting, type Numbers } from "./NumberFormatSetting";
import { ColumnSetting, SwitchSetting } from "./parts";
import { MoreSettings, TitleSetting } from "./WidgetHeadingConfig";

/** The number the tile shows: the one of the last date. */
function latest({ rows }: WidgetFacts, date = "", field = ""): unknown[] {
  const said = rows.filter((r) => numberIn(r[field]) !== null).map((r) => ({ at: dateIn(r[date]).getTime(), value: r[field] }));
  return said.length > 0 ? [said.reduce((last, point) => (point.at < last.at ? last : point)).value] : [];
}

interface TrendConfigProps {
  config: WidgetDisplayConfig;
  facts: WidgetFacts;
  onChange: (config: WidgetDisplayConfig) => void;
}

export function TrendConfig({ config, facts, onChange }: TrendConfigProps) {
  const field = config.field as string | undefined;
  const dates = datesOf(facts);
  const set = (patch: WidgetDisplayConfig) => onChange({ ...config, ...patch });
  const numbers: Numbers = { name: "Trend", ...numbersOfTile(config), numbers: latest(facts, config.dateField as string | undefined, field), onChange: set };
  // The name of the column says it nearly always: costs, returns, late orders.
  const isJudgedByHand = config.higherIsWorse !== undefined && !isPickedFromData(config, "higherIsWorse");
  return (
    <div id="configPanel-trend" className="space-y-1.5">
      <ColumnSetting id="selectTrendField" label="Value" value={field} columns={facts.numbers} onChange={(v) => set({ field: v })} />
      <ColumnSetting id="selectTrendDate" label="Date" value={config.dateField as string | undefined}
        columns={facts.columns.filter((c) => dates.includes(c.columnName))} onChange={(v) => set({ dateField: v })} />
      <TitleSetting config={config} onChange={onChange} placeholder={tileName(config)} />
      <NumberFormatSetting {...numbers} />
      <MoreSettings config={config} onChange={onChange} parts={AROUND} changed={saidHere(numbers.how) + (isJudgedByHand ? 1 : 0)} fromDashboard={<FromDashboard numbers={numbers} />}>
        {facts.rows.length > 1 && (
          <SwitchSetting id="chkTrendHigherIsWorse" label="Higher is worse" value={config.higherIsWorse === true} onChange={(v) => set({ higherIsWorse: v })} />
        )}
        <AroundTheNumber name="Trend" how={config} onChange={set} />
      </MoreSettings>
    </div>
  );
}
