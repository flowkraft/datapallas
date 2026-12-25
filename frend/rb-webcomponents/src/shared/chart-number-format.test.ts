// A chart writes its numbers as its settings say, and without a format as the names of its columns say.
//
//   npm test        (inside frend/rb-webcomponents)
//   node --experimental-strip-types --test src/shared/chart-number-format.test.ts

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { applyNumberFormat } from './chart-number-format.ts';
import { numberFormatOf } from './number-settings.ts';

const chart = (type: string, datasets: any[], options: any = {}, labels: unknown[] = ['a', 'b']): any =>
  ({ type, data: { labels, datasets }, options });
/** What the tooltip says of a point. */
const says = (config: any, series: number, value: number, more: any = {}): string =>
  config.options.plugins.tooltip.callbacks.label({
    dataset: config.data.datasets[series], raw: value,
    parsed: config.options.indexAxis === 'y' ? { x: value, y: 0 } : { x: 0, y: value }, ...more,
  });
const tick = (config: any, axis: string, value: number): string => config.options.scales[axis].ticks.callback(value);
const ticks = (config: any, axis: string, ...values: number[]): string[] => values.map((v, i) => config.options.scales[axis].ticks.callback(v, i, values.map((value) => ({ value }))));

describe('a chart whose settings say how', () => {
  test('its axis, its tooltip and its labels are written alike', () => {
    const config = chart('bar', [{ label: 'Sales', field: 'n', data: [1500, 2.5] }]);
    applyNumberFormat(config, { format: 'currency', currency: 'EUR', decimals: 0 });
    assert.equal(tick(config, 'y', 1500), '€1,500');
    assert.equal(says(config, 0, 1500.4), 'Sales: €1,500');
    assert.deepEqual(numberFormatOf(config.data.datasets[0]), { format: 'currency', currency: 'EUR', decimals: 0 });
  });

  test('a row chart is measured along x', () => {
    const config = chart('bar', [{ label: 'n', data: [25000] }], { indexAxis: 'y' });
    applyNumberFormat(config, { compact: true });
    assert.equal(tick(config, 'x', 25000), '25K');
    assert.equal(config.options.scales.y, undefined);
    assert.equal(says(config, 0, 25000), 'n: 25K');
  });

  test('an axis of a few whole ones has no halves', () => {
    const precisionOf = (data: unknown[], options: any = {}, axis = 'y') => {
      const config = chart('bar', [{ label: 'late', data }], options);
      applyNumberFormat(config);
      return config.options.scales?.[axis]?.ticks?.precision;
    };
    assert.equal(precisionOf([3, null, 1]), 0);
    assert.equal(precisionOf([3, 1], { indexAxis: 'y' }, 'x'), 0);
    assert.equal(precisionOf([3, 1], { scales: { y: { ticks: { precision: 1 } } } }), 1, 'somebody said so in code');
    assert.equal(precisionOf([3, 1.5]), undefined);
    assert.equal(precisionOf([3000, 1]), undefined);
    assert.equal(precisionOf([null]), undefined);
  });

  test('a pie has no axis: its tooltip names the slice', () => {
    const config = chart('pie', [{ data: [0.25] }], {}, ['web']);
    applyNumberFormat(config, { format: 'percent' });
    assert.equal(config.options.scales, undefined);
    assert.equal(says(config, 0, 0.25, { label: 'web', parsed: 0.25 }), 'Web: 25%');
  });

  test('the other settings count without a format too: money by its name, without its cents', () => {
    const config = chart('bar', [{ label: 'Revenue', field: 'revenue', data: [800997.01] }]);
    applyNumberFormat(config, { decimals: 0, currency: 'EUR' });
    assert.equal(says(config, 0, 800997.01), 'Revenue: €800,997');
  });

  test('a 100% stacked chart keeps its shares, and knows how to write what is behind them', () => {
    const config = chart('bar', [{ label: 'Sales', data: [25] }], { rbStack100: true });
    applyNumberFormat(config, { format: 'currency' });
    assert.equal(config.options.scales, undefined);
    assert.equal(numberFormatOf(config.data.datasets[0])?.format, 'currency');
  });
});

describe('a chart that says nothing', () => {
  test('money: whole on the axis, cents in the tooltip', () => {
    const config = chart('bar', [{ label: 'Amount', field: 'total_amount_sum', data: [800997.01, 5] }]);
    applyNumberFormat(config);
    assert.equal(tick(config, 'y', 300000), '300,000');
    assert.equal(says(config, 0, 800997.01), 'Amount: 800,997.01');
  });

  test('an axis that reaches a million is written short, and its tooltip is not', () => {
    const config = chart('bar', [{ label: 'Revenue', field: 'revenue', data: [6_612_345.6, 1_200_000] }]);
    applyNumberFormat(config, { currency: 'EUR' });
    assert.deepEqual(ticks(config, 'y', 0, 500_000, 1_000_000, 1_500_000), ['€0', '€500K', '€1M', '€1.5M']);
    assert.deepEqual(ticks(config, 'y', 0, 200_000, 400_000), ['€0', '€200,000', '€400,000']);
    assert.deepEqual(ticks(config, 'y', 6_611_000, 6_612_000), ['€6,611,000', '€6,612,000'], 'never two alike');
    assert.equal(says(config, 0, 6_612_345.6), 'Revenue: €6,612,345.60');
    const out = chart('bar', [{ field: 'revenue', data: [6_612_345] }]);
    applyNumberFormat(out, { compact: false });
    assert.deepEqual(ticks(out, 'y', 0, 5_000_000), ['0', '5,000,000'], 'as the chart says');
    const plain = chart('bar', [{ field: 'units', data: [700_000] }, { field: 'units', data: [600_000] }]);
    applyNumberFormat(plain);
    assert.deepEqual(ticks(plain, 'y', 0, 1_400_000), ['0', '1.4M'], 'stacked');
  });

  test('a number nobody named is a number, on Chart.js\' own axis', () => {
    const config = chart('bar', [{ label: 'Stock', field: 'stock', data: [836.548] }]);
    applyNumberFormat(config);
    assert.equal(config.options.scales, undefined);
    assert.equal(says(config, 0, 836.548), 'Stock: 836.55');
  });

  test('a callback of its own stays', () => {
    const own = () => 'own';
    const config = chart('bar', [{ field: 'revenue', data: [1] }],
      { scales: { y: { ticks: { callback: own } } }, plugins: { tooltip: { callbacks: { label: own } } } });
    applyNumberFormat(config);
    assert.equal(config.options.plugins.tooltip.callbacks.label, own);
    assert.equal(config.options.scales.y.ticks.callback, own);
  });

  test('a count on the left axis and money on the right: each axis by its own series', () => {
    const config = chart('bar', [
      { label: 'Orders', field: 'orders', data: [30] },
      { label: 'Revenue', field: 'revenue', data: [800997.01], yAxisID: 'y1' },
    ]);
    applyNumberFormat(config);
    assert.equal(config.options.scales.y, undefined);
    assert.equal(tick(config, 'y1', 300000), '300,000');
    assert.equal(says(config, 1, 800997.01), 'Revenue: 800,997.01');
    assert.equal(says(config, 0, 30), 'Orders: 30');
  });

  test('the same two on one axis: the axis says nothing, each point says its own', () => {
    const config = chart('bar', [{ label: 'Orders', field: 'orders', data: [30] }, { label: 'Revenue', field: 'revenue', data: [50] }]);
    applyNumberFormat(config);
    assert.equal(config.options.scales, undefined);
    assert.equal(says(config, 1, 50), 'Revenue: 50.00');
  });

  test('shares on one axis are fractions or points together', () => {
    const points = chart('line', [{ label: 'A', field: 'late_pct', data: [0.5, 0.7] }, { label: 'B', field: 'returned_pct', data: [12, 40] }]);
    applyNumberFormat(points);
    assert.equal(says(points, 0, 0.5), 'A: 0.5%');
    assert.equal(tick(points, 'y', 40), '40%');
    const fractions = chart('line', [{ label: 'A', field: 'late_pct', data: [0.5, 0.7] }]);
    applyNumberFormat(fractions);
    assert.equal(says(fractions, 0, 0.5), 'A: 50%');
  });

  test('an axis of shares starts at 0, unless the chart says where it starts', () => {
    const line = (field: string, y: any) => chart('line', [{ field, data: [40.9, 41.04] }], { scales: { y } });
    const starts = (config: any) => { applyNumberFormat(config); return config.options.scales.y.beginAtZero; };
    assert.equal(starts(line('checkout_to_purchase_pct', {})), true);
    assert.equal(starts(line('checkout_to_purchase_pct', { min: 40 })), undefined);
    assert.equal(starts(line('revenue', {})), undefined);
  });

  test('a margin whose label says % is a share on its own axis; the money beside it stays money', () => {
    const config = chart('bar', [
      { label: 'Revenue ($)', field: 'Revenue', data: [152000, 178000], yAxisID: 'y' },
      { label: 'Profit Margin (%)', field: 'ProfitMargin', type: 'line', data: [32, 35], yAxisID: 'y1' },
    ], { scales: { y: {}, y1: { position: 'right' } } });
    applyNumberFormat(config);
    assert.equal(tick(config, 'y1', 30), '30%');
    assert.equal(tick(config, 'y', 150000), '$150,000');
    assert.equal(says(config, 1, 35), 'Profit Margin (%): 35%');
  });

  test('a chart split by a column does not read its series names as labels', () => {
    const config = chart('bar', [
      { label: '50% off', field: 'revenue', splitBy: 'offer', data: [10] },
      { label: 'full price', field: 'revenue', splitBy: 'offer', data: [20] },
    ]);
    applyNumberFormat(config);
    assert.equal(tick(config, 'y', 20), '20');
  });

  test('a step of a waterfall says what it stands for, and a series with nothing there says nothing', () => {
    const config = chart('bar', [{ label: 'Amount', field: 'amount', data: [[0, 40], [40, 30]], rbAmounts: [40, -10] }]);
    applyNumberFormat(config);
    assert.equal(tick(config, 'y', 40), '40');
    assert.equal(says(config, 0, [40, 30] as any, { dataIndex: 1 }), 'Amount: -10.00');
    const { filter } = config.options.plugins.tooltip;
    assert.deepEqual([40, null].map((raw) => filter({ dataset: config.data.datasets[0], raw })), [true, false]);
  });

  test('a scatter point says its value up the chart, and a box plot its figures', () => {
    const scatter = chart('scatter', [{ label: 'units_sold', field: 'units_sold', data: [{ x: 2.8, y: 1330 }] }], {}, []);
    applyNumberFormat(scatter);
    assert.equal(says(scatter, 0, 1330, { formattedValue: '(2.8, 1,330)' }), 'Units sold: 1,330');
    const boxes = chart('boxplot', [{ label: 'price', field: 'price', data: [[1, 2, 3], [4, 5]] }]);
    applyNumberFormat(boxes);
    assert.equal(tick(boxes, 'y', 4), '4');
  });

  test('series and slices kept the database\'s way are named for a reader', () => {
    const pie = chart('pie', [{ field: 'orders', data: [10, 20] }], {}, ['web', 'sales_rep']);
    applyNumberFormat(pie);
    assert.equal(says(pie, 0, 20, { label: 'sales_rep', parsed: 20 }), 'Sales rep: 20');
    assert.equal(says(pie, 0, 10, { label: 'web', parsed: 10 }), 'Web: 10');
    const split = chart('line', [{ label: 'paid_search', field: 'orders', splitBy: 'channel', data: [1] }, { label: 'organic', field: 'orders', splitBy: 'channel', data: [2] }]);
    applyNumberFormat(split);
    assert.equal(says(split, 1, 2), 'Organic: 2');
  });
});
