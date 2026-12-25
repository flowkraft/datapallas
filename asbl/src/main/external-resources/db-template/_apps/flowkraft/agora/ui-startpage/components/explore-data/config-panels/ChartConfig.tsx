"use client";

import type { ReactNode } from "react";
import type { WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import {
  axesOf, axisEndOf, axisTitleOf, canSort, canStack, type ChartMap, type ChartSort, drawnAs, endsOfNumbers, hasParts, hasShares, isNamed, isPie, isPoints, type Legend,
  legendOf, numbersOf, rightOf, secondAxisOf, seriesOf, splitOf, type Stacking, stackingOf, withAxisEnd, withAxisTitle, withColumns, withKey, withLegend,
  withNumberAt, withNumbers, withRight, withSeriesKey, withStacking, withType, withWritten, withXColumn, writtenOf, xOf,
} from "@/lib/explore-data/chart-settings";
import type { ColumnSettingsMap } from "@/lib/explore-data/column-settings";
import { titleOfColumn } from "@/lib/explore-data/column-settings";
import { formatOfColumn, type NumberFormat } from "@/lib/explore-data/number-format";
import { addsUpIn, colorColumns, datesOf, misfitOf, namesOfBoxes, whatChartLacks, whatNumberLacks, type ChartKind } from "@/lib/explore-data/smart-defaults";
import type { WidgetFacts } from "@/lib/explore-data/widget-data";
import { bestChartFor, hasSettings, isPickedFromData, pickedAgain, TOP_N, withNone } from "@/lib/explore-data/widget-settings";
import { CHART_ICONS } from "./chart-icons";
import { FromDashboard } from "./FromDashboard";
import { AmountSetting, NumberFormatSetting, type Numbers } from "./NumberFormatSetting";
import { ButtonsSetting, ChoiceGrid, ColumnSetting, IconButtons, ListSetting, NumberSetting, SwitchSetting, TextSetting } from "./parts";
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
const WRITTEN_OPTIONS = [{ value: "percent", label: "%" }, { value: "number", label: "Number" }, { value: "both", label: "Both" }, { value: "none", label: "None" }] as const;
/** So few names are all seen at once: nobody asks for the top of them. */
const FEW = 10;

/** What stands along each axis is called by where it is: a row chart lies on its side, a pie has none. `drawn`: what the numbers are
 *  written on. */
function axisNames(type: string): { names: string; numbers: string; drawn: string } {
  if (type === "row") return { names: "Y axis", numbers: "X axis", drawn: "bars" };
  if (type === "funnel") return { names: "Steps", numbers: "Number", drawn: "steps" };
  if (isPie(type)) return { names: "Slices", numbers: "Number", drawn: "slices" };
  return { names: "X axis", numbers: "Y axis", drawn: "bars" };
}

/** What is written along an axis. `automatic`: what stands there while nobody says anything. */
function AxisTitle({ id, label, axis, automatic, map, onChange }: { id: string; label: string; axis: string; automatic: string; map: ChartMap; onChange: (map: ChartMap) => void }) {
  return <TextSetting id={id} label={label} value={axisTitleOf(map, axis)} placeholder={automatic || "none"} onChange={(v) => onChange(withAxisTitle(map, axis, v))} />;
}

const DRAWN_AS = [{ value: "bar", label: "Bars", Icon: CHART_ICONS.bar }, { value: "line", label: "Line", Icon: CHART_ICONS.line }];

/** One number of the chart: its column, what it is called, and with several of them how it is drawn and on which axis. */
function SeriesSetting({ map, at, name, columns, label, isApart, onChange, onRight }: {
  map: ChartMap; at: number;
  /** What it is called. */
  name: ReactNode;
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
      {name}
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
  // No kind is the best one for a name that none of them has a place for.
  const suggested = bestChartFor(config, facts);
  const best = misfitOf("chart", { ...config, dslConfig: withType(map, suggested) }, facts)?.leavesOut ? undefined : suggested;
  const choices = CHART_TYPES.map(({ type: value, label }) => ({ value, label, Icon: CHART_ICONS[value], needs: whatChartLacks(value, facts) ?? undefined, best: value === best }));
  const grid = <ChoiceGrid id="btnChartType" label="Chart type" value={type} choices={choices} columns={6} onPick={(next) => write(withType(map, next as ChartKind))} />;
  const title = <TitleSetting config={config} onChange={onChange} />;
  if (!hasSettings("chart", config, facts)) return <div id="configPanel-chart" className="space-y-1.5">{grid}{title}</div>;

  // The parts of a pie, a waterfall and a funnel are those of one number, and have their own colors.
  const [isParts, hasPoints, called] = [hasParts(type), isPoints(type), axisNames(type)];
  const [x, split, numbers] = [xOf(map), isParts || type === "boxplot" ? undefined : splitOf(map), isParts ? numbersOf(map).slice(0, 1) : numbersOf(map)];
  const isSeveral = numbers.length > 1;
  const free = facts.numbers.filter((c) => c.columnName !== x && !numbers.includes(c.columnName));

  // Rows named by two columns need both, one along the axis and one as colors. Where the first one names every row by itself
  // (a product's number and its name), colors are a choice.
  const colors = hasPoints ? facts.dims.filter((c) => colorColumns(facts).includes(c.columnName)) : facts.dims;
  const canSplit = !isSeveral && (hasPoints ? colors.length > 0 : isNamed(type) && colors.length > 1);
  const isSplitFree = hasPoints || (facts.rowCount !== undefined && x !== undefined && facts.cardinality[x] === facts.rowCount);
  const names = type === "boxplot" ? facts.dims.filter((c) => namesOfBoxes(facts).includes(c.columnName)) : facts.dims;
  const setSplit = (column: string | undefined) => write(withColumns(map, column !== undefined && column === x ? split : x, column));

  // Time has one order, and nobody looks for the ten largest months.
  const isTime = x !== undefined && !isPie(type) && datesOf(facts).includes(x);
  const many = x === undefined ? 0 : facts.cardinality[x] ?? 0;
  const hasOrder = canSort(type) && !isTime && many > 1;
  // A question without an order gives its rows in another one each time: the first ones of a long list would be others at every look.
  // The smallest first says nothing of a whole or of what is left step by step.
  const orders = ORDERS.filter((o) => (o.value !== "" || facts.isSorted || many <= TOP_N || map.sort === undefined) && (o.value !== "smallest" || !hasShares(type)));
  const isAutomaticTop = isPickedFromData(config, "chartTopN");
  const isCut = map.topN !== undefined && many > map.topN + 1;

  // Parts of one bar add up to something: averages do not, and what is below zero stands on nothing.
  const ends = endsOfNumbers(facts, numbers);
  const isBelowZero = (ends?.min ?? 0) < 0;
  const [stacking, right] = [stackingOf(map), rightOf(map)];
  const hasStack = canStack(type) && (split !== undefined || isSeveral) && (stacking !== "off" || (right.length === 0 && !isBelowZero && numbers.every((name) => addsUpIn(facts, name))));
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

  // Without a format every line is written as its own column says (`<rb-chart>`): the money among them is what a currency is for, and
  // the one nobody said the currency of comes first.
  const valuesOf = (field: string) => facts.rows.map((r) => r[field]);
  const written = [...numbers, ...(hasPoints ? [x, map.bubbleSizeField] : [])].filter((field): field is string => field !== undefined);
  const kinds = written.map((field) => formatOfColumn(field, valuesOf(field)));
  const money = kinds.filter((k) => k.format === "currency");
  const picked: NumberFormat = isPickedFromData(config, "dslFormat") ? { format: map.format } : {};
  const automatic: NumberFormat = { ...(money.find((k) => !k.currency) ?? money[0] ?? kinds[0]), ...picked };
  const isCurrencyPicked = isPickedFromData(config, "dslCurrency");
  const how = { format: picked.format ? undefined : map.format, currency: isCurrencyPicked ? undefined : map.currency, decimals: map.decimals, compact: map.compact };
  const writing: Numbers = {
    name: "Chart", how, said: isCurrencyPicked ? { currency: map.currency } : undefined, automatic, isMixed: kinds.some((k) => k.format !== automatic.format),
    numbers: (map.format ? numbers : written).flatMap(valuesOf),
    onChange: (change) => write(Object.entries(change).reduce<ChartMap>((next, [key, value]) => withKey(next, key, value), map)),
  };

  // A pie that says shares alone has its numbers in the tooltips only: how those are written is a second thought.
  const numberFormat = <NumberFormatSetting {...writing} />;
  const isWritten = !hasShares(type) || writtenOf(map) === "number" || writtenOf(map) === "both";
  const more = [
    ...(hasOrder ? [isPickedFromData(config, "chartSort") ? undefined : map.sort, map.others || undefined] : []),
    hasPoints && !isPickedFromData(config, "chartLabels") ? map.valueLabels : undefined,
    isWritten ? undefined : how.format, how.currency, how.decimals, how.compact, map.palette,
    ...(axes ? [axisTitleOf(map, axes.names), axisTitleOf(map, axes.values), axisTitleOf(map, second), axisMin, axisMax] : []),
    isSeveral && hasStack && stacking !== "off" ? stacking : undefined,
    map.goal, isPickedFromData(config, "chartGoal") ? undefined : map.goalField, map.total, map.trendLine || undefined, legendOf(map) === "auto" ? undefined : legendOf(map), map.clicksFilter || undefined,
  ].filter((v) => v !== undefined && v !== "").length;

  // The legend, the tooltips and the title say it. Parts and colors have names of their own, and the title says the number.
  const nameSetting = (field: string, i: number) => split === undefined && !isParts && (
    <TextSetting id={`inputChartSeriesLabel-${i}`} label="Value name" value={hasOwnNames ? seriesOf(map)[i].label ?? "" : ""} placeholder={titleOf(field)}
      onChange={(v) => write(withSeriesKey(map, i, "label", v))} />
  );

  // The colors of a waterfall say up and down.
  const isColored = type !== "waterfall";
  const colorsBy = <ColumnSetting id="selectChartXAxis-1" label="Colors by" value={split} columns={colors} none={isSplitFree ? "Nothing" : undefined} onChange={setSplit} />;
  // The parts of one number are often put on each other, several numbers seldom: revenue and cost add up to nothing.
  const stacked = (
    <ButtonsSetting id="btnChartStacked" label="Stacked" value={stacking} options={isBelowZero && stacking !== "percent" ? STACK_OPTIONS.slice(0, 2) : STACK_OPTIONS}
      onChange={(v: Stacking) => write(withStacking(map, v))} />
  );

  // The numbers on the bars go on and off often. The names of points come by themselves where they fit, and wait under "More options".
  const onChart = (what: "names" | "numbers") => (
    <SwitchSetting id="chkChartLabels" label={`Write the ${what} on the chart`} value={writtenOf(map) !== "none"}
      onChange={(on) => { const next = withWritten(map, on ? "number" : "none"); if (on || !hasPoints) write(next); else writeNone("chartLabels", next); }} />
  );

  return (
    <div id="configPanel-chart" className="space-y-1.5">
      {grid}
      <ColumnSetting id="selectChartXAxis-0" label={called.names} value={x} columns={hasPoints ? facts.numbers : names} onChange={(column) => write(withXColumn(map, column))}
        others={hasPoints || type === "boxplot" ? [] : facts.numbers.filter((c) => c.columnName === x || !numbers.includes(c.columnName))} />
      {canSplit && !hasPoints && colorsBy}
      {numbers.map((field, i) => (
        <SeriesSetting key={`${i}-${field}`} map={map} at={i} name={nameSetting(field, i)} columns={facts.numbers.filter((c) => (hasPoints || c.columnName !== x) && (c.columnName === field || whatNumberLacks(type as ChartKind, facts, c.columnName) === null))} label={called.numbers} isApart={isApart} onChange={write}
          onRight={(columns) => (columns.length > 0 ? write(withRight(map, columns)) : writeNone("chartRight", withRight(map, [])))} />
      ))}
      {free.length > 0 && isNamed(type) && !split && numbers.length > 0 && (
        <button id="btnAddChartYAxis" type="button" onClick={() => write(withNumbers(map, [...numbers, free[0].columnName]))}
          className="ml-[6.5rem] block text-[11px] text-base-content/60 hover:text-base-content">
          + Another number
        </button>
      )}
      {type === "bubble" && (
        <ColumnSetting id="selectChartBubbleSize" label="Bubble size" value={map.bubbleSizeField} columns={facts.numbers}
          onChange={(v) => { if (v) write(withKey(map, "bubbleSizeField", v)); }} />
      )}
      {canSplit && hasPoints && colorsBy}

      {hasOrder && (many > FEW || map.topN !== undefined) && (
        <NumberSetting id="inputChartTopN" label="Show the top" value={isAutomaticTop ? undefined : map.topN} placeholder={isAutomaticTop ? String(map.topN) : "all"}
          unit={`of ${many.toLocaleString("en-US")}`} rules={{ whole: true, atLeast: 1 }}
          onChange={(v) => { const next = withKey(map, "topN", v); if (v === undefined) onChange(pickedAgain({ ...config, dslConfig: next }, "chartTopN")); else write(next); }} />
      )}

      {title}
      {hasStack && split !== undefined && stacked}
      {!hasShares(type) && numberFormat}
      {!hasShares(type) && !hasPoints && type !== "boxplot" && onChart("numbers")}
      {hasShares(type) && (
        <>
          <ButtonsSetting id="btnChartLabels" label={`On the ${called.drawn}`} value={writtenOf(map)} options={WRITTEN_OPTIONS} onChange={(v) => write(withWritten(map, v))} />
          {isWritten && numberFormat}
        </>
      )}

      <MoreSettings config={config} onChange={onChange} changed={more} isNamedByData
        fromDashboard={<FromDashboard numbers={writing} palette={isColored ? { own: map.palette, onChange: (id) => write(withKey(map, "palette", id)) } : undefined} />}>
        {!isWritten && numberFormat}
        {hasOrder && (
          <ListSetting id="selectChartOrder" label="Order" value={map.sort ?? ""} options={orders}
            onChange={(v) => { const next = withKey(map, "sort", (v || undefined) as ChartSort | undefined); if (v) write(next); else writeNone("chartSort", next); }} />
        )}
        {hasOrder && isNamed(type) && (map.others === true || (isCut && numbers.every((name) => addsUpIn(facts, name)))) && (
          <SwitchSetting id="chkChartOthers" label="Add up the rest as Other" value={map.others === true} onChange={(on) => write(withKey(map, "others", on || undefined))} />
        )}
        {hasPoints && facts.dims.length > 0 && onChart("names")}
        {hasStack && split === undefined && stacked}
        {axes && (
          <>
            <AxisTitle id="inputChartXTitle" label="X axis title" axis="x" automatic={hasPoints && x !== undefined ? titleOf(x) : axes.values === "x" ? saidByLeft : ""} map={map} onChange={write} />
            <AxisTitle id="inputChartYTitle" label="Y axis title" axis="y" automatic={hasPoints ? numbers.map(nameOf).join(", ") : axes.values === "y" ? saidByLeft : ""} map={map} onChange={write} />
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
        {type === "waterfall" && (
          <SwitchSetting id="chkChartTotal" label="A bar for the total at the end" value={map.total !== false} onChange={(on) => write(withKey(map, "total", on ? undefined : false))} />
        )}
        {hasPoints && (
          <SwitchSetting id="chkChartTrend" label="A line for the trend" value={map.trendLine === true} onChange={(on) => write(withKey(map, "trendLine", on || undefined))} />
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
