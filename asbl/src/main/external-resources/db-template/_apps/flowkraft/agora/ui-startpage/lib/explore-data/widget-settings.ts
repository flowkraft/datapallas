// The settings of a widget that are in force: what the person set, else what its data suggests. Worked out here and
// nowhere else, and written on the widget. So the panel shows them, the widget draws them, and the published dashboard,
// which reads the saved widget, has them too.
//
// A setting picked from the data has a mark beside it (`_auto_<part>: true`) and is picked again whenever the data changes.
// A setting without the mark is the person's, and stays. When it names a column the data no longer has, the one new column
// that can take its place does; when there is none, or several, the name stays and the widget asks (`problemOf`).
//
// Pure: no React, no store. The same data and the same picks always give the same settings, so selecting another type and
// coming back, undo and a page reload all end where they should.
import type { VisualQuery, WidgetDisplayConfig, WidgetType } from "@/lib/stores/canvas-store";
import type { ColumnSchema } from "./types";
import type { WidgetFacts } from "./widget-data";
import { isIdOfName } from "./name-instead";
import {
  addsUpIn, bestChart, type ChartKind, colorColumns, datesOf, endsOf, flowEnds, flowNumbers, isCountry, isIdColumn, isLatitude, isLongitude, isPinned, isPlace, isState,
  misfitOf, namesOfBoxes, needsQuestion, placeNumbers, whatItLacks, whatNumberLacks, type Misfit,
} from "./smart-defaults";
import {
  actualNumbers, axisEndOf, axisTitleOf, canSort, canStack, type ChartMap, type ChartSeries, endsOfNumbers, hasParts, innerTitleOf, inTitle, isInOrder, isNamed, isPie, isPoints,
  numbersOf, onAnotherScale, optionAt, rightOf, saidAbout, seriesOf, stackingOf, titleOfChart, splitOf, titleOfNumbers, withAxisEnd, withAxisTitle, withColumns, withKey, withoutSaid, withRight, withSeries,
  withSeriesKey, withType, xOf,
} from "./chart-settings";
import { cellFormatOf, formatOfCells, hasTotal, type CellFormat } from "./cell-format";
import { aggregateColumnName, columnShownAs } from "./sql-builder";
import { inText, titleOfColumn, type ColumnSettingsMap } from "./column-settings";
import { listsOf, pivotOf, withPivotKey, type PivotDslOptions } from "./dsl-sync/pivot-mapping";
import { gaugeEnds, type GaugeBand } from "./gauge-scale";
import { isSameStart, startHtml } from "./html-start";
import {
  currencyOfName, type DashboardNumbers, formatOfColumn, kindOfName, namesBadNews, namesGoal, namesLimit, NUMBER_FORMATS, type NumberFormat, numberIn,
} from "./number-format";
import { type MapRegion, regionsOf } from "./places";
import { keptLayout, pivotProblem, repairedLayout, suggestedOrder, type PivotProblem } from "./pivot-layout";

type Settings = WidgetDisplayConfig;
type Dsl = Record<string, unknown>;

// ── The marks ───────────────────────────────────────────────────────────────

const MARK = "_auto_";

const isEmpty = (v: unknown) => v === undefined || v === null || v === "";
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** True while a setting is the one the data suggests, not one a person set. */
export function isPickedFromData(config: Settings, part: string): boolean {
  return config[MARK + part] === true;
}

/** A setting a person set, or undefined. */
function personsOwn(config: Settings, part: string): unknown {
  const value = valueOf(config, part);
  return isEmpty(value) || isPickedFromData(config, part) ? undefined : value;
}

/** True while a person wants none of what the data suggests for a setting. */
export const isRefused = (config: Settings, part: string): boolean => config[MARK + part] === false && isEmpty(valueOf(config, part));

const dslOf = (config: Settings): Dsl => (config.dslConfig as Dsl | undefined) ?? {};
const chartOf = (config: Settings): ChartMap => dslOf(config) as ChartMap;
const orNone = <T>(list: T[]): T[] | undefined => (list.length > 0 ? list : undefined);

/** The settings of a chart that are picked from the data, under these names. They live inside its `dslConfig`. */
const CHART_PARTS: Record<string, (map: ChartMap) => unknown> = {
  chartType: (map) => map.type,
  chartX: (map) => xOf(map),
  chartSeries: (map) => map.data?.seriesField,
  chartY: (map) => orNone(numbersOf(map)),
  chartNames: (map) => orNone(seriesOf(map).flatMap((d) => d.label ?? [])),
  chartXName: (map) => axisTitleOf(map, "x"),
  chartGoalName: (map) => map.goalLabel,
  chartRight: (map) => orNone(rightOf(map)),
  chartSort: (map) => map.sort,
  chartTopN: (map) => map.topN,
  chartStacked: (map) => map.stacked ?? optionAt(map, "scales", "y", "stacked") ?? optionAt(map, "scales", "x", "stacked"),
  chartGoal: (map) => map.goalField,
  bubbleSize: (map) => map.bubbleSizeField,
  chartLabels: (map) => map.valueLabels,
};
/** The same for every type that keeps its settings in a `dslConfig`. */
const DSL_PARTS: Record<string, (dsl: Dsl) => unknown> = {
  ...CHART_PARTS,
  dslFormat: (dsl) => dsl.format,
  dslCurrency: (dsl) => dsl.currency,
  pivotLayout: (dsl) => (isPivotDsl(dsl) ? [dsl.rows ?? [], dsl.cols ?? [], dsl.values ?? []] : undefined),
  pivotRowOrder: (dsl) => dsl.rowOrder,
  pivotColOrder: (dsl) => dsl.colOrder,
  slicerField: (dsl) => dsl.field,
};

function valueOf(config: Settings, part: string): unknown {
  return DSL_PARTS[part] ? DSL_PARTS[part](dslOf(config)) : config[part];
}

/** Whose `dslConfig` is it? Told by the words only that one has: a chart, a table and a pivot all have `options`, and a pivot
 *  has a `type` like a chart. */
function isPivotDsl(dsl: Dsl): boolean {
  return Array.isArray(dsl.rows) || Array.isArray(dsl.cols) || Array.isArray(dsl.values);
}
function isTableDsl(dsl: Dsl): boolean {
  if (isPivotDsl(dsl)) return false;
  if (["totals", "hiddenColumns", "columnOrder"].some((word) => dsl[word] !== undefined)) return true;
  return Array.isArray(dsl.columns) || (typeof dsl.options === "object" && dsl.options !== null && isEmpty(dsl.type) && isEmpty(dsl.data));
}
function isChartDsl(dsl: Dsl): boolean {
  return !isPivotDsl(dsl) && !Array.isArray(dsl.columns) && (!isEmpty(dsl.type) || !isEmpty(dsl.data));
}

// ── One column ──────────────────────────────────────────────────────────────

/** Picks columns out of the data for one widget. `before`: the columns it had until now. */
class ColumnPicker {
  private readonly names: Set<string>;
  private readonly before: Set<string> | null;

  constructor(facts: WidgetFacts, before: ColumnSchema[] | null) {
    this.names = new Set([...facts.columns.map((c) => c.columnName), ...facts.groups]);
    this.before = before ? new Set(before.map((c) => c.columnName)) : null;
  }

  has(name: unknown): boolean {
    return typeof name === "string" && this.names.has(name);
  }

  /** Was this column not there until now? */
  isNew(name: string): boolean {
    return this.before !== null && !this.before.has(name);
  }

  /** The column that takes the place of one that is gone: the one that is new, or, where nothing else is left to show, the
   *  only one there is. */
  successor(free: string[], nothingElse = true): string | undefined {
    const fresh = free.filter((n) => this.isNew(n));
    return fresh.length === 1 ? fresh[0] : nothingElse && free.length === 1 ? free[0] : undefined;
  }

  /**
   * The column of one setting: the person's while the data has it, else its successor, else, for a setting the widget needs,
   * the person's still (it asks). `fits`: the columns that can be it, the best one first.
   */
  pick(own: unknown, fits: string[], how: { taken?: unknown[]; optional?: boolean; suggested?: string } = {}): Pick {
    const free = fits.filter((n) => !how.taken?.includes(n));
    if (typeof own === "string") {
      if (this.has(own)) return { value: own, fromData: false };
      const next = this.successor(free);
      if (next !== undefined) return { value: next, fromData: true };
      if (!how.optional) return { value: own, fromData: false };
    }
    return { value: how.suggested ?? free[0], fromData: true };
  }
}

interface Pick { value: string | undefined; fromData: boolean }

/** Writes one setting and its mark, or takes both away. */
function write(config: Settings, part: string, value: unknown, fromData: boolean): void {
  if (isEmpty(value)) delete config[part];
  else config[part] = value;
  mark(config, part, fromData && !isEmpty(value));
}
function mark(config: Settings, part: string, fromData: boolean): void {
  if (fromData) config[MARK + part] = true;
  else delete config[MARK + part];
}

const namesOf = (columns: ColumnSchema[]) => columns.map((c) => c.columnName);

// ── The settings of each type ───────────────────────────────────────────────

/** `dashboard`: how the whole dashboard writes its numbers. It is not written on the widget, which follows it. */
type Settle = (config: Settings, facts: WidgetFacts, picker: ColumnPicker, dashboard: DashboardNumbers) => void;

function settleNumber(
  config: Settings, facts: WidgetFacts, picker: ColumnPicker, { columns = facts.numbers, ...how }: { suggested?: string; columns?: ColumnSchema[] } = {},
): void {
  const { value, fromData } = picker.pick(personsOwn(config, "field"), namesOf(columns), how);
  // What fitted one number says nothing about another one.
  if (value !== config.field) for (const part of ["format", "decimals"]) if (isPickedFromData(config, part)) write(config, part, undefined, false);
  write(config, "field", value, fromData);
}

/** What is said of the numbers of a column elsewhere: the format a cube gives its measure, the one set in a table. */
function saidOf(config: Settings, field: string | undefined): CellFormat {
  const { format, currency, decimals, compact } = (config.columnSettings as ColumnSettingsMap | undefined)?.[field ?? ""] ?? {};
  return { currency, decimals, compact, ...(format && NUMBER_FORMATS.includes(format) ? { format } : {}) };
}

/**
 * How the one number of a widget is written: what the person set, else what is said of its column, else what the column's name
 * and values say, else what the dashboard does. Nobody needs the cents of a large number that stands alone: from 1,000 on it is
 * written without decimals, unless the dashboard says how many. Nobody says whose money it is but a person, a cube or a name.
 * `isFilled`: it fills an arc or a bar, where a fraction is a part of the whole, whatever it is called.
 */
function settleFormat(config: Settings, facts: WidgetFacts, dashboard: DashboardNumbers, isFilled = false): void {
  const field = config.field as string | undefined;
  if (field === undefined) return;
  const values = facts.rows.map((r) => r[field]);
  const isNumber = facts.numbers.some((c) => c.columnName === field);
  const said = saidOf(config, field);
  // The answer of a query can be one text or one date.
  const named: CellFormat = isNumber ? formatOfColumn(field, values) : { format: formatOfCells(field, values).format === "date" ? "date" : undefined };

  const settleOne = (part: string, suggested: unknown) => {
    const own = personsOwn(config, part);
    write(config, part, own ?? suggested, own === undefined);
  };
  const numbers = values.map(numberIn).filter((n): n is number => n !== null);
  // A percentage stays one when a filter leaves none of it, all of it, or a little more.
  const isShare = named.format === "number" && numbers.length > 0 && (isPickedFromData(config, "format") && config.format === "percent"
    ? numbers.every((n) => Math.abs(n) <= 2) : isFilled && numbers.every((n) => n > 0 && n < 1));
  settleOne("format", said.format ?? (isShare ? "percent" : named.format));
  const isMoney = config.format === "currency";
  settleOne("currency", isMoney ? said.currency ?? named.currency ?? currencyOfName(field) : undefined);
  settleOne("compact", said.compact);

  const isShort = config.compact ?? dashboard.compact;
  const isLong = !isShort && dashboard.decimals === undefined && (isMoney || (config.format === "number" && numbers.some((n) => !Number.isInteger(n))));
  // Once without decimals it stays so for the smaller numbers a filter leaves.
  const isLarge = config.decimals === 0 || numbers.some((n) => Math.abs(n) >= 1000);
  settleOne("decimals", said.decimals ?? (isLong && isLarge ? 0 : undefined));
}

const settleValue: Settle = (config, facts, picker, dashboard) => {
  settleNumber(config, facts, picker, { suggested: facts.numbers[0]?.columnName ?? facts.columns[0].columnName });
  settleFormat(config, facts, dashboard);
  settleTileTitle(config, facts);
};

/** The columns of numbers, those that name a goal or a limit last: they say how much it should be, not how much it is. */
const actualFirst = (facts: WidgetFacts) => {
  const says = (c: ColumnSchema) => (namesGoal(c.columnName) || namesLimit(c.columnName) ? 1 : 0);
  return [...facts.numbers].sort((a, b) => says(a) - says(b));
};

/**
 * A limit of one number: its goal, or the end of its gauge. It is typed, or it is another column of the same row: the one a
 * person picked, else, while nothing is typed, the one whose name says so.
 */
function settleLimit(config: Settings, facts: WidgetFacts, picker: ColumnPicker, typed: "goal" | "max", names: (column: string) => boolean): void {
  const part = LIMIT_COLUMN[typed];
  const own = personsOwn(config, part) as string | undefined;
  const others = namesOf(facts.numbers).filter((n) => n !== config.field);
  if (own !== undefined && others.includes(own)) return;
  const next = own !== undefined && own !== config.field ? picker.successor(others, false) : undefined;
  const isTyped = isRefused(config, part) || personsOwn(config, typed) !== undefined;
  if (next === undefined && isTyped) return isRefused(config, part) ? undefined : write(config, part, undefined, false);
  write(config, part, next ?? others.find(names), next === undefined);
}

/** The column that can stand for a typed limit. */
export const LIMIT_COLUMN = { goal: "goalField", max: "maxField" } as const;

/** The limit in force, typed or from its column, or undefined while there is none. */
export function limitOf(typed: "goal" | "max", config: Settings, facts: WidgetFacts | null): number | undefined {
  const column = config[LIMIT_COLUMN[typed]];
  return numberIn(typeof column === "string" ? facts?.rows[0]?.[column] : config[typed]) ?? undefined;
}

/** How a widget writes its one number: what is said for it alone, and what its data does. The format shows either way. */
export function numbersOfTile(config: Settings): { how: NumberFormat; said: NumberFormat } {
  const { format, currency, decimals, compact } = config as NumberFormat;
  const isData = (part: string) => isPickedFromData(config, part);
  return {
    how: { format, ...(isData("currency") ? {} : { currency }), ...(isData("decimals") ? {} : { decimals }), ...(isData("compact") ? {} : { compact }) },
    said: { ...(isData("currency") ? { currency } : {}), ...(isData("decimals") ? { decimals } : {}) },
  };
}

/** Is more of it worse? What a person says, else what the name of the column does: a cost, late orders, an error rate. */
function settleDirection(config: Settings): void {
  const isBad = namesBadNews(String(config.field ?? ""));
  const own = personsOwn(config, "higherIsWorse");
  if (own === undefined || own === isBad) write(config, "higherIsWorse", isBad || undefined, true);
}

const settleGauge: Settle = (config, facts, picker, dashboard) => {
  const before = config.field;
  settleNumber(config, facts, picker, { columns: actualFirst(facts) });
  settleFormat(config, facts, dashboard, true);
  settleDirection(config);
  settleLimit(config, facts, picker, "max", namesLimit);
  const isFromColumn = config.maxField !== undefined;
  if (isFromColumn) write(config, "max", undefined, false);

  const value = numberIn(facts.rows[0]?.[config.field as string]);
  const [min, max] = [config.min as number | undefined, limitOf("max", config, facts)];
  // The same number seen through another filter moves on the scale, and the scale stays.
  const isFine = before === config.field && min !== undefined && max !== undefined && value !== null && value >= min && value <= max;
  if (value !== null && !isFine) {
    const own = { min: personsOwn(config, "min") as number | undefined, max: isFromColumn ? max : (personsOwn(config, "max") as number | undefined) };
    const ends = gaugeEnds(value, own, config.format as string);
    write(config, "min", ends.min, own.min === undefined);
    if (!isFromColumn) write(config, "max", ends.max, own.max === undefined);
  }

  // Ranges that do not fit between the two ends any more share the scale again. An end from a column comes and goes with
  // the filters, and the ranges wait for it.
  const bands = config.bands as GaugeBand[] | undefined;
  const limits = [config.min, ...(bands ?? []).slice(0, -1).map((b) => b.to), config.max].filter((n) => n !== undefined) as number[];
  if (!isFromColumn && bands && limits.some((n, i) => i > 0 && n <= limits[i - 1])) config.bands = evenBands(bands);
  settleTileTitle(config, facts);
};

/** The ranges with their colors, and without where they end. */
const evenBands = (bands: GaugeBand[]): GaugeBand[] => bands.map(({ to: _to, ...rest }) => rest);

const settleProgress: Settle = (config, facts, picker, dashboard) => {
  settleNumber(config, facts, picker, { columns: actualFirst(facts) });
  settleFormat(config, facts, dashboard, true);
  settleLimit(config, facts, picker, "goal", namesGoal);
  // All of a share is 100%. For any other number the goal is the person's to say.
  const all = config.goalField !== undefined ? undefined : config.format === "percent" ? 1 : config.format === "percent100" ? 100 : undefined;
  if (config.goalField !== undefined || personsOwn(config, "goal") === undefined) write(config, "goal", all, true);
  settleTileTitle(config, facts);
};

const settleTrend: Settle = (config, facts, picker, dashboard) => {
  const date = picker.pick(personsOwn(config, "dateField"), datesOf(facts));
  write(config, "dateField", date.value, date.fromData);
  // A year is a number too, and not the one to follow.
  settleNumber(config, facts, picker, { columns: facts.numbers.filter((c) => c.columnName !== config.dateField) });
  settleFormat(config, facts, dashboard);
  settleDirection(config);
  settleTileTitle(config, facts);
};

/** A map or a flow that counts its rows has no number to write. */
function settleCount(config: Settings, facts: WidgetFacts, dashboard: DashboardNumbers): void {
  if (config.field === undefined) for (const part of NUMBER) write(config, part, undefined, false);
  else settleFormat(config, facts, dashboard);
}

/** The title the data gives a widget, unless a person gave it one or wants none. Of some of the rows it says which: "Amount (overdue)".
 *  A cube its viewers ask themselves gets none: it says its own name, and what it opens with is not what they will see. */
function settleTitle(config: Settings, facts: WidgetFacts, ofData: string | undefined): void {
  if (personsOwn(config, "widgetTitle") !== undefined || isRefused(config, "widgetTitle")) return;
  const title = facts.isCubeItself ? undefined : ofData, kept = facts.rowsKept;
  write(config, "widgetTitle", title && kept ? (title.endsWith(")") ? `${title.slice(0, -1)}, ${kept})` : `${title} (${kept})`) : title, true);
}
/** What a column is called in the title of a widget: as a person said, and a count after what it counts. */
function titled(config: Settings, facts: WidgetFacts, field: string | undefined): string {
  if (field === undefined) return "";
  const said = config.columnSettings as ColumnSettingsMap | undefined;
  return said?.[field]?.columnTitle || facts.sumTitles[field] || titleOfColumn(field, said);
}
/** A tile is called after its number and needs a title of its own only where that does not say of what. */
function settleTileTitle(config: Settings, facts: WidgetFacts): void {
  const field = config.field as string | undefined;
  settleTitle(config, facts, field !== undefined && (facts.sumTitles[field] || facts.rowsKept) ? titled(config, facts, field) : undefined);
}
/** What a table, a record or a pivot shows: the rows of its table, or its numbers by the names that group them, time first. */
function titleOfRows(config: Settings, facts: WidgetFacts, numbers = namesOf(facts.numbers), names = namesOf(facts.dims)): string | undefined {
  if (facts.isAggregated === false) return facts.tableTitle;
  if (!facts.isAggregated || names.length > 3) return undefined;
  const nameOf = (column: string) => titled(config, facts, column), dates = datesOf(facts);
  // One row is one moment: nothing is seen over time in it.
  const told = facts.rowCount === 1 ? names.filter((n) => !dates.includes(n) || facts.buckets[n]) : names;
  const timeFirst = [...told].sort((a, b) => Number(dates.includes(b)) - Number(dates.includes(a)));
  return titleOfNumbers(numbers.map((name, i) => (i === 0 ? nameOf(name) : inText(nameOf(name)))), timeFirst, facts, nameOf);
}

const settleSankey: Settle = (config, facts, picker, dashboard) => {
  const ends = namesOf(endsOf(facts));
  const ownTarget = personsOwn(config, "targetField");
  const source = picker.pick(personsOwn(config, "sourceField"), ends, { taken: [ownTarget] });
  write(config, "sourceField", source.value, source.fromData);
  const target = picker.pick(ownTarget, ends, { taken: [source.value] });
  write(config, "targetField", target.value, target.fromData);
  const parts = flowNumbers(facts);
  settleNumber(config, facts, picker, { columns: parts.length > 0 ? parts : facts.numbers });
  settleCount(config, facts, dashboard);

  const number = titled(config, facts, config.field as string | undefined) || "Rows";
  const [from, to] = [source.value, target.value].map((column) => inText(titled(config, facts, column)));
  // "From status" and "to status" say it themselves.
  const isSaid = flowEnds(facts.columns.filter((c) => c.columnName === source.value || c.columnName === target.value)) !== null;
  settleTitle(config, facts, !from || !to || needsQuestion("sankey", config, facts) ? undefined : isSaid ? number : `${number} from ${from} to ${to}`);
};

/** The column that names a point: the one a person would call its name, else one that is another word in every row. */
function nameOfPoints(facts: WidgetFacts): string | undefined {
  const dates = datesOf(facts);
  const names = namesOf(facts.dims).filter((n) => !dates.includes(n));
  const tells = names.filter((n) => facts.cardinality[n] === facts.rowCount && !isIdColumn(n));
  return tells.find((n) => /name|title/i.test(n)) ?? tells[0] ?? names.find((n) => !isIdColumn(n));
}

const settleMap: Settle = (config, facts, picker, dashboard) => {
  const own = (part: string) => {
    const value = personsOwn(config, part);
    return value === "auto" ? undefined : value; // "Auto" gives the choice back to the data
  };
  const [state, country, lat, lon] = [isState, isCountry, isLatitude, isLongitude].map((is) => facts.columns.find(is)?.columnName);
  const isPair = lat !== undefined && lon !== undefined;
  // A latitude and a longitude say more than the country they are in.
  const type = own("mapType") ?? (isPair ? "pin" : state ?? country ? "region" : undefined);
  write(config, "mapType", type, own("mapType") === undefined);

  const isRegion = type !== "pin" && type !== "grid";
  const before = { place: config.regionField, region: isPickedFromData(config, "region") ? (config.region as MapRegion | undefined) : undefined };
  const place = isRegion
    ? picker.pick(own("regionField"), namesOf(facts.dims.filter(isPlace)), { suggested: state ?? country })
    : picker.pick(own("regionField"), [], { suggested: nameOfPoints(facts), optional: true });
  write(config, "regionField", place.value, place.fromData);

  // The map stays the one it was while it knows the places a filter leaves: "CA" alone is California and Canada.
  const placeColumn = facts.columns.find((c) => c.columnName === place.value);
  const known = isRegion ? regionsOf(facts.rows.map((r) => r[place.value ?? ""])) : [];
  const isStill = before.place === place.value && before.region !== undefined && known.includes(before.region);
  const told = placeColumn && isRegion ? (isState(placeColumn) ? "us_states" : isCountry(placeColumn) ? "world_countries" : known[0]) : undefined;
  const ownRegion = own("region") as MapRegion | undefined;
  const isWrong = ownRegion !== undefined && known.length > 0 && !known.includes(ownRegion) && !config.geoJsonUrl;
  const fromData = ownRegion === undefined || isWrong;
  write(config, "region", fromData ? (isStill ? before.region : told) : ownRegion, fromData);

  for (const [part, suggested, is] of [["latitudeField", lat, isLatitude], ["longitudeField", lon, isLongitude]] as const) {
    const { value, fromData } = isRegion
      ? { value: own(part) as string | undefined, fromData: false }
      : picker.pick(own(part), namesOf(facts.columns.filter(is)), { suggested });
    write(config, part, value, fromData);
  }

  // Points are as large as an amount or a count, and all the same where there is none; the author can want that too.
  const fitting = isRegion ? placeNumbers(facts, place.value) : flowNumbers(facts);
  if (isRegion || !isRefused(config, "field")) settleNumber(config, facts, picker, { columns: isRegion && fitting.length === 0 ? facts.numbers : fitting });
  settleCount(config, facts, dashboard);

  const field = config.field as string | undefined;
  const number = titled(config, facts, field) || "Rows";
  // "Ship country code" is a name for a database: a map is by ship country.
  const by = inTitle(titled(config, facts, place.value), facts).replace(/ (code|name|iso ?\d?)$/i, "");
  const isNamed = type === "grid" || place.value === undefined || needsQuestion("map", config, facts);
  settleTitle(config, facts, field === undefined && !isRegion ? (facts.isAggregated === false ? facts.tableTitle : undefined) : isNamed ? (isRegion ? undefined : number) : `${number} by ${by}`);
};

/** The columns of money that names no currency: what a table, a record or a pivot is asked its currency for. */
export function openMoney(config: Settings, facts: WidgetFacts): string[] {
  const said = (config.columnSettings as ColumnSettingsMap | undefined) ?? {};
  // Without a row a number is told by its type, so the question is still there when a filter lets nothing through.
  const valuesOf = (name: string) => (facts.rows.length > 0 ? facts.rows.map((r) => r[name]) : namesOf(facts.numbers).includes(name) ? [1] : []);
  return namesOf(facts.columns).filter((name) => {
    const how = cellFormatOf(name, valuesOf(name), said[name]);
    return how.format === "currency" && !how.currency;
  });
}

/** The columns of a table that have a total to show: what adds up, and what a person wants one of. */
export function columnsWithTotal(config: Settings, facts: WidgetFacts): string[] {
  const said = (config.columnSettings as ColumnSettingsMap | undefined) ?? {};
  return namesOf(facts.numbers).filter((name) => {
    if (facts.repeated.has(name)) return false;
    const { total } = said[name] ?? {};
    return total !== undefined ? total !== "none" : hasTotal(name, cellFormatOf(name, facts.rows.map((r) => r[name]), said[name]));
  });
}

/** A number that only names the row is nothing to read on a record, unless it was asked for by name; a code is, as the code of a country. */
const settleDetail: Settle = (config, facts) => {
  settleTitle(config, facts, titleOfRows(config, facts));
  if (Array.isArray(personsOwn(config, "hiddenColumns"))) return;
  const ids = facts.isColumnsNamed ? [] : namesOf(facts.columns).filter((n) => isIdColumn(n) && !/code$/i.test(n));
  write(config, "hiddenColumns", ids.length > 0 ? ids : undefined, true);
};

/** Writes a setting of the DSL the data suggests, unless a person set it. */
function suggest(config: Settings, dsl: Dsl, part: "dslFormat" | "dslCurrency", key: "format" | "currency", suggested: unknown): void {
  if (personsOwn(config, part) !== undefined) return;
  if (suggested === undefined) delete dsl[key];
  else dsl[key] = suggested;
  mark(config, part, suggested !== undefined);
}

const settleTable: Settle = (config, facts) => {
  settleTitle(config, facts, titleOfRows(config, facts));
  if (!isTableDsl(dslOf(config))) config.dslConfig = { options: { layout: "fitColumns", autoColumns: true } };
  if (dslOf(config).totals === true) settleTotals(config, facts);
};

/** Which numbers several rows share only the question knows: `<rb-tabulator>` goes by the name of a column, and is told that these have no total. */
function settleTotals(config: Settings, facts: WidgetFacts): void {
  const said = (config.columnSettings as ColumnSettingsMap | undefined) ?? {}, shared = namesOf(facts.numbers).filter((name) => facts.repeated.has(name));
  if (shared.length > 0) config.columnSettings = { ...said, ...Object.fromEntries(shared.map((name) => [name, { ...said[name], total: "none" }])) };
}

/** More bars than this nobody reads: the first ones of their order are drawn, and the chart says of how many. */
export const TOP_N = 20;
/** So many lying bars of a long list each have the room for their name. */
const TOP_ROWS = 10;
/** More slices than this are thin ones, and more colors than the chart has. */
const SLICES = 7;
/** As many still fit beside each other, thin as they are. */
const READABLE = 50;

/** The name along the axis and the one that gives the colors, when nobody picked them. Time goes from left to right, and a column with
 *  more values than there are colors stands along the axis. The months of a year stand there too, beside each other for every year. */
function namesOfChart(facts: WidgetFacts): string[] {
  const dates = datesOf(facts);
  const ofYear = facts.dims.find((d) => /-of-year$/.test(facts.buckets[d.columnName] ?? "")), year = facts.dims.find((d) => facts.buckets[d.columnName] === "year");
  if (ofYear && year && facts.dims.length === 2) return [ofYear.columnName, year.columnName];
  const dims = namesOf(facts.dims).sort((a, b) => Number(dates.includes(b)) - Number(dates.includes(a)));
  const colors = colorColumns(facts);
  return dims.length === 2 && dates.length === 0 && colors.length === 1 && colors[0] === dims[0] ? dims.reverse() : dims;
}

/** The kind of chart that shows best what is drawn: a person who left one number of several has bars, not a line over them. Bars that lie
 *  for their long names do not stand up when a filter leaves a few of them. */
export function bestChartFor(config: Settings, facts: WidgetFacts): ChartKind {
  const best = bestChart(facts), now = chartOf(config);
  if (best === "combo" && personsOwn(config, "chartY") !== undefined && seriesOf(now).length === 1) return "bar";
  const isLying = now.type === "row" && isPickedFromData(config, "chartType") && now.data?.labelField === facts.dims[0]?.columnName;
  return best === "bar" && isLying ? "row" : best;
}

const settleChart: Settle = (config, facts, picker, dashboard) => {
  // What another type left in `dslConfig` says nothing about a chart.
  if (!isChartDsl(dslOf(config))) delete config.dslConfig;
  let map = chartOf(config);
  const had = map;
  const dims = namesOf(facts.dims);
  const numbers = namesOf(facts.numbers);
  const actual = actualNumbers(facts);

  const ownType = personsOwn(config, "chartType") as ChartKind | undefined;
  const type = ownType ?? bestChartFor(config, facts);
  map = withType(map, type);
  mark(config, "chartType", ownType === undefined);

  // Points stand at two numbers; every other chart names its bars, slices or moments along X.
  const hasPoints = isPoints(type);
  const others = namesOf(facts.columns).filter((n) => !dims.includes(n) && !numbers.includes(n));
  const names = namesOfChart(facts);
  const boxes = type === "boxplot" ? namesOfBoxes(facts) : [];
  const xFits = boxes.length > 0 ? boxes : hasPoints ? numbers : dims.length > 0 ? names : others.length > 0 ? others : numbers.slice(0, numbers.length > 1 ? 1 : 0);
  const ownX = personsOwn(config, "chartX") as string | undefined;
  const canStand = (name: string) => !picker.has(name) || (hasPoints ? numbers.includes(name) : boxes.length === 0 || boxes.includes(name));
  const ownXFits = ownX !== undefined && canStand(ownX);
  // A pie has room for one number, and not for every one: the first that can be cut into parts. The others stay behind it.
  const canBe = (field: string) => !picker.has(field) || whatNumberLacks(type, facts, field) === null;
  const picked = personsOwn(config, "chartY") !== undefined ? seriesOf(map) : [];
  const ownNumbers = !hasParts(type) || picked.length === 0 || canBe(picked[0].field) ? picked
    : picked.some((d) => canBe(d.field)) ? [...picked.filter((d) => canBe(d.field)), ...picked.filter((d) => !canBe(d.field))] : [];
  const x = picker.pick(ownXFits ? ownX : undefined, xFits, hasPoints ? { taken: ownNumbers.map((d) => d.field) } : {});

  // The numbers the person chose, each one with its name, its color and its axis. A line written in code without a column
  // has its numbers in it: such lines are the author's whole business.
  const known = seriesOf(map);
  const isCoded = (map.data?.datasets?.length ?? 0) > known.length;
  const kept = ownNumbers.filter((d) => picker.has(d.field));
  const lost = ownNumbers.filter((d) => !picker.has(d.field));
  const next = lost.length === 1
    ? picker.successor(numbers.filter((n) => n !== x.value && !kept.some((d) => d.field === n)), kept.length === 0)
    : undefined;
  let y: ChartSeries[] = ownNumbers;
  if (next !== undefined) y = ownNumbers.map((d) => (d === lost[0] ? { ...d, field: next } : d));
  else if (kept.length > 0) y = kept;

  // Data that names every row by two columns needs both: the second one gives the colors. Without it each bar is drawn twice.
  // Where X alone names every row (a product's number beside its name) there is nothing to split.
  const ownSeries = personsOwn(config, "chartSeries");
  const isNamedByX = x.value !== undefined && facts.rowCount !== undefined && facts.rowCount > 1 && facts.cardinality[x.value] === facts.rowCount;
  const canSplit = isNamed(type) && y.length <= 1 && !isNamedByX;
  const split = picker.has(ownSeries) && ownSeries !== x.value ? { value: ownSeries as string, fromData: false }
    : { value: canSplit ? names.find((n) => n !== x.value) : undefined, fromData: true };

  // A number added to the question joins the ones the person chose where there is room for it; one they took out of the chart stays out.
  const hasRoom = kept.length > 0 && next === undefined && split.value === undefined && isNamed(type) && !isCoded;
  const joining = hasRoom ? actual.filter((n) => picker.isNew(n) && n !== x.value && n !== map.goalField && !y.some((d) => d.field === n)) : [];
  if (joining.length > 0) {
    config.dslConfig = withSeries(had, [...y, ...joining.map((field) => ({ field }))]);
    return settleChart(config, facts, picker, dashboard);
  }

  // A goal in a column of its own is a line across the chart, and no bar beside the others.
  const ownGoal = personsOwn(config, "chartGoal") as string | undefined;
  const isGoalTyped = map.goal !== undefined || isRefused(config, "chartGoal");
  const goal = !isNamed(type) || isGoalTyped ? undefined : numbers.find((n) => !actual.includes(n) && n !== x.value && !y.some((d) => d.field === n));
  if (ownGoal === undefined || !picker.has(ownGoal)) {
    map = withKey(map, "goalField", goal);
    if (!isRefused(config, "chartGoal")) mark(config, "chartGoal", goal !== undefined);
  }

  if (ownNumbers.length === 0) {
    const free = (hasPoints ? numbers : actual).filter((n) => n !== x.value);
    const fitting = free.filter(canBe);
    y = (split.value !== undefined || !isNamed(type) ? (fitting.length > 0 ? fitting : free).slice(0, 1) : free).map((field) => known.find((d) => d.field === field) ?? { field });
  }
  map = withColumns(isCoded ? map : withSeries(map, y), x.value, split.value);
  mark(config, "chartX", x.fromData && x.value !== undefined);
  mark(config, "chartSeries", split.fromData && split.value !== undefined);
  mark(config, "chartY", !isCoded && (ownNumbers.length === 0 || (next !== undefined && ownNumbers.length === 1)) && y.length > 0);
  map = withoutTheGone(config, had, map);

  // What a table, or the cube, calls a column, the chart calls it too.
  const titles = config.columnSettings as ColumnSettingsMap | undefined;
  const calledIn = (column: string | undefined) => (column === undefined ? undefined : titles?.[column]?.columnTitle || undefined);
  if (personsOwn(config, "chartNames") === undefined) {
    y.forEach((d, i) => { map = withSeriesKey(map, i, "label", calledIn(d.field)); });
    mark(config, "chartNames", seriesOf(map).some((d) => d.label !== undefined));
  }
  const name = (part: string, title: string | undefined, write: (title: string | undefined) => ChartMap) => {
    if (personsOwn(config, part) !== undefined || (title === undefined && !isPickedFromData(config, part))) return;
    map = write(title);
    mark(config, part, title !== undefined);
  };
  name("chartXName", hasPoints ? calledIn(x.value) : undefined, (title) => withAxisTitle(map, "x", title ?? ""));
  name("chartGoalName", calledIn(map.goalField), (title) => withKey(map, "goalLabel", title));

  settleLook(config, facts, map);
  map = chartOf(config);

  const ownSize = personsOwn(config, "bubbleSize");
  if (ownSize === undefined || (type === "bubble" && !picker.has(ownSize))) {
    const sizes = type === "bubble" ? numbers.filter((n) => n !== x.value && !y.some((d) => d.field === n)) : [];
    // Nothing is smaller than nothing: a number that goes below zero is no size.
    const size = sizes.find((n) => (endsOfNumbers(facts, [n])?.min ?? 0) >= 0) ?? sizes[0];
    map = withKey(map, "bubbleSizeField", size);
    mark(config, "bubbleSize", size !== undefined);
  }

  // Without a format every line is written as its own column says. What is said of the columns elsewhere holds where all agree.
  const dsl: Dsl = { ...map };
  const said = y.map((d) => saidOf(config, d.field));
  const agreed = <K extends keyof CellFormat>(key: K) => (said.every((s) => s[key] === said[0][key]) ? said[0]?.[key] : undefined);
  suggest(config, dsl, "dslFormat", "format", agreed("format"));
  suggest(config, dsl, "dslCurrency", "currency", agreed("currency"));
  config.dslConfig = dsl;

  // A chart without a title says nothing about what its bars are. One that is written into the drawing, in code, is enough.
  const isDrawn = !innerTitleOf(map) && !needsQuestion("chart", config, facts);
  // A name the data gave stands in the middle of the title in small letters, one a person gave as they wrote it.
  const named = isPickedFromData(config, "chartNames") ? withSeries(map, seriesOf(map).map(({ label: _label, ...d }) => d)) : map;
  settleTitle(config, facts, isDrawn ? titleOfChart(named, facts, (column) => titled(config, facts, column)) : undefined);
};

/** How the bars, the lines and the areas stand: in which order and how many, on each other or side by side, on one axis or on two. */
function settleLook(config: Settings, facts: WidgetFacts, chart: ChartMap): void {
  let map = chart;
  const [type, x, numbers] = [map.type, xOf(map), numbersOf(map)];
  const [isSplit, isSeveral] = [map.data?.seriesField !== undefined, numbers.length > 1];
  const settle = (part: string, suggested: unknown, put: (value: never) => ChartMap) => {
    if (personsOwn({ ...config, dslConfig: map }, part) !== undefined || isRefused({ ...config, dslConfig: map }, part)) return;
    map = put(suggested as never);
    mark(config, part, suggested !== undefined);
  };

  const inOrder = x !== undefined && isInOrder(facts, x);
  // The slices of a pie are too many long before the bars are, and those it shows are the largest.
  const isCutPie = isPie(type) && x !== undefined && facts.cardinality[x] > SLICES + 1;
  settle("chartSort", !canSort(type) || x === undefined || (facts.isSorted && !isCutPie) ? undefined : inOrder && !isPie(type) ? "name" : "largest",
    (sort) => withKey(map, "sort", sort));
  // The first ones of a question that has an order of its own may be no top of anything: it is cut where nobody could read it.
  const isLong = canSort(type) && !isPie(type) && x !== undefined && !inOrder && facts.cardinality[x] > (facts.isSorted ? READABLE : TOP_N);
  settle("chartTopN", isCutPie ? SLICES : !isLong ? undefined : type === "row" ? TOP_ROWS : TOP_N, (n) => withKey(map, "topN", n));

  // The parts of one number add up to something. Two numbers seldom do (revenue and cost), averages never, and what is below zero
  // stands on nothing.
  const isWhole = numbers.every((name) => addsUpIn(facts, name)) && (endsOfNumbers(facts, numbers)?.min ?? 0) >= 0;
  const stacked = !canStack(type) ? undefined : type === "area" ? (isSeveral || (isSplit && !isWhole) ? false : undefined) : isSplit && isWhole ? true : undefined;
  settle("chartStacked", stacked, (on) => withKey(map, "stacked", on));

  // Two numbers of different kinds, or one a hundred times the other: each has its own axis.
  const isTogether = !isNamed(type) || isSplit || (canStack(type) && stackingOf(map) !== "off");
  settle("chartRight", isTogether ? undefined : orNone(onAnotherScale(facts, numbers)), (right) => withRight(map, right ?? []));

  // A handful of points are looked at one by one, and there is room for their names.
  const hasNames = facts.dims.some((c) => c.columnName !== map.data?.seriesField && facts.cardinality[c.columnName] === facts.rowCount);
  settle("chartLabels", isPoints(type) && hasNames && (facts.rowCount ?? 0) <= TOP_N ? true : undefined, (on) => withKey(map, "valueLabels", on));
  config.dslConfig = map;
}

const settlePivot: Settle = (config, facts, picker) => {
  if (!isPivotDsl(dslOf(config))) delete config.dslConfig;
  let dsl: PivotDslOptions = { ...listsOf(pivotOf(config)), ...pivotOf(config) };
  const isOwn = personsOwn(config, "pivotLayout") !== undefined;
  // The rows of a table are not summarized yet: a pivot is laid out once a question is asked of them.
  const isListed = facts.isAggregated === false;
  if (isListed && !isOwn && config.dslConfig === undefined) return;
  const isNew = (column: string) => picker.isNew(column);
  // Emptied by hand it stays empty, and the widget offers to lay it out. Emptied by the data it is laid out again.
  const repaired = !isOwn ? null : isListed ? listsOf(dsl) : repairedLayout(listsOf(dsl), facts, isNew);
  dsl = { ...dsl, ...(repaired ?? (isListed ? listsOf({}) : keptLayout(isOwn ? listsOf({}) : listsOf(dsl), facts, isNew))) };
  mark(config, "pivotLayout", repaired === null);

  for (const [part, key, side] of [["pivotRowOrder", "rowOrder", "rows"], ["pivotColOrder", "colOrder", "cols"]] as const) {
    if (personsOwn({ ...config, dslConfig: dsl }, part) !== undefined) continue;
    dsl = withPivotKey(dsl, key, suggestedOrder(facts, dsl[side] ?? []));
    mark(config, part, dsl[key] !== undefined);
  }
  config.dslConfig = dsl;
  const { rows, cols, values } = listsOf(dsl);
  settleTitle(config, facts, isListed || values.length === 0 ? undefined : titleOfRows(config, facts, values, [...rows, ...cols]));
};

/** Until a person writes something, their own HTML is a few lines that show these rows. */
const settleHtml: Settle = (config, facts) => {
  settleTitle(config, facts, titleOfRows(config, facts));
  if (personsOwn(config, "html") !== undefined || isRefused(config, "html")) return;
  const names = facts.isAggregated === false ? [nameOfPoints(facts), datesOf(facts)[0]].filter((name) => name !== undefined) : namesOf(facts.dims);
  const start = startHtml(facts, names);
  // No row says how its numbers are written: what the rows before said stays.
  write(config, "html", facts.rows.length === 0 && isSameStart(config.html, start) ? config.html : start, true);
};

/** SQL of a person's own names the column it lists: the first one of its answer. Of a table the person picks one. */
const settleSlicer: Settle = (config, facts, picker) => {
  const dsl = dslOf(config);
  const isOwnAnswer = facts.isAggregated === undefined;
  if (picker.has(dsl.field) || !(isOwnAnswer || isPickedFromData(config, "slicerField"))) return;
  const field = isOwnAnswer ? (facts.dims[0] ?? facts.columns[0]).columnName : undefined;
  config.dslConfig = { ...withoutValues(dsl), ...(field ? { field } : {}) };
  mark(config, "slicerField", field !== undefined);
};

const SETTLE: Partial<Record<WidgetType, Settle>> = {
  value: settleValue, gauge: settleGauge, progress: settleProgress, trend: settleTrend, sankey: settleSankey, map: settleMap,
  detail: settleDetail, tabulator: settleTable, chart: settleChart, pivot: settlePivot, slicer: settleSlicer, html: settleHtml,
};

/**
 * The settings in force of a widget of this type, for this data. `before`: the columns the widget had until now, to tell a
 * new column from one that was there; `dashboard`: how the whole dashboard writes its numbers. Without data nothing can be said, and
 * the settings stay as they are.
 */
export function settle(
  type: WidgetType, config: Settings, facts: WidgetFacts | null, before: ColumnSchema[] | null = null, dashboard: DashboardNumbers = {},
): Settings {
  const run = SETTLE[type];
  if (!run || !facts) return config;
  const next: Settings = { ...config };
  run(next, facts, new ColumnPicker(facts, before), dashboard);
  return same(sorted(next), sorted(config)) ? config : next;
}
const sorted = (config: Settings) => Object.entries(config).sort(([a], [b]) => (a < b ? -1 : 1));

// ── What a person changes ───────────────────────────────────────────────────

/** Takes the mark off every setting whose value a person just changed: from now on it is theirs. */
export function withPersonsChanges(before: Settings, after: Settings): Settings {
  const next: Settings = { ...after };
  const forget = (parts: string[]) => {
    for (const part of parts) if (same(before[part], after[part])) write(next, part, undefined, false);
  };
  const picked = (parts: string[]) => parts.filter((part) => isPickedFromData(after, part));
  // The goal, the ends, the decimals and the good direction of one number say nothing about another one, and a format a person
  // set for a price is none for a quantity.
  if (before.field !== after.field) {
    forget(["min", "max", "goal", "higherIsWorse"]);
    forget(picked(["format", "currency", "decimals"]));
    if (Array.isArray(next.bands) && same(before.bands, after.bands)) next.bands = evenBands(next.bands as GaugeBand[]);
    if (kindOfName(String(before.field ?? "")) !== kindOfName(String(after.field ?? ""))) forget(["format", "decimals", "compact", "prefix", "suffix"]);
  }
  if (before.format !== after.format || before.compact !== after.compact) forget(picked(["decimals"]));
  if (before.format !== after.format) forget(picked(["min", "max", "goal"]));
  if (isChartDsl(dslOf(before)) && isChartDsl(dslOf(after))) next.dslConfig = withoutTheGone(next, chartOf(before), chartOf(after));
  for (const key of Object.keys(after)) {
    if (!key.startsWith(MARK)) continue;
    const part = key.slice(MARK.length);
    // One that came with the change itself says that this is what the data suggests.
    if (after[key] === true && before[key] === true && !same(valueOf(before, part), valueOf(after, part))) delete next[key];
  }
  return next;
}

/** A chart whose columns changed, without what was said about the ones that are gone. What came together with the new ones, in
 *  code, stays. */
function withoutTheGone(config: Settings, before: ChartMap, after: ChartMap): ChartMap {
  let next = after;
  const forget = (about: "names" | "values", parts: string[]) => {
    if (same(saidAbout(before, about), saidAbout(after, about))) next = withoutSaid(next, about);
    for (const part of parts) if (config[MARK + part] === false) delete config[MARK + part];
  };
  const [x, number] = [xOf(before), numbersOf(before)[0]];
  if (x !== undefined && x !== xOf(after)) forget("names", ["chartSort", "chartTopN"]);
  if (number !== undefined && number !== numbersOf(after)[0]) forget("values", ["chartGoal", "chartRight", "chartStacked"]);
  return next;
}

/** Makes a setting the person's own, as it is. */
export function chosen(config: Settings, part: string): Settings {
  const next = { ...config };
  mark(next, part, false);
  return next;
}

/** Gives a setting back to the data: it is picked again. */
export function pickedAgain(config: Settings, part: string): Settings {
  return { ...config, [MARK + part]: true };
}

/** Takes a setting away for good: the data does not pick it again. One of a chart is taken out of its `dslConfig` by the caller. */
export function withNone(config: Settings, part: string): Settings {
  return { ...config, ...(DSL_PARTS[part] ? {} : { [part]: undefined }), [MARK + part]: false };
}

/** The settings each type has for itself. What a column is called and how it is written (`columnSettings`) is the question's, whatever draws it. */
const NUMBER = ["format", "currency", "decimals", "compact"];
/** How a tile writes its one number. */
const TILE_NUMBER = [...NUMBER, "prefix", "suffix"];
const OWN: Partial<Record<WidgetType, string[]>> = {
  value: ["field", ...TILE_NUMBER],
  gauge: ["field", ...TILE_NUMBER, "min", "max", "maxField", "bands", "higherIsWorse"],
  progress: ["field", ...TILE_NUMBER, "goal", "goalField", "color"],
  trend: ["dateField", "field", ...TILE_NUMBER, "higherIsWorse"],
  sankey: ["sourceField", "targetField", "field", ...NUMBER, "palette", "valueLabels", "clicksFilter"],
  map: ["mapType", "region", "regionField", "latitudeField", "longitudeField", "field", ...NUMBER, "palette", "legend", "clicksFilter"],
  detail: ["hiddenColumns", "columnOrder", "columnTitles", "columnFormats", "rowIndex", "currency"],
  tabulator: ["dslConfig"],
  chart: ["dslConfig", ...Object.keys(CHART_PARTS), "dslFormat", "dslCurrency"],
  pivot: ["dslConfig", "pivotLayout", "pivotRowOrder", "pivotColOrder"],
  slicer: ["dslConfig"],
  html: ["html"],
};
const SOMEBODYS = new Set(Object.values(OWN).flat());
/** The settings that mean the same in every type that has them: a choice made in one is kept in the next. */
const SHARED = ["field", ...TILE_NUMBER, "higherIsWorse", "palette", "clicksFilter"];

/** Where the HTML of a person waits while the widget is of another type. */
const HTML_ASIDE = "_html";

const partOf = (key: string) => (key.startsWith(MARK) ? key.slice(MARK.length) : key);

/** The types that are one number and its name: the title is part of the drawing, and a subtitle stands under it. */
export function isTile(type: WidgetType): boolean {
  return type === "value" || type === "gauge" || type === "progress" || type === "trend";
}

/** What the one number of a widget is called: its column. */
export function tileName(config: Settings): string {
  return typeof config.field === "string" && config.field ? titleOfColumn(config.field, config.columnSettings as ColumnSettingsMap | undefined) : "";
}

/** What stands on a tile: its title, else its column. */
export function tileTitle(config: Settings): string {
  return (typeof config.widgetTitle === "string" && config.widgetTitle.trim()) || tileName(config);
}

/** True for the types that draw rows, false for a slicer, a text, a divider or an embedded page. */
export function drawsData(type: WidgetType): boolean {
  return type !== "slicer" && SETTLE[type] !== undefined;
}

/** True when a person changed something the type draws with, and not only a title around it. */
export function changesOwnSettings(type: WidgetType, before: Settings, after: Settings): boolean {
  return (OWN[type] ?? []).some((part) => !same(valueOf(before, part), valueOf(after, part)));
}

/** The settings to hand to the web component that draws the widget: without the canvas' own notes. */
export function drawnWith(config: Settings | undefined): Settings {
  return Object.fromEntries(Object.entries(config ?? {}).filter(([key]) => !key.startsWith("_")));
}

/** The same for a map and a flow, which say what their number is called. */
export function drawnWithNumber(config: Settings | undefined): Settings {
  return { ...drawnWith(config), label: tileName(config ?? {}) || undefined };
}

/** The same for a tile, which writes its title itself. */
export function tileDrawnWith(config: Settings | undefined): Settings {
  return { ...drawnWith(config), label: tileTitle(config ?? {}) };
}

/** What a type keeps for the day the widget is that type again. */
export function ownSettings(type: WidgetType, config: Settings): Settings {
  const own = OWN[type] ?? [];
  return Object.fromEntries(Object.entries(config).filter(([key]) => own.includes(partOf(key))));
}

/**
 * The settings a widget starts with as another type: the title and all that belongs to no type, what it had when it was that
 * type before, and the person's choices both types know. Nothing else of the type it was, but for the HTML of a person: that is work, and
 * waits in the saved widget (`_html`) until it is asked for again.
 */
export function settingsForType(to: WidgetType, config: Settings, remembered: Settings = {}): Settings {
  const next: Settings = Object.fromEntries(Object.entries(config).filter(([key]) => !SOMEBODYS.has(partOf(key))));
  if (isPickedFromData(next, "widgetTitle")) write(next, "widgetTitle", undefined, false); // "Orders by channel" is a chart's
  Object.assign(next, remembered);
  const html = personsOwn(config, "html");
  if (html !== undefined && to !== "html") next[HTML_ASIDE] = html;
  if (to === "html" && next[HTML_ASIDE] !== undefined) {
    write(next, "html", next[HTML_ASIDE], false);
    delete next[HTML_ASIDE];
  }
  for (const part of SHARED) {
    const own = personsOwn(config, part);
    if (own === undefined || !OWN[to]?.includes(part)) continue;
    next[part] = own;
    delete next[MARK + part];
  }
  return next;
}

/** The settings without any column in them: for a widget that asks another table from now on. Its colors and titles stay. */
export function withoutColumns(config: Settings): Settings {
  const next: Settings = { ...config };
  if (Array.isArray(next.bands)) next.bands = evenBands(next.bands as GaugeBand[]);
  for (const part of ["field", "min", "max", "maxField", "goal", "goalField", "higherIsWorse", "dateField", "sourceField", "targetField", "regionField", "latitudeField", "longitudeField",
    "hiddenColumns", "columnOrder", "columnTitles", "columnFormats", "columnSettings", "format", "decimals", "compact", "prefix", "suffix"]) write(next, part, undefined, false);
  for (const part of ["currency"]) if (isPickedFromData(next, part)) write(next, part, undefined, false);
  for (const part of ["region", "mapType", "widgetTitle", "html"]) if (isPickedFromData(next, part)) write(next, part, undefined, false);
  for (const part of Object.keys(DSL_PARTS)) if (part !== "chartType") mark(next, part, false);
  const dsl = dslOf(config);
  if (isPivotDsl(dsl)) {
    const { rows: _r, cols: _c, values: _v, exclude: _e, aggregation: _a, rowOrder: _o, colOrder: _p, columnTitles: _t, columnFormats: _f, ...rest } = dsl;
    next.dslConfig = isPickedFromData(config, "dslCurrency") ? without(rest, "currency") : rest;
  } else if (isChartDsl(dsl)) {
    const { data: _d, bubbleSizeField: _b, goalField: _g, stacked: _t, format: _f, decimals: _n, compact: _s, ...rest } = withoutSaid(withoutSaid(dsl as ChartMap, "names"), "values");
    next.dslConfig = isPickedFromData(config, "dslCurrency") ? without(rest, "currency") : rest;
  } else if (isTableDsl(dsl)) {
    delete next.dslConfig;
  } else if (typeof dsl.field === "string") {
    next.dslConfig = withoutValues(dsl);
  }
  return next;
}

/** The settings without what the data gave them, for a widget nobody knows the columns of any more. What a person set waits for the rows. */
export function withoutPicks(config: Settings): Settings {
  const next: Settings = { ...config };
  for (const part of Object.keys(config).filter((key) => key.startsWith(MARK) && config[key] === true).map(partOf)) {
    if (part !== "type" && !DSL_PARTS[part]) write(next, part, undefined, false);
  }
  const dsl = dslOf(config);
  if (isPivotDsl(dsl) && isPickedFromData(config, "pivotLayout")) {
    next.dslConfig = ["rows", "cols", "values"].reduce(without, dsl);
  } else if (isChartDsl(dsl) && ["chartX", "chartSeries", "chartY", "chartNames"].every((part) => personsOwn(config, part) === undefined)) {
    next.dslConfig = without(dsl, "data");
  }
  return next;
}
/** A slicer without the column it lists, and without the values of that column it starts with. */
const withoutValues = (dsl: Dsl): Dsl => without(without(dsl, "field"), "defaultValue");
function without(dsl: Dsl, key: string): Dsl {
  const { [key]: _gone, ...rest } = dsl;
  return rest;
}

// ── What a widget has to ask for ────────────────────────────────────────────

/** The columns each type cannot draw without, and what to call them. That the data has such columns is `misfitOf`'s to say. */
const NEEDS: Partial<Record<WidgetType, [part: string, name: string][]>> = {
  value: [["field", "a number"]],
  gauge: [["field", "a number"]],
  progress: [["field", "a number"]],
  trend: [["dateField", "a date"], ["field", "a number"]],
  sankey: [["sourceField", "a column to start from"], ["targetField", "a column to go to"]],
  chart: [["chartX", "a column for the X axis"], ["chartY", "a number"]],
  slicer: [["slicerField", "a column to pick from"]],
};

/** The columns a person picked that the data does not have (any more). */
export function columnsNotInData(type: WidgetType, config: Settings, columns: ColumnSchema[] | null): string[] {
  if (!columns?.length) return [];
  const names = new Set(namesOf(columns));
  const parts = [...(NEEDS[type] ?? []).map(([part]) => part), ...(type === "map" ? ["regionField", "latitudeField", "longitudeField", "field"] : type === "sankey" ? ["field"] : [])];
  const picked = parts.flatMap((part) => valueOf(config, part) ?? []) as string[];
  return Array.from(new Set(picked.filter((n) => !names.has(n))));
}

/** The names a type draws by; undefined for one that shows every column of the data. */
function namesDrawn(type: WidgetType, config: Settings): unknown[] | undefined {
  switch (type) {
    case "chart": { const map = chartOf(config); return hasParts(map.type) ? [xOf(map)] : isNamed(map.type) ? [xOf(map), splitOf(map)] : undefined; }
    case "map": return config.mapType === "region" ? [config.regionField] : config.mapType === "grid" ? [config.latitudeField, config.longitudeField] : undefined;
    case "sankey": return [config.sourceField, config.targetField];
    case "trend": return [config.dateField];
    default: return undefined;
  }
}
/** The groups of a question that stand nowhere in what the widget draws: whoever put them there would look for them. */
export function groupsNotDrawn(type: WidgetType, config: Settings, query: VisualQuery): string[] {
  const drawn = query.kind === "cube" ? undefined : namesDrawn(type, config);
  const isDrawn = (group: string) => drawn!.includes(columnShownAs(query, group));
  // The id that keeps two customers of the same name apart is seen in that: each has a bar.
  const isSeen = (group: string) => isDrawn(group) || query.groupBy.some((name) => isDrawn(name) && isIdOfName(query, group, name));
  // Nothing of it is drawn: that is a widget which waits for its data, or one that says what it lacks.
  return drawn && query.groupBy.some(isDrawn) ? query.groupBy.filter((group) => !isSeen(group)) : [];
}

/** The numbers a type draws; undefined for one that shows every column of the data, and for a chart with its numbers written in code. */
function numbersDrawn(type: WidgetType, config: Settings): unknown[] | undefined {
  switch (type) {
    case "chart": {
      const map = chartOf(config), numbers = numbersOf(map), hasOne = hasParts(map.type) || splitOf(map) !== undefined;
      return numbers.length > 0 ? [...(hasOne ? numbers.slice(0, 1) : numbers), xOf(map), map.goalField, map.bubbleSizeField] : undefined;
    }
    case "map": return config.mapType === "pin" ? undefined : [config.field];
    case "value": case "gauge": case "progress": case "trend": case "sankey": return [config.field, config.maxField, config.goalField];
    default: return undefined;
  }
}

/** The numbers of a question that its answer (`columns`) has and the widget does not draw. One that puts the rows in order, or says which
 *  groups stay, has its use. */
export function numbersNotDrawn(type: WidgetType, config: Settings, query: VisualQuery, columns: ColumnSchema[] | null): VisualQuery["summarize"] {
  const drawn = query.kind === "cube" ? undefined : numbersDrawn(type, config), called = query.summarize.map((measure) => aggregateColumnName(query, measure));
  // Nothing of it is drawn: as with the groups.
  if (!drawn || !called.some((name) => drawn.includes(name))) return [];
  const used = [...drawn, ...query.sort.map((s) => s.column)], there = namesOf(columns ?? []);
  return query.summarize.filter(({ having }, i) => having === undefined && there.includes(called[i]) && !used.includes(called[i]));
}

/** Why a widget draws nothing, in words for the person who builds it. */
export interface Problem {
  says: string;
  /** What shows this data instead, when it is the data that does not fit and no setting would help. */
  instead?: Misfit["instead"];
  or?: Misfit["or"];
  leavesOut?: Misfit["leavesOut"];
  /** True while the widget lists the rows of a table and is to show an answer: it offers to ask a first question. */
  asks?: true;
  /** The settings that would draw it, and what to call the step to them: "Put “Status” in the rows". */
  fix?: { called: string; settings: Settings };
}

/** What keeps the widget from being drawn as it is set, or null when nothing does. */
export function problemOf(type: WidgetType, config: Settings, facts: WidgetFacts | null): Problem | null {
  if (type === "html" && !String(config.html ?? "").trim()) {
    return { says: "It has no HTML yet. Write some in the panel on the right.", fix: { called: "Start with its rows", settings: pickedAgain(config, "html") } };
  }
  if (!facts) return null;
  // The numbers of a chart written in code are its author's business.
  if (type === "chart" && (chartOf(config).data?.datasets ?? []).length > 0 && numbersOf(chartOf(config)).length === 0) return null;
  const misfit = misfitOf(type, config, facts);
  if (misfit) return misfit;
  if (needsQuestion(type, config, facts)) return { says: "The rows of the table are not summarized yet.", asks: true };
  const gone = columnsNotInData(type, config, facts.columns).filter((name) => !facts.groups.includes(name));
  if (gone.length > 0) {
    const list = gone.map((n) => `"${n}"`).join(" and ");
    return { says: `${list} ${gone.length === 1 ? "is" : "are"} not in the data any more. Pick another column in the panel on the right.` };
  }
  const missing = (NEEDS[type] ?? []).filter(([part]) => isEmpty(valueOf(config, part))).map(([, name]) => name);
  if (missing.length > 0) return { says: `Pick ${missing.join(" and ")} in the panel on the right.` };
  if (type === "gauge") return gaugeProblem(config, facts);
  if (type === "chart") return axisProblem(config, facts);
  if (type === "pivot") return withTheWayOut(config, pivotProblem(config, facts));
  return type === "progress" ? goalProblem(config, facts) : null;
}

/** What is wrong with a pivot, and the settings that would put it right. */
function withTheWayOut(config: Settings, problem: PivotProblem | null): Problem | null {
  if (!problem) return null;
  const { says, fix, asTable } = problem;
  return {
    says,
    ...(asTable ? { instead: { type: "tabulator", called: "table" } } : {}),
    ...(fix ? { fix: { called: fix.called, settings: fix.pivot === "suggested" ? pickedAgain(config, "pivotLayout") : { ...config, dslConfig: fix.pivot } } } : {}),
  };
}

/** An axis that starts above every number, or ends below it, has nothing on it. The panel takes no such end: the numbers changed since. */
function axisProblem(config: Settings, facts: WidgetFacts): Problem | null {
  const map = chartOf(config);
  const all = isNamed(map.type) ? endsOfNumbers(facts, numbersOf(map).filter((n) => !rightOf(map).includes(n))) : undefined;
  if (!all) return null;
  const [min, max] = [axisEndOf(map, "min"), axisEndOf(map, "max")];
  const said = (n: number) => n.toLocaleString("en-US");
  const fix = (end: "min" | "max") => ({ called: "Fit the axis to the numbers", settings: { ...config, dslConfig: withAxisEnd(map, end, undefined) } });
  if (min !== undefined && min >= all.max && map.data?.seriesField === undefined) {
    return { says: `The axis starts at ${said(min)}, and no number here is above it.`, fix: fix("min") };
  }
  return max !== undefined && max <= Math.min(all.min, 0) ? { says: `The axis ends at ${said(max)}, and no number here is below it.`, fix: fix("max") } : null;
}

/** A goal is the person's to say: any number put in its place would tell a story that is not true. */
function goalProblem(config: Settings, facts: WidgetFacts): Problem | null {
  const goal = limitOf("goal", config, facts);
  const column = config.goalField;
  if (goal === undefined && !column) return { says: "How much is 100%? Type the goal in the panel on the right." };
  if (goal !== undefined && goal > 0) return null;
  return { says: `The goal${column ? `, "${column}",` : ""} is ${goal ?? "empty"}${column ? " here" : ""}. It has to be more than zero.` };
}

/** Only an end that comes from a column can be on the wrong side: the boxes of the panel take none that is. */
function gaugeProblem(config: Settings, facts: WidgetFacts): Problem | null {
  const max = limitOf("max", config, facts);
  const min = config.min as number | undefined;
  if (!config.maxField || max === undefined || min === undefined || max > min) return null;
  return { says: `The maximum, "${config.maxField}", is ${max} here. It has to be more than the minimum, ${min}.` };
}

/** False while there is nothing to set: nobody asked the data anything yet, or it cannot be shown this way at all. */
export function hasSettings(type: WidgetType, config: Settings, facts: WidgetFacts): boolean {
  const problem = problemOf(type, config, facts);
  // A map of countries that waits for a question can still be one of points.
  if (problem?.asks) return type === "map" && isPinned(facts);
  return type === "chart" ? !problem?.instead || problem.leavesOut !== undefined : whatItLacks(type, facts) === null;
}
