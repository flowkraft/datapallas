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
import type { WidgetDisplayConfig, WidgetType } from "@/lib/stores/canvas-store";
import type { ColumnSchema } from "./types";
import type { WidgetFacts } from "./widget-data";
import {
  autoPivotLayout, bestChart, datesOf, endsOf, isCountry, isIdColumn, isLatitude, isLongitude, isState, misfitOf, needsQuestion,
  pickDefaultAxes, SANKEY_MAX_TARGET_CARDINALITY, whatItLacks, type Misfit,
} from "./smart-defaults";
import { cellFormatOf, formatOfCells, type CellFormat } from "./cell-format";
import { titleOfColumn, type ColumnSettingsMap } from "./column-settings";
import { gaugeEnds, type GaugeBand } from "./gauge-scale";
import { currencyOfName, DEFAULT_CURRENCY, formatOfColumn, kindOfName, namesBadNews, namesGoal, namesLimit, numberIn } from "./number-format";

type Settings = WidgetDisplayConfig;
type Dsl = Record<string, unknown>;
interface ChartData { labelField?: string; seriesField?: string; datasets?: ChartSeries[]; [key: string]: unknown }
interface ChartSeries { field: string; label?: string; [key: string]: unknown }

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
const isRefused = (config: Settings, part: string) => config[MARK + part] === false && isEmpty(valueOf(config, part));

const dslOf = (config: Settings): Dsl => (config.dslConfig as Dsl | undefined) ?? {};
const chartDataOf = (dsl: Dsl): ChartData => (dsl.data as ChartData | undefined) ?? {};
const seriesOf = (dsl: Dsl): ChartSeries[] =>
  (chartDataOf(dsl).datasets ?? []).filter((d) => typeof d?.field === "string" && d.field !== "");
const bubbleSizeOf = (dsl: Dsl) => dsl.bubbleSizeField ?? (dsl.options as Dsl | undefined)?.bubbleSizeField;

/** The settings of a chart, a table and a pivot that are picked from the data live inside their `dslConfig`, under these names. */
const DSL_PARTS: Record<string, (dsl: Dsl) => unknown> = {
  chartType: (dsl) => dsl.type,
  chartX: (dsl) => chartDataOf(dsl).labelField,
  chartSeries: (dsl) => chartDataOf(dsl).seriesField,
  chartY: (dsl) => (seriesOf(dsl).length > 0 ? seriesOf(dsl).map((d) => d.field) : undefined),
  dslFormat: (dsl) => dsl.format,
  dslCurrency: (dsl) => dsl.currency,
  bubbleSize: bubbleSizeOf,
  pivotLayout: (dsl) => (isPivotDsl(dsl) ? [dsl.rows ?? [], dsl.cols ?? [], dsl.values ?? []] : undefined),
  pivotAggregation: (dsl) => dsl.aggregation,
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
    this.names = new Set(facts.columns.map((c) => c.columnName));
    this.before = before ? new Set(before.map((c) => c.columnName)) : null;
  }

  has(name: unknown): boolean {
    return typeof name === "string" && this.names.has(name);
  }

  /** The column that takes the place of one that is gone: the one that is new, or, where nothing else is left to show, the
   *  only one there is. */
  successor(free: string[], nothingElse = true): string | undefined {
    const fresh = this.before ? free.filter((n) => !this.before!.has(n)) : [];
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

/** `currency`: the one the canvas is in (`currencyInUse`), for money that names none. */
type Settle = (config: Settings, facts: WidgetFacts, picker: ColumnPicker, currency?: string) => void;

function settleNumber(
  config: Settings, facts: WidgetFacts, picker: ColumnPicker, { columns = facts.numbers, ...how }: { suggested?: string; columns?: ColumnSchema[] } = {},
): void {
  const { value, fromData } = picker.pick(personsOwn(config, "field"), namesOf(columns), how);
  write(config, "field", value, fromData);
}

const NUMBER_FORMATS = ["number", "currency", "percent", "percent100", "raw"];

/** What is said of the numbers of a column elsewhere: the format a cube gives its measure, the one set in a table. */
function saidOf(config: Settings, field: string | undefined): CellFormat {
  const { format, currency, decimals, compact } = (config.columnSettings as ColumnSettingsMap | undefined)?.[field ?? ""] ?? {};
  return { currency, decimals, compact, ...(format && NUMBER_FORMATS.includes(format) ? { format } : {}) };
}

/**
 * How the one number of a widget is written: what the person set, else what is said of its column, else what the column's name
 * and values say. Nobody needs the cents of a large number that stands alone: from 1,000 on it is written without decimals.
 */
function settleFormat(config: Settings, facts: WidgetFacts, currency: string | undefined): void {
  const field = config.field as string | undefined;
  if (field === undefined) return;
  const values = facts.rows.map((r) => r[field]);
  const isNumber = facts.numbers.some((c) => c.columnName === field);
  const said = saidOf(config, field);
  // The answer of a query can be one text or one date.
  const named: CellFormat = isNumber ? formatOfColumn(field, values) : { format: formatOfCells(field, values).format === "date" ? "date" : "raw" };

  const settleOne = (part: string, suggested: unknown) => {
    const own = personsOwn(config, part);
    write(config, part, own ?? suggested, own === undefined);
  };
  settleOne("format", said.format ?? named.format);
  const isMoney = config.format === "currency";
  settleOne("currency", isMoney
    ? said.currency ?? named.currency ?? currencyOfName(field) ?? currency ?? config.currency ?? DEFAULT_CURRENCY : undefined);
  settleOne("compact", said.compact);

  const numbers = values.map(numberIn).filter((n): n is number => n !== null);
  const isLong = !config.compact && (isMoney || (config.format === "number" && numbers.some((n) => !Number.isInteger(n))));
  // Once without decimals it stays so for the smaller numbers a filter leaves.
  const isLarge = config.decimals === 0 || numbers.some((n) => Math.abs(n) >= 1000);
  settleOne("decimals", said.decimals ?? (isLong && isLarge ? 0 : undefined));
}

const settleValue: Settle = (config, facts, picker, currency) => {
  settleNumber(config, facts, picker, { suggested: facts.numbers[0]?.columnName ?? facts.columns[0].columnName });
  settleFormat(config, facts, currency);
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

/** Is more of it worse? What a person says, else what the name of the column does: a cost, late orders, an error rate. */
function settleDirection(config: Settings): void {
  const isBad = namesBadNews(String(config.field ?? ""));
  const own = personsOwn(config, "higherIsWorse");
  if (own === undefined || own === isBad) write(config, "higherIsWorse", isBad || undefined, true);
}

const settleGauge: Settle = (config, facts, picker, currency) => {
  const before = config.field;
  settleNumber(config, facts, picker, { columns: actualFirst(facts) });
  settleFormat(config, facts, currency);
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
};

/** The ranges with their colors, and without where they end. */
const evenBands = (bands: GaugeBand[]): GaugeBand[] => bands.map(({ to: _to, ...rest }) => rest);

const settleProgress: Settle = (config, facts, picker, currency) => {
  settleNumber(config, facts, picker, { columns: actualFirst(facts) });
  settleFormat(config, facts, currency);
  settleLimit(config, facts, picker, "goal", namesGoal);
  // All of a share is 100%. For any other number the goal is the person's to say.
  const all = config.goalField !== undefined ? undefined : config.format === "percent" ? 1 : config.format === "percent100" ? 100 : undefined;
  if (config.goalField !== undefined || personsOwn(config, "goal") === undefined) write(config, "goal", all, true);
};

const settleTrend: Settle = (config, facts, picker, currency) => {
  const date = picker.pick(personsOwn(config, "dateField"), datesOf(facts));
  write(config, "dateField", date.value, date.fromData);
  // A year is a number too, and not the one to follow.
  settleNumber(config, facts, picker, { columns: facts.numbers.filter((c) => c.columnName !== config.dateField) });
  settleFormat(config, facts, currency);
  settleDirection(config);
};

const settleSankey: Settle = (config, facts, picker) => {
  const ends = endsOf(facts);
  // A column with too many values cannot be the right side.
  const few = ends.filter((c) => (facts.cardinality[c.columnName] ?? 0) <= SANKEY_MAX_TARGET_CARDINALITY);
  const ownTarget = personsOwn(config, "targetField");
  const source = picker.pick(personsOwn(config, "sourceField"), namesOf(ends), { taken: [ownTarget] });
  write(config, "sourceField", source.value, source.fromData);
  const target = picker.pick(ownTarget, namesOf(few), { taken: [source.value] });
  write(config, "targetField", target.value, target.fromData);
  settleNumber(config, facts, picker);
};

const settleMap: Settle = (config, facts, picker) => {
  const own = (part: string) => {
    const value = personsOwn(config, part);
    return value === "auto" ? undefined : value; // "Auto" gives the choice back to the data
  };
  const [state, country, lat, lon] = [isState, isCountry, isLatitude, isLongitude].map((is) => facts.columns.find(is)?.columnName);
  const isPair = lat !== undefined && lon !== undefined;
  // A latitude and a longitude say more than the country they are in.
  const type = own("mapType") ?? (isPair ? "pin" : state ?? country ? "region" : undefined);
  write(config, "mapType", type, own("mapType") === undefined);

  const isRegion = type === "region";
  const place = isRegion
    ? picker.pick(own("regionField"), namesOf(facts.dims), { suggested: state ?? country ?? facts.dims[0]?.columnName })
    : { value: own("regionField") as string | undefined, fromData: false };
  write(config, "regionField", place.value, place.fromData);
  const placeColumn = facts.columns.find((c) => c.columnName === place.value);
  const region = placeColumn && isRegion
    ? (isState(placeColumn) ? "us_states" : isCountry(placeColumn) ? "world_countries" : undefined)
    : undefined;
  write(config, "region", own("region") ?? region, own("region") === undefined);

  for (const [part, suggested, is] of [["latitudeField", lat, isLatitude], ["longitudeField", lon, isLongitude]] as const) {
    const { value, fromData } = isRegion
      ? { value: own(part) as string | undefined, fromData: false }
      : picker.pick(own(part), namesOf(facts.columns.filter(is)), { suggested });
    write(config, part, value, fromData);
  }
  settleNumber(config, facts, picker);
};

/** The columns of money that names no currency: what a table or a record is asked its currency for. */
export function openMoney(config: Settings, facts: WidgetFacts): string[] {
  const said = (config.columnSettings as ColumnSettingsMap | undefined) ?? {};
  return namesOf(facts.columns).filter((name) => {
    const how = cellFormatOf(name, facts.rows.map((r) => r[name]), said[name]);
    return how.format === "currency" && !how.currency;
  });
}

const settleDetail: Settle = (config, facts, _picker, currency) => {
  if (!Array.isArray(personsOwn(config, "hiddenColumns"))) {
    const ids = namesOf(facts.columns).filter((n) => isIdColumn(n));
    write(config, "hiddenColumns", ids.length > 0 ? ids : undefined, true);
  }
  if (personsOwn(config, "currency") === undefined) {
    write(config, "currency", openMoney(config, facts).length > 0 ? currency ?? config.currency : undefined, true);
  }
};

/** Writes a setting of the DSL the data suggests, unless a person set it. */
function suggest(config: Settings, dsl: Dsl, part: "dslFormat" | "dslCurrency", key: "format" | "currency", suggested: unknown): void {
  if (personsOwn(config, part) !== undefined) return;
  if (suggested === undefined) delete dsl[key];
  else dsl[key] = suggested;
  mark(config, part, suggested !== undefined);
}

const settleTable: Settle = (config, facts, _picker, currency) => {
  const dsl: Dsl = isTableDsl(dslOf(config)) ? { ...dslOf(config) } : { options: { layout: "fitColumns", autoColumns: true } };
  suggest(config, dsl, "dslCurrency", "currency", openMoney(config, facts).length > 0 ? currency ?? dsl.currency : undefined);
  config.dslConfig = dsl;
};

const settleChart: Settle = (config, facts, picker, currency) => {
  // What another type left in `dslConfig` says nothing about a chart.
  if (!isChartDsl(dslOf(config))) delete config.dslConfig;
  const dsl: Dsl = { ...dslOf(config) };
  const dims = namesOf(facts.dims);
  const numbers = namesOf(facts.numbers);

  const ownType = personsOwn(config, "chartType") as string | undefined;
  const type = ownType ?? bestChart(facts);
  dsl.type = type;
  mark(config, "chartType", ownType === undefined);

  // Points stand at two numbers; every other chart names its bars, slices or moments along X.
  const isPoints = type === "scatter" || type === "bubble";
  const axes = pickDefaultAxes(facts.dims, facts.numbers, type);
  const others = namesOf(facts.columns).filter((n) => !dims.includes(n) && !numbers.includes(n));
  const xFits = isPoints ? numbers : dims.length > 0 ? dims : others.length > 0 ? others : numbers.slice(0, numbers.length > 1 ? 1 : 0);
  const ownX = personsOwn(config, "chartX") as string | undefined;
  const ownXFits = ownX !== undefined && !(isPoints && picker.has(ownX) && !numbers.includes(ownX));
  const ownNumbers = personsOwn(config, "chartY") !== undefined ? seriesOf(dsl) : [];
  const x = picker.pick(ownXFits ? ownX : undefined, xFits,
    isPoints ? { taken: ownNumbers.map((d) => d.field) } : { suggested: axes.xFields[0] ?? xFits[0] });

  // The numbers the person chose, each one with its name, its color and its axis. A line written in code without a column
  // has its numbers in it: such lines are the author's whole business.
  const known = seriesOf(dsl);
  const isCoded = (chartDataOf(dsl).datasets?.length ?? 0) > known.length;
  const ownY = ownNumbers;
  const kept = ownY.filter((d) => picker.has(d.field));
  const lost = ownY.filter((d) => !picker.has(d.field));
  const next = lost.length === 1
    ? picker.successor(numbers.filter((n) => n !== x.value && !kept.some((d) => d.field === n)), kept.length === 0)
    : undefined;
  let y = ownY;
  if (next !== undefined) {
    y = ownY.map((d) => (d === lost[0] ? { ...d, field: next, ...(d.label === d.field ? { label: next } : {}) } : d));
  } else if (kept.length > 0) {
    y = kept;
  }

  // Data that names every row by two columns needs both: the second one gives the colors. Without it each bar is drawn twice.
  // Where X alone names every row (a product's number beside its name) there is nothing to split.
  const ownSeries = personsOwn(config, "chartSeries");
  const isNamedByX = x.value !== undefined && facts.rowCount !== undefined && facts.rowCount > 1 && facts.cardinality[x.value] === facts.rowCount;
  const canSplit = !isPoints && y.length <= 1 && !isNamedByX;
  const split = dims.filter((n) => n !== x.value);
  const series = picker.has(ownSeries) ? { value: ownSeries as string, fromData: false }
    : canSplit ? { value: axes.xFields.find((n) => n !== x.value) ?? split[0], fromData: true }
      : { value: undefined, fromData: true };

  if (ownY.length === 0) {
    const free = numbers.filter((n) => n !== x.value);
    y = (series.value !== undefined || isPoints ? free.slice(0, 1) : free)
      .map((field) => known.find((d) => d.field === field) ?? { field, label: field });
  }

  const data: ChartData = { ...chartDataOf(dsl) };
  const put = (key: string, value: unknown) => { if (value === undefined) delete data[key]; else data[key] = value; };
  put("labelField", x.value);
  put("seriesField", series.value);
  if (!isCoded) put("datasets", y.length > 0 ? y : undefined);
  if (Object.keys(data).length > 0) dsl.data = data;
  else delete dsl.data;
  mark(config, "chartX", x.fromData && x.value !== undefined);
  mark(config, "chartSeries", series.fromData && series.value !== undefined);
  mark(config, "chartY", !isCoded && (ownY.length === 0 || next !== undefined && ownY.length === 1) && y.length > 0);

  const ownSize = personsOwn(config, "bubbleSize");
  if (ownSize === undefined || (type === "bubble" && !picker.has(ownSize))) {
    const size = type === "bubble" ? numbers.find((n) => n !== x.value && !y.some((d) => d.field === n)) : undefined;
    if (size === undefined) delete dsl.bubbleSizeField;
    else dsl.bubbleSizeField = size;
    mark(config, "bubbleSize", size !== undefined);
  }

  // Without a format every line is written as its own column says. What is said of the columns elsewhere holds where all agree.
  const said = y.map((d) => saidOf(config, d.field));
  const agreed = <K extends keyof CellFormat>(key: K) => (said.every((s) => s[key] === said[0][key]) ? said[0]?.[key] : undefined);
  suggest(config, dsl, "dslFormat", "format", agreed("format"));
  const isMoney = dsl.format ? dsl.format === "currency" : y.some((d) => kindOfName(d.field) === "currency");
  const isNamed = y.some((d) => currencyOfName(d.field) !== undefined);
  suggest(config, dsl, "dslCurrency", "currency", isMoney && !isNamed ? agreed("currency") ?? currency ?? dsl.currency : undefined);
  config.dslConfig = dsl;
};

const settlePivot: Settle = (config, facts, picker) => {
  if (!isPivotDsl(dslOf(config))) delete config.dslConfig;
  const dsl: Dsl = { ...dslOf(config) };
  const own = personsOwn(config, "pivotLayout") as string[][] | undefined;
  const lists = own ?? [];
  const lost = lists.flat().filter((n) => !picker.has(n));
  let [rows, cols, values] = lists.map((list) => list.filter((n) => picker.has(n)));

  if (own && lost.length === 1) {
    // A sum that became an average keeps its place in the pivot.
    const isValue = lists[2].includes(lost[0]);
    const fits = namesOf(isValue ? facts.numbers : facts.dims).filter((n) => !lists.flat().includes(n));
    const next = picker.successor(fits, isValue && values.length === 0);
    if (next !== undefined) [rows, cols, values] = lists.map((list) => list.map((n) => (n === lost[0] ? next : n)));
  }
  // Emptied by hand it stays empty, and the widget offers to lay it out. Emptied by the data it is laid out again.
  const fromData = !own || (lost.length > 0 && rows.length + cols.length + values.length === 0);
  if (fromData) {
    const columns = facts.columns.filter((c) => facts.dims.includes(c) || facts.numbers.includes(c));
    ({ rows, cols, values } = autoPivotLayout({ tableName: "", tableType: "TABLE", columns, primaryKeyColumns: [] }, facts.cardinality));
  }
  Object.assign(dsl, { rows, cols, values });
  mark(config, "pivotLayout", fromData);
  // Without a column of numbers there is nothing to add up: the rows are counted.
  if (values.length === 0 || personsOwn(config, "pivotAggregation") === undefined) {
    dsl.aggregation = values.length > 0 ? "sum" : "count";
    mark(config, "pivotAggregation", true);
  }
  if (isEmpty(dsl.type)) dsl.type = "table";
  config.dslConfig = dsl;
};

const SETTLE: Partial<Record<WidgetType, Settle>> = {
  value: settleValue, gauge: settleGauge, progress: settleProgress, trend: settleTrend, sankey: settleSankey, map: settleMap,
  detail: settleDetail, tabulator: settleTable, chart: settleChart, pivot: settlePivot,
};

/**
 * The settings in force of a widget of this type, for this data. `before`: the columns the widget had until now, to tell a
 * new column from one that was there; `currency`: the one the canvas is in (`currencyInUse`). Without data nothing can be said,
 * and the settings stay as they are.
 */
export function settle(
  type: WidgetType, config: Settings, facts: WidgetFacts | null, before: ColumnSchema[] | null = null, currency?: string,
): Settings {
  const run = SETTLE[type];
  if (!run || !facts) return config;
  const next: Settings = { ...config };
  run(next, facts, new ColumnPicker(facts, before), currency);
  return same(sorted(next), sorted(config)) ? config : next;
}
const sorted = (config: Settings) => Object.entries(config).sort(([a], [b]) => (a < b ? -1 : 1));

/**
 * The currency a canvas is in: the one a person chose, or a cube says, wherever one is named. The money of every other widget
 * is in it too, so nobody has to choose it twice. With two currencies on a canvas there is no such one.
 */
export function currencyInUse(widgets: { displayConfig: Settings }[]): string | undefined {
  const named = new Set<unknown>();
  for (const { displayConfig } of widgets) {
    named.add(personsOwn(displayConfig, "currency")).add(personsOwn(displayConfig, "dslCurrency"));
    for (const { currency } of Object.values((displayConfig.columnSettings as ColumnSettingsMap | undefined) ?? {})) named.add(currency);
  }
  named.delete(undefined);
  return named.size === 1 ? (Array.from(named)[0] as string) : undefined;
}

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
    forget(picked(["currency", "decimals"]));
    if (Array.isArray(next.bands) && same(before.bands, after.bands)) next.bands = evenBands(next.bands as GaugeBand[]);
    if (kindOfName(String(before.field ?? "")) !== kindOfName(String(after.field ?? ""))) forget(["format", "decimals", "compact", "prefix", "suffix"]);
  }
  if (before.format !== after.format || before.compact !== after.compact) forget(picked(["decimals"]));
  if (before.format !== after.format) forget(picked(["min", "max", "goal"]));
  for (const key of Object.keys(after)) {
    if (!key.startsWith(MARK)) continue;
    const part = key.slice(MARK.length);
    if (after[key] === true && !same(valueOf(before, part), valueOf(after, part))) delete next[key];
  }
  return next;
}

/** Gives a setting back to the data: it is picked again. */
export function pickedAgain(config: Settings, part: string): Settings {
  return { ...config, [MARK + part]: true };
}

/** Takes a setting away for good: the data does not pick it again. */
export function withNone(config: Settings, part: string): Settings {
  return { ...config, [part]: undefined, [MARK + part]: false };
}

/** The settings each type has for itself. */
const CHART_PARTS = ["chartType", "chartX", "chartSeries", "chartY", "bubbleSize", "dslFormat", "dslCurrency"];
const NUMBER = ["format", "currency", "decimals", "compact"];
/** How a tile writes its one number. */
const TILE_NUMBER = [...NUMBER, "prefix", "suffix"];
const OWN: Partial<Record<WidgetType, string[]>> = {
  value: ["field", ...TILE_NUMBER],
  gauge: ["field", ...TILE_NUMBER, "min", "max", "maxField", "bands", "higherIsWorse"],
  progress: ["field", ...TILE_NUMBER, "goal", "goalField", "color"],
  trend: ["dateField", "field", ...TILE_NUMBER, "higherIsWorse"],
  sankey: ["sourceField", "targetField", "field", "sankeyPalette"],
  map: ["mapType", "region", "regionField", "latitudeField", "longitudeField", "field", "clicksFilter"],
  detail: ["hiddenColumns", "columnTitles", "columnFormats", "interactive", "rowIndex", "columnSettings", "currency"],
  tabulator: ["dslConfig", "columnSettings", "dslCurrency"],
  chart: ["dslConfig", "chartShowAll", ...CHART_PARTS],
  pivot: ["dslConfig", "pivotLayout", "pivotAggregation"],
  slicer: ["dslConfig"],
};
const SOMEBODYS = new Set(Object.values(OWN).flat());
/** The settings that mean the same in every type that has them: a choice made in one is kept in the next. */
const SHARED = ["field", ...TILE_NUMBER, "higherIsWorse", "columnSettings"];

const partOf = (key: string) => (key.startsWith(MARK) ? key.slice(MARK.length) : key);

/** The types that are one number and its name: the title is part of the drawing, and a subtitle stands under it. */
export function isTile(type: WidgetType): boolean {
  return type === "value" || type === "gauge" || type === "progress" || type === "trend";
}

/** What a tile without a title is called: its column. */
export function tileName(config: Settings): string {
  return typeof config.field === "string" && config.field ? titleOfColumn(config.field, config.columnSettings as ColumnSettingsMap | undefined) : "";
}

/** What stands on a tile: its title, else its column. */
export function tileTitle(config: Settings): string {
  return (typeof config.widgetTitle === "string" && config.widgetTitle.trim()) || tileName(config);
}

/** True for the types that draw rows, false for a slicer, a text, a divider or an embedded page. */
export function drawsData(type: WidgetType): boolean {
  return SETTLE[type] !== undefined;
}

/** True when a person changed something the type draws with, and not only a title around it. */
export function changesOwnSettings(type: WidgetType, before: Settings, after: Settings): boolean {
  return (OWN[type] ?? []).some((part) => part !== "columnSettings" && !same(valueOf(before, part), valueOf(after, part)));
}

/** The settings to hand to the web component that draws the widget: without the canvas' own notes. */
export function drawnWith(config: Settings | undefined): Settings {
  return Object.fromEntries(Object.entries(config ?? {}).filter(([key]) => !key.startsWith("_") && key !== "userPicked"));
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
 * type before, and the person's choices both types know. Nothing else of the type it was.
 */
export function settingsForType(to: WidgetType, config: Settings, remembered: Settings = {}): Settings {
  const next: Settings = Object.fromEntries(Object.entries(config).filter(([key]) => !SOMEBODYS.has(partOf(key))));
  Object.assign(next, remembered);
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
    "hiddenColumns", "columnTitles", "columnFormats", "columnSettings", "format", "decimals", "compact", "prefix", "suffix"]) write(next, part, undefined, false);
  for (const part of ["currency"]) if (isPickedFromData(next, part)) write(next, part, undefined, false);
  for (const part of ["region", "mapType"]) if (isPickedFromData(next, part)) write(next, part, undefined, false);
  for (const part of Object.keys(DSL_PARTS)) if (part !== "chartType") mark(next, part, false);
  const dsl = dslOf(config);
  if (isPivotDsl(dsl)) {
    const { rows: _r, cols: _c, values: _v, exclude: _e, ...rest } = dsl;
    next.dslConfig = isPickedFromData(config, "pivotAggregation") ? without(rest, "aggregation") : rest;
  } else if (isChartDsl(dsl)) {
    const { data: _d, bubbleSizeField: _b, format: _f, decimals: _n, compact: _s, ...rest } = dsl;
    next.dslConfig = isPickedFromData(config, "dslCurrency") ? without(rest, "currency") : rest;
  } else if (isTableDsl(dsl)) {
    delete next.dslConfig;
  } else if (typeof dsl.field === "string") {
    next.dslConfig = without(dsl, "field"); // a slicer
  }
  return next;
}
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
  sankey: [["sourceField", "a column to start from"], ["targetField", "a column to go to"], ["field", "a number"]],
  chart: [["chartX", "a column for the X axis"], ["chartY", "a number"]],
  slicer: [["slicerField", "a column to pick from"]],
};

/** The columns a person picked that the data does not have (any more). */
export function columnsNotInData(type: WidgetType, config: Settings, columns: ColumnSchema[] | null): string[] {
  if (!columns?.length) return [];
  const names = new Set(namesOf(columns));
  const parts = [...(NEEDS[type] ?? []).map(([part]) => part), ...(type === "map" ? ["regionField", "latitudeField", "longitudeField", "field"] : [])];
  const picked = parts.flatMap((part) => valueOf(config, part) ?? []) as string[];
  return Array.from(new Set(picked.filter((n) => !names.has(n))));
}

/** Why a widget draws nothing, in words for the person who builds it. */
export interface Problem {
  says: string;
  /** What shows this data instead, when it is the data that does not fit and no setting would help. */
  instead?: Misfit["instead"];
  /** True while the widget lists the rows of a table and is to show an answer: it offers to ask a first question. */
  asks?: true;
}

/** What keeps the widget from being drawn as it is set, or null when nothing does. */
export function problemOf(type: WidgetType, config: Settings, facts: WidgetFacts | null): Problem | null {
  if (!facts) return null;
  // The numbers of a chart written in code are its author's business.
  const datasets = chartDataOf(dslOf(config)).datasets ?? [];
  if (type === "chart" && datasets.length > 0 && seriesOf(dslOf(config)).length === 0) return null;
  const misfit = misfitOf(type, config, facts);
  if (misfit) return misfit;
  if (needsQuestion(type, config, facts)) return { says: "The rows of the table are not summarized yet.", asks: true };
  const gone = columnsNotInData(type, config, facts.columns);
  if (gone.length > 0) {
    const list = gone.map((n) => `"${n}"`).join(" and ");
    return { says: `${list} ${gone.length === 1 ? "is" : "are"} not in the data any more. Pick another column in the panel on the right.` };
  }
  const missing = (NEEDS[type] ?? []).filter(([part]) => isEmpty(valueOf(config, part))).map(([, name]) => name);
  if (missing.length > 0) return { says: `Pick ${missing.join(" and ")} in the panel on the right.` };
  if (type === "gauge") return gaugeProblem(config, facts);
  return type === "progress" ? goalProblem(config, facts) : null;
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
  if (problem?.asks) return false;
  return type === "chart" ? !problem?.instead : whatItLacks(type, facts) === null;
}
