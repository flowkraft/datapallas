"use client";

import type { WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import type { WidgetFacts } from "@/lib/explore-data/widget-data";
import { gaugeBands, type GaugeBand } from "@/lib/explore-data/gauge-scale";
import { isPickedFromData, limitOf, numbersOfTile, tileName, withNone } from "@/lib/explore-data/widget-settings";
import { FromDashboard, saidHere } from "./FromDashboard";
import { AROUND, AmountSetting, AroundTheNumber, NumberFormatSetting, type Numbers } from "./NumberFormatSetting";
import { ButtonsSetting, ColumnSetting, SwitchSetting } from "./parts";
import { MoreSettings, TitleSetting } from "./WidgetHeadingConfig";

const HOW_MANY = [{ value: "0", label: "None" }, { value: "2", label: "2" }, { value: "3", label: "3" }];

interface GaugeConfigProps {
  config: WidgetDisplayConfig;
  facts: WidgetFacts;
  onChange: (config: WidgetDisplayConfig) => void;
}

export function GaugeConfig({ config, facts, onChange }: GaugeConfigProps) {
  const { format } = config;
  const field = config.field as string | undefined;
  const set = (patch: WidgetDisplayConfig) => onChange({ ...config, ...patch });
  const numbers: Numbers = { name: "Gauge", ...numbersOfTile(config), numbers: facts.rows.map((r) => r[field ?? ""]), onChange: set };

  const [min, max] = [config.min as number | undefined, limitOf("max", config, facts)];
  const own = (part: "min" | "max") => (isPickedFromData(config, part) ? undefined : (config[part] as number | undefined));
  const others = facts.numbers.filter((c) => c.columnName !== field);

  const bands = (config.bands as GaugeBand[] | undefined) ?? [];
  const drawn = gaugeBands(bands, { min: min ?? 0, max: max ?? 100 }, config.higherIsWorse === true);
  /** The end of the nearest range that has one, on one side of a range. */
  const typedNear = (at: number, step: 1 | -1) => {
    for (let i = at + step; i >= 0 && i < bands.length - 1; i += step) if (bands[i].to !== undefined) return bands[i].to;
    return undefined;
  };
  const setBand = (at: number, to: number | undefined) =>
    set({ bands: bands.map(({ to: was, ...band }, i) => { const end = i === at ? to : was; return end === undefined ? band : { ...band, to: end }; }) });

  return (
    <div id="configPanel-gauge" className="space-y-1.5">
      <ColumnSetting id="selectGaugeField" label="Value" value={field} columns={facts.numbers} onChange={(v) => set({ field: v })} />
      <TitleSetting config={config} onChange={onChange} placeholder={tileName(config)} />
      <AmountSetting id="inputGaugeMin" label="Minimum" format={format} value={own("min")} automatic={min}
        below={{ value: config.maxField ? max : own("max"), name: "the maximum" }} onChange={(v) => set({ min: v })} />
      {others.length > 0 && (
        <ColumnSetting id="selectGaugeMaxField" label="Maximum from" value={config.maxField as string | undefined} columns={others} none="A number I type"
          onChange={(v) => (v ? set({ maxField: v }) : onChange({ ...withNone(config, "maxField"), max }))} />
      )}
      {!config.maxField && (
        <AmountSetting id="inputGaugeMax" label="Maximum" format={format} value={own("max")} automatic={max}
          above={{ value: own("min"), name: "the minimum" }} onChange={(v) => set({ max: v })} />
      )}
      <ButtonsSetting id="btnGaugeBands" label="Colored ranges" value={String(bands.length)} options={HOW_MANY}
        onChange={(n) => set({ bands: n === "0" ? undefined : Array.from({ length: Number(n) }, () => ({})) })} />
      {bands.slice(0, -1).map((band, i) => (
        <AmountSetting
          key={i} id={`inputGaugeBand-${i}`} format={format} value={band.to} automatic={drawn[i].to}
          label={<span className="flex items-center gap-1.5">
            <span className="h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: drawn[i].color }} />up to
          </span>}
          above={{ value: typedNear(i, -1) ?? min }} below={{ value: typedNear(i, 1) ?? (config.maxField ? undefined : max) }}
          onChange={(to) => setBand(i, to)}
        />
      ))}
      {bands.length > 0 && (
        <SwitchSetting id="chkGaugeHigherIsWorse" label="Higher is worse" value={config.higherIsWorse === true} onChange={(v) => set({ higherIsWorse: v })} />
      )}
      <NumberFormatSetting {...numbers} />
      <MoreSettings config={config} onChange={onChange} parts={AROUND} changed={saidHere(numbers.how)} fromDashboard={<FromDashboard numbers={numbers} />}>
        <AroundTheNumber name="Gauge" how={config} onChange={set} />
      </MoreSettings>
    </div>
  );
}
