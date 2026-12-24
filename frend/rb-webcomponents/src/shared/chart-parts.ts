/**
 * The number a drawn element stands for, where that is not what Chart.js draws it from: the step of a waterfall that hangs
 * between two amounts, the bar of a funnel that stands in the middle. And its share, in the charts that are read by it: of all
 * the slices a pie shows, or of the first step of a funnel.
 *
 * Pure, so `npm test` asks it directly - see chart-steps.test.ts and value-labels.test.ts.
 */
import { numberFormatOf } from './number-settings.ts';
import { writeNumber, writeTick } from './number-format.ts';

/** The kinds of chart, by the word `type` names them with. */
export const CHART_TYPES = ['bar', 'row', 'line', 'area', 'combo', 'pie', 'doughnut', 'polarArea', 'radar', 'scatter', 'bubble', 'boxplot', 'waterfall', 'funnel'] as const;

const SLICES = new Set(['pie', 'doughnut', 'polarArea']);
/** One series whose elements are the parts of a whole. */
export const isSlices = (type: string | undefined): boolean => SLICES.has(type ?? '');

/** What each element of a series stands for: `rbAmounts` where the drawing needs other numbers, else its data. */
export const amountsOf = (dataset: any): any[] => dataset?.rbAmounts ?? (Array.isArray(dataset?.data) ? dataset.data : []);

const size = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0);

/** All slices together. One that somebody hid is not among them. */
const wholeOf = (chart: any, dataset: any): number =>
  amountsOf(dataset).reduce((sum, value, i) => sum + (chart.getDataVisibility?.(i) === false ? 0 : size(value)), 0);

/** The share of one element, from 0 to 1, or undefined in a chart that has none. */
export function shareOf(chart: any, dataset: any, index: number): number | undefined {
  const amounts = amountsOf(dataset);
  const whole = dataset?.rbOfFirst ? size(amounts[0]) : isSlices(chart?.config?.type) ? wholeOf(chart, dataset) : 0;
  return whole > 0 ? size(amounts[index]) / whole : undefined;
}

/** Numbers that are the shares themselves: 54.2% is not followed by 54%. */
export function areShares(chart: any, dataset: any): boolean {
  if (!isSlices(chart?.config?.type)) return false;
  const { format } = numberFormatOf(dataset) ?? {};
  return (format === 'percent' && Math.abs(wholeOf(chart, dataset) - 1) < 0.01) || (format === 'percent100' && Math.abs(wholeOf(chart, dataset) - 100) < 1);
}

/** `exact`: with one decimal, for a tooltip. */
export const writeShare = (share: number, exact = false): string =>
  (exact ? writeTick(Math.round(share * 1000) / 10, { format: 'percent100' }) : share > 0 && share < 0.01 ? '<1%' : writeNumber(share, { format: 'percent', decimals: 0 }));
