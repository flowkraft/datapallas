"use client";

import type { WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import type { WidgetFacts } from "@/lib/explore-data/widget-data";
import { SLICER_MAX_VALUES, type SlicerDslOptions } from "@/lib/explore-data/dsl-sync/slicer-mapping";
import { ButtonsSetting, ColumnSetting, ListSetting, NumberSetting, SwitchSetting, TextSetting } from "./parts";

/**
 * ============================================================================
 * 📖 LLM / AI ASSISTANTS — READ FIRST
 *
 *   bkend/server/src/main/java/com/flowkraft/reporting/dsl/common/
 *     DSLPrinciplesReadme.java
 *
 * Especially Principle 4: every UI gesture in this Display tab panel mutates
 * the canonical DSL Map at displayConfig.dslConfig.
 * ============================================================================
 */

const SORT_OPTIONS = [
  { value: "asc", label: "A to Z" },
  { value: "desc", label: "Z to A" },
  { value: "count_desc", label: "Most rows first" },
  { value: "none", label: "As the data comes" },
];

const SEARCH_OPTIONS = [
  { value: "auto", label: "When long" },
  { value: "on", label: "Always" },
  { value: "off", label: "Never" },
] as const;

interface SlicerConfigProps {
  config: WidgetDisplayConfig;
  facts: WidgetFacts;
  /** The table this slicer reads, for the one line that says what the slicer filters. */
  table?: string;
  onChange: (config: WidgetDisplayConfig) => void;
}

/** "240px" is 240; "auto" and none are undefined. */
function heightInPx(height: unknown): number | undefined {
  const px = /^(\d+)px$/.exec(String(height ?? ""));
  return px ? Number(px[1]) : undefined;
}

export function SlicerConfig({ config, facts, table, onChange }: SlicerConfigProps) {
  const map = (config.dslConfig as SlicerDslOptions | undefined) ?? {};
  const set = (patch: Partial<SlicerDslOptions>) =>
    onChange({ ...config, dslConfig: Object.fromEntries(Object.entries({ ...map, ...patch }).filter(([, v]) => v !== undefined)) });
  const height = heightInPx(map.height);
  return (
    <div id="configPanel-slicer" className="space-y-1.5">
      <ColumnSetting id="selectSlicerField" label="Column" value={map.field} columns={facts.dims}
        others={facts.columns.filter((c) => !facts.dims.includes(c))} onChange={(v) => set({ field: v })} />
      {/* The two filters have two jobs, and each says its own in one line, no more (no cockpit).
          The slicer applies by itself. The filter bar is a parameter the author
          places in their own SQL. */}
      <p id="txtSlicerRole" className="text-[11px] leading-relaxed text-base-content/60">
        Filters every widget built on {table || "this table"}. To put a value into your own SQL, use the filter bar.
      </p>
      <TextSetting id="inputSlicerLabel" label="Label" value={map.label ?? ""} placeholder={map.field} onChange={(v) => set({ label: v || undefined })} />
      <SwitchSetting id="chkSlicerMultiSelect" label="Several values at once" value={map.control !== "select"} onChange={(on) => set({ control: on ? undefined : "select" })} />
      <ListSetting id="selectSlicerSort" label="Order" value={map.sort ?? "asc"} options={SORT_OPTIONS} onChange={(v) => set({ sort: v === "asc" ? undefined : v })} />
      <ButtonsSetting id="btnSlicerSearch" label="Search box" value={map.showSearch === undefined ? "auto" : map.showSearch ? "on" : "off"}
        options={SEARCH_OPTIONS} onChange={(v) => set({ showSearch: v === "auto" ? undefined : v === "on" })} />
      <SwitchSetting id="chkSlicerShowCount" label="Number of rows beside each value" value={map.showCount === true} onChange={(on) => set({ showCount: on || undefined })} />
      <NumberSetting id="inputSlicerMaxValues" label="Values at most" value={map.maxValues} placeholder={String(SLICER_MAX_VALUES)}
        rules={{ whole: true, atLeast: 1 }} onChange={(v) => set({ maxValues: v })} />
      <NumberSetting id="inputSlicerHeight" label="Height" value={height} unit="px" rules={{ whole: true, atLeast: 40 }}
        onChange={(v) => set({ height: v === undefined ? undefined : `${v}px` })} />
    </div>
  );
}
