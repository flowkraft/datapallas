"use client";

import type { WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import type { WidgetFacts } from "@/lib/explore-data/widget-data";
import { ColumnSetting, SwatchesSetting } from "./parts";

const PALETTES = [
  { id: "default", label: "Default", colors: ["#509ee3","#88bf4d","#a989c5","#ef8c8c","#f9d45c"] },
  { id: "warm",    label: "Warm",    colors: ["#d62728","#ff7f0e","#ffbb78","#8c564b","#e377c2"] },
  { id: "cool",    label: "Cool",    colors: ["#1f77b4","#aec7e8","#2ca02c","#9467bd","#17becf"] },
  { id: "pastel",  label: "Pastel",  colors: ["#a8dadc","#f4a261","#e9c46a","#2a9d8f","#e76f51"] },
  { id: "mono",    label: "Mono",    colors: ["#1a1a1a","#555","#888","#aaa","#ccc"] },
] as const;

interface SankeyConfigProps {
  config: WidgetDisplayConfig;
  facts: WidgetFacts;
  onChange: (config: WidgetDisplayConfig) => void;
}

export function SankeyConfig({ config, facts, onChange }: SankeyConfigProps) {
  const [source, target] = [config.sourceField, config.targetField] as (string | undefined)[];
  const set = (patch: WidgetDisplayConfig) => onChange({ ...config, ...patch });
  // A column cannot flow into itself: picking the one on the other side swaps the two.
  const pick = (part: "sourceField" | "targetField", column: string | undefined) => {
    const [here, there, other] = part === "sourceField" ? [source, target, "targetField"] : [target, source, "sourceField"];
    set({ [part]: column, ...(column !== undefined && column === there ? { [other]: here } : {}) });
  };
  return (
    <div id="configPanel-sankey" className="space-y-1.5">
      <ColumnSetting id="selectSankeySource" label="From" value={source} columns={facts.dims} onChange={(v) => pick("sourceField", v)} />
      <ColumnSetting id="selectSankeyTarget" label="To" value={target} columns={facts.dims} onChange={(v) => pick("targetField", v)} />
      <ColumnSetting id="selectSankeyValue" label="Value" value={config.field as string | undefined} columns={facts.numbers} onChange={(v) => set({ field: v })} />
      <SwatchesSetting id="btnSankeyPalette" label="Colors" value={(config.sankeyPalette as string) ?? "default"} sets={PALETTES} onChange={(v) => set({ sankeyPalette: v })} />
    </div>
  );
}
