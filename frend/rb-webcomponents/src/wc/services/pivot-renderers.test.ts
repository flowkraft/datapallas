//   npm test        (inside frend/rb-webcomponents)
//   node --experimental-strip-types --test src/wc/services/pivot-renderers.test.ts

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { PivotData } from './pivot-data.ts';
import { getChartConfigForRenderer, renderers } from './pivot-renderers.ts';

const dark = { text: '#eeeeee', grid: '#333333', page: '#101010' };
const deals = [{ stage: 'Won', rep: 'Nora', amount: 5 }, { stage: 'Won', rep: 'Marco', amount: 3 }, { stage: 'Lost', rep: 'Nora', amount: 2 }];
const chart = (type: string) => getChartConfigForRenderer(type, new PivotData({ data: deals, rows: ['stage'], cols: ['rep'], vals: ['amount'], aggregatorName: 'Sum' } as any), 'Amount', dark);

describe('a pivot shown as a chart', () => {
  test('is read on a dark page too: its legend, its axes and their lines', () => {
    for (const type of Object.keys(renderers).filter((word) => renderers[word].type === 'chart')) {
      const { type: kind, options } = chart(type);
      assert.equal(options.color, '#eeeeee', type);
      if (kind === 'pie' || kind === 'doughnut') { assert.equal(options.scales, undefined, type); continue; }
      for (const axis of ['x', 'y']) {
        assert.equal(options.scales[axis].ticks.color, '#eeeeee', type);
        assert.equal(options.scales[axis].grid.color, '#333333', type);
      }
    }
  });

  test('stacks its bars where its type says so', () => {
    assert.equal(chart('stackedBarChart').options.scales.x.stacked, true);
    assert.equal(chart('groupedBarChart').options.scales.x.stacked, undefined);
  });
});
