"use client";

import type { WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import type { ColumnSchema } from "@/lib/explore-data/types";
import { getFieldKind } from "@/lib/explore-data/field-utils";
import { autoPickMeasure } from "@/lib/explore-data/smart-defaults";
import { pickColumnFormat } from "@/lib/explore-data/type-formatters";
import { AutoBadge, isAutoField, clearAutoFlag } from "./AutoBadge";

const FORMATS = [
  { value: "number", label: "Number (1,234)" },
  { value: "currency", label: "Currency ($1,234)" },
  { value: "percent", label: "Percent (73.1%)" },
  { value: "compact", label: "Compact (1.2K)" },
  { value: "raw", label: "Raw value" },
];

interface ValueConfigProps {
  config: WidgetDisplayConfig;
  columns: ColumnSchema[];
  onChange: (config: WidgetDisplayConfig) => void;
}

export function ValueConfig({ config, columns, onChange }: ValueConfigProps) {
  // `effective = config || autoPick || fallback` pattern so the <select>
  // reflects the smart-default pick when the user hasn't overridden it, without
  // needing a reactive effect to write the pick back into displayConfig. Mirrors
  // ValueWidget's render-side logic so Canvas and Config see the same field.
  const configField = (config.field as string) || "";
  const autoField = autoPickMeasure(columns)?.columnName ?? "";
  const field = configField || autoField;
  const inferredFormat = field
    ? (pickColumnFormat({ columnName: field, typeName: "DOUBLE", isNullable: true }).kind === "currency"
        ? "currency" : "number")
    : "number";
  const format = (config.format as string) || inferredFormat;
  const label = (config.label as string) || "";
  // What goes around the value: the currency sign of a column no format covers, a unit, a
  // percent sign of a number that is already a percentage. Written as typed, spaces and all.
  const prefix = (config.prefix as string) || "";
  const suffix = (config.suffix as string) || "";

  const measures = columns.filter((c) => getFieldKind(c) === "measure");
  const dimensions = columns.filter((c) => getFieldKind(c) === "dimension");
  // If the stored field isn't in the current option list (e.g. columns haven't
  // loaded yet), fall back to the first available column so the <select> always
  // has a matching <option>. Without this guard React sets value="Freight_sum"
  // before the option exists, the browser snaps the DOM to "", and React never
  // re-syncs because it sees the value prop as unchanged.
  const allOptionNames = [...measures, ...dimensions].map((c) => c.columnName);
  const effectiveField = allOptionNames.includes(field)
    ? field
    : (measures[0]?.columnName ?? dimensions[0]?.columnName ?? "");

  return (
    <div id="configPanel-value" className="space-y-3">
      {/* Field */}
      <div>
        <span className="text-xs text-base-content/60">
          Value field <span className="text-emerald-500">(measure)</span>
          {isAutoField(config, "field") && <AutoBadge reason="First non-ID numeric column." />}
        </span>
        <select
          id="selectValueField"
          value={effectiveField}
          onChange={(e) => onChange(clearAutoFlag({ ...config, field: e.target.value }, "field"))}
          className="w-full mt-1 text-sm bg-base-100 border border-base-300 rounded-md px-2 py-1.5 text-base-content"
        >
          <option value="">First column</option>
          {measures.length > 0 && (
            <optgroup label="Measures">
              {measures.map((c) => (
                <option key={c.columnName} value={c.columnName}>{c.columnName}</option>
              ))}
            </optgroup>
          )}
          {dimensions.length > 0 && (
            <optgroup label="Dimensions">
              {dimensions.map((c) => (
                <option key={c.columnName} value={c.columnName}>{c.columnName}</option>
              ))}
            </optgroup>
          )}
        </select>
      </div>

      {/* Format */}
      <div>
        <span className="text-xs text-base-content/60">
          Format
          {!config.format && <AutoBadge reason="Inferred from column name: currency for price/revenue/freight/etc., else plain number." />}
        </span>
        <select
          id="selectValueFormat"
          value={format}
          onChange={(e) => onChange(clearAutoFlag({ ...config, format: e.target.value }, "format"))}
          className="w-full mt-1 text-sm bg-base-100 border border-base-300 rounded-md px-2 py-1.5 text-base-content"
        >
          {FORMATS.map((f) => (
            <option key={f.value} value={f.value}>{f.label}</option>
          ))}
        </select>
      </div>

      {/* Label */}
      <div>
        <span className="text-xs text-base-content/60">Label</span>
        <input
          id="inputValueLabel"
          value={label}
          onChange={(e) => onChange({ ...config, label: e.target.value })}
          placeholder="Auto from field name"
          className="w-full mt-1 text-sm bg-base-100 border border-base-300 rounded-md px-2 py-1.5 text-base-content"
        />
      </div>

      {/* Before and after the value */}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <span className="text-xs text-base-content/60">Prefix</span>
          <input
            id="inputValuePrefix"
            value={prefix}
            onChange={(e) => onChange({ ...config, prefix: e.target.value })}
            placeholder="€ "
            className="w-full mt-1 text-sm bg-base-100 border border-base-300 rounded-md px-2 py-1.5 text-base-content"
          />
        </div>
        <div>
          <span className="text-xs text-base-content/60">Suffix</span>
          <input
            id="inputValueSuffix"
            value={suffix}
            onChange={(e) => onChange({ ...config, suffix: e.target.value })}
            placeholder=" %"
            className="w-full mt-1 text-sm bg-base-100 border border-base-300 rounded-md px-2 py-1.5 text-base-content"
          />
        </div>
      </div>
    </div>
  );
}
