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
import { formatOfColumn, inDashboard, numberIn, writeNumber, type DashboardNumbers, type NumberFormat } from './number-format.ts';
import { numberFormatOf, numbersSaid, setNumberFormat } from './number-settings.ts';
import { stackPercentOn } from './stack-percent.ts';
import { LONG_NUMBER, readableLabelWriter, tickWriter } from './chart-axes.ts';
import { amountsOf, areShares, isSlices, shareOf, writeShare } from './chart-parts.ts';
import { isTrendLine } from './chart-points.ts';

const hasValueAxis = (type: string): boolean => !isSlices(type) && type !== 'radar';

/** How one series is written, on its axis and everywhere else. An axis whose series disagree is left to Chart.js. */
interface SeriesNumbers { own: NumberFormat; axis: string; onAxis?: NumberFormat }

const isShare = (how: NumberFormat) => how.format === 'percent' || how.format === 'percent100';

/** The numbers of a series, whatever a point of it is: a number, a box's list of them, or a point of two. */
function valuesOf(ds: any, isRow: boolean): unknown[] {
  return amountsOf(ds).flatMap((point: any) =>
    (Array.isArray(point) ? point : [point && typeof point === 'object' ? (isRow ? point.x : point.y) : point]));
}

/** What each series of a built chart is written in, in the order of its datasets. */
function seriesNumbers(config: any, asked: NumberFormat, dashboard: DashboardNumbers): SeriesNumbers[] {
  const datasets: any[] = config?.data?.datasets ?? [];
  const isRow = config?.options?.indexAxis === 'y';
  const axes = datasets.map((ds) => (!hasValueAxis(config.type) ? '' : String((isRow ? ds?.xAxisID : ds?.yAxisID) ?? (isRow ? 'x' : 'y'))));
  const said = numbersSaid(asked);
  const nameOf = (ds: any) => String(ds?.field ?? ds?.label ?? '');
  const guess = (ds: any, values: unknown[]): NumberFormat =>
    // The series of a chart split by a column are named by that column's values, which say nothing about its numbers.
    formatOfColumn(nameOf(ds), values, ds?.splitBy ? undefined : ds?.label);

  let own = datasets.map((ds): NumberFormat => (said.format ? said : { ...guess(ds, valuesOf(ds, isRow)), ...said }));
  if (!said.format) {
    // Shares on one axis are fractions or points together: 0.5 beside 40 is half a percent.
    const sharesOn = (axis: string) => datasets.filter((_, i) => axes[i] === axis && isShare(own[i])).flatMap((ds) => valuesOf(ds, isRow));
    own = own.map((how, i) => (isShare(how) ? { ...guess(datasets[i], sharesOn(axes[i])), ...said } : how));
  }
  own = own.map((how, i) => inDashboard(how, nameOf(datasets[i]), valuesOf(datasets[i], isRow), dashboard));
  // Bars that stand on each other reach as far as all of them together.
  const largest = datasets.map((ds) => valuesOf(ds, isRow).reduce<number>((most, v) => Math.max(most, Math.abs(numberIn(v) ?? 0)), 0));
  const isLong = (axis: string) => largest.reduce((sum, most, i) => sum + (axes[i] === axis ? most : 0), 0) >= LONG_NUMBER;
  return own.map((how, i) => {
    const agree = own.every((other, j) => axes[j] !== axes[i] || isTrendLine(datasets[j]) || (other.format === how.format && other.currency === how.currency));
    // A plain number needs nothing of ours on its axis, unless it was asked for or is a long one.
    const isPlain = how.format === 'number' && !said.format && !how.compact && !isLong(axes[i]);
    return { own: how, axis: axes[i], onAxis: agree && !isPlain && !isTrendLine(datasets[i]) ? how : undefined };
  });
}

/** The number a tooltip item stands for: the coordinate a bar or a point is measured along. */
function valueOfItem(item: any, isRow: boolean): unknown {
  if (item?.dataset?.rbAmounts) return item.dataset.rbAmounts[item.dataIndex];
  const at = item?.parsed;
  return at && typeof at === 'object' ? (isRow ? at.x : at.y) ?? item?.raw : at ?? item?.raw;
}

/**
 * Write a built chart's numbers, in place. A 100% stacked chart reads in shares and keeps them; its tooltip writes the
 * values behind them in the series' format.
 */
export function applyNumberFormat(config: any, asked: NumberFormat = {}, dashboard: DashboardNumbers = {}): void {
  const datasets: any[] = config?.data?.datasets ?? [];
  if (datasets.length === 0) return;
  const series = seriesNumbers(config, asked, dashboard);
  datasets.forEach((ds, i) => setNumberFormat(ds, series[i].own));
  if (stackPercentOn(config.options)) return;

  const options = { ...(config.options || {}) };
  const isRow = options.indexAxis === 'y';
  for (const { axis, onAxis } of series) {
    if (!axis || !onAxis) continue;
    const scales = (options.scales = { ...(options.scales || {}) });
    const scale = (scales[axis] = { ...(scales[axis] || {}) });
    scale.ticks = { ...(scale.ticks || {}) };
    scale.ticks.callback ??= tickWriter(onAxis);
    if (isShare(onAxis) && scale.min === undefined && scale.suggestedMin === undefined) scale.beginAtZero ??= true;
  }
  // Two orders and three, but never two and a half: only an axis as short as that would say so.
  for (const axis of new Set(series.map((s) => s.axis))) {
    const values = datasets.filter((_, i) => series[i].axis === axis).flatMap((ds) => valuesOf(ds, isRow)).map(numberIn);
    if (!axis || !values.some((v) => v !== null) || !values.every((v) => v === null || (Number.isInteger(v) && Math.abs(v) < 10))) continue;
    const scales = (options.scales = { ...(options.scales || {}) });
    scales[axis] = { ...(scales[axis] || {}), ticks: { precision: 0, ...(scales[axis]?.ticks || {}) } };
  }

  // The tooltip of a pie names the slice, and says how much of all it is.
  const isPie = isSlices(config.type);
  const name = readableLabelWriter(isPie ? config.data.labels : datasets.map((ds) => ds?.label)) ?? ((v: unknown) => String(v ?? ''));
  const plugins = (options.plugins = { ...(options.plugins || {}) });
  const tooltip = (plugins.tooltip = { ...(plugins.tooltip || {}) });
  // A series with nothing at this place is not in it.
  tooltip.filter ??= (item: any) => item?.raw !== null && item?.raw !== undefined;
  tooltip.callbacks = { ...(tooltip.callbacks || {}) };
  tooltip.callbacks.label ??= (item: any) => {
    const label = isPie ? item?.label : item?.dataset?.label;
    const share = isPie && !areShares(item?.chart, item?.dataset) ? shareOf(item?.chart, item?.dataset, item?.dataIndex) : undefined;
    const value = valueOfItem(item, isRow);
    const text = numberIn(value) === null ? String(item?.formattedValue ?? value ?? '') : writeNumber(value, numberFormatOf(item?.dataset));
    return `${label ? `${name(label)}: ` : ''}${text}${share === undefined ? '' : ` (${writeShare(share, true)})`}`;
  };
  config.options = options;
}
