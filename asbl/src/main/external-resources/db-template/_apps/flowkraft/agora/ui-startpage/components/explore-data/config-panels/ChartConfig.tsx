"use client";

import type { WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import { PALETTES } from "@/lib/explore-data/chart-colors";
import {
  addsUp, axesOf, axisEndOf, axisTitleOf, canSort, canStack, type ChartMap, type ChartSort, drawnAs, endsOfNumbers, isNamed, isPie, isPoints, type Legend,
  legendOf, numbersOf, rightOf, secondAxisOf, seriesOf, splitOf, type Stacking, stackingOf, withAxisEnd, withAxisTitle, withColumns, withKey, withLegend,
  withNumberAt, withNumbers, withRight, withSeriesKey, withStacking, withType, withXColumn, xOf,
} from "@/lib/explore-data/chart-settings";
import type { ColumnSettingsMap } from "@/lib/explore-data/column-settings";
import { titleOfColumn } from "@/lib/explore-data/column-settings";
import { formatOfColumn, type NumberFormat } from "@/lib/explore-data/number-format";
import { bestChart, datesOf, whatChartLacks, type ChartKind } from "@/lib/explore-data/smart-defaults";
import type { WidgetFacts } from "@/lib/explore-data/widget-data";
import { hasSettings, isPickedFromData, pickedAgain, TOP_N, withNone } from "@/lib/explore-data/widget-settings";
import { CHART_ICONS } from "./chart-icons";
import { AmountSetting, NumberFormatSetting } from "./NumberFormatSetting";
import { ButtonsSetting, ChoiceGrid, ColumnSetting, IconButtons, ListSetting, NumberSetting, SwatchesSetting, SwitchSetting, TextSetting } from "./parts";
import { MoreSettings, TitleSetting } from "./WidgetHeadingConfig";

const CHART_TYPES: { type: ChartKind; label: string }[] = [
  { type: "bar", label: "Bar" }, { type: "row", label: "Row" }, { type: "line", label: "Line" }, { type: "area", label: "Area" },
  { type: "combo", label: "Combo" }, { type: "pie", label: "Pie" }, { type: "doughnut", label: "Donut" }, { type: "scatter", label: "Scatter" },
  { type: "bubble", label: "Bubble" }, { type: "boxplot", label: "Box" }, { type: "waterfall", label: "Waterfall" }, { type: "funnel", label: "Funnel" },
];

interface ChartConfigProps {
  config: WidgetDisplayConfig;
  facts: WidgetFacts;
  onChange: (config: WidgetDisplayConfig) => void;
}

const STACK_OPTIONS = [{ value: "off", label: "Off" }, { value: "on", label: "On" }, { value: "percent", label: "100 %" }] as const;
const ORDERS: { value: ChartSort | ""; label: string }[] = [
  { value: "largest", label: "Largest first" }, { value: "smallest", label: "Smallest first" }, { value: "name", label: "By name" }, { value: "", label: "As in the data" },
];
const LEGENDS: { value: Legend; label: string }[] = [
  { value: "auto", label: "Automatic" }, { value: "top", label: "Top" }, { value: "right", label: "Right" }, { value: "bottom", label: "Bottom" }, { value: "none", label: "None" },
];
/** So few names are all seen at once: nobody asks for the top of them. */
const FEW = 6;

/** What stands along each axis is called by where it is: a row chart lies on its side, a pie has none. */
function axisNames(type: string): { names: string; numbers: string } {
  if (type === "row") return { names: "Y axis", numbers: "X axis" };
  if (isPie(type) || type === "funnel") return { names: type === "funnel" ? "Steps" : "Slices", numbers: "Number" };
  return { names: "X axis", numbers: "Y axis" };
}

/** What is written along an axis. `automatic`: what stands there while nobody says anything. */
function AxisTitle({ id, label, axis, automatic, map, onChange }: { id: string; label: string; axis: string; automatic: string; map: ChartMap; onChange: (map: ChartMap) => void }) {
  return <TextSetting id={id} label={label} value={axisTitleOf(map, axis)} placeholder={automatic || "none"} onChange={(v) => onChange(withAxisTitle(map, axis, v))} />;
}

const DRAWN_AS = [{ value: "bar", label: "Bars", Icon: CHART_ICONS.bar }, { value: "line", label: "Line", Icon: CHART_ICONS.line }];

/** One number of the chart: its column, and with several of them how it is drawn and on which axis. */
function SeriesSetting({ map, at, columns, label, isApart, onChange, onRight }: {
  map: ChartMap; at: number;
  /** What can stand here. One that is drawn somewhere else changes places with it. */
  columns: WidgetFacts["numbers"];
  label: string;
  /** The numbers can go by two axes. */
  isApart: boolean;
  onChange: (map: ChartMap) => void; onRight: (columns: string[]) => void;
}) {
  const numbers = numbersOf(map);
  const [field, isOneOfMany] = [numbers[at], numbers.length > 1];
  const right = rightOf(map);
  return (
    <>
      <ColumnSetting
        id={`selectChartYAxis-${at}`} label={at === 0 ? label : "and"} value={field}
        columns={columns} onChange={(v) => { if (v) onChange(withNumberAt(map, at, v)); }}
      >
        {isOneOfMany && (
          <>
            {map.type === "combo" && (
              <IconButtons id={`btnChartSeriesType-${at}`} label="Drawn as" value={drawnAs(map, at)} options={DRAWN_AS} onChange={(v) => onChange(withSeriesKey(map, at, "type", v))} />
            )}
            <SmallButton id={`btnRemoveChartYAxis-${at}`} label={`Take ${field} out`} path="M6 18 18 6M6 6l12 12"
              onClick={() => onChange(withNumbers(map, numbers.filter((_, i) => i !== at)))} />
          </>
        )}
      </ColumnSetting>
      {isApart && at > 0 && (
        <SwitchSetting id={`chkChartSeriesRightAxis-${at}`} label={`On its own axis, ${map.type === "row" ? "on top" : "right"}`} value={right.includes(field)}
          onChange={(on) => onRight(on ? [...right, field] : right.filter((n) => n !== field))} />
      )}
    </>
  );
}

function SmallButton({ id, label, path, onClick }: { id: string; label: string; path: string; onClick: () => void }) {
  return (
    <button id={id} type="button" aria-label={label} title={label} onClick={onClick}
      className="shrink-0 rounded p-1 text-base-content/60 hover:bg-base-200 hover:text-base-content focus-visible:outline-2 focus-visible:outline-primary/60">
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="h-3 w-3"><path strokeLinecap="round" strokeLinejoin="round" d={path} /></svg>
    </button>
  );
}

export function ChartConfig({ config, facts, onChange }: ChartConfigProps) {
  const map = (config.dslConfig as ChartMap | undefined) ?? {};
  const write = (next: ChartMap) => onChange({ ...config, dslConfig: next });
  /** Takes away for good what the data suggests. */
  const writeNone = (part: string, next: ChartMap) => onChange(withNone({ ...config, dslConfig: next }, part));

  const type = map.type ?? "bar";
  const best = bestChart(facts);
  const choices = CHART_TYPES.map(({ type: value, label }) => ({ value, label, Icon: CHART_ICONS[value], needs: whatChartLacks(value, facts) ?? undefined, best: value === best }));
  const grid = <ChoiceGrid id="btnChartType" label="Chart type" value={type} choices={choices} columns={6} onPick={(next) => write(withType(map, next as ChartKind))} />;
  const title = <TitleSetting config={config} onChange={onChange} />;
  if (!hasSettings("chart", config, facts)) return <div id="configPanel-chart" className="space-y-1.5">{grid}{title}</div>;

  const [x, split, numbers] = [xOf(map), splitOf(map), numbersOf(map)];
  const [isSeveral, hasPoints, called] = [numbers.length > 1, isPoints(type), axisNames(type)];
  const free = facts.numbers.filter((c) => c.columnName !== x && !numbers.includes(c.columnName));

  // Rows named by two columns need both, one along the axis and one as colors. Where the first one names every row by itself
  // (a product's number and its name), colors are a choice.
  const canSplit = !hasPoints && facts.dims.length > 1 && !isSeveral;
  const isSplitFree = facts.rowCount !== undefined && x !== undefined && facts.cardinality[x] === facts.rowCount;
  const setSplit = (column: string | undefined) => write(withColumns(map, column !== undefined && column === x ? split : x, column));

  // Time has one order, and nobody looks for the ten largest months.
  const isTime = x !== undefined && isNamed(type) && datesOf(facts).includes(x);
  const many = x === undefined ? 0 : facts.cardinality[x] ?? 0;
  const hasOrder = canSort(type) && !isTime && many > 1;
  // A question without an order gives its rows in another one each time: the first ones of a long list would be others at every look.
  const orders = facts.isSorted || many <= TOP_N || map.sort === undefined ? ORDERS : ORDERS.filter((o) => o.value !== "");
  const isAutomaticTop = isPickedFromData(config, "chartTopN");
  const isCut = map.topN !== undefined && many > map.topN + 1;

  // Parts of one bar add up to something: averages do not, and what is below zero stands on nothing.
  const ends = endsOfNumbers(facts, numbers);
  const isBelowZero = (ends?.min ?? 0) < 0;
  const [stacking, right] = [stackingOf(map), rightOf(map)];
  const hasStack = canStack(type) && (split !== undefined || isSeveral) && (stacking !== "off" || (right.length === 0 && !isBelowZero && numbers.every(addsUp)));
  const isApart = isNamed(type) && isSeveral && (right.length > 0 || !(canStack(type) && stacking !== "off"));

  const [axes, second] = [axesOf(type), secondAxisOf(type)];
  const hasOwnNames = !isPickedFromData(config, "chartNames");
  const titleOf = (field: string) => titleOfColumn(field, config.columnSettings as ColumnSettingsMap | undefined);
  const nameOf = (field: string) => seriesOf(map).find((d) => d.field === field)?.label || titleOf(field);
  // Two axes say whose numbers they have, unless a person says something else.
  const saidByRight = right.map(nameOf).join(", ");
  const saidByLeft = right.length > 0 ? numbers.filter((n) => !right.includes(n)).map(nameOf).join(", ") : "";
  const [axisMin, axisMax] = [axisEndOf(map, "min"), axisEndOf(map, "max")];
  const hasGoal = isNamed(type) && stacking !== "percent";
  const hasLegend = isPie(type) || split !== undefined || isSeveral || map.goalField !== undefined;

  // Without a format every line is written as its own column says (`<rb-chart>`): the money among them is what a currency is for.
  const valuesOf = (field: string) => facts.rows.map((r) => r[field]);
  const kinds = numbers.map((field) => formatOfColumn(field, valuesOf(field)));
  const picked: NumberFormat = isPickedFromData(config, "dslFormat") ? { format: map.format } : {};
  const automatic: NumberFormat = { ...(kinds.find((k) => k.format === "currency") ?? kinds[0]), ...picked };
  const setNumbers = (change: NumberFormat) => {
    let next = map;
    for (const [key, value] of Object.entries(change)) next = withKey(next, key, value === false ? undefined : value);
    write(next);
  };

  const more = [
    ...(axes ? [axisTitleOf(map, axes.names), axisTitleOf(map, axes.values), axisTitleOf(map, second), axisMin, axisMax] : []),
    ...(hasOwnNames && split === undefined ? seriesOf(map).map((d) => d.label) : []), isSeveral && hasStack && stacking !== "off" ? stacking : undefined,
    map.goal, isPickedFromData(config, "chartGoal") ? undefined : map.goalField, legendOf(map) === "auto" ? undefined : legendOf(map), map.clicksFilter || undefined,
  ].filter((v) => v !== undefined && v !== "").length;

  // The parts of one number are often put on each other, several numbers seldom: revenue and cost add up to nothing.
  const stacked = (
    <ButtonsSetting id="btnChartStacked" label="Stacked" value={stacking} options={isBelowZero && stacking !== "percent" ? STACK_OPTIONS.slice(0, 2) : STACK_OPTIONS}
      onChange={(v: Stacking) => write(withStacking(map, v))} />
  );

  return (
    <div id="configPanel-chart" className="space-y-1.5">
      {grid}
      <ColumnSetting id="selectChartXAxis-0" label={called.names} value={x} columns={hasPoints ? facts.numbers : facts.dims} onChange={(column) => write(withXColumn(map, column))}
        others={hasPoints ? [] : facts.numbers.filter((c) => c.columnName === x || !numbers.includes(c.columnName))} />
      {canSplit && (
        <ColumnSetting id="selectChartXAxis-1" label="Colors by" value={split} columns={facts.dims} none={isSplitFree ? "Nothing" : undefined} onChange={setSplit} />
      )}
      {numbers.map((field, i) => (
        <SeriesSetting key={`${i}-${field}`} map={map} at={i} columns={facts.numbers.filter((c) => hasPoints || c.columnName !== x)} label={called.numbers} isApart={isApart} onChange={write}
          onRight={(columns) => (columns.length > 0 ? write(withRight(map, columns)) : writeNone("chartRight", withRight(map, [])))} />
      ))}
      {free.length > 0 && !hasPoints && !split && numbers.length > 0 && (
        <button id="btnAddChartYAxis" type="button" onClick={() => write(withNumbers(map, [...numbers, free[0].columnName]))}
          className="ml-[6.5rem] block text-[11px] text-base-content/60 hover:text-base-content">
          + Another number
        </button>
      )}
      {type === "bubble" && (
        <ColumnSetting id="selectChartBubbleSize" label="Bubble size" value={map.bubbleSizeField} columns={facts.numbers}
          onChange={(v) => { if (v) write(withKey(map, "bubbleSizeField", v)); }} />
      )}

      {title}
      {hasOrder && (
        <ListSetting id="selectChartOrder" label="Order" value={map.sort ?? ""} options={orders}
          onChange={(v) => { const next = withKey(map, "sort", (v || undefined) as ChartSort | undefined); if (v) write(next); else writeNone("chartSort", next); }} />
      )}
      {hasOrder && (many > FEW || map.topN !== undefined) && (
        <NumberSetting id="inputChartTopN" label="Show the top" value={isAutomaticTop ? undefined : map.topN} placeholder={isAutomaticTop ? String(map.topN) : "all"}
          unit={`of ${many.toLocaleString("en-US")}`} rules={{ whole: true, atLeast: 1 }}
          onChange={(v) => { const next = withKey(map, "topN", v); if (v === undefined) onChange(pickedAgain({ ...config, dslConfig: next }, "chartTopN")); else write(next); }} />
      )}
      {hasOrder && (map.others === true || (isCut && numbers.every(addsUp))) && (
        <SwitchSetting id="chkChartOthers" label="Add up the rest as Other" value={map.others === true} onChange={(on) => write(withKey(map, "others", on || undefined))} />
      )}
      {hasStack && split !== undefined && stacked}
      <NumberFormatSetting name="Chart" how={{ ...map, format: isPickedFromData(config, "dslFormat") ? undefined : map.format }}
        numbers={numbers.flatMap(valuesOf)} automatic={automatic} isMixed={kinds.some((k) => k.format !== automatic.format)} onChange={setNumbers} />
      <SwatchesSetting id="btnChartPalette" label="Colors" value={map.palette ?? "default"} sets={PALETTES}
        onChange={(id) => write(withKey(map, "palette", id === "default" ? undefined : id))} />
      <SwitchSetting id="chkChartLabels" label="Write the numbers on the chart" value={map.valueLabels === true}
        onChange={(on) => write(withKey(map, "valueLabels", on || undefined))} />

      <MoreSettings config={config} onChange={onChange} changed={more} isNamedByData>
        {split === undefined && numbers.map((field, i) => (
          <TextSetting key={field} id={`inputChartSeriesLabel-${i}`} label={`Name of ${titleOf(field)}`} value={hasOwnNames ? seriesOf(map)[i].label ?? "" : ""} placeholder={titleOf(field)}
            onChange={(v) => write(withSeriesKey(map, i, "label", v))} />
        ))}
        {hasStack && split === undefined && stacked}
        {axes && (
          <>
            <AxisTitle id="inputChartXTitle" label="X axis title" axis="x" automatic={axes.values === "x" ? saidByLeft : ""} map={map} onChange={write} />
            <AxisTitle id="inputChartYTitle" label="Y axis title" axis="y" automatic={axes.values === "y" ? saidByLeft : ""} map={map} onChange={write} />
            {right.length > 0 && (
              <AxisTitle id="inputChartRightTitle" label={type === "row" ? "Top axis title" : "Right axis title"} axis={second} automatic={saidByRight} map={map} onChange={write} />
            )}
          </>
        )}
        {axes && stacking !== "percent" && (
          <>
            <NumberSetting id="inputChartAxisMin" label="Axis minimum" value={axisMin} onChange={(v) => write(withAxisEnd(map, "min", v))}
              rules={{ below: axisMax !== undefined ? { value: axisMax, name: "the maximum" } : { value: ends?.max, name: "the largest number" } }} />
            <NumberSetting id="inputChartAxisMax" label="Axis maximum" value={axisMax} onChange={(v) => write(withAxisEnd(map, "max", v))}
              rules={{ above: axisMin !== undefined ? { value: axisMin, name: "the minimum" } : { value: ends && Math.min(ends.min, 0) } }} />
          </>
        )}
        {hasGoal && (free.length > 0 || map.goalField !== undefined) && (
          <ColumnSetting id="selectChartGoalField" label="Goal from" value={map.goalField} columns={free} none="A number I type"
            onChange={(v) => { const next = withKey(map, "goalField", v); if (v) write(withKey(next, "goal", undefined)); else writeNone("chartGoal", next); }} />
        )}
        {hasGoal && !map.goalField && (
          <AmountSetting id="inputChartGoal" label="Goal" format={map.format ?? kinds[0]?.format} value={map.goal} placeholder="none" onChange={(v) => write(withKey(map, "goal", v))} />
        )}
        {hasLegend && <ListSetting id="selectChartLegend" label="Legend" value={legendOf(map)} options={LEGENDS} onChange={(v) => write(withLegend(map, v as Legend))} />}
        {/* The widget's one interaction setting: its clicks make a selection, exactly as a slicer's do (`slicer-filters.ts`).
            Off until it is ticked, so no dashboard changes by itself. */}
        {(!hasPoints || map.clicksFilter) && (
          <SwitchSetting id="chkChartClicksFilter" label="Clicks filter the dashboard" value={map.clicksFilter === true} onChange={(on) => write(withKey(map, "clicksFilter", on || undefined))} />
        )}
      </MoreSettings>
    </div>
  );
}
