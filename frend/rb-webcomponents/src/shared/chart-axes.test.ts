// What a chart's axes say that its query cannot: dates as their buckets, shares up to 100.
//
//   npm test        (inside frend/rb-webcomponents)
//   node --experimental-strip-types --test src/shared/chart-axes.test.ts

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { applyBubbleRoom, applyDateLabels, applyShareStackMax, dateLabelWriter, seriesName, shortenLabel, stacksAreShares } from './chart-axes.ts';

describe('date buckets on a category axis', () => {
  test('months are written as the month', () => {
    const write = dateLabelWriter(['2024-01-01', '2024-02-01', '2024-03-01T00:00:00'])!;
    assert.equal(write('2024-01-01'), 'Jan 2024');
    assert.equal(write('2024-03-01T00:00:00'), 'Mar 2024');
  });

  test('a month missing here and there is still months', () => {
    const write = dateLabelWriter(['2024-01-01', '2024-04-01', '2024-05-01'])!;
    assert.equal(write('2024-04-01'), 'Apr 2024');
  });

  test('quarters are written as the quarter', () => {
    const write = dateLabelWriter(['2024-01-01', '2024-04-01', '2024-07-01', '2024-10-01', '2025-01-01'])!;
    assert.equal(write('2024-07-01'), 'Q3 2024');
    assert.equal(write('2025-01-01 00:00:00.0'), 'Q1 2025');
  });

  test('a bucket a query wrote as a text is that month, quarter or week', () => {
    assert.equal(dateLabelWriter(['2024-01', '2024-02'])!('2024-02'), 'Feb 2024');
    assert.equal(dateLabelWriter(['2024-Q1', '2024-Q2'])!('2024-Q2'), 'Q2 2024');
    assert.equal(dateLabelWriter(['2024-W01', '2024-W02'])!('2024-W02'), 'Jan 8, 2024');
  });

  test('days and weeks keep their date, without the midnight', () => {
    const write = dateLabelWriter(['2024-01-01T00:00:00Z', '2024-01-08T00:00:00Z'])!;
    assert.equal(write('2024-01-08T00:00:00Z'), 'Jan 8, 2024');
  });

  test('labels that are not all dates are written as they are', () => {
    assert.equal(dateLabelWriter(['2023', '2024']), null);
    assert.equal(dateLabelWriter(['2024-01-01', 'Other']), null);
    assert.equal(dateLabelWriter(['2024-01-01T10:30:00']), null);
    assert.equal(dateLabelWriter([]), null);
  });
});

describe('a built chart writes its date labels as buckets', () => {
  const monthly = () => ({ type: 'line', data: { labels: ['2024-01-01', '2024-02-01'], datasets: [] }, options: {} as any });

  test('the category axis and the tooltip title, the labels kept as they are', () => {
    const config = monthly();
    applyDateLabels(config);
    assert.deepEqual(config.data.labels, ['2024-01-01', '2024-02-01']);
    const callback = config.options.scales.x.ticks.callback;
    assert.equal(callback.call({ getLabelForValue: (v: number) => config.data.labels[v] }, 1, 1), 'Feb 2024');
    assert.equal(config.options.plugins.tooltip.callbacks.title([{ label: '2024-01-01' }]), 'Jan 2024');
    // written on one line, the ones that do not fit skipped
    assert.equal(config.options.scales.x.ticks.maxRotation, 0);
    assert.equal(config.options.scales.x.ticks.autoSkip, true);
    assert.equal(config.options.scales.x.ticks.autoSkipPadding, 12, 'the dates kept do not run together');
  });

  test('a horizontal chart writes them on its y axis', () => {
    const config = monthly();
    config.options.indexAxis = 'y';
    applyDateLabels(config);
    assert.equal(typeof config.options.scales.y.ticks.callback, 'function');
  });

  test('a callback the configuration has is left to it; a pie is left alone', () => {
    const own = () => 'own';
    const config = monthly();
    config.options.scales = { x: { ticks: { callback: own } } };
    applyDateLabels(config);
    assert.equal(config.options.scales.x.ticks.callback, own);
    const pie: any = { type: 'pie', data: { labels: ['2024-01-01'] }, options: {} };
    applyDateLabels(pie);
    assert.equal(pie.options.scales, undefined);
  });
});

describe('names kept the database\'s way, written for a reader', () => {
  test('a series is named by the value it stands for, a title stays as somebody wrote it', () => {
    assert.equal(seriesName({ label: 'web', splitBy: 'channel' }), 'Web');
    assert.equal(seriesName({ label: 'jsmith', splitBy: 'created_by' }), 'jsmith');
    assert.equal(seriesName({ label: 'orders' }), 'orders');
    assert.equal(seriesName({ label: 'total_amount' }), 'Total amount');
    assert.equal(seriesName(undefined), '');
  });

  test('on the axis and in the tooltip; the labels a click filters by stay', () => {
    const config: any = { type: 'bar', data: { labels: ['paid_social', 'web'], datasets: [] }, options: {} };
    applyDateLabels(config);
    assert.deepEqual(config.data.labels, ['paid_social', 'web']);
    const callback = config.options.scales.x.ticks.callback;
    assert.equal(callback.call({ getLabelForValue: (v: number) => config.data.labels[v] }, 0, 0), 'Paid social');
    assert.equal(config.options.plugins.tooltip.callbacks.title([{ label: 'web' }]), 'Web');
    // not dates: the axis keeps Chart.js's own rotation
    assert.equal(config.options.scales.x.ticks.maxRotation, undefined);
  });

  test('a chart with no such value is left alone', () => {
    const config: any = { type: 'bar', data: { labels: ['TV', 'Smart Home'], datasets: [] }, options: {} };
    applyDateLabels(config);
    assert.equal(config.options.scales, undefined);
    const logins: any = { type: 'bar', data: { labels: ['jsmith'], rbLabelField: 'login', datasets: [] }, options: {} };
    applyDateLabels(logins);
    assert.equal(logins.options.scales, undefined, 'nor one of names that are looked up as they stand');
  });
});

describe('a stacked chart of shares ends at 100', () => {
  const shares = () => ({
    type: 'line',
    data: { datasets: [{ data: [60.01, 55] }, { data: [39.99, 45.02] }] },
    options: { scales: { x: {}, y: { stacked: true } } } as any,
  });

  test('every stack totals 100, to the rounding of its values', () => {
    assert.equal(stacksAreShares(shares().data.datasets), true);
    assert.equal(stacksAreShares([{ data: [60] }, { data: [50] }]), false);
    assert.equal(stacksAreShares([{ data: [100] }]), false);
  });

  test('the value axis runs 0 to 100', () => {
    const config = shares();
    applyShareStackMax(config);
    assert.equal(config.options.scales.y.max, 100);
    assert.equal(config.options.scales.y.min, 0);
  });

  test('not stacked, a range named, or 100% stacked already: left as it is', () => {
    const flat = shares();
    flat.options.scales.y.stacked = false;
    applyShareStackMax(flat);
    assert.equal(flat.options.scales.y.max, undefined);

    const named = shares();
    named.options.scales.y.max = 120;
    applyShareStackMax(named);
    assert.equal(named.options.scales.y.max, 120);

    const mode = shares();
    mode.options.rbStack100 = true;
    applyShareStackMax(mode);
    assert.equal(mode.options.scales.y.max, undefined);
  });
});

describe('a bubble chart', () => {
  test('leaves room for its bubbles at both ends of both axes', () => {
    const config: any = { type: 'bubble', data: { datasets: [] }, options: { scales: { y: { ticks: { color: '#ddd' } } } } };
    applyBubbleRoom(config);
    assert.equal(config.options.scales.x.grace, '12%');
    assert.equal(config.options.scales.y.grace, '12%');
    assert.equal(config.options.scales.y.ticks.color, '#ddd');
  });

  test('an axis without a number below zero does not go there, and the bubbles at its line are whole', () => {
    const config: any = { type: 'bubble', data: { datasets: [{ data: [{ x: 5, y: -2 }, { x: 1500, y: 3 }] }] } };
    applyBubbleRoom(config);
    assert.deepEqual([config.options.scales.x.min, config.options.scales.y.min, config.data.datasets[0].clip], [0, undefined, false]);
    const far: any = { type: 'bubble', data: { datasets: [{ data: [{ x: 900, y: 2 }, { x: 1500, y: 3 }] }] } };
    applyBubbleRoom(far);
    assert.deepEqual([far.options.scales.x.min, far.data.datasets[0].clip], [undefined, undefined]);
  });

  test('a range or a grace the configuration names is left to it; other charts are left alone', () => {
    const config: any = { type: 'bubble', options: { scales: { x: { min: 0 }, y: { grace: 5 } } } };
    applyBubbleRoom(config);
    assert.equal(config.options.scales.x.grace, undefined);
    assert.equal(config.options.scales.y.grace, 5);
    const bar: any = { type: 'bar', options: {} };
    applyBubbleRoom(bar);
    assert.equal(bar.options.scales, undefined);
  });
});

describe('the names down a row chart', () => {
  const rows = () => ({
    type: 'bar',
    data: { labels: ['OFF-0127 Pikaro Conference One 532', 'MON-0102 Velmont 27 Go 953'], datasets: [{ data: [7000, 6800] }] },
    options: { indexAxis: 'y' },
  });
  const tick = (config: any, width: number, index: number) => config.options.scales.y.ticks.callback.call(
    { chart: { width }, getLabelForValue: (v: number) => config.data.labels[v] }, index, index, []);

  test('a name is cut at its end only when it is wider than 40% of the chart', () => {
    assert.equal(shortenLabel('OFF-0127 Pikaro Conference One 532', 18), 'OFF-0127 Pikaro C…');
    assert.equal(shortenLabel('Short', 18), 'Short');
    const config: any = rows();
    applyDateLabels(config);
    assert.equal(tick(config, 340, 0), 'OFF-0127 Pikaro Co…', 'a phone: 136 px of names');
    assert.equal(tick(config, 340, 1), 'MON-0102 Velmont 2…');
    assert.equal(tick(config, 1300, 0), 'OFF-0127 Pikaro Conference One 532', 'a desktop: whole');
  });

  test('a name is measured in the axis font where there is a canvas, not guessed', () => {
    const config: any = rows();
    applyDateLabels(config);
    let font = '';
    const ctx = { font: '', save() {}, restore() {}, measureText(text: string) { font = this.font; return { width: text.length * 6 }; } };
    const scale = (width: number) => ({ chart: { width }, ctx, _resolveTickFontOptions: () => ({ string: '12px Arial' }),
      getLabelForValue: (v: number) => config.data.labels[v] });
    const at = (width: number) => config.options.scales.y.ticks.callback.call(scale(width), 0, 0, []);
    // 34 letters at 6 px = 204 px: whole in a 520 px chart (208 px of names), where 7 px a letter cut it.
    assert.equal(at(520), 'OFF-0127 Pikaro Conference One 532');
    assert.equal(font, '12px Arial');
    assert.equal(at(340), 'OFF-0127 Pikaro Confe…', 'a phone: as much as 136 px holds');
  });

  test('every row keeps its name: line to line, and in smaller letters where the rows stand close', () => {
    const config: any = rows();
    applyDateLabels(config);
    const { autoSkipPadding, font } = config.options.scales.y.ticks;
    const size = (count: number, height: number, legend = 0) =>
      font({ chart: { height, legend: { height: legend }, data: { labels: Array(count).fill('Name') } } }).size;
    assert.equal(autoSkipPadding, 0);
    assert.equal(size(10, 320), 12, 'room enough');
    assert.equal(size(20, 320), 12, 'twenty names in a tile of four rows');
    assert.equal(size(20, 320, 30), 10, 'and with a legend above them');
    assert.equal(size(60, 320), 12, 'too many to be read at any size: some are left out, as before');
    const own: any = { ...rows(), options: { indexAxis: 'y', scales: { y: { ticks: { font: { size: 16 } } } } } };
    applyDateLabels(own);
    assert.deepEqual(own.options.scales.y.ticks.font, { size: 16 }, 'a size somebody chose stays');
  });

  test('a name under a column is as long as the column is wide, or 40% of the height once it is turned', () => {
    const names = ['Cobalt Nine Workstation Air 830', 'Orbiton Cameras Studio 850', 'Saphira', 'Zenolite', 'Kestrel', 'Velmont'];
    const config: any = { type: 'bar', data: { labels: names, datasets: [{ data: [6, 5, 4, 3, 2, 1] }] }, options: {} };
    applyDateLabels(config);
    const under = (width: number, height: number, index: number) => config.options.scales.x.ticks.callback.call(
      { chart: { width, height }, getLabelForValue: (v: number) => names[v] }, index, index, []);
    assert.equal(under(380, 280, 0), 'Cobalt Nine Wor…', 'a small tile: 112 px of a turned name');
    assert.equal(under(380, 280, 2), 'Saphira');
    assert.equal(under(1500, 280, 0), 'Cobalt Nine Workstation Air 830', 'whole, where its column is as wide');
  });

  test('a callback of the author\'s writes first; short names under columns are not touched', () => {
    const config: any = rows();
    config.options.scales = { y: { ticks: { callback: (_v: unknown, i: number) => `#${i} ${config.data.labels[i]}` } } };
    applyDateLabels(config);
    assert.equal(tick(config, 340, 0), '#0 OFF-0127 Pikaro…');
    const columns: any = { type: 'bar', data: { labels: ['Web', 'Mobile app'], datasets: [{ data: [1] }] }, options: {} };
    applyDateLabels(columns);
    assert.equal(columns.options.scales?.x?.ticks?.callback, undefined);
  });
});
