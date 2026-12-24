/**
 * How a chart writes its numbers: on its value axes, in its tooltips and in its labels, with the four settings every
 * widget has for them (`number-format.ts`) at the top of its configuration: `format`, `currency`, `decimals`, `compact`.
 *
 * A chart that names no `format` writes each series the way its column's name says, as a table writes a column of that
 * name: `Amount: $800,997.01`, `Late %: 12.38%`. An axis is written so when all its series say the same: orders on the
 * left and revenue on the right (`yAxisID`) gives dollars on the right only.
 *
 * An axis of shares starts at 0 unless the configuration says where it starts: left to itself, a rate between 40.90% and
 * 41.04% is drawn as a steep fall. A tick or tooltip callback of the configuration stays its own.
 *
 * Pure, so `npm test` asks it directly - see chart-number-format.test.ts.
 */
import { formatOfColumn, numberIn, writeNumber, writeTick, type NumberFormat } from './number-format.ts';
import { numberFormatOf, setNumberFormat } from './number-settings.ts';
import { stackPercentOn } from './stack-percent.ts';
import { topNOf } from './top-n.ts';
import { readableLabelWriter } from './chart-axes.ts';
import { isUnseen } from './value-labels.ts';

/** One series named by its slices: the tooltip names the slice. */
const SLICE_TYPES = new Set(['pie', 'doughnut', 'polarArea']);
const NO_VALUE_AXIS = new Set([...SLICE_TYPES, 'radar']);

/** How one series is written, on its axis and everywhere else. An axis whose series disagree is left to Chart.js. */
interface SeriesNumbers { own: NumberFormat; axis: string; onAxis?: NumberFormat }

const isShare = (how: NumberFormat) => how.format === 'percent' || how.format === 'percent100';

/** The numbers of a series, whatever a point of it is: a number, a box's list of them, or a point of two. */
function valuesOf(ds: any, isRow: boolean): unknown[] {
  return (Array.isArray(ds?.data) ? ds.data : []).flatMap((point: any) =>
    (Array.isArray(point) ? point : [point && typeof point === 'object' ? (isRow ? point.x : point.y) : point]));
}

/** What each series of a built chart is written in, in the order of its datasets. */
function seriesNumbers(config: any, asked: NumberFormat): SeriesNumbers[] {
  const datasets: any[] = config?.data?.datasets ?? [];
  const isRow = config?.options?.indexAxis === 'y';
  const axes = datasets.map((ds) => (NO_VALUE_AXIS.has(config.type) ? '' : String((isRow ? ds?.xAxisID : ds?.yAxisID) ?? (isRow ? 'x' : 'y'))));
  const said = Object.fromEntries(Object.entries(asked).filter(([, v]) => v !== undefined && v !== '')) as NumberFormat;
  const guess = (ds: any, values: unknown[]): NumberFormat =>
    // The series of a chart split by a column are named by that column's values, which say nothing about its numbers.
    formatOfColumn(String(ds?.field ?? ds?.label ?? ''), values, ds?.splitBy ? undefined : ds?.label);

  let own = datasets.map((ds): NumberFormat => (said.format ? said : { ...guess(ds, valuesOf(ds, isRow)), ...said }));
  if (!said.format) {
    // Shares on one axis are fractions or points together: 0.5 beside 40 is half a percent.
    const sharesOn = (axis: string) => datasets.filter((_, i) => axes[i] === axis && isShare(own[i])).flatMap((ds) => valuesOf(ds, isRow));
    own = own.map((how, i) => (isShare(how) ? { ...guess(datasets[i], sharesOn(axes[i])), ...said } : how));
  }
  return own.map((how, i) => {
    const agree = own.every((other, j) => axes[j] !== axes[i] || isUnseen(datasets[j]) || (other.format === how.format && other.currency === how.currency));
    // A plain number needs nothing of ours on its axis, unless it was asked for.
    const isPlain = how.format === 'number' && !said.format && !how.compact;
    return { own: how, axis: axes[i], onAxis: agree && !isPlain && !isUnseen(datasets[i]) ? how : undefined };
  });
}

/** What decides how a built chart is drawn beyond its data: a change of it draws the chart anew. */
export function drawModeOf(config: any, asked: NumberFormat = {}): string {
  return JSON.stringify([stackPercentOn(config?.options), topNOf(config?.options), seriesNumbers(config, asked)]);
}

/** The number a tooltip item stands for: the coordinate a bar or a point is measured along. */
function valueOfItem(item: any, isRow: boolean): unknown {
  const at = item?.parsed;
  return at && typeof at === 'object' ? (isRow ? at.x : at.y) ?? item?.raw : at ?? item?.raw;
}

/**
 * Write a built chart's numbers, in place. A 100% stacked chart reads in shares and keeps them; its tooltip writes the
 * values behind them in the series' format.
 */
export function applyNumberFormat(config: any, asked: NumberFormat = {}): void {
  const datasets: any[] = config?.data?.datasets ?? [];
  if (datasets.length === 0) return;
  const series = seriesNumbers(config, asked);
  datasets.forEach((ds, i) => setNumberFormat(ds, series[i].own));
  if (stackPercentOn(config.options)) return;

  const options = { ...(config.options || {}) };
  const isRow = options.indexAxis === 'y';
  for (const { axis, onAxis } of series) {
    if (!axis || !onAxis) continue;
    const scales = (options.scales = { ...(options.scales || {}) });
    const scale = (scales[axis] = { ...(scales[axis] || {}) });
    scale.ticks = { ...(scale.ticks || {}) };
    scale.ticks.callback ??= (v: unknown) => writeTick(v, onAxis);
    if (isShare(onAxis) && scale.min === undefined && scale.suggestedMin === undefined) scale.beginAtZero ??= true;
  }

  const isSlices = SLICE_TYPES.has(config.type);
  const name = readableLabelWriter(isSlices ? config.data.labels : datasets.map((ds) => ds?.label)) ?? ((v: unknown) => String(v ?? ''));
  const plugins = (options.plugins = { ...(options.plugins || {}) });
  const tooltip = (plugins.tooltip = { ...(plugins.tooltip || {}) });
  // A series with nothing at this place is not in it.
  tooltip.filter ??= (item: any) => !isUnseen(item?.dataset) && item?.raw !== null && item?.raw !== undefined;
  tooltip.callbacks = { ...(tooltip.callbacks || {}) };
  tooltip.callbacks.label ??= (item: any) => {
    const label = isSlices ? item?.label : item?.dataset?.label;
    const value = valueOfItem(item, isRow);
    const text = numberIn(value) === null ? String(item?.formattedValue ?? value ?? '') : writeNumber(value, numberFormatOf(item?.dataset));
    return label ? `${name(label)}: ${text}` : text;
  };
  config.options = options;
}
