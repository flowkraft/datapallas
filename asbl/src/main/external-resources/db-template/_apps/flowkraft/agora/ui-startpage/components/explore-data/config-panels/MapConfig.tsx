"use client";

import type { WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import type { WidgetFacts } from "@/lib/explore-data/widget-data";
import { isLatitude, isLongitude } from "@/lib/explore-data/smart-defaults";
import { ButtonsSetting, ColumnSetting, ListSetting, SwitchSetting } from "./parts";

const MAP_TYPES = [
  { value: "region", label: "Region" },
  { value: "pin", label: "Pins" },
  { value: "grid", label: "Grid" },
];

const REGIONS = [
  { value: "world_countries", label: "World countries" },
  { value: "us_states", label: "US states" },
];

interface MapConfigProps {
  config: WidgetDisplayConfig;
  facts: WidgetFacts;
  onChange: (config: WidgetDisplayConfig) => void;
}

export function MapConfig({ config, facts, onChange }: MapConfigProps) {
  const mapType = (config.mapType as string | undefined) ?? "region";
  const set = (patch: WidgetDisplayConfig) => onChange({ ...config, ...patch });
  // The columns named like a coordinate first; any other number can be one too.
  const coordinate = (part: "latitudeField" | "longitudeField", id: string, label: string, is: typeof isLatitude) => {
    const named = facts.columns.filter(is);
    return (
      <ColumnSetting id={id} label={label} value={config[part] as string | undefined} columns={named}
        others={facts.numbers.filter((c) => !named.includes(c))} onChange={(v) => set({ [part]: v })} />
    );
  };
  return (
    <div id="configPanel-map" className="space-y-1.5">
      <ButtonsSetting id="btnMapType" label="Map type" value={mapType} options={MAP_TYPES} onChange={(v) => set({ mapType: v })} />
      {mapType === "region" ? (
        <>
          <ColumnSetting id="selectMapDimension" label="Place" value={config.regionField as string | undefined} columns={facts.dims} onChange={(v) => set({ regionField: v })} />
          <ListSetting id="selectMapRegion" label="Map of" value={(config.region as string | undefined) ?? ""}
            options={config.region ? REGIONS : [{ value: "", label: "By the names in the data" }, ...REGIONS]}
            onChange={(v) => set({ region: v || undefined })} />
        </>
      ) : (
        <>
          {coordinate("latitudeField", "selectMapLatField", "Latitude", isLatitude)}
          {coordinate("longitudeField", "selectMapLonField", "Longitude", isLongitude)}
        </>
      )}
      <ColumnSetting id="selectMapMetric" label="Value" value={config.field as string | undefined} columns={facts.numbers} onChange={(v) => set({ field: v })} />
      {/* A map has no DSL Map of its own, so its clicks setting is a display-config key - the
          same key `slicer-filters.ts` reads and the publisher writes into `-map-config.json`. */}
      <SwitchSetting id="chkMapClicksFilter" label="Clicks filter the dashboard" value={config.clicksFilter === true}
        onChange={(on) => set({ clicksFilter: on || undefined })} />
    </div>
  );
}
