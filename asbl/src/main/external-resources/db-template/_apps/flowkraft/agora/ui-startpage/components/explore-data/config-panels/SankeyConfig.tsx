"use client";

import type { WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import type { WidgetFacts } from "@/lib/explore-data/widget-data";
import { PALETTES } from "@/lib/explore-data/chart-colors";
import { endsOf, flowNumbers } from "@/lib/explore-data/smart-defaults";
import { NumberFormatSetting } from "./NumberFormatSetting";
import { ColumnSetting, SwatchesSetting, SwitchSetting } from "./parts";
import { MoreSettings, TitleSetting } from "./WidgetHeadingConfig";

interface SankeyConfigProps {
  config: WidgetDisplayConfig;
  facts: WidgetFacts;
  onChange: (config: WidgetDisplayConfig) => void;
}

export function SankeyConfig({ config, facts, onChange }: SankeyConfigProps) {
  const [source, target, field] = [config.sourceField, config.targetField, config.field] as (string | undefined)[];
  const set = (patch: WidgetDisplayConfig) => onChange({ ...config, ...patch });
  // A column cannot flow into itself: picking the one on the other side swaps the two.
  const pick = (part: "sourceField" | "targetField", column: string | undefined) => {
    const [here, there, other] = part === "sourceField" ? [source, target, "targetField"] : [target, source, "sourceField"];
    set({ [part]: column, ...(column !== undefined && column === there ? { [other]: here } : {}) });
  };
  const ends = endsOf(facts);
  const others = facts.dims.filter((c) => !ends.includes(c));
  const parts = flowNumbers(facts);
  const numbers = facts.numbers.filter((c) => parts.includes(c) || c.columnName === field);
  return (
    <div id="configPanel-sankey" className="space-y-1.5">
      <ColumnSetting id="selectSankeySource" label="From" value={source} columns={ends} others={others} onChange={(v) => pick("sourceField", v)} />
      <ColumnSetting id="selectSankeyTarget" label="To" value={target} columns={ends} others={others} onChange={(v) => pick("targetField", v)} />
      <ColumnSetting id="selectSankeyValue" label="Value" value={field} columns={numbers} onChange={(v) => set({ field: v })} />
      <TitleSetting config={config} onChange={onChange} />
      {field && <NumberFormatSetting name="Sankey" how={config} numbers={facts.rows.map((r) => r[field])} onChange={set} />}
      <SwatchesSetting id="btnSankeyPalette" label="Colors" value={(config.palette as string | undefined) ?? "default"} sets={PALETTES}
        onChange={(id) => set({ palette: id === "default" ? undefined : id })} />
      <SwitchSetting id="chkSankeyLabels" label="Write the numbers on the chart" value={config.valueLabels !== false} onChange={(on) => set({ valueLabels: on ? undefined : false })} />
      <MoreSettings config={config} onChange={onChange} isNamedByData parts={["clicksFilter"]}>
        <SwitchSetting id="chkSankeyClicksFilter" label="Clicks filter the dashboard" value={config.clicksFilter === true}
          onChange={(on) => set({ clicksFilter: on || undefined })} />
      </MoreSettings>
    </div>
  );
}
