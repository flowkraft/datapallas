/**
 * The two charts that go step by step. A waterfall: each step starts where the last one ended, up in green and down in red, and
 * the last bar is where all of them end. A funnel: how much is left at each step, in the middle, paler on the way down.
 *
 * Both draw their steps in the order they are given (`chart-rows.ts`).
 *
 * Pure, so `npm test` asks it directly - see chart-steps.test.ts.
 */
import { seenThrough } from './chart-colors.ts';
import { shareOf, writeShare } from './chart-parts.ts';
import { numberFormatOf } from './number-settings.ts';
import { writeNumber } from './number-format.ts';

type Dict = Record<string, any>;

const UP = '#88bf4d';
const DOWN = '#ef8c8c';

const numberOf = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0);

/** @param total its name, or false for a chart without the bar where all steps end */
export function asWaterfall({ data, options }: Dict, total: string | false, color: string): Dict {
  const [first = { data: [] }] = data.datasets;
  const steps = first.data.map(numberOf);
  let end = 0;
  const bars = steps.map((step: number) => [end, (end += step)]);
  const labels = [...data.labels, ...(total === false ? [] : [total])];
  const isTotal = (i: number) => i === steps.length;
  return {
    type: 'bar',
    data: {
      ...data, labels, rbTotalIndex: total === false ? undefined : steps.length,
      datasets: [{
        ...first,
        data: total === false ? bars : [...bars, [0, end]],
        rbAmounts: total === false ? steps : [...steps, end],
        backgroundColor: labels.map((_, i) => (isTotal(i) ? color : steps[i] < 0 ? DOWN : UP)),
        borderWidth: 0,
      }],
    },
    options: { ...options, scales: { ...options.scales, y: { beginAtZero: true, ...options.scales.y } } },
  };
}

/** A color with this much white in it. */
function paler(color: string, white: number): string {
  const hex = /^#([0-9a-f]{6})$/i.exec(color)?.[1];
  if (!hex) return seenThrough(color, 1 - white);
  return '#' + [0, 2, 4].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - white) + 255 * white).toString(16).padStart(2, '0')).join('');
}

export function asFunnel({ data, options }: Dict, color: string): Dict {
  const [first = { data: [] }] = data.datasets;
  const steps: number[] = first.data.map(numberOf);
  const widest = Math.max(1, ...steps);
  const label = (item: any) => {
    const amount = steps[item.dataIndex];
    const before = steps[item.dataIndex - 1];
    const share = shareOf(item.chart, item.dataset, item.dataIndex);
    return [
      writeNumber(amount, numberFormatOf(item.dataset)),
      ...(item.dataIndex > 0 && share !== undefined ? [`${writeShare(share, true)} of ${data.labels[0]}`] : []),
      ...(item.dataIndex > 1 && before > 0 ? [`${writeShare(amount / before, true)} of ${data.labels[item.dataIndex - 1]}`] : []),
    ];
  };
  // Each step in the middle, as wide as its number: there is no axis to read it from, and the number stands on it.
  return {
    type: 'bar',
    data: {
      ...data,
      datasets: [{
        ...first, data: steps.map((n: number) => [-n / 2, n / 2]), rbAmounts: steps, rbOfFirst: true,
        backgroundColor: steps.map((_: number, i: number) => paler(color, Math.min(i * 0.13, 0.6))), borderWidth: 0, barPercentage: 0.95, categoryPercentage: 0.95,
      }],
    },
    options: {
      ...options, indexAxis: 'y',
      plugins: { ...options.plugins, tooltip: { ...options.plugins?.tooltip, callbacks: { label, ...options.plugins?.tooltip?.callbacks } } },
      scales: {
        ...options.scales,
        x: { ...options.scales.x, display: false, min: -widest / 2, max: widest / 2 },
        y: { ...options.scales.y, border: { display: false, ...options.scales.y?.border } },
      },
    },
  };
}
