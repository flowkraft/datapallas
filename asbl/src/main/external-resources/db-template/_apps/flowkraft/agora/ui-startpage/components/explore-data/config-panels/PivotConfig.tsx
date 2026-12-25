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
import { useCanvasStore, type WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import type { WidgetFacts } from "@/lib/explore-data/widget-data";
import { titleOfColumn, type ColumnSettingsMap } from "@/lib/explore-data/column-settings";
import { listsOf, pivotOf, withPivotKey, type PivotDslOptions, type PivotOrder } from "@/lib/explore-data/dsl-sync/pivot-mapping";
import { canSummarize, fieldsFor, hasTotals, offersFor, pivotProblem, wideColumns } from "@/lib/explore-data/pivot-layout";
import { datesOf } from "@/lib/explore-data/smart-defaults";
import { isPickedFromData, openMoney } from "@/lib/explore-data/widget-settings";
import { FromDashboard } from "./FromDashboard";
import { moneyIn, WhichCurrency } from "./NumberFormatSetting";
import { ButtonsSetting, ListSetting, SwitchSetting } from "./parts";
import { PivotFields } from "./PivotFields";
import { MoreSettings, TitleSetting } from "./WidgetHeadingConfig";

const SUMMARIES = [
  { value: "", label: "Automatic" },
  { value: "sum", label: "Sum" },
  { value: "average", label: "Average" },
  { value: "count", label: "Count" },
  { value: "countUnique", label: "Count distinct" },
  { value: "minimum", label: "Minimum" },
  { value: "maximum", label: "Maximum" },
];
/** The orders of the rows, or of the columns, in the words of a chart. Of several numbers the first one says which row is the largest: `by`. */
function ordersOf(facts: WidgetFacts, fields: string[], order: PivotOrder, by: string): { value: PivotOrder; label: string }[] {
  const isTime = fields.length > 0 && fields.every((name) => datesOf(facts).includes(name));
  return [
    { value: "value_z_to_a", label: `Largest${by} first` },
    { value: "value_a_to_z", label: `Smallest${by} first` },
    { value: "key_a_to_z", label: isTime ? "By date" : "By name" },
    { value: "key_z_to_a", label: isTime ? "By date, newest first" : "By name, from the end" },
    ...(facts.isSorted || order === "as_in_data" ? [{ value: "as_in_data" as const, label: "As in the data" }] : []),
  ];
}
/** What a cell of a heat map is compared with. */
const HEATS = [{ value: "heatmap", label: "All" }, { value: "rowHeatmap", label: "Its row" }, { value: "columnHeatmap", label: "Its column" }] as const;
type Heat = (typeof HEATS)[number]["value"];

interface PivotConfigProps {
  config: WidgetDisplayConfig;
  facts: WidgetFacts;
  onChange: (config: WidgetDisplayConfig) => void;
}

/** A word of the DSL the panel has no name for, as "median", is shown as it is, and not lost. */
const withWord = <T extends string>(options: readonly { value: T; label: string }[], word: T) =>
  (options.some((o) => o.value === word) ? options : [...options, { value: word, label: word }]);

export function PivotConfig({ config, facts, onChange }: PivotConfigProps) {
  const pivot = pivotOf(config);
  const lists = listsOf(pivot);
  const { rows, cols, values } = lists;
  const set = (dslConfig: PivotDslOptions) => onChange({ ...config, dslConfig });
  const setKey = <K extends keyof PivotDslOptions>(key: K, value: PivotDslOptions[K]) => set(withPivotKey(pivot, key, value));

  const money = moneyIn("Pivot", openMoney(config, facts).filter((name) => values.includes(name)), pivot.currency, (currency) => setKey("currency", currency));
  const heat = HEATS.find((h) => h.value === pivot.type)?.value;
  const [hasRowTotals, hasColTotals] = [pivot.rowTotals ?? true, pivot.colTotals ?? true];
  // Without a value the rows are counted, where they can be: these are numbers too.
  const isCounted = values.length === 0 && pivotProblem(config, facts) === null;
  const hasNumbers = values.length > 0 || isCounted;
  const wide = wideColumns(lists, facts);
  const isSummed = hasNumbers && hasTotals(pivot, facts);
  const titleOf = (field: string) => titleOfColumn(field, config.columnSettings as ColumnSettingsMap | undefined);
  const by = values.length > 1 ? ` ${titleOf(values[0])}` : "";
  const isOrdered = (part: string) => !isPickedFromData(config, part);
  const [hasRows, hasCols] = [rows.length > 0, cols.length > 0];
  const [rowOrder, colOrder] = [pivot.rowOrder ?? "key_a_to_z", pivot.colOrder ?? "key_a_to_z"];
  return (
    <div id="configPanel-pivot" className="space-y-1.5">
      <PivotFields
        lists={lists} hasMore={(zone) => fieldsFor(zone, lists, facts).length > 0} offers={(zone) => offersFor(zone, lists, facts)}
        notes={{ ...(isCounted ? { values: "The rows are counted" } : {}), ...(wide ? { cols: `${wide.toLocaleString("en-US")} columns side by side` } : {}) }}
        title={titleOf}
        onChange={(next) => set({ ...pivot, ...next })}
        onOpen={(field) => { const { selectedWidgetId, openColumnSettings } = useCanvasStore.getState(); if (selectedWidgetId) openColumnSettings(selectedWidgetId, field); }}
      />
      <TitleSetting config={config} onChange={onChange} />
      {money && <WhichCurrency {...money} />}
      {canSummarize(pivot, facts) && (
        <ListSetting id="selectPivotAggregation" label="Summarize by" value={pivot.aggregation ?? ""} options={withWord(SUMMARIES, pivot.aggregation ?? "")}
          onChange={(word) => setKey("aggregation", word || undefined)} />
      )}
      {hasNumbers && <SwitchSetting id="chkPivotHeatmap" label="Heat map" value={heat !== undefined} onChange={(on) => setKey("type", on ? "heatmap" : undefined)} />}
      {hasCols && (isSummed || !hasRowTotals) && (
        <SwitchSetting id="chkPivotRowTotals" label="Row totals" value={hasRowTotals} onChange={(on) => setKey("rowTotals", on ? undefined : false)} />
      )}
      {hasRows && (isSummed || !hasColTotals) && (
        <SwitchSetting id="chkPivotColTotals" label="Column totals" value={hasColTotals} onChange={(on) => setKey("colTotals", on ? undefined : false)} />
      )}
      <MoreSettings config={config} onChange={onChange} changed={[
        hasRows && isOrdered("pivotRowOrder"), hasCols && isOrdered("pivotColOrder"), heat !== undefined && heat !== "heatmap", pivot.subtotals, pivot.fieldList, pivot.currency,
      ].filter(Boolean).length} fromDashboard={money && <FromDashboard numbers={money} hasMoneyOnly />}>
        {hasRows && (pivot.subtotals || (rows.length > 1 && isSummed)) && (
          <SwitchSetting id="chkPivotSubtotals" label="Subtotals" value={pivot.subtotals === true} onChange={(on) => setKey("subtotals", on || undefined)} />
        )}
        {hasRows && <ListSetting id="selectPivotRowOrder" label="Row order" value={rowOrder} options={ordersOf(facts, rows, rowOrder, by)} onChange={(v) => setKey("rowOrder", v as PivotOrder)} />}
        {hasCols && <ListSetting id="selectPivotColOrder" label="Column order" value={colOrder} options={ordersOf(facts, cols, colOrder, by)} onChange={(v) => setKey("colOrder", v as PivotOrder)} />}
        {heat && hasRows && hasCols && <ButtonsSetting<Heat> id="btnPivotHeat" label="Heat within" value={heat} options={HEATS} onChange={(v) => setKey("type", v)} />}
        <SwitchSetting id="chkPivotFieldList" label="Readers can rearrange it" value={pivot.fieldList === true} onChange={(on) => setKey("fieldList", on || undefined)} />
      </MoreSettings>
    </div>
  );
}
