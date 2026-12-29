// The points of a scatter and of a bubble chart, read off the rows of a query.
//
//   npm test        (inside frend/rb-webcomponents)
//   node --experimental-strip-types --test src/shared/chart-points.test.ts

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { buildChart, type ChartHost, type ChartSettings } from './chart-build.ts';
import { isTrendLine } from './chart-points.ts';

const rows = [
  { product: 'Desk', kind: 'home', rating: 4, units_sold: 1200, revenue: 400 },
  { product: 'Lamp', kind: 'office', rating: 5, units_sold: 90, revenue: 100 },
  { product: 'Chair', kind: 'home', rating: null, units_sold: 10, revenue: 50 },
  { product: 'Shelf', kind: 'home', rating: 3, units_sold: 0, revenue: 0 },
];
const host: ChartHost = { text: '#111111', grid: '#eeeeee', page: '#ffffff', colors: ['#0000aa', '#00aa00', '#aa0000'] };
const build = (settings: ChartSettings, data: any[] = rows) =>
  buildChart({ type: 'scatter', labelField: 'rating', datasets: [{ field: 'units_sold' }], ...settings }, { rows: data }, host);
const config = (settings: ChartSettings, data?: any[]) => build(settings, data).config;

describe('a point', () => {
  test('stands where its two numbers say, and a row without one of them has none', () => {
    const { type, data } = config({});
    assert.equal(type, 'scatter');
    assert.deepEqual(data.datasets[0].data.map((p: any) => [p.x, p.y, p.name]), [[4, 1200, 'Desk'], [5, 90, 'Lamp'], [3, 0, 'Shelf']]);
  });

  test('says its name and its numbers, each as its column writes it', () => {
    const { data, options } = config({ type: 'bubble', bubbleSizeField: 'revenue' });
    const { title, label } = options.plugins.tooltip.callbacks;
    const item = { raw: data.datasets[0].data[0], dataset: data.datasets[0] };
    assert.equal(title([item]), 'Desk');
    assert.deepEqual(label(item), ['Units sold: 1,200', 'Rating: 4', 'Revenue: 400.00']);
  });

  test('its two axes say which number they have, unless the author says something else', () => {
    const { x, y } = config({}).options.scales;
    assert.deepEqual([x.title.text, y.title.text], ['Rating', 'Units sold']);
    assert.equal(config({ options: { scales: { x: { title: { text: 'Stars' } } } } }).options.scales.x.title.text, 'Stars');
    assert.equal(config({ options: { scales: { x: { title: { display: false } } } } }).options.scales.x.title.display, false);
  });

  test('money along the bottom reads as money', () => {
    assert.equal(config({ labelField: 'revenue' }).options.scales.x.ticks.callback(400), '400');
  });

  test('has one currency for all its money, and the format of the chart for what it draws upwards', () => {
    const said = (settings: ChartSettings) => {
      const { data, options } = config({ type: 'bubble', bubbleSizeField: 'revenue', ...settings });
      return options.plugins.tooltip.callbacks.label({ raw: data.datasets[0].data[0], dataset: data.datasets[0] });
    };
    assert.deepEqual(said({ currency: 'EUR' }), ['Units sold: 1,200', 'Rating: 4', 'Revenue: \u20ac400.00']);
    assert.deepEqual(said({ currency: 'EUR', decimals: 0 }), ['Units sold: 1,200', 'Rating: 4', 'Revenue: \u20ac400']);
    assert.deepEqual(said({ currency: 'EUR', format: 'currency', decimals: 0 }), ['Units sold: \u20ac1,200', 'Rating: 4', 'Revenue: \u20ac400.00']);
    assert.equal(config({ labelField: 'revenue', currency: 'EUR' }).options.scales.x.ticks.callback(400), '\u20ac400');
  });

  test('has the color of its kind, and says it', () => {
    const { data, options } = config({ seriesField: 'kind' });
    assert.deepEqual(data.datasets.map((ds: any) => [ds.label, ds.data.length, ds.borderColor]), [['home', 2, '#0000aa'], ['office', 1, '#00aa00']]);
    assert.match(data.datasets[0].backgroundColor, /^rgba\(0, 0, 170, 0\./, 'one sees the points under it');
    assert.equal(options.plugins.legend.display, true);
    assert.equal(options.scales.y.title.text, 'Units sold');
    assert.equal(options.plugins.tooltip.callbacks.label({ raw: data.datasets[0].data[0], dataset: data.datasets[0] })[0], 'Kind: Home');
  });
});

describe('a bubble', () => {
  test('has the area of its number, whatever the number is', () => {
    const radii = (data: any[]) => config({ type: 'bubble', bubbleSizeField: 'revenue' }, data).data.datasets[0].data.map((p: any) => p.r);
    assert.deepEqual(radii(rows), [22, 11, 3], 'four times the revenue is twice as wide; nothing is still a point');
    assert.deepEqual(radii(rows.map((r) => ({ ...r, revenue: r.revenue * 1e6 }))), [22, 11, 3]);
  });

  test('is like all the others while no number says how large', () => {
    assert.deepEqual(config({ type: 'bubble' }).data.datasets[0].data.map((p: any) => p.r), [6, 6, 6]);
  });
});

describe('the trend', () => {
  const line = [1, 2, 3, 4].map((n) => ({ rating: n, units_sold: 10 * n + 5 }));

  test('is the straight line through the points, and no series of its own', () => {
    const { data, options } = config({ trendLine: true }, line);
    const [points, trend] = data.datasets;
    assert.equal(isTrendLine(points), false);
    assert.deepEqual(trend.data.map((p: any) => [p.x, Math.round(p.y)]), [[1, 15], [4, 45]]);
    assert.equal(options.plugins.legend.display, false);
  });

  test('is not there where nothing goes along with anything', () => {
    assert.equal(config({}, line).data.datasets.length, 1);
    assert.equal(config({ trendLine: true }, line.map((r) => ({ ...r, rating: 2 }))).data.datasets.length, 1);
    assert.equal(config({ trendLine: true }, line.slice(0, 2)).data.datasets.length, 1);
  });
});

test('as many rows as a chart ever reads: there may be more', () => {
  const many = Array.from({ length: 10_000 }, (_, i) => ({ rating: i, units_sold: i }));
  assert.equal(build({}, many).note, 'The first 10,000 rows');
  assert.equal(build({}).note, undefined);
});
