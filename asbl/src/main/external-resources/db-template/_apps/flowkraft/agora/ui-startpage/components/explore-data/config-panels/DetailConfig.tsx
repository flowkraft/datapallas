"use client";

import type { WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import type { WidgetFacts } from "@/lib/explore-data/widget-data";
import { DEFAULT_CURRENCY } from "@/lib/explore-data/number-format";
import { openMoney } from "@/lib/explore-data/widget-settings";
import { ColumnList } from "./ColumnList";
import { CurrencySetting } from "./NumberFormatSetting";
import { MoreSettings, TitleSetting } from "./WidgetHeadingConfig";

interface DetailConfigProps {
  config: WidgetDisplayConfig;
  facts: WidgetFacts;
  onChange: (config: WidgetDisplayConfig) => void;
}

export function DetailConfig({ config, facts, onChange }: DetailConfigProps) {
  return (
    <div id="configPanel-detail" className="space-y-1.5">
      <ColumnList type="detail" config={config} facts={facts} onChange={onChange} />
      <TitleSetting config={config} onChange={onChange} />
      {openMoney(config, facts).length > 0 && (
        <CurrencySetting name="Detail" value={(config.currency as string | undefined) ?? DEFAULT_CURRENCY} onChange={(currency) => onChange({ ...config, currency })} />
      )}
      <MoreSettings config={config} onChange={onChange} />
    </div>
  );
}
