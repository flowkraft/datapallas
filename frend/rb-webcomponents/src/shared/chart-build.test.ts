// A chart as Chart.js draws it, built from the chart's settings and the rows of its query.
//
//   npm test        (inside frend/rb-webcomponents)
//   node --experimental-strip-types --test src/shared/chart-build.test.ts

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { buildChart, type ChartHost, type ChartSettings } from './chart-build.ts';
import { seenThrough } from './chart-colors.ts';
import { GOAL_LINE_PLUGIN_ID, isGoal } from './chart-goal.ts';

const rows = [
  { channel: 'web', revenue: 50, orders: 5, target: 60 }, { channel: 'store', revenue: 120, orders: 9, target: 100 }, { channel: 'phone', revenue: 80, orders: 2, target: 90 },
];
const months = ['2024-01-01', '2024-02-01', '2024-03-01'].map((month, i) => ({ month, revenue: 10 * i + 5, orders: i + 1 }));
const host: ChartHost = { text: '#111111', grid: '#eeeeee', page: '#ffffff', colors: ['#0000aa', '#00aa00', '#aa0000'] };
const build = (settings: ChartSettings, data: any[] = rows, on: Partial<ChartHost> = {}) =>
  buildChart({ labelField: 'channel', datasets: [{ field: 'revenue' }], ...settings }, { rows: data }, { ...host, ...on });
const config = (settings: ChartSettings, data?: any[], on?: Partial<ChartHost>) => build(settings, data, on).config;

describe('a chart nobody said anything about', () => {
  test('has one color, lines only where its numbers are read, and no legend', () => {
    const { type, data, options } = config({ type: 'bar' });
    assert.equal(type, 'bar');
    assert.equal(data.datasets[0].backgroundColor, '#0000aa');
    assert.equal(options.scales.x.grid.display, false);
    assert.equal(options.scales.y.grid.display, undefined);
    assert.equal(options.scales.y.grid.color, '#eeeeee');
    assert.equal(options.plugins.legend.display, false);
    assert.equal(options.scales.x.ticks.color, '#111111');
  });

  test('answers for the whole name one points at', () => {
    assert.deepEqual(config({ type: 'bar' }).options.interaction, { mode: 'index', intersect: false, axis: 'x' });
    assert.equal(config({ type: 'row' }).options.interaction.axis, 'y');
    assert.equal(config({ type: 'pie' }).options.interaction, undefined);
  });

  test('is there at once while somebody changes it, and takes its box', () => {
    assert.equal(config({ type: 'bar' }, rows, { animates: false }).options.animation, false);
    assert.equal(config({ type: 'bar' }).options.animation, undefined);
    assert.equal(config({ type: 'bar' }, rows, { fills: true }).options.maintainAspectRatio, false);
  });

  test('a line of many moments has no points, one of a few has', () => {
    const many = Array.from({ length: 60 }, (_, i) => ({ channel: `d${i}`, revenue: i }));
    assert.equal(config({ type: 'line' }, many).data.datasets[0].pointRadius, 0);
    assert.equal(config({ type: 'line' }).data.datasets[0].pointRadius, undefined);
  });

  test('the zero stands out when bars go below it', () => {
    const color = config({ type: 'bar' }, [{ channel: 'a', revenue: -5 }, { channel: 'b', revenue: 5 }]).options.scales.y.grid.color;
    assert.equal(color({ tick: { value: 0 } }), 'rgba(17, 17, 17, 0.45)');
    assert.equal(color({ tick: { value: 5 } }), '#eeeeee');
  });
});

describe('what the author wrote', () => {
  test('stands over every choice made here, and is not touched', () => {
    const options = { maintainAspectRatio: true, scales: { y: { min: 10, grid: { color: 'red' } } }, plugins: { legend: { display: true, position: 'bottom', labels: { boxWidth: 40 } } } };
    const before = JSON.stringify(options);
    const drawn = config({ type: 'bar', options }, rows, { fills: true }).options;
    assert.equal(drawn.maintainAspectRatio, true);
    assert.equal(drawn.scales.y.min, 10);
    assert.equal(drawn.scales.y.grid.color, 'red');
    assert.deepEqual([drawn.plugins.legend.display, drawn.plugins.legend.position, drawn.plugins.legend.labels.boxWidth], [true, 'bottom', 40]);
    assert.equal(JSON.stringify(options), before);
  });

  test('data that is drawn already is drawn as it is', () => {
    const { config: drawn } = buildChart({ type: '' }, { labels: ['a'], datasets: [{ type: 'line', label: 'n', data: [1] }] }, host);
    assert.equal(drawn.type, 'line');
    assert.deepEqual(drawn.data.datasets[0].data, [1]);
  });
});

describe('bars on top of each other', () => {
  const two = { type: 'bar', datasets: [{ field: 'revenue' }, { field: 'orders' }] };

  test('side by side, stacked, or as shares', () => {
    assert.equal(config(two).options.scales.y.stacked, undefined);
    const stacked = config({ ...two, stacked: true }).options.scales;
    assert.deepEqual([stacked.x.stacked, stacked.y.stacked], [true, true]);
    const shares = config({ ...two, stacked: 'percent' });
    assert.equal(shares.options.scales.y.max, 100);
    assert.equal(Math.round(shares.data.datasets[0].data[0] + shares.data.datasets[1].data[0]), 100);
  });

  test('areas are, unless the author says no: each is filled down to the one under it', () => {
    const area = config({ ...two, type: 'area' });
    assert.equal(area.type, 'line');
    assert.equal(area.options.scales.y.stacked, true);
    assert.equal(area.options.scales.y.beginAtZero, true, 'its size is its number');
    assert.equal(config({ ...two, type: 'line' }).options.scales.y.beginAtZero, undefined);
    assert.deepEqual(area.data.datasets.map((ds: any) => ds.fill), ['origin', '-1']);
    const apart = config({ ...two, type: 'area', stacked: false });
    assert.equal(apart.options.scales.y.stacked, false);
    assert.deepEqual(apart.data.datasets.map((ds: any) => ds.fill), ['origin', 'origin']);
  });
});

describe('two numbers of a very different size', () => {
  const two = { type: 'combo', datasets: [{ field: 'revenue' }, { field: 'orders', yAxisID: 'y1' }] };

  test('bars and a line, each with an axis that says whose it is', () => {
    const { data, options } = config(two);
    assert.deepEqual(data.datasets.map((ds: any) => ds.type), ['bar', 'line']);
    assert.equal(options.scales.y1.position, 'right');
    assert.equal(options.scales.y1.grid.drawOnChartArea, false);
    assert.deepEqual([options.scales.y.title.text, options.scales.y1.title.text], ['Revenue', 'Orders']);
    assert.equal(options.scales.y1.title.color, '#00aa00');
    assert.equal(options.plugins.legend.display, true);
  });

  test('the title the author gives an axis is the one it has, and no title is none', () => {
    const { options } = config({ ...two, options: { scales: { y: { title: { display: true, text: 'Euros' } }, y1: { title: { display: false } } } } });
    assert.equal(options.scales.y.title.text, 'Euros');
    assert.equal(options.scales.y1.title.display, false);
  });

  test('lying down, the second axis is on top', () => {
    const { type, data, options } = config({ ...two, type: 'row' });
    assert.equal(type, 'bar');
    assert.equal(options.indexAxis, 'y');
    assert.equal(data.datasets[1].xAxisID, 'x1');
    assert.equal(options.scales.x1.position, 'top');
  });
});

describe('dates', () => {
  test('are written as months under a line, and stay dates for a click', () => {
    const { data, options } = config({ type: 'line', labelField: 'month' }, months);
    assert.deepEqual(data.labels, ['2024-01-01', '2024-02-01', '2024-03-01']);
    assert.equal(options.scales.x.ticks.callback.call({ getLabelForValue: (v: number) => data.labels[v] }, 1, 1), 'Feb 2024');
  });
});

describe('a goal', () => {
  test('one number is a line, a column is a mark over each bar with its name in the legend', () => {
    assert.equal(config({ type: 'bar', goal: 100 }).options.plugins[GOAL_LINE_PLUGIN_ID].text, 'Goal 100');
    const { data, options } = config({ type: 'bar', goalField: 'target' });
    assert.ok(isGoal(data.datasets[1]));
    assert.equal(data.datasets[1].label, 'Target');
    assert.equal(options.plugins.legend.display, true);
    assert.equal(data.datasets[0].backgroundColor, '#0000aa');
  });

  test('means nothing over shares or slices', () => {
    assert.equal(config({ type: 'pie', goal: 100 }).options.plugins[GOAL_LINE_PLUGIN_ID], undefined);
    assert.equal(config({ type: 'bar', stacked: 'percent', goal: 100 }).options.plugins[GOAL_LINE_PLUGIN_ID], undefined);
  });
});

describe('what is not drawn', () => {
  test('is said, or is one bar more that a click leaves alone', () => {
    assert.equal(build({ type: 'bar', sort: 'largest', topN: 2 }).note, 'The 2 largest of 3');
    const folded = build({ type: 'bar', sort: 'largest', topN: 1, others: true });
    assert.equal(folded.note, undefined);
    assert.deepEqual(folded.config.data.labels, ['store', 'Other (2)']);
    assert.equal(folded.config.data.rbOtherIndex, 1);
  });
});

describe('a pie', () => {
  test('has a color for each slice, its names beside it where there is room, and no axes', () => {
    const { data, options } = config({ type: 'doughnut', options: { scales: { x: {} } } }, rows, { isWide: true });
    assert.deepEqual(data.datasets[0].backgroundColor, ['#0000aa', '#00aa00', '#aa0000']);
    assert.equal(options.scales, undefined);
    assert.equal(options.plugins.legend.position, 'right');
    assert.equal(config({ type: 'pie' }).options.plugins.legend.position, undefined);
  });
});

describe('the kinds Chart.js has under another name, or not at all', () => {
  test('a box holds every value of its name', () => {
    const { type, data } = config({ type: 'boxplot' }, [{ channel: 'a', revenue: 1 }, { channel: 'a', revenue: 3 }, { channel: 'b', revenue: 2 }]);
    assert.equal(type, 'boxplot');
    assert.deepEqual(data.datasets[0].data, [[1, 3], [2]]);
    assert.equal(data.datasets[0].medianColor, '#111111');
  });
});

describe('a radar', () => {
  test('is a line one sees the others through', () => {
    const { type, data } = config({ type: 'radar', datasets: [{ field: 'revenue' }, { field: 'orders' }] }, rows);
    assert.equal(type, 'radar');
    for (const ds of data.datasets) assert.equal(ds.backgroundColor, seenThrough(ds.borderColor, 0.25));
  });

  test('and a polar area have a round axis in the colors of the page, a dark one too', () => {
    const dark = { text: '#eeeeee', grid: '#333333', page: '#101010' };
    for (const type of ['radar', 'polarArea']) {
      const { r, ...others } = config({ type }, rows, dark).options.scales;
      assert.deepEqual(others, {}, type);
      assert.equal(r.ticks.color, '#eeeeee', type);
      assert.equal(r.ticks.backdropColor, seenThrough('#101010', 0.75), type);
      assert.equal(r.pointLabels.color, '#eeeeee', type);
      assert.equal(r.grid.color, '#333333', type);
      assert.equal(r.angleLines.color, '#333333', type);
    }
  });

  test('keeps what its author says of that axis', () => {
    const { r } = config({ type: 'polarArea', options: { scales: { r: { min: 50, ticks: { color: 'red' } }, y: { min: 0 } } } }).options.scales;
    assert.equal(r.min, 50);
    assert.equal(r.ticks.color, 'red');
    assert.equal(config({ type: 'polarArea', options: { scales: { y: { min: 0 } } } }).options.scales.y, undefined);
    assert.equal(config({ type: 'pie', options: { scales: { y: { min: 0 } } } }).options.scales, undefined);
  });
});

describe('the legend', () => {
  test('is made by Chart.js and named for a reader', () => {
    const items = (type: string) => () => [{ text: type }, { text: 'paid_social' }];
    const { options } = config({ type: 'bar', datasets: [{ field: 'revenue' }, { field: 'orders' }] }, rows, { legendItems: items });
    assert.deepEqual(options.plugins.legend.labels.generateLabels({}).map((item: any) => item.text), ['Bar', 'Paid social']);
    const line = () => () => [{ text: 'Web', datasetIndex: 0, fillStyle: 'pale', strokeStyle: 'blue', lineDash: [5, 5] }];
    const drawn = config({ type: 'line' }, rows, { legendItems: line }).options.plugins.legend.labels.generateLabels({ data: { datasets: [{}] }, config: { type: 'line' } });
    assert.equal(drawn[0].fillStyle, 'blue');
    assert.deepEqual(drawn[0].lineDash, [], 'a full box, whatever the line is drawn like');
    assert.equal(options.plugins.legend.labels.boxWidth, 12);
  });
});
