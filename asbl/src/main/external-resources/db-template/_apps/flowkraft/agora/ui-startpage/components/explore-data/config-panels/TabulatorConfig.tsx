"use client";

/**
 * ============================================================================
 * 📖 LLM / AI ASSISTANTS — READ FIRST
 *
 *   bkend/server/src/main/java/com/flowkraft/reporting/dsl/common/
 *     DSLPrinciplesReadme.java
 *
 * Especially Principle 4: every setting here is a word of the canonical DSL Map at displayConfig.dslConfig.
 * ============================================================================
 */
import type { WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import type { WidgetFacts } from "@/lib/explore-data/widget-data";
import { tableOf, withTableKey, withTableOption, type TabulatorDslOptions } from "@/lib/explore-data/dsl-sync/tabulator-mapping";
import { columnsWithTotal, openMoney } from "@/lib/explore-data/widget-settings";
import { ColumnList } from "./ColumnList";
import { FromDashboard } from "./FromDashboard";
import { moneyIn, WhichCurrency } from "./NumberFormatSetting";
import { ListSetting, NumberSetting, SwitchSetting } from "./parts";
import { MoreSettings, TitleSetting } from "./WidgetHeadingConfig";

/** The looks of Tabulator a person can tell apart; the others are for the code view. */
const THEMES = [
  { value: "", label: "As the dashboard" },
  { value: "light", label: "Light" },
  { value: "midnight", label: "Dark" },
  { value: "simple", label: "Simple" },
  { value: "modern", label: "Modern" },
];
/** So few rows are seen without turning a page. */
const FEW_ROWS = 10;

interface TabulatorConfigProps {
  config: WidgetDisplayConfig;
  facts: WidgetFacts;
  onChange: (config: WidgetDisplayConfig) => void;
}

export function TabulatorConfig({ config, facts, onChange }: TabulatorConfigProps) {
  const table = tableOf(config);
  const options = table.options ?? {};
  const set = (dslConfig: TabulatorDslOptions) => onChange({ ...config, dslConfig });
  const isOneRow = facts.rowCount === 1;

  // Without pages the table scrolls in its place, however many rows it has.
  const hasPages = options.pagination === true;
  const setPageSize = (paginationSize: number | undefined) => {
    const { pagination: _pages, paginationSize: _size, paginationCounter: _counter, ...rest } = options;
    set({ ...table, options: paginationSize === undefined ? rest : { ...rest, pagination: true, paginationSize, paginationCounter: "rows" } });
  };

  const columnDefaults = (options.columnDefaults as Record<string, unknown> | undefined) ?? {};
  const hasSearch = columnDefaults.headerFilter !== undefined;
  const setSearch = (on: boolean) => {
    const { headerFilter: _was, ...others } = columnDefaults;
    const next = on ? { ...others, headerFilter: "input" } : others;
    set(withTableOption(table, "columnDefaults", Object.keys(next).length > 0 ? next : undefined));
  };

  const theme = options.theme ?? "";
  const themes = THEMES.some((t) => t.value === theme) ? THEMES : [...THEMES, { value: theme, label: theme }];
  const hasTotals = table.totals === true;
  const money = moneyIn("Table", openMoney(config, facts), table.currency, (currency) => set(withTableKey(table, "currency", currency)));
  return (
    <div id="configPanel-tabulator" className="space-y-1.5">
      <ColumnList type="tabulator" config={config} facts={facts} onChange={onChange} />
      <TitleSetting config={config} onChange={onChange} />
      {money && <WhichCurrency {...money} />}
      {(hasTotals || (!isOneRow && columnsWithTotal(config, facts).length > 0)) && (
        <SwitchSetting id="chkTableTotals" label="Totals" value={hasTotals} onChange={(on) => set(withTableKey(table, "totals", on || undefined))} />
      )}
      <MoreSettings config={config} onChange={onChange} changed={[hasPages, hasSearch, theme !== "", table.clicksFilter, table.currency].filter(Boolean).length}
        fromDashboard={money && <FromDashboard numbers={money} hasMoneyOnly />}>
        {(hasPages || (facts.rowCount ?? 0) > FEW_ROWS) && (
          <NumberSetting id="inputTabulatorPageSize" label="Rows per page" value={hasPages ? options.paginationSize : undefined} placeholder={hasPages ? "as many as fit" : "all"} rules={{ whole: true, atLeast: 1, atMost: 1000 }} onChange={setPageSize} />
        )}
        {(hasSearch || !isOneRow) && <SwitchSetting id="chkTableSearch" label="Search in each column" value={hasSearch} onChange={setSearch} />}
        <ListSetting id="selectTabulatorTheme" label="Theme" value={theme} options={themes} onChange={(v) => set(withTableOption(table, "theme", v || undefined))} />
        <SwitchSetting id="chkTableClicksFilter" label="Clicks filter the dashboard" value={table.clicksFilter === true} onChange={(on) => set(withTableKey(table, "clicksFilter", on || undefined))} />
      </MoreSettings>
    </div>
  );
}
