// Which state a widget is in now, told by what it is and by its data, after a person changed it.
//
// It never looks at the panel: the panel is what is checked. A widget none of the states speaks of gets null, and the page says
// so: a list is still to be written for it.
import { factsOf, isAggregated, questionOf, visualQueryOf, type WidgetFacts } from "@/lib/explore-data/widget-data";
import { addsUp } from "@/lib/explore-data/number-format";
import type { QueryResult } from "@/lib/explore-data/types";
import type { Widget } from "@/lib/stores/canvas-store";

/**
 * The settings that come and go, or change their place, with the very numbers or with what was picked before: the currency is in
 * sight until somebody says whose money it is, only a sum has a total, a column is moved where there are two of them, a third range
 * has an end to type. A widget somebody changed has other numbers than the state its list was written for: these are not checked then.
 */
const FOLLOWING = [
  /(Currency|Decimals|Compact|Totals)$/, /^btn(ForDashboard|FromDashboard)-/, /^btnChartStacked-/, /^btnRemoveChartYAxis-/,
  /^dragColumn-/, /^btnToggleColumn-/, /^btnShowAllColumns$/, /^btnResetColumnSettings$/, /^inputGaugeBand-1$/,
];
export const followsData = (controlId: string): boolean => FOLLOWING.some((ids) => ids.test(controlId));

interface Answer { result: QueryResult | null; error: string | null }
interface Chart { type?: string; data?: { labelField?: string; seriesField?: string; datasets?: { field?: string; yAxisID?: string }[] }; goalField?: string; stacked?: unknown }
interface Pivot { rows?: string[]; cols?: string[]; values?: string[]; type?: string }

/** The id of the state, or null. `column`: the one whose settings are open. */
export function stateNow(widget: Widget, answer: Answer | undefined, column: string | null): string | null {
  const settings = widget.displayConfig;
  switch (widget.type) {
    case "text": return settings.textContent ? "text-written" : "text-empty";
    case "divider": return "divider";
    case "iframe": return settings.iframeUrl ? "frame-page" : "frame-empty";
  }
  const source = widget.dataSource;
  if (!source) return widget.type === "slicer" ? "slicer-just-added" : null;
  if (source.mode === "sql" && !source.sql?.trim()) return "any-query-not-written";
  const query = visualQueryOf(source);
  const picked = query?.cubeSelection;
  if (query?.kind === "cube" && !picked?.dimensions.length && !picked?.measures.length) {
    return widget.type === "pivot" ? "pivot-cube-just-added" : "any-cube-without-fields";
  }
  if (answer?.error) return source.mode === "visual" ? "any-no-answer" : "any-wrong-question";
  const facts = factsOf(widget, answer?.result ?? null);
  if (!facts) return widget.type === "detail" && answer?.result?.data.length === 0 ? "detail-no-rows" : null;
  if (column && ["tabulator", "pivot", "detail"].includes(widget.type)) return ofColumn(widget.type, column, facts, settings);
  switch (widget.type) {
    case "html": return ofHtml(String(settings.html ?? ""));
    case "value": return ofValue(facts, settings);
    case "gauge": return ofGauge(facts, settings);
    case "progress": return ofProgress(facts, settings);
    case "trend": return ofTrend(facts, settings);
    case "chart": return ofChart(facts, (settings.dslConfig ?? {}) as Chart);
    case "tabulator": return ofTable(facts);
    case "pivot": return ofPivot(facts, (settings.dslConfig ?? {}) as Pivot, isAggregated(questionOf(widget)));
    case "detail": return ofDetail(facts);
    case "map": return ofMap(facts, settings);
    case "sankey": return ofSankey(facts, settings);
    default: return ofSlicer(facts, settings);
  }
}

type Settings = Widget["displayConfig"];

const isBelowZero = (facts: WidgetFacts, field: string | undefined) => field !== undefined && facts.rows.some((r) => Number(r[field]) < 0);
const isDate = (facts: WidgetFacts, name: string | undefined) => facts.shape.dims.some((d) => d.name === name && d.kind === "temporal");
const isOneNumber = (facts: WidgetFacts) => facts.numbers.length === 1 && facts.dims.length === 0;

function ofValue(facts: WidgetFacts, settings: Settings): string | null {
  if ((facts.rowCount ?? 0) > 1) return "value-many-rows";
  if (facts.numbers.length > 1) return "value-one-row-several-numbers";
  if (facts.numbers.length === 0) return facts.dims.length !== 1 ? null : isDate(facts, facts.dims[0].columnName) ? "value-one-date" : "value-one-text";
  if (!isOneNumber(facts)) return null;
  return facts.rowCount === 0 ? "value-nothing-returned" : settings.currency ? "value-currency-of-its-own" : "value-one-number";
}

function ofGauge(facts: WidgetFacts, settings: Settings): string | null {
  if ((facts.rowCount ?? 0) > 1) return null;
  const ranges = Array.isArray(settings.bands) ? settings.bands.length : 0;
  if (settings.maxField) return ranges === 0 ? "gauge-maximum-from-a-column" : null;
  if (!isOneNumber(facts)) return null;
  return ranges === 0 ? "gauge-one-number" : "gauge-colored-ranges";
}

function ofProgress(facts: WidgetFacts, settings: Settings): string | null {
  if ((facts.rowCount ?? 0) > 1) return null;
  if (settings.goalField) return "progress-goal-from-a-column";
  if (!isOneNumber(facts)) return null;
  const isShare = settings.format === "percent";
  return settings.goal ? (isShare ? "progress-percentage-with-a-goal" : "progress-toward-a-goal") : isShare ? "progress-percentage" : "progress-no-goal-yet";
}

function ofTrend(facts: WidgetFacts, settings: Settings): string | null {
  const dates = facts.dims.filter((d) => isDate(facts, d.columnName));
  if (dates.length === 0) return "trend-no-date";
  if (facts.dims.length > 1 || facts.numbers.length !== 1) return null;
  return facts.rowCount === 1 ? "trend-one-date" : settings.format === "percent" ? "trend-percentage" : "trend-over-months";
}

/** A chart of more names than this is asked how many it shows. */
const MANY_NAMES = 20;
const MANY_SLICES = 7;

function ofChart(facts: WidgetFacts, chart: Chart): string | null {
  const { labelField, seriesField, datasets = [] } = chart.data ?? {};
  const fields = datasets.map((d) => d.field);
  const names = facts.dims.length, numbers = facts.numbers.length;
  const count = facts.cardinality[labelField ?? ""] ?? 0;
  const isOfRows = facts.isAggregated === false;
  if (chart.type === "scatter") return isOfRows && numbers > 1 ? "scatter-rows-of-a-table" : null;
  if (chart.type === "bubble") return names === 1 && numbers === 3 ? "bubble-three-numbers" : null;
  if (chart.type === "boxplot") return isOfRows && numbers > 1 ? "box-plot-rows-of-a-table" : null;
  if (isOfRows) return null;
  const isOverTime = isDate(facts, labelField);
  if (names === 1 && numbers === 1) {
    if (chart.type === "waterfall" || chart.type === "funnel") return count > MANY_NAMES ? null : `${chart.type}-steps`;
    if (chart.type === "pie" || chart.type === "doughnut") {
      return isOverTime ? null : isBelowZero(facts, fields[0]) ? "pie-below-zero" : count > MANY_SLICES ? "donut-many-names" : "pie-few-slices";
    }
    if (isOverTime) return "line-over-months";
    return count > MANY_NAMES ? "bar-many-categories" : isBelowZero(facts, fields[0]) ? "bar-below-zero" : chart.type === "row" ? "row-long-names" : "bar-one-category-one-number";
  }
  if (names === 1 && numbers === 2 && !isOverTime && count <= MANY_NAMES) {
    if (chart.goalField) return chart.type === "bar" ? "bar-goal-from-the-data" : null;
    const isOnTwoAxes = datasets.some((d) => d.yAxisID === "y1");
    if (fields.length === 2 && chart.type === (isOnTwoAxes ? "combo" : "bar")) return isOnTwoAxes ? "combo-two-sizes" : "bar-one-category-two-numbers";
  }
  if (names === 2 && numbers === 1 && seriesField && chart.stacked !== "percent" && (chart.type === "bar" || chart.type === "area")) {
    return isOverTime ? "area-over-months" : count <= MANY_NAMES ? "bar-two-categories" : null;
  }
  return null;
}

/** With more columns than this a person looks for one by its name. */
const MANY_COLUMNS = 20;

function ofTable(facts: WidgetFacts): string | null {
  const { rowCount, columns } = facts;
  if (columns.length === 1) return null;
  if (rowCount === 0) return "table-no-rows";
  if (rowCount === 1) return facts.isOwnQuery ? "table-one-row" : null;
  if (facts.isOwnQuery && columns.length > MANY_COLUMNS) return "table-very-many-columns";
  if (facts.isAggregated !== false) return (rowCount ?? 0) > 10 ? "table-grouped-rows" : "table-totals";
  return (rowCount ?? 0) >= 500 ? "table-very-many-rows" : "table-raw-rows";
}

function ofDetail({ rowCount, columns }: WidgetFacts): string | null {
  if (rowCount === 0 || columns.length === 1 || columns.length > MANY_COLUMNS) return null;
  return rowCount === 1 ? "detail-one-record" : "detail-many-rows";
}

function ofPivot(facts: WidgetFacts, pivot: Pivot, isSummarized: boolean | undefined): string | null {
  const { rows = [], cols = [], values = [] } = pivot;
  if (facts.isAggregated === false) return "pivot-raw-rows";
  if (rows.length + cols.length + values.length === 0) return "pivot-nothing-in-it";
  if (facts.rowCount === 0) return "pivot-no-rows";
  if (rows.length === 0 || values.length === 0) return null;
  if (facts.isOwnQuery && isSummarized === false) return cols.length > 0 ? "pivot-sql-rows" : null;
  if (facts.numbers.some((n) => !values.includes(n.columnName))) return null;
  const isLeftOut = facts.dims.some((d) => !rows.includes(d.columnName) && !cols.includes(d.columnName));
  if (isLeftOut) return cols.length > 0 || rows.length > 1 ? null : values.every(addsUp) ? "pivot-field-left-out" : "pivot-average-of-averages";
  if (cols.length === 0) return rows.length === 1 ? "pivot-one-name" : null;
  if (rows.length > 1) return "pivot-two-names-down";
  return pivot.type === "heatmap" ? "pivot-heat-map" : isDate(facts, rows[0]) ? "pivot-dates" : "pivot-two-names";
}

function ofMap(facts: WidgetFacts, settings: Settings): string | null {
  if (settings.mapType === "grid") return "map-heat";
  if (settings.mapType === "pin") return settings.field ? "map-points" : "map-points-and-countries";
  if (facts.isAggregated === false) return "map-rows-not-summarized";
  if (facts.dims.length !== 1 || facts.numbers.length !== 1) return null;
  return settings.region === "us_states" ? "map-us-states" : isBelowZero(facts, settings.field as string) ? "map-below-zero" : "map-countries";
}

function ofSankey(facts: WidgetFacts, settings: Settings): string | null {
  if (facts.dims.length !== 2 || facts.numbers.length !== 1) return null;
  if (!addsUp(facts.numbers[0].columnName)) return "sankey-of-averages";
  return isBelowZero(facts, settings.field as string) ? "sankey-below-zero" : "sankey-two-names";
}

/** Whether there is a mistake in it only the server knows. The panel is the same. */
const ofHtml = (html: string): string => (!html.trim() ? "html-not-written" : /<script\b/i.test(html) ? "html-drawn-by-a-script" : "html-list-of-rows");

function ofSlicer(facts: WidgetFacts, settings: Settings): string | null {
  const { field, defaultValue } = (settings.dslConfig ?? {}) as { field?: string; defaultValue?: unknown[] };
  if (facts.isOwnQuery) return "slicer-own-sql";
  if (isDate(facts, field)) return "slicer-dates";
  if (facts.numbers.some((c) => c.columnName === field)) return "slicer-numbers";
  if (facts.shape.dims.some((d) => d.name === field && d.kind === "boolean")) return "slicer-yes-or-no";
  return defaultValue?.length ? "slicer-starts-with-a-value" : facts.rows.length > 20 ? "slicer-many-values" : "slicer-few-values";
}

/** The settings of one column. */
function ofColumn(type: Widget["type"], column: string, facts: WidgetFacts, settings: Settings): string | null {
  const isNumber = facts.numbers.some((c) => c.columnName === column);
  if (!isNumber && facts.rows.some((r) => typeof r[column] === "number")) return null; // a year, an id
  if (type === "pivot") return isNumber ? "pivot-value-settings" : isDate(facts, column) ? "pivot-name-settings" : null;
  if (type === "detail") return isNumber ? "detail-column-number" : null;
  if (!isNumber) return isDate(facts, column) ? "table-column-date" : "table-column-text";
  const highlight = (settings.columnSettings as Record<string, { highlight?: { kind: string } }> | undefined)?.[column]?.highlight;
  if (!highlight) return "table-column-number";
  return highlight.kind === "above" || highlight.kind === "below" ? "table-column-highlight" : null;
}
