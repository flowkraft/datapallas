// A waterfall, a funnel and a pie: the charts that show the parts of something.
//
//   npm test        (inside frend/rb-webcomponents)
//   node --experimental-strip-types --test src/shared/chart-steps.test.ts

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { buildChart, type ChartHost, type ChartSettings } from './chart-build.ts';
import { areShares, shareOf } from './chart-parts.ts';

const host: ChartHost = { text: '#111111', grid: '#eeeeee', page: '#ffffff', colors: ['#0000aa', '#00aa00', '#aa0000'] };
const build = (settings: ChartSettings, rows: any[]) =>
  buildChart({ labelField: 'step', datasets: [{ field: 'revenue' }], ...settings }, { rows }, host);
const config = (settings: ChartSettings, rows: any[]) => build(settings, rows).config;
const steps = (...numbers: (number | null)[]) => numbers.map((revenue, i) => ({ step: 'abcdefghijklmnopqrstuvwxyz'[i], revenue }));

describe('a waterfall', () => {
  test('each step stands where the last one ended, and the last bar is where all of them end', () => {
    const { type, data, options } = config({ type: 'waterfall' }, steps(10, -4, -9));
    assert.equal(type, 'bar');
    assert.deepEqual(data.labels, ['a', 'b', 'c', 'Total']);
    assert.deepEqual(data.datasets[0].data, [[0, 10], [10, 6], [6, -3], [0, -3]], 'below zero too');
    assert.deepEqual(data.datasets[0].backgroundColor, ['#88bf4d', '#ef8c8c', '#ef8c8c', '#0000aa']);
    assert.equal(data.rbTotalIndex, 3, 'a click on it selects nothing');
    assert.equal(options.plugins.legend.display, false);
    assert.equal(options.scales.y.beginAtZero, true);
    assert.deepEqual(options.plugins.rbValueLabels, { display: true, text: 'number' }, 'a step in the air is hard to read off the axis');
    assert.equal(config({ type: 'waterfall', valueLabels: false }, steps(10, -4, -9)).options.plugins.rbValueLabels, undefined);
  });

  test('a step says how much it is, with its sign', () => {
    const { data, options } = config({ type: 'waterfall' }, steps(10, -4));
    const says = (dataIndex: number) => options.plugins.tooltip.callbacks.label({ dataset: data.datasets[0], dataIndex, raw: data.datasets[0].data[dataIndex] });
    assert.deepEqual([0, 1, 2].map(says), ['Revenue: 10.00', 'Revenue: -4.00', 'Revenue: 6.00']);
  });

  test('the total has the name its author gives it, or is not there', () => {
    assert.deepEqual(config({ type: 'waterfall', total: 'Gross profit' }, steps(10, -4)).data.labels, ['a', 'b', 'Gross profit']);
    const without = config({ type: 'waterfall', total: false }, steps(10, -4)).data;
    assert.deepEqual([without.labels, without.datasets[0].data, without.rbTotalIndex], [['a', 'b'], [[0, 10], [10, 6]], undefined]);
  });

  test('steps that are too many are one step, so the end stays where it is', () => {
    const { data } = config({ type: 'waterfall', topN: 2, sort: 'largest' }, steps(1, 5, 2, 3));
    assert.deepEqual(data.labels, ['b', 'd', 'Other (2)', 'Total']);
    assert.deepEqual(data.datasets[0].data.at(-1), [0, 11]);
  });

  test('goes through time from the oldest month to the newest', () => {
    const months = [{ step: '2024-02-01', revenue: 1 }, { step: '2024-01-01', revenue: 5 }];
    const { data, options } = config({ type: 'waterfall' }, months);
    assert.deepEqual(data.labels, ['2024-01-01', '2024-02-01', 'Total']);
    const read = (i: number) => options.scales.x.ticks.callback.call({ getLabelForValue: (at: number) => data.labels[at] }, i, i);
    assert.deepEqual([read(0), read(2)], ['Jan 2024', 'Total']);
  });
});

describe('a funnel', () => {
  test('has its steps in the order of its rows, each one in the middle', () => {
    const { data, options } = config({ type: 'funnel' }, steps(80, 20, 40));
    assert.deepEqual(data.labels, ['a', 'b', 'c']);
    assert.deepEqual(data.datasets[0].data, [[-40, 40], [-10, 10], [-20, 20]]);
    assert.equal(options.indexAxis, 'y');
    assert.deepEqual([options.scales.x.display, options.scales.x.min, options.scales.x.max], [false, -40, 40], 'the first step has all the width');
    assert.equal(options.plugins.legend.display, false);
  });

  test('or in the order that is asked for', () => {
    assert.deepEqual(config({ type: 'funnel', sort: 'largest' }, steps(20, 80, 40)).data.labels, ['b', 'c', 'a']);
  });

  test('has its first step in the color of the chart and the others paler', () => {
    const { data } = config({ type: 'funnel' }, steps(80, 20));
    assert.deepEqual(data.datasets[0].backgroundColor, ['#0000aa', '#2121b5']);
  });

  test('a step says how much of the first one is left, and of the one before', () => {
    const { data, options } = config({ type: 'funnel' }, steps(80, 40, 20));
    const says = (dataIndex: number) => options.plugins.tooltip.callbacks.label({ dataset: data.datasets[0], dataIndex });
    assert.deepEqual([0, 1, 2].map(says), [['80.00'], ['40.00', '50% of a'], ['20.00', '25% of a', '50% of b']]);
  });
});

describe('a pie', () => {
  const pie = (rows: any[], settings: ChartSettings = {}) => build({ type: 'pie', ...settings }, rows);
  const labelled = ({ config: { options } }: ReturnType<typeof pie>) => options.plugins.rbValueLabels;

  test('has one slice for each name, however many rows it has', () => {
    const { data } = pie([{ step: 'a', revenue: 1 }, { step: 'b', revenue: 5 }, { step: 'a', revenue: 2 }, { step: 'c', revenue: null }]).config;
    assert.deepEqual([data.labels, data.datasets[0].data], [['a', 'b', 'c'], [3, 5, null]]);
  });

  test('adds up only what adds up, and only when all of it is there', () => {
    const rows = [{ step: 'a', revenue: 1, avg_price: 4 }, { step: 'b', revenue: 5, avg_price: 4 }, { step: 'a', revenue: 2, avg_price: 8 }];
    const average = pie(rows, { datasets: [{ field: 'avg_price' }] });
    assert.deepEqual([average.problem, average.config.data.labels], ['Several rows have the same Step, and their Avg price does not add up.', []]);
    assert.equal(pie(rows.slice(1), { datasets: [{ field: 'avg_price' }] }).problem, undefined);
    assert.equal(pie(rows, { rowLimit: 3 }).problem, 'Only the first 3 rows are read, so each slice would show only a part.');
    assert.equal(build({ type: 'funnel', rowLimit: 3 }, rows).problem, 'Only the first 3 rows are read, so each step would show only a part.');
    assert.equal(pie(rows, { rowLimit: 4 }).problem, undefined);
    assert.equal(pie(rows.slice(1), { rowLimit: 2 }).problem, undefined, 'one row for each slice: each is whole');
  });

  test('is a whole: the slices that are too many are one, in grey', () => {
    const { data } = pie(steps(5, 4, 3, 2), { topN: 2 }).config;
    assert.deepEqual([data.labels, data.datasets[0].data], [['a', 'b', 'Other (2)'], [5, 4, 5]]);
    assert.deepEqual(data.datasets[0].backgroundColor, ['#0000aa', '#00aa00', '#9ca3af']);
    assert.deepEqual(pie(steps(5, 4, 3, 2), { topN: 2, others: false }).note, 'The first 2 of 4');
  });

  test('has its shares on it, unless its author wants the numbers, both or nothing', () => {
    assert.deepEqual(labelled(pie(steps(1, 3))), { display: true, text: 'percent' });
    assert.deepEqual(labelled(pie(steps(1, 3), { valueLabels: true })), { display: true, text: 'number' });
    assert.deepEqual(labelled(pie(steps(1, 3), { valueLabels: 'both' })), { display: true, text: 'both' });
    assert.equal(labelled(pie(steps(1, 3), { valueLabels: false })), undefined);
  });

  test('a share is one of what one sees: not of a slice somebody hid', () => {
    const { data } = pie(steps(1, 3, 4)).config;
    const chart = (hidden: number[]) => ({ config: { type: 'pie' }, getDataVisibility: (i: number) => !hidden.includes(i) });
    assert.equal(shareOf(chart([]), data.datasets[0], 0), 1 / 8);
    assert.equal(shareOf(chart([2]), data.datasets[0], 0), 1 / 4);
  });

  test('numbers that are shares of all already are not written twice', () => {
    const { data, options } = pie([{ step: 'a', share_pct: 60.4 }, { step: 'b', share_pct: 39.6 }], { datasets: [{ field: 'share_pct' }] }).config;
    const chart = { config: { type: 'pie' } };
    assert.deepEqual([areShares(chart, data.datasets[0]), shareOf(chart, data.datasets[0], 0)], [true, 0.604], 'a slice says 60% as in any other pie');
    assert.equal(options.plugins.tooltip.callbacks.label({ chart, dataset: data.datasets[0], dataIndex: 0, label: 'a', parsed: 60.4 }), 'a: 60.4%');
    assert.equal(areShares(chart, pie(steps(60, 40)).config.data.datasets[0]), false);
  });

  test('says why it is not drawn: a part below zero, or nothing at all', () => {
    assert.equal(pie(steps(5, -3)).problem, 'A pie cannot show a number below zero: b is -3.00. A bar chart can.');
    assert.equal(pie(steps(0, 0)).problem, 'There is nothing to share out: every number is 0.');
    assert.equal(pie(steps(5, 0)).problem, undefined);
    assert.equal(build({ type: 'bar' }, steps(5, -3)).problem, undefined);
  });
});
