"use client";

import type { WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import type { WidgetFacts } from "@/lib/explore-data/widget-data";
import { DEFAULT_CURRENCY } from "@/lib/explore-data/number-format";
import { openMoney } from "@/lib/explore-data/widget-settings";
import { CurrencySetting } from "./NumberFormatSetting";

interface DetailConfigProps {
  config: WidgetDisplayConfig;
  facts: WidgetFacts;
  onChange: (config: WidgetDisplayConfig) => void;
}

/** Which columns the card shows. The numbers that only identify a row start unticked. */
export function DetailConfig({ config, facts, onChange }: DetailConfigProps) {
  const hidden = (config.hiddenColumns as string[] | undefined) ?? [];
  const toggle = (name: string) =>
    onChange({ ...config, hiddenColumns: hidden.includes(name) ? hidden.filter((n) => n !== name) : [...hidden, name] });
  return (
    <div id="configPanel-detail">
      {openMoney(config, facts).length > 0 && (
        <CurrencySetting name="Detail" value={(config.currency as string | undefined) ?? DEFAULT_CURRENCY} onChange={(currency) => onChange({ ...config, currency })} />
      )}
      <span className="text-xs text-base-content/70">Columns to show</span>
      <div className="mt-1 max-h-64 overflow-y-auto rounded-md border border-base-300 bg-base-100 p-1">
        {facts.columns.map((c) => (
          <label key={c.columnName} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-xs text-base-content hover:bg-base-200">
            <input
              id={`cbDetailColumn-${c.columnName}`} type="checkbox" className="checkbox checkbox-xs"
              checked={!hidden.includes(c.columnName)} onChange={() => toggle(c.columnName)}
            />
            <span className="truncate">{c.columnName}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
