"use client";

import type { WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import type { WidgetFacts } from "@/lib/explore-data/widget-data";
import { openMoney } from "@/lib/explore-data/widget-settings";
import { ColumnList } from "./ColumnList";
import { FromDashboard } from "./FromDashboard";
import { moneyIn, WhichCurrency } from "./NumberFormatSetting";
import { MoreSettings, TitleSetting } from "./WidgetHeadingConfig";

interface DetailConfigProps {
  config: WidgetDisplayConfig;
  facts: WidgetFacts;
  onChange: (config: WidgetDisplayConfig) => void;
}

export function DetailConfig({ config, facts, onChange }: DetailConfigProps) {
  const own = config.currency as string | undefined;
  const money = moneyIn("Detail", openMoney(config, facts), own, (currency) => onChange({ ...config, currency }));
  return (
    <div id="configPanel-detail" className="space-y-1.5">
      <ColumnList type="detail" config={config} facts={facts} onChange={onChange} />
      <TitleSetting config={config} onChange={onChange} />
      {money && <WhichCurrency {...money} />}
      <MoreSettings config={config} onChange={onChange} changed={own ? 1 : 0} fromDashboard={money && <FromDashboard numbers={money} hasMoneyOnly />} />
    </div>
  );
}
