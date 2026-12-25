// What a chart draws of the rows of its query: its names, its numbers, their order and how many of them.
//
//   npm test        (inside frend/rb-webcomponents)
//   node --experimental-strip-types --test src/shared/chart-rows.test.ts

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { chartRows, splitSeriesName, type DataSettings } from './chart-rows.ts';

const sales = [
  { channel: 'web', revenue: 50, orders: 5 }, { channel: 'store', revenue: '120.5', orders: 9 },
  { channel: null, revenue: null, orders: 1 }, { channel: 'phone', revenue: 80, orders: 2 },
];
const draw = (settings: DataSettings, rows: Record<string, unknown>[] = sales) => chartRows({ labelField: 'channel', datasets: [{ field: 'revenue' }], ...settings }, rows);
const named = (settings: DataSettings, names: string[]) => draw({ sort: 'name', ...settings }, names.map((channel, i) => ({ channel, revenue: i }))).labels;

describe('the numbers of a chart', () => {
  test('a line of numbers per column, named the way a reader writes it', () => {
    const out = draw({ datasets: [{ field: 'revenue' }, { field: 'orders', label: 'Number of orders', yAxisID: 'y1' }] });
    assert.deepEqual(out.labels, ['web', 'store', '', 'phone']);
    assert.deepEqual(out.datasets, [
      { field: 'revenue', label: 'Revenue', data: [50, 120.5, null, 80] },
      { field: 'orders', label: 'Number of orders', yAxisID: 'y1', data: [5, 9, 1, 2] },
    ]);
  });

  test('without settings: the first column with a text, and every one with numbers', () => {
    const out = chartRows({}, sales);
    assert.deepEqual(out.labels, ['web', 'store', '', 'phone']);
    assert.deepEqual(out.datasets.map((ds) => ds.field), ['revenue', 'orders']);
  });

  test('a line with numbers of its own keeps them', () => {
    const own = { label: 'Plan', data: [1, 2, 3, 4] };
    assert.deepEqual(draw({ datasets: [own] }).datasets, [own]);
  });

  test('the days of a week by their names, in the order of the week, and a click still says the number', () => {
    const days = [{ day: 6, sold: 5 }, { day: 0, sold: 7 }, { day: 1, sold: 9 }];
    const columnFormats = { day: { dateUnit: 'day-of-week' as const } };
    const out = chartRows({ labelField: 'day', datasets: [{ field: 'sold' }], sort: 'name', columnFormats }, days);
    assert.deepEqual(out.labels, ['Sunday', 'Monday', 'Saturday']);
    assert.deepEqual(out.values, ['0', '1', '6']);
    const [largest, other] = chartRows({ labelField: 'day', type: 'pie', datasets: [{ field: 'sold' }], sort: 'largest', topN: 1, columnFormats }, days).labels;
    assert.deepEqual([largest, other], ['Monday', 'Other (2)']);
  });

  test('the series of a split chart by the names of their column', () => {
    const rows = [{ channel: 'web', month: 2, sold: 1 }, { channel: 'web', month: 12, sold: 3 }];
    const out = chartRows({ labelField: 'channel', seriesField: 'month', datasets: [{ field: 'sold' }], sort: 'name', columnFormats: { month: { dateUnit: 'month-of-year' } } }, rows);
    assert.deepEqual(out.datasets.map((ds) => ds.label), ['February', 'December']);
    assert.equal(out.values, undefined);
  });

  test('no rows, nothing to draw', () => {
    assert.deepEqual(draw({}, []), { labels: [], datasets: [] });
  });
});

describe('a chart split by a column', () => {
  const rows = [
    { month: '2024-01', channel: 'web', revenue: 5 }, { month: '2024-01', channel: 'store', revenue: 7 },
    { month: '2024-02', channel: 'web', revenue: 6 }, { month: '2024-02', channel: '', revenue: 1 },
  ];
  const split = (settings: DataSettings = {}) => chartRows({ labelField: 'month', seriesField: 'channel', datasets: [{ field: 'revenue' }], ...settings }, rows);

  test('has a line for each of its values, over the same names, with nothing where there is nothing', () => {
    const out = split();
    assert.deepEqual(out.labels, ['2024-01', '2024-02']);
    assert.deepEqual(out.datasets.map((ds) => [ds.label, ds.data]), [['web', [5, 6]], ['(none)', [null, 1]], ['store', [7, null]]]);
    assert.equal(splitSeriesName('marketplace'), 'marketplace');
  });

  test('says so when several rows are for one place on one line: only the last of them would be seen', () => {
    const settings = { labelField: 'month', seriesField: 'sales_rep', datasets: [{ field: 'revenue' }] };
    const twice = [{ month: 'Jan', sales_rep: 'Ann', revenue: 5 }, { month: 'Feb', sales_rep: 'Ann', revenue: 7 }, { month: 'Jan', sales_rep: 'Ann', revenue: 90 }];
    assert.deepEqual(draw(settings, twice), { labels: [], datasets: [], problem: 'Several rows have the same Month and Sales rep, and this chart can show only one of them.' });
    assert.equal(draw(settings, twice.slice(0, 2)).problem, undefined);
    assert.deepEqual(draw({ ...settings, seriesField: undefined }, twice).datasets[0].data, [5, 7, 90], 'without colors each row is a bar of its own');
  });

  test('its bars are as large as all their parts', () => {
    assert.deepEqual(split({ sort: 'largest' }).labels, ['2024-01', '2024-02']);
    assert.deepEqual(split({ sort: 'smallest' }).labels, ['2024-02', '2024-01']);
  });
});

describe('the order of a chart', () => {
  test('is the one of its rows until somebody says otherwise', () => {
    assert.deepEqual(draw({}).labels, ['web', 'store', '', 'phone']);
  });

  test('largest or smallest first, with what has no number at the end of both', () => {
    assert.deepEqual(draw({ sort: 'largest' }).labels, ['store', 'phone', 'web', '']);
    assert.deepEqual(draw({ sort: 'smallest' }).labels, ['web', 'phone', 'store', '']);
  });

  test('two of the same size stand by name, in whatever order the rows come', () => {
    const rows = [{ channel: 'web', revenue: 5 }, { channel: 'fax', revenue: 5 }, { channel: 'app', revenue: 9 }];
    assert.deepEqual(draw({ sort: 'largest' }, rows).labels, ['app', 'fax', 'web']);
    assert.deepEqual(draw({ sort: 'largest' }, [...rows].reverse()).labels, ['app', 'fax', 'web']);
  });

  test('the lines of a chart that is put in order stand by name, so each keeps its color', () => {
    const rows = [{ month: '2024-01', kind: 'Web', n: 1 }, { month: '2024-01', kind: 'App', n: 2 }, { month: '2024-02', kind: 'Web', n: 3 }];
    const lines = (sort?: 'name') => chartRows({ type: 'line', labelField: 'month', seriesField: 'kind', datasets: [{ field: 'n' }], sort }, rows).datasets;
    assert.deepEqual(lines('name').map((ds) => [ds.label, ds.data]), [['App', [2, null]], ['Web', [1, 3]]]);
    assert.deepEqual(lines().map((ds) => ds.label), ['Web', 'App'], 'without an order it is the one of the rows');
  });

  test('rows in an order of their own keep it for the lines too, and rows without one do not mix up the colors', () => {
    const lines = (...kinds: string[]) => chartRows({ type: 'line', labelField: 'month', seriesField: 'kind', datasets: [{ field: 'n' }] },
      kinds.map((k) => ({ month: k.split(' ')[0], kind: k.split(' ')[1], n: 1 }))).datasets.map((ds) => ds.label);
    assert.deepEqual(lines('01 Mid', '02 Low', '02 Mid', '02 High', '03 Low', '03 High'), ['Low', 'Mid', 'High'], 'by their rank, whichever came first');
    assert.deepEqual(lines('01 Mid', '01 Low', '02 Low', '02 Mid', '02 High'), ['High', 'Low', 'Mid']);
    assert.deepEqual(lines('01 Low', '01 Mid', '02 High', '02 Mid', '02 Low'), ['High', 'Low', 'Mid']);
  });

  test('several numbers: the first one leads', () => {
    assert.deepEqual(draw({ sort: 'largest', datasets: [{ field: 'orders' }, { field: 'revenue' }] }).labels, ['store', 'web', 'phone', '']);
  });

  test('by name: as a dictionary, with numbers as numbers', () => {
    assert.deepEqual(named({}, ['pear', 'Apple', 'fig']), ['Apple', 'fig', 'pear']);
    assert.deepEqual(named({}, ['10-19', '100+', '0-9']), ['0-9', '10-19', '100+']);
  });

  test('by name: the days of the week and the months in their own order', () => {
    assert.deepEqual(named({}, ['Friday', 'Monday', 'Sunday']), ['Monday', 'Friday', 'Sunday']);
    assert.deepEqual(named({}, ['Mar', 'Jan', 'Feb']), ['Jan', 'Feb', 'Mar']);
  });

  test('a line goes from the oldest date to the newest, whatever the order of its rows', () => {
    const rows = ['2024-03-01', '2024-01-01', '2024-02-01'].map((channel, i) => ({ channel, revenue: i }));
    assert.deepEqual(draw({ type: 'line' }, rows).labels, ['2024-01-01', '2024-02-01', '2024-03-01']);
    assert.deepEqual(draw({ type: 'area' }, rows).datasets[0].data, [1, 2, 0]);
    assert.deepEqual(draw({ type: 'bar' }, rows).labels, ['2024-03-01', '2024-01-01', '2024-02-01']);
    assert.deepEqual(draw({ type: 'line' }).labels, ['web', 'store', '', 'phone'], 'names have no such order');
  });

  test('the steps of a funnel and of a waterfall, and the boxes of a box plot, have an order too', () => {
    for (const type of ['waterfall', 'funnel', 'boxplot']) {
      assert.deepEqual(draw({ type }).labels.slice(0, 2), ['web', 'store'], type);
      assert.deepEqual(draw({ type, sort: 'largest' }).labels.slice(0, 2), ['store', 'phone'], type);
    }
  });

  test('a box goes by its median, and a name without a number has none', () => {
    const rows = [['a', 1], ['a', 2], ['a', 90], ['b', 5], ['b', 6], ['c', null]].map(([channel, revenue]) => ({ channel, revenue }));
    const out = draw({ type: 'boxplot', sort: 'largest' }, rows as any[]);
    assert.deepEqual([out.labels, out.datasets[0].data], [['b', 'a'], [[5, 6], [1, 2, 90]]]);
    assert.equal(draw({ type: 'boxplot', sort: 'largest', topN: 1 }, rows as any[]).note, 'The 1 largest of 2');
  });
});

describe('only the first ones', () => {
  test('of the order it has, and the chart says how many there are', () => {
    const out = draw({ sort: 'largest', topN: 2 });
    assert.deepEqual(out.labels, ['store', 'phone']);
    assert.deepEqual(out.datasets[0].data, [120.5, 80]);
    assert.equal(out.note, 'The 2 largest of 4');
    assert.equal(draw({ sort: 'smallest', topN: 1 }).note, 'The 1 smallest of 4');
    assert.equal(draw({ topN: 3 }).note, 'The first 3 of 4');
  });

  test('with the rest added up as Other: every row is in one bar or the other', () => {
    const rows = Array.from({ length: 40 }, (_, i) => ({ channel: `c${i}`, revenue: i + 1, orders: 1 }));
    const out = draw({ sort: 'largest', topN: 20, others: true, datasets: [{ field: 'revenue' }, { field: 'orders' }] }, rows);
    assert.equal(out.labels.length, 21);
    assert.equal(out.labels[20], 'Other (20)');
    assert.equal(out.otherIndex, 20);
    assert.equal(out.note, undefined);
    const [revenue, orders] = out.datasets.map((ds) => ds.data.reduce((sum: number, v: number) => sum + v, 0));
    assert.deepEqual([revenue, orders], [820, 40], 'nothing is lost');
    assert.equal(out.datasets[0].data[20], 210);
  });

  test('there is no Other of numbers that do not add up: how many are left out is said', () => {
    const rows = [9, 7, 5, 3].map((n, i) => ({ channel: `c${i}`, revenue: n, avg_price: n, change: n }));
    const first = (type: string, field: string) => { const { labels, note } = draw({ type, topN: 2, others: true, datasets: [{ field }] }, rows); return [labels.length, note]; };
    assert.deepEqual([first('bar', 'revenue'), first('bar', 'avg_price'), first('pie', 'avg_price')], [[3, undefined], [2, 'The first 2 of 4'], [2, 'The first 2 of 4']]);
    assert.deepEqual([first('waterfall', 'change'), first('pie', 'change')], [[3, undefined], [2, 'The first 2 of 4']], 'the steps of a waterfall are changes');
  });

  test('Other in the place of one single bar would hide its name for nothing', () => {
    assert.deepEqual(draw({ sort: 'largest', topN: 3, others: true }).labels, ['store', 'phone', 'web', '']);
    assert.equal(draw({ topN: 10 }).note, undefined);
  });

  test('a bar keeps its own color, and Other is grey', () => {
    const out = draw({ sort: 'largest', topN: 1, others: true, datasets: [{ field: 'revenue', backgroundColor: ['red', 'blue', 'green', 'gold'] }] });
    assert.deepEqual(out.datasets[0].backgroundColor, ['blue', '#9ca3af']);
  });
});

describe('a goal from a column', () => {
  const rows = [{ channel: 'web', revenue: 50, target: 60 }, { channel: 'store', revenue: 120, target: 100 }, { channel: 'phone', revenue: 80, target: null }];

  test('goes with its bar', () => {
    assert.deepEqual(draw({ goalField: 'target', sort: 'largest' }, rows).goals, [100, null, 60]);
    assert.deepEqual(draw({ goalField: 'target' }, rows).goals, [60, 100, null]);
  });
});
