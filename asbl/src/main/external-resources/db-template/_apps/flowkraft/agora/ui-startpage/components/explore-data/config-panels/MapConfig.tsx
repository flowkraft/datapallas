"use client";

import type { WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import type { WidgetFacts } from "@/lib/explore-data/widget-data";
import { PALETTES, seenThrough } from "@/lib/explore-data/chart-colors";
import { type MapRegion, regionsOf } from "@/lib/explore-data/places";
import { flowNumbers, isLatitude, isLongitude, isPinned, isPlace, needsQuestion, placeNumbers } from "@/lib/explore-data/smart-defaults";
import { numbersOfTile, withNone } from "@/lib/explore-data/widget-settings";
import { FromDashboard, saidHere } from "./FromDashboard";
import { NumberFormatSetting, type Numbers } from "./NumberFormatSetting";
import { ButtonsSetting, ColumnSetting, ListSetting, SwatchesSetting, SwitchSetting } from "./parts";
import { MoreSettings, TitleSetting } from "./WidgetHeadingConfig";

const MAP_TYPES = [
  { value: "region", label: "Regions" },
  { value: "pin", label: "Points" },
  { value: "grid", label: "Heat map" },
];

const REGIONS: { value: MapRegion; label: string }[] = [
  { value: "world_countries", label: "Countries of the world" },
  { value: "us_states", label: "US states" },
];

/** A map has one color in its shades: the first of each set. */
const SHADES = PALETTES.map((set) => ({ ...set, colors: [0.25, 0.5, 0.75, 1].map((part) => seenThrough(set.colors[0], part)) }));

interface MapConfigProps {
  config: WidgetDisplayConfig;
  facts: WidgetFacts;
  onChange: (config: WidgetDisplayConfig) => void;
}

export function MapConfig({ config, facts, onChange }: MapConfigProps) {
  const mapType = (config.mapType as string | undefined) ?? "region";
  const [field, place] = [config.field, config.regionField] as (string | undefined)[];
  const set = (patch: WidgetDisplayConfig) => onChange({ ...config, ...patch });

  const isRegion = mapType === "region";
  // A place among the groups that this map does not ask for can be the one it is drawn by.
  const others = facts.groups.filter((name) => !facts.columns.some((c) => c.columnName === name)).map((columnName) => ({ columnName, typeName: "VARCHAR", isNullable: true }));
  const places = [...facts.dims, ...others].filter((c) => isPlace(c) || c.columnName === place);
  const types = MAP_TYPES.filter(({ value }) => value === mapType || (value === "region" ? facts.columns.some(isPlace) : isPinned(facts)));

  const kinds = types.length > 1 && <ButtonsSetting id="btnMapType" label="Show" value={mapType} options={types} onChange={(v) => set({ mapType: v })} />;
  const title = <TitleSetting config={config} onChange={onChange} />;
  if (needsQuestion("map", config, facts)) return <div id="configPanel-map" className="space-y-1.5">{kinds}{title}</div>;

  // The columns named like a coordinate first; any other number can be one too.
  const coordinate = (part: "latitudeField" | "longitudeField", is: typeof isLatitude) => {
    const columns = facts.columns.filter(is);
    const others = facts.numbers.filter((c) => !columns.includes(c));
    return { value: config[part] as string | undefined, columns, others, onChange: (v: string | undefined) => set({ [part]: v }) };
  };

  const amounts = isRegion ? placeNumbers(facts, place) : flowNumbers(facts);
  const columns = facts.numbers.filter((c) => amounts.includes(c) || c.columnName === field);
  const values = (column: string | undefined) => (column === undefined ? [] : facts.rows.map((r) => r[column]));
  // CA, DE and IN are countries and states both.
  const maps = isRegion ? regionsOf(values(place)) : [];
  const isEither = isRegion && (maps.length > 1 || (config.region ?? "world_countries") !== (maps[0] ?? "world_countries"));
  const numbers: Numbers | undefined = field === undefined ? undefined : { name: "Map", ...numbersOfTile(config), numbers: values(field), onChange: set };
  return (
    <div id="configPanel-map" className="space-y-1.5">
      {kinds}
      {mapType !== "grid" && (
        <ColumnSetting id="selectMapPlace" label="Place" value={place} columns={isRegion ? places : facts.dims} onChange={(v) => set({ regionField: v })} />
      )}
      {!isRegion && <ColumnSetting id="selectMapLatField" label="Latitude" {...coordinate("latitudeField", isLatitude)} />}
      {!isRegion && <ColumnSetting id="selectMapLonField" label="Longitude" {...coordinate("longitudeField", isLongitude)} />}
      <ColumnSetting id="selectMapField" label="Value" value={field} columns={columns} none={isRegion || columns.length === 0 ? undefined : mapType === "pin" ? "None, all the same size" : "How many there are"}
        onChange={(v) => (v ? set({ field: v }) : onChange(withNone(config, "field")))} />
      {title}
      {numbers && <NumberFormatSetting {...numbers} />}
      <SwatchesSetting id="btnMapPalette" label="Colors" value={(config.palette as string | undefined) ?? "default"} sets={SHADES}
        onChange={(id) => set({ palette: id === "default" ? undefined : id })} />
      <MoreSettings config={config} onChange={onChange} isNamedByData parts={["clicksFilter", ...(isEither ? ["region"] : [])]} changed={(config.legend === false ? 1 : 0) + saidHere(numbers?.how ?? {})}
        fromDashboard={numbers && <FromDashboard numbers={numbers} />}>
        {isEither && <ListSetting id="selectMapRegion" label="Map of" value={(config.region as string | undefined) ?? ""} options={REGIONS} onChange={(v) => set({ region: v })} />}
        {(mapType !== "pin" || !!field) && (
          <SwitchSetting id="chkMapLegend" label="Legend" value={config.legend !== false} onChange={(on) => set({ legend: on ? undefined : false })} />
        )}
        {/* A map has no DSL Map of its own, so its clicks setting is a display-config key - the
            same key `slicer-filters.ts` reads and the publisher writes into `-map-config.json`. */}
        {mapType !== "grid" && place && (
          <SwitchSetting id="chkMapClicksFilter" label="Clicks filter the dashboard" value={config.clicksFilter === true}
            onChange={(on) => set({ clicksFilter: on || undefined })} />
        )}
      </MoreSettings>
    </div>
  );
}
