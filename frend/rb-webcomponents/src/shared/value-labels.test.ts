//   npm test        (inside frend/rb-webcomponents)
//   node --experimental-strip-types --test src/shared/value-labels.test.ts

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { setNumberFormat } from './number-settings.ts';
import { labelPlacement, textOn, valueLabelsOn, valueLabelsPlugin, valueOf } from './value-labels.ts';

describe('data labels on a chart', () => {
  test('only a chart that asks for them gets them', () => {
    assert.equal(valueLabelsOn({ display: true }), true);
    assert.equal(valueLabelsOn({}), false);
    assert.equal(valueLabelsOn(undefined), false);
    assert.equal(valueLabelsOn({ display: 'yes' }), false);
  });

  test('the value of a point: a number, or the coordinate it is measured along', () => {
    assert.equal(valueOf(12), 12);
    assert.equal(valueOf({ x: 3, y: 7 }), 7);
    assert.equal(valueOf({ x: 3, y: 7 }, true), 3);
    assert.equal(valueOf(null), null);
    assert.equal(valueOf(Number.NaN), null);
  });

  test('a bar is labelled past its end, a stacked one in its middle, a bubble above its rim', () => {
    assert.deepEqual(labelPlacement('bar', { x: 10, y: 50, base: 100 }, false, false),
      { x: 10, y: 46, align: 'center', baseline: 'bottom' });
    assert.deepEqual(labelPlacement('bar', { x: 80, y: 20, base: 0 }, true, false),
      { x: 84, y: 20, align: 'left', baseline: 'middle' });
    assert.deepEqual(labelPlacement('bar', { x: 10, y: 150, base: 100 }, false, false),
      { x: 10, y: 154, align: 'center', baseline: 'top' }, 'under a bar that hangs down from zero');
    assert.deepEqual(labelPlacement('bar', { x: 10, y: 20, base: 40 }, true, false),
      { x: 6, y: 20, align: 'right', baseline: 'middle' });
    assert.deepEqual(labelPlacement('bar', { x: 10, y: 50, base: 100 }, false, true),
      { x: 10, y: 75, align: 'center', baseline: 'middle' });
    assert.deepEqual(labelPlacement('bubble', { x: 5, y: 60, options: { radius: 20 } }, false, false),
      { x: 5, y: 34, align: 'center', baseline: 'bottom' });
  });

  test('on a color it is light or dark, so that it can be read', () => {
    assert.equal(textOn('#f9d45c', '#abc'), '#1f2937');
    assert.equal(textOn('#7172ad', '#abc'), '#ffffff');
    assert.equal(textOn('rgba(10, 10, 10, 0.2)', '#abc'), '#abc', 'one sees the page through it');
  });

  const pen = () => ({ save() {}, restore() {}, measureText: (t: string) => ({ width: t.length * 6 }), fillText() {} }) as any;

  test('a slice says its share where it has the room, both of them where it has more', () => {
    const slice = (startAngle: number, endAngle: number) => ({ x: 100, y: 100, startAngle, endAngle, innerRadius: 0, outerRadius: 90 });
    const chart: any = {
      ctx: pen(), config: { type: 'pie' }, options: {}, data: { datasets: [{ data: [70, 29, 1], backgroundColor: ['#0000aa', '#00aa00', '#aa0000'] }] },
      isDatasetVisible: () => true, getDatasetMeta: () => ({ type: 'pie', data: [slice(0, 4.4), slice(4.4, 6.22), slice(6.22, 6.28)] }),
    };
    valueLabelsPlugin.afterDatasetsDraw(chart, {}, { display: true, text: 'percent' });
    assert.deepEqual(chart.$rbValueLabels, ['70%', '29%'], 'the last one is too thin');
    valueLabelsPlugin.afterDatasetsDraw(chart, {}, { display: true, text: 'both' });
    assert.deepEqual(chart.$rbValueLabels, ['70', '70%', '29', '29%']);
  });

  test('a step of a funnel says its number and what is left, beside its bar when that is too small', () => {
    const written: number[] = [];
    const chart: any = {
      ctx: { ...pen(), fillText: (_t: string, x: number) => written.push(x) }, config: { type: 'bar' }, options: { indexAxis: 'y' },
      data: { datasets: [{ data: [[-40, 40], [-10, 10], [-2, 2]], rbAmounts: [80, 20, 4], rbOfFirst: true, backgroundColor: ['#0000aa', '#0000aa', '#0000aa'] }] },
      isDatasetVisible: () => true, getDatasetMeta: () => ({ type: 'bar', data: [{ x: 200, base: 0, y: 10 }, { x: 125, base: 75, y: 40 }, { x: 105, base: 95, y: 70 }] }),
    };
    valueLabelsPlugin.afterDatasetsDraw(chart, {}, { display: true, text: 'both' });
    assert.deepEqual(chart.$rbValueLabels, ['80 (100%)', '20 (25%)', '4 (5%)']);
    assert.deepEqual(written, [100, 131, 111]);
  });

  test('a point says its name, and where another name stands already it says it on another side', () => {
    const chart: any = {
      ctx: pen(), config: { type: 'scatter' }, options: {}, data: { datasets: [{ data: ['Desk', 'Lamp', 'Sofa'].map((name) => ({ x: 1, y: 2, name })) }] },
      isDatasetVisible: () => true, getDatasetMeta: () => ({ type: 'scatter', data: [{ x: 100, y: 20 }, { x: 102, y: 20 }, { x: 104, y: 20 }] }),
    };
    const at: [string, number, number][] = [];
    chart.ctx.fillText = (text: string, x: number, y: number) => at.push([text, x, y]);
    valueLabelsPlugin.afterDatasetsDraw(chart, {}, { display: true, text: 'number' });
    assert.deepEqual(at, [['Desk', 100, 14], ['Lamp', 102, 26], ['Sofa', 110, 20]]);
    assert.deepEqual(chart.$rbValueLabels, ['Desk', 'Lamp', 'Sofa']);
  });

  test('the total of a waterfall has its label before the last step has one', () => {
    const chart: any = {
      ctx: pen(), config: { type: 'bar' }, options: {}, data: { rbTotalIndex: 1, datasets: [{ data: [5, 12] }] },
      isDatasetVisible: () => true, getDatasetMeta: () => ({ type: 'bar', data: [{ x: 50, y: 20 }, { x: 55, y: 20 }] }),
    };
    valueLabelsPlugin.afterDatasetsDraw(chart, {}, { display: true });
    assert.deepEqual(chart.$rbValueLabels, ['12']);
  });

  test('the name of a bubble never stands on another one, and a label never half outside of the chart', () => {
    const at: [string, number, number][] = [];
    const bubble = (x: number, y: number) => ({ x, y, options: { radius: 20 } });
    const chart: any = {
      ctx: { ...pen(), fillText: (text: string, x: number, y: number) => at.push([text, x, y]) }, width: 200, config: { type: 'bubble' }, options: {},
      data: { datasets: [{ data: ['Desk', 'Lamp', 'Wardrobe'].map((name) => ({ x: 1, y: 2, name })) }] },
      isDatasetVisible: () => true, getDatasetMeta: () => ({ type: 'bubble', data: [bubble(60, 100), bubble(60, 60), bubble(195, 100)] }),
    };
    valueLabelsPlugin.afterDatasetsDraw(chart, {}, { display: true, text: 'number' });
    assert.deepEqual(at, [['Desk', 60, 126], ['Lamp', 60, 34], ['Wardrobe', 175, 74]]);

    at.length = 0;
    chart.chartArea = { left: 50, bottom: 125 };
    valueLabelsPlugin.afterDatasetsDraw(chart, {}, { display: true, text: 'number' });
    assert.deepEqual(at, [['Desk', 86, 100], ['Lamp', 63, 34], ['Wardrobe', 175, 74]], 'nor on the numbers of an axis');
  });

  test('the plugin writes one label per visible value and says which', () => {
    const drawn: string[] = [];
    const ctx = { save() {}, restore() {}, measureText: (t: string) => ({ width: t.length * 6 }), fillText: (t: string) => drawn.push(t) } as any;
    const chart: any = {
      ctx,
      options: { color: '#000', scales: {} },
      data: { datasets: [{ data: [5, 1200.5, null] }, { data: [1], rbGoal: true }] },
      isDatasetVisible: () => true,
      getDatasetMeta: (i: number) => ({ type: 'bar', data: i === 0 ? [{ x: 0, y: 1 }, { x: 60, y: 2 }, { x: 120, y: 3 }] : [{ x: 1, y: 1 }] }),
    };
    valueLabelsPlugin.afterDatasetsDraw(chart, {}, { display: true });
    assert.deepEqual(drawn, ['5', '1,201']);
    assert.deepEqual(chart.$rbValueLabels, ['5', '1,201']);
    valueLabelsPlugin.afterDatasetsDraw(chart, {}, {});
    assert.deepEqual(chart.$rbValueLabels, []);
  });

  test('a label that would run into another one is left out, and beside thousands nobody has cents', () => {
    const series = { data: [1200.5, 1300.25, 800] };
    setNumberFormat(series, { format: 'currency', currency: 'USD' });
    const chart: any = {
      ctx: { save() {}, restore() {}, measureText: (t: string) => ({ width: t.length * 6 }), fillText() {} },
      options: { scales: {} }, data: { datasets: [series] }, isDatasetVisible: () => true,
      getDatasetMeta: () => ({ type: 'bar', data: [{ x: 0, y: 20 }, { x: 20, y: 20 }, { x: 90, y: 20 }] }),
    };
    valueLabelsPlugin.afterDatasetsDraw(chart, {}, { display: true });
    assert.deepEqual(chart.$rbValueLabels, ['$1,201', '$800']);
    series.data = [7.5, 9, 0.4];
    valueLabelsPlugin.afterDatasetsDraw(chart, {}, { display: true });
    assert.deepEqual(chart.$rbValueLabels, ['$7.50', '$0.40']);
  });

  test('on a 100% stacked chart a label is a share', () => {
    const ctx = { save() {}, restore() {}, measureText: () => ({ width: 20 }), fillText() {} } as any;
    const chart: any = {
      ctx,
      config: { options: { rbStack100: true } },
      options: { scales: { y: { stacked: true } } },
      data: { datasets: [{ data: [25] }] },
      isDatasetVisible: () => true,
      getDatasetMeta: () => ({ type: 'bar', data: [{ x: 1, y: 1, base: 2 }] }),
    };
    valueLabelsPlugin.afterDatasetsDraw(chart, {}, { display: true });
    assert.deepEqual(chart.$rbValueLabels, ['25%']);
  });
});
