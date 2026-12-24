"use client";

import type { WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import type { WidgetFacts } from "@/lib/explore-data/widget-data";
import { isPickedFromData, pickedAgain } from "@/lib/explore-data/widget-settings";
import { ColumnSetting, ListSetting, NumberSetting, SwitchSetting, TextSetting } from "./parts";

const FORMATS = [
  { value: "number", label: "Number (1,234.5)" },
  { value: "currency", label: "Currency ($1,234)" },
  { value: "percent", label: "Percent (73%)" },
  { value: "raw", label: "Raw (no formatting)" },
];

interface GaugeConfigProps {
  config: WidgetDisplayConfig;
  facts: WidgetFacts;
  onChange: (config: WidgetDisplayConfig) => void;
}

export function GaugeConfig({ config, facts, onChange }: GaugeConfigProps) {
  const field = config.field as string | undefined;
  const [min, max] = [config.min, config.max] as (number | undefined)[];
  const bands = (config.gaugeBands as { to: number; color: string }[] | undefined) ?? [];
  const isReversed = config.gaugeBandsReverse === true;
  const set = (patch: WidgetDisplayConfig) => onChange({ ...config, ...patch });
  return (
    <div id="configPanel-gauge" className="space-y-1.5">
      <ColumnSetting id="selectGaugeField" label="Value" value={field} columns={facts.numbers} onChange={(v) => set({ field: v })} />
      <NumberSetting id="inputGaugeMin" label="Minimum" value={min} rules={{ below: { value: max, name: "the maximum" } }} onChange={(v) => set({ min: v })} />
      <NumberSetting id="inputGaugeMax" label="Maximum" value={max} rules={{ above: { value: min, name: "the minimum" } }} onChange={(v) => set({ max: v })} />
      <TextSetting id="inputGaugeLabel" label="Label" value={(config.label as string) ?? ""} placeholder={field} onChange={(v) => set({ label: v })} />
      <ListSetting id="selectGaugeFormat" label="Number format" value={(config.gaugeFormat as string) ?? "number"} options={FORMATS} onChange={(v) => set({ gaugeFormat: v })} />
      {bands.map((band, i) => (
        <NumberSetting
          key={i} id={`inputGaugeBand-${i}`} value={band.to}
          label={<span className="flex items-center gap-1.5">
            {/* Reversed, the gauge draws the colors from the other end; the swatches say what is drawn. */}
            <span className="h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: bands[isReversed ? bands.length - 1 - i : i].color }} />up to
          </span>}
          rules={{ above: { value: bands[i - 1]?.to, name: "the one before" }, below: { value: bands[i + 1]?.to, name: "the next one" } }}
          onChange={(to) => { if (to !== undefined) set({ gaugeBands: bands.map((b, at) => (at === i ? { ...b, to } : b)) }); }}
        />
      ))}
      {bands.length > 0 && !isPickedFromData(config, "gaugeBands") && (
        <button id="btnResetGaugeBands" type="button" onClick={() => onChange(pickedAgain(config, "gaugeBands"))}
          className="ml-auto block text-[11px] text-base-content/60 hover:text-base-content">
          Even bands again
        </button>
      )}
      <SwitchSetting id="cbGaugeHigherIsWorse" label="Higher is worse" value={isReversed} onChange={(v) => set({ gaugeBandsReverse: v })} />
    </div>
  );
}
